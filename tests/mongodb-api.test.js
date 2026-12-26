const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const mongoUri = process.env.MONGODB_TEST_URI;

test('MongoDB CRUD, ownership, populated references, and order queries', {
    skip: mongoUri ? false : 'Set MONGODB_TEST_URI to run MongoDB integration tests'
}, async () => {
    const authorityStart = mongoUri.indexOf('://') + 3;
    const pathStart = mongoUri.indexOf('/', authorityStart);
    const databaseName = pathStart < 0
        ? ''
        : mongoUri.slice(pathStart + 1).split(/[/?#]/)[0];
    assert.match(databaseName, /^lg6_laundry_test_[a-z0-9_-]+$/i,
        'MongoDB integration tests require a dedicated lg6_laundry_test_* database');

    process.env.DATABASE_PHASE = 'mongodb';
    process.env.MONGODB_URI = mongoUri;
    process.env.JWT_SECRET = 'mongodb-integration-test-secret';
    process.env.NODE_ENV = 'test';
    const previousInvoiceDirectory = process.env.INVOICE_DIRECTORY;
    const invoiceDirectory = path.join(
        os.tmpdir(),
        `lg6-mongodb-invoice-test-${process.pid}-${Date.now()}`
    );
    process.env.INVOICE_DIRECTORY = invoiceDirectory;

    const mongoose = require('mongoose');
    const app = require('../server');
    const { connectMongo } = require('../config/mongo');
    const User = require('../models/mongo/User');
    const Order = require('../models/mongo/Order');
    const OrderItem = require('../models/mongo/OrderItem');
    const Delivery = require('../models/mongo/Delivery');

    let server;
    try {
        await connectMongo();
        await mongoose.connection.dropDatabase();
        await Promise.all(Object.values(mongoose.models).map((model) => model.init()));

        process.env.ADMIN_NAME = 'Test Admin';
        process.env.ADMIN_EMAIL = 'admin@example.test';
        process.env.ADMIN_PASSWORD = 'AdminPassword123!';
        const { seedAdmin } = require('../scripts/seedAdmin');
        await seedAdmin();
        const seededAdmin = await User.findOne({ email: process.env.ADMIN_EMAIL });
        const initialTokenVersion = seededAdmin.tokenVersion;
        await seedAdmin();
        const unchangedAdmin = await User.findOne({ email: process.env.ADMIN_EMAIL });
        assert.equal(unchangedAdmin.tokenVersion, initialTokenVersion);
        process.env.ADMIN_PASSWORD = 'UpdatedAdminPassword123!';
        await seedAdmin();
        const admin = await User.findOne({ email: process.env.ADMIN_EMAIL })
            .select('+password');
        assert.equal(await User.countDocuments({ role: 'admin' }), 1);
        assert.equal(admin.role, 'admin');
        assert.equal(admin.isActive, true);
        assert.notEqual(admin.password, process.env.ADMIN_PASSWORD);
        assert.equal(admin.tokenVersion, initialTokenVersion + 1);
        assert.equal(await admin.comparePassword(process.env.ADMIN_PASSWORD), true);

        server = app.listen(0);
        await new Promise((resolve) => server.once('listening', resolve));
        const baseUrl = `http://127.0.0.1:${server.address().port}`;

        async function send(url, { method = 'GET', token, body } = {}) {
            const headers = {};
            if (body !== undefined) headers['content-type'] = 'application/json';
            if (token) headers.authorization = `Bearer ${token}`;
            const response = await fetch(`${baseUrl}${url}`, {
                method,
                headers,
                ...(body === undefined ? {} : { body: JSON.stringify(body) })
            });
            const text = await response.text();
            return {
                response,
                data: text && response.headers.get('content-type')?.includes('application/json')
                    ? JSON.parse(text)
                    : text
            };
        }

        const missingToken = await send('/api/orders');
        assert.equal(missingToken.response.status, 401);
        assert.equal((await send('/api/orders', {
            token: 'not-a-valid-jwt'
        })).response.status, 401);

        const adminLogin = await send('/api/auth/login', {
            method: 'POST',
            body: { email: admin.email, password: process.env.ADMIN_PASSWORD }
        });
        assert.equal(adminLogin.response.status, 200);
        assert.equal(adminLogin.data.data.user.role, 'admin');
        const adminToken = adminLogin.data.data.token;
        assert.equal((await send('/api/admin/staff')).response.status, 401);

        const customerRegistration = await send('/api/auth/register', {
            method: 'POST',
            body: {
                name: 'Query Customer',
                email: 'customer@example.test',
                phone: '+919876543210',
                password: 'CustomerPassword123!',
                role: 'admin'
            }
        });
        assert.equal(customerRegistration.response.status, 201);
        const customerId = customerRegistration.data.data.user.id;
        assert.equal(customerRegistration.data.data.user.role, 'customer');
        assert.equal(customerRegistration.data.data.user.phone, '+919876543210');
        const customerLogin = await send('/api/auth/login', {
            method: 'POST',
            body: { email: 'customer@example.test', password: 'CustomerPassword123!' }
        });
        assert.equal(customerLogin.response.status, 200);
        assert.equal(customerLogin.data.data.user.role, 'customer');
        const customerToken = customerLogin.data.data.token;
        assert.equal((await send('/api/deliveries', {
            token: customerToken
        })).response.status, 403);
        assert.equal((await send('/api/deliveries/507f1f77bcf86cd799439011', {
            token: customerToken
        })).response.status, 403);

        const emptyStaffList = await send('/api/admin/staff', { token: adminToken });
        assert.equal(emptyStaffList.response.status, 200);
        assert.deepEqual(emptyStaffList.data.data, []);
        const invalidStaff = await send('/api/admin/staff', {
            method: 'POST', token: adminToken, body: { name: 'Incomplete' }
        });
        assert.equal(invalidStaff.response.status, 400);
        const unauthorizedStaffList = await send('/api/admin/staff', {
            token: customerToken
        });
        assert.equal(unauthorizedStaffList.response.status, 403);
        const unauthorizedStaffCreate = await send('/api/admin/staff', {
            method: 'POST',
            token: customerToken,
            body: {
                name: 'Forbidden Staff',
                email: 'forbidden-staff@example.test',
                phone: '+919876543216',
                password: 'ForbiddenPassword123!'
            }
        });
        assert.equal(unauthorizedStaffCreate.response.status, 403);
        const staffCreate = await send('/api/admin/staff', {
            method: 'POST',
            token: adminToken,
            body: {
                name: 'Delivery Staff',
                email: 'staff@example.test',
                phone: '+919876543212',
                password: 'StaffPassword123!',
                role: 'admin'
            }
        });
        assert.equal(staffCreate.response.status, 201);
        const staff = staffCreate.data.data;
        assert.equal(staff.role, 'delivery');
        assert.equal(staff.isActive, true);
        assert.equal('password' in staff, false);
        assert.equal((await send('/api/admin/staff', {
            method: 'POST',
            token: adminToken,
            body: {
                name: 'Duplicate Staff',
                email: 'staff@example.test',
                phone: '+919876543217',
                password: 'AnotherPassword123!'
            }
        })).response.status, 409);
        const listedStaff = await send('/api/admin/staff', { token: adminToken });
        assert.equal(listedStaff.response.status, 200);
        assert.equal(listedStaff.data.data.length, 1);
        assert.equal(String(listedStaff.data.data[0]._id), String(staff._id));
        const staffLogin = await send('/api/auth/login', {
            method: 'POST',
            body: { email: staff.email, password: 'StaffPassword123!' }
        });
        assert.equal(staffLogin.response.status, 200);
        assert.equal(staffLogin.data.data.user.role, 'delivery');
        const staffToken = staffLogin.data.data.token;
        assert.equal((await send('/api/admin/staff', {
            token: staffToken
        })).response.status, 403);

        const duplicateRegistration = await send('/api/auth/register', {
            method: 'POST',
            body: {
                name: 'Duplicate',
                email: 'CUSTOMER@example.test',
                phone: '+919876543210',
                password: 'CustomerPassword123!'
            }
        });
        assert.equal(duplicateRegistration.response.status, 409);

        const unauthorizedServiceCreate = await send('/api/services', {
            method: 'POST', token: customerToken,
            body: { serviceName: 'No Permission' }
        });
        assert.equal(unauthorizedServiceCreate.response.status, 403);

        const serviceCreate = await send('/api/services', {
            method: 'POST', token: adminToken,
            body: { serviceName: 'Washing', description: 'Clothes washing' }
        });
        assert.equal(serviceCreate.response.status, 201);
        const serviceId = serviceCreate.data.data._id;
        const invalidService = await send('/api/services', {
            method: 'POST', token: adminToken, body: {}
        });
        assert.equal(invalidService.response.status, 400);
        assert.equal((await send(`/api/services/${serviceId}`)).response.status, 200);
        const serviceUpdate = await send(`/api/services/${serviceId}`, {
            method: 'PUT', token: adminToken,
            body: { description: 'Updated washing description' }
        });
        assert.equal(serviceUpdate.response.status, 200);

        const priceCreate = await send('/api/garment-prices', {
            method: 'POST', token: adminToken,
            body: {
                category: 'Clothing',
                garmentName: 'Shirt',
                service: serviceId,
                price: 20
            }
        });
        assert.equal(priceCreate.response.status, 201);
        const priceId = priceCreate.data.data._id;
        assert.equal(priceCreate.data.data.category, 'Clothing');
        assert.equal(priceCreate.data.data.isActive, true);
        assert.equal(priceCreate.data.data.service.serviceName, 'Washing');
        const priceUpdate = await send(`/api/garment-prices/${priceId}`, {
            method: 'PUT', token: adminToken,
            body: { price: 22 }
        });
        assert.equal(priceUpdate.response.status, 200);
        assert.equal(priceUpdate.data.data.price, 22);
        await send(`/api/garment-prices/${priceId}`, {
            method: 'PUT', token: adminToken, body: { price: 20 }
        });
        assert.equal((await send('/api/garment-prices/manage', {
            token: customerToken
        })).response.status, 403);
        assert.equal((await send('/api/garment-prices/manage', {
            token: adminToken
        })).response.status, 200);
        const deactivatedPrice = await send(`/api/garment-prices/${priceId}`, {
            method: 'PUT', token: adminToken, body: { isActive: false }
        });
        assert.equal(deactivatedPrice.response.status, 200);
        assert.equal((await send('/api/garment-prices/details')).data.data.length, 0);
        const reactivatedPrice = await send(`/api/garment-prices/${priceId}`, {
            method: 'PUT', token: adminToken, body: { isActive: true }
        });
        assert.equal(reactivatedPrice.response.status, 200);
        assert.equal((await send('/api/garment-prices/details')).data.data.length, 1);
        const duplicatePrice = await send('/api/garment-prices', {
            method: 'POST', token: adminToken,
            body: { garmentName: 'Shirt', service: serviceId, price: 21 }
        });
        assert.equal(duplicatePrice.response.status, 409);
        const secondPriceCreate = await send('/api/garment-prices', {
            method: 'POST', token: adminToken,
            body: {
                category: 'Clothing',
                garmentName: 'Pant',
                service: serviceId,
                price: 5
            }
        });
        assert.equal(secondPriceCreate.response.status, 201);
        const secondPriceId = secondPriceCreate.data.data._id;

        const slotDate = new Date(Date.now() + 3 * 86400000);
        const slotCreate = await send('/api/pickup-slots', {
            method: 'POST', token: adminToken,
            body: {
                slotDate: slotDate.toISOString(),
                startTime: '09:00',
                endTime: '11:00',
                capacity: 10
            }
        });
        assert.equal(slotCreate.response.status, 201);
        const slotId = slotCreate.data.data._id;
        assert.equal((await send(`/api/pickup-slots/${slotId}`)).response.status, 200);
        assert.equal((await send('/api/pickup-slots/manage', {
            token: customerToken
        })).response.status, 403);
        assert.equal((await send('/api/pickup-slots/manage', {
            token: adminToken
        })).response.status, 200);
        const pastSlot = await send('/api/pickup-slots', {
            method: 'POST', token: adminToken,
            body: {
                slotDate: new Date(Date.now() - 86400000).toISOString(),
                startTime: '09:00',
                endTime: '11:00',
                capacity: 2
            }
        });
        assert.equal(pastSlot.response.status, 400);
        const extraSlotCreate = await send('/api/pickup-slots', {
            method: 'POST', token: adminToken,
            body: {
                slotDate: slotDate.toISOString(),
                startTime: '12:00',
                endTime: '14:00',
                capacity: 3
            }
        });
        assert.equal(extraSlotCreate.response.status, 201);
        const extraSlotId = extraSlotCreate.data.data._id;
        const slotUpdate = await send(`/api/pickup-slots/${extraSlotId}`, {
            method: 'PUT', token: adminToken,
            body: { capacity: 4 }
        });
        assert.equal(slotUpdate.response.status, 200);
        const inactiveSlotCreate = await send('/api/pickup-slots', {
            method: 'POST', token: adminToken,
            body: {
                slotDate: slotDate.toISOString(),
                startTime: '15:00',
                endTime: '16:00',
                capacity: 2,
                isActive: false
            }
        });
        assert.equal(inactiveSlotCreate.response.status, 201);
        const availableSlots = await send('/api/pickup-slots/available');
        assert.equal(availableSlots.response.status, 200);
        assert.equal(availableSlots.data.data.length, 2);
        assert.ok(availableSlots.data.data.every((slot) =>
            new Date(`${slot.slotDate.slice(0, 10)}T${slot.startTime}:00+05:30`) > new Date()
        ));
        await send(`/api/garment-prices/${priceId}`, {
            method: 'PUT', token: adminToken, body: { isActive: false }
        });
        const inactivePriceBooking = await send('/api/orders', {
            method: 'POST', token: customerToken,
            body: {
                pickupSlot: slotId,
                pickupAddress: 'Inactive price test address',
                items: [{ garmentPrice: priceId, quantity: 1 }]
            }
        });
        assert.equal(inactivePriceBooking.response.status, 400);
        await send(`/api/garment-prices/${priceId}`, {
            method: 'PUT', token: adminToken, body: { isActive: true }
        });

        const invalidOrder = await send('/api/orders', {
            method: 'POST', token: customerToken,
            body: {
                pickupSlot: slotId,
                pickupAddress: 'Test address',
                totalAmount: 1,
                items: [{ garmentPrice: priceId, quantity: 2 }]
            }
        });
        assert.equal(invalidOrder.response.status, 400);

        const firstOrderResult = await send('/api/orders', {
            method: 'POST', token: customerToken,
            body: {
                pickupSlot: slotId,
                pickupAddress: 'Test address',
                items: [
                    { garmentPrice: priceId, quantity: 2 },
                    { garmentPrice: secondPriceId, quantity: 1 }
                ]
            }
        });
        assert.equal(firstOrderResult.response.status, 201);
        const firstOrder = firstOrderResult.data.data;
        const firstOrderId = firstOrder._id;
        const pickupDay = slotDate.toISOString().slice(0, 10);
        assert.equal(firstOrder.totalAmount, 45);
        assert.equal(
            new Date(firstOrder.pickupTime).toISOString(),
            new Date(`${pickupDay}T09:00:00+05:30`).toISOString()
        );
        assert.equal(firstOrder.items.length, 2);
        assert.equal(firstOrder.items[0].garmentPrice.service.serviceName, 'Washing');
        const rescheduleBookedSlot = await send(`/api/pickup-slots/${slotId}`, {
            method: 'PUT', token: adminToken, body: { startTime: '10:00' }
        });
        assert.equal(rescheduleBookedSlot.response.status, 409);

        const duplicateBooking = await send('/api/orders', {
            method: 'POST', token: customerToken,
            body: {
                pickupSlot: slotId,
                pickupAddress: 'Duplicate test address',
                items: [{ garmentPrice: priceId, quantity: 1 }]
            }
        });
        assert.equal(duplicateBooking.response.status, 409);

        const secondOrderResult = await send('/api/orders', {
            method: 'POST', token: customerToken,
            body: {
                pickupSlot: extraSlotId,
                pickupAddress: 'Second test address',
                items: [{ garmentPrice: priceId, quantity: 3 }]
            }
        });
        assert.equal(secondOrderResult.response.status, 201);
        const secondOrderId = secondOrderResult.data.data._id;
        assert.equal(secondOrderResult.data.data.totalAmount, 60);

        const queryChecks = [
            [`/api/orders?status=Pending&page=1&limit=1`, 2],
            [`/api/orders?search=${encodeURIComponent(firstOrder.orderNumber.toLowerCase())}`, 1],
            ['/api/orders?search=query%20customer', 2],
            [`/api/orders?customer=${customerId}`, 2],
            ['/api/orders?serviceType=wAsHiNg', 2],
            [`/api/orders?startDate=${pickupDay}&endDate=${pickupDay}`, 2],
            [`/api/orders?status=Pending&serviceType=Washing&startDate=${pickupDay}&endDate=${pickupDay}&page=1&limit=10`, 2]
        ];
        for (const [url, expected] of queryChecks) {
            const result = await send(url, { token: customerToken });
            assert.equal(result.response.status, 200, url);
            assert.equal(result.data.data.pagination.total, expected, url);
        }
        const sorted = await send(
            '/api/orders?sortBy=totalAmount&order=desc&page=1&limit=2',
            { token: customerToken }
        );
        assert.equal(sorted.response.status, 200);
        assert.equal(sorted.data.data.orders[0].totalAmount, 60);
        assert.equal((await send(`/api/orders/${secondOrderId}`, {
            token: customerToken
        })).response.status, 200);
        const invalidPage = await send('/api/orders?page=0', { token: customerToken });
        assert.equal(invalidPage.response.status, 400);

        const ownDetails = await send(`/api/orders/${firstOrderId}/details`, {
            token: customerToken
        });
        assert.equal(ownDetails.response.status, 200);
        const otherCustomer = await send('/api/auth/register', {
            method: 'POST',
            body: {
                name: 'Other Customer',
                email: 'other@example.test',
                phone: '+919876543211',
                password: 'OtherPassword123!'
            }
        });
        const raceSlotCreate = await send('/api/pickup-slots', {
            method: 'POST', token: adminToken,
            body: {
                slotDate: slotDate.toISOString(),
                startTime: '18:00',
                endTime: '20:00',
                capacity: 1
            }
        });
        assert.equal(raceSlotCreate.response.status, 201);
        const raceSlotId = raceSlotCreate.data.data._id;
        const raceResults = await Promise.all([
            send('/api/orders', {
                method: 'POST', token: customerToken,
                body: {
                    pickupSlot: raceSlotId,
                    pickupAddress: 'Concurrent first address',
                    items: [{ garmentPrice: priceId, quantity: 1 }]
                }
            }),
            send('/api/orders', {
                method: 'POST', token: otherCustomer.data.data.token,
                body: {
                    pickupSlot: raceSlotId,
                    pickupAddress: 'Concurrent second address',
                    items: [{ garmentPrice: priceId, quantity: 1 }]
                }
            })
        ]);
        assert.deepEqual(
            raceResults.map((result) => result.response.status).sort(),
            [201, 409]
        );
        const raceOrderId = raceResults.find(
            (result) => result.response.status === 201
        ).data.data._id;
        const fullSlotCreate = await send('/api/pickup-slots', {
            method: 'POST', token: adminToken,
            body: {
                slotDate: slotDate.toISOString(),
                startTime: '16:00',
                endTime: '18:00',
                capacity: 1
            }
        });
        assert.equal(fullSlotCreate.response.status, 201);
        const fullSlotId = fullSlotCreate.data.data._id;
        const lastCapacityBooking = await send('/api/orders', {
            method: 'POST', token: customerToken,
            body: {
                pickupSlot: fullSlotId,
                pickupAddress: 'Capacity test address',
                items: [{ garmentPrice: priceId, quantity: 1 }]
            }
        });
        assert.equal(lastCapacityBooking.response.status, 201);
        const overCapacityBooking = await send('/api/orders', {
            method: 'POST', token: otherCustomer.data.data.token,
            body: {
                pickupSlot: fullSlotId,
                pickupAddress: 'Over capacity test address',
                items: [{ garmentPrice: priceId, quantity: 1 }]
            }
        });
        assert.equal(overCapacityBooking.response.status, 409);
        const crossOwner = await send(`/api/orders/${firstOrderId}`, {
            token: otherCustomer.data.data.token
        });
        assert.equal(crossOwner.response.status, 404);

        const adminItemCreate = await send('/api/order-items', {
            method: 'POST', token: adminToken,
            body: { order: secondOrderId, garmentPrice: priceId, quantity: 1 }
        });
        assert.equal(adminItemCreate.response.status, 201);
        const itemId = adminItemCreate.data.data._id;
        assert.equal((await send('/api/order-items', {
            token: adminToken
        })).response.status, 200);
        assert.equal((await send(`/api/order-items/${itemId}`, {
            token: adminToken
        })).response.status, 200);
        const itemUpdate = await send(`/api/order-items/${itemId}`, {
            method: 'PUT', token: adminToken,
            body: { garmentPrice: priceId, quantity: 2 }
        });
        assert.equal(itemUpdate.response.status, 200);
        assert.equal((await Order.findById(secondOrderId)).totalAmount, 100);

        const deliveryCreate = await send('/api/deliveries', {
            method: 'POST', token: adminToken,
            body: { order: firstOrderId, deliveryStaff: staff._id }
        });
        assert.equal(deliveryCreate.response.status, 201);
        const deliveryId = deliveryCreate.data.data._id;
        const inactiveStaff = await send('/api/users', {
            method: 'POST', token: adminToken,
            body: {
                name: 'Inactive Delivery Staff',
                email: 'inactive-staff@example.test',
                phone: '+919876543215',
                password: 'InactiveStaff123!',
                role: 'delivery',
                isActive: false
            }
        });
        assert.equal(inactiveStaff.response.status, 201);
        const inactiveAssignment = await send('/api/deliveries', {
            method: 'POST', token: adminToken,
            body: { order: secondOrderId, deliveryStaff: inactiveStaff.data.data._id }
        });
        assert.equal(inactiveAssignment.response.status, 400);
        assert.equal((await send(`/api/users/${inactiveStaff.data.data._id}`, {
            method: 'DELETE', token: adminToken
        })).response.status, 204);
        assert.equal((await send('/api/deliveries', {
            token: adminToken
        })).response.status, 200);
        const assignedOrders = await send('/api/orders', { token: staffToken });
        assert.equal(assignedOrders.data.data.pagination.total, 1);
        const deliveryDetails = await send(`/api/deliveries/${deliveryId}`, {
            token: staffToken
        });
        assert.equal(deliveryDetails.response.status, 200);

        const confirmOrder = await send(`/api/orders/${firstOrderId}`, {
            method: 'PUT', token: adminToken, body: { status: 'Confirmed' }
        });
        assert.equal(confirmOrder.response.status, 200);
        const pickedUp = await send(`/api/deliveries/${deliveryId}`, {
            method: 'PUT', token: staffToken, body: { status: 'picked_up' }
        });
        assert.equal(pickedUp.response.status, 200);
        await send(`/api/orders/${firstOrderId}`, {
            method: 'PUT', token: adminToken, body: { status: 'Processing' }
        });
        await send(`/api/orders/${firstOrderId}`, {
            method: 'PUT', token: adminToken, body: { status: 'Ready for Delivery' }
        });
        const inTransit = await send(`/api/deliveries/${deliveryId}`, {
            method: 'PUT', token: staffToken, body: { status: 'in_transit' }
        });
        assert.equal(inTransit.response.status, 200);
        const outForDelivery = await send(`/api/orders/${firstOrderId}`, {
            method: 'GET', token: customerToken
        });
        assert.equal(outForDelivery.data.data.status, 'Out for Delivery');
        const delivered = await send(`/api/deliveries/${deliveryId}`, {
            method: 'PUT', token: staffToken, body: { status: 'delivered' }
        });
        assert.equal(delivered.response.status, 200);

        const invoice = await send(`/api/orders/${firstOrderId}/invoice`, {
            token: customerToken
        });
        assert.equal(invoice.response.status, 200);
        assert.match(invoice.response.headers.get('content-type'), /application\/pdf/);
        assert.match(invoice.data, /^%PDF-/);
        assert.equal((await send(`/api/orders/${firstOrderId}/invoice`, {
            token: otherCustomer.data.data.token
        })).response.status, 404);
        assert.equal((await send(`/api/orders/${firstOrderId}/invoice`, {
            token: staffToken
        })).response.status, 403);

        const workload = await send(
            `/api/reports/daily-workload?date=${pickupDay}`,
            { token: adminToken }
        );
        assert.equal(workload.response.status, 200);
        assert.deepEqual(workload.data.data.summary, [
            { service: 'Washing', totalGarments: 10 }
        ]);
        assert.equal((await send(
            `/api/reports/daily-workload?date=${pickupDay}`,
            { token: customerToken }
        )).response.status, 403);
        assert.equal((await send(
            '/api/reports/daily-workload?date=2026-02-31',
            { token: adminToken }
        )).response.status, 400);
        assert.equal((await send('/api/users', {
            token: staffToken
        })).response.status, 403);

        const profileUpdate = await send('/api/auth/profile', {
            method: 'PUT',
            token: customerToken,
            body: { name: 'Updated Query Customer', phone: '+91 98765 43216' }
        });
        assert.equal(profileUpdate.response.status, 200);
        assert.equal(profileUpdate.data.data.user.role, 'customer');
        assert.equal(profileUpdate.data.data.user.phone, '+919876543216');
        assert.equal((await send('/api/auth/profile', {
            method: 'PUT',
            token: customerToken,
            body: { role: 'admin' }
        })).response.status, 400);

        const cancel = await send(`/api/orders/${secondOrderId}/cancel`, {
            method: 'POST', token: customerToken, body: {}
        });
        assert.equal(cancel.response.status, 200);

        const itemDelete = await send(`/api/order-items/${itemId}`, {
            method: 'DELETE', token: adminToken
        });
        assert.equal(itemDelete.response.status, 204);
        assert.equal((await Order.findById(secondOrderId)).totalAmount, 60);

        const userCreate = await send('/api/users', {
            method: 'POST', token: adminToken,
            body: {
                name: 'Managed User',
                email: 'managed@example.test',
                phone: '+919876543213',
                password: 'ManagedPassword123!',
                role: 'customer'
            }
        });
        assert.equal(userCreate.response.status, 201);
        const managedUserId = userCreate.data.data._id;
        const managedStaff = await send('/api/users', {
            method: 'POST', token: adminToken,
            body: {
                name: 'Managed Delivery Staff',
                email: 'managed-staff@example.test',
                phone: '+919876543214',
                password: 'ManagedStaff123!',
                role: 'delivery'
            }
        });
        assert.equal(managedStaff.response.status, 201);
        assert.equal(managedStaff.data.data.role, 'delivery');
        assert.equal(managedStaff.data.data.phone, '+919876543214');
        const managedStaffLogin = await send('/api/auth/login', {
            method: 'POST',
            body: {
                email: 'managed-staff@example.test',
                password: 'ManagedStaff123!'
            }
        });
        assert.equal(managedStaffLogin.response.status, 200);
        const managedStaffToken = managedStaffLogin.data.data.token;
        const deactivatedStaff = await send(
            `/api/users/${managedStaff.data.data._id}`,
            { method: 'PUT', token: adminToken, body: { isActive: false } }
        );
        assert.equal(deactivatedStaff.response.status, 200);
        assert.equal(deactivatedStaff.data.data.isActive, false);
        assert.equal((await send('/api/auth/profile', {
            token: managedStaffToken
        })).response.status, 401);
        assert.equal((await send('/api/auth/login', {
            method: 'POST',
            body: {
                email: 'managed-staff@example.test',
                password: 'ManagedStaff123!'
            }
        })).response.status, 401);
        const reactivatedStaff = await send(
            `/api/users/${managedStaff.data.data._id}`,
            { method: 'PUT', token: adminToken, body: { isActive: true } }
        );
        assert.equal(reactivatedStaff.response.status, 200);
        assert.equal((await send('/api/auth/login', {
            method: 'POST',
            body: {
                email: 'managed-staff@example.test',
                password: 'ManagedStaff123!'
            }
        })).response.status, 200);
        assert.equal((await send(`/api/users/${managedStaff.data.data._id}`, {
            method: 'DELETE', token: adminToken
        })).response.status, 204);
        assert.equal((await send('/api/users', {
            token: adminToken
        })).response.status, 200);
        assert.equal((await send(`/api/users/${managedUserId}`, {
            token: adminToken
        })).response.status, 200);
        assert.equal((await send(`/api/users/${managedUserId}`, {
            method: 'PUT', token: adminToken, body: { name: 'Renamed User' }
        })).response.status, 200);
        assert.equal((await send(`/api/users/${managedUserId}`, {
            method: 'DELETE', token: adminToken
        })).response.status, 204);

        for (const id of [
            firstOrderId,
            secondOrderId,
            lastCapacityBooking.data.data._id,
            raceOrderId
        ]) {
            const removed = await send(`/api/orders/${id}`, {
                method: 'DELETE', token: adminToken
            });
            assert.equal(removed.response.status, 204);
        }
        assert.equal((await send(`/api/deliveries/${deliveryId}`, {
            method: 'DELETE', token: adminToken
        })).response.status, 404);
        assert.equal((await send(`/api/pickup-slots/${extraSlotId}`, {
            method: 'DELETE', token: adminToken
        })).response.status, 204);
        assert.equal((await send(`/api/pickup-slots/${fullSlotId}`, {
            method: 'DELETE', token: adminToken
        })).response.status, 204);
        assert.equal((await send(`/api/pickup-slots/${raceSlotId}`, {
            method: 'DELETE', token: adminToken
        })).response.status, 204);
        assert.equal((await send(`/api/pickup-slots/${inactiveSlotCreate.data.data._id}`, {
            method: 'DELETE', token: adminToken
        })).response.status, 204);

        assert.equal((await send(`/api/garment-prices/${priceId}`, {
            method: 'DELETE', token: adminToken
        })).response.status, 204);
        assert.equal((await send(`/api/garment-prices/${secondPriceId}`, {
            method: 'DELETE', token: adminToken
        })).response.status, 204);
        assert.equal((await send(`/api/services/${serviceId}`, {
            method: 'DELETE', token: adminToken
        })).response.status, 204);

        const logout = await send('/api/auth/logout', {
            method: 'POST', token: customerToken, body: {}
        });
        assert.equal(logout.response.status, 200);
        assert.equal((await send('/api/auth/profile', {
            token: customerToken
        })).response.status, 401);

        const expiredJwt = require('jsonwebtoken').sign(
            { role: 'admin', tokenVersion: admin.tokenVersion },
            process.env.JWT_SECRET,
            { subject: admin.id, expiresIn: -1 }
        );
        assert.equal((await send('/api/orders', { token: expiredJwt })).response.status, 401);

        assert.equal((await Delivery.countDocuments()), 0);
        assert.equal((await OrderItem.countDocuments()), 0);
    } finally {
        if (server) {
            await new Promise((resolve) => server.close(resolve));
        }
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
        await fs.rm(invoiceDirectory, { recursive: true, force: true });
        if (previousInvoiceDirectory === undefined) {
            delete process.env.INVOICE_DIRECTORY;
        } else {
            process.env.INVOICE_DIRECTORY = previousInvoiceDirectory;
        }
    }
});

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const test = require('node:test');

const mongoUri = process.env.MONGODB_TEST_URI;

test('MongoDB CRUD, ownership, populated references, and order queries', {
    skip: mongoUri ? false : 'Set MONGODB_TEST_URI to run MongoDB integration tests'
}, async () => {
    const databaseName = new URL(mongoUri).pathname.slice(1).split('?')[0];
    assert.match(databaseName, /^lg6_laundry_test_[a-z0-9_-]+$/i,
        'MongoDB integration tests require a dedicated lg6_laundry_test_* database');

    process.env.DATABASE_PHASE = 'mongodb';
    process.env.MONGODB_URI = mongoUri;
    process.env.JWT_SECRET = 'mongodb-integration-test-secret';
    process.env.NODE_ENV = 'test';

    const mongoose = require('mongoose');
    const app = require('../server');
    const { connectMongo } = require('../config/mongo');
    const User = require('../models/mongo/User');
    const Order = require('../models/mongo/Order');
    const OrderItem = require('../models/mongo/OrderItem');
    const Delivery = require('../models/mongo/Delivery');

    let server;
    const invoiceFiles = [];
    try {
        await connectMongo();
        await mongoose.connection.dropDatabase();
        await Promise.all(Object.values(mongoose.models).map((model) => model.init()));

        const admin = await User.create({
            name: 'Test Admin',
            email: 'admin@example.test',
            password: 'AdminPassword123!',
            role: 'admin'
        });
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
            body: { email: admin.email, password: 'AdminPassword123!' }
        });
        assert.equal(adminLogin.response.status, 200);
        const adminToken = adminLogin.data.data.token;

        const customerRegistration = await send('/api/auth/register', {
            method: 'POST',
            body: {
                name: 'Query Customer',
                email: 'customer@example.test',
                password: 'CustomerPassword123!',
                role: 'admin'
            }
        });
        assert.equal(customerRegistration.response.status, 201);
        const customerToken = customerRegistration.data.data.token;
        const customerId = customerRegistration.data.data.user.id;
        assert.equal(customerRegistration.data.data.user.role, 'customer');

        const duplicateRegistration = await send('/api/auth/register', {
            method: 'POST',
            body: {
                name: 'Duplicate',
                email: 'CUSTOMER@example.test',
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
            body: { garmentName: 'Shirt', service: serviceId, price: 20 }
        });
        assert.equal(priceCreate.response.status, 201);
        const priceId = priceCreate.data.data._id;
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
        assert.equal((await send('/api/garment-prices/details')).response.status, 200);
        const duplicatePrice = await send('/api/garment-prices', {
            method: 'POST', token: adminToken,
            body: { garmentName: 'Shirt', service: serviceId, price: 21 }
        });
        assert.equal(duplicatePrice.response.status, 409);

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
        const extraSlotCreate = await send('/api/pickup-slots', {
            method: 'POST', token: adminToken,
            body: {
                slotDate: new Date(Date.now() + 4 * 86400000).toISOString(),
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
                items: [{ garmentPrice: priceId, quantity: 2 }]
            }
        });
        assert.equal(firstOrderResult.response.status, 201);
        const firstOrder = firstOrderResult.data.data;
        const firstOrderId = firstOrder._id;
        const pickupDay = slotDate.toISOString().slice(0, 10);
        assert.equal(firstOrder.totalAmount, 40);
        assert.equal(firstOrder.items[0].garmentPrice.service.serviceName, 'Washing');

        const secondOrderResult = await send('/api/orders', {
            method: 'POST', token: customerToken,
            body: {
                pickupSlot: slotId,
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
                password: 'OtherPassword123!'
            }
        });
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

        const staff = await User.create({
            name: 'Delivery Staff',
            email: 'staff@example.test',
            password: 'StaffPassword123!',
            role: 'delivery_staff'
        });
        const deliveryCreate = await send('/api/deliveries', {
            method: 'POST', token: adminToken,
            body: { order: firstOrderId, deliveryStaff: staff.id }
        });
        assert.equal(deliveryCreate.response.status, 201);
        const deliveryId = deliveryCreate.data.data._id;
        assert.equal((await send('/api/deliveries', {
            token: adminToken
        })).response.status, 200);
        const staffLogin = await send('/api/auth/login', {
            method: 'POST',
            body: { email: staff.email, password: 'StaffPassword123!' }
        });
        assert.equal(staffLogin.response.status, 200);
        const staffToken = staffLogin.data.data.token;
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
        assert.match(invoice.data, /Invoice: INV-ORD-/);
        invoiceFiles.push(path.join(__dirname, '..', 'invoices', `invoice-${firstOrderId}.txt`));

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
                password: 'ManagedPassword123!',
                role: 'customer'
            }
        });
        assert.equal(userCreate.response.status, 201);
        const managedUserId = userCreate.data.data._id;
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

        for (const id of [firstOrderId, secondOrderId]) {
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

        assert.equal((await send(`/api/garment-prices/${priceId}`, {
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
        for (const file of invoiceFiles) {
            await fs.unlink(file).catch((error) => {
                if (error.code !== 'ENOENT') throw error;
            });
        }
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    }
});

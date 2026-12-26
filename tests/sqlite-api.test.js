const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { after, before, test } = require('node:test');

let app;
let db;
let server;
let baseUrl;
let tempDirectory;
let customerToken;
let adminToken;
let otherCustomerToken;
let orderId;
let reportDate;
let previousInvoiceDirectory;

async function request(url, options = {}) {
    return fetch(`${baseUrl}${url}`, options);
}

function jsonOptions(method, token, body) {
    const headers = { 'content-type': 'application/json' };
    if (token) headers.authorization = `Bearer ${token}`;
    return {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
    };
}

async function register(email, name, role) {
    const response = await request(
        '/api/auth/register',
        jsonOptions('POST', null, {
            name, email, phone: '+919876543210', password: 'TestPass123!',
            ...(role ? { role } : {})
        })
    );
    const body = await response.json();
    assert.equal(response.status, 201);
    return body.data.token;
}

before(async () => {
    tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'lg6-laundry-test-'));
    previousInvoiceDirectory = process.env.INVOICE_DIRECTORY;
    process.env.INVOICE_DIRECTORY = path.join(tempDirectory, 'invoices');
    process.env.NODE_ENV = 'test';
    process.env.SQLITE_PATH = path.join(tempDirectory, 'test.sqlite');
    process.env.JWT_SECRET = 'test-only-secret-with-sufficient-length';
    process.env.DATABASE_PHASE = 'sqlite';

    app = require('../server');
    db = require('../database/sqlite');
    const service = db.prepare(`
        INSERT INTO services (service_name, description)
        VALUES ('Washing', 'Test washing')
    `).run();
    db.prepare(`
        INSERT INTO garment_prices (garment_name, service_id, price)
        VALUES ('Shirt', ?, 20)
    `).run(service.lastInsertRowid);
    db.prepare(`
        INSERT INTO pickup_slots (slot_date, start_time, end_time, capacity)
        VALUES ('2099-12-24', '09:00', '11:00', 10)
    `).run();

    const bcrypt = require('bcrypt');
    const passwordHash = await bcrypt.hash('AdminPass123!', 4);
    db.prepare(`
        INSERT INTO users (name, email, password, role)
        VALUES ('Test Admin', 'admin@example.test', ?, 'admin')
    `).run(passwordHash);

    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
    if (server) {
        await new Promise((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
        });
    }
    if (db) db.close();
    if (tempDirectory) {
        await fs.rm(tempDirectory, { recursive: true, force: true });
    }
    if (previousInvoiceDirectory === undefined) {
        delete process.env.INVOICE_DIRECTORY;
    } else {
        process.env.INVOICE_DIRECTORY = previousInvoiceDirectory;
    }
});

test('health endpoint and registered authentication flows', async () => {
    const health = await request('/');
    assert.equal(health.status, 200);
    assert.equal((await health.json()).success, true);

    customerToken = await register('customer@example.test', 'Test Customer', 'admin');
    const duplicate = await request(
        '/api/auth/register',
        jsonOptions('POST', null, {
            name: 'Another Customer',
            email: 'CUSTOMER@example.test',
            phone: '+919876543210',
            password: 'TestPass123!'
        })
    );
    assert.equal(duplicate.status, 409);

    const login = await request(
        '/api/auth/login',
        jsonOptions('POST', null, {
            email: 'customer@example.test',
            password: 'TestPass123!'
        })
    );
    assert.equal(login.status, 200);
    assert.ok((await login.json()).data.token);

    const wrongPassword = await request(
        '/api/auth/login',
        jsonOptions('POST', null, {
            email: 'customer@example.test',
            password: 'not-the-password'
        })
    );
    assert.equal(wrongPassword.status, 401);

    otherCustomerToken = await register('other@example.test', 'Other Customer');
    const adminLogin = await request(
        '/api/auth/login',
        jsonOptions('POST', null, {
            email: 'admin@example.test',
            password: 'AdminPass123!'
        })
    );
    assert.equal(adminLogin.status, 200);
    adminToken = (await adminLogin.json()).data.token;
});

test('authentication and role checks protect routes', async () => {
    const missing = await request('/api/orders/999/details');
    assert.equal(missing.status, 401);

    const invalid = await request('/api/orders', {
        headers: { authorization: 'Bearer invalid-token' }
    });
    assert.equal(invalid.status, 401);

    const expiredToken = require('jsonwebtoken').sign(
        { role: 'customer' },
        process.env.JWT_SECRET,
        { subject: '2', jwtid: 'expired-test-token', expiresIn: -1 }
    );
    const expired = await request('/api/auth/profile', {
        headers: { authorization: `Bearer ${expiredToken}` }
    });
    assert.equal(expired.status, 401);
    assert.equal((await expired.json()).message, 'Authentication token has expired');

    const denied = await request(
        '/api/services',
        jsonOptions('POST', customerToken, {
            service_name: 'Customer Cannot Add',
            description: ''
        })
    );
    assert.equal(denied.status, 403);

    const profile = await request('/api/auth/profile', {
        headers: { authorization: `Bearer ${customerToken}` }
    });
    assert.equal(profile.status, 200);
    assert.equal((await profile.json()).data.role, 'customer');
    const customerDeliveries = await request('/api/deliveries', {
        headers: { authorization: `Bearer ${customerToken}` }
    });
    assert.equal(customerDeliveries.status, 403);
    const updatedProfile = await request('/api/auth/profile', jsonOptions(
        'PUT',
        customerToken,
        { name: 'Updated Customer', phone: '+91 98765 43216' }
    ));
    assert.equal(updatedProfile.status, 200);
    const updatedProfileData = (await updatedProfile.json()).data;
    assert.equal(updatedProfileData.name, 'Updated Customer');
    assert.equal(updatedProfileData.phone, '+919876543216');
    const attemptedRoleChange = await request('/api/auth/profile', jsonOptions(
        'PUT',
        customerToken,
        { role: 'admin' }
    ));
    assert.equal(attemptedRoleChange.status, 400);
});

test('JOIN endpoint works and unowned/missing order details return not found', async () => {
    const prices = await request('/api/garment-prices/details');
    assert.equal(prices.status, 200);
    assert.equal((await prices.json()).data[0].service_name, 'Washing');

    const missing = await request('/api/orders/999/details', {
        headers: { authorization: `Bearer ${adminToken}` }
    });
    assert.equal(missing.status, 404);
    assert.equal((await missing.json()).message, 'Order not found');
});

test('order totals come from stored prices and details enforce ownership', async () => {
    const rejectedTotal = await request(
        '/api/orders',
        jsonOptions('POST', customerToken, {
            pickup_slot_id: 1,
            pickup_address: 'Test address',
            total_amount: 1,
            items: [{ garment_price_id: 1, quantity: 2 }]
        })
    );
    assert.equal(rejectedTotal.status, 400);

    const created = await request(
        '/api/orders',
        jsonOptions('POST', customerToken, {
            pickup_slot_id: 1,
            pickup_address: 'Test address',
            items: [{ garment_price_id: 1, quantity: 2 }]
        })
    );
    assert.equal(created.status, 201);
    const order = (await created.json()).data;
    orderId = order.id;
    assert.equal(order.total_amount, 40);
    assert.equal(order.status, 'Pending');
    assert.equal(order.items[0].item_total, 40);
    const details = await request(`/api/orders/${orderId}/details`, {
        headers: { authorization: `Bearer ${customerToken}` }
    });
    assert.equal(details.status, 200);
    reportDate = (await details.json()).data.slot_date;

    const otherOwner = await request(`/api/orders/${orderId}/details`, {
        headers: { authorization: `Bearer ${otherCustomerToken}` }
    });
    assert.equal(otherOwner.status, 404);

    const invalidTransition = await request(
        `/api/orders/${orderId}`,
        jsonOptions('PUT', adminToken, { status: 'Delivered' })
    );
    assert.equal(invalidTransition.status, 400);
});

test('admin CRUD, order-item repricing, and assigned delivery progress work', async () => {
    const userCreate = await request(
        '/api/users',
        jsonOptions('POST', adminToken, {
            name: 'Temporary Staff',
            email: 'staff@example.test',
            phone: '+919876543211',
            password: 'StaffPass123!',
            role: 'delivery'
        })
    );
    assert.equal(userCreate.status, 201);
    const staff = (await userCreate.json()).data;
    assert.equal(staff.role, 'delivery_staff');
    const storedStaffPassword = db.prepare(
        'SELECT password FROM users WHERE id = ?'
    ).get(staff.id).password;
    assert.notEqual(storedStaffPassword, 'StaffPass123!');
    const inactiveStaffResponse = await request(
        '/api/users',
        jsonOptions('POST', adminToken, {
            name: 'Inactive Staff',
            email: 'inactive-staff@example.test',
            phone: '+919876543215',
            password: 'InactivePass123!',
            role: 'delivery_staff',
            isActive: false
        })
    );
    assert.equal(inactiveStaffResponse.status, 201);
    const inactiveStaff = (await inactiveStaffResponse.json()).data;
    assert.equal((await request('/api/users', {
        headers: { authorization: `Bearer ${adminToken}` }
    })).status, 200);
    assert.equal((await request(`/api/users/${staff.id}`, {
        headers: { authorization: `Bearer ${adminToken}` }
    })).status, 200);

    const managedUserResponse = await request(
        '/api/users',
        jsonOptions('POST', adminToken, {
            name: 'Temporary Customer',
            email: 'temporary@example.test',
            phone: '+919876543212',
            password: 'Temporary123!',
            role: 'customer'
        })
    );
    assert.equal(managedUserResponse.status, 201);
    const managedUser = (await managedUserResponse.json()).data;
    const managedUpdate = await request(
        `/api/users/${managedUser.id}`,
        jsonOptions('PUT', adminToken, { name: 'Updated Temporary Customer' })
    );
    assert.equal(managedUpdate.status, 200);
    assert.equal((await request(`/api/users/${managedUser.id}`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${adminToken}` }
    })).status, 204);

    const serviceResponse = await request(
        '/api/services',
        jsonOptions('POST', adminToken, {
            service_name: 'Temporary Service',
            description: 'For CRUD testing'
        })
    );
    assert.equal(serviceResponse.status, 201);
    const service = (await serviceResponse.json()).data;
    assert.equal((await request(`/api/services/${service.id}`)).status, 200);
    assert.equal((await request(
        `/api/services/${service.id}`,
        jsonOptions('PUT', adminToken, {
            service_name: 'Temporary Service',
            description: 'Updated'
        })
    )).status, 200);

    const priceResponse = await request(
        '/api/garment-prices',
        jsonOptions('POST', adminToken, {
            garment_name: 'Test Garment',
            service_id: 1,
            price: 5
        })
    );
    assert.equal(priceResponse.status, 201);
    const price = (await priceResponse.json()).data;
    assert.equal((await request(`/api/garment-prices/${price.id}`)).status, 200);
    assert.equal((await request(
        `/api/garment-prices/${price.id}`,
        jsonOptions('PUT', adminToken, {
            garment_name: 'Test Garment',
            service_id: 1,
            price: 6
        })
    )).status, 200);
    await request(
        `/api/garment-prices/${price.id}`,
        jsonOptions('PUT', adminToken, {
            garment_name: 'Test Garment',
            service_id: 1,
            price: 5
        })
    );

    const slotResponse = await request(
        '/api/pickup-slots',
        jsonOptions('POST', adminToken, {
            slot_date: '2099-12-25',
            start_time: '10:00',
            end_time: '12:00',
            capacity: 4
        })
    );
    assert.equal(slotResponse.status, 201);
    const slot = (await slotResponse.json()).data;
    assert.equal((await request(`/api/pickup-slots/${slot.id}`)).status, 200);
    assert.equal((await request(
        `/api/pickup-slots/${slot.id}`,
        jsonOptions('PUT', adminToken, {
            slot_date: '2099-12-25',
            start_time: '10:00',
            end_time: '12:00',
            capacity: 5
        })
    )).status, 200);

    const itemResponse = await request(
        '/api/order-items',
        jsonOptions('POST', adminToken, {
            order_id: orderId,
            garment_price_id: price.id,
            quantity: 1
        })
    );
    assert.equal(itemResponse.status, 201);
    const item = (await itemResponse.json()).data;
    assert.equal(item.item_total, 5);
    assert.equal((await request('/api/order-items', {
        headers: { authorization: `Bearer ${adminToken}` }
    })).status, 200);
    assert.equal((await request(`/api/order-items/${item.id}`, {
        headers: { authorization: `Bearer ${customerToken}` }
    })).status, 200);
    const itemUpdate = await request(
        `/api/order-items/${item.id}`,
        jsonOptions('PUT', adminToken, {
            garment_price_id: price.id,
            quantity: 2
        })
    );
    assert.equal(itemUpdate.status, 200);
    const updatedOrder = await request(`/api/orders/${orderId}`, {
        headers: { authorization: `Bearer ${customerToken}` }
    });
    assert.equal((await updatedOrder.json()).data.total_amount, 50);
    assert.equal((await request(`/api/order-items/${item.id}`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${adminToken}` }
    })).status, 204);

    const confirm = await request(
        `/api/orders/${orderId}`,
        jsonOptions('PUT', adminToken, { status: 'Confirmed' })
    );
    assert.equal(confirm.status, 200);
    const deliveryResponse = await request(
        '/api/deliveries',
        jsonOptions('POST', adminToken, {
            order_id: orderId,
            delivery_staff_id: staff.id
        })
    );
    assert.equal(deliveryResponse.status, 201);
    const inactiveAssignment = await request(
        '/api/deliveries',
        jsonOptions('POST', adminToken, {
            order_id: orderId,
            delivery_staff_id: inactiveStaff.id
        })
    );
    assert.equal(inactiveAssignment.status, 400);
    const delivery = (await deliveryResponse.json()).data;
    assert.equal((await request('/api/deliveries', {
        headers: { authorization: `Bearer ${adminToken}` }
    })).status, 200);
    assert.equal((await request(`/api/deliveries/${delivery.id}`, {
        headers: { authorization: `Bearer ${adminToken}` }
    })).status, 200);

    const staffLogin = await request(
        '/api/auth/login',
        jsonOptions('POST', null, {
            email: 'staff@example.test',
            password: 'StaffPass123!'
        })
    );
    assert.equal(staffLogin.status, 200);
    const staffToken = (await staffLogin.json()).data.token;
    const assignedOrders = await request('/api/orders', {
        headers: { authorization: `Bearer ${staffToken}` }
    });
    assert.equal((await assignedOrders.json()).data.length, 1);
    const pickedUp = await request(
        `/api/deliveries/${delivery.id}`,
        jsonOptions('PUT', staffToken, { delivery_status: 'picked_up' })
    );
    assert.equal(pickedUp.status, 200);

    for (const status of ['Processing', 'Ready for Delivery']) {
        const update = await request(
            `/api/orders/${orderId}`,
            jsonOptions('PUT', adminToken, { status })
        );
        assert.equal(update.status, 200);
    }
    assert.equal((await request(
        `/api/deliveries/${delivery.id}`,
        jsonOptions('PUT', staffToken, { delivery_status: 'in_transit' })
    )).status, 200);
    assert.equal((await request(
        `/api/deliveries/${delivery.id}`,
        jsonOptions('PUT', staffToken, { delivery_status: 'delivered' })
    )).status, 200);
    const deactivatedStaff = await request(
        `/api/users/${staff.id}`,
        jsonOptions('PUT', adminToken, { isActive: false })
    );
    assert.equal(deactivatedStaff.status, 200);
    assert.equal((await deactivatedStaff.json()).data.isActive, false);
    assert.equal((await request('/api/auth/profile', {
        headers: { authorization: `Bearer ${staffToken}` }
    })).status, 401);
    assert.equal((await request('/api/auth/login', jsonOptions('POST', null, {
        email: 'staff@example.test',
        password: 'StaffPass123!'
    }))).status, 401);
    const reactivatedStaff = await request(
        `/api/users/${staff.id}`,
        jsonOptions('PUT', adminToken, { isActive: true })
    );
    assert.equal(reactivatedStaff.status, 200);
    assert.equal((await request('/api/auth/login', jsonOptions('POST', null, {
        email: 'staff@example.test',
        password: 'StaffPass123!'
    }))).status, 200);
    const finalOrder = await request(`/api/orders/${orderId}`, {
        headers: { authorization: `Bearer ${customerToken}` }
    });
    assert.equal((await finalOrder.json()).data.status, 'Delivered');

    assert.equal((await request(`/api/deliveries/${delivery.id}`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${adminToken}` }
    })).status, 204);
    assert.equal((await request(`/api/users/${staff.id}`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${adminToken}` }
    })).status, 204);
    assert.equal((await request(`/api/users/${inactiveStaff.id}`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${adminToken}` }
    })).status, 204);
    assert.equal((await request(`/api/pickup-slots/${slot.id}`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${adminToken}` }
    })).status, 204);
    assert.equal((await request(`/api/garment-prices/${price.id}`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${adminToken}` }
    })).status, 204);
    assert.equal((await request(`/api/services/${service.id}`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${adminToken}` }
    })).status, 204);
});

test('invoice and streamed workload report use the created order', async () => {
    const invoice = await request(`/api/orders/${orderId}/invoice`, {
        headers: { authorization: `Bearer ${customerToken}` }
    });
    assert.equal(invoice.status, 200);
    assert.match(invoice.headers.get('content-type'), /application\/pdf/);
    const invoiceBytes = Buffer.from(await invoice.arrayBuffer());
    assert.equal(invoiceBytes.toString('ascii', 0, 5), '%PDF-');

    const forbiddenInvoice = await request(`/api/orders/${orderId}/invoice`, {
        headers: { authorization: `Bearer ${otherCustomerToken}` }
    });
    assert.equal(forbiddenInvoice.status, 404);

    const report = await request(
        `/api/reports/daily-workload?date=${reportDate}`,
        { headers: { authorization: `Bearer ${adminToken}` } }
    );
    assert.equal(report.status, 200);
    assert.deepEqual((await report.json()).data.summary, [
        { service: 'Washing', totalGarments: 2 }
    ]);

    const invalidDate = await request(
        '/api/reports/daily-workload?date=2026-02-31',
        { headers: { authorization: `Bearer ${adminToken}` } }
    );
    assert.equal(invalidDate.status, 400);
});

test('logout revokes the active token', async () => {
    const logout = await request(
        '/api/auth/logout',
        jsonOptions('POST', customerToken, {})
    );
    assert.equal(logout.status, 200);
    const profile = await request('/api/auth/profile', {
        headers: { authorization: `Bearer ${customerToken}` }
    });
    assert.equal(profile.status, 401);
});

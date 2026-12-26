const assert = require('node:assert/strict');
const test = require('node:test');
const User = require('../models/mongo/User');
const Service = require('../models/mongo/Service');
const GarmentPrice = require('../models/mongo/GarmentPrice');
const PickupSlot = require('../models/mongo/PickupSlot');
const OrderItem = require('../models/mongo/OrderItem');
const Order = require('../models/mongo/Order');
const Delivery = require('../models/mongo/Delivery');

async function getValidationErrors(document) {
    try {
        await document.validate();
    } catch (error) {
        return error.errors;
    }
    assert.fail('Expected document validation to fail');
}

test('Mongoose models reject invalid roles, missing references, and invalid values', async () => {
    assert.deepEqual(
        User.schema.path('role').enumValues,
        ['admin', 'delivery', 'customer']
    );
    assert.equal(new User({
        name: 'Default Customer',
        email: 'default@example.test',
        password: 'password123'
    }).role, 'customer');

    const invalidUser = new User({
        name: 'Test',
        email: 'test@example.test',
        password: 'password123',
        role: 'owner'
    });
    assert.ok((await getValidationErrors(invalidUser)).role);
    const invalidLegacyStaffRole = new User({
        name: 'Test Delivery Staff',
        email: 'staff@example.test',
        password: 'password123',
        role: 'delivery_staff'
    });
    assert.ok((await getValidationErrors(invalidLegacyStaffRole)).role);
    const validDeliveryUser = new User({
        name: 'Delivery',
        email: 'delivery@example.test',
        password: 'password123',
        role: 'delivery'
    });
    await assert.doesNotReject(() => validDeliveryUser.validate());

    const missingServiceName = new Service({});
    assert.ok((await getValidationErrors(missingServiceName)).serviceName);

    const invalidPrice = new GarmentPrice({
        garmentName: 'Shirt',
        price: -2
    });
    const priceErrors = await getValidationErrors(invalidPrice);
    assert.ok(priceErrors.service);
    assert.ok(priceErrors.price);
    const activePrice = new GarmentPrice({
        category: 'Clothing',
        garmentName: 'Shirt',
        service: new Service({ serviceName: 'Washing' })._id,
        price: 20
    });
    assert.equal(activePrice.isActive, true);

    const invalidSlot = new PickupSlot({
        slotDate: new Date('2026-12-24T00:00:00Z'),
        startTime: '25:30',
        endTime: '11:00',
        capacity: 0
    });
    const slotErrors = await getValidationErrors(invalidSlot);
    assert.ok(slotErrors.startTime);
    assert.ok(slotErrors.capacity);
    const reversedSlot = await getValidationErrors(new PickupSlot({
        slotDate: new Date('2026-12-28T00:00:00Z'),
        startTime: '15:00',
        endTime: '09:00',
        capacity: 1
    }));
    assert.ok(reversedSlot.endTime);

    const invalidItem = new OrderItem({ quantity: 0, unitPrice: -1 });
    const itemErrors = await getValidationErrors(invalidItem);
    assert.ok(itemErrors.order);
    assert.ok(itemErrors.garmentPrice);
    assert.ok(itemErrors.quantity);
    assert.ok(itemErrors.unitPrice);

    const invalidOrder = new Order({
        orderNumber: 'ORD-1',
        pickupAddress: 'Somewhere',
        status: 'washing',
        totalAmount: 0
    });
    const orderErrors = await getValidationErrors(invalidOrder);
    assert.ok(orderErrors.customer);
    assert.ok(orderErrors.pickupSlot);
    assert.ok(orderErrors.pickupTime);
    assert.ok(orderErrors.status);

    const invalidDelivery = new Delivery({ status: 'teleported' });
    const deliveryErrors = await getValidationErrors(invalidDelivery);
    assert.ok(deliveryErrors.order);
    assert.ok(deliveryErrors.status);
});

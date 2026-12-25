const mongoose = require('mongoose');
const Order = require('../../models/mongo/Order');
const OrderItem = require('../../models/mongo/OrderItem');
const GarmentPrice = require('../../models/mongo/GarmentPrice');
const Delivery = require('../../models/mongo/Delivery');

async function scopedOrderIds(user) {
    if (user.role === 'admin') return null;
    if (user.role === 'customer') {
        return (await Order.find({ customer: user.id }).distinct('_id'));
    }
    return (await Delivery.find({ deliveryStaff: user.id }).distinct('order'));
}

async function itemAccess(item, user) {
    const orders = await scopedOrderIds(user);
    return orders === null ||
        orders.some((orderId) => orderId.equals(item.order));
}

async function updateOrderTotal(orderId, session) {
    const items = await OrderItem.find({ order: orderId }).session(session);
    const total = Math.round(items.reduce(
        (sum, item) => sum + item.unitPrice * item.quantity, 0
    ) * 100) / 100;
    await Order.updateOne(
        { _id: orderId },
        { $set: { totalAmount: total } },
        { session }
    );
}

function populated(query) {
    return query.populate({
        path: 'garmentPrice',
        populate: { path: 'service', select: 'serviceName' }
    }).populate('order', 'orderNumber customer');
}

exports.list = async (req, res, next) => {
    try {
        const orderIds = await scopedOrderIds(req.user);
        const filter = orderIds === null ? {} : { order: { $in: orderIds } };
        const items = await populated(OrderItem.find(filter).sort({ createdAt: -1 }));
        res.status(200).json({
            success: true,
            message: 'Order items retrieved successfully',
            data: items
        });
    } catch (error) {
        next(error);
    }
};

exports.get = async (req, res, next) => {
    try {
        const item = await OrderItem.findById(req.params.id);
        if (!item || !(await itemAccess(item, req.user))) {
            return res.status(404).json({
                success: false,
                message: 'Order item not found'
            });
        }
        res.status(200).json({
            success: true,
            message: 'Order item retrieved successfully',
            data: await populated(OrderItem.findById(item.id))
        });
    } catch (error) {
        next(error);
    }
};

exports.create = async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
        const { order: orderId, garmentPrice: priceId, quantity } = req.body;
        if (!mongoose.isValidObjectId(orderId) ||
            !mongoose.isValidObjectId(priceId) ||
            !Number.isInteger(quantity) || quantity < 1) {
            return res.status(400).json({
                success: false,
                message: 'Valid order, garmentPrice, and positive quantity are required'
            });
        }
        let itemId;
        await session.withTransaction(async () => {
            const order = await Order.findById(orderId).session(session);
            const price = await GarmentPrice.findById(priceId).session(session);
            if (!order || !price) {
                const error = new Error(!order ? 'Order not found' : 'Garment price not found');
                error.status = 404;
                throw error;
            }
            const [item] = await OrderItem.create([{
                order: order.id,
                garmentPrice: price.id,
                quantity,
                unitPrice: price.price
            }], { session });
            order.items.push(item.id);
            await order.save({ session });
            await updateOrderTotal(order.id, session);
            itemId = item.id;
        });
        res.status(201).json({
            success: true,
            message: 'Order item created successfully',
            data: await populated(OrderItem.findById(itemId))
        });
    } catch (error) {
        next(error);
    } finally {
        await session.endSession();
    }
};

exports.update = async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
        const { garmentPrice: priceId, quantity } = req.body;
        if (!mongoose.isValidObjectId(priceId) ||
            !Number.isInteger(quantity) || quantity < 1) {
            return res.status(400).json({
                success: false,
                message: 'Valid garmentPrice and positive quantity are required'
            });
        }
        let itemId;
        await session.withTransaction(async () => {
            const item = await OrderItem.findById(req.params.id).session(session);
            const price = await GarmentPrice.findById(priceId).session(session);
            if (!item || !price) {
                const error = new Error(!item ? 'Order item not found' : 'Garment price not found');
                error.status = 404;
                throw error;
            }
            item.garmentPrice = price.id;
            item.quantity = quantity;
            item.unitPrice = price.price;
            await item.save({ session });
            await updateOrderTotal(item.order, session);
            itemId = item.id;
        });
        res.status(200).json({
            success: true,
            message: 'Order item updated successfully',
            data: await populated(OrderItem.findById(itemId))
        });
    } catch (error) {
        next(error);
    } finally {
        await session.endSession();
    }
};

exports.remove = async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
        let found = false;
        await session.withTransaction(async () => {
            const item = await OrderItem.findById(req.params.id).session(session);
            if (!item) return;
            found = true;
            await Order.updateOne(
                { _id: item.order },
                { $pull: { items: item.id } },
                { session }
            );
            await item.deleteOne({ session });
            await updateOrderTotal(item.order, session);
        });
        if (!found) {
            return res.status(404).json({
                success: false,
                message: 'Order item not found'
            });
        }
        res.status(204).end();
    } catch (error) {
        next(error);
    } finally {
        await session.endSession();
    }
};

const { randomUUID } = require('crypto');
const mongoose = require('mongoose');
const Order = require('../../models/mongo/Order');
const OrderItem = require('../../models/mongo/OrderItem');
const User = require('../../models/mongo/User');
const PickupSlot = require('../../models/mongo/PickupSlot');
const GarmentPrice = require('../../models/mongo/GarmentPrice');
const Delivery = require('../../models/mongo/Delivery');
const { pickupStartsAt } = require('../../utils/pickupTime');

const transitions = {
    Pending: ['Confirmed', 'Cancelled'],
    Confirmed: ['Picked Up', 'Cancelled'],
    'Picked Up': ['Processing'],
    Processing: ['Ready for Delivery'],
    'Ready for Delivery': ['Out for Delivery'],
    'Out for Delivery': ['Delivered'],
    Delivered: [],
    Cancelled: []
};

function escapedRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value;
}

function createHttpError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function populateOrder(query) {
    return query
        .populate('customer', 'name email phone')
        .populate('pickupSlot')
        .populate({
            path: 'items',
            populate: {
                path: 'garmentPrice',
                populate: { path: 'service', select: 'serviceName' }
            }
        });
}

async function findAccessibleOrder(orderId, user) {
    if (user.role === 'admin') return Order.findById(orderId);
    if (user.role === 'customer') {
        return Order.findOne({ _id: orderId, customer: user.id });
    }
    const assignment = await Delivery.findOne({
        order: orderId,
        deliveryStaff: user.id
    });
    return assignment ? Order.findById(orderId) : null;
}

exports.list = async (req, res, next) => {
    try {
        const {
            customer, orderNumber, search, status, serviceType,
            startDate, endDate, sortBy = 'createdAt',
            order = 'desc', page = '1', limit = '10'
        } = req.query;
        const pageNumber = Number(page);
        const pageSize = Number(limit);
        const allowedSortFields = ['pickupTime', 'totalAmount', 'createdAt'];
        if (!Number.isInteger(pageNumber) || pageNumber < 1 ||
            !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
            return res.status(400).json({
                success: false,
                message: 'page must be a positive integer and limit must be between 1 and 100'
            });
        }
        if (!allowedSortFields.includes(sortBy) ||
            !['asc', 'desc'].includes(String(order).toLowerCase())) {
            return res.status(400).json({
                success: false,
                message: 'Invalid sortBy or order value'
            });
        }
        if (status && !Object.hasOwn(transitions, status)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid order status'
            });
        }
        if ((startDate && !validDate(startDate)) ||
            (endDate && !validDate(endDate)) ||
            (startDate && endDate && startDate > endDate)) {
            return res.status(400).json({
                success: false,
                message: 'startDate and endDate must be valid YYYY-MM-DD values with startDate not after endDate'
            });
        }

        const filter = {};
        if (req.user.role === 'customer') {
            filter.customer = req.user.id;
        } else if (req.user.role === 'delivery') {
            const assignments = await Delivery.find({
                deliveryStaff: req.user.id
            }).select('order');
            filter._id = { $in: assignments.map((item) => item.order) };
        }
        if (customer) {
            const customerRegex = new RegExp(escapedRegex(customer), 'i');
            const users = mongoose.isValidObjectId(customer)
                ? await User.find({ _id: customer }).select('_id')
                : await User.find({
                    $or: [{ name: customerRegex }, { email: customerRegex }]
                }).select('_id');
            const customerFilter = { $in: users.map((user) => user._id) };
            if (filter.customer) {
                filter.$and = (filter.$and || []).concat(
                    { customer: filter.customer },
                    { customer: customerFilter }
                );
                delete filter.customer;
            } else {
                filter.customer = customerFilter;
            }
        }
        if (orderNumber) {
            filter.orderNumber = new RegExp(escapedRegex(orderNumber), 'i');
        }
        if (status) filter.status = status;
        if (search) {
            const searchRegex = new RegExp(escapedRegex(search), 'i');
            const users = await User.find({
                $or: [{ name: searchRegex }, { email: searchRegex }]
            }).select('_id');
            const searchConditions = [{ orderNumber: searchRegex }];
            if (users.length) {
                searchConditions.push({
                    customer: { $in: users.map((user) => user._id) }
                });
            }
            filter.$and = (filter.$and || []).concat({
                $or: searchConditions
            });
        }
        if (serviceType) {
            const Service = require('../../models/mongo/Service');
            const service = await Service.findOne({
                serviceName: new RegExp(`^${escapedRegex(serviceType)}$`, 'i')
            });
            const prices = service
                ? await GarmentPrice.find({ service: service._id }).select('_id')
                : [];
            const items = prices.length
                ? await OrderItem.find({
                    garmentPrice: { $in: prices.map((price) => price._id) }
                }).select('order')
                : [];
            const matchingOrderIds = items.map((item) => item.order);
            filter._id = filter._id
                ? { $in: matchingOrderIds.filter((id) =>
                    filter._id.$in.some((allowed) => allowed.equals(id))) }
                : { $in: matchingOrderIds };
        }
        if (startDate || endDate) {
            filter.pickupTime = {};
            if (startDate) filter.pickupTime.$gte = new Date(`${startDate}T00:00:00.000Z`);
            if (endDate) filter.pickupTime.$lte = new Date(`${endDate}T23:59:59.999Z`);
        }

        const [orders, total] = await Promise.all([
            populateOrder(Order.find(filter)
                .sort({ [sortBy]: String(order).toLowerCase() === 'asc' ? 1 : -1 })
                .skip((pageNumber - 1) * pageSize)
                .limit(pageSize)),
            Order.countDocuments(filter)
        ]);
        res.status(200).json({
            success: true,
            message: 'Orders retrieved successfully',
            data: {
                orders,
                pagination: {
                    page: pageNumber,
                    limit: pageSize,
                    total,
                    totalPages: Math.ceil(total / pageSize)
                }
            }
        });
    } catch (error) {
        next(error);
    }
};

exports.get = async (req, res, next) => {
    try {
        const order = await findAccessibleOrder(req.params.id, req.user);
        if (!order) {
            return res.status(404).json({
                success: false,
                message: 'Order not found'
            });
        }
        res.status(200).json({
            success: true,
            message: 'Order retrieved successfully',
            data: await populateOrder(Order.findById(order.id))
        });
    } catch (error) {
        next(error);
    }
};

exports.details = async (req, res, next) => {
    try {
        const order = await findAccessibleOrder(req.params.id, req.user);
        if (!order) {
            return res.status(404).json({
                success: false,
                message: 'Order not found'
            });
        }
        const [populated, delivery] = await Promise.all([
            populateOrder(Order.findById(order.id)),
            Delivery.findOne({ order: order.id })
                .populate('deliveryStaff', 'name email')
        ]);
        res.status(200).json({
            success: true,
            message: 'Order details retrieved successfully',
            data: { ...populated.toObject(), delivery }
        });
    } catch (error) {
        next(error);
    }
};

exports.create = async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
        if (Object.prototype.hasOwnProperty.call(req.body, 'totalAmount')) {
            return res.status(400).json({
                success: false,
                message: 'totalAmount is calculated by the server and must not be provided'
            });
        }
        const { pickupSlot: pickupSlotId, pickupAddress, items } = req.body;
        const customerId = req.user.role === 'admin'
            ? req.body.customer
            : req.user.id;
        if (!mongoose.isValidObjectId(customerId) ||
            !mongoose.isValidObjectId(pickupSlotId) ||
            typeof pickupAddress !== 'string' || !pickupAddress.trim() ||
            !Array.isArray(items) || items.length === 0 ||
            items.some((item) => !item ||
                !mongoose.isValidObjectId(item.garmentPrice) ||
                !Number.isInteger(item.quantity) || item.quantity < 1) ||
            new Set(items.map((item) => String(item.garmentPrice))).size !== items.length) {
            return res.status(400).json({
                success: false,
                message: 'Valid customer, pickup slot, address, and unique garmentPrice items with positive quantities are required'
            });
        }

        let createdId;
        await session.withTransaction(async () => {
            const customer = await User.findById(customerId).session(session);
            const slot = await PickupSlot.findById(pickupSlotId).session(session);
            if (!customer || customer.role !== 'customer') {
                throw createHttpError(404, 'Customer not found');
            }
            if (!slot) {
                throw createHttpError(404, 'Pickup slot not found');
            }
            const pickupTime = pickupStartsAt(slot.slotDate, slot.startTime);
            if (slot.isActive === false || !pickupTime || pickupTime <= new Date()) {
                throw createHttpError(409, 'This pickup window is no longer available');
            }
            await PickupSlot.updateOne(
                { _id: slot._id },
                { $inc: { bookingVersion: 1 } },
                { session }
            );
            const bookingCount = await Order.countDocuments({
                pickupSlot: slot.id,
                status: { $ne: 'Cancelled' }
            }).session(session);
            if (bookingCount >= slot.capacity) {
                throw createHttpError(409, 'This pickup window is full. Choose another time.');
            }
            if (await Order.exists({
                customer: customer.id,
                pickupSlot: slot.id,
                status: { $ne: 'Cancelled' }
            }).session(session)) {
                throw createHttpError(
                    409,
                    'You already have an active booking for this pickup window.'
                );
            }
            const prices = await GarmentPrice.find({
                _id: { $in: items.map((item) => item.garmentPrice) }
            }).populate('service').session(session);
            if (prices.length !== items.length ||
                prices.some((price) => price.isActive === false ||
                    !price.service || price.service.isActive === false)) {
                throw createHttpError(
                    400,
                    'One or more garment prices are missing or inactive'
                );
            }
            const priceById = new Map(
                prices.map((price) => [String(price.id), price])
            );
            const totalAmount = Math.round(items.reduce((sum, item) =>
                sum + priceById.get(String(item.garmentPrice)).price * item.quantity, 0
            ) * 100) / 100;
            const orderDoc = new Order({
                orderNumber: `ORD-${Date.now()}-${randomUUID().slice(0, 8)}`,
                customer: customer.id,
                items: [],
                pickupSlot: slot.id,
                pickupTime,
                pickupAddress: pickupAddress.trim(),
                totalAmount
            });
            await orderDoc.save({ session });
            const itemDocs = items.map((item) => new OrderItem({
                order: orderDoc.id,
                garmentPrice: item.garmentPrice,
                quantity: item.quantity,
                unitPrice: priceById.get(String(item.garmentPrice)).price
            }));
            await OrderItem.create(itemDocs, { session, ordered: true });
            orderDoc.items = itemDocs.map((item) => item.id);
            await orderDoc.save({ session });
            createdId = orderDoc.id;
        });
        res.status(201).json({
            success: true,
            message: 'Order created successfully',
            data: await populateOrder(Order.findById(createdId))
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
        let orderId;
        await session.withTransaction(async () => {
            const order = await Order.findById(req.params.id).session(session);
            if (!order) throw createHttpError(404, 'Order not found');
            if (Object.prototype.hasOwnProperty.call(req.body, 'totalAmount') ||
                Object.prototype.hasOwnProperty.call(req.body, 'customer')) {
                throw createHttpError(
                    400,
                    'Order total and customer ownership cannot be changed directly'
                );
            }
            if (req.body.status &&
                !transitions[order.status].includes(req.body.status)) {
                throw createHttpError(
                    400,
                    `Invalid status transition from ${order.status}`
                );
            }
            if (req.body.pickupSlot &&
                String(req.body.pickupSlot) !== String(order.pickupSlot)) {
                const slot = await PickupSlot.findById(req.body.pickupSlot)
                    .session(session);
                if (!slot) {
                    throw createHttpError(404, 'Pickup slot not found');
                }
                const pickupTime = pickupStartsAt(slot.slotDate, slot.startTime);
                if (slot.isActive === false || !pickupTime ||
                    pickupTime <= new Date()) {
                    throw createHttpError(
                        409,
                        'This pickup window is no longer available'
                    );
                }
                await PickupSlot.updateOne(
                    { _id: slot._id },
                    { $inc: { bookingVersion: 1 } },
                    { session }
                );
                const activeBookings = await Order.countDocuments({
                    pickupSlot: slot.id,
                    status: { $ne: 'Cancelled' },
                    _id: { $ne: order.id }
                }).session(session);
                if (activeBookings >= slot.capacity) {
                    throw createHttpError(
                        409,
                        'This pickup window is full. Choose another time.'
                    );
                }
                if (await Order.exists({
                    customer: order.customer,
                    pickupSlot: slot.id,
                    status: { $ne: 'Cancelled' },
                    _id: { $ne: order.id }
                }).session(session)) {
                    throw createHttpError(
                        409,
                        'This customer already has an active booking for that pickup window'
                    );
                }
                order.pickupSlot = slot.id;
                order.pickupTime = pickupTime;
            }
            if (req.body.pickupAddress !== undefined) {
                order.pickupAddress = req.body.pickupAddress;
            }
            if (req.body.status !== undefined) order.status = req.body.status;
            await order.save({ session });
            orderId = order.id;
        });
        res.status(200).json({
            success: true,
            message: 'Order updated successfully',
            data: await populateOrder(Order.findById(orderId))
        });
    } catch (error) {
        next(error);
    } finally {
        await session.endSession();
    }
};

exports.cancel = async (req, res, next) => {
    try {
        const order = await Order.findOne({
            _id: req.params.id,
            customer: req.user.id
        });
        if (!order) {
            return res.status(404).json({
                success: false,
                message: 'Order not found'
            });
        }
        if (order.status !== 'Pending') {
            return res.status(409).json({
                success: false,
                message: 'Only pending orders can be cancelled'
            });
        }
        order.status = 'Cancelled';
        await order.save();
        res.status(200).json({
            success: true,
            message: 'Order cancelled successfully',
            data: order
        });
    } catch (error) {
        next(error);
    }
};

exports.remove = async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
        let found = false;
        await session.withTransaction(async () => {
            const order = await Order.findById(req.params.id).session(session);
            if (!order) return;
            found = true;
            await Delivery.deleteOne({ order: order.id }).session(session);
            await OrderItem.deleteMany({ order: order.id }).session(session);
            await Order.deleteOne({ _id: order.id }).session(session);
        });
        if (!found) {
            return res.status(404).json({
                success: false,
                message: 'Order not found'
            });
        }
        res.status(204).end();
    } catch (error) {
        next(error);
    } finally {
        await session.endSession();
    }
};

const Delivery = require('../../models/mongo/Delivery');
const Order = require('../../models/mongo/Order');
const User = require('../../models/mongo/User');
const mongoose = require('mongoose');

const progress = {
    pending: ['assigned'],
    assigned: ['picked_up', 'failed'],
    picked_up: ['in_transit', 'failed'],
    in_transit: ['delivered', 'failed'],
    failed: ['assigned'],
    delivered: []
};

function populated(query) {
    return query.populate({
        path: 'order',
        select: 'orderNumber status customer pickupAddress pickupSlot pickupTime',
        populate: [
            { path: 'customer', select: 'name email phone' },
            { path: 'pickupSlot', select: 'slotDate startTime endTime' }
        ]
    })
        .populate('deliveryStaff', 'name email phone');
}

exports.list = async (req, res, next) => {
    try {
        const filter = req.user.role === 'admin'
            ? {}
            : req.user.role === 'customer'
                ? { order: { $in: await Order.find({ customer: req.user.id }).distinct('_id') } }
                : { deliveryStaff: req.user.id };
        const deliveries = await populated(Delivery.find(filter).sort({ createdAt: -1 }));
        res.status(200).json({
            success: true,
            message: 'Deliveries retrieved successfully',
            data: deliveries
        });
    } catch (error) {
        next(error);
    }
};

exports.get = async (req, res, next) => {
    try {
        const delivery = await Delivery.findById(req.params.id);
        if (!delivery) {
            return res.status(404).json({
                success: false,
                message: 'Delivery not found'
            });
        }
        if (req.user.role === 'customer') {
            const order = await Order.findOne({
                _id: delivery.order, customer: req.user.id
            });
            if (!order) {
                return res.status(404).json({
                    success: false,
                    message: 'Delivery not found'
                });
            }
        } else if (req.user.role === 'delivery' &&
            String(delivery.deliveryStaff) !== req.user.id) {
            return res.status(404).json({
                success: false,
                message: 'Delivery not found'
            });
        }
        res.status(200).json({
            success: true,
            message: 'Delivery retrieved successfully',
            data: await populated(Delivery.findById(delivery.id))
        });
    } catch (error) {
        next(error);
    }
};

exports.create = async (req, res, next) => {
    try {
        const { order: orderId, deliveryStaff = null } = req.body;
        if (!mongoose.isValidObjectId(orderId) ||
            (deliveryStaff !== null && !mongoose.isValidObjectId(deliveryStaff))) {
            return res.status(400).json({
                success: false,
                message: 'order and optional deliveryStaff must be valid MongoDB IDs'
            });
        }
        if (!await Order.exists({ _id: orderId })) {
            return res.status(404).json({
                success: false,
                message: 'Order not found'
            });
        }
        if (deliveryStaff &&
            !await User.exists({
                _id: deliveryStaff,
                role: 'delivery',
                isActive: { $ne: false }
            })) {
            return res.status(400).json({
                success: false,
                message: 'deliveryStaff must identify a delivery staff user'
            });
        }
        const delivery = await Delivery.create({
            order: orderId,
            deliveryStaff,
            status: deliveryStaff ? 'assigned' : 'pending'
        });
        res.status(201).json({
            success: true,
            message: 'Delivery created successfully',
            data: await populated(Delivery.findById(delivery.id))
        });
    } catch (error) {
        next(error);
    }
};

exports.update = async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
        const { status, deliveryStaff } = req.body;
        let deliveryId;
        await session.withTransaction(async () => {
            const delivery = await Delivery.findById(req.params.id).session(session);
            if (!delivery) {
                const error = new Error('Delivery not found');
                error.status = 404;
                throw error;
            }
            const staffUpdating = req.user.role === 'delivery';
            if (staffUpdating &&
                String(delivery.deliveryStaff) !== String(req.user.id)) {
                const error = new Error('Delivery not found');
                error.status = 404;
                throw error;
            }
            if (typeof status !== 'string' ||
                !progress[delivery.status].includes(status)) {
                const error = new Error(
                    `Invalid delivery status transition from ${delivery.status}`
                );
                error.status = 400;
                throw error;
            }
            if (staffUpdating &&
                !['picked_up', 'in_transit', 'delivered', 'failed'].includes(status)) {
                const error = new Error(
                    'Delivery staff may only update delivery progress'
                );
                error.status = 403;
                throw error;
            }
            const assignedStaff = staffUpdating
                ? delivery.deliveryStaff
                : deliveryStaff === undefined
                    ? delivery.deliveryStaff
                    : deliveryStaff;
            if (assignedStaff &&
                !await User.exists({
                    _id: assignedStaff,
                    role: 'delivery',
                    isActive: { $ne: false }
                }).session(session)) {
                const error = new Error(
                    'deliveryStaff must identify a delivery staff user'
                );
                error.status = 400;
                throw error;
            }
            if (status === 'assigned' && !assignedStaff) {
                const error = new Error(
                    'A delivery staff member must be assigned before setting assigned status'
                );
                error.status = 400;
                throw error;
            }

            const order = await Order.findById(delivery.order).session(session);
            if (!order) {
                const error = new Error('Order not found');
                error.status = 404;
                throw error;
            }
            const requiredOrderStatus = {
                picked_up: 'Confirmed',
                in_transit: 'Ready for Delivery',
                delivered: 'Out for Delivery'
            }[status];
            if (requiredOrderStatus && order.status !== requiredOrderStatus) {
                const error = new Error(
                    `Order must be ${requiredOrderStatus} before this delivery update`
                );
                error.status = 409;
                throw error;
            }
            delivery.status = status;
            delivery.deliveryStaff = assignedStaff;
            if (status === 'delivered') delivery.deliveredAt = new Date();
            await delivery.save({ session });
            if (status === 'picked_up') order.status = 'Picked Up';
            if (status === 'in_transit') order.status = 'Out for Delivery';
            if (status === 'delivered') order.status = 'Delivered';
            if (['picked_up', 'in_transit', 'delivered'].includes(status)) {
                await order.save({ session });
            }
            deliveryId = delivery.id;
        });
        res.status(200).json({
            success: true,
            message: 'Delivery updated successfully',
            data: await populated(Delivery.findById(deliveryId))
        });
    } catch (error) {
        next(error);
    } finally {
        await session.endSession();
    }
};

exports.remove = async (req, res, next) => {
    try {
        const delivery = await Delivery.findByIdAndDelete(req.params.id);
        if (!delivery) {
            return res.status(404).json({
                success: false,
                message: 'Delivery not found'
            });
        }
        res.status(204).end();
    } catch (error) {
        next(error);
    }
};

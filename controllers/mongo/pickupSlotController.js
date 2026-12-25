const PickupSlot = require('../../models/mongo/PickupSlot');
const Order = require('../../models/mongo/Order');

exports.list = async (req, res, next) => {
    try {
        const slots = await PickupSlot.find().sort({ slotDate: 1, startTime: 1 });
        res.status(200).json({
            success: true,
            message: 'Pickup slots retrieved successfully',
            data: slots
        });
    } catch (error) {
        next(error);
    }
};

exports.get = async (req, res, next) => {
    try {
        const slot = await PickupSlot.findById(req.params.id);
        if (!slot) {
            return res.status(404).json({
                success: false,
                message: 'Pickup slot not found'
            });
        }
        res.status(200).json({
            success: true,
            message: 'Pickup slot retrieved successfully',
            data: slot
        });
    } catch (error) {
        next(error);
    }
};

exports.create = async (req, res, next) => {
    try {
        const { slotDate, startTime, endTime, capacity } = req.body;
        if (typeof startTime !== 'string' || typeof endTime !== 'string' ||
            endTime <= startTime) {
            return res.status(400).json({
                success: false,
                message: 'endTime must be later than startTime'
            });
        }
        const slot = await PickupSlot.create({
            slotDate, startTime, endTime, capacity
        });
        res.status(201).json({
            success: true,
            message: 'Pickup slot created successfully',
            data: slot
        });
    } catch (error) {
        next(error);
    }
};

exports.update = async (req, res, next) => {
    try {
        const existing = await PickupSlot.findById(req.params.id);
        if (!existing) {
            return res.status(404).json({
                success: false,
                message: 'Pickup slot not found'
            });
        }
        const startTime = req.body.startTime ?? existing.startTime;
        const endTime = req.body.endTime ?? existing.endTime;
        const capacity = req.body.capacity ?? existing.capacity;
        const activeBookings = await Order.countDocuments({
            pickupSlot: existing.id,
            status: { $ne: 'Cancelled' }
        });
        if (typeof startTime !== 'string' || typeof endTime !== 'string' ||
            endTime <= startTime) {
            return res.status(400).json({
                success: false,
                message: 'The pickup-slot time range is invalid'
            });
        }
        if (capacity < activeBookings) {
            return res.status(409).json({
                success: false,
                message: 'Capacity cannot be lower than the number of active bookings'
            });
        }
        const slot = await PickupSlot.findByIdAndUpdate(
            req.params.id, req.body, { returnDocument: 'after', runValidators: true }
        );
        res.status(200).json({
            success: true,
            message: 'Pickup slot updated successfully',
            data: slot
        });
    } catch (error) {
        next(error);
    }
};

exports.remove = async (req, res, next) => {
    try {
        if (await Order.exists({ pickupSlot: req.params.id })) {
            return res.status(409).json({
                success: false,
                message: 'Cannot delete a pickup slot used by an order'
            });
        }
        const slot = await PickupSlot.findByIdAndDelete(req.params.id);
        if (!slot) {
            return res.status(404).json({
                success: false,
                message: 'Pickup slot not found'
            });
        }
        res.status(204).end();
    } catch (error) {
        next(error);
    }
};

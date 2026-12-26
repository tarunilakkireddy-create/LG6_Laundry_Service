const PickupSlot = require('../../models/mongo/PickupSlot');
const Order = require('../../models/mongo/Order');
const { pickupStartsAt } = require('../../utils/pickupTime');

function normalizeDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? null
        : date.toISOString().slice(0, 10);
}

function isFuture(slot, now = new Date()) {
    const start = pickupStartsAt(slot.slotDate, slot.startTime);
    return start !== null && start > now;
}

function validRange(startTime, endTime) {
    return typeof startTime === 'string' &&
        typeof endTime === 'string' &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(startTime) &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(endTime) &&
        endTime > startTime;
}

async function bookingCounts(slots) {
    if (!slots.length) return new Map();
    const bookings = await Order.aggregate([
        {
            $match: {
                pickupSlot: { $in: slots.map((slot) => slot._id) },
                status: { $ne: 'Cancelled' }
            }
        },
        { $group: { _id: '$pickupSlot', count: { $sum: 1 } } }
    ]);
    return new Map(bookings.map((booking) => [
        String(booking._id),
        booking.count
    ]));
}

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

exports.available = async (req, res, next) => {
    try {
        const now = new Date();
        const slots = await PickupSlot.find({ isActive: { $ne: false } })
            .sort({ slotDate: 1, startTime: 1 });
        const futureSlots = slots.filter((slot) => isFuture(slot, now));
        const counts = await bookingCounts(futureSlots);
        const available = futureSlots
            .filter((slot) => (counts.get(String(slot._id)) || 0) < slot.capacity)
            .map((slot) => ({
                ...slot.toObject(),
                remainingCapacity: slot.capacity -
                    (counts.get(String(slot._id)) || 0)
            }));
        res.status(200).json({
            success: true,
            message: 'Available future pickup slots retrieved successfully',
            data: available
        });
    } catch (error) {
        next(error);
    }
};

exports.manage = async (req, res, next) => {
    try {
        const slots = await PickupSlot.find()
            .sort({ slotDate: 1, startTime: 1 });
        const counts = await bookingCounts(slots);
        res.status(200).json({
            success: true,
            message: 'Pickup slots retrieved successfully',
            data: slots.map((slot) => ({
                ...slot.toObject(),
                bookingCount: counts.get(String(slot._id)) || 0
            }))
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
        const date = normalizeDate(slotDate);
        const normalizedDate = date ? new Date(`${date}T00:00:00.000Z`) : null;
        if (!normalizedDate || !validRange(startTime, endTime) ||
            !isFuture({ slotDate: normalizedDate, startTime }) ||
            !Number.isInteger(capacity) || capacity < 1 ||
            (req.body.isActive !== undefined &&
                typeof req.body.isActive !== 'boolean')) {
            return res.status(400).json({
                success: false,
                message: 'Choose a future pickup date and time range, a positive integer capacity, and a valid active state'
            });
        }
        const slot = await PickupSlot.create({
            slotDate: normalizedDate,
            startTime,
            endTime,
            capacity,
            isActive: req.body.isActive ?? true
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
        const slotDateValue = req.body.slotDate ?? existing.slotDate;
        const date = normalizeDate(slotDateValue);
        const slotDate = date ? new Date(`${date}T00:00:00.000Z`) : null;
        if (!validRange(startTime, endTime) || !slotDate ||
            !Number.isInteger(capacity) || capacity < 1 ||
            (req.body.isActive !== undefined &&
                typeof req.body.isActive !== 'boolean')) {
            return res.status(400).json({
                success: false,
                message: 'Pickup date, time range, capacity, or active state is invalid'
            });
        }
        if ((Object.hasOwn(req.body, 'slotDate') ||
            Object.hasOwn(req.body, 'startTime') ||
            Object.hasOwn(req.body, 'endTime')) &&
            !isFuture({ slotDate, startTime })) {
            return res.status(400).json({
                success: false,
                message: 'Pickup windows must start in the future'
            });
        }
        const activeBookings = await Order.countDocuments({
            pickupSlot: existing.id,
            status: { $ne: 'Cancelled' }
        });
        if (capacity < activeBookings) {
            return res.status(409).json({
                success: false,
                message: 'Capacity cannot be lower than the number of active bookings'
            });
        }
        const scheduleChanged = Object.hasOwn(req.body, 'slotDate') ||
            Object.hasOwn(req.body, 'startTime') ||
            Object.hasOwn(req.body, 'endTime');
        if (scheduleChanged && activeBookings > 0) {
            return res.status(409).json({
                success: false,
                message: 'A pickup window with active bookings cannot be rescheduled'
            });
        }
        const updates = {};
        for (const field of ['slotDate', 'startTime', 'endTime', 'capacity', 'isActive']) {
            if (Object.hasOwn(req.body, field)) {
                updates[field] = field === 'slotDate' ? slotDate : req.body[field];
            }
        }
        const slot = await PickupSlot.findByIdAndUpdate(
            req.params.id, { $set: updates },
            { returnDocument: 'after', runValidators: true }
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

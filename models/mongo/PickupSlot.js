const mongoose = require('mongoose');

const pickupSlotSchema = new mongoose.Schema({
    slotDate: { type: Date, required: true },
    startTime: {
        type: String,
        required: true,
        match: /^([01]\d|2[0-3]):[0-5]\d$/
    },
    endTime: {
        type: String,
        required: true,
        match: /^([01]\d|2[0-3]):[0-5]\d$/
    },
    capacity: { type: Number, required: true, min: 1, validate: Number.isInteger }
}, { timestamps: true });

pickupSlotSchema.index(
    { slotDate: 1, startTime: 1, endTime: 1 },
    { unique: true }
);

module.exports = mongoose.models.PickupSlot ||
    mongoose.model('PickupSlot', pickupSlotSchema);

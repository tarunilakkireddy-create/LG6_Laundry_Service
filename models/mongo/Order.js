const mongoose = require('mongoose');

const orderStatuses = [
    'Pending', 'Confirmed', 'Picked Up', 'Processing',
    'Ready for Delivery', 'Out for Delivery', 'Delivered', 'Cancelled'
];

const orderSchema = new mongoose.Schema({
    orderNumber: { type: String, required: true, unique: true, index: true },
    customer: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
    },
    items: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'OrderItem',
        required: true
    }],
    pickupSlot: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'PickupSlot',
        required: true
    },
    pickupTime: { type: Date, required: true, index: true },
    pickupAddress: { type: String, required: true, trim: true },
    status: { type: String, enum: orderStatuses, default: 'Pending', index: true },
    totalAmount: { type: Number, required: true, min: 0 }
}, { timestamps: true });

module.exports = mongoose.models.Order ||
    mongoose.model('Order', orderSchema);

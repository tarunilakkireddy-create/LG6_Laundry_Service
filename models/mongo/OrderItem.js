const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema({
    order: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Order',
        required: true
    },
    garmentPrice: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'GarmentPrice',
        required: true
    },
    quantity: { type: Number, required: true, min: 1, validate: Number.isInteger },
    unitPrice: { type: Number, required: true, min: 0 }
}, { timestamps: true });

module.exports = mongoose.models.OrderItem ||
    mongoose.model('OrderItem', orderItemSchema);

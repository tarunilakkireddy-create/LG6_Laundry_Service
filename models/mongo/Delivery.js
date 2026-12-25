const mongoose = require('mongoose');

const deliverySchema = new mongoose.Schema({
    order: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Order',
        required: true,
        unique: true
    },
    deliveryStaff: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    status: {
        type: String,
        enum: ['pending', 'assigned', 'picked_up', 'in_transit', 'delivered', 'failed'],
        default: 'pending'
    },
    deliveredAt: { type: Date, default: null }
}, { timestamps: true });

module.exports = mongoose.models.Delivery ||
    mongoose.model('Delivery', deliverySchema);

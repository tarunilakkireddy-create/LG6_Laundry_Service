const mongoose = require('mongoose');

const garmentPriceSchema = new mongoose.Schema({
    garmentName: { type: String, required: true, trim: true },
    service: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Service',
        required: true
    },
    price: { type: Number, required: true, min: 0 }
}, { timestamps: true });

garmentPriceSchema.index({ garmentName: 1, service: 1 }, { unique: true });

module.exports = mongoose.models.GarmentPrice ||
    mongoose.model('GarmentPrice', garmentPriceSchema);

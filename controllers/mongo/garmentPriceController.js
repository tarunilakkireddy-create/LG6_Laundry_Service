const GarmentPrice = require('../../models/mongo/GarmentPrice');
const Service = require('../../models/mongo/Service');

async function activePriceFilter() {
    const services = await Service.find({
        isActive: { $ne: false }
    }).select('_id');
    return {
        service: { $in: services.map((service) => service._id) },
        isActive: { $ne: false }
    };
}

exports.list = async (req, res, next) => {
    try {
        const prices = await GarmentPrice.find(await activePriceFilter())
            .populate('service', 'serviceName')
            .sort({ category: 1, garmentName: 1 });
        res.status(200).json({
            success: true,
            message: 'Garment prices retrieved successfully',
            data: prices
        });
    } catch (error) {
        next(error);
    }
};

exports.details = async (req, res, next) => {
    try {
        const prices = await GarmentPrice.find(await activePriceFilter())
            .populate('service', 'serviceName description')
            .sort({ category: 1, garmentName: 1, service: 1 });
        res.status(200).json({
            success: true,
            message: 'Garment price details retrieved successfully',
            data: prices
        });
    } catch (error) {
        next(error);
    }
};

exports.manage = async (req, res, next) => {
    try {
        const prices = await GarmentPrice.find()
            .populate('service', 'serviceName description isActive')
            .sort({ category: 1, garmentName: 1, service: 1 });
        res.status(200).json({
            success: true,
            message: 'All garment prices retrieved successfully',
            data: prices
        });
    } catch (error) {
        next(error);
    }
};

exports.get = async (req, res, next) => {
    try {
        const price = await GarmentPrice.findById(req.params.id)
            .populate('service', 'serviceName');
        if (!price || price.isActive === false ||
            !price.service || price.service.isActive === false) {
            return res.status(404).json({
                success: false,
                message: 'Garment price not found'
            });
        }
        res.status(200).json({
            success: true,
            message: 'Garment price retrieved successfully',
            data: price
        });
    } catch (error) {
        next(error);
    }
};

exports.create = async (req, res, next) => {
    try {
        const category = typeof req.body.category === 'string'
            ? req.body.category.trim()
            : 'Clothing';
        const garmentName = typeof req.body.garmentName === 'string'
            ? req.body.garmentName.trim()
            : '';
        const priceValue = Number(req.body.price);
        if (!category || !garmentName || !Number.isFinite(priceValue) ||
            priceValue < 0 || req.body.price === null ||
            req.body.price === '' || req.body.price === undefined ||
            (req.body.isActive !== undefined &&
                typeof req.body.isActive !== 'boolean')) {
            return res.status(400).json({
                success: false,
                message: 'A category, garment name, non-negative price, and boolean active state are required'
            });
        }
        const service = await Service.findOne({
            _id: req.body.service,
            isActive: { $ne: false }
        });
        if (!service) {
            return res.status(400).json({
                success: false,
                message: 'service must identify an active service'
            });
        }
        const price = await GarmentPrice.create({
            category,
            garmentName,
            service: service._id,
            price: priceValue,
            isActive: req.body.isActive ?? true
        });
        await price.populate('service', 'serviceName');
        res.status(201).json({
            success: true,
            message: 'Garment price created successfully',
            data: price
        });
    } catch (error) {
        next(error);
    }
};

exports.update = async (req, res, next) => {
    try {
        const updates = {};
        if (Object.hasOwn(req.body, 'category')) {
            if (typeof req.body.category !== 'string' ||
                !req.body.category.trim()) {
                return res.status(400).json({
                    success: false,
                    message: 'category must be a non-empty string'
                });
            }
            updates.category = req.body.category.trim();
        }
        if (Object.hasOwn(req.body, 'garmentName')) {
            if (typeof req.body.garmentName !== 'string' ||
                !req.body.garmentName.trim()) {
                return res.status(400).json({
                    success: false,
                    message: 'garmentName must be a non-empty string'
                });
            }
            updates.garmentName = req.body.garmentName.trim();
        }
        if (Object.hasOwn(req.body, 'price')) {
            const price = Number(req.body.price);
            if (!Number.isFinite(price) || price < 0 ||
                req.body.price === null || req.body.price === '') {
                return res.status(400).json({
                    success: false,
                    message: 'price must be a non-negative number'
                });
            }
            updates.price = price;
        }
        if (Object.hasOwn(req.body, 'isActive')) {
            if (typeof req.body.isActive !== 'boolean') {
                return res.status(400).json({
                    success: false,
                    message: 'isActive must be a boolean'
                });
            }
            updates.isActive = req.body.isActive;
        }
        if (Object.hasOwn(req.body, 'service')) {
            const service = await Service.findOne({
                _id: req.body.service,
                isActive: { $ne: false }
            });
            if (!service) {
                return res.status(400).json({
                    success: false,
                    message: 'service must identify an active service'
                });
            }
            updates.service = service._id;
        }
        if (Object.keys(updates).length === 0) {
            return res.status(400).json({
                success: false,
                message: 'At least one valid garment-price field is required'
            });
        }
        const price = await GarmentPrice.findByIdAndUpdate(
            req.params.id, { $set: updates },
            { returnDocument: 'after', runValidators: true }
        ).populate('service', 'serviceName');
        if (!price) {
            return res.status(404).json({
                success: false,
                message: 'Garment price not found'
            });
        }
        res.status(200).json({
            success: true,
            message: 'Garment price updated successfully',
            data: price
        });
    } catch (error) {
        next(error);
    }
};

exports.remove = async (req, res, next) => {
    try {
        const OrderItem = require('../../models/mongo/OrderItem');
        if (await OrderItem.exists({ garmentPrice: req.params.id })) {
            return res.status(409).json({
                success: false,
                message: 'Cannot delete a garment price referenced by order items'
            });
        }
        const price = await GarmentPrice.findByIdAndDelete(req.params.id);
        if (!price) {
            return res.status(404).json({
                success: false,
                message: 'Garment price not found'
            });
        }
        res.status(204).end();
    } catch (error) {
        next(error);
    }
};

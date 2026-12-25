const GarmentPrice = require('../../models/mongo/GarmentPrice');
const Service = require('../../models/mongo/Service');

exports.list = async (req, res, next) => {
    try {
        const services = await Service.find({ isActive: true }).select('_id');
        const prices = await GarmentPrice.find({
            service: { $in: services.map((service) => service.id) }
        })
            .populate('service', 'serviceName')
            .sort({ garmentName: 1 });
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
        const services = await Service.find({ isActive: true }).select('_id');
        const prices = await GarmentPrice.find({
            service: { $in: services.map((service) => service.id) }
        })
            .populate('service', 'serviceName description')
            .sort({ service: 1, garmentName: 1 });
        res.status(200).json({
            success: true,
            message: 'Garment price details retrieved successfully',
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
        if (!price || !price.service) {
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
        const service = await Service.findById(req.body.service);
        if (!service) {
            return res.status(400).json({
                success: false,
                message: 'service must identify an existing service'
            });
        }
        const price = await GarmentPrice.create(req.body);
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
        if (req.body.service &&
            !(await Service.exists({ _id: req.body.service }))) {
            return res.status(400).json({
                success: false,
                message: 'service must identify an existing service'
            });
        }
        const price = await GarmentPrice.findByIdAndUpdate(
            req.params.id, req.body, { returnDocument: 'after', runValidators: true }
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

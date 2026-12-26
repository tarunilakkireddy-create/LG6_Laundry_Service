const Service = require('../../models/mongo/Service');
const GarmentPrice = require('../../models/mongo/GarmentPrice');

exports.list = async (req, res, next) => {
    try {
        const services = await Service.find({
            isActive: { $ne: false }
        }).sort({ serviceName: 1 });
        res.status(200).json({
            success: true,
            message: 'Services retrieved successfully',
            data: services
        });
    } catch (error) {
        next(error);
    }
};

exports.get = async (req, res, next) => {
    try {
        const service = await Service.findById(req.params.id);
        if (!service) {
            return res.status(404).json({
                success: false,
                message: 'Service not found'
            });
        }
        res.status(200).json({
            success: true,
            message: 'Service retrieved successfully',
            data: service
        });
    } catch (error) {
        next(error);
    }
};

exports.create = async (req, res, next) => {
    try {
        const service = await Service.create(req.body);
        res.status(201).json({
            success: true,
            message: 'Service created successfully',
            data: service
        });
    } catch (error) {
        next(error);
    }
};

exports.update = async (req, res, next) => {
    try {
        const service = await Service.findByIdAndUpdate(
            req.params.id, req.body, { returnDocument: 'after', runValidators: true }
        );
        if (!service) {
            return res.status(404).json({
                success: false,
                message: 'Service not found'
            });
        }
        res.status(200).json({
            success: true,
            message: 'Service updated successfully',
            data: service
        });
    } catch (error) {
        next(error);
    }
};

exports.remove = async (req, res, next) => {
    try {
        const used = await GarmentPrice.exists({ service: req.params.id });
        if (used) {
            return res.status(409).json({
                success: false,
                message: 'Cannot delete a service referenced by garment prices'
            });
        }
        const service = await Service.findByIdAndDelete(req.params.id);
        if (!service) {
            return res.status(404).json({
                success: false,
                message: 'Service not found'
            });
        }
        res.status(204).end();
    } catch (error) {
        next(error);
    }
};

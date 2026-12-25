const User = require('../../models/mongo/User');
const Order = require('../../models/mongo/Order');
const Delivery = require('../../models/mongo/Delivery');

function publicFields(query) {
    return query.select('-password -tokenVersion');
}

exports.list = async (req, res, next) => {
    try {
        const users = await publicFields(User.find().sort({ _id: 1 }));
        res.status(200).json({
            success: true,
            message: 'Users retrieved successfully',
            data: users
        });
    } catch (error) {
        next(error);
    }
};

exports.get = async (req, res, next) => {
    try {
        const user = await publicFields(User.findById(req.params.id));
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }
        res.status(200).json({
            success: true,
            message: 'User retrieved successfully',
            data: user
        });
    } catch (error) {
        next(error);
    }
};

exports.create = async (req, res, next) => {
    try {
        const user = await User.create(req.body);
        res.status(201).json({
            success: true,
            message: 'User created successfully',
            data: await User.findById(user.id).select('-password -tokenVersion')
        });
    } catch (error) {
        next(error);
    }
};

exports.update = async (req, res, next) => {
    try {
        const user = await User.findById(req.params.id).select('+password');
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }
        for (const field of ['name', 'email', 'role', 'password']) {
            if (Object.prototype.hasOwnProperty.call(req.body, field)) {
                user[field] = field === 'email' && typeof req.body[field] === 'string'
                    ? req.body[field].trim().toLowerCase()
                    : req.body[field];
            }
        }
        await user.save();
        res.status(200).json({
            success: true,
            message: 'User updated successfully',
            data: await User.findById(user.id).select('-password -tokenVersion')
        });
    } catch (error) {
        next(error);
    }
};

exports.remove = async (req, res, next) => {
    try {
        const [hasOrders, hasDeliveries] = await Promise.all([
            Order.exists({ customer: req.params.id }),
            Delivery.exists({ deliveryStaff: req.params.id })
        ]);
        if (hasOrders || hasDeliveries) {
            return res.status(409).json({
                success: false,
                message: 'Cannot delete a user linked to existing orders or deliveries'
            });
        }
        const user = await User.findByIdAndDelete(req.params.id);
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }
        res.status(204).end();
    } catch (error) {
        next(error);
    }
};

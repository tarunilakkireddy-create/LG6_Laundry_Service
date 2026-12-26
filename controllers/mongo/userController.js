const User = require('../../models/mongo/User');
const Order = require('../../models/mongo/Order');
const Delivery = require('../../models/mongo/Delivery');
const { normalizePhone } = require('../../utils/phone');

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
        const {
            name, email, password, role = 'customer',
            phone, isActive = true
        } = req.body;
        const normalizedPhone = normalizePhone(phone);
        if (typeof name !== 'string' || !name.trim() ||
            typeof email !== 'string' ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
            typeof password !== 'string' || password.length < 8 ||
            !['admin', 'delivery', 'customer'].includes(role) ||
            (role !== 'admin' && !normalizedPhone) ||
            (phone !== undefined && !normalizedPhone) ||
            typeof isActive !== 'boolean') {
            return res.status(400).json({
                success: false,
                message: 'Valid name, email, password, role, phone, and active status are required'
            });
        }
        const user = await User.create({
            name: name.trim(),
            email: email.trim().toLowerCase(),
            password,
            role,
            phone: normalizedPhone || '',
            isActive
        });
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
        const originalRole = user.role;
        const originalActive = user.isActive !== false;
        for (const field of ['name', 'email', 'role', 'password']) {
            if (Object.prototype.hasOwnProperty.call(req.body, field)) {
                user[field] = field === 'email' && typeof req.body[field] === 'string'
                    ? req.body[field].trim().toLowerCase()
                    : req.body[field];
            }
        }
        if (Object.prototype.hasOwnProperty.call(req.body, 'phone')) {
            const phone = normalizePhone(req.body.phone);
            if (!phone) {
                return res.status(400).json({
                    success: false,
                    message: 'A valid phone number is required'
                });
            }
            user.phone = phone;
        }
        if (Object.prototype.hasOwnProperty.call(req.body, 'isActive')) {
            if (typeof req.body.isActive !== 'boolean') {
                return res.status(400).json({
                    success: false,
                    message: 'isActive must be a boolean'
                });
            }
            user.isActive = req.body.isActive;
        }
        if (user.role !== 'admin' && !normalizePhone(user.phone) &&
            user.role !== originalRole) {
            return res.status(400).json({
                success: false,
                message: 'A phone number is required for customer and delivery staff accounts'
            });
        }
        if (user.role !== originalRole || user.isActive !== originalActive ||
            Object.prototype.hasOwnProperty.call(req.body, 'password')) {
            user.tokenVersion += 1;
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

const User = require('../../models/mongo/User');
const { normalizePhone } = require('../../utils/phone');

exports.listStaff = async (req, res, next) => {
    try {
        const staff = await User.find({ role: 'delivery' })
            .select('-password -tokenVersion')
            .sort({ createdAt: 1, _id: 1 });
        res.status(200).json({
            success: true,
            message: 'Delivery staff retrieved successfully',
            data: staff
        });
    } catch (error) {
        next(error);
    }
};

exports.createStaff = async (req, res, next) => {
    const { name, email, phone, password } = req.body || {};
    const normalizedEmail = typeof email === 'string'
        ? email.trim().toLowerCase()
        : '';
    const normalizedPhone = normalizePhone(phone);
    if (typeof name !== 'string' || !name.trim() ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) ||
        !normalizedPhone || typeof password !== 'string' ||
        password.length < 8) {
        return res.status(400).json({
            success: false,
            message: 'Name, valid email, valid phone, and password of at least 8 characters are required'
        });
    }

    try {
        const existing = await User.exists({ email: normalizedEmail });
        if (existing) {
            return res.status(409).json({
                success: false,
                message: 'An account with that email already exists'
            });
        }

        const staff = await User.create({
            name: name.trim(),
            email: normalizedEmail,
            phone: normalizedPhone,
            password,
            role: 'delivery',
            isActive: true
        });
        const publicStaff = await User.findById(staff.id)
            .select('-password -tokenVersion');
        res.status(201).json({
            success: true,
            message: 'Delivery staff account created successfully',
            data: publicStaff
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: 'An account with that email already exists'
            });
        }
        next(error);
    }
};

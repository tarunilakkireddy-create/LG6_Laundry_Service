const jwt = require('jsonwebtoken');
const { randomUUID } = require('crypto');
const User = require('../../models/mongo/User');
const { normalizePhone } = require('../../utils/phone');

function createToken(user) {
    if (!process.env.JWT_SECRET) {
        const error = new Error('JWT_SECRET is not configured');
        error.status = 500;
        throw error;
    }
    return jwt.sign(
        { role: user.role, tokenVersion: user.tokenVersion },
        process.env.JWT_SECRET,
        { subject: user.id, jwtid: randomUUID(), expiresIn: '1h' }
    );
}

function publicUser(user) {
    return {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone || '',
        role: user.role,
        isActive: user.isActive !== false,
        createdAt: user.createdAt
    };
}

exports.register = async (req, res, next) => {
    try {
        const { name, email, password } = req.body;
        const phone = normalizePhone(req.body.phone);
        if (typeof name !== 'string' || !name.trim() ||
            typeof email !== 'string' ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
            !phone || typeof password !== 'string' || password.length < 8) {
            return res.status(400).json({
                success: false,
                message: 'Name, valid email, valid phone, and password of at least 8 characters are required'
            });
        }
        const user = await User.create({
            name: name.trim(),
            email: email.trim().toLowerCase(),
            phone,
            password,
            role: 'customer'
        });
        res.status(201).json({
            success: true,
            message: 'Registration successful',
            data: { user: publicUser(user), token: createToken(user) }
        });
    } catch (error) {
        next(error);
    }
};

exports.login = async (req, res, next) => {
    try {
        const { email, password } = req.body;
        if (typeof email !== 'string' || typeof password !== 'string' ||
            !email.trim() || !password) {
            return res.status(400).json({
                success: false,
                message: 'Email and password are required'
            });
        }
        const user = await User.findOne({
            email: email.trim().toLowerCase()
        }).select('+password');
        if (!user || user.isActive === false ||
            !(await user.comparePassword(password))) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password'
            });
        }
        res.status(200).json({
            success: true,
            message: 'Login successful',
            data: { user: publicUser(user), token: createToken(user) }
        });
    } catch (error) {
        next(error);
    }
};

exports.profile = async (req, res, next) => {
    try {
        const user = await User.findById(req.user.id).select('-password');
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }
        res.status(200).json({
            success: true,
            message: 'Profile retrieved successfully',
            data: publicUser(user)
        });
    } catch (error) {
        next(error);
    }
};

exports.updateProfile = async (req, res, next) => {
    try {
        const allowedFields = ['name', 'email', 'phone'];
        const fields = Object.keys(req.body || {});
        if (!fields.length || fields.some((field) => !allowedFields.includes(field))) {
            return res.status(400).json({
                success: false,
                message: 'Only name, email, and phone can be updated on your profile'
            });
        }

        const user = await User.findById(req.user.id);
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }
        if (Object.prototype.hasOwnProperty.call(req.body, 'name')) {
            if (typeof req.body.name !== 'string' || !req.body.name.trim()) {
                return res.status(400).json({
                    success: false,
                    message: 'Name must be a non-empty string'
                });
            }
            user.name = req.body.name.trim();
        }
        if (Object.prototype.hasOwnProperty.call(req.body, 'email')) {
            if (typeof req.body.email !== 'string' ||
                !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(req.body.email.trim())) {
                return res.status(400).json({
                    success: false,
                    message: 'A valid email is required'
                });
            }
            user.email = req.body.email.trim().toLowerCase();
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
        await user.save();
        res.status(200).json({
            success: true,
            message: 'Profile updated successfully',
            data: { user: publicUser(user) }
        });
    } catch (error) {
        next(error);
    }
};

exports.logout = async (req, res, next) => {
    try {
        await User.updateOne(
            { _id: req.user.id },
            { $inc: { tokenVersion: 1 } }
        );
        res.status(200).json({
            success: true,
            message: 'Logout successful',
            data: {}
        });
    } catch (error) {
        next(error);
    }
};

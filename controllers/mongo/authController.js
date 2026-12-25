const jwt = require('jsonwebtoken');
const { randomUUID } = require('crypto');
const User = require('../../models/mongo/User');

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
        role: user.role,
        createdAt: user.createdAt
    };
}

exports.register = async (req, res, next) => {
    try {
        const { name, email, password } = req.body;
        if (typeof name !== 'string' || !name.trim() ||
            typeof email !== 'string' ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
            typeof password !== 'string' || password.length < 8) {
            return res.status(400).json({
                success: false,
                message: 'Name, valid email, and password of at least 8 characters are required'
            });
        }
        const user = await User.create({
            name: name.trim(),
            email: email.trim().toLowerCase(),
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
        if (!user || !(await user.comparePassword(password))) {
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

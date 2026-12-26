const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { randomUUID } = require('crypto');
const db = require('../database/sqlite');
const { normalizePhone } = require('../utils/phone');

const PASSWORD_ROUNDS = 12;

function getPublicUser(user) {
    return {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone || '',
        role: user.role,
        isActive: user.is_active === undefined ? true : user.is_active === 1,
        created_at: user.created_at
    };
}

function createToken(user) {
    if (!process.env.JWT_SECRET) {
        const error = new Error('JWT_SECRET is not configured');
        error.status = 500;
        throw error;
    }

    return jwt.sign(
        { role: user.role, tokenVersion: user.token_version || 0 },
        process.env.JWT_SECRET,
        { subject: String(user.id), jwtid: randomUUID(), expiresIn: '1h' }
    );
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

        const normalizedEmail = email.trim().toLowerCase();
        const existing = db.prepare(
            'SELECT id FROM users WHERE lower(email) = ?'
        ).get(normalizedEmail);
        if (existing) {
            return res.status(409).json({
                success: false,
                message: 'Email is already registered'
            });
        }

        const passwordHash = await bcrypt.hash(password, PASSWORD_ROUNDS);
        const result = db.prepare(`
            INSERT INTO users (name, email, phone, password, role)
            VALUES (?, ?, ?, ?, 'customer')
        `).run(name.trim(), normalizedEmail, phone, passwordHash);
        const user = db.prepare(
            'SELECT * FROM users WHERE id = ?'
        ).get(result.lastInsertRowid);

        res.status(201).json({
            success: true,
            message: 'Registration successful',
            data: { user: getPublicUser(user), token: createToken(user) }
        });
    } catch (error) {
        if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
            return res.status(409).json({
                success: false,
                message: 'Email is already registered'
            });
        }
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

        const user = db.prepare(
            'SELECT * FROM users WHERE lower(email) = ?'
        ).get(email.trim().toLowerCase());
        const valid = user && await bcrypt.compare(password, user.password);
        if (!valid || user.is_active !== 1) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password'
            });
        }

        res.status(200).json({
            success: true,
            message: 'Login successful',
            data: { user: getPublicUser(user), token: createToken(user) }
        });
    } catch (error) {
        next(error);
    }
};

exports.profile = (req, res, next) => {
    try {
        const user = db.prepare(
            'SELECT id, name, email, phone, role, is_active, created_at FROM users WHERE id = ?'
        ).get(req.user.id);
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }

        res.status(200).json({
            success: true,
            message: 'Profile retrieved successfully',
            data: getPublicUser(user)
        });
    } catch (error) {
        next(error);
    }
};

exports.updateProfile = (req, res, next) => {
    try {
        const allowedFields = ['name', 'email', 'phone'];
        const fields = Object.keys(req.body || {});
        if (!fields.length || fields.some((field) => !allowedFields.includes(field))) {
            return res.status(400).json({
                success: false,
                message: 'Only name, email, and phone can be updated on your profile'
            });
        }
        const currentUser = db.prepare(
            'SELECT id, name, email, phone, role, is_active, created_at FROM users WHERE id = ?'
        ).get(req.user.id);
        if (!currentUser) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }
        const name = Object.prototype.hasOwnProperty.call(req.body, 'name')
            ? req.body.name
            : currentUser.name;
        const email = Object.prototype.hasOwnProperty.call(req.body, 'email')
            ? req.body.email
            : currentUser.email;
        if (typeof name !== 'string' || !name.trim()) {
            return res.status(400).json({
                success: false,
                message: 'Name must be a non-empty string'
            });
        }
        if (typeof email !== 'string' ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
            return res.status(400).json({
                success: false,
                message: 'A valid email is required'
            });
        }
        const phone = Object.prototype.hasOwnProperty.call(req.body, 'phone')
            ? normalizePhone(req.body.phone)
            : currentUser.phone;
        if (Object.prototype.hasOwnProperty.call(req.body, 'phone') && !phone) {
            return res.status(400).json({
                success: false,
                message: 'A valid phone number is required'
            });
        }
        db.prepare('UPDATE users SET name = ?, email = ?, phone = ? WHERE id = ?')
            .run(name.trim(), email.trim().toLowerCase(), phone || '', req.user.id);
        const user = db.prepare(
            'SELECT id, name, email, phone, role, is_active, created_at FROM users WHERE id = ?'
        ).get(req.user.id);
        res.status(200).json({
            success: true,
            message: 'Profile updated successfully',
            data: getPublicUser(user)
        });
    } catch (error) {
        if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
            return res.status(409).json({
                success: false,
                message: 'Email is already registered'
            });
        }
        next(error);
    }
};

exports.logout = (req, res, next) => {
    try {
        db.prepare(`
            INSERT OR IGNORE INTO revoked_tokens (jti, expires_at)
            VALUES (?, ?)
        `).run(req.user.jti, req.user.exp);
        db.prepare(
            'DELETE FROM revoked_tokens WHERE expires_at <= ?'
        ).run(Math.floor(Date.now() / 1000));

        res.status(200).json({
            success: true,
            message: 'Logout successful',
            data: {}
        });
    } catch (error) {
        next(error);
    }
};

exports.createToken = createToken;

const bcrypt = require('bcrypt');
const db = require('../database/sqlite');

const roles = ['admin', 'delivery_staff', 'customer'];
const publicFields = 'id, name, email, role, created_at';

exports.list = (req, res, next) => {
    try {
        const users = db.prepare(
            `SELECT ${publicFields} FROM users ORDER BY id`
        ).all();
        res.status(200).json({
            success: true,
            message: 'Users retrieved successfully',
            data: users
        });
    } catch (error) {
        next(error);
    }
};

exports.get = (req, res, next) => {
    try {
        const user = db.prepare(
            `SELECT ${publicFields} FROM users WHERE id = ?`
        ).get(req.params.id);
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
        const { name, email, password, role = 'customer' } = req.body;
        if (typeof name !== 'string' || !name.trim() ||
            typeof email !== 'string' ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
            typeof password !== 'string' || password.length < 8 ||
            !roles.includes(role)) {
            return res.status(400).json({
                success: false,
                message: 'Valid name, email, password (at least 8 characters), and role are required'
            });
        }

        const hash = await bcrypt.hash(password, 12);
        const result = db.prepare(`
            INSERT INTO users (name, email, password, role)
            VALUES (?, ?, ?, ?)
        `).run(name.trim(), email.trim().toLowerCase(), hash, role);
        const user = db.prepare(
            `SELECT ${publicFields} FROM users WHERE id = ?`
        ).get(result.lastInsertRowid);
        res.status(201).json({
            success: true,
            message: 'User created successfully',
            data: user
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

exports.update = async (req, res, next) => {
    try {
        const existing = db.prepare(
            'SELECT * FROM users WHERE id = ?'
        ).get(req.params.id);
        if (!existing) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }

        const { name, email, role, password } = req.body;
        const nextName = name === undefined ? existing.name : name;
        const nextEmail = email === undefined
            ? existing.email
            : typeof email === 'string' ? email.trim().toLowerCase() : '';
        const nextRole = role === undefined ? existing.role : role;
        if (typeof nextName !== 'string' || !nextName.trim() ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail) ||
            !roles.includes(nextRole) ||
            (password !== undefined &&
                (typeof password !== 'string' || password.length < 8))) {
            return res.status(400).json({
                success: false,
                message: 'Invalid user fields'
            });
        }

        const passwordHash = password === undefined
            ? existing.password
            : await bcrypt.hash(password, 12);
        db.prepare(`
            UPDATE users
            SET name = ?, email = ?, role = ?, password = ?
            WHERE id = ?
        `).run(nextName.trim(), nextEmail, nextRole, passwordHash, req.params.id);
        const updated = db.prepare(
            `SELECT ${publicFields} FROM users WHERE id = ?`
        ).get(req.params.id);
        res.status(200).json({
            success: true,
            message: 'User updated successfully',
            data: updated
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

exports.remove = (req, res, next) => {
    try {
        const result = db.prepare(
            'DELETE FROM users WHERE id = ?'
        ).run(req.params.id);
        if (!result.changes) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }
        res.status(204).end();
    } catch (error) {
        if (error.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
            return res.status(409).json({
                success: false,
                message: 'Cannot delete a user linked to existing orders or deliveries'
            });
        }
        next(error);
    }
};

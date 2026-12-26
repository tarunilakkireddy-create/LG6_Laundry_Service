const bcrypt = require('bcrypt');
const db = require('../database/sqlite');
const { normalizePhone } = require('../utils/phone');

const roles = ['admin', 'delivery_staff', 'customer'];
const publicFields = 'id, name, email, phone, role, is_active, created_at';

function publicUser(user) {
    return {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone || '',
        role: user.role,
        isActive: user.is_active === 1,
        created_at: user.created_at
    };
}

exports.list = (req, res, next) => {
    try {
        const users = db.prepare(
            `SELECT ${publicFields} FROM users ORDER BY id`
        ).all();
        res.status(200).json({
            success: true,
            message: 'Users retrieved successfully',
            data: users.map(publicUser)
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
            data: publicUser(user)
        });
    } catch (error) {
        next(error);
    }
};

exports.create = async (req, res, next) => {
    try {
        const {
            name, email, password, role = 'customer',
            isActive = true
        } = req.body;
        const storedRole = role === 'delivery' ? 'delivery_staff' : role;
        const phone = normalizePhone(req.body.phone);
        if (typeof name !== 'string' || !name.trim() ||
            typeof email !== 'string' ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
            typeof password !== 'string' || password.length < 8 ||
            !roles.includes(storedRole) ||
            (storedRole !== 'admin' && !phone) ||
            (req.body.phone !== undefined && !phone) ||
            typeof isActive !== 'boolean') {
            return res.status(400).json({
                success: false,
                message: 'Valid name, email, password, role, phone, and active status are required'
            });
        }

        const hash = await bcrypt.hash(password, 12);
        const result = db.prepare(`
            INSERT INTO users (name, email, phone, password, role, is_active)
            VALUES (?, ?, ?, ?, ?, ?)
        `).run(
            name.trim(), email.trim().toLowerCase(), phone || '', hash,
            storedRole, isActive ? 1 : 0
        );
        const user = db.prepare(
            `SELECT ${publicFields} FROM users WHERE id = ?`
        ).get(result.lastInsertRowid);
        res.status(201).json({
            success: true,
            message: 'User created successfully',
            data: publicUser(user)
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

        const { name, email, role, password, isActive } = req.body;
        const nextName = name === undefined ? existing.name : name;
        const nextEmail = email === undefined
            ? existing.email
            : typeof email === 'string' ? email.trim().toLowerCase() : '';
        const nextRole = role === undefined
            ? existing.role
            : role === 'delivery' ? 'delivery_staff' : role;
        const nextPhone = req.body.phone === undefined
            ? existing.phone || ''
            : normalizePhone(req.body.phone);
        const nextActive = isActive === undefined
            ? existing.is_active === 1
            : isActive;
        if (typeof nextName !== 'string' || !nextName.trim() ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail) ||
            !roles.includes(nextRole) ||
            (req.body.phone !== undefined && !nextPhone) ||
            (nextRole !== 'admin' && nextRole !== existing.role && !nextPhone) ||
            (isActive !== undefined && typeof isActive !== 'boolean') ||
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
        const shouldRevokeTokens = nextRole !== existing.role ||
            nextActive !== (existing.is_active === 1) ||
            password !== undefined;
        const tokenVersion = existing.token_version +
            (shouldRevokeTokens ? 1 : 0);
        db.prepare(`
            UPDATE users
            SET name = ?, email = ?, phone = ?, role = ?, password = ?,
                is_active = ?, token_version = ?
            WHERE id = ?
        `).run(
            nextName.trim(), nextEmail, nextPhone || '', nextRole, passwordHash,
            nextActive ? 1 : 0, tokenVersion, req.params.id
        );
        const updated = db.prepare(
            `SELECT ${publicFields} FROM users WHERE id = ?`
        ).get(req.params.id);
        res.status(200).json({
            success: true,
            message: 'User updated successfully',
            data: publicUser(updated)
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

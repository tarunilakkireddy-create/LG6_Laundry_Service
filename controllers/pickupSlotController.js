const db = require('../database/sqlite');

function isValidDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value;
}

function isValidTime(value) {
    return typeof value === 'string' &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function validateSlot(body) {
    return isValidDate(body.slot_date) &&
        isValidTime(body.start_time) &&
        isValidTime(body.end_time) &&
        body.end_time > body.start_time &&
        Number.isInteger(body.capacity) && body.capacity > 0;
}

exports.list = (req, res, next) => {
    try {
        const slots = db.prepare(`
            SELECT ps.*,
                ps.capacity - COUNT(o.id) AS available_capacity
            FROM pickup_slots ps
            LEFT JOIN orders o
                ON o.pickup_slot_id = ps.id AND o.status != 'Cancelled'
            GROUP BY ps.id
            ORDER BY ps.slot_date, ps.start_time
        `).all();
        res.status(200).json({
            success: true,
            message: 'Pickup slots retrieved successfully',
            data: slots
        });
    } catch (error) {
        next(error);
    }
};

exports.get = (req, res, next) => {
    try {
        const slot = db.prepare(`
            SELECT ps.*,
                ps.capacity - COUNT(o.id) AS available_capacity
            FROM pickup_slots ps
            LEFT JOIN orders o
                ON o.pickup_slot_id = ps.id AND o.status != 'Cancelled'
            WHERE ps.id = ?
            GROUP BY ps.id
        `).get(req.params.id);
        if (!slot) {
            return res.status(404).json({
                success: false,
                message: 'Pickup slot not found'
            });
        }
        res.status(200).json({
            success: true,
            message: 'Pickup slot retrieved successfully',
            data: slot
        });
    } catch (error) {
        next(error);
    }
};

exports.create = (req, res, next) => {
    try {
        if (!validateSlot(req.body)) {
            return res.status(400).json({
                success: false,
                message: 'Valid slot_date (YYYY-MM-DD), start_time/end_time (HH:MM), and positive integer capacity are required'
            });
        }
        const duplicate = db.prepare(`
            SELECT id FROM pickup_slots
            WHERE slot_date = ? AND start_time = ? AND end_time = ?
        `).get(req.body.slot_date, req.body.start_time, req.body.end_time);
        if (duplicate) {
            return res.status(409).json({
                success: false,
                message: 'Pickup slot already exists'
            });
        }
        const result = db.prepare(`
            INSERT INTO pickup_slots (slot_date, start_time, end_time, capacity)
            VALUES (?, ?, ?, ?)
        `).run(
            req.body.slot_date,
            req.body.start_time,
            req.body.end_time,
            req.body.capacity
        );
        const slot = db.prepare(
            'SELECT * FROM pickup_slots WHERE id = ?'
        ).get(result.lastInsertRowid);
        res.status(201).json({
            success: true,
            message: 'Pickup slot created successfully',
            data: slot
        });
    } catch (error) {
        if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
            return res.status(409).json({
                success: false,
                message: 'Pickup slot already exists'
            });
        }
        next(error);
    }
};

exports.update = (req, res, next) => {
    try {
        if (!validateSlot(req.body)) {
            return res.status(400).json({
                success: false,
                message: 'Valid slot_date, start_time, end_time, and positive integer capacity are required'
            });
        }
        const current = db.prepare(
            'SELECT capacity FROM pickup_slots WHERE id = ?'
        ).get(req.params.id);
        if (!current) {
            return res.status(404).json({
                success: false,
                message: 'Pickup slot not found'
            });
        }
        const bookings = db.prepare(`
            SELECT COUNT(*) AS count
            FROM orders
            WHERE pickup_slot_id = ? AND status != 'Cancelled'
        `).get(req.params.id).count;
        if (req.body.capacity < bookings) {
            return res.status(409).json({
                success: false,
                message: 'Capacity cannot be lower than the number of active bookings'
            });
        }
        const duplicate = db.prepare(`
            SELECT id FROM pickup_slots
            WHERE slot_date = ? AND start_time = ? AND end_time = ? AND id != ?
        `).get(
            req.body.slot_date,
            req.body.start_time,
            req.body.end_time,
            req.params.id
        );
        if (duplicate) {
            return res.status(409).json({
                success: false,
                message: 'Pickup slot already exists'
            });
        }
        const result = db.prepare(`
            UPDATE pickup_slots
            SET slot_date = ?, start_time = ?, end_time = ?, capacity = ?
            WHERE id = ?
        `).run(
            req.body.slot_date,
            req.body.start_time,
            req.body.end_time,
            req.body.capacity,
            req.params.id
        );
        if (!result.changes) {
            return res.status(404).json({
                success: false,
                message: 'Pickup slot not found'
            });
        }
        res.status(200).json({
            success: true,
            message: 'Pickup slot updated successfully',
            data: db.prepare('SELECT * FROM pickup_slots WHERE id = ?')
                .get(req.params.id)
        });
    } catch (error) {
        if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
            return res.status(409).json({
                success: false,
                message: 'Pickup slot already exists'
            });
        }
        next(error);
    }
};

exports.remove = (req, res, next) => {
    try {
        const result = db.prepare(
            'DELETE FROM pickup_slots WHERE id = ?'
        ).run(req.params.id);
        if (!result.changes) {
            return res.status(404).json({
                success: false,
                message: 'Pickup slot not found'
            });
        }
        res.status(204).end();
    } catch (error) {
        if (error.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
            return res.status(409).json({
                success: false,
                message: 'Cannot delete a pickup slot used by an order'
            });
        }
        next(error);
    }
};

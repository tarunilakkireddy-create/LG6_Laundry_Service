const db = require('../database/sqlite');

exports.getAllServices = (req, res, next) => {
    try {
        const services = db.prepare(
            'SELECT * FROM services WHERE is_active = 1 ORDER BY id'
        ).all();

        res.status(200).json({
            success: true,
            message: 'Services retrieved successfully',
            data: services
        });
    } catch (error) {
        next(error);
    }
};

exports.getServiceById = (req, res, next) => {
    try {
        const service = db.prepare(
            'SELECT * FROM services WHERE id = ?'
        ).get(req.params.id);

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

exports.createService = (req, res, next) => {
    try {
        const { service_name, description } = req.body;

        if (!service_name || typeof service_name !== 'string' ||
            !service_name.trim()) {
            return res.status(400).json({
                success: false,
                message: 'Valid service name is required'
            });
        }

        if (description !== undefined &&
            typeof description !== 'string') {
            return res.status(400).json({
                success: false,
                message: 'Description must be text'
            });
        }

        const result = db.prepare(`
            INSERT INTO services (service_name, description)
            VALUES (?, ?)
        `).run(service_name.trim(), description || '');

        const service = db.prepare(
            'SELECT * FROM services WHERE id = ?'
        ).get(result.lastInsertRowid);

        res.status(201).json({
            success: true,
            message: 'Service created successfully',
            data: service
        });
    } catch (error) {
        if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
            return res.status(409).json({
                success: false,
                message: 'Service already exists'
            });
        }
        next(error);
    }
};

exports.updateService = (req, res, next) => {
    try {
        const { service_name, description, is_active } = req.body;

        if (!service_name || typeof service_name !== 'string' ||
            !service_name.trim()) {
            return res.status(400).json({
                success: false,
                message: 'Valid service name is required'
            });
        }

        if (description !== undefined &&
            typeof description !== 'string') {
            return res.status(400).json({
                success: false,
                message: 'Description must be text'
            });
        }

        if (is_active !== undefined &&
            ![0, 1].includes(is_active)) {
            return res.status(400).json({
                success: false,
                message: 'is_active must be 0 or 1'
            });
        }

        const existing = db.prepare(
            'SELECT * FROM services WHERE id = ?'
        ).get(req.params.id);

        if (!existing) {
            return res.status(404).json({
                success: false,
                message: 'Service not found'
            });
        }

        db.prepare(`
            UPDATE services
            SET service_name = ?,
                description = ?,
                is_active = ?
            WHERE id = ?
        `).run(
            service_name.trim(),
            description ?? existing.description,
            is_active ?? existing.is_active,
            req.params.id
        );

        const updated = db.prepare(
            'SELECT * FROM services WHERE id = ?'
        ).get(req.params.id);

        res.status(200).json({
            success: true,
            message: 'Service updated successfully',
            data: updated
        });
    } catch (error) {
        if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
            return res.status(409).json({
                success: false,
                message: 'Service name already exists'
            });
        }
        next(error);
    }
};

exports.deleteService = (req, res, next) => {
    try {
        const result = db.prepare(
            'DELETE FROM services WHERE id = ?'
        ).run(req.params.id);

        if (result.changes === 0) {
            return res.status(404).json({
                success: false,
                message: 'Service not found'
            });
        }

        res.status(204).end();
    } catch (error) {
        if (error.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
            return res.status(409).json({
                success: false,
                message: 'Cannot delete a service that has garment prices'
            });
        }
        next(error);
    }
};

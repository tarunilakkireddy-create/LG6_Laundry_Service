const db = require('../database/sqlite');

exports.getAllGarmentPrices = (req, res, next) => {
    try {
        const prices = db.prepare(`
            SELECT gp.id, gp.garment_name, gp.service_id,
                   s.service_name, gp.price
            FROM garment_prices gp
            JOIN services s ON gp.service_id = s.id
            WHERE s.is_active = 1
            ORDER BY gp.id
        `).all();

        res.status(200).json({
            success: true,
            message: 'Garment prices retrieved successfully',
            data: prices
        });
    } catch (error) {
        next(error);
    }
};

exports.getGarmentPriceDetails = (req, res, next) => {
    try {
        const prices = db.prepare(`
            SELECT gp.id, gp.garment_name, gp.service_id,
                   s.service_name, gp.price
            FROM garment_prices gp
            JOIN services s ON gp.service_id = s.id
            WHERE s.is_active = 1
            ORDER BY s.service_name, gp.garment_name, gp.id
        `).all();
        res.status(200).json({
            success: true,
            message: 'Garment price details retrieved successfully',
            data: prices
        });
    } catch (error) {
        next(error);
    }
};

exports.getGarmentPriceById = (req, res, next) => {
    try {
        const price = db.prepare(`
            SELECT gp.id, gp.garment_name, gp.service_id,
                   s.service_name, gp.price
            FROM garment_prices gp
            JOIN services s ON gp.service_id = s.id
            WHERE gp.id = ? AND s.is_active = 1
        `).get(req.params.id);

        if (!price) {
            return res.status(404).json({
                success: false,
                message: 'Garment price not found'
            });
        }

        res.status(200).json({
            success: true,
            message: 'Garment price retrieved successfully',
            data: price
        });
    } catch (error) {
        next(error);
    }
};

exports.createGarmentPrice = (req, res, next) => {
    try {
        const { garment_name, service_id, price } = req.body;

        if (typeof garment_name !== 'string' || !garment_name.trim() ||
            !Number.isInteger(service_id) ||
            price === undefined || !Number.isFinite(Number(price)) ||
            Number(price) < 0) {
            return res.status(400).json({
                success: false,
                message: 'Valid garment_name, service_id and non-negative price are required'
            });
        }

        const service = db.prepare(
            'SELECT id FROM services WHERE id = ?'
        ).get(service_id);

        if (!service) {
            return res.status(400).json({
                success: false,
                message: 'Invalid service_id'
            });
        }

        const duplicate = db.prepare(`
            SELECT id FROM garment_prices
            WHERE service_id = ? AND lower(garment_name) = lower(?)
        `).get(service_id, garment_name.trim());
        if (duplicate) {
            return res.status(409).json({
                success: false,
                message: 'A price for this garment and service already exists'
            });
        }

        const result = db.prepare(`
            INSERT INTO garment_prices (garment_name, service_id, price)
            VALUES (?, ?, ?)
        `).run(garment_name.trim(), service_id, Number(price));

        res.status(201).json({
            success: true,
            message: 'Garment price created successfully',
            data: db.prepare('SELECT * FROM garment_prices WHERE id = ?')
                .get(result.lastInsertRowid)
        });
    } catch (error) {
        next(error);
    }
};

exports.updateGarmentPrice = (req, res, next) => {
    try {
        const { garment_name, service_id, price } = req.body;

        if (typeof garment_name !== 'string' || !garment_name.trim() ||
            !Number.isInteger(service_id) ||
            price === undefined || !Number.isFinite(Number(price)) ||
            Number(price) < 0) {
            return res.status(400).json({
                success: false,
                message: 'Valid garment_name, service_id and non-negative price are required'
            });
        }

        const existing = db.prepare(
            'SELECT id FROM garment_prices WHERE id = ?'
        ).get(req.params.id);

        if (!existing) {
            return res.status(404).json({
                success: false,
                message: 'Garment price not found'
            });
        }

        const service = db.prepare(
            'SELECT id FROM services WHERE id = ?'
        ).get(service_id);

        if (!service) {
            return res.status(400).json({
                success: false,
                message: 'Invalid service_id'
            });
        }

        const duplicate = db.prepare(`
            SELECT id FROM garment_prices
            WHERE service_id = ? AND lower(garment_name) = lower(?) AND id != ?
        `).get(service_id, garment_name.trim(), req.params.id);
        if (duplicate) {
            return res.status(409).json({
                success: false,
                message: 'A price for this garment and service already exists'
            });
        }

        db.prepare(`
            UPDATE garment_prices
            SET garment_name = ?, service_id = ?, price = ?
            WHERE id = ?
        `).run(garment_name.trim(), service_id, Number(price), req.params.id);

        res.status(200).json({
            success: true,
            message: 'Garment price updated successfully',
            data: db.prepare('SELECT * FROM garment_prices WHERE id = ?')
                .get(req.params.id)
        });
    } catch (error) {
        next(error);
    }
};

exports.deleteGarmentPrice = (req, res, next) => {
    try {
        const result = db.prepare(
            'DELETE FROM garment_prices WHERE id = ?'
        ).run(req.params.id);

        if (result.changes === 0) {
            return res.status(404).json({
                success: false,
                message: 'Garment price not found'
            });
        }

        res.status(204).send();
    } catch (error) {
        next(error);
    }
};

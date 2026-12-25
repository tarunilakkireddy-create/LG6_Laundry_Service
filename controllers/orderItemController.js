const db = require('../database/sqlite');

const itemSelect = `
    SELECT oi.id, oi.order_id, oi.garment_price_id, gp.garment_name,
           s.service_name, oi.quantity, oi.unit_price,
           oi.quantity * oi.unit_price AS item_total
    FROM order_items oi
    JOIN garment_prices gp ON gp.id = oi.garment_price_id
    JOIN services s ON s.id = gp.service_id
`;

function recalculateTotal(orderId) {
    db.prepare(`
        UPDATE orders
        SET total_amount = (
            SELECT COALESCE(ROUND(SUM(quantity * unit_price), 2), 0)
            FROM order_items WHERE order_id = ?
        )
        WHERE id = ?
    `).run(orderId, orderId);
}

function canAccessItem(itemId, user) {
    return db.prepare(`
        SELECT oi.id
        FROM order_items oi
        JOIN orders o ON o.id = oi.order_id
        WHERE oi.id = ?
          AND (
            ? = 'admin'
            OR (? = 'customer' AND o.customer_id = ?)
            OR (? = 'delivery_staff' AND EXISTS (
                SELECT 1 FROM deliveries d
                WHERE d.order_id = o.id AND d.delivery_staff_id = ?
            ))
          )
    `).get(itemId, user.role, user.role, user.id, user.role, user.id);
}

exports.list = (req, res, next) => {
    try {
        const rows = db.prepare(`
            ${itemSelect}
            JOIN orders o ON o.id = oi.order_id
            WHERE (
                ? = 'admin'
                OR (? = 'customer' AND o.customer_id = ?)
                OR (? = 'delivery_staff' AND EXISTS (
                    SELECT 1 FROM deliveries d
                    WHERE d.order_id = o.id AND d.delivery_staff_id = ?
                ))
            )
            ORDER BY oi.id
        `).all(req.user.role, req.user.role, req.user.id, req.user.role, req.user.id);
        res.status(200).json({
            success: true,
            message: 'Order items retrieved successfully',
            data: rows
        });
    } catch (error) {
        next(error);
    }
};

exports.get = (req, res, next) => {
    try {
        if (!canAccessItem(req.params.id, req.user)) {
            return res.status(404).json({
                success: false,
                message: 'Order item not found'
            });
        }
        const item = db.prepare(`${itemSelect} WHERE oi.id = ?`)
            .get(req.params.id);
        res.status(200).json({
            success: true,
            message: 'Order item retrieved successfully',
            data: item
        });
    } catch (error) {
        next(error);
    }
};

exports.create = (req, res, next) => {
    try {
        const { order_id: orderId, garment_price_id: priceId, quantity } =
            req.body;
        if (!Number.isInteger(orderId) || orderId < 1 ||
            !Number.isInteger(priceId) || priceId < 1 ||
            !Number.isInteger(quantity) || quantity < 1) {
            return res.status(400).json({
                success: false,
                message: 'Valid order_id, garment_price_id, and positive quantity are required'
            });
        }
        const order = db.prepare(
            'SELECT id FROM orders WHERE id = ?'
        ).get(orderId);
        if (!order) {
            return res.status(404).json({
                success: false,
                message: 'Order not found'
            });
        }
        const price = db.prepare(
            'SELECT id, price FROM garment_prices WHERE id = ?'
        ).get(priceId);
        if (!price) {
            return res.status(404).json({
                success: false,
                message: 'Garment price not found'
            });
        }

        const add = db.transaction(() => {
            const result = db.prepare(`
                INSERT INTO order_items (
                    order_id, garment_price_id, quantity, unit_price
                )
                VALUES (?, ?, ?, ?)
            `).run(orderId, priceId, quantity, price.price);
            recalculateTotal(orderId);
            return result.lastInsertRowid;
        });
        const id = add();
        res.status(201).json({
            success: true,
            message: 'Order item created successfully',
            data: db.prepare(`${itemSelect} WHERE oi.id = ?`).get(id)
        });
    } catch (error) {
        next(error);
    }
};

exports.update = (req, res, next) => {
    try {
        const { garment_price_id: priceId, quantity } = req.body;
        if (!Number.isInteger(priceId) || priceId < 1 ||
            !Number.isInteger(quantity) || quantity < 1) {
            return res.status(400).json({
                success: false,
                message: 'Valid garment_price_id and positive quantity are required'
            });
        }
        const existing = db.prepare(
            'SELECT * FROM order_items WHERE id = ?'
        ).get(req.params.id);
        if (!existing) {
            return res.status(404).json({
                success: false,
                message: 'Order item not found'
            });
        }
        const price = db.prepare(
            'SELECT id, price FROM garment_prices WHERE id = ?'
        ).get(priceId);
        if (!price) {
            return res.status(404).json({
                success: false,
                message: 'Garment price not found'
            });
        }
        const update = db.transaction(() => {
            db.prepare(`
                UPDATE order_items
                SET garment_price_id = ?, quantity = ?, unit_price = ?
                WHERE id = ?
            `).run(priceId, quantity, price.price, req.params.id);
            recalculateTotal(existing.order_id);
        });
        update();
        res.status(200).json({
            success: true,
            message: 'Order item updated successfully',
            data: db.prepare(`${itemSelect} WHERE oi.id = ?`)
                .get(req.params.id)
        });
    } catch (error) {
        next(error);
    }
};

exports.remove = (req, res, next) => {
    try {
        const remove = db.transaction(() => {
            const item = db.prepare(
                'SELECT order_id FROM order_items WHERE id = ?'
            ).get(req.params.id);
            if (!item) return false;
            db.prepare('DELETE FROM order_items WHERE id = ?')
                .run(req.params.id);
            recalculateTotal(item.order_id);
            return true;
        });
        if (!remove()) {
            return res.status(404).json({
                success: false,
                message: 'Order item not found'
            });
        }
        res.status(204).end();
    } catch (error) {
        next(error);
    }
};

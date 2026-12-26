const db = require('../database/sqlite');

const allowedDeliveryStatuses = [
    'pending', 'assigned', 'picked_up', 'in_transit', 'delivered', 'failed'
];
const deliveryTransitions = {
    pending: ['assigned'],
    assigned: ['picked_up', 'failed'],
    picked_up: ['in_transit', 'failed'],
    in_transit: ['delivered', 'failed'],
    failed: ['assigned'],
    delivered: []
};

function canAccess(deliveryId, user) {
    return db.prepare(`
        SELECT d.id
        FROM deliveries d
        JOIN orders o ON o.id = d.order_id
        WHERE d.id = ?
          AND (
            ? = 'admin'
            OR (? = 'customer' AND o.customer_id = ?)
            OR (? = 'delivery_staff' AND d.delivery_staff_id = ?)
          )
    `).get(deliveryId, user.role, user.role, user.id, user.role, user.id);
}

exports.list = (req, res, next) => {
    try {
        const deliveries = db.prepare(`
            SELECT d.*, o.order_number, o.customer_id, o.status AS order_status,
                   o.pickup_address, c.name AS customer_name,
                   c.phone AS customer_phone,
                   s.slot_date, s.start_time, s.end_time,
                   u.name AS delivery_staff_name, u.phone AS delivery_staff_phone
            FROM deliveries d
            JOIN orders o ON o.id = d.order_id
            JOIN users c ON c.id = o.customer_id
            JOIN pickup_slots s ON s.id = o.pickup_slot_id
            LEFT JOIN users u ON u.id = d.delivery_staff_id
            WHERE (
                ? = 'admin'
                OR (? = 'customer' AND o.customer_id = ?)
                OR (? = 'delivery_staff' AND d.delivery_staff_id = ?)
            )
            ORDER BY d.id DESC
        `).all(req.user.role, req.user.role, req.user.id, req.user.role, req.user.id);
        res.status(200).json({
            success: true,
            message: 'Deliveries retrieved successfully',
            data: deliveries
        });
    } catch (error) {
        next(error);
    }
};

exports.get = (req, res, next) => {
    try {
        if (!canAccess(req.params.id, req.user)) {
            return res.status(404).json({
                success: false,
                message: 'Delivery not found'
            });
        }
        const delivery = db.prepare(`
            SELECT d.*, o.order_number, o.customer_id, o.status AS order_status,
                   o.pickup_address, c.name AS customer_name,
                   c.phone AS customer_phone,
                   s.slot_date, s.start_time, s.end_time,
                   u.name AS delivery_staff_name, u.phone AS delivery_staff_phone
            FROM deliveries d
            JOIN orders o ON o.id = d.order_id
            JOIN users c ON c.id = o.customer_id
            JOIN pickup_slots s ON s.id = o.pickup_slot_id
            LEFT JOIN users u ON u.id = d.delivery_staff_id
            WHERE d.id = ?
        `).get(req.params.id);
        res.status(200).json({
            success: true,
            message: 'Delivery retrieved successfully',
            data: delivery
        });
    } catch (error) {
        next(error);
    }
};

exports.create = (req, res, next) => {
    try {
        const { order_id: orderId, delivery_staff_id: staffId = null } = req.body;
        if (!Number.isInteger(orderId) || orderId < 1 ||
            (staffId !== null && (!Number.isInteger(staffId) || staffId < 1))) {
            return res.status(400).json({
                success: false,
                message: 'Valid order_id and optional delivery_staff_id are required'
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
        if (staffId !== null) {
            const staff = db.prepare(
                "SELECT id FROM users WHERE id = ? AND role = 'delivery_staff' AND is_active = 1"
            ).get(staffId);
            if (!staff) {
                return res.status(400).json({
                    success: false,
                    message: 'delivery_staff_id must identify an active delivery staff user'
                });
            }
        }
        const result = db.prepare(`
            INSERT INTO deliveries (order_id, delivery_staff_id, delivery_status)
            VALUES (?, ?, ?)
        `).run(orderId, staffId, staffId === null ? 'pending' : 'assigned');
        res.status(201).json({
            success: true,
            message: 'Delivery created successfully',
            data: db.prepare('SELECT * FROM deliveries WHERE id = ?')
                .get(result.lastInsertRowid)
        });
    } catch (error) {
        if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
            return res.status(409).json({
                success: false,
                message: 'A delivery is already assigned to this order'
            });
        }
        next(error);
    }
};

exports.update = (req, res, next) => {
    try {
        const existing = db.prepare(
            'SELECT * FROM deliveries WHERE id = ?'
        ).get(req.params.id);
        if (!existing) {
            return res.status(404).json({
                success: false,
                message: 'Delivery not found'
            });
        }
        const staffUpdating = req.user.role === 'delivery_staff';
        if (staffUpdating && existing.delivery_staff_id !== req.user.id) {
            return res.status(404).json({
                success: false,
                message: 'Delivery not found'
            });
        }
        const { delivery_staff_id: requestedStaffId, delivery_status: status } =
            req.body;
        if (typeof status !== 'string' ||
            !allowedDeliveryStatuses.includes(status) ||
            !deliveryTransitions[existing.delivery_status].includes(status)) {
            return res.status(400).json({
                success: false,
                message: `Invalid delivery status transition from ${existing.delivery_status}`
            });
        }
        if (staffUpdating &&
            !['picked_up', 'in_transit', 'delivered', 'failed'].includes(status)) {
            return res.status(403).json({
                success: false,
                message: 'Delivery staff may only update delivery progress'
            });
        }
        const staffId = staffUpdating
            ? existing.delivery_staff_id
            : requestedStaffId === undefined
                ? existing.delivery_staff_id
                : requestedStaffId;
        if (staffId !== null && (!Number.isInteger(staffId) || staffId < 1)) {
            return res.status(400).json({
                success: false,
                message: 'delivery_staff_id must be a positive integer or null'
            });
        }
        if (status === 'assigned' && staffId === null) {
            return res.status(400).json({
                success: false,
                message: 'A delivery staff member must be assigned before setting assigned status'
            });
        }
        if (staffId !== null) {
            const staff = db.prepare(
                "SELECT id FROM users WHERE id = ? AND role = 'delivery_staff' AND is_active = 1"
            ).get(staffId);
            if (!staff) {
                return res.status(400).json({
                    success: false,
                    message: 'delivery_staff_id must identify an active delivery staff user'
                });
            }

            const order = db.prepare(
                'SELECT status FROM orders WHERE id = ?'
            ).get(existing.order_id);
            const requiredOrderStatus = {
                picked_up: 'Confirmed',
                in_transit: 'Ready for Delivery',
                delivered: 'Out for Delivery'
            }[status];
            if (requiredOrderStatus && order.status !== requiredOrderStatus) {
                return res.status(409).json({
                    success: false,
                    message: `Order must be ${requiredOrderStatus} before this delivery update`
                });
            }
        }

        const update = db.transaction(() => {
            db.prepare(`
                UPDATE deliveries
                SET delivery_staff_id = ?, delivery_status = ?,
                    delivered_at = CASE WHEN ? = 'delivered'
                        THEN CURRENT_TIMESTAMP ELSE delivered_at END
                        
                WHERE id = ?
            `).run(staffId, status, status, req.params.id);

            const orderStatus = {
                picked_up: 'Picked Up',
                in_transit: 'Out for Delivery',
                delivered: 'Delivered'
            }[status];
            if (orderStatus) {
                db.prepare('UPDATE orders SET status = ? WHERE id = ?')
                    .run(orderStatus, existing.order_id);
            }
        });
        update();
        res.status(200).json({
            success: true,
            message: 'Delivery updated successfully',
            data: db.prepare('SELECT * FROM deliveries WHERE id = ?')
                .get(req.params.id)
        });
    } catch (error) {
        next(error);
    }
};

exports.remove = (req, res, next) => {
    try {
        const result = db.prepare(
            'DELETE FROM deliveries WHERE id = ?'
        ).run(req.params.id);
        if (!result.changes) {
            return res.status(404).json({
                success: false,
                message: 'Delivery not found'
            });
        }
        res.status(204).end();
    } catch (error) {
        next(error);
    }
};

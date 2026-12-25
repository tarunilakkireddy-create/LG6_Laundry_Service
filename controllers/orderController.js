const { randomUUID } = require('crypto');
const db = require('../database/sqlite');

const statusTransitions = {
    Pending: ['Confirmed', 'Cancelled'],
    Confirmed: ['Picked Up', 'Cancelled'],
    'Picked Up': ['Processing'],
    Processing: ['Ready for Delivery'],
    'Ready for Delivery': ['Out for Delivery'],
    'Out for Delivery': ['Delivered'],
    Delivered: [],
    Cancelled: []
};

function isPositiveInteger(value) {
    return Number.isInteger(value) && value > 0;
}

function getOrderAccess(orderId, user) {
    const order = db.prepare(`
        SELECT o.*
        FROM orders o
        WHERE o.id = ?
          AND (
            ? = 'admin'
            OR (? = 'customer' AND o.customer_id = ?)
            OR (? = 'delivery_staff' AND EXISTS (
                SELECT 1 FROM deliveries d
                WHERE d.order_id = o.id AND d.delivery_staff_id = ?
            ))
          )
    `).get(orderId, user.role, user.role, user.id, user.role, user.id);
    return order;
}

function getDetails(orderId) {
    const order = db.prepare(`
        SELECT o.*, u.name AS customer_name, u.email AS customer_email,
               ps.slot_date, ps.start_time, ps.end_time,
               d.id AS delivery_id, d.delivery_staff_id,
               d.delivery_status, d.delivered_at
        FROM orders o
        JOIN users u ON u.id = o.customer_id
        JOIN pickup_slots ps ON ps.id = o.pickup_slot_id
        LEFT JOIN deliveries d ON d.order_id = o.id
        WHERE o.id = ?
    `).get(orderId);
    if (!order) return null;

    const items = db.prepare(`
        SELECT oi.id, oi.garment_price_id, gp.garment_name,
               gp.service_id, s.service_name, oi.quantity, oi.unit_price,
               oi.quantity * oi.unit_price AS item_total
        FROM order_items oi
        JOIN garment_prices gp ON gp.id = oi.garment_price_id
        JOIN services s ON s.id = gp.service_id
        WHERE oi.order_id = ?
        ORDER BY oi.id
    `).all(orderId);
    return { ...order, items };
}

exports.getAllOrders = (req, res, next) => {
    try {
        let query = `
            SELECT o.*
            FROM orders o
            WHERE (
                ? = 'admin'
                OR (? = 'customer' AND o.customer_id = ?)
                OR (? = 'delivery_staff' AND EXISTS (
                    SELECT 1 FROM deliveries d
                    WHERE d.order_id = o.id AND d.delivery_staff_id = ?
                ))
            )
            ORDER BY o.id DESC
        `;
        const orders = db.prepare(query).all(
            req.user.role, req.user.role, req.user.id,
            req.user.role, req.user.id
        );
        res.status(200).json({
            success: true,
            message: 'Orders retrieved successfully',
            data: orders
        });
    } catch (error) {
        next(error);
    }
};

exports.getOrderById = (req, res, next) => {
    try {
        const order = getOrderAccess(req.params.id, req.user);
        if (!order) {
            return res.status(404).json({
                success: false,
                message: 'Order not found'
            });
        }
        res.status(200).json({
            success: true,
            message: 'Order retrieved successfully',
            data: order
        });
    } catch (error) {
        next(error);
    }
};

exports.getOrderDetails = (req, res, next) => {
    try {
        if (!getOrderAccess(req.params.id, req.user)) {
            return res.status(404).json({
                success: false,
                message: 'Order not found'
            });
        }
        res.status(200).json({
            success: true,
            message: 'Order details retrieved successfully',
            data: getDetails(req.params.id)
        });
    } catch (error) {
        next(error);
    }
};

exports.createOrder = (req, res, next) => {
    try {
        const {
            customer_id: requestedCustomerId,
            pickup_slot_id: pickupSlotId,
            pickup_address: pickupAddress,
            items
        } = req.body;
        if (Object.prototype.hasOwnProperty.call(req.body, 'total_amount')) {
            return res.status(400).json({
                success: false,
                message: 'total_amount is calculated by the server and must not be provided'
            });
        }
        const customerId = req.user.role === 'admin'
            ? requestedCustomerId
            : req.user.id;

        if (!isPositiveInteger(customerId) ||
            !isPositiveInteger(pickupSlotId) ||
            typeof pickupAddress !== 'string' || !pickupAddress.trim() ||
            !Array.isArray(items) || items.length === 0 ||
            items.some((item) =>
                !item || !isPositiveInteger(item.garment_price_id) ||
                !isPositiveInteger(item.quantity)) ||
            new Set(items.map((item) => item.garment_price_id)).size !== items.length) {
            return res.status(400).json({
                success: false,
                message: 'Valid customer, pickup slot, pickup address, and unique garment items with positive quantities are required'
            });
        }

        const create = db.transaction(() => {
            const customer = db.prepare(
                'SELECT id FROM users WHERE id = ?'
            ).get(customerId);
            if (!customer) {
                const error = new Error('Customer not found');
                error.status = 404;
                throw error;
            }
            const slot = db.prepare(
                'SELECT id, capacity FROM pickup_slots WHERE id = ?'
            ).get(pickupSlotId);
            if (!slot) {
                const error = new Error('Pickup slot not found');
                error.status = 404;
                throw error;
            }
            const bookings = db.prepare(`
                SELECT COUNT(*) AS count
                FROM orders
                WHERE pickup_slot_id = ? AND status != 'Cancelled'
            `).get(pickupSlotId).count;
            if (bookings >= slot.capacity) {
                const error = new Error('Pickup slot is full');
                error.status = 409;
                throw error;
            }

            const readPrice = db.prepare(`
                SELECT gp.id, gp.price
                FROM garment_prices gp
                JOIN services s ON s.id = gp.service_id
                WHERE gp.id = ? AND s.is_active = 1
            `);
            const pricedItems = items.map((item) => {
                const price = readPrice.get(item.garment_price_id);
                if (!price) {
                    const error = new Error(
                        `Garment price ${item.garment_price_id} was not found or is inactive`
                    );
                    error.status = 400;
                    throw error;
                }
                return { ...item, unitPrice: price.price };
            });
            const total = Math.round(pricedItems.reduce(
                (sum, item) => sum + item.unitPrice * item.quantity, 0
            ) * 100) / 100;
            const orderNumber = `ORD-${Date.now()}-${randomUUID().slice(0, 8)}`;
            const inserted = db.prepare(`
                INSERT INTO orders (
                    order_number, customer_id, pickup_slot_id, pickup_address,
                    total_amount
                )
                VALUES (?, ?, ?, ?, ?)
            `).run(
                orderNumber, customerId, pickupSlotId,
                pickupAddress.trim(), total
            );
            const addItem = db.prepare(`
                INSERT INTO order_items (
                    order_id, garment_price_id, quantity, unit_price
                )
                VALUES (?, ?, ?, ?)
            `);
            for (const item of pricedItems) {
                addItem.run(
                    inserted.lastInsertRowid,
                    item.garment_price_id,
                    item.quantity,
                    item.unitPrice
                );
            }
            return inserted.lastInsertRowid;
        });

        const orderId = create();
        res.status(201).json({
            success: true,
            message: 'Order created successfully',
            data: getDetails(orderId)
        });
    } catch (error) {
        next(error);
    }
};

exports.updateOrder = (req, res, next) => {
    try {
        const existing = db.prepare(
            'SELECT * FROM orders WHERE id = ?'
        ).get(req.params.id);
        if (!existing) {
            return res.status(404).json({
                success: false,
                message: 'Order not found'
            });
        }
        if (Object.prototype.hasOwnProperty.call(req.body, 'total_amount') ||
            Object.prototype.hasOwnProperty.call(req.body, 'customer_id')) {
            return res.status(400).json({
                success: false,
                message: 'Order totals and customer ownership cannot be changed directly'
            });
        }

        const { pickup_slot_id: pickupSlotId, pickup_address: pickupAddress, status } =
            req.body;
        const nextSlotId = pickupSlotId === undefined
            ? existing.pickup_slot_id
            : pickupSlotId;
        const nextAddress = pickupAddress === undefined
            ? existing.pickup_address
            : pickupAddress;
        if (!isPositiveInteger(nextSlotId) ||
            typeof nextAddress !== 'string' || !nextAddress.trim()) {
            return res.status(400).json({
                success: false,
                message: 'Invalid pickup slot or address'
            });
        }
        if (status !== undefined &&
            (!Object.prototype.hasOwnProperty.call(statusTransitions, status) ||
                !statusTransitions[existing.status].includes(status))) {
            return res.status(400).json({
                success: false,
                message: `Invalid status transition from ${existing.status}`
            });
        }
        const slot = db.prepare(
            'SELECT id, capacity FROM pickup_slots WHERE id = ?'
        ).get(nextSlotId);
        if (!slot) {
            return res.status(404).json({
                success: false,
                message: 'Pickup slot not found'
            });
        }
        if (nextSlotId !== existing.pickup_slot_id) {
            const bookings = db.prepare(`
                SELECT COUNT(*) AS count
                FROM orders
                WHERE pickup_slot_id = ? AND status != 'Cancelled'
            `).get(nextSlotId).count;
            if (bookings >= slot.capacity) {
                return res.status(409).json({
                    success: false,
                    message: 'Pickup slot is full'
                });
            }
        }

        db.prepare(`
            UPDATE orders
            SET pickup_slot_id = ?, pickup_address = ?, status = ?
            WHERE id = ?
        `).run(
            nextSlotId, nextAddress.trim(), status || existing.status,
            req.params.id
        );
        res.status(200).json({
            success: true,
            message: 'Order updated successfully',
            data: getDetails(req.params.id)
        });
    } catch (error) {
        next(error);
    }
};

exports.cancelOrder = (req, res, next) => {
    try {
        const order = db.prepare(
            'SELECT status FROM orders WHERE id = ? AND customer_id = ?'
        ).get(req.params.id, req.user.id);
        if (!order) {
            return res.status(404).json({
                success: false,
                message: 'Order not found'
            });
        }
        if (order.status !== 'Pending') {
            return res.status(409).json({
                success: false,
                message: 'Only pending orders can be cancelled'
            });
        }
        db.prepare(
            "UPDATE orders SET status = 'Cancelled' WHERE id = ?"
        ).run(req.params.id);
        res.status(200).json({
            success: true,
            message: 'Order cancelled successfully',
            data: db.prepare('SELECT * FROM orders WHERE id = ?')
                .get(req.params.id)
        });
    } catch (error) {
        next(error);
    }
};

exports.deleteOrder = (req, res, next) => {
    try {
        const remove = db.transaction((orderId) => {
            const exists = db.prepare(
                'SELECT id FROM orders WHERE id = ?'
            ).get(orderId);
            if (!exists) return false;
            db.prepare('DELETE FROM deliveries WHERE order_id = ?').run(orderId);
            db.prepare('DELETE FROM orders WHERE id = ?').run(orderId);
            return true;
        });
        if (!remove(req.params.id)) {
            return res.status(404).json({
                success: false,
                message: 'Order not found'
            });
        }
        res.status(204).end();
    } catch (error) {
        next(error);
    }
};

exports.getOrderDetailsForInvoice = getDetails;

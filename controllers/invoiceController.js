const { generateInvoice } = require('../services/invoiceService');
const db = require('../database/sqlite');

exports.getInvoice = async (req, res, next) => {
    try {
        const order = db.prepare(`
            SELECT id FROM orders
            WHERE id = ?
              AND (
                ? = 'admin'
                OR (? = 'customer' AND customer_id = ?)
                OR (? = 'delivery_staff' AND EXISTS (
                    SELECT 1 FROM deliveries d
                    WHERE d.order_id = orders.id AND d.delivery_staff_id = ?
                ))
              )
        `).get(
            req.params.id, req.user.role, req.user.role, req.user.id,
            req.user.role, req.user.id
        );
        if (!order) {
            return res.status(404).json({
                success: false,
                message: 'Order not found'
            });
        }

        const generated = await generateInvoice(order.id);
        res.status(200)
            .type('text/plain')
            .set('Content-Disposition', `attachment; filename="${generated.fileName}"`)
            .send(generated.invoice);
    } catch (error) {
        next(error);
    }
};

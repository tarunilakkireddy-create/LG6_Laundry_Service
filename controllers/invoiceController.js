const { generateInvoice } = require('../services/invoiceService');
const fs = require('fs');
const { pipeline } = require('stream/promises');
const db = require('../database/sqlite');

exports.getInvoice = async (req, res, next) => {
    try {
        if (req.user.role === 'delivery_staff') {
            return res.status(403).json({
                success: false,
                message: 'Invoices are available to customers and administrators'
            });
        }
        const order = db.prepare(`
            SELECT id FROM orders
            WHERE id = ?
              AND (
                ? = 'admin'
                OR (? = 'customer' AND customer_id = ?)
              )
        `).get(req.params.id, req.user.role, req.user.role, req.user.id);
        if (!order) {
            return res.status(404).json({
                success: false,
                message: 'Order not found'
            });
        }

        const generated = await generateInvoice(order.id);
        res.status(200)
            .type('application/pdf')
            .set('Content-Disposition', `attachment; filename="${generated.fileName}"`)
            .set('Cache-Control', 'private, no-store');
        await pipeline(fs.createReadStream(generated.filePath), res);
    } catch (error) {
        next(error);
    }
};

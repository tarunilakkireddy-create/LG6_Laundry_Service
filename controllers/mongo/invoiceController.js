const { pipeline } = require('stream/promises');
const fs = require('fs');
const Order = require('../../models/mongo/Order');
const { createInvoiceFile } = require('../../services/pdfInvoiceFileService');

exports.getInvoice = async (req, res, next) => {
    try {
        if (req.user.role === 'delivery') {
            return res.status(403).json({
                success: false,
                message: 'Invoices are available to customers and administrators'
            });
        }
        const filter = { _id: req.params.id };
        if (req.user.role === 'customer') filter.customer = req.user.id;
        const order = await Order.findOne(filter)
            .populate('customer', 'name email')
            .populate('pickupSlot')
            .populate({
                path: 'items',
                populate: {
                    path: 'garmentPrice',
                    populate: { path: 'service', select: 'serviceName' }
                }
            });
        if (!order) {
            return res.status(404).json({
                success: false,
                message: 'Order not found'
            });
        }
        const generated = await createInvoiceFile({
            id: order.id,
            orderNumber: order.orderNumber,
            createdAt: order.createdAt,
            status: order.status,
            totalAmount: order.totalAmount,
            customer: order.customer,
            pickupAddress: order.pickupAddress,
            pickupTime: order.pickupTime,
            pickupSlot: order.pickupSlot,
            items: order.items.map((item) => ({
                garmentName: item.garmentPrice.garmentName,
                serviceName: item.garmentPrice.service.serviceName,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
                itemTotal: item.quantity * item.unitPrice
            }))
        });
        res.status(200)
            .type('application/pdf')
            .set('Content-Disposition', `attachment; filename="${generated.fileName}"`)
            .set('Cache-Control', 'private, no-store');
        await pipeline(fs.createReadStream(generated.filePath), res);
    } catch (error) {
        next(error);
    }
};

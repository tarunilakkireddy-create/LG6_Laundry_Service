const fs = require('fs/promises');
const path = require('path');
const Order = require('../../models/mongo/Order');
const Delivery = require('../../models/mongo/Delivery');

const invoiceDirectory = path.join(__dirname, '..', '..', 'invoices');

exports.getInvoice = async (req, res, next) => {
    try {
        const filter = { _id: req.params.id };
        if (req.user.role === 'customer') filter.customer = req.user.id;
        if (req.user.role === 'delivery_staff') {
            const assigned = await Delivery.exists({
                order: req.params.id,
                deliveryStaff: req.user.id
            });
            if (!assigned) {
                return res.status(404).json({
                    success: false,
                    message: 'Order not found'
                });
            }
        }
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

        const lines = order.items.map((item) => {
            const price = item.garmentPrice;
            return `${price.garmentName} | ${price.service.serviceName} | ` +
                `${item.quantity} | INR ${item.unitPrice.toFixed(2)} | ` +
                `INR ${(item.quantity * item.unitPrice).toFixed(2)}`;
        });
        const slot = order.pickupSlot;
        const invoice = [
            `Invoice: INV-${order.orderNumber}`,
            `Order ID: ${order.id}`,
            `Order Number: ${order.orderNumber}`,
            `Order Date: ${order.createdAt.toISOString()}`,
            `Customer: ${order.customer.name} (${order.customer.email})`,
            `Pickup Address: ${order.pickupAddress}`,
            `Pickup Slot: ${slot.slotDate.toISOString().slice(0, 10)} ${slot.startTime}-${slot.endTime}`,
            '',
            'Garment | Service | Quantity | Unit Price | Item Total',
            ...lines,
            '',
            `Subtotal: INR ${order.totalAmount.toFixed(2)}`,
            `Total: INR ${order.totalAmount.toFixed(2)}`,
            ''
        ].join('\n');
        const fileName = `invoice-${order.id}.txt`;
        await fs.mkdir(invoiceDirectory, { recursive: true });
        await fs.writeFile(path.join(invoiceDirectory, fileName), invoice, 'utf8');
        res.status(200)
            .type('text/plain')
            .set('Content-Disposition', `attachment; filename="${fileName}"`)
            .send(invoice);
    } catch (error) {
        next(error);
    }
};

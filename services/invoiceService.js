const orderController = require('../controllers/orderController');
const { createInvoiceFile } = require('./pdfInvoiceFileService');

async function generateInvoice(orderId) {
    const order = orderController.getOrderDetailsForInvoice(orderId);
    if (!order) {
        const error = new Error('Order not found');
        error.status = 404;
        throw error;
    }

    return createInvoiceFile({
        id: order.id,
        orderNumber: order.order_number,
        createdAt: order.created_at,
        status: order.status,
        totalAmount: order.total_amount,
        customer: {
            name: order.customer_name,
            email: order.customer_email
        },
        pickupAddress: order.pickup_address,
        pickupSlot: {
            slotDate: order.slot_date,
            startTime: order.start_time,
            endTime: order.end_time
        },
        items: order.items.map((item) => ({
            garmentName: item.garment_name,
            serviceName: item.service_name,
            quantity: item.quantity,
            unitPrice: item.unit_price,
            itemTotal: item.item_total
        }))
    });
}

module.exports = { generateInvoice };

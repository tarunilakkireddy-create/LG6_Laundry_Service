const fs = require('fs/promises');
const path = require('path');
const orderController = require('../controllers/orderController');

const invoiceDirectory = path.join(__dirname, '..', 'invoices');

function formatCurrency(value) {
    return `INR ${Number(value).toFixed(2)}`;
}

function createInvoiceText(order) {
    const itemRows = order.items.map((item) =>
        `${item.garment_name} | ${item.service_name} | ${item.quantity} | ` +
        `${formatCurrency(item.unit_price)} | ${formatCurrency(item.item_total)}`
    );
    const subtotal = order.items.reduce(
        (sum, item) => sum + Number(item.item_total), 0
    );

    return [
        `Invoice: INV-${order.order_number}`,
        `Order ID: ${order.id}`,
        `Order Number: ${order.order_number}`,
        `Order Date: ${order.created_at}`,
        `Customer: ${order.customer_name} (${order.customer_email})`,
        `Pickup Address: ${order.pickup_address}`,
        `Pickup Slot: ${order.slot_date} ${order.start_time}-${order.end_time}`,
        '',
        'Garment | Service | Quantity | Unit Price | Item Total',
        ...itemRows,
        '',
        `Subtotal: ${formatCurrency(subtotal)}`,
        `Total: ${formatCurrency(order.total_amount)}`,
        ''
    ].join('\n');
}

async function generateInvoice(orderId) {
    const order = orderController.getOrderDetailsForInvoice(orderId);
    if (!order) {
        const error = new Error('Order not found');
        error.status = 404;
        throw error;
    }

    await fs.mkdir(invoiceDirectory, { recursive: true });
    const filePath = path.join(invoiceDirectory, `invoice-${order.id}.txt`);
    const invoice = createInvoiceText(order);
    await fs.writeFile(filePath, invoice, 'utf8');
    return { filePath, invoice, fileName: `invoice-${order.id}.txt` };
}

module.exports = { generateInvoice };

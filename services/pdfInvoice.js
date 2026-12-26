const PDFDocument = require('pdfkit');

function printableDate(value) {
    if (!value) return 'Not set';
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? String(value)
        : date.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
}

function createPdfInvoice(order) {
    const document = new PDFDocument({ size: 'A4', margin: 48 });
    const pageWidth = document.page.width -
        document.page.margins.left - document.page.margins.right;
    const columns = [
        { title: 'Garment', width: 138, value: (item) => item.garmentName },
        { title: 'Service', width: 92, value: (item) => item.serviceName },
        { title: 'Qty', width: 38, value: (item) => String(item.quantity) },
        { title: 'Unit price', width: 82, value: (item) => currency(item.unitPrice) },
        { title: 'Subtotal', width: 100, value: (item) => currency(
            item.itemTotal ?? Number(item.quantity) * Number(item.unitPrice)
        ) }
    ];
    const tableWidth = columns.reduce((total, column) => total + column.width, 0);
    const left = document.page.margins.left;

    document.font('Helvetica-Bold').fontSize(20).text('LG-6 Laundry Service');
    document.moveDown(0.35);
    document.fontSize(15).text(`Invoice INV-${order.orderNumber}`);
    document.moveDown(0.8);
    document.font('Helvetica').fontSize(10);
    document.text(`Order date: ${printableDate(order.createdAt)}`);
    document.text(`Status: ${order.status || 'Pending'}`);
    document.text(`Customer: ${order.customer?.name || 'Customer'}`);
    document.text(`Email: ${order.customer?.email || 'Not available'}`);
    document.text(`Pickup address: ${order.pickupAddress || 'Not available'}`);

    const slot = order.pickupSlot || {};
    const pickupDate = slot.slotDate || order.pickupTime;
    const pickupWindow = slot.startTime && slot.endTime
        ? `${slot.startTime}-${slot.endTime}`
        : 'Time not available';
    document.text(
        `Pickup: ${printableDate(pickupDate)} (${pickupWindow})`
    );
    document.moveDown(1);

    let y = document.y;
    const drawHeader = () => {
        document.font('Helvetica-Bold').fontSize(9);
        let x = left;
        for (const column of columns) {
            document.text(column.title, x, y, {
                width: column.width,
                lineBreak: false
            });
            x += column.width;
        }
        y += 17;
        document.moveTo(left, y).lineTo(left + tableWidth, y).stroke();
        y += 7;
        document.font('Helvetica').fontSize(9);
    };

    drawHeader();
    for (const item of order.items || []) {
        const values = columns.map((column) => String(
            column.value(item) ?? ''
        ));
        const heights = values.map((value, index) =>
            document.heightOfString(value, {
                width: columns[index].width - 6,
                font: 'Helvetica',
                size: 9
            })
        );
        const rowHeight = Math.max(...heights, 12) + 8;
        if (y + rowHeight > document.page.height -
            document.page.margins.bottom) {
            document.addPage();
            y = document.page.margins.top;
            drawHeader();
        }
        let x = left;
        values.forEach((value, index) => {
            document.text(value, x, y, {
                width: columns[index].width - 6,
                height: rowHeight,
                ellipsis: true
            });
            x += columns[index].width;
        });
        y += rowHeight;
    }

    y += 10;
    if (y + 24 > document.page.height - document.page.margins.bottom) {
        document.addPage();
        y = document.page.margins.top;
    }
    document.moveTo(left, y).lineTo(left + tableWidth, y).stroke();
    document.font('Helvetica-Bold').fontSize(12)
        .text(`Total: ${currency(order.totalAmount)}`, left, y + 10, {
            width: pageWidth,
            align: 'right'
        });
    document.end();
    return document;
}

function currency(value) {
    return `INR ${Number(value || 0).toFixed(2)}`;
}

module.exports = { createPdfInvoice };

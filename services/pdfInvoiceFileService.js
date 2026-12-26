const fs = require('fs');
const fsPromises = require('fs/promises');
const path = require('path');
const { randomUUID } = require('crypto');
const { pipeline } = require('stream/promises');
const { createPdfInvoice } = require('./pdfInvoice');

async function createInvoiceFile(order, directory = process.env.INVOICE_DIRECTORY) {
    const orderId = String(order?.id ?? '');
    if (!/^[a-zA-Z0-9_-]+$/.test(orderId)) {
        throw new Error('A valid order ID is required to create an invoice');
    }

    const invoiceDirectory = path.resolve(
        directory || path.join(__dirname, '..', 'invoices')
    );
    const fileName = `invoice-${orderId}.pdf`;
    const filePath = path.join(invoiceDirectory, fileName);
    const temporaryPath = path.join(
        invoiceDirectory,
        `.${fileName}.${randomUUID()}.tmp`
    );
    await fsPromises.mkdir(invoiceDirectory, { recursive: true });

    try {
        await pipeline(
            createPdfInvoice(order),
            fs.createWriteStream(temporaryPath, { flags: 'wx' })
        );
        await fsPromises.rename(temporaryPath, filePath);
    } catch (error) {
        try {
            await fsPromises.unlink(temporaryPath);
        } catch (cleanupError) {
            if (cleanupError.code !== 'ENOENT') {
                error.cleanupError = cleanupError;
            }
        }
        throw error;
    }

    return { fileName, filePath };
}

module.exports = { createInvoiceFile };

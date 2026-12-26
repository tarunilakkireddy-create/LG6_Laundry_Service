const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createInvoiceFile } = require('../services/pdfInvoiceFileService');

test('createInvoiceFile writes and safely replaces a PDF in the invoice directory', async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'lg6-invoice-test-'));
    try {
        const order = {
            id: 'audit-order-1',
            orderNumber: 'ORD-AUDIT-1',
            createdAt: new Date('2026-01-01T00:00:00Z'),
            status: 'Pending',
            totalAmount: 12,
            customer: { name: 'Audit Customer', email: 'audit@example.test' },
            pickupAddress: 'Test address',
            pickupTime: new Date('2026-01-02T00:00:00Z'),
            pickupSlot: { startTime: '09:00', endTime: '11:00' },
            items: [{
                garmentName: 'Shirt',
                serviceName: 'Washing',
                quantity: 1,
                unitPrice: 12,
                itemTotal: 12
            }]
        };

        const first = await createInvoiceFile(order, directory);
        assert.equal(first.fileName, 'invoice-audit-order-1.pdf');
        assert.equal(
            (await fs.readFile(first.filePath)).toString('ascii', 0, 5),
            '%PDF-'
        );

        order.status = 'Confirmed';
        const replacement = await createInvoiceFile(order, directory);
        assert.equal(replacement.filePath, first.filePath);
        assert.deepEqual(await fs.readdir(directory), [first.fileName]);
    } finally {
        await fs.rm(directory, { recursive: true, force: true });
    }
});

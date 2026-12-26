const { Readable, Transform, Writable } = require('stream');
const { pipeline } = require('stream/promises');
const db = require('../database/sqlite');

function isValidDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) &&
        parsed.toISOString().slice(0, 10) === value;
}

async function generateDailyWorkload(date) {
    if (!isValidDate(date)) {
        const error = new Error('date must be a real calendar date in YYYY-MM-DD format');
        error.status = 400;
        throw error;
    }

    const rows = db.prepare(`
        SELECT s.service_name, oi.quantity
        FROM orders o
        JOIN order_items oi ON oi.order_id = o.id
        JOIN garment_prices gp ON gp.id = oi.garment_price_id
        JOIN services s ON s.id = gp.service_id
        JOIN pickup_slots ps ON ps.id = o.pickup_slot_id
        WHERE ps.slot_date = ?
          AND o.status != 'Cancelled'
        ORDER BY oi.id
    `).iterate(date);

    const totals = new Map();
    let invalidRows = 0;
    const calculate = new Transform({
        objectMode: true,
        transform(row, encoding, callback) {
            if (!row || typeof row.service_name !== 'string' ||
                !row.service_name.trim() ||
                !Number.isInteger(row.quantity) || row.quantity <= 0) {
                invalidRows += 1;
                return callback();
            }
            const serviceBuffer = Buffer.from(row.service_name.trim(), 'utf8');
            if (serviceBuffer.length > 256) {
                invalidRows += 1;
                return callback();
            }
            const service = serviceBuffer.toString('utf8');
            totals.set(service, (totals.get(service) || 0) + row.quantity);
            callback(null, row);
        }
    });
    const sink = new Writable({
        objectMode: true,
        write(row, encoding, callback) {
            callback();
        }
    });

    await pipeline(Readable.from(rows), calculate, sink);
    return {
        date,
        summary: [...totals.entries()]
            .sort(([left], [right]) => left.localeCompare(right))
            .map(([service, totalGarments]) => ({ service, totalGarments })),
        invalidRows
    };
}

module.exports = { generateDailyWorkload, isValidDate };

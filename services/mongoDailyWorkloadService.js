const { Readable, Transform } = require('stream');
const { pipeline } = require('stream/promises');
const Order = require('../models/mongo/Order');
const OrderItem = require('../models/mongo/OrderItem');
const GarmentPrice = require('../models/mongo/GarmentPrice');
const Service = require('../models/mongo/Service');

function isValidDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) &&
        parsed.toISOString().slice(0, 10) === value;
}

function dayBounds(date) {
    const start = new Date(`${date}T00:00:00+05:30`);
    return { start, end: new Date(start.getTime() + 86400000) };
}

async function generateDailyWorkloadStream(date, response) {
    if (!isValidDate(date)) {
        const error = new Error(
            'date must be a real calendar date in YYYY-MM-DD format'
        );
        error.status = 400;
        throw error;
    }
    const { start, end } = dayBounds(date);
    const rows = Order.aggregate([
        {
            $match: {
                pickupTime: { $gte: start, $lt: end },
                status: { $ne: 'Cancelled' }
            }
        },
        { $unwind: '$items' },
        {
            $lookup: {
                from: OrderItem.collection.name,
                localField: 'items',
                foreignField: '_id',
                as: 'item'
            }
        },
        { $unwind: { path: '$item', preserveNullAndEmptyArrays: true } },
        {
            $lookup: {
                from: GarmentPrice.collection.name,
                localField: 'item.garmentPrice',
                foreignField: '_id',
                as: 'price'
            }
        },
        { $unwind: { path: '$price', preserveNullAndEmptyArrays: true } },
        {
            $lookup: {
                from: Service.collection.name,
                localField: 'price.service',
                foreignField: '_id',
                as: 'service'
            }
        },
        { $unwind: { path: '$service', preserveNullAndEmptyArrays: true } },
        {
            $project: {
                service: { $ifNull: ['$service.serviceName', null] },
                quantity: '$item.quantity'
            }
        }
    ]).allowDiskUse(true).cursor({ batchSize: 100 });

    const totals = new Map();
    let invalidRows = 0;
    const aggregate = new Transform({
        writableObjectMode: true,
        transform(row, encoding, callback) {
            if (typeof row.service !== 'string' || !row.service.trim() ||
                !Number.isInteger(row.quantity) || row.quantity <= 0 ||
                Buffer.byteLength(row.service.trim(), 'utf8') > 256) {
                invalidRows += 1;
                return callback();
            }
            const serviceName = row.service.trim();
            totals.set(
                serviceName,
                (totals.get(serviceName) || 0) + row.quantity
            );
            callback();
        },
        flush(callback) {
            const report = {
                success: true,
                message: 'Daily workload report generated successfully',
                data: {
                    date,
                    summary: [...totals.entries()]
                        .sort(([left], [right]) => left.localeCompare(right))
                        .map(([service, totalGarments]) => ({
                            service,
                            totalGarments
                        })),
                    invalidRows
                }
            };
            this.push(JSON.stringify(report));
            callback();
        }
    });

    response.type('application/json');
    await pipeline(Readable.from(rows), aggregate, response);
}

module.exports = { generateDailyWorkloadStream, isValidDate };

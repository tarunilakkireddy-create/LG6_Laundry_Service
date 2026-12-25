const mongoose = require('mongoose');
const Service = require('./models/mongo/Service');
const GarmentPrice = require('./models/mongo/GarmentPrice');

async function seed() {
    await mongoose.connect(process.env.MONGODB_URI);

    const prices = [
        ['Shirt', 'Washing', 20],
        ['Pant', 'Washing', 25],
        ['Saree', 'Washing', 60],
        ['Shirt', 'Dry Cleaning', 80],
        ['Suit', 'Dry Cleaning', 250],
        ['Shirt', 'Ironing', 10],
        ['Pant', 'Ironing', 15],
        ['Shirt', 'Wash and Iron', 30],
        ['Pant', 'Wash and Iron', 40],
        ['Saree', 'Premium Laundry', 100],
        ['Towel', 'Washing', 35]
    ];

    for (const [garmentName, serviceName, price] of prices) {
        const service = await Service.findOne({ serviceName });

        if (!service) {
            throw new Error(`Service not found: ${serviceName}`);
        }

        await GarmentPrice.updateOne(
            { garmentName, service: service._id },
            { $setOnInsert: { garmentName, service: service._id, price } },
            { upsert: true }
        );
    }

    console.log('11 garment prices are available in MongoDB.');
    await mongoose.disconnect();
}

seed().catch(async error => {
    console.error(error);
    await mongoose.disconnect();
    process.exitCode = 1;
});

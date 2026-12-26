const mongoose = require('mongoose');
const Service = require('./models/mongo/Service');
const GarmentPrice = require('./models/mongo/GarmentPrice');

async function seed() {
    await mongoose.connect(process.env.MONGODB_URI);

    const prices = [
            ['Clothing', 'Shirt', 'Washing', 20],
            ['Clothing', 'Pant', 'Washing', 25],
            ['Traditional Wear', 'Saree', 'Washing', 60],
            ['Clothing', 'Shirt', 'Dry Cleaning', 80],
            ['Clothing', 'Suit', 'Dry Cleaning', 250],
            ['Clothing', 'Shirt', 'Ironing', 10],
            ['Clothing', 'Pant', 'Ironing', 15],
            ['Clothing', 'Shirt', 'Wash and Iron', 30],
            ['Clothing', 'Pant', 'Wash and Iron', 40],
            ['Traditional Wear', 'Saree', 'Premium Laundry', 100],
            ['Household Linen', 'Towel', 'Washing', 35]
    ];

        for (const [category, garmentName, serviceName, price] of prices) {
        const service = await Service.findOne({ serviceName });

        if (!service) {
            throw new Error(`Service not found: ${serviceName}`);
        }

            const filter = { garmentName, service: service._id };
            await GarmentPrice.updateOne(filter, {
                $setOnInsert: {
                    category, garmentName, service: service._id, price, isActive: true
                }
            }, { upsert: true });
            await GarmentPrice.updateOne(
                { ...filter, category: { $exists: false } },
                { $set: { category } }
            );
            await GarmentPrice.updateOne(
                { ...filter, isActive: { $exists: false } },
                { $set: { isActive: true } }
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

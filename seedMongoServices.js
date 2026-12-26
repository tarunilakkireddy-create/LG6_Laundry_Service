const mongoose = require('mongoose');
const Service = require('./models/mongo/Service');

async function seed() {
    if (!process.env.MONGODB_URI) {
        throw new Error('MONGODB_URI is required to seed MongoDB services');
    }
    try {
        await mongoose.connect(process.env.MONGODB_URI);

        const services = [
            { serviceName: 'Washing', description: 'Regular clothes washing' },
            { serviceName: 'Dry Cleaning', description: 'Special fabric dry cleaning' },
            { serviceName: 'Ironing', description: 'Professional clothes ironing' },
            { serviceName: 'Wash and Iron', description: 'Washing and ironing combined' },
            { serviceName: 'Premium Laundry', description: 'Premium laundry service' }
        ];

        for (const service of services) {
            await Service.updateOne(
                { serviceName: service.serviceName },
                { $setOnInsert: { ...service, isActive: true } },
                { upsert: true }
            );
        }

        console.log('Five services are available in MongoDB.');
    } finally {
        if (mongoose.connection.readyState) await mongoose.disconnect();
    }
}

seed().catch(error => {
    console.error(error);
    process.exitCode = 1;
});

const mongoose = require('mongoose');
const PickupSlot = require('./models/mongo/PickupSlot');

const pickupWindows = [
    ['09:00', '11:00'],
    ['13:00', '15:00'],
    ['17:00', '19:00']
];

async function seed() {
    if (!process.env.MONGODB_URI) {
        throw new Error('MONGODB_URI is required to seed MongoDB pickup slots');
    }
    try {
        await mongoose.connect(process.env.MONGODB_URI);
        const today = new Date();
        today.setUTCHours(0, 0, 0, 0);

        for (let offset = 1; offset <= 14; offset += 1) {
            const slotDate = new Date(today.getTime() + offset * 86400000);
            for (const [startTime, endTime] of pickupWindows) {
                await PickupSlot.updateOne(
                    { slotDate, startTime, endTime },
                    {
                        $setOnInsert: {
                            slotDate,
                            startTime,
                            endTime,
                            capacity: 10,
                            isActive: true
                        }
                    },
                    { upsert: true }
                );
            }
        }
        console.log('Default pickup windows are available for the next 14 days.');
    } finally {
        if (mongoose.connection.readyState) await mongoose.disconnect();
    }
}

seed().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});

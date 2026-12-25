const mongoose = require('mongoose');

async function connectMongo() {
    if (!process.env.MONGODB_URI) {
        throw new Error('MONGODB_URI is required when DATABASE_PHASE=mongodb');
    }

    await mongoose.connect(process.env.MONGODB_URI);
    console.log('MongoDB connected successfully.');
}

module.exports = { connectMongo };

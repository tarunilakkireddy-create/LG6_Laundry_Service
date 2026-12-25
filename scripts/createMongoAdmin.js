require('dotenv').config();
const { connectMongo } = require('../config/mongo');
const User = require('../models/mongo/User');
const mongoose = require('mongoose');

async function createMongoAdmin() {
    const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
    if (!ADMIN_NAME || !ADMIN_EMAIL || !ADMIN_PASSWORD ||
        ADMIN_PASSWORD.length < 12 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ADMIN_EMAIL)) {
        throw new Error(
            'Set ADMIN_NAME, a valid ADMIN_EMAIL, and ADMIN_PASSWORD (at least 12 characters) in the environment'
        );
    }

    await connectMongo();
    const exists = await User.exists({
        email: ADMIN_EMAIL.trim().toLowerCase()
    });
    if (exists) {
        throw new Error('That email already belongs to an account');
    }
    await User.create({
        name: ADMIN_NAME.trim(),
        email: ADMIN_EMAIL.trim().toLowerCase(),
        password: ADMIN_PASSWORD,
        role: 'admin'
    });
    console.log('MongoDB admin account created.');
}

createMongoAdmin()
    .catch((error) => {
        console.error(error.message);
        process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());

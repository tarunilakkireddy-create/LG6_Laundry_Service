require('dotenv').config();
const mongoose = require('mongoose');
const { connectMongo } = require('../config/mongo');
const User = require('../models/mongo/User');
const { safeErrorStack } = require('../utils/safeError');

async function seedAdmin() {
    const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
    const name = ADMIN_NAME?.trim();
    const email = ADMIN_EMAIL?.trim().toLowerCase();
    if (!name) throw new Error('ADMIN_NAME must be set to a non-empty value');
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new Error('ADMIN_EMAIL must be set to a valid email address');
    }
    if (!ADMIN_PASSWORD) throw new Error('ADMIN_PASSWORD must be set');
    if (ADMIN_PASSWORD.length < 12) {
        throw new Error('ADMIN_PASSWORD must be at least 12 characters');
    }

    await connectMongo();
    const existing = await User.findOne({ email })
        .select('+password role tokenVersion');
    if (existing) {
        if (existing.role !== 'admin') {
            const error = new Error(
                'That email already belongs to a non-admin account; no changes were made'
            );
            error.code = 'ADMIN_EMAIL_CONFLICT';
            throw error;
        }
        if (await existing.comparePassword(ADMIN_PASSWORD)) {
            console.log(`Admin account already exists: ${email}`);
            return;
        }
        existing.password = ADMIN_PASSWORD;
        existing.tokenVersion += 1;
        await existing.save();
        console.log(`MongoDB admin credentials updated: ${email}`);
        return;
    }

    try {
        await User.create({
            name,
            email,
            password: ADMIN_PASSWORD,
            role: 'admin',
            isActive: true
        });
    } catch (error) {
        if (error.code !== 11000) throw error;
        const concurrent = await User.findOne({ email }).select('role');
        if (concurrent?.role === 'admin') {
            console.log(`Admin account already exists: ${email}`);
            return;
        }
        const conflict = new Error(
            'That email already belongs to a non-admin account; no changes were made'
        );
        conflict.code = 'ADMIN_EMAIL_CONFLICT';
        throw conflict;
    }
    console.log(`MongoDB admin account created: ${email}`);
}

async function main() {
    try {
        await seedAdmin();
    } catch (error) {
        console.error(`MongoDB admin setup failed:\n${safeErrorStack(error)}`);
        process.exitCode = 1;
    } finally {
        await mongoose.disconnect();
    }
}

if (require.main === module) main();

module.exports = { main, seedAdmin };

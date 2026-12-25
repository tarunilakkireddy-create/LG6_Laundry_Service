require('dotenv').config();
const bcrypt = require('bcrypt');
const db = require('../database/sqlite');

async function createAdmin() {
    const email = process.env.ADMIN_EMAIL;
    const password = process.env.ADMIN_PASSWORD;
    const name = process.env.ADMIN_NAME;

    if (!name || !email || !password || password.length < 12 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new Error(
            'Set ADMIN_NAME, a valid ADMIN_EMAIL, and ADMIN_PASSWORD (at least 12 characters) in the environment'
        );
    }

    const existing = db.prepare(
        'SELECT id FROM users WHERE lower(email) = ?'
    ).get(email.trim().toLowerCase());
    if (existing) {
        throw new Error('That email already belongs to an account');
    }

    const passwordHash = await bcrypt.hash(password, 12);
    db.prepare(`
        INSERT INTO users (name, email, password, role)
        VALUES (?, ?, ?, 'admin')
    `).run(name.trim(), email.trim().toLowerCase(), passwordHash);
    console.log('Admin account created.');
}

createAdmin()
    .catch((error) => {
        console.error(error.message);
        process.exitCode = 1;
    })
    .finally(() => db.close());

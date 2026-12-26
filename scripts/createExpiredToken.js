require('dotenv').config();
const jwt = require('jsonwebtoken');
const { randomUUID } = require('crypto');

const [userId, role] = process.argv.slice(2);
const roles = ['admin', 'delivery', 'delivery_staff', 'customer'];
if (!process.env.JWT_SECRET || !userId || !roles.includes(role)) {
    console.error(
        'Usage: node scripts/createExpiredToken.js <userId> <admin|delivery|delivery_staff|customer> (with JWT_SECRET set)'
    );
    process.exitCode = 1;
} else {
    const token = jwt.sign(
        { role, tokenVersion: Number(process.env.TOKEN_VERSION || 0) },
        process.env.JWT_SECRET,
        { subject: userId, jwtid: randomUUID(), expiresIn: -1 }
    );
    console.log(token);
}

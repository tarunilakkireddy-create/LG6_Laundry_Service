const jwt = require('jsonwebtoken');

module.exports = async (req, res, next) => {
    const authorization = req.get('authorization');
    const token = authorization && authorization.startsWith('Bearer ')
        ? authorization.slice(7)
        : null;

    if (!token) {
        return res.status(401).json({
            success: false,
            message: 'Authentication token is required'
        });
    }

    if (!process.env.JWT_SECRET) {
        return next(new Error('JWT_SECRET is not configured'));
    }

    try {
        const payload = jwt.verify(token, process.env.JWT_SECRET);
        if (process.env.DATABASE_PHASE === 'mongodb') {
            const User = require('../models/mongo/User');
            const user = await User.findById(payload.sub);
            if (!user || user.isActive === false || user.role !== payload.role ||
                user.tokenVersion !== payload.tokenVersion) {
                return res.status(401).json({
                    success: false,
                    message: 'Authentication token is invalid or revoked'
                });
            }
            req.user = {
                id: user.id,
                role: user.role,
                jti: payload.jti,
                exp: payload.exp
            };
        } else {
            const db = require('../database/sqlite');
            const user = db.prepare(
                'SELECT id, role, is_active, token_version FROM users WHERE id = ?'
            ).get(Number(payload.sub));
            const revoked = db.prepare(
                'SELECT jti FROM revoked_tokens WHERE jti = ?'
            ).get(payload.jti);
            if (!user || user.is_active !== 1 || !payload.jti || revoked ||
                user.role !== payload.role ||
                user.token_version !== payload.tokenVersion) {
                return res.status(401).json({
                    success: false,
                    message: 'Authentication token is invalid or revoked'
                });
            }
            req.user = {
                id: Number(payload.sub),
                role: payload.role,
                jti: payload.jti,
                exp: payload.exp
            };
        }
        req.token = token;
        next();
    } catch (error) {
        if (error.name === 'TokenExpiredError') {
            return res.status(401).json({
                success: false,
                message: 'Authentication token has expired'
            });
        }
        if (error.name === 'JsonWebTokenError' ||
            error.name === 'NotBeforeError' ||
            error.name === 'CastError') {
            return res.status(401).json({
                success: false,
                message: 'Authentication token is invalid'
            });
        }
        next(error);
    }
};

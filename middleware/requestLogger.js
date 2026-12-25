const { writeLog } = require('../utils/logger');

module.exports = (req, res, next) => {
    const startedAt = Date.now();

    res.on('finish', () => {
        void writeLog(
            'access.log',
            `${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - startedAt}ms`
        );
    });

    next();
};

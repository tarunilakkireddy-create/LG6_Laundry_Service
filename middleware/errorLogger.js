const { writeLog } = require('../utils/logger');

module.exports = (error, req, res, next) => {
    void writeLog(
        'errors.log',
        `${req.method} ${req.originalUrl} ${error.stack || error.message}`
    );
    next(error);
};

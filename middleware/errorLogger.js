const { writeLog } = require('../utils/logger');
const { safeErrorStack } = require('../utils/safeError');

module.exports = (error, req, res, next) => {
    void writeLog(
        'errors.log',
        `${req.method} ${req.path} ${safeErrorStack(error)}`
    );
    next(error);
};

module.exports = (error, req, res, next) => {
    if (res.headersSent) {
        return next(error);
    }

    let status = Number.isInteger(error.status) &&
        error.status >= 400 && error.status <= 599
        ? error.status
        : 500;
    let message = error.message || 'Internal server error';
    if (error.code === 11000 || error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
        status = 409;
        message = 'A resource with the supplied unique value already exists';
    } else if (error.name === 'ValidationError' ||
        error.name === 'CastError' ||
        error.status === 400 ||
        error.type === 'entity.parse.failed' ||
        error.code === 'SQLITE_CONSTRAINT_CHECK' ||
        error.code === 'SQLITE_CONSTRAINT_NOTNULL') {
        status = 400;
    } else if (error.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
        status = 409;
        message = 'The resource is referenced by another record';
    }
    if (status === 500 && process.env.NODE_ENV === 'production') {
        message = 'Internal server error';
    }

    res.status(status).json({ success: false, message });
};

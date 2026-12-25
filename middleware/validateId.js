module.exports = (req, res, next) => {
    const valid = process.env.DATABASE_PHASE === 'mongodb'
        ? /^[a-f\d]{24}$/i.test(req.params.id || '')
        : /^[1-9]\d*$/.test(req.params.id || '');
    if (!valid) {
        return res.status(400).json({
            success: false,
            message: process.env.DATABASE_PHASE === 'mongodb'
                ? 'ID must be a valid MongoDB ObjectId'
                : 'ID must be a positive integer'
        });
    }

    next();
};

const { generateDailyWorkloadStream } = require('../../services/mongoDailyWorkloadService');

exports.dailyWorkload = async (req, res, next) => {
    try {
        await generateDailyWorkloadStream(req.query.date, res);
    } catch (error) {
        next(error);
    }
};

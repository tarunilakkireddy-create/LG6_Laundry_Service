const { generateDailyWorkload } = require('../services/dailyWorkloadService');

exports.dailyWorkload = async (req, res, next) => {
    try {
        const report = await generateDailyWorkload(req.query.date);
        res.status(200).json({
            success: true,
            message: 'Daily workload report generated successfully',
            data: report
        });
    } catch (error) {
        next(error);
    }
};

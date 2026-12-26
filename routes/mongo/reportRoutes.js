const express = require('express');
const authenticateToken = require('../../middleware/authenticateToken');
const authorizeRoles = require('../../middleware/authorizeRoles');
const controller = require('../../controllers/mongo/reportController');

const router = express.Router();
router.get(
    '/daily-workload',
    authenticateToken,
    authorizeRoles('admin'),
    controller.dailyWorkload
);

module.exports = router;

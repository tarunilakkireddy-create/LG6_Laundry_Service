const express = require('express');
const authenticateToken = require('../../middleware/authenticateToken');
const authorizeRoles = require('../../middleware/authorizeRoles');
const controller = require('../../controllers/mongo/adminController');

const router = express.Router();
router.use(authenticateToken, authorizeRoles('admin'));
router.get('/staff', controller.listStaff);
router.post('/staff', controller.createStaff);

module.exports = router;

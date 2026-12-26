const express = require('express');
const authenticateToken = require('../../middleware/authenticateToken');
const authorizeRoles = require('../../middleware/authorizeRoles');
const validateId = require('../../middleware/validateId');
const controller = require('../../controllers/mongo/pickupSlotController');

const router = express.Router();
router.get('/', controller.list);
router.get('/available', controller.available);
router.get('/manage', authenticateToken, authorizeRoles('admin'), controller.manage);
router.get('/:id', validateId, controller.get);
router.post('/', authenticateToken, authorizeRoles('admin'), controller.create);
router.put('/:id', authenticateToken, authorizeRoles('admin'), validateId, controller.update);
router.delete('/:id', authenticateToken, authorizeRoles('admin'), validateId, controller.remove);

module.exports = router;

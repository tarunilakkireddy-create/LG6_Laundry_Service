const express = require('express');
const router = express.Router();
const authenticateToken = require('../middleware/authenticateToken');
const authorizeRoles = require('../middleware/authorizeRoles');
const validateId = require('../middleware/validateId');

const serviceController = require('../controllers/serviceController');

router.get('/', serviceController.getAllServices);
router.get('/:id', validateId, serviceController.getServiceById);
router.post('/', authenticateToken, authorizeRoles('admin'), serviceController.createService);
router.put('/:id', authenticateToken, authorizeRoles('admin'), validateId, serviceController.updateService);
router.delete('/:id', authenticateToken, authorizeRoles('admin'), validateId, serviceController.deleteService);

module.exports = router;

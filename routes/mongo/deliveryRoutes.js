const express = require('express');
const authenticateToken = require('../../middleware/authenticateToken');
const authorizeRoles = require('../../middleware/authorizeRoles');
const validateId = require('../../middleware/validateId');
const controller = require('../../controllers/mongo/deliveryController');

const router = express.Router();
router.use(authenticateToken, authorizeRoles('admin', 'delivery'));
router.get('/', controller.list);
router.get('/:id', validateId, controller.get);
router.post('/', authorizeRoles('admin'), controller.create);
router.put('/:id', authorizeRoles('admin', 'delivery'), validateId, controller.update);
router.delete('/:id', authorizeRoles('admin'), validateId, controller.remove);

module.exports = router;

const express = require('express');
const authenticateToken = require('../../middleware/authenticateToken');
const authorizeRoles = require('../../middleware/authorizeRoles');
const validateId = require('../../middleware/validateId');
const controller = require('../../controllers/mongo/userController');

const router = express.Router();
router.use(authenticateToken, authorizeRoles('admin'));
router.get('/', controller.list);
router.get('/:id', validateId, controller.get);
router.post('/', controller.create);
router.put('/:id', validateId, controller.update);
router.delete('/:id', validateId, controller.remove);

module.exports = router;

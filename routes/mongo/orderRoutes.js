const express = require('express');
const authenticateToken = require('../../middleware/authenticateToken');
const authorizeRoles = require('../../middleware/authorizeRoles');
const validateId = require('../../middleware/validateId');
const controller = require('../../controllers/mongo/orderController');
const invoiceController = require('../../controllers/mongo/invoiceController');

const router = express.Router();
router.use(authenticateToken);
router.get('/', controller.list);
router.post('/', authorizeRoles('customer', 'admin'), controller.create);
router.get('/:id/details', validateId, controller.details);
router.get('/:id/invoice', validateId, invoiceController.getInvoice);
router.post('/:id/cancel', authorizeRoles('customer'), validateId, controller.cancel);
router.get('/:id', validateId, controller.get);
router.put('/:id', authorizeRoles('admin'), validateId, controller.update);
router.delete('/:id', authorizeRoles('admin'), validateId, controller.remove);

module.exports = router;

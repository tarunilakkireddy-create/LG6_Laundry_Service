const express = require('express');
const authenticateToken = require('../middleware/authenticateToken');
const authorizeRoles = require('../middleware/authorizeRoles');
const validateId = require('../middleware/validateId');
const controller = require('../controllers/orderController');
const invoiceController = require('../controllers/invoiceController');

const router = express.Router();
router.use(authenticateToken);
router.get('/', controller.getAllOrders);
router.post('/', authorizeRoles('customer', 'admin'), controller.createOrder);
router.get('/:id/details', validateId, controller.getOrderDetails);
router.get('/:id/invoice', validateId, invoiceController.getInvoice);
router.post('/:id/cancel', authorizeRoles('customer'), validateId, controller.cancelOrder);
router.get('/:id', validateId, controller.getOrderById);
router.put('/:id', authorizeRoles('admin'), validateId, controller.updateOrder);
router.delete('/:id', authorizeRoles('admin'), validateId, controller.deleteOrder);

module.exports = router;

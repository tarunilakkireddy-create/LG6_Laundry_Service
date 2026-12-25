const express = require('express');
const router = express.Router();
const authenticateToken = require('../middleware/authenticateToken');
const authorizeRoles = require('../middleware/authorizeRoles');
const validateId = require('../middleware/validateId');

const {
    getAllGarmentPrices,
    getGarmentPriceById,
    createGarmentPrice,
    updateGarmentPrice,
    deleteGarmentPrice
} = require('../controllers/garmentPriceController');

router.get('/', getAllGarmentPrices);
router.get('/details', require('../controllers/garmentPriceController').getGarmentPriceDetails);
router.get('/:id', validateId, getGarmentPriceById);
router.post('/', authenticateToken, authorizeRoles('admin'), createGarmentPrice);
router.put('/:id', authenticateToken, authorizeRoles('admin'), validateId, updateGarmentPrice);
router.delete('/:id', authenticateToken, authorizeRoles('admin'), validateId, deleteGarmentPrice);

module.exports = router;

const express = require('express');
const authenticateToken = require('../middleware/authenticateToken');
const controller = process.env.DATABASE_PHASE === 'mongodb'
    ? require('../controllers/mongo/authController')
    : require('../controllers/authController');

const router = express.Router();

router.post('/register', controller.register);
router.post('/login', controller.login);
router.get('/profile', authenticateToken, controller.profile);
router.put('/profile', authenticateToken, controller.updateProfile);
router.post('/logout', authenticateToken, controller.logout);

module.exports = router;

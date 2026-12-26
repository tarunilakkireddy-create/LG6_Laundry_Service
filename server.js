require('dotenv').config();

const express = require('express');
const cors = require('cors');
const requestLogger = require('./middleware/requestLogger');
const errorLogger = require('./middleware/errorLogger');
const errorHandler = require('./middleware/errorHandler');
const { safeErrorStack } = require('./utils/safeError');
const databasePhase = process.env.DATABASE_PHASE || 'mongodb';

if (!['sqlite', 'mongodb'].includes(databasePhase)) {
    throw new Error(
        `Unsupported DATABASE_PHASE "${databasePhase}". Use "sqlite" or "mongodb".`
    );
}
process.env.DATABASE_PHASE = databasePhase;
if (databasePhase === 'sqlite') require('./database/sqlite');

const app = express();

app.use(cors());
app.use(express.json());
app.use(requestLogger);

app.get('/', (req, res) => {
    res.status(200).json({
        success: true,
        message: 'Laundry Pickup and Delivery API is running!',
        database: databasePhase === 'sqlite' ? 'SQLite' : 'MongoDB'
    });
});

app.use('/api/auth', require('./routes/authRoutes'));
const routePhase = databasePhase === 'mongodb' ? './routes/mongo/' : './routes/';
app.use('/api/users', require(`${routePhase}userRoutes`));
if (databasePhase === 'mongodb') {
    app.use('/api/admin', require('./routes/mongo/adminRoutes'));
}
app.use('/api/services', require(`${routePhase}serviceRoutes`));
app.use('/api/garment-prices', require(`${routePhase}garmentPriceRoutes`));
app.use('/api/pickup-slots', require(`${routePhase}pickupSlotRoutes`));
app.use('/api/orders', require(`${routePhase}orderRoutes`));
app.use('/api/order-items', require(`${routePhase}orderItemRoutes`));
app.use('/api/deliveries', require(`${routePhase}deliveryRoutes`));
if (databasePhase === 'sqlite') {
    app.use('/api/reports', require('./routes/reportRoutes'));
} else {
    app.use('/api/reports', require('./routes/mongo/reportRoutes'));
}

app.get('/test-orders', (req, res) => {
    res.json({
        success: true,
        message: 'Orders route registration test successful'
    });
});


app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: 'API endpoint not found'
    });
});

app.use(errorLogger);
app.use(errorHandler);

const PORT = process.env.PORT || 3000;

async function start() {
    if (databasePhase === 'mongodb') {
        await require('./config/mongo').connectMongo();
    }
    return app.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
        console.log(`Laundry API is ready (${databasePhase}).`);
    });
}

if (require.main === module) {
    start().catch((error) => {
        console.error('Unable to start server:', safeErrorStack(error));
        process.exitCode = 1;
    });
}

module.exports = app;
module.exports.start = start;

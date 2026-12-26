const Database = require('better-sqlite3');
const path = require('path');

const db = new Database(
    process.env.SQLITE_PATH || path.join(__dirname, 'laundry.sqlite')
);

db.pragma('foreign_keys = OFF');

const legacyOrderSchema = db.prepare(`
    SELECT sql FROM sqlite_master
    WHERE type = 'table' AND name = 'orders'
`).get();

if (legacyOrderSchema && legacyOrderSchema.sql.includes("'booked'")) {
    const migrateOrderStatuses = db.transaction(() => {
        db.exec(`
            CREATE TABLE orders_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                order_number TEXT NOT NULL UNIQUE,
                customer_id INTEGER NOT NULL,
                pickup_slot_id INTEGER NOT NULL,
                status TEXT NOT NULL DEFAULT 'Pending'
                    CHECK(status IN (
                        'Pending', 'Confirmed', 'Picked Up', 'Processing',
                        'Ready for Delivery', 'Out for Delivery', 'Delivered',
                        'Cancelled'
                    )),
                total_amount REAL NOT NULL DEFAULT 0 CHECK(total_amount >= 0),
                pickup_address TEXT NOT NULL,
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (customer_id) REFERENCES users(id),
                FOREIGN KEY (pickup_slot_id) REFERENCES pickup_slots(id)
            );

            INSERT INTO orders_new (
                id, order_number, customer_id, pickup_slot_id, status,
                total_amount, pickup_address, created_at
            )
            SELECT
                id, order_number, customer_id, pickup_slot_id,
                CASE status
                    WHEN 'booked' THEN 'Pending'
                    WHEN 'picked_up' THEN 'Picked Up'
                    WHEN 'washing' THEN 'Processing'
                    WHEN 'ready' THEN 'Ready for Delivery'
                    WHEN 'out_for_delivery' THEN 'Out for Delivery'
                    WHEN 'delivered' THEN 'Delivered'
                    WHEN 'cancelled' THEN 'Cancelled'
                    ELSE 'Pending'
                END,
                total_amount, pickup_address, created_at
            FROM orders;

            DROP TABLE orders;
            ALTER TABLE orders_new RENAME TO orders;
        `);
    });

    migrateOrderStatuses();
}

db.pragma('foreign_keys = ON');

db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        phone TEXT NOT NULL DEFAULT '',
        password TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'customer'
            CHECK(role IN ('admin', 'delivery_staff', 'customer')),
        is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
        token_version INTEGER NOT NULL DEFAULT 0 CHECK(token_version >= 0),
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS services (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        service_name TEXT NOT NULL UNIQUE,
        description TEXT NOT NULL DEFAULT '',
        is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1))
    );

    CREATE TABLE IF NOT EXISTS garment_prices (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        garment_name TEXT NOT NULL,
        service_id INTEGER NOT NULL,
        price REAL NOT NULL CHECK(price >= 0),
        FOREIGN KEY (service_id) REFERENCES services(id)
    );

    CREATE TABLE IF NOT EXISTS pickup_slots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slot_date TEXT NOT NULL,
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        capacity INTEGER NOT NULL CHECK(capacity > 0),
        UNIQUE (slot_date, start_time, end_time)
    );

    CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_number TEXT NOT NULL UNIQUE,
        customer_id INTEGER NOT NULL,
        pickup_slot_id INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'Pending'
            CHECK(status IN (
                'Pending', 'Confirmed', 'Picked Up', 'Processing',
                'Ready for Delivery', 'Out for Delivery', 'Delivered',
                'Cancelled'
            )),
        total_amount REAL NOT NULL DEFAULT 0 CHECK(total_amount >= 0),
        pickup_address TEXT NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (customer_id) REFERENCES users(id),
        FOREIGN KEY (pickup_slot_id) REFERENCES pickup_slots(id)
    );

    CREATE TABLE IF NOT EXISTS order_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL,
        garment_price_id INTEGER NOT NULL,
        quantity INTEGER NOT NULL CHECK(quantity > 0),
        unit_price REAL NOT NULL CHECK(unit_price >= 0),
        FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
        FOREIGN KEY (garment_price_id) REFERENCES garment_prices(id)
    );

    CREATE TABLE IF NOT EXISTS deliveries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL UNIQUE,
        delivery_staff_id INTEGER,
        delivery_status TEXT NOT NULL DEFAULT 'pending'
            CHECK(delivery_status IN (
                'pending', 'assigned', 'picked_up', 'in_transit', 'delivered',
                'failed'
            )),
        delivered_at DATETIME,
        FOREIGN KEY (order_id) REFERENCES orders(id),
        FOREIGN KEY (delivery_staff_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS revoked_tokens (
        jti TEXT PRIMARY KEY,
        expires_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id);
    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
    CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
    CREATE INDEX IF NOT EXISTS idx_deliveries_staff ON deliveries(delivery_staff_id);
`);

const userColumns = new Set(
    db.pragma('table_info(users)').map((column) => column.name)
);
if (!userColumns.has('phone')) {
    db.exec("ALTER TABLE users ADD COLUMN phone TEXT NOT NULL DEFAULT ''");
}
if (!userColumns.has('is_active')) {
    db.exec(`
        ALTER TABLE users
        ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1))
    `);
}
if (!userColumns.has('token_version')) {
    db.exec(`
        ALTER TABLE users
        ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0 CHECK(token_version >= 0)
    `);
}

if (process.env.NODE_ENV !== 'test') {
    console.log('SQLite database connected successfully!');
}

module.exports = db;

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const test = require('node:test');

test('legacy SQLite orders migrate status values without losing related records', async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'lg6-sqlite-migration-'));
    const sqlitePath = path.join(directory, 'legacy.sqlite');
    const legacy = new Database(sqlitePath);
    legacy.exec(`
        PRAGMA foreign_keys = ON;
        CREATE TABLE users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            password TEXT NOT NULL,
            role TEXT NOT NULL CHECK(role IN ('admin', 'delivery_staff', 'customer')),
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE services (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            service_name TEXT NOT NULL UNIQUE,
            description TEXT,
            is_active INTEGER DEFAULT 1 CHECK(is_active IN (0, 1))
        );
        CREATE TABLE garment_prices (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            garment_name TEXT NOT NULL,
            service_id INTEGER NOT NULL,
            price REAL NOT NULL CHECK(price >= 0),
            FOREIGN KEY (service_id) REFERENCES services(id)
        );
        CREATE TABLE pickup_slots (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            slot_date TEXT NOT NULL,
            start_time TEXT NOT NULL,
            end_time TEXT NOT NULL,
            capacity INTEGER NOT NULL CHECK(capacity > 0)
        );
        CREATE TABLE orders (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_number TEXT NOT NULL UNIQUE,
            customer_id INTEGER NOT NULL,
            pickup_slot_id INTEGER NOT NULL,
            status TEXT DEFAULT 'booked'
                CHECK(status IN (
                    'booked', 'picked_up', 'washing', 'ready',
                    'out_for_delivery', 'delivered', 'cancelled'
                )),
            total_amount REAL DEFAULT 0 CHECK(total_amount >= 0),
            pickup_address TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (customer_id) REFERENCES users(id),
            FOREIGN KEY (pickup_slot_id) REFERENCES pickup_slots(id)
        );
        CREATE TABLE order_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_id INTEGER NOT NULL,
            garment_price_id INTEGER NOT NULL,
            quantity INTEGER NOT NULL CHECK(quantity > 0),
            unit_price REAL NOT NULL CHECK(unit_price >= 0),
            FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
            FOREIGN KEY (garment_price_id) REFERENCES garment_prices(id)
        );
        CREATE TABLE deliveries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_id INTEGER NOT NULL UNIQUE,
            delivery_staff_id INTEGER,
            delivery_status TEXT DEFAULT 'pending',
            delivered_at DATETIME,
            FOREIGN KEY (order_id) REFERENCES orders(id),
            FOREIGN KEY (delivery_staff_id) REFERENCES users(id)
        );
        INSERT INTO users (id,name,email,password,role)
            VALUES (1,'Migration User','migration@example.test','hash','customer');
        INSERT INTO services (id,service_name) VALUES (1,'Washing');
        INSERT INTO garment_prices (id,garment_name,service_id,price)
            VALUES (1,'Shirt',1,20);
        INSERT INTO pickup_slots (id,slot_date,start_time,end_time,capacity)
            VALUES (1,'2099-12-24','09:00','11:00',5);
        INSERT INTO orders (
            id,order_number,customer_id,pickup_slot_id,status,total_amount,pickup_address
        ) VALUES (1,'ORD-LEGACY',1,1,'booked',40,'Legacy address');
        INSERT INTO order_items (id,order_id,garment_price_id,quantity,unit_price)
            VALUES (1,1,1,2,20);
        INSERT INTO deliveries (id,order_id,delivery_status)
            VALUES (1,1,'pending');
    `);
    legacy.close();

    try {
        const output = execFileSync(process.execPath, [
            '-e',
            `const db=require('./database/sqlite'); console.log(JSON.stringify({orders:db.prepare('SELECT id,status,total_amount FROM orders').all(),user:db.prepare('SELECT phone,is_active,token_version FROM users WHERE id=1').get(),items:db.prepare('SELECT COUNT(*) AS n FROM order_items').get().n,deliveries:db.prepare('SELECT COUNT(*) AS n FROM deliveries').get().n,foreignKeys:db.pragma('foreign_key_check')})); db.close();`
        ], {
            cwd: path.join(__dirname, '..'),
            env: {
                ...process.env,
                SQLITE_PATH: sqlitePath,
                NODE_ENV: 'test'
            },
            encoding: 'utf8'
        });
        const result = JSON.parse(output.trim().split(/\r?\n/).pop());
        assert.deepEqual(result.orders, [{
            id: 1,
            status: 'Pending',
            total_amount: 40
        }]);
        assert.deepEqual(result.user, {
            phone: '',
            is_active: 1,
            token_version: 0
        });
        assert.equal(result.items, 1);
        assert.equal(result.deliveries, 1);
        assert.deepEqual(result.foreignKeys, []);
    } finally {
        await fs.rm(directory, { recursive: true, force: true });
    }
});

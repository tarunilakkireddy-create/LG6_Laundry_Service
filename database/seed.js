const db = require('./sqlite');

const services = [
    ['Washing', 'Regular clothes washing'],
    ['Dry Cleaning', 'Special fabric dry cleaning'],
    ['Ironing', 'Professional clothes ironing'],
    ['Wash and Iron', 'Washing and ironing combined'],
    ['Premium Laundry', 'Premium laundry service']
];

const insertService = db.prepare(`
    INSERT OR IGNORE INTO services (service_name, description)
    VALUES (?, ?)
`);

const insertGarment = db.prepare(`
    INSERT INTO garment_prices (garment_name, service_id, price)
    SELECT ?, id, ?
    FROM services
    WHERE service_name = ?
      AND NOT EXISTS (
          SELECT 1 FROM garment_prices gp
          WHERE gp.service_id = services.id
            AND lower(gp.garment_name) = lower(?)
      )
`);
const insertSlot = db.prepare(`
    INSERT INTO pickup_slots (slot_date, start_time, end_time, capacity)
    SELECT ?, ?, ?, ?
    WHERE NOT EXISTS (
        SELECT 1 FROM pickup_slots
        WHERE slot_date = ? AND start_time = ? AND end_time = ?
    )
`);

const addData = db.transaction(() => {
    for (const service of services) {
        insertService.run(...service);
    }

    const garments = [
        ['Shirt', 20, 'Washing'],
        ['Pant', 25, 'Washing'],
        ['Saree', 60, 'Washing'],
        ['Shirt', 80, 'Dry Cleaning'],
        ['Suit', 250, 'Dry Cleaning'],
        ['Shirt', 10, 'Ironing'],
        ['Pant', 15, 'Ironing'],
        ['Shirt', 30, 'Wash and Iron'],
        ['Pant', 40, 'Wash and Iron'],
        ['Saree', 100, 'Premium Laundry']
    ];

    for (const garment of garments) {
        insertGarment.run(...garment, garment[0]);
    }

    for (let offset = 0; offset < 7; offset += 1) {
        const date = new Date();
        date.setUTCDate(date.getUTCDate() + offset);
        const dateString = date.toISOString().slice(0, 10);
        insertSlot.run(
            dateString, '09:00', '11:00', 10,
            dateString, '09:00', '11:00'
        );
        insertSlot.run(
            dateString, '14:00', '16:00', 10,
            dateString, '14:00', '16:00'
        );
    }
});

addData();

console.log('Laundry services and garment prices added successfully!');
console.log('Services:', db.prepare('SELECT * FROM services').all());
console.log('Garment prices:', db.prepare('SELECT * FROM garment_prices').all());
console.log('Pickup slots:', db.prepare('SELECT * FROM pickup_slots').all());

db.close();

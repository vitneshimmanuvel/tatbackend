require('dotenv').config();
const { query } = require('./config/database');

async function run() {
  try {
    // 1. Show all customers
    const custs = await query('SELECT id, phone, name FROM customers');
    console.log('\n=== ALL CUSTOMERS ===');
    custs.rows.forEach(c => console.log(`  ${c.name} | phone: ${c.phone} | id: ${c.id}`));

    // 2. Show all orders with customer mapping
    const orders = await query('SELECT id, order_number, customer_id, customer_phone, status FROM orders ORDER BY created_at DESC');
    console.log('\n=== ALL ORDERS ===');
    orders.rows.forEach(o => console.log(`  ${o.order_number} | cust_id: ${o.customer_id} | phone: ${o.customer_phone} | status: ${o.status}`));

    // 3. For each customer, test what /my would return
    for (const c of custs.rows) {
      const result = await query(
        "SELECT id, order_number, status FROM orders WHERE customer_id = $1 AND status IN ('pending', 'accepted', 'preparing', 'on_the_way')",
        [c.id]
      );
      console.log(`\n=== ACTIVE ORDERS for ${c.name} (${c.phone}, id=${c.id}) ===`);
      console.log(`  Found: ${result.rows.length} order(s)`);
      result.rows.forEach(o => console.log(`    ${o.order_number} - ${o.status}`));
    }

    // 4. Check column types
    const colInfo = await query(
      "SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'orders' AND column_name = 'customer_id'"
    );
    console.log('\n=== customer_id column type ===');
    console.log(colInfo.rows);

  } catch (e) {
    console.error('ERROR:', e);
  }
  process.exit(0);
}

run();

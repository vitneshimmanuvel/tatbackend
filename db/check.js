require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { pool } = require('../config/database');

async function check() {
    try {
        const result = await pool.query(
            "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename"
        );
        console.log('\n=== DATABASE TABLES ===');
        result.rows.forEach((r, i) => console.log(`${i + 1}. ${r.tablename}`));
        console.log(`\nTotal: ${result.rows.length} tables`);
    } catch (err) {
        console.error('Error:', err.message);
    } finally {
        await pool.end();
    }
}
check();

require('dotenv').config();
const { query } = require('./config/database');

async function run() {
  try {
    const r = await query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name");
    console.log('TABLES:', r.rows.map(r => r.table_name));
  } catch(e) { console.error(e); }
  process.exit(0);
}
run();

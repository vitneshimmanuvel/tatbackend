const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
});

pool.on('connect', () => {
    console.log('📦 Connected to Neon PostgreSQL');
});

pool.on('error', (err) => {
    console.error('❌ Database connection error:', err.message);
});

// Helper to run queries
const query = async (text, params) => {
    const start = Date.now();
    const res = await pool.query(text, params);
    const duration = Date.now() - start;
    if (process.env.NODE_ENV === 'development') {
        console.log(`🔍 Query (${duration}ms):`, text.substring(0, 80));
    }
    return res;
};

module.exports = { pool, query };

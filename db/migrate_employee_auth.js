/**
 * Migration: Switch employees from pin_hash to password_hash
 * Run: node db/migrate_employee_auth.js
 */
const { pool } = require('../config/database');
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const migrate = async () => {
    const client = await pool.connect();
    try {
        console.log('🚀 Starting employee auth migration...\n');
        await client.query('BEGIN');

        // 1. Add password_hash column if it doesn't exist
        await client.query(`
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS password_hash VARCHAR(255);
        `);
        console.log('✅ Added password_hash column');

        // 2. Copy pin_hash -> password_hash for existing rows (if pin_hash exists)
        try {
            await client.query(`
                UPDATE employees SET password_hash = pin_hash WHERE password_hash IS NULL AND pin_hash IS NOT NULL;
            `);
            console.log('✅ Copied existing pin_hash values to password_hash');
        } catch (e) {
            console.log('ℹ️  pin_hash column does not exist, skipping copy');
        }

        // 3. Make email column NOT NULL with a default for existing rows
        await client.query(`
            UPDATE employees SET email = CONCAT('emp', SUBSTRING(mobile FROM '.{4}$'), '@tot.com')
            WHERE email IS NULL OR email = '';
        `);
        console.log('✅ Filled missing email addresses');

        // 4. Set a default password_hash for rows that still have NULL
        const bcrypt = require('bcryptjs');
        const defaultHash = await bcrypt.hash('password123', 10);
        await client.query(`
            UPDATE employees SET password_hash = $1 WHERE password_hash IS NULL;
        `, [defaultHash]);
        console.log('✅ Set default password for employees without one');

        // 5. Add unique constraint on email if not exists
        try {
            await client.query(`
                ALTER TABLE employees ADD CONSTRAINT employees_email_unique UNIQUE (email);
            `);
            console.log('✅ Added UNIQUE constraint on email');
        } catch (e) {
            console.log('ℹ️  UNIQUE constraint on email already exists');
        }

        // 6. Add index on email
        await client.query(`
            CREATE INDEX IF NOT EXISTS idx_employees_email ON employees(email);
        `);
        console.log('✅ Created index on email');

        await client.query('COMMIT');
        console.log('\n🎉 Migration complete! Employees now use email + password login.');
    } catch (error) {
        await client.query('ROLLBACK');
        console.error('❌ Migration failed:', error.message);
        throw error;
    } finally {
        client.release();
        await pool.end();
    }
};

migrate()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));

/**
 * Database Initialization Script
 * Creates all tables for the Thambioru Tea platform
 * Run: npm run db:init
 */
const { pool } = require('../config/database');
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const createTables = async () => {
    const client = await pool.connect();

    try {
        console.log('🚀 Starting database initialization...\n');

        await client.query('BEGIN');

        // ─────────────────────────────────────────────
        // 1. ADMINS TABLE
        // ─────────────────────────────────────────────
        await client.query(`
            CREATE TABLE IF NOT EXISTS admins (
                id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                username        VARCHAR(100) NOT NULL UNIQUE,
                password_hash   VARCHAR(255) NOT NULL,
                name            VARCHAR(200) NOT NULL,
                email           VARCHAR(200),
                role            VARCHAR(50) DEFAULT 'super_admin',
                is_active       BOOLEAN DEFAULT true,
                created_at      TIMESTAMPTZ DEFAULT NOW(),
                updated_at      TIMESTAMPTZ DEFAULT NOW()
            );
        `);
        console.log('✅ admins table created');

        // ─────────────────────────────────────────────
        // 2. CUSTOMERS TABLE
        // ─────────────────────────────────────────────
        await client.query(`
            CREATE TABLE IF NOT EXISTS customers (
                id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                phone           VARCHAR(20) NOT NULL UNIQUE,
                name            VARCHAR(200),
                email           VARCHAR(200),
                profile_image   TEXT,
                is_active       BOOLEAN DEFAULT true,
                created_at      TIMESTAMPTZ DEFAULT NOW(),
                updated_at      TIMESTAMPTZ DEFAULT NOW()
            );
        `);
        console.log('✅ customers table created');

        // ─────────────────────────────────────────────
        // 3. CUSTOMER ADDRESSES TABLE
        // ─────────────────────────────────────────────
        await client.query(`
            CREATE TABLE IF NOT EXISTS customer_addresses (
                id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                customer_id     UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
                label           VARCHAR(100) NOT NULL,
                address         TEXT NOT NULL,
                latitude        DECIMAL(10, 8),
                longitude       DECIMAL(11, 8),
                is_default      BOOLEAN DEFAULT false,
                created_at      TIMESTAMPTZ DEFAULT NOW()
            );
        `);
        console.log('✅ customer_addresses table created');

        // ─────────────────────────────────────────────
        // 4. OTP TABLE (for customer phone auth)
        // ─────────────────────────────────────────────
        await client.query(`
            CREATE TABLE IF NOT EXISTS otps (
                id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                phone           VARCHAR(20) NOT NULL,
                otp_code        VARCHAR(6) NOT NULL,
                is_verified     BOOLEAN DEFAULT false,
                expires_at      TIMESTAMPTZ NOT NULL,
                created_at      TIMESTAMPTZ DEFAULT NOW()
            );
        `);
        console.log('✅ otps table created');

        // ─────────────────────────────────────────────
        // 5. EMPLOYEES TABLE
        // ─────────────────────────────────────────────
        await client.query(`
            CREATE TABLE IF NOT EXISTS employees (
                id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                emp_id          VARCHAR(50) UNIQUE,
                name            VARCHAR(200) NOT NULL,
                mobile          VARCHAR(20) NOT NULL UNIQUE,
                email           VARCHAR(200) NOT NULL UNIQUE,
                password_hash   VARCHAR(255) NOT NULL,
                address         TEXT,
                instagram       VARCHAR(200),
                facebook        VARCHAR(200),
                family_relation VARCHAR(200),
                profile_photo   TEXT,
                status          VARCHAR(50) DEFAULT 'pending_verification',
                is_online       BOOLEAN DEFAULT false,
                rating          DECIMAL(3, 2) DEFAULT 0.00,
                total_orders    INTEGER DEFAULT 0,
                total_earnings  DECIMAL(12, 2) DEFAULT 0.00,
                shift_start     TIMESTAMPTZ,
                latitude        DECIMAL(10, 8),
                longitude       DECIMAL(11, 8),
                created_at      TIMESTAMPTZ DEFAULT NOW(),
                updated_at      TIMESTAMPTZ DEFAULT NOW()
            );
        `);
        console.log('✅ employees table created');

        // ─────────────────────────────────────────────
        // 6. EMPLOYEE DOCUMENTS TABLE
        // ─────────────────────────────────────────────
        await client.query(`
            CREATE TABLE IF NOT EXISTS employee_documents (
                id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                employee_id         UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
                document_type       VARCHAR(50) NOT NULL,
                document_url        TEXT NOT NULL,
                cloudinary_id       VARCHAR(255),
                verification_status VARCHAR(30) DEFAULT 'Pending',
                verified_by         UUID REFERENCES admins(id),
                verified_at         TIMESTAMPTZ,
                created_at          TIMESTAMPTZ DEFAULT NOW(),
                CONSTRAINT valid_doc_type CHECK (document_type IN (
                    'profile_photo', 'aadhar', 'pan_card', 
                    'driving_license', 'bike_insurance', 'family_aadhar'
                )),
                CONSTRAINT valid_verification CHECK (verification_status IN (
                    'Pending', 'Verified', 'Rejected'
                ))
            );
        `);
        console.log('✅ employee_documents table created');

        // ─────────────────────────────────────────────
        // 7. VEHICLES TABLE
        // ─────────────────────────────────────────────
        await client.query(`
            CREATE TABLE IF NOT EXISTS vehicles (
                id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                name            VARCHAR(200) NOT NULL,
                type            VARCHAR(50) DEFAULT 'tea',
                vehicle_number  VARCHAR(50),
                employee_id     UUID REFERENCES employees(id) ON DELETE SET NULL,
                latitude        DECIMAL(10, 8),
                longitude       DECIMAL(11, 8),
                status          VARCHAR(30) DEFAULT 'offline',
                rating          DECIMAL(3, 2) DEFAULT 0.00,
                specialties     TEXT[] DEFAULT '{}',
                created_at      TIMESTAMPTZ DEFAULT NOW(),
                updated_at      TIMESTAMPTZ DEFAULT NOW(),
                CONSTRAINT valid_vehicle_type CHECK (type IN ('tea', 'coffee', 'both')),
                CONSTRAINT valid_vehicle_status CHECK (status IN ('available', 'busy', 'offline'))
            );
        `);
        console.log('✅ vehicles table created');

        // ─────────────────────────────────────────────
        // 8. CATEGORIES TABLE (dynamic, admin-managed)
        // ─────────────────────────────────────────────
        await client.query(`
            CREATE TABLE IF NOT EXISTS categories (
                id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                name            VARCHAR(100) NOT NULL,
                slug            VARCHAR(100) NOT NULL UNIQUE,
                icon            VARCHAR(100) DEFAULT 'local_cafe',
                image           TEXT,
                is_active       BOOLEAN DEFAULT true,
                sort_order      INTEGER DEFAULT 0,
                created_at      TIMESTAMPTZ DEFAULT NOW(),
                updated_at      TIMESTAMPTZ DEFAULT NOW()
            );
        `);
        console.log('✅ categories table created');

        // ─────────────────────────────────────────────
        // 9. MENU ITEMS TABLE
        // ─────────────────────────────────────────────
        await client.query(`
            CREATE TABLE IF NOT EXISTS menu_items (
                id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                name            VARCHAR(200) NOT NULL,
                category        VARCHAR(50) NOT NULL,
                price           DECIMAL(10, 2) NOT NULL,
                description     TEXT,
                image           TEXT,
                cloudinary_id   VARCHAR(255),
                status          VARCHAR(30) DEFAULT 'Available',
                is_available    BOOLEAN DEFAULT true,
                sort_order      INTEGER DEFAULT 0,
                created_at      TIMESTAMPTZ DEFAULT NOW(),
                updated_at      TIMESTAMPTZ DEFAULT NOW(),
                CONSTRAINT valid_menu_status CHECK (status IN ('Available', 'Out of Stock'))
            );
        `);
        console.log('✅ menu_items table created');

        // ─────────────────────────────────────────────
        // 9. ORDERS TABLE
        // ─────────────────────────────────────────────
        await client.query(`
            CREATE TABLE IF NOT EXISTS orders (
                id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                order_number        VARCHAR(20) NOT NULL UNIQUE,
                customer_id         UUID REFERENCES customers(id),
                customer_name       VARCHAR(200),
                customer_phone      VARCHAR(20),
                employee_id         UUID REFERENCES employees(id),
                vehicle_id          UUID REFERENCES vehicles(id),
                delivery_address    TEXT,
                delivery_latitude   DECIMAL(10, 8),
                delivery_longitude  DECIMAL(11, 8),
                total_amount        DECIMAL(10, 2) NOT NULL DEFAULT 0,
                payment_type        VARCHAR(30) DEFAULT 'Cash',
                status              VARCHAR(30) DEFAULT 'pending',
                distance            DECIMAL(5, 2),
                estimated_time      INTEGER,
                reject_reason       TEXT,
                order_time          TIMESTAMPTZ DEFAULT NOW(),
                accepted_at         TIMESTAMPTZ,
                preparing_at        TIMESTAMPTZ,
                on_the_way_at       TIMESTAMPTZ,
                delivered_at        TIMESTAMPTZ,
                estimated_delivery  TIMESTAMPTZ,
                created_at          TIMESTAMPTZ DEFAULT NOW(),
                updated_at          TIMESTAMPTZ DEFAULT NOW(),
                CONSTRAINT valid_order_status CHECK (status IN (
                    'pending', 'accepted', 'preparing', 'on_the_way', 
                    'delivered', 'rejected', 'cancelled'
                )),
                CONSTRAINT valid_payment CHECK (payment_type IN ('Cash', 'UPI', 'Card'))
            );
        `);
        console.log('✅ orders table created');

        // ─────────────────────────────────────────────
        // 10. ORDER ITEMS TABLE
        // ─────────────────────────────────────────────
        await client.query(`
            CREATE TABLE IF NOT EXISTS order_items (
                id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                order_id        UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
                menu_item_id    UUID REFERENCES menu_items(id),
                name            VARCHAR(200) NOT NULL,
                quantity        INTEGER NOT NULL DEFAULT 1,
                price           DECIMAL(10, 2) NOT NULL,
                created_at      TIMESTAMPTZ DEFAULT NOW()
            );
        `);
        console.log('✅ order_items table created');

        // ─────────────────────────────────────────────
        // 11. REFILLS TABLE
        // ─────────────────────────────────────────────
        await client.query(`
            CREATE TABLE IF NOT EXISTS refills (
                id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                employee_id     UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
                cups_used       INTEGER NOT NULL DEFAULT 0,
                requested_cups  INTEGER NOT NULL DEFAULT 50,
                drum_quality    VARCHAR(10) DEFAULT '0%',
                status          VARCHAR(30) DEFAULT 'Pending',
                processed_by    UUID REFERENCES admins(id),
                requested_at    TIMESTAMPTZ DEFAULT NOW(),
                processed_at    TIMESTAMPTZ,
                CONSTRAINT valid_refill_status CHECK (status IN ('Pending', 'Approved', 'Rejected'))
            );
        `);
        console.log('✅ refills table created');

        // ─────────────────────────────────────────────
        // 12. TRANSACTIONS TABLE (earnings/payouts)
        // ─────────────────────────────────────────────
        await client.query(`
            CREATE TABLE IF NOT EXISTS transactions (
                id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                employee_id     UUID REFERENCES employees(id),
                order_id        UUID REFERENCES orders(id),
                type            VARCHAR(50) NOT NULL,
                amount          DECIMAL(10, 2) NOT NULL,
                description     TEXT,
                status          VARCHAR(30) DEFAULT 'Completed',
                created_at      TIMESTAMPTZ DEFAULT NOW(),
                CONSTRAINT valid_txn_type CHECK (type IN (
                    'delivery', 'credit', 'bonus', 'payout', 'credit_sales'
                )),
                CONSTRAINT valid_txn_status CHECK (status IN ('Completed', 'Pending', 'Failed'))
            );
        `);
        console.log('✅ transactions table created');

        // ─────────────────────────────────────────────
        // 13. FAVORITES TABLE
        // ─────────────────────────────────────────────
        await client.query(`
            CREATE TABLE IF NOT EXISTS favorites (
                id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                customer_id     UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
                menu_item_id    UUID NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
                created_at      TIMESTAMPTZ DEFAULT NOW(),
                UNIQUE(customer_id, menu_item_id)
            );
        `);
        console.log('✅ favorites table created');

        // ─────────────────────────────────────────────
        // CREATE INDEXES
        // ─────────────────────────────────────────────
        await client.query(`
            CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
            CREATE INDEX IF NOT EXISTS idx_employees_mobile ON employees(mobile);
            CREATE INDEX IF NOT EXISTS idx_employees_emp_id ON employees(emp_id);
            CREATE INDEX IF NOT EXISTS idx_employees_status ON employees(status);
            CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id);
            CREATE INDEX IF NOT EXISTS idx_orders_employee ON orders(employee_id);
            CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
            CREATE INDEX IF NOT EXISTS idx_orders_number ON orders(order_number);
            CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
            CREATE INDEX IF NOT EXISTS idx_menu_items_category ON menu_items(category);
            CREATE INDEX IF NOT EXISTS idx_categories_slug ON categories(slug);
            CREATE INDEX IF NOT EXISTS idx_refills_employee ON refills(employee_id);
            CREATE INDEX IF NOT EXISTS idx_refills_status ON refills(status);
            CREATE INDEX IF NOT EXISTS idx_transactions_employee ON transactions(employee_id);
            CREATE INDEX IF NOT EXISTS idx_transactions_order ON transactions(order_id);
            CREATE INDEX IF NOT EXISTS idx_favorites_customer ON favorites(customer_id);
            CREATE INDEX IF NOT EXISTS idx_otps_phone ON otps(phone);
            CREATE INDEX IF NOT EXISTS idx_employee_docs_employee ON employee_documents(employee_id);
        `);
        console.log('✅ All indexes created');

        await client.query('COMMIT');
        console.log('\n🎉 All 14 tables created successfully!');

    } catch (error) {
        await client.query('ROLLBACK');
        console.error('❌ Error creating tables:', error.message);
        throw error;
    } finally {
        client.release();
        await pool.end();
    }
};

createTables()
    .then(() => {
        console.log('\n✅ Database initialization complete.');
        process.exit(0);
    })
    .catch((err) => {
        console.error('\n❌ Database initialization failed:', err);
        process.exit(1);
    });

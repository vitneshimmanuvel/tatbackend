/**
 * Database Seed Script
 * Inserts initial data: admin, menu items, sample vehicles
 * Run: npm run db:seed
 */
const bcrypt = require('bcryptjs');
const { pool } = require('../config/database');
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const seedDatabase = async () => {
    const client = await pool.connect();

    try {
        console.log('🌱 Starting database seeding...\n');
        await client.query('BEGIN');

        // ─── 1. Seed Admin ───
        const adminPassword = await bcrypt.hash('admin123', 10);
        await client.query(`
            INSERT INTO admins (username, password_hash, name, email, role)
            VALUES ($1, $2, $3, $4, $5)
            ON CONFLICT (username) DO NOTHING
        `, ['admin', adminPassword, 'Super Admin', 'admin@thambioru.com', 'super_admin']);
        console.log('✅ Admin user seeded (admin / admin123)');

        // ─── 2. Seed Categories ───
        await client.query(`
            INSERT INTO categories (name, slug, icon, image, sort_order)
            VALUES ('Tea', 'tea', 'local_cafe', NULL, 1)
            ON CONFLICT (slug) DO NOTHING
        `);
        console.log('✅ Tea category seeded');

        // ─── 3. Seed Menu Items (TEA ONLY) ───
        const menuItems = [
            { name: 'Masala Tea', category: 'tea', price: 20, description: 'Traditional masala chai with aromatic spices', status: 'Available' },
            { name: 'Ginger Tea', category: 'tea', price: 25, description: 'Fresh ginger infused tea', status: 'Available' },
            { name: 'Cardamom Tea', category: 'tea', price: 25, description: 'Elaichi flavored premium tea', status: 'Available' },
            { name: 'Black Tea', category: 'tea', price: 15, description: 'Strong black tea without milk', status: 'Available' },
            { name: 'Lemon Tea', category: 'tea', price: 20, description: 'Refreshing lemon tea', status: 'Available' },
            { name: 'Green Tea', category: 'tea', price: 30, description: 'Healthy green tea', status: 'Available' },
            { name: 'Strong Tea', category: 'tea', price: 15, description: 'Extra strong kadak chai', status: 'Available' },
            { name: 'Rose Tea', category: 'tea', price: 25, description: 'Fragrant rose-flavored tea', status: 'Available' },
            { name: 'Kulhad Tea', category: 'tea', price: 30, description: 'Authentic kulhad (clay pot) tea', status: 'Available' },
            { name: 'Irani Chai', category: 'tea', price: 35, description: 'Creamy Hyderabadi Irani chai', status: 'Available' },
        ];

        for (let i = 0; i < menuItems.length; i++) {
            const item = menuItems[i];
            await client.query(`
                INSERT INTO menu_items (name, category, price, description, status, is_available, sort_order)
                VALUES ($1, $2, $3, $4, $5, true, $6)
                ON CONFLICT DO NOTHING
            `, [item.name, item.category, item.price, item.description, item.status, i + 1]);
        }
        console.log(`✅ ${menuItems.length} menu items seeded`);

        // ─── 3. Seed Sample Employee ───
        const empPin = await bcrypt.hash('1234', 10);
        const empResult = await client.query(`
            INSERT INTO employees (emp_id, name, mobile, email, address, password_hash, family_relation, status, rating)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
            ON CONFLICT (mobile) DO NOTHING
            RETURNING id
        `, ['EMP-001', 'Ravi Kumar', '9361016097', 'ravi@thambioru.com', 'Chennai, Tamil Nadu', empPin, 'Father', 'Verified', 4.8]);
        console.log('✅ Sample employee seeded (EMP-001 / PIN: 1234)');

        // ─── 4. Seed Sample Vehicle ───
        if (empResult.rows.length > 0) {
            await client.query(`
                INSERT INTO vehicles (name, type, vehicle_number, employee_id, latitude, longitude, status, rating, specialties)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
                ON CONFLICT DO NOTHING
            `, ['Ravi\'s Tea Cart', 'tea', 'TN-01-AB-1234', empResult.rows[0].id, 13.0827, 80.2707, 'available', 4.8, '{masala_tea,ginger_tea}']);
            console.log('✅ Sample vehicle seeded');
        }

        // ─── 5. Seed Sample Customer ───
        await client.query(`
            INSERT INTO customers (phone, name, email)
            VALUES ($1, $2, $3)
            ON CONFLICT (phone) DO NOTHING
        `, ['9876543210', 'Test Customer', 'test@customer.com']);
        console.log('✅ Sample customer seeded (phone: 9876543210)');

        await client.query('COMMIT');
        console.log('\n🎉 Database seeding complete!');

    } catch (error) {
        await client.query('ROLLBACK');
        console.error('❌ Seeding error:', error.message);
        throw error;
    } finally {
        client.release();
        await pool.end();
    }
};

seedDatabase()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));

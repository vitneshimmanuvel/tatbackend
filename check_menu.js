const { query } = require('./config/database');

(async () => {
    try {
        const r = await query('SELECT id, name, category, price, status, image FROM menu_items ORDER BY category, name');
        console.log('\n=== MENU ITEMS IN DATABASE ===\n');
        r.rows.forEach((item, i) => {
            console.log(`${i+1}. [${item.category}] ${item.name} - ₹${item.price} (${item.status}) | image: ${item.image ? 'YES' : 'NO'}`);
        });
        console.log(`\nTotal: ${r.rows.length} items`);
        
        // Check categories
        const cats = await query('SELECT category, count(*) as cnt FROM menu_items GROUP BY category ORDER BY category');
        console.log('\n=== CATEGORIES ===');
        cats.rows.forEach(c => console.log(`  ${c.category}: ${c.cnt} items`));

        // Check OTP table exists
        const otps = await query("SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_name = 'otps')");
        console.log('\nOTPs table exists:', otps.rows[0].exists);

        // Check favorites table exists
        const favs = await query("SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_name = 'favorites')");
        console.log('Favorites table exists:', favs.rows[0].exists);

        // Check customers
        const custs = await query('SELECT id, phone, name FROM customers');
        console.log('\n=== CUSTOMERS ===');
        custs.rows.forEach(c => console.log(`  ${c.id}: ${c.name} (${c.phone})`));
        
    } catch (e) {
        console.log('ERROR:', e.message);
    }
    process.exit(0);
})();

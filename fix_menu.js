const { query } = require('./config/database');

(async () => {
    try {
        console.log('🧹 Cleaning up menu items...\n');

        // Step 1: Remove ALL existing menu items
        await query('DELETE FROM menu_items');
        console.log('✅ Cleared old menu items\n');

        // Step 2: Insert clean menu items matching the frontend categories (tea, snacks)
        // with proper images from Unsplash
        const menuItems = [
            // TEA items
            {
                name: 'Masala Chai',
                category: 'tea',
                price: 15,
                description: 'Traditional Indian spiced tea with aromatic masala blend',
                image: 'https://images.unsplash.com/photo-1597318130878-a3daa3f3421c?w=400',
            },
            {
                name: 'Ginger Tea',
                category: 'tea',
                price: 12,
                description: 'Refreshing ginger-infused tea for immunity',
                image: 'https://images.unsplash.com/photo-1564890369478-c89ca6d9cde9?w=400',
            },
            {
                name: 'Cardamom Tea',
                category: 'tea',
                price: 18,
                description: 'Aromatic cardamom tea with rich flavor',
                image: 'https://images.unsplash.com/photo-1576092768241-dec231879fc3?w=400',
            },
            {
                name: 'Lemon Tea',
                category: 'tea',
                price: 15,
                description: 'Zesty lemon tea that refreshes your soul',
                image: 'https://images.unsplash.com/photo-1556679343-c7306c1976bc?w=400',
            },
            {
                name: 'Green Tea',
                category: 'tea',
                price: 20,
                description: 'Healthy antioxidant-rich green tea',
                image: 'https://images.unsplash.com/photo-1627435601361-ec25f5b1d0e5?w=400',
            },
            {
                name: 'Black Tea',
                category: 'tea',
                price: 10,
                description: 'Strong and bold black tea, classic kadak chai',
                image: 'https://images.unsplash.com/photo-1571934811356-5cc061b6821f?w=400',
            },
            {
                name: 'Filter Coffee',
                category: 'tea',
                price: 25,
                description: 'South Indian style filter coffee with frothy texture',
                image: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefda?w=400',
            },
            {
                name: 'Badam Milk',
                category: 'tea',
                price: 30,
                description: 'Warm almond milk with saffron and nuts',
                image: 'https://images.unsplash.com/photo-1544787219-7f47ccb76574?w=400',
            },

            // SNACKS items
            {
                name: 'Samosa',
                category: 'snacks',
                price: 10,
                description: 'Crispy fried samosa with spiced potato filling',
                image: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?w=400',
            },
            {
                name: 'Biscuits',
                category: 'snacks',
                price: 5,
                description: 'Crunchy tea-time biscuits',
                image: 'https://images.unsplash.com/photo-1558961363-fa8fdf82db35?w=400',
            },
            {
                name: 'Bajji',
                category: 'snacks',
                price: 15,
                description: 'Crispy banana or onion bajji, deep fried goodness',
                image: 'https://images.unsplash.com/photo-1630383249896-424e482df921?w=400',
            },
            {
                name: 'Vada',
                category: 'snacks',
                price: 12,
                description: 'Crispy medu vada, a South Indian classic',
                image: 'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?w=400',
            },
            {
                name: 'Bread Omelette',
                category: 'snacks',
                price: 20,
                description: 'Fluffy egg omelette with buttery toasted bread',
                image: 'https://images.unsplash.com/photo-1525351484163-7529414344d8?w=400',
            },
            {
                name: 'Bun Butter',
                category: 'snacks',
                price: 8,
                description: 'Soft bun with fresh butter, perfect with chai',
                image: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=400',
            },
        ];

        for (const item of menuItems) {
            await query(
                `INSERT INTO menu_items (name, category, price, description, image, status, is_available)
                 VALUES ($1, $2, $3, $4, $5, 'Available', true)`,
                [item.name, item.category, item.price, item.description, item.image]
            );
            console.log(`  ✅ ${item.category}: ${item.name} - ₹${item.price}`);
        }

        console.log(`\n🎉 Done! Inserted ${menuItems.length} unique menu items with images.`);

        // Verify
        const cats = await query('SELECT category, count(*) as cnt FROM menu_items GROUP BY category ORDER BY category');
        console.log('\n📊 Final categories:');
        cats.rows.forEach(c => console.log(`  ${c.category}: ${c.cnt} items`));

    } catch (e) {
        console.error('ERROR:', e.message);
    }
    process.exit(0);
})();

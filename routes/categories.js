const express = require('express');
const router = express.Router();
const { query } = require('../config/database');
const { authenticate, authorize } = require('../middleware/auth');

// ═══════════════════════════════════════════════
// PUBLIC: Get all categories
// ═══════════════════════════════════════════════

// GET /api/categories — List all active categories
router.get('/', async (req, res) => {
    try {
        const result = await query(
            'SELECT * FROM categories WHERE is_active = true ORDER BY sort_order ASC, created_at ASC'
        );

        res.json({
            success: true,
            data: result.rows.map(c => ({
                id: c.id,
                name: c.name,
                slug: c.slug,
                icon: c.icon,
                image: c.image,
                isActive: c.is_active,
                sortOrder: c.sort_order,
                itemCount: 0, // will be filled below
            })),
        });
    } catch (error) {
        console.error('Get categories error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch categories' });
    }
});

// GET /api/categories/with-counts — Categories with item counts (ADMIN ONLY practically)
router.get('/with-counts', async (req, res) => {
    try {
        const result = await query(`
            SELECT c.*, 
                COUNT(m.id) FILTER (WHERE m.is_available = true) as item_count
            FROM categories c
            LEFT JOIN menu_items m ON m.category = c.slug
            GROUP BY c.id
            ORDER BY c.sort_order ASC, c.created_at ASC
        `);

        res.json({
            success: true,
            data: result.rows.map(c => ({
                id: c.id,
                name: c.name,
                slug: c.slug,
                icon: c.icon,
                image: c.image,
                isActive: c.is_active,
                sortOrder: c.sort_order,
                itemCount: parseInt(c.item_count) || 0,
            })),
        });
    } catch (error) {
        console.error('Get categories with counts error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch categories' });
    }
});

// ═══════════════════════════════════════════════
// ADMIN: Manage categories
// ═══════════════════════════════════════════════

// POST /api/categories — Create category (admin)
router.post('/', authenticate, authorize('admin'), async (req, res) => {
    try {
        const { name, icon, image } = req.body;

        if (!name) {
            return res.status(400).json({ success: false, message: 'Category name is required' });
        }

        const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

        // Check duplicate slug
        const existing = await query('SELECT id FROM categories WHERE slug = $1', [slug]);
        if (existing.rows.length > 0) {
            return res.status(409).json({ success: false, message: 'Category already exists' });
        }

        // Get next sort order
        const maxOrder = await query('SELECT COALESCE(MAX(sort_order), 0) + 1 as next_order FROM categories');

        const result = await query(`
            INSERT INTO categories (name, slug, icon, image, sort_order)
            VALUES ($1, $2, $3, $4, $5)
            RETURNING *
        `, [name, slug, icon || 'local_cafe', image || null, maxOrder.rows[0].next_order]);

        const c = result.rows[0];
        console.log(`📂 Category created: ${c.name} (${c.slug})`);

        res.status(201).json({
            success: true,
            message: 'Category created',
            data: {
                id: c.id,
                name: c.name,
                slug: c.slug,
                icon: c.icon,
                image: c.image,
                isActive: c.is_active,
                sortOrder: c.sort_order,
            },
        });
    } catch (error) {
        console.error('Create category error:', error);
        res.status(500).json({ success: false, message: 'Failed to create category' });
    }
});

// PUT /api/categories/:id — Update category (admin)
router.put('/:id', authenticate, authorize('admin'), async (req, res) => {
    try {
        const { name, icon, image, isActive, sortOrder } = req.body;

        let sql = 'UPDATE categories SET updated_at = NOW()';
        const params = [];
        let i = 0;

        if (name) {
            i++; sql += `, name = $${i}`; params.push(name);
            i++; sql += `, slug = $${i}`; params.push(name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''));
        }
        if (icon) { i++; sql += `, icon = $${i}`; params.push(icon); }
        if (image !== undefined) { i++; sql += `, image = $${i}`; params.push(image); }
        if (isActive !== undefined) { i++; sql += `, is_active = $${i}`; params.push(isActive); }
        if (sortOrder !== undefined) { i++; sql += `, sort_order = $${i}`; params.push(sortOrder); }

        i++;
        sql += ` WHERE id = $${i} RETURNING *`;
        params.push(req.params.id);

        const result = await query(sql, params);

        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Category not found' });
        }

        res.json({ success: true, message: 'Category updated', data: result.rows[0] });
    } catch (error) {
        console.error('Update category error:', error);
        res.status(500).json({ success: false, message: 'Failed to update category' });
    }
});

// DELETE /api/categories/:id — Delete category (admin)
router.delete('/:id', authenticate, authorize('admin'), async (req, res) => {
    try {
        // Check if category has menu items
        const cat = await query('SELECT slug FROM categories WHERE id = $1', [req.params.id]);
        if (cat.rows.length > 0) {
            const items = await query('SELECT COUNT(*) FROM menu_items WHERE category = $1', [cat.rows[0].slug]);
            if (parseInt(items.rows[0].count) > 0) {
                return res.status(400).json({
                    success: false,
                    message: `Cannot delete: ${items.rows[0].count} menu items still belong to this category. Move or delete them first.`
                });
            }
        }

        const result = await query('DELETE FROM categories WHERE id = $1 RETURNING id', [req.params.id]);
        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Category not found' });
        }

        res.json({ success: true, message: 'Category deleted' });
    } catch (error) {
        console.error('Delete category error:', error);
        res.status(500).json({ success: false, message: 'Failed to delete category' });
    }
});

module.exports = router;

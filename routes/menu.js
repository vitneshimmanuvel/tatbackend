const express = require('express');
const router = express.Router();
const { query } = require('../config/database');
const { authenticate, authorize } = require('../middleware/auth');
const { uploadMenuImage } = require('../config/cloudinary');

// GET /api/menu — Get all menu items (with optional category filter)
router.get('/', async (req, res) => {
    try {
        const { category, status, showAll } = req.query;
        let sql = 'SELECT * FROM menu_items WHERE 1=1';
        const params = [];

        // Public requests hide invisible items; admin passes showAll=true
        if (showAll !== 'true') {
            sql += ' AND visible = true';
        }

        if (category) {
            params.push(category.toLowerCase());
            sql += ` AND category = $${params.length}`;
        }
        if (status) {
            params.push(status);
            sql += ` AND status = $${params.length}`;
        }

        sql += ' ORDER BY sort_order ASC, created_at DESC';

        const result = await query(sql, params);

        res.json({
            success: true,
            data: result.rows.map(item => ({
                id: item.id,
                name: item.name,
                category: item.category,
                price: parseFloat(item.price),
                description: item.description,
                image: item.image,
                status: item.status,
                available: item.is_available,
                visible: item.visible !== false,
            })),
            total: result.rowCount,
        });
    } catch (error) {
        console.error('Get menu error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch menu' });
    }
});

// GET /api/menu/:id — Get single menu item
router.get('/:id', async (req, res) => {
    try {
        const result = await query('SELECT * FROM menu_items WHERE id = $1', [req.params.id]);
        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Menu item not found' });
        }
        const item = result.rows[0];
        res.json({
            success: true,
            data: {
                id: item.id,
                name: item.name,
                category: item.category,
                price: parseFloat(item.price),
                description: item.description,
                image: item.image,
                status: item.status,
                available: item.is_available,
            },
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to fetch menu item' });
    }
});

// POST /api/menu — Create new menu item (admin)
router.post('/', authenticate, authorize('admin'), uploadMenuImage.single('image'), async (req, res) => {
    try {
        const { name, category, price, description, status } = req.body;

        if (!name || !category || !price) {
            return res.status(400).json({ success: false, message: 'Name, category, and price are required' });
        }

        const imageUrl = req.file ? req.file.path : null;
        const cloudinaryId = req.file ? req.file.filename : null;

        const result = await query(`
            INSERT INTO menu_items (name, category, price, description, image, cloudinary_id, status, is_available)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            RETURNING *
        `, [name, category.toLowerCase(), price, description || null, imageUrl, cloudinaryId, status || 'Available', true]);

        const item = result.rows[0];
        res.status(201).json({
            success: true,
            message: 'Menu item created',
            data: {
                id: item.id,
                name: item.name,
                category: item.category,
                price: parseFloat(item.price),
                description: item.description,
                image: item.image,
                status: item.status,
                available: item.is_available,
            },
        });
    } catch (error) {
        console.error('Create menu error:', error);
        res.status(500).json({ success: false, message: 'Failed to create menu item' });
    }
});

// PUT /api/menu/:id — Update menu item (admin)
router.put('/:id', authenticate, authorize('admin'), uploadMenuImage.single('image'), async (req, res) => {
    try {
        const { name, category, price, description, status } = req.body;
        const imageUrl = req.file ? req.file.path : undefined;
        const cloudinaryId = req.file ? req.file.filename : undefined;

        let sql = 'UPDATE menu_items SET updated_at = NOW()';
        const params = [];
        let paramIndex = 0;

        if (name) { paramIndex++; sql += `, name = $${paramIndex}`; params.push(name); }
        if (category) { paramIndex++; sql += `, category = $${paramIndex}`; params.push(category.toLowerCase()); }
        if (price) { paramIndex++; sql += `, price = $${paramIndex}`; params.push(price); }
        if (description !== undefined) { paramIndex++; sql += `, description = $${paramIndex}`; params.push(description); }
        if (status) { paramIndex++; sql += `, status = $${paramIndex}`; params.push(status); sql += `, is_available = ${status === 'Available'}`; }
        if (imageUrl) { paramIndex++; sql += `, image = $${paramIndex}`; params.push(imageUrl); }
        if (cloudinaryId) { paramIndex++; sql += `, cloudinary_id = $${paramIndex}`; params.push(cloudinaryId); }

        paramIndex++;
        sql += ` WHERE id = $${paramIndex} RETURNING *`;
        params.push(req.params.id);

        const result = await query(sql, params);
        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Menu item not found' });
        }

        const item = result.rows[0];
        res.json({
            success: true,
            message: 'Menu item updated',
            data: {
                id: item.id,
                name: item.name,
                category: item.category,
                price: parseFloat(item.price),
                description: item.description,
                image: item.image,
                status: item.status,
                available: item.is_available,
            },
        });
    } catch (error) {
        console.error('Update menu error:', error);
        res.status(500).json({ success: false, message: 'Failed to update menu item' });
    }
});

// PATCH /api/menu/:id/status — Toggle availability
router.patch('/:id/status', authenticate, authorize('admin'), async (req, res) => {
    try {
        let { status } = req.body; // 'Available' or 'Out of Stock' or 'available'/'unavailable'

        // Normalize status input
        if (status === 'available') status = 'Available';
        else if (status === 'unavailable') status = 'Out of Stock';

        const isAvailable = status === 'Available';

        const result = await query(
            'UPDATE menu_items SET status = $1, is_available = $2, updated_at = NOW() WHERE id = $3 RETURNING *',
            [status, isAvailable, req.params.id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Menu item not found' });
        }

        res.json({ success: true, message: `Status updated to ${status}`, data: result.rows[0] });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to update status' });
    }
});

// PATCH /api/menu/:id/visibility — Toggle visibility in customer app
router.patch('/:id/visibility', authenticate, authorize('admin'), async (req, res) => {
    try {
        const { visible } = req.body;
        const newVisible = visible !== undefined ? visible : false;

        const result = await query(
            'UPDATE menu_items SET visible = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
            [newVisible, req.params.id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Menu item not found' });
        }

        res.json({ success: true, message: `Visibility set to ${newVisible ? 'shown' : 'hidden'}`, data: result.rows[0] });
    } catch (error) {
        console.error('Toggle visibility error:', error);
        res.status(500).json({ success: false, message: 'Failed to update visibility' });
    }
});

// DELETE /api/menu/:id — Delete menu item (admin)
router.delete('/:id', authenticate, authorize('admin'), async (req, res) => {
    try {
        const result = await query('DELETE FROM menu_items WHERE id = $1 RETURNING id', [req.params.id]);
        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Menu item not found' });
        }
        res.json({ success: true, message: 'Menu item deleted' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to delete menu item' });
    }
});

module.exports = router;

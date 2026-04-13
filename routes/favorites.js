const express = require('express');
const router = express.Router();
const { query } = require('../config/database');
const { authenticate, authorize } = require('../middleware/auth');

// GET /api/favorites — Get user's favorites
router.get('/', authenticate, authorize('customer'), async (req, res) => {
    try {
        const result = await query(`
            SELECT f.id as favorite_id, f.menu_item_id,
                mi.name, mi.category, mi.price, mi.image, mi.status, mi.is_available
            FROM favorites f
            JOIN menu_items mi ON f.menu_item_id = mi.id
            WHERE f.customer_id = $1
            ORDER BY f.created_at DESC
        `, [req.user.id]);

        res.json({
            success: true,
            data: result.rows.map(f => ({
                favoriteId: f.favorite_id,
                id: f.menu_item_id,
                name: f.name,
                category: f.category,
                price: parseFloat(f.price),
                image: f.image,
                status: f.status,
                available: f.is_available,
            })),
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to fetch favorites' });
    }
});

// POST /api/favorites/:itemId — Add to favorites
router.post('/:itemId', authenticate, authorize('customer'), async (req, res) => {
    try {
        await query(
            'INSERT INTO favorites (customer_id, menu_item_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
            [req.user.id, req.params.itemId]
        );
        res.json({ success: true, message: 'Added to favorites' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to add favorite' });
    }
});

// DELETE /api/favorites/:itemId — Remove from favorites
router.delete('/:itemId', authenticate, authorize('customer'), async (req, res) => {
    try {
        await query(
            'DELETE FROM favorites WHERE customer_id = $1 AND menu_item_id = $2',
            [req.user.id, req.params.itemId]
        );
        res.json({ success: true, message: 'Removed from favorites' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to remove favorite' });
    }
});

module.exports = router;

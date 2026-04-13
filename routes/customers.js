const express = require('express');
const router = express.Router();
const { query } = require('../config/database');
const { authenticate, authorize } = require('../middleware/auth');

// GET /api/customers/profile — Get customer profile
router.get('/profile', authenticate, authorize('customer'), async (req, res) => {
    try {
        const result = await query(`
            SELECT c.*, 
                (SELECT json_agg(json_build_object(
                    'id', a.id, 'label', a.label, 'address', a.address,
                    'latitude', a.latitude, 'longitude', a.longitude, 'isDefault', a.is_default
                )) FROM customer_addresses a WHERE a.customer_id = c.id) as addresses
            FROM customers c WHERE c.id = $1
        `, [req.user.id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Customer not found' });
        }

        const c = result.rows[0];
        res.json({
            success: true,
            data: {
                id: c.id,
                phone: c.phone,
                name: c.name,
                email: c.email,
                profileImage: c.profile_image,
                addresses: c.addresses || [],
                createdAt: c.created_at,
            },
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to fetch profile' });
    }
});

// PUT /api/customers/profile — Update customer profile
router.put('/profile', authenticate, authorize('customer'), async (req, res) => {
    try {
        const { name, email } = req.body;

        let sql = 'UPDATE customers SET updated_at = NOW()';
        const params = [];
        let i = 0;

        if (name) { i++; sql += `, name = $${i}`; params.push(name); }
        if (email) { i++; sql += `, email = $${i}`; params.push(email); }

        i++;
        sql += ` WHERE id = $${i} RETURNING *`;
        params.push(req.user.id);

        const result = await query(sql, params);
        res.json({ success: true, message: 'Profile updated', data: result.rows[0] });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to update profile' });
    }
});

// GET /api/customers/addresses — Get saved addresses
router.get('/addresses', authenticate, authorize('customer'), async (req, res) => {
    try {
        const result = await query(
            'SELECT * FROM customer_addresses WHERE customer_id = $1 ORDER BY is_default DESC, created_at DESC',
            [req.user.id]
        );

        res.json({
            success: true,
            data: result.rows.map(a => ({
                id: a.id,
                label: a.label,
                address: a.address,
                latitude: a.latitude ? parseFloat(a.latitude) : null,
                longitude: a.longitude ? parseFloat(a.longitude) : null,
                isDefault: a.is_default,
            })),
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to fetch addresses' });
    }
});

// POST /api/customers/addresses — Add new address
router.post('/addresses', authenticate, authorize('customer'), async (req, res) => {
    try {
        const { label, address, latitude, longitude, isDefault } = req.body;

        if (!label || !address) {
            return res.status(400).json({ success: false, message: 'Label and address are required' });
        }

        // If setting as default, unset others
        if (isDefault) {
            await query('UPDATE customer_addresses SET is_default = false WHERE customer_id = $1', [req.user.id]);
        }

        const result = await query(`
            INSERT INTO customer_addresses (customer_id, label, address, latitude, longitude, is_default)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING *
        `, [req.user.id, label, address, latitude || null, longitude || null, isDefault || false]);

        res.status(201).json({ success: true, message: 'Address added', data: result.rows[0] });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to add address' });
    }
});

// DELETE /api/customers/addresses/:id — Delete address
router.delete('/addresses/:id', authenticate, authorize('customer'), async (req, res) => {
    try {
        await query('DELETE FROM customer_addresses WHERE id = $1 AND customer_id = $2', [req.params.id, req.user.id]);
        res.json({ success: true, message: 'Address deleted' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to delete address' });
    }
});

module.exports = router;

const express = require('express');
const router = express.Router();
const { query } = require('../config/database');
const { authenticate, authorize } = require('../middleware/auth');

// ═══════════════════════════════════════════════
// Ensure settings table exists on first use
// ═══════════════════════════════════════════════
let tableCreated = false;
async function ensureTable() {
    if (tableCreated) return;
    await query(`
        CREATE TABLE IF NOT EXISTS app_settings (
            key         VARCHAR(100) PRIMARY KEY,
            value       TEXT NOT NULL,
            updated_at  TIMESTAMPTZ DEFAULT NOW()
        )
    `);
    // Seed default values if they don't exist
    await query(`
        INSERT INTO app_settings (key, value) VALUES
            ('refill_timer_minutes', '120'),
            ('max_orders_per_employee', '10'),
            ('auto_return_enabled', 'true')
        ON CONFLICT (key) DO NOTHING
    `);
    tableCreated = true;
}

// ═══════════════════════════════════════════════
// GET /api/settings — Get all settings (public for employees)
// ═══════════════════════════════════════════════
router.get('/', authenticate, async (req, res) => {
    try {
        await ensureTable();
        const result = await query('SELECT key, value FROM app_settings');
        const settings = {};
        result.rows.forEach(r => {
            settings[r.key] = r.value;
        });
        res.json({ success: true, data: settings });
    } catch (error) {
        console.error('Get settings error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch settings' });
    }
});

// ═══════════════════════════════════════════════
// GET /api/settings/refill-timer — Quick endpoint for employees
// ═══════════════════════════════════════════════
router.get('/refill-timer', authenticate, async (req, res) => {
    try {
        await ensureTable();
        const result = await query("SELECT value FROM app_settings WHERE key = 'refill_timer_minutes'");
        const minutes = result.rows.length > 0 ? parseInt(result.rows[0].value) : 120;
        res.json({ success: true, data: { minutes } });
    } catch (error) {
        console.error('Get refill timer error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch timer' });
    }
});

// ═══════════════════════════════════════════════
// PUT /api/settings — Update settings (admin only)
// ═══════════════════════════════════════════════
router.put('/', authenticate, authorize('admin'), async (req, res) => {
    try {
        await ensureTable();
        const updates = req.body; // { refill_timer_minutes: '90', ... }

        for (const [key, value] of Object.entries(updates)) {
            await query(
                `INSERT INTO app_settings (key, value, updated_at) VALUES ($1, $2, NOW())
                 ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = NOW()`,
                [key, String(value)]
            );
        }

        // Return updated settings
        const result = await query('SELECT key, value FROM app_settings');
        const settings = {};
        result.rows.forEach(r => {
            settings[r.key] = r.value;
        });

        res.json({ success: true, message: 'Settings updated', data: settings });
    } catch (error) {
        console.error('Update settings error:', error);
        res.status(500).json({ success: false, message: 'Failed to update settings' });
    }
});

module.exports = router;

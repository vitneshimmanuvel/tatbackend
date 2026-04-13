const express = require('express');
const router = express.Router();
const { query } = require('../config/database');
const { authenticate, authorize } = require('../middleware/auth');

// ═══════════════════════════════════════════════
// EMPLOYEE REFILL ROUTES
// ═══════════════════════════════════════════════

// POST /api/refills — Employee submits a refill request
router.post('/', authenticate, authorize('employee'), async (req, res) => {
    try {
        const { cupsUsed, requestedCups, drumQuality } = req.body;

        const result = await query(`
            INSERT INTO refills (employee_id, cups_used, requested_cups, drum_quality, status)
            VALUES ($1, $2, $3, $4, 'Pending')
            RETURNING *
        `, [req.user.id, cupsUsed || 0, requestedCups || 50, drumQuality || '0%']);

        res.status(201).json({
            success: true,
            message: 'Refill request submitted',
            data: result.rows[0],
        });
    } catch (error) {
        console.error('Create refill error:', error);
        res.status(500).json({ success: false, message: 'Failed to submit refill request' });
    }
});

// ═══════════════════════════════════════════════
// ADMIN REFILL ROUTES
// ═══════════════════════════════════════════════

// GET /api/refills — List all refill requests (admin)
router.get('/', authenticate, authorize('admin'), async (req, res) => {
    try {
        const { status } = req.query;
        let sql = `
            SELECT r.*, e.name as employee_name, e.emp_id
            FROM refills r
            JOIN employees e ON r.employee_id = e.id
            WHERE 1=1
        `;
        const params = [];

        if (status && status !== 'all') {
            params.push(status);
            sql += ` AND r.status = $${params.length}`;
        }

        sql += ' ORDER BY r.requested_at DESC';

        const result = await query(sql, params);

        res.json({
            success: true,
            data: result.rows.map(r => ({
                id: r.id,
                employeeId: r.employee_id,
                employeeName: r.employee_name,
                empId: r.emp_id,
                cupsUsed: r.cups_used,
                requestedCups: r.requested_cups,
                drumQuality: r.drum_quality,
                status: r.status,
                requestedAt: r.requested_at,
                processedAt: r.processed_at,
            })),
        });
    } catch (error) {
        console.error('Get refills error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch refills' });
    }
});

// GET /api/refills/pending — Pending refills
router.get('/pending', authenticate, authorize('admin'), async (req, res) => {
    try {
        const result = await query(`
            SELECT r.*, e.name as employee_name, e.emp_id
            FROM refills r
            JOIN employees e ON r.employee_id = e.id
            WHERE r.status = 'Pending'
            ORDER BY r.requested_at ASC
        `);

        res.json({
            success: true,
            data: result.rows.map(r => ({
                id: r.id,
                employeeName: r.employee_name,
                empId: r.emp_id,
                cupsUsed: r.cups_used,
                requestedCups: r.requested_cups,
                drumQuality: r.drum_quality,
                requestedAt: r.requested_at,
            })),
            count: result.rowCount,
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to fetch pending refills' });
    }
});

// GET /api/refills/stats — Refill statistics
router.get('/stats', authenticate, authorize('admin'), async (req, res) => {
    try {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const stats = await query(`
            SELECT
                COUNT(*) as total_refills,
                COUNT(CASE WHEN status = 'Pending' THEN 1 END) as pending_count,
                COUNT(CASE WHEN status = 'Approved' THEN 1 END) as approved_count,
                COUNT(CASE WHEN status = 'Rejected' THEN 1 END) as rejected_count,
                COUNT(CASE WHEN requested_at >= $1 THEN 1 END) as today_refills,
                COALESCE(AVG(CASE WHEN status = 'Approved' THEN EXTRACT(EPOCH FROM (processed_at - requested_at)) / 60 END), 0) as avg_process_time
            FROM refills
        `, [today]);

        res.json({
            success: true,
            stats: {
                totalRefills: parseInt(stats.rows[0].total_refills),
                pendingCount: parseInt(stats.rows[0].pending_count),
                approvedCount: parseInt(stats.rows[0].approved_count),
                rejectedCount: parseInt(stats.rows[0].rejected_count),
                todayRefills: parseInt(stats.rows[0].today_refills),
                avgProcessTime: Math.round(parseFloat(stats.rows[0].avg_process_time) || 0),
            },
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to fetch refill stats' });
    }
});

// PATCH /api/refills/:id/approve — Approve refill
router.patch('/:id/approve', authenticate, authorize('admin'), async (req, res) => {
    try {
        const result = await query(
            `UPDATE refills SET status = 'Approved', processed_by = $1, processed_at = NOW()
             WHERE id = $2 AND status = 'Pending' RETURNING *`,
            [req.user.id, req.params.id]
        );

        if (result.rows.length === 0) {
            return res.status(400).json({ success: false, message: 'Refill not found or already processed' });
        }

        res.json({ success: true, message: 'Refill approved', data: result.rows[0] });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to approve refill' });
    }
});

// PATCH /api/refills/:id/reject — Reject refill
router.patch('/:id/reject', authenticate, authorize('admin'), async (req, res) => {
    try {
        const result = await query(
            `UPDATE refills SET status = 'Rejected', processed_by = $1, processed_at = NOW()
             WHERE id = $2 AND status = 'Pending' RETURNING *`,
            [req.user.id, req.params.id]
        );

        if (result.rows.length === 0) {
            return res.status(400).json({ success: false, message: 'Refill not found or already processed' });
        }

        res.json({ success: true, message: 'Refill rejected', data: result.rows[0] });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to reject refill' });
    }
});

module.exports = router;

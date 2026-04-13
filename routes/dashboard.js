const express = require('express');
const router = express.Router();
const { query } = require('../config/database');
const { authenticate, authorize } = require('../middleware/auth');

// GET /api/dashboard/stats — Dashboard summary stats
router.get('/stats', authenticate, authorize('admin'), async (req, res) => {
    try {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const orderStats = await query(`
            SELECT
                COUNT(*) as total_orders,
                COUNT(CASE WHEN status IN ('pending', 'accepted', 'preparing', 'on_the_way') THEN 1 END) as active_orders,
                COUNT(CASE WHEN status = 'delivered' THEN 1 END) as completed_orders,
                COUNT(CASE WHEN created_at >= $1 THEN 1 END) as today_orders,
                COALESCE(SUM(CASE WHEN status = 'delivered' THEN total_amount ELSE 0 END), 0) as total_revenue,
                COALESCE(SUM(CASE WHEN status = 'delivered' AND created_at >= $1 THEN total_amount ELSE 0 END), 0) as today_revenue
            FROM orders
        `, [today]);

        const employeeStats = await query(`
            SELECT
                COUNT(*) as total_employees,
                COUNT(CASE WHEN is_online = true THEN 1 END) as online_employees,
                COUNT(CASE WHEN status = 'pending_verification' THEN 1 END) as pending_employees
            FROM employees
        `);

        const refillStats = await query(`
            SELECT
                COUNT(CASE WHEN status = 'Pending' THEN 1 END) as pending_refills
            FROM refills
        `);

        const menuStats = await query(`
            SELECT COUNT(*) as total_items FROM menu_items
        `);

        res.json({
            success: true,
            data: {
                orders: {
                    total: parseInt(orderStats.rows[0].total_orders),
                    active: parseInt(orderStats.rows[0].active_orders),
                    completed: parseInt(orderStats.rows[0].completed_orders),
                    today: parseInt(orderStats.rows[0].today_orders),
                },
                revenue: {
                    total: parseFloat(orderStats.rows[0].total_revenue),
                    today: parseFloat(orderStats.rows[0].today_revenue),
                },
                employees: {
                    total: parseInt(employeeStats.rows[0].total_employees),
                    online: parseInt(employeeStats.rows[0].online_employees),
                    pending: parseInt(employeeStats.rows[0].pending_employees),
                },
                refills: {
                    pending: parseInt(refillStats.rows[0].pending_refills),
                },
                menu: {
                    totalItems: parseInt(menuStats.rows[0].total_items),
                },
            },
        });
    } catch (error) {
        console.error('Dashboard stats error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch dashboard stats' });
    }
});

module.exports = router;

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

// GET /api/dashboard/items — Sales analytics for each menu item
router.get('/items', authenticate, authorize('admin'), async (req, res) => {
    try {
        const result = await query(`
            SELECT 
                mi.id, 
                mi.name, 
                mi.category,
                mi.image_url,
                mi.price as current_price,
                COALESCE(SUM(oi.quantity), 0) as total_sold,
                COALESCE(SUM(oi.quantity * oi.price), 0) as total_revenue,
                COUNT(DISTINCT o.id) as order_count
            FROM menu_items mi
            LEFT JOIN order_items oi ON mi.id = oi.menu_item_id
            LEFT JOIN orders o ON oi.order_id = o.id AND o.status = 'delivered'
            GROUP BY mi.id, mi.name, mi.category, mi.image_url, mi.price
            ORDER BY total_sold DESC
        `);

        res.json({
            success: true,
            data: result.rows.map(row => ({
                id: row.id,
                name: row.name,
                category: row.category,
                imageUrl: row.image_url,
                currentPrice: parseFloat(row.current_price),
                totalSold: parseInt(row.total_sold),
                totalRevenue: parseFloat(row.total_revenue),
                orderCount: parseInt(row.order_count)
            }))
        });
    } catch (error) {
        console.error('Item analytics error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch item analytics' });
    }
});

module.exports = router;

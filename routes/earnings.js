const express = require('express');
const router = express.Router();
const { query } = require('../config/database');
const { authenticate, authorize } = require('../middleware/auth');

// ═══════════════════════════════════════════════
// EMPLOYEE EARNINGS ROUTES
// ═══════════════════════════════════════════════

// GET /api/earnings/employee — Get employee earnings by period
router.get('/employee', authenticate, authorize('employee'), async (req, res) => {
    try {
        const { period } = req.query; // today, week, month
        let dateFilter = new Date();

        switch (period) {
            case 'week':
                dateFilter.setDate(dateFilter.getDate() - 7);
                break;
            case 'month':
                dateFilter.setMonth(dateFilter.getMonth() - 1);
                break;
            default: // today
                dateFilter.setHours(0, 0, 0, 0);
        }

        const result = await query(`
            SELECT
                COUNT(CASE WHEN t.type = 'delivery' THEN 1 END) as orders,
                COALESCE(SUM(CASE WHEN t.type = 'delivery' THEN t.amount ELSE 0 END), 0) as earnings,
                COALESCE(SUM(CASE WHEN t.type = 'credit_sales' THEN t.amount ELSE 0 END), 0) as credits
            FROM transactions t
            WHERE t.employee_id = $1 AND t.created_at >= $2
        `, [req.user.id, dateFilter]);

        res.json({
            success: true,
            data: {
                orders: parseInt(result.rows[0].orders),
                earnings: parseFloat(result.rows[0].earnings),
                credits: parseFloat(result.rows[0].credits),
            },
        });
    } catch (error) {
        console.error('Get earnings error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch earnings' });
    }
});

// GET /api/earnings/employee/transactions — Recent transactions
router.get('/employee/transactions', authenticate, authorize('employee'), async (req, res) => {
    try {
        const { limit } = req.query;

        const result = await query(`
            SELECT t.*, o.order_number
            FROM transactions t
            LEFT JOIN orders o ON t.order_id = o.id
            WHERE t.employee_id = $1
            ORDER BY t.created_at DESC
            LIMIT $2
        `, [req.user.id, parseInt(limit) || 20]);

        res.json({
            success: true,
            data: result.rows.map(t => ({
                id: t.id,
                type: t.type,
                orderId: t.order_number,
                amount: parseFloat(t.amount),
                description: t.description,
                time: t.created_at,
            })),
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to fetch transactions' });
    }
});

// POST /api/earnings/employee/withdraw — Request withdrawal
router.post('/employee/withdraw', authenticate, authorize('employee'), async (req, res) => {
    try {
        const { amount } = req.body;

        if (!amount || amount <= 0) {
            return res.status(400).json({ success: false, message: 'Invalid amount' });
        }

        // Check balance
        const balanceResult = await query(`
            SELECT COALESCE(SUM(CASE WHEN type IN ('delivery', 'bonus', 'credit_sales') THEN amount ELSE 0 END), 0)
                 - COALESCE(SUM(CASE WHEN type = 'payout' THEN amount ELSE 0 END), 0) as balance
            FROM transactions WHERE employee_id = $1
        `, [req.user.id]);

        const balance = parseFloat(balanceResult.rows[0].balance);
        if (amount > balance) {
            return res.status(400).json({ success: false, message: `Insufficient balance. Available: ₹${balance}` });
        }

        await query(
            `INSERT INTO transactions (employee_id, type, amount, description, status)
             VALUES ($1, 'payout', $2, 'Earnings withdrawal', 'Pending')`,
            [req.user.id, amount]
        );

        res.json({ success: true, message: `Withdrawal of ₹${amount} requested` });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to process withdrawal' });
    }
});

// ═══════════════════════════════════════════════
// ADMIN FINANCIAL ROUTES
// ═══════════════════════════════════════════════

// GET /api/earnings/admin — Total earnings stats
router.get('/admin', authenticate, authorize('admin'), async (req, res) => {
    try {
        const { range } = req.query;
        let dateFilter = new Date();

        switch (range) {
            case 'week':
                dateFilter.setDate(dateFilter.getDate() - 7);
                break;
            case 'month':
                dateFilter.setMonth(dateFilter.getMonth() - 1);
                break;
            default:
                dateFilter.setHours(0, 0, 0, 0);
        }

        const stats = await query(`
            SELECT
                COALESCE(SUM(CASE WHEN o.status = 'delivered' THEN o.total_amount ELSE 0 END), 0) as total_revenue,
                COUNT(CASE WHEN o.status = 'delivered' THEN 1 END) as total_orders,
                COUNT(DISTINCT o.employee_id) as active_employees,
                COALESCE(AVG(CASE WHEN o.status = 'delivered' THEN o.total_amount END), 0) as avg_order_value
            FROM orders o
            WHERE o.created_at >= $1
        `, [dateFilter]);

        const pendingPayouts = await query(`
            SELECT COALESCE(SUM(amount), 0) as pending
            FROM transactions
            WHERE type = 'payout' AND status = 'Pending'
        `);

        res.json({
            success: true,
            data: {
                totalRevenue: parseFloat(stats.rows[0].total_revenue),
                totalOrders: parseInt(stats.rows[0].total_orders),
                activeEmployees: parseInt(stats.rows[0].active_employees),
                avgOrderValue: Math.round(parseFloat(stats.rows[0].avg_order_value) * 100) / 100,
                pendingPayouts: parseFloat(pendingPayouts.rows[0].pending),
            },
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to fetch earnings' });
    }
});

// GET /api/earnings/admin/chart — Revenue trend (last 7 days)
router.get('/admin/chart', authenticate, authorize('admin'), async (req, res) => {
    try {
        const result = await query(`
            SELECT
                DATE(created_at) as date,
                COALESCE(SUM(CASE WHEN status = 'delivered' THEN total_amount ELSE 0 END), 0) as revenue,
                COUNT(CASE WHEN status = 'delivered' THEN 1 END) as orders
            FROM orders
            WHERE created_at >= NOW() - INTERVAL '7 days'
            GROUP BY DATE(created_at)
            ORDER BY date ASC
        `);

        const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        res.json({
            success: true,
            data: result.rows.map(r => ({
                day: days[new Date(r.date).getDay()],
                date: r.date,
                revenue: parseFloat(r.revenue),
                orders: parseInt(r.orders),
            })),
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to fetch chart data' });
    }
});

// GET /api/earnings/admin/categories — Sales by category
router.get('/admin/categories', authenticate, authorize('admin'), async (req, res) => {
    try {
        const result = await query(`
            SELECT
                mi.category,
                COUNT(oi.id) as item_count,
                COALESCE(SUM(oi.quantity * oi.price), 0) as total_sales
            FROM order_items oi
            JOIN orders o ON oi.order_id = o.id
            LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id
            WHERE o.status = 'delivered'
            GROUP BY mi.category
            ORDER BY total_sales DESC
        `);

        res.json({
            success: true,
            data: result.rows.map(r => ({
                category: r.category || 'Unknown',
                itemCount: parseInt(r.item_count),
                totalSales: parseFloat(r.total_sales),
            })),
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to fetch category data' });
    }
});

// GET /api/earnings/admin/employees — Employee contribution
router.get('/admin/employees', authenticate, authorize('admin'), async (req, res) => {
    try {
        const result = await query(`
            SELECT
                e.id, e.emp_id, e.name, e.profile_photo,
                COUNT(o.id) as orders_delivered,
                COALESCE(SUM(o.total_amount), 0) as revenue_generated,
                COALESCE(SUM(t.amount), 0) as earnings_paid
            FROM employees e
            LEFT JOIN orders o ON o.employee_id = e.id AND o.status = 'delivered'
            LEFT JOIN transactions t ON t.employee_id = e.id AND t.type = 'delivery'
            GROUP BY e.id, e.emp_id, e.name, e.profile_photo
            ORDER BY revenue_generated DESC
            LIMIT 10
        `);

        res.json({
            success: true,
            data: result.rows.map(r => ({
                id: r.id,
                empId: r.emp_id,
                name: r.name,
                profilePhoto: r.profile_photo,
                ordersDelivered: parseInt(r.orders_delivered),
                revenueGenerated: parseFloat(r.revenue_generated),
                earningsPaid: parseFloat(r.earnings_paid),
            })),
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to fetch employee data' });
    }
});

// GET /api/earnings/admin/transactions — Financial transaction history
router.get('/admin/transactions', authenticate, authorize('admin'), async (req, res) => {
    try {
        const result = await query(`
            SELECT t.*, e.name as employee_name, e.emp_id, o.order_number
            FROM transactions t
            LEFT JOIN employees e ON t.employee_id = e.id
            LEFT JOIN orders o ON t.order_id = o.id
            ORDER BY t.created_at DESC
            LIMIT 50
        `);

        res.json({
            success: true,
            data: result.rows.map(t => ({
                id: t.id,
                type: t.type,
                amount: parseFloat(t.amount),
                description: t.description,
                status: t.status,
                employeeName: t.employee_name,
                empId: t.emp_id,
                orderNumber: t.order_number,
                createdAt: t.created_at,
            })),
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to fetch transactions' });
    }
});

// POST /api/earnings/admin/payouts/process — Process payouts
router.post('/admin/payouts/process', authenticate, authorize('admin'), async (req, res) => {
    try {
        const result = await query(`
            UPDATE transactions SET status = 'Completed'
            WHERE type = 'payout' AND status = 'Pending'
            RETURNING id
        `);

        res.json({
            success: true,
            message: `${result.rowCount} payouts processed`,
            count: result.rowCount,
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to process payouts' });
    }
});

module.exports = router;

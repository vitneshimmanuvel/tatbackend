const express = require('express');
const router = express.Router();
const { query } = require('../config/database');
const { authenticate, authorize } = require('../middleware/auth');
const { generateOrderNumber, getPagination } = require('../utils/helpers');
const { emitNewOrder, emitOrderToNearbyEmployees, emitOrderTaken, emitOrderStatusUpdate } = require('../socket');

// ═══════════════════════════════════════════════
// CUSTOMER ORDER ROUTES
// ═══════════════════════════════════════════════

// POST /api/orders — Place a new order (customer)
router.post('/', authenticate, authorize('customer'), async (req, res) => {
    try {
        const { items, deliveryAddress, deliveryLatitude, deliveryLongitude, vehicleId, paymentType } = req.body;

        if (!items || items.length === 0) {
            return res.status(400).json({ success: false, message: 'Order must have at least one item' });
        }

        const orderNumber = generateOrderNumber();
        const customer = await query('SELECT id, name, phone FROM customers WHERE id = $1', [req.user.id]);
        const cust = customer.rows[0];

        if (!cust) {
            return res.status(404).json({ success: false, message: 'Customer account not found. Please log in again.' });
        }

        // Calculate total
        let totalAmount = 0;
        for (const item of items) {
            totalAmount += item.price * item.quantity;
        }

        // Create order
        const orderResult = await query(`
            INSERT INTO orders (order_number, customer_id, customer_name, customer_phone,
                delivery_address, delivery_latitude, delivery_longitude, vehicle_id,
                total_amount, payment_type, status)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pending')
            RETURNING *
        `, [orderNumber, cust.id, cust.name, cust.phone,
            deliveryAddress, deliveryLatitude || null, deliveryLongitude || null,
            vehicleId || null, totalAmount, paymentType || 'Cash']);

        const order = orderResult.rows[0];

        // Insert order items
        for (const item of items) {
            await query(`
                INSERT INTO order_items (order_id, menu_item_id, name, quantity, price)
                VALUES ($1, $2, $3, $4, $5)
            `, [order.id, item.id || null, item.name, item.quantity, item.price]);
        }

        // 🔔 Real-time: Notify admins about new order
        emitNewOrder(order);

        // 🔔 Real-time: Notify nearby employees
        emitOrderToNearbyEmployees(order);

        res.status(201).json({
            success: true,
            message: 'Order placed successfully',
            data: {
                id: order.id,
                orderNumber: order.order_number,
                status: order.status,
                totalAmount: parseFloat(order.total_amount),
                createdAt: order.created_at,
            },
        });
    } catch (error) {
        console.error('Create order error:', error);
        res.status(500).json({ success: false, message: 'Failed to place order' });
    }
});

// GET /api/orders/my — Get customer's orders
router.get('/my', authenticate, authorize('customer'), async (req, res) => {
    try {
        const { status } = req.query;
        let sql = `
            SELECT o.*, 
                (SELECT json_agg(json_build_object('id', oi.id, 'name', oi.name, 'quantity', oi.quantity, 'price', oi.price))
                 FROM order_items oi WHERE oi.order_id = o.id) as items
            FROM orders o
            WHERE o.customer_id = $1
        `;
        const params = [req.user.id];

        if (status) {
            if (status === 'active') {
                sql += ` AND o.status IN ('pending', 'accepted', 'preparing', 'on_the_way')`;
            } else if (status === 'past') {
                sql += ` AND o.status IN ('delivered', 'cancelled', 'rejected')`;
            } else {
                params.push(status);
                sql += ` AND o.status = $${params.length}`;
            }
        }

        sql += ' ORDER BY o.created_at DESC';

        const result = await query(sql, params);

        res.json({
            success: true,
            data: result.rows.map(o => ({
                id: o.id,
                orderNumber: o.order_number,
                status: o.status,
                totalAmount: parseFloat(o.total_amount),
                paymentType: o.payment_type,
                deliveryAddress: o.delivery_address,
                items: o.items || [],
                createdAt: o.created_at,
                estimatedDelivery: o.estimated_delivery,
                deliveredAt: o.delivered_at,
            })),
        });
    } catch (error) {
        console.error('Get my orders error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch orders' });
    }
});

// GET /api/orders/active — Active orders for employee
router.get('/active', authenticate, authorize('employee'), async (req, res) => {
    try {
        const result = await query(`
            SELECT o.*,
                (SELECT json_agg(json_build_object('id', oi.id, 'name', oi.name, 'quantity', oi.quantity, 'price', oi.price))
                 FROM order_items oi WHERE oi.order_id = o.id) as items
            FROM orders o
            WHERE o.status IN ('pending', 'accepted', 'preparing', 'on_the_way')
              AND (o.employee_id = $1 OR o.employee_id IS NULL)
            ORDER BY 
                CASE WHEN o.employee_id = $1 THEN 0 ELSE 1 END,
                o.created_at DESC
        `, [req.user.id]);

        res.json({
            success: true,
            data: result.rows.map(o => ({
                id: o.id,
                orderNumber: o.order_number,
                customerName: o.customer_name,
                customerPhone: o.customer_phone,
                customerLocation: {
                    address: o.delivery_address,
                    latitude: o.delivery_latitude ? parseFloat(o.delivery_latitude) : null,
                    longitude: o.delivery_longitude ? parseFloat(o.delivery_longitude) : null,
                },
                items: o.items || [],
                totalAmount: parseFloat(o.total_amount),
                paymentType: o.payment_type,
                status: o.status,
                distance: o.distance ? parseFloat(o.distance) : 2.5,
                estimatedTime: o.estimated_time || 15,
                createdAt: o.created_at,
            })),
        });
    } catch (error) {
        console.error('Get active orders error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch active orders' });
    }
});

// GET /api/orders/history — Completed orders for employee
router.get('/history', authenticate, authorize('employee'), async (req, res) => {
    try {
        const { page, limit, offset } = getPagination(req.query);

        const result = await query(`
            SELECT o.*,
                (SELECT json_agg(json_build_object('id', oi.id, 'name', oi.name, 'quantity', oi.quantity, 'price', oi.price))
                 FROM order_items oi WHERE oi.order_id = o.id) as items
            FROM orders o
            WHERE o.employee_id = $1 AND o.status IN ('delivered', 'rejected', 'cancelled')
            ORDER BY o.created_at DESC
            LIMIT $2 OFFSET $3
        `, [req.user.id, limit, offset]);

        const countResult = await query(
            `SELECT COUNT(*) FROM orders WHERE employee_id = $1 AND status IN ('delivered', 'rejected', 'cancelled')`,
            [req.user.id]
        );

        res.json({
            success: true,
            data: result.rows.map(o => ({
                id: o.id,
                orderNumber: o.order_number,
                customerName: o.customer_name,
                items: o.items || [],
                totalAmount: parseFloat(o.total_amount),
                status: o.status,
                distance: o.distance ? parseFloat(o.distance) : null,
                createdAt: o.created_at,
                deliveredAt: o.delivered_at,
            })),
            pagination: {
                page,
                limit,
                total: parseInt(countResult.rows[0].count),
            },
        });
    } catch (error) {
        console.error('Get order history error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch order history' });
    }
});

// GET /api/orders/:id — Get single order detail
router.get('/:id', authenticate, async (req, res) => {
    try {
        const result = await query(`
            SELECT o.*,
                e.name as employee_name, e.mobile as employee_phone, e.latitude as emp_lat, e.longitude as emp_lng,
                (SELECT json_agg(json_build_object('id', oi.id, 'name', oi.name, 'quantity', oi.quantity, 'price', oi.price))
                 FROM order_items oi WHERE oi.order_id = o.id) as items
            FROM orders o
            LEFT JOIN employees e ON o.employee_id = e.id
            WHERE o.id = $1
        `, [req.params.id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Order not found' });
        }

        const o = result.rows[0];
        res.json({
            success: true,
            data: {
                id: o.id,
                orderNumber: o.order_number,
                customerName: o.customer_name,
                customerPhone: o.customer_phone,
                customerLocation: {
                    address: o.delivery_address,
                    latitude: o.delivery_latitude ? parseFloat(o.delivery_latitude) : null,
                    longitude: o.delivery_longitude ? parseFloat(o.delivery_longitude) : null,
                },
                employee: o.employee_name ? {
                    name: o.employee_name,
                    phone: o.employee_phone,
                    latitude: o.emp_lat ? parseFloat(o.emp_lat) : null,
                    longitude: o.emp_lng ? parseFloat(o.emp_lng) : null,
                } : null,
                items: o.items || [],
                totalAmount: parseFloat(o.total_amount),
                paymentType: o.payment_type,
                status: o.status,
                distance: o.distance ? parseFloat(o.distance) : null,
                estimatedTime: o.estimated_time,
                rejectReason: o.reject_reason,
                createdAt: o.created_at,
                acceptedAt: o.accepted_at,
                preparingAt: o.preparing_at,
                onTheWayAt: o.on_the_way_at,
                deliveredAt: o.delivered_at,
            },
        });
    } catch (error) {
        console.error('Get order error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch order' });
    }
});

// POST /api/orders/:id/accept — Employee accepts order (race-condition safe)
router.post('/:id/accept', authenticate, authorize('employee'), async (req, res) => {
    try {
        // Atomic: only succeeds if order is still pending AND not yet assigned
        const result = await query(
            `UPDATE orders SET employee_id = $1, status = 'accepted', accepted_at = NOW(), updated_at = NOW()
             WHERE id = $2 AND status = 'pending' AND employee_id IS NULL
             RETURNING *`,
            [req.user.id, req.params.id]
        );

        if (result.rows.length === 0) {
            // Check why it failed — was it already taken?
            const check = await query('SELECT status, employee_id FROM orders WHERE id = $1', [req.params.id]);
            if (check.rows.length === 0) {
                return res.status(404).json({ success: false, message: 'Order not found' });
            }
            if (check.rows[0].employee_id) {
                return res.status(409).json({ success: false, message: 'Order already accepted by another employee' });
            }
            return res.status(400).json({ success: false, message: 'Order is no longer available' });
        }

        // Update employee stats
        await query(
            'UPDATE employees SET total_orders = total_orders + 1, updated_at = NOW() WHERE id = $1',
            [req.user.id]
        );

        // 🔔 Real-time: Tell ALL employees this order is taken
        const empResult = await query('SELECT name FROM employees WHERE id = $1', [req.user.id]);
        const employeeName = empResult.rows[0]?.name || 'An employee';
        emitOrderTaken(result.rows[0], employeeName);

        res.json({ success: true, message: 'Order accepted', data: result.rows[0] });
    } catch (error) {
        console.error('Accept order error:', error);
        res.status(500).json({ success: false, message: 'Failed to accept order' });
    }
});

// POST /api/orders/:id/reject — Employee rejects order
router.post('/:id/reject', authenticate, authorize('employee'), async (req, res) => {
    try {
        const { reason } = req.body;

        const result = await query(
            `UPDATE orders SET status = 'rejected', reject_reason = $1, updated_at = NOW()
             WHERE id = $2 AND status IN ('pending', 'accepted')
             RETURNING *`,
            [reason || 'No reason provided', req.params.id]
        );

        if (result.rows.length === 0) {
            return res.status(400).json({ success: false, message: 'Order cannot be rejected' });
        }

        res.json({ success: true, message: 'Order rejected', data: result.rows[0] });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to reject order' });
    }
});

// PATCH /api/orders/:id/status — Update order status
router.patch('/:id/status', authenticate, async (req, res) => {
    try {
        const { status } = req.body;
        const validStatuses = ['pending', 'accepted', 'preparing', 'on_the_way', 'delivered', 'cancelled'];

        if (!validStatuses.includes(status)) {
            return res.status(400).json({ success: false, message: 'Invalid status' });
        }

        // Set the correct timestamp field
        let timestampField = '';
        switch (status) {
            case 'accepted': timestampField = ', accepted_at = NOW()'; break;
            case 'preparing': timestampField = ', preparing_at = NOW()'; break;
            case 'on_the_way': timestampField = ', on_the_way_at = NOW()'; break;
            case 'delivered': timestampField = ', delivered_at = NOW()'; break;
        }

        const result = await query(
            `UPDATE orders SET status = $1, updated_at = NOW() ${timestampField} WHERE id = $2 RETURNING *`,
            [status, req.params.id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Order not found' });
        }

        // If delivered, create a transaction record + update employee stats
        if (status === 'delivered') {
            const order = result.rows[0];
            const earnings = Math.round(parseFloat(order.total_amount) * 0.15 * 100) / 100; // 15% commission

            if (order.employee_id) {
                await query(
                    `INSERT INTO transactions (employee_id, order_id, type, amount, description)
                     VALUES ($1, $2, 'delivery', $3, $4)`,
                    [order.employee_id, order.id, earnings, `Delivery earnings for order #${order.order_number}`]
                );

                await query(
                    `UPDATE employees SET total_orders = total_orders + 1, total_earnings = total_earnings + $1 WHERE id = $2`,
                    [earnings, order.employee_id]
                );
            }
        }

        // 🔔 Real-time: Notify customer and admin about status change
        emitOrderStatusUpdate(result.rows[0]);

        res.json({ success: true, message: `Order ${status}`, data: result.rows[0] });
    } catch (error) {
        console.error('Update order status error:', error);
        res.status(500).json({ success: false, message: 'Failed to update order status' });
    }
});

// ═══════════════════════════════════════════════
// ADMIN ORDER ROUTES
// ═══════════════════════════════════════════════

// GET /api/orders/admin/all — List all orders for admin
router.get('/admin/all', authenticate, authorize('admin'), async (req, res) => {
    try {
        const { status, search } = req.query;
        const { page, limit, offset } = getPagination(req.query);

        let sql = `
            SELECT o.*,
                e.name as employee_name,
                (SELECT json_agg(json_build_object('id', oi.id, 'name', oi.name, 'quantity', oi.quantity, 'price', oi.price))
                 FROM order_items oi WHERE oi.order_id = o.id) as items
            FROM orders o
            LEFT JOIN employees e ON o.employee_id = e.id
            WHERE 1=1
        `;
        const params = [];

        if (status && status !== 'all') {
            params.push(status);
            sql += ` AND o.status = $${params.length}`;
        }
        if (search) {
            params.push(`%${search}%`);
            sql += ` AND (o.order_number ILIKE $${params.length} OR o.customer_name ILIKE $${params.length})`;
        }

        const countSql = sql.replace(/SELECT .* FROM/, 'SELECT COUNT(*) FROM');
        const countResult = await query(countSql, params);

        sql += ` ORDER BY o.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
        params.push(limit, offset);

        const result = await query(sql, params);

        res.json({
            success: true,
            data: result.rows.map(o => ({
                id: o.id,
                orderNumber: o.order_number,
                customerName: o.customer_name,
                customerPhone: o.customer_phone,
                employeeName: o.employee_name,
                items: o.items || [],
                totalAmount: parseFloat(o.total_amount),
                paymentType: o.payment_type,
                status: o.status,
                createdAt: o.created_at,
                deliveredAt: o.delivered_at,
            })),
            pagination: {
                page,
                limit,
                total: parseInt(countResult.rows[0].count),
            },
        });
    } catch (error) {
        console.error('Admin get orders error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch orders' });
    }
});

// GET /api/orders/admin/stats — Order summary stats
router.get('/admin/stats', authenticate, authorize('admin'), async (req, res) => {
    try {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const stats = await query(`
            SELECT
                COUNT(*) as total_orders,
                COUNT(CASE WHEN status IN ('pending', 'accepted', 'preparing', 'on_the_way') THEN 1 END) as active_orders,
                COUNT(CASE WHEN status = 'delivered' THEN 1 END) as completed_orders,
                COALESCE(SUM(CASE WHEN status = 'delivered' THEN total_amount ELSE 0 END), 0) as total_revenue,
                COUNT(CASE WHEN created_at >= $1 THEN 1 END) as today_orders,
                COALESCE(SUM(CASE WHEN created_at >= $1 AND status = 'delivered' THEN total_amount ELSE 0 END), 0) as today_revenue
            FROM orders
        `, [today]);

        res.json({ success: true, ...stats.rows[0] });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to fetch stats' });
    }
});

// GET /api/orders/admin/recent — Recent orders for dashboard
router.get('/admin/recent', authenticate, authorize('admin'), async (req, res) => {
    try {
        const result = await query(`
            SELECT o.id, o.order_number, o.customer_name, o.total_amount, o.status, o.created_at,
                e.name as employee_name,
                (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) as item_count
            FROM orders o
            LEFT JOIN employees e ON o.employee_id = e.id
            ORDER BY o.created_at DESC
            LIMIT 10
        `);

        res.json({
            success: true,
            data: result.rows.map(o => ({
                id: o.id,
                orderNumber: o.order_number,
                customerName: o.customer_name,
                totalAmount: parseFloat(o.total_amount),
                status: o.status,
                employeeName: o.employee_name,
                itemCount: parseInt(o.item_count),
                createdAt: o.created_at,
            })),
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to fetch recent orders' });
    }
});

module.exports = router;

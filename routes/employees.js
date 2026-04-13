const express = require('express');
const router = express.Router();
const { query } = require('../config/database');
const { authenticate, authorize } = require('../middleware/auth');
const { uploadDocument, uploadProfile } = require('../config/cloudinary');
const { getPagination } = require('../utils/helpers');

// ═══════════════════════════════════════════════
// EMPLOYEE SELF-SERVICE ROUTES
// ═══════════════════════════════════════════════

// GET /api/employees/profile — Get logged-in employee profile
router.get('/profile', authenticate, authorize('employee'), async (req, res) => {
    try {
        const empResult = await query(`
            SELECT e.*, 
                (SELECT json_agg(json_build_object(
                    'id', d.id, 'type', d.document_type, 
                    'url', d.document_url, 'status', d.verification_status
                )) FROM employee_documents d WHERE d.employee_id = e.id) as documents
            FROM employees e WHERE e.id = $1
        `, [req.user.id]);

        if (empResult.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Employee not found' });
        }

        const e = empResult.rows[0];
        res.json({
            success: true,
            data: {
                id: e.id,
                empId: e.emp_id,
                name: e.name,
                mobile: e.mobile,
                email: e.email,
                address: e.address,
                profilePhoto: e.profile_photo,
                instagram: e.instagram,
                facebook: e.facebook,
                familyRelation: e.family_relation,
                status: e.status,
                isOnline: e.is_online,
                rating: parseFloat(e.rating) || 0,
                totalOrders: e.total_orders,
                totalEarnings: parseFloat(e.total_earnings) || 0,
                documents: e.documents || [],
                createdAt: e.created_at,
            },
        });
    } catch (error) {
        console.error('Get profile error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch profile' });
    }
});

// PUT /api/employees/profile — Update employee profile
router.put('/profile', authenticate, authorize('employee'), uploadProfile.single('profilePhoto'), async (req, res) => {
    try {
        const { name, email, address, instagram, facebook } = req.body;
        const profilePhoto = req.file ? req.file.path : undefined;

        let sql = 'UPDATE employees SET updated_at = NOW()';
        const params = [];
        let i = 0;

        if (name) { i++; sql += `, name = $${i}`; params.push(name); }
        if (email) { i++; sql += `, email = $${i}`; params.push(email); }
        if (address) { i++; sql += `, address = $${i}`; params.push(address); }
        if (instagram !== undefined) { i++; sql += `, instagram = $${i}`; params.push(instagram); }
        if (facebook !== undefined) { i++; sql += `, facebook = $${i}`; params.push(facebook); }
        if (profilePhoto) { i++; sql += `, profile_photo = $${i}`; params.push(profilePhoto); }

        i++;
        sql += ` WHERE id = $${i} RETURNING *`;
        params.push(req.user.id);

        const result = await query(sql, params);
        res.json({ success: true, message: 'Profile updated', data: result.rows[0] });
    } catch (error) {
        console.error('Update profile error:', error);
        res.status(500).json({ success: false, message: 'Failed to update profile' });
    }
});

// PATCH /api/employees/status — Update online/offline status
router.patch('/status', authenticate, authorize('employee'), async (req, res) => {
    try {
        const { status } = req.body; // 'online' or 'offline'
        const isOnline = status === 'online';

        const result = await query(
            `UPDATE employees SET is_online = $1, shift_start = $2, updated_at = NOW() WHERE id = $3 RETURNING is_online, shift_start`,
            [isOnline, isOnline ? new Date() : null, req.user.id]
        );

        res.json({
            success: true,
            message: `You are now ${status}`,
            data: {
                isOnline: result.rows[0].is_online,
                shiftStartTime: result.rows[0].shift_start,
            },
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to update status' });
    }
});

// GET /api/employees/shift — Get current shift info (duration, etc.)
router.get('/shift', authenticate, authorize('employee'), async (req, res) => {
    try {
        const result = await query(
            'SELECT is_online, shift_start FROM employees WHERE id = $1',
            [req.user.id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Employee not found' });
        }

        const emp = result.rows[0];
        let durationMinutes = 0;

        if (emp.is_online && emp.shift_start) {
            durationMinutes = Math.floor((Date.now() - new Date(emp.shift_start).getTime()) / 60000);
        }

        res.json({
            success: true,
            data: {
                isOnline: emp.is_online,
                shiftStart: emp.shift_start,
                durationMinutes,
                durationFormatted: `${Math.floor(durationMinutes / 60)}h ${durationMinutes % 60}m`,
            },
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to get shift info' });
    }
});

// POST /api/employees/return-hq — Mark employee as returning to headquarters
router.post('/return-hq', authenticate, authorize('employee'), async (req, res) => {
    try {
        // Set offline + record the shift end
        const result = await query(
            `UPDATE employees 
             SET is_online = false, updated_at = NOW()
             WHERE id = $1
             RETURNING shift_start`,
            [req.user.id]
        );

        const shiftStart = result.rows[0]?.shift_start;
        let shiftDurationMinutes = 0;
        if (shiftStart) {
            shiftDurationMinutes = Math.floor((Date.now() - new Date(shiftStart).getTime()) / 60000);
        }

        res.json({
            success: true,
            message: 'Returning to headquarters. Good work!',
            data: {
                shiftDurationMinutes,
                shiftDurationFormatted: `${Math.floor(shiftDurationMinutes / 60)}h ${shiftDurationMinutes % 60}m`,
            },
        });
    } catch (error) {
        console.error('Return HQ error:', error);
        res.status(500).json({ success: false, message: 'Failed to process return' });
    }
});

// POST /api/employees/location — Update real-time GPS location
router.post('/location', authenticate, authorize('employee'), async (req, res) => {
    try {
        const { latitude, longitude } = req.body;

        await query(
            'UPDATE employees SET latitude = $1, longitude = $2, updated_at = NOW() WHERE id = $3',
            [latitude, longitude, req.user.id]
        );

        // Also update associated vehicle
        await query(
            'UPDATE vehicles SET latitude = $1, longitude = $2, updated_at = NOW() WHERE employee_id = $3',
            [latitude, longitude, req.user.id]
        );

        res.json({ success: true, message: 'Location updated' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to update location' });
    }
});

// GET /api/employees/stats — Employee performance stats
router.get('/stats', authenticate, authorize('employee'), async (req, res) => {
    try {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const weekAgo = new Date();
        weekAgo.setDate(weekAgo.getDate() - 7);

        const monthAgo = new Date();
        monthAgo.setMonth(monthAgo.getMonth() - 1);

        const stats = await query(`
            SELECT
                (SELECT COUNT(*) FROM orders WHERE employee_id = $1 AND status = 'delivered' AND delivered_at >= $2) as today_orders,
                (SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE employee_id = $1 AND type = 'delivery' AND created_at >= $2) as today_earnings,
                (SELECT COUNT(*) FROM orders WHERE employee_id = $1 AND status = 'delivered' AND delivered_at >= $3) as weekly_orders,
                (SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE employee_id = $1 AND type = 'delivery' AND created_at >= $3) as weekly_earnings,
                (SELECT COUNT(*) FROM orders WHERE employee_id = $1 AND status = 'delivered' AND delivered_at >= $4) as monthly_orders,
                (SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE employee_id = $1 AND type = 'delivery' AND created_at >= $4) as monthly_earnings
        `, [req.user.id, today, weekAgo, monthAgo]);

        const empResult = await query('SELECT rating, total_orders FROM employees WHERE id = $1', [req.user.id]);

        res.json({
            success: true,
            stats: {
                todayOrders: parseInt(stats.rows[0].today_orders),
                todayEarnings: parseFloat(stats.rows[0].today_earnings),
                weeklyOrders: parseInt(stats.rows[0].weekly_orders),
                weeklyEarnings: parseFloat(stats.rows[0].weekly_earnings),
                monthlyOrders: parseInt(stats.rows[0].monthly_orders),
                monthlyEarnings: parseFloat(stats.rows[0].monthly_earnings),
                rating: parseFloat(empResult.rows[0]?.rating) || 4.8,
                totalDeliveries: empResult.rows[0]?.total_orders || 0,
            },
        });
    } catch (error) {
        console.error('Get stats error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch stats' });
    }
});

// POST /api/employees/documents — Upload employee document
router.post('/documents', authenticate, authorize('employee'), uploadDocument.single('document'), async (req, res) => {
    try {
        const { documentType } = req.body;

        if (!req.file) {
            return res.status(400).json({ success: false, message: 'No file uploaded' });
        }

        const validTypes = ['profile_photo', 'aadhar', 'pan_card', 'driving_license', 'bike_insurance', 'family_aadhar'];
        if (!validTypes.includes(documentType)) {
            return res.status(400).json({ success: false, message: 'Invalid document type' });
        }

        // Upsert: replace if same type exists
        await query('DELETE FROM employee_documents WHERE employee_id = $1 AND document_type = $2', [req.user.id, documentType]);

        const result = await query(`
            INSERT INTO employee_documents (employee_id, document_type, document_url, cloudinary_id)
            VALUES ($1, $2, $3, $4)
            RETURNING *
        `, [req.user.id, documentType, req.file.path, req.file.filename]);

        res.status(201).json({
            success: true,
            message: 'Document uploaded successfully',
            data: {
                id: result.rows[0].id,
                type: result.rows[0].document_type,
                url: result.rows[0].document_url,
                status: result.rows[0].verification_status,
            },
        });
    } catch (error) {
        console.error('Upload document error:', error);
        res.status(500).json({ success: false, message: 'Failed to upload document' });
    }
});

// ═══════════════════════════════════════════════
// ADMIN EMPLOYEE MANAGEMENT ROUTES
// ═══════════════════════════════════════════════

// GET /api/employees/admin/all — List all employees
router.get('/admin/all', authenticate, authorize('admin'), async (req, res) => {
    try {
        const { status, search } = req.query;
        const { page, limit, offset } = getPagination(req.query);

        const params = [];
        let whereClauses = '';

        if (status && status !== 'all') {
            params.push(status);
            whereClauses += ` AND e.status = $${params.length}`;
        }
        if (search) {
            params.push(`%${search}%`);
            whereClauses += ` AND (e.name ILIKE $${params.length} OR e.emp_id ILIKE $${params.length} OR e.mobile ILIKE $${params.length} OR e.email ILIKE $${params.length})`;
        }

        // Count query — simple, no joins
        const countResult = await query(
            `SELECT COUNT(*) FROM employees e WHERE 1=1${whereClauses}`,
            params
        );

        // Data query — with joins
        let sql = `
            SELECT e.*,
                v.name as vehicle_name, v.vehicle_number, v.type as vehicle_type,
                (SELECT json_agg(json_build_object(
                    'id', d.id, 'type', d.document_type, 
                    'url', d.document_url, 'status', d.verification_status
                )) FROM employee_documents d WHERE d.employee_id = e.id) as documents
            FROM employees e
            LEFT JOIN vehicles v ON v.employee_id = e.id
            WHERE 1=1${whereClauses}
            ORDER BY e.created_at DESC
            LIMIT $${params.length + 1} OFFSET $${params.length + 2}
        `;
        params.push(limit, offset);

        const result = await query(sql, params);

        res.json({
            success: true,
            data: result.rows.map(e => ({
                id: e.id,
                empId: e.emp_id,
                name: e.name,
                mobile: e.mobile,
                email: e.email,
                address: e.address,
                profilePhoto: e.profile_photo,
                status: e.status,
                isOnline: e.is_online,
                rating: parseFloat(e.rating) || 0,
                totalOrders: e.total_orders,
                totalEarnings: parseFloat(e.total_earnings) || 0,
                vehicleName: e.vehicle_name,
                vehicleNumber: e.vehicle_number,
                vehicleType: e.vehicle_type,
                documents: e.documents || [],
                familyRelation: e.family_relation,
                instagram: e.instagram,
                facebook: e.facebook,
                createdAt: e.created_at,
            })),
            pagination: {
                page,
                limit,
                total: parseInt(countResult.rows[0].count),
            },
        });
    } catch (error) {
        console.error('Admin get employees error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch employees' });
    }
});

// GET /api/employees/admin/:id — Get employee detail with real stats
router.get('/admin/:id', authenticate, authorize('admin'), async (req, res) => {
    try {
        const result = await query(`
            SELECT e.*,
                v.name as vehicle_name, v.vehicle_number, v.type as vehicle_type,
                (SELECT json_agg(json_build_object(
                    'id', d.id, 'type', d.document_type, 
                    'url', d.document_url, 'status', d.verification_status,
                    'createdAt', d.created_at
                )) FROM employee_documents d WHERE d.employee_id = e.id) as documents
            FROM employees e
            LEFT JOIN vehicles v ON v.employee_id = e.id
            WHERE e.id = $1
        `, [req.params.id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Employee not found' });
        }

        const e = result.rows[0];

        // Weekly orders — count orders per day of current week (Mon-Sun)
        let weeklyOrders = [0, 0, 0, 0, 0, 0, 0];
        try {
            const weekResult = await query(`
                SELECT EXTRACT(ISODOW FROM created_at)::int as dow, COUNT(*)::int as cnt
                FROM orders
                WHERE employee_id = $1
                  AND created_at >= date_trunc('week', NOW())
                  AND created_at < date_trunc('week', NOW()) + interval '7 days'
                GROUP BY dow
                ORDER BY dow
            `, [req.params.id]);
            for (const row of weekResult.rows) {
                weeklyOrders[row.dow - 1] = row.cnt; // ISODOW: 1=Mon, 7=Sun
            }
        } catch (_) {}

        // Earnings breakdown
        let earningsToday = 0, earningsWeek = 0, earningsMonth = 0, earningsAll = 0;
        try {
            const earningsResult = await query(`
                SELECT 
                    COALESCE(SUM(CASE WHEN created_at >= date_trunc('day', NOW()) THEN total_amount ELSE 0 END), 0)::numeric as today,
                    COALESCE(SUM(CASE WHEN created_at >= date_trunc('week', NOW()) THEN total_amount ELSE 0 END), 0)::numeric as week,
                    COALESCE(SUM(CASE WHEN created_at >= date_trunc('month', NOW()) THEN total_amount ELSE 0 END), 0)::numeric as month,
                    COALESCE(SUM(total_amount), 0)::numeric as all_time
                FROM orders
                WHERE employee_id = $1
                  AND status IN ('delivered', 'completed')
            `, [req.params.id]);
            if (earningsResult.rows.length > 0) {
                earningsToday = parseFloat(earningsResult.rows[0].today) || 0;
                earningsWeek = parseFloat(earningsResult.rows[0].week) || 0;
                earningsMonth = parseFloat(earningsResult.rows[0].month) || 0;
                earningsAll = parseFloat(earningsResult.rows[0].all_time) || 0;
            }
        } catch (_) {}

        // Total orders count (from orders table, real)
        let totalOrdersReal = e.total_orders || 0;
        try {
            const countRes = await query(`SELECT COUNT(*)::int as cnt FROM orders WHERE employee_id = $1`, [req.params.id]);
            totalOrdersReal = countRes.rows[0]?.cnt || 0;
        } catch (_) {}

        // Recent orders (Today)
        let recentOrders = [];
        try {
            const ordersResult = await query(`
                SELECT id, order_number, total_amount, status, created_at, delivered_at
                FROM orders
                WHERE employee_id = $1 AND created_at >= date_trunc('day', NOW())
                ORDER BY created_at DESC
                LIMIT 10
            `, [req.params.id]);
            recentOrders = ordersResult.rows.map(o => ({
                id: o.id,
                orderNumber: o.order_number,
                totalAmount: parseFloat(o.total_amount),
                status: o.status,
                createdAt: o.created_at,
                time: o.delivered_at || o.created_at
            }));
        } catch (_) {}

        // Recent refills
        let recentRefills = [];
        try {
            const refillsResult = await query(`
                SELECT id, cups_used, requested_cups, drum_quality, status, requested_at, processed_at
                FROM refills
                WHERE employee_id = $1
                ORDER BY requested_at DESC
                LIMIT 10
            `, [req.params.id]);
            recentRefills = refillsResult.rows.map(r => ({
                id: r.id,
                cupsUsed: r.cups_used,
                requestedCups: r.requested_cups,
                drumQuality: r.drum_quality,
                status: r.status,
                requestedAt: r.requested_at,
                processedAt: r.processed_at
            }));
        } catch (_) {}

        res.json({
            success: true,
            data: {
                id: e.id,
                empId: e.emp_id,
                name: e.name,
                mobile: e.mobile,
                email: e.email,
                address: e.address,
                profilePhoto: e.profile_photo,
                instagram: e.instagram,
                facebook: e.facebook,
                familyRelation: e.family_relation,
                status: e.status,
                isOnline: e.is_online,
                rating: parseFloat(e.rating) || 0,
                totalOrders: totalOrdersReal,
                totalEarnings: earningsAll,
                vehicleName: e.vehicle_name,
                vehicleNumber: e.vehicle_number,
                vehicleType: e.vehicle_type,
                documents: e.documents || [],
                createdAt: e.created_at,
                shiftStart: e.shift_start,
                // Real stats
                weeklyOrders,
                earnings: {
                    today: earningsToday,
                    week: earningsWeek,
                    month: earningsMonth,
                    allTime: earningsAll,
                },
                recentOrders,
                recentRefills,
            },
        });
    } catch (error) {
        console.error('Admin get employee detail error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch employee' });
    }
});

// PATCH /api/employees/admin/:id/verify — Verify/reject employee
router.patch('/admin/:id/verify', authenticate, authorize('admin'), async (req, res) => {
    try {
        const { status, documentId, documentStatus } = req.body;

        // If verifying a specific document
        if (documentId && documentStatus) {
            await query(
                `UPDATE employee_documents SET verification_status = $1, verified_by = $2, verified_at = NOW() WHERE id = $3`,
                [documentStatus, req.user.id, documentId]
            );
        }

        // If updating overall employee status
        if (status) {
            await query(
                'UPDATE employees SET status = $1, updated_at = NOW() WHERE id = $2',
                [status, req.params.id]
            );
        }

        res.json({ success: true, message: 'Verification updated' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to update verification' });
    }
});

// PATCH /api/employees/admin/:id/status — Enable/disable employee
router.patch('/admin/:id/status', authenticate, authorize('admin'), async (req, res) => {
    try {
        const { status } = req.body;
        await query('UPDATE employees SET status = $1, updated_at = NOW() WHERE id = $2', [status, req.params.id]);
        res.json({ success: true, message: `Employee status updated to ${status}` });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to update status' });
    }
});

// DELETE /api/employees/admin/:id — Remove employee
router.delete('/admin/:id', authenticate, authorize('admin'), async (req, res) => {
    try {
        await query('DELETE FROM employees WHERE id = $1', [req.params.id]);
        res.json({ success: true, message: 'Employee removed' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to remove employee' });
    }
});

module.exports = router;

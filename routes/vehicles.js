const express = require('express');
const router = express.Router();
const { query } = require('../config/database');
const { authenticate, authorize } = require('../middleware/auth');

// GET /api/vehicles — Get all/nearby vehicles
router.get('/', async (req, res) => {
    try {
        const { type, status, lat, lng } = req.query;

        let sql = `
            SELECT v.*, e.name as employee_name, e.mobile as employee_phone, e.is_online
            FROM vehicles v
            LEFT JOIN employees e ON v.employee_id = e.id
            WHERE 1=1
        `;
        const params = [];

        if (type) {
            params.push(type);
            sql += ` AND v.type = $${params.length}`;
        }
        if (status) {
            params.push(status);
            sql += ` AND v.status = $${params.length}`;
        }

        sql += ' ORDER BY v.updated_at DESC';

        const result = await query(sql, params);

        // Calculate distance if lat/lng provided
        const vehicles = result.rows.map(v => {
            let distance = null;
            if (lat && lng && v.latitude && v.longitude) {
                const R = 6371;
                const dLat = (parseFloat(v.latitude) - parseFloat(lat)) * Math.PI / 180;
                const dLon = (parseFloat(v.longitude) - parseFloat(lng)) * Math.PI / 180;
                const a = Math.sin(dLat/2)**2 + Math.cos(parseFloat(lat)*Math.PI/180) * Math.cos(parseFloat(v.latitude)*Math.PI/180) * Math.sin(dLon/2)**2;
                distance = Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)) * 10) / 10;
            }

            return {
                id: v.id,
                name: v.name,
                type: v.type,
                vehicleNumber: v.vehicle_number,
                latitude: v.latitude ? parseFloat(v.latitude) : null,
                longitude: v.longitude ? parseFloat(v.longitude) : null,
                status: v.status,
                rating: parseFloat(v.rating) || 0,
                distance,
                specialties: v.specialties || [],
                employeeId: v.employee_id,
                employeeName: v.employee_name,
                employeePhone: v.employee_phone,
                isOnline: v.is_online,
            };
        });

        // Sort by distance if provided
        if (lat && lng) {
            vehicles.sort((a, b) => (a.distance || 999) - (b.distance || 999));
        }

        res.json({ success: true, data: vehicles, total: vehicles.length });
    } catch (error) {
        console.error('Get vehicles error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch vehicles' });
    }
});

// GET /api/vehicles/:id — Get single vehicle
router.get('/:id', async (req, res) => {
    try {
        const result = await query(`
            SELECT v.*, e.name as employee_name, e.mobile as employee_phone
            FROM vehicles v
            LEFT JOIN employees e ON v.employee_id = e.id
            WHERE v.id = $1
        `, [req.params.id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Vehicle not found' });
        }

        const v = result.rows[0];
        res.json({
            success: true,
            data: {
                id: v.id,
                name: v.name,
                type: v.type,
                vehicleNumber: v.vehicle_number,
                latitude: v.latitude ? parseFloat(v.latitude) : null,
                longitude: v.longitude ? parseFloat(v.longitude) : null,
                status: v.status,
                rating: parseFloat(v.rating) || 0,
                specialties: v.specialties || [],
                employeeId: v.employee_id,
                employeeName: v.employee_name,
                employeePhone: v.employee_phone,
            },
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to fetch vehicle' });
    }
});

// PATCH /api/vehicles/:id/status — Update vehicle status
router.patch('/:id/status', authenticate, async (req, res) => {
    try {
        const { status } = req.body;
        const validStatuses = ['available', 'busy', 'offline'];

        if (!validStatuses.includes(status)) {
            return res.status(400).json({ success: false, message: 'Invalid status' });
        }

        const result = await query(
            'UPDATE vehicles SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
            [status, req.params.id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Vehicle not found' });
        }

        res.json({ success: true, message: `Vehicle status updated to ${status}` });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to update status' });
    }
});

// POST /api/vehicles — Create vehicle (admin)
router.post('/', authenticate, authorize('admin'), async (req, res) => {
    try {
        const { name, type, vehicleNumber, employeeId, latitude, longitude, specialties } = req.body;

        const result = await query(`
            INSERT INTO vehicles (name, type, vehicle_number, employee_id, latitude, longitude, status, specialties)
            VALUES ($1, $2, $3, $4, $5, $6, 'offline', $7)
            RETURNING *
        `, [name, type || 'tea', vehicleNumber, employeeId || null, latitude || null, longitude || null, specialties || []]);

        res.status(201).json({ success: true, message: 'Vehicle created', data: result.rows[0] });
    } catch (error) {
        console.error('Create vehicle error:', error);
        res.status(500).json({ success: false, message: 'Failed to create vehicle' });
    }
});

// PUT /api/vehicles/:id — Update vehicle (admin)
router.put('/:id', authenticate, authorize('admin'), async (req, res) => {
    try {
        const { name, type, vehicleNumber, employeeId, specialties } = req.body;

        let sql = 'UPDATE vehicles SET updated_at = NOW()';
        const params = [];
        let i = 0;

        if (name) { i++; sql += `, name = $${i}`; params.push(name); }
        if (type) { i++; sql += `, type = $${i}`; params.push(type); }
        if (vehicleNumber) { i++; sql += `, vehicle_number = $${i}`; params.push(vehicleNumber); }
        if (employeeId !== undefined) { i++; sql += `, employee_id = $${i}`; params.push(employeeId || null); }
        if (specialties) { i++; sql += `, specialties = $${i}`; params.push(specialties); }

        i++;
        sql += ` WHERE id = $${i} RETURNING *`;
        params.push(req.params.id);

        const result = await query(sql, params);
        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Vehicle not found' });
        }

        res.json({ success: true, message: 'Vehicle updated', data: result.rows[0] });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to update vehicle' });
    }
});

module.exports = router;

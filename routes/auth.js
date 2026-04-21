const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const { query } = require('../config/database');
const { authenticate, authorize, generateToken } = require('../middleware/auth');
const { generateOTP } = require('../utils/helpers');

// ═══════════════════════════════════════════════
// CUSTOMER AUTH (OTP-based — dummy for now)
// ═══════════════════════════════════════════════

// POST /api/auth/send-otp
router.post('/send-otp', async (req, res) => {
    try {
        const { phone } = req.body;

        if (!phone || phone.length < 10) {
            return res.status(400).json({ success: false, message: 'Valid phone number is required' });
        }

        // Generate a 4-digit random OTP
        const otpCode = Math.floor(1000 + Math.random() * 9000).toString();
        const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 min expiry

        // Clear old OTPs for this phone
        await query('DELETE FROM otps WHERE phone = $1', [phone]);

        // Store OTP in database
        await query(
            'INSERT INTO otps (phone, otp_code, expires_at) VALUES ($1, $2, $3)',
            [phone, otpCode, expiresAt]
        );

        console.log(`📱 OTP generated for ${phone}: ${otpCode}`);

        // Send OTP via Fast2SMS
        const fast2smsKey = process.env.FAST2SMS_API_KEY;
        
        try {
            const smsResponse = await fetch('https://www.fast2sms.com/dev/bulkV2', {
                method: 'POST',
                headers: {
                    'authorization': fast2smsKey,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    route: 'q',
                    message: `Your Thambioru Tea OTP is ${otpCode}. Valid for 5 minutes. Do not share with anyone.`,
                    flash: 0,
                    numbers: phone
                })
            });
            const smsResult = await smsResponse.json();
            console.log('Fast2SMS response:', smsResult);
        } catch (smsError) {
            console.error('Fast2SMS request failed:', smsError);
            // We can still proceed even if SMS failed to log it, or we could return an error.
            // returning error might be safer so they know it failed.
            // return res.status(500).json({ success: false, message: 'Failed to send SMS OTP via Gateway' });
        }

        res.json({
            success: true,
            message: 'OTP sent successfully',
            // ONLY keep this active if you still want the OTP printed to the frontend for easy testing
            ...(process.env.NODE_ENV === 'development' && { otp: otpCode }),
        });
    } catch (error) {
        console.error('Send OTP error:', error);
        res.status(500).json({ success: false, message: 'Failed to send OTP' });
    }
});

// POST /api/auth/verify-otp
router.post('/verify-otp', async (req, res) => {
    try {
        const { phone, otp } = req.body;

        if (!phone || !otp) {
            return res.status(400).json({ success: false, message: 'Phone and OTP are required' });
        }

        // Check OTP
        const otpResult = await query(
            'SELECT * FROM otps WHERE phone = $1 AND otp_code = $2 AND is_verified = false AND expires_at > NOW() ORDER BY created_at DESC LIMIT 1',
            [phone, otp]
        );

        if (otpResult.rows.length === 0) {
            return res.status(400).json({ success: false, message: 'Invalid or expired OTP' });
        }

        // Mark OTP as verified
        await query('UPDATE otps SET is_verified = true WHERE id = $1', [otpResult.rows[0].id]);

        // Find or create customer
        let customerResult = await query('SELECT * FROM customers WHERE phone = $1', [phone]);

        if (customerResult.rows.length === 0) {
            customerResult = await query(
                'INSERT INTO customers (phone, name) VALUES ($1, $2) RETURNING *',
                [phone, `Customer ${phone.slice(-4)}`]
            );
        }

        const customer = customerResult.rows[0];

        // Generate JWT
        const token = generateToken({
            id: customer.id,
            phone: customer.phone,
            type: 'customer',
        });

        res.json({
            success: true,
            message: 'OTP verified successfully',
            token,
            user: {
                id: customer.id,
                phone: customer.phone,
                name: customer.name,
                email: customer.email,
                profileImage: customer.profile_image,
            },
        });
    } catch (error) {
        console.error('Verify OTP error:', error);
        res.status(500).json({ success: false, message: 'OTP verification failed' });
    }
});

// ─── DEV BYPASS LOGIN (No OTP required) ───────────
// POST /api/auth/dev-login
// Skips OTP entirely — finds or creates customer by phone and returns JWT.
// Keep for development; disable in production.
router.post('/dev-login', async (req, res) => {
    try {
        const { phone } = req.body;

        if (!phone || phone.length < 10) {
            return res.status(400).json({ success: false, message: 'Valid phone number is required' });
        }

        // Find or create customer directly (no OTP check)
        let customerResult = await query('SELECT * FROM customers WHERE phone = $1', [phone]);

        if (customerResult.rows.length === 0) {
            customerResult = await query(
                'INSERT INTO customers (phone, name) VALUES ($1, $2) RETURNING *',
                [phone, `Customer ${phone.slice(-4)}`]
            );
        }

        const customer = customerResult.rows[0];

        // Generate JWT
        const token = generateToken({
            id: customer.id,
            phone: customer.phone,
            type: 'customer',
        });

        console.log(`🔓 Dev login for ${phone} — bypassed OTP`);

        res.json({
            success: true,
            message: 'Dev login successful (OTP bypassed)',
            token,
            user: {
                id: customer.id,
                phone: customer.phone,
                name: customer.name,
                email: customer.email,
                profileImage: customer.profile_image,
            },
        });
    } catch (error) {
        console.error('Dev login error:', error);
        res.status(500).json({ success: false, message: 'Dev login failed' });
    }
});

// POST /api/auth/dev-employee-login
// Skips OTP/PIN entirely — finds or creates employee by mobile and returns JWT.
router.post('/dev-employee-login', async (req, res) => {
    try {
        const { phone } = req.body;

        if (!phone || phone.length < 10) {
            return res.status(400).json({ success: false, message: 'Valid phone number is required' });
        }

        // Find or create employee directly
        let employeeResult = await query('SELECT e.*, v.id as vehicle_id, v.name as vehicle_name, v.type as vehicle_type FROM employees e LEFT JOIN vehicles v ON v.employee_id = e.id WHERE e.mobile = $1', [phone]);

        if (employeeResult.rows.length === 0) {
            // Create dummy employee
            const empId = `EMP${phone.slice(-4)}`;
            const passwordHash = await bcrypt.hash('password123', 10);
            
            const newEmp = await query(`
                INSERT INTO employees (emp_id, name, mobile, email, password_hash, status)
                VALUES ($1, $2, $3, $4, $5, 'active')
                RETURNING *
            `, [empId, `Employee ${phone.slice(-4)}`, phone, `emp${phone.slice(-4)}@tot.com`, passwordHash]);

            employeeResult = await query('SELECT e.*, v.id as vehicle_id, v.name as vehicle_name, v.type as vehicle_type FROM employees e LEFT JOIN vehicles v ON v.employee_id = e.id WHERE e.id = $1', [newEmp.rows[0].id]);
        }

        const employee = employeeResult.rows[0];

        // Generate JWT
        const token = generateToken({
            id: employee.id,
            empId: employee.emp_id,
            type: 'employee',
        });

        console.log(`🔓 Dev employee login for ${phone} — bypassed PIN`);

        res.json({
            success: true,
            message: 'Login successful',
            token,
            employee: {
                id: employee.id,
                empId: employee.emp_id,
                name: employee.name,
                phone: employee.mobile,
                mobile: employee.mobile,
                email: employee.email,
                profilePhoto: employee.profile_photo,
                vehicleId: employee.vehicle_id,
                vehicleName: employee.vehicle_name,
                vehicleType: employee.vehicle_type,
                status: employee.status,
                isOnline: employee.is_online,
                rating: parseFloat(employee.rating) || 0,
                totalOrders: employee.total_orders,
                todayOrders: 0,
                todayEarnings: 0,
            },
        });
    } catch (error) {
        console.error('Dev employee login error:', error);
        res.status(500).json({ success: false, message: 'Login failed' });
    }
});

// POST /api/auth/firebase-login
router.post('/firebase-login', async (req, res) => {
    try {
        const { phone, idToken } = req.body;

        if (!phone || !idToken) {
            return res.status(400).json({ success: false, message: 'Phone and Firebase ID Token are required' });
        }

        const admin = require('../config/firebase');

        // Verify Firebase Token
        let decodedToken;
        try {
            decodedToken = await admin.auth().verifyIdToken(idToken);
            
            // Check if phone matches (Firebase uses E.164 format, e.g. +919876543210)
            if (decodedToken.phone_number !== `+91${phone}`) {
                console.warn(`Phone mismatch: expected +91${phone}, got ${decodedToken.phone_number}`);
                // return res.status(403).json({ success: false, message: 'Phone number mismatch' });
            }
        } catch (firebaseErr) {
            console.error('Firebase token verification failed:', firebaseErr);
            return res.status(401).json({ success: false, message: 'Invalid Firebase authentication token' });
        }

        // Token is valid. Find or create customer
        // Clear any dev mock OTPs
        await query('DELETE FROM otps WHERE phone = $1', [phone]);

        let customerResult = await query('SELECT * FROM customers WHERE phone = $1', [phone]);

        if (customerResult.rows.length === 0) {
            customerResult = await query(
                'INSERT INTO customers (phone, name) VALUES ($1, $2) RETURNING *',
                [phone, `Customer ${phone.slice(-4)}`]
            );
        }

        const customer = customerResult.rows[0];

        // Generate our own system JWT
        const token = generateToken({
            id: customer.id,
            phone: customer.phone,
            type: 'customer',
        });

        res.json({
            success: true,
            message: 'Firebase login successful',
            token,
            user: {
                id: customer.id,
                phone: customer.phone,
                name: customer.name,
                email: customer.email,
                profileImage: customer.profile_image,
            },
        });
    } catch (error) {
        console.error('Firebase login error:', error);
        res.status(500).json({ success: false, message: 'Login processing failed' });
    }
});


// POST /api/auth/logout
router.post('/logout', authenticate, (req, res) => {
    // JWT is stateless — client just removes token
    res.json({ success: true, message: 'Logged out successfully' });
});

// GET /api/auth/me
router.get('/me', authenticate, async (req, res) => {
    try {
        const result = await query('SELECT id, phone, name, email, profile_image, created_at FROM customers WHERE id = $1', [req.user.id]);
        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }
        const user = result.rows[0];
        res.json({
            success: true,
            user: {
                id: user.id,
                phone: user.phone,
                name: user.name,
                email: user.email,
                profileImage: user.profile_image,
                createdAt: user.created_at,
            },
        });
    } catch (error) {
        console.error('Get me error:', error);
        res.status(500).json({ success: false, message: 'Failed to get user info' });
    }
});

// ═══════════════════════════════════════════════
// EMPLOYEE AUTH (Email + Password)
// ═══════════════════════════════════════════════

// POST /api/auth/employee/login
router.post('/employee/login', async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({ success: false, message: 'Email and password are required' });
        }

        const result = await query(
            `SELECT e.*, v.id as vehicle_id, v.name as vehicle_name, v.type as vehicle_type
             FROM employees e
             LEFT JOIN vehicles v ON v.employee_id = e.id
             WHERE e.email = $1`,
            [email.toLowerCase().trim()]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({ success: false, message: 'Invalid email or password' });
        }

        const employee = result.rows[0];

        // Check account status
        if (employee.status === 'pending_verification') {
            return res.status(403).json({ success: false, message: 'Your account is pending approval by admin' });
        }
        if (employee.status === 'rejected') {
            return res.status(403).json({ success: false, message: 'Your account has been rejected' });
        }

        // Verify password
        const isMatch = await bcrypt.compare(password, employee.password_hash);
        if (!isMatch) {
            return res.status(401).json({ success: false, message: 'Invalid email or password' });
        }

        // Generate JWT
        const token = generateToken({
            id: employee.id,
            empId: employee.emp_id,
            type: 'employee',
        });

        res.json({
            success: true,
            message: 'Login successful',
            token,
            employee: {
                id: employee.id,
                empId: employee.emp_id,
                name: employee.name,
                phone: employee.mobile,
                mobile: employee.mobile,
                email: employee.email,
                profilePhoto: employee.profile_photo,
                vehicleId: employee.vehicle_id,
                vehicleName: employee.vehicle_name,
                vehicleType: employee.vehicle_type,
                status: employee.status,
                isOnline: employee.is_online,
                rating: parseFloat(employee.rating) || 0,
                totalOrders: employee.total_orders,
                todayOrders: 0,
                todayEarnings: 0,
            },
        });
    } catch (error) {
        console.error('Employee login error:', error);
        res.status(500).json({ success: false, message: 'Login failed' });
    }
});

// POST /api/auth/employee/register  (Admin creates employee accounts)
router.post('/employee/register', async (req, res) => {
    try {
        const { name, email, mobile, password } = req.body;

        // Validation
        if (!name || !email || !mobile || !password) {
            return res.status(400).json({ success: false, message: 'Name, email, mobile, and password are required' });
        }
        if (password.length < 4) {
            return res.status(400).json({ success: false, message: 'Password must be at least 4 characters' });
        }

        // Check if already exists
        const existing = await query(
            'SELECT id FROM employees WHERE email = $1 OR mobile = $2',
            [email.toLowerCase().trim(), mobile]
        );
        if (existing.rows.length > 0) {
            return res.status(409).json({ success: false, message: 'Employee with this email or mobile already exists' });
        }

        // Hash password
        const passwordHash = await bcrypt.hash(password, 10);

        // Auto-generate emp_id
        const empId = `EMP${mobile.slice(-4)}`;

        // Create employee — directly active (admin is creating)
        const result = await query(`
            INSERT INTO employees (emp_id, name, mobile, email, password_hash, status)
            VALUES ($1, $2, $3, $4, $5, 'active')
            RETURNING id, emp_id, name, mobile, email, status
        `, [empId, name, mobile, email.toLowerCase().trim(), passwordHash]);

        res.status(201).json({
            success: true,
            message: 'Employee registered successfully!',
            employee: result.rows[0],
        });
    } catch (error) {
        console.error('Employee register error:', error);
        res.status(500).json({ success: false, message: 'Registration failed' });
    }
});

// POST /api/auth/employee/logout
router.post('/employee/logout', authenticate, async (req, res) => {
    try {
        // Set employee offline
        await query('UPDATE employees SET is_online = false, shift_start = NULL WHERE id = $1', [req.user.id]);
        res.json({ success: true, message: 'Logged out successfully' });
    } catch (error) {
        console.error('Employee logout error:', error);
        res.status(500).json({ success: false, message: 'Logout failed' });
    }
});

// ═══════════════════════════════════════════════
// ADMIN AUTH
// ═══════════════════════════════════════════════

// POST /api/auth/admin/login
router.post('/admin/login', async (req, res) => {
    try {
        const { username, password } = req.body;

        if (!username || !password) {
            return res.status(400).json({ success: false, message: 'Username and password are required' });
        }

        const result = await query('SELECT * FROM admins WHERE username = $1 AND is_active = true', [username]);
        if (result.rows.length === 0) {
            return res.status(401).json({ success: false, message: 'Invalid credentials' });
        }

        const admin = result.rows[0];
        const isMatch = await bcrypt.compare(password, admin.password_hash);
        if (!isMatch) {
            return res.status(401).json({ success: false, message: 'Invalid credentials' });
        }

        const token = generateToken({
            id: admin.id,
            username: admin.username,
            role: admin.role,
            type: 'admin',
        });

        res.json({
            success: true,
            message: 'Login successful',
            token,
            admin: {
                id: admin.id,
                username: admin.username,
                name: admin.name,
                email: admin.email,
                role: admin.role,
            },
        });
    } catch (error) {
        console.error('Admin login error:', error);
        res.status(500).json({ success: false, message: 'Login failed' });
    }
});

// GET /api/auth/admin/me
router.get('/admin/me', authenticate, authorize('admin'), async (req, res) => {
    try {
        const result = await query('SELECT id, username, name, email, role FROM admins WHERE id = $1', [req.user.id]);
        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Admin not found' });
        }
        res.json({ success: true, admin: result.rows[0] });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to get admin info' });
    }
});

module.exports = router;

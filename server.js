require('dotenv').config();
const express = require('express');
const cors = require('cors');
const http = require('http');
const { initSocket } = require('./socket');

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 5000;

// Initialize Socket.IO
initSocket(server);

// ─── Middleware ─────────────────────────────────
app.use(cors({
    origin: '*', // Allow all origins for development
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept', 'ngrok-skip-browser-warning'],
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ─── Request Logging ────────────────────────────
app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
        const duration = Date.now() - start;
        console.log(`${req.method} ${req.originalUrl} ${res.statusCode} (${duration}ms)`);
    });
    next();
});

// ─── Health Check ───────────────────────────────
app.get('/api/health', (req, res) => {
    res.json({
        success: true,
        message: 'Thambioru Tea Server is running! 🍵',
        timestamp: new Date().toISOString(),
        environment: process.env.NODE_ENV || 'development',
    });
});

// ─── Config Routes ──────────────────────────────
app.get('/api/config/maps', (req, res) => {
    res.json({
        success: true,
        apiKey: process.env.GOOGLE_MAPS_API_KEY || '',
    });
});

app.get('/api/config/payment', (req, res) => {
    res.json({
        success: true,
        upiId: process.env.UPI_ID || '',
        merchantName: process.env.MERCHANT_NAME || 'Thambioru Tea',
    });
});

// ─── Route Imports ──────────────────────────────
const authRoutes = require('./routes/auth');
const menuRoutes = require('./routes/menu');
const orderRoutes = require('./routes/orders');
const employeeRoutes = require('./routes/employees');
const vehicleRoutes = require('./routes/vehicles');
const refillRoutes = require('./routes/refills');
const earningsRoutes = require('./routes/earnings');
const dashboardRoutes = require('./routes/dashboard');
const customerRoutes = require('./routes/customers');
const favoriteRoutes = require('./routes/favorites');
const uploadRoutes = require('./routes/upload');
const categoryRoutes = require('./routes/categories');
const settingsRoutes = require('./routes/settings');

// ─── Route Mounting ─────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api/menu', menuRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/vehicles', vehicleRoutes);
app.use('/api/refills', refillRoutes);
app.use('/api/earnings', earningsRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/favorites', favoriteRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/settings', settingsRoutes);

// ─── Frontend Compatibility Aliases ─────────────
// The TOT-Employee app calls /api/employee/* (singular)
// Map those to the correct handlers
app.post('/api/employee/login', (req, res, next) => { req.url = '/employee/login'; authRoutes(req, res, next); });
app.post('/api/employee/logout', (req, res, next) => { req.url = '/employee/logout'; authRoutes(req, res, next); });
app.get('/api/employee/profile', (req, res, next) => { req.url = '/profile'; employeeRoutes(req, res, next); });
app.put('/api/employee/profile', (req, res, next) => { req.url = '/profile'; employeeRoutes(req, res, next); });
app.patch('/api/employee/status', (req, res, next) => { req.url = '/status'; employeeRoutes(req, res, next); });
app.post('/api/employee/location', (req, res, next) => { req.url = '/location'; employeeRoutes(req, res, next); });
app.get('/api/employee/stats', (req, res, next) => { req.url = '/stats'; employeeRoutes(req, res, next); });

// ─── 404 Handler ────────────────────────────────
app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: `Route ${req.method} ${req.originalUrl} not found`,
    });
});

// ─── Error Handler ──────────────────────────────
app.use((err, req, res, next) => {
    console.error('❌ Server Error:', err);
    res.status(err.status || 500).json({
        success: false,
        message: err.message || 'Internal server error',
        ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
    });
});

// ─── Start Server ───────────────────────────────
server.listen(PORT, () => {
    console.log('\n╔══════════════════════════════════════════╗');
    console.log('║   🍵 Thambioru Tea Server                ║');
    console.log(`║   🚀 Running on port ${PORT}               ║`);
    console.log(`║   📦 Environment: ${(process.env.NODE_ENV || 'development').padEnd(17)}║`);
    console.log('║   🔗 http://localhost:' + PORT + '               ║');
    console.log('╚══════════════════════════════════════════╝\n');
    console.log('📍 API Routes:');
    console.log('   /api/health         — Health check');
    console.log('   /api/auth           — Authentication (Customer/Employee/Admin)');
    console.log('   /api/menu           — Menu management');
    console.log('   /api/orders         — Order management');
    console.log('   /api/employees      — Employee management');
    console.log('   /api/vehicles       — Vehicle management');
    console.log('   /api/refills        — Refill management');
    console.log('   /api/earnings       — Earnings & financials');
    console.log('   /api/dashboard      — Admin dashboard');
    console.log('   /api/customers      — Customer profiles');
    console.log('   /api/favorites      — Favorites');
    console.log('   /api/upload         — File uploads (Cloudinary)');
    console.log('   /api/categories     — Category management');
   console.log('   /api/settings       — App settings (timer, etc.)');
    console.log('   /api/config         — App configuration\n');
});

module.exports = app;

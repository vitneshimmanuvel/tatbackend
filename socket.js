/**
 * Socket.IO Real-Time Engine for Thambioru Tea
 * 
 * Handles:
 * - Admin notifications for new orders
 * - Employee notifications for nearby orders
 * - Order acceptance locking (one accepts → others get notified it's taken)
 * - Employee location tracking
 */
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { query } = require('./config/database');

let io = null;

// Track connected employees with their locations
// Map<socketId, { userId, latitude, longitude, role }>
const connectedUsers = new Map();

function initSocket(httpServer) {
    io = new Server(httpServer, {
        cors: {
            origin: '*',
            methods: ['GET', 'POST'],
        },
        pingTimeout: 60000,
        pingInterval: 25000,
    });

    // Auth middleware — verify JWT before allowing connection
    io.use((socket, next) => {
        const token = socket.handshake.auth?.token || socket.handshake.query?.token;
        if (!token) {
            return next(new Error('Authentication required'));
        }
        try {
            const decoded = jwt.verify(token, process.env.JWT_SECRET || 'thambioru_super_secret_jwt_key_2025');
            socket.user = decoded;
            next();
        } catch (err) {
            next(new Error('Invalid token'));
        }
    });

    io.on('connection', (socket) => {
        const { user } = socket;
        console.log(`🔌 Socket connected: ${user.role} (${user.id}) — ${socket.id}`);

        // Join role-based rooms
        socket.join(`role:${user.role}`);
        socket.join(`user:${user.id}`);

        // Track user
        connectedUsers.set(socket.id, {
            userId: user.id,
            role: user.role,
            latitude: null,
            longitude: null,
        });

        // ──────────────────────────────────────────
        // EMPLOYEE: Update location
        // ──────────────────────────────────────────
        socket.on('employee:location', async (data) => {
            const { latitude, longitude } = data;
            if (!latitude || !longitude) return;

            // Update in-memory
            const entry = connectedUsers.get(socket.id);
            if (entry) {
                entry.latitude = latitude;
                entry.longitude = longitude;
            }

            // Update in database
            try {
                await query(
                    'UPDATE employees SET latitude = $1, longitude = $2, updated_at = NOW() WHERE id = $3',
                    [latitude, longitude, user.id]
                );
            } catch (err) {
                console.error('Location update error:', err.message);
            }
        });

        // ──────────────────────────────────────────
        // EMPLOYEE: Go online/offline
        // ──────────────────────────────────────────
        socket.on('employee:status', async (data) => {
            const { status } = data; // 'online' or 'offline'
            try {
                await query(
                    'UPDATE employees SET is_online = $1, updated_at = NOW() WHERE id = $2',
                    [status === 'online', user.id]
                );
                console.log(`🟢 Employee ${user.id} is now ${status}`);
            } catch (err) {
                console.error('Status update error:', err.message);
            }
        });

        // ──────────────────────────────────────────
        // Disconnect
        // ──────────────────────────────────────────
        socket.on('disconnect', () => {
            console.log(`🔌 Socket disconnected: ${user.role} (${user.id})`);
            connectedUsers.delete(socket.id);
        });
    });

    console.log('⚡ Socket.IO initialized');
    return io;
}

// ════════════════════════════════════════════════
// EVENT EMITTERS (called from routes)
// ════════════════════════════════════════════════

/**
 * Notify admins about a new order
 */
function emitNewOrder(order) {
    if (!io) return;
    io.to('role:admin').emit('order:new', {
        id: order.id,
        orderNumber: order.order_number,
        customerName: order.customer_name,
        totalAmount: parseFloat(order.total_amount),
        status: order.status,
        createdAt: order.created_at,
    });
    console.log(`📢 Emitted order:new to admins — #${order.order_number}`);
}

/**
 * Notify nearby employees about a new pending order
 * Only employees within `radiusKm` of the order location are notified
 */
function emitOrderToNearbyEmployees(order, radiusKm = 5) {
    if (!io) return;

    const orderLat = parseFloat(order.delivery_latitude);
    const orderLng = parseFloat(order.delivery_longitude);

    let notifiedCount = 0;

    for (const [socketId, entry] of connectedUsers.entries()) {
        if (entry.role !== 'employee') continue;
        if (!entry.latitude || !entry.longitude) continue;

        const dist = haversineDistance(orderLat, orderLng, entry.latitude, entry.longitude);

        if (dist <= radiusKm) {
            io.to(socketId).emit('order:nearby', {
                id: order.id,
                orderNumber: order.order_number,
                customerName: order.customer_name,
                customerPhone: order.customer_phone,
                deliveryAddress: order.delivery_address,
                totalAmount: parseFloat(order.total_amount),
                distance: Math.round(dist * 10) / 10,
                createdAt: order.created_at,
            });
            notifiedCount++;
        }
    }

    // If no nearby employees found or no coordinates, broadcast to ALL online employees
    if (notifiedCount === 0 || !orderLat || !orderLng) {
        io.to('role:employee').emit('order:nearby', {
            id: order.id,
            orderNumber: order.order_number,
            customerName: order.customer_name,
            customerPhone: order.customer_phone,
            deliveryAddress: order.delivery_address,
            totalAmount: parseFloat(order.total_amount),
            distance: null,
            createdAt: order.created_at,
        });
        console.log(`📢 Emitted order:nearby to ALL employees (no location filter) — #${order.order_number}`);
    } else {
        console.log(`📢 Emitted order:nearby to ${notifiedCount} nearby employees — #${order.order_number}`);
    }
}

/**
 * Notify all employees that a specific order has been taken
 */
function emitOrderTaken(order, employeeName) {
    if (!io) return;
    io.to('role:employee').emit('order:taken', {
        id: order.id,
        orderNumber: order.order_number,
        acceptedBy: employeeName,
    });
    // Also notify admins
    io.to('role:admin').emit('order:accepted', {
        id: order.id,
        orderNumber: order.order_number,
        acceptedBy: employeeName,
    });
    console.log(`📢 Emitted order:taken — #${order.order_number} by ${employeeName}`);
}

/**
 * Notify customer and admin about order status changes
 */
function emitOrderStatusUpdate(order) {
    if (!io) return;
    const payload = {
        id: order.id,
        orderNumber: order.order_number,
        status: order.status,
        updatedAt: new Date().toISOString(),
    };
    // Notify the customer
    if (order.customer_id) {
        io.to(`user:${order.customer_id}`).emit('order:status', payload);
    }
    // Notify admins
    io.to('role:admin').emit('order:status', payload);
    console.log(`📢 Emitted order:status (${order.status}) — #${order.order_number}`);
}

// ════════════════════════════════════════════════
// HAVERSINE DISTANCE (km)
// ════════════════════════════════════════════════
function haversineDistance(lat1, lng1, lat2, lng2) {
    const R = 6371; // Earth radius in km
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 +
              Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
              Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
function toRad(deg) { return deg * (Math.PI / 180); }

// ════════════════════════════════════════════════
// GETTERS
// ════════════════════════════════════════════════
function getIO() { return io; }
function getConnectedUsers() { return connectedUsers; }

module.exports = {
    initSocket,
    getIO,
    getConnectedUsers,
    emitNewOrder,
    emitOrderToNearbyEmployees,
    emitOrderTaken,
    emitOrderStatusUpdate,
};

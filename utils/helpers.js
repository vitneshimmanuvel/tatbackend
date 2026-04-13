/**
 * Utility helpers
 */

// Generate a random N-digit OTP
const generateOTP = (length = 4) => {
    return Math.floor(Math.pow(10, length - 1) + Math.random() * 9 * Math.pow(10, length - 1)).toString();
};

// Generate order number: ORD + timestamp last 6 digits
const generateOrderNumber = () => {
    const timestamp = Date.now().toString().slice(-6);
    const random = Math.floor(Math.random() * 100).toString().padStart(2, '0');
    return `ORD${timestamp}${random}`;
};

// Calculate distance between two lat/lng points (km)
const calculateDistance = (lat1, lon1, lat2, lon2) => {
    const R = 6371; // Earth radius in km
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c * 10) / 10; // 1 decimal
};

const toRad = (deg) => deg * Math.PI / 180;

// Estimate delivery time based on distance (minutes)
const estimateDeliveryTime = (distanceKm) => {
    return Math.max(5, Math.round(distanceKm * 4)); // ~15km/h avg speed
};

// Paginate helper
const getPagination = (query) => {
    const page = Math.max(1, parseInt(query.page) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(query.limit) || 20));
    const offset = (page - 1) * limit;
    return { page, limit, offset };
};

module.exports = {
    generateOTP,
    generateOrderNumber,
    calculateDistance,
    estimateDeliveryTime,
    getPagination,
};

const cloudinary = require('cloudinary').v2;
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const multer = require('multer');
require('dotenv').config();

// Configure Cloudinary
cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
});

// Storage for employee documents
const documentStorage = new CloudinaryStorage({
    cloudinary,
    params: {
        folder: 'thambioru/documents',
        allowed_formats: ['jpg', 'jpeg', 'png', 'pdf', 'webp'],
        transformation: [{ width: 1200, crop: 'limit' }],
    },
});

// Storage for menu item images
const menuStorage = new CloudinaryStorage({
    cloudinary,
    params: {
        folder: 'thambioru/menu',
        allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
        transformation: [{ width: 800, height: 800, crop: 'fill' }],
    },
});

// Storage for profile photos
const profileStorage = new CloudinaryStorage({
    cloudinary,
    params: {
        folder: 'thambioru/profiles',
        allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
        transformation: [{ width: 400, height: 400, crop: 'fill', gravity: 'face' }],
    },
});

const uploadDocument = multer({ storage: documentStorage });
const uploadMenuImage = multer({ storage: menuStorage });
const uploadProfile = multer({ storage: profileStorage });

module.exports = {
    cloudinary,
    uploadDocument,
    uploadMenuImage,
    uploadProfile,
};

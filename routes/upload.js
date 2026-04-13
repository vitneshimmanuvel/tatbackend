const express = require('express');
const router = express.Router();
const { uploadDocument, uploadMenuImage, uploadProfile } = require('../config/cloudinary');
const { authenticate } = require('../middleware/auth');

// POST /api/upload — General file upload
router.post('/', authenticate, uploadDocument.single('file'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: 'No file uploaded' });
        }

        res.json({
            success: true,
            message: 'File uploaded successfully',
            data: {
                url: req.file.path,
                publicId: req.file.filename,
                originalName: req.file.originalname,
                size: req.file.size,
            },
        });
    } catch (error) {
        console.error('Upload error:', error);
        res.status(500).json({ success: false, message: 'File upload failed' });
    }
});

// POST /api/upload/menu — Menu image upload
router.post('/menu', authenticate, uploadMenuImage.single('image'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: 'No image uploaded' });
        }

        res.json({
            success: true,
            data: {
                url: req.file.path,
                publicId: req.file.filename,
            },
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Image upload failed' });
    }
});

// POST /api/upload/profile — Profile photo upload
router.post('/profile', authenticate, uploadProfile.single('photo'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: 'No photo uploaded' });
        }

        res.json({
            success: true,
            data: {
                url: req.file.path,
                publicId: req.file.filename,
            },
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Photo upload failed' });
    }
});

module.exports = router;

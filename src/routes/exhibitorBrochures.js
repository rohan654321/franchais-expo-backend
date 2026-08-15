const express = require('express');
const router = express.Router();
const { authenticateExhibitor } = require('../middleware/auth');
const multer = require('multer');
const cloudinaryService = require('../services/CloudinaryService');

// ======================================================
// 📦 Multer Configuration (Memory Storage)
// ======================================================
const storage = multer.memoryStorage();

const upload = multer({
    storage,
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
    fileFilter: (req, file, cb) => {
        const allowedTypes = /pdf|doc|docx|ppt|pptx|jpg|jpeg|png/;
        const extname = allowedTypes.test(
            require('path').extname(file.originalname).toLowerCase()
        );
        const mimetype = allowedTypes.test(file.mimetype);

        if (mimetype && extname) {
            cb(null, true);
        } else {
            cb(new Error('Only PDF, Word, PowerPoint, and image files are allowed'));
        }
    },
});

// ======================================================
// 📥 GET All Brochures (Logged-in Exhibitor)
// ======================================================
router.get('/', authenticateExhibitor, async (req, res) => {
    try {
        const modelFactory = require('../models');
        const Brochure = modelFactory.getModel('Brochure');

        const brochures = await Brochure.findAll({
            where: { exhibitor_id: req.user.id },
            order: [['createdAt', 'DESC']],
        });

        res.json({
            success: true,
            data: brochures,
        });
    } catch (error) {
        console.error('Error fetching brochures:', error);
        res.status(500).json({
            success: false,
            error: error.message,
        });
    }
});

// ======================================================
// 📤 CREATE Brochure
// ======================================================
router.post(
    '/',
    authenticateExhibitor,
    upload.single('file'),
    async (req, res) => {
        try {
            const modelFactory = require('../models');
            const Brochure = modelFactory.getModel('Brochure');

            const { title, description, isPublic = true } = req.body;

            // Validation
            if (!title) {
                return res.status(400).json({
                    success: false,
                    error: 'Title is required',
                });
            }

            if (!req.file) {
                return res.status(400).json({
                    success: false,
                    error: 'File is required',
                });
            }

            // Determine Cloudinary resource type
            let resourceType = 'image';
            if (req.file.mimetype === 'application/pdf') {
                resourceType = 'raw';
            } else if (!req.file.mimetype.startsWith('image/')) {
                resourceType = 'raw';
            }

            // Upload to Cloudinary
            console.log(`☁️ Uploading brochure to Cloudinary, mimetype: ${req.file.mimetype}, type: ${resourceType}`);
            const uploadResult = await cloudinaryService.uploadFile(
                req.file.buffer,
                {
                    folder: 'exhibitor-brochures',
                    resource_type: resourceType
                }
            );

            const sizeInMb = (req.file.size / (1024 * 1024)).toFixed(2);
            const sizeString = parseFloat(sizeInMb) > 0.1 ? `${sizeInMb} MB` : `${(req.file.size / 1024).toFixed(1)} KB`;

            const brochure = await Brochure.create({
                name: title,
                description: description || '',
                isPublic: isPublic === 'true' || isPublic === true,
                exhibitor_id: req.user.id,
                file_size: sizeString,
                file_url: uploadResult.url,
                public_id: uploadResult.publicId
            });

            res.json({
                success: true,
                message: 'Brochure uploaded successfully to Cloudinary',
                data: brochure,
            });
        } catch (error) {
            console.error('Error creating brochure:', error);
            res.status(500).json({
                success: false,
                error: error.message,
            });
        }
    }
);

// ======================================================
// 🗑 DELETE Brochure
// ======================================================
router.delete('/:id', authenticateExhibitor, async (req, res) => {
    try {
        const modelFactory = require('../models');
        const Brochure = modelFactory.getModel('Brochure');

        const brochure = await Brochure.findOne({
            where: {
                id: req.params.id,
                exhibitor_id: req.user.id,
            },
        });

        if (!brochure) {
            return res.status(404).json({
                success: false,
                error: 'Brochure not found',
            });
        }

        // Delete from Cloudinary if public_id exists
        if (brochure.public_id) {
            try {
                // If it's a PDF or not an image type, it was uploaded as raw resource type
                const isPdf = brochure.file_url && brochure.file_url.toLowerCase().endsWith('.pdf');
                const resourceType = isPdf ? 'raw' : 'image';
                
                console.log(`☁️ Deleting from Cloudinary: ${brochure.public_id}, type: ${resourceType}`);
                await cloudinaryService.deleteFile(brochure.public_id, resourceType);
            } catch (clError) {
                console.warn('⚠️ Cloudinary file delete warning:', clError.message);
            }
        }

        await brochure.destroy();

        res.json({
            success: true,
            message: 'Brochure deleted successfully',
        });
    } catch (error) {
        console.error('Error deleting brochure:', error);
        res.status(500).json({
            success: false,
            error: error.message,
        });
    }
});

module.exports = router;
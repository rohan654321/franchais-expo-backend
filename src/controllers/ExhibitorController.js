const exhibitorService = require('../services/ExhibitorService');

class ExhibitorController {
    // CREATE EXHIBITOR
    async createExhibitor(req, res) {
        try {
            console.log('\n🎯 CREATE EXHIBITOR REQUEST');

            const data = req.body;
            const bcrypt = require('bcryptjs');

            // Required fields
            const requiredFields = ['name', 'email', 'password', 'company'];
            const missingFields = requiredFields.filter(field => !data[field]);

            if (missingFields.length > 0) {
                return res.status(400).json({
                    success: false,
                    error: `Missing required fields: ${missingFields.join(', ')}`
                });
            }

            // Validate email
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!emailRegex.test(data.email)) {
                return res.status(400).json({
                    success: false,
                    error: 'Invalid email format'
                });
            }

            const modelFactory = require('../models');
            const Exhibitor = modelFactory.getModel('Exhibitor');

            // Check if email exists
            const existingExhibitor = await Exhibitor.findOne({
                where: { email: data.email.toLowerCase().trim() }
            });

            if (existingExhibitor) {
                return res.status(400).json({
                    success: false,
                    error: 'Email already exists'
                });
            }

            // Store original password
            const originalPassword = data.password;

            // Prepare stall details with all fields including price
            const stallDetails = {
                size: data.boothSize || data.stallDetails?.size || '3m x 3m',
                type: data.boothType || data.stallDetails?.type || 'standard',
                dimensions: data.boothDimensions || data.stallDetails?.dimensions || '',
                notes: data.boothNotes || data.stallDetails?.notes || '',
                price: data.boothPrice || data.stallDetails?.price || data.price || ''
            };

            console.log('🏪 Stall details with price:', stallDetails);

            // Store original password in metadata
            const metadata = {
                originalPassword: originalPassword,
                createdAt: new Date().toISOString(),
                createdBy: req.user?.id || 'system'
            };

            // Create exhibitor
            const exhibitor = await Exhibitor.create({
                name: data.name.trim(),
                email: data.email.toLowerCase().trim(),
                company: data.company.trim(),
                password: originalPassword, // This will be hashed by a hook
                phone: data.phone || '',
                sector: data.sector || '',
                boothNumber: data.boothNumber || '',
                stallDetails: stallDetails,
                status: data.status || 'pending',
                metadata: metadata
            });

            console.log('✅ Exhibitor created:', exhibitor.email);
            console.log('🔑 Original password stored in metadata');
            console.log('🏪 Stall details with price:', stallDetails);

            // Send welcome email
            const emailService = require('../services/EmailService');
            emailService.sendExhibitorWelcome(exhibitor, originalPassword)
                .then(() => console.log('✅ Welcome email sent'))
                .catch(err => console.warn('⚠️ Email failed:', err.message));

            // Return response
            const response = exhibitor.toJSON();
            response.originalPassword = originalPassword;
            delete response.password;

            // Add stall details to response
            response.boothSize = stallDetails.size;
            response.boothType = stallDetails.type;
            response.boothDimensions = stallDetails.dimensions;
            response.boothNotes = stallDetails.notes;
            response.boothPrice = stallDetails.price;

            res.status(201).json({
                success: true,
                data: response,
                message: 'Exhibitor created successfully'
            });

        } catch (error) {
            console.error('❌ Create error:', error);
            res.status(400).json({
                success: false,
                error: error.message
            });
        }
    }

    // GET ALL EXHIBITORS
    async getAllExhibitors(req, res) {
        try {
            const { page = 1, limit = 10, search = '', sector = '', status = '' } = req.query;
            const modelFactory = require('../models');
            const { Op } = require('sequelize');
            const Exhibitor = modelFactory.getModel('Exhibitor');

            const where = {};
            if (search) {
                where[Op.or] = [
                    { name: { [Op.like]: `%${search}%` } },
                    { email: { [Op.like]: `%${search}%` } },
                    { company: { [Op.like]: `%${search}%` } }
                ];
            }
            if (sector) where.sector = sector;
            if (status && status !== 'all') {
                const dbStatus = status === 'active' ? 'approved' : status;
                where.status = dbStatus;
            }

            const pageNum = parseInt(page);
            const limitNum = parseInt(limit);
            const offset = (pageNum - 1) * limitNum;

            const { count, rows } = await Exhibitor.findAndCountAll({
                where,
                limit: limitNum,
                offset,
                order: [['createdAt', 'DESC']]
            });

            // Format response
            const formatted = rows.map(exhibitor => {
                const data = exhibitor.toJSON();

                // Get original password from metadata
                let originalPassword = null;
                if (data.metadata) {
                    try {
                        const metadata = typeof data.metadata === 'string'
                            ? JSON.parse(data.metadata)
                            : data.metadata;
                        originalPassword = metadata.originalPassword || null;
                    } catch (e) {
                        console.warn('Failed to parse metadata for:', data.email);
                    }
                }

                // Get stall details with all fields including price
                let boothSize = '';
                let boothType = 'standard';
                let boothDimensions = '';
                let boothNotes = '';
                let boothPrice = '';

                if (data.stallDetails) {
                    try {
                        const stallDetails = typeof data.stallDetails === 'string'
                            ? JSON.parse(data.stallDetails)
                            : data.stallDetails;
                        boothSize = stallDetails.size || '';
                        boothType = stallDetails.type || 'standard';
                        boothDimensions = stallDetails.dimensions || '';
                        boothNotes = stallDetails.notes || '';
                        boothPrice = stallDetails.price || '';
                    } catch (e) {
                        console.warn('Failed to parse stallDetails for:', data.email);
                    }
                }

                // Map database status to frontend status
                const frontendStatus = data.status === 'approved' ? 'active' : data.status;

                return {
                    id: data.id,
                    name: data.name,
                    email: data.email,
                    phone: data.phone,
                    company: data.company,
                    sector: data.sector,
                    booth: data.boothNumber,
                    boothNumber: data.boothNumber,
                    boothSize: boothSize,
                    boothType: boothType,
                    boothDimensions: boothDimensions,
                    boothNotes: boothNotes,
                    boothPrice: boothPrice,
                    status: frontendStatus,
                    originalPassword: originalPassword,
                    createdAt: data.createdAt,
                    stallDetails: data.stallDetails
                };
            });

            res.json({
                success: true,
                data: formatted,
                pagination: {
                    total: count,
                    page: pageNum,
                    limit: limitNum,
                    totalPages: Math.ceil(count / limitNum)
                }
            });
        } catch (error) {
            console.error('Get all error:', error);
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }

    // GET EXHIBITOR STATISTICS
    async getExhibitorStats(req, res) {
        try {
            console.log('📊 Getting exhibitor statistics');

            const modelFactory = require('../models');
            const { Sequelize } = require('sequelize');
            const Exhibitor = modelFactory.getModel('Exhibitor');

            // Get total count
            const total = await Exhibitor.count();

            // Get counts by status
            const byStatus = await Exhibitor.findAll({
                attributes: [
                    'status',
                    [Sequelize.fn('COUNT', Sequelize.col('id')), 'count']
                ],
                group: ['status'],
                raw: true
            });

            // Get counts by sector
            const bySector = await Exhibitor.findAll({
                attributes: [
                    'sector',
                    [Sequelize.fn('COUNT', Sequelize.col('id')), 'count']
                ],
                where: {
                    sector: {
                        [Sequelize.Op.ne]: null
                    }
                },
                group: ['sector'],
                raw: true
            });

            res.json({
                success: true,
                data: {
                    total,
                    byStatus: byStatus.map(item => ({
                        _id: item.status,
                        count: parseInt(item.count)
                    })),
                    bySector: bySector.map(item => ({
                        _id: item.sector,
                        count: parseInt(item.count)
                    }))
                }
            });
        } catch (error) {
            console.error('Get stats error:', error);
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }

    // GET SINGLE EXHIBITOR
    async getExhibitor(req, res) {
        try {
            const { id } = req.params;
            console.log('Get exhibitor:', id);

            const modelFactory = require('../models');
            const Exhibitor = modelFactory.getModel('Exhibitor');

            const exhibitor = await Exhibitor.findByPk(id);

            if (!exhibitor) {
                return res.status(404).json({
                    success: false,
                    error: 'Exhibitor not found'
                });
            }

            const data = exhibitor.toJSON();

            // Get original password from metadata
            let originalPassword = null;
            if (data.metadata) {
                try {
                    const metadata = typeof data.metadata === 'string'
                        ? JSON.parse(data.metadata)
                        : data.metadata;
                    originalPassword = metadata.originalPassword || null;
                } catch (e) {
                    console.warn('Failed to parse metadata for:', data.email);
                }
            }

            // Parse stallDetails to include all fields
            let stallDetails = data.stall_details || data.stallDetails;
            if (stallDetails && typeof stallDetails === 'string') {
                try {
                    stallDetails = JSON.parse(stallDetails);
                } catch (e) {
                    stallDetails = {};
                }
            } else if (!stallDetails) {
                stallDetails = {};
            }

            // Don't show hash
            delete data.password;
            delete data.reset_password_token;
            delete data.reset_password_expires;

            // Format data properties to camelCase for the frontend
            const formatted = {
                id: data.id,
                name: data.name,
                email: data.email,
                phone: data.phone,
                company: data.company,
                sector: data.sector,
                address: data.address,
                website: data.website,
                booth: data.booth_number || data.boothNumber,
                boothNumber: data.booth_number || data.boothNumber,
                boothSize: stallDetails?.size || '',
                boothType: stallDetails?.type || 'standard',
                boothDimensions: stallDetails?.dimensions || '',
                boothNotes: stallDetails?.notes || '',
                boothPrice: stallDetails?.price || '',
                status: data.status === 'approved' ? 'active' : data.status,
                originalPassword: originalPassword,
                createdAt: data.createdAt || data.created_at,
                stallDetails: stallDetails,
                metadata: data.metadata
            };

            res.json({
                success: true,
                data: formatted
            });
        } catch (error) {
            console.error('Get exhibitor error:', error);
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }

    // UPDATE EXHIBITOR
    async updateExhibitor(req, res) {
        try {
            const { id } = req.params;
            const updateData = req.body;

            console.log('🔧 Update exhibitor:', id);
            console.log('📦 Update data:', updateData);

            const modelFactory = require('../models');
            const Exhibitor = modelFactory.getModel('Exhibitor');

            const exhibitor = await Exhibitor.findByPk(id);
            if (!exhibitor) {
                return res.status(404).json({
                    success: false,
                    error: 'Exhibitor not found'
                });
            }

            // MAP "active" to "approved" for database compatibility
            if (updateData.status === 'active') {
                updateData.status = 'approved';
                console.log('🔄 Mapped "active" to "approved" for database');
            }

            // Handle stall details update - PRESERVE ALL FIELDS including price
            if (updateData.stallDetails || updateData.boothSize || updateData.boothType ||
                updateData.boothDimensions || updateData.boothNotes || updateData.boothPrice) {

                // Get existing stall details or create new
                let stallDetails = exhibitor.stallDetails || {};

                // Parse if it's a string
                if (typeof stallDetails === 'string') {
                    try {
                        stallDetails = JSON.parse(stallDetails);
                    } catch {
                        stallDetails = {};
                    }
                }

                // Merge with new data
                stallDetails = {
                    ...stallDetails,
                    size: updateData.boothSize || updateData.stallDetails?.size || stallDetails.size || '',
                    type: updateData.boothType || updateData.stallDetails?.type || stallDetails.type || 'standard',
                    dimensions: updateData.boothDimensions || updateData.stallDetails?.dimensions || stallDetails.dimensions || '',
                    notes: updateData.boothNotes || updateData.stallDetails?.notes || stallDetails.notes || '',
                    price: updateData.boothPrice || updateData.stallDetails?.price || stallDetails.price || ''
                };

                updateData.stallDetails = stallDetails;
                console.log('🏪 Updated stallDetails with price:', stallDetails);
            }

            // Handle metadata update - PRESERVE ORIGINAL PASSWORD
            if (updateData.metadata || updateData.originalPassword) {
                let metadata = exhibitor.metadata || {};

                // Parse if it's a string
                if (typeof metadata === 'string') {
                    try {
                        metadata = JSON.parse(metadata);
                    } catch {
                        metadata = {};
                    }
                }

                // Merge with new data, but preserve originalPassword if not explicitly changed
                metadata = {
                    ...metadata,
                    ...updateData.metadata,
                    updatedAt: new Date().toISOString()
                };

                // If a new password is provided, update it in metadata
                if (updateData.originalPassword) {
                    metadata.originalPassword = updateData.originalPassword;
                }

                updateData.metadata = metadata;
            }

            // Handle password update separately
            if (updateData.password) {
                // Password will be hashed by model hook
                console.log('🔑 Password will be updated');

                // Also update metadata with new password if provided
                if (!updateData.metadata) {
                    let metadata = exhibitor.metadata || {};
                    if (typeof metadata === 'string') {
                        try {
                            metadata = JSON.parse(metadata);
                        } catch {
                            metadata = {};
                        }
                    }
                    metadata.originalPassword = updateData.password;
                    metadata.passwordUpdatedAt = new Date().toISOString();
                    updateData.metadata = metadata;
                }
            }

            // Map camelCase fields to model attributes
            const mappedData = {};
            if (updateData.name !== undefined) mappedData.name = updateData.name;
            if (updateData.email !== undefined) mappedData.email = updateData.email;
            if (updateData.phone !== undefined) mappedData.phone = updateData.phone;
            if (updateData.company !== undefined) mappedData.company = updateData.company;
            if (updateData.sector !== undefined) mappedData.sector = updateData.sector;
            if (updateData.boothNumber !== undefined) mappedData.booth_number = updateData.boothNumber;
            if (updateData.website !== undefined) mappedData.website = updateData.website;
            if (updateData.address !== undefined) mappedData.address = updateData.address;
            if (updateData.stallDetails !== undefined) mappedData.stall_details = updateData.stallDetails;
            if (updateData.metadata !== undefined) mappedData.metadata = updateData.metadata;
            if (updateData.status !== undefined) mappedData.status = updateData.status;
            if (updateData.password !== undefined) mappedData.password = updateData.password;

            console.log('📝 Updating exhibitor via Sequelize model...');
            await exhibitor.update(mappedData);
            console.log('✅ Update successful');

            // Format response
            const data = exhibitor.toJSON();

            // Get original password from metadata
            let originalPassword = null;
            if (data.metadata) {
                try {
                    const metadata = typeof data.metadata === 'string'
                        ? JSON.parse(data.metadata)
                        : data.metadata;
                    originalPassword = metadata.originalPassword || null;
                } catch (e) {
                    console.warn('Failed to parse metadata for:', data.email);
                }
            }

            // Parse stallDetails to include all fields
            let stallDetails = data.stall_details || data.stallDetails || {};
            if (stallDetails && typeof stallDetails === 'string') {
                try {
                    stallDetails = JSON.parse(stallDetails);
                } catch (e) {
                    stallDetails = {};
                }
            }

            // Don't show hash
            delete data.password;
            delete data.reset_password_token;
            delete data.reset_password_expires;

            // Map data properties to camelCase for the frontend
            const formatted = {
                id: data.id,
                name: data.name,
                email: data.email,
                phone: data.phone,
                company: data.company,
                sector: data.sector,
                address: data.address,
                website: data.website,
                booth: data.booth_number || data.boothNumber,
                boothNumber: data.booth_number || data.boothNumber,
                boothSize: stallDetails?.size || '',
                boothType: stallDetails?.type || 'standard',
                boothDimensions: stallDetails?.dimensions || '',
                boothNotes: stallDetails?.notes || '',
                boothPrice: stallDetails?.price || '',
                status: data.status === 'approved' ? 'active' : data.status,
                originalPassword: originalPassword,
                createdAt: data.createdAt || data.created_at,
                stallDetails: stallDetails,
                metadata: data.metadata
            };

            res.json({
                success: true,
                data: formatted,
                message: 'Exhibitor updated successfully'
            });

        } catch (error) {
            console.error('❌ Update error:', error.message);
            res.status(400).json({
                success: false,
                error: 'Failed to update exhibitor: ' + error.message
            });
        }
    }

    // DELETE EXHIBITOR
    async deleteExhibitor(req, res) {
        try {
            const { id } = req.params;

            console.log('Delete exhibitor:', id);

            const modelFactory = require('../models');
            const Exhibitor = modelFactory.getModel('Exhibitor');

            const exhibitor = await Exhibitor.findByPk(id);

            if (!exhibitor) {
                return res.status(404).json({
                    success: false,
                    error: 'Exhibitor not found'
                });
            }

            console.log('🗑️ Deleting exhibitor:', exhibitor.email);
            await exhibitor.destroy();

            res.json({
                success: true,
                message: 'Exhibitor deleted successfully'
            });
        } catch (error) {
            console.error('Delete error:', error);
            res.status(400).json({
                success: false,
                error: error.message
            });
        }
    }

    // BULK UPDATE STATUS
    async bulkUpdateStatus(req, res) {
        try {
            const { ids, status } = req.body;

            console.log('Bulk update status:', { ids, status });

            if (!ids || !Array.isArray(ids) || ids.length === 0) {
                return res.status(400).json({
                    success: false,
                    error: 'No exhibitor IDs provided'
                });
            }

            if (!status) {
                return res.status(400).json({
                    success: false,
                    error: 'Status is required'
                });
            }

            // Validate status
            const validStatuses = ['pending', 'active', 'inactive', 'approved', 'rejected'];
            if (!validStatuses.includes(status)) {
                return res.status(400).json({
                    success: false,
                    error: `Invalid status. Must be one of: ${validStatuses.join(', ')}`
                });
            }

            const modelFactory = require('../models');
            const Exhibitor = modelFactory.getModel('Exhibitor');

            const [affectedCount] = await Exhibitor.update(
                { status },
                {
                    where: {
                        id: ids
                    }
                }
            );

            res.json({
                success: true,
                data: {
                    affectedCount,
                    message: `Updated status for ${affectedCount} exhibitor(s)`
                }
            });
        } catch (error) {
            console.error('Bulk update error:', error);
            res.status(400).json({
                success: false,
                error: error.message
            });
        }
    }

    // RESEND CREDENTIALS
    async resendCredentials(req, res) {
        try {
            const { id } = req.params;

            console.log('📧 Resending credentials for exhibitor:', id);

            const modelFactory = require('../models');
            const Exhibitor = modelFactory.getModel('Exhibitor');
            const emailService = require('../services/EmailService');

            const exhibitor = await Exhibitor.findByPk(id);

            if (!exhibitor) {
                return res.status(404).json({
                    success: false,
                    error: 'Exhibitor not found'
                });
            }

            // Get original password from metadata
            let originalPassword = null;
            let metadata = {};

            if (exhibitor.metadata) {
                try {
                    metadata = typeof exhibitor.metadata === 'string'
                        ? JSON.parse(exhibitor.metadata)
                        : exhibitor.metadata;
                    originalPassword = metadata.originalPassword;
                } catch (error) {
                    console.warn('Could not parse metadata:', error.message);
                }
            }

            // If no password in metadata, generate one and store it
            if (!originalPassword) {
                originalPassword = this.generateRandomPassword();

                // Update metadata
                metadata.originalPassword = originalPassword;
                metadata.passwordGeneratedAt = new Date().toISOString();
                metadata.passwordResetRequired = true;

                await exhibitor.update({ metadata });

                console.log('🔑 Generated new password for exhibitor without stored password');
            }

            console.log('🔑 Sending original password to:', exhibitor.email);

            // Send email with credentials
            emailService.sendExhibitorWelcome(exhibitor, originalPassword)
                .then(() => {
                    console.log('✅ Credentials email sent successfully');
                })
                .catch((emailError) => {
                    console.warn('⚠️ Email sending failed:', emailError.message);
                });

            // Return response immediately
            res.json({
                success: true,
                message: 'Credentials have been sent to email',
                data: {
                    email: exhibitor.email,
                    timestamp: new Date().toISOString(),
                    note: originalPassword ? 'Original credentials sent' : 'New credentials generated and sent'
                }
            });

        } catch (error) {
            console.error('❌ Resend credentials error:', error);
            res.status(500).json({
                success: false,
                error: 'Failed to process request: ' + error.message
            });
        }
    }

    // HELPER: Generate random password
    generateRandomPassword() {
        const length = 12;
        const charset = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*";
        let password = "";

        // Ensure at least one of each required character type
        password += "ABCDEFGHIJKLMNOPQRSTUVWXYZ".charAt(Math.floor(Math.random() * 26));
        password += "abcdefghijklmnopqrstuvwxyz".charAt(Math.floor(Math.random() * 26));
        password += "0123456789".charAt(Math.floor(Math.random() * 10));
        password += "!@#$%^&*".charAt(Math.floor(Math.random() * 8));

        // Fill the rest randomly
        for (let i = 4; i < length; i++) {
            password += charset.charAt(Math.floor(Math.random() * charset.length));
        }

        // Shuffle the password
        return password.split('').sort(() => Math.random() - 0.5).join('');
    }
}

module.exports = new ExhibitorController();
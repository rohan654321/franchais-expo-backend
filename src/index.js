// src/index.js - Fix initialization order
const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');

// Load env first
dotenv.config();

const database = require('./config/database');
const models = require('./models');

class AppServer {
    constructor() {
        this.app = express();
        this.port = process.env.PORT || 5000;
    }

    async initialize() {
        try {
            console.log('============================================================');
            console.log('🚀 Starting Exhibition Admin Backend');
            console.log('============================================================');
            console.log(`📁 Environment: ${process.env.NODE_ENV || 'development'}`);
            console.log(`🗄️ Database Type: ${process.env.DB_TYPE || 'postgresql'}`);
            console.log('============================================================\n');

            // STEP 1: Connect to Database
            console.log('🔗 Connecting to database...');
            await database.connect();
            console.log('✅ Database connected successfully');

            // STEP 2: Initialize Models
            console.log('\n📦 Initializing models...');
            await models.init();
            console.log('✅ Models initialized successfully');

            // STEP 3: Setup Middleware
            console.log('\n⚙️ Setting up middleware...');
            this.setupMiddleware();

            // STEP 4: Setup Routes
            console.log('\n🚀 Loading API routes...');
            this.setupRoutes();

            // STEP 5: Error Handling
            console.log('\n⚠️ Setting up error handling...');
            this.setupErrorHandling();

            // STEP 6: Start Server
            this.startServer();

        } catch (error) {
            console.error('❌ Failed to initialize application:', error);
            process.exit(1);
        }
    }

    setupMiddleware() {
        // CORS
        this.app.use(cors({
            origin: process.env.FRONTEND_URL || 'http://localhost:3000',
            credentials: true
        }));

        // JSON parser
        this.app.use(express.json());
        this.app.use(express.urlencoded({ extended: true }));

        // Static files
        const uploadsPath = path.join(__dirname, 'uploads');
        this.app.use('/uploads', express.static(uploadsPath));
        console.log(`📂 Uploads directory: ${uploadsPath}`);
    }

    setupRoutes() {
        // Health check
        this.app.get('/health', (req, res) => {
            res.json({
                status: 'ok',
                database: 'postgresql',
                timestamp: new Date().toISOString()
            });
        });

        // API Routes
        this.app.use('/api/exhibitors', require('./routes/exhibitors'));
        this.app.use('/api/auth/exhibitor', require('./routes/exhibitorAuth'));
        this.app.use('/api/auth', require('./routes/auth'));
        this.app.use('/api/exhibitorDashboard', require('./routes/exhibitorDashboard'));
        this.app.use('/api/upload', require('./routes/upload'));
        // Add more routes as needed
    }

    setupErrorHandling() {
        // 404 handler
        this.app.use((req, res) => {
            res.status(404).json({
                success: false,
                message: 'Route not found'
            });
        });

        // Global error handler
        this.app.use((err, req, res, next) => {
            console.error('Error:', err);
            res.status(err.status || 500).json({
                success: false,
                message: err.message || 'Internal server error'
            });
        });
    }

    startServer() {
        this.app.listen(this.port, () => {
            console.log('\n============================================================');
            console.log(`✅ Server running on port ${this.port}`);
            console.log(`🌐 Environment: ${process.env.NODE_ENV || 'development'}`);
            console.log(`📊 Health Check: http://localhost:${this.port}/health`);
            console.log(`🗄️ Database: PostgreSQL (Neon)`);
            console.log('============================================================\n');
        });
    }
}

// Initialize app
const server = new AppServer();
server.initialize();

module.exports = server;
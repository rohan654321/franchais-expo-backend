// config/database.js - PostgreSQL Only
require('dotenv').config();

const { Sequelize } = require('sequelize');

class Database {
    constructor() {
        this.sequelize = null;
        this._connected = false;
    }

    // ================= POSTGRESQL (Neon) =================
    async connect() {
        try {
            console.log('🔍 Connecting to PostgreSQL (Neon)...');

            // Use full connection string if provided
            let sequelize;

            if (process.env.DATABASE_URL) {
                console.log('📡 Using DATABASE_URL connection string');
                sequelize = new Sequelize(process.env.DATABASE_URL, {
                    dialect: 'postgres',
                    dialectOptions: {
                        ssl: {
                            require: true,
                            rejectUnauthorized: false
                        }
                    },
                    logging: process.env.NODE_ENV === 'development' ? console.log : false,
                    pool: {
                        max: 10,
                        min: 0,
                        acquire: 30000,
                        idle: 10000
                    },
                    define: {
                        underscored: true,
                        timestamps: true
                    }
                });
            } else {
                // Use individual connection parameters
                console.log('📡 Using individual connection parameters');
                sequelize = new Sequelize(
                    process.env.POSTGRES_DATABASE || 'neondb',
                    process.env.POSTGRES_USER || 'neondb_owner',
                    process.env.POSTGRES_PASSWORD || 'npg_Qu3EjyeBpCs6',
                    {
                        host: process.env.POSTGRES_HOST || 'ep-super-wave-ao6o0mhn-pooler.c-2.ap-southeast-1.aws.neon.tech',
                        port: parseInt(process.env.POSTGRES_PORT) || 5432,
                        dialect: 'postgres',
                        dialectOptions: {
                            ssl: {
                                require: process.env.POSTGRES_SSL === 'true',
                                rejectUnauthorized: process.env.POSTGRES_SSL_REJECT_UNAUTHORIZED === 'false' ? false : true
                            }
                        },
                        logging: process.env.NODE_ENV === 'development' ? console.log : false,
                        pool: {
                            max: 10,
                            min: 0,
                            acquire: 30000,
                            idle: 10000
                        },
                        define: {
                            underscored: true,
                            timestamps: true
                        }
                    }
                );
            }

            await sequelize.authenticate();
            console.log('✅ Connected to PostgreSQL (Neon)');

            this.sequelize = sequelize;
            this._connected = true;

            return sequelize;

        } catch (error) {
            console.error('❌ PostgreSQL connection failed:', error.message);
            throw error;
        }
    }

    // ================= GET SEQUELIZE =================
    getSequelize() {
        if (!this.sequelize) {
            throw new Error('Sequelize not initialized. Call connect() first.');
        }
        return this.sequelize;
    }

    getConnection() {
        return this.getSequelize();
    }

    // ================= STATUS =================
    isReady() {
        return this._connected;
    }

    // ================= DISCONNECT =================
    async disconnect() {
        try {
            if (this.sequelize) {
                await this.sequelize.close();
            }
            this._connected = false;
            console.log('✅ Database connections closed');
        } catch (error) {
            console.error('❌ Error disconnecting databases:', error.message);
        }
    }
}

module.exports = new Database();
import { DatabaseSync } from 'node:sqlite';
import 'dotenv/config';

/**
 * Tests the database connection using the DB_PATH variable from the .env file.
 */
function testConnection() {
    const dbPath = process.env.DB_PATH;

    if (!dbPath) {
        console.error('Error: DB_PATH is not defined in your .env file.');
        process.exit(1);
    }

    try {
        console.log(`Attempting to connect to database at: ${dbPath}`);
        const db = new DatabaseSync(dbPath);

        // Execute a basic query to verify the connection
        const result = db.prepare('SELECT 1 AS verified').get();

        if (result && result.verified === 1) {
            console.log('✅ Database connection successful and verified.');
        }
        db.close();
    } catch (err) {
        console.error('❌ Failed to connect to the database:', err.message);
    }
}

testConnection();
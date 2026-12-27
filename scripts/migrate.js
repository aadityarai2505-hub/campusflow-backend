import { openDatabase, migrate } from '../src/db.js';
const db = openDatabase();
try { migrate(db); console.log('Database migrations applied.'); } finally { db.close(); }

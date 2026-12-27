import { openDatabase, migrate } from '../src/db.js';
import { seed } from '../src/seed.js';
const db = openDatabase();
try { migrate(db); seed(db); console.log('Demo users and events are ready.'); } finally { db.close(); }

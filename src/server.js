import { openDatabase, migrate } from './db.js';
import { createApp } from './app.js';

const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('PORT must be a valid port number.');
const host = process.env.HOST || '127.0.0.1';
const db = openDatabase();
migrate(db);
const server = createApp(db);
server.listen(port, host, () => console.log(`CampusFlow API listening on http://${host}:${server.address().port}`));
function stop() {
  server.close(() => { db.close(); process.exit(0); });
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

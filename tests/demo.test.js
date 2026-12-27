import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase, migrate } from '../src/db.js';
import { seed } from '../src/seed.js';
import { createApp } from '../src/app.js';
import { runDemo } from '../scripts/demo.js';

test('the walkthrough works and can be repeated', async t => {
  const db = openDatabase(':memory:');
  migrate(db); seed(db);
  const server = createApp(db);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { await new Promise(resolve => server.close(resolve)); db.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const lines = [];
  await runDemo(base, line => lines.push(line));
  assert.ok(lines.some(line => line.includes('Harshil registered')));
  assert.ok(lines.some(line => line.includes('Harshil · confirmed')));
  await runDemo(base, line => lines.push(line));
  assert.ok(lines.some(line => line.includes('already has a seat')));
});

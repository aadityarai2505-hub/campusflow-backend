import { pathToFileURL } from 'node:url';
import { openDatabase, migrate } from '../src/db.js';
import { seed } from '../src/seed.js';
import { createApp } from '../src/app.js';

// Use a temporary database so the walkthrough never changes your saved events.
export async function quickDemo(log = console.log) {
  const db = openDatabase(':memory:');
  let server;
  try {
    migrate(db);
    seed(db);
    server = createApp(db);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const base = 'http://127.0.0.1:' + server.address().port;
    async function request(method, path, user, body) {
      const headers = {};
      if (user) headers['X-User-Id'] = user;
      if (body) headers['Content-Type'] = 'application/json';
      const response = await fetch(base + path, {
        method, headers, body: body ? JSON.stringify(body) : undefined
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || 'Request failed.');
      return result;
    }
    const hoursFromNow = hours => new Date(Date.now() + hours * 3600000).toISOString();
    const draft = await request('POST', '/events', 'aiden', {
      title: 'Campus API Workshop',
      description: 'A hands-on introduction to building an API.',
      category: 'Workshop', venue: 'SJT 201',
      startsAt: hoursFromNow(72), endsAt: hoursFromNow(74), capacity: 2
    });
    log('1. Aiden creates ' + draft.title + ' as a draft.');
    const path = '/events/' + draft.id;
    await request('POST', path + '/publish', 'aiden');
    log('2. Aiden publishes the workshop.');
    await request('PUT', path + '/save', 'harshil');
    log('3. Harshil saves the workshop.');
    const registration = await request('POST', path + '/registrations', 'harshil');
    log('4. Harshil gets a seat. Status: ' + registration.registrationStatus + '.');
    const participants = await request('GET', path + '/participants', 'aiden');
    log('5. Aiden sees: ' + participants.items.map(p => p.name + ' (' + p.status + ')').join(', '));
    log('\nDemo finished. The temporary database has been closed.');
  } finally {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    db.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  quickDemo().catch(error => {
    console.error('Demo could not finish: ' + error.message);
    process.exitCode = 1;
  });
}

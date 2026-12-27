import { pathToFileURL } from 'node:url';

// Walk through the seeded workshop using the same HTTP API as a client.
export async function runDemo(baseUrl = process.env.BASE_URL || 'http://127.0.0.1:3000', log = console.log) {
  async function request(method, path, user) {
    const response = await fetch(baseUrl.replace(/\/$/, '') + path, {
      method, headers: user ? { 'X-User-Id': user } : {}
    });
    const body = await response.json();
    if (!response.ok) {
      const error = new Error(body.error?.message || 'Request failed.');
      error.code = body.error?.code;
      throw error;
    }
    return body;
  }
  const events = await request('GET', '/events');
  log('Upcoming events');
  events.items.forEach(event => log('  ' + event.title + ' · ' + event.category));
  if (!events.items.some(event => event.id === 'web-lab')) {
    throw new Error('The sample workshop is not upcoming. Run setup with a fresh database to use this demo.');
  }
  await request('PUT', '/events/web-lab/save', 'harshil');
  log('\nHarshil saved the Web Development Lab.');
  try {
    await request('POST', '/events/web-lab/registrations', 'harshil');
    log('Harshil registered for a seat.');
  } catch (error) {
    if (error.code !== 'ALREADY_REGISTERED') throw error;
    log('Harshil already has a seat.');
  }
  const saved = await request('GET', '/me/saved', 'harshil');
  log('Harshil has ' + saved.items.length + ' saved event(s).');
  const participants = await request('GET', '/events/web-lab/participants', 'aiden');
  log('\nAiden’s participant list');
  participants.items.forEach(person => log('  ' + person.name + ' · ' + person.status));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runDemo().catch(error => {
    console.error('Demo could not finish: ' + error.message);
    console.error('Start the API with npm start and check that npm run setup has been run.');
    process.exitCode = 1;
  });
}

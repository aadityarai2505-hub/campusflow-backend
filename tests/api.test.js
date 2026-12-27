import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase, migrate } from '../src/db.js';
import { seed } from '../src/seed.js';
import { createApp } from '../src/app.js';

const fixed = new Date('2030-01-01T09:00:00.000Z');
const fullEvent = {
  title: 'Systems Workshop', description: 'Build a small service.', category: 'Workshop',
  venue: 'SJT 201', startsAt: '2030-01-03T10:00:00+05:30', endsAt: '2030-01-03T12:00:00+05:30', capacity: 1
};
async function fixture(t) {
  const db = openDatabase(':memory:');
  migrate(db); migrate(db); seed(db, fixed); seed(db, fixed);
  const server = createApp(db, { clock: () => fixed });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    db.close();
  });
  const base = 'http://127.0.0.1:' + server.address().port;
  return async (method, path, user, body) => {
    const headers = {};
    if (user) headers['X-User-Id'] = user;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: res.status === 204 ? null : await res.json() };
  };
}
async function publish(call, fields = fullEvent) {
  const draft = await call('POST', '/events', 'aiden', fields);
  assert.equal(draft.status, 201);
  const result = await call('POST', '/events/' + draft.body.id + '/publish', 'aiden');
  assert.equal(result.status, 200);
  return result.body.id;
}

test('discovery, pagination, filters and API specification', async t => {
  const call = await fixture(t);
  assert.equal((await call('GET', '/health')).body.database, true);
  const publicList = await call('GET', '/events?limit=1');
  assert.equal(publicList.body.page.total, 2);
  assert.equal(publicList.body.items.length, 1);
  assert.equal((await call('GET', '/events?category=Workshop')).body.items[0].id, 'web-lab');
  assert.equal((await call('GET', '/events?q=design')).body.items.length, 1);
  assert.equal((await call('GET', '/events?limit=0')).status, 400);
  assert.equal((await call('GET', '/events/api-draft')).status, 404);
  assert.equal((await call('GET', '/events/api-draft', 'aiden')).status, 200);
  assert.equal((await call('GET', '/openapi.json')).body.openapi, '3.0.3');
});

test('identity and organizer ownership are enforced for demo users', async t => {
  const call = await fixture(t);
  assert.equal((await call('GET', '/me')).status, 401);
  assert.equal((await call('GET', '/me', 'unknown')).status, 401);
  assert.equal((await call('GET', '/me', 'harshil')).body.name, 'Harshil');
  assert.equal((await call('POST', '/events', 'harshil', fullEvent)).status, 403);
  assert.equal((await call('PATCH', '/events/web-lab', 'riya', { title: 'Changed' })).status, 403);
  assert.equal((await call('GET', '/events/api-draft', 'riya')).status, 404);
  assert.equal((await call('GET', '/events/web-lab/participants', 'harshil')).status, 403);
  assert.equal((await call('GET', '/me/events', 'harshil')).status, 403);
});

test('draft validation, editing, publishing and deletion', async t => {
  const call = await fixture(t);
  assert.equal((await call('POST', '/events', 'aiden', { title: ' ' })).status, 400);
  assert.equal((await call('POST', '/events', 'aiden', { title: 'Bad', startsAt: '2030-02-30T10:00:00Z' })).status, 400);
  assert.equal((await call('POST', '/events', 'aiden', { ...fullEvent, capacity: -1 })).status, 400);
  assert.equal((await call('POST', '/events', 'aiden', { ...fullEvent, endsAt: fullEvent.startsAt })).status, 400);
  const draft = await call('POST', '/events', 'aiden', { title: 'Planning' });
  const path = '/events/' + draft.body.id;
  assert.equal((await call('POST', path + '/publish', 'aiden')).body.error.code, 'INCOMPLETE_EVENT');
  assert.equal((await call('PATCH', path, 'aiden', fullEvent)).status, 200);
  const published = await call('POST', path + '/publish', 'aiden');
  assert.equal(published.body.status, 'published');
  assert.equal(published.body.startsAt, '2030-01-03T04:30:00.000Z');
  assert.equal((await call('POST', path + '/publish', 'aiden')).status, 409);
  assert.equal((await call('DELETE', path, 'aiden')).status, 409);
  const disposable = await call('POST', '/events', 'aiden', { title: 'Disposable' });
  assert.equal((await call('DELETE', '/events/' + disposable.body.id, 'aiden')).status, 204);
  assert.equal((await call('GET', '/events/' + disposable.body.id, 'aiden')).status, 404);
});

test('saving, capacity, duplicate registration, cancellation and re-registration', async t => {
  const call = await fixture(t);
  const id = await publish(call);
  const path = '/events/' + id;
  assert.equal((await call('PUT', path + '/save', 'harshil')).body.saved, true);
  assert.equal((await call('PUT', path + '/save', 'harshil')).status, 200);
  assert.equal((await call('GET', '/me/saved', 'harshil')).body.items.length, 1);
  assert.equal((await call('POST', path + '/registrations', 'aiden')).body.error.code, 'OWN_EVENT');
  assert.equal((await call('POST', path + '/registrations', 'harshil')).status, 201);
  assert.equal((await call('POST', path + '/registrations', 'harshil')).body.error.code, 'ALREADY_REGISTERED');
  assert.equal((await call('POST', path + '/registrations', 'meera')).body.error.code, 'EVENT_FULL');
  assert.equal((await call('GET', path + '/participants', 'aiden')).body.items[0].name, 'Harshil');
  assert.equal((await call('DELETE', path + '/registrations/me', 'harshil')).status, 204);
  assert.equal((await call('POST', path + '/registrations', 'meera')).status, 201);
  assert.equal((await call('DELETE', path + '/participants/meera', 'riya')).status, 403);
  assert.equal((await call('DELETE', path + '/participants/meera', 'aiden')).status, 204);
  assert.equal((await call('POST', path + '/registrations', 'harshil')).status, 201);
  assert.equal((await call('GET', '/me/registrations', 'harshil')).body.items[0].status, 'confirmed');
  assert.equal((await call('DELETE', path + '/save', 'harshil')).status, 204);
  assert.equal((await call('GET', '/me/saved', 'harshil')).body.items.length, 0);
});

test('event cancellation cancels registrations and closes the event', async t => {
  const call = await fixture(t);
  const path = '/events/' + await publish(call, { ...fullEvent, capacity: 3 });
  await call('POST', path + '/registrations', 'harshil');
  assert.equal((await call('POST', path + '/cancel', 'riya')).status, 403);
  assert.equal((await call('POST', path + '/cancel', 'aiden')).body.status, 'cancelled');
  assert.equal((await call('GET', '/me/registrations', 'harshil')).body.items[0].status, 'cancelled');
  assert.equal((await call('POST', path + '/registrations', 'meera')).status, 409);
  assert.equal((await call('PATCH', path, 'aiden', { title: 'New' })).status, 409);
});

test('capacity cannot be reduced below confirmed registrations', async t => {
  const call = await fixture(t);
  const path = '/events/' + await publish(call, { ...fullEvent, capacity: 3 });
  await call('POST', path + '/registrations', 'harshil');
  await call('POST', path + '/registrations', 'meera');
  assert.equal((await call('PATCH', path, 'aiden', { capacity: 1 })).body.error.code, 'CAPACITY_CONFLICT');
  assert.equal((await call('PATCH', path, 'aiden', { capacity: 2 })).status, 200);
});

test('simultaneous requests cannot overbook the final seat', async t => {
  const call = await fixture(t);
  const path = '/events/' + await publish(call);
  const results = await Promise.all(['harshil', 'meera'].map(user =>
    call('POST', path + '/registrations', user)));
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
  const participants = await call('GET', path + '/participants', 'aiden');
  assert.equal(participants.body.items.filter(p => p.status === 'confirmed').length, 1);
});

test('an event cannot be published after its start time', async t => {
  const call = await fixture(t);
  const draft = await call('POST', '/events', 'aiden', {
    ...fullEvent, startsAt: '2029-12-30T10:00:00Z', endsAt: '2029-12-30T12:00:00Z'
  });
  assert.equal(draft.status, 201);
  const result = await call('POST', '/events/' + draft.body.id + '/publish', 'aiden');
  assert.equal(result.status, 409);
  assert.equal(result.body.error.code, 'EVENT_STARTED');
});

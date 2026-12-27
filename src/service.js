import { randomUUID } from 'node:crypto';
import { transaction } from './db.js';
import { fail } from './errors.js';

const fields = {
  title: 'title', description: 'description', category: 'category', venue: 'venue',
  startsAt: 'starts_at', endsAt: 'ends_at', capacity: 'capacity'
};
const lengths = { title: 120, description: 5000, category: 60, venue: 200 };
const isoPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/;
function timestamp(value, field) {
  if (typeof value !== 'string' || !isoPattern.test(value) || !Number.isFinite(Date.parse(value))) {
    fail(400, 'VALIDATION', field + ' must be an ISO 8601 timestamp with a timezone.');
  }
  const day = value.slice(0, 10);
  const calendar = new Date(day + 'T00:00:00Z');
  if (!Number.isFinite(calendar.getTime()) || calendar.toISOString().slice(0, 10) !== day) {
    fail(400, 'VALIDATION', field + ' must contain a valid calendar date.');
  }
  return new Date(value).toISOString();
}
function normalize(input, current = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail(400, 'VALIDATION', 'Expected a JSON object.');
  for (const key of Object.keys(input)) {
    if (!Object.hasOwn(fields, key)) fail(400, 'VALIDATION', 'Unknown event field: ' + key);
  }
  const result = { ...current };
  for (const key of Object.keys(fields)) {
    if (!Object.hasOwn(input, key)) continue;
    const value = input[key];
    if (key in lengths) {
      if (value === null && key !== 'title') { result[key] = null; continue; }
      if (typeof value !== 'string' || value.trim().length > lengths[key] || (key === 'title' && !value.trim())) {
        fail(400, 'VALIDATION', key + ' must be a valid string of at most ' + lengths[key] + ' characters.');
      }
      result[key] = value.trim() || null;
    } else if (key === 'capacity') {
      if (value !== null && (!Number.isInteger(value) || value < 1 || value > 100000)) {
        fail(400, 'VALIDATION', 'capacity must be an integer between 1 and 100000.');
      }
      result[key] = value;
    } else {
      result[key] = value === null ? null : timestamp(value, key);
    }
  }
  if (!result.title) fail(400, 'VALIDATION', 'title is required.');
  if (result.startsAt && result.endsAt && result.endsAt <= result.startsAt) {
    fail(400, 'VALIDATION', 'endsAt must be after startsAt.');
  }
  return result;
}
function complete(event, now) {
  const missing = Object.keys(fields).filter(key => !event[key]);
  if (missing.length) fail(400, 'INCOMPLETE_EVENT', 'Complete all event fields before publishing.', { missing });
  if (event.startsAt <= now) fail(409, 'EVENT_STARTED', 'The event must start in the future.');
}
const fromRow = row => row && ({
  id: row.id, ownerId: row.owner_id, organizerName: row.organizer_name,
  title: row.title, description: row.description, category: row.category, venue: row.venue,
  startsAt: row.starts_at, endsAt: row.ends_at, capacity: row.capacity, status: row.status,
  confirmedCount: row.confirmed_count, createdAt: row.created_at, updatedAt: row.updated_at
});
const eventSelect = `SELECT e.*, u.name AS organizer_name,
  (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.status = 'confirmed') AS confirmed_count
  FROM events e JOIN users u ON u.id = e.owner_id`;

export function createService(db, clock = () => new Date()) {
  const now = () => clock().toISOString();
  const user = id => id ? db.prepare('SELECT id, name, role FROM users WHERE id = ?').get(id) : null;
  function event(id) {
    const found = fromRow(db.prepare(eventSelect + ' WHERE e.id = ?').get(id));
    if (!found) fail(404, 'NOT_FOUND', 'Event not found.');
    return found;
  }
  function visible(id, actor) {
    const found = event(id);
    if (found.status === 'draft' && found.ownerId !== actor?.id) fail(404, 'NOT_FOUND', 'Event not found.');
    return found;
  }
  function owner(id, actor) {
    const found = event(id);
    if (found.ownerId !== actor.id) {
      if (found.status === 'draft') fail(404, 'NOT_FOUND', 'Event not found.');
      fail(403, 'NOT_OWNER', 'Only the organizer can manage this event.');
    }
    return found;
  }
  function organizer(actor) {
    if (actor.role !== 'organizer') fail(403, 'ORGANIZER_REQUIRED', 'An organizer account is required.');
  }
  function decorate(found, actor) {
    if (!actor) return found;
    const saved = !!db.prepare('SELECT 1 FROM saves WHERE user_id = ? AND event_id = ?').get(actor.id, found.id);
    const registration = db.prepare('SELECT status FROM registrations WHERE user_id = ? AND event_id = ?').get(actor.id, found.id);
    return { ...found, saved, registrationStatus: registration?.status || null };
  }
  function upcoming(found) {
    if (found.status !== 'published') fail(409, 'NOT_PUBLISHED', 'This event is not open.');
    if (found.startsAt <= now()) fail(409, 'EVENT_STARTED', 'This event has already started.');
  }
  function paging(query) {
    const parse = (key, fallback, min, max) => {
      const value = query.get(key);
      if (value === null) return fallback;
      if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max) {
        fail(400, 'VALIDATION', key + ' must be an integer from ' + min + ' to ' + max + '.');
      }
      return Number(value);
    };
    return { limit: parse('limit', 20, 1, 100), offset: parse('offset', 0, 0, 1000000) };
  }
  function list(query, actor, own = false) {
    const { limit, offset } = paging(query);
    const clauses = [], args = [];
    if (own) { organizer(actor); clauses.push('e.owner_id = ?'); args.push(actor.id); }
    else { clauses.push("e.status = 'published'", 'e.starts_at > ?'); args.push(now()); }
    if (query.get('q')) { clauses.push("instr(lower(e.title || ' ' || coalesce(e.description, '')), lower(?)) > 0"); args.push(query.get('q').slice(0, 120)); }
    if (query.get('category')) { clauses.push('lower(e.category) = lower(?)'); args.push(query.get('category').slice(0, 60)); }
    if (own && query.get('status')) {
      if (!['draft','published','cancelled'].includes(query.get('status'))) fail(400, 'VALIDATION', 'Invalid status.');
      clauses.push('e.status = ?'); args.push(query.get('status'));
    }
    const where = ' WHERE ' + clauses.join(' AND ');
    const total = db.prepare('SELECT COUNT(*) AS n FROM events e' + where).get(...args).n;
    const rows = db.prepare(eventSelect + where + ' ORDER BY e.starts_at IS NULL, e.starts_at, e.id LIMIT ? OFFSET ?').all(...args, limit, offset);
    return { items: rows.map(row => decorate(fromRow(row), actor)), page: { limit, offset, total } };
  }
  function create(actor, input) {
    organizer(actor);
    const data = normalize(input);
    const id = randomUUID(), stamp = now();
    db.prepare(`INSERT INTO events (id, owner_id, title, description, category, venue, starts_at, ends_at, capacity, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)`).run(id, actor.id, data.title, data.description ?? null, data.category ?? null,
        data.venue ?? null, data.startsAt ?? null, data.endsAt ?? null, data.capacity ?? null, stamp, stamp);
    return event(id);
  }
  function update(actor, id, input) {
    return transaction(db, () => {
      const found = owner(id, actor);
      if (found.status === 'cancelled') fail(409, 'EVENT_CANCELLED', 'Cancelled events cannot be edited.');
      if (found.status === 'published' && found.startsAt <= now()) fail(409, 'EVENT_STARTED', 'Started events cannot be edited.');
      const data = normalize(input, found);
      if (found.status === 'published') {
        complete(data, now());
        if (data.capacity < found.confirmedCount) fail(409, 'CAPACITY_CONFLICT', 'Capacity cannot be below confirmed registrations.');
      }
      db.prepare(`UPDATE events SET title=?, description=?, category=?, venue=?, starts_at=?, ends_at=?, capacity=?, updated_at=? WHERE id=?`)
        .run(data.title, data.description ?? null, data.category ?? null, data.venue ?? null, data.startsAt ?? null, data.endsAt ?? null, data.capacity ?? null, now(), id);
      return event(id);
    });
  }
  function publish(actor, id) {
    return transaction(db, () => {
      const found = owner(id, actor);
      if (found.status !== 'draft') fail(409, 'INVALID_STATE', 'Only drafts can be published.');
      complete(found, now());
      db.prepare("UPDATE events SET status = 'published', updated_at = ? WHERE id = ?").run(now(), id);
      return event(id);
    });
  }
  function cancelEvent(actor, id) {
    return transaction(db, () => {
      const found = owner(id, actor);
      if (found.status === 'cancelled') return found;
      if (found.status !== 'published') fail(409, 'INVALID_STATE', 'Only published events can be cancelled.');
      db.prepare("UPDATE events SET status = 'cancelled', updated_at = ? WHERE id = ?").run(now(), id);
      db.prepare("UPDATE registrations SET status = 'cancelled', updated_at = ? WHERE event_id = ? AND status = 'confirmed'").run(now(), id);
      return event(id);
    });
  }
  function deleteDraft(actor, id) {
    return transaction(db, () => {
      const found = owner(id, actor);
      if (found.status !== 'draft') fail(409, 'INVALID_STATE', 'Only drafts can be deleted.');
      db.prepare('DELETE FROM events WHERE id = ?').run(id);
    });
  }
  function save(actor, id) {
    return transaction(db, () => {
      const found = visible(id, actor);
      upcoming(found);
      db.prepare('INSERT OR IGNORE INTO saves (user_id, event_id, created_at) VALUES (?, ?, ?)').run(actor.id, id, now());
      return decorate(found, actor);
    });
  }
  function unsave(actor, id) {
    db.prepare('DELETE FROM saves WHERE user_id = ? AND event_id = ?').run(actor.id, id);
  }
  function register(actor, id) {
    return transaction(db, () => {
      const found = visible(id, actor);
      upcoming(found);
      if (found.ownerId === actor.id) fail(409, 'OWN_EVENT', 'The organizer cannot register for their own event.');
      const previous = db.prepare('SELECT status FROM registrations WHERE user_id = ? AND event_id = ?').get(actor.id, id);
      if (previous?.status === 'confirmed') fail(409, 'ALREADY_REGISTERED', 'You are already registered.');
      if (found.confirmedCount >= found.capacity) fail(409, 'EVENT_FULL', 'This event is full.');
      const stamp = now();
      db.prepare(`INSERT INTO registrations (user_id, event_id, status, created_at, updated_at) VALUES (?, ?, 'confirmed', ?, ?)
        ON CONFLICT(user_id, event_id) DO UPDATE SET status = 'confirmed', updated_at = excluded.updated_at`).run(actor.id, id, stamp, stamp);
      return decorate(event(id), actor);
    });
  }
  function cancelRegistration(actor, id, participantId) {
    return transaction(db, () => {
      const managing = participantId !== undefined;
      const targetId = participantId ?? actor.id;
      const found = managing ? owner(id, actor) : visible(id, actor);
      if (!managing && found.status === 'published' && found.startsAt <= now()) {
        fail(409, 'EVENT_STARTED', 'Registration cannot be cancelled after the event starts.');
      }
      const previous = db.prepare('SELECT status FROM registrations WHERE user_id = ? AND event_id = ?').get(targetId, id);
      if (!previous) fail(404, 'NOT_FOUND', 'Registration not found.');
      db.prepare("UPDATE registrations SET status = 'cancelled', updated_at = ? WHERE user_id = ? AND event_id = ?").run(now(), targetId, id);
    });
  }
  function participants(actor, id) {
    owner(id, actor);
    return db.prepare(`SELECT u.id, u.name, r.status, r.created_at AS createdAt, r.updated_at AS updatedAt
      FROM registrations r JOIN users u ON u.id = r.user_id WHERE r.event_id = ? ORDER BY r.created_at, u.id`).all(id);
  }
  function saved(actor) {
    return db.prepare(eventSelect + ' JOIN saves s ON s.event_id = e.id WHERE s.user_id = ? ORDER BY s.created_at DESC, e.id')
      .all(actor.id).map(row => decorate(fromRow(row), actor));
  }
  function registrations(actor) {
    const rows = db.prepare('SELECT event_id, status, created_at, updated_at FROM registrations WHERE user_id = ? ORDER BY created_at DESC').all(actor.id);
    return rows.map(r => ({ status: r.status, createdAt: r.created_at, updatedAt: r.updated_at, event: decorate(event(r.event_id), actor) }));
  }
  return { user, visible, list, create, update, publish, cancelEvent, deleteDraft, save, unsave, register, cancelRegistration, participants, saved, registrations, decorate };
}

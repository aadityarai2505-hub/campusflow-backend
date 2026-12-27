import { transaction } from './db.js';

export function seed(db, now = new Date()) {
  const stamp = now.toISOString();
  const later = hours => new Date(now.getTime() + hours * 3600000).toISOString();
  transaction(db, () => {
    const user = db.prepare('INSERT OR IGNORE INTO users (id, name, role) VALUES (?, ?, ?)');
    for (const row of [
      ['harshil', 'Harshil', 'student'], ['meera', 'Meera', 'student'],
      ['aiden', 'Aiden', 'organizer'], ['riya', 'Riya', 'organizer']
    ]) user.run(...row);
    const event = db.prepare(`INSERT OR IGNORE INTO events
      (id, owner_id, title, description, category, venue, starts_at, ends_at, capacity, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const row of [
      ['web-lab', 'aiden', 'Web Development Lab', 'Build a small web app with the chapter team.', 'Workshop', 'SJT 216', later(72), later(74), 40, 'published'],
      ['design-night', 'riya', 'Design Critique Night', 'Bring a design in progress for friendly feedback.', 'Community', 'PRP 103', later(96), later(98), 25, 'published'],
      ['api-draft', 'aiden', 'API Build Session', 'A hands-on backend session in planning.', 'Workshop', 'TT 204', later(120), later(122), 30, 'draft']
    ]) event.run(...row, stamp, stamp);
  });
}

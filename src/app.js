import http from 'node:http';
import { createService } from './service.js';
import { ApiError, fail } from './errors.js';
import { openapi } from './openapi.js';

function readJson(req) {
  if (!req.headers['content-type']?.toLowerCase().startsWith('application/json')) {
    fail(415, 'CONTENT_TYPE', 'Send application/json.');
  }
  return new Promise((resolve, reject) => {
    let size = 0, chunks = [], tooLarge = false;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > 65536) { tooLarge = true; chunks = []; }
      else if (!tooLarge) chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) { reject(new ApiError(413, 'BODY_TOO_LARGE', 'Request body exceeds 64 KB.')); return; }
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new ApiError(400, 'INVALID_JSON', 'Request body must be valid JSON.')); }
    });
    req.on('error', reject);
  });
}
function send(res, status, body) {
  if (status === 204) { res.writeHead(status).end(); return; }
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

export function createApp(db, { clock } = {}) {
  const service = createService(db, clock);
  const routes = [
    ['GET', /^\/health$/, false, false, () => [200, { status: 'ok', database: db.prepare('SELECT 1 AS ok').get().ok === 1 }]],
    ['GET', /^\/openapi\.json$/, false, false, () => [200, openapi]],
    ['GET', /^\/me$/, true, false, ({ actor }) => [200, actor]],
    ['GET', /^\/events$/, false, false, ({ query, actor }) => [200, service.list(query, actor)]],
    ['POST', /^\/events$/, true, true, ({ actor, body }) => [201, service.create(actor, body)]],
    ['GET', /^\/events\/([^/]+)$/, false, false, ({ actor, parts }) => [200, service.decorate(service.visible(parts[0], actor), actor)]],
    ['PATCH', /^\/events\/([^/]+)$/, true, true, ({ actor, parts, body }) => [200, service.update(actor, parts[0], body)]],
    ['DELETE', /^\/events\/([^/]+)$/, true, false, ({ actor, parts }) => { service.deleteDraft(actor, parts[0]); return [204]; }],
    ['POST', /^\/events\/([^/]+)\/publish$/, true, false, ({ actor, parts }) => [200, service.publish(actor, parts[0])]],
    ['POST', /^\/events\/([^/]+)\/cancel$/, true, false, ({ actor, parts }) => [200, service.cancelEvent(actor, parts[0])]],
    ['PUT', /^\/events\/([^/]+)\/save$/, true, false, ({ actor, parts }) => [200, service.save(actor, parts[0])]],
    ['DELETE', /^\/events\/([^/]+)\/save$/, true, false, ({ actor, parts }) => { service.unsave(actor, parts[0]); return [204]; }],
    ['POST', /^\/events\/([^/]+)\/registrations$/, true, false, ({ actor, parts }) => [201, service.register(actor, parts[0])]],
    ['DELETE', /^\/events\/([^/]+)\/registrations\/me$/, true, false, ({ actor, parts }) => { service.cancelRegistration(actor, parts[0]); return [204]; }],
    ['GET', /^\/events\/([^/]+)\/participants$/, true, false, ({ actor, parts }) => [200, { items: service.participants(actor, parts[0]) }]],
    ['DELETE', /^\/events\/([^/]+)\/participants\/([^/]+)$/, true, false, ({ actor, parts }) => { service.cancelRegistration(actor, parts[0], parts[1]); return [204]; }],
    ['GET', /^\/me\/events$/, true, false, ({ actor, query }) => [200, service.list(query, actor, true)]],
    ['GET', /^\/me\/saved$/, true, false, ({ actor }) => [200, { items: service.saved(actor) }]],
    ['GET', /^\/me\/registrations$/, true, false, ({ actor }) => [200, { items: service.registrations(actor) }]]
  ];
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const pathname = url.pathname.replace(/\/+$/, '') || '/';
      const matches = routes.filter(([, pattern]) => pattern.test(pathname));
      const route = matches.find(([method]) => method === req.method);
      if (!route) {
        if (matches.length) {
          res.setHeader('Allow', matches.map(([method]) => method).join(', '));
          fail(405, 'METHOD_NOT_ALLOWED', 'Method not allowed.');
        }
        fail(404, 'NOT_FOUND', 'Route not found.');
      }
      const [, pattern, needsActor, needsBody, handler] = route;
      const identity = req.headers['x-user-id'];
      const actor = identity ? service.user(identity) : null;
      if ((identity && !actor) || (needsActor && !actor)) fail(401, 'IDENTITY_REQUIRED', 'Provide a known X-User-Id.');
      let parts;
      try { parts = pathname.match(pattern).slice(1).map(decodeURIComponent); }
      catch { fail(400, 'INVALID_PATH', 'Invalid path encoding.'); }
      const body = needsBody ? await readJson(req) : undefined;
      const [status, result] = handler({ actor, body, parts, query: url.searchParams });
      send(res, status, result);
    } catch (error) {
      if (error instanceof ApiError) {
        const { code, message, details } = error;
        send(res, error.status, { error: { code, message, ...(details ? { details } : {}) } });
      } else {
        console.error('Request failed:', error);
        send(res, 500, { error: { code: 'INTERNAL', message: 'An unexpected error occurred.' } });
      }
    }
  });
}

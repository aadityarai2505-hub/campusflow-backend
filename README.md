# CampusFlow API

CampusFlow is a backend for campus event discovery and management. Students can find, save and register for events. Chapter organizers can prepare drafts, publish events and track participants.

## Quick start

Use Node.js **22.13 or newer**. Node 24 is recommended. The project uses built-in Node modules and SQLite, so there are no third-party packages to install. Some Node versions print an experimental SQLite warning.

```sh
npm run setup
npm start
```

The API listens at [http://127.0.0.1:3000](http://127.0.0.1:3000). Open [the OpenAPI specification](http://127.0.0.1:3000/openapi.json) or [health check](http://127.0.0.1:3000/health) in a browser.

`setup` applies migrations and inserts demo users and events. It can be run again without duplicating the seed data. Starting the server also applies any pending migrations. For an empty database, run `npm run migrate` instead of setup.

## Try the two workflows

The seed includes students `harshil` and `meera`, and organizers `aiden` and `riya`. The local demo selects a user with the `X-User-Id` header. This is **not production authentication**. Keep the demo on a trusted local machine.

Discover upcoming events, then save and register for the seeded workshop.

```sh
curl http://127.0.0.1:3000/events
curl -X PUT http://127.0.0.1:3000/events/web-lab/save -H "X-User-Id: harshil"
curl -X POST http://127.0.0.1:3000/events/web-lab/registrations -H "X-User-Id: harshil"
curl http://127.0.0.1:3000/me/registrations -H "X-User-Id: harshil"
```

As Aiden, list your events and see who registered for the workshop.

```sh
curl http://127.0.0.1:3000/me/events -H "X-User-Id: aiden"
curl http://127.0.0.1:3000/events/web-lab/participants -H "X-User-Id: aiden"
```

On Windows PowerShell, use `curl.exe` for the commands above or use `Invoke-RestMethod`:

```powershell
Invoke-RestMethod http://127.0.0.1:3000/events
Invoke-RestMethod http://127.0.0.1:3000/me -Headers @{ 'X-User-Id' = 'harshil' }
```

See [API guide](docs/API.md) for creating and publishing your own event, all routes and error examples. The machine-readable OpenAPI 3.0 document is served at `/openapi.json`.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port |
| `HOST` | `127.0.0.1` | Listening address |
| `DB_PATH` | `./data/campusflow.sqlite` | SQLite file path, relative to the working directory |

Variables can be set in your shell. To use a file, copy `.env.example` to `.env` and run `node --env-file=.env src/server.js`. Run setup with the same environment, for example `node --env-file=.env scripts/setup.js`. The npm scripts do not automatically read `.env`.

## Tests

```sh
npm test
```

Tests start an HTTP server with an isolated in-memory database. They cover discovery, identity and ownership rules, draft publishing, validation, saves, registration limits, cancellation and participant management.

## Deployment status

This is a local, single-instance demonstration. A public deployment is not included. The demo identity header must be replaced with a verified identity provider before exposing the API to real users. A hosted deployment also needs a persistent volume for the SQLite file. See [DESIGN.md](DESIGN.md) for trade-offs and next steps.

## Project map

- `src/app.js` — HTTP routes and JSON responses
- `src/service.js` — event and registration rules
- `src/db.js` and `migrations/` — database setup and migrations
- `src/openapi.js` — API specification
- `scripts/` and `src/seed.js` — setup and sample data
- `tests/` — integration tests
- [DESIGN.md](DESIGN.md) and [AI_USE.md](AI_USE.md) — design notes and AI disclosure

# CampusFlow

Campus events are easier to join when the details are in one place. CampusFlow is an API that helps students find workshops, save them for later and reserve a seat. Organizers can prepare an event, publish it and see who signed up.

This repository contains the backend. There is no separate website to open.

## See it work in one command

From this project folder, run:

```sh
node scripts/quick-demo.js
```

The walkthrough starts a temporary API and database, creates a workshop, publishes it, registers Harshil and shows Aiden the participant list. It shuts down when finished. You don't need a second terminal or an available port 3000.

You should see something like:

```text
1. Aiden creates Campus API Workshop as a draft.
2. Aiden publishes the workshop.
3. Harshil saves the workshop.
4. Harshil gets a seat. Status: confirmed.
5. Aiden sees: Harshil (confirmed)
```

## Get it running

You’ll need Node.js **22.13 or newer**. Node 24 is a good choice. The project uses Node’s built-in HTTP server and SQLite support, so there are no third-party packages to install. Depending on your Node version, SQLite may print an experimental warning.

```sh
npm run setup
npm start
```

Setup creates the database and adds a few example users and events. Starting the server applies any pending migrations. The API is now at [http://127.0.0.1:3000](http://127.0.0.1:3000).

Try [the health check](http://127.0.0.1:3000/health) or open [the OpenAPI document](http://127.0.0.1:3000/openapi.json). The latter describes the available routes and their request and response formats.

## Try the running API

With the server running in one terminal, open another terminal in this folder and run:

```sh
npm run demo
```

The walkthrough finds upcoming events, saves the Web Development Lab for Harshil, registers him and then shows Aiden’s participant list. It makes those changes in your local demo database. Running it again reuses the existing save and registration.

You can also make the requests yourself:

```sh
curl http://127.0.0.1:3000/events
curl -X PUT http://127.0.0.1:3000/events/web-lab/save -H "X-User-Id: harshil"
curl -X POST http://127.0.0.1:3000/events/web-lab/registrations -H "X-User-Id: harshil"
curl http://127.0.0.1:3000/events/web-lab/participants -H "X-User-Id: aiden"
```

On Windows, use `curl.exe` or PowerShell’s `Invoke-RestMethod`. The other demo users are `meera` and `riya`. See [the API guide](docs/API.md) for creating a draft and publishing it.

## A note about identity

The `X-User-Id` header selects a seeded user for local exercises. Anyone using the demo can select any of those users. It does **not** verify identity, so this version should stay on a trusted local machine. A public service would need a verified identity provider and account provisioning.

## Settings

| Variable | Default | What it controls |
| --- | --- | --- |
| `PORT` | `3000` | API port |
| `HOST` | `127.0.0.1` | Listening address |
| `DB_PATH` | `./data/campusflow.sqlite` | Database file |
| `BASE_URL` | `http://127.0.0.1:3000` | Server used by the demo script |

Set variables in your shell, or copy `.env.example` to `.env` and use `node --env-file=.env scripts/setup.js` followed by `node --env-file=.env src/server.js`. The npm scripts do not load `.env` automatically.

## Tests and design

```sh
npm test
```

The tests use an isolated in-memory database and make real HTTP requests. They cover publishing, ownership, saves, registration limits, cancellation and the walkthrough.

Read [DESIGN.md](DESIGN.md) for the data model and trade-offs, [docs/API.md](docs/API.md) for the route guide, and [AI_USE.md](AI_USE.md) for the AI disclosure. This is a local, single-instance demo. A hosted version would also need persistent database storage and verified accounts.

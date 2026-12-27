# Design notes

## Goals and assumptions

Students need one place to discover upcoming events, bookmark interesting ones and register. Organizers need private drafts, a publish step, a participant list and a way to cancel registrations. A person with the organizer role can also save and register for another organizer's event.

The first version assumes one campus, one organizer per event and one seat per person. Categories are free text. Times are sent with an explicit timezone and stored in UTC. The API does not send notifications or process payments.

## Architecture

```text
HTTP client → Node HTTP router → event service → SQLite
                     ↘ OpenAPI document
```

The router handles HTTP methods, JSON and response codes. The service owns the event lifecycle and registration rules. The database module opens SQLite and applies ordered SQL migrations. Keeping these pieces separate lets tests create an in-memory database and call the real HTTP API.

Node's built-in HTTP and SQLite modules keep setup small and avoid external services for a local demo. Synchronous SQLite calls are suitable for this small, single-process application. A larger deployment would need an asynchronous database layer and a shared database such as PostgreSQL.

## Data model

| Table | Purpose |
| --- | --- |
| `users` | Demo users with student or organizer roles |
| `events` | Organizer, event details, capacity and lifecycle status |
| `saves` | One bookmark per user and event |
| `registrations` | One current registration record per user and event, with a status |
| `schema_migrations` | Names of applied SQL migrations |

An event belongs to one user. Saves and registrations use a composite primary key of user and event. Foreign keys link records. An index on event status and start time supports discovery, and an index on registrations supports seat counts.

## Lifecycle and rules

- A draft needs a title. Other fields can be filled in later. Only its owner can view or edit it.
- Publishing requires every event field, a future start time, an end after the start and a positive capacity.
- Discovery returns future published events. An event can be found by text or category.
- Students can save or register for an upcoming published event. Duplicate registrations and full events return a conflict.
- Registration and capacity checks run in a database transaction. A cancelled registration can be confirmed again if a seat is available.
- Organizers can edit their own upcoming events. Capacity cannot fall below confirmed registrations.
- A published event can be cancelled. Confirmed registrations then become cancelled. Drafts can be deleted.
- Participants can cancel before the event starts. The owner can cancel a participant's registration. Cancelled records remain available in history.

## API and identity

The API uses JSON and ordinary HTTP status codes. See [docs/API.md](docs/API.md) and the OpenAPI document at `/openapi.json`.

For local exercises, `X-User-Id` selects a seeded user. The server looks up the role and applies ownership rules. Anyone with access to the demo can select any seeded identity, so this mechanism is unsuitable for a public service. A production version needs verified identity and account provisioning before real student data is collected.

## Operations and limitations

SQLite is stored in a local file with write-ahead logging. Keep the database on persistent storage and back it up using SQLite-aware tooling. Run one application instance against the file for this version. Migrations are applied at startup, and the seed script is optional.

The API returns participant names and IDs only to the event owner. A production rollout would also need account lifecycle management, monitoring, retention policies, and a way to notify participants when events change. Those are outside this local prototype.

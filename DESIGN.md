# How CampusFlow works

## The problem

Harshil wants to find a workshop and keep a list of events he might attend. Aiden needs somewhere to prepare an event before announcing it, then a reliable list of participants. Both should be looking at the same event information.

The first version assumes one campus, one organizer per event and one seat per person. Categories are free text. Clients send timestamps with a timezone, and the API stores them in UTC. Payments and notifications are outside the current scope.

## Architecture

```text
HTTP request → Node router → event service → SQLite
                    ↘ OpenAPI document
```

`src/app.js` handles routes and JSON. `src/service.js` makes the decisions about publishing, ownership and seats. `src/db.js` opens the database and applies the SQL files in `migrations/`.

I chose Node’s built-in HTTP and SQLite modules to keep the project easy to run on a laptop. Synchronous database calls keep the small demo straightforward. For a busy campus-wide service, I’d move to a shared database and an asynchronous data layer.

## Data model

| Table | Why it exists |
| --- | --- |
| `users` | Holds demo students and organizers |
| `events` | Holds the owner, event details, capacity and status |
| `saves` | Connects a user to an event they bookmarked |
| `registrations` | Tracks whether a user’s seat is confirmed or cancelled |
| `schema_migrations` | Records which SQL migrations have run |

Saves and registrations each have a unique user-and-event pair. That prevents duplicate rows. The event’s confirmed seat count is calculated from registrations, so there is no separate counter to keep in sync.

## Decisions worth calling out

- **Drafts stay private.** Aiden can start with a title and fill in the venue, time and capacity later. Publishing checks that the details are complete and the event is in the future.
- **The last seat matters.** Checking capacity and inserting a registration happen in one database transaction. Two students trying for the last seat cannot both get it.
- **Cancellation keeps a record.** A cancelled registration remains in the history. A student can register again if there is still room. Cancelling an event also cancels its confirmed registrations.
- **Ownership is checked in the service.** An organizer can manage their own events and view their participant lists. A student cannot publish an event.

## Identity and deployment

For the local demo, `X-User-Id` selects a seeded user. The server looks up the role, but the header itself proves nothing about who is making the request. Verified accounts are needed before collecting real student data.

SQLite lives in a local file. Run one application instance with persistent storage for this version. A production rollout would also need account management, monitoring, backups and a plan for notifying students when events change.

# API guide

Base URL for local use is `http://127.0.0.1:3000`. All request and response bodies use JSON. Send `Content-Type: application/json` for event creation and editing. The OpenAPI 3.0 document is available at `GET /openapi.json`.

## Demo identity

Public discovery does not require an identity. For personal and organizer actions, send `X-User-Id` with a seeded user ID. The seed provides `harshil`, `meera`, `aiden` and `riya`.

This header is a local demonstration mechanism. It does not verify a person's identity and must not be used for real accounts.

## Routes

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | Public | Check API and database |
| GET | `/openapi.json` | Public | Read API specification |
| GET | `/me` | Demo user | Get current user |
| GET | `/events` | Public | Discover upcoming published events |
| GET | `/events/{id}` | Public or owner | Read an event or an owned draft |
| POST | `/events` | Organizer | Create a draft |
| PATCH | `/events/{id}` | Owner | Edit a draft or upcoming published event |
| DELETE | `/events/{id}` | Owner | Delete a draft |
| POST | `/events/{id}/publish` | Owner | Publish a complete future event |
| POST | `/events/{id}/cancel` | Owner | Cancel a published event |
| PUT | `/events/{id}/save` | Demo user | Bookmark an upcoming event |
| DELETE | `/events/{id}/save` | Demo user | Remove a bookmark |
| POST | `/events/{id}/registrations` | Demo user | Reserve one seat |
| DELETE | `/events/{id}/registrations/me` | Demo user | Cancel your registration |
| GET | `/events/{id}/participants` | Owner | List participant records and statuses |
| DELETE | `/events/{id}/participants/{userId}` | Owner | Cancel a participant's registration |
| GET | `/me/events` | Organizer | List your organized events |
| GET | `/me/saved` | Demo user | List saved events |
| GET | `/me/registrations` | Demo user | List your registration history |

`GET /events` and `GET /me/events` accept `q`, `category`, `limit` (1–100, default 20) and `offset` (default 0). The organizer list also accepts `status` with `draft`, `published` or `cancelled`. Lists return `items` and, for paginated event lists, a `page` object with `limit`, `offset` and `total`.

## Create and publish

Create a draft as Aiden. The response contains its generated `id`.

```sh
curl -X POST http://127.0.0.1:3000/events \
  -H "X-User-Id: aiden" \
  -H "Content-Type: application/json" \
  -d '{"title":"API Workshop","description":"Build a small API together.","category":"Workshop","venue":"SJT 201","startsAt":"2035-03-12T10:00:00+05:30","endsAt":"2035-03-12T12:00:00+05:30","capacity":30}'
```

Replace `EVENT_ID` with that response's ID. Use a future date when creating your own example.

```sh
curl -X POST http://127.0.0.1:3000/events/EVENT_ID/publish -H "X-User-Id: aiden"
curl -X POST http://127.0.0.1:3000/events/EVENT_ID/registrations -H "X-User-Id: harshil"
curl http://127.0.0.1:3000/events/EVENT_ID/participants -H "X-User-Id: aiden"
```

Drafts may contain only a title. Publishing requires title, description, category, venue, start, end and capacity. Timestamps must include a timezone. Responses normalize them to UTC. An end must be later than the start. Capacity must be an integer between 1 and 100,000.

## Response behavior

- Creation and registration return `201`. Reads and updates return `200`. Successful deletes return `204`.
- Errors have the shape `{"error":{"code":"EVENT_FULL","message":"This event is full."}}`.
- `400` means invalid input, `401` means a missing or unknown demo identity, `403` means the action is not permitted, and `404` means the resource is absent or a draft is not visible.
- `409` means the current event or registration state conflicts with the action, such as a full event or duplicate registration.
- Saves and removal of saves are idempotent. A duplicate confirmed registration returns `409`. Cancelled registrations remain in the history.
- Cancelling an event also cancels its confirmed registrations. Saved events remain visible in the saved list with their cancelled status.

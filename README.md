# Little Haven: The Last Bloom

A village-restoration game.  

<img width="1684" height="939" alt="image" src="https://github.com/user-attachments/assets/e27e8cb0-c4aa-46b6-86e3-85644566c055" />

<img width="1696" height="958" alt="image" src="https://github.com/user-attachments/assets/57a0d67f-81d8-48b6-ae40-8cf502a96921" />

PPT link: https://canva.link/kjptltewehlbbi7 

Tech stack:  
-> The browser (HTML Canvas + JavaScript) renders and animates.  
-> ASP.NET Core (.NET 10) API is the **authoritative** owner of every rule, timer, inventory count, quest step,
repair, score and completion flag.  
-> State is persisted using SQLite.  

## Run locally:
From root directory, run:
```bash
dotnet build
dotnet run --project src/LittleHaven.Api --urls http://localhost:5123
```

## Run using Podman:
From root directory, run:
```bash
dotnet publish src/LittleHaven.Api -c Release -o publish
podman build --pull=never -t localhost/little-haven:dev -f Containerfile .
podman volume create little-haven-data
podman run -d --name little-haven -p 127.0.0.1:5124:8080 -v little-haven-data:/data localhost/little-haven:dev
curl http://localhost:5124/healthz
```

## Gameplay summary:  
Part 1: Cinematic intro.  
Part 2: Playable game  
4 levels.  
Every level comprises some tasks which revives the village gradually (reflected visually).  
Part 3: Free play  

## Controls

| Key | Action |
|---|---|
| **W A S D** / arrow keys | Move |
| **E** | Interact with what's nearby: plant, water, chop, mine, harvest, sell, talk, repair, buy milk, feed the cat |
| **1** / **2** | In the seed picker: carrot / strawberry |
| **H** or the **?** button | Hint |
| **J** | Journal |
| **Q** | Expand or collapse the quest panel |
| **M** or the ♪ button | Mute or unmute (remembered in `localStorage`) |
| **Esc** | Pause menu (Home screen / New Game / Resume); in the intro it skips the cinematic |
| **E**, **Space**, **Enter**, click | Advance dialogue, intro captions and the level-cleared window |

## Tests

```bash
dotnet test
```

There are 28 xUnit tests. They host the real API in memory (`WebApplicationFactory`) with a manual clock and a temp
SQLite database, and drive it over HTTP with a scripted player that walks real corridors. They cover the quest gate,
intro gate, exact 120 s / 300 s crop timers, harvest without coins, shop-only coins, forest-only seeds, stone
cooldown, flower regrowth, the first-sale checklist, the full story with NPC order and exact repair costs, cat
lock / 3 feeds / gentle hunger, hint success/validation/timeout without mutation, malformed and blocked moves,
replay protection, repair refusals that name the missing resources, concurrent sells, unknown sessions, restart persistence, v1-to-v2 migration, and importing legacy JSON saves into SQLite.

## Flow diagram

<img width="5400" height="9456" alt="image" src="https://github.com/user-attachments/assets/d2b5fdba-037a-4ee8-aeaa-14d6e934ce9e" />


## API

| Method & path | Purpose |
|---|---|
| `GET /healthz` | Liveness: `{"status":"healthy"}` |
| `GET /api/world` | Map size, objects, solids, zones |
| `POST /api/sessions` | New Game: creates a separate session (existing ones are kept) → 201 |
| `GET /api/sessions/latest` | Most recently saved session (title-screen Continue) |
| `GET /api/sessions/{id}` | Authoritative state: `sessionId, playerPosition, inventory, coins, plots` (with timestamps / `readyAt`), `trees, flowers, stones, repairedBuildings, activeQuest, heartwoodStage, cat, mode, outcome, score, journal`… |
| `POST /api/sessions/{id}/actions` | Apply one action → `{ requestId, events, state }` |
| `POST /api/sessions/{id}/freeplay` | From a completed session, create a linked free-play session → 201 |
| `POST /api/sessions/{id}/hint[?mode=success\|validation\|timeout]` | Read-only hint with fallback |  

## API Request-Response examples
### 4.1 Health

```http
GET /healthz
```
```json
{ "status": "healthy" }
```

### 4.2 Create a session

```http
POST /api/sessions
```
`201 Created`, with `Location: /api/sessions/<sessionId>`. Abridged body:
```json
{
  "sessionId": "2262d31fe030470ba6ca7446f6ded332",
  "parentSessionId": null,
  "schemaVersion": 2,
  "mode": "story",
  "outcome": "in_progress",
  "introComplete": false,
  "heartwoodVisited": false,
  "activeQuestId": null,
  "activeQuest": null,
  "coins": 0,
  "inventory": { "carrot": 0, "strawberry": 0, "wood": 0, "stone": 0, "flower": 0, "treeSeed": 0, "flowerSeed": 0, "milk": 0, "catFriendship": 0, "coins": 0 },
  "playerPosition": { "x": 14, "y": 234, "facing": "right", "moving": false },
  "plots": [ { "id": "plot-1", "cropType": null, "plantedAt": null, "wateredAt": null, "readyAt": null, "status": "empty", "remainingSeconds": 0 } ],
  "repairs": { "bakery": { "cost": { "wood": 3, "stone": 2, "coins": 30, "flowers": 0 }, "repaired": false, "canRepair": false, "lockedReason": "..." } },
  "serverTime": "2026-12-15T09:18:56.847Z",
  "journal": []
}
```

### 4.3 Apply an action

Every action needs a unique, client-generated `actionId`. It can be 1–64 characters long, using letters, digits and `_ . : -`.

```http
POST /api/sessions/2262d31fe030470ba6ca7446f6ded332/actions
Content-Type: application/json

{ "actionId": "a-m4x1-0-k3j9qz", "type": "PLANT", "targetId": "plot-1", "cropType": "carrot", "x": 272, "y": 180 }
```
`200 OK`:
```json
{
  "requestId": "req-25c79a00ce9c4e5a",
  "events": [ { "kind": "toast", "text": "Planted a carrot. Water it to start it growing.", "speaker": null, "target": "plot-1", "amount": null } ],
  "state": { "sessionId": "2262d31fe030470ba6ca7446f6ded332", "activeQuestId": "learn_the_land", "plots": [ { "id": "plot-1", "cropType": "carrot", "status": "planted" } ] }
}
```
`state` is abridged here; it is the same full object returned by `GET /api/sessions/{id}`.

Action types: `INTRO_COMPLETE`, `MOVE` (`x`, `y`, optional `facing`), `PLANT` (`targetId`, `cropType`), `WATER`, `CHOP`, `REPLANT`, `MINE`, `HARVEST`, `SELL` (`item`, `quantity` or `all`), `TALK`, `REPAIR`, `BUY_MILK`, `FEED_CAT`.

### 4.4 Rejected action (error shape)

```http
POST /api/sessions/2262d31fe030470ba6ca7446f6ded332/actions
{ "actionId": "a-2", "type": "MOVE", "x": 300, "y": 212 }
```
`422 Unprocessable Entity`:
```json
{
  "error": {
    "code": "BLOCKED_MOVE",
    "message": "Something solid is in the way.",
    "requestId": "req-6a8d4160655c44dd",
    "traceId": "5250b87b83c050b49382eafe73706145",
    "details": null
  }
}
```

| Status | Meaning | Example codes |
|---|---|---|
| 400 | Malformed request | `MALFORMED_REQUEST`, `UNKNOWN_ACTION`, `INVALID_SESSION_ID`, `INVALID_ARGUMENT` |
| 404 | Not found | `SESSION_NOT_FOUND` |
| 409 | Wrong game state | `INTRO_REQUIRED`, `HEARTWOOD_FIRST`, `DUPLICATE_ACTION`, `GAME_COMPLETED`, `ALREADY_REPAIRED`, `NOT_COMPLETED` |
| 422 | Valid request, but the game rules say no | `BLOCKED_MOVE`, `OUT_OF_BOUNDS`, `MOVE_TOO_FAR`, `OUT_OF_RANGE`, `NOT_READY`, `INSUFFICIENT_RESOURCES`, `REPAIR_LOCKED`, `NO_SEEDS`, `LOCKED` |

### 4.5 Hint

```http
POST /api/sessions/2262d31fe030470ba6ca7446f6ded332/hint
```
```json
{
  "hint": "The Heartwood whispers: Stand by an empty farm plot and press E to plant a carrot - it grows fastest.",
  "source": "provider",
  "fallbackReason": null,
  "questId": "learn_the_land",
  "stepId": "plant",
  "requestId": "req-..."
}
```

This is a POST, so it can't be opened from the address bar. To call it:
- **PowerShell:** `Invoke-RestMethod -Method Post http://localhost:5123/api/sessions/<id>/hint`
- **Browser console:** `await (await fetch('/api/sessions/<id>/hint', {method:'POST'})).json()`
  
## Errors

| Status | Meaning | Example codes |
|---|---|---|
| 400 | Malformed request | `MALFORMED_REQUEST`, `UNKNOWN_ACTION`, `INVALID_SESSION_ID`, `INVALID_ARGUMENT` |
| 404 | Not found | `SESSION_NOT_FOUND` |
| 409 | Wrong game state | `INTRO_REQUIRED`, `HEARTWOOD_FIRST`, `DUPLICATE_ACTION`, `GAME_COMPLETED`, `ALREADY_REPAIRED`, `NOT_COMPLETED` |
| 422 | Valid request, but the game rules say no | `BLOCKED_MOVE`, `OUT_OF_BOUNDS`, `MOVE_TOO_FAR`, `OUT_OF_RANGE`, `NOT_READY`, `INSUFFICIENT_RESOURCES`, `REPAIR_LOCKED`, `NO_SEEDS`, `LOCKED` |

## Hints
Feature has been implemented. Shows up as a pop-up at the bottom of screen. Hints only read state and never save.  

| Mode | What the simulated provider does | Response |
|---|---|---|
| `success` (default) | Returns `"The Heartwood whispers: " + <catalog text>` after about 40 ms | `source: "provider"` |
| `validation` | Returns markup that is too long and invalid on purpose | `source: "fallback"`, `fallbackReason: "validation"` |
| `timeout` | Never answers within the deadline | `source: "fallback"`, `fallbackReason: "timeout"` |  

## Identities

There are no user accounts or logins. These are the identifiers in use:

| Identity | Format | Created by | Purpose |
|---|---|---|---|
| `sessionId` | 32 lowercase hex characters | Server (`POST /api/sessions`) | Identifies a save. Anyone who has it can play it, so treat it as a capability |
| `parentSessionId` | Same as `sessionId` | Server (free play) | Links a free-play session to the completed story session it was copied from |
| `actionId` | 1–64 characters: `[A-Za-z0-9_.:-]` | Client (`api.js`) | Replay protection: an accepted id sent again gives `409 DUPLICATE_ACTION` |
| `requestId` | `req-` + 16 hex characters, or a valid incoming `X-Request-ID` (8–64 characters) | `RequestIdMiddleware` | Ties together the response, error body and log lines for one request |
| `traceId` | W3C trace id (32 hex characters) | OpenTelemetry | Response header `X-Trace-ID`, error bodies, log scopes |
| Service name | `little-haven` | `Telemetry.cs` | OpenTelemetry resource name |


## Storage, migrations, new game vs reset

* Sessions live in a SQLite database, `littlehaven.db`, inside `Storage:DataDirectory` (default `src/LittleHaven.Api/App_Data/sessions`; `/data/sessions` in the container). Table `sessions` has one row per session: `session_id`, `schema_version`, the session's JSON `document`, `created_at`, `updated_at`, and `save_seq` (save order, used for Continue). Each save is a single upsert, and the database runs in WAL mode.
* On startup, old-style `<sessionId>.json` files in the same directory (from the earlier JSON-file store) are imported once. Rows that already exist are never overwritten, and the JSON files are left in place, untouched.
* `schemaVersion` is migrated forward on load by `SessionMigrator`. v1 → v2 adds the cat block, milk inventory and the milk stat, and unlocks the cat if the bakery was already repaired. Newer-than-server documents are refused.
* **New Game** adds another row and never deletes any. **Reset** means pointing `Storage:DataDirectory` at an empty directory. Do not delete retained storage during a release or restore.
* Restart check: note a session id, stop the server, start it again, then `GET /api/sessions/{id}`. The same coins, inventory, quest, repairs, and plot `plantedAt`/`wateredAt` come back, and timers keep running from the stored timestamps.

## Observability and diagnosis

* Logging has been done using the standard .NET ILogger.  
Logging for the Azure-hosted instance is done by Azure itself, and it is integrated with Grafana for creating metrics dashboards.
<img width="672" height="232" alt="image" src="https://github.com/user-attachments/assets/39d50469-a910-472d-a14c-713d23f158de" />
<img width="728" height="297" alt="image" src="https://github.com/user-attachments/assets/cce77f40-fe5f-4d2e-8902-51105e4b0faa" />
<img width="767" height="329" alt="image" src="https://github.com/user-attachments/assets/26668180-c848-49c5-90c2-98e4c1b38c29" />
<img width="779" height="170" alt="image" src="https://github.com/user-attachments/assets/e87bc9e8-6d93-432d-be06-f8a3e608708e" />
<img width="793" height="300" alt="image" src="https://github.com/user-attachments/assets/6b3e4be1-27c6-4c9f-9442-6053f47e4dfd" />

* Every request gets a `requestId` (a well-formed incoming `X-Request-ID` is honoured). It is returned in the header and in error bodies, tagged on the trace span, and added to every JSON log line via a scope (`request_id`, `trace_id`).
* Rejections log `Action rejected: request_id=… session_id=… error_code=…` and add an `action.rejected` span event. Hint fallbacks log `Hint fallback used`.
* Set `OTEL_EXPORTER_OTLP_ENDPOINT` to export traces and logs to the supplied collector. Without it, logs go to stdout as JSON only.
* In the browser console, rejected actions print `Rejected <TYPE>: <CODE> (requestId …)` for correlation.

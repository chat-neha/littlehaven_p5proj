# Little Haven: The Last Bloom

A village-restoration game.  

<img width="1684" height="939" alt="image" src="https://github.com/user-attachments/assets/e27e8cb0-c4aa-46b6-86e3-85644566c055" />

<img width="1696" height="958" alt="image" src="https://github.com/user-attachments/assets/57a0d67f-81d8-48b6-ae40-8cf502a96921" />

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

## Tests

```bash
dotnet test
```

There are 27 xUnit tests. They host the real API in memory (`WebApplicationFactory`) with a manual clock and a temp
SQLite database, and drive it over HTTP with a scripted player that walks real corridors. They cover the quest gate,
intro gate, exact 120 s / 300 s crop timers, harvest without coins, shop-only coins, forest-only seeds, stone
cooldown, flower regrowth, the first-sale checklist, the full story with NPC order and exact repair costs, cat
lock / 3 feeds / gentle hunger, hint success/validation/timeout without mutation, malformed and blocked moves,
replay protection, concurrent sells, unknown sessions, restart persistence, v1-to-v2 migration, and importing legacy JSON saves into SQLite.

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

## Hints
Feature has been implemented. Shows up as a pop-up at the bottom of screen. Hints only read state and never save.  

## Storage, migrations, new game vs reset

* Sessions live in a SQLite database, `littlehaven.db`, inside `Storage:DataDirectory` (default `src/LittleHaven.Api/App_Data/sessions`; `/data/sessions` in the container). Table `sessions` has one row per session: `session_id`, `schema_version`, the session's JSON `document`, `created_at`, `updated_at`, and `save_seq` (save order, used for Continue). Each save is a single upsert, and the database runs in WAL mode.
* On startup, old-style `<sessionId>.json` files in the same directory (from the earlier JSON-file store) are imported once. Rows that already exist are never overwritten, and the JSON files are left in place, untouched.
* `schemaVersion` is migrated forward on load by `SessionMigrator`. v1 → v2 adds the cat block, milk inventory and the milk stat, and unlocks the cat if the bakery was already repaired. Newer-than-server documents are refused.
* **New Game** adds another row and never deletes any. **Reset** means pointing `Storage:DataDirectory` at an empty directory. Do not delete retained storage during a release or restore.
* Restart check: note a session id, stop the server, start it again, then `GET /api/sessions/{id}`. The same coins, inventory, quest, repairs, and plot `plantedAt`/`wateredAt` come back, and timers keep running from the stored timestamps.

## Observability and diagnosis

* Every request gets a `requestId` (a well-formed incoming `X-Request-ID` is honoured). It is returned in the header and in error bodies, tagged on the trace span, and added to every JSON log line via a scope (`request_id`, `trace_id`).
* Rejections log `Action rejected: request_id=… session_id=… error_code=…` and add an `action.rejected` span event. Hint fallbacks log `Hint fallback used`.
* Set `OTEL_EXPORTER_OTLP_ENDPOINT` to export traces and logs to the supplied collector. Without it, logs go to stdout as JSON only.
* In the browser console, rejected actions print `Rejected <TYPE>: <CODE> (requestId …)` for correlation.

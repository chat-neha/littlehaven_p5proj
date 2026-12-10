# Little Haven: The Last Bloom

A cozy top-down pixel-art village-restoration game. The browser (HTML Canvas + JavaScript) renders and animates;
an ASP.NET Core (.NET 10) API is the **authoritative** owner of every rule, timer, inventory count, quest step,
repair, score and completion flag. State is persisted server-side, so a reload or server restart resumes the same
session.

> **Integration status (requirements §13.2).** Little Haven is a separate game artefact. Its farming/restoration
> action contract (`MOVE, PLANT, WATER, CHOP, REPLANT, MINE, HARVEST, SELL, TALK, REPAIR, BUY_MILK, FEED_CAT` +
> hints) is **not** proven compatible with the supplied Week 5 treasure-hunt harness. Storage sits behind
> `ISessionStore` (a SQLite store by default) so a facilitator-approved adapter over the supplied
> storage can be swapped in without touching game rules. Do not claim P5 integration until that adapter exists.

## Controls

| Input | Action |
|---|---|
| W A S D (arrows also work) | Move |
| E | Interact with the nearest object/NPC (the prompt above the player says what E will do) |
| Esc | Close dialogue / shop / journal; opens the pause menu otherwise; skips the intro |
| Space / Enter / click | Advance dialogue and intro captions |
| J / H / M / Q | Journal, hint, mute, expand quest checklist |
| Mouse | Shop Sell One / Sell All, repair, buy milk, feed cat, menu buttons |

## Gameplay summary

1. **Intro**: a skippable five-scene pixel cinematic (city, letter arrives, reading Grandma's letter, journey, arrival).
2. **Touch the Heartwood**: a banner and a bobbing arrow guide you to the Heartwood. Until you touch it you can only walk; every other action returns `409 HEARTWOOD_FIRST` (older saves that already have a quest are never locked). No quest shows until you press E at the Heartwood. Grandma's journal line appears first, then the quest panel. This fires only once.
3. **Level 1, Learn the Land**: plant, water, chop a tree, mine stone, replant and water the tree seed, harvest, then sell at My Shop. The first sale after the checklist is done brings **Mia**.
4. **Level 2, Bakery** (3 wood, 2 stone, 30 coins): Heartwood stage 1, and the stray cat unlocks.
5. **Level 3, Museum** (5 wood, 3 stone, 60 coins): **Sam** visits on the next sale. Heartwood stage 2.
6. **Level 4, Flower Shop** (7 wood, 4 stone, 90 coins, 6 flowers): **Rachel**. The Heartwood fully blooms, and the ending shows "Welcome Home" with outcome and score.
7. **Free play**: the completed story session is locked, so every action returns `409 GAME_COMPLETED`. "Continue in Free Play" creates a new linked session (`mode: freeplay`, `parentSessionId`) where farming and selling continue.

**Village life (presentation only):** the village starts grey and still (greys, beige, ochre, brown) while the
forest stays lush. Each milestone (Learn the Land, Bakery, Museum, Flower Shop) slowly washes colour back in and
adds movement and sound: swaying trees and grass, drifting leaves, wandering cows, lamps lighting one by one,
bushes and flower beds regrowing, butterflies and birds, and crickets, birdsong and a distant dove over soft
generative piano music. It is derived client-side from server state, so it changes no rules.

**Optional recorded sounds:** the cat's meow is synthesized (several random variants, randomly pitched). To use real
recordings instead, put audio files in `wwwroot/sounds/` and list them in `sounds.json` (`"meow": ["meow-1.ogg", ...]`).
Only use recordings you own or that are licensed for this project (e.g. CC0); do not copy sounds from other games.

**Cat and dairy:** after the bakery repair, buy milk at the Dairy Farm (south, 10 coins) and feed the stray cat 3 times. It then follows you. Each feed keeps it content for 10 minutes. When it gets hungry it waits where it is and never leaves or loses friendship.

Timers (seconds, configurable under `Game` in `appsettings.json`): carrot 120, strawberry 300, sapling 120,
flower 120, stone cooldown 30. Prices: carrot 15, strawberry 40, milk 10.

## Run locally

```bash
dotnet build
dotnet run --project src/LittleHaven.Api --urls http://localhost:5123
# open http://localhost:5123
```

For a fast demo, override timers with environment variables and use a throwaway data directory. `Game__*` and
`Storage__DataDirectory` map onto `appsettings.json`:

```bash
Storage__DataDirectory=/tmp/lh-demo Game__CarrotGrowSeconds=5 Game__StrawberryGrowSeconds=5 \
Game__SaplingGrowSeconds=5 Game__FlowerGrowSeconds=5 Game__StoneCooldownSeconds=2 \
dotnet run --project src/LittleHaven.Api --no-launch-profile --urls http://localhost:5199
```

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

## Architecture

```
Browser (wwwroot/js)          ASP.NET Core API                         Storage
 main.js   input/HUD/loop  ->  Api/GameEndpoints.cs  (HTTP + errors) -> Storage/ISessionStore
 render.js canvas drawing      GameService.cs (per-session lock,        SqliteSessionStore (one row per
 sprites.js pixel sprites        load -> apply on copy -> save)           session, atomic upsert)
 intro.js  cinematic           Game/GameEngine.cs (all rules)           SessionMigrator (v1 -> v2)
 audio.js  WebAudio ambience   Game/World.cs (map geometry, collision)
 api.js    serial action queue Game/StateView.cs (GET response)
                               Hints/HintService.cs -> simulated provider (read-only)
                               Observability/ (requestId middleware, ActivitySource, JSON logs)
```

* The client fetches map geometry from `GET /api/world`, so it renders and predicts collisions against the same data the server validates.
* Every action runs on a copy of the stored session. A rejection throws before anything is saved, so stored state is unchanged. Success saves the copy in one atomic upsert. A per-session semaphore serialises actions, so sales and repairs can't race.
* Every non-MOVE `actionId` is recorded. Replaying one returns `409 DUPLICATE_ACTION`.
* Timers are evaluated against persisted UTC timestamps and server time. The client countdown is display-only, corrected by `serverTime` skew.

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

Action body: `{ "actionId": "unique-id", "type": "PLANT", "targetId": "plot-1", "cropType": "carrot", "x": 272, "y": 180 }`.
Optional `x`/`y`/`facing` is applied as a validated move before the action. Other fields: `item`, `quantity`, `all` (SELL).
Targets: `plot-1..6`, `tree-1..5`, `stone-1..3`, `flower-1..6`, `shop`, `heartwood`, `house`, `bakery`, `museum`,
`flower_shop`, `dairy`, `cat`, `npc:mia|sam|rachel`.

```bash
S=$(curl -s -X POST localhost:5123/api/sessions | sed -E 's/.*"sessionId":"([a-f0-9]{32})".*/\1/')
curl -s -X POST localhost:5123/api/sessions/$S/actions -H 'content-type: application/json' \
  -d '{"actionId":"a1","type":"INTRO_COMPLETE"}'
# rejected example: selling from the village entrance, nowhere near My Shop
curl -s -i -X POST localhost:5123/api/sessions/$S/actions -H 'content-type: application/json' \
  -d '{"actionId":"a2","type":"SELL","item":"carrot"}'
#  -> 422 {"error":{"code":"OUT_OF_RANGE","message":"Walk closer first (My Shop).","requestId":"req-…","traceId":"…"}}
#     (at the shop with no carrots it is 422 INSUFFICIENT_STOCK)
curl -s localhost:5123/api/sessions/$S   # independent GET: unchanged
```

Error shape: `{"error":{"code","message","requestId","traceId","details"}}`, with the same id in the `X-Request-ID`
response header. Status codes: 400 `MALFORMED_REQUEST` / `UNKNOWN_ACTION` / `INVALID_ARGUMENT` / `INVALID_SESSION_ID`;
404 `SESSION_NOT_FOUND`; 409 `GAME_COMPLETED` / `DUPLICATE_ACTION` / `ALREADY_REPAIRED` / `INTRO_REQUIRED`;
422 `OUT_OF_BOUNDS` / `BLOCKED_MOVE` / `MOVE_TOO_FAR` / `OUT_OF_RANGE` / `INVALID_TARGET` / `NOT_READY` /
`INSUFFICIENT_STOCK` / `INSUFFICIENT_RESOURCES` / `REPAIR_LOCKED` / `NO_SEEDS` / `NO_MILK` / `LOCKED` / ….

## Hints

`Hints:Mode` (default `success`) or the `?mode=` query selects the simulated provider. `validation` returns an invalid
payload and `timeout` never answers within `Hints:TimeoutMs` (800 ms). In both cases the service serves a local fallback
(`source: "fallback"`, `fallbackReason`). Hints only read state and never save.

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

## Container (Podman)

```bash
dotnet publish src/LittleHaven.Api -c Release -o publish
podman build --pull=never -t localhost/little-haven:dev -f Containerfile .
podman volume create little-haven-data
podman run -d --name little-haven -p 127.0.0.1:5124:8080 -v little-haven-data:/data localhost/little-haven:dev
curl http://localhost:5124/healthz
```

The image uses the pinned `aspnet:10.0.12` digest from the supplied recipe and runs as the non-root `app` user. Saves live
on the `little-haven-data` volume, so you can replace or restore the image (`podman rm -f little-haven` then `podman run` with an
older tag) without losing the database.

## Known limitations

* Not yet wired to the supplied Week 5 storage, pipeline or GitOps harness (see the integration status above). The P5 evidence documents (`project-plan.md`, `evidence-index.md`) still need to be written from real runtime and release runs.
* Movement is validated with a speed and slack budget (not per-frame physics). The cat follows with simple client interpolation and no pathfinding.
* The camera is fixed: one 640×480 map scaled to the window.

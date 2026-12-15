# LittleHaven – Handover & Peer Replay

This handover is for a developer or peer tester who has never seen the project. It explains how to run, test, play and operate the game, and how to diagnose a problem using a `requestId`.

| | |
|---|---|
| Repository | `https://github.com/chat-neha/littlehaven_p5proj` (branch `main`) |
| Owner | N. Chatterjee |
| Stack | ASP.NET Core Minimal API (.NET 10, C#) · plain JavaScript and HTML5 Canvas client · SQLite |

---

## 1. Game purpose

**Little Haven: The Last Bloom** is a cosy village-restoration game. The village of Willowmere has gone grey. The player farms, gathers wood and stone, sells produce and repairs three buildings. Each one brings colour, sound and wildlife back to the village.

| Level | Quest | How it is cleared |
|---|---|---|
| Intro | Cinematic letter from Grandma | Finish or skip it |
| Gate | Touch the Heartwood | Walk to the withered tree in the centre and press **E** |
| 1 – Learn the Land | Plant → water → chop → mine → replant a tree seed → harvest → sell | Make a sale at My Shop once the checklist is done (Mia then arrives) |
| 2 – The Bakery | Talk to Mia, then repair (3 wood, 2 stone, 30 coins) | Repair the bakery; this also unlocks the stray-cat side quest |
| 3 – The Museum | Sell so that Sam visits, talk, then repair (5 wood, 3 stone, 60 coins) | Repair the museum |
| 4 – The Flower Shop | Sell so that Rachel visits, talk, then repair (7 wood, 4 stone, 90 coins, 6 flowers) | Repair the flower shop. The story is complete and the ending screen appears |
| Free play | Optional | A separate copy of the finished save, so the player can keep farming |

Crop timers: carrot 120 s, strawberry 300 s (crops only grow once watered). Prices: carrot 15, strawberry 40, milk 10. All of these values are in `src/LittleHaven.Api/appsettings.json` → `Game`.

## 2. Controls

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

---

## 3. Architecture

### 3.1 Component diagram

The full component diagram, generated from the repository at `gitdiagram.com/chat-neha/littlehaven_p5proj`, is embedded in the README:

![LittleHaven component diagram](https://github.com/user-attachments/assets/d2b5fdba-037a-4ee8-aeaa-14d6e934ce9e)

### 3.2 Request flow (browser → API/rules → storage, API → hint adapter)

```mermaid
flowchart TD
    Player((Player)) -->|keyboard / mouse| Main

    subgraph Browser["Browser client (wwwroot/)"]
        Main["main.js<br/>game loop, input, UI"]
        Render["render.js, sprites.js, farm.js,<br/>forest-*.js, intro*.js<br/>Canvas 2D drawing"]
        Audio["audio.js<br/>Web Audio music + SFX"]
        Api["api.js<br/>serial action queue"]
        Main --> Render
        Main --> Audio
        Main --> Api
    end

    Api -->|"HTTP JSON<br/>/api/*"| Endpoints

    subgraph Server["ASP.NET Core API (src/LittleHaven.Api)"]
        Mw["RequestIdMiddleware<br/>X-Request-ID, log scope"]
        Endpoints["GameEndpoints.cs<br/>REST routes"]
        Service["GameService.cs<br/>per-session lock, load → apply → save"]
        Engine["GameEngine.cs<br/>authoritative rules"]
        Domain["World.cs · Story.cs · GameConfig.cs"]
        View["StateView.cs<br/>response state"]
        Hint["HintService.cs<br/>read-only hint, validate, fallback"]
        Mw --> Endpoints
        Endpoints --> Service
        Service --> Engine
        Engine --> Domain
        Endpoints --> View
    end

    Endpoints -->|"POST /hint"| Hint
    Hint -->|"IHintProvider<br/>(800 ms deadline)"| Provider["SimulatedHintProvider<br/>(hint adapter)"]

    Service -->|"ISessionStore"| Store["SqliteSessionStore.cs"]
    Store --> Codec["SessionJson.cs + SessionMigrator.cs"]
    Store --> DB[("SQLite littlehaven.db<br/>table: sessions")]

    Mw -.->|"optional OTLP"| Otel["OpenTelemetry collector"]
```

**Key rule:** the server owns all game state: every rule, timer, inventory count, quest step, repair and completion flag. The browser predicts movement and shows guidance (for example, it won't let you walk into a fence), but every state change goes through `POST /api/sessions/{id}/actions`. The steps for each action are:

1. `GameService` locks the session.
2. It loads the session from SQLite and clones it.
3. `GameEngine` applies the action to the clone.
4. The clone is saved only if the action was accepted. A rejected action never changes stored state.

---

## 4. API request/response examples

Base URL when running locally: `http://localhost:5123`. JSON property names are camelCase. Every response includes `X-Request-ID` and `X-Trace-ID` headers.

| Method & path | Purpose | Success |
|---|---|---|
| `GET /healthz` | Liveness check | 200 |
| `GET /api/world` | Static map: size, objects, solid areas, zones, props | 200 |
| `POST /api/sessions` | New game (adds a session; never deletes existing ones) | 201 |
| `GET /api/sessions/latest` | Most recently saved session (title-screen Continue) | 200 / 404 `SESSION_NOT_FOUND` |
| `GET /api/sessions/{id}` | Full authoritative state | 200 |
| `POST /api/sessions/{id}/actions` | Apply one action | 200 |
| `POST /api/sessions/{id}/freeplay` | Free-play copy of a completed session | 201 / 409 `NOT_COMPLETED` |
| `POST /api/sessions/{id}/hint[?mode=…]` | Read-only hint | 200 |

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

---

## 5. Hint modes and limits

| Mode | What the simulated provider does | Response |
|---|---|---|
| `success` (default) | Returns `"The Heartwood whispers: " + <catalog text>` after about 40 ms | `source: "provider"` |
| `validation` | Returns markup that is too long and invalid on purpose | `source: "fallback"`, `fallbackReason: "validation"` |
| `timeout` | Never answers within the deadline | `source: "fallback"`, `fallbackReason: "timeout"` |

- **Selecting a mode:**
  - per request, with `?mode=success|validation|timeout`;
  - for the whole server, with `Hints:Mode` in `appsettings.json`.

  Any other value returns `400 INVALID_ARGUMENT`.
- **Deadline:** `Hints:TimeoutMs`, default **800 ms**.
- **Validation:** a hint must be non-empty, at most **300 characters**, and contain no `<` or `>`.
- **Fallback:** the plain text from `HintCatalog` (the next unfinished quest step). It is logged as `Hint fallback used ... reason=…`.
- **Read-only:** hints never change or save state. This is tested in `CatAndHintTests.HintsFallBackAndNeverMutateState`.
- **The adapter:** the provider sits behind the `IHintProvider` interface (`Hints/HintService.cs`). Only the simulated provider exists today. A real external or AI provider would replace `SimulatedHintProvider` in `Program.cs`.

---

## 6. Identities

There are no user accounts or logins. These are the identifiers in use:

| Identity | Format | Created by | Purpose |
|---|---|---|---|
| `sessionId` | 32 lowercase hex characters | Server (`POST /api/sessions`) | Identifies a save. Anyone who has it can play it, so treat it as a capability |
| `parentSessionId` | Same as `sessionId` | Server (free play) | Links a free-play session to the completed story session it was copied from |
| `actionId` | 1–64 characters: `[A-Za-z0-9_.:-]` | Client (`api.js`) | Replay protection: an accepted id sent again gives `409 DUPLICATE_ACTION` |
| `requestId` | `req-` + 16 hex characters, or a valid incoming `X-Request-ID` (8–64 characters) | `RequestIdMiddleware` | Ties together the response, error body and log lines for one request |
| `traceId` | W3C trace id (32 hex characters) | OpenTelemetry | Response header `X-Trace-ID`, error bodies, log scopes |
| Service name | `little-haven` | `Telemetry.cs` | OpenTelemetry resource name |

---

## 7. Startup and test commands (with exit codes)

Prerequisite: .NET SDK 10.0.100 or later (see `global.json`). Run these from the repository root.

| Command | Expected result | Exit code |
|---|---|---|
| `dotnet build` | `Build succeeded` (4 nullable warnings in tests are known) | **0** |
| `dotnet test` | `Passed! - Failed: 0, Passed: 27, Skipped: 0, Total: 27` | **0** (verified 2026-12-15) |
| `dotnet run --project src/LittleHaven.Api --urls http://localhost:5123` | `Application started`; keeps running until **Ctrl+C** | Long-running; 0 on clean shutdown |
| `Invoke-RestMethod http://localhost:5123/healthz` (PowerShell) or `curl.exe http://localhost:5123/healthz` | `{"status":"healthy"}` | **0** |

To check an exit code in PowerShell, run `$LASTEXITCODE` straight after the command. In Bash, use `echo $?`. If a test fails, `dotnet test` exits with **1**.

**VS Code:** press F5, then choose C# → LittleHaven.Api → `http`. Logs appear in the Debug Console. Stop the debugger before running `dotnet test`, because it locks `bin/`.

**Container (Podman):**
```bash
dotnet publish src/LittleHaven.Api -c Release -o publish
podman build --pull=never -t localhost/little-haven:dev -f Containerfile .
podman volume create little-haven-data
podman run -d --name little-haven -p 127.0.0.1:5124:8080 -v little-haven-data:/data localhost/little-haven:dev
curl.exe http://localhost:5124/healthz
```

---

## 8. Storage, reset, migration and restore

**Where the data lives**
- File: `littlehaven.db`, a SQLite database in WAL mode. It has companion `-wal` and `-shm` files.
- Folder: set by `Storage:DataDirectory`.
  - Local default: `src/LittleHaven.Api/App_Data/sessions`
  - Container: `/data/sessions` on the `little-haven-data` volume
- Table `sessions`: one row per session, with the columns `session_id`, `schema_version`, `document` (the whole session as JSON), `created_at`, `updated_at` and `save_seq` (save order, used for "latest").

**New game and reset**
- **New Game** adds a row. It never deletes one.
- **Reset** means pointing the server at an empty folder. Old data is left untouched:
  ```powershell
  $env:Storage__DataDirectory = "C:\temp\littlehaven-fresh"
  dotnet run --project src/LittleHaven.Api --urls http://localhost:5123
  ```
  Don't delete the stored data during a release or restore.

**Migration** (runs automatically on load)
- `SessionMigrator` upgrades stored documents forward. The current schema is **v2**. Going from v1 to v2 adds the cat, milk inventory and milk stats, and unlocks the cat if the bakery was already repaired.
- The upgraded document is written back on the next successful save.
- A document from a newer schema than the server knows is refused.
- On startup, old `<sessionId>.json` files in the data folder are imported once. Existing rows are never overwritten, and the JSON files are left in place.
- Tested in `ValidationAndPersistenceTests` (`StoredVersionOneRowLoadsThroughTheApi` and `LegacyJsonSessionFilesAreImportedIntoSqliteAndKept`).

**Backup and restore (local)**
1. Stop the server.
2. To back up, copy `littlehaven.db`, plus `littlehaven.db-wal` and `littlehaven.db-shm` if they exist, to a backup folder.
3. To restore, copy those files into an **empty** folder and point `Storage__DataDirectory` at it (as in Reset above).
4. Start the server and run `GET /api/sessions/latest` to confirm.

**Backup and restore (container)**
```bash
podman stop little-haven
podman volume export little-haven-data --output little-haven-backup.tar
# restore into a new volume, leaving the original untouched
podman volume create little-haven-restore
podman volume import little-haven-restore little-haven-backup.tar
podman run -d --name little-haven-restored -p 127.0.0.1:5125:8080 -v little-haven-restore:/data localhost/little-haven:dev
```

**Restart persistence check:** note a `sessionId`, stop the server, start it again, then `GET /api/sessions/{id}`. Coins, inventory, quest, repairs and plot timestamps should all be the same, and timers carry on from the stored times. This is tested in `ServerRestartKeepsSessionIdTimersAndProgress`.

---

## 9. Diagnosing a failure using `requestId`

Every request gets a `requestId`. It appears in four places:
- the `X-Request-ID` response header;
- the `error.requestId` field of every error body;
- the browser console, for rejected actions: `Rejected MOVE: BLOCKED_MOVE (requestId req-6a8d4160655c44dd)`;
- every server log line, in the `request_id` field. Logs are JSON on the console, or exported over OTLP when `OTEL_EXPORTER_OTLP_ENDPOINT` is set.

**Step by step**
1. **Get the id.** Open DevTools (F12). Look in the Console for the `Rejected …` line, or open the request in the Network tab and read the `X-Request-ID` response header.
2. **Find the matching log lines.** In the VS Code Debug Console, type the id into the Filter box. If the logs were saved to a file, search it in PowerShell:
   ```powershell
   Select-String -Path server.log -Pattern "req-6a8d4160655c44dd"
   ```
3. **Read the two lines for that request:**
   ```
   "LogLevel":"Warning","Category":"LittleHaven.Api.GameService",
   "Message":"Action rejected: request_id=req-6a8d4160655c44dd session_id=2262d31f... action=MOVE target=(null) error_code=BLOCKED_MOVE status=422 message=Something solid is in the way."
   "LogLevel":"Information","Category":"...RequestIdMiddleware",
   "Message":"HTTP POST /api/sessions/2262d31f.../actions -> 422 in 0.9ms request_id=req-6a8d4160655c44dd"
   ```
4. **Interpret the result.** `error_code` and `status` give the cause. Look the code up in the table in §4.4, and its `throw` site in `GameEngine.cs`. Stored state is unchanged for any rejection.
5. **Follow the trace (optional).** Use the `traceId` or `X-Trace-ID` in your OpenTelemetry backend. It shows the `game.action` span with its `action.rejected` event. Hint fallbacks show a `hint.fallback` event.
6. **Choose your own id (optional).** To make a request easy to find, send your own id:
   ```powershell
   Invoke-RestMethod -Method Post -Headers @{ "X-Request-ID" = "peer-test-0001" } http://localhost:5123/api/sessions/<id>/hint
   ```
   Then filter the logs for `peer-test-0001`.

Successful non-move actions log `Action applied: …`. Successful moves aren't logged by `GameService`, because they are very frequent; only the middleware's `HTTP … -> 200` line appears for them.

---

## 10. Limitations and owners

| # | Limitation | Impact | Owner |
|---|---|---|---|
| 1 | The hint provider is simulated. There's no real external or AI service behind `IHintProvider`. | Hints are fixed text from the quest catalog | N. Chatterjee |
| 2 | No user accounts. A `sessionId` acts as a password-free key to its save. | Anyone with the id can play that save. Fine for local use; not suitable for public hosting | N. Chatterjee |
| 3 | Session locking is in memory (one `SemaphoreSlim` per session). | Only safe with a single server instance; there's no horizontal scaling | N. Chatterjee |
| 4 | Some rules are duplicated in the client: collision in `blocked()`, the Heartwood gate and the hint step order (`main.js`). | Changes to `World.cs` or `HintCatalog` must be copied to `main.js` | N. Chatterjee |
| 5 | No automated UI or browser tests. Visual bugs (such as the intro-overlay fix) are checked by hand. | UI regressions rely on manual play | N. Chatterjee |
| 6 | The SQLite database is a single file on one machine or volume, with no built-in scheduled backup. | Backups are manual (§8) | N. Chatterjee |
| 7 | A completed story session is read-only (`409 GAME_COMPLETED`). | Players must start free play to keep playing | By design |
| 8 | The wind ambience loop in `audio.js` is turned off (commented out). | No wind sound | N. Chatterjee |
| 9 | Four `CS8604` nullable warnings in the test helpers. | Build noise only | N. Chatterjee |

---

## 11. Peer replay record

The peer fills this in after following this document from a fresh clone, without help from the owner.

| Field | Entry |
|---|---|
| Peer name | |
| Date | |
| Commit tested (`git rev-parse HEAD`) | |
| Steps followed | Clone → `dotnet build` → `dotnet test` → `dotnet run` → play from the intro to at least Level 2 → request a hint in all three modes → trigger a rejection and trace it by `requestId` (§9) → restart persistence check (§8) |
| `dotnet build` exit code | |
| `dotnet test` result and exit code | |
| Friction found (steps that were unclear, failed or needed help) | |
| Outcome | ☐ No friction found ☐ Friction found (listed above, with fixes linked) |
| Peer signature | |

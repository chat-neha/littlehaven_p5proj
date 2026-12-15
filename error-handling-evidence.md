# LittleHaven – Error Handling Evidence

Revision: `8ea01a1` on `main`. Covers four behaviours: a rejected request, a restart that keeps the session, the hint fallback, and a `requestId` in the logs.

All four are proven by automated integration tests. These tests host the real API in memory (`WebApplicationFactory`) with a temporary SQLite database and a manual clock, and drive it over HTTP.

## Test run

```bash
dotnet test tests/LittleHaven.Tests --filter "FullyQualifiedName~MalformedRequestsAreRejectedWithRequestIdAndNoStateChange|FullyQualifiedName~BlockedAndOutOfBoundsMovesAreRejected|FullyQualifiedName~ServerRestartKeepsSessionIdTimersAndProgress|FullyQualifiedName~HintsFallBackAndNeverMutateState|FullyQualifiedName~IncomingRequestIdIsHonouredForCorrelation" --logger "console;verbosity=normal"
```

**Result (at 2026-12-15T16:55:44Z):**

```
  Passed LittleHaven.Tests.CatAndHintTests.IncomingRequestIdIsHonouredForCorrelation [413 ms]
  Passed LittleHaven.Tests.ValidationAndPersistenceTests.BlockedAndOutOfBoundsMovesAreRejected [674 ms]
  Passed LittleHaven.Tests.CatAndHintTests.HintsFallBackAndNeverMutateState(mode: "success", source: "provider", reason: null) [270 ms]
  Passed LittleHaven.Tests.ValidationAndPersistenceTests.MalformedRequestsAreRejectedWithRequestIdAndNoStateChange [139 ms]
  Passed LittleHaven.Tests.CatAndHintTests.HintsFallBackAndNeverMutateState(mode: "timeout", source: "fallback", reason: "timeout") [337 ms]
  Passed LittleHaven.Tests.CatAndHintTests.HintsFallBackAndNeverMutateState(mode: "validation", source: "fallback", reason: "validation") [121 ms]
  Passed LittleHaven.Tests.ValidationAndPersistenceTests.ServerRestartKeepsSessionIdTimersAndProgress [579 ms]
Total tests: 7
```

7 of 7 passed.

---

## 1. A rejected request

| Field | Detail |
|---|---|
| **Criterion** | A bad or disallowed action is rejected with the right HTTP status and a JSON error body (`code`, `message`, `requestId`, `traceId`). It is never saved, so the stored game state is byte-for-byte unchanged. |
| **Tests** | `tests/LittleHaven.Tests/ValidationAndPersistenceTests.cs` → `MalformedRequestsAreRejectedWithRequestIdAndNoStateChange` (lines 15–27) and `BlockedAndOutOfBoundsMovesAreRejected` (lines 29–39) |
| **Code** | `src/LittleHaven.Api/GameService.cs`: the action runs on a copy (`Clone(stored)`, line 76). It is saved only if no rule throws (`SaveAsync(working)`, line 95). A rejection is caught and logged at line 83 and rethrown.<br>`src/LittleHaven.Api/Api/GameEndpoints.cs`: `Handle` turns `GameRuleException` into the error body (lines 84–96). |
| **Evidence Status** | Fully Evidenced (automated test) |

What the tests send, and what each must get back:

| Request | Expected |
|---|---|
| `{not json` | `400 MALFORMED_REQUEST` |
| No `actionId` | `400 MALFORMED_REQUEST` |
| `type: "DANCE"` | `400 UNKNOWN_ACTION` |
| `x` without `y` | `400 MALFORMED_REQUEST` |
| `x: "far"` (a string) | `400 MALFORMED_REQUEST` |
| `PLANT` away from the plot | `422 OUT_OF_RANGE` |
| Walk into the cottage | `422 BLOCKED_MOVE` |
| Walk off the map | `422 OUT_OF_BOUNDS` |
| Teleport across the map | `422 MOVE_TOO_FAR` |

For every rejection, the `Rejected(...)` helper (`TestSupport.cs`, lines 205–211) checks three things:

- the status and error code match;
- `error.requestId` is present;
- `error.requestId` equals the `X-Request-ID` response header.

After all the rejections, each test compares a full state snapshot with the one taken before: `Assert.Equal(before, await p.Snapshot())`.

In the game, the browser shows `error.message` as a warning toast with an error sound (`wwwroot/js/main.js`, line 127). The player's state on screen is not changed.

---

## 2. A restart that keeps the session

| Field | Detail |
|---|---|
| **Criterion** | After the server stops and starts again on the same data directory, the same session id loads with identical state. Crop timers keep counting from their saved timestamps. **Continue** (`/api/sessions/latest`) points to that session. Starting a New Game does not delete it. |
| **Test** | `tests/LittleHaven.Tests/ValidationAndPersistenceTests.cs` → `ServerRestartKeepsSessionIdTimersAndProgress` (lines 101–134) |
| **Code** | `src/LittleHaven.Api/Storage/SqliteSessionStore.cs` (SQLite file in `Storage:DataDirectory`); `src/LittleHaven.Api/Storage/SessionMigrator.cs` (older saves are upgraded on load) |
| **Evidence Status** | Fully Evidenced (automated test) |

How the test works:

1. **Host 1** (temporary data directory `dir`): finish Level 1, plant and water a strawberry on `plot-3`, and take a snapshot. The host is then disposed, which stops the server.
2. **Host 2** (a new server process on the same `dir`):
   - `GET /api/sessions/{id}` → the snapshot is identical to the one before the restart.
   - `GET /api/sessions/latest` → the same `sessionId`.
   - Advance the clock 300 s → `plot-3` is `mature`, so the saved watering time survived the restart.
   - `POST /api/sessions` (New Game) → a different id, and the old session still has `activeQuestId = restore_bakery`.

---

## 3. The hint fallback

| Field | Detail |
|---|---|
| **Criterion** | Hints come from an external provider, which is simulated here. If the provider times out or returns invalid content, the player still gets a useful built-in hint with `source: "fallback"` and a `fallbackReason`. The request still returns `200`, the game state is never changed, and the fallback is logged with its `request_id`. |
| **Test** | `tests/LittleHaven.Tests/CatAndHintTests.cs` → `HintsFallBackAndNeverMutateState` (lines 80–95), one case for each mode |
| **Code** | `src/LittleHaven.Api/Hints/HintService.cs`: deadline `CancelAfter(TimeoutMs)` (line 69); timeout caught (line 77); invalid content rejected by `IsValid` (no `<` or `>`, at most 300 characters); fallback logged (line 85) |
| **Evidence Status** | Fully Evidenced (automated test) |

| `mode` | Provider behaviour | Expected `source` | Expected `fallbackReason` | Result |
|---|---|---|---|---|
| `success` | Returns a hint after 40 ms | `provider` | `null` | Passed |
| `validation` | Returns `<script>` followed by 600 characters | `fallback` | `validation` | Passed |
| `timeout` | Does not answer for 30 s (the test deadline is 200 ms) | `fallback` | `timeout` | Passed |

In every case the test also checks four things:

- the status is `200`;
- `hint` is not empty;
- the body's `requestId` equals the `X-Request-ID` header;
- the state snapshot is unchanged.

---

## 4. A requestId in the logs

| Field | Detail |
|---|---|
| **Criterion** | Every request gets a `requestId`. It is the caller's own `X-Request-ID` if well formed (8–64 characters of `A–Z a–z 0–9 _ . : -`); otherwise the server generates `req-<16 hex>`. The same id appears in the `X-Request-ID` response header, in the JSON error body, on the trace span, and in every log line for that request. |
| **Tests** | `tests/LittleHaven.Tests/CatAndHintTests.cs` → `IncomingRequestIdIsHonouredForCorrelation` (lines 105–112): sends `X-Request-ID: trace-me-12345` and asserts `error.requestId == "trace-me-12345"`.<br>The header-equals-body check also runs on every rejection (section 1) and every hint (section 3). |
| **Code** | `src/LittleHaven.Api/Observability/RequestIdMiddleware.cs`: sets `TraceIdentifier` (line 21); opens a log scope with `request_id` and `trace_id`, so every log line in the request carries them (line 31); logs one access line per request (line 45).<br>`src/LittleHaven.Api/Program.cs`: JSON console logger with `IncludeScopes = true`.<br>The id is also written into the message text: `GameService.cs` line 91 (`Action rejected: request_id=...`) and line 98 (`Action applied`); `HintService.cs` line 85 (`Hint fallback used: request_id=...`) and line 89 (`Hint served`). |
| **Evidence Status** | Partly Evidenced. Automated tests prove the id is in the header and the response body. Log output was not captured for this file (see below). |

Log statements that carry the id, as written in the code:

```
Action rejected: request_id={request_id} session_id={session_id} action={action} target={target} error_code={error_code} status={status} message={message}
Hint fallback used: request_id={request_id} session_id={session_id} reason={reason} quest={quest} step={step}
HTTP {method} {path} -> {http_status} in {duration_ms:0.0}ms request_id={request_id}
```

Each line is also wrapped in the scope `{ "request_id": ..., "trace_id": ... }` in the JSON console output.

**Not yet captured:** real log lines from a live server run. Running the server and sending requests to it was not possible from the environment this evidence was prepared in. To move this item to Fully Evidenced, paste real `Action rejected` and `Hint fallback used` log lines, with their `request_id`, from a run of the game.

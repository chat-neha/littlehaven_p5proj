# LittleHaven – Testing and Review Evidence

Starting revision for this work: `35a3a12` ("Updated Readme to include handover.md stuff"), working tree clean.
Baseline before any change: `dotnet test` → `Failed: 0, Passed: 27, Skipped: 0, Total: 27`.

---

## 1.2 Test-First User Flow

| Field | Detail |
|---|---|
| **User-visible improvement** | Error message. When the player presses **E** at a building without enough materials, the server rejects the repair with `422 INSUFFICIENT_RESOURCES`. The browser shows `error.message` as a toast (`wwwroot/js/main.js`, line 127). The old message only repeated the full cost (`"You need 3 wood, 2 stone, 30 coins."`), so the player had to work out the shortfall from the inventory panel. The message now also says what is still missing. |
| **Test (written first)** | `tests/LittleHaven.Tests/GameplayTests.cs` → `RepairRefusalTellsThePlayerExactlyWhatIsStillMissing` (lines 221–237) |
| **Smallest fix** | `src/LittleHaven.Api/Game/GameEngine.cs`: one changed line in `Repair` (line 499) and a new `MissingText` helper (lines 589–594) |
| **Evidence Status** | Fully Evidenced (automated test, failing-before and passing-after runs below) |

### Scenario the test drives (over real HTTP, in-memory host, manual clock)

1. New game, skip the intro, touch the Heartwood, then finish Level 1 (`CompleteLevelOne`). The player now holds **2 wood, 1 stone, 15 coins**.
2. Talk to Mia in the shop, which unlocks the bakery repair (cost **3 wood, 2 stone, 30 coins**).
3. Walk to the bakery, take a state snapshot, and send `REPAIR bakery`.
4. Expect `422 INSUFFICIENT_RESOURCES`, `error.message` containing `Still missing: 1 wood, 1 stone, 15 coins`, and stored state unchanged.

### Failing-before run (new test only, engine unchanged at `35a3a12`)

```
dotnet test tests/LittleHaven.Tests --filter "FullyQualifiedName~RepairRefusalTellsThePlayerExactlyWhatIsStillMissing"
```

Run at 2026-12-15T16:16:26Z. `git status` showed only `M tests/LittleHaven.Tests/GameplayTests.cs`.

```
  Failed LittleHaven.Tests.GameplayTests.RepairRefusalTellsThePlayerExactlyWhatIsStillMissing [1 s]
  Error Message:
   Assert.Contains() Failure: Sub-string not found
String:    "You need 3 wood, 2 stone, 30 coins."
Not found: "Still missing: 1 wood, 1 stone, 15 coins"

Failed!  - Failed:     1, Passed:     0, Skipped:     0, Total:     1
```

The test fails for the expected reason. The request is rejected with the right code and status, and nothing is consumed (both checks passed before the message assertion). Only the message wording is missing.

### Smallest fix

```diff
-            throw GameRuleException.Invalid("INSUFFICIENT_RESOURCES", $"You need {CostText(cost)}.", new
+            throw GameRuleException.Invalid("INSUFFICIENT_RESOURCES", $"You need {CostText(cost)}. Still missing: {MissingText(s, cost)}.", new
```

```csharp
/// <summary>Only the resources the player is still short of, e.g. "1 wood, 15 coins".</summary>
private static string MissingText(GameSession s, RepairCost c) => string.Join(", ", new[]
{
    (c.Wood - s.Inventory.Wood, "wood"), (c.Stone - s.Inventory.Stone, "stone"),
    (c.Coins - s.Coins, "coins"), (c.Flowers - s.Inventory.Flower, "flowers"),
}.Where(x => x.Item1 > 0).Select(x => $"{x.Item1} {x.Item2}"));
```

No rule changed. The code, status, `details` payload, and the "nothing consumed" behaviour are the same. Only the text the player reads is different.

### Passing-after run (same command)

Run at 2026-12-15T16:17:06Z:

```
Passed!  - Failed:     0, Passed:     1, Skipped:     0, Total:     1
```

---

## 1.3 Bounded Code & Test Review

> **SIMULATED REVIEW.** No peer diff was available to swap. The reviewer role was played by an AI assistant (Claude Code) reviewing the 1.2 diff above. The trigger, correction, and proving check below are real and were run; only the reviewer is simulated.

| Field | Detail |
|---|---|
| **Diff under review** | The 1.2 change: `GameEngine.cs` (`Repair` message plus the `MissingText` helper) and the new test in `GameplayTests.cs` |
| **Bound** | `INSUFFICIENT_RESOURCES` message text only. Out of scope: repair rules, costs, client rendering. |
| **Trigger** | The new test only covers the bakery case (wood, stone, coins). The `flowers` branch of `MissingText` has no test. That is the case players actually hit at the flower shop, where 6 flowers are needed. The story test already reaches that refusal at 4 of 6 flowers (`FullStoryReachesCompletionWithNpcsInOrderAndExactRepairCosts`), but it only checked the error code, so a wrong or missing flower shortfall would still pass. |
| **Changed behaviour under review** | The flower shop refusal now says `"You need 7 wood, 4 stone, 90 coins, 6 flowers. Still missing: 2 flowers."`. Resources the player already has enough of must **not** be listed. |
| **Exact correction** | `tests/LittleHaven.Tests/GameplayTests.cs`, lines 295–296: keep the `Rejected(...)` result and add `Assert.EndsWith("Still missing: 2 flowers.", ...)`. This proves the flower branch works and that wood, stone, and coins are left out when they are already sufficient. |
| **Proving check** | `dotnet test tests/LittleHaven.Tests --filter "FullyQualifiedName~FullStoryReachesCompletion"` → `Passed: 1, Total: 1` |
| **Decision** | **Accept, with the correction applied.** The engine change is correct as written. Because `HasResources` is false on this path, at least one item is always short, so the "Still missing" list is never empty. No engine change was needed; only the test gap was closed. |

### Integration tests on the integrated workspace

The whole suite was run after the fix and the review correction. These tests host the real API in memory (`WebApplicationFactory`) with a temporary SQLite database and drive it over HTTP.

```
dotnet test
```

Run at 2026-12-15T16:18:30Z:

```
Passed!  - Failed:     0, Passed:    28, Skipped:     0, Total:    28
```

That is 27 existing tests plus 1 new one, with no regressions.

## Reproducing

```bash
# failing-before: stash only the engine change, keep the new test
git stash push src/LittleHaven.Api/Game/GameEngine.cs
dotnet test tests/LittleHaven.Tests --filter "FullyQualifiedName~RepairRefusalTellsThePlayerExactlyWhatIsStillMissing"   # 1 failed
git stash pop
# passing-after + integrated suite
dotnet test tests/LittleHaven.Tests --filter "FullyQualifiedName~RepairRefusalTellsThePlayerExactlyWhatIsStillMissing"   # 1 passed
dotnet test                                                                                                              # 28 passed
```

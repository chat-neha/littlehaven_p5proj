# Gap 2 – Before/After Test Evidence: Farm Fences

| Field | Detail |
|---|---|
| **Criterion** | The farm's north and south fences are solid. Any move into or across them is rejected with `422 BLOCKED_MOVE` and leaves the game state unchanged. The west and east sides stay open so the player can still reach the plots. |
| **Owner** | N. Chatterjee |
| **Test** | `tests/LittleHaven.Tests/ValidationAndPersistenceTests.cs` → `FarmFencesBlockTopAndBottomButTheSidesAreOpen` (lines 42–59) |
| **Fence collision areas** | `src/LittleHaven.Api/Game/World.cs` (lines 155–156) |
| **Server move check** | `src/LittleHaven.Api/Game/GameEngine.cs` (`ApplyMove`, lines 199–207) |
| **Code before fix** | `61e270d` (parent of the fix commit) |
| **Fix commit** | `36baf5b` – "Fixed bug - player being able to move through fences of farm" |
| **Evidence Status** | Fully Evidenced (automated test: fails before the fix, passes after) |

## What the test checks

1. The player stands on the main street just below the south fence at (300, 228), and a state snapshot is taken.
2. A move that hops over the fence to (300, 212) → expect `422 BLOCKED_MOVE`.
3. A move into the fence at (300, 218) → expect `422 BLOCKED_MOVE`.
4. The state snapshot is unchanged.
5. From the forest path, a move through the north fence, (300, 140) → (300, 160) → expect `422 BLOCKED_MOVE`.
6. The player walks in through the open west side and plants on `plot-1` → `200 OK`.


Command used for the tests:

```bash
dotnet test tests/LittleHaven.Tests --filter "FullyQualifiedName~FarmFencesBlockTopAndBottomButTheSidesAreOpen"
```

## Before: fails on `61e270d` (no fence collision)

Run at 2026-12-15T16:34:54Z:

```
  Failed LittleHaven.Tests.ValidationAndPersistenceTests.FarmFencesBlockTopAndBottomButTheSidesAreOpen [1 s]
  Error Message:
   Expected 422 BLOCKED_MOVE but got 200: {
  "requestId": "req-09af642331eb409c",
  "events": [],
  "state": {
    ...
    "playerPosition": {
      "x": 300,
      "y": 212,
      ...
  Stack Trace:
   at LittleHaven.Tests.ValidationAndPersistenceTests.FarmFencesBlockTopAndBottomButTheSidesAreOpen() in ...ValidationAndPersistenceTests.cs:line 48

Failed!  - Failed:     1, Passed:     0, Skipped:     0, Total:     1
```

This is the bug. The server accepted the hop over the south fence (line 48) and saved the player at (300, 212), inside the farm.

## After: passes on `36baf5b` (fix commit)

Run at 2026-12-15T16:36:36Z:

```
Passed!  - Failed:     0, Passed:     1, Skipped:     0, Total:     1
```


## What the fix changed (`36baf5b`)

```diff
 // World.cs – Solids
+            new(246, 146, 148, 6), // farm fence, north side (the farm is entered from the west/east sides only)
+            new(246, 214, 148, 6), // farm fence, south side

 // GameEngine.cs – ApplyMove
-        if (World.Collides(x, y))
+        // A player already overlapping a solid (e.g. an older save, before a fence became solid) may always walk out.
+        var stuck = World.Collides(s.Player.X, s.Player.Y);
+        if (!stuck && (World.Collides(x, y) || !World.PathClear(s.Player.X, s.Player.Y, x, y)))
             throw GameRuleException.Invalid("BLOCKED_MOVE", "Something solid is in the way.");
```

Each fix is needed by a different check:

- The new fence solids make a move *into* a fence fail (y = 218).
- `PathClear` makes a hop *across* a fence fail (y = 212). The landing spot is clear, but the path to it is not.
- The `stuck` escape keeps older saves playable: a player saved standing where a fence now is can still walk out.

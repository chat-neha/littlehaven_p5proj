# LittleHaven – Project Plan: Gap Remediation 

## Starting source revision

For Gap 1: c92f07bc10a55850b068ecff55e20e3333370be7 - Static view of the world, no camera pans  
For Gap 2: 61e270d8c5e184dbac6bc33dd8b7ee8127841197 - Fixing first prompt - touching the Heartwood tree. Fixed music issues  
For Gap 3: 146bd66e5c8e9cfdbe83bc20a995eaffd54639a1 - added meow sound to cat. changed aesthetic of the houses  

## Commits that fixed said gaps:

Fixing first prompt - touching the Heartwood tree. Fixed music issues. - 61e270d8c5e184dbac6bc33dd8b7ee8127841197  
Fixed bug - player being able to move through fences of farm - 36baf5b1eb702de551bbe2f059993882f072b017  
Improved audio-visual style, fixed a bug - starting prompt underlaid the story dialog box in edge case (start new game -> start another new game) - 9509eece0917ae662459c3e24e6fa4648bc79cd2  
  
## The 3 gaps:

### Gap 1: The first prompt must lead the player to the Heartwood

| Field | Detail |
|---|---|
| **Criterion** | On a new game, the first prompt directs the player to touch the Heartwood tree. Until they do, every action except moving (and touching the Heartwood) is rejected with `409 HEARTWOOD_FIRST` and leaves the game state unchanged. No quest is shown until the Heartwood is touched, and the Heartwood journal entry is shown only once. |
| **Owner** | N. Chatterjee |
| **Timebox** | 30 minutes |
| **Evidence Path** | Test: `tests/LittleHaven.Tests/GameplayTests.cs` → `QuestsStayHiddenUntilTheHeartwoodIsTouched` (lines 67–90)<br>Server rule: `src/LittleHaven.Api/Game/GameEngine.cs` (lines 158–162)<br>Client guide banner and arrow: `src/LittleHaven.Api/wwwroot/js/main.js` (`heartwoodLocked()`, line 509)<br>Fix commit: `61e270d` |
| **Evidence Status** | Fully Evidenced (automated test) |

### Gap 2: The player must not be able to walk through the farm fences

| Field | Detail |
|---|---|
| **Criterion** | The farm's north and south fences are solid. Any move into or across them is rejected with `422 BLOCKED_MOVE` and leaves the game state unchanged. The west and east sides stay open so the player can still reach the plots. |
| **Owner** | N. Chatterjee |
| **Timebox** | 30 minutes |
| **Evidence Path** | Test: `tests/LittleHaven.Tests/ValidationAndPersistenceTests.cs` → `FarmFencesBlockTopAndBottomButTheSidesAreOpen` (lines 42–59)<br>Fence collision areas: `src/LittleHaven.Api/Game/World.cs` (lines 155–156)<br>Server move check: `src/LittleHaven.Api/Game/GameEngine.cs` (`ApplyMove`, lines 199–207)<br>Fix commit: `36baf5b` |
| **Evidence Status** | Fully Evidenced (automated test) |

### Gap 3: The starting prompt must not appear underneath the story dialogue box

| Field | Detail |
|---|---|
| **Criterion** | Steps to reproduce: start a new game, then start another new game from the pause menu. The intro story captions must appear without the previous game's interaction prompt or guide banner left on screen underneath them. |
| **Owner** | N. Chatterjee |
| **Timebox** | 30 minutes |
| **Evidence Path** | Fix: `src/LittleHaven.Api/wwwroot/js/main.js` → `startIntro()` (lines 1190–1194) clears `#guide` and `#prompt` when the intro starts<br>Fix commit: `9509eec`<br>Manual check: run the reproduction steps above and confirm that only the intro captions are visible (attach a screenshot) |
| **Evidence Status** | Manual check only, depends on how the elements are rendered on browser |

## Verifying the evidence

You can cross-check the fixes for gaps 1 and 2 using the following two tests - QuestsStayHiddenUntilTheHeartwoodIsTouched and FarmFencesBlockTopAndBottomButTheSidesAreOpen  

```bash
dotnet test tests/LittleHaven.Tests --filter "FullyQualifiedName~QuestsStayHiddenUntilTheHeartwoodIsTouched|FullyQualifiedName~FarmFencesBlockTopAndBottomButTheSidesAreOpen"
```

**Result (at "Timestamp":"2026-12-15T09:18:57.172Z "):** `total: 2, failed: 0, succeeded: 2, skipped: 0`

The server log from that run shows each rule rejecting the action as expected:

| Gap | Log evidence |
|---|---|
| 1 | `Action rejected: ... action=PLANT target=plot-1 error_code=HEARTWOOD_FIRST status=409` and `action=TALK target=house error_code=HEARTWOOD_FIRST status=409`, followed by `action=TALK target=heartwood ... quest=learn_the_land` (applied) |
| 2 | Three `Action rejected: ... action=MOVE error_code=BLOCKED_MOVE status=422` entries (fence), followed by `action=PLANT target=plot-1` (applied, entering from the open west side) |  

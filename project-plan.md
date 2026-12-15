# LittleHaven – Project Plan: Gap Remediation (post W5.10 rehearsal)

## Starting source revision

| | Commit | Date | Note |
|---|---|---|---|
| **Starting revision (baseline)** | `c92f07bc10a55850b068ecff55e20e3333370be7` | 2026-12-09 12:57 +0530 | "Static view of the world, no camera pans": the last commit before work on the gaps began |
| Revision at time of writing | `bc06460790de1d7e5e1e21808140ad5492ec938d` | | Output of `git rev-parse HEAD` |

Compare the baseline with the fixes using:

```bash
git diff c92f07b..9509eec      # all three gap fixes
git show 61e270d               # Gap 1
git show 36baf5b               # Gap 2
git show 9509eec               # Gap 3
```

## Agreed gaps (3)

### Gap 1: The first prompt must lead the player to the Heartwood

| Field | Detail |
|---|---|
| **Criterion** | On a new game, the first prompt directs the player to touch the Heartwood tree. Until they do, every action except moving (and touching the Heartwood) is rejected with `409 HEARTWOOD_FIRST` and leaves the game state unchanged. No quest is shown until the Heartwood is touched, and the Heartwood journal entry is shown only once. |
| **Owner** | N. Chatterjee |
| **Timebox** | 2 hours |
| **Evidence Path** | Test: `tests/LittleHaven.Tests/GameplayTests.cs` → `QuestsStayHiddenUntilTheHeartwoodIsTouched` (lines 67–90)<br>Server rule: `src/LittleHaven.Api/Game/GameEngine.cs` (lines 158–162)<br>Client guide banner and arrow: `src/LittleHaven.Api/wwwroot/js/main.js` (`heartwoodLocked()`, line 509)<br>Fix commit: `61e270d` |
| **Evidence Status** | Fully Evidenced (automated test) |

### Gap 2: The player must not be able to walk through the farm fences

| Field | Detail |
|---|---|
| **Criterion** | The farm's north and south fences are solid. Any move into or across them is rejected with `422 BLOCKED_MOVE` and leaves the game state unchanged. The west and east sides stay open so the player can still reach the plots. |
| **Owner** | N. Chatterjee |
| **Timebox** | 1 hour |
| **Evidence Path** | Test: `tests/LittleHaven.Tests/ValidationAndPersistenceTests.cs` → `FarmFencesBlockTopAndBottomButTheSidesAreOpen` (lines 42–59)<br>Fence collision areas: `src/LittleHaven.Api/Game/World.cs` (lines 155–156)<br>Server move check: `src/LittleHaven.Api/Game/GameEngine.cs` (`ApplyMove`, lines 199–207)<br>Fix commit: `36baf5b` |
| **Evidence Status** | Fully Evidenced (automated test) |

### Gap 3: The starting prompt must not appear underneath the story dialogue box

| Field | Detail |
|---|---|
| **Criterion** | Steps to reproduce: start a new game, then start another new game from the pause menu. The intro story captions must appear without the previous game's interaction prompt or guide banner left on screen underneath them. |
| **Owner** | N. Chatterjee |
| **Timebox** | 1 hour |
| **Evidence Path** | Fix: `src/LittleHaven.Api/wwwroot/js/main.js` → `startIntro()` (lines 1190–1194) clears `#guide` and `#prompt` when the intro starts<br>Fix commit: `9509eec`<br>Manual check: run the reproduction steps above and confirm that only the intro captions are visible (attach a screenshot) |
| **Evidence Status** | Partly Evidenced (manual check only; no automated UI test) |

## Verifying the evidence

```bash
dotnet test tests/LittleHaven.Tests --filter "FullyQualifiedName~QuestsStayHiddenUntilTheHeartwoodIsTouched|FullyQualifiedName~FarmFencesBlockTopAndBottomButTheSidesAreOpen"
```

**Result (2026-12-15):** `total: 2, failed: 0, succeeded: 2, skipped: 0`

The server log from that run shows each rule rejecting the action as expected:

| Gap | Log evidence |
|---|---|
| 1 | `Action rejected: ... action=PLANT target=plot-1 error_code=HEARTWOOD_FIRST status=409` and `action=TALK target=house error_code=HEARTWOOD_FIRST status=409`, followed by `action=TALK target=heartwood ... quest=learn_the_land` (applied) |
| 2 | Three `Action rejected: ... action=MOVE error_code=BLOCKED_MOVE status=422` entries (fence), followed by `action=PLANT target=plot-1` (applied, entering from the open west side) |

## Scope notes

- Only the three gaps above were agreed for remediation.
- Commits `61e270d` and `9509eec` also contain changes outside these gaps: music fixes in `61e270d`, and audio-visual polish plus the intro art in `9509eec`. Reviewers should look at the files named in each gap's Evidence Path for the gap fix itself.

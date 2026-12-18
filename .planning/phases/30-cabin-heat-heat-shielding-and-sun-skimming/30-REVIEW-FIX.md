---
phase: 30-cabin-heat-heat-shielding-and-sun-skimming
fixed_at: 2026-12-18T08:10:00Z
review_path: .planning/phases/30-cabin-heat-heat-shielding-and-sun-skimming/30-REVIEW.md
iteration: 1
findings_in_scope: 3
fixed: 3
skipped: 0
status: all_fixed
---

# Phase 30: Code Review Fix Report

**Source review:** `30-REVIEW.md` (WR-01, WR-02, IN-01)
**Scope:** WR-01, IN-01 and the plan 30-03 cleanup, as set by the orchestrator, then WR-02 as the record fix (option A of the
code-review vote, 3 to 1). Fixed in one worktree, one commit per item.

| Finding | Outcome | Commit | Note |
|---|---|---|---|
| 30-03 cleanup | fixed | `87657334` | The bare dive height holds 5 m (measured 1,762.5 m against 1,765 m). No other assertion changed. |
| WR-01 | fixed | `8435b868`, `8a11e329` | The overheating question runs once per fixed step in the sim driver; the render driver posts a pending line once. The new cadence test showed the line 0 times at 30 Hz on the old code. The follow-up commit writes the flight gate as a positive comparison for the dead-mode tripwire. |
| IN-01 | fixed | `8da46a23` | `holdPodsUsed` counts the docked manifest; the scoop indicator's vertices, static sections and fill styles are built once. Fill styles unchanged. |
| WR-02 | fixed (record) | `252f2fa7` | Comments in `heat.ts` and `atmosphere.ts`, and FIDELITY row E-429. No code, pin or hash changed. |

Nothing under `src/sim/` changed but two comments (WR-02). No golden, hash, threshold or acceptance file changed. The `FIDELITY.md` line cells
into `render-driver.ts`, `sim-driver.ts`, `heat-warning.ts`, `draw.ts` and `heat.ts` moved with their lines; each names the same line of code
as before (checked line by line against the parent commit).

## WR-01: the warning per fixed step

`stepOnce` calls `askHeatWarning` after the step's events are dispatched, on the live state, layout, cabin and insulation; a death has by
then reset the warning and left no ship in flight. A `true` from `stepHeatWarning` sets `ctx.core.heatWarningPending`, which sits beside
`heatWarning` and is cleared with it at Load and at death. The render driver clears the flag on its next frame and posts "Cabin overheating"
for `MESSAGE_DURATION_SECONDS`, only while the ship is in flight: a line asked for by a step that a dock follows in the same frame is
dropped. The levels (128 warns, below 120 re-arms) and the D-01/E-420 rule are unchanged.

The cadence case is a climb out of Lave's air at 350 m/s from 4,370 m with the cabin at 128.18. The first step has no air factor yet and
cools the cabin to 127.999. Steps 2 and 3 lift it to 128.001 and 128.003, and the thinner air cools it from step 4 on. The review's exact case
(127.999 from 4,342.5 m) does not cross 128 in the session, because the first step's missing air factor cools it by 0.18. The test shows the
line exactly once at 30, 60 and 144 Hz. Run against the parent commit's source with the new tests, it fails at 30 Hz (0 appearances) and
passes at 60 and 144 Hz.

The render driver's other warning tests (four seconds, below 128, beside the skim text and a countdown, laser heat, re-arm, insulation) now
step the session's real sim driver before each drawn frame instead of drawing alone. A new case covers the dock drop; making the post
unconditional fails it. The Load and death tests also check that the pending flag is cleared.

A line asked for behind the open chart or the F5 overlay waits for the next drawn frame, so it now shows when the overlay closes. The old
check never ran behind the overlay and saw only a cabin that was still at 128 and heating when it closed.

`CHANGELOG.md`: the existing Unreleased line for the warning now also says it comes the same way at every frame rate.

## IN-01: the scoop HUD path

`holdPodsUsed(cargo, commodityUnits)` equals `holdPods(cargo, commodities).length` for a validated hold. For `kg` and `g` both give
`floor((500 + q) / 1000)` pods (scaled for grams), and an unknown key counts as tonnes in both. They differ only for a quantity that is not a
safe non-negative integer (`holdPodsUsed` gives NaN, `holdPods` skips it), which the profile never holds. The property test in
`tests/sim/economy/cargo.test.ts` already proves the equality over mixed units. A new HUD case checks a pre-roll manifest of food, gold
and gem stones at 19 and 20 pods, 499,999 g against 500,000 g, through both functions and the drawn status. The loaded commodities still
gate the count, as before.

In `draw.ts`, the quads' canvas vertices, the ready and full section tuples and their fill styles are module constants. The pulse writes three
strings a frame, one per section, from a constant prefix and its alpha. The review's alternative, a constant colour with `globalAlpha`, would
have changed the recorded fill styles the HUD tests read. `scoopSections` keeps its contract and now returns the shared constants for ready
and full. A new case checks the ready and pulsing fills (a NaN time included) against `scoopSections`, as the existing case did for full.

## WR-02: the record fix

The `heat.ts` header now says the arithmetic rounds as Oolite's does, but the geometry is read in double where Oolite reads `GLfloat`
fields. The `airResistanceAt` doc says the same for `OOPlanetEntity.m:516`. FIDELITY E-429 (excerpt `Entity.h:100-103`) records the
following:

- the reads: `PlayerEntity.m:2627-2633`, `ShipEntity.m:2234-2238` (float radius, double distance) and `OOPlanetEntity.m:516`;
- the measured effect;
- why bit equality is out of reach;
- the vote of 2026-12-18.

It quotes the project-wide divergence rule from PROJECT.md Key Decisions; no PROJECT.md row was added. The player cabin, air friction, skim
and NPC temperature rows link to it. The NPC row had 18 characters of room before Prettier would re-pad the whole table, so its note is the
short "geometry: E-429".

## Verification

Local Docker, in the fix worktree:

- Targeted Vitest runs of the touched suites: `render-driver`, `sim-driver`, `death-flow`, `save-controller`, `heat-warning`, the
  heat-shield and sun-skim scenarios, `tests/hud`, `cargo`, `dead-mode-gates`. All passed.
- `tests/contract/fidelity.test.ts` with `OOLITE_SRC` (pinned tree 7437f22): 24 passed, the verbatim case included, after each FIDELITY edit.
- `lint` exit 0 and `typecheck` exit 0 at the last commit.

Remote machine, at `8a11e329` (logs in `/tmp/wegolite-30/fix/`):

- `run --rm test` at `252f2fa7`: exit 1. `tests/guards/dead-mode-gates.test.ts` failed: `sim-driver.ts` had a third negative mode comparison.
  This was fixed in `8a11e329` without re-pinning.
- `run --rm test`: exit 0. 551 files passed and 1 skipped; 18,476 tests passed and 176 skipped. A second stage ran 1 file and 348 tests.
- `run --rm verify`: exit 0. The same unit counts, and the e2e fast subset passed 33.
- `run --rm e2e`, `tests/e2e/cabin-heat.spec.ts` and `tests/e2e/hud.spec.ts` (Chromium): exit 0, 7 passed.

---
phase: 25-police-legal-status-bounty-and-rating
plan: 16
subsystem: sim/law, sim/dock, sim/world/contacts, app/session, render/hud
tags: [docking-computer, law, fine-roll, scanner, hostile, legal-status]
status: complete
requires:
  - 25-05 (legal status line in flight)
  - 25-08 (fine charged at the docking, Home report)
  - 25-10 (police trees)
  - 25-11 (offence broadcast)
  - 25-15 (populated police fly their trees)
provides:
  - the docking computer refuses at red alert, a fugitive and a hostile station (LAW-03)
  - the fine roll of a docking by computer (keyed purpose dockfine, code 14)
  - StepOptions.government, read by stepSim
  - npcContacts hostile flag and the hostile / policeHostile scanner kinds and colours
affects:
  - every Shift+C in flight (refusal texts, fine roll)
  - the scanner colour of ships that fight the player
tech-stack:
  added: []
  patterns: [law facts derived by stepSim at the tick's start and handed to stepFlight through FlightTickFacts]
key-files:
  created:
    - src/sim/law/dock-check.ts
    - tests/sim/law/dock-check.test.ts
    - tests/e2e/law-docking.spec.ts
  modified:
    - src/sim/events.ts
    - src/sim/dock/computer.ts
    - src/sim/flight/step.ts
    - src/sim/sim.ts
    - src/sim/rng.ts
    - src/sim/combat/alert.ts
    - src/sim/world/contacts.ts
    - src/app/hud-model.ts
    - src/render/hud/draw.ts
    - src/app/session/step-options.ts
    - src/app/session/event-router.ts
    - tests/sim/dock-computer.test.ts
    - tests/sim/rng.test.ts
    - tests/sim/world/contacts.test.ts
    - tests/ui/hud-model.test.ts
    - tests/hud/projection.test.ts
    - tests/app/session-order.test.ts
    - tests/app/session/dock-fine.test.ts
    - tests/app/session/sim-driver.test.ts
    - tests/sim/law/arrival.test.ts
    - .planning/PROJECT.md
    - FIDELITY.md
    - CHANGELOG.md
decisions:
  - "The docking computer's law facts are derived only on a tick that carries a dockingComputer command and only with a combat state; a step without one refuses nothing for the law"
  - "The main station's hostility for the refusal is the world record's (target is the player, alert yellow or red), independent of range, as Oolite's isHostileTo:"
  - "dockComputerVerdict compares squared distances, as Oolite compares zero_distance with SCANNER_MAX_RANGE2, so 25,600 m is found and 25,601 m is not without float noise"
  - "The fine roll mixes the tick of the step's start into the keyed stateless purpose dockfine (code 14) forked from the world seed and PLAYER_ID; no stored stream moves"
  - "Without StepOptions.government (world-less unit flights, the frozen harness) there is no roll; buildStepOptions always supplies it from the system record"
  - "The scanner's hostile flag is npcContacts' own read of nav.targetId === PLAYER_ID && hasHostileTarget; presentation only"
requirements-completed: [LAW-03, LAW-02, LAW-01, AI-05]
metrics:
  duration: "about 1 h of this session after the context reset; the whole plan from 13:58Z"
  completed: 2026-12-09
estimate:
  tokens: 125000
  tasks: 3
actuals:
  tokens: 41300
  tasks: 3
  commits: 8
plan_head_before: d3183f860cc374efbfc0c9c811e0911b07fdb123
plan_head_after: c9544f94645ba411e9f5b7a62fe4f156bc101d29
---

# Phase 25 Plan 16: The law at the docking computer, its fine roll, and hostile ships on the scanner Summary

Shift+C now follows Oolite's `handleAutopilotOn:` order (red alert, station search, refusal of a fugitive or by a hostile station). A docking by computer that goes through rolls Oolite's fine chance on a keyed stateless draw, and the fine shows on docked Home. A ship that fights the player is red-orange on the scanner, and hostile police flash `police_color2`.

## What was built

### Task 1 (tracer): the refusals
- `src/sim/law/dock-check.ts`: `dockComputerVerdict` gives `"accepted"`, `"redAlert"`, `"outsideAegis"` or `"denied"`, in Oolite's order (`PlayerEntityControls.m:4657-4711`).
  - With a status of 50 or less the main station is found anywhere in the aegis. With a higher status it is found only within 25,600 m, inclusive.
  - The refusal applies to a status above 50, or to a station hostile to the player.
- `DockDeniedReason` gains `redAlert` and `denied`.
- `stepSim` derives `FlightTickFacts.dockLaw` from the combat state and the world at the tick's start (T-25-43). It uses `stationHostileToPlayer` in `alert.ts`.
- The router maps every reason to its text through an exhaustive record:
  - "Red Alert! Cannot engage docking computer." (D-08, device name only);
  - "Station refuses to issue docking instructions." (Oolite's `autopilot-denied`).
- Manual docking is never refused (T-25-45, test with a red hostile station and a fugitive).

### Task 2: the fine roll
- `dockFineDraw(worldSeed, tick)` draws 0..1023 from the purpose `dockfine` (code 14).
- `marksForFinesOnDocking({draw, government, legalStatus})` is `trunc(draw / (1 + government)) < status` and never marks a status of 0.
- `stepSim` rolls right after `stepFlight` when the flight events hold `docked` via the computer, so the router's docked case finds the mark. An existing mark stays.
- `StepOptions.government` comes from `system.government` in `buildStepOptions`. The Node replay (`tests/helpers/tick-script.ts`) uses the same builder, so it gets the fact with no edit.

### Task 3: the scanner
- `hasHostileTarget` is exported from `alert.ts`; no second copy was written.
- `npcContacts` adds `hostile: true` exactly when `nav.targetId === PLAYER_ID && hasHostileTarget(entity)`. Otherwise the key is absent, so existing literals and the five-field snapshot test stay as they were.
- The HUD kinds `hostile` and `policeHostile` keep the id `ship`.
- Scanner colours:
  - `HUD_SCANNER_HOSTILE_COLOR` "#ff4000" on both flash phases;
  - `HUD_SCANNER_POLICE_HOSTILE_COLOR` "#ff0080" on the flash phase, alternating with "#8000ff".
- The station stays green.

## The two session cases (acceptance), with their passing titles

Both are in `tests/app/session/dock-fine.test.ts`, under "the law in a stepped session (plan 25-16)". They use the real keyboard state, `createSimDriver`, `stepSim`, the priority AI (`?test=1&clock=manual&ai=1`), the router, the message queue, the station flow and the save controller. The test sets no mark and no status.

1. **A patrol's mark reaches the saved fine:**
   - Test: "should charge a patrol's mark at the next docking by hand, and save the paid state".
   - Setup: status 7, 1000.0 credits, and a two-Viper police group with the police tree 7 km away.
   - The patrol's tree marks the player. The player is then put in the slot with `placeShipInPortFrame` and docks by hand.
   - Result: credits 650.0, status 0, and the autosaved record holds `{mode: "docked", credits: 6500, legalStatus: 0}`.
2. **A seen offence reaches the HUD line:**
   - Test: "should make a clean player who fires at a clean trader in sight of a patrol an offender, said once on the HUD".
   - The player holds the fire key (KeyA) for one tick at an inert clean trader 1.5 km ahead, with a police Viper 20 km above.
   - Result: status 7, and "Legal status: Offender" appears on the HUD exactly once.
3. **A computer docking that the roll marked reaches the saved fine (plan behaviour, added):**
   - Test: "should save the fine of a docking by computer on a tick whose roll marks (true)", with its control "(false)".
   - Setup: Lave, status 50, 3000.0 credits. The session steps idle to the first tick whose roll marks (or does not mark), then Shift+C.
   - Result when marked: 500.0 credits and status 0 in the saved record. Control: 3000.0 credits and status 50.

## Browser spec, measured against its budget

`tests/e2e/law-docking.spec.ts` (remote, chromium, commit c00b2ad6):

| Test | Measured | Budget |
|------|----------|--------|
| a fugitive's Shift+C 10 km from the station is refused, and the ship stays in flight | 1.6 s | `NON_LAUNCH_BUDGET_MS = 3 * SLOW` = 90 s (first load, reload with Continue, the key and its answer) |
| an offender's Shift+C in a corporate state, on a tick whose roll marks, docks and is fined on Home | 3.1 s | `FINED_DOCKING_BUDGET_MS = NON_LAUNCH_BUDGET_MS + SLOW` = 120 s (one more wait, for docked Home) |

- There is no launch constant: each test starts in flight from a seeded save.
- In the second test the marking tick is computed inside the spec with `dockFineDraw` and `marksForFinesOnDocking`. The seed is `worldSeedFor(marketSeedForSystem(leesti.id), 0)`, which the save fixes, and the spec asserts `sim.epoch === 0`. No tick literal is written in the spec.
- The test checks:
  - one of Oolite's three sentence forms, matched by a pattern, because the second form names a creature from description list 6, which differs by system;
  - "You could pay only 100.0 ₢. Your legal status is still Offender.";
  - credits 0.

## Verification (real results)

| Check | Commit | Result |
|-------|--------|--------|
| Task 1 targeted: dock-check, dock-computer, dock-integrated, hyperspace, damaged-installed, session-order, tests/guards (local) | pre-c9e19555 | 49 files, 750 tests passed |
| Task 2 targeted: tests/sim/law, rng, tests/app/session, dock-computer (local) | pre-c2572e92 | 42 files, 1244 tests passed |
| Task 3 targeted: contacts, alert, hud-model, tests/hud, render-driver, tests/guards (local) | pre-f0002cfc | 55 files, 891 tests passed |
| typecheck (local) | each task | clean |
| lint (local, full, never alongside the guards) | each task | clean |
| FIDELITY contract against the pinned 7437f22 tree (local) | each task | 24/24 |
| e2e `law-docking.spec.ts` (remote) | c9e19555 | 1 passed (tracer) |
| e2e `law-docking.spec.ts` (remote) | c2572e92 | 1 failed: sentence word (fixed in c00b2ad6) |
| e2e `law-docking.spec.ts` (remote) | c00b2ad6 | 2 passed |
| `verify` (remote; full unit suite + e2e smoke) | c9544f94 | exit 0; unit 484 files passed, 1 skipped, 16267 tests passed, 173 skipped; e2e smoke 28 passed |
| `npm run test:acceptance` (remote) | c9544f94 | 21/21 passed, 88 s |
| `npm run test:acceptance:collisions` (remote) | c9544f94 | 21/21 passed, 94 s |

No twin hash, debris golden or world golden moved: the full suite is green with none re-pinned.

## TDD Gate Compliance

| Task | RED commit | RED evidence | GREEN commit |
|------|------------|--------------|--------------|
| 1 | e5d76903 | `.gsd/tdd-evidence/25-16/red-task1.json`: RED_EVIDENCE_OK (dock-computer "status of 51 at 25,600 m": docked instead of inFlight) | c9e19555 |
| 2 | 1421fc1a | `.gsd/tdd-evidence/25-16/red-task2.json`: RED_EVIDENCE_OK (rng "dockfine purpose": `RNG_PURPOSE_CODES.dockfine` undefined) | c2572e92 |
| 3 | 98539f6f | `.gsd/tdd-evidence/25-16/red-task3.json`: RED_EVIDENCE_OK (projection "hostile colour": `HUD_SCANNER_HOSTILE_COLOR` undefined) | f0002cfc |

- The evidence files are self-ignored (`.gsd/tdd-evidence/.gitignore`) and stay in the worktree.
- In the RED commits of Tasks 1 and 2, the new pure-module test files fail to load. This is expected, because the module or its exports did not exist yet. Each RED target is an assertion failure in a file that loads.
- Refactor step: none was needed beyond the GREEN commits.
- Tracer gate (Task 1): the targeted verify passed again, and the remote spec passed at c9e19555 before Task 2 started.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] `tests/sim/law/arrival.test.ts` docked a fugitive by computer**
- **Found during:** Task 2 (broader local sweep)
- **Issue:** "should leave the status and the mark when the ship docks" docked a status-64 player with Shift+C at the dock mouth. LAW-03 (Task 1) correctly refuses that player, so the test failed.
- **Fix:** the case uses a status of 50, the highest the main station still guides in. It is still marked, so the test's intent is unchanged: the status and the mark survive a docking.
- **Files:** `tests/sim/law/arrival.test.ts` (outside the plan's list). **Commit:** c2572e92

**2. [Rule 3 - Blocking] option-shape assertions in `tests/app/session/sim-driver.test.ts`**
- **Issue:** two `buildStepOptions` shape tests listed the exact keys, and the planned `government` fact added a key.
- **Fix:** `government: lave.system.government` was added to the expected shapes.
- **Files:** `tests/app/session/sim-driver.test.ts` (outside the plan's list). **Commit:** c2572e92

**3. [Rule 1 - Bug] the fine sentence in the browser spec**
- **Issue:** the spec listed Lave's three sentences, but the second names a creature from description list 6 ("batoids" in Lave, "talking treeoids" in Leesti).
- **Fix:** one pattern covers the three forms.
- **Commit:** c00b2ad6

**4. Test edits after the Task 1 RED commit**
- `dockComputerVerdict` takes a squared distance, because Oolite compares squared distances and 25,600 m must be found exactly. The test helper squares its distance.
- `expectRefused` asserts the mode first, so the RED output was valid TAP.
- Both edits are in c9e19555.

**5. Header correction**
- The `src/sim/dock/computer.ts` header still said the computer "only engages inside the station aegis". It now names the law checks.
- **Commit:** c9544f94 (docs)

**6. `tests/helpers/tick-script.ts` is unchanged**
- It builds its options through `buildStepOptions`, so the government reaches the Node replay without an edit.

## Files outside the plan's list
- `tests/sim/law/arrival.test.ts`, `tests/app/session/sim-driver.test.ts` (deviations 1 and 2).
- `src/sim/combat/alert.ts` changed in Task 1 (`stationHostileToPlayer`), although it is listed under Task 3.

## FIDELITY and decisions
- E-377: red-alert refusal. Divergence in the text only, which quotes the new PROJECT.md row "The docking computer refuses at red alert, in Oolite's words with the device's name (D-08, Phase 25)".
- E-378: station search (faithful).
- E-379: refusal of a fugitive or by a hostile station (faithful).
- E-380: fine roll (faithful, keyed draw named).
- E-381: scanner colour of a ship that fights the player (faithful, excerpt of the class switch `ShipEntity.m:5672-5687`).

## For later plans
- `StepOptions.government` exists. Without it, `stepSim` does not roll the docking fine.
- Purpose code 14 is `dockfine`. The next free code is 15.
- `DockDeniedReason` is `notInstalled | outsideAegis | redAlert | denied`, and the router's text record is exhaustive.
- `NpcContact.hostile?: true` and the HUD kinds `hostile` / `policeHostile` exist. The probe's contact ids are unchanged.
- Pre-existing and not changed: `npcContacts` maps `CLASS_MILITARY` to neutral. Oolite colours military like police (`ShipEntity.m:5672-5673`). No military ship spawns today.
- The roll mixes the tick of the step's start: the browser probe's `sim.tick` before `advanceTicks(1)` is the tick that is rolled.

## Known Stubs
None.

## Threat Flags
None: no new endpoint, storage or trust boundary. T-25-43 is mitigated: the law facts come from `stepSim`, never from a command. T-25-45 is mitigated: the manual-docking test with a hostile station and a fugitive.

## Self-Check: PASSED
- Files exist: `src/sim/law/dock-check.ts`, `tests/sim/law/dock-check.test.ts`, `tests/e2e/law-docking.spec.ts`.
- Commits on HEAD: e5d76903, c9e19555, 1421fc1a, c2572e92, c00b2ad6, 98539f6f, f0002cfc, c9544f94.

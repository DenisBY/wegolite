---
phase: 23-priority-ai-traders-and-pirates
plan: 32
subsystem: sim/world (ship field) and app/session (hyperspace refusal copy)
tags: [hyperspace, witch-blocked, hud, sorted-entities, fidelity, word-wrap]
status: complete
requires:
  - phase: 23-priority-ai-traders-and-pirates
    provides: "plan 23-13 (HUD word wrap), plan 23-31 (the clamp retired, throughHud/cutsOf), plan 23-14 (FIDELITY.md file order)"
provides:
  - "ShipField.blockingShip(position, scannerRange): the first blocking NPC ship in Oolite's sortedEntities order, NO_ENTITY when none"
  - "precedesInSortedEntities (src/sim/world/ship-field.ts): the exported pure order helper (ascending squared distance from the player, ties by ascending id) for plan 23-19's NPC exit"
  - "hyperspaceRefused.blockerId (appended, optional, present exactly with blocker \"ship\", not hashed)"
  - "WITCH_BLOCKED_TEMPLATE and witchBlockedLine (src/app/session/hyperspace-controller.ts): Oolite's witch-blocked string"
  - "HyperspaceFlowDeps.refusalCopy(reason, blocker?, blockerId?)"
  - "FIDELITY row \"Witch-blocked refusal line\" (E-213) amended; PROJECT.md row amended; CHANGELOG Changed line"
  - "todo 2026-11-20-hud-message-word-wrap-like-oolite moved to completed"
affects: [23-19]
actuals:
  tokens: 29294 # chars/4 over the realized diff (117177 chars, 8d372e0a..d16a14b8)
  tasks: 2
  commits: 3
plan_head_before: 8d372e0a1b56abd5d87739d7508643c0fc767a36
plan_head_after: d16a14b8
tech-stack:
  added: []
  patterns:
    - "The sim names an entity by id in an event; the app resolves the name from the live world during the dispatch and never stores the id (as commsSenderName in plan 23-13)"
    - "An app-side id parameter is typed from the event (Extract<SimEvent, ...>[\"blockerId\"]) so src/app never names EntityId"
key-files:
  created: []
  modified:
    - src/sim/world/ship-field.ts
    - src/sim/flight/step.ts
    - src/sim/events.ts
    - src/app/session/event-router.ts
    - src/app/session/hyperspace-controller.ts
    - src/content/stations.ts
    - tests/sim/world/ship-field.test.ts
    - tests/app/session/hyperspace-controller.test.ts
    - tests/e2e/hyperspace.spec.ts
    - tests/sim/compass-beacon.test.ts
    - tests/sim/hyperspace-blockage.test.ts
    - FIDELITY.md
    - CHANGELOG.md
    - .planning/PROJECT.md
    - .planning/todos/completed/2026-11-20-hud-message-word-wrap-like-oolite.md
key-decisions:
  - "The sorted-order origin is the player: blockingShip(position, ...) orders from `position`, which is the player's own position for the player's jump; plan 23-19 passes the player's position to precedesInSortedEntities when it tests blockage around an NPC"
  - "A blocking ship that is no longer in the world when the refusal is dispatched (killed on the completing tick) is named 'a ship' (UNKNOWN_SHIP_BLOCKER_NAME); recorded in the FIDELITY row"
  - "The NPC name is the catalogue `name` through identName (Oolite's displayName: display_name else name); no core shipdata.plist entry authors display_name, so it equals Oolite's `[blocker name]` for every NPC"
  - "PROJECT.md row (WORLD-20, Phase 22.1) amended: it said the witch-blocked line keeps Wegolite's wording until the localisation work; the owner-folded todo and this plan supersede that"
patterns-established:
  - "precedesInSortedEntities is the single Oolite sortedEntities order for any 'first ship in Oolite's loop' choice"
requirements-completed: [AI-02]
coverage:
  - id: D1
    description: "blockingShip names the first blocker in Oolite's sortedEntities order (nearer first, then lower id), NO_ENTITY when none, and agrees with blocks"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/world/ship-field.test.ts#ship field: the blocking ship in Oolite's sorted order (plan 23-32)"
        status: pass
    human_judgment: false
  - id: D2
    description: "A completing jump blocked by NPC ships emits hyperspaceRefused with blocker ship and blockerId of the nearer blocker"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/world/ship-field.test.ts#names the nearer of two blocking ships, as Oolite's sorted loop does"
        status: pass
    human_judgment: false
  - id: D3
    description: "The hyperspace flow posts 'Witchspace jump aborted (too close to Sidewinder Scout Ship).' for an NPC blocker, whole on the HUD; a vanished id says 'a ship'"
    requirement: AI-02
    verification:
      - kind: integration
        ref: "tests/app/session/hyperspace-controller.test.ts#a jump blocked by an NPC ship names the ship (plan 23-32)"
        status: pass
    human_judgment: false
  - id: D4
    description: "The station, nav buoy and witchpoint beacon lines are Oolite's string, whole on the HUD; the browser spec sees the Coriolis line in the joined HUD rows"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/app/session/hyperspace-controller.test.ts#refusalCopy names the origin system's station; names each buoy blocker by its Oolite name"
        status: pass
      - kind: e2e
        ref: "tests/e2e/hyperspace.spec.ts#a jump completed beside the station is refused as blocked (remote, snapshot d16a14b8)"
        status: pass
    human_judgment: false
  - id: D5
    description: "Records: FIDELITY row, PROJECT.md row, CHANGELOG line, the todo closed; full gate and frozen 20-seed run"
    verification:
      - kind: unit
        ref: "tests/contract/fidelity.test.ts"
        status: pass
      - kind: other
        ref: "remote verify exit=0 snapshot=d16a14b8; remote npm run test:acceptance 21/21 snapshot=d16a14b8"
        status: pass
    human_judgment: false
duration: 75min
completed: 2026-12-02
---

# Phase 23 Plan 32: the witch-blocked line in Oolite's words, naming the real blocker Summary

**A blocked jump now reads Oolite's `Witchspace jump aborted (too close to <name>).` with the real blocker's name: the station, `Navigation Buoy`, `Witchpoint Beacon`, or the NPC ship by its record name (for example `Sidewinder Scout Ship`), the NPC chosen as Oolite's `sortedEntities` loop chooses it.**

## Performance

- **Duration:** about 75 min (including the remote e2e, acceptance and `verify` runs)
- **Completed:** 2026-12-02
- **Tasks:** 2 of 2
- **Files modified:** 15

## Accomplishments

- `ShipField.blockingShip(position, scannerRange)` uses the same predicate as `blocks` (`isWitchspaceBlocked`). It returns the first blocking ship in Oolite's `sortedEntities` order: ascending squared distance from the player (`Universe.m:5084-5099`), ties by ascending id. The loop takes the first match (`ShipEntity.m:12513-12531`). It returns `NO_ENTITY` when no ship blocks. The order is the exported pure helper `precedesInSortedEntities`, which plan 23-19 reuses. The ship-field header no longer says Wegolite reports only the kind.
- The flight step's NPC branch puts the ship in the event as `blockerId`. `hyperspaceRefused` gains `blockerId?: EntityId`, appended and optional and not hashed. The player's cross-kind order (station, witchpoint buoy, nav buoy, NPC ships) is unchanged.
- The hyperspace flow passes `event.blockerId` to `refusalCopy`, which looks the ship up in the live world during the dispatch. It names the ship through `identName` (the NPC catalogue's name, which is Oolite's `[blocker name]`) and posts it in Oolite's string. The id is never stored, and `tests/guards/entity-id-scope.test.ts` passes.
- The three station lines (`STATION_RECORDS.witchBlockedLine`) and the two buoy lines use Oolite's string. The Dodecahedron line is exactly 60 glyphs, so it takes two HUD rows (strict `<`, plan 23-13). It still arrives whole, and `cutsOf` checks that.
- `tests/e2e/hyperspace.spec.ts` waits for `Witchspace jump aborted (too close to Coriolis Station).` in `messageRows` joined with single spaces, with whitespace runs collapsed. Nothing else in the spec changed. It passes on the remote.
- The FIDELITY row "Witch-blocked refusal line" (E-213) now covers Oolite's wording with every blocker's name and the NPC order. It also names the two remaining differences: Phase 18 D-09's cross-kind order, and the fact that Oolite's list is only approximately sorted. It quotes the new amendment sentence on the PROJECT.md row. CHANGELOG `[Unreleased]` has a Changed line. The folded todo moved to `completed/` with a resolution note that names plans 23-13, 23-31 and 23-32.

## Task Commits

1. **Task 1: a blocked jump names the NPC ship end to end (tracer)** - `a176f13b` (feat)
2. **Task 2 RED: the station and buoy lines in Oolite's words, the browser spec** - `c76ae43d` (test)
3. **Task 2 GREEN: the lines switched; the records; the todo closed** - `d16a14b8` (feat)

## TDD record

- **Task 1 (tracer), tests first.** The source files were temporarily put back to HEAD with `git checkout -- <file>` after the implementation had been archived to the scratchpad. The new tests then ran in Docker: 14 failed and 54 passed. The failures were the intended ones:
  - `blockingShip is not a function` and `precedesInSortedEntities is not a function` (6 ship-field cases).
  - The stepSim refusals had no `blockerId` (3 cases).
  - The member pin lacked `blockingShip`.
  - The controller produced the old `Witchspace jump aborted: too close to a ship` (2 cases).
  - `witchBlockedLine is not a function`.
  - The end-to-end case came back with an empty event list. Its destination (the first galaxy entry) was out of jump range, so the countdown never started. The test was corrected to Diso, inside the 7 LY range, before GREEN.

  With the implementation restored, all 68 passed.
- **Mutation (plan acceptance criterion).** `precedesInSortedEntities` was changed to sort by id only. Four tests then failed: "names the nearer of two blockers, even when it was added later", "names the nearer of two blocking ships, as Oolite's sorted loop does", the end-to-end "posts Oolite's line with the nearer blocker's record name", and "orders by squared distance first and by id only on a tie". The helper was restored afterwards.
- **Task 2 RED** (`c76ae43d`): 8 failed and 21 passed in `hyperspace-controller.test.ts`. Every failure was `expected 'Witchspace jump aborted: too close to…' to be 'Witchspace jump aborted (too close to…'`, the planned wording assertion. **GREEN** (`d16a14b8`): 136 files passed (4,416 tests, 3 skipped) across `tests/app`, `tests/sim/world`, `tests/guards` and `tests/contract/fidelity.test.ts`. `workflow.tdd_mode` is off, so no gate is enforced. The RED and GREEN commits exist in order anyway.

## Files Created/Modified

- `src/sim/world/ship-field.ts`: adds `blockingShip`, `precedesInSortedEntities` and the header update.
- `src/sim/flight/step.ts`: the refusal's NPC branch carries `blockerId`.
- `src/sim/events.ts`: `hyperspaceRefused.blockerId`.
- `src/app/session/event-router.ts`: `HyperspaceFlowDeps.refusalCopy` gains `blockerId`, which the flow passes through.
- `src/app/session/hyperspace-controller.ts`: adds `WITCH_BLOCKED_TEMPLATE`, `witchBlockedLine`, `UNKNOWN_SHIP_BLOCKER_NAME` and `blockingShipName`; puts every blocker's line in Oolite's string.
- `src/content/stations.ts`: the three `witchBlockedLine` values and their doc.
- Tests: `tests/sim/world/ship-field.test.ts`, `tests/app/session/hyperspace-controller.test.ts`, `tests/e2e/hyperspace.spec.ts`, plus `blockingShip` added to the two hand-built `ShipField` fakes (`tests/sim/compass-beacon.test.ts`, `tests/sim/hyperspace-blockage.test.ts`).
- Records: `FIDELITY.md`, `CHANGELOG.md`, `.planning/PROJECT.md`, `.planning/todos/completed/2026-11-20-hud-message-word-wrap-like-oolite.md`.

## Decisions Made

- **Order origin.** `blockingShip(position, …)` orders from `position`, which is the player for the player's jump. `precedesInSortedEntities` takes squared distances and ids, so plan 23-19 can order by the distance from the player while testing blockage around an NPC.
- **Vanished blocker.** A blocking ship can die on the very tick the countdown completes. It is then gone from the world when the router dispatches the refusal, so the line falls back to "a ship". The case is rare and is recorded in the FIDELITY row. The plan's "fallback its role's display name" cannot apply here, because without the entity there is no role to read. When the entity is found but its key has no catalogue name, `identName` falls back to the compiled target name and then the key.
- **Name source.** The catalogue `name` is Oolite's `displayName` (`display_name` else `name`). No core `shipdata.plist` entry authors `display_name` (`rg -c display_name` prints nothing), so it equals Oolite's `[blocker name]` for every NPC.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Two hand-built `ShipField` fakes**
- **Found during:** Task 1
- **Issue:** `tests/sim/compass-beacon.test.ts` and `tests/sim/hyperspace-blockage.test.ts` build `ShipField` literals. The new member broke their typecheck.
- **Fix:** Added `blockingShip: () => NO_ENTITY` and, for the "every ship blocks" fake, `() => FIRST_DYNAMIC_ID`. These files are outside `files_modified`.
- **Commit:** `a176f13b`

**2. [Rule 2 - Records] PROJECT.md row amended**
- **Found during:** Task 2
- **Issue:** The WORLD-20 Key Decisions row (Phase 22.1) still said the witch-blocked refusal "keeps Wegolite's wording until the HUD message texts are reviewed with the localisation work". The FIDELITY contract test requires every divergence cell to quote a PROJECT.md Key Decisions row.
- **Fix:** Appended one amendment sentence to the row. The FIDELITY row quotes that sentence.
- **Commit:** `d16a14b8`

**3. FIDELITY Wegolite pointer**
- The row now points at `src/content/stations.ts:105`. The doc comment grew by a line and moved the field.

**Total deviations:** 2 auto-fixed (1 blocking, 1 records), plus 1 pointer note. **Impact:** none on scope.

## Verification

- Task 1: `docker compose run --rm test npx vitest run tests/sim/world/ship-field.test.ts tests/app/session/hyperspace-controller.test.ts`: 68 passed. Wider run (`tests/sim`, `tests/app/session`, `tests/app/session-order.test.ts`, the entity-id guard): 209 files and 7,093 tests passed, 2 skipped. `typecheck` exited 0. `lint` passed after Prettier on the controller test. The tracer gate (auto mode) re-ran these on the committed tree: green.
- Task 2: `typecheck` exited 0. `lint` passed (ESLint and Prettier). Targeted Vitest: 136 files passed.
- Remote hyperspace spec (`run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/hyperspace.spec.ts"`): `exit=0 elapsed=207s snapshot=d16a14b8`, 3 passed, including "a jump completed beside the station is refused as blocked".
- Remote `verify`: `exit=0 elapsed=580s snapshot=d16a14b8`. Lint, typecheck and `assets:check` (no differences) passed. Unit tests: 394 files passed and 1 skipped, 13,018 tests passed and 83 skipped. e2e smoke: 28 passed.
- Frozen 20-seed acceptance (QUAL-12, `src/sim/world/ship-field.ts` changed): remote `run --rm test npm run test:acceptance`, `exit=0 elapsed=90s snapshot=d16a14b8`, **21 of 21** passed (epochs 1 to 20 plus the file). No world hash moved: the event field is not hashed, and no twin hash or golden was re-pinned.
- Every snapshot equals this branch's HEAD `d16a14b8`.

## Acceptance criteria

- `grep -c "blockingShip" src/sim/world/ship-field.ts` prints 3 (at least 1): PASS
- `grep -c "too close to a ship" src/app/session/hyperspace-controller.ts` prints 0: PASS
- The nearer-blocker case fails when the helper sorts by id only (mutation above): PASS
- `rg -c "Witchspace jump aborted: too close" src` prints nothing: PASS
- `rg -c "Witchspace jump aborted: too close" tests/e2e` prints nothing: PASS
- `grep -c "approximately sorted" FIDELITY.md` prints 1: PASS
- `test -f .planning/todos/completed/2026-11-20-hud-message-word-wrap-like-oolite.md` exits 0: PASS
- `grep -c "23-32" FIDELITY.md` prints 1: PASS
- `docker compose run --rm typecheck` exits 0: PASS
- The remote `verify` exit line and the 20-seed run (21 of 21) are recorded above: PASS

## Skills read

`.claude/skills/typescript-best-practices/SKILL.md`, `principle-type-system-discipline`, `principle-boundary-discipline`, `principle-test-behavior-not-implementation` and `render-skills-pointer` were read with the Read tool. `vitest` and `playwright-best-practices` were loaded with the Skill tool. No three.js skill was loaded, because the HUD is Canvas 2D and the rest is pure sim. `javascript-testing-expert` was not loaded: this plan writes no property tests.

## Threat Flags

None beyond the plan's register. T-23-67: the name comes only from compiled records (`identName`), and an unknown id falls back to a fixed string drawn as Canvas 2D text. T-23-68: `blockingShip` is a pure function of positions and ids, the event field is not hashed, and the 20-seed run is 21 of 21.

## Next Phase Readiness

Plan 23-19 can choose the NPC exit's blocker with `precedesInSortedEntities`, ordering by the squared distance from the player. Steps 1 to 4 of the word-wrap todo are done, and the todo is closed.

## Self-Check: PASSED

- Commits on this branch (`git rev-list --count 8d372e0a..HEAD` = 3 before this SUMMARY): a176f13b, c76ae43d, d16a14b8
- Moved todo present: .planning/todos/completed/2026-11-20-hud-message-word-wrap-like-oolite.md

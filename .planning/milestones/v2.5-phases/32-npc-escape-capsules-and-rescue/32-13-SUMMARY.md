---
phase: 32-npc-escape-capsules-and-rescue
plan: 13
subsystem: app-hints
tags: [hint, escape-capsule, settings, fidelity, crew-name, playwright]

requires:
  - phase: 32
    provides: "32-02: the measured crew-name orders; 32-04: spawnTestCapsules and isEscapeCapsule; 32-08: the capsule tow; 32-10: capsules as cargo blips; 32-11: the relaunch; 32-12: the settlement draw and the Docking Report card"
provides:
  - "HintId escapeCapsule, the thirteenth hint, its text and its trigger"
  - "capsuleNearPlayer(world, position) in src/sim/world/capsule.ts: a boolean, no entity id leaves the sim"
  - "tests/e2e/capsule-hint.spec.ts: the hint shown once in the browser and kept across a reload"
  - "FIDELITY rows E-451 to E-455 (hint, %H, measured name order, settle draw, relaunched capsule speed); E-364 amended to the Docking Report card"
affects: [32-14]

plan_head_before: acc9bef5b5ec9dac70a712043a443f3dc7142455
plan_head_after: 9dd9653f7d4f4325fa50da4fcfd98201b41a99a0

actuals:
  tokens: 11200
  tasks: 3
  commits: 3

tech-stack:
  added: []
  patterns:
    - "A first-use fact hint offered after the gauge hints, marked seen when shown, fed by a boolean read from the world"

key-files:
  created:
    - tests/sim/world/capsule-near.test.ts
    - tests/e2e/capsule-hint.spec.ts
  modified:
    - src/settings/schema.ts
    - src/app/hints.ts
    - src/app/session/render-driver.ts
    - src/sim/world/capsule.ts
    - tests/app/hints.test.ts
    - tests/settings/schema.test.ts
    - FIDELITY.md

key-decisions:
  - "capsuleNearPlayer takes the range from SCANNER_MAX_RANGE in src/sim/flight/torus.ts (the constant src/sim/world/comms.ts already imports), not from src/sim/ai/priority/helpers.ts: the same 25,600 m without a world-to-AI import"
  - "The seen blob reader already drops unknown ids and caps the list at MAX_HINTS_SEEN, so the thirteenth id needed no reader change"

requirements-completed: [LAW-05, AI-17]

coverage:
  - id: D1
    description: "The first live capsule within 25,600 m of the player in flight shows the hint once, after the gauge hints, marked seen and kept in wegolite.settings; an old blob without the id stays valid"
    requirement: "AI-17"
    verification:
      - kind: unit
        ref: "tests/app/hints.test.ts#the escape capsule hint (Phase 32, D-13)"
        status: pass
      - kind: unit
        ref: "tests/settings/schema.test.ts#keeps a blob of the twelve hint IDs of before the capsule hint valid"
        status: pass
      - kind: e2e
        ref: "tests/e2e/capsule-hint.spec.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "capsuleNearPlayer is true for a live capsule at 25,599 m and false at 25,601 m, for a capsule in tow, a dead one, a hulk, a cargo pod and with no world"
    requirement: "AI-17"
    verification:
      - kind: unit
        ref: "tests/sim/world/capsule-near.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "FIDELITY records the hint, %H in a crew surname, the measured name order, the keyed settle draw and the relaunched capsule's forward speed, and names the Docking Report card in E-364"
    requirement: "LAW-05"
    verification:
      - kind: unit
        ref: "tests/contract/fidelity.test.ts (also with OOLITE_SRC at 7437f22)"
        status: pass
    human_judgment: true
    rationale: "The hint's words and the five divergence rows are for the plan and code reviewers to agree on; they have not been reviewed"

duration: 90min
completed: 2026-12-21
status: complete
---

# Phase 32 Plan 13: The escape capsule hint and the phase's FIDELITY rows Summary

**A capsule in scanner range now tells a new pilot once, on the message line, to scoop it for a reward (the thirteenth first-use hint, kept in `wegolite.settings`), and FIDELITY records the hint, `%H` in crew names, the measured name order, the keyed settlement draw and the relaunched capsule's speed.**

## Performance

- **Duration:** about 1 h 30 min (about 1 h of it the remote verification runs)
- **Tasks:** 3
- **Files modified:** 9

## Accomplishments

- `escapeCapsule` is the last `HintId` (13 of at most 16). `hintText` returns "Escape capsule nearby: scoop it with Fuel Scoops for a reward at the station." (no key in it); the controller offers it in flight after the gauge hints when `HintContext.capsuleNearby` is true and marks it seen when shown. A stored blob of the twelve older ids reads valid and its pilot still gets the hint.
- `capsuleNearPlayer(world, position)`: a live, non-dead escape capsule that is not TRACTORED, inside `SCANNER_MAX_RANGE` by squared distance, a loop with no allocation beyond the vector difference; `showHint` in the render driver fills `capsuleNearby` from it with the live world and the state's position.
- `tests/e2e/capsule-hint.spec.ts` (manual clock, probe reads only, no screenshots): a test capsule 200 m ahead makes `probe.hint` the full text and `hints` includes `escapeCapsule` and the stored blob does; after a reload and another capsule the hint does not come again once the hints before it have passed; no console error.
- FIDELITY: E-451 the hint (newcomer text, divergence), E-452 `%H` at display time (divergence), E-453 the name order, `+` operand order and apostrophe capitalisation as 32-02 measured them (faithful), E-454 the keyed `settle` draw (divergence), E-455 the relaunched capsule's forward speed (divergence, both drift terms on each side, the gap bounded at 2 s and 50 m). E-364 names the `Docking Report` card, lists the rescue lines before the fine and points at the render line of `src/ui/docked.ts`.

## Task Commits

1. **Task 1: hint, trigger and settings id (tracer)** - `1ac98b78` (feat)
2. **Task 2: browser spec** - `655e9d4a` (test)
3. **Task 3: FIDELITY rows** - `9dd9653f` (docs)

## Verification

- Local: targeted Vitest `tests/app tests/settings tests/guards tests/sim/world/capsule-near.test.ts` 124 files, 2,670 tests passed after one test fix; typecheck 0; lint 0 after Prettier realigned three table cells; `tests/contract` 10 files, 101 passed, also with `OOLITE_SRC` at a `git archive 7437f22` tree (every excerpt, the new ones included, reproduced verbatim).
- Guard mutations: `capsuleNearPlayer` without the TRACTORED test fails the in-tow case; `<=` with a 1 % wider range fails the 25,601 m case.
- Remote (snapshot `9dd9653f`): full `test` exit 0 (601 files passed, 1 skipped; 19,578 tests passed, 184 skipped; plus the separate project 348 passed); `verify` exit 0 (33 Chromium specs passed); `capsule-hint.spec.ts` with `launch.spec.ts` (run at `655e9d4a`) 5 passed.
- Acceptance (`capsule.ts` is under `src/sim/world/`): `npm run test:acceptance` exit 0, 21 of 21 (epochs 1 to 20), 92.9 s; `npm run test:acceptance:traffic` exit 0, 21 of 21 tests passed, 1,998 s (snapshot `9dd9653f`).
- Preservation gate (`package.json`, `package-lock.json`, `tests/golden`, `tests/acceptance`, `src/sim/combat`, `src/sim/npc`, `src/sim/law`, `CHANGELOG.md` against `acc9bef5`): empty.

## Decisions Made

See `key-decisions`. No CHANGELOG line, as the plan says: no capsule exists in normal play before plan 32-14.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Existing tests assumed twelve hint ids**
- **Found during:** Task 1
- **Issue:** `tests/app/hints.test.ts` and `tests/settings/schema.test.ts` pinned `altitude` as the last of twelve ids and "the eleven older ids".
- **Fix:** the id list, the "twelfth id" case and the eleven-id blob case now exclude `escapeCapsule`; the context helper carries `capsuleNearby: false`.
- **Commit:** `1ac98b78`

**2. [Rule 1 - Reference] Oolite line numbers in the plan were a few lines off**
- The plan cites `PlayerEntityContracts.m:131-134` for the slave branch and `OOCharacter.m:150-170` for the name; at the pinned commit they are `:132-135` and `:170-172` (`:171` is the `stringWithFormat:`, `:192` the `+` expression). The rows and excerpts (E-451 `:132-136`, E-453 `:170-180`, E-454 `:97-113`) cite the real lines, checked verbatim against the tree.
- **Commit:** `9dd9653f`

**3. [Rule 3 - Blocking] The fidelity contract needs a PROJECT.md quote first**
- **Issue:** the contract takes the first double-quoted string of a divergence row and requires it in PROJECT.md. E-364's first quote was "GalCop Fine", which only PROJECT.md line 442 still carries; naming the new header in double quotes would have failed the contract.
- **Fix:** E-364 names the card `Docking Report` in backticks so its first quote stays the Key Decision; the four new divergence rows quote the project-wide rule "Diverge from Oolite where it is clearly better and the reviewer models agree". PROJECT.md was not edited (not in the plan's files): its line 442 still says "GalCop Fine".
- **Commit:** `9dd9653f`

**4. [Note] Stale FIDELITY references re-pointed**
- As the brief asked, 15 existing rows whose Wegolite cell cites `src/app/session/event-router.ts`, `src/ui/station-model.ts` or `src/ui/docked.ts` and moved with earlier Phase 32 plans were re-pointed (only the reference changed). Each was found by reading the cited line at the commit that last touched the row and matching that text, with its neighbours, in the current file (one unique match each). E-364 now cites `src/ui/docked.ts:155`, the render of the report's lines (the card's header is `index.html:1804`). The Phase 31 rows E-433 and E-434 moved by 13 lines, the older ones by 109.
- **Commit:** `9dd9653f`

**Total deviations:** 4 (1 Rule 1 reference fix, 2 Rule 3, 1 note). **Impact:** none on behaviour.

## Not reviewed

The hint's words (D-13) and rows E-451, E-452, E-454 and E-455 are divergences from Oolite and have not been seen by the reviewer models; each row says "not yet reviewed". Row E-453 is `faithful`: its three orders were measured against 394 of Oolite's own characters.

## Issues Encountered

- The `getTractoredBy`, `v_forward * flightSpeed` and `self velocity` gates of Task 3 all hold on the E-455 row (row-scoped grep).
- The three Phase 32 files the brief names as shifted were `src/app/session/event-router.ts`, `src/ui/docked.ts` and `src/ui/station-model.ts` (the brief wrote `src/app/station-model.ts`).

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

Plan 32-14's switch-on makes capsules reach normal play, so the hint and its CHANGELOG line (which 32-14 owns) appear together. No blockers.

## Self-Check: PASSED

Both created files exist; commits 1ac98b78, 655e9d4a and 9dd9653f are ancestors of HEAD.

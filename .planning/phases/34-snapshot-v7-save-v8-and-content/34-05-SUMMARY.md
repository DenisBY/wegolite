---
phase: 34-snapshot-v7-save-v8-and-content
plan: 05
subsystem: sim
tags: [player-combat-state, hash, sanitizer, missiles, ecm, injectors, target-memory, vitest, fast-check]

requires:
  - phase: 34 plan 01
    provides: baseline/ (checksums of the goldens and fixtures, the hash-literal inventory)
  - phase: 34 plan 03
    provides: MAX_PLAYER_PYLONS, PLAYER_TARGET_MEMORY_SIZE and MAX_ECM_TICKS_LEFT in src/sim/world/limits.ts
provides:
  - "Types PlayerMissileStatus and PlayerTargetMemory in src/sim/combat/state.ts"
  - "Optional PlayerCombatState members missileStatus, activePylon, pylonTargets, targetMemory, ecmTicksLeft and injectorsOn, each absent while it carries nothing"
  - "Combat hash parts mst:, pyl:, ptg:, tmem:, ecm: and inj:on after hold:, in that order"
  - "clearMissileState, called at a dock, a launch, a hyperspace arrival and the player's death"
  - tests/sim/combat/v7-player-fields.test.ts
affects: [34-06, 34-07, 36, 37, 39, 40, player-combat-state, hash]

actuals:
  tokens: 10048
  tasks: 2
  commits: 4
plan_head_before: da02aa1f6b8cc7a68ffb8ff9a4d568148e2904a9
plan_head_after: 4717f8e792094063b0cb2a473190a4ea081baacd

tech-stack:
  added: []
  patterns:
    - "A player combat member that may carry nothing is optional and absent then, as markedForFines is: no state literal and no hash changes"
    - "A list of target ids has fixed slots: the repair blanks a slot in place and never shifts another"

key-files:
  created:
    - tests/sim/combat/v7-player-fields.test.ts
  modified:
    - src/sim/combat/state.ts
    - src/sim/combat/step.ts
    - src/sim/combat/death.ts
    - tests/sim/combat/v6-player-fields.test.ts
    - tests/sim/combat/dock-reset.test.ts
    - tests/sim/combat/death.test.ts

key-decisions:
  - "A target memory of 16 blank slots is removed without a repair whatever its index, because the index decides nothing then"
  - "A list that turns blank only through its repair (every id bad, or the one lock beyond slot 4) is removed and counts one repair"
  - "The player's death clears only the missile status, the pylon targets and the target memory, as the plan's table says; the active pylon, the E.C.M. and the injector switch stay on the frozen dead state"

requirements-completed: [FOUND-23]

coverage:
  - id: D1
    description: "A fresh player combat state has none of the six members, is pristine and prints the version-6 text"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/sim/combat/v7-player-fields.test.ts#should serialise a fresh state to the text it had before the fields existed"
        status: pass
      - kind: other
        ref: "sha256sum -c of baseline/goldens.sha256, content-goldens.sha256 and fixtures.sha256; comm -23 of baseline/hash-literals.txt"
        status: pass
    human_judgment: false
  - id: D2
    description: "Each member prints its own part, and all six print after the hold in the order mst, pyl, ptg, tmem, ecm, inj"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/sim/combat/v7-player-fields.test.ts#should print the six parts after hold: in the order mst, pyl, ptg, tmem, ecm, inj"
        status: pass
    human_judgment: false
  - id: D3
    description: "Every member is kept at its bounds and repaired one step outside them, with one repair per member; the repair is idempotent"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/sim/combat/v7-player-fields.test.ts#sanitizeCombat"
        status: pass
    human_judgment: false
  - id: D4
    description: "The target memory keeps its 16 slots: a bad or repeated id is blanked in its own slot, and no other slot and not the index moves"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/sim/combat/v7-player-fields.test.ts#should blank the id of slot 1 again in slot 5 of the target memory in its own slot and keep the index, one repair"
        status: pass
    human_judgment: false
  - id: D5
    description: "A dock clears all six members; a launch and a hyperspace arrival clear the status, the pylon targets and the memory and keep the other three"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/sim/combat/v7-player-fields.test.ts#stepPlayerCombat"
        status: pass
      - kind: integration
        ref: "tests/sim/combat/dock-reset.test.ts#the v7 members at a dock and a launch (FOUND-23)"
        status: pass
    human_judgment: false
  - id: D6
    description: "The player's death clears the missile status, the pylon targets and the target memory"
    requirement: FOUND-23
    verification:
      - kind: unit
        ref: "tests/sim/combat/death.test.ts#clears the missile status, the pylon targets and the target memory (FOUND-23)"
        status: pass
    human_judgment: false

duration: 29min
completed: 2026-12-23
status: complete
---

# Phase 34 Plan 05: The Player's Version-7 Combat State Summary

**Six optional members of the player's combat state (missile status, active pylon, a target per pylon, the 16-slot target memory, the running E.C.M. and the injector switch), hashed and repaired when present, invisible when absent, and cleared so that no lock outlives its world**

## Performance

- **Duration:** 29 min, about 12 of them the full run on the test machine
- **Started:** 2026-12-23T14:23Z
- **Completed:** 2026-12-23T14:52Z
- **Tasks:** 2
- **Files modified:** 7 (3 source modules, 4 test files of which 1 new)
- **Start commit (`$START`):** `da02aa1f6b8cc7a68ffb8ff9a4d568148e2904a9`

## Accomplishments

- `PlayerCombatState` holds `missileStatus`, `activePylon`, `pylonTargets`, `targetMemory`, `ecmTicksLeft` and `injectorsOn`. Each is absent while it carries nothing, so no state literal and no hash changed. None is in the world snapshot or the save.
- `serializeCombat` prints the present ones after `hold:` as `mst:`, `pyl:`, `ptg:`, `tmem:`, `ecm:` and `inj:on`, in that fixed order.
- `sanitizeCombat` repairs each member against the bounds of `limits.ts`. The ident target, the pylon targets and the remembered targets share one id check, which accepts the static ids.
- `clearMissileState` runs at a dock, a launch, a hyperspace arrival and the player's death. A dock clears the other three members too.
- The `fuelAccumulator` doc now says that 0 is the lower bound with the injectors too; no code changed there.

## Task Commits

1. **Task 1 RED: failing tests for the six members** - `6c0f9a91` (test)
2. **Task 1 GREEN: the members, their hash parts and their repair** - `f639f5a6` (feat)
3. **Task 2 RED: failing tests for the four boundaries** - `16933acd` (test)
4. **Task 2 GREEN: `clearMissileState` and its four calls** - `4717f8e7` (feat)

## TDD record

| | RED run | Target | Classifier |
|---|---|---|---|
| Task 1 | exit 1, 69 failed, 16 passed | `v7-player-fields.test.ts > serializeCombat > should print missileStatus "armed" as mst:armed after the version-6 text`; expected the text with `\|mst:armed`, got the version-6 text | `RED_EVIDENCE_OK` |
| Task 2 | exit 1, 6 failed, 129 passed | `death.test.ts > ... > clears the missile status, the pylon targets and the target memory (FOUND-23)`; expected no `missileStatus`, got `locked` | `RED_EVIDENCE_OK` |

Semantic assessment: both targets ran and failed on the planned assertion, not on a load, syntax or fixture fault. For Task 2 the first target gave a multi-line diff, which the TAP adapter refuses (`invalid_record`), so the target with a one-line message was recorded instead.

## Scratch Proofs

Each broken copy was mounted over the source file in the container; the worktree was never edited. Files run: `v7-player-fields`, `dock-reset` and `death`.

| Break | Failing tests |
|-------|---------------|
| a repeated id in the memory is kept | 2 |
| a bad slot of the memory is dropped instead of blanked | 4 |
| E.C.M. bound 301 | 1 |
| active pylon bound 4 | 1 |
| a pylon list of five is not cut | 2 |
| the static ids are refused | 2 |
| `isPristineCombat` ignores the injectors | 2 |
| a dock keeps the E.C.M. | 2 |
| a launch clears nothing | 2 |
| a jump clears nothing | 1 |
| a jump clears the injectors too | 1 |
| a death clears nothing | 1 |

## Verification

| Command | Result |
|---------|--------|
| Task 1 verify (`v7-player-fields`, `v6-player-fields`, the missiles tripwire) | exit 0, 142 passed |
| Task 2 verify (the four combat files, then `sha256sum -c --quiet` of the goldens) | exit 0, 157 passed, no golden named |
| `sha256sum -c --quiet` of `content-goldens.sha256` and `fixtures.sha256` | exit 0 each |
| `docker compose run --rm lint` at `4717f8e7` | exit 0 |
| `docker compose run --rm typecheck` | exit 0 |
| Full suite on the test machine, snapshot `4717f8e7` (the plan's last code commit) | exit 0 in 699 s; 608 files passed, 1 skipped; 19927 tests passed, 184 skipped; second run 348 passed |
| `LC_ALL=C comm -23 baseline/hash-literals.txt <new inventory>` | prints nothing; both files have 157 lines |

Acceptance criteria by `rg -c`: `targetMemory` in state.ts 9 after Task 1; `clearMissileState` in state.ts 6, in step.ts 3, in death.ts 3. The pristine text of the new test file equals the one of `v6-player-fields.test.ts` (`diff` of the two lines prints nothing).

## Decisions Made

See `key-decisions` in the frontmatter. The first two settle cases the plan leaves open; the third follows its table.

## Deviations from Plan

None in behaviour or scope. Two notes:

- The plan's TDD tasks each have a RED commit whose tests fail by design (neither RED commit typechecks), as in plan 34-03. The brief's rule "every commit leaves the full suite green" holds for the two GREEN commits; the full suite ran at the second one only.
- The dock and launch cases stand in both `dock-reset.test.ts` (through `stepSim`) and `v7-player-fields.test.ts` (through `stepPlayerCombat`). The jump case stands only in the second file, because a jump is no dock reset.

## Issues Encountered

- No advisor model was available in this session, so the consults that the user's global instructions ask for did not happen.
- `docker compose run --rm lint` took more than four minutes while plan 34-04 ran its own beside it.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Nothing sets any of the six members yet. A writer deletes a member that carries nothing (pylon 0, no lock, no running E.C.M.) instead of storing the empty value; `sanitizeCombat` counts `activePylon` 0, `ecmTicksLeft` 0 and `injectorsOn` false as repairs.
- FIDELITY rows owed for the two divergences at a dock: Phase 36 for the active pylon (Oolite keeps it), Phase 37 for the E.C.M. (Oolite lets it run out). Plan 34-06's seams guard names both.
- Phase 39: Oolite also switches the injectors off when the player is destroyed (`PlayerEntity.m:6199`). `killPlayer` leaves `injectorsOn` alone, as this plan's table covers only the first three members at a death. The dead state is frozen, so it matters only to what reads the state after a death, such as a sound or the HUD.
- `EntityId`s in `pylonTargets` and `targetMemory` are valid in the current world only. A target that leaves the world in flight is not dropped by anything yet: Phases 36 and 40 owe that, as `updateIdentTarget` does it for the ident.
- `.planning/STATE.md`, `ROADMAP.md` and `REQUIREMENTS.md` were not touched. FOUND-23 is shared with sibling plans.

## Self-Check: PASSED

- The created file `tests/sim/combat/v7-player-fields.test.ts` exists.
- Commits `6c0f9a91`, `f639f5a6`, `16933acd` and `4717f8e7` are ancestors of HEAD.
- `commits: 4` is `git rev-list --count da02aa1f..4717f8e7`, read from the ledger file.

---
*Phase: 34-snapshot-v7-save-v8-and-content*
*Completed: 2026-12-23*

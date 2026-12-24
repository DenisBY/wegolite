---
phase: 35-missile-flight-and-blast
plan: 18
subsystem: ui
status: complete
tags: [missile, scanner, hud, contacts]

requires:
  - phase: 35-missile-flight-and-blast
    provides: "isCraftKind and the spawn of a live missile (plan 35-02)"
provides:
  - "npcContacts lists every live missile, with the NpcContactKind member missile and never hostile"
  - "HudContact kind missile and HUD_SCANNER_MISSILE_COLOR (#00ffff) on the scanner"
affects: [35-06, 35-08, 35-15, phase-36]

estimate:
  tokens: 50000
  tasks: 2
actuals:
  tokens: 2804
  tasks: 2
  commits: 2
plan_head_before: a3bae60eb91b17790ebf946e403af92339a7e331
plan_head_after: b9b0015f

tech-stack:
  added: []
  patterns:
    - "A new body with a scanner colour of its own gets a contact kind, not a second contact list"

key-files:
  created: []
  modified:
    - src/sim/world/contacts.ts
    - src/app/hud-model.ts
    - src/render/hud/draw.ts
    - tests/sim/world/contacts.test.ts
    - tests/ui/hud-model.test.ts
    - tests/hud/projection.test.ts

key-decisions:
  - "The HudContact id of a missile is `ship`, as for every non-cargo body in the contact list; only its kind is `missile`. The plan names no new id member."

requirements-completed: [AI-06]

coverage:
  - id: D1
    description: "A live missile is a contact of its own kind, in id order among the ships, never hostile, with no id and no owner"
    requirement: AI-06
    verification:
      - kind: unit
        ref: "tests/sim/world/contacts.test.ts, npcContacts missiles (plan 35-18)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The scanner draws the missile's blip in #00ffff on both flash phases"
    requirement: AI-06
    verification:
      - kind: unit
        ref: "tests/hud/projection.test.ts, scannerContactColor; tests/ui/hud-model.test.ts"
        status: pass
    human_judgment: true
    rationale: "The colour mapping is tested; the blip of a real missile is first seen in a browser in plan 35-15."

duration: 111min
completed: 2026-12-24
---

# Phase 35 Plan 18: Missile blip Summary

**A missile in flight is a contact of its own kind and a cyan (`#00ffff`, Oolite's `missile_color`) blip on the scanner, never a hostile one**

## Performance

- **Duration:** about 111 min (about 16:59 to 18:50 UTC), most of it waiting for the test machine; the start was not recorded and is taken from the base commit and the first test run
- **Tasks:** 2
- **Files modified:** 6
- **`$START`:** `a3bae60eb91b17790ebf946e403af92339a7e331`

## Accomplishments

- `npcContacts` takes every craft kind (`isCraftKind`), so a live missile stands among the ships in ascending id order. Cargo, wrecks and dead missiles stay out.
- `CLASS_MISSILE` gives the kind `missile` before every other test (`ShipEntity.m:5663-5664`). `hostile` is computed for ships only, so a missile aimed at the player carries none.
- The HUD model hands on the kind, and `scannerContactColor` draws it in `#00ffff` (`ShipEntity.m:5584`).

## Task Commits

1. **Task 1: A live missile is a contact of its own kind** - `4a957efb` (feat)
2. **Task 2: The cyan blip** - `b9b0015f` (feat)

## Verification

| Check | Where | Exit | Last result |
| --- | --- | --- | --- |
| Task 1 `<automated>`, Vitest part (4 files) | dev-host | 0 | 4 files, 155 tests passed |
| Task 1 `<automated>`, typecheck | dev-host | 0 | `tsc` for both configs, no error |
| Task 2 `<automated>`, Vitest part (4 files) | test-machine | 0 | 4 files, 155 tests passed |
| Task 2 `<automated>`, lint | test-machine | 0 | "All matched files use Prettier code style!" |
| Task 2 `<automated>`, typecheck | test-machine | 0 | `tsc` for both configs, no error |
| `tests/guards` before each commit | test-machine | 0 | 50 files, 753 tests passed (both times) |
| Lint before the Task 1 commit | test-machine | 0 | "All matched files use Prettier code style!" |
| `verify` on the committed snapshot | test-machine, `snapshot b9b0015f` | 0 | unit: 616 files and 20,357 tests passed, 1 file and 184 tests skipped, then 1 file with 348 tests; browser smoke: 34 passed; `exit=0 elapsed=974s` |

Acceptance criteria:

- `rg -c 'isCraftKind\(' src/sim/world/contacts.ts` prints 1.
- `rg -c 'HUD_SCANNER_MISSILE_COLOR' src/render/hud/draw.ts` prints 2.
- The contacts test aims a missile at the player, asserts that the contact has no key `hostile` and pins its keys.
- `git diff $START -- tests/golden tests/oracles tests/guards` prints nothing.

## TDD Gate Compliance

The plan is `type: execute` with two `tdd="true"` tasks. Each task's cases were written first and seen to fail on their assertions; test and code went into one commit, so that every commit is green.

- Task 1: 3 new cases failed, for example "expected [] to have a length of 1 but got +0" for the dead-missile case, whose first assertion wants one contact.
- Task 2: 2 new cases failed: "expected undefined to be '#00ffff'", and `ship` where `missile` was expected in the HUD model.

## Readers checked for "a missile drawn or counted as a ship"

- **Legend:** the HUD has no scanner colour legend; its legends label the bars.
- **Compass:** `buildCompass` reads layout targets only, no contact.
- **Alert:** `hostilesNearPlayer` reads the live store, and `hasHostileTarget` is true for every missile, so a missile aimed at the player within scanner range already counts as a hostile. Unchanged; the alert condition is Phase 36's.
- **Probe:** `hud.contacts` lists ids, so a missile appears there as `ship`. `hud.contactKinds` tells it apart. The doc comment of `contactKinds` in `src/app/probe.ts` does not list `missile` yet; plan 35-08 adds it.
- **Render driver:** the one contact array also feeds the dust's shadow test, the model requests, the NPC layer and the flashers, so a missile's contact reaches all of them. It carries no `lights`.

## Decisions Made

- The HUD contact of a missile has the id `ship` (see key-decisions). A spec that counts `ship` ids counts a live missile too.

## Deviations from Plan

None in the code: the two tasks were carried out as written.

In how they were run: on the coordinator's instruction, given during Task 1 because dev-host was overloaded, every later container ran on test-machine through `wegolite-remote-quick.sh`, from the working tree.

## Issues Encountered

- I first ran lint beside the guard suite on dev-host. ESLint failed (exit 2) on a probe file that a guard had written into `src/` and removed again. Lint and guards ran one after the other from then on.
- To follow the instruction above I stopped my own local guard run. Its container went on after the compose client was killed, so I stopped that container by id. The interrupted run left one probe file, `src/sim/__purity_ok_to_sorted_cmp.ts`, which I removed; it was never staged.
- The first guard run on test-machine failed: 4 files and 15 tests, after 523 s. The same files then passed (753 of 753) in 62 s with no change to the code. The coordinator traced it to a stale, empty `.probe-lock` that my interrupted local run had left in the worktree: every probe guard waited for it until the 120 s timeout. The coordinator removed it; it is no longer in the worktree.
- The skill files of the brief were first read with `cat`; the skill gate stopped the first write of this file, and they were then read with the Read tool.

## Known Stubs

None.

## Next Phase Readiness

- The hull of a missile contact appears once plan 35-06 gives the model loader the missile's model; until then the loader ignores the unknown key.
- Plan 35-15 sees blip and hull together in a browser.

## Self-Check: PASSED

The six modified files exist, both task commits are ancestors of HEAD, `verify` passed on the committed snapshot, and STATE.md, ROADMAP.md and REQUIREMENTS.md are untouched.

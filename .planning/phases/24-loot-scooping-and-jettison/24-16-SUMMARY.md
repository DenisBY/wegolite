---
phase: 24-loot-scooping-and-jettison
plan: 16
subsystem: simulation
tags: [npc, ai, pirates, scooping, rng, determinism, cadence]

requires:
  - phase: 24-14
    provides: "npcScoopFacts and the NPC capture"
  - phase: 24-15
    provides: "pirate salvage on the real tree, and the dibs loops"
provides:
  - "npcHasScoop(worldSeed, id, probability): an NPC's scoop fitting, rolled per ship without a stored field"
  - "AiShipKind.hasScoop is the compiled probability, not a flag"
  - "A pirate's kill and collection, checked at 30, 60 and 144 Hz"
affects: [24-18]

actuals:
  tokens: 6674
  tasks: 2
  commits: 3
plan_head_before: ce9aaaa96e448a49f7a7090c633ebc41a88f3977
plan_head_after: e6419b3f2a2c748d1d4e7788d3d1cd7805ec917b

tech-stack:
  added: []
  patterns:
    - "A spawn-time fitting in Oolite is a stateless draw on its own fork of the ship's id, asked again at each use"

key-files:
  created:
    - tests/sim/npc/has-scoop.test.ts
    - tests/sim/npc/collect-cadence.test.ts
  modified:
    - src/sim/npc/stats.ts
    - src/sim/combat/scoop.ts
    - src/sim/combat/collide.ts
    - src/sim/world/step.ts
    - src/sim/world/view-impl.ts
    - src/sim/world/view.ts
    - src/sim/rng.ts
    - tests/helpers/ai-facts.ts
    - tests/sim/world/view.test.ts
    - tests/app/session/tick-parity.test.ts
    - tests/e2e/traffic.spec.ts
    - FIDELITY.md

key-decisions:
  - "The populated AI fight is re-pinned d98c9c96 -> b4773a16: the scoop roll is the only cause, the soak rule did not fire, and Node equals the browser"

patterns-established: []

requirements-completed: []

coverage:
  - id: D1
    description: "The roll is the ship's own draw below has_scoop: always at 1, never at 0, about 95 of 100 at 0.95, and the same answer each time"
    requirement: AI-12
    verification:
      - kind: unit
        ref: "tests/sim/npc/has-scoop.test.ts#npcHasScoop"
        status: pass
      - kind: unit
        ref: "tests/sim/world/view.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "Of two pirate Boas, the one that rolled a scoop collects a pod and the other ignores or rams it"
    requirement: AI-12
    verification:
      - kind: unit
        ref: "tests/sim/npc/has-scoop.test.ts#two pirate Boas, of which one rolled a scoop (has_scoop 0.75)"
        status: pass
    human_judgment: false
  - id: D3
    description: "A pirate kills a laden trader and scoops all it released, with the same hashes, ticks and hold at 30, 60 and 144 Hz"
    requirement: AI-12
    verification:
      - kind: unit
        ref: "tests/sim/npc/collect-cadence.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "The populated AI fight reaches the re-pinned hash in Node and in Chromium"
    requirement: AI-12
    verification:
      - kind: integration
        ref: "tests/app/session/tick-parity.test.ts"
        status: pass
      - kind: e2e
        ref: "tests/e2e/traffic.spec.ts#an AI-on populated launch with the test attacker at tick 601 reaches the Node pin's hash at N (ai=1)"
        status: pass
    human_judgment: false

duration: 81min
completed: 2026-12-07
status: complete
---

# Phase 24 Plan 16: Per-ship scoop fittings and the collection cadence Summary

**Each NPC now has or lacks a cargo scoop by its own roll against its kind's `has_scoop`, as in Oolite, and a pirate's kill and collection replays the same at 30, 60 and 144 Hz.**

## Performance

- **Started:** 2026-12-07T22:37:37Z
- **Completed:** 2026-12-07T23:58Z, including a 32-minute soak, its wait for the remote lock, and two more remote runs
- **Tasks:** 2 of 2
- **Files changed:** 14 (this file not)

`actuals.tokens` is the changed lines with runs of spaces collapsed (26,699 characters / 4), because `FIDELITY.md` has padded tables. `actuals.commits` does not include the commit of this file.

## Accomplishments

- `npcHasScoop` draws once on the "scoop" fork of the ship's id and compares the draw with the probability (`ShipEntity.m:338`, `OOCollectionExtractors.m:1143-1167`). Nothing is stored on the entity.
- The view's `EQ_FUEL_SCOOPS` and `EQ_CARGO_SCOOPS` answers and the NPC branch of the scoop rule both ask it, so salvage and contact always agree.
- Kinds with a fractional `has_scoop` (0.75, 0.95, 0.99) can collect. Before, they read as having no scoop.
- The cadence scenario flies a pirate Boa against a laden Cobra trader for 120 simulated seconds. The pirate kills the trader and scoops all three pieces it released.

## Task Commits

1. **Task 1: the roll (tracer)** - `9e892e7d` (feat), and its golden re-pin `e6419b3f` (test)
2. **Task 2: the cadence scenario** - `bae14991` (test)

## Golden re-pin

| Literal | Files | Old | New |
| --- | --- | --- | --- |
| `POPULATED_AI_HASH` | `tests/app/session/tick-parity.test.ts`, `tests/e2e/traffic.spec.ts` | `d98c9c96` | `b4773a16` |

- F (604) and N (1804) did not move. No other twin, debris or scenario golden moved.
- **Cause, measured:** the roll alone. With the old reading (`has_scoop === 1`) mounted over `stats.ts`, both pin cases pass with `d98c9c96`.
- **Mechanism,** read from the two worlds side by side without the test attacker: the first difference is at tick 10. Ship 118, a Mamba with `has_scoop` 0.95 that rolled a scoop, flies to a lurk position where it went idle before. Groups with a fitted Mamba also remember a salvage speed of 320 instead of 300. That probe stopped at tick 43, and no pod existed in either world until then.
- **Node equals the browser:** Chromium on the remote reaches `b4773a16` at `e6419b3f`.

### Soak rule, applied before the re-pin

Remote run of `tests/measure/soak.measure.ts` at `bae14991`: 3 of 3 passed, exit 0, 1942 s. The rule fires at 200 live entities in a reading run. **It did not fire.**

| Run | Peak live | `stepSim` p99 (budget 8.3 ms) | Final hash |
| --- | --- | --- | --- |
| Reading 1 | 167 | 2.146 ms | `427b7e1f` |
| Reading 2 | 167 | 2.181 ms | `427b7e1f` |
| Listener (not judged) | 164 | 2.302 ms | `4403d446` |

The earlier reading runs peaked at 149, with p99 1.834 and 1.861 ms. The margin to the rule is now 33 entities instead of 51. I did not measure how much of that rise comes from this plan and how much from the earlier plans since that reading.

## TDD evidence

Task 2 adds only a test, and the behaviour it checks came with Task 1, so there is no RED commit. Instead I ran the new tests with the old `has_scoop === 1` reading mounted:

- Three failed, all on assertions: both Boa cases and "should kill the trader itself and scoop every pod and plate it released".
- The four cases that compare rates pass either way. They check determinism, and the old reading was deterministic too.

## FIDELITY and records

- E-136 says that an NPC's scoop is rolled for each ship. Three citations into `view-impl.ts` moved by five lines.
- `CHANGELOG.md` is unchanged: the entries of 24-14 and 24-15 speak of ships fitted with a cargo scoop, which stays accurate.

## Deviations from Plan

**1. The re-pin is its own commit, not part of Task 1's.** The soak runs on a committed snapshot, so the roll had to be committed first. Folding the re-pin in afterwards meant rewriting the branch, which I did not do: the dispatch forbids moving it by force, and the soak's snapshot `bae14991` would have left the history. As a result the two populated-pin cases are red at `9e892e7d` and `bae14991`, and green from `e6419b3f`. A bisect across those two commits will see them fail.

**2. Files beyond the plan's list.**

- `collide.ts` and `step.ts`: callers of `npcScoopFacts`, which now takes the world.
- `view.ts` and `rng.ts`: comments.
- `FIDELITY.md`: the row and citations above.
- `tests/e2e/traffic.spec.ts`: the browser copy of the pin.

**3. No edit was needed** in `death-twin.test.ts`, which the plan lists.

**4. The commit ledger file was not written.** `plan_head_before` is the base verified at the start, and `commits` is counted from it, as in 24-14 and 24-15.

**5. `PROJECT.md` and `STATE.md` were read only in part,** because of their size.

## Verification

- Local, in Docker:
  - The full `lint` passes on the final tree. `typecheck` passes; it ran before the re-pin, which changes two string literals in test files.
  - Task 1's list: 4,209 passed, 2 skipped, and 2 failed, which were the two pin cases. After the re-pin, `tick-parity.test.ts` and `death-twin.test.ts` pass (36 tests).
  - Task 2's list: 89 files, 2,329 tests passed.
  - FIDELITY contract against the Oolite sources: 24 passed.
- Remote, at `e6419b3f`:
  - `tests/e2e/traffic.spec.ts` in Chromium: 4 passed, exit 0, 128 s.
  - Full unit suite: 463 files passed, 1 skipped; 14,839 tests passed, 87 skipped; exit 0, 481 s (Vitest 5.1.1).
- **20-seed NPC acceptance: not run here.** The orchestrator runs it after the merge, so the plan's "21 of 21" criterion is still open. This plan changes which NPCs have a scoop, so its totals may move.

## Known Stubs

None.

## Next Phase Readiness

- AI-12 stays open in `requirements-completed`, because 24-18 declares it too.

## Skills read

`typescript-best-practices`, `principle-type-system-discipline`, `principle-boundary-discipline`, `principle-test-behavior-not-implementation`, `render-skills-pointer` (no render skill was needed), `vitest` and `javascript-testing-expert`.

## Self-Check: PASSED

Both created files exist and the three commits are on the branch. No file was deleted. The plan's acceptance searches hold, except the 20-seed run named above.

## 20-seed NPC acceptance (post-merge, orchestrator)

Run on the remote test machine at merge commit 90bee872 (`npm run test:acceptance`, Vitest 5.1.1): 21/21 passed, exit 0,
91 s. This closes the plan's "21 of 21" criterion. The totals did not move from those of the earlier plans of this phase.

---
phase: 24-loot-scooping-and-jettison
plan: 15
subsystem: simulation
tags: [npc, ai, pirates, cargo, pods, scooping, ident]

requires:
  - phase: 24-07
    provides: "scoopIn, the tractor, the player's capture and its silent lock clear"
  - phase: 24-13
    provides: "the pods that pirates and their victims count and drop"
  - phase: 24-14
    provides: "behaviourCollectTarget, the NPC capture, BodyView.totalSpeed and AiEvent.commodity"
provides:
  - "Pirates with a scoop go after loose pods and plates and scoop them up (COLLECT_TARGET is registered)"
  - "BodyView.commodity, the key of what a pod or plate holds"
  - "noteLostTarget (src/sim/world/lost-target.ts): a ship loses its target, not its behaviour"
  - "Oolite's two dibs loops, for NPC and player haulers"
  - "World.playerDibs: the player's ident lock on a pod another ship took goes without identLost"
affects: [24-16, 24-18]

actuals:
  tokens: 36234
  tasks: 3
  commits: 5
plan_head_before: cb2ae52c68153259c35691f597598cfb1c6ee44f
plan_head_after: e61a98f5f06f018fa340e4026ed53f9dee79fa5e

tech-stack:
  added: []
  patterns:
    - "A loss that concerns combat state travels from the world step on a transient world queue that the ident update reads"
    - "A response whose subject has left the world receives the event's commodity key as its argument"

key-files:
  created:
    - src/sim/world/lost-target.ts
    - tests/sim/npc/salvage.test.ts
    - tests/sim/npc/dibs.test.ts
  modified:
    - src/sim/ai/priority/behaviours-pirate.ts
    - src/sim/ai/priority/conditions-pirate.ts
    - src/sim/ai/priority/handlers.ts
    - src/sim/ai/priority/responses.ts
    - src/sim/ai/priority/trees.ts
    - src/sim/combat/collide.ts
    - src/sim/combat/ident.ts
    - src/sim/combat/scoop.ts
    - src/sim/combat/step.ts
    - src/sim/npc/behaviours/collect.ts
    - src/sim/npc/dispatch.ts
    - src/sim/npc/enter.ts
    - src/sim/world/snapshot.ts
    - src/sim/world/step.ts
    - src/sim/world/view-impl.ts
    - src/sim/world/view.ts
    - src/sim/world/world.ts
    - tests/helpers/scoop-scenario.ts
    - tests/oracles/ai/ai.self.test.ts
    - tests/oracles/ai/fixtures/manifest.json
    - tests/sim/ai/priority/behaviours-pirate.replay.test.ts
    - tests/sim/combat/ident.test.ts
    - tests/sim/combat/tractor.test.ts
    - tests/sim/npc/collect.test.ts
    - tests/sim/npc/idle-fallback.test.ts
    - tests/sim/npc/npc-scoop.test.ts
    - tests/sim/npc/oracle-coverage.test.ts
    - tests/sim/npc/steering.property.test.ts
    - tests/sim/world/snapshot.test.ts
    - tests/sim/world/view.test.ts
    - tools/ai-harness/ai-host.ts
    - tools/ai-harness/ai-reach.ts
    - tools/ai-harness/ai-record.ts
    - .planning/PROJECT.md
    - FIDELITY.md
    - CHANGELOG.md
  deleted:
    - tests/guards/salvage-predicates-tripwire.test.ts

key-decisions:
  - "The shipScoopedOther response receives the commodity key, because the pod has left the world when the event is delivered"
  - "The oolite_scoopedCargo message carries the commodity key, not its display name; no comms role has the message at the pin, so neither game sends it"

patterns-established: []

requirements-completed: []

coverage:
  - id: D1
    description: "Both salvage predicates match a drifting pod and an alloy plate slower than the pirate, and neither an empty pod nor one at or above its top speed"
    requirement: AI-12
    verification:
      - kind: unit
        ref: "tests/sim/npc/salvage.test.ts#conditionScannerContainsSalvageForGroup"
        status: pass
      - kind: unit
        ref: "tests/sim/npc/salvage.test.ts#conditionScannerContainsSalvageForMe"
        status: pass
    human_judgment: false
  - id: D2
    description: "A pirate on the real pirate tree flies to a pod or plate and scoops it into index 0 of its hold"
    requirement: AI-12
    verification:
      - kind: unit
        ref: "tests/sim/npc/salvage.test.ts#a pirate with a scoop"
        status: pass
    human_judgment: false
  - id: D3
    description: "The scooper announces the commodity, clears the dropped-pod count and reconsiders"
    requirement: AI-12
    verification:
      - kind: unit
        ref: "tests/sim/npc/salvage.test.ts#a pirate that hears it has scooped something (:5602-5610)"
        status: pass
    human_judgment: false
  - id: D4
    description: "A rival loses the pod at the start of the tow by the pod's scan and at the capture by the scooper's, and keeps its behaviour and frustration"
    requirement: AI-12
    verification:
      - kind: unit
        ref: "tests/sim/npc/dibs.test.ts"
        status: pass
    human_judgment: false
  - id: D5
    description: "The player's lock on a pod goes without a report when another ship tows or scoops it, and is still reported lost out of range"
    requirement: AI-12
    verification:
      - kind: unit
        ref: "tests/sim/npc/dibs.test.ts#the player's lock on a pod"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/ident.test.ts#a lock on a pod that another ship took this tick"
        status: pass
      - kind: unit
        ref: "tests/sim/world/snapshot.test.ts#neither hashes nor keeps the pods another ship took from the player's lock"
        status: pass
    human_judgment: false

duration: 40min
completed: 2026-12-07
status: complete
---

# Phase 24 Plan 15: Pirate salvage and dibs Summary

**Pirates with a cargo scoop now fly to loose pods and metal plates and scoop them up, and a ship or a player that was after the same pod loses it the moment another ship begins to pull it in.**

## Performance

- **Started:** 2026-12-07T21:53:03Z
- **Completed:** 2026-12-07T22:33Z, including two remote suite runs of about 8 minutes each
- **Tasks:** 3 of 3
- **Files changed:** 42 (this file not)

`actuals.tokens` is the changed lines with table padding collapsed (144,936 characters / 4). It includes the 415 deleted lines of the tripwire. `actuals.commits` does not include the commit of this file.

## Accomplishments

- `BodyView.commodity` gives the AI what a pod or plate holds. Both salvage predicates read it together with `totalSpeed`, and the cut constant is gone.
- `behaviourCollectSalvage` performs `COLLECT_TARGET`, which runs the collect steering of 24-14. An empty pod ends the chase (`CARGO_NOT_CARGO`).
- `standard_shipScoopedOther` clears the count of dropped pods and reconsiders.
- Both dibs loops run with Oolite's own scan origins, for NPC and player haulers. `noteLostTarget` clears the target and posts one `shipTargetLost`. The rival keeps its behaviour and frustration.
- The player's ident lock on such a pod goes without "Target lost.". At a tow the player must be in the pod's scan. At a capture the lock goes wherever the player is.

## Task Commits

1. **Task 1: salvage (tracer)** - `a21e59ee` (feat). The full suite passed on the remote at this commit.
2. **Task 2: dibs** - `2a646f1d` (test), `48e48ec9` (feat)
3. **Task 3: the player's lock** - `b522c3ab` (test), `e61a98f5` (feat)

## Planned checks

- **A-13 holds.** `WorldView.scanner` accepts a pod as its origin, so no extra helper was needed. The "in the pod's scan, though out of the hauler's" case checks both scans.
- **R8-5 applied.** The out-of-scan capture case uses an `NpcFlightStats` entry with `scoopPosition` `{ x: 0, y: 0, z: -30 }` under the scooper's spec key, passed through `StepOptions.npcFlight`.
  - The scooper faces the player from the middle of the window R < d < R + 30 - 2r.
  - The pod comes from the player's side, and the lock is set after the tow began.
  - The scan without the player and the held lock are recorded before every tick, so the values asserted are those of the capture tick.

## TDD evidence

- **Task 2 RED** (`2a646f1d`): 6 of 15 dibs cases failed, all on assertions. The 9 that passed are the cases where nothing may change. GREEN: all 15 passed.
- **Task 3 RED** (`b522c3ab`): 3 of 21 cases failed, all on assertions: the lock survived the tow, and both captures reported `identLost`. GREEN: all 21 passed.
- The cases that name `World.playerDibs` directly (`ident.test.ts`, `snapshot.test.ts`) came with the GREEN commit, because the field did not exist before it. They were never seen failing.

## Goldens

No twin hash, debris golden, scenario or fight golden moved. Nothing was re-pinned, and the soak rule did not apply, so there are no soak readings.

## FIDELITY and records

- **E-342** is `faithful`. The row of E-325 no longer calls salvage a cut, and the two PROJECT.md rows that list E-342 say it is closed.
- Citations into changed files moved with their lines in Tasks 1 and 2. The `performFlee` row pointed two lines above its case, and now points at it (`enter.ts:98`).
- The AI manifest: the three salvage entries are `port`, and `shipTargetLost` names `lost-target.ts` as a producer. No oracle fixture was recorded again.
- The salvage todo is closed. The todo on "Target lost." for a destroyed lock has its `## Tripwire` section, and the two cases that pin that behaviour name it.
- The comments in `ai-host.ts` and `ai-record.ts` no longer call the pod release or the salvage a cut. The description strings there are part of recorded fixtures and stay.

## Deviations from Plan

**1. The dibs tests place the hauler at contact, not at half the scanner range.** They run the real collision stage, so the tow begins where the hulls meet. The rival sits 10 m beyond the hauler's range, which is inside the pod's. Both scans are asserted after the tow begins, when nothing has moved.

**2. [Rule 1] One 24-14 case changed its expectation.** The plan says no existing caller places a rival, but "should take the pod from a rival before the scooper hears of it" does. The rival now also hears `shipTargetLost`, after the scooper's event, as in Oolite. The case names the events now.

**3. Files beyond the plan's list.**

- `handlers.ts`: the new handler set, and the commodity as a response argument.
- `trees.ts` and the two harness files: stale comments.
- `ai.self.test.ts`, `idle-fallback.test.ts`, `oracle-coverage.test.ts`, `steering.property.test.ts` and `view.test.ts`: they list cuts, routes or view members.
- `scoop-scenario.ts`: options shared by three test files.
- `PROJECT.md`: the two notes above.

**4. No edit was needed** in `ai-reachability.test.ts`, `conditions-pirate.replay.test.ts`, `scoop.test.ts`, `tick-parity.test.ts` and `death-twin.test.ts`, which the plan lists.

**5. The commit ledger file was not written.** The worktree hook refuses writes into the git directory, so `plan_head_before` is the base verified at the start and `commits` is counted from it.

## Verification

- Local, in Docker: `typecheck` and the full `lint` pass.
- Local tests, by task:
  - Task 1: its list ran once with one failure in 3,801 tests, the route list in `oracle-coverage.test.ts`. After the fix that file passed, and the remote suite covered the rest.
  - Task 2: the `tests/sim/npc` directory was not run whole locally. The changed files, `tests/sim/combat`, the guards and the twins were, and the remote suite at `e61a98f5` covers the rest.
  - Task 3: its list passed.
- FIDELITY contract and the reachability manifest against the Oolite sources: 33 passed at `e61a98f5`.
- Remote full unit suite:
  - at `a21e59ee`: 460 files passed, 1 skipped; 14,801 tests passed, 87 skipped; exit 0, 509 s.
  - at `e61a98f5`: 461 files passed, 1 skipped; 14,827 tests passed, 87 skipped; exit 0, 480 s.
- The remote container reports Vitest 5.0.5, while `package.json` pins 5.1.1, which the local container runs. Its `node_modules` volume is probably older than the last dependency change. Not touched here.
- No browser run: no pinned hash moved in Node.
- **20-seed NPC acceptance: not run here.** The orchestrator runs it after the merge, so the plan's "21 of 21" criterion is still open. This plan changes what pirates do, so its totals may move.

## Known Stubs

None.

## Next Phase Readiness

- **24-16** replaces `kind.hasScoop` in `npcScoopFacts` with the ship's own roll. Until then a kind with a fractional `has_scoop` collects nothing.
- AI-12 stays open in `requirements-completed`, because 24-16 and 24-18 declare it too.

## Skills read

`typescript-best-practices`, `principle-type-system-discipline`, `principle-boundary-discipline`, `principle-test-behavior-not-implementation`, `render-skills-pointer` (no render skill was needed), `vitest` and `javascript-testing-expert` (its first 230 lines).

## Self-Check: PASSED

The three created files exist and the five commits are on the branch. The only deleted file is the salvage tripwire, as planned. The plan's acceptance greps hold, except the 20-seed run named above.

## 20-seed NPC acceptance (post-merge, orchestrator)

Run on the remote test machine at merge commit 5eec433c (`npm run test:acceptance`): 21/21 passed, exit 0, 90 s. This
closes the plan's "21 of 21" criterion. The totals did not move from those of the earlier plans of this phase.

The run used the remote's old tool packages (Vitest 5.0.5). The remote images were rebuilt from the lockfile after it.

---
phase: 24-loot-scooping-and-jettison
plan: 06
subsystem: simulation
tags: [npc, cargo, pods, snapshot, hash, debris, fast-check]

requires:
  - phase: 24-01
    provides: "HoldPod and the held-pod rule (isHeldPod in src/sim/combat/state.ts)"
  - phase: 24-03
    provides: "FIDELITY.md file order"
  - phase: 24-04
    provides: "tick-parity and death-twin file order"
provides:
  - "src/sim/world/npc-hold.ts: npcHoldCount(entity), currentHold(world, entity, content), npcHoldFront(world, entity, content), npcHoldCommitDump(entity), npcHoldScoop(entity, pod): boolean"
  - "One ordered NPC hold read by the AI view, the cargo space and the kill release; releaseDebris(world, victim, hold, ctx) takes it as a parameter"
  - "Entity.holdScooped and Entity.holdDumped: hashed (hold: segment after odo:), snapshotted inside version 5, sanitized"
  - "Every alloy plate carries 1 t of Alloys"
affects: [24-07, 24-10, 24-12, 24-13, 24-14, 24-15, 24-16]

actuals:
  tokens: 53334
  tasks: 3
  commits: 7
plan_head_before: 1cad6432821eee6fbc16ba943d33d8b78abb962b
plan_head_after: 228e1d4e315d574c41d6a6d4d2c3bbfbc7fccddc

tech-stack:
  added: []
  patterns:
    - "Stored deltas over a derived list: the spawn hold is drawn from a stateless fork on each read, only the changes are stored"
    - "Dump as peek and commit: npcHoldFront changes nothing, npcHoldCommitDump runs only after the pod spawned"

key-files:
  created:
    - src/sim/world/npc-hold.ts
    - tests/sim/world/npc-hold.test.ts
  modified:
    - src/sim/world/debris.ts
    - src/sim/world/kill.ts
    - src/sim/world/view-impl.ts
    - src/sim/world/view.ts
    - src/sim/world/entity.ts
    - src/sim/world/world.ts
    - src/sim/world/serialize.ts
    - src/sim/world/snapshot.ts
    - src/sim/world/sanitize.ts
    - src/sim/combat/state.ts
    - src/sim/rng.ts
    - src/sim/ai/priority/conditions-route.ts
    - src/sim/ai/test-spawn.ts
    - tests/sim/world/debris-pod.test.ts
    - tests/sim/world/hold.test.ts
    - tests/sim/world/snapshot-codec.test.ts
    - tests/app/session/tick-parity.test.ts
    - tests/e2e/combat.spec.ts
    - FIDELITY.md
    - .planning/PROJECT.md

key-decisions:
  - "An NPC's hold is stored deltas on an immutable spawn count (D-08): holdScooped newest first, holdDumped from the front, no snapshot version bump"
  - "The stored cap is MAX_ENTITY_CARGO held pods in all; the hull's capacity stays the scoop's check (canScoop, 24-14), because neither the entity nor the sanitizer knows it"
  - "The AI's profit test counts 1 for each spawn pod and the real amount of a scooped pod, as Oolite does; E-263 is faithful (follow-up, orchestrator decision)"

patterns-established:
  - "Read and write an NPC hold only through src/sim/world/npc-hold.ts; never assign Entity.cargo after spawn"

requirements-completed: []

coverage:
  - id: D1
    description: "The AI view and the kill release read one list: each surviving index releases the pod the view counted there"
    requirement: CBT-11
    verification:
      - kind: unit
        ref: "tests/sim/world/npc-hold.test.ts#a kill releases the pods the hold held"
        status: pass
      - kind: unit
        ref: "tests/sim/world/debris-pod.test.ts#the hold fork leaves every combat-stream draw unchanged (T-21-28)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Every alloy plate carries 1 t of Alloys from its spawn"
    requirement: CBT-11
    verification:
      - kind: unit
        ref: "tests/sim/world/npc-hold.test.ts#should release 1 t of Alloys in every plate, with or without goods in the content"
        status: pass
      - kind: e2e
        ref: "tests/e2e/combat.spec.ts (TWIN_HASH_60_AFTER_KILL f91d0c80, remote chromium)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Dumps and scoops change the hold as they change a plain array; Entity.cargo never changes; a refused dump changes nothing"
    requirement: LAW-06
    verification:
      - kind: unit
        ref: "tests/sim/world/npc-hold.test.ts#dumps and scoops change the hold"
        status: pass
    human_judgment: false
  - id: D4
    description: "The release takes one survival draw per pod held at death: 5 spawned minus 3 dumped takes 2; a scooped pod is released at index 0"
    requirement: AI-12
    verification:
      - kind: unit
        ref: "tests/sim/world/npc-hold.test.ts#a kill after dumps and scoops releases what is left"
        status: pass
    human_judgment: false
  - id: D5
    description: "The deltas are hashed, snapshotted and sanitized, and add nothing while pristine"
    requirement: AI-12
    verification:
      - kind: unit
        ref: "tests/sim/world/snapshot-codec.test.ts#the hold deltas in the hash and the snapshot (plan 24-06, D-08 amendment)"
        status: pass
    human_judgment: false
  - id: D6
    description: "The AI's view counts 1 for each spawn pod whatever its unit and the real amount of a scooped pod; the two counts flip the profit test"
    requirement: AI-12
    verification:
      - kind: unit
        ref: "tests/sim/world/npc-hold.test.ts#what the AI's view counts for a pod (ShipEntity.m:7235-7267)"
        status: pass
    human_judgment: false

duration: 38min
completed: 2026-12-07
status: complete
---

# Phase 24 Plan 06: The NPC hold as stored deltas Summary

**An NPC's hold is one ordered list, derived from the immutable spawn count plus two stored deltas, and the AI view and the kill release both read it; alloy plates carry 1 t of Alloys.**

## Performance

- **Duration:** about 38 min (remote queue and runs included), without the follow-up
- **Started:** 2026-12-07T14:42:47Z
- **Tasks:** 3 of 3
- **Files changed:** 23

## Accomplishments

- `currentHold` feeds `holdComposition`, `killShip` and `releaseDebris`. A survivor carries the contents of its own index, with one survival draw per held pod as before.
- `holdScooped` and `holdDumped` record scoops and dumps. They are one optional `hold:` hash segment after `odo:`, two optional snapshot keys inside version 5, and are repaired by the sanitizer.
- A dump is a peek (`npcHoldFront`) and a commit (`npcHoldCommitDump`), ready for 24-12.
- The after-spawn tripwire is deleted; positive tests replace it, including that `Entity.cargo` is unchanged by a dump and a scoop.

## Task Commits

1. **Task 1 (tracer): one hold list, plates with Alloys, the re-pin** - `d945958c` (feat)
2. **Task 2: stored deltas** - `9197cf4e` (test, RED), `c464acdb` (feat, GREEN)
3. **Task 3: tripwire retired, records** - `a56e8db7` (docs)
4. **Follow-up: the profit test counts as Oolite's does** - `80e3b00b` (test, RED), `228e1d4e` (fix, GREEN)

`commits: 7` in the frontmatter is measured to `228e1d4e` and includes the first version of this SUMMARY (`9687723d`).

Tracer gate: the Task 1 verify was run again on the commit, 115 files and 3676 tests passed, before Task 2 started.

## A-04: where Oolite draws a pod's contents

**A-04 holds for the commodity and fails for the amount.**

- The commodity is fixed when the ship gets its cargo: `setCargoFlag:` (`ShipEntity.m:7347-7371`) fills `cargo` with shared template pods from `getContainersOfGoods` (`Universe.m:3880-3938`).
- The amount is not. `setUpCargoPods` (`Universe.m:9334-9343`) creates every template with amount 1, and `cargoPodFromTemplate:` (`Universe.m:3863-3878`) draws the real amount when the pod leaves the ship, at the release (`ShipEntity.m:7843`) or the dump (`ShipEntity.m:10912`).

Consequences:

- A released pod has the same distribution in both games, so the release by index stands.
- `cargoListForScripting` (`ShipEntity.m:7235-7267`) sums `commodityAmount`, so in Oolite's profit test each unreleased pod of a kg or g good counts as 1. Wegolite had counted the drawn amount (1 to 16 kg, 4 to 34 g) since plan 23-14, unrecorded. The three plan tasks kept that and recorded it; the follow-up below removed it.

## Follow-up: the profit test counts as Oolite's does

The orchestrator decided before the merge to match Oolite, because the difference was not clearly better.

- **Confirmed in the source:** a scooped pod is the container itself. `scoopUpProcess:` inserts `other` at index 0 with its own amount (`ShipEntity.m:11343`), and `reifyCargoPod:` returns a pod that is no template unchanged (`Universe.m:3854-3861`).
- **Change:** `WorldView.holdComposition` counts 1 for each spawn pod left in the hold, whatever its unit, and the real amount of each scooped pod. The scooped pods are the first `holdScooped.length` entries of `currentHold`, so one list stays the source and nothing is drawn twice. The pods a kill or a dump releases are unchanged.
- **Tests first** (`80e3b00b`): 5 cases failed, each on its assertion. They cover gold and gem-stones spawn pods that count 1 and release the drawn amount, scooped pods at their real amount, and a hold of Computers and Gem-Stones that is profitable as spawn pods and not as the same pods scooped. The fifth is the existing `hold.test.ts` case, which had pinned the sums of the drawn amounts.
- **Records:** E-263 is `faithful`; the PROJECT.md D-08 row and the `npc-hold.ts` module comment describe the count. No CHANGELOG line: the effect is which trader docks to sell, which a player cannot tell apart.
- **Pins:** none moved, so `combat.spec.ts` was not run again.

## Re-pinned golden

| Pin | Old | New |
|-----|-----|-----|
| `HASH_60_AFTER_KILL` (`tests/app/session/tick-parity.test.ts`) | `9f2d8666` | `f91d0c80` |
| `TWIN_HASH_60_AFTER_KILL` (`tests/e2e/combat.spec.ts`), its browser twin | `9f2d8666` | `f91d0c80` |

Causes, measured by running the twin with the start commit's `debris.ts`, `kill.ts` and `view-impl.ts` and with the new ones, and comparing the world text 60 ticks after the kill:

1. The contents come from the hold fork at the pod's own index: `e130` "furs" to "radioactives", `e132` "alloys" to "liquor_wines". The other two pods carry the same contents as before.
2. The plate `e134` gains `;pod:"alloys",1`.

With the `pod:` segments removed the two texts are byte-identical, so counts, positions, ids and rng lines did not move. Node equals the browser: `combat.spec.ts` passed on the remote in chromium at `d945958c` and again at `a56e8db7`.

The other files the plan expected to move (`debris.test.ts`, `v5-hash.test.ts`, `v5-cadence.test.ts`, `death-twin.test.ts`) did not: they passed unchanged. Task 2 moved no pin.

## Verification

- Follow-up, remote full suite at `228e1d4e`: 444 files passed, 1 skipped; 14416 tests passed, 87 skipped; exit 0 in 474 s. Locally before the commit: `tests/sim` and `tests/app/session` (8311 passed, 2 skipped), typecheck, the full lint, and the FIDELITY verbatim check (24 of 24).
- Remote full suite at `a56e8db7`: 444 files passed, 1 skipped; 14412 tests passed, 87 skipped; exit 0 in 477 s.
- Remote browser: `tests/e2e/combat.spec.ts`, chromium, 2 passed at `a56e8db7`.
- FIDELITY verbatim check against the pinned Oolite tree: 24 of 24 passed. It used the extracted tree already present at `/tmp/oolite-7437f22`; I did not extract it again.
- Typecheck and the full lint passed at `a56e8db7`.
- **20-seed acceptance run: not run by this executor.** The plan asks for it; the dispatch brief overrides the plan and says the orchestrator runs it after the merge. The plan's "21 of 21" criterion stays open until then.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] The E-263 row was not marked faithful in Task 3 (resolved by the follow-up, `228e1d4e`)**
- **Found during:** Task 1 (A-04), written in Task 3
- **Issue:** the plan's Task 3 says to mark the trader hold row faithful, but the profit test counts other amounts than Oolite's.
- **Fix:** Task 3 kept the row as a divergence limited to that amount. The follow-up changed the count, and the row is faithful now.
- **Files modified:** `FIDELITY.md`, `.planning/PROJECT.md`
- **Commit:** `a56e8db7`

**2. [Rule 3 - Blocking] The scooped list is capped at MAX_ENTITY_CARGO, not at the hull's capacity**
- **Found during:** Task 2
- **Issue:** the plan and T-24-10 name the hull capacity, but the entity, the snapshot parser and the sanitizer do not know it (it is in the ship-kind facts).
- **Fix:** at most `MAX_ENTITY_CARGO` pods held in all (spawn pods left plus scooped). `npcHoldScoop` returns false at the cap. **24-14 must check the hull's capacity before it scoops.**
- **Files modified:** `src/sim/world/npc-hold.ts`, `sanitize.ts`, `snapshot.ts`
- **Commit:** `c464acdb`

**3. [Rule 2 - Correctness] Files outside the plan's list**
- `src/sim/world/view.ts`, `src/sim/rng.ts`, `src/sim/ai/priority/conditions-route.ts`, `src/sim/ai/test-spawn.ts` and `tests/sim/world/hold.test.ts`: comments only, they described the old separate draws.
- `src/sim/combat/state.ts`: `isHeldPod` is exported so the player's and the NPC's held pods share one rule.
- `tests/e2e/combat.spec.ts`: the browser twin of the moved pin.
- The FIDELITY rows E-78 and E-197 said the contents and kind are drawn at release; corrected.
- `ShipView.cargo` now reads `npcHoldCount`, so no view member shows a stale count.

**Total deviations:** 3. No scope was added.

## TDD

- **RED** (`9197cf4e`): 33 cases failed, 554 passed. The codec cases failed on their assertions (missing `hold:` segment, missing keys, missing repairs). The `npc-hold.test.ts` cases that call the three new functions failed because the functions did not exist yet, not on an assertion.
- **GREEN** (`c464acdb`): 71 files and 3136 tests passed, 2 skipped.
- `workflow.tdd_mode` is off, so the machine RED-evidence check was not run. The Task 1 `feat` commit precedes the RED commit because Task 1 is a separate, non-TDD tracer.

## Issues Encountered

- My first `Write` was refused by the local skill gate, which counts only skill files read with the Read tool; I had read them with `cat`. A scripted edit of `debris.ts`, `kill.ts` and `view-impl.ts` issued in the same batch had already landed. I then read every forced skill with the Read tool before going on and kept that edit.

## Known Stubs

None. `npcHoldScoop`, `npcHoldFront` and `npcHoldCommitDump` have no production caller yet; 24-12 and 24-14 add them.

## Requirements

AI-12, LAW-06 and CBT-11 are shared with later plans of this phase. This plan delivers only their NPC hold part, so `requirements-completed` is empty and `.planning/REQUIREMENTS.md` was not changed.

## Next Phase Readiness

- 24-12 can dump with `npcHoldFront` and `npcHoldCommitDump`; 24-14 can scoop with `npcHoldScoop` after its own capacity check.
- No CHANGELOG entry: nothing here is visible to the player until pods can be scooped.

## Self-Check: PASSED

- Created files exist: `src/sim/world/npc-hold.ts`, `tests/sim/world/npc-hold.test.ts`.
- Commits exist on the branch: `d945958c`, `9197cf4e`, `c464acdb`, `a56e8db7`, `80e3b00b`, `228e1d4e`.
- Deleted as planned: `tests/guards/npc-cargo-after-spawn-tripwire.test.ts`.

## 20-seed NPC acceptance (post-merge, orchestrator)

Run on the remote test machine at merge commit 2b5899fb (`npm run test:acceptance`): 21/21 passed, exit 0, 88 s. This
closes the plan's "21 of 21" criterion. Totals: stationArrivals 40, interceptArrivals 40, fleeArrivals 40,
avoidCollisionEntries 23, attackTicksNearPlayer 61662, stuckWindowsEvaluated 175, frozenWindowsEvaluated 293 (the same
totals as after plan 24-03).

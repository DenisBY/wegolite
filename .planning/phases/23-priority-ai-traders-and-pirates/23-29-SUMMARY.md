---
phase: 23-priority-ai-traders-and-pirates
plan: 29
subsystem: sim
tags: [debris, blast, wreckage, fidelity, E-150, E-147]

requires:
  - phase: 23-02
    provides: the measured wreck burn-down (wreckHeatDrain, stepDebris)
  - phase: 23-05
    provides: killShip with the D-13 notification rule
  - phase: 23-18
    provides: NpcStepFacts.debris (the whole debris content in the world step)
provides:
  - "A burnt-out wreck explodes with a blast of its own mass and radius through killShip, crediting nobody (E-150 closed, D-06)"
  - "stepWorld's optional playerPush accumulator; stepSim adds the heat-death push to the in-flight player's drift right after the world step"
  - "E-147 kept and amended with the Phase 23 D-07 reason"
affects: [23-26 gate, 23.1 fight goldens, 26 explosion look]

actuals:
  tokens: 37500
  tasks: 2
  commits: 4

tech-stack:
  added: []
  patterns:
    - "A world-step effect on the player goes through a caller-owned accumulator (BlastPush); stepWorld never writes the FlightState"

key-files:
  created:
    - tests/sim/world/heat-death-blast.test.ts
  modified:
    - src/sim/world/kill.ts
    - src/sim/world/step.ts
    - src/sim/world/debris.ts
    - src/sim/sim.ts
    - src/sim/combat/step.ts
    - tests/guards/dead-mode-gates.test.ts
    - FIDELITY.md
    - CHANGELOG.md
    - .planning/PROJECT.md
    - .planning/todos/completed/2026-11-20-divergence-e150-burnt-out-wreck-blast.md
    - .planning/todos/completed/2026-11-20-divergence-e147-blast-launching-player.md

key-decisions:
  - "The heat-death push on the player is applied in stepSim right after stepWorld (Oolite applies addImpactMoment during the update, before the collision pass), not folded into resolveShots' kill push"
  - "The heat-death blast context carries the player only in flight (the kills' rule): a launching player stays unpushed (E-147, D-07)"

patterns-established:
  - "stepWorld(..., npc, playerPush?): the world step accumulates pushes on the player; the caller applies them"

requirements-completed: [AI-02]

coverage:
  - id: D1
    description: "A burnt-out wreck pushes a nearby pod, ship and in-flight player by the C's formula, with no shipDestroyed, no tally, no legal change"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/world/heat-death-blast.test.ts#pushes a nearby pod, ship and in-flight player, and credits nobody"
        status: pass
    human_judgment: false
  - id: D2
    description: "A heavy burnt-out wreck releases nothing and draws nothing (no sub-wreckage at the reference detail level)"
    verification:
      - kind: unit
        ref: "tests/sim/world/heat-death-blast.test.ts#releases nothing and draws nothing for a heavy wreck (no sub-wreckage at the reference detail level)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Without debris content nothing is pushed; a launching player is not pushed while a pod beside it is (E-147 kept)"
    verification:
      - kind: unit
        ref: "tests/sim/world/heat-death-blast.test.ts#pushes nobody without debris content"
        status: pass
      - kind: unit
        ref: "tests/sim/world/heat-death-blast.test.ts#does not push a launching player (E-147, kept by D-07), but pushes the pod beside it"
        status: pass
    human_judgment: false
  - id: D4
    description: "FIDELITY E-150 closed as faithful, E-147 amended with the Phase 23 D-07 reason, both todos completed"
    verification:
      - kind: unit
        ref: "tests/contract/fidelity.test.ts"
        status: pass
    human_judgment: true
    rationale: "D-07 asks the reviewer models to check the kept E-147 reason under the fidelity rule"

duration: 40min
completed: 2026-12-02
status: complete
plan_head_before: 66492e38d2608cb70738248eddc3fb48501309d8
plan_head_after: 3a8cbe324bee2b473932cbb65a58edbf633b6a10
---

# Phase 23 Plan 29: The burnt-out wreck's blast (E-150) and the kept launch divergence (E-147) Summary

**A wreck that burns down to 0 energy now explodes through `killShip` with a blast of its own mass and radius (`ShipEntity.m:11690-11697`, `8123-8126`), pushing nearby ships, buoys, debris and the in-flight player and crediting nobody; E-150 closes as faithful and E-147 stays a divergence with the D-07 reason.**

## Performance

- **Duration:** about 40 min
- **Started:** 2026-12-02T15:30Z
- **Completed:** 2026-12-02T16:10Z
- **Tasks:** 2 (plus a guard re-pin and a Key Decisions note)
- **Files modified:** 13

## Accomplishments

- `stepDebris` passes the tick's blast context into `killShip` on heat death; `killShip` blasts a dying wreck as it blasts a pod or plate (`blastDebrisPiece`, the wreck's `debrisMassOf` mass). No killer, no `shipDestroyed`, no kill tally, no legal change, no draw.
- The context (`heatDeathBlastContext`, `src/sim/world/step.ts`) is built from `NpcStepFacts.debris` and the layout, so buoys are receivers; it carries the player only in flight and only with the caller's `BlastPush` accumulator. `stepSim` creates the accumulator and adds it to the drift right after `stepWorld` (`applyPlayerPush`, now exported from `src/sim/combat/step.ts`), so `stepWorld` still never writes the `FlightState`.
- Sub-wreckage: verified at the pin that a wreck's `fragment_chance` is 0 (`shipdata.plist`, the wreckage template) and `canReleaseSubWreckage` needs `DETAIL_LEVEL_EXTRAS` (`ShipEntity.m:7918`, two wrecks when `mass > 600 && randf() < 0.2`, `:8053`); `releaseCargoPodsDebris` draws nothing for an empty hold. A burnt-out wreck therefore releases nothing and draws nothing; a test pins it with a 3979 kg wreck.
- FIDELITY E-150 is `faithful` (Mechanic cell names the no-sub-wreckage reason with E-84); E-147 is amended: "Kept by Phase 23 D-07 (owner): the launch is scripted (E-113), and a push could drive the player into the slot walls on a rare event; the reviewer models check this reason under the fidelity rule." Both todos moved to completed with a Resolution section.
- CHANGELOG `[Unreleased]` Fixed: a wreck that burns out now explodes with a blast, as in Oolite.

## Task Commits

1. **Task 1: one burnt-out wreck explodes with its momentum and credits nobody (tracer)** - `b379f508` (feat)
2. **Task 2: the E-150 and E-147 records and their todos** - `69ab75d0` (docs)
3. **Guard re-pin (deviation 1)** - `7263e3e3` (test)
4. **Key Decisions note (deviation 3)** - `3a8cbe32` (docs)

Tracer gate: the tracer's `<verify>` is automated only (end-of-phase mode); both commands passed on the committed tree, so the plan expanded to Task 2 without a checkpoint.

## Files Created/Modified

- `tests/sim/world/heat-death-blast.test.ts` - four cases with a hand oracle from the C lines (pod, adder, player push; heavy wreck draws nothing; no content pushes nobody; launching player unpushed).
- `src/sim/world/kill.ts` - a wreck blasts with a context; header rewritten (no longer "leaves without a context").
- `src/sim/world/step.ts` - `stepWorld(..., npc, playerPush?)`, `stepDebris(..., blast?)`, `heatDeathBlastContext`.
- `src/sim/world/debris.ts` - `blastDebrisPiece` doc covers the wreck.
- `src/sim/sim.ts` - the heat-death accumulator and its application; module header updated.
- `src/sim/combat/step.ts` - `applyPlayerPush` exported.
- `tests/guards/dead-mode-gates.test.ts` - `src/sim/world/step.ts: 0` pinned with its review comment.
- `FIDELITY.md`, `CHANGELOG.md`, `.planning/PROJECT.md`, the two todos.

## Decisions Made

- The heat-death push lands on the player right after the world step, before `resolveShots`: Oolite applies `addImpactMoment` inside the update, before its collision pass, so a collision on the same tick sees the pushed velocity. The kills' push still lands after the kills.
- A receiver with a higher id than the wreck drifts with its push in the same debris pass; a lower one from the next tick (id order, PROJECT.md row (a)).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] The dead-mode guard tripped on the new in-flight gate**
- **Found during:** the local `tests/guards` run after Task 2
- **Issue:** `src/sim/world/step.ts` now compares `player.mode === "inFlight"` and was not on the pinned list.
- **Fix:** reviewed for every mode ("launching" kept unpushed by D-07; "docked", "dead" and a later mode fail closed) and pinned with 0 negative comparisons, as the guard asks of the plan that adds a gate.
- **Files modified:** `tests/guards/dead-mode-gates.test.ts`
- **Committed in:** `7263e3e3`

**2. [Rule 3 - Blocking] Files outside `files_modified`: `src/sim/sim.ts` and `src/sim/combat/step.ts`**
- **Issue:** the player's push needs a delivery path; `stepWorld` is documented never to write the `FlightState`, and the existing push application (`applyPlayerPush`) lives in `combat/step.ts`.
- **Fix:** `stepWorld` takes an optional `BlastPush` accumulator; `stepSim` applies it with the exported `applyPlayerPush`. Without the accumulator (every direct `stepWorld` caller in tests) the player is not pushed.
- **Committed in:** `b379f508`

**3. [Rule 2 - Missing critical] PROJECT.md Key Decisions rows were stale**
- **Issue:** the blast row said "a wreck that burns out explodes in Oolite and does not here", and the burn-down row did not mention the blast.
- **Fix:** both rows amended in place (the blast row's title, which E-147 quotes, unchanged); the fidelity contract passes.
- **Committed in:** `3a8cbe32`

---

**Total deviations:** 3 auto-fixed (2 blocking, 1 missing critical). **Impact:** necessary wiring and records; no scope creep.

## Re-pins

None. No debris golden or twin moved: the world, combat, NPC-oracle and tick-parity tests passed unchanged locally, and the full remote suite passed. Measured cause: the tick-parity debris twin releases no wreck at its kill (`DEBRIS_AT_KILL` wrecks 0), and a zero push writes nothing. The browser combat twin was not re-run because the Node twin did not move.

## Verification

- Local (Docker): `tests/sim/world/heat-death-blast.test.ts` RED (2 of 4 failing) before the change, 4/4 after; `tests/sim/world` 62 files, 2885 passed, 2 skipped; `tests/oracles/npc tests/app/session/tick-parity.test.ts tests/sim/combat` 43 files, 1300 passed; `tests/contract` 70 passed, 1 skipped (the `OOLITE_SRC` excerpt case); `tests/guards` 39 files, 515 passed after the re-pin; `typecheck` exit 0; `lint` (eslint + prettier) clean after the last change.
- Remote full suite (`run --rm -T test`, snapshot `3a8cbe32` = HEAD before this SUMMARY): **416 files passed, 1 skipped; 13565 tests passed, 83 skipped**, exit 0 in 376 s.
- QUAL-12, remote frozen 20-seed acceptance (`run --rm -T test npm run test:acceptance`, snapshot `7263e3e3`, the same `src/` as HEAD): **21 of 21 passed**, exit 0 in 92 s. The harness has no debris content, so the blast cannot reach it.

## Issues Encountered

None.

## Known Stubs

None.

## Open Questions

- A burnt-out wreck posts no `shipDestroyed`, so the render layer draws no explosion for it, where Oolite draws the wreck's `explosion_type` (`oolite-wreckage-explosion`, `oolite-fragment-explosion`). That is the look, not the momentum this plan ports; it belongs with the Phase 26 explosion look (FIDELITY E-84 already records the reduced explosion set).

## Skills read

`.claude/skills/typescript-best-practices/SKILL.md`, `.claude/skills/principle-type-system-discipline/SKILL.md`, `.claude/skills/principle-boundary-discipline/SKILL.md`, `.claude/skills/principle-test-behavior-not-implementation/SKILL.md`, `.claude/skills/render-skills-pointer/SKILL.md`; `vitest` loaded through the Skill tool.

## Next Phase Readiness

The combat world the AI-02 port runs on now blasts burnt-out wrecks before any fight golden is pinned (Phase 23.1, D-19). Plan 23-26's gate can count E-150 as closed and E-147 as kept for review.

## Self-Check: PASSED

---
*Phase: 23-priority-ai-traders-and-pirates*
*Completed: 2026-12-02*

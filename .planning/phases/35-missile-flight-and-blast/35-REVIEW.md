---
phase: 35-missile-flight-and-blast
reviewed: 2026-12-25T04:00:00Z
depth: deep
diff_range: 6de3a127..52444dfe
files_reviewed: 154
files_reviewed_list:
  - .prettierignore
  - FIDELITY.md
  - docs/PERFORMANCE.md
  - src/app/hud-model.ts
  - src/app/npc-models.ts
  - src/app/probe.ts
  - src/app/session/event-router.ts
  - src/app/session/missile-launch-seam.ts
  - src/app/session/probe-publisher.ts
  - src/app/session/render-driver.ts
  - src/app/session/sim-driver.ts
  - src/app/session/start-session.ts
  - src/app/session/step-options.ts
  - src/app/session/traffic.ts
  - src/render/bodies/explosions.ts
  - src/render/bodies/missile-burst.ts
  - src/render/bodies/npc-ships.ts
  - src/render/hud/draw.ts
  - src/sim/ai/priority.ts
  - src/sim/ai/priority/behaviours-missile.ts
  - src/sim/ai/priority/conditions-missile.ts
  - src/sim/ai/priority/configurations-missile.ts
  - src/sim/ai/priority/flags.ts
  - src/sim/ai/priority/handlers.ts
  - src/sim/ai/priority/odometer.ts
  - src/sim/ai/priority/responses-missile.ts
  - src/sim/ai/priority/responses.ts
  - src/sim/ai/priority/state.ts
  - src/sim/ai/priority/trees.ts
  - src/sim/ai/types.ts
  - src/sim/combat/blast.ts
  - src/sim/combat/collide.ts
  - src/sim/combat/death.ts
  - src/sim/combat/heat.ts
  - src/sim/combat/ident.ts
  - src/sim/combat/kill-credit.ts
  - src/sim/combat/ledger.ts
  - src/sim/combat/stellar.ts
  - src/sim/combat/step.ts
  - src/sim/events.ts
  - src/sim/flight/step.ts
  - src/sim/npc/escort.ts
  - src/sim/npc/missile-track.ts
  - src/sim/npc/proximity.ts
  - src/sim/npc/stats.ts
  - src/sim/npc/track.ts
  - src/sim/rng.ts
  - src/sim/sim.ts
  - src/sim/world/contacts.ts
  - src/sim/world/control-impl.ts
  - src/sim/world/control.ts
  - src/sim/world/debris.ts
  - src/sim/world/departure.ts
  - src/sim/world/drift.ts
  - src/sim/world/ecm-proof.ts
  - src/sim/world/eject.ts
  - src/sim/world/entity.ts
  - src/sim/world/kill.ts
  - src/sim/world/missile-ends.ts
  - src/sim/world/missile-launch-ordinal.ts
  - src/sim/world/missile-launch.ts
  - src/sim/world/retire.ts
  - src/sim/world/snapshot.ts
  - src/sim/world/step.ts
  - src/sim/world/view-impl.ts
  - src/sim/world/view.ts
  - src/sim/world/warheads.ts
  - src/sim/world/world.ts
  - src/ui/game-over.ts
  - tests/app/dispose.test.ts
  - tests/app/npc-models.test.ts
  - tests/app/probe-shape-compare.test.ts
  - tests/app/session-order.test.ts
  - tests/app/session/event-router-missile.test.ts
  - tests/app/session/missile-content.test.ts
  - tests/app/session/missile-launch-seam.test.ts
  - tests/app/session/probe-publisher.test.ts
  - tests/app/session/render-driver.test.ts
  - tests/app/session/sim-driver.test.ts
  - tests/app/session/start-session.test.ts
  - tests/app/session/world-lifecycle.test.ts
  - tests/content/ships-missiles.test.ts
  - tests/contract/container-contract.test.ts
  - tests/e2e-prod/production-smoke.spec.ts
  - tests/e2e/anarchy.spec.ts
  - tests/e2e/budget.spec.ts
  - tests/e2e/helpers/missile-assets.ts
  - tests/e2e/missile-stage.spec.ts
  - tests/e2e/missile.spec.ts
  - tests/e2e/traffic.spec.ts
  - tests/fixtures/oolite-reference/missile-blast.json
  - tests/fixtures/oolite-reference/missile-flights.json
  - tests/fixtures/probe-shape.json
  - tests/guards/ai-reachability.test.ts
  - tests/guards/dead-mode-gates.test.ts
  - tests/guards/missile-launch-seam.test.ts
  - tests/guards/odometer-readers.test.ts
  - tests/guards/priority-ai-unspawned.test.ts
  - tests/guards/v25-seams-tripwire.test.ts
  - tests/guards/v26-seams-tripwire.test.ts
  - tests/helpers/missile-fixtures.test.ts
  - tests/helpers/missile-fixtures.ts
  - tests/helpers/missile-scenario.ts
  - tests/hud/projection.test.ts
  - tests/measure/ejection-staging.measure.ts
  - tests/oracles/ai/fixtures/manifest.json
  - tests/render/explosion-layer.test.ts
  - tests/render/missile-burst-tone.test.ts
  - tests/render/missile-burst.test.ts
  - tests/render/npc-ships.test.ts
  - tests/sim/ai/flight-script.test.ts
  - tests/sim/ai/priority/behaviours.property.test.ts
  - tests/sim/ai/priority/handlers.test.ts
  - tests/sim/ai/priority/helpers.property.test.ts
  - tests/sim/ai/priority/missile-tree.test.ts
  - tests/sim/ai/priority/replay.ts
  - tests/sim/ai/test-pilot.test.ts
  - tests/sim/combat/blast-consumers.test.ts
  - tests/sim/combat/death.test.ts
  - tests/sim/combat/hit-reaction.test.ts
  - tests/sim/combat/kill-credit.test.ts
  - tests/sim/combat/ledger.test.ts
  - tests/sim/combat/missile-blast.oracle.test.ts
  - tests/sim/combat/missile-ledger.test.ts
  - tests/sim/npc/escort-refresh.test.ts
  - tests/sim/npc/missile-track.oracle.test.ts
  - tests/sim/npc/odometer.test.ts
  - tests/sim/npc/oracle-coverage.test.ts
  - tests/sim/npc/oracle-groups.ts
  - tests/sim/npc/oracle-runner.ts
  - tests/sim/npc/track.test.ts
  - tests/sim/rng.test.ts
  - tests/sim/world/contacts.test.ts
  - tests/sim/world/control.test.ts
  - tests/sim/world/ecm-proof.test.ts
  - tests/sim/world/kill.test.ts
  - tests/sim/world/missile-cadence.test.ts
  - tests/sim/world/missile-end-queue.test.ts
  - tests/sim/world/missile-ends.test.ts
  - tests/sim/world/missile-gates.test.ts
  - tests/sim/world/missile-killed.test.ts
  - tests/sim/world/missile-launch-ordinal.test.ts
  - tests/sim/world/missile-launch.test.ts
  - tests/sim/world/mutual-kill-ai.test.ts
  - tests/sim/world/snapshot-codec.test.ts
  - tests/sim/world/step.test.ts
  - tests/sim/world/view.test.ts
  - tests/ui/game-over.test.ts
  - tests/ui/hud-model.test.ts
  - tools/ai-harness/ai-reach.ts
  - vite.config.ts
  - vite.e2e.config.ts
  - vite.seams.config.ts
  - vitest.config.ts
findings:
  critical: 0
  warning: 3
  info: 4
  total: 7
status: resolved
---

# Phase 35: Code Review Report

**Range:** `git diff 6de3a127..52444dfe -- . ':!.planning'`, reviewed before the gate runs of plan 35-16, so that a fix does not repeat them. Plan 35-23 (frame times) ran at the same time and is not in the range.
**Reviewers:** Opus 5.6 (0 findings), Fable 5.2 (1), Codex gpt-6.2-sol high (4), DeepSeek V4.1 Flash (3). Each read the same brief and none saw another's report. Codex ran as sol, not astra, because its weekly allowance stood at 95 %. SubQ Savant 1.4 did not run: its free id is gone from the catalogue.
**Result:** no reviewer found a moved hash, a changed tick of ordinary play or a way of the test hook into the production bundle. Each finding was checked in our source and in Oolite's. Codex rated its first finding as blocking; it is right in substance and is WR-01.

## To fix

### WR-01: A launching player is not hurt by a missile's blast
`src/sim/combat/blast.ts` (`blastCandidates`). Codex 1; Opus saw it and dropped it as an existing rule.
The player is a victim only in the mode `inFlight`. The reason given is the push of an explosion (FIDELITY E-147), but that one is about the push into the walls of the slot, not about damage. A laser does hurt a launching player here (`src/sim/combat/step.ts`, the shot targets take `launching` and `inFlight`), and Oolite's `dealEnergyDamage` and the player's `takeEnergyDamage` refuse no launching ship (`ShipEntity.m:7599-7647`, `PlayerEntity.m:5607-5612`). So it is an unrecorded divergence. The death rule needs no change: `isLethal` in the ledger asks for `inFlight`.

### WR-02: The test launch counts hulks and capsules among the ships
`src/sim/world/missile-launch-ordinal.ts`. Codex 3, DeepSeek 2.
The comment and `src/app/probe.ts` promise that a hulk and a capsule are not counted, but both are of kind `ship` in the store. The test for it spawns `wreckage` and calls it a hulk, so it cannot fail. Only the test hook is concerned.

### WR-03: A missile hit during its launch evasion answers nothing, and no row says so
`src/sim/combat/step.ts` (`hasAi`), `src/sim/ai/priority/behaviours-missile.ts`. DeepSeek 1; known since the plan review (R1-37), where it was decided and tested, but not recorded in `FIDELITY.md`.
In Oolite a missile fired at a target behind it has the standard handlers for two seconds. A hit by another launcher's weapon that leaves it alive runs `responseComponent_standard_shipBeingAttacked` (`oolite-priorityai.js:5330`), and that can make the missile take the attacker as its target. While it homes, its own handler set has no such entry. Wegolite's missile keeps its target. Keep the behaviour, which is what a pilot who launched the missile expects, and record it with a row.

### IN-01: A tick without a missile makes a few empty arrays
`src/sim/world/missile-ends.ts` (`takeMissileEnds`), `src/sim/combat/step.ts` (`resolveShots`). Fable 1, Codex 4, DeepSeek 3. The header says that nothing happens without a missile.

### IN-02: An ident lock on a missile shows the raw key
`src/app/session/event-router.ts` (`identName`). Found by plan 35-13. The names "Missile" and "ECM Hardened Missile" are in the compiled content.

### IN-03: Two comments are out of date
`src/app/probe.ts` (`contactKinds`, checked by plan 35-18's kind `missile`) and `src/sim/ai/priority/responses.ts` (`shipAttackedWithMissile`). To check, and to correct where still wrong.

### IN-04: Citations of source lines in `FIDELITY.md` and one guard comment have moved
Collected by the plans; the citations follow the source after all fixes are in.

## Not fixed

| Finding | Reason |
|---|---|
| Codex 2: a missile owned by the main station loses its launcher in the blast's attribution, and a launch by the station is refused | No code gives a missile that owner: `releaseMissiles` refuses the station, and Oolite's stations fire no missile (only the tutorial calls `fireMissile` in a script). Only a snapshot edited by hand reaches it, and no player save holds a world. Noted for Phase 38, which gives NPCs their missiles. |
| Codex 4, second half: laser hits are walked twice in `postCombatReactions` | One pass over a short list that is empty on most ticks; the second pass is what puts the blast's reactions after the lasers'. |
| Fable 1 and DeepSeek 3, in part: the closure and the motion facts per tick | Two small objects per tick beside hundreds; no measurement shows a cost. The header sentence is made true instead. |

## Resolution

The fixes are in `35-REVIEW-FIX.md` (`63bbbcc4..9b932e30`). A narrow re-review of that range by Opus, Fable and DeepSeek V4.1 Flash found no fault in the simulation code and two in what goes with it, both confirmed in the source and fixed:

- **The browser specs launched from other ships than they describe** (Fable, DeepSeek): the test ring holds one escape capsule, which WR-02 no longer counts. Fixed in `cbf24ac2`; `missile`, `missile-stage` and `anarchy` specs then 10 passed on the test-machine (exit 0, snapshot 58ca25a0).
- **E-466 said that a missile ignores most stray hits by any launcher** (all three): that holds for an NPC launcher, not for the player, and the reconsideration comes within about a second, not at once. Reworded in `ffa1f58c`; the kept behaviour and its reason stand.

Codex did not take part in the re-review (weekly allowance used up).

IN-04: the source citations of `FIDELITY.md` that this phase moved were mapped from the commit that wrote each one to the current line (`ffa1f58c`). Citations that pointed beside their symbol before the phase were not searched for.

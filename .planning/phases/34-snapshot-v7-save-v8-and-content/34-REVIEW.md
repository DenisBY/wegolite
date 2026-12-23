---
phase: 34-snapshot-v7-save-v8-and-content
reviewed: 2026-12-23T19:20:00Z
depth: deep
diff_range: f6162a5c..2c704c68
files_reviewed: 101
files_reviewed_list:
  - ASSETS.md
  - CHANGELOG.md
  - FIDELITY.md
  - NOTICE
  - docs/PERFORMANCE.md
  - scripts/vendor-oolite.sh
  - src/app/game-session.ts
  - src/app/probe.ts
  - src/app/session/probe-publisher.ts
  - src/app/session/station-controller.ts
  - src/content/schemas/exhaust.ts
  - src/content/schemas/ship-missile.ts
  - src/content/schemas/ship-npc.ts
  - src/content/ships-missiles.ts
  - src/content/types.ts
  - src/main.ts
  - src/persistence/autosave.ts
  - src/persistence/save.ts
  - src/sim/ai/priority/state.ts
  - src/sim/ai/priority/trees.ts
  - src/sim/ai/types.ts
  - src/sim/combat/death.ts
  - src/sim/combat/state.ts
  - src/sim/combat/step.ts
  - src/sim/player/outfitting.ts
  - src/sim/player/profile.ts
  - src/sim/rng.ts
  - src/sim/world/entity.ts
  - src/sim/world/limits.ts
  - src/sim/world/population/streams.ts
  - src/sim/world/sanitize.ts
  - src/sim/world/serialize.ts
  - src/sim/world/snapshot.ts
  - src/sim/world/step.ts
  - src/sim/world/world.ts
  - src/ui/station-model.ts
  - tests/app/session/death-twin.test.ts
  - tests/app/session/escape-pod-flow.test.ts
  - tests/app/session/event-router-rescue.test.ts
  - tests/app/session/flight-start-parity.test.ts
  - tests/app/session/heat-shield.scenario.test.ts
  - tests/app/session/save-controller.test.ts
  - tests/app/session/station-controller.test.ts
  - tests/app/session/world-lifecycle.test.ts
  - tests/content/ships-missiles.test.ts
  - tests/content/ships-npc.test.ts
  - tests/e2e/budget.spec.ts
  - tests/e2e/helpers/missile-assets.ts
  - tests/e2e/helpers/save-fixtures.ts
  - tests/e2e/hyperspace.spec.ts
  - tests/e2e/save-load.spec.ts
  - tests/e2e/traffic.spec.ts
  - tests/guards/capsule-explosion-tripwire.test.ts
  - tests/guards/npc-missiles-tripwire.test.ts
  - tests/guards/v26-seams-tripwire.test.ts
  - tests/guards/world-record-repair.test.ts
  - tests/helpers/missile-rack.ts
  - tests/helpers/save-builders.ts
  - tests/persistence/autosave.test.ts
  - tests/persistence/save-v2.test.ts
  - tests/persistence/save-v3.test.ts
  - tests/persistence/save-v8.test.ts
  - tests/persistence/save.test.ts
  - tests/sim/ai/priority-params.test.ts
  - tests/sim/ai/priority-state.property.test.ts
  - tests/sim/combat/death.test.ts
  - tests/sim/combat/dock-reset.test.ts
  - tests/sim/combat/v6-player-fields.test.ts
  - tests/sim/combat/v7-player-fields.test.ts
  - tests/sim/player-profile.test.ts
  - tests/sim/player/damage.property.test.ts
  - tests/sim/player/damage.test.ts
  - tests/sim/player/outfitting.test.ts
  - tests/sim/rng.test.ts
  - tests/sim/world/ai-cadence.test.ts
  - tests/sim/world/npc-dump-capsule.test.ts
  - tests/sim/world/population/plan.oracle.test.ts
  - tests/sim/world/salvager-death-capsule.test.ts
  - tests/sim/world/sanitize.test.ts
  - tests/sim/world/snapshot-codec.test.ts
  - tests/sim/world/spawn-refusal.test.ts
  - tests/sim/world/v7-cadence.test.ts
  - tests/sim/world/v7-hash.test.ts
  - tests/sim/world/v7-world-records.test.ts
  - tests/ui/station-outfitting.test.ts
  - tests/ui/station-status.test.ts
  - tools/oolite-ingest/convert/dat.ts
  - tools/oolite-ingest/convert/exhaust.ts
  - tools/oolite-ingest/convert/glb.test.ts
  - tools/oolite-ingest/convert/glb.ts
  - tools/oolite-ingest/convert/missiles.test.ts
  - tools/oolite-ingest/convert/missiles.ts
  - tools/oolite-ingest/convert/npc-ships.test.ts
  - tools/oolite-ingest/convert/npc-ships.ts
  - tools/oolite-ingest/convert/ship-hulls.test.ts
  - tools/oolite-ingest/convert/ship-hulls.ts
  - tools/oolite-ingest/convert/ship-mass.test.ts
  - tools/oolite-ingest/convert/ships.test.ts
  - tools/oolite-ingest/convert/textures.test.ts
  - tools/oolite-ingest/convert/textures.ts
  - tools/oolite-ingest/generate.ts
findings:
  critical: 0
  warning: 7
  info: 1
  total: 8
status: issues_found
---

# Phase 34: Code Review Report

**Range:** `git diff f6162a5c..2c704c68 -- . ':!.planning'`, reviewed before the gate runs of plan 34-14, so that a fix does not repeat them.
**Reviewers:** Opus 5.6 (3 findings), Fable 5.2 (2), Codex gpt-6.3-astra high (15), SubQ Savant 1.4 (0), DeepSeek V4.1 Flash (4). Each read the same brief and none saw another's report.
**Result:** no reviewer found a change that a player could meet, a moved hash or a licence gap. Four of the five found holes in the two tripwire guards. Codex rated seven findings as blockers; each was checked in the source and none is one, for the reasons below.

## To fix

### WR-01: The seams guard misses the spellings that the code uses
`tests/guards/v26-seams-tripwire.test.ts`. Opus 1 and 2, Fable 1, Codex 10 to 12, DeepSeek 3.
- Rule (a) wants `shipHitByECM` in quotation marks, but the handler sets in `src/sim/ai/priority/handlers.ts` use unquoted keys. The guard's own test expects the handler line to pass.
- Rule (i) sees only `.next("missiles")` and `.nextU32(...)`. The spawn paths use `stream("...")`, `populationStream(..., "...")` and `repopStream(..., "...")` (`population/spawn.ts:617-623`, `station-launch.ts:466`), and name tags in `Extract<PopulationTag, ...>`.
- Rule (h) reads a `forkSeed` call with one level of nested parentheses only.
- The `msl` key itself is not watched: `writeSlot(ai.params, "msl", ...)` outside the state module passes.
- The scan is line by line, so an `exhaust` destructured over several lines passes, and so does a quoted `"kind": "missile"`.

### WR-02: The missiles guard misses a load filled by shorthand or by a quoted key
`tests/guards/npc-missiles-tripwire.test.ts`, rules (a) and (g). Opus 3, Fable 2, Codex 12, DeepSeek 4.
`spawnEntity(world, { ...init, missiles }, tick)`, `{ "missiles": [...] }` and a destructuring over several lines pass. This is the first load that the guard exists to stop.

### WR-03: A default `msl` tuple survives a spawn, a restore and the sanitiser
`src/sim/world/world.ts` (`copyAi`), `snapshot.ts` (`parseParams`), `sanitize.ts` (`cleanParams`). Codex 1, DeepSeek 1; Fable saw it and did not count it.
Only the state module removes `msl` at `[0, 0]`. The same AI with the key and without it hashes differently, against the rule that a default is never written. No code writes such a tuple today; Phases 35 and 38 are the first writers.

### WR-04: The sanitiser keeps an E.C.M. blast that the snapshot parser refuses
`src/sim/world/sanitize.ts` (`isEcmBlast`). Codex 6, DeepSeek 2.
An array with the right named properties passes, and the coordinates are read through `Object.values`, which skips a non-enumerable one.

### WR-05: The missile hull loader accepts a file without one of the two hulls
`src/content/ships-missiles.ts` (`loadMissileHulls`). Codex 8.

### WR-06: The runtime NPC schema accepts a launch position that the build refuses
`src/content/schemas/ship-npc.ts` (`missileLaunchPosition`). Codex 9. The rule x = 0, y = 0 and z not above 0 stands only in the converter.

### WR-07: Two tests cannot fail for the defect they name
- `tests/sim/world/v7-cadence.test.ts`: the assertion "its world is another object" compares two replays that each made their own world, so it holds without the restore. Codex 13.
- `tests/e2e/save-load.spec.ts`: the rack hardened, plain, hardened reads the same backwards, so a reversed order passes. Codex 14.

### IN-01: The accumulator comment says more about Oolite than its source
`src/sim/world/limits.ts` (`MAX_FUEL_ACCUMULATOR`), `src/sim/combat/state.ts`. Codex 15. A leak of more than one unit in one update can leave Oolite's value below 0 when the tank runs dry.

## Not fixed

| Finding | Reason |
|---|---|
| Codex 2: a restored missile may name a target or owner id not below `nextId` | True for `nav.targetId` and `ownerId` of every entity kind since before this phase, and no player save holds a world. The question belongs to the first flying missile, so it is noted for Phase 35 in `34-PHASE35-TABLES.md`. |
| Codex 3: a sparse `msl` tuple passes `every` | The same check guards every tuple of the module and every spawn param since Phase 23. No code builds a sparse array, and JSON cannot hold one. |
| Codex 4 and 5: getters that change an array while it is read | Only a hand-made object in memory can do it. Every list parser of the snapshot reads its input in this way. |
| Codex 7: F3 offers a removal whose refund passes `Number.MAX_SAFE_INTEGER` | Older than the phase, and the profile stays unchanged. It needs about 9 x 10^15 decicredits. |

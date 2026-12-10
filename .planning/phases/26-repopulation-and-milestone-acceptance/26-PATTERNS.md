# Phase 26: Repopulation and Milestone Acceptance - Pattern Map

**Mapped:** 2026-12-10
**Files analyzed:** 27 (new and modified, from 26-CONTEXT.md and 26-RESEARCH.md § 11)
**Analogs found:** 25 / 27

All analog paths below are git-tracked source (no mirror paths). Line numbers are at HEAD `44e840dc`.

## File Classification

| New/Modified File | Plan | Role | Data Flow | Closest Analog | Match |
|---|---|---|---|---|---|
| `tests/acceptance/thresholds-traffic.ts` (new) | 26-01 | config (frozen thresholds) | n/a | `tests/acceptance/thresholds-collisions.ts` | exact |
| `tests/measure/oolite-comparison-thresholds.ts` (new) | 26-01 | config (frozen thresholds) | n/a | `tests/acceptance/thresholds-collisions.ts` | role-match |
| `tests/measure/repop-soak.measure.ts` (new) | 26-01 / 26-11 | test (measurement) | batch | `tests/measure/soak.measure.ts` | exact |
| `tests/guards/frozen-harness.test.ts` (new, security 5) | 26-01 | test (guard) | file-I/O scan | `tests/guards/station-patrol-tripwire.test.ts` + `FROZEN_HARNESS_FILES` (`tests/acceptance/thresholds.ts:484-490`) | role-match |
| `tools/ai-harness/populator-host.ts`, `populator-record.ts` (`--repopulate`) | 26-02 | tool (oracle recorder) | file-I/O | themselves (`populator-record.ts:1-50`) | exact (extend) |
| `tests/oracles/population/codec.ts`, `schema.ts`, `population.self.test.ts`, `fixtures/repop/` | 26-02 | test (oracle codec) | transform | themselves | exact (extend) |
| `src/sim/world/view-impl.ts` (safeCourse) | 26-03 | utility | transform | `src/sim/world/view-impl.ts:1217` | exact (fix) |
| `src/sim/world/step.ts` (IN-02 docblock) | 26-03 | sim step | event-driven | — | n/a |
| `tests/guards/departure-path.test.ts` (security 8, `store.kill(`) | 26-03 | test (guard) | file-I/O scan | same file `:42-107` (`retireShip(` rule) | exact |
| `src/app/session/save-controller.ts` (`writeManualSave`) | 26-04 | controller | request-response | same file `:258-346` (`saveSkipReason = "tainted"`) | exact |
| `src/sim/world/population/plan.ts` (`repopulatorRates`, `REPOPULATOR_GATES`) | 26-05 | service (pure rates) | transform | `plan.ts:137-200` (`EntryRates`, `entryRates`) | exact |
| `src/sim/world/population/repop-streams.ts` (new) | 26-05 | utility (rng forks) | transform | `src/sim/world/population/streams.ts:1-60` | exact |
| `tests/sim/world/population/repop.oracle.test.ts` (new) | 26-05/06 | test (oracle replay) | transform | `tests/sim/world/population/plan.oracle.test.ts` | exact |
| `src/sim/world/population/repopulate.ts` (new) | 26-06..08 | service (sim stage) | event-driven (clock tick) | `spawn.ts:641-760` (`spawnPlannedGroups`, `populateSystemWorld`) + `world.ts:427` (`PopulatorClock`) | role-match |
| `src/sim/world/limits.ts` (`REPOPULATION_ENTITY_LIMIT`) | 26-06/11 | config | n/a | `limits.ts:360-399` (`POPULATION_ENTITY_LIMIT`) | exact |
| `tests/guards/station-patrol-tripwire.test.ts` (narrow, then retire) | 26-06 / 26-09 | test (guard) | file-I/O scan | itself `:41-70` | exact |
| `src/sim/world/world.ts` (`STATION_PENDING_ROLES`/kinds widen) | 26-07/09 | model | n/a | `world.ts:315-316` | exact |
| `src/sim/world/snapshot.ts`, `serialize.ts`, `sanitize.ts` (pending widen, v5 amendment) | 26-07 | model codec | transform | `snapshot.ts:1684-1716` (`parseStationPending`), `serialize.ts:342-360` | exact |
| `src/sim/world/station-launch.ts` (traffic release) | 26-07/09 | service | event-driven | `station-launch.ts:217-240` (`releasePending`) | exact |
| `src/sim/world/departure.ts` (`launchFromStation` reuse only) | 26-07 | service | event-driven | `departure.ts:1161-1173` | exact (call site) |
| `src/sim/world/population/pirates.ts`, `kit.ts`, `traders.ts` (returning / outbound branches) | 26-06..08 | service builders | transform | `pirates.ts:355-375` (`buildPiratePack`, `returning` note) | exact (extend) |
| `src/app/...` StepOptions wiring, `repop=1` flag, Node twin option | 26-10 | provider (wiring) | request-response | `tests/helpers/ai-world.ts` (`aiWorldTwin`), existing `traffic=1&ai=1` flags | role-match |
| `tests/sim/world/population/repop-cadence.test.ts` (new) | 26-12 | test (determinism) | batch | `tests/sim/world/population/cadence.test.ts` | exact |
| `tests/sim/ai/scenarios/milestone.scenario.test.ts` (new) | 26-12 | test (scenario) | batch | `tests/sim/ai/scenarios/law-patrol.scenario.test.ts`, `fight-twin.scenario.test.ts` | exact |
| `tests/acceptance/traffic-run.ts` + `*.traffic.ts` + `vitest.acceptance-traffic.config.ts` + `package.json` script | 26-13 | test (acceptance) | batch | `collisions-run.ts`, `npc-flight-collisions.variant.ts`, `vitest.acceptance-collisions.config.ts` | exact |
| Oolite comparison runner + `tools/oolite-reference/README.md` section | 26-14 | tool | batch | `tools/oolite-reference/run-remote.sh`, README | partial |
| `tests/e2e/milestone-journey.spec.ts` (new) | 26-15 | test (browser) | request-response | `tests/e2e/law-journey.spec.ts` | exact |
| `test:oolite-src` npm script (security 7), FIDELITY/CHANGELOG/Key Decisions | 26-16 | config/docs | n/a | `package.json:22-23` script pattern | partial |

## Pattern Assignments

### `tests/acceptance/thresholds-traffic.ts` (frozen thresholds)

**Analog:** `tests/acceptance/thresholds-collisions.ts` (whole file, 35 lines)

Header discipline (lines 4-24): "Committed before the variant's first run and never edited after it ... a breach becomes a todo for the model consensus, never a change to this file." Re-export frozen values, never restate:
```typescript
import type { AcceptedHullCrossing } from "./accepted-crossings.js";

export * from "./thresholds.js";

/** The flyers the collision stage may destroy in one seed. */
export const MAX_FLYER_DEATHS = 0;

export const ACCEPTED_COLLISION_CROSSINGS: readonly AcceptedHullCrossing[] =
  Object.freeze([]);
```
Apply the same to `tests/measure/oolite-comparison-thresholds.ts` (constants plus a frozen header; no re-export needed). Do not edit `tests/acceptance/thresholds.ts` (Pitfall 10).

### `tests/acceptance/traffic-run.ts`, `*.traffic.ts`, `vitest.acceptance-traffic.config.ts`

**Analogs:** `tests/acceptance/collisions-run.ts` (lines 1-80), `tests/acceptance/npc-flight-collisions.variant.ts` (lines 1-60), `vitest.acceptance-collisions.config.ts` (27 lines).

- Stepper copies the frozen harness's private step options rather than editing `detectors.ts` (collisions-run.ts:58-77):
```typescript
export function collisionsStepOptions(): StepOptions {
  if (stepOptionsCache !== undefined) return stepOptionsCache;
  const { system } = laveFixture();
  const content = committedTrafficContent();
  stepOptionsCache = {
    hyperspace: { fuel: 7, origin: { id: system.id, x: system.chartX, y: system.chartY }, shipMasses: content.masses },
    npcFlight: realNpcFlightTable(),
    combat: { mounts: DEFAULT_LASER_MOUNTS, hulls: realHullTable(), npcWeapons: realNpcWeapons(), collisions: true },
  };
  return stepOptionsCache;
}
```
  For traffic, add the repopulation facts option planned in 26-10 instead of/in addition to `collisions`.
- Breaches are reported as a discriminated result, never thrown (collisions-run.ts:47-50 `CollisionsStep = {kind:"sample"} | {kind:"deaths"}`). The IN-05 "no faulted AI, no silent idle fallback" assertion belongs in the traffic file, not `detectors.ts`.
- Registration mirrors `registerAcceptanceRun`: one `it("epoch <n>")` per `ACCEPTANCE_EPOCHS` entry, then `run minimums` (variant.ts:10-16, imports at :22-52).
- Config: copy `vitest.acceptance-collisions.config.ts` with `name: "acceptance-traffic"`, `include: ["tests/acceptance/**/*.traffic.ts"]`, same `define: { __WEGOLITE_TRAFFIC_DEFAULT__: "true" }`, `environment: "node"`. Add `"test:acceptance:traffic"` beside `package.json:22-23`.

### `tests/measure/repop-soak.measure.ts`

**Analog:** `tests/measure/soak.measure.ts` (header lines 1-60; file is 1489 lines, read only targeted ranges).

- "FROZEN HEADER" paragraph (lines 11-28): everything in the comment and named constants is committed before the first run; only enumerated sanctioned header edits, each in a header-only commit with evidence. Put the D-01 ceiling rule and the "return to owner if debris starves traffic" stop condition in that header.
- World choice: the census-peak world `g0-s166` (government 2, not an anarchy) is only the labelled worst-load reading; the anarchy soak world is Onisqu `g0-s219` (26-01, review round 1, A3), via `aiWorldTwin({ repop: true })` from `tests/helpers/ai-world.ts` (fire and collisions are always on), own step loop not `runTwin` (lines 30-39).
- Wall clock (`performance.now()`) is allowed only under `tests/measure/**` (`vitest.measure.config.ts:13-16`); run with `npx vitest run --config vitest.measure.config.ts tests/measure/repop-soak.measure.ts` on the remote.

### `tests/guards/frozen-harness.test.ts` (security 5)

**Analog:** `tests/guards/station-patrol-tripwire.test.ts` (structure) and the list at `tests/acceptance/thresholds.ts:484-490`:
```typescript
export const FROZEN_HARNESS_FILES: readonly string[] = Object.freeze([
  "tests/acceptance/detectors.ts",
  "tests/acceptance/detectors.test.ts",
  "tests/acceptance/npc-flight.acceptance.ts",
  "src/sim/ai/pilots/flight-script.ts",
  "src/sim/ai/test-spawn.ts",
]);
```
Guard skeleton (tripwire.test.ts:27-34, 49-70): `node:fs` `readFileSync`/`existsSync`, `REPO_ROOT = process.cwd()`, `describe`/`it("should ...")` with Arrange/Act/Assert comments and a failure message naming the remedy; each rule held to a planted sample so the scan cannot go blind (tripwire.test.ts:23-24, :94). Pin by content hash (sha256 via `node:crypto`) per file.

### `tests/guards/station-patrol-tripwire.test.ts` (narrow in 26-06, retire in 26-09)

Writer allow-list to extend with `src/sim/world/population/repopulate.ts` in the same commit as the first `populator.*` write (Pitfall 7), lines 41-47:
```typescript
const POPULATOR_WRITERS: readonly string[] = [
  "src/sim/world/sanitize.ts",
  "src/sim/world/serialize.ts",
  "src/sim/world/snapshot.ts",
  "src/sim/world/world.ts",
];
```
The pending-todo check (lines 50-56) and the `police-station-patrol` role rule go with 26-09, which moves the todo to completed and deletes the guard.

### `tests/guards/departure-path.test.ts` (security 8)

Extend the existing token rule (lines 42-49 allow-list + message, :69 `cleaned.matchAll(/\bretireShip\s*\(/g)`, planted-sample case at :121-122) with a `\bstore\.kill\s*\(` rule of the same shape.

### `tools/ai-harness/populator-record.ts` / `populator-host.ts` (`--repopulate`)

Extend in place. Keep: pinned digest check (`PopulatorPinError`, header :10-17), every Oolite entry via `runInContext` with a positive `timeout`, sorted-key JSON formatted by prettier so reruns are byte-identical (:26-27), encode via `tests/oracles/population/codec.ts` (imports :41-50). Usage line pattern at :23-24; add the `--repopulate` usage line. Self-test extends `tools/ai-harness/populator-record.test.ts` and `tests/oracles/population/population.self.test.ts`.

### `src/sim/world/population/plan.ts` (`repopulatorRates`, `REPOPULATOR_GATES`)

**Analog:** `entryRates` (plan.ts:137-200 region): typed readonly result interface, ordinals via `ordinalOf("oolite-...")` constants, `readField`/`numberOf`/`listOf` total reads of `SystemFacts`, comments citing `oolite-populator.js:<line>`. Return the outgoing and incoming snapshots explicitly before the remote loop (Pitfall 1), keep the courier quirk (Pitfall 2), and do not zero non-finite rates for the gate compare (Pitfall 3):
```typescript
export function entryRates(facts: SystemFacts): EntryRates {
  const government = numberOf(readField(facts, "government"));
  ...
  const hood = readField(facts, "neighbourhood");
  const bottleneck = readField(hood, "bottleneck") === true;
  // Trader hourly rates first, as most other rates depend on them (:258-329).
```

### `src/sim/world/population/repop-streams.ts` (new)

**Analog:** `src/sim/world/population/streams.ts:1-60`. Pure module, no `Math.random`; append-only tag code table (`POPULATION_TAG_CODES`, :41-54, "a code is part of the stream contract"); streams are stateless forks: `createRngState(mix32(forkSeed(worldSeed, ordinal, "pop"), 0))`. For repopulation fork with purpose `"repop"` (`src/sim/rng.ts:200` `forkSeed(worldSeed, entityId, purpose)`, code 8) keyed by `populator.rolls`, not entity ids.

### `src/sim/world/population/repopulate.ts` (new)

**Analogs:** `spawnPlannedGroups` / `populateSystemWorld` (`spawn.ts:641`, `:744`) for group spawning under `POPULATION_ENTITY_LIMIT`; `PopulatorClock { nextTick; rolls }` (`world.ts:427-430`); arm with `wakeTickAfter(nowTick, 20)` (`src/sim/ai/time.ts:77`); ceiling constant beside `limits.ts:391-399`:
```typescript
export const POPULATION_DEBRIS_RESERVE = 104;
export const POPULATION_ENTITY_LIMIT = 152;
```
Call site: `src/sim/world/step.ts` around lines 264-270 (station think guarded by `wakeAt`) is the pattern for a tick-gated stage; the repopulator runs only when the 26-10 StepOptions facts are present (traffic && ai && repop).

### Station traffic launches (`world.ts`, `snapshot.ts`, `serialize.ts`, `sanitize.ts`, `station-launch.ts`)

- Vocabulary widen: `STATION_PENDING_ROLES = ["police", "interceptor"] as const` (`world.ts:315`); add the traffic/patrol roles append-only.
- Parse pattern (`snapshot.ts:1684-1716`): `asObject(item, at, ["kind","role","target"])`, `vocabulary(...)`, `integerIn(..., PLAYER_ID, MAX_UINT32)`, length cap `MAX_STATION_PENDING`; empty `pending` reads as absent (`:1590-1592`, `:1659`, `:1735`). Widen-only, pristine-omit inside v5; add rejection rows to `tests/sim/world/snapshot-codec.test.ts`.
- Hash line: `serializeStation` tagged segment `;pend:` `kind.role.id` joined by `/` (`serialize.ts:346-360`); keep "no value holds a `;`".
- Release: `releasePending(world, port, player, facts, tick)` (`station-launch.ts:217-240`) pops `pending[0]`, honours `launchBlockedUntil`, builds via `buildStationLaunchShip(entry, facts.records, facts.systemIndex, drawsOf(world, tick, SHIP_SALT, pending.length), tick, group)` then `launchFromStation` (`departure.ts:1161-1173`, refuses non-priority AI). Traffic goes to the back without raising `station.launched`; the patrol raises it (Pitfall 6).

### `tests/sim/world/population/repop.oracle.test.ts` (new)

**Analog:** `tests/sim/world/population/plan.oracle.test.ts:1-60`. Header: "A mismatch is fixed in the port, never in a fixture." Imports `fast-check`, loads fixtures through `tests/helpers/population-fixtures.ts` (`loadPopulationFixtures`, `factsFromFixture`, `recordedDraws`), feeds recorded draws through the same draws interface.

### `tests/sim/world/population/repop-cadence.test.ts` (new)

**Analog:** `tests/sim/world/population/cadence.test.ts:1-50`. Frame runner with `clampFrameDelta`, `MAX_STEPS_PER_FRAME`, `DT`, deltas 1/30, 1/60, 1/144; world made as the lifecycle does (`createWorld(worldSeedFor(marketSeedForSystem(id), epoch))` then `populateSystemWorld`); log indexed by tick; non-vacuity cases (a killed ship changes the hash). Step long enough to cross several 2,400-tick repopulation ticks and assert `rolls > 0`.

### `tests/sim/ai/scenarios/milestone.scenario.test.ts` (new)

**Analog:** `tests/sim/ai/scenarios/law-patrol.scenario.test.ts:1-40`: Node twin from `tests/helpers/ai-world.ts`, stepped via `stepSim` with the driver's options; expected outcomes cite Oolite lines, not a run of the port; "No world hash is pinned (D-19)". Anarchy system Riedquat `g0-s46` already used there. Statistical attack check style: `fight-twin.scenario.test.ts`.

### `tests/e2e/milestone-journey.spec.ts` (new)

**Analog:** `tests/e2e/law-journey.spec.ts:1-50`: URL constant `"/?test=1&traffic=1&ai=1&clock=manual"` (add `&repop=1`), helpers `getProbe`, `press`, `waitForReady`, `FIRST_LAUNCH_WAIT_MS` from `./helpers/probe.js`, `dockedSaveAt` / `writeRaw`; evidence is DOM text and the probe, never pixels. Timeouts follow the 60 % rule (todo `2026-11-16-ci-e2e-timeout-margins.md`). Load the `playwright-best-practices` skill.

### `src/app/session/save-controller.ts` (security 3)

Existing tainted gating at `:258` (doc), `:285` and `:328` (`ctx.save.saveSkipReason = "tainted"`); `writeManualSave` at `:346` lacks the same check. Reproduce first with a failing test, then add the identical guard. verify-full gate (persistence).

## Shared Patterns

### File header
Every file: `// SPDX-License-Identifier: GPL-2.0-or-later` / `// Copyright (c) 2026 Wegolite contributors`, then a docblock naming phase, plan, requirement and Oolite `file:line` (pin 7437f22).

### Frozen-before-run discipline
Thresholds files and measurement headers committed in a commit before any run (thresholds-collisions.ts:8-12; soak.measure.ts:11-28). Breach -> todo + model consensus, never a threshold edit.

### Guards are token tripwires with planted samples
`tests/guards/source-scan.ts` (`listSrcFiles`, `withoutComments`) + a planted-sample `it` per rule (station-patrol-tripwire.test.ts:31, :94; departure-path.test.ts:121).

### Sim purity and determinism
`src/sim/**` has no Three.js/DOM/`Math.random`/wall clock; all randomness via `forkSeed` (`rng.ts:200`). New hashed state is widen-only, pristine-omit in snapshot v5 (`snapshot.ts:871`, `:902-907` pattern for `isPristinePopulator`).

### Test style (principle-test-behavior-not-implementation)
`describe`/`it("should ...")`, Arrange/Act/Assert comments, expected values from Oolite rules or recorded fixtures, not from a run of the port.

### Rerun obligation
Any plan touching `src/sim/world/**`, `src/sim/npc/**` or `ships-npc.json` records the manual frozen 20-seed rerun (`npm run test:acceptance`) in its SUMMARY.

## No Analog Found

| File | Role | Data Flow | Reason |
|---|---|---|---|
| `_repositionForLaunch` port (planet launch, in `repopulate.ts` or a helper) | service | transform | No planet-launch placement exists; port from `oolite-populator.js:2416-2452` and RESEARCH § 3 / Code Examples (Oolite axes, convert Z once, Pitfall 4). |
| Oolite comparison Wegolite-side runner and report | tool | batch | Only `tools/oolite-reference/run-remote.sh` exists for running Oolite; the class/rate comparison has no precedent; follow RESEARCH § 8 and Pitfall 9. |

## Metadata

**Analog search scope:** `src/sim/world/**`, `src/sim/world/population/**`, `src/app/session/`, `tests/acceptance/`, `tests/measure/`, `tests/guards/`, `tests/oracles/population/`, `tests/sim/world/population/`, `tests/sim/ai/scenarios/`, `tests/e2e/`, `tools/ai-harness/`, `tools/oolite-reference/`, vitest configs.
**Files scanned:** ~40
**Pattern extraction date:** 2026-12-10

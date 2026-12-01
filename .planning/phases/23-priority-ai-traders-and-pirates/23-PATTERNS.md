# Phase 23: Priority AI, Traders and Pirates - Pattern Map

**Mapped:** 2026-12-01
**Files analyzed:** 27 (new and modified, from 23-CONTEXT.md and 23-RESEARCH.md "Recommended project structure" and "Wave 0 Gaps")
**Analogs found:** 25 / 27

All analog paths are git-tracked source (checked with `git ls-files`). Line numbers are at HEAD 5dd1d1c1.

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `tools/ai-harness/ai-host.ts` (new) | tool / stub host | event-driven (vm) | `tools/ai-harness/host.ts` | exact |
| `tools/ai-harness/ai-record.ts` (new) | tool / recorder CLI | file-I/O, batch | `tools/ai-harness/populator-record.ts` | exact |
| `tools/ai-harness/ai-record.test.ts` (new) | test (skipped w/o OOLITE_SRC) | file-I/O | `tools/ai-harness/populator-record.test.ts` | exact |
| `tools/ai-harness/load.ts` (modify: many ships, 7 files) | tool / loader | vm | itself | exact |
| `tests/oracles/ai/schema.ts` (new) | oracle schema (zod) | transform | `tests/oracles/population/schema.ts` | exact |
| `tests/oracles/ai/codec.ts` (new, optional) | oracle codec | transform | `tests/oracles/population/codec.ts` | exact |
| `tests/oracles/ai/ai.self.test.ts` (new) | test (fixture self-check) | file-I/O | `tests/oracles/population/population.self.test.ts` | exact |
| `tests/oracles/ai/fixtures/**`, `manifest.json` (new) | data | — | `tests/oracles/population/fixtures/` | exact |
| `src/sim/ai/priority/engine.ts` (new) | sim AI module | event-driven (think/onEvent) | `src/sim/ai/pilots/flight-script.ts` | role-match |
| `src/sim/ai/priority/state.ts` (new) | sim params packing | transform | `src/sim/ai/priority.ts` (`PRIORITY_PARAM_KEYS`/`SOURCES`) | exact |
| `src/sim/ai/priority/{conditions,configurations,behaviours,responses,templates,trees,comms}.ts` (new) | sim AI data + functions | request-response over `WorldView`/`ShipControl` | `src/sim/ai/pilots/flight-script.ts` | role-match |
| `src/sim/ai/priority.ts` (modify: re-export engine module, redesign keys) | sim AI entry | — | itself | exact |
| `src/sim/ai/registry.ts` (no shape change) | registry | — | itself | exact |
| `src/sim/world/control.ts` (modify: `writeShared`, `appointGroupLeader`, dock/exit seams) | seam interface | request-response | itself (`fire` member, lines 24-57) | exact |
| `src/sim/world/view.ts` / `view-impl.ts` (modify: narrow facts; `groupLeader` -> `NO_ENTITY` for dead) | seam read side | request-response | itself | exact |
| `src/sim/world/departure.ts` (new, D3 seam) | sim world service | event-driven (removal/placement) | `src/sim/world/retire.ts` + `src/sim/dock/corridor.ts` | role-match |
| `src/sim/world/retire.ts` (modify: D-13 holder rule) | sim world | event-driven | itself | exact |
| `src/sim/world/kill.ts` (modify: `notifyKill` D-13, E-150 blast context) | sim world | event-driven | itself (lines 120-130) | exact |
| `src/sim/npc/behaviours/land.ts`, `running-defense.ts`, `close-with.ts` (new) | native behaviour | per-tick steering | `src/sim/npc/behaviours/flee.ts`, `idle.ts` | exact |
| `src/sim/npc/dispatch.ts` (modify: `BEHAVIOUR_ROUTES`) | routing table | — | itself (lines 127-152) | exact |
| `src/sim/npc/track.ts`, `behaviours/fly-to-destination.ts` (modify: roll match, docking pause) | native steering | per-tick | themselves | exact |
| `src/render/hud/messages.ts`, `format.ts` (modify: word wrap, retire 60-char clamp) | UI render | request-response | themselves | exact |
| `src/app/session/event-router.ts` (modify: comms key -> text) | app router | event-driven | itself | exact |
| `tests/guards/source-scan.ts` (modify: TS token walk, WR-03) | guard util | transform | itself | exact |
| `tests/guards/on-event-handlers.test.ts` (modify: MAX 1 -> 2) | guard | — | itself | exact |
| `tests/guards/departure-path.test.ts` (modify allow-list), delete `npc-docking-corridor-tripwire.test.ts`, `fire-decision-source.test.ts`, `aft-weapon-tripwire.test.ts`; extend `npc-missiles-tripwire.test.ts` | guards | — | themselves | exact |
| `tests/guards/ai-reachability.test.ts` (new) | guard | file-I/O (manifest) | `tests/guards/on-event-handlers.test.ts` + `npc-docking-corridor-tripwire.test.ts` | role-match |
| `tests/sim/world/departure.test.ts` (new) | test (scenario + fast-check) | — | `tests/sim/world/retire.test.ts` | exact |
| `tests/sim/ai/priority/*.test.ts` (new: replay vs fixtures) | test | — | `tests/sim/ai/priority-params.test.ts`, `flight-script.test.ts` | role-match |
| `vitest.measure.config.ts` + `tests/measure/*.measure.ts` (new) | config + measurement | batch | `vitest.acceptance.config.ts` + `tests/acceptance/npc-flight.acceptance.ts` | exact |

## Pattern Assignments

### `tools/ai-harness/ai-record.ts` (recorder CLI)

**Analog:** `tools/ai-harness/populator-record.ts` (1419 lines; read by range).

**Pin check** (lines 99-113, 447-459): copy as `AiPinError` with one SHA-256 per file (library + six role AIs), constants in `tests/oracles/ai/schema.ts`:
```typescript
function loadPopulator(oolitesrc: string, systemId: string, seed: number): PopulatorBoot {
  const script = readFileSync(join(oolitesrc, POPULATOR_FILE));
  const digest = createHash("sha256").update(script).digest("hex");
  if (digest !== POPULATOR_SCRIPT_SHA256) {
    throw new PopulatorPinError(POPULATOR_SCRIPT_SHA256, digest);
  }
```
**Output discipline:** `fixtureText` (line 739, sorted keys + prettier, fixtures dir in `.prettierignore`), `writeFixture` (756), `writeAll` (1354), CLI entry reading `process.env.OOLITE_SRC` and throwing `"OOLITE_SRC must name a tree built from Oolite 7437f22"` (1380-1382). Header comment lines 12-27 document the mount command; copy it.

### `tools/ai-harness/ai-host.ts` (multi-ship stub host)

**Analog:** `tools/ai-harness/host.ts` (576 lines) and `tools/ai-harness/load.ts`.
- Scripted draw (host.ts 327-335): extend to per-ship sequences plus `site` from `new Error().stack`:
```typescript
  let drawn = 0;
  const draw = (): number => {
    const value = draws[drawn];
    if (value === undefined) throw new Error(`scripted draws exhausted after ${String(drawn)} draws`);
    trace.push({ kind: "draw", index: drawn, value });
    drawn += 1;
```
- Trace union (host.ts ~58) `{ kind: "draw"; index; value }`: add the RESEARCH trace kinds (`wake`, `walk`, `param`, `intership`, `handlers`, `call`, `set`, `event`, `comms`).
- Recording `ship` Proxy and `track(...)` system stub (host.ts 355-390); wake loop at `FRAME_SECONDS = 0.0625` (line 33) must be replaced by `tick / 120` with strict `>`.
- Every entry into Oolite code via `runInContext` with `ENTRY_TIMEOUT_MS` (load.ts 30-35, 80, 97); `RANDOM_INSTALLER` routes `Math.random` to `__harnessDraw`. load.ts header (1-17) states the trust model; update it now that a digest is checked.

### `tools/ai-harness/ai-record.test.ts`

**Analog:** `tools/ai-harness/populator-record.test.ts` lines 1-60: header explains skip-without-tree; `const OOLITE_SRC = process.env.OOLITE_SRC ?? ""; const NEEDS_TREE = OOLITE_SRC === "";`; fixture dir via `fileURLToPath(new URL("../../tests/oracles/.../fixtures/", import.meta.url))`; byte-for-byte rerun into `mkdtempSync(tmpdir())`; pin refusal case.

### `tests/oracles/ai/schema.ts`, `codec.ts`, `ai.self.test.ts`

**Analog:** `tests/oracles/population/schema.ts` (lines 1-70), `codec.ts` (1-30), `population.self.test.ts` (1-60).
- Schema imports `zod` only (`tests/guards/oracle-independence.test.ts` enforces). Pin constants pattern:
```typescript
export const POPULATION_OOLITE_PIN = "7437f22";
export const POPULATION_SCRIPT_SHA256 = "96a734a6...";
export const POPULATION_SCRIPT_FILE = "Resources/Scripts/oolite-populator.js";
```
- Closed draw-site list (`POPULATION_DRAW_TAGS`) -> AI version is the 25 reachable `file:line:col` sites; `cut: true` convention for recorded-but-unported paths maps to the manifest's `ported | cut | unreached` status.
- Self-test: parse every fixture strictly, check pin, internal invariants; reads neither Wegolite code nor the Oolite tree. Add: `inventory.missing` empty, every reachable draw site covered or listed.
- Codec only if fixture size demands it (population needed 16x compaction); exact encode/decode inverse checked by the recorder.

### `src/sim/ai/priority/engine.ts` and siblings (AI zone, depth 2)

**Analog:** `src/sim/ai/pilots/flight-script.ts` (the one module with `think` + `onEvent`), lines 277-304:
```typescript
function think(ctx: AiContext): void {
  const { view, ai } = ctx;
  ai.nextThinkTick = view.tick + THINK_INTERVAL_TICKS;
  ...
}
function onEvent(ctx: AiContext, event: AiEvent): void {
  switch (event.name) { case "shipTargetLost": ...; default: break; }
}
export const FLIGHT_SCRIPT: AiModule = Object.freeze({ think, onEvent });
```
- Contract (`src/sim/ai/types.ts` 117-142): `AiContext { self, view, ctl, ai, random }`, `AiEvent { to, name, a?, b?, n? }`, `AiModule { think, onEvent? }`. Draws only from `ctx.random` (ai stream).
- Time: `src/sim/ai/time.ts` `ticks(seconds)` (min 1, round) and `TICKS_PER_SECOND = 120`; the strict-greater wake conversion lives in one helper next to it (RESEARCH Code Example 2), not via `ticks()`'s rounding.
- Zone rule: imports only `world/view`, `world/control`, `world/ids`, sim math (`tests/guards/ai-zone.test.ts`).
- Registration: `src/sim/ai/registry.ts` keeps `priority: Object.freeze(priorityAi)`; `priority.ts` re-exports the engine module.

### `src/sim/ai/priority/state.ts` (packed params)

**Analog:** `src/sim/ai/priority.ts` lines 52-236: `PRIORITY_PARAM_KEYS` frozen array + `PRIORITY_PARAM_SOURCES` table `{ shape: "id"|"number"|"flag"|"numbers"|"strings", oolite: "<name> (:line)" }`, pinned by `tests/sim/ai/priority-params.test.ts` (cap 28 keys; `MAX_AI_PARAMS_KEYS` 32, `MAX_SNAPSHOT_PARAM_LENGTH` 64 in `src/sim/world/limits.ts:32-35`). Add `scan`, `pc`, `lc`, `refs` keys per RESEARCH C3 table; fix the stale header claim (priority.ts 34-36) that scan results are per-think memos. -1 = unset slot convention (header line 27).

### `src/sim/world/departure.ts` (D3 seam) and `retire.ts`

**Analog:** `src/sim/world/retire.ts` (62 lines, full file read):
```typescript
export function retireShip(world: World, id: EntityId, reason: RetireReason): boolean {
  void reason;
  const entity = world.store.get(id);
  if (entity === undefined || entity.dead || entity.kind !== "ship") return false;
  if (!world.store.kill(id)) return false;
  for (const holder of world.store.live) {
    if (holder.dead || holder.kind !== "ship" || holder.id === id) continue;
    if (holder.nav.targetId !== id) continue;
    postAiEvent(world, { to: holder.id, name: "shipTargetLost" });
  }
  return true;
}
```
- Totality doc style ("a missing, dead, static... id changes nothing and returns false; never throws") — copy for every departure function.
- D-13: drop the holder loop here and in `kill.ts` `notifyKill` (lines 120-130); keep `shipKilledOther`; post `shipTargetDestroyed` only when `killer.nav.targetId === victim`.
- Geometry: `src/sim/dock/corridor.ts` (`classifyCorridor`, `CAPTURE_MAX_WEIGHT = 0.9`, `CAPTURE_MIN_WEIGHT = 0.1` lines 56-57, `DockSnapshot` 92, `ShipExtents` 71); mass-lock: `src/sim/hyperspace/countdown.ts` `WITCH_BLOCK_K` (49), `witchspaceBlockedAt` (100).
- Caller allow-list: `tests/guards/departure-path.test.ts` (header 1-24) must list `departure.ts` as a `retireShip(` caller in the same commit.

### `src/sim/world/control.ts` (new seam members)

**Analog:** itself, the `fire` member doc (lines 34-56): actor-only, ignored otherwise, literal unions instead of imports to satisfy `ai-zone`. New `writeShared`/`appointGroupLeader`/`dockingInstructions`/`exitSystem` follow the same doc pattern and are pinned in `tests/sim/world/control.test.ts`.

### `src/sim/npc/behaviours/{land,running-defense,close-with}.ts`

**Analog:** `src/sim/npc/behaviours/flee.ts` (85 lines) and `idle.ts` (49 lines).
- Header: Oolite method + `ShipEntity.m:<lines>` + plan id + explicit "Scope cuts" list (flee.ts 4-26).
- Signature `export function behaviourX(entity: Entity, ctx: SteerContext): void`; imports from `../../world/entity.js`, `../dispatch.js`, `../target.js`, `../track.js`, `../constants.js`.
- GLfloat writes via `Math.fround` (flee.ts 52-68); lost target -> `noteLostTargetAndGoIdle(entity, ctx)`.
- Flee's "no afterburner: canBurn is false" cut (flee.ts 8-9) is what CBT-20 reverses; update that header.
- Register in `BEHAVIOUR_ROUTES` (`src/sim/npc/dispatch.ts` 127-152): `["LAND_ON_PLANET", behaviourLandOnPlanet]`, `["RUNNING_DEFENSE", ...]`, `["CLOSE_WITH_TARGET", ...]`.

### `src/render/hud/messages.ts` / `format.ts`

**Analog:** themselves. `MessageQueue.enqueue(text, seconds)` (messages.ts 58-66), `MESSAGE_ROWS = 10` (111), `MESSAGE_DURATION_SECONDS = 4` (121; comms pass 4.5), `MAX_MESSAGE_CHARS = 60` + `clampMessage` (format.ts 60-68) retired with the `hud-message-length` guard in the wrap commit.

### `tests/guards/source-scan.ts` (WR-03)

**Analog:** itself (139 lines). Keep exports `withoutComments`, `lineOf`, `readdirIfPresent`, `listFilesUnder`, `listSrcFiles` with identical signatures; reimplement `withoutComments` (lines 23-58) with `ts.createSourceFile` token walk; header (9-11) names the regex-literal limit to remove. `tests/guards/source-scan.test.ts` exists for the new regex-literal case.

### `tests/guards/ai-reachability.test.ts` and guard edits

**Analog:** `tests/guards/on-event-handlers.test.ts` (95 lines): pure function returning a violation message or `null`, a vacuity-floor test, a real-tree test, and a synthetic failing input that asserts the message names the todo. Constant to raise: `const MAX_ON_EVENT_HANDLERS = 1;` (line 29) -> 2 in the D-13 commit; update `ON_EVENT_RULE`/todo path once the todo moves to completed.
Source-token tripwire style: `tests/guards/npc-docking-corridor-tripwire.test.ts` (tokens on `withoutComments` text, synthetic inputs) — deleted in the NPC corridor side-effects commit.

### `tests/sim/world/departure.test.ts`

**Analog:** `tests/sim/world/retire.test.ts` (lines 1-60): `fast-check` + vitest, `createWorld`/`spawnEntity`/`commitWorld`, `createTestPilotAi`, ids from `world/ids.js` (`MAIN_STATION_ID`, `NO_ENTITY`, `PLAYER_ID`), a `spawn(world, kind)` helper throwing on refusal, `REASONS` table.

### `vitest.measure.config.ts` + `tests/measure/*.measure.ts`

**Analog:** `vitest.acceptance.config.ts` (26 lines): standalone `defineConfig`, `define: { __WEGOLITE_TRAFFIC_DEFAULT__: "true" }`, `name`, `environment: "node"`, `include: ["tests/measure/**/*.measure.ts"]`, no coverage; not a `*.test.ts` so `verify` never picks it up. Runner file shape: `tests/acceptance/npc-flight.acceptance.ts` (register-only file, logic in helper module). `performance.now()` allowed only here (`tests/guards/sim-determinism-bans.test.ts`).

## Shared Patterns

### File header
**Source:** every file read. `// SPDX-License-Identifier: GPL-2.0-or-later` + `// Copyright (c) 2026 Wegolite contributors`, then a doc block citing Oolite file:line at pin 7437f22, plan id, and explicit scope cuts.

### Totality and freezing
Sim functions never throw on domain input and return false/no-op for missing/dead ids (`retire.ts`); tables are `Object.freeze`d (`registry.ts`, `priority.ts`); each new sim function gets a fast-check property.

### AI events
Queued through `postAiEvent(world, { to, name, a? })` (`src/sim/world/world.ts`), names from `AI_EVENT_NAMES` (`types.ts` 59-114); never delivered inline from world code.

### Oracle independence
Oracle trees (`tests/oracles/**`) import zod and relative files only; recorder lives in `tools/ai-harness/` (dev-only, `check:dist` / `dist-check.ts`).

### Guards as tripwires
Comment-stripped source scans via `tests/guards/source-scan.ts`; each guard has a synthetic failing input and names its todo path in the message.

## No Analog Found

| File | Role | Data Flow | Reason |
|------|------|-----------|--------|
| `src/sim/ai/priority/trees.ts` | frozen priority-list data | — | No data-driven decision tree exists yet; use RESEARCH "Pattern 1: trees as frozen data, functions by id" and Code Example 3 |
| `src/sim/ai/priority/comms.ts` | throttle gate | — | No comms in sim yet; follow `oolite-priorityai.js:339-403` and RESEARCH "Comms (D-09)" |

## Metadata

**Analog search scope:** `src/sim/ai`, `src/sim/npc`, `src/sim/world`, `src/sim/dock`, `src/sim/hyperspace`, `src/render/hud`, `tools/ai-harness`, `tests/oracles`, `tests/guards`, `tests/sim`, `tests/acceptance`, root vitest configs
**Files scanned:** ~40
**Pattern extraction date:** 2026-12-01

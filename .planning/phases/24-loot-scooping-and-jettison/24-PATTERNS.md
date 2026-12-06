# Phase 24: Loot, Scooping and Jettison - Pattern Map

**Mapped:** 2026-12-06
**Files analyzed:** 30 (new and modified)
**Analogs found:** 28 / 30

All analog paths are git-tracked. Line numbers were read on 2026-12-06 at commit 98a2d151.

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `src/persistence/save.ts` (v6) | model/validator | CRUD (file-I/O) | itself (v5 schema, `validateSaveSemantics` 579-615) | exact (extend) |
| `src/persistence/autosave.ts` | model/validator | CRUD | itself | exact (extend) |
| `src/sim/economy/cargo.ts` (+`loadCargoPods`, `unloadCargoPods`, `manifestWithPods`) | utility (pure) | transform | `holdPods` (cargo.ts:103-162) | exact |
| `src/sim/player/hold.ts` (NEW) | service (sim) | transform | `src/sim/economy/cargo.ts` `holdPods` + `src/sim/combat/internal-damage.ts` | role-match |
| `src/sim/combat/state.ts` (+`hold`, `cargoDumpTicks`) | model (hashed) | transform | `serializeCombat` std/flee/last segments (state.ts:346-384) | exact |
| `src/sim/combat/jettison.ts` (NEW) | service (sim) | event-driven | `src/sim/combat/internal-damage.ts` (stateless per-tick fork, 136-146) | role-match |
| `src/sim/combat/scoop.ts` (NEW) | service (sim) | event-driven | `src/sim/combat/collide.ts` `runContactCalls` callback (332, 924-945) | role-match |
| `src/sim/combat/collide.ts` / `response.ts` (scoop branch) | service | event-driven | itself, callback at collide.ts:924 | exact |
| `src/sim/world/step.ts` `stepDebris` (tractor step) | service | batch per tick | itself (step.ts:337-357) | exact |
| `src/sim/npc/behaviours/collect.ts` (NEW) | behaviour | request-response (steer) | `src/sim/npc/behaviours/intercept.ts` | exact |
| `src/sim/world/hold.ts` (NEW, NPC hold deltas) | model | transform | `drawPodContents` (`src/sim/world/debris.ts:779`) | role-match |
| `src/sim/npc/stats.ts` (`hasScoop` fuzzy roll) | model | transform | `internalDamageSeed` fork pattern; `RNG_PURPOSE_CODES.scoop` (rng.ts:126-138) | partial |
| `src/sim/world/view-impl.ts` (`equipment()` scoop, pod commodity) | view | request-response | itself (950-970) | exact |
| `src/sim/ai/priority/conditions-pirate.ts`, `behaviours.ts`, `responses.ts` | AI | event-driven | `standardCargoDumpedNearby` (responses.ts:648) | exact |
| broadcast `cargoDumpedNearby` (in jettison.ts or `src/sim/world/comms.ts`) | service | pub-sub | `broadcastComms` (comms.ts:135-170) | exact |
| `src/sim/world/ship-field.ts` (debris block) | service | request-response | `blocks`/`blockingShip` (ship-field.ts:122-175) | exact |
| `src/sim/world/contacts.ts` + `src/render/hud/draw.ts` (pods on scanner) | view/render | transform | `npcContacts` (contacts.ts:55-68) | exact |
| `src/sim/world/limits.ts` (`MAX_POD_AMOUNT`) | config | — | itself (229-234) | exact |
| `src/sim/rng.ts` (purpose `eject: 12`) | config | — | itself (126-138) | exact |
| `src/sim/sim.ts` (fleeing `cargoDumpedSinceShot`) | service | transform | itself (line 240) | exact |
| `src/sim/player/outfitting.ts` (Fuel Scoops) | config | CRUD | itself (81-125) | exact |
| `src/input/actions.ts` (`jettison`, `rotateCargo`, `flightStatus`) | config | event-driven | `dockingComputer` entries (23, 113, 190, 267, 324-326, 393) | exact |
| `src/input/keyboard.ts` (held shift-required) | controller | event-driven | itself (215-255) | exact (modify) |
| `src/app/session/jettison-guard.ts` (NEW, D-04) | controller (app) | event-driven | none in app; state-machine style of `src/app/launch-sequence.ts` | partial |
| `src/app/session/event-router.ts` (launch load / dock merge / messages) | controller | event-driven | `launched` (231) and `docked` (269-313) cases | exact |
| `src/app/session/frame-loop.ts` (F5 overlay branch) | controller | streaming (frame) | chart-open branch (163-193) | exact |
| `src/ui/status-panel.ts` (NEW, shared F5) | component | transform | `renderStatus` in `src/ui/station.ts:361-385` | exact (move) |
| `src/ui/flight-status.ts` (NEW overlay host) | component | event-driven | `src/ui/chart.ts` (`#chart` shell) | role-match |
| `index.html` (template `status-panel`, `#flight-status`) | config/markup | — | `[data-station-panel="status"]` block 2057-2080, CSS 257 | exact (move) |
| tests (see Test Patterns) | test | — | see below | exact |

## Pattern Assignments

### `src/sim/combat/state.ts` (hashed pod list, pristine-omit)
**Analog:** `src/sim/combat/state.ts:346-384`. Add `|hold:` and `|dump:` exactly like `std:`/`flee:`:
```typescript
  const { legalStatus, kills } = state.standing;
  if (legalStatus !== 0 || kills !== 0) {
    parts.push(`std:${canon(legalStatus, 0)},${canon(kills, 0)}`);
  }
  if (state.fleeing !== PLAYER_FLEEING_NONE) {
    parts.push(`flee:${canon(state.fleeing, 0)}`);
  }
```
Document the new parts in the JSDoc above `serializeCombat` (350-357), and extend `sanitizeCombat` (same file) for the new fields. Keep the `last:` part last or update the doc text.

### `src/sim/economy/cargo.ts` (`loadCargoPods` / `unloadCargoPods`)
**Analog:** `holdPods` (cargo.ts:103-162). Already the Oolite `loadCargoPodsForType` loop; generalise it to return `{ safe, pods }`:
```typescript
    const rule = podRule(unit);
    if (rule === undefined) {
      for (let i = 0; i < quantity; i += 1) pods.push({ commodity, amount: 1 });
      return;
    }
    let rest = quantity <= rule.safe ? 0 : quantity - rule.safe;
    while (rest > 0) {
      const amount = Math.min(rest, rule.podSize);
      pods.push({ commodity, amount });
      rest -= amount;
    }
```
Note: tons pods carry amount 1 here (resolves assumption A5 for launched pods; still check `drawPodContents` for scooped ton pods). Reuse `HoldPod` (cargo.ts:99-102), `capacityPodsFor` (187), `holdPodsUsed` (92). Keep pure, Oolite line cites in JSDoc.

### `src/sim/combat/jettison.ts` (NEW)
**Analog for RNG:** `src/sim/combat/internal-damage.ts:136-146`:
```typescript
export function internalDamageSeed(worldSeed: number, tick: number): number {
  return mix32(forkSeed(worldSeed, PLAYER_ID, "damage"), tick >>> 0);
}
```
Copy as `ejectSeed(worldSeed, shipId, tick)` with purpose `"eject"`; add `eject: 12` to `RNG_PURPOSE_CODES` (`src/sim/rng.ts:126-138`, append-only, "do not change an existing code"). Pacing in integer ticks (`tick - cargoDumpTicks > 60`). Broadcast via the `broadcastComms` pattern below.

### Broadcast `cargoDumpedNearby`
**Analog:** `src/sim/world/comms.ts:135-157`:
```typescript
  for (const id of view.scanner(sender)) {
    if (id === view.playerId) continue;
    const recipient = world.store.get(id);
    if (recipient === undefined || recipient.ai === null) continue;
    postAiEvent(world, { to: id, name: "commsMessageReceived", a: sender });
  }
```
Use `view.scanner(dumper, true)` (ignore unpowered) and event `cargoDumpedNearby` with `a: podId`, `b`/sender as the dumper. Verify `scanner(PLAYER_ID, ...)` works (A2). Consumer exists: `standardCargoDumpedNearby` (`src/sim/ai/priority/responses.ts:648`, registered 995).

### `src/sim/combat/scoop.ts` + collision hook
**Analog:** `runContactCalls` (`src/sim/combat/collide.ts:332-336`) signature:
```typescript
export function runContactCalls(
  count: number,
  contacts: readonly RankedContact[],
  call: (self: number, other: number, part: ContactPart) => boolean,
): void
```
Callback body starts at collide.ts:924:
```typescript
  runContactCalls(ranked.length, contacts, (self, other, part) => {
    const cs = ranked[self];
    const co = ranked[other];
    if (cs === undefined || co === undefined) return false;
    if (cs.entity?.dead === true || co.entity?.dead === true) return false;
```
Insert `canScoop(cs, co)` / `canScoop(co, cs)` right after the dead check, call `getTractoredBy` and `return false` (Oolite `return NO`). A1 confirmed: the callback returns boolean per pair. Remove the "No scoop branch (PD-05)" comment in `response.ts:17`.

### `src/sim/world/step.ts` `stepDebris` (tractor)
**Analog:** step.ts:337-357:
```typescript
  for (let i = 0; i < n; i += 1) {
    const entity = live[i];
    if (entity === undefined || entity.dead) continue;
    if (entity.kind !== "cargo" && entity.kind !== "wreckage") continue;
    driftEntity(entity, dt);
```
Run the tractor spring before `driftEntity` when `entity.nav.behaviour === "TRACTORED"`; ascending id order already fixed. Exclude tractored pods from `gatherColliders` and laser targets.

### `src/sim/npc/behaviours/collect.ts` (NEW)
**Analog:** `src/sim/npc/behaviours/intercept.ts` (whole file; header 1-20, body 27-40):
```typescript
import type { Entity } from "../../world/entity.js";
import { avoidCollision, hasProximityAlertIgnoringTarget } from "../avoid.js";
import type { SteerContext } from "../dispatch.js";
import { rangeToPrimaryTarget } from "../target.js";
import { trackPrimaryTarget } from "../track.js";

export function behaviourInterceptTarget(entity: Entity, ctx: SteerContext): void {
  ...
  if (hasProximityAlertIgnoringTarget(entity, ctx, true)) {
    avoidCollision(entity, ctx); // 3881-3882
```
Use `trackDestination`, `noteFrustration` (`src/sim/npc/track.ts:125, 105`), `noteLostTargetAndGoIdle` (`src/sim/npc/target.ts:185`). Update the intercept.ts header line "BEHAVIOUR_COLLECT_TARGET ... is AI-12". Register in the dispatch table beside intercept.

### NPC scoop / hold (`src/sim/npc/stats.ts`, `src/sim/world/view-impl.ts`, `src/sim/world/hold.ts`)
- Replace `hasScoop: record.hasScoop === true || record.hasScoop === 1` (stats.ts:278) with a per-entity roll on the `scoop` purpose (code 7) forked by entity id (same pattern as `internalDamageSeed`). stats.ts is per-kind and frozen, so the roll belongs per entity (e.g. in view-impl or the hold module), not in the kind table.
- `view-impl.ts:957-960` currently: `case "EQ_FUEL_SCOOPS": case "EQ_CARGO_SCOOPS": return shipKindOf(entity)?.hasScoop ?? false;` — switch to the per-entity answer and damaged state.
- NPC hold reuses `drawPodContents` (`src/sim/world/debris.ts:779`) on the `hold` fork; release (`releaseDebris`, debris.ts:1288) reads the current hold by capsule index.

### Salvage / pirate (`src/sim/ai/priority/conditions-pirate.ts`)
Replace `const SALVAGE_POD_COMMODITY: string | null = null;` (line 77) and its uses (498, 538) with the pod commodity from the view. Retire `tests/guards/salvage-predicates-tripwire.test.ts` in the same commit with positive tests.

### `src/sim/sim.ts` fleeing
Line 240 `cargoDumpedSinceShot: false,` → `combat.cargoDumpTicks !== null && combat.cargoDumpTicks > combat.lastShotTicks`. Delete `tests/guards/player-flee-cargo-tripwire.test.ts` and move the todo (guard header lines 1-30 name both).

### `src/sim/world/ship-field.ts` (D-06/D-06a)
**Analog:** `blocks` (ship-field.ts:150-167):
```typescript
        const mass = massOf(masses, ship.specKey);
        if (mass === undefined) continue;
        ...
        if (isWitchspaceBlocked(dx * dx + dy * dy + dz * dz, mass, scannerRange)) {
          return true;
        }
```
Debris already lives in `world.store.live`; the change is that the app-supplied `masses` gains debris masses (`debrisMassOf`, debris.ts:923) for pods, plates and wrecks, and `blockingShip` names them. `massLocked` stays unchanged (`NON_LOCKING_SCAN_CLASSES`). Update header 41-46.

### `src/sim/world/contacts.ts` (pods on scanner)
Follow `npcContacts` (contacts.ts:55-68) push shape `{ position, radius, specKey, kind }`; add a `"cargo"` kind and a colour constant beside `HUD_SCANNER_NEUTRAL_COLOR` (`src/render/hud/draw.ts:66-90`). Rewrite the D16-26 comment (contacts.ts:72-76).

### `src/sim/world/limits.ts`
`export const MAX_POD_AMOUNT = 255;` (234) → `GRAMS_PER_POD` (1,000,000) with doc update; widen-only.

### `src/sim/player/outfitting.ts`
Add `"EQ_FUEL_SCOOPS"` to `VISIBLE_EQUIPMENT_KEYS` (81-92, display order per D-11), `SINGLE_INSTANCE_KEYS` (100-106) and `DAMAGEABLE_EQUIPMENT_KEYS` (118-123). Update the "five keys" comment (98) and check `tests/guards/damageable-equipment.test.ts` and `damaged-equipment-in-use.test.ts`, which pin these lists.

### `src/input/actions.ts` + `src/input/keyboard.ts`
Add `jettison` / `rotateCargo` following every `dockingComputer` site: union (23), list (113), default binding `Object.freeze(["KeyD"])` (190), label (267), `SHIFT_REQUIRED_ACTIONS` (324-326), `contexts("flight")` (393). Add `flightStatus` (F5, Digit5) the same way without Shift.
keyboard.ts:221 `if (repeat) return true;` and 247 `if (!useShift) held.add(code);` — add held tracking for shift-required holdable actions, released on keyup of Shift or the key and on blur.

### `src/app/session/event-router.ts`
`launched` case (231): after `launchSequence.reset()`, run `loadCargoPods` → safe to profile, pods to `combat.hold`, `cargoDumpTicks = null`. `docked` case (269-280): it already closes the chart first (`if (ctx.chart.chartOpen) closeChart();`); close the F5 overlay the same way, then `unloadCargoPods` before `renderStation()`/`autosave()`. `cargoDestroyed` (887-912) keeps the message only. New event kinds (`cargoScooped`, `cargoJettisoned`, `holdFull`, `cargoEjectLocked`, `readyToEject`) → `messages.clearPrevious()` + `messages.enqueue(text, seconds)`.

### `src/app/session/frame-loop.ts` (F5 in flight)
**Analog:** chart-open branch 172-193:
```typescript
    if (ctx.chart.chartOpen) {
      currentInput.drainCommands();
      currentInput.drainStationActions();
      pending.length = 0;
      ctx.core.currentFrame = { pitch: 0, roll: 0, speed: 0, precision: false };
      if (currentState.mode === "inFlight" && !ctx.runtime.paused && !ctx.runtime.testFlags.manualClock) {
        simDriver.advanceBehind(delta);
      }
      redrawGate.request();
      updateProbe();
      return;
    }
```
Copy for the status overlay (or generalise to "an opaque flight overlay is open"); update the file header list (18-40).

### `src/app/session/jettison-guard.ts` (NEW, D-04)
No direct analog. Write as a pure state machine (inputs: press edge, `cargoJettisoned` event tick, torus predicate, hold empty; output: forward/arm/prompt), unit-tested in Node. Measure windows in sim ticks. Place beside `chart-controller.ts` style controllers in `src/app/session/`.

### `src/ui/status-panel.ts` (NEW) and `src/ui/flight-status.ts` (NEW)
**Analog (move verbatim):** `renderStatus`, `src/ui/station.ts:361-385`:
```typescript
  function renderStatus(model: StatusModel): void {
    statusPage.textContent = model.pageText;
    statusFields.replaceChildren();
    for (const field of model.fields) appendField(statusFields, field);
    ...
    manifestEmpty.textContent = model.emptyText;
    statusPageOne.hidden = model.page !== 1;
    statusPageTwo.hidden = model.page !== 2;
  }
```
Scope every query to the component root; `textContent` only. Overlay host copies `src/ui/chart.ts` conventions (header 1-23: owns its overlay, sibling of `#docked`, uses `createStationFooter`, a typed `Error` subclass like `ChartError` 41-46 for bad markup). Model from `buildStatusModel` (`src/ui/station-model.ts:645`) with live condition and `manifestWithPods`.

### `src/persistence/save.ts` (v6)
`SAVE_VERSION = 5 as const` (70) → 6; schema `version: z.literal(SAVE_VERSION)` (289). In `validateSaveSemantics` (579-615) delete `hasBerthAlias`/`hasMissileAlias` and the `LEGACY_*` branches (598-605), constants 402/405, and the `profileFromSave` fold; add pod checks (empty when docked, `≤ capacityPodsFor` in flight, per-unit amount bounds, `COMMODITY_KEY_PATTERN`). The `mode` parameter may become unused — remove it rather than leave dead. Replace `tests/guards/legacy-equipment-alias.test.ts` (header 1-30 states the deletion rule).

## Shared Patterns

### Pristine-omit hashed state
**Source:** `src/sim/combat/state.ts:346-384`. Apply to player `hold`/`cargoDumpTicks` and every new NPC entity field (`holdScooped`, `holdDumped`, `dumpPending`, `nextDumpTick`, tractored marker): print only when non-default so existing goldens keep hashes.

### Stateless per-(entity, tick) RNG
**Source:** `src/sim/combat/internal-damage.ts:140-146`, `src/sim/rng.ts:120-138`. Apply to eject jitter (new `eject: 12`) and the `has_scoop` roll (`scoop: 7`).

### Oolite citation in JSDoc
Every ported function cites `File.m:lines` in its header (see intercept.ts 1-20, cargo.ts 103-125). Every divergence names its FIDELITY row.

### Tripwire retirement
**Source:** `tests/guards/player-flee-cargo-tripwire.test.ts`, `salvage-predicates-tripwire.test.ts`, `npc-cargo-after-spawn-tripwire.test.ts`, `legacy-equipment-alias.test.ts` (scan helpers in `tests/guards/source-scan.ts`: `lineOf`, `listSrcFiles`, `withoutComments`). Delete the guard and move the todo in the consuming commit, with positive tests; never loosen.

### New source-text guard
**Source:** `tests/guards/source-scan.ts` helpers, used by `player-flee-cargo-tripwire.test.ts` (imports at 27-30). Apply to `tests/guards/status-panel-single-source.test.ts`.

### Cadence (30/60/144 Hz) tests
**Source:** `tests/sim/combat/internal-damage-cadence.test.ts` (header 1-17, imports 19-43: `stepSim`, `DT`, `MAX_STEPS_PER_FRAME`, `clampFrameDelta`, `laveFixture`, `realHullTable`, `spawnTestShooter`). Also `tests/sim/world/debris-cadence.test.ts`. Apply to `tests/sim/world/scoop-cadence.test.ts` and jettison cadence.

### HUD messages
`messages.clearPrevious()` + `messages.enqueue(text, seconds)` (`src/render/hud/messages.ts`); durations scoop 4.5, hold-full 4.5, ejected 3.0, ready 3.0, hold-locked 3.0. `tests/guards/hud-message-length.test.ts` bounds text length.

## No Analog Found

| File | Role | Data Flow | Reason |
|---|---|---|---|
| `src/app/session/jettison-guard.ts` | app state machine | event-driven | No confirm-twice guard exists; write pure and Node-tested (RESEARCH Pattern 5) |
| `src/sim/world/hold.ts` (NPC deltas) | model | transform | First post-spawn NPC hold state; follow RESEARCH Pattern 6 sketch |

## Metadata

**Analog search scope:** `src/sim/{combat,economy,player,world,npc,ai}`, `src/input`, `src/app/session`, `src/ui`, `src/persistence`, `tests/guards`, `tests/sim/{combat,world}`
**Files scanned:** ~35
**Notes:** Assumption A1 (collision callback returns boolean per pair) confirmed at collide.ts:332-336. A5 confirmed for launch pods (tons → amount 1 in `holdPods`).

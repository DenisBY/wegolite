# Phase 31: Player Escape Pod - Pattern Map

**Mapped:** 2026-12-18
**Files analyzed:** 24 (new and modified)
**Analogs found:** 22 / 24

All excerpts below were read at HEAD (ffb8c315). Every path is tracked source. Line numbers are as of that HEAD.

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `src/sim/player/escape-pod.ts` (NEW: eject, ride step, rescue draws) | service (sim) | event-driven / transform | `src/sim/dock/computer.ts` (`dockWithComputer`), `src/sim/law/dock-check.ts` (`dockFineDraw`) | role-match |
| `src/sim/dock/enter.ts` (NEW shared `enterDocked`) or in `dock/step.ts` | utility (sim) | transform | `src/sim/dock/step.ts:205-228` (manual capture block) | exact (extraction) |
| `src/sim/dock/computer.ts`, `src/sim/dock/step.ts` | service (sim) | transform | themselves (call the helper) | exact |
| `src/sim/player/outfitting.ts` (`escapePodStatusFor`, `withoutEscapePod`, F3 list) | utility (sim) | transform | `heatInsulationFor` :186-200, `addScoopedFuel` :208-214 | exact |
| `src/sim/commands.ts`, `src/sim/events.ts` (`ejectEscapePod`, `escapePodLaunched`, `ejectRefused`) | model (types) | — | `DockDeniedReason` / `dockDenied` (`events.ts:34-35, 136`) | exact |
| `src/sim/flight/step.ts` (drain case, escapePod motion branch) | service (sim) | transform | its own `dockWithComputer` drain case and drift step 4a (:397-400) | exact |
| `src/sim/sim.ts` (world-step gate, explosion/rescue timing) | service (sim) | batch | `rollDockingFine` / `world.worldSeed` use (:194-200, :234-238) | exact |
| `src/sim/combat/step.ts`, `src/sim/combat/ledger.ts` | service (sim) | transform | ledger dead skip (`ledger.ts:396`), `coolWeapons` gate (`step.ts:359`) | exact |
| `src/sim/world/drift.ts` (thrust 0 for doppelganger id) | service (sim) | transform | `hasCutThrustToLand` branch :218-222 | exact |
| doppelganger spawn + explosion (in `src/sim/world/` or `escape-pod.ts`) | service (sim) | event-driven | `killShip` (`world/kill.ts:218-237`), `spawnEntity` | role-match |
| `ESCAPE_EXPLOSION_TAIL_TICKS` constant + `tests/contract/escape-explosion-tail.test.ts` | config + test | — | `PLAYER_AFT_EJECT_POSITION` (`world/eject.ts:65-74`) + `tests/contract/player-eject-position.test.ts` | exact |
| `src/input/keyboard.ts` (double-press tracker), `src/input/actions.ts` (`"escapePod"` context) | utility (input) | event-driven | `clearAll`/`setContext`/`setPaused` (`keyboard.ts:382-421`), `"gameOver"` context (`actions.ts:82-85`) | role-match |
| `src/app/session/event-router.ts` (`ejectRefused`, `escapePodLaunched`, docked `via:"escapePod"`, laser `clear()`) | controller (app) | event-driven | `dockDenied` arm :750-753, docked computer branch :504-510, `fuelScooped` arm :1291-1293, lifecycle `explosions.clear()` :1338-1341 | exact |
| `src/app/session/sim-driver.ts`, `step-options.ts` (`escapePod` tri-state option) | provider (app) | request-response | `heatInsulation` option (`sim-driver.ts:387`, `step-options.ts:163-167, 471, 514`) | exact |
| `src/app/session/render-driver.ts` (camera branch :538, HUD hidden :887, NPC models :816) | component (render) | streaming | existing `inFlight`/`dead` branches | exact |
| `src/render/` laser layer `clear()` | component (render) | — | `src/render/bodies/explosions.ts` `clear()` | exact |
| `src/app/leave-guard.ts` | utility (app) | — | `leaveNeedsConfirm` :41-48 | exact |
| `src/app/session/save-controller.ts`, `src/app/game-session.ts` (FOUND-22) | config (deps) | — | removal only (`save-controller.ts:87`, `game-session.ts:435`) | exact |
| `tests/sim/escape-pod.test.ts`, `tests/sim/escape-pod-rescue-draws.test.ts`, `tests/sim/world/doppelganger.test.ts` | test | — | `tests/sim/flight-escape-pod-mode.test.ts` (fast-check), dock-fine tests | role-match |
| `tests/input/eject-double-press.test.ts` | test | — | `tests/input/station-actions.test.ts`, `bindings.test.ts` | role-match |
| `tests/app/session/escape-pod-flow.test.ts` | test | — | `tests/app/session/dock-fine.test.ts`, `death-flow.test.ts` | role-match |
| guards: `escape-pod-mode-tripwire`, `dead-mode-gates`, `v25-seams-tripwire`, `departure-path`, `entity-id-scope`, new `escape-pod-life-support-tripwire`, "only dock sets docked" scan | test (guard) | — | `tests/guards/player-death-producer.test.ts` (source scan), `departure-path.test.ts:36-46` | role-match |
| `tests/e2e/escape-pod.spec.ts` | test (e2e) | — | existing docking-computer / death e2e specs | partial |
| `FIDELITY.md`, `PROJECT.md`, `CHANGELOG.md`, `REQUIREMENTS.md`, `FEATURES.md` | docs | — | existing rows (FIDELITY ~162, ~396) | n/a |

## Pattern Assignments

### `src/sim/player/escape-pod.ts` — rescue draws (stateless RNG)

**Analog:** `src/sim/law/dock-check.ts:83-98`
```typescript
/** How many draws Oolite's fine roll has: `ranrot_rand() & 0x3ff`, 0 to 1023. */
export const DOCK_FINE_DRAWS = 1024;

export function dockFineDraw(worldSeed: number, tick: number): number {
  const state = createRngState(
    mix32(forkSeed(worldSeed, PLAYER_ID, "dockfine"), tick >>> 0),
  );
  return Math.floor(rngNext(state) * DOCK_FINE_DRAWS);
}
```
Copy with purpose `"rescue"`, `128` draws, `43200 + 5400 * draw`. Guard (c) of `v25-seams-tripwire` must allow exactly this one call site. Never `"eject"`.

### `src/sim/player/escape-pod.ts` — eject (command handler returning events)

**Analog:** `src/sim/dock/computer.ts:45-60` (`dockWithComputer`): early `if (state.mode !== "inFlight") return [];` silent refusal, then one event per outcome (`docked` or `dockDenied` with a reason). Use positive mode comparisons. Clear the countdown with `clearHyperspaceAttempt(state)` (imported from `../flight/state.js`, as computer.ts does) and no `hyperspaceCancelled` event. Do not name anything with "autopilot".

### `src/sim/dock/enter.ts` — shared `enterDocked(state, layout, via, clockDelta)`

**Analog:** the manual capture block, `src/sim/dock/step.ts:208-228`:
```typescript
    state.mode = "docked";
    state.speed = 0;
    state.pitchRate = 0;
    state.rollRate = 0;
    state.impulse = vec(0, 0, 0);
    state.drift = vec(0, 0, 0);
    state.position = dockMouthPosition(layout);
    state.orientation = layout.stationBaseQuat;
    state.torus = { engaged: false, factor: 1, massLocked: false, lastFactor: 1 };
    state.dockArmed = false;
    state.dockCount += 1;
    clearHyperspaceAttempt(state);
    return [{ kind: "docked", via: "manual", clockDelta: 0 }];
```
Extract verbatim, add `state.clockSeconds += clockDelta` and `state.doppelgangerId = NO_ENTITY`; replace this block and the equivalent in `computer.ts` (clock delta `DOCK_COMPUTER_CLOCK_DELTA = 1200`, :38) with calls. First commit golden-neutral.

### `src/sim/player/outfitting.ts` — `escapePodStatusFor`, `withoutEscapePod`, F3 entry

**Analog (working-item fact):** `heatInsulationFor`, :186-200
```typescript
export function heatInsulationFor(equipment: readonly string[], damaged: readonly string[]): number {
  const working =
    equipment.includes("EQ_HEAT_SHIELD") && !damaged.includes("EQ_HEAT_SHIELD");
  return working ? PLAYER_HEAT_INSULATION + 1 : PLAYER_HEAT_INSULATION;
}
```
Return `"working" | "damaged" | "none"`; "damaged" when the key is in `damaged` (a key in both lists counts as damaged, per the doc comment). Keep the "key stays spelled in this file only (guard rule (d))" comment.

**Analog (pure profile transform):** `addScoopedFuel`, :208-214
```typescript
export function addScoopedFuel(profile: PlayerProfile): PlayerProfile {
  const { fuel } = profile;
  if (!Number.isSafeInteger(fuel) || fuel < 0 || fuel >= FUEL_CAPACITY) return profile;
  return { ...profile, fuel: fuel + 1 };
}
```
`withoutEscapePod` removes the first `EQ_ESCAPE_POD` and returns the profile unchanged when absent (total on malformed input). F3: insert `"EQ_ESCAPE_POD"` right after `"EQ_FUEL_SCOOPS"` in `VISIBLE_EQUIPMENT_KEYS` (:79-110).

### `src/sim/events.ts` — new events

**Analog:** `events.ts:34-35, 136`
```typescript
export type DockDeniedReason = "notInstalled" | "outsideAegis" | "redAlert" | "denied";
  | { kind: "dockDenied"; reason: DockDeniedReason }
```
New: `EjectRefusedReason = "noPod" | "podDamaged"`, `{ kind: "ejectRefused"; reason }`, `{ kind: "escapePodLaunched"; ... }`. Not reserved kinds; do not use "pod" alone (`podEjected` is cargo).

### `src/sim/world/drift.ts` — doppelganger unbraked

**Analog:** `stepShipDrift`, :204-229
```typescript
    const thrust = hasCutThrustToLand(entity)
      ? 0
      : statsFor(npc?.flight, entity.specKey).thrust;
```
Add a `doppelgangerId` parameter (passed down from `stepWorld`, `world/step.ts:251-258`) and `entity.id === doppelgangerId ? 0 : ...`. No new entity field.

### Doppelganger explosion (D-01)

**Analog:** `killShip(world, id, killer, events, debris?)` in `src/sim/world/kill.ts:218-237`; call with `NO_ENTITY` killer and no debris context. Add the new file to `KILL_SHIP_FILES` in `tests/guards/departure-path.test.ts:39-43` in its own commit, with the reason. Explode only when `world.store.get(doppelgangerId)` is a live ship.

### `ESCAPE_EXPLOSION_TAIL_TICKS = 180` + contract test

**Analog:** `src/sim/world/eject.ts:65-74` (literal with "A literal because `src/sim` may not import the catalogue; `tests/contract/...` pins it") and `tests/contract/player-eject-position.test.ts:1-30` (reads `src/content/generated/*.json` with `readFileSync`, compares to the constant). Pin to `Math.round(duration * TICKS_PER_SECOND)` of `oolite-default-ship-explosion` in `src/content/generated/explosions.json`. Same approach for a capsule radius constant (keep `capsule-explosion-tripwire` green: no `escape-capsule` literal in src).

### `src/input/actions.ts` + `src/input/keyboard.ts`

**Context analog:** `actions.ts:74-85` — `"gameOver"` is a context almost no action lists. Add `"escapePod"` and list it only under `pause` (:411-418).
**Reset analog:** `keyboard.ts:382-421` — `clearAll()`, `setContext(next)`, `setPaused(next)` all clear queues; reset the armed tracker state in all three. Inject `now()` (default `performance.now()`), ignore `KeyboardEvent.repeat`, count only Escape resolved in `"flight"`.

### `src/app/session/event-router.ts`

- Refusal lines — copy `DOCK_DENIED_TEXT` (:290-295) as `EJECT_REFUSED_TEXT: Readonly<Record<EjectRefusedReason, string>>`, and the arm (:750-753):
```typescript
      case "dockDenied":
        messages.enqueue(DOCK_DENIED_TEXT[event.reason], 4.5);
        break;
```
  Use `MESSAGE_DURATION_SECONDS` (Wegolite-only text). Register in `ROUTED_EVENT_KINDS` and `EVENT_KIND_SUBSCRIBER` `["hudMessages"]` (:126-225).
- Rescue line — beside the computer branch in the `docked` arm (:504-510):
```typescript
        if (event.via === "computer") {
          messages.enqueue("Docking computers engaged", 4.5);
          ctx.station.stationMessage = "Docking computers engaged";
          renderStation();
        }
```
  add `else if (event.via === "escapePod")`, before `autosave()`.
- Pod removal on `escapePodLaunched` — copy the `fuelScooped` arm (:1291-1293): `commitProfile(withoutEscapePod(ctx.core.profile));` plus "Escape sequence active." for 4.5 s, close chart/status (as :488-490), `setContext("escapePod")`.
- Laser clear (folded todo) — beside (:1338-1341):
```typescript
    } else if (event.kind === "docked") {
      ctx.core.worldLifecycle?.end();
      ctx.core.scene?.explosions.clear();
    }
```
- Explosion draw needs no change: the `shipDestroyed` arm (:1031-1046) already draws it when traffic is on.

### `src/app/session/sim-driver.ts` / `step-options.ts`

**Analog:** `heatInsulation` — option declared `step-options.ts:163-167`, threaded at :471 and spread `...(heatInsulation === undefined ? {} : { heatInsulation })` at :514; filled per step in `sim-driver.ts:387` from `heatInsulationFor(profile.equipment, profile.damagedEquipment)`. Copy for the pod tri-state.

### `src/app/leave-guard.ts`

**Analog:** :41-48 `return mode === "launching" || mode === "inFlight";` — add `|| mode === "escapePod"` (positive comparison, fail closed).

### `src/app/session/render-driver.ts`

Fore-view camera branch for `escapePod` beside the `inFlight` one (:518-566, gate :538); NPC model gate :816 and branches :835, :875 to include the pod; `hudHidden` (:887) gains `|| currentState.mode === "escapePod"`. Load `render-skills-pointer` for this task.

### FOUND-22

Delete `readonly syncEconomyProbe: () => void;` (`save-controller.ts:87`), the producer line `game-session.ts:435` (only this one; :278, :309, :507 belong to other deps), and the eight test doubles listed in research Finding 12.

## Shared Patterns

### Sim carries keys, app makes text
Source: `DOCK_DENIED_TEXT` + `dockDenied` arm (`event-router.ts:290-295, 750-753`). Apply to `ejectRefused`, the escape message and the rescue line.

### Positive mode gates, fail closed
Source: `leaveNeedsConfirm` (`leave-guard.ts:47`), `dockWithComputer` (`computer.ts:51`). Apply to every new `escapePod` branch; re-pin `dead-mode-gates` with `escapePod` in MODE.

### Catalogue-derived literal pinned by a contract test
Source: `world/eject.ts:65-74` + `tests/contract/player-eject-position.test.ts`. Apply to the explosion tail and any capsule radius.

### Guard allow-lists updated in their own commit with a reason
Source: `tests/guards/departure-path.test.ts:36-46`. Apply to `departure-path`, `v25-seams-tripwire` (b, c, d), `escape-pod-mode-tripwire`, `entity-id-scope`.

## No Analog Found

| File | Role | Data Flow | Reason |
|---|---|---|---|
| double-press tracker (wall-clock window) | utility (input) | event-driven | no time-windowed key logic exists; use RESEARCH Pattern 6 |
| `tests/guards/escape-pod-life-support-tripwire.test.ts` | guard | — | new tripwire concept; model the scan on `player-death-producer.test.ts` |

## Metadata

**Analog search scope:** `src/sim/{dock,law,player,world,flight}`, `src/input`, `src/app/session`, `src/app/leave-guard.ts`, `tests/contract`, `tests/guards`
**Files scanned:** ~18
**Pattern extraction date:** 2026-12-18

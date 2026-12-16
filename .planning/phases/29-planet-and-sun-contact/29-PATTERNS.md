# Phase 29: Planet and Sun Contact - Pattern Map

**Mapped:** 2026-12-16
**Files analyzed:** 30 (14 source, 14 test or guard, 2 documents)
**Analogs found:** 30 / 30 (two are partial, see "No Analog Found")

All line numbers were read in the working tree at `bd101c35`. No test was run for this document. Every analog is a git-tracked file.

## Read First: facts the plans must not get wrong

1. **D-04 is wider than CONTEXT.md says.** With traffic off, a Coriolis is not named either. `loadSessionContent` loads the static names only with traffic on (`start-session.ts:340-342`), so `ctx.core.targetNames` is `undefined` (`:381`, `:628`). `tests/app/session/death-flow.test.ts:786` pins the name-free wording for that state (it uses a buoy, so it can stay). The fix must cover all three station kinds.
2. **`"heat"` is already in `DamageKind`.** An exhaustive `causeLine` (D-03) therefore needs a `"heat"` case in this phase, or it does not compile. The research's "Phase 30 gets a compile error until it adds its text" cannot happen for `"heat"`; only a fifth kind would give that error. Suggestion: return `CAUSE_DESTROYED` for `"heat"`, with a comment that Phase 30 replaces it. The guard's heat half is what forces Phase 30 to act.
3. **`kill.test.ts:184-193` will fail, and should.** It kills a wreck and expects `events` to equal `[]`. The new event changes that case; the pod half stays silent.
4. **`shipHit` may be named in two source files only** (`events.ts`, `ledger.ts`; `tests/guards/ship-hit-consumers.test.ts`). `killer` is banned outside its own list (`tests/guards/kill-credit-consumers.test.ts`), so the new router arm must not use that word in code.
5. **The render driver has no `ShipField`.** It has `BuoyViewStates` (`position`, `destroyed`) and the live `world`. See the `render-driver.ts` section.

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `src/sim/combat/stellar.ts` (new) | service (sim pass) | transform | `src/sim/combat/dock-scrape.ts` | exact |
| `src/sim/combat/step.ts` | service | batch | its own `stationScrapes` push (:1250-1253) | exact |
| `src/sim/combat/ledger.ts` | service | transform | its own player and entity branches | exact |
| `src/sim/combat/death.ts` | service | transform | its own static-key branch (:53-59) | exact |
| `src/sim/events.ts` | model | event-driven | `shipDestroyed` (:232-247), `repopulated` (:375-387) | exact |
| `src/sim/world/kill.ts` | service | event-driven | its own `shipDestroyed` push (:206-219) | exact |
| `src/sim/world/step.ts` (comment only) | service | batch | - | - |
| `src/sim/flight/torus.ts` | utility | transform | `buoyBlocker` (`src/sim/flight/step.ts:590-613`) | exact |
| `src/ui/game-over.ts` | component | transform | its own `causeLine` | exact |
| `src/app/session/event-router.ts` | route | event-driven | its own `shipDestroyed` arm (:1020-1036) | exact |
| `src/app/session/traffic.ts` | config | transform | its own `explosion` field | exact |
| `src/app/session/render-driver.ts` | provider | streaming | its own torus call (:695-698) | exact |
| `src/content/explosions.ts`, `src/content/schemas/explosion.ts` (comments) | config | file-I/O | - | - |
| `tests/sim/combat/stellar.test.ts` (new) | test | - | `death.test.ts`, `kill-credit.test.ts`, `land.test.ts` | exact |
| `tests/sim/combat/stellar.property.test.ts` (new) | test | - | `kill.property.test.ts`, `repop-places.test.ts:236` | role-match |
| router test for the wreck signal | test | - | `tests/app/session-order.test.ts:1211-1323` | exact |
| contact death across cadences | test | - | `tests/sim/world/death-cadence.test.ts` | exact |
| the other extended tests | test | - | see "Tests" | exact |
| `FIDELITY.md`, `CHANGELOG.md` | config | - | their own rows | exact |

## Pattern Assignments

### `src/sim/combat/stellar.ts` (new; service, transform)

**Analog:** `src/sim/combat/dock-scrape.ts`: a small pure module that only returns `HitRecord[]`.

**Imports** (lines 29-33):
```typescript
import type { SimEvent } from "../events.js";
import type { FlightState } from "../flight/state.js";
import { MAIN_STATION_ID, PLAYER_ID } from "../world/ids.js";
import type { SystemLayout } from "../world/layout.js";
import type { HitRecord } from "./ledger.js";
```
Also needed: `PLAYER_COLLISION_RADIUS_M` from `../npc/stats.js` (as `step.ts:69`), `canCollide` from `../world/entity.js` (as `step.ts:73`), `PLANET_ID`, `SUN_ID` from `../world/ids.js`.

**Record shape, with a copied source position** (lines 56-62):
```typescript
records.push({
  kind: "scrape",
  target: PLAYER_ID,
  source: MAIN_STATION_ID,
  amount,
  sourcePosition: { ...layout.station.position },
});
```

**Distance test, written so that NaN is no contact** (`src/sim/combat/collide.ts:891-895`):
```typescript
const reach = ra + cb.hull.collisionRadius;
const dx = pb.x - pa.x;
const dy = pb.y - pa.y;
const dz = pb.z - pa.z;
if (!(dx * dx + dy * dy + dz * dz < reach * reach)) continue;
```
The negated `<` rejects NaN, but an infinite radius passes it. Check `Number.isFinite` on the reach as well.

**Who is asked** (`src/sim/world/entity.ts:400-406`): `canCollide` already excludes the dead, wrecks and pods in tow (`TRACTORED`). Do not list kinds.

**The exemption** (D-01): `entity.nav.behaviour === "LAND_ON_PLANET"`, for the planet only, the same expression as `src/sim/world/departure.ts:729`. Do not read `steer.saved`. (Superseded by D-01a on 2026-12-16: a saved landing counts during a dodge, see `isLanding` in `src/sim/combat/stellar.ts`.)

**Order:** `world.store.live` is in ascending id. A landed ship is retired inside `stepWorld` (`departure.ts:717-745`), so it is dead before this pass runs.

---

### `src/sim/combat/step.ts` (service, batch)

**Insertion point** (lines 1237-1253). The collision stage is gated; the next statement is not, and that is the pattern to copy:
```typescript
  // The docking slot's band records join after the collision records, as
  // Oolite's dock check runs inside the collision pass (CollisionRegion.m,
  // lines 314-321). A record on the player needs no world and no hull table.
  records.push(...stationScrapes);
```
Put `records.push(...stellarContacts(world, worldStepped, player, layout));` after the closing brace at :1249 and before this comment. Nothing else in the function changes: `applyLedger` (:1272), the kill loop (:1332-1344) and the one `killPlayer` call (:1350-1352) already do the rest.

Extend the doc list (:1126-1207) with a step 1b.

---

### `src/sim/combat/ledger.ts` (service, transform)

**The line that would break it** (line 291):
```typescript
if (!Number.isFinite(record.amount) || !(record.amount > 0)) continue;
```
The `"stellar"` branch goes **before** this line.

**Player half: reuse the dead checks** (lines 293-299) and the outcome write (:323-325):
```typescript
if (combat === undefined) continue;
if (player.mode === "dead" || outcome?.playerDeath !== undefined) {
  continue;
}
```
```typescript
if (outcome !== undefined && lethalToPlayer) {
  outcome.playerDeath = playerDeathCause(world, record, layout);
}
```
Keep the `player.mode === "inFlight"` condition of :319. Without it, a docked or launching ship's energy would go to 0 while `killPlayer` refuses to kill it (`death.ts:80`).

**Entity half: reuse the gates and the collection** (lines 351-353, 411-414, 427-431):
```typescript
if (world === undefined || !worldStepped) continue;
// Doomed earlier in this call: Oolite's dead early return (11420-11421).
if (lethal.has(record.target)) continue;
```
```typescript
if (entity.kind !== "ship" && entity.kind !== "cargo") continue;
```
```typescript
const killer = creditedKiller(world, record);
lethal.set(record.target, { victim: record.target, killer, /* ... */ });
```

- `creditedKiller` (:444-450) returns `NO_ENTITY` for `PLANET_ID` and `SUN_ID`, because neither is a ship in the store. No new flag is needed.
- `react` (:270-285) ignores every kind but `"laser"`, so no AI or offence reaction follows.
- No `shipHit` for `"stellar"` (the research's recommendation, left to the planner by CONTEXT).
- Texts to correct: the `HitRecord` doc (:130-133, "nothing queues them before Phases 29 and 30") and the totality note (:87-90).

---

### `src/sim/combat/death.ts` (service, transform)

**Analog:** the static-key branch of the same function (lines 53-63):
```typescript
const staticRow = staticTargetById(record.source);
let staticKey: string | undefined;
if (staticRow !== undefined) {
  if (staticRow.layoutKey !== "station") staticKey = staticRow.identKey;
  else if (layout !== undefined)
    staticKey = staticIdentKey(staticRow, layout);
}
const culprit = world?.store.get(record.source)?.specKey ?? staticKey;
```
Add `"planet"` for `PLANET_ID` and `"sun"` for `SUN_ID` here. Do **not** add them to `STATIC_TARGETS` (`src/sim/world/statics.ts:98-118`): that table is the list of laser targets with hulls and health.

Keep the key independent of the damage kind: `v25-seams-tripwire.test.ts:157-166` expects a `"stellar"` record from a buoy id to give `culprit: "buoy"`.

The doc comments that list the culprit keys are in `death.ts:17-21, 35-47`, `events.ts:72-78` and `probe.ts:561-565`.

---

### `src/ui/game-over.ts` (component, transform)

**Today** (lines 110-123), every kind except a laser is a collision:
```typescript
function causeLine(
  cause: PlayerDeathCause,
  culpritName: string | undefined,
): string {
  const named = culpritName !== undefined && culpritName !== "";
  if (cause.damage === "laser") {
    return named
      ? CAUSE_DESTROYED_BY_TEMPLATE.replace("%@", () => culpritName)
      : CAUSE_DESTROYED;
  }
  return named
    ? CAUSE_COLLIDED_WITH_TEMPLATE.replace("%@", () => culpritName)
    : CAUSE_DESTROYED_IN_COLLISION;
}
```

**Change:** `switch (cause.damage)` with one `case` per kind and no `default`. The return type `string` makes a missing case a type error. Keep the two existing cases word for word.

**Constants** follow lines 77-87: exported, with a doc comment that says the text is Wegolite's. New: "Crashed into the planet" and "Flew into the sun". They are whole lines, not templates, because `resolveCulpritName` (:94-105) finds no name for `"planet"` or `"sun"`. Choose by `cause.culprit`.

A `"stellar"` cause with any other culprit, or none, must still return something: use `CAUSE_DESTROYED`, the existing name-free wording.

---

### D-04: the station's name on the game-over line

**How the name travels today**

| Step | Where |
|---|---|
| The lethal record's source is `MAIN_STATION_ID` | `src/sim/combat/dock-scrape.ts:59` (also the collision stage) |
| It becomes the key `layout.stationKey` | `src/sim/combat/death.ts:57-58`, `staticIdentKey` (`statics.ts:136-141`) |
| The key is looked up: NPC catalogue, then `ctx.core.targetNames` | `resolveCulpritName` (`game-over.ts:94-105`), called at `event-router.ts:1417-1421` |
| `targetNames` is filled at boot from the shared static artifact, **traffic on only** | `start-session.ts:340-342, 381, 628` |
| The other two kinds are added when their own artifact lands, **traffic on only** | `station-install.ts:158-161, 176-179` |

So two states have no name: traffic off (all three kinds), and traffic on in the short time after an arrival before the hull file has loaded (the arrival does not wait for it, `station-install.ts:147-148`).

**A source that needs no hull artifact: `ctx.core.stationDef`.** It is a `StationSpec` built at boot from `ships-client.json`, traffic on or off (`start-session.ts:652-677`), and always belongs to the current system (`context.ts:144-150`):
```typescript
  /**
   * The station of `system` (Phase 22.1): `stationDef`, `stationKey` and
   * `dockGeometry` are always the station of the system in this same struct,
   * assigned in the same commit block as `system`, `scene` and `layout`.
   */
  stationDef: StationSpec | undefined;
```
`stationSpecFor` (`src/content/stations.ts:209-217`) fills its `key` and `name`. The compiled names were compared: "Coriolis Station", "Dodecahedron Station" and "Icosahedron Station" are the same text in `ships-client.json` and in the hull artifacts.

`ctx.core.stationRecords.specs` (`station-install.ts:42-45`) holds all three specs and also works, but a death is always at the current system's station.

**Where to change it:** at the lookup in `createDeathFlow` (`event-router.ts:1414-1426`), fall back to `ctx.core.stationDef.name` when `stationDef.key` equals the culprit.

**What not to do**

- Do not fill `ctx.core.targetNames` with traffic off. `identName` (`event-router.ts:563-574`) reads the same map, so the ident line on the HUD would change. `station-install.test.ts:284` expects `undefined` there, and `event-router-ident.test.ts:189-200` pins the two source lines that set and clear it.
- Do not load the hull artifact with traffic off (WORLD-16; `station-install.test.ts:278`).
- Do not put the name in the event: the simulation carries keys only.

---

### `src/sim/events.ts` and `src/sim/world/kill.ts` (event-driven)

**Event shape:** `shipDestroyed` (`events.ts:232-247`) without `id`, `specKey` and `killer`:
```typescript
  | {
      kind: "shipDestroyed";
      id: EntityId;
      position: Vec3;
      radius: number;
      specKey: string;
      killer: EntityId;
      velocity: Vec3;
    }
```
**Doc shape:** copy the closing sentence style of `repopulated` (:381): "not reserved, ... no entity id, no UI text". Do not add the kind to `RESERVED_EVENT_KINDS`; its length is pinned at 12 (`tests/sim/world/step.test.ts:1194-1196`).

**Emission point** (`kill.ts:197-204`):
```typescript
if (kind !== "ship") {
  // A pod, a plate or a burnt-out wreck explodes too: its blast, after it
  // is marked dead (D-03; a wreck since plan 23-29, D-06).
  if ((kind === "cargo" || kind === "wreckage") && debris !== undefined) {
    blastDebrisPiece(world, entity, debris);
  }
  return true;
}
```
Push the event for `kind === "wreckage"` **outside** the `debris !== undefined` condition. The blast needs the debris content; the signal does not.

**Copies:** `copyVec` (:160-163) for the position and the drift; a wreck has speed 0, so its velocity is its drift. `destroyBuoy` (:256-265) is the analog for that.

**Only one path reaches it:** `stepDebris` (`src/sim/world/step.ts:513-515`) is the only caller that kills a wreck, so one burn-down gives one event.

**Comments that become untrue:** `kill.ts:171-184`, `step.ts:470-486`, `debris.ts:1238-1243`. Editing `debris.ts` triggers the folded todo about its `Universe.m` line citations. The header of `explosions.ts` (:5-14) triggers IN-02, and `schemas/explosion.ts:7-10` says the wreckage record is "drawn by nothing yet".

---

### `src/app/session/traffic.ts` (config, transform)

**Analog:** the default setting, in three places.
```typescript
export const DEFAULT_SHIP_EXPLOSION_KEY = "oolite-default-ship-explosion"; // :232
```
```typescript
const explosion = extras.explosions?.find(                                 // :377
  (record) => record.key === DEFAULT_SHIP_EXPLOSION_KEY,
);
```
```typescript
...(explosion === undefined ? {} : { explosion }),                         // :415
```
Add a second key constant, a second `find`, a second optional field on `TrafficContent` (beside :164-168) and a second conditional spread. The spread form is required by `exactOptionalPropertyTypes`. No loader changes: `loadExplosionCatalogue` already returns both records.

Do not write the token `explosionType` (`tests/guards/capsule-explosion-tripwire.test.ts`).

---

### `src/app/session/event-router.ts` (route, event-driven)

**Analog:** the `shipDestroyed` arm of `createDockFeedbackFlow` (lines 1020-1036):
```typescript
case "shipDestroyed": {
  // Read the live scene and the compiled setting at call time (G-8);
  // traffic off has no setting, so nothing is drawn.
  const setting = ctx.core.npcTraffic?.explosion;
  const scene = ctx.core.scene;
  if (scene !== undefined && setting !== undefined) {
    scene.explosions.add(
      event.position,
      event.radius,
      setting,
      ctx.core.state?.flightTime ?? 0,
      // D-02: the burst drifts with the dead ship (a copy in the event).
      { velocity: event.velocity },
    );
  }
  break;
}
```
The new arm is the same with the wreckage setting and `{ flash: false, velocity: event.velocity }`. `flash` must be passed, because an absent one means true (`src/render/bodies/explosions.ts:247-255`).

Four places in this file: `ROUTED_EVENT_KINDS` (:129-173), `EVENT_KIND_SUBSCRIBER` (:182-218, `["dockFeedback"]`), the arm, and the header comment that says "33 routed kinds" (:42).

---

### `src/sim/flight/torus.ts` (utility, transform)

**Analog:** `buoyBlocker`, `src/sim/flight/step.ts:599-603`:
```typescript
for (const { key, blocker } of BUOY_BLOCKERS) {
  const buoy = ships?.buoy(key);
  if (buoy !== undefined && !buoy.alive) continue;
  const base = layout[key].position;
  const centre = buoy === undefined ? base : add(base, buoy.offset);
```
**Replace** the five-body list in `nearestSurfaceDistance` (:53-73): keep the station, the planet and the sun as they are, and read the two buoys as above. Keep `Math.max(0, length(...) - radius)`.

**Pass `ships` at both calls:** :160 (`engageTorus`) and :252 (`stepTorus`). Both functions already receive `ships?: ShipField`.

**Parameter type:** `ships?: Pick<ShipField, "buoy">` is enough and makes the test double small.

---

### `src/app/session/render-driver.ts` (provider, streaming)

**Call to change** (lines 695-698):
```typescript
const hyperspeedFactor = torusFactor(
  nearestSurfaceDistance(currentState.position, currentLayout),
  currentConfig.scannerRange,
);
```
**What is at hand:** `const world = ctx.core.worldLifecycle?.world;` (:633), read in the same frame. Build the field as `src/sim/sim.ts:132-135` does:
```typescript
const ships =
  world === undefined
    ? undefined
    : createShipField(world, options?.hyperspace?.shipMasses, debris);
```
Here `createShipField(world, undefined, undefined)` is enough, because `buoy(key)` reads neither masses nor debris (`ship-field.ts:212-218`). Do not write a second liveness rule from `buoys` (:625); one reader is the point of WORLD-30.

## Every place that knows a damage kind, a culprit key or an event kind

### `DamageKind` and the culprit

| Place | What it does | Change in this phase |
|---|---|---|
| `src/sim/events.ts:56-82` | the union and `PlayerDeathCause` | comments only |
| `src/sim/combat/ledger.ts:121-145, 275, 281, 303, 330, 432` | doc, and five branches on the kind | the new branch; the others stay |
| `src/sim/combat/death.ts:48-64` | source to culprit key | two keys |
| `src/ui/game-over.ts:110-123` | kind to text | the exhaustive switch |
| `src/app/session/event-router.ts:1414-1426` | name lookup | D-04 |
| `src/app/session/probe-publisher.ts:505-518`, `src/app/probe.ts:566-569` | copies kind and culprit for browser specs | none; new keys pass through |
| `tests/guards/v25-seams-tripwire.test.ts` | bans a `"stellar"` or `"heat"` literal outside two files; pins the union (:174-176) | narrow, see "Tests" |
| `tests/guards/player-death-producer.test.ts` | one death path | unchanged |
| `tests/sim/world/death-cadence.test.ts:112, 175`, `tests/app/session/death-twin.test.ts:122`, `tests/e2e/death-and-reload.spec.ts:72`, `tests/e2e/game-over-guard.spec.ts:61` | pinned causes of buoy rams | none |
| `tests/measure/soak.measure.ts:972-990` | records the cause; its `lethalSource` comes from `shipHit` | none needed; without a `shipHit` a stellar death shows no lethal source there |

### The new event kind

| Place | Change |
|---|---|
| `src/sim/events.ts:112-387` | the union member |
| `src/app/session/event-router.ts:42, 129-173, 182-218, 996-1058` | count in the comment, list, table, arm |
| `tests/app/session-order.test.ts:87-179` | a sample event in `EVENTS` (a typed `Record<RoutedKind, ...>`, so typecheck fails without it) |
| `tests/app/session-order.test.ts:195-231` | the test title "33", the literal table and `toHaveLength(33)` become 34 |
| `tests/sim/world/kill.test.ts:184-193` | expects no event for a wreck; must change |
| `tests/sim/world/heat-death-blast.test.ts:269, 273` | the assertions stay true; the title "draws nothing" and the header (:21) do not |
| `RESERVED_EVENT_KINDS` (`events.ts:418`), `tests/sim/world/step.test.ts:1194-1196` | not touched |
| `tests/measure/soak.measure.ts:936-994`, `tests/measure/repop-soak.measure.ts:918` | the first has a `default`, so nothing to do; check the second |
| `tests/acceptance/traffic-run.ts:604-606` | counts `shipDestroyed` only; do not touch (frozen) |

## Tests

| Test | Copy the setup from | Notes |
|---|---|---|
| `stellar.test.ts`: player | `tests/sim/combat/death.test.ts:101-109` (`flyingPlayer`), `:172-179` (`ofKind`), `:1391` (`stepOnce` with `undefined` as the world) | Call `resolveShots` with `world` undefined, with `worldStepped` false, and with no options (collisions off) |
| `stellar.test.ts`: credit | `tests/sim/combat/kill-credit.test.ts:317-391` (`sceneOf`: `standing`, `credits()`, `rewards()`, `told`) | Its ships spawn at `FAR`; give `ship()` a position |
| `stellar.test.ts`: landing | `tests/sim/npc/land.test.ts:305-408` (`landScene`, `ship`, `noseDown`, `runTicks`), or `landingShip` in `tests/sim/ai/scenarios/departures.scenario.test.ts:232-262` | `runTicks` calls `stepWorld` only, so it never runs the contact pass: step through `stepSim`. `above()` uses +Y only; take the direction as a parameter. The pole that faces the witchpoint is **+z** from the planet's centre here |
| `stellar.test.ts`: wreck, pod | `tests/sim/world/heat-death-blast.test.ts:113-159` (`spawnWreck`, `spawnPod`); `"TRACTORED"` in `tests/sim/combat/tractor.test.ts:211` | |
| `stellar.property.test.ts` | `fc` style of `repop-places.test.ts:236-273`; the header of `kill.property.test.ts:16-25` asks that a new kill source also join its fight runner as a generator branch | Say in the plan whether that branch is added |
| ledger unit cases | `tests/sim/combat/ledger.test.ts:76-108` (`record` takes a kind; `run` takes `stepped` and `combat`) | Add amounts `Infinity`, `NaN` and 0 for `"stellar"` |
| `playerDeathCause` cases | `tests/sim/combat/death.test.ts:1318-1373` | |
| cadence | `tests/sim/world/death-cadence.test.ts`, whole file | Its kill steps and `timeline.length` 3 are pinned. Use a second scenario (or file) that places the player off the planet's surface, nose-on, at 350 m/s; do not edit the existing one |
| hull clearance at launch | `tests/sim/world/population/repop-places.test.ts:236` and the catalogue reader `tests/helpers/population-fixtures.ts:281` | `LAUNCH_HEIGHT` (`repop-places.ts:47`) is not exported; measure the pose, as the test does |
| cause lines | `tests/ui/game-over.test.ts:325-393` | Add one case per `DamageKind` |
| D-04 | `tests/app/session/death-flow.test.ts:374-464` (`flowSession({ overlay: true })`), `:786-808` (traffic off), and `stationSpecOf(kind)` from `tests/helpers/stations.ts:56` | Set `ctx.core.stationDef`, loop over `STATION_KINDS`, leave `targetNames` undefined |
| wreck signal, sim | `tests/sim/world/kill.test.ts:86-107` (`spawn`), `:145-172` (value copy of the velocity) | All five model keys: `wreckage-component`, `more-wreckage2` to `more-wreckage5` |
| wreck signal, router | `tests/app/session-order.test.ts:1211-1323` (`withExplosions`): the arguments, no scene, no setting, world untouched | A file of its own can take the `harness` of `tests/app/session/event-router-damage.test.ts:53-88` with a real `createDockFeedbackFlow` |
| traffic content | `tests/app/session/traffic.test.ts:285-337` | Present, omitted, key equal to the compiled record |
| torus | `tests/sim/torus.test.ts:225-244` (`buoyOnly` layout) and `tests/sim/world/ship-field.test.ts:811-827` (a dead and a moved buoy) | Compare the untouched case with `toBe`, not `toBeCloseTo` |
| dust | `tests/app/session/render-driver.test.ts:2056-2076` (factor equals the sim's) with the world setup of `:1688-1691` and `:1743-1747` | With real Lave data the buoy is rarely the nearest body above the factor's floor; a moved witchpoint buoy near the ship is the simplest case |

**Narrowing the tripwire (D-14)**, `tests/guards/v25-seams-tripwire.test.ts`:

- `STELLAR_HEAT_LITERAL` (:78) matches only `heat`; the rule text (:69-70) and its assertion on "Phase 29" (:200-201) follow.
- The synthetic case (a) (:208-227) loops over both kinds. Keep `heat` failing and add a case that `stellar` passes.
- The first describe (:157-178) stays.
- `causeLine in src/ui/game-over.ts (110-123)` in the rule text will have moved.

## Shared Patterns

### One ledger, one death
**Source:** `src/sim/combat/step.ts:1272-1352`. **Apply to:** `stellar.ts`, `ledger.ts`.
A pass returns records. Only `applyLedger` writes energy, only the kill loop calls `killShip`, and `killPlayer` is called once. `tests/guards/departure-path.test.ts` and `player-death-producer.test.ts` hold this.

### Total on malformed input
**Source:** `src/sim/combat/dock-scrape.ts:51-52`. **Apply to:** every new sim function.
```typescript
if (!Number.isFinite(amount) || !(amount > 0)) return [];
```

### Events carry value copies and no text
**Source:** `src/sim/world/kill.ts:159-163, 206-219`; `src/sim/combat/death.ts:86-91`. **Apply to:** `wreckExploded`, the culprit keys.

### The app reads live state at call time
**Source:** `event-router.ts:1021-1025`, `render-driver.ts:625-633`. **Apply to:** the router arm, the name lookup, the dust factor. Read `ctx.core` inside the handler; never keep a scene, a world or an entity id.

### Doc comments
Each sim function names the Oolite file and line, the decision id and what it does on bad input. `dock-scrape.ts:4-44` is a short model.

## FIDELITY and CHANGELOG rows

| Row | Where | Change |
|---|---|---|
| Torus nearest surface reads the layout buoys (E-32) | `FIDELITY.md:52` | divergence becomes faithful |
| Wreck burn-down (E-150) | `FIDELITY.md:126` | "draws nothing" goes; the cloud for models 4 and 5 is a divergence (D-05, reviewer agreement) |
| Game-over view (E-175) | `FIDELITY.md:218` | two more texts, and the station's name |
| NPC landing (E-273) | `FIDELITY.md:334` | refer to the new contact row |
| Planet-launched escorts (E-401) | `FIDELITY.md:391` | "no ship-planet collision yet" and "To be revisited" are out of date |
| Contact with the planet and the sun | new | D-01 (with the measurement), D-07, D-11 (buoys left out). The evidence blocks for the planet's answer (E-401) exist; the sun's needs one |

`CHANGELOG.md` already has `Added`, `Changed` and `Fixed` under `[Unreleased]`.

## No Analog Found

| File | Role | Data Flow | What is missing |
|---|---|---|---|
| `src/ui/game-over.ts`, the exhaustive switch | component | transform | no search was made for a house style of exhaustiveness checks; relying on the return type is enough here |
| `stellar.test.ts`, a landing through the full step | test | - | every landing helper steps `stepWorld` or has a fixed place; the pole, far side and equator cases need a small new helper |

## Metadata

**Analog search scope:** `src/sim`, `src/app/session`, `src/ui`, `src/render/bodies/explosions.ts`, `src/content`, `tests/`
**Method:** `rg` and direct reads. The codebase-memory index dates from 2026-12-14; it reports no gap for the 13 main source files, but marks `render-driver.ts` as changed since, so that file was read directly.
**Not checked:** whether any existing test or scenario flies a ship into a body today and would now lose it; the first full suite run shows that.
**Pattern extraction date:** 2026-12-16

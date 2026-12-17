# Phase 30: Cabin Heat, Heat Shielding and Sun Skimming - Pattern Map

**Mapped:** 2026-12-17
**Files analyzed:** 41 table rows (12 new files in 10 rows; 31 rows of modified source, tool, test and document files)
**Analogs found:** 41 / 41 rows (32 exact, 6 role-match, 3 partial; see "No Analog Found")

Line numbers were read at commit `72a6ff36`, with `src`, `tests`, `tools`, `FIDELITY.md` and `CHANGELOG.md` clean. A plan that runs after another plan of this phase must look the symbol up again: `step.ts`, `ledger.ts` and `step-options.ts` change in several plans. No test or build was run for this map.

Values, rules and Oolite lines are in `30-RESEARCH.md` and are not repeated here; this file only says which existing code to copy.

## Read First: facts the plans must not get wrong

Items 1 to 4 are missing from the file lists in RESEARCH 8.6 and 9.3.

1. **The reachability manifest is generated.** `tests/oracles/ai/fixtures/manifest.json` comes from `tools/ai-harness/ai-reach.ts` (`npx tsx tools/ai-harness/ai-reach.ts --out ...`, in the container). The curated cuts are `SUNSKIM` (`:499-503`) and its uses in `FUNCTION_CUTS` (from `:560`); the event producers are `EVENT_SEEDS` (`:700`). Change the tool and regenerate. Its own test pins `conditionSunskimPossible` as `cut` (`tools/ai-harness/ai-reach.test.ts:208-212`). Belongs to 30-07.
2. **`tests/sim/world/population/plan.oracle.test.ts:229-235` also lists `heatInsulation` as a cut**, beside `traders.oracle.test.ts` and `groups.oracle.test.ts`. Belongs to 30-06.
3. **Seven test files answer `locationFromCode` by hand**, so each needs the two new view members (`heatInsulation`, `randomSpatial`): `tests/sim/ai/priority/replay.ts:790` and the mirror at `:1943`, `pirate-replay.ts:57`, `helpers.property.test.ts:523-528`, `trees.replay.test.ts:1165`, `tests/sim/ai/test-pilot.test.ts:288`, `tests/sim/ai/flight-script.test.ts:190`, `tests/sim/npc/oracle-runner.ts:390`.
4. **`HintGauges` is built from the bars only** (`src/app/hints.ts:57-67`), and `bars.altitude` reads the sun too. The ALT hint needs a second input, the planet-only altitude.
5. **`resolveShotHits` returns early with `records: []` when nobody fired** (`src/sim/combat/step.ts:671`). NPC heat records made in the block at `:664-669` are lost there.
6. **`stepPlayerCombat` has no layout parameter** (`step.ts:260-268`). The sun's position and radius must be passed in.
7. **`sanitizeCombat` clamps the cabin to 256 on every step** (`src/sim/combat/state.ts:369-378`, called at `step.ts:271`). Without a wider bound nobody ever burns.
8. **The fuel accumulator's upper bound is 1** (`MAX_FUEL_ACCUMULATOR`, `src/sim/world/limits.ts:298`) and Oolite compares strictly above 1. Never store a value above 1 at the end of a step.
9. **`tests/helpers/recorded-flights.ts` builds its step options by hand** (`:151-177`), not through `buildStepOptions`. A new fact is silently absent in replays until it is added there. `tests/helpers/tick-script.ts` is the second Node replay.
10. **The `sunskim` stream already exists** (`src/sim/world/population/streams.ts:55`, code 13). Only the `PlacementTag` union in `spawn.ts:179-183` lacks the name.
11. **Only `src/sim/events.ts` and `src/sim/combat/ledger.ts` may name `shipHit`** (`tests/guards/ship-hit-consumers.test.ts`). Heat emits none.
12. **Comparing a mode literal is pinned.** `tests/guards/dead-mode-gates.test.ts:73` lists the files and their count of negative comparisons. `src/sim/combat/heat.ts` must not compare a mode: call it from the block that already does (`step.ts:315`). `step.ts`, `ledger.ts`, `render-driver.ts` and `hud-model.ts` are pinned at 0 negative comparisons, so write positive ones.
13. **Hard-coded comments become false:** `events.ts:65-70`, `ledger.ts:142-144`, `constants.ts:184-190` and `:200-204`, `state.ts:157-183`, `hints.ts:84-89` ("Wegolite has no sun heat"), `sun-glare.ts:134-135` (no air resistance), `draw.ts:186` ("nothing post-v1 is drawn"), `game-over.ts:136`. Correct each in the plan that makes it false.
14. **In `v25-seams-tripwire.test.ts` only rule (a) retires** (`HEAT_RULE` `:70-71`, `HEAT_LITERAL` `:79`, check `:103-105`, describe `:153-163`, doc `:17-22`). The other rules stay.

Skills to name in the task actions: `vitest` and `javascript-testing-expert` for property tests, `playwright-best-practices` for browser specs, `render-skills-pointer` for HUD work.

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match |
|---|---|---|---|---|
| `src/sim/combat/heat.ts` (new) | utility (pure kernel) | transform | `src/sim/combat/stellar.ts`; `burnInjectorFuel` in `src/sim/npc/flight.ts:178-198` | role-match |
| `src/sim/combat/shields.ts` | utility | transform | `routeScrapeDamage`, same file `:201-214` | exact |
| `src/sim/combat/constants.ts`, `src/sim/world/limits.ts` | config | - | `SHIP_COOLING_FACTOR` `:176`; `MAX_FUEL_ACCUMULATOR` `:298` | exact |
| `src/sim/combat/state.ts` | model | transform | `dockReset` `:271-281`, `sanitizeCombat` `:369-378` | exact |
| `src/sim/combat/ledger.ts` | service | event-driven | `stellar` branch, same file `:309-337` | exact |
| `src/sim/combat/step.ts` (player) | service | batch | cooling block `:315-319`, `CombatOptions.scoop` `:195-201` | exact |
| `src/sim/combat/step.ts` (NPC) | service | batch | `coolShips` `:558-585` | exact |
| `src/sim/sim.ts` | service | batch | `stellarRecords` `:288-311` | exact |
| `src/sim/events.ts` | model | event-driven | `cargoScooped` `:272-278` | exact |
| `src/sim/world/atmosphere.ts`, `src/render/bodies/sun-glare.ts` | utility | transform | `insideAtmosphereFraction`, `sun-glare.ts:128-155` | exact |
| `src/sim/combat/alert.ts` | utility | transform | `dialAltitude` `:157-163` | exact |
| `src/sim/player/outfitting.ts` | service | CRUD | `providesCargoScoop` `:150-171` | exact |
| `src/app/session/step-options.ts`, `sim-driver.ts` | service | transform | `scoopFittingFor` `:210-226`; `sim-driver.ts:375-377` | exact |
| `src/app/session/event-router.ts` | controller | event-driven | `killRewarded` arm `:1276-1283` | exact |
| `src/render/hud/messages.ts` | store | event-driven | `displayCountdown` `:240-253` | partial |
| `src/app/session/render-driver.ts`, `save-controller.ts` | controller | event-driven | countdown block `:815-832`; `messages.clear()` `save-controller.ts:687` | partial |
| `src/render/hud/draw.ts` | component | transform | `drawAegis` `:746-786` | exact |
| `src/app/hud-model.ts` | component | transform | `scannerFlashAt` `:372-379`, `scannerFlash`/`aegis` `:471-473` | role-match |
| `src/app/hints.ts`, `src/settings/schema.ts` | component, config | transform | `cabinTemp` row in `GAUGE_HINTS` `:178-189`; `HINT_IDS` `:58-70` | exact |
| `src/ui/game-over.ts` | component | transform | `case "stellar"` `:131-134` | exact |
| `src/sim/world/population/{groups,kit,spawn,traders,table}.ts` | service | batch | `switchedAi`: `groups.ts:195-205`, `kit.ts:643-645`, `spawn.ts:503-548`, `traders.ts:261-324` | exact |
| `src/sim/world/view.ts`, `view-impl.ts` | model | request-response | `fuel(id)` `:297-302`, `:1122-1124`; `locationFromCode` `:336-352`, `:446-463` | exact |
| `src/sim/ai/priority/conditions-route.ts` | service | request-response | `conditionMainPlanetNearby` `:180-188`, `fuelLy` `:53-56` | exact |
| `src/sim/ai/priority/configurations.ts` | service | request-response | `configurationSetDestinationToMainPlanet` `:529-538` | exact |
| `src/sim/ai/priority/responses.ts`, `behaviours.ts` (doc only) | service | event-driven | `dockingShipAchievedDesiredRange` `:966-976` | exact |
| `tools/ai-harness/{ai-reach,ai-host,ai-record}.ts`, `tests/oracles/ai/schema.ts`, manifest | utility | batch | `locationFromCode`: `ai-host.ts:2621-2626`, `ai-record.ts:533-543`, `schema.ts:432` | exact |
| `tests/helpers/recorded-flights.ts` | test helper | batch | jump arm `:328-334` | exact |
| `tests/sim/combat/heat.test.ts`, `heat.property.test.ts` (new) | test | transform | `tests/sim/npc/injector.test.ts:192-222`; `stellar.property.test.ts` | role-match |
| `tests/sim/combat/heat-death.test.ts`, `npc-heat.test.ts` (new) | test | event-driven | `tests/sim/combat/stellar.test.ts` | exact |
| `tests/sim/combat/sun-skim.test.ts` (new) | test | event-driven | `stellar.test.ts` (harness), `tests/sim/npc/injector.test.ts` (accumulator) | role-match |
| `tests/app/session/heat-warning.test.ts` (new) | test | event-driven | `tests/app/session/render-driver.test.ts`, `tests/hud/messages.test.ts:142-268` | partial |
| `tests/hud/scoop-indicator.test.ts` (new) | test | transform | `tests/hud/clock-lines.test.ts:226-238` | exact |
| `tests/sim/heat-cadence.test.ts` (new) | test | batch | `tests/sim/world/stellar-cadence.test.ts` | exact |
| `tests/sim/npc/sun-skim.scenario.test.ts` (new) | test | event-driven | `tests/sim/ai/scenarios/departures.scenario.test.ts` | role-match |
| browser smoke spec (new, `tests/e2e/`) | test | request-response | `tests/e2e/hud.spec.ts:130-143` | role-match |
| AI fixture, courier near the sun (new, `tests/oracles/ai/fixtures/`) | test data | batch | `pirate/lurk` scenario, `ai-record.ts:3065-3072` | exact |
| guards under `tests/guards/` | test | - | see "Guards" | exact |
| twin pins and frozen records | test | - | `tests/app/session/tick-parity.test.ts:763-774` | exact |
| replay and property tests under `tests/sim/ai/priority/` | test | request-response | neighbouring ported functions in the same files | exact |
| existing HUD, hint, outfitting and game-over tests | test | transform | see "Tests" | exact |
| `FIDELITY.md`, `CHANGELOG.md`, `.planning/PROJECT.md` | docs | - | rows E-411 and E-412 | exact |

## Pattern Assignments

### `src/sim/combat/heat.ts` (utility, transform) - new

**Analog:** `src/sim/combat/stellar.ts` for the module form (pure, reads the state, returns `HitRecord[]`, changes nothing), `src/sim/npc/flight.ts:178-198` for float32 arithmetic with a bounded accumulator.

Heat record, from `stellar.ts:79-85`. The source is the body's id, so nobody is credited:

```ts
{ kind: "stellar", target, source: touched.id, amount: 0, sourcePosition: { ...touched.body.position } }
```

A heat record has the same shape, with `kind: "heat"` and a real amount. The source is `SUN_ID` or `PLANET_ID`.

Accumulator, from `flight.ts:187-198`:

```ts
let accumulator = Math.fround(entity.fuelAccumulator - dt * AFTERBURNER_BURN_RATE);
let fuel = entity.fuel;
while (accumulator < 0 && fuel > 0) {
  fuel -= 1;
  accumulator = Math.fround(accumulator + 1);
}
```

The skim is the mirror image: add, compare strictly `> 1`, subtract 1, one tenth per wrap. Guard distances as `stellar.ts:119-125` does (`Number.isFinite(reach) && ...`), so malformed input heats nothing. The doc comment of each function cites the Oolite lines and names every divergence, as all kernels here do.

### `src/sim/combat/shields.ts`, `constants.ts`, `state.ts` (30-01, 30-03)

**`routeHeatDamage`:** sibling of `routeScrapeDamage` (`:201-214`), same guard and same result type:

```ts
if (!Number.isFinite(amount) || !(amount > 0)) return NO_DAMAGE;
...
return { shieldAbsorbed: remaining === 0, applied: remaining };
```

The sketch in RESEARCH returns a bare number. Return `DamageResult` instead, because the ledger's death test reads `result.applied`.

**Hit heat:** `routeDamage` `:171-177` keeps its form; `PLAYER_HEAT_INSULATION` becomes the live insulation. The constant is also used in `tests/sim/combat/npc-fire.test.ts:39,816`.

**`coolCabin`** (`:216-235`) and `EXTERNAL_TEMPERATURE` (`constants.ts:205`) go; their doc moves to `heat.ts` in corrected form.

**Constant doc style:** `/** Cabin cooling coefficient: \`ShipEntity.h:63\`. */`.

**`state.ts`:** `dockReset` (`:271-281`) gets the two resets beside `state.cabinTemp = SHIP_MIN_CABIN_TEMP;`. The bound widens in `repaired(state.cabinTemp, 0, SHIP_MAX_CABIN_TEMP, SHIP_MIN_CABIN_TEMP)` (`:369-378`). The hash parts `facc:` (`:616-617`) and `air:` (`:619-620`) exist: add none.

### `src/sim/combat/ledger.ts` (service, event-driven) (30-01 player, 30-06 ships)

**Analog:** the `stellar` branch `:309-337` for "own branch, then `continue`", and the player branch `:339-372` for the death test.

```ts
if (player.mode === "dead" || outcome?.playerDeath !== undefined) { continue; }
const energyBefore = combat.energy;
...
const lethalToPlayer =
  player.mode === "inFlight" &&
  result.applied > 0 &&
  Number.isFinite(energyBefore) &&
  energyBefore - result.applied <= 0;
if (outcome !== undefined && lethalToPlayer) {
  outcome.playerDeath = playerDeathCause(world, record, layout);
}
```

Differences from `stellar`: heat has a real amount, so it stays behind the amount check (`:338`). It must leave the branch before the `shipHit` push (`:358`), `react` (`:373`) and the internal-damage roll (`:374-395`).

For ships, copy `:325-335`: `worldStepped`, `lethal.has`, the kind gate, then `lethal.set(record.target, { victim, killer: creditedKiller(world, record) })`. `creditedKiller` (`:491-497`) already answers `NO_ENTITY` for a body. The NPC heat from a laser hit belongs in the entity part where the energy is written (`:462-464`).

`src/sim/combat/death.ts` needs no change: `BODY_CULPRITS` (`:40-43`) turns the source id into `"planet"` or `"sun"`.

### `src/sim/combat/step.ts` and `src/sim/sim.ts` (service, batch)

**Player:** the new cabin step replaces `coolCabin` in the block that already tests the mode (`step.ts:315-319`):

```ts
if (player.mode === "launching" || player.mode === "inFlight") {
  coolWeapons(combat, dt);
  rechargeEnergyAndShields(combat, dt);
  coolCabin(combat, dt);
}
```

On the jump tick the player neither heats nor skims (D-14). `step.ts:280` shows how the step sees a jump: `hasEvent(flightEvents, "hyperspaceJumped")`.

**NPC:** copy `coolShips` (`:568-585`). It skips `entity.dead || entity.kind !== "ship"` and never writes a pristine value, so a world without heat keeps its hash:

```ts
if (weapon.temperature !== 0) {
  weapon.temperature = coolWeapon(weapon.temperature, dt);
}
```

The NPC pass runs before `rechargeShips` in the block `:664-669`; fix the early return at `:671` (Read First 5). AI event (30-07): `postAiEvent(world, { to: victim, name: "shipAttacked", a: aggressor })` (`:971-973`).

**Carrying the player's records to the ledger:** the `stellarRecords` parameter (`:1230`, default `[]`), pushed at `:1260`, and in `sim.ts:288-292`:

```ts
// Before the collision stage moves a ship (D-18), and never on the jump tick,
// where the player still stands in the system it has left (D-17).
const stellarRecords = jumped ? [] : stellarContacts(world, worldStepped, player, layout);
```

### A fact through `buildStepOptions` (30-03 insulation, 30-04 skim)

**Analog:** the scoop, in five places.

1. `src/sim/player/outfitting.ts:150-171` `providesCargoScoop`: the damaged item gives nothing. Add the heat shield's sibling beside it.
2. `src/app/session/step-options.ts:210-226`:

```ts
export function scoopFittingFor(
  profile: Pick<PlayerProfile, "equipment" | "damagedEquipment" | "passengerBerths">,
): ScoopFitting {
  return {
    working: providesCargoScoop(profile.equipment, profile.damagedEquipment),
    capacityPods: capacityPodsFor(profile.equipment, profile.passengerBerths),
  };
}
```

3. The input field (`:153-157`) and the optional spread (`:496`): `...(scoop === undefined ? {} : { scoop }),`. Never pass `undefined`; `exactOptionalPropertyTypes` is on.
4. `src/app/session/sim-driver.ts:375-377`: read live for each step, so damage counts from the next step on.
5. `src/sim/combat/step.ts:195-201`: the option's doc states "Derived by the app from the validated profile each step, never carried in a command. Absent means ...". Absent must mean insulation 1 and no skimming.

Fuel and fitted scoop already reach the step (`hyperspace.fuel`, `combat.scoop`); check whether the skim needs any further field before adding one. Then do the same in `tests/helpers/recorded-flights.ts:151-177`.

### `fuelScooped`: event, router, replay (30-04)

**Event:** `cargoScooped` (`src/sim/events.ts:272-278`), with the "Not a reserved kind" doc style of `:279-286`. `RESERVED_EVENT_KINDS` (`:435`) is a pin of 12 kinds and stays.

**Router:** one entry with its comment in `ROUTED_EVENT_KINDS` (`:151-175`), one in `EVENT_KIND_SUBSCRIBER` (`:184-221`, form `killRewarded: ["damageFlow"]`), and one case. The case is `event-router.ts:1276-1283` without the message lines:

```ts
case "killRewarded":
  if (!commitProfile(grantCredits(ctx.core.profile, event.decicredits))) {
    return;
  }
```

Cap at `FUEL_CAPACITY` (`outfitting.ts:66`). The opposite write is `hyperspace-controller.ts:280`: `Math.max(0, ctx.core.profile.fuel - event.fuelCost)`. No HUD text depends on this event (D-11).

**Replay helper:** `tests/helpers/recorded-flights.ts:328-334`, `fuel: Math.max(0, self.context.fuel - event.fuelCost)`; the skim adds 1, capped.

### `src/sim/player/outfitting.ts`: an item becomes visible at F3 (30-03)

`EQ_HEAT_SHIELD` joins `VISIBLE_EQUIPMENT_KEYS` (`:84-96`) after the berth rows, in Oolite's order. It is already in `SINGLE_INSTANCE_KEYS` (`:116`; the list's comment counts "six sold" and needs a correction) and in `DAMAGEABLE_EQUIPMENT_KEYS` (`:140`). `src/persistence/save.ts:353-366` and `src/ui/station-model.ts:1158` read the visible list, so nothing else registers it.

### `src/render/hud/messages.ts`, `src/app/session/render-driver.ts` (30-02, 30-05)

**Partial analog:** `displayCountdown` (`messages.ts:240-253`) for the argument checks and the per-frame caller; `enqueue` (`:227-239`) for `slots.shift(); slots.push(...)`. Neither renews a running row: that part is new (RESEARCH 10.2).

```ts
if (text === "") return;
if (!Number.isFinite(seconds) || seconds <= 0) return;
```

A mark on a `Slot` must be in `blankSlot` (`:179-181`), and be cleared in `advance` (`:210-215`) and by `clear`.

**Caller:** beside the countdown block, after `messages.advance(messageClock)` (`render-driver.ts:814-832`). The armed flag lives next to the queue and is re-armed where the queue is emptied: `save-controller.ts:687` and `event-router.ts:1435`.

### `src/render/hud/draw.ts`, `src/app/hud-model.ts` (30-02, 30-05)

**Analog:** `drawAegis` (`draw.ts:746-786`): shape data as a constant with its Oolite lines, centre from the layout, y turned round because Oolite's y points up.

```ts
const rect = HUD_LAYOUT.aegis;
const { x, y } = rectCentre(rect);
const w = rect.width / 16;
const h = rect.height / 16;
```

Note the units: the aegis divides by 16, the scoop's `w` and `h` are size / 8 (RESEARCH 9.1), and `y - h * offset` is needed where the table gives y up.

Register in `HudElementId` (`:173-184`), `HUD_ELEMENTS` (`:187-199`), `HUD_LAYOUT` (`:226-261`, with the comment form `// hud.plist:60-66: x -132, y 92, ...`), `HudModel` (`:321-345`) and the lifted block of `drawHud` (`:1272`). Rectangle: `{ x: 645, y: 855, width: 36, height: 36 }`.

**Model state:** an optional, documented member of `HudModelOptions` (`hud-model.ts:238-281`, "Absent reads as none"), computed in `buildHudModel` (`:471-473`). The pulse takes the flight time and fails safe, as `:376-379`:

```ts
export function scannerFlashAt(flightTime: number): boolean {
  if (!Number.isFinite(flightTime)) return false;
  return (Math.trunc(flightTime * 4) & 1) === 1;
}
```

### `src/app/hints.ts`, `src/settings/schema.ts`, `src/sim/combat/alert.ts` (30-05)

One row per hint in four places: the level constant (`:69-89`), `hintText` (`:143-171`), `GAUGE_HINTS` (`:178-189`), and `CALM_HINT_GAUGES` (`:45-51`) for a new gauge.

```ts
["cabinTemp", (g) => g.cabinTemp >= CABIN_TEMP_HINT_LEVEL]
```

A predicate is false for NaN. The new id goes into `HintId` (`schema.ts:48-50`) and `HINT_IDS` (`:58-70`); the doc above the list (`:52-57`) explains why a stored blob stays valid. `maybeShow` gets its gauges at `render-driver.ts:957`.

Planet-only altitude: split it from `dialAltitude` (`alert.ts:157-163`), reusing the private `surfaceDistance` and the same clamp and non-finite rule. `dialAltitude` keeps its result.

### `src/ui/game-over.ts` (30-01)

`case "heat"` (`:135-137`) becomes a copy of `case "stellar"` (`:131-134`), with two constants beside `CAUSE_FLEW_INTO_SUN` (`:88-93`):

```ts
if (cause.culprit === "planet") return CAUSE_CRASHED_INTO_PLANET;
if (cause.culprit === "sun") return CAUSE_FLEW_INTO_SUN;
return CAUSE_DESTROYED;
```

### `src/sim/world/atmosphere.ts`, `src/render/bodies/sun-glare.ts` (30-01)

`insideAtmosphereFraction` (`sun-glare.ts:128-155`) already computes `clamp01(1 - shipAltitude)`. Put the shared rule in `atmosphere.ts` beside `MESOSPHERE_DEPTH` (`:29`) and let the renderer read it, never the reverse: `src/sim/` imports nothing from `src/render/`.

### `src/sim/world/population/*` (30-06)

**Analog:** `switchedAi`, an optional draft field passed all the way through.

| Step | Where |
|---|---|
| draft member, doc "absent means ..." | `groups.ts:195-205`; the `Pick` of `PlannedPopShip` `:115-134` |
| conditional spread | `kit.ts:643-645`: `...(draft.switchedAi === undefined ? {} : { switchedAi: draft.switchedAi }),` |
| spawn init, both call sites | `plannedShipInit` `spawn.ts:503-548`, used at `:705-720` and `:1075` |
| sun-skimmer write | `launchTradeShip` `traders.ts:283-284` |
| courier write | `addCourier` `traders.ts:321`, beside `added.mother.bounty = 0;` |
| cut record removed | `table.ts:223-227` |

The world already validates and stores `heatInsulation` (`src/sim/world/world.ts:1061-1066`, `:1261`). The arriving trader's chance draws from the `sunskim` stream, so no other ship's draws shift.

### `src/sim/world/view.ts`, `view-impl.ts` (30-07)

`heatInsulation(id)` copies `fuel(id)` (`view-impl.ts:1122-1124`): `return world.store.get(id)?.fuel ?? 0;`. `randomSpatial(random)` copies `locationFromLayout` (`:455-463`), exactly one draw of the caller's stream:

```ts
const rng = createRngState(Math.floor(random() * 4_294_967_296));
return locationByCode(rng, bodies ? code : "WITCHPOINT", layout).position;
```

`randomSpatial(rng, maxLength, maxTries)` exists in `src/sim/world/placement.ts:77` and returns a `Sample`: take `.position`. The interface doc must state the one draw, as `view.ts:336-352` does.

### `src/sim/ai/priority/*` (30-07)

**Conditions** (`conditions-route.ts:184-188`); the stubs are at `:190-198` and `:228-236`, the registry at `:340-343` stays:

```ts
export function conditionMainPlanetNearby(ctx: AiContext): boolean {
  const planet = mainPlanetBody(ctx);
  if (planet === undefined) return false;
  return distance(ctx, planet.id) < planet.radius * PLANET_RADII;
}
```

`ctx.view.sun()` returns an id; read the body as `waypoints.ts:110` does. Fuel in light years: `fuelLy(ctx)` (`:53-56`).

**Configurations** (`configurations.ts:533-538`); stubs at `:670-689`:

```ts
if (planet === undefined) return;
headFor(ctx, planet.position, planet.radius * PLANET_APPROACH_RADII);
```

For the one random view draw, see `configurationSetDestinationToPirateLurk` (`configurations-pirate.ts:238-255`). Cruise speed: `helpers.ts:677`.

**Responses** (`responses.ts:974-976`): `reconsiderNow(ctx);`. The rows `:1071-1074` of `RESPONSE_CUTS` go; the table rows `:1145-1146` name the new functions instead of `cut`. `behaviours.ts:870-882` changes only its comment.

### `tools/ai-harness/*`, AI fixture, manifest (30-07)

The host answers a fact or records a miss (`ai-host.ts:2621-2626`); a recorded random vector follows this:

```ts
const at = facts.system.locations?.[String(code)];
return at === undefined
  ? miss(`system.locationFromCode(${String(code)}) (no location fact)`)
  : vec(at);
```

Scenario: copy `scenario({ id: "pirate/lurk", role, description, ticks, facts, draws })` (`ai-record.ts:3065-3072`). The replay view answers from the record and throws when the answer is missing (`tests/sim/ai/priority/replay.ts:619-634`).

Manifest rows after the port: a cut row has `fidelity`, `owner`, `reason` and `status: "cut"`; a port row has only `status: "port"` (see `configurationSetDestinationToPirateLurk`, `:3834-3847`). `shipScoopedFuel` (`:1550-1563`) follows `shipScoopedOther` (`:1564-1572`): an owner plan and a producer file.

## Tests

| Test | Copy the setup from | Notes |
|---|---|---|
| `heat.test.ts` (new) | `tests/sim/npc/injector.test.ts:192-222` | expected values come from Oolite's logged temperatures (RESEARCH 1.5), never from the kernel |
| `heat.property.test.ts` (new) | `tests/sim/combat/stellar.property.test.ts:1-140` | `hostileArb` (`:45-56`) with NaN and infinities; "should never throw ..." |
| `heat-death.test.ts` (new) | `tests/sim/combat/stellar.test.ts:73-135` | `describe.each(BODIES)`, `flyingAt(outside(body, d))`, `deathsIn(events)`; jump tick case at `:203`; run through `stepSim` until dead |
| `npc-heat.test.ts` (new) | `stellar.test.ts:283-298` | exactly `shipDestroyed` with `killer: NO_ENTITY`, then `entityRemoved`; "not on a tick that did not step the world" at `:366` |
| `sun-skim.test.ts` (new) | `stellar.test.ts` harness; `tests/helpers/scoop-scenario.ts` (`workingScoop` `:44`, `scoopOptions` `:52`) | also two units never in one tick |
| router case `fuelScooped` | `tests/app/session/event-router-scoop.test.ts` for the setup, `event-router-bounty.test.ts` for the profile write | `none` for the flows not under test |
| new facts | `tests/app/session/step-options.test.ts:200-331` | describe per builder function plus "leaves the key out when no facts are given" (`:326`); the scoop has no test there |
| `sustain` | `tests/hud/messages.test.ts:142-268` | `queue.rows(10, 2); queue.displayCountdown("W 15", 1); expect(queue.rows(10, 2)).toEqual([...])`; bad input `:249`, clear `:259` |
| `heat-warning.test.ts` (new) | `tests/app/session/render-driver.test.ts` | include the warning beside a running jump countdown; not read for this map beyond its existence |
| `scoop-indicator.test.ts` (new) | `tests/hud/clock-lines.test.ts:226-238` | `recordModel(modelOf(undefined, { aegis: "dockingRange" }))`, then count fills by colour |
| HUD element count, eleven to twelve | - | `tests/ui/hud-model.test.ts:117-118, 434-438, 546-549`, `tests/e2e/hud.spec.ts:130`; layout position case `hud-model.test.ts:776-790` |
| planet-only altitude | `tests/hud/altitude-bar.test.ts:43-74` | `barAtAltitude`; add a place near the sun |
| hints | `tests/app/hints.test.ts:255-300` | table row `{ id, key, quiet, fires }`; also `hintGauges(undefined)` `:233-242` and the order test `:349-360` |
| F3 sale, damage, repair | `tests/sim/player/outfitting.test.ts:104-119, 1596-1640` | `tests/ui/station-outfitting.test.ts:467-493` says "not listed yet" today |
| cause lines | `tests/ui/game-over.test.ts:396-406` | `:408-419` keeps only heat without a culprit |
| jump allowed after skimming | `tests/sim/hyperspace.test.ts` | extend the existing fuel refusal case |
| insulation writes | `traders.oracle.test.ts:564-581` | "keeps heat insulation a cut" turns into the values; also `plan.oracle.test.ts:229-235` |
| view members | `tests/sim/world/view.test.ts:91-144, 2436-2500` | `VIEW_MEMBERS` plus a counting source: exactly one draw |
| ported conditions, destinations, responses | `conditions-route.replay.test.ts:250-263, 587-630`; `configurations.replay.test.ts:545-582`; `configurations.property.test.ts:42-107`; `behaviours.replay.test.ts:351-366`; `behaviours.property.test.ts:87`; `responses.property.test.ts:84-89`; `behaviours-pirate.replay.test.ts:447-455` | take the names out of `UNREACHED`; the "always false" cases become recorded answers |
| `sun-skim.scenario.test.ts` (new) | `tests/sim/ai/scenarios/departures.scenario.test.ts:1-30, 248-282` | `aiWorldTwin()`, `parkPlayer(twin)`, `runTwin(twin, TICKS, (run) => run.removedAt.has(id))` from `tests/helpers/ai-world.ts` |
| `heat-cadence.test.ts` (new) | `tests/sim/world/stellar-cadence.test.ts:94, 158, 221` | scenario class, hash equal at 30, 60 and 144 Hz. `tests/sim/v6-player-cadence.test.ts:210-222` ("no step rewrote them") must change in 30-01, because the step now writes the air factor |

### Guards

| Guard | Change | Plan |
|---|---|---|
| `tests/guards/v25-seams-tripwire.test.ts` | retire rule (a) only (Read First 14) | 30-03 |
| `tests/guards/player-heat-fuel-persistence-tripwire.test.ts` | allow the new writer in `ALLOWED` (`:47-57`) or retire it; the todo path (`:67-68`) follows the todo to `completed/` | 30-01, 30-04 |
| `tests/guards/damaged-equipment-in-use.test.ts` | doc `:34-38` shows the wording for a clause that "lives in `providesCargoScoop` beside the lists and is tested there, not deferred"; pins `:68-71` | 30-03 |
| `tests/guards/ai-reachability.test.ts` | `:902-920` uses `behaviourSunskim` as its sample of a cut: choose another one; the doc sample `:272` stays true | 30-07 |
| `player-death-producer`, `ship-hit-consumers`, `hull-wear-tripwire` | stay green unedited (D-10) | all |

## Shared Patterns

### Hash re-pin comment
**Source:** `tests/app/session/tick-parity.test.ts:763-774`, browser twin `tests/e2e/traffic.spec.ts:474-477`
**Apply to:** 30-01, 30-06, 30-07

```ts
 * Re-pinned in plan 26.1-04, Task 3, from "d12b7c97" to "f454d865". Cause, measured by switching each
 * change of the plan off on its own: ... Diffing the
 * world text at N against the D-09-off run: ... no other field or line moves ...
 * The browser row follows it.
```

Required parts: plan, old and new value, the cause measured by switching changes off, the lines that moved, and that none else did.

| Pin | Node | Browser copy |
|---|---|---|
| `HASH_60_AFTER_KILL` `9c90e249` | `tick-parity.test.ts:1262` | `combat.spec.ts:140` |
| `DAMAGE_HASH_60_AFTER_KILL` `62b24238` | `tick-parity.test.ts:1641` | `combat.spec.ts:176` |
| `POPULATED_AI_HASH` `f454d865` | `tick-parity.test.ts:774` | `traffic.spec.ts:477` |
| `REPOP_HASH` `647b38b4`, `PLAIN_HASH` `c38eece1` | `repop-session.test.ts:116, 120` | `repopulation.spec.ts:43` (first only) |
| frozen records | `flight-start-parity.test.ts:178, 213, 312, 352` | - |

Which pin moves in which plan: RESEARCH 3.3 and D-13.

### Fail closed on malformed numbers
**Source:** `shields.ts:166`, `stellar.ts:119-125`, `hud-model.ts:377`
**Apply to:** every new kernel, HUD value and hint. A non-finite input gives no damage, no heat, no pulse and no hint, and never throws.

### Absent option means today's behaviour
**Source:** `step.ts:195-201`, `step-options.ts:496`, `groups.ts:195-205`
**Apply to:** the new step facts, HUD options and draft fields. It keeps the frozen acceptance harness and old fixtures valid.

### Comment style
**Source:** any file above. A doc comment names the Oolite file and lines, then the divergence and the decision id. Test headers say that the expected values come from Oolite's rule, not from the code.

## FIDELITY and CHANGELOG rows

The highest id in use is E-412: **new rows start at E-413**, shared out in advance between plans that run side by side (30-01 with 30-02, 30-05 with 30-06). Form: five columns (Mechanic, Wegolite, Oolite (7437f22), Fidelity, Excerpt) as in E-411 (`FIDELITY.md:403`), plus a section `### E-NNN src/Core/<file>.m:a-b` with a verbatim quote from `git show 7437f22:<path>` in `/home/opencode/git/oolite`. `tests/contract/fidelity.test.ts` checks the document. A moved function also moves the `src/...:line` of existing rows (E-45 and E-46 point into `shields.ts`).

| Row | Change | Plan |
|---|---|---|
| E-45 (`:65`) | hit heat divided by live insulation; new line number | 30-01, 30-03 |
| E-46 (`:66`) | the divergence "external temperature is 0 and the sun branch is not ported" ends; PROJECT.md's D-05 decision is superseded | 30-01 |
| E-175 (`:218`) | the two new cause lines; heat no longer reads "Destroyed" | 30-01 |
| E-247 (`:291`) | read it: it speaks of a cabin bar flash | 30-01 |
| E-196 (`:262`) | "no NPC cabin heats until Phase 30" ends | 30-06 |
| initial population cuts (`:267`), E-396 (`:386`) | the insulation half goes | 30-06 |
| E-321 (`:241`, section `:3474`) | closes | 30-07 |
| new | indicator; `sustain` and the skim text; warning; hints; partial fuel unit at docking; pods and plates not heated; inheritance rules unreachable; burning escorts | by plan |

CHANGELOG, under `[Unreleased]`: plain sentences for players, in the same commit, for example "The planet and the sun are solid: flying into either destroys your ship, and ...".

## No Analog Found

Every file has an analog. These four parts of them have only a partial one or none; take the design from RESEARCH:

| Part | File | What is missing | Use |
|---|---|---|---|
| A renewed, lasting message row | `src/render/hud/messages.ts` | nothing renews a row; the countdown overwrites the bottom one | RESEARCH 10.2 |
| A warning with two levels (128, armed again below 120) | `src/app/session/render-driver.ts` | no such flag exists in the app | RESEARCH 10.3 |
| A pulsing alpha | `src/app/hud-model.ts`, `draw.ts` | `scannerFlashAt` only switches on and off | RESEARCH 9.1 |
| Two float32 temperature steps against logged values | `src/sim/combat/heat.ts` | the cabin is float64 today | RESEARCH section 6, "Code Examples" |

## Metadata

**Search scope:** `src/sim`, `src/app`, `src/render`, `src/ui`, `src/settings`, `tests`, `tools/ai-harness`, `FIDELITY.md`, `CHANGELOG.md`
**Method:** codebase-memory index `wegolite` for readiness and for coverage of 16 central source files (no recorded issue), then direct reads and `rg`. Every existing full path named here was checked with `git ls-files`.
**Not checked:** the content of `tests/app/session/render-driver.test.ts`; the fixture schema beyond `schema.ts:432`; which pins really move (RESEARCH measured that with a trial overlay); whether a line number survives an earlier plan of this phase.
**Pattern extraction date:** 2026-12-17

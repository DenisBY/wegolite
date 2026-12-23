// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The shared serialised-domain limits (FOUND-11, Round 4 consensus 4).
 *
 * This module is the single definition site of the limits that every writer of
 * an entity enforces: `spawnEntity` (plan 08-05), the ShipControl command
 * (plan 08-07), `sanitizeEntity` (plan 08-11) and `snapshotWorld` and
 * `parseWorldSnapshot` (plan 08-13). It has no imports. Every other module
 * imports these names from here and never declares or re-exports a constant
 * with the same value or meaning, so no second name (a sanitize- or
 * snapshot-prefixed alias, say) can drift from the one that spawn enforces.
 *
 * Changing any value changes what a world snapshot may hold, so it is a
 * snapshot-format change (a `WORLD_SNAPSHOT_VERSION` bump in plan 08-13). The
 * one recorded exception is D-11 (Phase 22): `MAX_WORLD_GROUPS` is a bound that
 * only widens and is not part of the hash, so it moved inside version 5.
 */

/**
 * The world-local cap on coordinates, radii, speeds, ranges and numeric AI
 * params. Deliberately wider than the 1e9 m bound of a player position (the
 * flight-start seam's, once format 6's saved-position bound).
 */
export const MAX_ENTITY_MAGNITUDE = 1e12;

/** The longest `specKey`, param key, string param or string array element. */
export const MAX_SNAPSHOT_STRING_LENGTH = 128;

/** The longest param array. */
export const MAX_SNAPSHOT_PARAM_LENGTH = 64;

/** The most own keys an AI params object may hold. */
export const MAX_AI_PARAMS_KEYS = 32;

/** The largest unsigned 32-bit integer: ids, ticks, counters, timers, seeds. */
export const MAX_UINT32 = 0xffffffff;

/**
 * The bound on `Math.abs(normSq - 1)` for a unit orientation at spawn, after
 * sanitize and in the snapshot parser.
 */
export const QUAT_UNIT_TOLERANCE = 1e-9;

/**
 * Below this squared norm sanitize treats an orientation as degenerate:
 * `normalize` of a subnormal norm does not land inside `QUAT_UNIT_TOLERANCE`
 * (`{ w: 1e-160, x: 0, y: 0, z: 0 }` renormalises to a squared norm of about
 * 1.0000111).
 */
export const MIN_QUAT_NORM_SQ = 1e-12;

/**
 * The energy a ship spawns with when its record or its caller names none
 * (Oolite `ShipEntity.m:291`, `max_energy` default 200.0).
 */
export const NPC_DEFAULT_MAX_ENERGY = 200;

/**
 * The energy recharge rate (energy per second) a ship spawns with when its
 * record or its caller names none (Oolite `ShipEntity.m:292`,
 * `energy_recharge_rate` default 1.0).
 */
export const NPC_DEFAULT_ENERGY_RECHARGE_RATE = 1;

/**
 * The largest `maxEnergy` (and so `energy`) a world entity may hold. Far above
 * every compiled NPC record (the largest is 250) and every Oolite ship; it only
 * keeps a corrupt value out of the hash. Changing it is a snapshot-format
 * change (a `WORLD_SNAPSHOT_VERSION` bump).
 */
export const MAX_ENTITY_ENERGY = 1e6;

/**
 * The largest `energyRechargeRate` a world entity may hold. Far above every
 * compiled NPC record (the largest is 4). Changing it is a snapshot-format
 * change (a `WORLD_SNAPSHOT_VERSION` bump).
 */
export const MAX_ENERGY_RECHARGE_RATE = 1e3;

/**
 * The largest magnitude of a steering rate or stick (`flightRoll`,
 * `flightPitch`, `stickRoll`, `stickPitch`, rad/s). Far above every Oolite
 * ship (the largest `max_flight_roll` and `max_flight_pitch` are below 5); it
 * only keeps a corrupt value out of the hash. Changing it is a snapshot-format
 * change (a `WORLD_SNAPSHOT_VERSION` bump).
 */
export const MAX_STEER_RATE = 1e3;

/**
 * The smallest resolved `accuracy` (`ShipEntity.m:1126-1143` clamps
 * `setAccuracy:` into this range). The unresolved sentinel (-100,
 * `ACCURACY_UNRESOLVED` in `../npc/state.ts`) is the only legal value below it.
 * Changing it is a snapshot-format change.
 */
export const MIN_ACCURACY = -5;

/** The largest resolved `accuracy`. Changing it is a snapshot-format change. */
export const MAX_ACCURACY = 10;

/**
 * The largest `frustration`. Oolite resets it at 10 to 15 seconds
 * (`ShipEntity.m:3874-3933`); this only keeps a corrupt value out of the hash.
 * Changing it is a snapshot-format change.
 */
export const MAX_FRUSTRATION = 1e6;

/**
 * The largest `escortSlot`: Oolite's `MAX_ESCORTS` is 16, so slots run 0 to 15.
 * Changing it is a snapshot-format change.
 */
export const MAX_ESCORT_SLOT = 15;

/**
 * The tracking curve keeps exactly this many samples when it exists
 * (`startTrackingCurve` and `updateTrackingCurve`, `ShipEntity.m:5412-5489`);
 * `trackingCount` is 0 or this value. Changing it is a snapshot-format change.
 */
export const TRACKING_SAMPLES = 4;

/**
 * The largest magnitude of one component of `Entity.velocity` (m/s). Far above
 * the fastest compiled `max_flight_speed` (1000); it only keeps a corrupt value
 * out of the hash. Changing it is a snapshot-format change (a
 * `WORLD_SNAPSHOT_VERSION` bump).
 */
export const MAX_ENTITY_VELOCITY = 1e4;

/**
 * The largest `weapon.temperature`. Oolite's `NPC_MAX_WEAPON_TEMP` is 256
 * (`ShipEntity.h:116`); this only keeps a corrupt value out of the hash.
 * Changing it is a snapshot-format change (a `WORLD_SNAPSHOT_VERSION` bump).
 */
export const MAX_WEAPON_TEMPERATURE = 1e3;

/**
 * The most cargo capsules an entity may hold: Oolite caps a spawned hold at 200
 * (`ShipEntity.m:7337`). Changing it is a snapshot-format change (a
 * `WORLD_SNAPSHOT_VERSION` bump).
 */
export const MAX_ENTITY_CARGO = 200;

/**
 * The most queued dumps an entity may hold (plan 24-12), a safety limit against
 * a hostile snapshot: Oolite queues delayed calls without a bound. No reachable
 * state comes near it. The one caller is a trader's pay-off
 * (`behaviourPayOffPirates`, `oolite-priorityai.js:3455-3462`), which dumps once
 * per demand and queues at most 24 later calls, because a demand is at most 25
 * pods (the largest compiled `maxCargo` is 250). The calls drain one per 0.75 s,
 * so 256 of them would need eleven demands paid within 18 s.
 */
export const MAX_NPC_DUMP_QUEUE = 256;

/**
 * The most energy the main station holds (`shipdata.plist:1732`, `max_energy`
 * 25000). The station only absorbs hits (Phase 18). A format bound: changing it
 * is a snapshot-format change (a `WORLD_SNAPSHOT_VERSION` bump).
 */
export const STATION_MAX_ENERGY = 25000;

/**
 * The most energy a navigation or witchpoint buoy holds (the buoy template,
 * `shipdata.plist:1021`, `max_energy` 250). A format bound: changing it is a
 * snapshot-format change (a `WORLD_SNAPSHOT_VERSION` bump).
 */
export const BUOY_MAX_ENERGY = 250;

/**
 * The energy a navigation or witchpoint buoy regains per second (the buoy
 * template, `shipdata.plist:1018`, `energy_recharge_rate` 2), up to
 * `BUOY_MAX_ENERGY` and only while the buoy is alive (Phase 18, CBT-17).
 */
export const BUOY_ENERGY_RECHARGE_RATE = 2;

/**
 * The most energy a buoy's frangible subentity holds (Phase 18, PD-01): Oolite's
 * default `max_energy` (`ShipEntity.m:291`), because the subentity's shipdata
 * record sets none. A format bound: changing it is a snapshot-format change.
 */
export const BUOY_SUBENTITY_MAX_ENERGY = 200;

/**
 * A buoy subentity's recharge, energy per second (Phase 18, PD-01): Oolite's
 * default `energy_recharge_rate` (`ShipEntity.m:292`), because the
 * subentity's shipdata record sets none. It recharges only while attached
 * (above 0) and while its buoy is alive.
 */
export const BUOY_SUBENTITY_RECHARGE_RATE = 1;

/**
 * The largest magnitude of one component of a buoy's offset from its layout
 * position (m, Phase 18, PD-02). A buoy pushed at `MAX_ENTITY_VELOCITY` brakes
 * at 500 m/s^2, so it travels at most 1e8 / 1000 = 1e5 m; this is ten times
 * that, and only keeps a corrupt value out of the hash. A format bound:
 * changing it is a snapshot-format change.
 */
export const MAX_BUOY_OFFSET = 1e6;

// ---------------------------------------------------------------------------
// The v5 entity field set (FOUND-20, pitfall C2): one snapshot bump, 4 to 5.
// Every bound is a format bound that only keeps a corrupt value out of the hash;
// changing one after Phase 21 is an owner amendment, never a quiet second bump.

/**
 * The largest `Entity.bounty`: an integer 0 to 65535. Oolite keeps a ship's
 * bounty as an `OOCreditsQuantity` (`ShipEntity.h:289`) set from the record's
 * `bounty` key or by the populator (`oolite-populator.js:1413-1445`,
 * `:1541-1544`, `:1569`), whose in-scope values stay in the hundreds at most;
 * the cap only keeps a corrupt value out of the hash. Changing it is a
 * snapshot-format change.
 */
export const MAX_BOUNTY = 65535;

/**
 * The longest `Entity.role`, a resolved Oolite role such as `trader` or
 * `police-witchpoint-patrol` (24 characters, the longest in-scope role).
 * Roles are lower-case letters, digits, hyphens and underscores
 * (`ROLE_PATTERN`).
 */
export const MAX_ROLE_LENGTH = 32;

/**
 * What a role string may hold: lower-case letters, digits, hyphens and
 * underscores, the first character not an underscore. The underscore is
 * Oolite's `defense_ship` (`StationEntity.m:1418`, plan 25-14); a leading
 * one is refused, so no role reads as `__proto__`. Every role that matched
 * before still matches.
 */
export const ROLE_PATTERN = /^(?:[a-z0-9-][a-z0-9_-]*)?$/;

/**
 * The longest commodity key in `Entity.podCommodity`: the generated commodity
 * keys (`src/content/generated/commodities.json`) are lower-case letters,
 * digits and underscores (`COMMODITY_KEY_PATTERN`), far shorter than this.
 */
export const MAX_COMMODITY_KEY_LENGTH = 64;

/**
 * What a commodity key may hold: lower-case letters, digits and underscores,
 * never the prototype name `__proto__`. That is the one such name the character
 * class admits, so a later lookup keyed by the value cannot reach
 * `Object.prototype` (phase 21 security audit note 2).
 */
export const COMMODITY_KEY_PATTERN = /^(?!__proto__$)[a-z0-9_]*$/;

/**
 * The most units in one pod (`Entity.podAmount` and a held pod's amount,
 * Phase 24, D-02): 1,000,000 g, the largest amount one pod may hold, which a
 * player pod reaches once plan 24-04 loads gram goods into pods (Oolite's
 * `GRAMS_PER_POD`, `PlayerEntity.h:1296`). Oolite's largest drawn amount (34,
 * `Universe.m:3990-3994`) is unaffected: `podAmountOf` in `debris.ts` never
 * draws above it. The bound keeps a corrupt value out of the hash; the entity
 * sanitizer, the world snapshot reader, the spawn gate and `sanitizeCombat`
 * all read this one constant.
 */
export const MAX_POD_AMOUNT = 1_000_000;

/**
 * The most fuel a ship may hold (`Entity.fuel`, tenths of a light year):
 * Oolite reads it with `oo_unsignedShortForKey:@"fuel"` (`ShipEntity.m:555`),
 * an unsigned 16-bit value.
 */
export const MAX_SHIP_FUEL = 65535;

/**
 * The largest galaxy-local system index (`Entity.homeSystem` and
 * `Entity.destinationSystem`; -1 means unset). A galaxy holds 256 systems.
 */
export const MAX_SYSTEM_INDEX = 255;

/** The "unset" value of `Entity.homeSystem` and `Entity.destinationSystem`. */
export const NO_SYSTEM_INDEX = -1;

/**
 * The longest per-facing weapon type key in `Entity.weaponTypes`: an
 * `EQ_WEAPON_*` equipment key (`WEAPON_TYPE_PATTERN`); the longest in the
 * catalogue, `EQ_WEAPON_MILITARY_LASER`, is 24 characters.
 */
export const MAX_WEAPON_TYPE_LENGTH = 32;

/** What a weapon type key may be: `EQ_WEAPON_` then upper-case letters, digits, underscores. */
export const WEAPON_TYPE_PATTERN = /^EQ_WEAPON_[A-Z0-9_]+$/;

/**
 * The largest fuel accumulator (D-07, Phase 27): Oolite's per-ship
 * `fuel_accumulator`, one value per ship that the NPC injector burn, the sun
 * skim (Phase 30) and the player's accumulator (plan 27-04) all share. It
 * starts at 1.0 for a ship (`ShipEntity.m:557`) and at 0.0 for the player
 * (`PlayerEntity.m:1885`), and wraps from below 0 by adding 1.0 while the
 * afterburner runs (`ShipEntity.m:5845-5852`), so an NPC's stays in 0 to 1.
 * 0 is the lower bound here for the player too: the burn and the leak add 1 for
 * each unit of fuel they take while the value is below 0 and fuel is left
 * (`PlayerEntity.m:2775-2780`, `:2802-2812`). Oolite's own value can rest below
 * 0 in one case, when an update takes more than the tank still holds (a leak of
 * more than one unit, say) and the tank runs dry; the bound cuts that to 0.
 */
export const MAX_FUEL_ACCUMULATOR = 1;

// ---------------------------------------------------------------------------
// The v5 world-level records and the player's standing (FOUND-20, plan 21-06).
// They land inside snapshot version 5 as optional keys omitted when pristine,
// never as a second bump; every bound only keeps a corrupt value out of the hash.

/**
 * Oolite's `ALERT_CONDITION_*` values (`ShipEntity.h:169-172`; "numerical values
 * are available to scripts and shaders"): docked 0, green 1, yellow 2, red 3.
 * `World.station.alert` holds one of them; a fresh station is green.
 */
export const STATION_ALERT_DOCKED = 0;
/** The pristine `World.station.alert` (`ALERT_CONDITION_GREEN`). */
export const STATION_ALERT_GREEN = 1;
export const STATION_ALERT_YELLOW = 2;
export const STATION_ALERT_RED = 3;

/**
 * `STATION_DELAY_BETWEEN_LAUNCHES` (`StationEntity.h:43`), 6 s, in ticks: how
 * long a launch or a docking holds the station's next launch
 * (`World.station.launchBlockedUntil`). Here, not in `./departure.ts`, so that
 * `./debris.ts` (a pod or plate docking) and `./departure.ts` (which weighs
 * debris in the launch occupancy test) need no import of each other.
 */
export const LAUNCH_DELAY_TICKS = 720;

/**
 * The most ships the main station records as launched (`World.station.launched`,
 * an integer 0 to 255; Oolite's `STATION_MAX_POLICE` is 8, `StationEntity.h:41`,
 * the police cap, and launches are counted per station visit). A format bound.
 */
export const MAX_STATION_LAUNCHED = 255;

/**
 * The most defence targets (`World.station.marks`, entity ids) the station
 * holds: the offenders it marked and every ship it defends against, whatever
 * its bounty. A format bound: Oolite's `defenseTargets` holds at most 24
 * (`MAX_TARGETS`), a cap that belongs to the writer, and its
 * `STATION_MAX_POLICE` is 8 (`StationEntity.h:41`); this bound is four times
 * the police cap.
 */
export const MAX_STATION_MARKS = 32;

/**
 * The most queued police, defence and patrol launches (`World.station.pending`,
 * plan 25-12; the patrol kind from plan 26-07): Oolite's `STATION_MAX_POLICE`
 * (8, `StationEntity.h:41`), the cap on the ships the station launches at
 * once. Queued traffic never counts against it, so traffic never refuses a
 * police launch. A format bound.
 */
export const MAX_STATION_PENDING = 8;

/**
 * The most queued traffic launches of the repopulator (`World.station.pending`,
 * plan 26-07), beside the `MAX_STATION_PENDING` entries of the other kinds:
 * the scale of the `launchingQueueLength` test of `_launchReady`
 * (`oolite-populator.js:2639-2653`). Oolite's queue has no cap; plan 26-09,
 * where the queueing refuses at this bound, records the divergence row.
 */
export const MAX_STATION_TRAFFIC_PENDING = 16;

/**
 * The most groups `World.groups` holds: 256, equal to `MAX_ENTITIES`
 * (`ids.ts`). Oolite's `ShipGroup` is a set of ships with a leader, and a group
 * record always has at least one live ship, because `pruneEmptyGroups`
 * (`world.ts`, run by `commitWorld`) removes the record once its group has no
 * live member. The count of records can therefore never exceed the live dynamic
 * entities, whose cap is `MAX_ENTITIES`, so this bound equals the cap and never
 * triggers, for Phase 22's populator and for the later phases that create
 * groups (23 launches, 25 police, 26 repopulation). It is a literal because
 * this file takes no imports; `tests/sim/world/groups-prune.test.ts` pins the
 * equality. D-11 (owner, 2026-11-26) raised it from 128 as an amendment inside
 * snapshot version 5.
 */
export const MAX_WORLD_GROUPS = 256;

/**
 * The fight the population reserve covers: kills whose debris is all live.
 * D-06 (plan 22-10): "a fight" is four kills with every piece of their debris
 * in the world (pods and plates never expire, D16-06). Plan 22-12's census must
 * show that no committed system reaches `POPULATION_ENTITY_LIMIT`; if one does,
 * 22-12 lowers this toward 1 and records it, and below one kill's worth it stops
 * for the owner.
 */
export const POPULATION_RESERVE_KILLS = 4;

/**
 * The entities the initial populator leaves free for debris: the smallest
 * multiple of 8 at or above
 * `(MAX_ENTITIES - floor(0.95 * MAX_ENTITIES)) + POPULATION_RESERVE_KILLS * W`,
 * where `MAX_ENTITIES - floor(0.95 * MAX_ENTITIES)` is 13, the headroom above
 * which debris itself stops spawning (`DEBRIS_ENTITY_LIMIT`, 243.2), and `W` is
 * the most debris entities one kill releases.
 *
 * Oolite has no cap at population time (its `UNIVERSE_MAX_ENTITIES` is 2048 and
 * the initial population stays far below it); Wegolite's store holds 256, so a
 * fight in a populated system would starve its own debris without a reserve.
 *
 * Measured, not guessed (`tests/sim/world/population/debris-reserve.test.ts`
 * recomputes it and fails if this literal drifts): W is 21, found by killing
 * all 31 catalogue records at their largest cargo (capped at
 * `MAX_ENTITY_CARGO`) through the production kill path over 400 world seeds
 * each in an otherwise empty world. The record that gives it is the anaconda
 * (hull mass 437,686.9 kg, so 2.92 alloys: up to 15 pods (`POD_LIMIT`) with 200
 * capsules, up to 4 wrecks (`floor(u * (n + 2))` for n below 3) and up to 2
 * plates); W equals the analytic ceiling of those rules. 13 + 4 * 21 = 97,
 * rounded up to the next multiple of 8: 104.
 *
 * A literal because this file takes no imports; the test pins the sum
 * `POPULATION_ENTITY_LIMIT === MAX_ENTITIES - POPULATION_DEBRIS_RESERVE`.
 */
export const POPULATION_DEBRIS_RESERVE = 104;

/**
 * The most live entities the initial populator takes a world to: 256
 * (`MAX_ENTITIES`) minus `POPULATION_DEBRIS_RESERVE`. A group that does not fit
 * under it is skipped whole (D-05), and population continues with the next
 * group in engine order.
 */
export const POPULATION_ENTITY_LIMIT = 152;

/**
 * The most entities the repopulator takes a world to (D-01, Phase 26): the live
 * ones, plus the traffic and patrol launches waiting in the station's queue. A
 * group that would cross it is not created, and nothing in the world is
 * removed to make room (PROJECT.md "Repopulation ceiling (D-01, Phase 26)").
 * The station's police and defence launches are outside it.
 *
 * At `POPULATION_ENTITY_LIMIT`, kept by the owner (2026-12-11) after plan
 * 26-13's soak (`248aa2ac`, docs/PERFORMANCE.md): with a kill every two minutes
 * for an hour, the full anarchy Onisqu peaked at 137 live and refused no group.
 * The busier Dizaoner peaked at 168, debris included, and refused 8 of 35.
 * Oolite has no such ceiling (its universe holds 2048 entities).
 */
export const REPOPULATION_ENTITY_LIMIT = 152;

/**
 * The largest `PlayerCombatState.standing.kills`: Oolite keeps the kill tally
 * as an unsigned 32-bit count (`PlayerEntity` `ship_kills`).
 */
export const MAX_KILL_TALLY = MAX_UINT32;

/**
 * The most AI events one world tick dequeues or delivers inline (Phase 23 D-16,
 * D-21). Every in-phase drain of a tick draws from this one budget: the drain
 * before the thinks, the drain after each think of a module that declares
 * `drainAfterThink`, the drain after the thinks and `drainAiEventsNow` inside
 * `resolveShots`; so does every inline self-delivery (D-21). An event past it
 * is dropped and counted in `World.aiDropped`, never delivered late and never
 * thrown. The remainder lives in the transient `World.aiTickBudget`, which
 * `stepWorld` resets to this value at the start of each tick. Not a snapshot
 * limit: no snapshot holds it, so changing it is no format change.
 *
 * Derivation (2^14 = 16384):
 *
 * - At least 3 x 4096 = 12288, the most a tick could dequeue before D-16 (the
 *   drains before and after the thinks and `drainAiEventsNow`, each capped at
 *   `MAX_AI_EVENTS_PER_DRAIN` = 4096, which `step.ts` keeps). A world with no
 *   `drainAfterThink` module therefore never meets this budget before a drain
 *   cap, so no Phase 14 or 17 world moves, whatever its load.
 * - A help fan-out of a group that fills the store (`MAX_ENTITIES` = 256)
 *   reaches each ship at most twice, once as a group member and once as a
 *   member of a separate escort group (`ShipEntityAI.m:332-345`): 512 events.
 * - A 60-ship distress storm, every ship broadcasting to the 59 others in one
 *   tick, is 60 x 59 = 3540 events (23-RESEARCH "Security Domain").
 * - Both together with their first round of replies (3540 + 512, twice) is
 *   8104, well inside; the slack covers the per-think drains, which re-run up
 *   to `MAX_AI_EVENT_PASSES` passes each.
 */
export const MAX_AI_EVENTS_PER_TICK = 16384;

/**
 * The deepest inline self-delivery (Phase 23 D-21): an event a running
 * `drainAfterThink` module addresses to its own ship is delivered inline, at
 * the post, on the caller's context, while fewer than this many inline
 * deliveries of that ship are running. At 1, an inline handler's own self
 * events go to the queue, and the per-think drain delivers them after the
 * think. Every inline delivery also spends one unit of
 * `MAX_AI_EVENTS_PER_TICK`.
 */
export const MAX_AI_INLINE_DEPTH = 1;

// ---------------------------------------------------------------------------
// The v6 field set (FOUND-21, D-06): one snapshot bump, 5 to 6. Every v6 bound
// is declared here, by plan 27-02, so the later plans of Phase 27 add their
// fields without editing this file. Each is a format bound that only keeps a
// corrupt value out of the hash; changing one after Phase 27 is an owner
// amendment, never a quiet second bump.

/**
 * The hottest `Entity.temperature`: a sanity bound, like `MAX_ENTITY_ENERGY`.
 * Oolite's `ship_temperature` is an unbounded `GLfloat` that starts at
 * `SHIP_MIN_CABIN_TEMP` (`ShipEntity.m:209`); Phase 30 heats ships near the sun
 * past `SHIP_MAX_CABIN_TEMP` (256) before heat damage kills them, far below this.
 */
export const MAX_SHIP_TEMPERATURE = 1e6;

/**
 * The pristine `Entity.heatInsulation`: Oolite's `heat_insulation` default for a
 * ship without a heat shield (`ShipEntity.m:697`; 2.0 only with
 * `EQ_HEAT_SHIELD`). No NPC record fits a heat shield and no roster record
 * authors `heat_insulation`, so every compiled NPC record carries this value
 * (plan 27-07). Not the same constant as `PLAYER_HEAT_INSULATION` in
 * `src/sim/combat/constants.ts` (`PlayerEntity.m:1531`), the player's own
 * insulation of the same value 1: this is an entity's spawn default, that is
 * the player's insulation, which Phase 30 derives from the installed
 * equipment. The two diverge then, so neither replaces the other.
 */
export const DEFAULT_HEAT_INSULATION = 1;

/**
 * The least `Entity.heatInsulation`: the floor Oolite's script setter applies
 * (`OOJSShip.m:1442-1446`, `fmax(fValue, 0.125)`). The smallest stock authored
 * value is 0.2 (the alloy, `shipdata.plist:181`). Every heat term divides by the
 * insulation, so the floor also keeps a divisor of 0 out of Phase 30.
 */
export const MIN_HEAT_INSULATION = 0.125;

/**
 * The largest `Entity.heatInsulation`: the largest value Oolite writes, the
 * wreck's `setHeatInsulation:1.0e7` (`Universe.m:5515`). Stock shipdata reaches
 * 10000 (the cinders, `shipdata.plist:1175-1197`).
 */
export const MAX_HEAT_INSULATION = 1e7;

/**
 * The most escape pods one ship launches: Oolite caps `n_pods` at 65
 * (`ShipEntity.m:10821-10823`, "maximum of 64 passengers"). Plan 27-03's
 * launched-pod count reads it.
 */
export const MAX_ESCAPE_PODS = 65;

/**
 * The largest byte of a crew member's seed: Oolite's `Random_Seed` bytes a to f,
 * each `Ranrot() & 0xff` (`OOCharacter.m` `randomCharacterWithRole:`).
 */
export const MAX_CREW_SEED_BYTE = 255;

/**
 * The insurances a crew member can hold, in whole credits, and the only ones a
 * loaded record may carry (plan 32-02, T-32-04: a tampered save cannot set an
 * arbitrary payout). 0: `basicSetUp`'s default and index 0, a trader's index
 * 0, a slave and a thargoid (`OOCharacter.m:199, 237, 282, 286`); 25: a miner
 * and a passenger's index 0 (`:261, 268`); 125, 250 and 500: the indexes 1 to
 * 3 of `basicSetUp`, a trader and a passenger (`:204-210, 240-246, 271-277`),
 * a police officer's 125 (`:257`) and a hunter's 500 (`:253`). Only a
 * scripted character's `insurance` key sets another value (`:443`), and
 * Wegolite runs no character scripts.
 */
export const CREW_INSURANCE_VALUES: readonly number[] = Object.freeze([
  0, 25, 125, 250, 500,
]);

/**
 * The largest legal status of a crew member (an `int`, `OOCharacter.h:40`).
 * At launch each crew member takes `[self legalStatus] | [ch legalStatus]`
 * (`ShipEntity.m:10831-10832`), a bitwise OR of the ship's legal status (its
 * bounty, at most `MAX_BOUNTY`) and the character's own. `MAX_BOUNTY` is
 * 2^16 - 1, so the OR of two values in range stays in range; that is why the
 * crew bound equals the bounty bound, and it is named so the equality is a
 * stated reason and not a reuse by accident.
 */
export const MAX_CREW_LEGAL_STATUS = MAX_BOUNTY;

/**
 * The largest air resistance factor: Oolite clamps `airResistanceFactor` to
 * 0..1 (`OOClamp_0_1_f`, `OOPlanetEntity.m:568`). Plan 27-04's player field
 * reads it.
 */
export const MAX_AIR_RESISTANCE_FACTOR = 1;

/**
 * An NPC's fuel accumulator at spawn: Oolite sets `fuel_accumulator = 1.0` for
 * every ship at setup (`ShipEntity.m:557`); the player starts at 0.0
 * (`PlayerEntity.m:1885`, plan 27-04). Plan 27-03 reads it.
 */
export const NPC_START_FUEL_ACCUMULATOR = 1;

// ---------------------------------------------------------------------------
// The v7 field set (FOUND-23, D-09): one snapshot bump, 6 to 7. Every v7 bound
// is declared here, by plan 34-03, so plans 34-04 to 34-06 add their fields
// without editing this file. Each is a format bound that only keeps a corrupt
// value out of the hash; changing one after Phase 34 is an owner amendment,
// never a quiet second bump.

/**
 * The missile types an NPC's load and the player's rack may hold, as their
 * equipment keys: Oolite's standard missile and the E.C.M.-hardened one
 * (`equipment.plist:15` and `:278`), the two that `selectMissile` chooses
 * between for a ship without a `missile_role` (`ShipEntity.m:3433-3487`). The
 * cascade mine is deferred (REQUIREMENTS scope decision S2). They live here, and not in
 * `./ids.ts`, because `src/persistence` may import this file and not that one.
 */
export const MISSILE_KEYS = Object.freeze([
  "EQ_MISSILE",
  "EQ_HARDENED_MISSILE",
] as const);

/** One missile type of `MISSILE_KEYS`. */
export type MissileKey = (typeof MISSILE_KEYS)[number];

/** Whether `value` is one of `MISSILE_KEYS`, exactly as spelled there. */
export function isMissileKey(value: unknown): value is MissileKey {
  return (
    typeof value === "string" &&
    (MISSILE_KEYS as readonly string[]).includes(value)
  );
}

/**
 * The most missiles one ship holds (`Entity.missiles`): Oolite's
 * `SHIPENTITY_MAX_MISSILES` (`ShipEntity.h:79`), the cap on `max_missiles`
 * (`ShipEntity.m:326-330`).
 */
export const MAX_ENTITY_MISSILES = 32;

/**
 * The most pylons of the player's rack (D-10): Oolite's
 * `PLAYER_STARTING_MAX_MISSILES` (`PlayerEntity.h:285`). Plan 34-05's pylon
 * fields and plan 34-08's rack read it.
 */
export const MAX_PLAYER_PYLONS = 4;

/**
 * The most live E.C.M. blasts a world holds (plan 34-04's world list): 256,
 * equal to `MAX_ENTITIES` (`./ids.ts`). A blast lives 2 s
 * (`ECM_EFFECT_DURATION`, `OOECMBlastEntity.m:33`) and a ship may fire its
 * E.C.M. again after 0.5 s (`oolite-priorityai.js:416-433`), so four live
 * blasts per ship are legal and a small bound could be reached in play. It is a
 * literal because this file takes no imports;
 * `tests/sim/world/v7-hash.test.ts` pins the equality. Contract for the
 * producer (Phase 37): at the bound the launch point refuses the new blast and
 * reports it; the sanitizer's cut is for corrupt state only and never the rule
 * of play.
 */
export const MAX_ECM_BLASTS = 256;

/**
 * The pulses of one E.C.M. blast: Oolite's `ECM_PULSE_COUNT`
 * (`OOECMBlastEntity.m:34`). Plan 34-04's blast record reads it.
 */
export const ECM_BLAST_PULSES = 4;

/**
 * The slots of the player's target memory: Oolite's
 * `PLAYER_TARGET_MEMORY_SIZE` (`PlayerEntity.h:292`). Plan 34-05's field reads
 * it.
 */
export const PLAYER_TARGET_MEMORY_SIZE = 16;

/**
 * The most ticks the player's E.C.M. stays on: Oolite's `ECM_DURATION` of
 * 2.5 s (`PlayerEntity.h:271`) at the fixed 120 ticks per second. Plan 34-05's
 * field reads it.
 */
export const MAX_ECM_TICKS_LEFT = 300;

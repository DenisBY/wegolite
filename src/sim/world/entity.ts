// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The entity records of the world model (FOUND-11, D-04, D-06, D-07).
 *
 * A dynamic `Entity` is plain data: no class instance, no closure, no `Map`,
 * so a world holding entities can be hashed and snapshotted. The static bodies
 * (planet, sun, main station, both buoys) are `StaticEntity` records that
 * reference `SystemLayout` by key and copy no geometry (PITFALLS 17).
 */

import type { AiComponent } from "../ai/types.js";
import type { Facing } from "../combat/mounts.js";
import type { HoldPod } from "../economy/cargo.js";
import type { Quat, Vec3 } from "../math.js";
import type { SteerComponent } from "../npc/state.js";
import { DT } from "../time.js";
import type { CrewRecord } from "./crew.js";
import type { BehaviourId, EntityId, EntityKind, ScanClass } from "./ids.js";
import type { Body, SystemLayout } from "./layout.js";
import type { MissileKey } from "./limits.js";

/** Navigation state: what the entity is doing and where it is heading. */
export interface NavComponent {
  behaviour: BehaviourId;
  targetId: EntityId;
  destination: Vec3;
  desiredRange: number;
  desiredSpeed: number;
}

/** One uint32 stream state per `ENTITY_RNG_PURPOSES` entry (D-04). */
export interface EntityStreams {
  ai: number;
  combat: number;
}

/**
 * The weapon record of one entity (FOUND-18, D-07, D-16; FOUND-20). Phase 17
 * writes the leaves from world ticks, never from frame time.
 *
 * `temperature` is Oolite's `forward_weapon_temp` (`ShipEntity.h:303-304`).
 * Oolite keeps one temperature per facing and cools each of them
 * (`ShipEntity.m:2213-2218`, `:9930-9990`): `aftTemperature`, `portTemperature`
 * and `starboardTemperature` are `aft_weapon_temp`, `port_weapon_temp` and
 * `starboard_weapon_temp`, added to the format by FOUND-20. They are pristine
 * (0) for every ship until a later phase mounts and fires a non-forward weapon:
 * the converter's `STEERING_ASSUMED_ABSENT_KEYS` refusal still keeps aft, port
 * and starboard weapon types out of the catalogue until plan 21-05 lifts it,
 * and plan 21-12 wires the facings into the fire path.
 *
 * `lastShotTick` is the integer world tick of the last shot. 0 means "never
 * fired" (the first world tick is 1), and the fire gate must read 0 as ready
 * to fire (Oolite starts `shot_time` at a long-ago value), never as `tick - 0`
 * elapsed. It stays one value for all facings because Oolite's `shot_time` is
 * one timer (`ShipEntity.m:10463`). `missedShots` is Oolite's `_missed_shots`,
 * also one value.
 *
 * `loadedFacing` is Oolite's `currentWeaponFacing` (`ShipEntity.h`, set to
 * forward at init, `ShipEntity.m:211`): the facing whose weapon data the ship
 * holds loaded. Every fire attempt loads its own facing before the gate, with
 * `setWeaponDataFromType:` (`fireMainWeapon:` 10013-10014, `fireAftWeapon:`
 * 10051-10052), and nothing restores it: after an aft attempt the aft weapon
 * stays loaded, range and recharge included, until the next forward attempt
 * (Phase 23.1, CBT-19, plan 23.1-04). Wegolite writes it at the fire-queue
 * drain (`npcFireAttempt` in `../npc/fire.ts`), for every request that reaches
 * the gate. `currentAimTolerance` reads it (9777-9778). Pristine `"fore"`: a
 * forward-only ship never moves it, so it hashes and saves as before.
 */
export interface WeaponComponent {
  temperature: number;
  lastShotTick: number;
  missedShots: number;
  aftTemperature: number;
  portTemperature: number;
  starboardTemperature: number;
  loadedFacing: Facing;
}

/**
 * The per-facing weapon types (FOUND-20). Each facing is null (the ship takes
 * the record's compiled type) or an `EQ_WEAPON_*` key that overrides it.
 * `EQ_WEAPON_NONE` is distinct from null: it removes a weapon the record
 * authored, as the populator's `_setWeapons` may
 * (`oolite-populator.js:2217-2272`).
 */
export interface WeaponTypes {
  fore: string | null;
  aft: string | null;
  port: string | null;
  starboard: string | null;
}

/**
 * The merchantman cargo kinds (FOUND-20): the index stored in `Entity.cargoKind`
 * (0 = unset), mapped to Oolite's `OOCargoFlag` (`OOTypes.h:100-108`):
 *
 *  - 1 `plentiful` = `CARGO_FLAG_FULL_PLENTIFUL` 501 (`PLENTIFUL_GOODS`)
 *  - 2 `scarce` = `CARGO_FLAG_FULL_SCARCE` 502 (`SCARCE_GOODS`)
 *  - 3 `medical` = `CARGO_FLAG_FULL_MEDICAL` 503 (`MEDICAL_GOODS`)
 *  - 4 `contraband` = `CARGO_FLAG_FULL_CONTRABAND` 504 (`ILLEGAL_GOODS`)
 *  - 5 `pirate` = `CARGO_FLAG_PIRATE` 505 (`PIRATE_GOODS`)
 *  - 6 `uniform` = `CARGO_FLAG_FULL_UNIFORM` 510
 *
 * `CARGO_FLAG_NONE` (400), `CARGO_FLAG_CANISTERS` (600) and
 * `CARGO_FLAG_FULL_PASSENGERS` (700) have no index: Oolite releases no
 * commodity pod for them and no in-scope `setCargoType` call uses them
 * (`OOJSShip.m:2924-2930` accepts only the five `*_GOODS` names above), so
 * "unset" covers them. Append-only: an index is never renumbered.
 */
export const CARGO_KINDS = Object.freeze([
  "unset",
  "plentiful",
  "scarce",
  "medical",
  "contraband",
  "pirate",
  "uniform",
] as const);

export type CargoKindName = (typeof CARGO_KINDS)[number];

/** A dynamic entity. `id` never changes; everything else is simulation state. */
export interface Entity {
  readonly id: EntityId;
  readonly kind: EntityKind;
  dead: boolean;
  position: Vec3;
  orientation: Quat;
  radius: number;
  speed: number;
  scanClass: ScanClass;
  specKey: string;
  ownerId: EntityId;
  spawnTick: number;
  rng: EntityStreams;
  nav: NavComponent;
  ai: AiComponent | null;
  repairs: number;
  /**
   * The energy bank (CBT-07, Oolite's `energy`, `maxEnergy` and
   * `energy_recharge_rate`): a hit drains `energy`, it never exceeds
   * `maxEnergy` and a spawned ship starts at full. Hashed, snapshotted and
   * repaired like every other field.
   *
   * `energy` means health for kinds "ship" and "cargo" and remaining lifetime
   * for "wreckage" (D-02). A pod or plate (kind "cargo", energy 1, which never
   * expires) is a laser candidate from Phase 18 (D-07, plan 18-15) and dies at
   * 0 like a ship; only wreckage keeps a lifetime here, and a wreck is never a
   * hit candidate. Only ships recharge (`src/sim/combat/step.ts`,
   * `rechargeShips` and the hit-candidate filter). Tumble is render-side
   * (D-03) and no contact-guard field exists (D-17).
   */
  energy: number;
  maxEnergy: number;
  energyRechargeRate: number;
  /**
   * The native steering state (AI-01, plan 14-08): rates, sticks, accuracy,
   * frustration and the rest of the record in `../npc/state.ts`. Hashed as the
   * last segment of the entity line, snapshotted under version 3 and repaired by
   * `sanitizeEntity` like every other field.
   */
  steer: SteerComponent;
  /**
   * The drift velocity in m/s (FOUND-18, D-01), independent of `orientation`.
   * Zero for every entity that has none. Written by any phase that applies
   * drift: Phase 16 debris and the blast pushing neighbours, Phase 18 rebounds.
   * Hashed as the optional `;vel:` segment (zero omitted, D-09).
   */
  velocity: Vec3;
  /** The weapon record (D-07, D-16); hashed as the optional `;wpn:` segment. */
  weapon: WeaponComponent;
  /**
   * The cargo capsule count (D-06): an integer 0 to `MAX_ENTITY_CARGO`, chosen
   * at spawn and never changed after it: what the ship holds now is read from
   * `./npc-hold.ts`. Hashed as the optional `;cargo:` segment (zero omitted).
   */
  cargo: number;
  /**
   * The ship's bounty (FOUND-20, snapshot v5): an integer 0 to `MAX_BOUNTY`,
   * Oolite's `bounty` (`ShipEntity.h:289`). Set at spawn by Phase 22's
   * populator and read by the police scan in Phase 25. Hashed as the optional
   * `;bty:` segment (zero omitted).
   */
  bounty: number;
  /**
   * The ship's resolved role (FOUND-20): 0 to `MAX_ROLE_LENGTH` characters of
   * `[a-z0-9_-]` (`ROLE_PATTERN`: no leading underscore), "" when unset. Oolite's per-ship role (`primaryRole`); set by
   * Phase 22's populator and read by the AI and the comms tables. Hashed as the
   * optional `;role:` segment ("" omitted).
   */
  role: string;
  /**
   * The founding leader's entity id of the ship's group, 0 for none (FOUND-20).
   * Membership is derived by scanning the live ships for the id; plan 21-06's
   * `World.groups` holds the leader record. A non-zero value is a dynamic id
   * (101 and up) or the main station's group, `STATION_GROUP_ID` (3, plan
   * 25-12). Hashed as the optional `;grp:` segment (0 omitted).
   */
  groupId: EntityId;
  /**
   * Oolite's `cargo_flag` for a merchantman (FOUND-20): an index into
   * `CARGO_KINDS`, 0 = unset. Phase 22 sets it, `currentHold` reads it.
   * Hashed as the optional `;ck:` segment (0 omitted).
   */
  cargoKind: number;
  /**
   * A pod's contents (FOUND-20): a commodity key (0 to
   * `MAX_COMMODITY_KEY_LENGTH` characters of `[a-z0-9_]`, "" none) and an
   * integer amount 0 to `MAX_POD_AMOUNT`. Set only on cargo entities, at the
   * release: a pod carries the pod its hull held, a plate 1 t of Alloys
   * (`./debris.ts`). Hashed as one optional `;pod:` segment, printed whenever
   * either part is not pristine, so pristine-omit never hides a difference.
   */
  podCommodity: string;
  podAmount: number;
  /**
   * The ship's fuel (FOUND-20), an integer 0 to `MAX_SHIP_FUEL`: Oolite's
   * `fuel` (`ShipEntity.m:555`), which serves both witchspace jumps and
   * injectors; the populator sets `fuel = 7` on traders without injectors
   * (`oolite-populator.js:1394`, `:1683`). Hashed as the optional `;fuel:`
   * segment (0 omitted).
   */
  fuel: number;
  /**
   * The galaxy-local system indices the populator sets at spawn
   * (`oolite-populator.js:1391-1400` and others), -1 unset, else an integer 0
   * to `MAX_SYSTEM_INDEX` (FOUND-20). Set by Phase 22's populator while the
   * ships are still inert, read by Phase 23's AI. Hashed as one optional
   * `;sys:` segment, printed whenever either is not -1.
   */
  homeSystem: number;
  destinationSystem: number;
  /**
   * Whether the ship has fuel injectors (FOUND-20, D-07): Oolite's
   * `has_fuel_injection`, rolled once at spawn. The populator draws it from the
   * `injector` tag of the population stream (`./population/streams.ts`) into
   * its draft boolean; NPC injector use is CBT-20 (Phase 23). While true, the
   * ship hashes its `fuelAccumulator` as the optional `;inj:` segment, the v5
   * text unchanged.
   */
  hasInjectors: boolean;
  /**
   * The ship's fuel accumulator (D-07, snapshot v6): Oolite's per-ship
   * `fuel_accumulator`, a float in `0..MAX_FUEL_ACCUMULATOR`. It starts at 1.0
   * for every NPC, with or without injectors (`ShipEntity.m:557`,
   * `NPC_START_FUEL_ACCUMULATOR`), and burns `delta_t * afterburner_rate` while
   * the afterburner runs, wrapping from below 0 by adding 1.0 and spending one
   * unit of `Entity.fuel` (`:5845-5852`). One value per ship, shared by the
   * injector burn and the sun skim (Phase 30), which needs no injectors.
   * Hashed as `;inj:` while `hasInjectors` (above), else as the optional last
   * v6 segment `;facc:` (1 omitted).
   */
  fuelAccumulator: number;
  /**
   * The per-facing weapon types (FOUND-20): all null = the record's compiled
   * types. Hashed as one optional `;wty:` segment naming all four facings,
   * printed whenever any facing is not null.
   */
  weaponTypes: WeaponTypes;
  /**
   * Oolite's per-ship `being_fined` bit (FOUND-20, `ShipEntity.h:248`, cleared
   * at creation `ShipEntity.m:253`): set once by a police ship's
   * `markTargetForFines` when the target's legal status is above 0
   * (`ShipEntity.m:12434-12439`); read by the police scan, which skips a marked
   * ship (`oolite-priorityai.js:2189-2194`), and by the docking fine
   * (`PlayerEntity.m:6363-6368`); cleared for the player at witchspace exit
   * (`:6980`). Written from Phase 25 (LAW-02, AI-05). Distinct from
   * `World.station.marks`, the offenders the station itself saw (plan 21-06,
   * owner decision D2). Hashed as the optional `;fine:` segment (false
   * omitted).
   */
  markedForFines: boolean;
  /**
   * Oolite's odometer in metres (AI-04, plan 23.1-08): `GLfloat
   * distanceTravelled` (`Entity.h:128`, read and written through
   * `Entity.m:718-726`), zero at creation, to which `moveForward:`
   * (`Entity.m:796-800`) adds each step's distance. A float32: every add is
   * rounded with `Math.fround`. Accumulated only for a ship whose priority
   * tree reads it (`readsOdometer`, `../ai/priority/odometer.ts`; OQ6), so
   * every other entity keeps 0. Hashed as the optional `;odo:` segment and
   * snapshotted only when not 0 (pristine-omit, D-08).
   */
  odometer: number;
  /**
   * The pods the ship scooped and still holds, newest first (Phase 24 D-08,
   * plan 24-06): Oolite inserts a scooped pod at index 0 (`ShipEntity.m:11343`).
   * They lie in front of the spawn pods that are left; read and written only
   * through `./npc-hold.ts`. At most `MAX_ENTITY_CARGO` pods are held in all;
   * the hull's own capacity is the scoop's question. Hashed with `holdDumped` as
   * the optional `;hold:` segment and snapshotted only when not empty.
   */
  holdScooped: HoldPod[];
  /**
   * How many of the `cargo` spawn pods left through the front of the hold
   * (plan 24-06): an integer 0 to `cargo`. Snapshotted only when not 0.
   */
  holdDumped: number;
  /**
   * The ticks of the queued dumps, ascending, at most `MAX_NPC_DUMP_QUEUE` (plan
   * 24-12): Oolite queues the later pods of a `dumpCargo` one delayed call each
   * (`OOJSShip.m:2185-2187`). Written only by `./npc-dump.ts`. Hashed with
   * `lastDumpTick` as the optional `;dump:` segment and snapshotted only when
   * not empty.
   */
  dumpDue: readonly number[];
  /**
   * The tick of the ship's last dump, Oolite's `cargo_dump_time`
   * (`ShipEntity.m:10987`); absent while it has dumped nothing.
   */
  lastDumpTick?: number;
  /**
   * Oolite's `_lightsActive` (`ShipEntity.h:271`), whether the ship's flashers
   * are lit: true or absent. Only the police script writes it through
   * `ShipControl.setLights` (`oolite-priorityai.js:4835-4844`, plan 25-07).
   * Oolite starts the flag at YES (`ShipEntity.m:258`), but the police hulls'
   * flashers are off until a script lights them (`initially_on = no`,
   * `shipdata.plist:3893`), so an absent field is a ship with dark lamps. Hashed as the optional
   * `;lights:` segment and snapshotted only when true.
   */
  lightsActive?: boolean;
  /**
   * The ship's cabin temperature (FOUND-21, snapshot v6): Oolite's
   * `ship_temperature`, which starts at `SHIP_MIN_CABIN_TEMP` 60
   * (`ShipEntity.m:209`), a finite number in `0..MAX_SHIP_TEMPERATURE`. Since
   * Phase 30 (AI-16) the heat step of a ship (`stepShipHeat`,
   * `../combat/heat.ts`, `ShipEntity.m:2254-2265`) heats it near the sun and
   * cools it toward 60, writing the field only when the value changes, and a
   * ship above 256 burns. Pods, plates and wrecks keep it as it is. Hashed as
   * the optional `;tmp:` segment (60 omitted).
   */
  temperature: number;
  /**
   * The ship's heat insulation (FOUND-21, snapshot v6, Phase 27 D-14): Oolite's
   * per-ship `heat_insulation`, the divisor of every heat term
   * (`ShipEntity.m:2256-2261`, `:11432-11440`), read by the AI's sun-skim
   * decision (`oolite-priorityai.js:2005`). Pristine `DEFAULT_HEAT_INSULATION`
   * (1, `ShipEntity.m:697`), bounded `MIN_HEAT_INSULATION..MAX_HEAT_INSULATION`
   * (`./limits.ts`); nothing writes it in Phase 27. Its writers (Phase 30,
   * plan 30-08): the courier's 6 on the mother ship
   * (`oolite-populator.js:1467`) and `makeSunSkimmer`'s
   * `1000 / maxFlightSpeed + 1` for a sun-skimmer, launched or arriving
   * (`Universe.m:8062-8071`, `:2676-2690`), both passed at spawn. The two
   * inheritance rules, an escort taking a higher mother value
   * (`ShipEntity.m:1759-1760`) and a station-launched ship taking the
   * station's (`StationEntity.m:1356`, `:1453`), are not coming: nothing in
   * the population reaches them (FIDELITY E-426, D-12). The record's compiled
   * `heatInsulation` is still read by nobody, because every record holds 1.
   * Debris and cargo entities keep the pristine 1;
   * the wreck's Oolite insulation 1e7 (`Universe.m:5515`) is not stored, it
   * stays folded into `WRECK_COOLING_PER_SECOND` (`./debris.ts`) unless Phase
   * 30 decides otherwise. Hashed as the optional `;ins:` segment (1 omitted).
   */
  heatInsulation: number;
  /**
   * The ship's crew (FOUND-21, snapshot v6): one Oolite `OOCharacter` as a
   * `CrewRecord` (`./crew.ts`), or null for none. Phase 32 creates it at
   * abandonment and moves it into the launched capsule; nothing writes it in
   * Phase 27. Hashed as the optional `;crew:` segment (null omitted).
   */
  crew: CrewRecord | null;
  /**
   * Whether the ship is an abandoned hulk (FOUND-21, snapshot v6): Oolite's
   * `isHulk`, which `launchEscapeCapsule` sets once the crew's main pod
   * launched (`ShipEntity.m:10838`); pristine false. Nothing sets it before
   * Phase 32. The flag is only Oolite's `setHulk:` (`ShipEntity.m:7707-7712`).
   * Phase 32 hand-offs: `abandonShip` (`ShipEntity.m:11576-11606`) also removes
   * every `EQ_ESCAPE_POD` item (here `escapePodsLaunched` above 0), switches to
   * `nullAI` and `BEHAVIOUR_IDLE`, sets `CLASS_CARGO` (the existing
   * `scanClass`), halves the thrust to at most 5 (derivable from the record's
   * thrust and `hulk`, so no thrust field), zeroes the desired speed and leaves
   * its group and owner (the existing `groupId` and `ownerId`); none of those
   * needs a new hashed field. Hashed as the optional `;hulk:1` segment (false
   * omitted).
   */
  hulk: boolean;
  /**
   * The absolute world tick at which an abandoned police or defence hull
   * explodes (FOUND-21, snapshot v6): Oolite's 10 s timer under
   * `oolite_flag_selfDestructAbandonedShip` (`oolite-priorityai.js:5583-5588`).
   * The world steps at a fixed 120 ticks per second, so Phase 32 writes the
   * abandonment tick plus 1,200 (E-320, a recorded cut until then). A uint32,
   * present only on a hulk (Oolite starts the timer from the
   * `shipLaunchedEscapePod` response, after the main pod set the hulk). Hashed
   * as the optional `;sd:` segment (absent omitted).
   */
  selfDestructTick?: number;
  /**
   * The escape capsules this ship launched (FOUND-21, snapshot v6), an integer
   * 0 to `MAX_ESCAPE_PODS` (Oolite caps `n_pods` at 65,
   * `ShipEntity.m:10821-10823`). A ship has its pod while its stateless fitting
   * roll passed and this is 0, which replaces Oolite's removal of
   * `EQ_ESCAPE_POD` at abandonment. Nothing launches one before Phase 32.
   * Hashed as the optional `;pods:` segment (0 omitted).
   */
  escapePodsLaunched: number;
  /**
   * The ship's missile load (FOUND-23, snapshot v7, D-10): Oolite's
   * `missile_list`, filled at setup (`ShipEntity.m:641-656`), as an ordered
   * list of `MissileKey`s, at most `MAX_ENTITY_MISSILES`. Never a count:
   * Oolite keeps the typed list, and a launch draws an index into it
   * (`ShipEntity.m:10597-10601`), so the order is state. Nobody fills it
   * before Phase 38, so every ship holds the pristine empty list. Hashed as
   * the optional `;mis:` segment (empty omitted).
   */
  missiles: MissileKey[];
  /**
   * The earliest tick of the ship's next missile launch (FOUND-23, snapshot
   * v7, D-09): Oolite's `missile_launch_time`, set at setup and again at each
   * launch to the time plus the ship's load time (`ShipEntity.m:331-332`,
   * `:10671`), before which a launch is refused (`:10573`). An absolute world
   * tick, a uint32. Nobody sets it before Phase 38, so every ship holds the
   * pristine 0. Hashed as the optional `;mnx:` segment (0 omitted).
   */
  nextMissileTick: number;
  /**
   * Whether the ship has an E.C.M. fitted (FOUND-23, snapshot v7, D-09).
   * Stored on the entity, not rolled from the ship's record at each read: the
   * populator awards `EQ_ECM` to ships whose record does not fit one
   * (`oolite-populator.js:1832`, `:1974`, `:2007`), so the record cannot
   * answer it. Nobody fits one before Phase 38, so every ship holds the
   * pristine false. Hashed as the optional `;ecm:1` segment (false omitted).
   */
  hasEcm: boolean;
}

/**
 * The ticks a missile flies before its fuse is live: Oolite's 0.25 s
 * (`ShipEntity.m:1870`) in fixed steps.
 */
export const MISSILE_FUSE_TICKS = Math.round(0.25 / DT);

/**
 * Oolite's `canCollide` of a dynamic entity (`ShipEntity.m:1858-1876`) in the
 * step `tick`: not a dead one, a wreck, a pod in tow (`STATUS_BEING_SCOOPED`,
 * which is `nav.behaviour === "TRACTORED"`) or a missile whose fuse is not yet
 * live. What cannot collide is no collider, stops no laser, touches no planet
 * or sun, is never locked by the ident system, is not taken in by the station
 * and is in no collision chain, so it raises no proximity alert. A lock the
 * player already has does not ask it (`PlayerEntity.m:3595-3628`).
 *
 * `tick` is the running step's `player.tick`, the clock `spawnTick` is written
 * from.
 */
export function canCollide(entity: Entity, tick: number): boolean {
  if (entity.kind === "missile" && tick - entity.spawnTick < MISSILE_FUSE_TICKS)
    return false; // not yet fused (1870)
  return (
    !entity.dead &&
    entity.kind !== "wreckage" &&
    entity.nav.behaviour !== "TRACTORED"
  );
}

/**
 * Whether a body of `kind` flies on its own thrust and is braked, hit and
 * tracked as a ship: a ship and a missile, which Oolite makes of the one class
 * `ShipEntity`. A station never flies here, and cargo and wreckage drift.
 */
export function isCraftKind(kind: EntityKind): boolean {
  switch (kind) {
    case "ship":
    case "missile":
      return true;
    case "station":
    case "cargo":
    case "wreckage":
      return false;
  }
}

/** What a caller supplies to spawn an entity. */
export interface SpawnInit {
  kind: EntityKind;
  specKey: string;
  scanClass: ScanClass;
  position: Vec3;
  orientation: Quat;
  radius: number;
  speed?: number;
  ownerId?: EntityId;
  ai?: AiComponent | null;
  /** Defaults to `NPC_DEFAULT_MAX_ENERGY`; the entity starts at this energy. */
  maxEnergy?: number;
  /** Defaults to `NPC_DEFAULT_ENERGY_RECHARGE_RATE`. */
  energyRechargeRate?: number;
  /**
   * The escort's slot in its mother's formation, an integer 0 to
   * `MAX_ESCORT_SLOT` (Oolite `MAX_ESCORTS` 16). Defaults to 0.
   */
  escortSlot?: number;
  /**
   * The cargo capsule count (D-06), an integer 0 to `MAX_ENTITY_CARGO`.
   * Defaults to 0; the populator sets it (plan 15-03).
   */
  cargo?: number;
  /**
   * The initial drift velocity in m/s (D-01): each component finite with a
   * magnitude at most `MAX_ENTITY_VELOCITY`. Defaults to the zero vector;
   * Phase 16 debris sets it (`./debris.ts`).
   */
  velocity?: Vec3;
  /**
   * The ship's bounty (FOUND-20), an integer 0 to `MAX_BOUNTY`. Defaults to 0;
   * Phase 22's populator sets it.
   */
  bounty?: number;
  /** The resolved role (FOUND-20): `ROLE_PATTERN` (`[a-z0-9_-]`, no leading `_`), at most `MAX_ROLE_LENGTH`. Defaults to "". */
  role?: string;
  /** The group's founding leader id (FOUND-20): 0, a dynamic id or the station's group 3. Defaults to 0. */
  groupId?: EntityId;
  /** An index into `CARGO_KINDS` (FOUND-20). Defaults to 0 (unset). */
  cargoKind?: number;
  /**
   * A pod's commodity key (FOUND-20): `[a-z0-9_]`, at most
   * `MAX_COMMODITY_KEY_LENGTH`. Defaults to "".
   */
  podCommodity?: string;
  /** A pod's amount (FOUND-20), an integer 0 to `MAX_POD_AMOUNT`. Defaults to 0. */
  podAmount?: number;
  /** The ship's fuel (FOUND-20), an integer 0 to `MAX_SHIP_FUEL`. Defaults to 0. */
  fuel?: number;
  /** The home system index (FOUND-20): -1 or 0 to `MAX_SYSTEM_INDEX`. Defaults to -1. */
  homeSystem?: number;
  /** The destination system index (FOUND-20): -1 or 0 to `MAX_SYSTEM_INDEX`. Defaults to -1. */
  destinationSystem?: number;
  /** Whether the ship has fuel injectors (D-07). Defaults to false; Phase 22's populator rolls it. */
  hasInjectors?: boolean;
  /**
   * The fuel accumulator (D-07): a finite number in `0..MAX_FUEL_ACCUMULATOR`.
   * Defaults to `NPC_START_FUEL_ACCUMULATOR` (1, `ShipEntity.m:557`).
   */
  fuelAccumulator?: number;
  /**
   * The per-facing weapon types (FOUND-20): all four members, each null or an
   * `EQ_WEAPON_*` key of at most `MAX_WEAPON_TYPE_LENGTH`. Defaults to all null.
   */
  weaponTypes?: WeaponTypes;
  /** Oolite's `being_fined` bit (FOUND-20). Defaults to false. */
  markedForFines?: boolean;
  /**
   * The cabin temperature (FOUND-21): a finite number in
   * `0..MAX_SHIP_TEMPERATURE`. Defaults to `SHIP_MIN_CABIN_TEMP` (60).
   */
  temperature?: number;
  /**
   * The heat insulation (FOUND-21, D-14): a finite number in
   * `MIN_HEAT_INSULATION..MAX_HEAT_INSULATION`. Defaults to
   * `DEFAULT_HEAT_INSULATION` (1).
   */
  heatInsulation?: number;
  /** The crew (FOUND-21): null (the default) or a valid `CrewRecord`, stored as a copy. */
  crew?: CrewRecord | null;
  /** Whether the ship is an abandoned hulk (FOUND-21). Defaults to false. */
  hulk?: boolean;
  /**
   * The self-destruct tick (FOUND-21): a uint32, only with `hulk` true.
   * Defaults to absent.
   */
  selfDestructTick?: number;
  /** The launched escape pods (FOUND-21): an integer in `0..MAX_ESCAPE_PODS`. Defaults to 0. */
  escapePodsLaunched?: number;
  /**
   * The missile load (FOUND-23, D-10): an ordered list of at most
   * `MAX_ENTITY_MISSILES` keys of `MISSILE_KEYS`, never a count, stored as a
   * copy. Defaults to the empty list; no spawn path passes one before Phase 38.
   */
  missiles?: readonly MissileKey[];
  /** The earliest tick of the next missile launch (FOUND-23, D-09): a uint32 world tick. Defaults to 0. */
  nextMissileTick?: number;
  /** Whether an E.C.M. is fitted (FOUND-23, D-09). Defaults to false. */
  hasEcm?: boolean;
}

/**
 * The keys of `SystemLayout` whose value is a `Body`: exactly "planet", "sun",
 * "station", "navBuoy" and "witchpoint". Derived, so a renamed layout field
 * fails typecheck here.
 */
export type StaticLayoutKey = {
  [K in keyof SystemLayout]: SystemLayout[K] extends Body ? K : never;
}[keyof SystemLayout];

/**
 * The energy of the damageable statics (FOUND-18, D-08): one value per static,
 * named by its `StaticLayoutKey`. A pristine world holds the maxima
 * (`STATION_MAX_ENERGY`, `BUOY_MAX_ENERGY`) and hashes it as nothing; a damaged
 * static adds one `staticHealth:` line (D-09). Statics never enter the entity
 * store, so the kill path can never remove the station or a buoy (D-13).
 *
 * Three limits of the design:
 *  - it holds energy only, and a buoy recharges (`energy_recharge_rate` 2,
 *    `shipdata.plist:1018`), so a damaged buoy that recharges to its maximum is
 *    pristine again and its `staticHealth:` line disappears, which is correct
 *    (Phase 18 consumes it);
 *  - a repair by `sanitizeStaticHealth` is not counted in any hashed counter
 *    (`Entity.repairs` counts entity repairs only, so the acceptance run's
 *    `repairs 0` does not cover static health);
 *  - a non-finite value is healed to the maximum, a deliberate choice that
 *    keeps the world hashable.
 */
export interface StaticHealth {
  station: number;
  witchpoint: number;
  navBuoy: number;
}

/**
 * The moving and damageable state of one buoy (Phase 18, PD-01, PD-02), part of
 * the owner-approved amendment of the version-4 world snapshot field set.
 *
 *  - `offset`: the buoy's displacement from its layout position in metres
 *    (PD-02, buoys move when rammed). Stored as an offset so that "pristine"
 *    needs no layout; the orientation stays the tumble function of the flight
 *    clock, because Oolite's collision response turns no buoy.
 *  - `velocity`: the buoy's drift in m/s (PD-02), braked by the drift stage.
 *  - `subentityEnergy`: the energy of the buoy's frangible subentity (PD-01),
 *    Oolite's default `max_energy` 200 (`ShipEntity.m:291`); 0 means the
 *    subentity is detached.
 *  - `subentityTakingDamage`: Oolite's sticky `subEntityTakingDamage` routing
 *    (`ShipEntity.m:1234-1257`). Oolite sets it when a laser's winning part is a
 *    subentity (`Universe.m:5634-5636`), keeps it through later hull hits, and
 *    clears it only when the subentity dies or is released
 *    (`ShipEntity.m:1041`, `1245-1247`, `8187-8188`, `8199-8200`); so it is
 *    never true while `subentityEnergy` is 0.
 *
 * A pristine buoy (zero offset and velocity, energy 200, flag false) adds
 * nothing to the hash or the snapshot.
 */
export interface BuoyState {
  offset: Vec3;
  velocity: Vec3;
  subentityEnergy: number;
  subentityTakingDamage: boolean;
}

/** The state of the two buoys, named by their `StaticLayoutKey`. */
export interface BuoyStates {
  witchpoint: BuoyState;
  navBuoy: BuoyState;
}

/**
 * A static body as a world entity (D-06, D-07): a fixed id plus a reference
 * into the layout. Deliberately no position, radius or orientation field:
 * `SystemLayout` stays the single authority.
 */
export interface StaticEntity {
  readonly id: EntityId;
  readonly kind: "planet" | "sun" | "station" | "buoy";
  readonly scanClass: ScanClass;
  readonly layoutKey: StaticLayoutKey;
}

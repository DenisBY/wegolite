// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The composed world hash (FOUND-11, FOUND-12, D-08).
 *
 * `hashWorld(player, world, combat?)` is
 * `fnv1a32(serializeFlight(player) + section + staticHealthLine + combatLine)`.
 * While the world has never spawned anything (`isNeverSpawned`, the single
 * predicate of `./world.ts`) the section is empty and the text is exactly the
 * v1 flight text, so the pinned flight hashes hold. Once anything has spawned,
 * or `world.rng` has been drawn, the section is appended. `serializeFlight`
 * is never edited. The combat line follows the same rule (see `hashWorld`):
 * empty while the player's combat state is pristine. The five static entities are never serialised: they are
 * derived from the layout and must not move the hash.
 *
 * The entity line is injective over the fields it prints. Every string leaf
 * goes through `encodeHashString`, which writes JSON string text with every
 * code unit above 0x7e as a lower-case `\u` escape, so the hash text is ASCII
 * (`fnv1a32` hashes only the low byte of each code unit) and no string can
 * forge a field or a line. Every param value carries a type tag, so the number
 * 1, the string "1" and the boolean true never print alike.
 *
 * `canon` throws on a non-finite number. A non-finite field never reaches a
 * hash: plan 08-11's per-tick `sanitizeEntity` runs before any hash.
 */

import { canon, fnv1a32 } from "../hash.js";
import { SHIP_MIN_CABIN_TEMP } from "../combat/constants.js";
import {
  isPristineCombat,
  sanitizeCombat,
  serializeCombat,
} from "../combat/state.js";
import type { PlayerCombatState } from "../combat/state.js";
import { serializeFlight } from "../flight/state.js";
import type { FlightState } from "../flight/state.js";
import type { ParamValue } from "../ai/types.js";
import type { Vec3 } from "../math.js";
import type { SteerComponent } from "../npc/state.js";
import { crewHashText } from "./crew.js";
import type { BuoyState, BuoyStates, Entity, StaticHealth } from "./entity.js";
import type { EntityId } from "./ids.js";
import {
  DEFAULT_HEAT_INSULATION,
  NO_SYSTEM_INDEX,
  NPC_START_FUEL_ACCUMULATOR,
} from "./limits.js";
import {
  sanitizeBuoyStates,
  sanitizeEcmBlasts,
  sanitizeGroups,
  sanitizePopulator,
  sanitizeStaticHealth,
  sanitizeStation,
} from "./sanitize.js";
import {
  isNeverSpawned,
  isPristineBuoyStates,
  isPristineEcmBlasts,
  isPristineGroups,
  isPristinePopulator,
  isPristineStaticHealth,
  isPristineStation,
} from "./world.js";
import type {
  EcmBlast,
  GroupRecord,
  PopulatorClock,
  StationPending,
  StationRecord,
  World,
} from "./world.js";

/**
 * JSON string text with every code unit above 0x7e written as a backslash, the
 * letter u and four lower-case hex digits: ASCII, no raw newline.
 */
function encodeHashString(s: string): string {
  const json = JSON.stringify(s);
  let out = "";
  for (let i = 0; i < json.length; i += 1) {
    const unit = json.charCodeAt(i);
    out += unit > 0x7e ? `\\u${unit.toString(16).padStart(4, "0")}` : json[i];
  }
  return out;
}

/** A tagged scalar: n:<canon> for a number, s:<encoded> for a string. */
function encodeScalar(value: number | string): string {
  return typeof value === "number"
    ? `n:${canon(value)}`
    : `s:${encodeHashString(value)}`;
}

/** A type-tagged param value: z, b:true, b:false, n:, s: or a[...]. */
function encodeParam(value: ParamValue): string {
  if (value === null) return "z";
  if (typeof value === "boolean") return `b:${String(value)}`;
  if (typeof value === "number" || typeof value === "string") {
    return encodeScalar(value);
  }
  return `a[${value.map(encodeScalar).join(",")}]`;
}

const compareCodeUnits = (a: string, b: string): number =>
  a < b ? -1 : a > b ? 1 : 0;

/** The params text: keys in code-unit order, never `Object.keys` order. */
function encodeParams(params: Record<string, ParamValue>): string {
  const keys = Object.keys(params).sort(compareCodeUnits);
  const parts = keys.map(
    (key) =>
      `${encodeHashString(key)}:${encodeParam(params[key] as ParamValue)}`,
  );
  return `{${parts.join(",")}}`;
}

const int = (n: number): string => canon(n, 0);

const vecText = (v: Vec3): string =>
  `${canon(v.x)},${canon(v.y)},${canon(v.z)}`;

/**
 * The steering segment (AI-01, plan 14-08): the last always-present segment of
 * the entity line, introduced by the unique label `;steer:` so a reader can
 * strip it and re-hash to the text before the record existed. The three
 * optional v4 segments (`;vel:`, `;wpn:`, `;cargo:`, D-09 pristine-omit) follow
 * it, in that order, and only when their field is not pristine; the optional v5
 * segments (FOUND-20) follow `;cargo:` and the optional v6 segments (FOUND-21)
 * follow `;lights:`, in the orders documented in `serializeEntity`. Every field of
 * the record prints, `escortSlot` included, in a fixed order; the two optional
 * parts carry explicit tags: `t0` or `t4:` (the tracking curve, whose ticks and
 * positions print only when the curve exists, so a stale sample at count 0
 * cannot make equal states hash apart) and `sv:z` or `sv:` (the saved
 * condition). The text holds no `;`, so the segment ends at the next line.
 */
function serializeSteer(steer: SteerComponent): string {
  const tracking =
    steer.trackingCount === 0
      ? "t0"
      : `t${int(steer.trackingCount)}:${steer.trackingTicks.map(int).join(",")},${steer.trackingPositions.map(vecText).join(",")}`;
  const saved =
    steer.saved === null
      ? "sv:z"
      : `sv:${steer.saved.behaviour},${int(steer.saved.targetId)},${canon(steer.saved.desiredRange)},${canon(steer.saved.desiredSpeed)},${vecText(steer.saved.destination)}`;
  return [
    `rate:${canon(steer.flightRoll)},${canon(steer.flightPitch)},${canon(steer.stickRoll)},${canon(steer.stickPitch)}`,
    `acc:${canon(steer.accuracy)}`,
    `fr:${canon(steer.frustration)},${canon(steer.successFactor)}`,
    `po:${steer.pitchingOver ? 1 : 0}`,
    `jk:${vecText(steer.jink)}`,
    `pa:${int(steer.proximityAlert)}`,
    `es:${int(steer.escortSlot)}`,
    tracking,
    saved,
    `ep:${steer.entryPending ? 1 : 0}`,
  ].join(",");
}

/** A weapon type token: `z` for null (the record's type), else the quoted key. */
const weaponTypeText = (type: string | null): string =>
  type === null ? "z" : encodeHashString(type);

/** One labelled line, `e<id>=` then every field in a fixed order. */
export function serializeEntity(entity: Entity): string {
  const { position: p, orientation: q, nav, ai, velocity, weapon } = entity;
  const aiText =
    ai === null
      ? "none"
      : `${ai.aiKey},${int(ai.wakeTick)},${int(ai.nextThinkTick)},${encodeParams(ai.params)}`;
  const segments = [
    `e${int(entity.id)}=${entity.kind}`,
    entity.scanClass,
    encodeHashString(entity.specKey),
    `owner:${int(entity.ownerId)}`,
    `spawn:${int(entity.spawnTick)}`,
    `r:${canon(entity.radius)}`,
    `speed:${canon(entity.speed)}`,
    `p:${canon(p.x)},${canon(p.y)},${canon(p.z)}`,
    `q:${canon(q.w)},${canon(q.x)},${canon(q.y)},${canon(q.z)}`,
    `rng:${int(entity.rng.ai)},${int(entity.rng.combat)}`,
    `nav:${nav.behaviour},${int(nav.targetId)},${canon(nav.destination.x)},${canon(nav.destination.y)},${canon(nav.destination.z)},${canon(nav.desiredRange)},${canon(nav.desiredSpeed)}`,
    `ai:${aiText}`,
    `repairs:${int(entity.repairs)}`,
    `en:${canon(entity.energy)},${canon(entity.maxEnergy)},${canon(entity.energyRechargeRate)}`,
    `steer:${serializeSteer(entity.steer)}`,
  ];
  // The optional v4 segments (FOUND-18, D-09): each prints whenever any of its
  // components is non-zero, so pristine-omit never hides a real difference, and
  // is absent for a pristine value, so a pristine entity hashes as before.
  if (velocity.x !== 0 || velocity.y !== 0 || velocity.z !== 0) {
    segments.push(`vel:${vecText(velocity)}`);
  }
  // The loaded facing (plan 23.1-04) follows the three counters only when it
  // is not "fore", its pristine value: a forward-only ship never loads another
  // facing, so every hash pinned before the field existed holds, and a
  // non-forward facing alone still prints the segment (pristine-omit never
  // hides a difference). The value is one of the four facings (sanitize).
  const loaded =
    weapon.loadedFacing === "fore" ? "" : `,${weapon.loadedFacing}`;
  if (
    weapon.temperature !== 0 ||
    weapon.lastShotTick !== 0 ||
    weapon.missedShots !== 0 ||
    loaded !== ""
  ) {
    segments.push(
      `wpn:${canon(weapon.temperature)},${int(weapon.lastShotTick)},${int(weapon.missedShots)}${loaded}`,
    );
  }
  if (entity.cargo !== 0) segments.push(`cargo:${int(entity.cargo)}`);
  // The optional v5 segments (FOUND-20, pitfall C2): the fixed order bty, role,
  // grp, ck, pod, fuel, inj, sys, wpf, wty, fine, odo, hold, after `cargo:`, each
  // present only when its field is not pristine, so a v5 entity that sets none of the
  // fields hashes byte-identically to its v4 text.
  if (entity.bounty !== 0) segments.push(`bty:${int(entity.bounty)}`);
  if (entity.role !== "") {
    segments.push(`role:${encodeHashString(entity.role)}`);
  }
  if (entity.groupId !== 0) segments.push(`grp:${int(entity.groupId)}`);
  if (entity.cargoKind !== 0) segments.push(`ck:${int(entity.cargoKind)}`);
  if (entity.podCommodity !== "" || entity.podAmount !== 0) {
    segments.push(
      `pod:${encodeHashString(entity.podCommodity)},${int(entity.podAmount)}`,
    );
  }
  if (entity.fuel !== 0) segments.push(`fuel:${int(entity.fuel)}`);
  // The injectors (D-07): the ship's own accumulator, printed exactly while it
  // has injectors, in the v5 text and place.
  if (entity.hasInjectors) {
    segments.push(`inj:${canon(entity.fuelAccumulator)}`);
  }
  if (
    entity.homeSystem !== NO_SYSTEM_INDEX ||
    entity.destinationSystem !== NO_SYSTEM_INDEX
  ) {
    segments.push(
      `sys:${int(entity.homeSystem)},${int(entity.destinationSystem)}`,
    );
  }
  const { aftTemperature, portTemperature, starboardTemperature } = weapon;
  if (
    aftTemperature !== 0 ||
    portTemperature !== 0 ||
    starboardTemperature !== 0
  ) {
    segments.push(
      `wpf:${canon(aftTemperature)},${canon(portTemperature)},${canon(starboardTemperature)}`,
    );
  }
  const types = entity.weaponTypes;
  if (
    types.fore !== null ||
    types.aft !== null ||
    types.port !== null ||
    types.starboard !== null
  ) {
    segments.push(
      `wty:${weaponTypeText(types.fore)},${weaponTypeText(types.aft)},${weaponTypeText(types.port)},${weaponTypeText(types.starboard)}`,
    );
  }
  if (entity.markedForFines) segments.push("fine:1");
  // The odometer (plan 23.1-08, a D-08 amendment inside version 5): only when
  // not 0. Only a ship whose tree reads it ever counts a
  // metre (OQ6), so every hash pinned before the field existed holds.
  if (entity.odometer !== 0) segments.push(`odo:${canon(entity.odometer)}`);
  // The hold deltas (plan 24-06, a D-08 amendment inside version 5): the dumped
  // count and then every scooped pod, only when the hold is not as it spawned.
  // A pod with a crew (FOUND-21, snapshot v6) adds `+<crew>` after its amount;
  // a pod without one prints as in v5.
  if (entity.holdDumped !== 0 || entity.holdScooped.length > 0) {
    const scooped = entity.holdScooped.map(
      (pod) =>
        `,${encodeHashString(pod.commodity)},${int(pod.amount)}${pod.crew === undefined ? "" : `+${crewHashText(pod.crew)}`}`,
    );
    segments.push(`hold:${int(entity.holdDumped)}${scooped.join("")}`);
  }
  // The dump schedule (plan 24-12, a D-08 amendment inside version 5): the last
  // dump's tick (`-` for none) and then every due tick, only when the ship
  // dumped or has a call queued.
  const { dumpDue, lastDumpTick } = entity;
  if (lastDumpTick !== undefined || dumpDue.length > 0) {
    const last = lastDumpTick === undefined ? "-" : int(lastDumpTick);
    segments.push(`dump:${[last, ...dumpDue.map(int)].join()}`);
  }
  // The lamps (plan 25-07, a D-08 amendment inside version 5): the last segment,
  // only when lit.
  if (entity.lightsActive === true) segments.push("lights:1");
  // The optional v6 segments (FOUND-21, D-06): the fixed order tmp, ins, hulk,
  // sd, pods, crew, facc, after `lights:`, each present only when its field is
  // not pristine (an exact comparison, so a value one ulp off prints), so an
  // entity that sets none of the v6 fields hashes byte-identically to its v5
  // text. No existing segment changes.
  if (entity.temperature !== SHIP_MIN_CABIN_TEMP) {
    segments.push(`tmp:${canon(entity.temperature)}`);
  }
  if (entity.heatInsulation !== DEFAULT_HEAT_INSULATION) {
    segments.push(`ins:${canon(entity.heatInsulation)}`);
  }
  // The abandoned-ship state (plan 27-03): the hulk flag, its self-destruct
  // tick and the launched pods, each only when not pristine.
  if (entity.hulk) segments.push("hulk:1");
  if (entity.selfDestructTick !== undefined) {
    segments.push(`sd:${int(entity.selfDestructTick)}`);
  }
  if (entity.escapePodsLaunched !== 0) {
    segments.push(`pods:${int(entity.escapePodsLaunched)}`);
  }
  if (entity.crew !== null) segments.push(`crew:${crewHashText(entity.crew)}`);
  // The accumulator of a ship without injectors (D-07): `inj:` above prints it
  // for a ship with them, so `facc:` adds it only for one without, off 1.0.
  if (
    !entity.hasInjectors &&
    entity.fuelAccumulator !== NPC_START_FUEL_ACCUMULATOR
  ) {
    segments.push(`facc:${canon(entity.fuelAccumulator)}`);
  }
  // The optional v7 segments (FOUND-23, D-09): after `facc:`, in the fixed
  // order `mis:`, `mnx:`, `ecm:`, each present only when its field is not
  // pristine, so an entity that sets none of the v7 fields hashes
  // byte-identically to its v6 text. No existing segment changes. The missile
  // load (D-10) is `mis:`: its keys in list order, comma-joined, only when the
  // ship holds a missile. `mnx:` is the tick of the next launch, off 0, and
  // `ecm:1` an E.C.M. fitted.
  if (entity.missiles.length > 0) {
    segments.push(`mis:${entity.missiles.join(",")}`);
  }
  if (entity.nextMissileTick !== 0) {
    segments.push(`mnx:${int(entity.nextMissileTick)}`);
  }
  if (entity.hasEcm) segments.push("ecm:1");
  return segments.join(";");
}

/**
 * The static-health line (FOUND-18, D-08, D-09): the label `staticHealth:`
 * (deliberately not `statics:`, which would read like the unrelated
 * `World.statics` table) then the station, witchpoint and navBuoy energy,
 * comma-joined. `hashWorld` prints it only when the health is not pristine.
 */
export function serializeStaticHealth(health: StaticHealth): string {
  return `staticHealth:${canon(health.station)},${canon(health.witchpoint)},${canon(health.navBuoy)}`;
}

/** One buoy's segment of the `buoys:` line. */
function serializeBuoyState(buoy: BuoyState): string {
  const { offset, velocity } = buoy;
  return (
    `offset ${canon(offset.x)},${canon(offset.y)},${canon(offset.z)}` +
    `;velocity ${canon(velocity.x)},${canon(velocity.y)},${canon(velocity.z)}` +
    `;sub ${canon(buoy.subentityEnergy)}` +
    `;taking ${buoy.subentityTakingDamage ? "1" : "0"}`
  );
}

/**
 * The buoys line (Phase 18, PD-01, PD-02): the label `buoys:` then the
 * witchpoint's segment and the nav buoy's, joined by `|`, each
 * `offset x,y,z;velocity x,y,z;sub e;taking 0|1` (the offset from the layout
 * position, the drift, the subentity energy and the sticky routing flag).
 * `hashWorld` prints it only when the buoys are not pristine.
 */
export function serializeBuoyStates(buoys: BuoyStates): string {
  return `buoys:${serializeBuoyState(buoys.witchpoint)}|${serializeBuoyState(buoys.navBuoy)}`;
}

/**
 * The groups line (FOUND-20, plan 21-06): the label `groups:` then every group
 * as `id,leader`, ascending by id, joined by `;`. A record that carries
 * `memberOrder` (Oolite's member order while it is not ascending id, plan
 * 23.1-23, a widen-only amendment of the FOUND-20 field set inside version 5)
 * prints a third field, its ids in that order joined by `/`
 * (`groups:101,101,103/102`); a record marked `addedAsGroup` (plan 25-12, the
 * same widen-only amendment) prints the word `added` as its last field
 * (`groups:101,101,added`, `groups:101,101,103/102,added`), which no member
 * order can spell; every other record prints as before, so a world with no
 * stored order and no mark hashes as it did. `hashWorld` prints the line only
 * while the list is not empty, after the `buoys:` line.
 */
export function serializeGroups(groups: readonly GroupRecord[]): string {
  return `groups:${groups.map(serializeGroup).join(";")}`;
}

function serializeGroup(group: GroupRecord): string {
  const head = `${int(group.id)},${int(group.leader)}`;
  const order =
    group.memberOrder === undefined
      ? ""
      : `,${group.memberOrder.map(int).join("/")}`;
  const mark = group.addedAsGroup === true ? ",added" : "";
  return `${head}${order}${mark}`;
}

/**
 * The populator line (FOUND-20, plan 21-06): `repop:` then the next
 * repopulation tick and the roll counter, comma-joined. `hashWorld` prints it
 * only while the clock is not pristine, after the `groups:` line.
 */
export function serializePopulator(populator: PopulatorClock): string {
  return `repop:${int(populator.nextTick)},${int(populator.rolls)}`;
}

/**
 * The station line (FOUND-20, plan 21-06, owner decision D2): `station:` then
 * the alert level, the launch counter and the marked offender ids joined by
 * `/` (an empty list leaves the text ending at the comma, so `station:3,0,` is
 * the alert-only line and no list can forge another field). The launch block
 * (plan 23-18) follows the marks as `,N` only when it is present, so a record
 * without one prints exactly as before the amendment. The four fields of plan
 * 25-12 follow, each only when present, as one tagged segment: `;tgt:` the
 * target, `;dis:` the aggressor, the sender and the tick, `;wake:` the next
 * evaluation and `;pend:` the queued launches in order, each as
 * `pendingToken` prints it, joined by `/`. The tick of the station's E.C.M.
 * (plan 34-04) is the last tag, `;ecm:`, again only when present. A tag names
 * its field and no value holds a `;`, so no field can forge another.
 * `hashWorld` prints it only while the record is not pristine, after the
 * `repop:` line and before the combat line.
 */
export function serializeStation(station: StationRecord): string {
  const block =
    station.launchBlockedUntil === undefined
      ? ""
      : `,${int(station.launchBlockedUntil)}`;
  let text = `station:${int(station.alert)},${int(station.launched)},${station.marks.map(int).join("/")}${block}`;
  if (station.target !== undefined) text += `;tgt:${int(station.target)}`;
  const distress = station.distress;
  if (distress !== undefined) {
    text += `;dis:${int(distress.aggressor)},${int(distress.sender)},${int(distress.tick)}`;
  }
  if (station.wakeAt !== undefined) text += `;wake:${int(station.wakeAt)}`;
  const pending = station.pending;
  if (pending !== undefined && pending.length > 0) {
    text += `;pend:${pending.map(pendingToken).join("/")}`;
  }
  if (station.ecmDueTick !== undefined) {
    text += `;ecm:${int(station.ecmDueTick)}`;
  }
  return text;
}

/**
 * One queued launch of the `;pend:` segment: `kind.role.id` for a police or
 * defence launch (plan 25-12), `patrol.role` for a patrol launch and
 * `traffic.roll.gate.member`, then `.group` only when present (`.0` for an
 * escort its abandoning mother released, Phase 32), for a traffic launch
 * (plan 26-07). The kind leads, so no shape can forge another.
 */
function pendingToken(entry: StationPending): string {
  switch (entry.kind) {
    case "police":
    case "defence":
      return `${entry.kind}.${entry.role}.${int(entry.target)}`;
    case "patrol":
      return `patrol.${entry.role}`;
    case "traffic": {
      const group = entry.group === undefined ? "" : `.${int(entry.group)}`;
      return `traffic.${int(entry.roll)}.${int(entry.gate)}.${int(entry.member)}${group}`;
    }
    default: {
      const exhaustive: never = entry;
      return exhaustive;
    }
  }
}

/**
 * The E.C.M. line (FOUND-23, plan 34-04): the label `ecm:` then every running
 * blast as `owner,x,y,z,startTick,pulsesLeft`, in the order they were fired,
 * joined by `/`. `hashWorld` prints it only while the list is not empty, after
 * the `station:` line and before the combat line.
 */
export function serializeEcmBlasts(blasts: readonly EcmBlast[]): string {
  return `ecm:${blasts.map(serializeEcmBlast).join("/")}`;
}

function serializeEcmBlast(blast: EcmBlast): string {
  const { x, y, z } = blast.position;
  return `${int(blast.ownerId)},${canon(x)},${canon(y)},${canon(z)},${int(blast.startTick)},${int(blast.pulsesLeft)}`;
}

/**
 * The world's contribution to the hash text: "" while the world has never
 * spawned anything, otherwise `worldSeed=`, `nextId=`, `rng=` and `aiDropped=`
 * lines followed by one entity line per live non-dead entity in ascending id
 * order. The AI queue is never printed: it is empty at every tick boundary.
 */
export function serializeWorldSection(world: World): string {
  if (isNeverSpawned(world)) return "";
  const lines = [
    `worldSeed=${int(world.worldSeed)}`,
    `nextId=${int(world.store.nextId)}`,
    `rng=${int(world.rng.s)}`,
    `aiDropped=${int(world.aiDropped)}`,
  ];
  for (const entity of world.store.live) {
    if (!entity.dead) lines.push(serializeEntity(entity));
  }
  return lines.join("\n");
}

/** `[id, hash]` of every live non-dead dynamic entity, ascending by id. */
export function entityHashes(world: World): [EntityId, string][] {
  const pairs: [EntityId, string][] = [];
  for (const entity of world.store.live) {
    if (!entity.dead) pairs.push([entity.id, fnv1a32(serializeEntity(entity))]);
  }
  return pairs;
}

/**
 * The flight hash with the world section appended once anything spawned, and
 * the player's combat line appended once the combat state is not pristine.
 *
 * The combat rule is the same device as `isNeverSpawned` (Pattern 3): a run
 * that never fights, never changes view and never docks damaged leaves the
 * combat state field-for-field equal to `createPlayerCombatState()`
 * (`isPristineCombat`), prints nothing, and hashes exactly as it did before
 * combat existed, so the pinned flight hashes and the traffic-off hashes hold.
 * An absent state prints nothing either. The combat line follows the world
 * section, or the flight text when that section is empty. The state is repaired
 * first (`sanitizeCombat`, idempotent and a no-op on a state `stepPlayerCombat`
 * produced), so a poisoned value can neither read as pristine nor reach `canon`
 * (T-13-15).
 *
 * The static-health line (D-08, D-09) follows the world section and precedes the
 * combat line, and prints only when `world.staticHealth` is not pristine; this
 * holds for a never-spawned world too (its section is empty, the line still
 * prints). The buoys line (PD-01, PD-02) follows the static-health line and
 * precedes the combat line under the same rule, printed only when
 * `world.buoys` is not pristine. The v5 world records (FOUND-20, plan 21-06)
 * follow the buoys line as `groups:`, `repop:` and `station:`, each under the
 * same rule, and the running E.C.M. blasts (FOUND-23, plan 34-04) follow them
 * as `ecm:`, still before the combat line. A hash call can mutate the world:
 * `sanitizeStaticHealth` repairs `world.staticHealth` and `sanitizeBuoyStates`
 * repairs `world.buoys` in place before printing (so a poisoned buoy can
 * neither reach `canon`, which throws on a non-finite number, nor read as
 * pristine), and `sanitizeGroups`, `sanitizePopulator` and `sanitizeStation`
 * do the same for the v5 records (a malformed or unsorted list is repaired
 * first, so equal content always prints the same text) and `sanitizeEcmBlasts`
 * for the blasts, as the existing `sanitizeCombat(combat)` call already repairs
 * the combat state. That reaches callers that read like pure reads: the `?test=1`
 * probe's `worldHash` (`src/app/session/probe-publisher.ts:171-179`) and the
 * acceptance detectors (`tests/acceptance/detectors.ts`). The mutation is harmless there because it
 * changes a value only when the state is already corrupt.
 */
export function hashWorld(
  player: FlightState,
  world: World | undefined,
  combat?: PlayerCombatState,
): string {
  const section = world === undefined ? "" : serializeWorldSection(world);
  let text = serializeFlight(player) + (section === "" ? "" : `\n${section}`);
  if (world !== undefined) {
    // Repair first so a poisoned value cannot reach `canon` or read as pristine.
    sanitizeStaticHealth(world);
    sanitizeBuoyStates(world);
    sanitizeGroups(world);
    sanitizePopulator(world);
    sanitizeStation(world);
    sanitizeEcmBlasts(world);
    if (!isPristineStaticHealth(world.staticHealth)) {
      text += `\n${serializeStaticHealth(world.staticHealth)}`;
    }
    if (!isPristineBuoyStates(world.buoys)) {
      text += `\n${serializeBuoyStates(world.buoys)}`;
    }
    // The v5 world records (FOUND-20), each only when not pristine, in the
    // fixed order groups, repop, station, before the combat line.
    if (!isPristineGroups(world.groups)) {
      text += `\n${serializeGroups(world.groups)}`;
    }
    if (!isPristinePopulator(world.populator)) {
      text += `\n${serializePopulator(world.populator)}`;
    }
    if (!isPristineStation(world.station)) {
      text += `\n${serializeStation(world.station)}`;
    }
    // The running E.C.M. blasts (FOUND-23), the last world line.
    if (!isPristineEcmBlasts(world.ecmBlasts)) {
      text += `\n${serializeEcmBlasts(world.ecmBlasts)}`;
    }
  }
  if (combat !== undefined) {
    // Repair first so a poisoned value cannot read as pristine or reach `canon`.
    sanitizeCombat(combat);
    if (!isPristineCombat(combat)) text += `\n${serializeCombat(combat)}`;
  }
  return fnv1a32(text);
}

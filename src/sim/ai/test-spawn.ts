// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The `?test=1` shooter seam (CBT-07, D-11): put one scripted test pilot in the
 * player's sights so a browser spec can watch shields and energy fall without
 * a combat AI existing yet.
 *
 * This is a world-side helper, not an AI module: it spawns into a world and
 * reads the flight state, so the lint zone for AI code does not apply to it
 * (the one carve-out in `eslint.config.js`). The populator never calls it; only
 * the `?test=1` hook does, and that taints the session first so no autosave can
 * make the spawned ship durable.
 *
 * `spawnTestFlyers` (plan 14-16) is the second seam of the same kind: three
 * flight-script ships for the `?test=1` flying-NPC hook and the acceptance run.
 *
 * `spawnTestAttacker` (plan 17-10, D-02) is the third: one Viper that attacks
 * the player with Phase 14's attack behaviours and fires through the NPC fire
 * gate. Like the others it is reachable only from the `?test=1` hook, which
 * taints the session first, and it is for manual checks and UAT only.
 *
 * `spawnTestAnarchy` (plan 21-16, QUAL-09 staged) is the fourth: one inert ship
 * of every catalogue record on a ring ahead of the player, for the full-anarchy
 * draw-call spike (`tests/e2e/anarchy.spec.ts`). The ships have no AI.
 *
 * `spawnTestPods` (plan 24-17, CBT-11) is the fifth: cargo pods at rest ahead of
 * the player's scoop, for the pod draw-call reading and the scoop journey.
 *
 * `spawnTestCapsules` (plan 32-04, AI-17) is the sixth: escape capsules at rest
 * ahead of the player with fixed test crews and no AI, for the capsule's
 * collapse and rescue specs.
 */

import { PLAYER_SCOOP_POSITION } from "../combat/scoop.js";
import type { FlightState } from "../flight/state.js";
import {
  add,
  cos as mathCos,
  mul,
  normalize,
  normalizeVec,
  quat,
  quatFromUnitVectors,
  rotate,
  scale,
  sin as mathSin,
  sub,
  vec,
} from "../math.js";
import type { Quat, Vec3 } from "../math.js";
import { statsFor } from "../npc/stats.js";
import type { NpcFlightStats } from "../npc/stats.js";
import { spawnCapsule } from "../world/capsule.js";
import type { CapsuleModel } from "../world/capsule.js";
import type { CrewRecord } from "../world/crew.js";
import { DEBRIS_ENTITY_LIMIT, spawnCargoPiece } from "../world/debris.js";
import type { DebrisModel, PodContents } from "../world/debris.js";
import { CARGO_KINDS } from "../world/entity.js";
import type { SpawnInit } from "../world/entity.js";
import { MAX_ENTITIES, NO_ENTITY, PLAYER_ID } from "../world/ids.js";
import type { ScanClass } from "../world/ids.js";
import { MAX_UINT32 } from "../world/limits.js";
import { isScanClass } from "../world/populate.js";
import type { InertShipRecord } from "../world/populate.js";
import { createWorld, liveEntityCount, spawnEntity } from "../world/world.js";
import type { World } from "../world/world.js";
import type { FlightScript } from "./pilots/flight-script.js";
import { createFlightScriptAi } from "./pilots/flight-script.js";
import { createTestPilotAi } from "./pilots/test-pilot.js";

/** How far ahead of the player the shooter appears, in metres. */
export const TEST_SHOOTER_DISTANCE = 1_500;

/** The test pilot's hold range for the shooter, in metres (beyond the distance). */
export const TEST_SHOOTER_HOLD_RANGE = 2_000;

/** The player's nose: local -Z. */
const LOCAL_FORWARD = vec(0, 0, -1);

/**
 * The record key of the hook's shooter and attacker: the stock Viper (a police
 * fighter). The `?test=1` hooks `spawnTestShooter` and `spawnTestAttacker` are
 * called with this record. The aft-weapon tripwire that read it retired in
 * plan 23.1-16, which ported the aft attack branches: an aft-armed hook hull
 * would now select RUNNING_DEFENSE like any other aft-armed ship, and the
 * hook keeps the stock Viper, whose aft facing is empty.
 */
export const TEST_SHOOTER_KEY = "viper";

/**
 * The cargo kind a hook shooter with cargo spawns with: `plentiful`, fixture
 * data (orchestrator decision 3, plan 21-14). A kill releases pods whose kind
 * is resolved from the ship (`resolvePodCargoKind`); the hook names its kind, so
 * the pod contents never rely on the scarce-legal fallback of an unset kind.
 * Unused without `cargo`: a shooter without cargo is unchanged.
 */
export const TEST_SHOOTER_CARGO_KIND = CARGO_KINDS.indexOf("plentiful");

/** A half turn about the up axis: a ship's nose and tail swap. */
const HALF_TURN_ABOUT_UP = quat(0, 0, 1, 0);

/**
 * Spawn one firing test pilot of `record` ahead of the player, facing it.
 *
 * The ship appears `TEST_SHOOTER_DISTANCE` metres along the player's nose, turned
 * half a turn about the player's own up axis so its nose points back at the
 * player. Its AI is a test pilot with `fire: true`, already in its hold phase
 * with the player as its target, so every think asks the NPC fire gate and each
 * shot the gate lets out meets the player's hull by the shared hit rule. The target is the player by
 * construction, not by a scan: a station or planet nearer than the player could
 * otherwise win the scan and the shooter would fire at it instead.
 *
 * Returns whether the world accepted the ship. A record whose scan class is not
 * in the closed vocabulary is refused (false), as the populator does.
 *
 * `cargo` (Phase 16, D16-09) is the optional cargo capsule count the ship
 * carries, so a kill releases pods. It is put into the `SpawnInit` only when
 * defined: without it the spawn is bit for bit the Phase 15 one (cargo 0, no
 * cargo segment in the hash). A value outside `spawnEntity`'s domain (an
 * integer 0 to `MAX_ENTITY_CARGO`) is refused there, and nothing spawns. With
 * a `cargo` above 0 the ship also spawns with `cargoKind`
 * `TEST_SHOOTER_CARGO_KIND`; an explicit 0 stays the default (no pods, so no
 * kind to name) and is the same entity as no argument.
 */
export function spawnTestShooter(
  world: World,
  player: Pick<FlightState, "position" | "orientation">,
  record: InertShipRecord,
  tick: number,
  cargo?: number,
): boolean {
  if (!isScanClass(record.scanClass)) return false;
  const nose = rotate(player.orientation, LOCAL_FORWARD);
  const ai = createTestPilotAi(tick, {
    fire: true,
    holdRange: TEST_SHOOTER_HOLD_RANGE,
  });
  ai.params.phase = "hold";
  ai.params.targetId = PLAYER_ID;
  return spawnEntity(
    world,
    {
      kind: "ship",
      specKey: record.key,
      scanClass: record.scanClass,
      position: add(player.position, scale(nose, TEST_SHOOTER_DISTANCE)),
      orientation: normalize(mul(player.orientation, HALF_TURN_ABOUT_UP)),
      radius: record.radius,
      speed: 0,
      ai,
      maxEnergy: record.maxEnergy,
      energyRechargeRate: record.energyRechargeRate,
      ...(cargo === undefined
        ? {}
        : cargo === 0
          ? { cargo }
          : { cargo, cargoKind: TEST_SHOOTER_CARGO_KIND }),
    },
    tick,
  ).ok;
}

/**
 * How far ahead of the player the attacker appears, in metres: the flyers'
 * distance, inside the beam laser's 15,000 m range and outside the shooter's
 * 1,500 m, so the attack behaviours have room to close and break off.
 */
export const TEST_ATTACKER_DISTANCE = 3_000;

/**
 * Spawn one attacking NPC of `record` ahead of the player (Phase 17, D-02).
 *
 * The ship appears `TEST_ATTACKER_DISTANCE` metres along the player's nose,
 * turned half a turn about the player's up axis so its nose points back at the
 * player, as the shooter is placed. Its AI is a flight-script pilot whose
 * params are exactly script `attack`, phase `start`, the player as its target
 * (by construction, not by a scan), range 0, speed 0, frustrated 0 and
 * `fire: true`: it flies Oolite's attack behaviours and asks the NPC fire gate
 * at their fire sites, so its hits drain the player's shields and then energy.
 *
 * Returns whether the world accepted the ship. A record whose scan class is not
 * in the closed vocabulary is refused (false), as the populator does. It is the
 * third seam of its kind: world-side, reachable only from the `?test=1` hook
 * (which taints the session before it calls this) and from tests; the populator
 * never calls it.
 */
export function spawnTestAttacker(
  world: World,
  player: Pick<FlightState, "position" | "orientation">,
  record: InertShipRecord,
  tick: number,
): boolean {
  if (!isScanClass(record.scanClass)) return false;
  const nose = rotate(player.orientation, LOCAL_FORWARD);
  return spawnEntity(
    world,
    {
      kind: "ship",
      specKey: record.key,
      scanClass: record.scanClass,
      position: add(player.position, scale(nose, TEST_ATTACKER_DISTANCE)),
      orientation: normalize(mul(player.orientation, HALF_TURN_ABOUT_UP)),
      radius: record.radius,
      speed: 0,
      ai: createFlightScriptAi(tick, {
        script: "attack",
        targetId: PLAYER_ID,
        fire: true,
      }),
      maxEnergy: record.maxEnergy,
      energyRechargeRate: record.energyRechargeRate,
    },
    tick,
  ).ok;
}

/** How far from the player each test flyer appears, in metres. */
export const TEST_FLYER_DISTANCE = 3_000;

/**
 * The flight-script ranges, in metres: the station script stops at this centre
 * distance from the station, the intercept script at this range from the
 * player's hull, and the flee script is done beyond this range (the scanner
 * range). They equal `STATION_SCRIPT_RANGE_M`, `INTERCEPT_SCRIPT_RANGE_M` and
 * `FLEE_SCRIPT_RANGE_M` of `tests/acceptance/thresholds.ts`, which a test pins.
 * `Object.freeze(...)`, because the AI zone's lint refuses an exported object
 * literal (`AI_MODULE_STATE_BANS`).
 */
export const FLYER_SCRIPT_RANGES = Object.freeze({
  station: 3_500,
  intercept: 1_500,
  flee: 25_600,
});

/** The player's nose is local -Z and its left is local -X. */
const LOCAL_LEFT = vec(-1, 0, 0);

/** The interceptor and the fleer appear this far off the player's nose. */
const FLYER_SPREAD_ANGLE = Math.PI / 6;

/** The record's scan class when it is in the closed vocabulary, else undefined. */
function scanClassOf(record: InertShipRecord): ScanClass | undefined {
  return isScanClass(record.scanClass) ? record.scanClass : undefined;
}

/** The three records `spawnTestFlyers` spawns, by script. */
export interface FlyerRecords {
  readonly station: InertShipRecord;
  readonly intercept: InertShipRecord;
  readonly flee: InertShipRecord;
}

/** Everything `spawnEntity` needs of one flyer, besides the record. */
interface FlyerPlan {
  readonly script: FlightScript;
  readonly record: InertShipRecord;
  readonly scanClass: ScanClass;
  readonly position: Vec3;
  readonly orientation: Quat;
  readonly range: number;
}

/**
 * Spawn three flight-script ships `TEST_FLYER_DISTANCE` metres from the player
 * (WORLD-07, the `?test=1` hook, plan 14-16): a station flyer flying to the main
 * station, an interceptor flying at the player and a fleer flying away from it.
 * Each starts at its compiled maximum speed (`flight`, the compiled flight
 * table; Oolite's defaults when absent).
 *
 *  - The station flyer is 90 degrees left of the player's nose, with its own
 *    nose (local -Z) on `station`, the station's centre. Dead ahead of a
 *    just-launched player it would start pointing away from the station and fly
 *    back along the player's track.
 *  - The interceptor is 30 degrees left and the fleer 30 degrees right of the
 *    nose, both facing along it. The fleer's approach aspect to the player is
 *    then cos 30 degrees, below performFlee's 0.9995, so it takes FLEE_TARGET
 *    with no evasive draw.
 *
 * It validates all three records (a scan class in the closed vocabulary) and
 * that the world has room for three more live ships first, and returns false
 * without spawning anything if either fails. It returns true only if all three
 * spawned. If `spawnEntity` still refuses a ship after an earlier one spawned (a
 * case the pre-validation does not foresee, such as an exhausted id counter),
 * the earlier ships stay in the world and the function returns false: that
 * state is tainted. The `?test=1` hook taints the session before it calls this,
 * so no autosave can make such a state durable (T-14-40).
 *
 * Like `spawnTestShooter` it is world-side and used only by the `?test=1` hook
 * and by tests; the populator never calls it.
 */
export function spawnTestFlyers(
  world: World,
  player: Pick<FlightState, "position" | "orientation">,
  records: FlyerRecords,
  flight: readonly NpcFlightStats[] | undefined,
  tick: number,
  station: Vec3,
): boolean {
  const stationClass = scanClassOf(records.station);
  const interceptClass = scanClassOf(records.intercept);
  const fleeClass = scanClassOf(records.flee);
  if (
    stationClass === undefined ||
    interceptClass === undefined ||
    fleeClass === undefined ||
    MAX_ENTITIES - liveEntityCount(world) < 3
  ) {
    return false;
  }
  const nose = rotate(player.orientation, LOCAL_FORWARD);
  const left = rotate(player.orientation, LOCAL_LEFT);
  const around = (side: number, ahead: number): Vec3 =>
    add(
      player.position,
      add(
        scale(nose, TEST_FLYER_DISTANCE * ahead),
        scale(left, TEST_FLYER_DISTANCE * side),
      ),
    );
  const cos = mathCos(FLYER_SPREAD_ANGLE);
  const sin = mathSin(FLYER_SPREAD_ANGLE);
  const stationPosition = around(1, 0);
  const plans: readonly FlyerPlan[] = [
    {
      script: "station",
      record: records.station,
      scanClass: stationClass,
      position: stationPosition,
      orientation: normalize(
        quatFromUnitVectors(
          LOCAL_FORWARD,
          normalizeVec(sub(station, stationPosition)),
        ),
      ),
      range: FLYER_SCRIPT_RANGES.station,
    },
    {
      script: "intercept",
      record: records.intercept,
      scanClass: interceptClass,
      position: around(sin, cos),
      orientation: player.orientation,
      range: FLYER_SCRIPT_RANGES.intercept,
    },
    {
      script: "flee",
      record: records.flee,
      scanClass: fleeClass,
      position: around(-sin, cos),
      orientation: player.orientation,
      range: FLYER_SCRIPT_RANGES.flee,
    },
  ];
  let spawned = 0;
  for (const plan of plans) {
    const speed = statsFor(flight, plan.record.key).maxFlightSpeed;
    const result = spawnEntity(
      world,
      {
        kind: "ship",
        specKey: plan.record.key,
        scanClass: plan.scanClass,
        position: plan.position,
        orientation: plan.orientation,
        radius: plan.record.radius,
        speed,
        ai: createFlightScriptAi(tick, {
          script: plan.script,
          ...(plan.script === "station" ? {} : { targetId: PLAYER_ID }),
          range: plan.range,
          speed,
        }),
        maxEnergy: plan.record.maxEnergy,
        energyRechargeRate: plan.record.energyRechargeRate,
      },
      tick,
    );
    if (!result.ok) return false;
    spawned += 1;
  }
  return spawned === plans.length;
}

/**
 * The radius of the anarchy ring, in metres, in the plane square to the player's
 * nose. At 1,200 m the 31 catalogue hulls (largest radius about 86 m) sit about
 * 243 m apart, so none touches another, and the ring stays well clear of the
 * nose axis the cargo shooter and the player's lasers use.
 */
export const ANARCHY_RING_RADIUS_M = 1_200;

/** How far along the player's nose the ring's centre lies, in metres. */
export const ANARCHY_RING_AHEAD_M = 2_500;

/** The player's right is local +X and its up is local +Y. */
const LOCAL_RIGHT = vec(1, 0, 0);
const LOCAL_UP = vec(0, 1, 0);

/**
 * Spawn one inert ship of every record on a ring ahead of the player (plan
 * 21-16; QUAL-09 staged, D-05, RESEARCH 8.2): the full-anarchy draw-call spike
 * fixture. A browser spec calls it through the `?test=1` hook, waits for every
 * model to load and reads the draw calls and triangles of the scene.
 *
 * The ring's centre is `ANARCHY_RING_AHEAD_M` along the player's nose; its
 * plane is square to the nose and its radius `ANARCHY_RING_RADIUS_M`. The ship
 * of the i-th record of `records` sits at angle `2 pi i / records.length`,
 * counted from the player's right towards its up, with the player's own
 * orientation, at rest. The slot is the record's index in the list, so skipping
 * a record the world would refuse never moves the others. Each ship carries its
 * record's radius and energy.
 *
 * The ships are inert by design: no AI, so they make no fire decision (the
 * `test-spawn-import` guard of plan 23.1-20 keeps this seam behind the hook;
 * the aft tripwire was retired by plan 23.1-16, which ported the aft attack
 * branches). The cargo shooter of
 * the same spike is `spawnTestShooter`, which stays on the nose axis inside
 * the ring.
 *
 * It is total and all or nothing: a record whose domain the world refuses (a
 * scan class outside the closed vocabulary, a non-finite or non-positive radius,
 * an illegal energy, a non-finite pose) is skipped, found by trial-spawning the
 * very same init into a scratch world, so the rules are `spawnEntity`'s own. It
 * returns false and leaves the world untouched when no record is valid, when the
 * world lacks room for every valid one, or when the id counter could not number
 * them all; otherwise it spawns one ship per valid record and returns true.
 *
 * Like the other seams it is reachable only from the `?test=1` hook and from
 * tests; the hook taints the session once the call returns (synchronously, so
 * no save runs in between), and the populator never calls it.
 */
export function spawnTestAnarchy(
  world: World,
  player: Pick<FlightState, "position" | "orientation">,
  records: readonly InertShipRecord[],
  tick: number,
): boolean {
  const nose = rotate(player.orientation, LOCAL_FORWARD);
  const right = rotate(player.orientation, LOCAL_RIGHT);
  const up = rotate(player.orientation, LOCAL_UP);
  const centre = add(player.position, scale(nose, ANARCHY_RING_AHEAD_M));
  const free = MAX_ENTITIES - liveEntityCount(world);
  const trial = createWorld(0);
  const inits: SpawnInit[] = [];
  for (const [index, record] of records.entries()) {
    const scanClass = scanClassOf(record);
    if (scanClass === undefined) continue;
    const angle = (2 * Math.PI * index) / records.length;
    const init: SpawnInit = {
      kind: "ship",
      specKey: record.key,
      scanClass,
      position: add(
        centre,
        add(
          scale(right, ANARCHY_RING_RADIUS_M * mathCos(angle)),
          scale(up, ANARCHY_RING_RADIUS_M * mathSin(angle)),
        ),
      ),
      orientation: player.orientation,
      radius: record.radius,
      speed: 0,
      maxEnergy: record.maxEnergy,
      energyRechargeRate: record.energyRechargeRate,
    };
    if (!spawnEntity(trial, init, tick).ok) continue;
    inits.push(init);
    // More valid records than the world has room for: refuse before spawning.
    if (inits.length > free) return false;
  }
  const lastId = world.store.nextId + inits.length - 1;
  if (
    inits.length === 0 ||
    !Number.isSafeInteger(lastId) ||
    lastId > MAX_UINT32
  ) {
    return false;
  }
  for (const init of inits) {
    if (!spawnEntity(world, init, tick).ok) return false;
  }
  return true;
}

/** How far ahead of the player's scoop the first test pod sits, in metres. */
export const TEST_POD_DISTANCE = 200;

/** The gap between two test pods along the player's nose, in metres. */
export const TEST_POD_SPACING = 20;

/** The most pods one `spawnTestPods` call places. */
export const MAX_TEST_PODS = 10;

/** What every test pod carries: 1 t of Food. */
const TEST_POD_CONTENTS: PodContents = Object.freeze({
  commodity: "food",
  amount: 1,
});

/**
 * Spawn `count` cargo pods at rest ahead of the player (plan 24-17, CBT-11).
 *
 * The pods sit on the line through the player's scoop (`PLAYER_SCOOP_POSITION`)
 * along the nose, the first `TEST_POD_DISTANCE` metres from the scoop and each
 * further one `TEST_POD_SPACING` metres on, so a ship flying straight on reaches
 * them one by one. Each is `podModel` with the player's orientation and 1 t of
 * Food, spawned by the same `spawnCargoPiece` a kill and a jettison use.
 *
 * It returns false and leaves the world untouched when `count` is not an integer
 * 1 to `MAX_TEST_PODS`, when the debris gate would refuse any of the pods, or
 * when the first pod is refused (a pose or a model outside the world's domain).
 *
 * Like the other seams it is reachable only from the `?test=1` hook, which
 * taints the session first, and from tests.
 */
export function spawnTestPods(
  world: World,
  player: Pick<FlightState, "position" | "orientation">,
  podModel: DebrisModel,
  tick: number,
  count = 1,
): boolean {
  if (!Number.isInteger(count) || count < 1 || count > MAX_TEST_PODS) {
    return false;
  }
  if (liveEntityCount(world) + count - 1 >= DEBRIS_ENTITY_LIMIT) return false;
  const { position, orientation } = player;
  const scoop = add(position, rotate(orientation, PLAYER_SCOOP_POSITION));
  const nose = rotate(orientation, LOCAL_FORWARD);
  for (let i = 0; i < count; i += 1) {
    const ahead = TEST_POD_DISTANCE + i * TEST_POD_SPACING;
    const pod = spawnCargoPiece(
      world,
      podModel,
      {
        position: add(scoop, scale(nose, ahead)),
        orientation,
        velocity: vec(0, 0, 0),
      },
      tick,
      TEST_POD_CONTENTS,
    );
    if (pod === undefined) return false;
  }
  return true;
}

/** Lave, system 7 of the first galaxy: the test crews' origin. */
const TEST_CREW_ORIGIN = 7;

/**
 * The three fixed crews of the test capsules, in spawn order and then again:
 * insured (legal status 0, insurance 125), legal (legal status 40, no
 * insurance) and neither (0, 0), each with a fixed seed and origin Lave, so a
 * spec that docks with them is deterministic (plan 32-12).
 */
export const TEST_CAPSULE_CREWS: readonly CrewRecord[] = Object.freeze([
  Object.freeze({
    seed: Object.freeze([0x11, 0x22, 0x33, 0x44, 0x55, 0x66] as const),
    originSystem: TEST_CREW_ORIGIN,
    legalStatus: 0,
    insuranceCredits: 125,
  }),
  Object.freeze({
    seed: Object.freeze([0x21, 0x43, 0x65, 0x87, 0xa9, 0xcb] as const),
    originSystem: TEST_CREW_ORIGIN,
    legalStatus: 40,
    insuranceCredits: 0,
  }),
  Object.freeze({
    seed: Object.freeze([0x9e, 0x37, 0x79, 0xb9, 0x7f, 0x4a] as const),
    originSystem: TEST_CREW_ORIGIN,
    legalStatus: 0,
    insuranceCredits: 0,
  }),
]);

/**
 * Where `spawnTestCapsules` puts its capsules: `"scoop"` on the line through
 * the player's scoop along the nose (to be scooped), `"nose"` on the line
 * through the player's position along the nose (in the laser's line).
 */
export type TestCapsuleLine = "scoop" | "nose";

/**
 * Spawn `count` escape capsules at rest ahead of the player (plan 32-04,
 * AI-17), on `line`: the first `TEST_POD_DISTANCE` metres ahead and each
 * further one `TEST_POD_SPACING` metres on, with the player's orientation,
 * the crews of `TEST_CAPSULE_CREWS` in turn, no owner, no AI, temperature 0
 * and the idle behaviour, each through `spawnCapsule`.
 *
 * It returns false and leaves the world untouched when `count` is not an
 * integer 1 to `MAX_TEST_PODS`, when `line` is neither line, when the debris
 * gate would refuse any of the capsules, or when the first capsule is refused
 * (a pose or a model outside the world's domain). A later capsule refused
 * (its pose further along the nose outside the domain, or a spent id range:
 * the debris gate above is the only check made for the whole batch) returns
 * false too and keeps the capsules spawned before it; a spent id range can
 * refuse any capsule of the batch: the first keeps none, a later one keeps the
 * earlier ones. Reachable only from the `?test=1`
 * hook, which taints the session first, and from tests.
 */
export function spawnTestCapsules(
  world: World,
  player: Pick<FlightState, "position" | "orientation">,
  model: CapsuleModel,
  tick: number,
  count = 1,
  line: TestCapsuleLine = "scoop",
): boolean {
  if (!Number.isInteger(count) || count < 1 || count > MAX_TEST_PODS) {
    return false;
  }
  if (line !== "scoop" && line !== "nose") return false;
  if (liveEntityCount(world) + count - 1 >= DEBRIS_ENTITY_LIMIT) return false;
  const { position, orientation } = player;
  const start =
    line === "scoop"
      ? add(position, rotate(orientation, PLAYER_SCOOP_POSITION))
      : position;
  const nose = rotate(orientation, LOCAL_FORWARD);
  for (let i = 0; i < count; i += 1) {
    const crew = TEST_CAPSULE_CREWS[i % TEST_CAPSULE_CREWS.length];
    if (crew === undefined) return false;
    const ahead = TEST_POD_DISTANCE + i * TEST_POD_SPACING;
    const id = spawnCapsule(world, model, {
      position: add(start, scale(nose, ahead)),
      orientation,
      velocity: vec(0, 0, 0),
      tick,
      crew,
      ownerId: NO_ENTITY,
      temperature: 0,
      ai: null,
    });
    if (id === NO_ENTITY) return false;
  }
  return true;
}

// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The Wegolite side of the abandonment comparison (ROADMAP Phase 33, criterion
 * 3; QUAL-16; plan 33-04): each function stages one row of the staging
 * contract, Part 1 of `./abandonment-thresholds.ts`, on an empty Lave twin and
 * returns plain counts. The cases, places and counts are that file's; nothing
 * here decides a verdict.
 *
 * What the contract calls a staging fault throws here: a ship off its place, a
 * refused spawn or launch, an energy off its case's value, a hand-off without
 * exactly one capsule, a round that leaves something behind.
 */

import { ticks } from "../../src/sim/ai/time.js";
import { resolveShots } from "../../src/sim/combat/step.js";
import type { HitRecord } from "../../src/sim/combat/ledger.js";
import {
  add,
  axisAngle,
  cross,
  dot,
  length,
  mul,
  normalizeVec,
  quatFromUnitVectors,
  rotate,
  scale,
  sub,
  vec,
} from "../../src/sim/math.js";
import type { Quat, Vec3 } from "../../src/sim/math.js";
import type { NpcStepFacts } from "../../src/sim/npc/stats.js";
import { npcStepFactsFor } from "../../src/sim/sim.js";
import { isEscapeCapsule } from "../../src/sim/world/capsule.js";
import { DEBRIS_ENTITY_LIMIT } from "../../src/sim/world/debris.js";
import type { Entity } from "../../src/sim/world/entity.js";
import type { SystemLayout } from "../../src/sim/world/layout.js";
import { npcHasEscapePod } from "../../src/sim/world/pod-fit.js";
import { isScanClass } from "../../src/sim/world/populate.js";
import {
  killEntity,
  liveEntityCount,
  spawnEntity,
} from "../../src/sim/world/world.js";
import type { World } from "../../src/sim/world/world.js";
import { aiWorldTwin, parkPlayer } from "../helpers/ai-world.js";
import type { AiWorldTwin } from "../helpers/ai-world.js";
import {
  HIT_EMITTER_HULL,
  HIT_ENERGY_TOLERANCE,
  HIT_GRID_SIDE,
  HIT_GRID_SPACING_METRES,
  HIT_HULL,
  HIT_HULL_MAX_ENERGY,
  HIT_SHIPS_PER_ROUND,
  HIT_WAIT_SECONDS,
  LAVE_PLANET_RADIUS_METRES,
  LAVE_STATION_PLANET_METRES,
  LAVE_WITCHPOINT_PLANET_METRES,
  PLACE_TOLERANCE_METRES,
  SITE_BEYOND_STATION_METRES,
} from "./abandonment-thresholds.js";
import type { HitCase } from "./abandonment-thresholds.js";

/** Launches out of rolls, in the shape of the reader's session records. */
export interface HitCount {
  readonly launches: number;
  readonly rolls: number;
}

/** A ship's nose and top in its own axes. */
const NOSE = vec(0, 0, -1);
const TOP = vec(0, 1, 0);

/** Below this a direction has no part in a plane. */
const NO_PART = 1e-3;

/** Fewer ships than wanted after this many spawns means a broken pod test. */
const MAX_PICKS_PER_ROUND = 1_000;

/**
 * C1, one case: `rolls` ships that carry a pod are hit once each, in rounds,
 * by a real hit through `resolveShots`; returns how many were abandoned.
 */
export function stageHitCase(
  epoch: number,
  hitCase: HitCase,
  rolls: number,
): HitCount {
  if (!hitCase.pod) throw new Error(`${hitCase.id} is staged in plan 33-06`);
  const twin = emptyTwin(epoch);
  let counted = 0;
  let launches = 0;
  while (counted < rolls) {
    const victims = Math.min(HIT_SHIPS_PER_ROUND, rolls - counted);
    launches += stageHitRound(twin, hitCase, victims);
    counted += victims;
  }
  return { launches, rolls: counted };
}

/** One round of C1; returns its launches and leaves the world as it was. */
function stageHitRound(
  twin: AiWorldTwin,
  hitCase: HitCase,
  victims: number,
): number {
  const { world } = twin;
  const before = liveEntityCount(world);
  const site = placeF(twin.layout);
  const attitude = attitudeAt(twin.layout);
  const places = hitGrid(twin.layout, site);
  const emitter = spawnHull(twin, HIT_EMITTER_HULL, site, attitude);
  const ships = spawnFitted(twin, HIT_HULL, places.slice(0, victims), attitude);

  stepTicks(twin, ticks(HIT_WAIT_SECONDS));
  checkPlace(emitter, site);
  ships.forEach((ship, index) => {
    checkPlace(ship, places[index]);
    if (ship.maxEnergy !== HIT_HULL_MAX_ENERGY) {
      throw new Error(`${HIT_HULL} has ${String(ship.maxEnergy)} of energy`);
    }
    ship.energy = hitCase.energy;
  });
  // Above the limit a launch is refused without a word (`debrisAdmitted`).
  if (liveEntityCount(world) + victims >= DEBRIS_ENTITY_LIMIT) {
    throw new Error("the round is too large for its launches");
  }
  dealHits(twin, emitter, ships, hitCase.damage);

  const hulks = ships.filter((ship) => ship.hulk);
  for (const ship of ships) {
    if (Math.abs(ship.energy - hitCase.energyLeft) > HIT_ENERGY_TOLERANCE) {
      throw new Error(`${hitCase.id} left ${String(ship.energy)} of energy`);
    }
  }
  const capsules = world.store.live.filter((entity) => isEscapeCapsule(entity));
  if (capsules.length !== hulks.length) {
    throw new Error(
      `${String(hulks.length)} hulks, ${String(capsules.length)} capsules`,
    );
  }
  clearShips(world);
  // The next round's ids and ticks differ from this one's: the roll of a hit
  // is keyed by both.
  stepTicks(twin, 1);
  if (liveEntityCount(world) !== before) {
    throw new Error("the round left something behind");
  }
  return hulks.length;
}

/**
 * One laser hit of `damage` from `emitter` on each ship, in one combat step of
 * no length: a combat step recharges the ships before its hits, and in Oolite
 * no time passes between setting the energy and the hit.
 */
function dealHits(
  twin: AiWorldTwin,
  emitter: Entity,
  ships: readonly Entity[],
  damage: number,
): void {
  const { state, world, layout, options, combat, config } = twin;
  const records = ships.map((ship): HitRecord => ({
    kind: "laser",
    source: emitter.id,
    target: ship.id,
    amount: damage,
    sourcePosition: emitter.position,
  }));
  const facts: NpcStepFacts = npcStepFactsFor(
    options,
    combat,
    { player: state, layout, world },
    config,
  );
  resolveShots(
    world,
    true,
    state,
    undefined,
    [],
    options,
    0,
    layout,
    undefined,
    undefined,
    records,
    facts,
  );
}

// Places and the one attitude

/** A Lave twin without traffic, the player parked beside the station. */
function emptyTwin(epoch: number): AiWorldTwin {
  const twin = aiWorldTwin({ epoch, arrange: clearShips });
  parkPlayer(twin);
  clearShips(twin.world);
  stepTicks(twin, 1);
  checkGeometry(twin.layout);
  if (liveEntityCount(twin.world) !== 0)
    throw new Error("the twin has traffic");
  return twin;
}

/** Lave as the contract states it: the places below are measured from it. */
function checkGeometry({ planet, station, witchpoint }: SystemLayout): void {
  const stated: readonly (readonly [string, number, number])[] = [
    ["planet radius", planet.radius, LAVE_PLANET_RADIUS_METRES],
    [
      "station to planet",
      length(sub(station.position, planet.position)),
      LAVE_STATION_PLANET_METRES,
    ],
    [
      "witchpoint to planet",
      length(sub(witchpoint.position, planet.position)),
      LAVE_WITCHPOINT_PLANET_METRES,
    ],
  ];
  for (const [what, found, expected] of stated) {
    if (Math.abs(found - expected) > PLACE_TOLERANCE_METRES) {
      throw new Error(`${what}: ${String(found)}, not ${String(expected)}`);
    }
  }
}

/** F: beyond the station on the line from the planet through the station. */
function placeF({ planet, station }: SystemLayout): Vec3 {
  const outward = normalizeVec(sub(station.position, planet.position));
  return add(station.position, scale(outward, SITE_BEYOND_STATION_METRES));
}

/** The contract's one attitude: where a ship's top and nose point. */
function directions({ planet, station }: SystemLayout): {
  readonly top: Vec3;
  readonly nose: Vec3;
} {
  const top = normalizeVec(sub(planet.position, station.position));
  const y = vec(0, 1, 0);
  return { top, nose: normalizeVec(sub(y, scale(top, dot(y, top)))) };
}

function attitudeAt(layout: SystemLayout): Quat {
  const { top, nose } = directions(layout);
  const swing = quatFromUnitVectors(NOSE, nose);
  const swungTop = rotate(swing, TOP);
  const roll = Math.atan2(dot(cross(swungTop, top), nose), dot(swungTop, top));
  return mul(axisAngle(nose.x, nose.y, nose.z, roll), swing);
}

/**
 * The directions of a grid at `centre`: rows along the part of the ships' top
 * that lies in the plane at right angles to the line from the station to
 * `centre` or, where the top is that plane's normal, along the nose.
 */
function gridAxes(
  layout: SystemLayout,
  centre: Vec3,
): { readonly row: Vec3; readonly column: Vec3 } {
  const { top, nose } = directions(layout);
  const normal = normalizeVec(sub(centre, layout.station.position));
  const inPlane = (v: Vec3): Vec3 => sub(v, scale(normal, dot(v, normal)));
  const topPart = inPlane(top);
  const row = normalizeVec(length(topPart) < NO_PART ? inPlane(nose) : topPart);
  return { row, column: normalizeVec(cross(normal, row)) };
}

/** The places of C1 around the emitter, which stands on the middle one. */
function hitGrid(layout: SystemLayout, centre: Vec3): Vec3[] {
  const { row, column } = gridAxes(layout, centre);
  const middle = (HIT_GRID_SIDE - 1) / 2;
  const steps = Array.from({ length: HIT_GRID_SIDE }, (_, i) => i - middle);
  return steps
    .flatMap((across) => steps.map((along) => [along, across] as const))
    .filter(([along, across]) => along !== 0 || across !== 0)
    .map(([along, across]) =>
      add(
        centre,
        add(
          scale(row, along * HIT_GRID_SPACING_METRES),
          scale(column, across * HIT_GRID_SPACING_METRES),
        ),
      ),
    );
}

function checkPlace(ship: Entity, place: Vec3 | undefined): void {
  if (
    place === undefined ||
    ship.dead ||
    length(sub(ship.position, place)) > PLACE_TOLERANCE_METRES
  ) {
    throw new Error(`${ship.specKey} ${String(ship.id)} is not on its place`);
  }
}

// Ships

/** Removes every ship, hulk, capsule and piece of debris. */
function clearShips(world: World): void {
  for (const entity of [...world.store.live]) killEntity(world, entity.id);
}

function stepTicks(twin: AiWorldTwin, count: number): void {
  for (let i = 0; i < count; i += 1) twin.step();
}

/** A ship of the compiled hull `key` at rest on `place`, without an AI. */
function spawnHull(
  twin: AiWorldTwin,
  key: string,
  place: Vec3,
  attitude: Quat,
): Entity {
  const record = twin.content.records.find((entry) => entry.key === key);
  if (record === undefined || !isScanClass(record.scanClass)) {
    throw new Error(`no ${key} record with a known scan class`);
  }
  const result = spawnEntity(
    twin.world,
    {
      kind: "ship",
      specKey: record.key,
      scanClass: record.scanClass,
      position: place,
      orientation: attitude,
      radius: record.radius,
      maxEnergy: record.maxEnergy,
      energyRechargeRate: record.energyRechargeRate,
    },
    twin.state.tick,
  );
  if (!result.ok) throw new Error(`${key} was refused: ${result.reason}`);
  return result.entity;
}

/** One ship with a pod on each place; a ship without one is removed. */
function spawnFitted(
  twin: AiWorldTwin,
  key: string,
  places: readonly Vec3[],
  attitude: Quat,
): Entity[] {
  const kinds = twin.options.aiSystem?.shipKinds;
  const fitted: Entity[] = [];
  let picks = 0;
  for (const place of places) {
    let ship = spawnHull(twin, key, place, attitude);
    while (!npcHasEscapePod(twin.world, ship, kinds)) {
      picks += 1;
      if (picks > MAX_PICKS_PER_ROUND) throw new Error(`no ${key} has a pod`);
      killEntity(twin.world, ship.id);
      ship = spawnHull(twin, key, place, attitude);
    }
    fitted.push(ship);
  }
  return fitted;
}

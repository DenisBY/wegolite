// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The Wegolite side of the abandonment comparison (ROADMAP Phase 33, criterion
 * 3; QUAL-16; plans 33-04 and 33-06): each function stages one row of the
 * staging contract, Part 1 of `./abandonment-thresholds.ts`, on an empty Lave
 * twin and returns plain numbers in the shape of the reader's session records
 * (`./abandonment-reference.ts`). The cases, places and counts are that file's;
 * nothing here decides a verdict.
 *
 * What the contract calls a staging fault throws a `StagingFault` here: a ship
 * off its place, a refused spawn or launch, an energy off its case's value, a
 * hand-off without exactly one capsule or without a pod, a body that is
 * missing, a round that leaves something behind.
 *
 * Every time is a number of ticks after the hand-off, which happens between two
 * steps: the ship is handed off at `state.tick`, as `resolveShots` hands it off
 * at the end of a tick, and the first step after it is tick 1.
 */

import { AI_REGISTRY } from "../../src/sim/ai/registry.js";
import { createPriorityAi } from "../../src/sim/ai/priority.js";
import { dockInstruction, readSlot } from "../../src/sim/ai/priority/state.js";
import type { TreeId } from "../../src/sim/ai/priority/trees.js";
import { TICKS_PER_SECOND, ticks } from "../../src/sim/ai/time.js";
import { resolveShots } from "../../src/sim/combat/step.js";
import type { HitRecord } from "../../src/sim/combat/ledger.js";
import type { SimEvent } from "../../src/sim/events.js";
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
import { massFor, statsFor } from "../../src/sim/npc/stats.js";
import type { AiShipKind, NpcStepFacts } from "../../src/sim/npc/stats.js";
import { createRngState, forkSeed, mix32, rngNext } from "../../src/sim/rng.js";
import type { RngState } from "../../src/sim/rng.js";
import { npcStepFactsFor } from "../../src/sim/sim.js";
import { abandonShip, shouldAbandon } from "../../src/sim/world/abandon.js";
import { isEscapeCapsule } from "../../src/sim/world/capsule.js";
import type { CapsuleModel } from "../../src/sim/world/capsule.js";
import {
  DEBRIS_ENTITY_LIMIT,
  hullMassOf,
  hullOf,
} from "../../src/sim/world/debris.js";
import { hulkThrust, shipVelocity } from "../../src/sim/world/drift.js";
import type { Entity, SpawnInit } from "../../src/sim/world/entity.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLANET_ID,
} from "../../src/sim/world/ids.js";
import type { EntityId } from "../../src/sim/world/ids.js";
import type { SystemLayout } from "../../src/sim/world/layout.js";
import { npcHasEscapePod } from "../../src/sim/world/pod-fit.js";
import { isScanClass } from "../../src/sim/world/populate.js";
import type { RetireReason } from "../../src/sim/world/retire.js";
import { stationLaunchPort } from "../../src/sim/world/station-launch.js";
import {
  stationRandomFor,
  worldStationContext,
} from "../../src/sim/world/station-responder.js";
import type { StationContext } from "../../src/sim/world/station-responder.js";
import type { ImmediateDelivery } from "../../src/sim/world/step.js";
import { stepView } from "../../src/sim/world/view-impl.js";
import type { WorldView } from "../../src/sim/world/view.js";
import {
  killEntity,
  liveEntityCount,
  spawnEntity,
} from "../../src/sim/world/world.js";
import type { World } from "../../src/sim/world/world.js";
import { aiWorldTwin, parkPlayer, treeOf } from "../helpers/ai-world.js";
import type { AiWorldTwin } from "../helpers/ai-world.js";
import type { JourneySession, StagedSession } from "./abandonment-reference.js";
import {
  BODY_EXCLUSION_METRES,
  CAPSULE_TOP_SPEED,
  CHOICE_FAR_OFFSET_METRES,
  CHOICE_NEAR_METRES,
  CHOICE_READ_SECONDS,
  CHOICE_STATION_ONLY_METRES,
  CHOICES_PER_POINT,
  CHOICES_STATION_ONLY,
  EJECT_SPEED,
  FLIGHT_SAMPLE_SECONDS,
  GRID_SPACING_METRES,
  HIT_CASES,
  HIT_EMITTER_HULL,
  HIT_ENERGY_TOLERANCE,
  HIT_GRID_SIDE,
  HIT_GRID_SPACING_METRES,
  HIT_HULL,
  HIT_HULL_MAX_ENERGY,
  HIT_SHIPS_PER_ROUND,
  HIT_WAIT_SECONDS,
  HULK_HAND_OFF_SECONDS,
  HULK_HULLS,
  HULK_PER_KIND,
  HULK_SPACING_METRES,
  HULK_STATE,
  HULK_WATCH_SECONDS,
  JOURNEY_BATCH,
  JOURNEY_CAP_SECONDS,
  JOURNEY_DRIFT_TOLERANCE,
  JOURNEY_LAUNCH_METRES,
  JOURNEY_LAUNCH_PLANET_METRES,
  JOURNEY_PLANET_ANGLES_DEGREES,
  JOURNEY_PLANET_CAPSULES,
  JOURNEY_READ_SECONDS,
  JOURNEY_SPEED_TOLERANCE,
  JOURNEY_START_METRES,
  JOURNEY_STATION_CAPSULES,
  JOURNEY_TRACE_SECONDS,
  LAUNCH_BATCH_PER_HULL,
  LAUNCH_HULLS,
  LAUNCH_SHIP_SPEED,
  LAUNCHES_PER_HULL,
  launchWithinSource,
  LAVE_PLANET_RADIUS_METRES,
  LAVE_STATION_PLANET_METRES,
  LAVE_WITCHPOINT_PLANET_METRES,
  NEAR_BODY_METRES,
  PLACE_TOLERANCE_METRES,
  POD_FIT_PER_HULL,
  POD_FIT_WAIT_SECONDS,
  SHIP_DRIFT_TOLERANCE,
  SHIP_SPEED_TOLERANCE,
  SITE_BEYOND_STATION_METRES,
} from "./abandonment-thresholds.js";
import type {
  Axes,
  ChoicePoint,
  HitCase,
  LaunchReading,
} from "./abandonment-thresholds.js";

/**
 * What the contract calls a staging fault. `fault` names its kind and holds no
 * number, so a rehearsal may print it; the message adds the detail.
 */
export class StagingFault extends Error {
  readonly fault: string;

  constructor(fault: string, detail = "") {
    super(detail === "" ? fault : `${fault}: ${detail}`);
    this.name = "StagingFault";
    this.fault = fault;
  }
}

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

/** How far a ship's nose and top may be from the contract's, as 1 - cosine. */
const ATTITUDE_TOLERANCE = 1e-9;

/** Fewer ships than wanted after this many spawns means a broken pod test. */
const MAX_PICKS_PER_ROUND = 1_000;

/** Ships of C0 in one round, as in the probe. */
const POD_FIT_SHIPS_PER_ROUND = 50;

/** The hull whose capsules C4 and C5 follow. */
const CAPSULE_PARENT = "cobra3-trader";

/** Batches of C5 that do not yield the four before it is a fault, as in the probe. */
const MAX_JOURNEY_BATCHES = 5;

// The controls of C5, with the probe's numbers.
const CONTROL_DOCKED_METRES = 1_500;
const CONTROL_LANDED_METRES = 1_000;
const CONTROL_ACT_SECONDS = 5;
/** How far behind its capsule the control's pirate starts. */
const CONTROL_PIRATE_METRES = 2_500;

// C0: who carries a pod

/** C0: ships of each hull that carry a pod, one second after they were added. */
export function stagePodFit(epoch: number): StagedSession["fits"] {
  const twin = emptyTwin(epoch);
  return {
    "cobra3-trader": countFitted(twin, "cobra3-trader"),
    "cobra3-pirate": countFitted(twin, "cobra3-pirate"),
    python: countFitted(twin, "python"),
    ferdelance: countFitted(twin, "ferdelance"),
    viper: countFitted(twin, "viper"),
    adder: countFitted(twin, "adder"),
  };
}

function countFitted(
  twin: Stage,
  hull: string,
): { readonly fitted: number; readonly ships: number } {
  const kinds = twin.options.aiSystem?.shipKinds;
  let fitted = 0;
  let counted = 0;
  while (counted < POD_FIT_PER_HULL) {
    const places = squareGrid(
      twin.layout,
      "F",
      Math.min(POD_FIT_SHIPS_PER_ROUND, POD_FIT_PER_HULL - counted),
      GRID_SPACING_METRES,
    );
    const ships = places.map((place) => spawnHull(twin, hull, place));
    checkPlaced(twin, ships, places, "F");
    stepTicks(twin, ticks(POD_FIT_WAIT_SECONDS));
    checkPlaced(twin, ships, places, "F");
    fitted += ships.filter((ship) =>
      npcHasEscapePod(twin.world, ship, kinds),
    ).length;
    counted += ships.length;
    endRound(twin);
  }
  return { fitted, ships: counted };
}

// C1: when a ship is abandoned

/**
 * C1, one case: `rolls` ships that carry a pod are hit once each, in rounds,
 * by a real hit through `resolveShots`; returns how many were abandoned.
 *
 * The roll of a hit is keyed by the ship and the tick, and every case starts
 * from the same twin, so each case begins on a tick of its own: otherwise two
 * cases would roll alike.
 */
export function stageHitCase(
  epoch: number,
  hitCase: HitCase,
  rolls: number,
): HitCount {
  const twin = emptyTwin(epoch);
  stepTicks(twin, HIT_CASES.indexOf(hitCase));
  const abandoned: boolean[] = [];
  while (abandoned.length < rolls) {
    abandoned.push(...stageHitRound(twin, hitCase));
  }
  // Whole rounds are staged and the first `rolls` count, as in the probe.
  const counted = abandoned.slice(0, rolls);
  return { launches: counted.filter(Boolean).length, rolls: counted.length };
}

/** One round of C1: whether each victim was abandoned. Leaves the world empty. */
function stageHitRound(twin: Stage, hitCase: HitCase): boolean[] {
  const { world } = twin;
  const centre = siteAt(twin.layout, "F");
  const places = hitGrid(twin.layout).slice(0, HIT_SHIPS_PER_ROUND);
  const emitter = spawnHull(twin, HIT_EMITTER_HULL, centre);
  const ships = spawnFitted(twin, HIT_HULL, places);
  checkPlaced(twin, [emitter, ...ships], [centre, ...places], "F");

  stepTicks(twin, ticks(HIT_WAIT_SECONDS));
  checkPlaced(twin, [emitter, ...ships], [centre, ...places], "F");
  const facts = hitCase.pod
    ? factsOf(twin)
    : withoutPods(factsOf(twin), HIT_HULL);
  for (const ship of ships) {
    if (ship.maxEnergy !== HIT_HULL_MAX_ENERGY) {
      throw new StagingFault("full energy", String(ship.maxEnergy));
    }
    // Fitted when it was picked, whatever the case then takes away.
    if (!npcHasEscapePod(world, ship, twin.options.aiSystem?.shipKinds)) {
      throw new StagingFault("a victim that was not fitted");
    }
    if (npcHasEscapePod(world, ship, facts.system?.shipKinds) !== hitCase.pod) {
      throw new StagingFault("pod at the hit");
    }
    ship.energy = hitCase.energy;
  }
  // Above the limit a launch is refused without a word (`debrisAdmitted`).
  if (liveEntityCount(world) + ships.length >= DEBRIS_ENTITY_LIMIT) {
    throw new StagingFault("too large a round for its launches");
  }
  // The game drops a refused launch, which would then count as a hit without
  // one: each ship's own roll says whether she must be a hulk after it.
  const rolled = ships.map(
    (ship) =>
      shouldAbandon(
        world,
        ship,
        {
          victim: ship.id,
          aggressor: emitter.id,
          kind: "laser",
          lethal: false,
          energyRemaining: hitCase.energyLeft,
          amount: hitCase.damage,
        },
        facts.system?.shipKinds,
        capsuleModelOf(twin),
        twin.state.tick,
        0,
      ) !== undefined,
  );
  dealHits(twin, emitter, ships, hitCase.damage, facts);

  const abandoned = ships.map((ship) => ship.hulk === true);
  if (abandoned.some((hulk, index) => hulk !== rolled[index])) {
    throw new StagingFault("a refused launch");
  }
  for (const ship of ships) {
    if (Math.abs(ship.energy - hitCase.energyLeft) > HIT_ENERGY_TOLERANCE) {
      throw new StagingFault("energy after the hit", String(ship.energy));
    }
  }
  if (liveCapsules(world).length !== abandoned.filter(Boolean).length) {
    throw new StagingFault("not one capsule for each hulk");
  }
  endRound(twin);
  return abandoned;
}

/**
 * One laser hit of `damage` from `emitter` on each ship, in one combat step of
 * no length: a combat step recharges the ships before its hits, and in Oolite
 * no time passes between setting the energy and the hit.
 */
function dealHits(
  twin: Stage,
  emitter: Entity,
  ships: readonly Entity[],
  damage: number,
  facts: NpcStepFacts,
): SimEvent[] {
  const { state, world, layout, options } = twin;
  const records = ships.map((ship): HitRecord => ({
    kind: "laser",
    source: emitter.id,
    target: ship.id,
    amount: damage,
    sourcePosition: emitter.position,
  }));
  return resolveShots(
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

/** What the game's step reads of the ships (`npcStepFactsFor`). */
function factsOf(twin: Stage): NpcStepFacts {
  const { state, world, layout, options, combat, config } = twin;
  return npcStepFactsFor(
    options,
    combat,
    { player: state, layout, world },
    config,
  );
}

/** `facts` with ship kinds in which `hull` never has a pod. */
function withoutPods(facts: NpcStepFacts, hull: string): NpcStepFacts {
  const { system } = facts;
  if (system === undefined) throw new StagingFault("no ship kinds");
  const shipKinds = system.shipKinds.map((kind): AiShipKind =>
    kind.specKey === hull ? { ...kind, hasEscapePod: 0 } : kind,
  );
  return { ...facts, system: { ...system, shipKinds } };
}

// C2 and C3: the launch and the first 30 seconds

/** One ship of C2, its capsule and what the two rows read of them. */
interface Launch {
  readonly hull: string;
  readonly ship: Entity;
  readonly capsule: Entity;
  readonly reading: LaunchReading;
  /** Ticks from the launch to the capsule's first choice. */
  firstChoice?: number;
  readonly samples: { readonly distance: number; readonly speed: number }[];
}

type LaunchHull = keyof StagedSession["launches"];

/**
 * C2 and C3: every hull of `LAUNCH_HULLS` abandoned at 100 m/s without drift,
 * and its capsules' first 30 seconds.
 */
export function stageLaunches(
  epoch: number,
): Pick<StagedSession, "launches" | "flights"> {
  const twin = emptyTwin(epoch);
  const launches: Launch[] = [];
  for (
    let perHull = 0;
    perHull < LAUNCHES_PER_HULL;
    perHull += LAUNCH_BATCH_PER_HULL
  ) {
    launches.push(...stageLaunchBatch(twin));
  }
  const of = (hull: LaunchHull): Launch[] =>
    launches.filter((launch) => launch.hull === hull);
  return {
    launches: {
      viper: residualsOf(of("viper")),
      "cobra3-trader": residualsOf(of("cobra3-trader")),
      python: residualsOf(of("python")),
    },
    flights: {
      viper: flightOf(of("viper")),
      "cobra3-trader": flightOf(of("cobra3-trader")),
      python: flightOf(of("python")),
    },
  };
}

/** One batch: spawned in flight, handed off in its first tick, watched. */
function stageLaunchBatch(twin: Stage): Launch[] {
  const places = squareGrid(
    twin.layout,
    "F",
    LAUNCH_HULLS.length * LAUNCH_BATCH_PER_HULL,
    GRID_SPACING_METRES,
  );
  const ships = LAUNCH_HULLS.flatMap((hull, index) =>
    spawnFitted(
      twin,
      hull,
      places.slice(
        index * LAUNCH_BATCH_PER_HULL,
        (index + 1) * LAUNCH_BATCH_PER_HULL,
      ),
      { speed: LAUNCH_SHIP_SPEED },
    ),
  );
  const context = deliveryOf(twin);
  checkPlaced(twin, ships, places, "F");
  const launches = ships.map((ship) => launchFrom(twin, ship, context));

  const sampleTicks = FLIGHT_SAMPLE_SECONDS.map(ticks);
  const last = Math.max(...sampleTicks);
  for (let tick = 1; tick <= last; tick += 1) {
    advance(twin);
    for (const launch of launches) {
      if (
        launch.firstChoice === undefined &&
        chosenBody(launch.capsule) !== "none"
      ) {
        launch.firstChoice = tick;
      }
    }
    if (sampleTicks.includes(tick)) sampleFlights(launches);
  }
  endRound(twin);
  return launches;
}

/** One hand-off of C2 with everything its row reads in that call. */
function launchFrom(
  twin: Stage,
  ship: Entity,
  context: ImmediateDelivery,
): Launch {
  const shipForward = rotate(ship.orientation, NOSE);
  const shipSpeed = ship.speed;
  const before = shipVelocity(ship);
  if (
    !(Math.abs(shipSpeed - LAUNCH_SHIP_SPEED) <= SHIP_SPEED_TOLERANCE) ||
    !(length(ship.velocity) < SHIP_DRIFT_TOLERANCE)
  ) {
    throw new StagingFault(
      "speed or drift at the hand-off",
      `${String(shipSpeed)} and ${String(length(ship.velocity))} m/s`,
    );
  }
  const facts = factsOf(twin);
  const eject = statsFor(facts.flight, ship.specKey).aftEjectPosition;
  if (eject === undefined) throw new StagingFault("no eject position");
  // Before the hand-off, which must not decide what it is measured against.
  const ejectDirection = rotate(ship.orientation, normalizeVec(eject));
  const capsule = handOff(twin, ship, context);
  return {
    hull: ship.specKey,
    ship,
    capsule,
    reading: {
      shipForward: axesOf(shipForward),
      shipSpeed,
      ejectDirection: axesOf(ejectDirection),
      massRatio: capsuleModelOf(twin).mass / shipMassOf(facts, ship.specKey),
      capsuleVelocity: axesOf(shipVelocity(capsule)),
      shipVelocityChange: axesOf(sub(shipVelocity(ship), before)),
    },
    samples: [],
  };
}

function sampleFlights(launches: readonly Launch[]): void {
  for (const { ship, capsule, samples } of launches) {
    checkPresent([ship, capsule], "C3");
    samples.push({
      distance: length(sub(capsule.position, ship.position)),
      speed: length(shipVelocity(capsule)),
    });
  }
}

function residualsOf(
  launches: readonly Launch[],
): StagedSession["launches"][LaunchHull] {
  const readings = launches.map(({ reading }) => reading);
  return {
    launches: readings.length,
    violations: readings.filter((reading) => !launchWithinSource(reading))
      .length,
    worstCapsule: Math.max(
      ...readings.flatMap(
        ({ capsuleVelocity, shipForward, shipSpeed, ejectDirection }) =>
          capsuleVelocity.map((v, axis) =>
            Math.abs(
              v -
                ((shipForward[axis] ?? Number.NaN) * shipSpeed +
                  EJECT_SPEED * (ejectDirection[axis] ?? Number.NaN)),
            ),
          ),
      ),
    ),
    worstRecoil: Math.max(
      ...readings.flatMap(({ shipVelocityChange, massRatio, ejectDirection }) =>
        shipVelocityChange.map((v, axis) =>
          Math.abs(
            v + EJECT_SPEED * massRatio * (ejectDirection[axis] ?? Number.NaN),
          ),
        ),
      ),
    ),
  };
}

function flightOf(
  launches: readonly Launch[],
): StagedSession["flights"][LaunchHull] {
  const delays = launches.map(({ firstChoice }) => {
    if (firstChoice === undefined) {
      throw new StagingFault("a capsule without a choice in C3");
    }
    return firstChoice / TICKS_PER_SECOND;
  });
  return {
    firstChoice: { capsules: delays.length, meanSeconds: mean(delays) },
    samples: FLIGHT_SAMPLE_SECONDS.map((seconds, index) => {
      const samples = launches.flatMap((launch) =>
        launch.samples.slice(index, index + 1),
      );
      return {
        seconds,
        capsules: samples.length,
        meanDistance: mean(samples.map(({ distance }) => distance)),
        meanSpeed: mean(samples.map(({ speed }) => speed)),
      };
    }),
  };
}

function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function axesOf({ x, y, z }: Vec3): Axes {
  return [x, y, z];
}

// C4: the first choice

type Body = "station" | "planet";

/** The bodies that count at a place of C4, by how far they are. */
interface CountingBodies {
  readonly near: readonly Body[];
  readonly far: readonly Body[];
}

const CHOICE_BODIES: Readonly<Record<ChoicePoint, CountingBodies>> = {
  N: { near: ["station", "planet"], far: [] },
  W0: { near: [], far: ["station", "planet"] },
  P: { near: ["station"], far: ["planet"] },
};

/** What one capsule of C4 held when its choice was read. */
export interface ChoiceSeen {
  readonly point: ChoicePoint;
  readonly choice: Body | "none";
  readonly alert: number;
  readonly target: string;
}

/**
 * C4: what capsules choose at N, W0 and P. One twin holds the three places,
 * since a capsule's draws are keyed by its id: three equal twins would choose
 * alike.
 */
export function stageChoices(epoch: number): {
  readonly choices: StagedSession["choices"];
  readonly seen: readonly ChoiceSeen[];
} {
  const twin = emptyTwin(epoch);
  const seen = [
    ...stageChoicesAt(twin, "N", CHOICES_PER_POINT),
    ...stageChoicesAt(twin, "W0", CHOICES_PER_POINT),
    ...stageChoicesAt(twin, "P", CHOICES_STATION_ONLY),
  ];
  const chose = (point: ChoicePoint, body: ChoiceSeen["choice"]): number =>
    seen.filter((at) => at.point === point && at.choice === body).length;
  const counts = (
    point: ChoicePoint,
  ): StagedSession["choices"][ChoicePoint] => ({
    station: chose(point, "station"),
    planet: chose(point, "planet"),
    none: chose(point, "none"),
  });
  return {
    choices: { N: counts("N"), W0: counts("W0"), P: counts("P") },
    seen,
  };
}

function stageChoicesAt(
  twin: Stage,
  point: ChoicePoint,
  count: number,
): ChoiceSeen[] {
  const { hulks, capsules } = launchCapsules(twin, point, count);
  for (const capsule of capsules) checkBodies(twin.layout, capsule, point);
  stepTicks(twin, ticks(CHOICE_READ_SECONDS));
  checkPresent([...hulks, ...capsules], "C4");
  const view = deliveryOf(twin).view();
  const seen = capsules.map((capsule): ChoiceSeen => ({
    point,
    choice: chosenBody(capsule),
    alert: view.alertCondition(capsule.id),
    target: nameOf(twin, capsule.nav.targetId),
  }));
  endRound(twin);
  return seen;
}

/** `count` parents at rest on a grid at `site` and their capsules, in launch order. */
function launchCapsules(
  twin: Stage,
  site: Site,
  count: number,
): { readonly hulks: readonly Entity[]; readonly capsules: readonly Entity[] } {
  const places = squareGrid(twin.layout, site, count, GRID_SPACING_METRES);
  const hulks = spawnFitted(twin, CAPSULE_PARENT, places);
  checkPlaced(twin, hulks, places, site);
  const context = deliveryOf(twin);
  return {
    hulks,
    capsules: hulks.map((parent) => handOff(twin, parent, context)),
  };
}

/** A ship or capsule that is lost before its case reads it is a fault. */
function checkPresent(ships: readonly Entity[], row: string): void {
  if (ships.some(({ dead }) => dead)) {
    throw new StagingFault(`a hulk or capsule is missing in ${row}`);
  }
}

/** The bodies that count at `capsule` are those of `point`, near and far. */
function checkBodies(
  layout: SystemLayout,
  capsule: Entity,
  point: ChoicePoint,
): void {
  const bodies: readonly Body[] = ["station", "planet"];
  for (const body of bodies) {
    const { position, radius } = layout[body];
    const distance = length(sub(capsule.position, position));
    const counts = distance > radius + BODY_EXCLUSION_METRES;
    const near = counts && distance <= NEAR_BODY_METRES;
    const far = counts && distance > NEAR_BODY_METRES;
    const { near: allNear, far: allFar } = CHOICE_BODIES[point];
    if (near !== allNear.includes(body) || far !== allFar.includes(body)) {
      throw new StagingFault(`the ${body} at ${point}`, String(distance));
    }
  }
}

/** What `id` is called in a log: the hull's key, or the bare id of a body. */
function nameOf(twin: Stage, id: EntityId): string {
  if (id === NO_ENTITY) return "-";
  return twin.world.store.get(id)?.specKey ?? `body ${String(id)}`;
}

// C5: the journey to its end

/** A retirement, as a wrapper around `retireShip` records it. */
export interface Retirement {
  readonly id: EntityId;
  readonly reason: RetireReason;
}

type JudgedJourney = JourneySession["journeys"][number];

/** One capsule from the move to its end; "gone": taken by a scoop. */
export interface Journey extends Omit<JudgedJourney, "outcome"> {
  readonly outcome: JudgedJourney["outcome"] | "gone";
  /** Who destroyed it. */
  readonly by?: string;
}

/** A capsule under way, every `JOURNEY_TRACE_SECONDS`. */
export interface TracePoint {
  /** Its number in the run, from 1. */
  readonly capsule: number;
  readonly seconds: number;
  /** To the centre of the body it was bound for at the move. */
  readonly distance: number;
  readonly chosen: Body | "none";
  readonly waypoint: boolean;
  readonly docking: boolean;
  readonly alert: number;
  readonly target: string;
}

export interface JourneyRun {
  /** The station's capsules, then the planet's, each in launch order. */
  readonly journeys: readonly Journey[];
  readonly trace: readonly TracePoint[];
}

/** A capsule of a run, from the move on. */
interface Traveller {
  readonly capsule: Entity;
  readonly body: Body;
  readonly start: Journey["start"];
  /** Whether it was in tow after the last step. */
  towed: boolean;
  end?: Pick<Journey, "outcome" | "seconds" | "by">;
}

/** What a control does to its capsules after the move. */
interface Act {
  readonly tick: number;
  readonly run: () => readonly SimEvent[];
}

/**
 * C5: one station capsule from the dock's side and three planet capsules, from
 * the move to their ends. `retired` is the record of every retirement that the
 * caller's wrapper around `retireShip` keeps: the function itself keeps no
 * reason.
 */
export function stageJourneys(
  epoch: number,
  retired: readonly Retirement[],
): JourneyRun {
  const twin = emptyTwin(epoch);
  const four = takeFour(twin);
  const travellers = four.map(({ capsule, body, state }, index) => {
    if (body === "station") {
      moveBeforeDock(twin.layout, capsule, JOURNEY_START_METRES);
    } else {
      moveAbovePlanet(
        twin.layout,
        capsule,
        planetAngle(index - JOURNEY_STATION_CAPSULES),
        JOURNEY_START_METRES,
      );
    }
    return travellerOf(twin, capsule, body, state);
  });
  return watchJourneys(twin, travellers, retired);
}

/**
 * The four controls of C5, which tell its outcomes apart: a capsule that docks,
 * one that lands, one destroyed by a hit and one scooped by a pirate, in this
 * order. The last two stay where they are.
 */
export function stageJourneyControls(
  epoch: number,
  retired: readonly Retirement[],
): JourneyRun {
  const twin = emptyTwin(epoch);
  const [docks, lands, dies, scooped] = takeFour(twin);
  if (
    docks === undefined ||
    lands === undefined ||
    dies === undefined ||
    scooped === undefined
  ) {
    throw new StagingFault("not four capsules for the controls");
  }
  moveBeforeDock(twin.layout, docks.capsule, CONTROL_DOCKED_METRES);
  moveAbovePlanet(
    twin.layout,
    lands.capsule,
    planetAngle(0),
    CONTROL_LANDED_METRES,
  );
  const travellers = [docks, lands, dies, scooped].map(
    ({ capsule, body, state }) => travellerOf(twin, capsule, body, state),
  );
  const behind = ({ position, orientation }: Entity): Vec3 =>
    sub(position, scale(rotate(orientation, NOSE), CONTROL_PIRATE_METRES));
  spawnHull(twin, "cobra3-pirate", behind(scooped.capsule), {
    orientation: scooped.capsule.orientation,
    role: "pirate",
    ai: createPriorityAi("pirate", twin.state.tick),
  });
  return watchJourneys(twin, travellers, retired, {
    tick: ticks(CONTROL_ACT_SECONDS),
    run: () => {
      const victim = dies.capsule;
      const emitter = spawnHull(twin, HIT_EMITTER_HULL, behind(victim));
      const damage = 2 * victim.maxEnergy;
      return dealHits(twin, emitter, [victim], damage, factsOf(twin));
    },
  });
}

interface Taken {
  readonly capsule: Entity;
  readonly body: Body;
  /** Read in the tick of the move, before it. */
  readonly state: Pick<Journey["start"], "speed" | "drift">;
}

/**
 * The first batch at J that yields the capsules of one run, everything else
 * removed: the station's, then the planet's, in launch order.
 */
function takeFour(twin: Stage): Taken[] {
  for (let batch = 1; batch <= MAX_JOURNEY_BATCHES; batch += 1) {
    const { hulks, capsules } = launchCapsules(twin, "J", JOURNEY_BATCH);
    stepTicks(twin, ticks(JOURNEY_READ_SECONDS));
    checkPresent([...hulks, ...capsules], "C5");
    const ready = capsules.filter((capsule) => isReadyToMove(capsule));
    const bound = (body: Body, count: number): Taken[] =>
      ready
        .filter((capsule) => chosenBody(capsule) === body)
        .slice(0, count)
        .map((capsule) => ({
          capsule,
          body,
          state: {
            speed: capsule.speed,
            drift: length(capsule.velocity),
          },
        }));
    const taken = [
      ...bound("station", JOURNEY_STATION_CAPSULES),
      ...bound("planet", JOURNEY_PLANET_CAPSULES),
    ];
    if (taken.length === JOURNEY_STATION_CAPSULES + JOURNEY_PLANET_CAPSULES) {
      const kept = new Set(taken.map(({ capsule }) => capsule.id));
      for (const { id } of [...twin.world.store.live]) {
        if (!kept.has(id)) killEntity(twin.world, id);
      }
      return taken;
    }
    endRound(twin);
  }
  throw new StagingFault("no batch yields the four");
}

/** The state that row C5 demands of a capsule in the tick of the move. */
function isReadyToMove(capsule: Entity): boolean {
  return (
    capsule.ai !== null &&
    readSlot(capsule.ai.params, "wp") === null &&
    dockInstruction(capsule.ai) === null &&
    Math.abs(capsule.speed - CAPSULE_TOP_SPEED) <= JOURNEY_SPEED_TOLERANCE &&
    length(capsule.velocity) < JOURNEY_DRIFT_TOLERANCE
  );
}

function planetAngle(index: number): number {
  const degrees = JOURNEY_PLANET_ANGLES_DEGREES[index];
  if (degrees === undefined) throw new StagingFault("no angle for a capsule");
  return degrees;
}

/** On the dock's axis, `metres` before the station's centre, nose at it. */
function moveBeforeDock(
  layout: SystemLayout,
  capsule: Entity,
  metres: number,
): void {
  const { station, stationToPlanet } = layout;
  const place = add(station.position, scale(stationToPlanet, metres));
  moveCapsule(capsule, place, station.position, directions(layout).nose);
  // The planet's distance tells the dock's side from the one behind.
  checkDistances(layout, capsule, [
    ["station", metres],
    ["planet", LAVE_STATION_PLANET_METRES - metres],
  ]);
}

/**
 * `metres` above the planet's surface, `degrees` from the direction planet to
 * station toward the world's y axis, nose at the planet.
 */
function moveAbovePlanet(
  layout: SystemLayout,
  capsule: Entity,
  degrees: number,
  metres: number,
): void {
  const { planet } = layout;
  const { top, nose } = directions(layout);
  const angle = (degrees * Math.PI) / 180;
  const toStation = scale(top, -1);
  const out = add(
    scale(toStation, Math.cos(angle)),
    scale(nose, Math.sin(angle)),
  );
  const along = add(
    scale(nose, Math.cos(angle)),
    scale(toStation, -Math.sin(angle)),
  );
  const fromCentre = LAVE_PLANET_RADIUS_METRES + metres;
  const place = add(planet.position, scale(out, fromCentre));
  moveCapsule(capsule, place, planet.position, along);
  checkDistances(layout, capsule, [
    ["planet", fromCentre],
    [
      "station",
      Math.sqrt(
        fromCentre ** 2 +
          LAVE_STATION_PLANET_METRES ** 2 -
          2 * fromCentre * LAVE_STATION_PLANET_METRES * Math.cos(angle),
      ),
    ],
  ]);
}

/** Position and attitude only: the nose at `goal`, the top along `top`. */
function moveCapsule(
  capsule: Entity,
  place: Vec3,
  goal: Vec3,
  top: Vec3,
): void {
  const nose = normalizeVec(sub(goal, place));
  capsule.position = place;
  capsule.orientation = orientationOf(nose, top);
  checkAttitude(capsule, nose, top);
}

function travellerOf(
  twin: Stage,
  capsule: Entity,
  body: Body,
  state: Taken["state"],
): Traveller {
  return {
    capsule,
    body,
    start: { distance: distanceToGo(twin, capsule, body), ...state },
    towed: false,
  };
}

function distanceToGo(twin: Stage, capsule: Entity, body: Body): number {
  return length(sub(capsule.position, twin.layout[body].position));
}

/** Steps until every capsule has ended or the cap is reached. */
function watchJourneys(
  twin: Stage,
  travellers: readonly Traveller[],
  retired: readonly Retirement[],
  act?: Act,
): JourneyRun {
  // The record grows; what stands in it already belongs to other twins.
  const retiredBefore = retired.length;
  const trace: TracePoint[] = [];
  const cap = ticks(JOURNEY_CAP_SECONDS);
  const traceTicks = ticks(JOURNEY_TRACE_SECONDS);
  const underWay = (): Traveller[] =>
    travellers.filter(({ end }) => end === undefined);
  for (let tick = 1; tick <= cap && underWay().length > 0; tick += 1) {
    const events = [...advance(twin)];
    if (tick === act?.tick) events.push(...act.run());
    for (const traveller of underWay()) {
      const { capsule } = traveller;
      if (!capsule.dead) {
        traveller.towed = capsule.nav.behaviour === "TRACTORED";
        continue;
      }
      traveller.end = {
        seconds: tick / TICKS_PER_SECOND,
        ...endOf(twin, traveller, events, retired.slice(retiredBefore)),
      };
    }
    if (tick % traceTicks === 0) {
      trace.push(...tracePoints(twin, travellers, tick / TICKS_PER_SECOND));
    }
  }
  const journeys = travellers.map(({ body, start, end }): Journey => ({
    body,
    start,
    ...(end ?? { outcome: "flying", seconds: JOURNEY_CAP_SECONDS }),
  }));
  endRound(twin);
  return { journeys, trace };
}

/** How a capsule that is no longer there ended. */
function endOf(
  twin: Stage,
  { capsule, towed }: Traveller,
  events: readonly SimEvent[],
  retired: readonly Retirement[],
): Pick<Journey, "outcome" | "by"> {
  for (const event of events) {
    if (event.kind === "shipDestroyed" && event.id === capsule.id) {
      return { outcome: "destroyed", by: nameOf(twin, event.killer) };
    }
  }
  const retirement = retired.find(({ id }) => id === capsule.id);
  if (retirement !== undefined) {
    const { reason } = retirement;
    if (reason === "docked" || reason === "landed") return { outcome: reason };
    throw new StagingFault(`a capsule retired as ${reason}`);
  }
  // A scoop takes the capsule in tow out of the world without a word.
  if (towed) return { outcome: "gone" };
  throw new StagingFault("a capsule vanished without a reason");
}

function tracePoints(
  twin: Stage,
  travellers: readonly Traveller[],
  seconds: number,
): TracePoint[] {
  const view = deliveryOf(twin).view();
  return travellers.flatMap(({ capsule, body, end }, index) =>
    end === undefined && capsule.ai !== null
      ? [
          {
            capsule: index + 1,
            seconds,
            distance: distanceToGo(twin, capsule, body),
            chosen: chosenBody(capsule),
            waypoint: readSlot(capsule.ai.params, "wp") !== null,
            docking: dockInstruction(capsule.ai) !== null,
            alert: view.alertCondition(capsule.id),
            target: nameOf(twin, capsule.nav.targetId),
          },
        ]
      : [],
  );
}

// C6: the hulk

/** The tree each hull of C6 flies: that of its own `ai_type`. */
const HULK_TREES: ReadonlyMap<string, TreeId> = new Map([
  ["viper", "police"],
  ["cobra3-trader", "trader"],
]);

/** One ship of C6 after its hand-off. */
interface Hulk {
  readonly hull: string;
  readonly ship: Entity;
  readonly capsule: Entity;
  readonly matches: boolean;
  /** Ticks from the hand-off to the explosion. */
  explodedAt?: number;
}

/**
 * C6: police ships and traders with their own AI, abandoned five seconds after
 * they were added; the hulks' state and when they explode.
 */
export function stageHulks(epoch: number): StagedSession["hulks"] {
  const twin = emptyTwin(epoch);
  const places = squareGrid(
    twin.layout,
    "F",
    HULK_HULLS.length * HULK_PER_KIND,
    HULK_SPACING_METRES,
  );
  const ships = HULK_HULLS.flatMap((hull, index) =>
    spawnFitted(
      twin,
      hull,
      places.slice(index * HULK_PER_KIND, (index + 1) * HULK_PER_KIND),
      { ai: createPriorityAi(hulkTree(hull), twin.state.tick) },
    ),
  );
  checkPlaced(twin, ships, places, "F");
  stepTicks(twin, ticks(HULK_HAND_OFF_SECONDS));

  const context = deliveryOf(twin);
  const hulks = ships.map((ship): Hulk => {
    if (ship.dead || treeOf(ship) !== hulkTree(ship.specKey)) {
      throw new StagingFault("the AI before the hand-off", ship.specKey);
    }
    const capsule = handOff(twin, ship, context);
    const matches = isHulkState(twin, ship);
    return { hull: ship.specKey, ship, capsule, matches };
  });
  for (let tick = 1; tick <= ticks(HULK_WATCH_SECONDS); tick += 1) {
    for (const event of advance(twin)) {
      if (event.kind !== "shipDestroyed") continue;
      const hulk = hulks.find(({ ship }) => ship.id === event.id);
      if (hulk !== undefined) hulk.explodedAt = tick;
    }
  }
  for (const { ship, capsule, explodedAt } of hulks) {
    if (ship.dead !== (explodedAt !== undefined)) {
      throw new StagingFault("a hulk left without an explosion");
    }
    checkPresent([capsule], "C6");
  }
  endRound(twin);
  return {
    viper: hulksOf(hulks, "viper"),
    "cobra3-trader": hulksOf(hulks, "cobra3-trader"),
  };
}

function hulkTree(hull: string): TreeId {
  const tree = HULK_TREES.get(hull);
  if (tree === undefined) throw new StagingFault("no tree", hull);
  return tree;
}

/** `HULK_STATE`, field by field, as the contract's table reads it here. */
function isHulkState(twin: Stage, ship: Entity): boolean {
  const facts = factsOf(twin);
  const { thrust } = statsFor(facts.flight, ship.specKey);
  const found: Readonly<Record<keyof typeof HULK_STATE, unknown>> = {
    crew: ship.crew,
    hulk: ship.hulk,
    scanClass: ship.scanClass,
    ai: ship.ai,
    group: ship.groupId === NO_ENTITY ? null : ship.groupId,
    desiredSpeed: ship.nav.desiredSpeed,
    thrust: hulkThrust(thrust),
    escapePod: npcHasEscapePod(twin.world, ship, facts.system?.shipKinds),
  };
  return (
    found.crew === HULK_STATE.crew &&
    found.hulk === HULK_STATE.hulk &&
    found.scanClass === HULK_STATE.scanClass &&
    found.ai === HULK_STATE.ai &&
    found.group === HULK_STATE.group &&
    found.desiredSpeed === HULK_STATE.desiredSpeed &&
    found.thrust === HULK_STATE.thrust &&
    found.escapePod === HULK_STATE.escapePod
  );
}

function hulksOf(
  hulks: readonly Hulk[],
  hull: keyof StagedSession["hulks"],
): StagedSession["hulks"][typeof hull] {
  const ofKind = hulks.filter((hulk) => hulk.hull === hull);
  return {
    ships: ofKind.length,
    stateMismatches: ofKind.filter(({ matches }) => !matches).length,
    explosions: ofKind.flatMap(({ explodedAt }) =>
      explodedAt === undefined ? [] : [explodedAt / TICKS_PER_SECOND],
    ),
  };
}

// The hand-off of C2 to C6

/**
 * What `abandonShip` delivers its events through, built as the combat step
 * builds it (`resolveShots`, `src/sim/combat/step.ts`), for the current tick.
 */
function deliveryOf(twin: Stage): ImmediateDelivery {
  const { state, world, layout } = twin;
  const npc = factsOf(twin);
  let view: WorldView | undefined;
  let station: StationContext | undefined;
  const getView = (): WorldView =>
    (view ??= stepView(world, state, layout, npc.playerLaw, npc));
  return {
    world,
    player: state,
    layout,
    tick: state.tick,
    events: [],
    registry: AI_REGISTRY,
    npc,
    view: getView,
    station: () =>
      (station ??= worldStationContext(
        world,
        getView(),
        npc.playerLaw,
        stationRandomFor(world, state.tick),
        stationLaunchPort(world, getView(), npc.launch, state.tick),
      )),
  };
}

/**
 * `ship` is abandoned now, without the roll of a hit; returns its capsule. The
 * launch draws its jitter from the stream that a hit of this tick would hand
 * on (`shouldAbandon`, `src/sim/world/abandon.ts`).
 */
function handOff(
  twin: Stage,
  ship: Entity,
  context: ImmediateDelivery,
): Entity {
  const { world, state, options } = twin;
  const kinds = options.aiSystem?.shipKinds;
  const ejection = options.combat?.ejection;
  if (ejection === undefined) throw new StagingFault("no ejection content");
  // `abandonShip` does not ask; Oolite's refuses.
  if (!npcHasEscapePod(world, ship, kinds)) {
    throw new StagingFault("a hand-off without a pod", ship.specKey);
  }
  const before = liveCapsules(world).length;
  const capsule = abandonShip(
    world,
    ship,
    state.tick,
    ejection,
    capsuleModelOf(twin),
    context,
    openedRoll(world, ship, state.tick),
    kinds,
  );
  if (
    capsule === undefined ||
    !ship.hulk ||
    liveCapsules(world).length !== before + 1
  ) {
    throw new StagingFault("a hand-off without exactly one capsule");
  }
  twin.own.add(capsule.id);
  return capsule;
}

function capsuleModelOf(twin: Stage): CapsuleModel {
  const model = twin.options.combat?.debris?.capsule;
  if (model === undefined) throw new StagingFault("no capsule model");
  return model;
}

/** The mass that the launch pushes back (`ejectSourceOf`, `abandon.ts`). */
function shipMassOf(facts: NpcStepFacts, key: string): number {
  const hull =
    facts.debris === undefined ? undefined : hullOf(facts.debris, key);
  return hullMassOf(hull) ?? massFor(facts, key);
}

/** The stream of a hit's roll after its one draw. */
function openedRoll(world: World, ship: Entity, tick: number): RngState {
  const stream = createRngState(
    mix32(mix32(forkSeed(world.worldSeed, ship.id, "abandon"), tick), 0),
  );
  rngNext(stream);
  return stream;
}

function liveCapsules(world: World): Entity[] {
  return world.store.live.filter((entity) => isEscapeCapsule(entity));
}

/**
 * The body a capsule has chosen: the slots `stn` and `pln` of its AI, of which
 * a choice sets one and clears the other (`oolite-priorityai.js:4306-4316`).
 */
function chosenBody(capsule: Entity): Body | "none" {
  if (capsule.ai === null) return "none";
  const station = readSlot(capsule.ai.params, "stn");
  const planet = readSlot(capsule.ai.params, "pln");
  if (station !== null && planet !== null) {
    throw new StagingFault("a capsule with two choices");
  }
  if (station === null && planet === null) return "none";
  if (station === MAIN_STATION_ID) return "station";
  if (planet === PLANET_ID) return "planet";
  throw new StagingFault("a choice that is neither body");
}

// Places and the one attitude

/** A twin and the ships that belong to its case. */
interface Stage extends AiWorldTwin {
  readonly own: Set<EntityId>;
}

/** The contract's places. */
type Site = "F" | "J" | ChoicePoint;

/** A Lave twin without traffic, the player parked beside the station. */
function emptyTwin(epoch: number): Stage {
  const twin = Object.assign(aiWorldTwin({ epoch, arrange: clearShips }), {
    own: new Set<EntityId>(),
  });
  parkPlayer(twin);
  checkGeometry(twin.layout);
  endRound(twin);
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
      throw new StagingFault(what, `${String(found)}, not ${String(expected)}`);
    }
  }
}

function siteAt(layout: SystemLayout, site: Site): Vec3 {
  const { planet, station, witchpoint } = layout;
  const { top, nose } = directions(layout);
  const fromStation = (direction: Vec3, metres: number): Vec3 =>
    add(station.position, scale(direction, metres));
  switch (site) {
    case "F":
      return fromStation(top, -SITE_BEYOND_STATION_METRES);
    case "N":
      return fromStation(top, CHOICE_NEAR_METRES);
    case "P":
      return fromStation(top, -CHOICE_STATION_ONLY_METRES);
    case "W0": {
      const outward = normalizeVec(sub(witchpoint.position, planet.position));
      return add(witchpoint.position, scale(outward, CHOICE_FAR_OFFSET_METRES));
    }
    case "J":
      return fromStation(nose, JOURNEY_LAUNCH_METRES);
  }
}

/** Distances from the centres of bodies, in metres. */
type Distances = readonly (readonly [Body | "witchpoint", number])[];

/** How far each place lies from the bodies the thresholds file gives it. */
const SITE_DISTANCES: Readonly<Record<Site, Distances>> = {
  F: [
    ["station", SITE_BEYOND_STATION_METRES],
    ["planet", LAVE_STATION_PLANET_METRES + SITE_BEYOND_STATION_METRES],
  ],
  N: [
    ["station", CHOICE_NEAR_METRES],
    ["planet", LAVE_STATION_PLANET_METRES - CHOICE_NEAR_METRES],
  ],
  P: [
    ["station", CHOICE_STATION_ONLY_METRES],
    ["planet", LAVE_STATION_PLANET_METRES + CHOICE_STATION_ONLY_METRES],
  ],
  W0: [
    ["witchpoint", CHOICE_FAR_OFFSET_METRES],
    ["planet", LAVE_WITCHPOINT_PLANET_METRES + CHOICE_FAR_OFFSET_METRES],
  ],
  J: [
    ["station", JOURNEY_LAUNCH_METRES],
    ["planet", JOURNEY_LAUNCH_PLANET_METRES],
  ],
};

/** The contract's one attitude: where a ship's top and nose point. */
function directions({ planet, station }: SystemLayout): {
  readonly top: Vec3;
  readonly nose: Vec3;
} {
  const top = normalizeVec(sub(planet.position, station.position));
  const y = vec(0, 1, 0);
  return { top, nose: normalizeVec(sub(y, scale(top, dot(y, top)))) };
}

/** The orientation whose nose and top point along two perpendicular units. */
function orientationOf(nose: Vec3, top: Vec3): Quat {
  const swing = quatFromUnitVectors(NOSE, nose);
  const swungTop = rotate(swing, TOP);
  const roll = Math.atan2(dot(cross(swungTop, top), nose), dot(swungTop, top));
  return mul(axisAngle(nose.x, nose.y, nose.z, roll), swing);
}

/**
 * The directions of a grid at `centre`: rows along the part of the ships' top
 * that lies in the plane at right angles to the line from the station to
 * `centre` or, where the top is that plane's normal, along the nose. The cross
 * product's order is the probe's reversed, since this frame is the mirror of
 * Oolite's, so both sides fill the same places in the same order.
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
  return { row, column: normalizeVec(cross(row, normal)) };
}

/** The first `count` places of a square grid of `side` rows at `site`. */
function gridPlaces(
  layout: SystemLayout,
  site: Site,
  side: number,
  count: number,
  spacing: number,
): Vec3[] {
  const centre = siteAt(layout, site);
  const { row, column } = gridAxes(layout, centre);
  const middle = (side - 1) / 2;
  return Array.from({ length: count }, (_, index) => {
    const along = ((index % side) - middle) * spacing;
    const across = (Math.floor(index / side) - middle) * spacing;
    return add(centre, add(scale(row, along), scale(column, across)));
  });
}

/** `count` places on the smallest square grid that holds them. */
function squareGrid(
  layout: SystemLayout,
  site: Site,
  count: number,
  spacing: number,
): Vec3[] {
  const side = Math.ceil(Math.sqrt(count));
  return gridPlaces(layout, site, side, count, spacing);
}

/** The places of C1 around the emitter, which stands on the middle one. */
function hitGrid(layout: SystemLayout): Vec3[] {
  const count = HIT_GRID_SIDE * HIT_GRID_SIDE;
  return gridPlaces(
    layout,
    "F",
    HIT_GRID_SIDE,
    count,
    HIT_GRID_SPACING_METRES,
  ).filter((_, index) => index !== (count - 1) / 2);
}

/**
 * Every ship stands on its place in the contract's attitude, and its distance
 * from the bodies is that of `site` in the thresholds file, give or take its
 * offset in the grid.
 */
function checkPlaced(
  twin: Stage,
  ships: readonly Entity[],
  places: readonly Vec3[],
  site: Site,
): void {
  const { layout } = twin;
  const { top, nose } = directions(layout);
  const centre = siteAt(layout, site);
  ships.forEach((ship, index) => {
    const place = places[index];
    if (
      place === undefined ||
      ship.dead ||
      !(length(sub(ship.position, place)) <= PLACE_TOLERANCE_METRES)
    ) {
      throw new StagingFault("a ship is not on its place", ship.specKey);
    }
    checkAttitude(ship, nose, top);
    const offset = length(sub(place, centre));
    checkDistances(layout, ship, SITE_DISTANCES[site], offset);
  });
}

function checkAttitude(ship: Entity, nose: Vec3, top: Vec3): void {
  if (
    !(dot(rotate(ship.orientation, NOSE), nose) > 1 - ATTITUDE_TOLERANCE) ||
    !(dot(rotate(ship.orientation, TOP), top) > 1 - ATTITUDE_TOLERANCE)
  ) {
    throw new StagingFault("a ship's attitude", ship.specKey);
  }
}

/** Each stated distance of `ship` from a body, within 1 m plus `offset`. */
function checkDistances(
  layout: SystemLayout,
  ship: Entity,
  stated: Distances,
  offset = 0,
): void {
  for (const [body, metres] of stated) {
    const found = length(sub(ship.position, layout[body].position));
    if (!(Math.abs(found - metres) <= PLACE_TOLERANCE_METRES + offset)) {
      throw new StagingFault(
        `the distance from the ${body}`,
        `${String(found)}, not ${String(metres)}`,
      );
    }
  }
}

// Ships

/** Removes every ship, hulk, capsule and piece of debris. */
function clearShips(world: World): void {
  for (const entity of [...world.store.live]) killEntity(world, entity.id);
}

/**
 * Leaves the world as every round finds it: empty. The next round's ids and
 * ticks differ from this one's, by which every draw of a ship is keyed.
 */
function endRound(twin: Stage): void {
  clearShips(twin.world);
  stepTicks(twin, 1);
  if (liveEntityCount(twin.world) !== 0) {
    throw new StagingFault("a round left something behind");
  }
}

/**
 * One step, after which everything that is not the case's is removed, as the
 * probe removes it when it appears: the station misses its patrol and launches
 * a new one within a minute, and an explosion leaves debris, which in Oolite is
 * a ship too (`ShipEntity.m:8085-8107`).
 */
function advance(twin: Stage): SimEvent[] {
  const events = twin.step();
  const foreign = twin.world.store.live.filter(({ id }) => !twin.own.has(id));
  for (const { id } of foreign) killEntity(twin.world, id);
  return events;
}

function stepTicks(twin: Stage, count: number): void {
  for (let i = 0; i < count; i += 1) advance(twin);
}

/** What a case may change of a spawned ship. */
type ShipInit = Partial<
  Pick<SpawnInit, "ai" | "orientation" | "role" | "speed">
>;

/**
 * A ship of the compiled hull `key` on `place` in the contract's attitude, at
 * rest and without an AI unless `init` says otherwise.
 */
function spawnHull(
  twin: Stage,
  key: string,
  place: Vec3,
  init: ShipInit = {},
): Entity {
  const record = twin.content.records.find((entry) => entry.key === key);
  if (record === undefined || !isScanClass(record.scanClass)) {
    throw new StagingFault("no record with a known scan class", key);
  }
  const { top, nose } = directions(twin.layout);
  const result = spawnEntity(
    twin.world,
    {
      kind: "ship",
      specKey: record.key,
      scanClass: record.scanClass,
      position: place,
      orientation: orientationOf(nose, top),
      radius: record.radius,
      maxEnergy: record.maxEnergy,
      energyRechargeRate: record.energyRechargeRate,
      ...init,
    },
    twin.state.tick,
  );
  if (!result.ok) throw new StagingFault("a refused spawn", result.reason);
  twin.own.add(result.entity.id);
  return result.entity;
}

/** One ship with a pod on each place; a ship without one is removed. */
function spawnFitted(
  twin: Stage,
  key: string,
  places: readonly Vec3[],
  init: ShipInit = {},
): Entity[] {
  const kinds = twin.options.aiSystem?.shipKinds;
  const fitted: Entity[] = [];
  let picks = 0;
  for (const place of places) {
    let ship = spawnHull(twin, key, place, init);
    while (!npcHasEscapePod(twin.world, ship, kinds)) {
      picks += 1;
      if (picks > MAX_PICKS_PER_ROUND) {
        throw new StagingFault("no ship has a pod", key);
      }
      killEntity(twin.world, ship.id);
      ship = spawnHull(twin, key, place, init);
    }
    fitted.push(ship);
  }
  return fitted;
}

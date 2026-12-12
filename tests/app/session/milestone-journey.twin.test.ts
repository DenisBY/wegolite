// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The Node twin of the milestone's browser journey (QUAL-13, plan 26-17): it
 * continues the exact docked save bytes of each leg and starts it in flight
 * through the flight-start seam (Phase 26.1, D-14), replays the leg's frozen
 * input segments on the keyboard's input state and pins what
 * `tests/e2e/milestone-journey.spec.ts` relies on. The rules of the world, the
 * poses and the segments are in the header of the shared helper,
 * `tests/e2e/helpers/milestone-journey.ts`.
 *
 * With `MILESTONE_JOURNEY_RECORD=1` only the recorder runs: the shared player
 * pilot flies both legs and the values for the helper are printed.
 */

import { beforeAll, describe, expect, it } from "vitest";

import { MAX_ADVANCE_TICKS } from "../../../src/app/session/sim-driver.js";
import { hasHostileTarget } from "../../../src/sim/combat/alert.js";
import { LASER_STATS } from "../../../src/sim/combat/constants.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import type { SimEvent } from "../../../src/sim/events.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { legalStatusWord } from "../../../src/sim/law/legal-status.js";
import {
  add,
  length,
  normalizeVec,
  quatFromUnitVectors,
  scale,
  sub,
  vec,
} from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { PLAYER_ID } from "../../../src/sim/world/ids.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import { npcHoldCount } from "../../../src/sim/world/npc-hold.js";
import type { World } from "../../../src/sim/world/world.js";
import { systemByName } from "../../e2e/helpers/chart.js";
import {
  ATTACK_BUDGET_TICKS,
  ATTACK_TICK,
  ATTEMPT_COUNT,
  ATTEMPT_IDLE_TICKS,
  JOURNEY_EPOCH,
  JOURNEY_KEY_CODES,
  JOURNEY_SYSTEM,
  KILL_BUDGET_TICKS,
  KILL_REWARD_DC,
  KILL_TICK,
  LEG_A_KILL_ID,
  LEG_A_LEADER_ID,
  LEG_A_OFFSET_M,
  LEG_A_POD_ID,
  LEG_A_POSE,
  LEG_A_SEGMENTS,
  LEG_B_OFFSET_M,
  LEG_B_POSE,
  LEG_B_SEGMENTS,
  LEG_B_TRADER_ID,
  MAX_SEGMENTS,
  OFFENDER_BUDGET_TICKS,
  OFFENDER_TICK,
  POD_AMOUNT,
  POD_COMMODITY,
  POD_MATCH_RADIUS_M,
  POLICE_BUDGET_TICKS,
  POLICE_TICK,
  SCOOP_BUDGET_TICKS,
  SCOOP_HOLD,
  SCOOP_TICK,
  STORY4_MIN_STATION_M,
  endTicks,
  journeySaveAt,
  legASave,
  legBSave,
  segmentsBetween,
} from "../../e2e/helpers/milestone-journey.js";
import type {
  HeldPod,
  InputSegment,
} from "../../e2e/helpers/milestone-journey.js";
import type {
  FixturePose,
  FlightStartFixture,
} from "../../e2e/helpers/save-fixtures.js";
import { continueSession } from "../../helpers/continue-session.js";
import type { ContinuedSession } from "../../helpers/continue-session.js";
import {
  PILOT_QUANTUM_TICKS,
  createPlayerPilot,
} from "../../helpers/player-pilot.js";
import type { PilotGoal } from "../../helpers/player-pilot.js";

const RECORDING = process.env["MILESTONE_JOURNEY_RECORD"] === "1";

const HOSTILE_STATION_RANGE_M = 51_200;
const SCANNER_RANGE_M = 25_600;
const STATION_AEGIS_M = 51_200;
const PULSE_LASER_RANGE_M = LASER_STATS.EQ_WEAPON_PULSE_LASER.range;

/** Where the recorder reads the world: at rest 2,000 km off the lanes. */
const REFERENCE_POSE: FixturePose = {
  position: [2_000_000, 0, 0],
  orientation: [1, 0, 0, 0],
  speed: 0,
};

/** A replay of up to 6,000 ticks, 20 s alone and up to three times that. */
const REPLAY_TIMEOUT_MS = 300_000;
/** The recorder's attempts, about 30 s each alone, and leg B. */
const RECORD_TIMEOUT_MS = (ATTEMPT_COUNT + 1) * REPLAY_TIMEOUT_MS;

describe.skipIf(RECORDING)("the journey's saves", () => {
  it("should continue leg A in the stories' epoch, with fuel scoops", async () => {
    // Act
    const { ctx } = await continueLeg(legASave());

    // Assert
    expect(ctx.core.worldLifecycle?.epoch).toBe(JOURNEY_EPOCH);
    expect(ctx.core.profile.equipment).toContain("EQ_FUEL_SCOOPS");
    // So a pinned tick is the tick that advanceTicks returns.
    expect(ctx.core.state?.tick).toBe(0);
  });

  it("should continue leg B in the stories' epoch", async () => {
    // Act
    const { ctx } = await continueLeg(legBSave());

    // Assert
    expect(ctx.core.worldLifecycle?.epoch).toBe(JOURNEY_EPOCH);
    expect(ctx.core.state?.tick).toBe(0);
  });
});

describe.skipIf(RECORDING)("the journey's ships and poses", () => {
  it.each([
    ["leg A", legASave],
    ["leg B", legBSave],
  ])("should be the rules' picks in the world of %s", async (_leg, leg) => {
    // Act
    const cast = castOf(await continueLeg(leg()));

    // Assert
    expect(cast.leader.id).toBe(LEG_A_LEADER_ID);
    expect(cast.killOrder.map(({ id }) => id)).toEqual([LEG_A_KILL_ID]);
    expect(cast.trader.id).toBe(LEG_B_TRADER_ID);
    expect(cast.legAPose).toEqual(LEG_A_POSE);
    expect(cast.legBPose).toEqual(LEG_B_POSE);
  });
});

describe.skipIf(RECORDING)("the journey's input segments", () => {
  const legs: [string, readonly InputSegment[], readonly number[]][] = [
    ["leg A", LEG_A_SEGMENTS, [ATTACK_TICK, KILL_TICK, SCOOP_TICK]],
    ["leg B", LEG_B_SEGMENTS, [OFFENDER_TICK, POLICE_TICK]],
  ];

  it.each(legs)(
    "should end at the pinned ticks of %s, the last with the leg",
    (_leg, segments, pinned) => {
      const ends = endTicks(segments);
      expect(segments.length).toBeLessThanOrEqual(MAX_SEGMENTS);
      expect(pinned.filter((tick) => !ends.includes(tick))).toEqual([]);
      expect(ends.at(-1)).toBe(pinned.at(-1));
    },
  );

  it.each(legs)(
    "should hold only the keys of fire, pitch, roll and speed in %s",
    (_leg, segments) => {
      for (const { keys, ticks } of segments) {
        expect(keys.filter((code) => !JOURNEY_KEY_CODES.has(code))).toEqual([]);
        expect(ticks).toBeGreaterThan(0);
        expect(ticks).toBeLessThanOrEqual(MAX_ADVANCE_TICKS);
      }
    },
  );

  it.each(legs)(
    "should change keys only on a quantum boundary in %s",
    (_leg, segments) => {
      const ends = endTicks(segments);
      const changes = ends.filter(
        (_end, index) =>
          index + 1 < segments.length &&
          !sameKeys(segments[index], segments[index + 1]),
      );
      expect(
        changes.filter((tick) => tick % PILOT_QUANTUM_TICKS !== 0),
      ).toEqual([]);
    },
  );
});

describe.skipIf(RECORDING)("leg A, the pirate", () => {
  let leg: LegA;

  beforeAll(async () => {
    leg = await replayLegA();
  }, REPLAY_TIMEOUT_MS);

  it("should have a pirate attack the clean player at ATTACK_TICK", () => {
    expect(ATTACK_TICK).toBeLessThanOrEqual(ATTACK_BUDGET_TICKS);
    expect(leg.attack).toEqual({ tick: ATTACK_TICK, legalStatus: 0 });
    expect(LEG_A_SEGMENTS[0]).toEqual({ keys: [], ticks: ATTACK_TICK });
  });

  it("should pay the player for the pirate it destroys at KILL_TICK", () => {
    expect(KILL_TICK - ATTACK_TICK).toBeLessThanOrEqual(KILL_BUDGET_TICKS);
    expect(leg.kill).toEqual({
      tick: KILL_TICK,
      byLaser: true,
      creditsPaid: KILL_REWARD_DC,
    });
    expect(KILL_REWARD_DC).toBe(10 * leg.bounty);
  });

  it("should destroy only the pirate's attacking wingmen before it, each at a segment's end", () => {
    const earlier = leg.playerKills.filter(({ tick }) => tick < KILL_TICK);
    const ends = endTicks(LEG_A_SEGMENTS);
    expect(earlier.filter(({ tick }) => !ends.includes(tick))).toEqual([]);
    expect(earlier.filter(({ id }) => !leg.wingmen.includes(id))).toEqual([]);
  });

  it("should leave the pod it scoops at SCOOP_TICK", () => {
    const contents = { commodity: POD_COMMODITY, amount: POD_AMOUNT };
    expect(leg.pod).toEqual({
      id: LEG_A_POD_ID,
      specKey: leg.podModel,
      contents,
    });
    expect(SCOOP_TICK - KILL_TICK).toBeLessThanOrEqual(SCOOP_BUDGET_TICKS);
    expect(leg.holdBeforeScoop).toEqual([]);
    expect(leg.scoop).toEqual({
      tick: SCOOP_TICK,
      scooped: [contents],
      hold: SCOOP_HOLD,
    });
  });
});

describe.skipIf(RECORDING)("leg B, the police", () => {
  let leg: LegB;

  beforeAll(async () => {
    leg = await replayLegB();
  }, REPLAY_TIMEOUT_MS);

  it("should make the player an Offender at OFFENDER_TICK, in the station's hearing", () => {
    expect(OFFENDER_TICK).toBeLessThanOrEqual(OFFENDER_BUDGET_TICKS);
    expect(leg.offence.tick).toBe(OFFENDER_TICK);
    expect(leg.offence.status).toBe("offender");
    expect(leg.offence.traderFromPlayer).toBeLessThan(PULSE_LASER_RANGE_M);
    expect(leg.offence.traderFromStation).toBeLessThan(STATION_AEGIS_M);
    expect(leg.offence.playerFromStation).toBeLessThan(SCANNER_RANGE_M);
  });

  it("should have a police ship launched for the offence attack at POLICE_TICK", () => {
    expect(POLICE_TICK - OFFENDER_TICK).toBeLessThanOrEqual(
      POLICE_BUDGET_TICKS,
    );
    expect(leg.policeTick).toBe(POLICE_TICK);
  });
});

describe.runIf(RECORDING)("the recorder", () => {
  it(
    "should print the values of both legs",
    { timeout: RECORD_TIMEOUT_MS },
    async () => {
      // Act
      const cast = castOf(await continueLeg(journeySaveAt(REFERENCE_POSE)));
      const legA = await recordLegA(cast);
      const legB = await recordLegB(cast);
      console.log(printed(cast, legA, legB));

      // Assert: more segments are a finding.
      expect(legA.segments.length).toBeLessThanOrEqual(MAX_SEGMENTS);
      expect(legB.segments.length).toBeLessThanOrEqual(MAX_SEGMENTS);
    },
  );
});

// Helpers

/** Continue a leg's docked save and start it in flight through the seam. */
function continueLeg({
  save,
  flight,
}: FlightStartFixture): Promise<ContinuedSession> {
  return continueSession(systemByName(JOURNEY_SYSTEM), save, flight);
}

function worldOf({ ctx }: ContinuedSession): World {
  const world = ctx.core.worldLifecycle?.world;
  if (world === undefined) throw new Error("the session has no world");
  return world;
}

function stateOf({ ctx }: ContinuedSession): FlightState {
  const { state } = ctx.core;
  if (state === undefined) throw new Error("the session has no flight state");
  return state;
}

function combatOf({ ctx }: ContinuedSession): PlayerCombatState {
  const { combat } = ctx.core;
  if (combat === undefined) throw new Error("the session has no combat state");
  return combat;
}

function stationOf({ ctx }: ContinuedSession): Vec3 {
  const { layout } = ctx.core;
  if (layout === undefined) throw new Error("the session has no layout");
  return layout.station.position;
}

function podModelOf({ ctx }: ContinuedSession): string {
  const model = ctx.core.npcTraffic?.debris?.pod.key;
  if (model === undefined) throw new Error("the session has no pod model");
  return model;
}

function distance(a: Vec3, b: Vec3): number {
  return length(sub(a, b));
}

/** The ships and poses the helper's rules pick. */
interface Cast {
  readonly leader: Entity;
  /** The group's pirates with cargo, in the order they are tried. */
  readonly killOrder: readonly Entity[];
  readonly trader: Entity;
  readonly legAPose: FixturePose;
  readonly legBPose: FixturePose;
}

function castOf(session: ContinuedSession): Cast {
  const world = worldOf(session);
  const station = stationOf(session);
  const fromStation = (ship: Entity): number =>
    distance(ship.position, station);
  const byStation = (a: Entity, b: Entity): number =>
    fromStation(a) - fromStation(b) || a.id - b.id;
  const loadedIn = (leader: Entity): Entity[] =>
    world.store.live
      .filter(
        (ship) =>
          ship.groupId === leader.groupId &&
          isPirate(ship) &&
          npcHoldCount(ship) > 0,
      )
      .sort((a, b) => npcHoldCount(b) - npcHoldCount(a) || a.id - b.id);

  const [leader] = world.groups
    .flatMap((group) => world.store.get(group.leader) ?? [])
    .filter(
      (ship) =>
        isPirate(ship) &&
        fromStation(ship) >= HOSTILE_STATION_RANGE_M &&
        loadedIn(ship).length > 0 &&
        standsAlone(world, ship, station),
    )
    .sort(byStation);
  const [trader] = world.store.live
    .filter(
      (ship) =>
        ship.role === "trader" &&
        ship.bounty === 0 &&
        fromStation(ship) >= LEG_B_OFFSET_M + STORY4_MIN_STATION_M &&
        fromStation(ship) < LEG_B_OFFSET_M + SCANNER_RANGE_M,
    )
    .sort(byStation);
  if (leader === undefined || trader === undefined) {
    throw new Error("the rules pick no ships in this world");
  }
  return {
    leader,
    killOrder: loadedIn(leader),
    trader,
    legAPose: poseAt(leader.position, outOf(station, leader), LEG_A_OFFSET_M),
    legBPose: poseAt(
      trader.position,
      scale(outOf(station, trader), -1),
      LEG_B_OFFSET_M,
    ),
  };
}

/** Whether `leader`'s group are the only pirates near leg A's pose. */
function standsAlone(world: World, leader: Entity, station: Vec3): boolean {
  const { position } = poseAt(
    leader.position,
    outOf(station, leader),
    LEG_A_OFFSET_M,
  );
  return !world.store.live.some(
    (ship) =>
      isPirate(ship) &&
      ship.groupId !== leader.groupId &&
      distance(ship.position, vec(...position)) <= SCANNER_RANGE_M,
  );
}

/** The unit direction from the station to `ship`. */
function outOf(station: Vec3, ship: Entity): Vec3 {
  return normalizeVec(sub(ship.position, station));
}

/** At rest `metres` from `target` in the unit direction `out`, facing it. */
function poseAt(target: Vec3, out: Vec3, metres: number): FixturePose {
  const { x, y, z } = add(target, scale(out, metres));
  const facing = quatFromUnitVectors(vec(0, 0, -1), scale(out, -1));
  return {
    position: [x, y, z],
    orientation: [facing.w, facing.x, facing.y, facing.z],
    speed: 0,
  };
}

function isPirate(entity: Entity): boolean {
  return (
    !entity.dead && entity.kind === "ship" && entity.role.startsWith("pirate")
  );
}

/** Whether `entity` fights the player. */
function attacksPlayer(entity: Entity): boolean {
  return (
    !entity.dead &&
    entity.nav.targetId === PLAYER_ID &&
    hasHostileTarget(entity)
  );
}

/** The ships that fight the player within the scanner's range. */
function attackersOf(session: ContinuedSession): Entity[] {
  const { position } = stateOf(session);
  return worldOf(session).store.live.filter(
    (ship) =>
      attacksPlayer(ship) &&
      distance(ship.position, position) <= SCANNER_RANGE_M,
  );
}

const pirateAttacks = (session: ContinuedSession): boolean =>
  attackersOf(session).some(isPirate);

/** The events of the session's latest tick. */
function latestEvents(session: ContinuedSession): SimEvent[] {
  const { tick } = stateOf(session);
  const latest: SimEvent[] = [];
  for (let i = session.events.length - 1; i >= 0; i -= 1) {
    const entry = session.events[i];
    if (entry?.tick !== tick) break;
    latest.unshift(entry.event);
  }
  return latest;
}

/** Whether the player destroyed `id` in the latest tick, and where. */
function killOf(session: ContinuedSession, id: EntityId): Vec3 | undefined {
  for (const event of latestEvents(session)) {
    if (
      event.kind === "shipDestroyed" &&
      event.id === id &&
      event.killer === PLAYER_ID
    ) {
      return event.position;
    }
  }
  return undefined;
}

/** The player's kills so far. */
function playerKills(
  session: ContinuedSession,
): { readonly tick: number; readonly id: EntityId }[] {
  return session.events.flatMap(({ tick, event }) =>
    event.kind === "shipDestroyed" && event.killer === PLAYER_ID
      ? [{ tick, id: event.id }]
      : [],
  );
}

/** The leg's pod, when the latest tick's kill at `wreck` left one. */
interface Pod {
  readonly id: EntityId;
  readonly specKey: string;
  readonly contents: HeldPod;
}

function podOf(session: ContinuedSession, wreck: Vec3): Pod | undefined {
  const podModel = podModelOf(session);
  const { tick } = stateOf(session);
  const [pod] = worldOf(session)
    .store.live.filter(
      (entity) =>
        entity.kind === "cargo" &&
        entity.specKey === podModel &&
        entity.spawnTick === tick &&
        distance(entity.position, wreck) <= POD_MATCH_RADIUS_M,
    )
    .sort((a, b) => a.id - b.id);
  if (pod === undefined) return undefined;
  return {
    id: pod.id,
    specKey: pod.specKey,
    contents: { commodity: pod.podCommodity, amount: pod.podAmount },
  };
}

/** What the player scooped in the latest tick, once `pod` has left the world. */
function scoopOf(session: ContinuedSession, pod: EntityId): HeldPod[] {
  if (worldOf(session).store.get(pod) !== undefined) return [];
  return latestEvents(session).flatMap((event) =>
    event.kind === "cargoScooped" && event.scooper === PLAYER_ID
      ? [{ commodity: event.commodity, amount: event.amount }]
      : [],
  );
}

function holdOf(session: ContinuedSession): HeldPod[] {
  return combatOf(session).hold.map(({ commodity, amount }) => ({
    commodity,
    amount,
  }));
}

/** The word of the player's legal status. */
const statusOf = (session: ContinuedSession): string =>
  legalStatusWord(combatOf(session).standing.legalStatus);

/** The ships in the world now. */
const liveIds = (session: ContinuedSession): EntityId[] =>
  worldOf(session).store.live.map(({ id }) => id);

/**
 * Whether a police ship fights the player that the station launched after the
 * offence, at tick `offence` with the ships `live`; the patrol that it keeps
 * since its first second does not count.
 */
function policeAttack(
  session: ContinuedSession,
  offence: { readonly tick: number; readonly live: readonly EntityId[] },
): boolean {
  return attackersOf(session).some(
    (ship) =>
      ship.scanClass === "CLASS_POLICE" &&
      ship.spawnTick > offence.tick &&
      !offence.live.includes(ship.id) &&
      ship.role !== "police-station-patrol",
  );
}

// The replay.

function sameKeys(
  a: InputSegment | undefined,
  b: InputSegment | undefined,
): boolean {
  const text = (segment: InputSegment | undefined): string =>
    [...(segment?.keys ?? [])].sort().join();
  return text(a) === text(b);
}

/**
 * Plays segments on `session`'s keyboard as the browser does, one `advanceTicks`
 * call each, but the last tick by tick; the first tick `seen` held, if any.
 */
type Replay = (
  segments: readonly InputSegment[],
  seen: () => boolean,
) => number | undefined;

function createReplay(session: ContinuedSession): Replay {
  const { driver, input } = session;
  let held: readonly string[] = [];
  return function applySegments(segments, seen) {
    let seenAt: number | undefined;
    for (const [index, { keys, ticks }] of segments.entries()) {
      for (const code of held) if (!keys.includes(code)) input.keyUp(code);
      for (const code of keys) {
        if (!held.includes(code)) {
          input.keyDown(code, false, { shift: false, textField: false });
        }
      }
      held = keys;
      const step = index === segments.length - 1 ? 1 : ticks;
      for (let done = 0; done < ticks; done += step) {
        const tick = driver.advanceTicks(step);
        if (seenAt === undefined && seen()) seenAt = tick;
      }
    }
    return seenAt;
  };
}

/** What the replay of leg A saw. */
interface LegA {
  readonly attack: {
    readonly tick: number | undefined;
    readonly legalStatus: number;
  };
  /** The bounty on the pirate, and the rest of its group. */
  readonly bounty: number;
  readonly wingmen: readonly EntityId[];
  readonly playerKills: readonly {
    readonly tick: number;
    readonly id: number;
  }[];
  readonly kill: {
    readonly tick: number | undefined;
    readonly byLaser: boolean;
    /** Since the end of the segment before the kill's. */
    readonly creditsPaid: number;
  };
  readonly podModel: string;
  readonly pod: Pod | undefined;
  readonly holdBeforeScoop: readonly HeldPod[];
  readonly scoop: {
    readonly tick: number | undefined;
    readonly scooped: readonly HeldPod[];
    readonly hold: readonly HeldPod[];
  };
}

async function replayLegA(): Promise<LegA> {
  const session = await continueLeg(legASave());
  const replay = createReplay(session);
  const pirate = worldOf(session).store.get(LEG_A_KILL_ID);
  if (pirate === undefined) throw new Error("the pirate is not in the world");
  const { bounty, groupId } = pirate;
  const wingmen = worldOf(session)
    .store.live.filter(
      (ship) =>
        isPirate(ship) && ship.groupId === groupId && ship.id !== pirate.id,
    )
    .map(({ id }) => id);

  const attackTick = replay(
    segmentsBetween(LEG_A_SEGMENTS, 0, ATTACK_TICK),
    () => pirateAttacks(session),
  );
  const attack = {
    tick: attackTick,
    legalStatus: combatOf(session).standing.legalStatus,
  };

  const fight = segmentsBetween(LEG_A_SEGMENTS, ATTACK_TICK, KILL_TICK);
  let wreck: Vec3 | undefined;
  const killed = (): boolean => {
    wreck ??= killOf(session, LEG_A_KILL_ID);
    return wreck !== undefined;
  };
  const tooSoon = replay(fight.slice(0, -1), killed);
  const credits = session.ctx.core.profile.credits;
  const killTick = replay(fight.slice(-1), killed);
  const kill = {
    tick: tooSoon ?? killTick,
    byLaser: latestEvents(session).some(
      (event) =>
        event.kind === "shipHit" &&
        event.source === PLAYER_ID &&
        event.target === LEG_A_KILL_ID,
    ),
    creditsPaid: session.ctx.core.profile.credits - credits,
  };
  const pod = wreck === undefined ? undefined : podOf(session, wreck);

  let scooped: readonly HeldPod[] = [];
  let holdBeforeScoop: readonly HeldPod[] = [];
  const scoopTick = replay(
    segmentsBetween(LEG_A_SEGMENTS, KILL_TICK, SCOOP_TICK),
    () => {
      scooped = scoopOf(session, LEG_A_POD_ID);
      if (scooped.length > 0) return true;
      holdBeforeScoop = holdOf(session);
      return false;
    },
  );
  return {
    attack,
    bounty,
    wingmen,
    playerKills: playerKills(session),
    kill,
    podModel: podModelOf(session),
    pod,
    holdBeforeScoop,
    scoop: { tick: scoopTick, scooped, hold: holdOf(session) },
  };
}

/** What the replay of leg B saw. */
interface LegB {
  readonly offence: {
    readonly tick: number | undefined;
    readonly status: string;
    readonly traderFromPlayer: number;
    readonly traderFromStation: number;
    readonly playerFromStation: number;
  };
  readonly policeTick: number | undefined;
}

async function replayLegB(): Promise<LegB> {
  const session = await continueLeg(legBSave());
  const replay = createReplay(session);
  const station = stationOf(session);

  const tick = replay(
    segmentsBetween(LEG_B_SEGMENTS, 0, OFFENDER_TICK),
    () => statusOf(session) !== "clean",
  );
  const trader = worldOf(session).store.get(LEG_B_TRADER_ID)?.position;
  if (trader === undefined) throw new Error("the trader is gone");
  const { position } = stateOf(session);
  const offence = {
    tick,
    status: statusOf(session),
    traderFromPlayer: distance(trader, position),
    traderFromStation: distance(trader, station),
    playerFromStation: distance(position, station),
  };

  const live = liveIds(session);
  const policeTick = replay(
    segmentsBetween(LEG_B_SEGMENTS, OFFENDER_TICK, POLICE_TICK),
    () => policeAttack(session, { tick: OFFENDER_TICK, live }),
  );
  return { offence, policeTick };
}

// The recorder.

/** The shared pilot at the keyboard of `session`, its key states kept. */
function createRecorder(session: ContinuedSession) {
  const pilot = createPlayerPilot(session);
  /** The keys held in each tick from the Continue. */
  const heldIn: (readonly string[])[] = [];
  return {
    /**
     * Fly quanta, each towards the `goal` at its start, until `done` answers
     * true after a tick; that tick. A spent budget or a dead player is a
     * finding.
     */
    flyUntil(flight: {
      readonly what: string;
      readonly goal: () => PilotGoal;
      readonly budget: number;
      readonly done: () => boolean;
    }): number {
      const end = stateOf(session).tick + flight.budget;
      while (stateOf(session).tick < end && !session.ctx.runtime.gameOver) {
        const { keys, observedAt } = pilot.fly(flight.goal(), flight.done);
        for (let i = 0; i < PILOT_QUANTUM_TICKS; i += 1) heldIn.push(keys);
        if (observedAt !== undefined) return observedAt;
      }
      throw new Error(`a finding: no ${flight.what}`);
    },
    /** The segments, ending at key changes and at `cuts`, the last of them last. */
    segments(cuts: readonly number[]): InputSegment[] {
      const segments: { keys: readonly string[]; ticks: number }[] = [];
      for (const [tick, keys] of heldIn.slice(0, cuts.at(-1)).entries()) {
        const last = segments.at(-1);
        if (
          last !== undefined &&
          !cuts.includes(tick) &&
          sameKeys(last, { keys, ticks: 1 })
        ) {
          last.ticks += 1;
        } else {
          segments.push({ keys, ticks: 1 });
        }
      }
      return segments;
    },
  };
}

interface RecordedA {
  readonly segments: readonly InputSegment[];
  readonly killId: EntityId;
  readonly attempt: number;
  readonly attackTick: number;
  readonly killTick: number;
  readonly killReward: number;
  readonly pod: Pod;
  readonly scoopTick: number;
  readonly hold: readonly HeldPod[];
}

async function recordLegA({ killOrder, legAPose }: Cast): Promise<RecordedA> {
  for (const [index, victim] of killOrder.entries()) {
    const spared = killOrder.slice(index + 1).map(({ id }) => id);
    for (let attempt = 0; attempt < ATTEMPT_COUNT; attempt += 1) {
      const session = await continueLeg(
        journeySaveAt(legAPose, ["EQ_FUEL_SCOOPS"]),
      );
      const recorded = recordAttempt(session, { victim, spared, attempt });
      if (recorded !== undefined) return recorded;
    }
  }
  throw new Error("a finding: no pirate of the kill order left a pod");
}

/** One attempt at `victim`; undefined when its kill left no pod. */
function recordAttempt(
  session: ContinuedSession,
  fight: {
    readonly victim: Entity;
    /** The pirates still to be tried, which are not attacked. */
    readonly spared: readonly EntityId[];
    readonly attempt: number;
  },
): RecordedA | undefined {
  const recorder = createRecorder(session);
  const { id: killId } = fight.victim;
  const attackTick = recorder.flyUntil({
    what: "pirate attacked the player",
    goal: () => ({ kind: "idle" }),
    budget: ATTACK_BUDGET_TICKS,
    done: () => pirateAttacks(session),
  });

  const fightTick = stateOf(session).tick + fight.attempt * ATTEMPT_IDLE_TICKS;
  let credits = session.ctx.core.profile.credits;
  let killReward = 0;
  let pod: Pod | undefined;
  const killTick = recorder.flyUntil({
    what: "kill",
    goal: () =>
      stateOf(session).tick < fightTick
        ? { kind: "idle" }
        : { kind: "attack", id: wingmanOf(session, fight) ?? killId },
    budget: KILL_BUDGET_TICKS,
    done: () => {
      const wreck = killOf(session, killId);
      const before = credits;
      credits = session.ctx.core.profile.credits;
      if (wreck === undefined) return false;
      killReward = credits - before;
      pod = podOf(session, wreck);
      return true;
    },
  });
  console.log(
    `attempt ${fight.attempt} at ${killId}: attack ${attackTick}, kill ${killTick}, pod ${pod?.id}`,
  );
  if (pod === undefined) return undefined;

  const { id } = pod;
  const scoopTick = recorder.flyUntil({
    what: "scoop",
    goal: () => ({ kind: "approach", id }),
    budget: SCOOP_BUDGET_TICKS,
    done: () => scoopOf(session, id).length > 0,
  });
  const earlierKills = playerKills(session)
    .map(({ tick }) => tick)
    .filter((tick) => tick < killTick);
  return {
    segments: recorder.segments([
      attackTick,
      ...earlierKills,
      killTick,
      scoopTick,
    ]),
    killId,
    attempt: fight.attempt,
    attackTick,
    killTick,
    killReward,
    pod,
    scoopTick,
    hold: holdOf(session),
  };
}

/** The nearest wingman of the victim that fights the player, if any does. */
function wingmanOf(
  session: ContinuedSession,
  fight: { readonly victim: Entity; readonly spared: readonly EntityId[] },
): EntityId | undefined {
  const { position } = stateOf(session);
  const [nearest] = worldOf(session)
    .store.live.filter(
      (ship) =>
        isPirate(ship) &&
        attacksPlayer(ship) &&
        ship.groupId === fight.victim.groupId &&
        ship.id !== fight.victim.id &&
        !fight.spared.includes(ship.id),
    )
    .sort(
      (a, b) =>
        distance(a.position, position) - distance(b.position, position) ||
        a.id - b.id,
    );
  return nearest?.id;
}

interface RecordedB {
  readonly segments: readonly InputSegment[];
  readonly offenderTick: number;
  readonly policeTick: number;
}

async function recordLegB({ trader, legBPose }: Cast): Promise<RecordedB> {
  const session = await continueLeg(journeySaveAt(legBPose));
  const recorder = createRecorder(session);
  let live: readonly EntityId[] = [];
  const offenderTick = recorder.flyUntil({
    what: "offence",
    goal: () => ({ kind: "attack", id: trader.id }),
    budget: OFFENDER_BUDGET_TICKS,
    done: () => {
      if (statusOf(session) === "clean") return false;
      if (live.length === 0) live = liveIds(session);
      return true;
    },
  });
  const policeTick = recorder.flyUntil({
    what: "police attack",
    goal: () => ({ kind: "idle" }),
    budget: POLICE_BUDGET_TICKS,
    done: () => policeAttack(session, { tick: offenderTick, live }),
  });
  return {
    segments: recorder.segments([offenderTick, policeTick]),
    offenderTick,
    policeTick,
  };
}

/** The recorded values as the helper's source text. */
function printed(cast: Cast, legA: RecordedA, legB: RecordedB): string {
  const array = (name: string, segments: readonly InputSegment[]): string[] => [
    `export const ${name}: readonly InputSegment[] = [`,
    ...segments.map(
      ({ keys, ticks }) =>
        `  { keys: ${JSON.stringify(keys).replaceAll(",", ", ")}, ticks: ${ticks} },`,
    ),
    "];",
  ];
  return [
    `// attempt ${legA.attempt}; ${legA.segments.length} and ${legB.segments.length} segments`,
    `export const LEG_A_POSE: FixturePose = ${JSON.stringify(cast.legAPose)};`,
    `export const LEG_B_POSE: FixturePose = ${JSON.stringify(cast.legBPose)};`,
    `export const LEG_A_LEADER_ID = ${cast.leader.id};`,
    `export const LEG_A_KILL_ID = ${legA.killId};`,
    `export const LEG_A_POD_ID = ${legA.pod.id};`,
    `export const LEG_B_TRADER_ID = ${cast.trader.id};`,
    `export const ATTACK_TICK = ${legA.attackTick};`,
    `export const KILL_TICK = ${legA.killTick};`,
    `export const KILL_REWARD_DC = ${legA.killReward};`,
    `export const POD_COMMODITY = ${JSON.stringify(legA.pod.contents.commodity)};`,
    `export const POD_AMOUNT = ${legA.pod.contents.amount};`,
    `export const SCOOP_TICK = ${legA.scoopTick};`,
    `export const SCOOP_HOLD = ${JSON.stringify(legA.hold)};`,
    `export const OFFENDER_TICK = ${legB.offenderTick};`,
    `export const POLICE_TICK = ${legB.policeTick};`,
    ...array("LEG_A_SEGMENTS", legA.segments),
    ...array("LEG_B_SEGMENTS", legB.segments),
  ].join("\n");
}

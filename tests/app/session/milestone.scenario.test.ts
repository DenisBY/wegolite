// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The four acceptance sentences of the milestone (QUAL-13, plan 26-14) as
 * deterministic session scenarios, in Onisqu (`g0-s219`, government 0):
 *
 * 1. pirates attack an innocent player unprompted;
 * 2. a player who destroys a pirate is paid its bounty;
 * 3. the player can scoop a pod the pirate left;
 * 4. a player who fires on a clean trader becomes an Offender and the police
 *    come.
 *
 * Every story is the Continue of an in-flight save (`inFlightSaveAt` with an
 * epoch), flown by the shared player pilot (`tests/helpers/player-pilot.ts`)
 * through the keyboard, with traffic, the AI, fire and repopulation on. No
 * engine state is set to make a story happen. The browser journey of plan
 * 26-17 plays the same world from saves written the same way.
 *
 * The rules below were written before the first run, all but four that came
 * after it: clause (d) of the epoch rule, the end of a story at a failed trial,
 * the order of stories 1 to 3's fight, and the attempts. Each says why.
 * The first run's leader, 117, stood 2.3 km from a second pirate group: eight
 * pirates fired on the player, and it died in all four trials. Clause (d) was
 * voted in for that reason, read from the starting positions alone. The
 * attempts are the last change: a story the rules cannot tell is a finding.
 *
 * The epoch rule. The world is the one of the first lifecycle epoch from 1 to
 * `LAST_EPOCH` whose initial population, read right after the Continue, holds:
 *
 * (a) a pirate group leader at least `HOSTILE_STATION_RANGE_M` from the main
 *     station (nearer, a pirate leaves a hostile station: `oolite-priorityai.js`
 *     1667-1674);
 * (b) in its group, a pirate carrying at least one pod;
 * (c) a trader (primary role trader, no bounty) at least `STORY4_OFFSET_M` +
 *     `STORY4_MIN_STATION_M` and less than `STORY4_OFFSET_M` + the scanner
 *     range from the station, so that story 4's pose exists;
 * (d) around the pose stories 1 to 3 would have for that leader, within the
 *     scanner range, no live pirate that is not of the leader's group (a pirate
 *     of no group included): the group stands alone.
 *
 * Of several leaders or traders it takes the one nearest the station, the
 * lowest id on a tie.
 *
 * The kill order. The pirates of (b), the most pods first, the lowest id on a
 * tie. Stories 2 and 3 are told by the first kill that leaves a pod (a held pod
 * survives the explosion by its own draw, 70 % for the first).
 *
 * The attempts. Each pirate of the kill order has `ATTEMPT_COUNT`, each a fresh
 * Continue of the story's save. Attempt n, from 0, holds no key for n times
 * `ATTEMPT_IDLE_TICKS` from the end of the quantum in which the attack was
 * observed, and then fights; the kill budget runs on through the wait. The wait
 * changes the fight, and so the victim's combat stream, which the pod is drawn
 * from. The attempts came after the fifth run, by a vote: the player won the
 * fight, and its victim's one pod fell to the other 30 %.
 *
 * The next attempt, or after the last one the next pirate, is played only after
 * a kill by the player that left no pod: an attempt with no attack, a dead
 * player, a spent budget or a pod not scooped ends the story as a finding.
 *
 * The pod. A pod carries no link to its ship, so the story's pod is the
 * lowest-id cargo on the pod model that spawned in the step of the kill within
 * `POD_MATCH_RADIUS_M` of the victim.
 *
 * The poses are computed from the world of a Continue at `REFERENCE_POSE`.
 * Stories 1 to 3: at rest, `STORY1_OFFSET_M` from the leader on the side away
 * from the station, facing it. Story 4: at rest on the line from the station to
 * the trader, `STORY4_OFFSET_M` short of it, facing it.
 *
 * The flights. Stories 1 to 3 are one: no key until a pirate has the player as
 * its hostile target, then destroy the victim, then approach the pod until it
 * is scooped. Before the victim come the other live pirates of its group that
 * have the player as their hostile target, the nearest first, chosen again at
 * each quantum's start; never a pirate of the kill order still to be tried.
 * That order came after the earlier runs, by a vote: a pod keeps its ship's
 * speed, so a scoop is a chase of a minute, and the pirate left behind it
 * destroyed the player in both runs that reached the chase. Story 4: attack
 * the trader until the player is an Offender, then no key until a police ship
 * launched after the offence has the player as its hostile target.
 */

import { describe, expect, it } from "vitest";

import { encodeSave } from "../../../src/persistence/save.js";
import { hasHostileTarget } from "../../../src/sim/combat/alert.js";
import { LASER_STATS } from "../../../src/sim/combat/constants.js";
import { marketSeedForSystem } from "../../../src/sim/economy/market.js";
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
import { inFlightSaveAt } from "../../e2e/helpers/save-fixtures.js";
import type { FixturePose } from "../../e2e/helpers/save-fixtures.js";
import { continueSession } from "../../helpers/continue-session.js";
import type { ContinuedSession } from "../../helpers/continue-session.js";
import { createPlayerPilot } from "../../helpers/player-pilot.js";
import type { PilotGoal, PlayerPilot } from "../../helpers/player-pilot.js";
import { saveInputs } from "../../helpers/save-builders.js";

const onisqu = systemByName("Onisqu");

/** The epoch the rule chooses, checked by the first test. */
const EPOCH = 2;
/** The last epoch the rule looks at. */
const LAST_EPOCH = 20;

const HOSTILE_STATION_RANGE_M = 51_200;
/** The scanner range, inside which the station answers an offence. */
const SCANNER_RANGE_M = 25_600;
/** The station's aegis, inside which the station hears of an offence. */
const STATION_AEGIS_M = 51_200;
const PULSE_LASER_RANGE_M = LASER_STATS.EQ_WEAPON_PULSE_LASER.range;

/** Where the epoch rule is read from: at rest 2,000 km off the lanes. */
const REFERENCE_POSE: FixturePose = {
  position: [2_000_000, 0, 0],
  orientation: [1, 0, 0, 0],
  speed: 0,
};

/** Stories 1 to 3: from the leader, inside the scanner and the laser range. */
const STORY1_OFFSET_M = 8_000;
/** Story 4: from the trader, inside the pulse laser's 12.5 km. */
const STORY4_OFFSET_M = 11_000;
/**
 * Story 4: the least distance from the station, clear of its hull (under 1 km)
 * and of the docking approach (5 km from the hull).
 */
const STORY4_MIN_STATION_M = 6_000;

/**
 * How far from the victim its pods can be at the end of the kill's step: the
 * farthest corner of the candidate's bounding box, 6 m for the jitter, and one
 * tick's travel at its top speed plus the kick of up to 10 m/s per axis. It was
 * set for the first run's largest candidate (the krait, 63.8 m and 300 m/s);
 * the gecko (40.7 m and 300 m/s) needs 50.
 */
const POD_MATCH_RADIUS_M = 73;

// The budgets, in ticks of 1/120 s, each from the previous stage's end.
/** A pirate has the player as its hostile target: 60 s. */
const ATTACK_BUDGET_TICKS = 7_200;
/** The player destroys its victim: 180 s. */
const KILL_BUDGET_TICKS = 21_600;
/** The player scoops the pod: 120 s. */
const SCOOP_BUDGET_TICKS = 14_400;
/** The player is an Offender: 30 s. */
const OFFENDER_BUDGET_TICKS = 3_600;
/** The station's police have the player as their hostile target: 120 s. */
const POLICE_BUDGET_TICKS = 14_400;

/** The attempts at each pirate of the kill order. */
const ATTEMPT_COUNT = 5;
/** What each attempt waits longer than the last: the pulse laser's refire. */
const ATTEMPT_IDLE_TICKS = 60;

/** The twenty Continues of the epoch rule. */
const RULE_TIMEOUT_MS = 240_000;
/**
 * A story flies a hundred ships for up to 158,400 ticks, 3.5 ms each on an idle
 * machine and up to three times that on a loaded one.
 */
const STORY_TIMEOUT_MS = 1_800_000;

describe("the epoch option of inFlightSaveAt", () => {
  it("should write the bytes it wrote before when no epoch is given", () => {
    // Arrange
    const [x, y, z] = REFERENCE_POSE.position;

    // Act
    const save = inFlightSaveAt("Onisqu", REFERENCE_POSE);

    // Assert
    expect(save).toBe(
      encodeSave(
        saveInputs({
          mode: "inFlight",
          epoch: 0,
          marketSeed: marketSeedForSystem(onisqu.id),
          flight: {
            position: [x, y, z],
            orientation: [1, 0, 0, 0],
            speed: 0,
            pitchRate: 0,
            rollRate: 0,
            torus: false,
          },
          systemId: onisqu.id,
          stationKey: "coriolis-station",
        }),
      ),
    );
  });

  it("should make the Continue rebuild that epoch's world", async () => {
    // Act
    const epoch0 = await continueAt(REFERENCE_POSE);
    const epoch3 = await continueAt(REFERENCE_POSE, { epoch: 3 });

    // Assert
    expect(epoch0.ctx.core.worldLifecycle?.epoch).toBe(0);
    expect(epoch3.ctx.core.worldLifecycle?.epoch).toBe(3);
    expect(worldOf(epoch3).worldSeed).not.toBe(worldOf(epoch0).worldSeed);
  });
});

describe("the stories' world", () => {
  it(
    "should be the first epoch that holds the pirate leader, its loaded pirate and the clean trader",
    { timeout: RULE_TIMEOUT_MS },
    async () => {
      // Act
      let first: number | undefined;
      for (let epoch = 1; epoch <= LAST_EPOCH; epoch += 1) {
        const session = await continueAt(REFERENCE_POSE, { epoch });
        if (castOf(session) !== undefined) {
          first = epoch;
          break;
        }
      }

      // Assert
      expect(first).toBe(EPOCH);
    },
  );
});

describe("Pirates attack an innocent player unprompted", () => {
  it(
    "should have a pirate take the clean player as its hostile target",
    { timeout: STORY_TIMEOUT_MS },
    async () => {
      // Act
      const story = await pirateStory();

      // Assert
      expect(story.sameShips).toBe(true);
      const { attack } = lastTrialOf(story);
      expect(attack.tick).toBeLessThanOrEqual(ATTACK_BUDGET_TICKS);
      expect(attack.legalStatus).toBe(0);
      expect(attack.playerShots).toBe(0);
    },
  );
});

describe("Destroying a pirate pays its bounty", () => {
  it(
    "should pay ten times the bounty, in decicredits, and count the kill",
    { timeout: STORY_TIMEOUT_MS },
    async () => {
      // Act
      const { attack, kill, playerDied } = lastTrialOf(await pirateStory());

      // Assert
      expect(playerDied).not.toBe(true);
      if (kill === undefined) throw new Error("the pirate was not destroyed");
      expect(kill.tick - attack.tick).toBeLessThanOrEqual(KILL_BUDGET_TICKS);
      expect(kill.byLaser).toBe(true);
      expect(kill.bounty).toBeGreaterThan(0);
      expect(kill.creditsPaid).toBe(10 * kill.bounty);
      expect(kill.killsCounted).toBe(1);
    },
  );
});

describe("A destroyed pirate's cargo can be scooped", () => {
  it(
    "should bring the pod into the player's hold",
    { timeout: STORY_TIMEOUT_MS },
    async () => {
      // Act
      const { kill, pod, scoop } = lastTrialOf(await pirateStory());

      // Assert
      if (kill === undefined || pod === undefined) {
        throw new Error("no pirate of the kill order left a pod");
      }
      expect(pod.specKey).toBe(pod.podModel);
      expect(scoop).toBeDefined();
      expect(scoop?.tick).toBeLessThanOrEqual(kill.tick + SCOOP_BUDGET_TICKS);
      expect(scoop?.scooped).toEqual([pod.contents]);
      expect(scoop?.hold).toContainEqual(pod.contents);
    },
  );
});

describe("Firing on a clean trader brings the police", () => {
  it(
    "should make the player an Offender and have the station's police attack",
    { timeout: STORY_TIMEOUT_MS },
    async () => {
      // Act
      const story = await offenderStory();

      // Assert: the offence.
      expect(story.sameShips).toBe(true);
      const { offence, police } = story;
      if (offence === undefined) throw new Error("the player kept its name");
      expect(offence.tick).toBeLessThanOrEqual(OFFENDER_BUDGET_TICKS);
      expect(offence.status).toBe("offender");
      expect(offence.traderHits).toBeGreaterThan(0);
      expect(offence.traderFromPlayer).toBeLessThan(PULSE_LASER_RANGE_M);
      expect(offence.traderFromStation).toBeLessThan(STATION_AEGIS_M);
      expect(offence.playerFromStation).toBeLessThan(SCANNER_RANGE_M);

      // Assert: the response.
      if (police === undefined) throw new Error("no police ship attacked");
      expect(police.tick - offence.tick).toBeLessThanOrEqual(
        POLICE_BUDGET_TICKS,
      );
      expect(police.spawnTick).toBeGreaterThan(offence.tick);
      expect(offence.liveIds).not.toContain(police.id);
      expect(police.role).not.toBe("police-station-patrol");
    },
  );
});

// Helpers

/** The ships the stories are about. */
interface Cast {
  readonly leader: Entity;
  /** The group's pirates with cargo, in the order they are tried. */
  readonly killOrder: readonly Entity[];
  readonly trader: Entity;
}

/** What one trial of the kill order saw. */
interface Trial {
  readonly victim: EntityId;
  readonly attack: {
    readonly tick: number;
    readonly legalStatus: number;
    readonly playerShots: number;
  };
  /** Set when the victim was not destroyed: whether the player was. */
  readonly playerDied?: boolean;
  readonly kill?: Kill;
  readonly pod?: Pod;
  readonly scoop?: {
    readonly tick: number;
    /** What the player scooped in that step. */
    readonly scooped: readonly PodContents[];
    readonly hold: readonly PodContents[];
  };
}

interface Kill {
  readonly tick: number;
  readonly position: Vec3;
  /** The victim was hit by the player's laser in the step that destroyed it. */
  readonly byLaser: boolean;
  readonly bounty: number;
  readonly creditsPaid: number;
  readonly killsCounted: number;
}

interface Pod {
  readonly id: EntityId;
  readonly specKey: string;
  readonly podModel: string;
  readonly contents: PodContents;
}

interface PodContents {
  readonly commodity: string;
  readonly amount: number;
}

interface PirateStory {
  /** Every Continue held the cast where the reference world had it. */
  readonly sameShips: boolean;
  readonly trials: readonly Trial[];
}

interface OffenderStory {
  readonly sameShips: boolean;
  readonly offence?: {
    readonly tick: number;
    readonly status: string;
    /** The player's hits on the trader up to that tick. */
    readonly traderHits: number;
    readonly traderFromPlayer: number;
    readonly traderFromStation: number;
    readonly playerFromStation: number;
    readonly liveIds: readonly EntityId[];
  };
  readonly police?: {
    readonly tick: number;
    readonly id: EntityId;
    readonly spawnTick: number;
    readonly role: string;
  };
}

/** A Continue of Onisqu's in-flight save at `pose`. */
function continueAt(
  pose: FixturePose,
  options: { epoch?: number; equipment?: readonly string[] } = {},
): Promise<ContinuedSession> {
  return continueSession(
    onisqu,
    inFlightSaveAt("Onisqu", pose, undefined, options),
  );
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

function standingOf({ ctx }: ContinuedSession): {
  legalStatus: number;
  kills: number;
} {
  const { combat } = ctx.core;
  if (combat === undefined) throw new Error("the session has no combat state");
  return combat.standing;
}

function stationOf({ ctx }: ContinuedSession): Vec3 {
  const { layout } = ctx.core;
  if (layout === undefined) throw new Error("the session has no layout");
  return layout.station.position;
}

function distance(a: Vec3, b: Vec3): number {
  return length(sub(a, b));
}

/** Whether `entity` is a live pirate. */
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

/** The epoch rule on `session`'s world, undefined when it does not hold. */
function castOf(session: ContinuedSession): Cast | undefined {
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
        fromStation(ship) >= STORY4_OFFSET_M + STORY4_MIN_STATION_M &&
        fromStation(ship) < STORY4_OFFSET_M + SCANNER_RANGE_M,
    )
    .sort(byStation);
  if (leader === undefined || trader === undefined) return undefined;
  return { leader, killOrder: loadedIn(leader), trader };
}

/** Whether `leader`'s group are the only pirates near its stories' pose. */
function standsAlone(world: World, leader: Entity, station: Vec3): boolean {
  const [x, y, z] = pirateStoryPose(leader, station).position;
  return !world.store.live.some(
    (ship) =>
      isPirate(ship) &&
      ship.groupId !== leader.groupId &&
      distance(ship.position, vec(x, y, z)) <= SCANNER_RANGE_M,
  );
}

/** The pose of stories 1 to 3 for `leader`. */
function pirateStoryPose(leader: Entity, station: Vec3): FixturePose {
  return poseBeside(
    leader.position,
    normalizeVec(sub(leader.position, station)),
    STORY1_OFFSET_M,
  );
}

/** The cast of the stories' world, and where its station is. */
async function referenceCast(): Promise<Cast & { readonly station: Vec3 }> {
  const session = await continueAt(REFERENCE_POSE, { epoch: EPOCH });
  const cast = castOf(session);
  if (cast === undefined) throw new Error("the epoch rule does not hold");
  return { ...cast, station: stationOf(session) };
}

/** Whether `session` holds `ships` where the reference world had them. */
function holdsShips(
  session: ContinuedSession,
  ships: readonly Entity[],
): boolean {
  const { store } = worldOf(session);
  return ships.every((ship) => {
    const here = store.get(ship.id)?.position;
    return here !== undefined && distance(here, ship.position) === 0;
  });
}

/** At rest `metres` from `target` in the unit direction `out`, facing it. */
function poseBeside(target: Vec3, out: Vec3, metres: number): FixturePose {
  const { x, y, z } = add(target, scale(out, metres));
  const facing = quatFromUnitVectors(vec(0, 0, -1), scale(out, -1));
  return {
    position: [x, y, z],
    orientation: [facing.w, facing.x, facing.y, facing.z],
    speed: 0,
  };
}

/**
 * Fly quanta, each towards the `goal` at its start, until `done` answers true
 * after a tick, for `budget` ticks at most; the tick it did, or undefined. A
 * dead player ends the flight.
 */
function flyUntil(
  session: ContinuedSession,
  pilot: PlayerPilot,
  flight: {
    readonly goal: () => PilotGoal;
    readonly budget: number;
    readonly done: () => boolean;
  },
): number | undefined {
  const end = stateOf(session).tick + flight.budget;
  while (stateOf(session).tick < end && !session.ctx.runtime.gameOver) {
    const { observedAt } = pilot.fly(flight.goal(), flight.done);
    if (observedAt !== undefined) return observedAt;
  }
  return undefined;
}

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

/** The player's hits on `target` so far. */
function playerHitsOn(session: ContinuedSession, target: EntityId): number {
  return session.events.filter(
    ({ event }) =>
      event.kind === "shipHit" &&
      event.source === PLAYER_ID &&
      event.target === target,
  ).length;
}

let playedPirateStory: Promise<PirateStory> | undefined;

/** Stories 1 to 3, played once for the file. */
function pirateStory(): Promise<PirateStory> {
  playedPirateStory ??= playPirateStory();
  return playedPirateStory;
}

/** The trial that told the story, the last one played. */
function lastTrialOf(story: PirateStory): Trial {
  const trial = story.trials.at(-1);
  if (trial === undefined) throw new Error("no trial was played");
  return trial;
}

async function playPirateStory(): Promise<PirateStory> {
  const { leader, killOrder, station } = await referenceCast();
  const pose = pirateStoryPose(leader, station);
  const trials: Trial[] = [];
  let sameShips = true;
  for (const [index, victim] of killOrder.entries()) {
    const spared = killOrder.slice(index + 1).map(({ id }) => id);
    for (let attempt = 0; attempt < ATTEMPT_COUNT; attempt += 1) {
      const session = await continueAt(pose, {
        epoch: EPOCH,
        equipment: ["EQ_FUEL_SCOOPS"],
      });
      sameShips &&= holdsShips(session, [leader, ...killOrder]);
      const idleTicks = attempt * ATTEMPT_IDLE_TICKS;
      const trial = playTrial(session, { victim, spared, idleTicks });
      trials.push(trial);
      const isUnlucky = trial.kill !== undefined && trial.pod === undefined;
      if (!isUnlucky) return { sameShips, trials };
    }
  }
  return { sameShips, trials };
}

/** One attempt's fight. */
interface Fight {
  readonly victim: Entity;
  /** The pirates that are never attacked. */
  readonly spared: readonly EntityId[];
  /** How long the player holds no key first. */
  readonly idleTicks: number;
}

/** Wait for the attack, destroy the victim and scoop the pod it leaves. */
function playTrial(session: ContinuedSession, fight: Fight): Trial {
  const pilot = createPlayerPilot(session);
  const attack = flyUntil(session, pilot, {
    goal: () => ({ kind: "idle" }),
    budget: ATTACK_BUDGET_TICKS,
    done: () =>
      worldOf(session).store.live.some(
        (ship) => isPirate(ship) && attacksPlayer(ship),
      ),
  });
  if (attack === undefined) throw new Error("no pirate attacked the player");
  const attacked = {
    victim: fight.victim.id,
    attack: {
      tick: attack,
      legalStatus: standingOf(session).legalStatus,
      playerShots: session.events.filter(
        ({ event }) => event.kind === "laserFired" && event.playerShot,
      ).length,
    },
  };

  const killed = destroy(session, pilot, fight);
  if (killed === undefined) {
    return { ...attacked, playerDied: session.ctx.runtime.gameOver };
  }
  const { kill, pod } = killed;
  if (pod === undefined) return { ...attacked, kill };

  let scooped: PodContents[] = [];
  const scoopTick = flyUntil(session, pilot, {
    goal: () => ({ kind: "approach", id: pod.id }),
    budget: SCOOP_BUDGET_TICKS,
    done: () => {
      if (worldOf(session).store.get(pod.id) !== undefined) return false;
      scooped = latestEvents(session).flatMap((event) =>
        event.kind === "cargoScooped" && event.scooper === PLAYER_ID
          ? [{ commodity: event.commodity, amount: event.amount }]
          : [],
      );
      return scooped.length > 0;
    },
  });
  if (scoopTick === undefined) return { ...attacked, kill, pod };
  const hold = [...(session.ctx.core.combat?.hold ?? [])];
  return { ...attacked, kill, pod, scoop: { tick: scoopTick, scooped, hold } };
}

/**
 * Attack the victim, after the wait and after the wingmen that attack the
 * player, until the player destroys it; the kill and its pod.
 */
function destroy(
  session: ContinuedSession,
  pilot: PlayerPilot,
  { victim, spared, idleTicks }: Fight,
): { readonly kill: Kill; readonly pod: Pod | undefined } | undefined {
  const fightTick = stateOf(session).tick + idleTicks;
  let bounty = worldOf(session).store.get(victim.id)?.bounty ?? 0;
  let credits = session.ctx.core.profile.credits;
  let kills = standingOf(session).kills;
  let result: { kill: Kill; pod: Pod | undefined } | undefined;
  flyUntil(session, pilot, {
    goal: () =>
      stateOf(session).tick < fightTick
        ? { kind: "idle" }
        : {
            kind: "attack",
            id: wingmanOf(session, victim, spared) ?? victim.id,
          },
    budget: KILL_BUDGET_TICKS,
    done: () => {
      const { tick } = stateOf(session);
      const events = latestEvents(session);
      const death = events.find(
        (event) => event.kind === "shipDestroyed" && event.id === victim.id,
      );
      if (death?.kind === "shipDestroyed" && death.killer === PLAYER_ID) {
        result ??= {
          kill: {
            tick,
            position: death.position,
            byLaser: events.some(
              (event) =>
                event.kind === "shipHit" &&
                event.source === PLAYER_ID &&
                event.target === victim.id,
            ),
            bounty,
            creditsPaid: session.ctx.core.profile.credits - credits,
            killsCounted: standingOf(session).kills - kills,
          },
          pod: podOf(session, death.position),
        };
      }
      bounty = worldOf(session).store.get(victim.id)?.bounty ?? bounty;
      credits = session.ctx.core.profile.credits;
      kills = standingOf(session).kills;
      return result !== undefined;
    },
  });
  return result;
}

/** The nearest wingman of `victim` that attacks the player, if any does. */
function wingmanOf(
  session: ContinuedSession,
  victim: Entity,
  spared: readonly EntityId[],
): EntityId | undefined {
  const { position } = stateOf(session);
  const [nearest] = worldOf(session)
    .store.live.filter(
      (ship) =>
        isPirate(ship) &&
        attacksPlayer(ship) &&
        ship.groupId === victim.groupId &&
        ship.id !== victim.id &&
        !spared.includes(ship.id),
    )
    .sort(
      (a, b) =>
        distance(a.position, position) - distance(b.position, position) ||
        a.id - b.id,
    );
  return nearest?.id;
}

/** The story's pod: see the pod rule in the header. Read in the kill's step. */
function podOf(session: ContinuedSession, wreck: Vec3): Pod | undefined {
  const podModel = session.ctx.core.npcTraffic?.debris?.pod.key;
  if (podModel === undefined) throw new Error("the session has no pod model");
  const { tick } = stateOf(session);
  const pod = worldOf(session)
    .store.live.filter(
      (entity) =>
        entity.kind === "cargo" &&
        entity.specKey === podModel &&
        entity.spawnTick === tick &&
        distance(entity.position, wreck) <= POD_MATCH_RADIUS_M,
    )
    .reduce<Entity | undefined>(
      (lowest, entity) =>
        lowest === undefined || entity.id < lowest.id ? entity : lowest,
      undefined,
    );
  if (pod === undefined) return undefined;
  return {
    id: pod.id,
    specKey: pod.specKey,
    podModel,
    contents: { commodity: pod.podCommodity, amount: pod.podAmount },
  };
}

async function offenderStory(): Promise<OffenderStory> {
  const { trader, station } = await referenceCast();
  const pose = poseBeside(
    trader.position,
    normalizeVec(sub(station, trader.position)),
    STORY4_OFFSET_M,
  );
  const session = await continueAt(pose, { epoch: EPOCH });
  const sameShips = holdsShips(session, [trader]);
  const pilot = createPlayerPilot(session);

  let offence: OffenderStory["offence"];
  flyUntil(session, pilot, {
    goal: () => ({ kind: "attack", id: trader.id }),
    budget: OFFENDER_BUDGET_TICKS,
    done: () => {
      const status = legalStatusWord(standingOf(session).legalStatus);
      if (status === "clean") return false;
      const { tick, position } = stateOf(session);
      const { store } = worldOf(session);
      const target = store.get(trader.id)?.position;
      if (target === undefined) throw new Error("the trader is gone");
      offence ??= {
        tick,
        status,
        traderHits: playerHitsOn(session, trader.id),
        traderFromPlayer: distance(target, position),
        traderFromStation: distance(target, station),
        playerFromStation: distance(position, station),
        liveIds: store.live.map(({ id }) => id),
      };
      return true;
    },
  });
  if (offence === undefined) return { sameShips };

  const { tick: offenceTick, liveIds } = offence;
  let police: OffenderStory["police"];
  flyUntil(session, pilot, {
    goal: () => ({ kind: "idle" }),
    budget: POLICE_BUDGET_TICKS,
    done: () => {
      const ship = worldOf(session).store.live.find(
        (entity) =>
          entity.scanClass === "CLASS_POLICE" &&
          entity.spawnTick > offenceTick &&
          !liveIds.includes(entity.id) &&
          entity.role !== "police-station-patrol" &&
          attacksPlayer(entity),
      );
      if (ship === undefined) return false;
      police ??= {
        tick: stateOf(session).tick,
        id: ship.id,
        spawnTick: ship.spawnTick,
        role: ship.role,
      };
      return true;
    },
  });
  return { sameShips, offence, ...(police === undefined ? {} : { police }) };
}

// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The proofs of the companion ejection run's staging (Phase 32, plan 32-14):
 * `npx vitest run --config vitest.measure.config.ts
 * tests/measure/ejection-staging.measure.ts`, run by hand on the remote test
 * machine. A measurement outside every gate.
 *
 * `./ejection-staging.ts` starts fights in a populated world. Before the
 * soak's rules are committed, this file proves on the soak's own worlds
 * (`trafficTwin`, imported from the frozen traffic harness: repopulation on,
 * the player parked at the far point, the AI on, the crew tables in place)
 * that a staged fight leads to a real laser hit that reaches the abandonment
 * test, `shouldAbandon`.
 *
 * ## The evidence
 *
 * Two pass-through wrappers, neither of which changes an event, an order or
 * a state:
 *
 * - the recording wrapper of `shouldAbandon`: each call's ship, the hit's
 *   aggressor (`HitReaction.aggressor`, filled from the hit record's source),
 *   the hit's `energyRemaining`, the tick, and whether the call returned a
 *   stream (the ship abandons);
 * - the ledger observer of `applyLedger`, the one seam that produces the
 *   laser reactions (`src/sim/combat/ledger.ts`, called once per step by
 *   `resolveShots`): each `HitReaction` the call appended, with the call's
 *   tick.
 *
 * The step's events are not that evidence: a missed shot emits `laserFired`
 * too, and a scrape between the pair emits the same `shipHit` with no laser
 * reaction.
 *
 * `unrecordedHits` judges every step: a laser reaction of the attacker on its
 * victim that left the victim energy, seen before the victim abandoned, must
 * have its wrapper record. One without is an instrumentation fault and fails
 * the case hard. Whether the victim is alive after the step plays no part:
 * the reactions are posted before the step's kills.
 *
 * ## The cases
 *
 * The positive control and the unrecorded-hit check come first and are never
 * skipped. Then one case per fight class and one for the defender, each on
 * its own fresh world, stepped to the first staging boundary of the soak's
 * schedule at which the class has a pair and then for at most
 * `PROOF_WINDOW_TICKS`. The world, the boundary and the pair's ids are
 * recorded in each case.
 *
 * A class whose case cannot pass is `it.skip` for one of two reasons, named
 * in its title: no pair in either world, or the primitive does not hold. As
 * measured on 2026-12-21 (committed content):
 *
 * - trader mother: holds, in Dizaoner and in Lave;
 * - escort: no pair. No escort of either world is fitted with an escape pod
 *   at any fight boundary up to tick 30,000;
 * - pirate: the primitive does not hold. The police ship staged on the pirate
 *   flees at its first reconsideration, in Dizaoner (ships 232 on 207) and in
 *   Lave (127 on 120): moved alone to its victim, it is outnumbered by the
 *   victim's group (`conditionCombatOddsTerrible`,
 *   `src/sim/ai/priority/conditions-combat.ts:150-164`);
 * - police: the primitive does not hold, for the same reason. The pirate
 *   staged on the police ship flees at its first reconsideration, in Dizaoner
 *   (202 on 232, 488 km from the station) and in Lave (116 on 124, 340 km);
 * - defender: no pair. Neither world holds an interceptor-tree ship, the only
 *   aggressor that fights near the station, at any defender boundary up to
 *   tick 36,000, so no defender is queued.
 *
 * The unit cases of plan 32-07 (`tests/sim/world/abandon.test.ts`,
 * `tests/sim/world/abandon.property.test.ts`) and of plan 32-09
 * (`tests/sim/world/self-destruct.test.ts`) carry the rules of the skipped
 * classes.
 */

import { describe, expect, it, vi } from "vitest";

import { launchEndTick } from "../../src/sim/ai/priority/state.js";
import { applyLedger } from "../../src/sim/combat/ledger.js";
import type { HitRecord } from "../../src/sim/combat/ledger.js";
import type { SimEvent } from "../../src/sim/events.js";
import { initFlightState } from "../../src/sim/flight/state.js";
import {
  add,
  identity,
  normalizeVec,
  quatFromUnitVectors,
  rotate,
  scale,
  sub,
  vec,
} from "../../src/sim/math.js";
import { npcStepFactsFor } from "../../src/sim/sim.js";
import { createShipControl } from "../../src/sim/world/control-impl.js";
import type { Entity } from "../../src/sim/world/entity.js";
import { killShip } from "../../src/sim/world/kill.js";
import { stepView } from "../../src/sim/world/view-impl.js";
import type { WorldView } from "../../src/sim/world/view.js";
import {
  commitWorld,
  createWorld,
  spawnEntity,
} from "../../src/sim/world/world.js";
import type { World } from "../../src/sim/world/world.js";
import type { TrafficSeed } from "../acceptance/thresholds-traffic.js";
import { trafficTwin } from "../acceptance/traffic-run.js";
import { treeOf } from "../helpers/ai-world.js";
import type { AiWorldTwin } from "../helpers/ai-world.js";
import { laveFixture } from "../helpers/lave.js";
import {
  FIGHT_CLASSES,
  HOSTILE_STATION_RANGE,
  classOf,
  engageDefender,
  pairFor,
  stageDefender,
  stageFight,
  stationDistance,
} from "./ejection-staging.js";
import type { FightClass, FightPair } from "./ejection-staging.js";

/** One `shouldAbandon` call, as the recording wrapper saw it. */
interface AbandonCall {
  readonly ship: number;
  /** `hit.aggressor`. */
  readonly aggressor: number;
  readonly energyRemaining: number;
  readonly tick: number;
  /** The call returned a stream: the ship abandons. */
  readonly abandoned: boolean;
}

/** One `HitReaction` an `applyLedger` call appended, with the call's tick. */
interface SeenReaction {
  readonly victim: number;
  readonly aggressor: number;
  readonly kind: "laser" | "blast";
  readonly energyRemaining: number;
  readonly lethal: boolean;
  readonly tick: number;
}

const seen = vi.hoisted(() => ({
  calls: [] as AbandonCall[],
  reactions: [] as SeenReaction[],
}));

// The recording wrapper: the real `shouldAbandon`, its arguments unchanged.
vi.mock("../../src/sim/world/abandon.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/sim/world/abandon.js")>();
  return {
    ...actual,
    shouldAbandon: (...args: Parameters<typeof actual.shouldAbandon>) => {
      const [, ship, hit, , , tick] = args;
      const stream = actual.shouldAbandon(...args);
      seen.calls.push({
        ship: ship.id,
        aggressor: hit.aggressor,
        energyRemaining: hit.energyRemaining,
        tick,
        abandoned: stream !== undefined,
      });
      return stream;
    },
  };
});

// The ledger observer: the real `applyLedger`, its arguments unchanged; it
// copies the reactions the call appended to its `reactions` argument.
vi.mock("../../src/sim/combat/ledger.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/sim/combat/ledger.js")>();
  return {
    ...actual,
    applyLedger: (...args: Parameters<typeof actual.applyLedger>) => {
      const player = args[2];
      const reactions = args[8];
      const before = reactions?.length ?? 0;
      const result = actual.applyLedger(...args);
      for (const reaction of reactions?.slice(before) ?? []) {
        seen.reactions.push({
          victim: reaction.victim,
          aggressor: reaction.aggressor,
          kind: reaction.kind,
          energyRemaining: reaction.energyRemaining,
          lethal: reaction.lethal,
          tick: player.tick,
        });
      }
      return result;
    },
  };
});

/**
 * Galaxy 0 system 166, government 2, at epoch 2: the census peak of 134 ships
 * (`tests/measure/repop-soak-rules.ts:23-25`), the soak's first world.
 */
const DIZAONER: TrafficSeed = { systemId: "g0-s166", epoch: 2 };
/** Lave, galaxy 0 system 7, government 3, at epoch 1: the soak's second world. */
const LAVE: TrafficSeed = { systemId: "g0-s7", epoch: 1 };

/** The soak's fight rounds: tick 2,400 and every 3,600 ticks up to 30,000. */
const FIGHT_BOUNDARIES = boundaries(2_400, 3_600, 30_000);
/** The soak's defender stagings: tick 1,200 and every 7,200 up to 36,000. */
const DEFENDER_BOUNDARIES = boundaries(1_200, 7_200, 36_000);
/** N: the ticks a proof steps after its staging, far fewer than a soak run. */
const PROOF_WINDOW_TICKS = 3_600;
/** The steps within which the control's shot must land. */
const CONTROL_STEPS = 12;
/** The control's shooter stands this far astern of its victim, in metres. */
const CONTROL_RANGE = 600;
/** The steps within which a queued defender must leave the dock. */
const RELEASE_STEPS = 1_200;

describe("the staging of the companion ejection run (Phase 32, plan 32-14)", () => {
  it("positive control: should see a known nonlethal laser hit in the ledger observer, in the step's events and in the wrapper", () => {
    // Arrange: the pair of the first fight class that has one at the first
    // fight boundary, the shooter placed to hit with its next laser shot, as
    // `tests/sim/world/ejection-switch.test.ts` stages its pirate. The
    // victim's energy is not touched: 450 against a laser's 15.
    const twin = trafficTwin(DIZAONER);
    const boundary = FIGHT_BOUNDARIES[0] ?? 0;
    advanceTo(twin, boundary);
    const found = firstPair(twin);
    if (found === undefined) throw new Error("no fight class has a pair");
    const { victim, attacker } = found.pair;
    stageNextShot(twin, attacker, victim);

    // Act
    let landed: SeenReaction | undefined;
    let events: SimEvent[] = [];
    let evidence = drain();
    for (let i = 0; i < CONTROL_STEPS && landed === undefined; i += 1) {
      const hulkBefore = victim.hulk;
      events = advance(twin);
      evidence = drain();
      expect(
        unrecordedHits({
          ...evidence,
          attacker: attacker.id,
          victim: victim.id,
          hulkBefore,
        }),
      ).toEqual([]);
      landed = evidence.reactions.find(
        (reaction) =>
          reaction.victim === victim.id &&
          reaction.aggressor === attacker.id &&
          reaction.energyRemaining > 0,
      );
    }

    // Assert
    console.info(
      `STAGING-PROOF positive control: world=${DIZAONER.systemId} boundary=${String(boundary)} class=${found.cls} victim=${String(victim.id)} attacker=${String(attacker.id)} hitTick=${String(landed?.tick)} energyRemaining=${String(landed?.energyRemaining)}`,
    );
    expect({
      boundary,
      cls: found.cls,
      victim: victim.id,
      attacker: attacker.id,
    }).toEqual({
      boundary: 2_400,
      cls: "trader mother",
      victim: 103,
      attacker: 208,
    });
    expect(landed).toMatchObject({ kind: "laser", tick: twin.state.tick });
    expect(
      events.some(
        (event) =>
          event.kind === "shipHit" &&
          event.target === victim.id &&
          event.source === attacker.id,
      ),
    ).toBe(true);
    expect(evidence.calls).toContainEqual({
      ship: victim.id,
      aggressor: attacker.id,
      energyRemaining: landed?.energyRemaining,
      tick: twin.state.tick,
      abandoned: false,
    });
  });

  it("unrecorded-hit check: should report the dropped record of a victim killed in the same step, and nothing after an abandonment", () => {
    // Arrange: two nonlethal laser records and a lethal one of one attacker on
    // one victim in one `applyLedger` call (the real one, through the
    // observer), as `tests/sim/combat/hit-reaction.test.ts` stages them. The
    // victim's 20 energy is above 6 + 6 and below 6 + 6 + 30.
    const world = createWorld(1);
    const attacker = spawnShip(world, 50);
    const victim = spawnShip(world, 20);
    const hulkBefore = victim.hulk;
    const player = initFlightState(laveFixture().layout);
    player.tick = 77;
    const events: SimEvent[] = [];
    drain();

    // Act
    const lethal = applyLedger(
      world,
      true,
      player,
      undefined,
      [
        laserRecord(victim, attacker, 6),
        laserRecord(victim, attacker, 6),
        laserRecord(victim, attacker, 30),
      ],
      events,
      undefined,
      undefined,
      [],
    );
    const { reactions } = drain();
    // The step's kill and commit, as `resolveShots` and the world step make
    // them: the victim is gone before the variants are judged.
    for (const hit of lethal) killShip(world, hit.victim, hit.killer, events);
    commitWorld(world);
    const recorded = (energyRemaining: number, abandoned: boolean) => ({
      ship: victim.id,
      aggressor: attacker.id,
      energyRemaining,
      tick: player.tick,
      abandoned,
    });
    const judge = (calls: readonly AbandonCall[]): SeenReaction[] =>
      unrecordedHits({
        reactions,
        calls,
        attacker: attacker.id,
        victim: victim.id,
        hulkBefore,
      });

    // Assert
    expect(
      reactions.map(({ energyRemaining, lethal: last }) => [
        energyRemaining > 0,
        last,
      ]),
    ).toEqual([
      [true, false],
      [true, false],
      [false, true],
    ]);
    expect(
      reactions.slice(0, 2).map(({ energyRemaining }) => energyRemaining),
    ).toEqual([14, 8]);
    expect(world.store.get(victim.id)).toBeUndefined();
    expect(world.store.live.some((entity) => entity.id === victim.id)).toBe(
      false,
    );
    expect(hulkBefore).toBe(false);
    expect(judge([recorded(14, false), recorded(8, false)])).toEqual([]);
    expect(judge([recorded(8, false)])).toEqual([
      expect.objectContaining({ energyRemaining: 14, tick: player.tick }),
    ]);
    expect(judge([recorded(14, true)])).toEqual([]);
  });

  it("trader mother: should keep the staged pirate on its victim at every reconsideration until its hit reaches shouldAbandon", () => {
    const proof = proveFight({
      seed: DIZAONER,
      cls: "trader mother",
      boundary: 2_400,
      victim: 103,
      attacker: 208,
    });

    expect(proof.hitTick).toBeLessThanOrEqual(2_400 + PROOF_WINDOW_TICKS);
  });

  it.skip("escort: no pair in either world (no escort is fitted with an escape pod at any fight boundary up to tick 30,000)", () => {
    const proof = proveFight({
      seed: DIZAONER,
      cls: "escort",
      boundary: 2_400,
      victim: 0,
      attacker: 0,
    });

    expect(proof.hitTick).toBeLessThanOrEqual(2_400 + PROOF_WINDOW_TICKS);
  });

  it.skip("pirate: the primitive does not hold (the police ship staged on the pirate flees at its first reconsideration, outnumbered, in Dizaoner and in Lave)", () => {
    const proof = proveFight({
      seed: DIZAONER,
      cls: "pirate",
      boundary: 2_400,
      victim: 207,
      attacker: 232,
    });

    expect(proof.hitTick).toBeLessThanOrEqual(2_400 + PROOF_WINDOW_TICKS);
  });

  it.skip("police: the primitive does not hold (the pirate staged on the police ship flees at its first reconsideration, outnumbered, in Dizaoner and in Lave)", () => {
    const proof = proveFight({
      seed: DIZAONER,
      cls: "police",
      boundary: 2_400,
      victim: 232,
      attacker: 202,
    });

    expect(proof.hitTick).toBeLessThanOrEqual(2_400 + PROOF_WINDOW_TICKS);
  });

  it.skip("defender: no pair in either world (no interceptor-tree ship to be its aggressor at any defender boundary up to tick 36,000)", () => {
    const proof = proveDefender(LAVE);

    expect(proof.hitTick).toBeLessThanOrEqual(
      proof.engagedTick + PROOF_WINDOW_TICKS,
    );
  });
});

// Helpers

/** `first`, `first + every`, ... up to `last`. */
function boundaries(first: number, every: number, last: number): number[] {
  const ticks: number[] = [];
  for (let tick = first; tick <= last; tick += every) ticks.push(tick);
  return ticks;
}

/** The observer's and the wrapper's buffers, emptied. */
function drain(): { reactions: SeenReaction[]; calls: AbandonCall[] } {
  return {
    reactions: seen.reactions.splice(0),
    calls: seen.calls.splice(0),
  };
}

/** What `unrecordedHits` judges of one step. */
interface StepEvidence {
  /** The laser reactions the observer saw in the step, in ledger order. */
  readonly reactions: readonly SeenReaction[];
  /** The wrapper's records of the step. */
  readonly calls: readonly AbandonCall[];
  readonly attacker: number;
  readonly victim: number;
  /** The victim was a hulk before the step. */
  readonly hulkBefore: boolean;
}

/**
 * The laser reactions of the attacker on the victim that should have reached
 * `shouldAbandon` and have no wrapper record: each one the observer saw with
 * a positive `energyRemaining` (a lethal reaction returns before
 * `shouldAbandon`) while the victim had not abandoned (it was no hulk before
 * the step, and no earlier reaction of the step on it has a record whose call
 * returned a stream). A record matches by victim, aggressor,
 * `energyRemaining` and tick: successive nonlethal hits on one victim in one
 * call have strictly falling `energyRemaining`.
 */
function unrecordedHits(step: StepEvidence): SeenReaction[] {
  const missing: SeenReaction[] = [];
  let abandoned = step.hulkBefore;
  for (const reaction of step.reactions) {
    if (reaction.victim !== step.victim) continue;
    if (abandoned) break;
    const call = step.calls.find(
      (record) =>
        record.ship === reaction.victim &&
        record.aggressor === reaction.aggressor &&
        record.energyRemaining === reaction.energyRemaining &&
        record.tick === reaction.tick,
    );
    if (
      call === undefined &&
      reaction.aggressor === step.attacker &&
      reaction.energyRemaining > 0
    ) {
      missing.push(reaction);
    }
    if (call?.abandoned === true) abandoned = true;
  }
  return missing;
}

/** The twin's world view as the step builds it. */
function viewOf(twin: AiWorldTwin): WorldView {
  const facts = npcStepFactsFor(twin.options, twin.combat);
  return stepView(twin.world, twin.state, twin.layout, facts?.playerLaw, facts);
}

/**
 * One step, with the check `runOnce` of the frozen traffic harness makes: the
 * world keeps advancing and the player stays in flight.
 */
function advance(twin: AiWorldTwin): SimEvent[] {
  const before = twin.state.tick;
  const events = twin.step();
  expect(twin.state.tick).toBe(before + 1);
  expect(twin.state.mode).toBe("inFlight");
  return events;
}

/** Step `twin` to the boundary at tick `tick`. */
function advanceTo(twin: AiWorldTwin, tick: number): void {
  while (twin.state.tick < tick) advance(twin);
}

/** The pair of the first fight class, in class order, that has one now. */
function firstPair(
  twin: AiWorldTwin,
): { cls: FightClass; pair: FightPair } | undefined {
  const view = viewOf(twin);
  const kinds = twin.options.aiSystem?.shipKinds;
  for (const cls of FIGHT_CLASSES) {
    const answer = pairFor(twin.world, view, kinds, cls);
    if ("victim" in answer) return { cls, pair: answer };
  }
  return undefined;
}

/**
 * The control's staging: the shooter `CONTROL_RANGE` astern of its victim,
 * nose on it, attacking it through its own control, with a think due on the
 * next tick, so its next laser shot is a hit.
 */
function stageNextShot(
  twin: AiWorldTwin,
  attacker: Entity,
  victim: Entity,
): void {
  // Local -Z is forward, so +Z of the victim is astern of it.
  const astern = rotate(victim.orientation, vec(0, 0, 1));
  attacker.position = add(victim.position, scale(astern, CONTROL_RANGE));
  attacker.orientation = quatFromUnitVectors(
    vec(0, 0, -1),
    normalizeVec(sub(victim.position, attacker.position)),
  );
  const { tick } = twin.state;
  const control = createShipControl(
    twin.world,
    attacker.id,
    tick,
    viewOf(twin),
  );
  control.setTarget(attacker.id, victim.id);
  control.perform(attacker.id, "ATTACK_TARGET");
  control.scheduleWake(attacker.id, 1);
}

/**
 * Whether `ship`'s AI thinks in the step after tick `tick`: its wake is due
 * or its think is, as the world step's think pass tests them
 * (`src/sim/world/step.ts:334-343`). Read before the step.
 */
function thinksNext(ship: Entity, tick: number): boolean {
  const { ai } = ship;
  if (ai === null || ship.dead) return false;
  const next = tick + 1;
  return (ai.wakeTick > 0 && next >= ai.wakeTick) || next >= ai.nextThinkTick;
}

/** A recorded fight proof: the world, the boundary and the pair's ids. */
interface FightProof {
  readonly seed: TrafficSeed;
  readonly cls: FightClass;
  readonly boundary: number;
  readonly victim: number;
  readonly attacker: number;
}

/**
 * What `attacker` holds after a reconsideration: it must hold `holds` as a
 * hostile target and must not flee. The message names the attacker's tree and
 * both ships' distances from the main station against the range within which
 * a pirate without `fightsNearHostileStations` breaks off.
 */
function expectHolds(twin: AiWorldTwin, attacker: Entity, holds: Entity): void {
  const view = viewOf(twin);
  const where =
    `tick ${String(twin.state.tick)}: the ${String(treeOf(attacker))} ship ` +
    `${String(attacker.id)} (${attacker.nav.behaviour}) is ` +
    `${String(Math.round(stationDistance(twin.world, view, attacker)))} m and ` +
    `ship ${String(holds.id)} ` +
    `${String(Math.round(stationDistance(twin.world, view, holds)))} m from ` +
    `the main station (hostile-station range ${String(HOSTILE_STATION_RANGE)} m)`;
  expect(attacker.nav.targetId, where).toBe(holds.id);
  expect(view.hasHostileTarget(attacker.id), where).toBe(true);
  expect(view.isFleeing(attacker.id), where).toBe(false);
}

/**
 * The proof of a fight class: on a fresh world, at the first fight boundary
 * at which the class has a pair, `stageFight`; then, within
 * `PROOF_WINDOW_TICKS`, the attacker holds its victim, unfleeing, after each
 * of its reconsiderations, and a `shouldAbandon` call records the victim with
 * the attacker as `hit.aggressor`.
 */
function proveFight(expected: FightProof): { hitTick: number } {
  const twin = trafficTwin(expected.seed);
  const kinds = twin.options.aiSystem?.shipKinds;
  let pair: FightPair | undefined;
  let reason = "";
  for (const boundary of FIGHT_BOUNDARIES) {
    advanceTo(twin, boundary);
    const answer = pairFor(twin.world, viewOf(twin), kinds, expected.cls);
    if ("victim" in answer) {
      pair = answer;
      break;
    }
    reason = answer.reason;
  }
  if (pair === undefined) {
    throw new Error(`${expected.cls}: no pair up to tick 30,000 (${reason})`);
  }
  const { victim, attacker } = pair;
  expect({
    boundary: twin.state.tick,
    victim: victim.id,
    attacker: attacker.id,
  }).toEqual({
    boundary: expected.boundary,
    victim: expected.victim,
    attacker: expected.attacker,
  });
  expect(classOf(twin.world, victim)).toBe(expected.cls);
  stageFight(twin.world, viewOf(twin), attacker, victim, twin.state.tick);
  drain();

  let reconsiderations = 0;
  for (let i = 0; i < PROOF_WINDOW_TICKS; i += 1) {
    const hulkBefore = victim.hulk;
    const thinks = thinksNext(attacker, twin.state.tick);
    advance(twin);
    const evidence = drain();
    expect(
      unrecordedHits({
        ...evidence,
        attacker: attacker.id,
        victim: victim.id,
        hulkBefore,
      }),
    ).toEqual([]);
    if (thinks) {
      reconsiderations += 1;
      expectHolds(twin, attacker, victim);
    }
    const hit = evidence.calls.find(
      (call) => call.ship === victim.id && call.aggressor === attacker.id,
    );
    if (hit !== undefined) {
      console.info(
        `STAGING-PROOF ${expected.cls}: world=${expected.seed.systemId} boundary=${String(expected.boundary)} victim=${String(victim.id)} attacker=${String(attacker.id)} (${String(treeOf(attacker))}) reconsiderations=${String(reconsiderations)} hitTick=${String(hit.tick)}`,
      );
      expect(reconsiderations).toBeGreaterThan(0);
      return { hitTick: hit.tick };
    }
  }
  throw new Error(
    `${expected.cls}: no hit of ship ${String(attacker.id)} on ship ${String(victim.id)} reached shouldAbandon within ${String(PROOF_WINDOW_TICKS)} ticks`,
  );
}

/** The live ships of the defender class, by id. */
function defenders(twin: AiWorldTwin): Entity[] {
  return twin.world.store.live.filter(
    (entity) => !entity.dead && classOf(twin.world, entity) === "defender",
  );
}

/**
 * The proof of the defender: at the first defender boundary at which
 * `stageDefender` finds an aggressor P, the station queues a defender; the
 * released defender D is engaged with `engageDefender` at the first boundary
 * at which its launch has ended; after their next reconsiderations D holds P
 * and P holds D, unfleeing; and within `PROOF_WINDOW_TICKS` a `shouldAbandon`
 * call records D with P as `hit.aggressor`.
 */
function proveDefender(seed: TrafficSeed): {
  hitTick: number;
  engagedTick: number;
} {
  const twin = trafficTwin(seed);
  const facts = twin.options.stationLaunch;
  if (facts === undefined) throw new Error("the twin has no launch facts");
  let queuedFor: Entity | undefined;
  let before = new Set<number>();
  for (const boundary of DEFENDER_BOUNDARIES) {
    advanceTo(twin, boundary);
    before = new Set(defenders(twin).map(({ id }) => id));
    const staging = stageDefender(
      twin.world,
      viewOf(twin),
      facts,
      twin.state.tick,
    );
    if ("answer" in staging) {
      expect(staging.answer).toBe("queued");
      queuedFor = staging.aggressor;
      break;
    }
  }
  if (queuedFor === undefined) {
    throw new Error("defender: no aggressor up to tick 36,000");
  }

  // The release, then the launch end.
  let defender: Entity | undefined;
  for (let i = 0; i < RELEASE_STEPS && defender === undefined; i += 1) {
    advance(twin);
    defender = defenders(twin).find(({ id }) => !before.has(id));
  }
  if (defender === undefined) throw new Error("the defender was not released");
  for (let i = 0; i < RELEASE_STEPS; i += 1) {
    if (defender.ai !== null && launchEndTick(defender.ai) === 0) break;
    advance(twin);
  }
  const engagement = engageDefender(
    twin.world,
    viewOf(twin),
    defender,
    queuedFor,
    twin.state.tick,
  );
  if (!("aggressor" in engagement)) throw new Error(engagement.skipped);
  const { aggressor } = engagement;
  const engagedTick = twin.state.tick;
  drain();

  const thought = { defender: 0, aggressor: 0 };
  for (let i = 0; i < PROOF_WINDOW_TICKS; i += 1) {
    const hulkBefore = defender.hulk;
    const defenderThinks = thinksNext(defender, twin.state.tick);
    const aggressorThinks = thinksNext(aggressor, twin.state.tick);
    advance(twin);
    const evidence = drain();
    expect(
      unrecordedHits({
        ...evidence,
        attacker: aggressor.id,
        victim: defender.id,
        hulkBefore,
      }),
    ).toEqual([]);
    if (defenderThinks) {
      thought.defender += 1;
      expectHolds(twin, defender, aggressor);
    }
    if (aggressorThinks) {
      thought.aggressor += 1;
      expectHolds(twin, aggressor, defender);
    }
    const hit = evidence.calls.find(
      (call) => call.ship === defender?.id && call.aggressor === aggressor.id,
    );
    if (hit !== undefined) {
      console.info(
        `STAGING-PROOF defender: world=${seed.systemId} engaged=${String(engagedTick)} defender=${String(defender.id)} aggressor=${String(aggressor.id)} hitTick=${String(hit.tick)}`,
      );
      expect(thought.defender).toBeGreaterThan(0);
      expect(thought.aggressor).toBeGreaterThan(0);
      return { hitTick: hit.tick, engagedTick };
    }
  }
  throw new Error(
    `defender: no hit of ship ${String(aggressor.id)} on the defender reached shouldAbandon within ${String(PROOF_WINDOW_TICKS)} ticks`,
  );
}

/** A ship of the unrecorded-hit check's bare world, with `energy`. */
function spawnShip(world: World, energy: number): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "adder",
      scanClass: "CLASS_NEUTRAL",
      position: vec(1e7, 0, -2000),
      orientation: identity(),
      radius: 30,
      maxEnergy: energy,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/** A laser record of `source` on `target` for `amount`. */
function laserRecord(
  target: Entity,
  source: Entity,
  amount: number,
): HitRecord {
  return {
    kind: "laser",
    target: target.id,
    source: source.id,
    amount,
    sourcePosition: vec(1e7, 0, -2000),
  };
}

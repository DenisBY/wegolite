// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The switch-on of the NPC abandonment (Phase 32, plan 32-14, AI-10): the
 * session's step options carry `combat.ejection` once the AI content has the
 * crew tables, and only then does an NPC losing a fight abandon ship
 * (`shouldAbandon`, Oolite's `ShipEntity.m:14131-14168`).
 *
 * The fight is staged, not waited for: a pod-fitted trader of the populated
 * Lave twin is held just above the abandonment threshold and a pirate is put
 * astern of it, nose on, already attacking, so its next laser shot is a hit
 * that leaves the trader below the threshold. The one thing searched is the
 * 1-in-4 abandon roll, which is keyed by the ship, the tick and the hit's
 * ordinal: the staging tick was stepped from 2 to 17 and the hits of ticks 8,
 * 13, 15 and 18 passed the roll (2026-12-21, committed content). The cases
 * below use tick 8, and tick 5 for a roll that fails.
 *
 * The steps after the launch are judged by the frozen traffic harness's own
 * `TrafficObserver` (imported, never copied).
 */

import { describe, expect, it } from "vitest";

import { crewContentOf } from "../../../src/app/session/crew-content.js";
import { buildStepOptions } from "../../../src/app/session/step-options.js";
import type { AiStepContent } from "../../../src/app/session/step-options.js";
import {
  PIRATE_TREE_IDS,
  SHUTTLE_TREE_ID,
  TRADER_TREE_IDS,
} from "../../../src/sim/ai/priority/trees.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import {
  add,
  normalizeVec,
  quatFromUnitVectors,
  rotate,
  scale,
  sub,
  vec,
} from "../../../src/sim/math.js";
import { newProfile } from "../../../src/sim/player/profile.js";
import { npcStepFactsFor, stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import { isEscapeCapsule } from "../../../src/sim/world/capsule.js";
import { createShipControl } from "../../../src/sim/world/control-impl.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { npcHasEscapePod } from "../../../src/sim/world/pod-fit.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import { stepView } from "../../../src/sim/world/view-impl.js";
import {
  TrafficObserver,
  occupiedRoom,
  sampleTrafficStep,
} from "../../acceptance/traffic-run.js";
import {
  aiStepContent,
  aiWorldTwin,
  galaxy0,
  treeOf,
} from "../../helpers/ai-world.js";
import type { AiWorldTwin } from "../../helpers/ai-world.js";
import { committedComms } from "../../helpers/crew-content.js";
import { laveDockGeometry } from "../../helpers/dock-pose.js";
import { fullHullTable } from "../../helpers/hull-table.js";

/** The tick whose hit passes the trader's abandon roll (see the header). */
const ABANDON_TICK = 8;
/** A tick whose hit fails the trader's abandon roll. */
const NO_ABANDON_TICK = 5;
/** The staged shot lands this many steps after the staging. */
const STEPS_TO_HIT = 3;
/** The pirate's distance astern of the trader, in metres. */
const ATTACK_RANGE = 600;
/** Oolite's abandonment threshold as a share of the full energy (`:14134`). */
const ABANDON_ENERGY_SHARE = 0.125;
/** The steps the traffic rules judge after the launch. */
const JUDGED_STEPS = 600;

describe("the NPC abandonment through the session's step options (Phase 32, AI-10)", () => {
  it("should give the twin the crew tables the app builds from the comms and the galaxy", () => {
    // Arrange
    const twin = aiWorldTwin();

    // Act
    const crew = twin.options.combat?.ejection?.crew;

    // Assert
    expect(crew).toBeDefined();
    expect(crew).toEqual(crewContentOf(committedComms(), galaxy0()));
  });

  it("should launch one escape capsule and leave the trader a hulk when the hit's roll passes", () => {
    // Arrange
    const twin = aiWorldTwin();
    const { victim } = stageFightForHitAt(twin, ABANDON_TICK);

    // Act
    const events = stepToHit((): SimEvent[] => twin.step());

    // Assert
    expect(twin.state.tick).toBe(ABANDON_TICK);
    expect(hitsOn(victim, events)).toHaveLength(1);
    expect(capsulesOf(twin)).toHaveLength(1);
    expect(victim.hulk).toBe(true);
    expect(victim.dead).toBe(false);
  });

  it("should fly the launched capsule with the shuttle AI", () => {
    // Arrange
    const twin = aiWorldTwin();
    stageFightForHitAt(twin, ABANDON_TICK);

    // Act
    stepToHit((): SimEvent[] => twin.step());

    // Assert
    expect(capsulesOf(twin).map((capsule) => treeOf(capsule))).toEqual([
      SHUTTLE_TREE_ID,
    ]);
  });

  it("should launch nothing when the hit's roll fails", () => {
    // Arrange
    const twin = aiWorldTwin();
    const { victim } = stageFightForHitAt(twin, NO_ABANDON_TICK);

    // Act
    const events = stepToHit((): SimEvent[] => twin.step());

    // Assert
    expect(hitsOn(victim, events)).toHaveLength(1);
    expect(capsulesOf(twin)).toHaveLength(0);
    expect(victim.hulk).toBe(false);
  });

  it("should build the twin's own options from the AI content with the crew tables", () => {
    // Arrange
    const twin = aiWorldTwin();

    // Act
    const options = sessionOptions(twin, aiStepContent(twin.content));

    // Assert
    expect(withoutNeighbourhood(options)).toEqual(
      withoutNeighbourhood(twin.options),
    );
  });

  it("should launch nothing without the crew tables in the AI content", () => {
    // Arrange
    const twin = aiWorldTwin();
    const { crew, ...withoutCrew } = aiStepContent(twin.content);
    const options = sessionOptions(twin, withoutCrew);
    const { victim } = stageFightForHitAt(twin, ABANDON_TICK);

    // Act
    const events = stepToHit((): SimEvent[] => stepWith(twin, options));

    // Assert
    expect(crew).toBeDefined();
    expect(options.combat).not.toHaveProperty("ejection");
    expect(hitsOn(victim, events)).toHaveLength(1);
    expect(capsulesOf(twin)).toHaveLength(0);
    expect(victim.hulk).toBe(false);
  });

  it("should keep the traffic rules R1, R3 and R4 for 600 steps after the launch", () => {
    // Arrange
    const twin = aiWorldTwin();
    stageFightForHitAt(twin, ABANDON_TICK);
    stepToHit((): SimEvent[] => twin.step());
    const launched = capsulesOf(twin);
    const observer = new TrafficObserver();
    observer.start(sampleTrafficStep(twin, [], occupiedRoom(twin.world)));

    // Act
    for (let step = 0; step < JUDGED_STEPS; step += 1) {
      const occupiedBefore = occupiedRoom(twin.world);
      const events = twin.step();
      observer.observe(sampleTrafficStep(twin, events, occupiedBefore));
    }

    // Assert
    const { violations } = observer.report(
      "lave after a staged abandonment",
      hashWorld(twin.state, twin.world, twin.combat),
      0,
    );
    expect(launched).toHaveLength(1);
    expect(violations.R1).toEqual({ count: 0, first: [] });
    expect(violations.R3).toEqual({ count: 0, first: [] });
    expect(violations.R4).toEqual({ count: 0, first: [] });
  });
});

// Helpers

/** The trader that is hit and the pirate that hits it. */
interface Fight {
  readonly victim: Entity;
  readonly attacker: Entity;
}

/** True when `ship` flies one of the priority trees `ids`. */
function fliesOneOf(ship: Entity, ids: readonly string[]): boolean {
  const tree = treeOf(ship);
  return typeof tree === "string" && ids.includes(tree);
}

/**
 * Step `twin` to `STEPS_TO_HIT` ticks before `hitTick`, then stage the fight:
 * the first pod-fitted trader gets its energy set one unit above the
 * abandonment threshold, and the first pirate is put `ATTACK_RANGE` astern of
 * it, nose on it, attacking it, with a think due on the next tick.
 */
function stageFightForHitAt(twin: AiWorldTwin, hitTick: number): Fight {
  while (twin.state.tick < hitTick - STEPS_TO_HIT) twin.step();
  const { world } = twin;
  const shipKinds = twin.options.aiSystem?.shipKinds;
  const ships = world.store.live.filter(
    (entity) => entity.kind === "ship" && !entity.dead,
  );
  const victim = ships.find(
    (ship) =>
      fliesOneOf(ship, TRADER_TREE_IDS) &&
      npcHasEscapePod(world, ship, shipKinds),
  );
  const attacker = ships.find((ship) => fliesOneOf(ship, PIRATE_TREE_IDS));
  if (victim === undefined || attacker === undefined) {
    throw new Error("the twin has no pod-fitted trader or no pirate");
  }

  // Local -Z is forward, so +Z of the trader is astern of it.
  const astern = rotate(victim.orientation, vec(0, 0, 1));
  attacker.position = add(victim.position, scale(astern, ATTACK_RANGE));
  attacker.orientation = quatFromUnitVectors(
    vec(0, 0, -1),
    normalizeVec(sub(victim.position, attacker.position)),
  );
  const facts = npcStepFactsFor(twin.options, twin.combat);
  const view = stepView(
    world,
    twin.state,
    twin.layout,
    facts?.playerLaw,
    facts,
  );
  const control = createShipControl(world, attacker.id, twin.state.tick, view);
  control.setTarget(attacker.id, victim.id);
  control.perform(attacker.id, "ATTACK_TARGET");
  control.scheduleWake(attacker.id, 1);

  victim.energy = victim.maxEnergy * ABANDON_ENERGY_SHARE + 1;
  return { victim, attacker };
}

/** Take the `STEPS_TO_HIT` steps of a staged fight; the last step's events. */
function stepToHit(step: () => SimEvent[]): SimEvent[] {
  let events: SimEvent[] = [];
  for (let taken = 0; taken < STEPS_TO_HIT; taken += 1) events = step();
  return events;
}

/** One step of `twin`'s session with `options` in place of its own. */
function stepWith(twin: AiWorldTwin, options: StepOptions): SimEvent[] {
  return stepSim(
    twin.state,
    twin.world,
    twin.layout,
    twin.config,
    ZERO_INTENT,
    [],
    DT,
    options,
    twin.combat,
  );
}

/**
 * The step options of the Lave twin's session with `ai` as its AI content:
 * `buildStepOptions` over the inputs `aiWorldTwin` passes.
 */
function sessionOptions(twin: AiWorldTwin, ai: AiStepContent): StepOptions {
  const profile = newProfile();
  const { content, layout } = twin;
  if (content.ai === undefined) throw new Error("the twin has no AI tables");
  return buildStepOptions({
    fuel: profile.fuel,
    system: twin.system,
    target: undefined,
    stationMass: layout.stationMass,
    equipment: new Set(profile.equipment),
    dock: laveDockGeometry(),
    shipMasses: content.masses,
    laserMounts: profile.laserMounts,
    hulls: fullHullTable(),
    npcWeapons: content.weapons,
    npcFlight: content.flight,
    ...(content.debris === undefined ? {} : { debris: content.debris }),
    ai,
    population: {
      records: content.populationRecords,
      autoAi: content.ai.autoAiMap,
      lanes: layout,
    },
    repop: false,
  });
}

/**
 * `options` without the AI facts' neighbourhood: two closures made by every
 * build, which no two builds share.
 */
function withoutNeighbourhood(options: StepOptions): unknown {
  const { aiSystem } = options;
  return {
    ...options,
    aiSystem:
      aiSystem === undefined
        ? undefined
        : { ...aiSystem, neighbourhood: undefined },
  };
}

/** The hits `events` report on `victim`. */
function hitsOn(victim: Entity, events: readonly SimEvent[]): SimEvent[] {
  return events.filter(
    (event) => event.kind === "shipHit" && event.target === victim.id,
  );
}

/** The live escape capsules of `twin`'s world. */
function capsulesOf(twin: AiWorldTwin): Entity[] {
  return twin.world.store.live.filter(
    (entity) => !entity.dead && isEscapeCapsule(entity),
  );
}

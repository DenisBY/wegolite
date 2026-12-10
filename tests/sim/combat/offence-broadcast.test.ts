// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * An offence in front of the police (LAW-01, plan 25-11): a laser hit on a clean
 * ship is told to the police in range inside the hit, as Oolite's
 * `broadcastHitByLaserFrom:` does (`ShipEntity.m:12261-12304`, called at
 * `:11478`, before the energy test), and a police ship that sees the attacker
 * marks it with 7 (`oolite-priorityai.js:5123-5176`).
 *
 * The world is the Node twin of a Lave session (`tests/helpers/ai-world.ts`)
 * without its populated ships. The police ships fly the real police tree. The
 * first cases run whole ticks through `stepSim`; the rules after them put
 * the ships by hand and resolve chosen laser records with `resolveShots`, as
 * the tick does after its world step. Expected outcomes are Oolite's rules.
 */

import { describe, expect, it } from "vitest";

import { createTestPilotAi } from "../../../src/sim/ai/pilots/test-pilot.js";
import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import {
  clearCache,
  defenseTargets,
} from "../../../src/sim/ai/priority/state.js";
import { AI_REGISTRY } from "../../../src/sim/ai/registry.js";
import { TICKS_PER_SECOND } from "../../../src/sim/ai/time.js";
import type { AiComponent, AiModule } from "../../../src/sim/ai/types.js";
import type { HitRecord } from "../../../src/sim/combat/ledger.js";
import { resolveShots } from "../../../src/sim/combat/step.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { add, identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { npcStepFactsFor } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import {
  MAIN_STATION_ID,
  PLAYER_ID,
  WITCHPOINT_BUOY_ID,
} from "../../../src/sim/world/ids.js";
import type {
  EntityId,
  EntityKind,
  ScanClass,
} from "../../../src/sim/world/ids.js";
import { isScanClass } from "../../../src/sim/world/populate.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import { killEntity, spawnEntity } from "../../../src/sim/world/world.js";
import { aiWorldTwin } from "../../helpers/ai-world.js";
import type { AiWorldTwin } from "../../helpers/ai-world.js";

/**
 * Two simulated seconds: a police ship spawned now has thought once, chosen its
 * handlers and can hear an offence.
 */
const SETTLE_TICKS = 2 * TICKS_PER_SECOND;

/** Empty space on the lane from the witchpoint, far from every body and buoy. */
const HERE = vec(0, 0, -150_000);

/** Where a hand-placed fight happens: 5 km ahead of the resting player. */
const SCENE = add(HERE, vec(0, 0, -5_000));

/** `markAsOffender:` with "seen by police" (`oolite-priorityai.js:5172`). */
const SEEN = 7;

describe("the player's shot at a clean ship in stepSim", () => {
  it("should make the player an offender in the tick of the hit, and a target of the police ship that saw it", () => {
    // Arrange
    const twin = emptyTwin();
    const trader = addTrader(twin);
    const police = addPolice(twin, vec(0, 20_000, 0));
    settle(twin);

    // Act
    const events = twin.step({ ...ZERO_INTENT, fire: true });

    // Assert
    expect(events).toContainEqual(
      expect.objectContaining({ kind: "shipHit", target: trader.id }),
    );
    expect(twin.combat.standing.legalStatus).toBe(SEEN);
    expect(
      events.filter(({ kind }) => kind === "legalStatusChanged"),
    ).toStrictEqual([
      { kind: "legalStatusChanged", from: "clean", to: "offender" },
    ]);
    expect(defenceTargetsOf(police)).toStrictEqual([PLAYER_ID]);
  });

  it("should count a volley that kills the ship", () => {
    const twin = emptyTwin();
    const trader = addTrader(twin, { energy: 1 });
    addPolice(twin, vec(0, 20_000, 0));
    settle(twin);

    const events = twin.step({ ...ZERO_INTENT, fire: true });

    expect(events).toContainEqual(
      expect.objectContaining({ kind: "shipDestroyed", id: trader.id }),
    );
    expect(twin.combat.standing.legalStatus).toBe(SEEN);
  });

  it.each([
    { name: "with the police out of range", police: 40_000, bounty: 0 },
    { name: "on a ship with a bounty of 1", police: 20_000, bounty: 1 },
  ])("should be no offence $name", ({ police, bounty }) => {
    const twin = emptyTwin();
    const trader = addTrader(twin, { bounty });
    addPolice(twin, vec(0, police, 0));
    settle(twin);

    const events = twin.step({ ...ZERO_INTENT, fire: true });

    expect(events).toContainEqual(
      expect.objectContaining({ kind: "shipHit", target: trader.id }),
    );
    expect(twin.combat.standing.legalStatus).toBe(0);
  });

  it("should add a distress call's 8 and a police kill's 64 to the seen shot's 7", () => {
    // Arrange: an inert trader, a trader that calls for help, and a police
    // ship without an AI, each brought in front of the laser in turn.
    const twin = emptyTwin();
    const seen = addTrader(twin);
    const caller = addShip(twin, "cobra3-trader", {
      offset: vec(3_000, 0, -1_500),
      role: "trader",
      ai: createPriorityAi("trader", twin.state.tick),
    });
    const victim = addShip(twin, "viper", {
      offset: vec(-3_000, 0, -1_500),
      role: "police",
      energy: 1,
    });
    const police = addPolice(twin, vec(0, 5_000, 0));
    settle(twin);
    const inFront = add(HERE, vec(0, 0, -1_500));
    placeOfficer(police, add(HERE, vec(0, 5_000, -1_500)));
    seen.position = inFront;
    const statuses: number[] = [];

    // Act: the seen shot; the caller hit, whose distress call the police
    // ship hears; the police ship killed. The laser recharges in between.
    twin.step({ ...ZERO_INTENT, fire: true });
    statuses.push(twin.combat.standing.legalStatus);
    recharge(twin);
    killEntity(twin.world, seen.id);
    caller.position = inFront;
    twin.step({ ...ZERO_INTENT, fire: true });
    recharge(twin);
    statuses.push(twin.combat.standing.legalStatus);
    killEntity(twin.world, caller.id);
    victim.position = inFront;
    const events = twin.step({ ...ZERO_INTENT, fire: true });
    statuses.push(twin.combat.standing.legalStatus);

    // Assert
    expect(events).toContainEqual(
      expect.objectContaining({ kind: "shipDestroyed", id: victim.id }),
    );
    expect(statuses).toStrictEqual([SEEN, SEEN | 8, SEEN | 8 | 64]);
  });

  it("should put the police ship's offence line on the radio in the hit tick two seconds into a world (G-25-2)", () => {
    // Arrange: a world's first seconds. Oolite holds no fresh AI's message
    // there: its `lastCommSent` and `lastCommHeard` start at 0
    // (`oolite-priorityai.js:58-59`) against `clock.adjustedSeconds`, far
    // past the 60 s priority 4 window (`:358-371`) in play.
    const twin = emptyTwin();
    addTrader(twin);
    const police = addPolice(twin, vec(0, 20_000, 0));
    settle(twin);
    expect(twin.state.tick).toBeLessThan(60 * TICKS_PER_SECOND);

    // Act
    const events = twin.step({ ...ZERO_INTENT, fire: true });

    // Assert: the player is within 25.6 km of the police ship, so its
    // `oolite_offenceDetected` line (`oolite-priorityai.js:5166`) reaches the
    // radio (`ShipEntity.m:12388-12397`).
    expect(commsLines(events)).toContainEqual({
      from: police.id,
      key: "oolite-comms-offenceDetected",
    });
  });

  it("should leave the player at 15 with the offence and distress lines on the radio after a burst at a trader that calls for help (UAT test 2, G-25-2)", () => {
    // Arrange: the UAT scene. A clean trader with the trader AI (it sends
    // distress calls, `oolite-traderAI.js:34`) in front, a police ship in
    // scanner range of both, a world's first seconds.
    const twin = emptyTwin();
    const inFront = add(HERE, vec(0, 0, -1_500));
    const caller = addShip(twin, "cobra3-trader", {
      offset: vec(0, 0, -1_500),
      role: "trader",
      ai: createPriorityAi("trader", twin.state.tick),
    });
    const police = addPolice(twin, vec(0, 20_000, 0));
    settle(twin);
    caller.position = inFront;

    // Act: one shot. The police ship sees it (`| 7`,
    // `oolite-priorityai.js:5123-5175`); the trader's distress call, made in
    // its `shipBeingAttacked` response in the same tick
    // (`:674-686`, `ShipEntityAI.m:683-735`), reaches the police ship, which
    // adds 8 (`:5038-5059`).
    const events = twin.step({ ...ZERO_INTENT, fire: true });

    // Assert: 7 | 8 (25-RESEARCH.md:425), and both lines in the hit tick: the
    // police ship's `oolite_offenceDetected` (`:5166`) and the trader's
    // `oolite_makeDistressCall` (`:684`). The hit tick, because Oolite runs
    // both handlers inside the hit's own update (the debug session measured
    // both status writes in that tick).
    expect(twin.combat.standing.legalStatus).toBe(SEEN | 8);
    const lines = commsLines(events);
    expect(lines).toContainEqual({
      from: police.id,
      key: "oolite-comms-offenceDetected",
    });
    expect(lines).toContainEqual({
      from: caller.id,
      key: "oolite-comms-makeDistressCall",
    });
  });
});

describe("comms heard late: one offence seen by three police ships (FIDELITY E-300 residual (4))", () => {
  it("should put three offence lines on the radio, one per police ship, where Oolite shows one", () => {
    // Arrange: three police ships 2 km apart, inside one another's scanner
    // range, and a clean inert trader in front.
    const { twin, officers } = lawScene(3);
    addTrader(twin);

    // Act
    const events = twin.step({ ...ZERO_INTENT, fire: true });

    // Assert: Wegolite's count, derived from its delivery. The offence
    // broadcast runs each police ship's handler at once, and the
    // `commsMessageReceived` each sends the others is queued and drained
    // after the think (Phase 23 D-16), so no police ship has heard another's
    // line when its own handler runs: each speaks, nearest the player first
    // (ascending id here).
    //
    // Oolite's count for this scene is one line: the first sender's
    // `commsMessage` delivers `commsMessageReceived` synchronously to the
    // ships in its scanner range (`ShipEntity.m:12373-12397`, `:12384-12386`,
    // `:12409-12413`); the others note it (`noteCommsHeard`,
    // `oolite-priorityai.js:5024-5036`) and hold their priority 4 line
    // (`:358-371`). An authority outside the first sender's scanner range
    // would speak in Oolite too. A change of the delivery changes this count
    // and fails here; FIDELITY E-300 residual (4) is then rewritten with it.
    expect(
      commsLines(events).filter(
        ({ key }) => key === "oolite-comms-offenceDetected",
      ),
    ).toStrictEqual(
      officers.map(({ id }) => ({
        from: id,
        key: "oolite-comms-offenceDetected",
      })),
    );
  });
});

describe("whose hit is an offence (resolveShots)", () => {
  it.each([
    {
      name: "a cargo pod",
      kind: "cargo",
      key: "barrel",
      scanClass: "CLASS_CARGO",
      marked: 0,
    },
    {
      name: "a plate",
      kind: "cargo",
      key: "alloy",
      scanClass: "CLASS_CARGO",
      marked: 0,
    },
    {
      name: "a rock",
      kind: "ship",
      key: "adder",
      scanClass: "CLASS_ROCK",
      marked: 0,
    },
    {
      name: "a Thargoid",
      kind: "ship",
      key: "adder",
      scanClass: "CLASS_THARGOID",
      marked: 0,
    },
    {
      name: "a police ship",
      kind: "ship",
      key: "viper",
      scanClass: "CLASS_POLICE",
      marked: SEEN,
    },
    {
      name: "a trader",
      kind: "ship",
      key: "cobra3-trader",
      scanClass: "CLASS_NEUTRAL",
      marked: SEEN,
    },
  ] as const)(
    "should give the attacker of $name a bounty of $marked",
    ({ kind, key, scanClass, marked }) => {
      const { twin, officers } = lawScene(1);
      placeOfficer(officers[0], add(SCENE, vec(0, 3_000, 0)));
      const victim = addBody(twin, { kind, key, scanClass, at: SCENE });
      const attacker = addInert(twin, add(SCENE, vec(0, 0, 2_500)));

      resolveHits(twin, [laser(twin, attacker.id, victim.id)]);

      expect(attacker.bounty).toBe(marked);
    },
  );

  it.each([
    { name: "the witchpoint buoy", id: WITCHPOINT_BUOY_ID, marked: SEEN },
    // The station's own 64 comes first (`StationEntity.m:1132-1137`, plan
    // 25-13), then the police ship's 7.
    { name: "the main station", id: MAIN_STATION_ID, marked: 64 | SEEN },
  ])(
    "should give the attacker of $name a bounty of $marked",
    ({ id, marked }) => {
      const { twin, officers } = lawScene(1);
      const at =
        id === MAIN_STATION_ID
          ? twin.layout.station.position
          : twin.layout.witchpoint.position;
      placeOfficer(officers[0], add(at, vec(0, 3_000, 0)));
      const attacker = addInert(twin, add(at, vec(0, 0, 2_500)));

      resolveHits(twin, [laser(twin, attacker.id, id)]);

      expect(attacker.bounty).toBe(marked);
    },
  );

  it("should commit nothing when a mother hits her own escort", () => {
    const { twin, officers } = lawScene(1);
    placeOfficer(officers[0], add(SCENE, vec(0, 3_000, 0)));
    const mother = addInert(twin, add(SCENE, vec(0, 0, 2_500)));
    const escort = addInert(twin, SCENE, { ownerId: mother.id });

    resolveHits(twin, [laser(twin, mother.id, escort.id)]);

    expect(mother.bounty).toBe(0);
  });

  it.each([
    { status: 0, marked: SEEN },
    { status: 3, marked: 0 },
  ])(
    "should mark a ship that hits the player of status $status with $marked",
    ({ status, marked }) => {
      const { twin, officers } = lawScene(1);
      placeOfficer(officers[0], add(HERE, vec(0, 3_000, 0)));
      twin.combat.standing.legalStatus = status;
      const attacker = addInert(twin, add(HERE, vec(0, 0, -2_500)));

      resolveHits(twin, [laser(twin, attacker.id, PLAYER_ID)]);

      expect(attacker.bounty).toBe(marked);
      expect(twin.combat.standing.legalStatus).toBe(status);
    },
  );

  it.each([
    { metres: 25599, marked: SEEN },
    { metres: 25600, marked: 0 },
  ])(
    "should be heard by police $metres m from the victim: $marked",
    ({ metres, marked }) => {
      const { twin, officers } = lawScene(1);
      placeOfficer(officers[0], add(SCENE, vec(metres, 0, 0)));
      const victim = addInert(twin, SCENE);
      const attacker = addInert(twin, add(SCENE, vec(metres - 1_000, 0, 0)));

      resolveHits(twin, [laser(twin, attacker.id, victim.id)]);

      expect(attacker.bounty).toBe(marked);
    },
  );

  it.each([
    { metres: 25600, marked: SEEN },
    { metres: 25601, marked: 0 },
  ])(
    "should mark an attacker $metres m from the police ship: $marked",
    ({ metres, marked }) => {
      const { twin, officers } = lawScene(1);
      placeOfficer(officers[0], add(SCENE, vec(1_000, 0, 0)));
      const victim = addInert(twin, SCENE);
      const attacker = addInert(twin, add(SCENE, vec(1_000 + metres, 0, 0)));

      resolveHits(twin, [laser(twin, attacker.id, victim.id)]);

      expect(attacker.bounty).toBe(marked);
    },
  );

  it("should let a police ship killed in the same tick mark an attacker it saw", () => {
    const { twin, officers } = lawScene(1);
    const police = officers[0];
    if (police === undefined) throw new Error("no officer");
    placeOfficer(police, add(SCENE, vec(0, 3_000, 0)));
    const killer = addInert(twin, add(SCENE, vec(0, 3_000, 2_000)));
    const victim = addInert(twin, SCENE);
    const attacker = addInert(twin, add(SCENE, vec(0, 0, 2_500)));

    const events = resolveHits(twin, [
      laser(twin, killer.id, police.id, 1e6),
      laser(twin, attacker.id, victim.id),
    ]);

    expect(events).toContainEqual(
      expect.objectContaining({ kind: "shipDestroyed", id: police.id }),
    );
    expect(attacker.bounty).toBe(SEEN);
  });

  it("should tell of one offence when a ship is hit again after its lethal hit", () => {
    const { twin } = lawScene(0);
    const heard: string[] = [];
    const listener = addInert(twin, add(SCENE, vec(0, 3_000, 0)), {
      scanClass: "CLASS_POLICE",
      ai: createTestPilotAi(twin.state.tick),
    });
    const victim = addInert(twin, SCENE, { energy: 1 });
    const attacker = addInert(twin, add(SCENE, vec(0, 0, 2_500)));

    resolveHits(
      twin,
      [
        laser(twin, attacker.id, victim.id, 10),
        laser(twin, attacker.id, victim.id, 10),
      ],
      listening(heard),
    );

    expect(listener.dead).toBe(false);
    expect(heard).toStrictEqual([
      `offenceCommittedNearby(${String(attacker.id)}, ${String(victim.id)})`,
    ]);
  });

  it("should mark both attackers of two hits in one tick", () => {
    const { twin, officers } = lawScene(1);
    placeOfficer(officers[0], add(SCENE, vec(0, 3_000, 0)));
    const first = addInert(twin, add(SCENE, vec(0, 0, 2_500)));
    const second = addInert(twin, add(SCENE, vec(500, 0, 2_500)));
    const victims = [
      addInert(twin, SCENE),
      addInert(twin, add(SCENE, vec(500, 0, 0))),
    ];

    resolveHits(twin, [
      laser(twin, first.id, victims[0]?.id ?? 0),
      laser(twin, second.id, victims[1]?.id ?? 0),
    ]);

    expect([first.bounty, second.bounty]).toStrictEqual([SEEN, SEEN]);
  });

  it.each([
    { name: "the lower id", nearer: 0 },
    { name: "the higher id", nearer: 1 },
  ])(
    "should let the officer nearer the player judge first when it has $name",
    ({ nearer }) => {
      // Arrange: a clean pirate attacking a clean trader is the offender
      // to the first officer (the swap rule); after its 7 the second judges
      // the trader's shot.
      const { twin, officers } = lawScene(2);
      const first = officers[nearer];
      const second = officers[1 - nearer];
      placeOfficer(first, add(SCENE, vec(0, 2_000, 0)));
      placeOfficer(second, add(SCENE, vec(0, 2_000, -4_000)));
      const { trader, pirate } = fight(twin);

      // Act
      resolveHits(twin, [laser(twin, trader.id, pirate.id)]);

      // Assert
      expect([trader.bounty, pirate.bounty]).toStrictEqual([SEEN, SEEN]);
      expect(defenceTargetsOf(first)).toStrictEqual([pirate.id]);
      expect(defenceTargetsOf(second)).toStrictEqual([trader.id]);
    },
  );

  it("should let the lower id judge first at the same distance from the player", () => {
    const { twin, officers } = lawScene(2);
    placeOfficer(officers[1], add(SCENE, vec(2_000, 0, 0)));
    placeOfficer(officers[0], add(SCENE, vec(-2_000, 0, 0)));
    const { trader, pirate } = fight(twin);

    resolveHits(twin, [laser(twin, trader.id, pirate.id)]);

    expect(defenceTargetsOf(officers[0])).toStrictEqual([pirate.id]);
    expect(defenceTargetsOf(officers[1])).toStrictEqual([trader.id]);
  });

  it("should contain an officer that throws, and still let the next one mark", () => {
    const { twin, officers } = lawScene(1);
    placeOfficer(officers[0], add(SCENE, vec(0, 2_000, -4_000)));
    const faulty = addInert(twin, add(SCENE, vec(0, 2_000, 0)), {
      scanClass: "CLASS_POLICE",
      ai: createTestPilotAi(twin.state.tick),
    });
    const victim = addInert(twin, SCENE);
    const attacker = addInert(twin, add(SCENE, vec(0, 0, 2_500)));

    const events = resolveHits(twin, [laser(twin, attacker.id, victim.id)], {
      ...AI_REGISTRY,
      "test-pilot": THROWING,
    });

    expect(events.filter(({ kind }) => kind === "aiFaulted")).toStrictEqual([
      { kind: "aiFaulted", id: faulty.id, site: "event" },
    ]);
    expect(faulty.ai).toBeNull();
    expect(attacker.bounty).toBe(SEEN);
  });

  it.each([
    { budget: 0, heard: [], dropped: 1 },
    { budget: 1, heard: ["offenceCommittedNearby"], dropped: 0 },
  ])(
    "should tell a hit to a listener only while the tick's AI budget lasts (budget $budget)",
    ({ budget, heard: expected, dropped }) => {
      // Arrange (T-25-27): the hit reaction spends one unit of the tick's
      // shared budget; with none left it is dropped and counted.
      const { twin } = lawScene(0);
      const heard: string[] = [];
      addInert(twin, add(SCENE, vec(0, 3_000, 0)), {
        scanClass: "CLASS_POLICE",
        ai: createTestPilotAi(twin.state.tick),
      });
      const victim = addInert(twin, SCENE);
      const attacker = addInert(twin, add(SCENE, vec(0, 0, 2_500)));
      twin.world.aiTickBudget = budget;
      const before = twin.world.aiDropped;

      // Act
      resolveHits(twin, [laser(twin, attacker.id, victim.id)], {
        ...AI_REGISTRY,
        "test-pilot": {
          think: () => undefined,
          onEvent: (_ctx, event) => {
            heard.push(event.name);
          },
        },
      });

      // Assert
      expect(heard).toStrictEqual(expected);
      expect(twin.world.aiDropped - before).toBe(dropped);
    },
  );

  it("should discard a fire request a listener makes inside the hit reaction", () => {
    // Arrange (T-25-28): fire is a think-time action, so a handler run inside
    // the hit cannot add a shot to the tick.
    const { twin } = lawScene(0);
    const heard: string[] = [];
    const listener = addInert(twin, add(SCENE, vec(0, 3_000, 0)), {
      scanClass: "CLASS_POLICE",
      ai: createTestPilotAi(twin.state.tick),
    });
    const victim = addInert(twin, SCENE);
    const attacker = addInert(twin, add(SCENE, vec(0, 0, 2_500)));

    // Act
    resolveHits(twin, [laser(twin, attacker.id, victim.id)], {
      ...AI_REGISTRY,
      "test-pilot": {
        think: () => undefined,
        onEvent: (ctx, event) => {
          heard.push(event.name);
          ctx.ctl.fire(ctx.self);
        },
      },
    });

    // Assert: the handler ran and asked to fire, and nothing is queued.
    expect(heard).toStrictEqual(["offenceCommittedNearby"]);
    expect(listener.dead).toBe(false);
    expect(twin.world.fireQueue).toStrictEqual([]);
  });

  it.each([0.5, 50, 1e9])(
    "should be no offence when the player scrapes a clean ship for %d",
    (amount) => {
      const { twin, officers } = lawScene(1);
      placeOfficer(officers[0], add(HERE, vec(0, 3_000, 0)));
      const victim = addInert(twin, add(HERE, vec(0, 0, -100)));

      resolveHits(twin, [
        { ...laser(twin, PLAYER_ID, victim.id, amount), kind: "scrape" },
      ]);

      expect(twin.combat.standing.legalStatus).toBe(0);
    },
  );
});

// Helpers

/** The Lave twin without its populated ships, the player at rest at `HERE`, facing -Z. */
function emptyTwin(): AiWorldTwin {
  const twin = aiWorldTwin({
    arrange: (world) => {
      for (const entity of [...world.store.live]) killEntity(world, entity.id);
    },
  });
  twin.state.position = HERE;
  twin.state.orientation = identity();
  twin.state.speed = 0;
  twin.state.dockArmed = true; // clear of the dock it launched from
  return twin;
}

interface ShipFacts {
  /** From `HERE`. */
  readonly offset: Vec3;
  readonly role: string;
  readonly bounty?: number;
  readonly energy?: number;
  /** The ship's AI; without one it is inert. */
  readonly ai?: AiComponent;
}

/** Spawn a ship of the committed record `key`, as the populator does. */
function addShip(twin: AiWorldTwin, key: string, facts: ShipFacts): Entity {
  const record = twin.content.records.find((entry) => entry.key === key);
  if (record === undefined || !isScanClass(record.scanClass)) {
    throw new Error(`no record ${key} with a known scan class`);
  }
  const result = spawnEntity(
    twin.world,
    {
      kind: "ship",
      specKey: record.key,
      scanClass: record.scanClass,
      position: add(HERE, facts.offset),
      orientation: identity(),
      radius: record.radius,
      speed: 0,
      ai: facts.ai ?? null,
      maxEnergy: record.maxEnergy,
      energyRechargeRate: 0,
      role: facts.role,
      bounty: facts.bounty ?? 0,
    },
    twin.state.tick,
  );
  if (!result.ok) throw new Error(`the ship was refused: ${result.reason}`);
  if (facts.energy !== undefined) result.entity.energy = facts.energy;
  return result.entity;
}

/** An inert trader in front of the player's laser. */
function addTrader(
  twin: AiWorldTwin,
  facts: Pick<ShipFacts, "bounty" | "energy"> = {},
): Entity {
  return addShip(twin, "cobra3-trader", {
    offset: vec(0, 0, -1_500),
    role: "trader",
    ...facts,
  });
}

/** Step the twin idle until its new ships have thought (`SETTLE_TICKS`). */
function settle(twin: AiWorldTwin): void {
  for (let i = 0; i < SETTLE_TICKS; i += 1) twin.step();
}

/** One idle second: the pulse laser is ready again and the drains have run. */
function recharge(twin: AiWorldTwin): void {
  for (let i = 0; i < TICKS_PER_SECOND; i += 1) twin.step();
}

/** A lone Viper with the police tree; its handlers work after its first think. */
function addPolice(twin: AiWorldTwin, offset: Vec3): Entity {
  return addShip(twin, "viper", {
    offset,
    role: "police",
    ai: createPriorityAi("police", twin.state.tick),
  });
}

/** The radio lines of a tick: who spoke and the comms key. */
function commsLines(
  events: readonly SimEvent[],
): { readonly from: EntityId; readonly key: string }[] {
  return events.flatMap((event) =>
    event.kind === "commsMessage" ? [{ from: event.from, key: event.key }] : [],
  );
}

/** The defence targets of `ship`, whether or not they still live. */
function defenceTargetsOf(ship: Entity | undefined): readonly EntityId[] {
  return ship?.ai == null ? [] : defenseTargets(ship.ai, () => true);
}

/** An empty twin with `count` police ships that have thought. */
function lawScene(count: number): {
  readonly twin: AiWorldTwin;
  readonly officers: readonly Entity[];
} {
  const twin = emptyTwin();
  const officers = Array.from({ length: count }, (_, index) =>
    addPolice(twin, vec(index * 2_000, 20_000, 0)),
  );
  settle(twin);
  return { twin, officers };
}

/**
 * Put a police ship at `at`, as if it had just reconsidered there: a handler
 * measures from the position of the ship's last reconsideration
 * (`oolite-priorityai.js:780-791`), which a hand placement would leave behind.
 */
function placeOfficer(officer: Entity | undefined, at: Vec3): void {
  if (officer === undefined) throw new Error("no officer");
  officer.position = at;
  if (officer.ai !== null) clearCache(officer.ai);
}

/** What an inert body of the scene is. */
interface BodyFacts {
  readonly kind: EntityKind;
  readonly key: string;
  readonly scanClass: ScanClass;
  readonly at: Vec3;
}

/** A body of any kind and scan class, inert and clean, at `at`. */
function addBody(twin: AiWorldTwin, facts: BodyFacts): Entity {
  const result = spawnEntity(
    twin.world,
    {
      kind: facts.kind,
      specKey: facts.key,
      scanClass: facts.scanClass,
      position: facts.at,
      orientation: identity(),
      radius: 20,
      maxEnergy: 100,
    },
    twin.state.tick,
  );
  if (!result.ok) throw new Error(`the body was refused: ${result.reason}`);
  return result.entity;
}

/** An inert, clean trader at `at`, or what `extra` makes of it. */
function addInert(
  twin: AiWorldTwin,
  at: Vec3,
  extra: {
    readonly ownerId?: EntityId;
    readonly scanClass?: ScanClass;
    readonly ai?: AiComponent;
    readonly energy?: number;
  } = {},
): Entity {
  const result = spawnEntity(
    twin.world,
    {
      kind: "ship",
      specKey: "cobra3-trader",
      scanClass: extra.scanClass ?? "CLASS_NEUTRAL",
      position: at,
      orientation: identity(),
      radius: 20,
      maxEnergy: 100,
      role: "trader",
      ai: extra.ai ?? null,
      ...(extra.ownerId === undefined ? {} : { ownerId: extra.ownerId }),
    },
    twin.state.tick,
  );
  if (!result.ok) throw new Error(`the ship was refused: ${result.reason}`);
  if (extra.energy !== undefined) result.entity.energy = extra.energy;
  return result.entity;
}

/** A clean trader shooting at a clean pirate that attacks it, at `SCENE`. */
function fight(twin: AiWorldTwin): {
  readonly trader: Entity;
  readonly pirate: Entity;
} {
  const trader = addInert(twin, add(SCENE, vec(0, 0, 1_000)));
  const pirate = addInert(twin, SCENE);
  pirate.role = "pirate";
  pirate.nav.targetId = trader.id;
  pirate.nav.behaviour = "ATTACK_TARGET";
  return { trader, pirate };
}

/** A laser record from `source` on `target`. */
function laser(
  twin: AiWorldTwin,
  source: EntityId,
  target: EntityId,
  amount = 1,
): HitRecord {
  const from =
    source === PLAYER_ID
      ? twin.state.position
      : (twin.world.store.get(source)?.position ?? HERE);
  return { kind: "laser", target, source, amount, sourcePosition: { ...from } };
}

/** Resolve `records` as the tick's ledger, with no shot, as `stepSim` would. */
function resolveHits(
  twin: AiWorldTwin,
  records: readonly HitRecord[],
  registry: AiRegistry = AI_REGISTRY,
): SimEvent[] {
  return resolveShots(
    twin.world,
    true,
    twin.state,
    twin.combat,
    [],
    undefined,
    DT,
    twin.layout,
    registry,
    undefined,
    records,
    npcStepFactsFor(twin.options, twin.combat),
  );
}

/** A module whose every event throws. */
const THROWING: AiModule = Object.freeze({
  think: () => undefined,
  onEvent: () => {
    throw new Error("a faulty police module");
  },
});

/** The registry with a test-pilot module that writes down what it hears. */
function listening(heard: string[]): AiRegistry {
  return {
    ...AI_REGISTRY,
    "test-pilot": {
      think: () => undefined,
      onEvent: (_ctx, event) => {
        heard.push(`${event.name}(${String(event.a)}, ${String(event.b)})`);
      },
    },
  };
}

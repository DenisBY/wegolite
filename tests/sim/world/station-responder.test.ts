// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The main station's responder (AI-05, LAW-01, plan 25-13): a hit on the
 * station answers as Oolite's `StationEntity.takeEnergyDamage` and the main
 * station AI do (`StationEntity.m:1117-1155`, `oolite-stationAI.js`,
 * `oolite-priorityai.js:5819-5895`, pin 7437f22).
 *
 * The world is the Node twin of a Lave session (`tests/helpers/ai-world.ts`)
 * without its populated ships. The first cases run whole ticks through
 * `stepSim`; the rules after them resolve chosen laser records with
 * `resolveShots`, as the tick does after its world step. Expected outcomes
 * are Oolite's rules.
 */

import { readdirSync } from "node:fs";
import { join } from "node:path";

import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import type { AiFixture } from "../../oracles/ai/schema.js";
import {
  fakeView,
  loadAiFixture,
  refId,
  wakeTickOfSeconds,
} from "../ai/priority/replay.js";
import { markOffender } from "../../../src/sim/law/legal-status.js";
import type { WorldView } from "../../../src/sim/world/view.js";
import type { StationRecord } from "../../../src/sim/world/world.js";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import type { AiEvent } from "../../../src/sim/ai/types.js";
import { TICKS_PER_SECOND, wakeTickAfter } from "../../../src/sim/ai/time.js";
import type { HitRecord } from "../../../src/sim/combat/ledger.js";
import { resolveShots } from "../../../src/sim/combat/step.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import {
  add,
  identity,
  quatFromUnitVectors,
  vec,
} from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { npcStepFactsFor } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLAYER_ID,
  STATION_GROUP_ID,
} from "../../../src/sim/world/ids.js";
import type { EntityId, ScanClass } from "../../../src/sim/world/ids.js";
import {
  deliverStationEvent,
  hitMainStation,
  thinkStation,
  worldStationContext,
} from "../../../src/sim/world/station-responder.js";
import type {
  StationContext,
  StationLaunchPort,
} from "../../../src/sim/world/station-responder.js";
import { runStation } from "../../../src/sim/world/step.js";
import { stationAccuracy } from "../../../src/sim/world/threat.js";
import { stepView } from "../../../src/sim/world/view-impl.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import {
  parseWorldSnapshot,
  restoreWorld,
  snapshotWorld,
} from "../../../src/sim/world/snapshot.js";
import {
  commitWorld,
  killEntity,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import { aiWorldTwin } from "../../helpers/ai-world.js";
import type { AiWorldTwin } from "../../helpers/ai-world.js";

/** Two simulated seconds: a police ship spawned now has thought once and can hear. */
const SETTLE_TICKS = 2 * TICKS_PER_SECOND;

/** Where the player waits to shoot: 4 km off the station on +X. */
const STAND_OFF = vec(4_000, 0, 0);

const GREEN = 1;
const YELLOW = 2;
const RED = 3;

/** `markAsOffender:` with "seen by police" (`oolite-priorityai.js:5172`). */
const SEEN = 7;

describe("the player's shot at the main station in stepSim", () => {
  it("should make a clean player a fugitive, the station red and the player its target in the tick of the hit", () => {
    // Arrange
    const twin = stationTwin();

    // Act
    const events = twin.step({ ...ZERO_INTENT, fire: true });

    // Assert
    expect(events).toContainEqual(
      expect.objectContaining({ kind: "shipHit", target: MAIN_STATION_ID }),
    );
    expect(twin.combat.standing.legalStatus).toBe(64);
    expect(twin.world.station.alert).toBe(RED);
    expect(twin.world.station.target).toBe(PLAYER_ID);
    expect(twin.world.station.marks).toStrictEqual([PLAYER_ID]);
    expect(
      events.filter(({ kind }) => kind === "legalStatusChanged"),
    ).toStrictEqual([
      { kind: "legalStatusChanged", from: "clean", to: "fugitive" },
    ]);
  });

  it("should wake the station 0.1 s plus its reaction time after the hit", () => {
    const twin = stationTwin();

    twin.step({ ...ZERO_INTENT, fire: true });

    expect(twin.world.station.wakeAt).toBe(
      wakeTickAfter(twin.state.tick, reactionSeconds(twin)),
    );
  });

  it("should mark the second hit 96", () => {
    const twin = stationTwin();

    twin.step({ ...ZERO_INTENT, fire: true });
    recharge(twin);
    twin.step({ ...ZERO_INTENT, fire: true });

    expect(twin.combat.standing.legalStatus).toBe(96);
  });

  it("should add a police ship's 7 after the station's own mark", () => {
    // Arrange: a police ship 3 km from the station hears the offence.
    const twin = stationTwin();
    addPolice(twin, add(stationAt(twin), vec(0, 3_000, 0)));
    settle(twin);
    const statuses: number[] = [];

    // Act
    twin.step({ ...ZERO_INTENT, fire: true });
    statuses.push(twin.combat.standing.legalStatus);
    recharge(twin);
    twin.step({ ...ZERO_INTENT, fire: true });
    statuses.push(twin.combat.standing.legalStatus);

    // Assert
    expect(statuses).toStrictEqual([64 | SEEN, 64 | SEEN | 96]);
  });

  it("should evaluate at its wake and then every 5 s while the player stays aggressive", () => {
    // Arrange
    const twin = stationTwin();
    twin.step({ ...ZERO_INTENT, fire: true });
    const firstWake = twin.world.station.wakeAt ?? 0;

    // Act: idle to the first evaluation.
    while (twin.state.tick < firstWake) twin.step();
    const secondWake = twin.world.station.wakeAt;
    while (twin.state.tick < (secondWake ?? 0)) twin.step();

    // Assert
    expect(secondWake).toBe(wakeTickAfter(firstWake, 5));
    expect(twin.world.station.wakeAt).toBe(wakeTickAfter(secondWake ?? 0, 5));
    expect(twin.world.station.alert).toBe(RED);
    expect(twin.world.station.target).toBe(PLAYER_ID);
  });
});

describe("the mark of a hit on the main station (resolveShots)", () => {
  it.each([
    { status: 0, marks: [64, 96] },
    { status: 7, marks: [71, 103] },
    { status: 63, marks: [127, 127] },
    { status: 128, marks: [224, 224] },
  ])(
    "should mark a ship of bounty $status with $marks over two hits",
    ({ status, marks }) => {
      const twin = emptyTwin();
      const attacker = addAttacker(twin, { bounty: status });

      const after: number[] = [];
      resolveHits(twin, [laser(twin, attacker.id, MAIN_STATION_ID)]);
      after.push(attacker.bounty);
      resolveHits(twin, [laser(twin, attacker.id, MAIN_STATION_ID)]);
      after.push(attacker.bounty);

      expect(after).toStrictEqual(marks);
    },
  );

  it.each([
    { name: "a police ship", scanClass: "CLASS_POLICE" },
    { name: "a Thargoid", scanClass: "CLASS_THARGOID" },
  ] as const)(
    "should not mark $name, and still go red with it as the target",
    ({ scanClass }) => {
      const twin = emptyTwin();
      const attacker = addAttacker(twin, { scanClass });

      resolveHits(twin, [laser(twin, attacker.id, MAIN_STATION_ID)]);

      expect(attacker.bounty).toBe(0);
      expect(twin.world.station.alert).toBe(RED);
      expect(twin.world.station.target).toBe(attacker.id);
      expect(twin.world.station.marks).toStrictEqual([attacker.id]);
    },
  );

  it("should let the second of two hits in one tick keep the first attacker as the target", () => {
    const twin = emptyTwin();
    const first = addAttacker(twin, {});
    const second = addAttacker(twin, { offset: vec(0, 500, 0) });

    resolveHits(twin, [
      laser(twin, first.id, MAIN_STATION_ID),
      laser(twin, second.id, MAIN_STATION_ID),
    ]);

    expect([first.bounty, second.bounty]).toStrictEqual([64, 64]);
    expect(twin.world.station.target).toBe(first.id);
    expect(twin.world.station.marks).toStrictEqual([first.id, second.id]);
    expect(twin.world.station.alert).toBe(RED);
  });

  it("should do nothing at all for a ship of the station's own group", () => {
    // Arrange: a police ship in range would mark an offence.
    const twin = emptyTwin();
    const police = addPolice(twin, add(stationAt(twin), vec(0, 3_000, 0)));
    settle(twin);
    police.position = add(stationAt(twin), vec(0, 3_000, 0));
    const friend = addAttacker(twin, {});
    friend.groupId = MAIN_STATION_ID;

    // Act
    const events = resolveHits(twin, [laser(twin, friend.id, MAIN_STATION_ID)]);

    // Assert
    expect(friend.bounty).toBe(0);
    expect(twin.world.station.alert).toBe(GREEN);
    expect(twin.world.station.target).toBeUndefined();
    expect(twin.world.station.marks).toStrictEqual([]);
    expect(events.filter(({ kind }) => kind === "aiFaulted")).toStrictEqual([]);
  });
});

describe("a hit on a green station with an old target", () => {
  it("should stop at yellow and take the player when the old target is not aggressive", () => {
    const twin = stationTwin();
    const old = addAttacker(twin, { offset: vec(0, 6_000, 0) });
    // Idle: no hostile target, so not aggressive.
    old.nav.targetId = 0;
    old.nav.behaviour = "IDLE";
    twin.world.station.target = old.id;

    twin.step({ ...ZERO_INTENT, fire: true });

    expect(twin.world.station.alert).toBe(YELLOW);
    expect(twin.world.station.target).toBe(PLAYER_ID);
  });

  it("should stop at yellow and keep an aggressive old target that aims at the station", () => {
    const twin = stationTwin();
    const old = addAttacker(twin, { offset: vec(0, 6_000, 0) });
    twin.world.station.target = old.id;

    twin.step({ ...ZERO_INTENT, fire: true });

    expect(twin.world.station.alert).toBe(YELLOW);
    expect(twin.world.station.target).toBe(old.id);
    expect(twin.world.station.marks).toStrictEqual([PLAYER_ID]);
  });
});

describe("the station's decisions (a recording launch port)", () => {
  it("should not ask the port, and hear one loss without a target, when the first hit finds no target (K1)", () => {
    // Arrange
    const twin = stationTwin();
    const port = recordingPort(twin);
    const heard: AiEvent[] = [];
    const ctx = contextOf(twin, { port, observe: (e) => heard.push(e) });

    // Act
    hitMainStation(twin.world.station, ctx, PLAYER_ID);

    // Assert
    expect(port.calls).toStrictEqual([]);
    expect(heard).toStrictEqual([
      { to: MAIN_STATION_ID, name: "shipTargetLost" },
    ]);
    expect(twin.combat.standing.legalStatus).toBe(64);
    expect(twin.world.station.wakeAt).toBe(
      wakeTickAfter(twin.state.tick, reactionSeconds(twin)),
    );
  });

  it("should ask the port with the old target on the second hit", () => {
    const twin = stationTwin();
    const port = recordingPort(twin);
    twin.world.station.target = PLAYER_ID;
    twin.world.station.alert = RED;

    hitMainStation(twin.world.station, contextOf(twin, { port }), PLAYER_ID);

    expect(port.calls).toStrictEqual([["police", PLAYER_ID]]);
  });

  it.each([
    { name: "with a target", target: true, asked: PLAYER_ID },
    { name: "without a target", target: false, asked: 0 },
  ])(
    "should ask the port $name and lose nothing with 8 ships out",
    ({ target, asked }) => {
      const twin = stationTwin();
      const port = recordingPort(twin);
      const heard: AiEvent[] = [];
      twin.world.station.launched = 8;
      if (target) twin.world.station.target = PLAYER_ID;

      hitMainStation(
        twin.world.station,
        contextOf(twin, { port, observe: (e) => heard.push(e) }),
        PLAYER_ID,
      );

      expect(port.calls).toStrictEqual([["police", asked]]);
      expect(heard).toStrictEqual([]);
    },
  );

  it.each([
    { name: "the player's, then an NPC's", playerFirst: true },
    { name: "two NPCs'", playerFirst: false },
  ])(
    "should give the second of two hits in one tick the first hit's target: $name",
    ({ playerFirst }) => {
      // Arrange: each hit, then its attacked event, as the reactions run them.
      const twin = stationTwin();
      const npc = addAttacker(twin, {});
      const first = playerFirst
        ? PLAYER_ID
        : addAttacker(twin, { offset: vec(0, 500, 0) }).id;
      const port = recordingPort(twin);
      // The player aims at nothing, so the NPC's hit draws for the switch
      // (kept); the first NPC aims at the station, so nothing is drawn.
      const ctx = contextOf(twin, {
        port,
        random: scripted(playerFirst ? [0.5] : []),
      });
      const station = twin.world.station;

      // Act
      hitMainStation(station, ctx, first);
      eventToStation(twin, ctx, { name: "shipAttacked", a: first });
      hitMainStation(station, ctx, npc.id);
      eventToStation(twin, ctx, { name: "shipAttacked", a: npc.id });

      // Assert
      expect(port.calls).toStrictEqual([["police", first]]);
      expect(station.target).toBe(first);
      expect(station.alert).toBe(RED);
    },
  );

  it("should decide on one defence ship at a fight evaluation and ask its group for help", () => {
    const twin = stationTwin();
    const port = recordingPort(twin);
    let asked = 0;
    const ctx = contextOf(twin, {
      port,
      askGroupForHelp: () => {
        asked += 1;
      },
    });
    const station = twin.world.station;
    station.alert = RED;
    station.target = PLAYER_ID;
    station.marks = [PLAYER_ID];

    thinkStation(station, ctx);

    expect(port.calls).toStrictEqual([["defence", PLAYER_ID]]);
    expect(asked).toBe(1);
    expect(station.alert).toBe(RED);
    expect(station.wakeAt).toBe(wakeTickAfter(twin.state.tick, 5));
  });

  it.each([
    { draw: 0.19, switched: true },
    { draw: 0.21, switched: false },
  ])(
    "should switch from an aggressive old target that aims elsewhere on a draw of $draw: $switched",
    ({ draw, switched }) => {
      const twin = stationTwin();
      const old = addAttacker(twin, { offset: vec(0, 6_000, 0) });
      const victim = addAttacker(twin, { offset: vec(0, 7_000, 0) });
      old.nav.targetId = victim.id;
      const station = twin.world.station;
      station.target = old.id;
      const ctx = contextOf(twin, { random: scripted([draw]) });

      eventToStation(twin, ctx, { name: "shipAttacked", a: PLAYER_ID });

      expect(station.target).toBe(switched ? PLAYER_ID : old.id);
      expect(station.alert).toBe(YELLOW);
    },
  );

  it("should draw for an old target that is a player aiming at nothing", () => {
    const twin = stationTwin();
    const npc = addAttacker(twin, {});
    const station = twin.world.station;
    station.target = PLAYER_ID;
    station.alert = YELLOW;
    const ctx = contextOf(twin, { random: scripted([0.1]) });

    eventToStation(twin, ctx, { name: "shipAttacked", a: npc.id });

    expect(station.target).toBe(npc.id);
  });

  it("should neither draw nor switch from an aggressive old target that aims at the station", () => {
    const twin = stationTwin();
    const old = addAttacker(twin, { offset: vec(0, 6_000, 0) });
    const station = twin.world.station;
    station.target = old.id;
    const ctx = contextOf(twin, { random: scripted([]) });

    eventToStation(twin, ctx, { name: "shipAttacked", a: PLAYER_ID });

    expect(station.target).toBe(old.id);
  });

  it.each([
    { name: "with a launch port", withPort: true },
    { name: "without one", withPort: false },
  ])("should wake on a stray hit it then ignores, $name", ({ withPort }) => {
    const twin = stationTwin();
    const stray = addStray(twin, vec(0, 0, 0));
    const ctx = contextOf(twin, {
      random: scripted([0.5]),
      ...(withPort ? { port: recordingPort(twin) } : {}),
    });

    hitMainStation(twin.world.station, ctx, stray.id);
    eventToStation(twin, ctx, { name: "shipAttacked", a: stray.id });

    expect(twin.world.station.target).toBeUndefined();
    expect(twin.world.station.alert).toBe(GREEN);
    expect(twin.world.station.wakeAt).toBe(
      wakeTickAfter(twin.state.tick, reactionSeconds(twin)),
    );
  });

  it("should keep an earlier wake on a stray hit it then ignores", () => {
    const twin = stationTwin();
    const stray = addStray(twin, vec(0, 0, 0));
    twin.world.station.wakeAt = twin.state.tick + 1;
    const ctx = contextOf(twin, { random: scripted([0.5]) });

    hitMainStation(twin.world.station, ctx, stray.id);

    expect(twin.world.station.wakeAt).toBe(twin.state.tick + 1);
  });

  it.each([
    { name: "8 ships out", launched: 8, target: false },
    { name: "a live target", launched: 0, target: true },
  ])(
    "should move no wake for an ignored hit with $name",
    ({ launched, target }) => {
      const twin = stationTwin();
      const stray = addStray(twin, vec(0, 0, 0));
      const station = twin.world.station;
      station.launched = launched;
      if (target) station.target = PLAYER_ID;
      const ctx = contextOf(twin, { random: scripted([0.5]) });
      const wake = station.wakeAt;

      hitMainStation(station, ctx, stray.id);
      eventToStation(twin, ctx, { name: "shipAttacked", a: stray.id });

      expect(station.wakeAt).toBe(wake);
    },
  );

  it("should give two stray hits in one tick two different draws", () => {
    // Arrange: the tick's random source answers 0.5, then 0.05.
    const twin = emptyTwin();
    const first = addStray(twin, vec(0, 0, 0));
    const second = addStray(twin, vec(0, 500, 0));

    // Act
    resolveHits(
      twin,
      [
        laser(twin, first.id, MAIN_STATION_ID),
        laser(twin, second.id, MAIN_STATION_ID),
      ],
      scripted([0.5, 0.05]),
    );

    // Assert: the first is ignored, the second taken.
    expect(twin.world.station.target).toBe(second.id);
    expect(twin.world.station.marks).toStrictEqual([second.id]);
  });

  it("should contain a fault of the station: its target and wake cleared, one aiFaulted, the caller goes on", () => {
    // Arrange: a stray hit takes a draw, and the draw throws.
    const twin = stationTwin();
    const stray = addStray(twin, vec(0, 0, 0));
    const station = twin.world.station;
    station.target = PLAYER_ID;
    station.alert = RED;
    station.wakeAt = twin.state.tick + 600;
    const events: SimEvent[] = [];
    const ctx = contextOf(twin, {
      random: () => {
        throw new Error("a faulty station");
      },
    });

    // Act
    runStation(
      { world: twin.world, events, station: () => ctx },
      "event",
      (c) => {
        deliverStationEvent(station, c, {
          to: MAIN_STATION_ID,
          name: "shipAttacked",
          a: stray.id,
        });
      },
    );

    // Assert
    expect(events).toStrictEqual([
      { kind: "aiFaulted", id: MAIN_STATION_ID, site: "event" },
    ]);
    expect(station.target).toBeUndefined();
    expect(station.wakeAt).toBeUndefined();
  });
});

describe("the station's offence handler (offenceCommittedNearby, :6009-6042)", () => {
  it("should mark the player 7, take it as a defence target and the target, and go from green to red", () => {
    // Arrange
    const twin = stationTwin();
    const victim = addShip(twin, "trader", vec(0, 2_000, 0));
    const ctx = contextOf(twin, {});
    const station = twin.world.station;

    // Act
    eventToStation(twin, ctx, {
      name: "offenceCommittedNearby",
      a: PLAYER_ID,
      b: victim.id,
    });

    // Assert
    expect(twin.combat.standing.legalStatus).toBe(SEEN);
    expect(station.marks).toStrictEqual([PLAYER_ID]);
    expect(station.target).toBe(PLAYER_ID);
    expect(station.alert).toBe(RED);
    expect(station.wakeAt).toBe(
      wakeTickAfter(twin.state.tick, reactionSeconds(twin)),
    );
  });

  it("should mark a police attacker 7 as well: the police return is the ships' handler's", () => {
    // Arrange
    const twin = stationTwin();
    const victim = addShip(twin, "trader", vec(0, 2_000, 0));
    const police = addShip(twin, "police", vec(0, 4_000, 0), "CLASS_POLICE");
    police.nav.targetId = victim.id;

    // Act
    eventToStation(twin, contextOf(twin, {}), {
      name: "offenceCommittedNearby",
      a: police.id,
      b: victim.id,
    });

    // Assert
    expect(police.bounty).toBe(SEEN);
  });

  it("should keep the target of a red station and mark the offender", () => {
    // Arrange
    const twin = stationTwin();
    const old = addShip(twin, "pirate", vec(0, 4_000, 0));
    const victim = addShip(twin, "trader", vec(0, 2_000, 0));
    const station = twin.world.station;
    station.alert = RED;
    station.target = old.id;

    // Act
    eventToStation(twin, contextOf(twin, {}), {
      name: "offenceCommittedNearby",
      a: PLAYER_ID,
      b: victim.id,
    });

    // Assert
    expect(station.target).toBe(old.id);
    expect(station.marks).toStrictEqual([PLAYER_ID]);
  });

  it.each([
    { from: GREEN, name: "green" },
    { from: YELLOW, name: "yellow" },
  ])(
    "should stop at yellow from $name with an old target and take the offender as its target",
    ({ from }) => {
      // Arrange
      const twin = stationTwin();
      const old = addShip(twin, "pirate", vec(0, 4_000, 0));
      const victim = addShip(twin, "trader", vec(0, 2_000, 0));
      const station = twin.world.station;
      station.alert = from;
      station.target = old.id;

      // Act
      eventToStation(twin, contextOf(twin, {}), {
        name: "offenceCommittedNearby",
        a: PLAYER_ID,
        b: victim.id,
      });

      // Assert
      expect(station.alert).toBe(YELLOW);
      expect(station.target).toBe(PLAYER_ID);
    },
  );

  it("should not mark an offender beyond 25,600 m", () => {
    // Arrange
    const twin = stationTwin();
    const victim = addShip(twin, "trader", vec(0, 2_000, 0));
    const far = addShip(twin, "trader", vec(0, 26_000, 0));
    far.nav.targetId = victim.id;
    const station = twin.world.station;

    // Act
    eventToStation(twin, contextOf(twin, {}), {
      name: "offenceCommittedNearby",
      a: far.id,
      b: victim.id,
    });

    // Assert
    expect(far.bounty).toBe(0);
    expect(station.marks).toStrictEqual([]);
    expect(station.alert).toBe(GREEN);
  });

  it("should forgive a clean ship that aimed at a pirate and take the pirate as a defence target", () => {
    // Arrange
    const twin = stationTwin();
    const victim = addShip(twin, "trader", vec(0, 2_000, 0));
    const pirate = addShip(twin, "pirate", vec(0, 4_000, 0));
    const hunter = addShip(twin, "trader", vec(0, 6_000, 0));
    hunter.nav.targetId = pirate.id;
    const station = twin.world.station;

    // Act
    eventToStation(twin, contextOf(twin, {}), {
      name: "offenceCommittedNearby",
      a: hunter.id,
      b: victim.id,
    });

    // Assert
    expect(hunter.bounty).toBe(0);
    expect(station.marks).toStrictEqual([pirate.id]);
    expect(station.alert).toBe(GREEN);
    expect(station.target).toBeUndefined();
  });

  it.each([
    { fighting: true, marked: "pirate" },
    { fighting: false, marked: "trader" },
  ])(
    "should mark the $marked when a clean trader hits a clean pirate that fights: $fighting",
    ({ fighting, marked }) => {
      // Arrange
      const twin = stationTwin();
      const trader = addShip(twin, "trader", vec(0, 2_000, 0));
      const pirate = addShip(twin, "pirate", vec(0, 4_000, 0));
      trader.nav.targetId = pirate.id;
      pirate.nav.targetId = trader.id;
      pirate.nav.behaviour = fighting ? "ATTACK_TARGET" : "IDLE";

      // Act
      eventToStation(twin, contextOf(twin, {}), {
        name: "offenceCommittedNearby",
        a: trader.id,
        b: pirate.id,
      });

      // Assert
      const offender = marked === "pirate" ? pirate : trader;
      const other = marked === "pirate" ? trader : pirate;
      expect(offender.bounty).toBe(SEEN);
      expect(other.bounty).toBe(0);
      expect(twin.world.station.target).toBe(offender.id);
    },
  );
  it("should keep at most 24 defence targets, the lowest ids first", () => {
    // Arrange
    const twin = stationTwin();
    const victim = addShip(twin, "trader", vec(0, 0, 1_000));
    const offenders = Array.from({ length: 26 }, (_, i) =>
      addShip(twin, "trader", shipOffset(i % 20)),
    );
    const ctx = contextOf(twin, {});

    // Act
    for (const offender of [...offenders].reverse()) {
      offender.nav.targetId = victim.id;
      eventToStation(twin, ctx, {
        name: "offenceCommittedNearby",
        a: offender.id,
        b: victim.id,
      });
    }

    // Assert: the last two to offend found the list full.
    expect(twin.world.station.marks).toStrictEqual(
      offenders.slice(2).map((o) => o.id),
    );
  });
});

describe("the station's distress calls (distressMessageReceived, :5990-6006; the distress entry)", () => {
  it("should mark the aggressor 8, remember the call and ask for an evaluation", () => {
    // Arrange
    const twin = stationTwin();
    const { aggressor, sender } = distressPair(twin);
    const station = twin.world.station;

    // Act
    eventToStation(twin, contextOf(twin, {}), {
      name: "distressMessageReceived",
      a: aggressor.id,
      b: sender.id,
    });

    // Assert
    expect(aggressor.bounty).toBe(INNOCENT_ATTACKED);
    expect(station.distress).toStrictEqual({
      aggressor: aggressor.id,
      sender: sender.id,
      tick: twin.state.tick,
    });
    expect(station.wakeAt).toBe(
      wakeTickAfter(twin.state.tick, reactionSeconds(twin)),
    );
    expect(station.alert).toBe(GREEN);
  });

  it("should ignore a call against a police ship", () => {
    // Arrange
    const twin = stationTwin();
    const { aggressor, sender } = distressPair(twin, "CLASS_POLICE");
    const station = twin.world.station;
    const wake = station.wakeAt;

    // Act
    eventToStation(twin, contextOf(twin, {}), {
      name: "distressMessageReceived",
      a: aggressor.id,
      b: sender.id,
    });

    // Assert
    expect(aggressor.bounty).toBe(0);
    expect(station.distress).toBeUndefined();
    expect(station.wakeAt).toBe(wake);
  });

  it("should answer one call with two decisions 20 s apart at yellow, then go green after 40 s and keep the target", () => {
    // Arrange
    const twin = stationTwin();
    const { aggressor, sender } = distressPair(twin);
    const station = twin.world.station;
    const port = recordingPort(twin);
    const heard = (): StationContext => respondingContext(twin, port);
    eventToStation(twin, heard(), {
      name: "distressMessageReceived",
      a: aggressor.id,
      b: sender.id,
    });
    const called = twin.state.tick;

    // Act and Assert: the evaluation the call asked for.
    expect(evaluateAtWake(twin, heard)).toBe("distress");
    expect(port.calls).toStrictEqual([["defence", aggressor.id]]);
    expect(station.target).toBe(aggressor.id);
    expect(station.marks).toStrictEqual([aggressor.id]);
    expect(station.alert).toBe(YELLOW);
    const first = twin.state.tick;
    expect(first - called).toBeGreaterThanOrEqual(0.6 * TICKS_PER_SECOND);
    expect(first - called).toBeLessThanOrEqual(1.6 * TICKS_PER_SECOND + 1);

    // 20 s later the call still counts.
    expect(evaluateAtWake(twin, heard)).toBe("distress");
    expect(twin.state.tick).toBe(wakeTickAfter(first, 20));
    expect(port.calls).toHaveLength(2);
    expect(station.alert).toBe(YELLOW);

    // 40 s after the first, the call has expired; the station's group holds
    // the patrol its start launched, so the calm step launches none.
    expect(evaluateAtWake(twin, heard)).toBe("calm");
    expect(port.calls).toHaveLength(2);
    expect(station.alert).toBe(GREEN);
    expect(station.target).toBe(aggressor.id);
    expect(station.distress).toBeUndefined();
    expect(station.wakeAt).toBe(wakeTickAfter(twin.state.tick, 60));
  });

  it("should hear its own help request in the world step, so the aggressor becomes a defence target", () => {
    // Arrange
    const twin = stationTwin();
    const { aggressor, sender } = distressPair(twin);
    const station = twin.world.station;
    eventToStation(twin, contextOf(twin, {}), {
      name: "distressMessageReceived",
      a: aggressor.id,
      b: sender.id,
    });
    const wake = station.wakeAt ?? 0;

    // Act
    while (twin.state.tick <= wake) twin.step();

    // Assert
    expect(station.target).toBe(aggressor.id);
    expect(station.marks).toStrictEqual([aggressor.id]);
    expect(station.alert).toBe(YELLOW);
    expect(twin.world.aiQueue).toStrictEqual([]);
  });
});

describe("the station's help requests (helpRequestReceived, :5972-5987)", () => {
  it.each([GREEN, YELLOW, RED])(
    "should take the enemy as a defence target and the target at alert %i, without a reconsideration",
    (alert) => {
      // Arrange
      const twin = stationTwin();
      const ally = addShip(twin, "police", vec(0, 2_000, 0), "CLASS_POLICE");
      const enemy = addShip(twin, "pirate", vec(0, 4_000, 0));
      const station = twin.world.station;
      station.alert = alert;
      const wake = station.wakeAt;

      // Act
      eventToStation(twin, contextOf(twin, {}), {
        name: "helpRequestReceived",
        a: ally.id,
        b: enemy.id,
      });

      // Assert
      expect(station.marks).toStrictEqual([enemy.id]);
      expect(station.target).toBe(enemy.id);
      expect(station.alert).toBe(alert);
      expect(station.wakeAt).toBe(wake);
    },
  );
});

describe("the way down from red (thinkStation)", () => {
  it("should drop a target beyond 25,600 m, lower to yellow, then to green a reaction later and wait 60 s, launching nothing while its group holds the start's patrol", () => {
    // Arrange
    const twin = stationTwin();
    const far = addShip(twin, "pirate", vec(0, 30_000, 0));
    far.nav.behaviour = "ATTACK_TARGET";
    far.nav.targetId = MAIN_STATION_ID;
    const station = twin.world.station;
    station.alert = RED;
    station.target = far.id;
    station.marks = [far.id];
    station.wakeAt = twin.state.tick;
    const port = recordingPort(twin);
    const ctx = (): StationContext => contextOf(twin, { port });

    // Act and Assert
    expect(evaluateAtWake(twin, ctx)).toBe("fight");
    expect(station.target).toBeUndefined();
    expect(station.marks).toStrictEqual([]);
    expect(station.alert).toBe(YELLOW);
    expect(station.wakeAt).toBe(
      wakeTickAfter(twin.state.tick, reactionSeconds(twin)),
    );
    expect(evaluateAtWake(twin, ctx)).toBe("calm");
    expect(station.alert).toBe(GREEN);
    expect(station.wakeAt).toBe(wakeTickAfter(twin.state.tick, 60));
    expect(port.calls).toStrictEqual([]);
  });

  it.each(["dead", "calm"] as const)(
    "should come down from red in two steps 5 s apart with a %s target, launching nothing while its group holds the start's patrol",
    (state) => {
      // Arrange
      const twin = stationTwin();
      const target = addShip(twin, "pirate", vec(0, 4_000, 0));
      const station = twin.world.station;
      station.alert = RED;
      station.target = target.id;
      station.marks = [target.id];
      station.wakeAt = twin.state.tick;
      if (state === "dead") killEntity(twin.world, target.id);
      const port = recordingPort(twin);
      const ctx = (): StationContext => contextOf(twin, { port });

      // Act and Assert
      expect(evaluateAtWake(twin, ctx)).toBe("fight");
      expect(station.alert).toBe(YELLOW);
      const first = twin.state.tick;
      expect(evaluateAtWake(twin, ctx)).toBe("calm");
      expect(twin.state.tick).toBe(wakeTickAfter(first, 5));
      expect(station.alert).toBe(GREEN);
      expect(port.calls).toStrictEqual([]);
    },
  );
});

describe("the calm step's patrol launch (behaviourStationLaunchPatrol, :3851-3878)", () => {
  it.each([
    { from: GREEN, name: "green" },
    { from: YELLOW, name: "yellow" },
  ])(
    "should ask for one patrol from $name with none in the station's group, and for no second while it waits",
    ({ from }) => {
      // Arrange: the patrol the twin's armed start launched is dead.
      const twin = stationTwin();
      killPatrol(twin);
      const station = twin.world.station;
      station.alert = from;
      const port = recordingPort(twin);
      const ctx = (): StationContext => contextOf(twin, { port });

      // Act and Assert
      expect(evaluateAtWake(twin, ctx)).toBe("calm");
      expect(port.calls).toStrictEqual([["patrol", NO_ENTITY]]);
      expect(station.alert).toBe(GREEN);
      expect(evaluateAtWake(twin, ctx)).toBe("calm");
      expect(port.calls).toStrictEqual([["patrol", NO_ENTITY]]);
    },
  );

  it("should ask for none while a ship of the station's group has the patrol role, behind one that has not", () => {
    // Arrange
    const twin = stationTwin();
    const other = addShip(twin, "trader", vec(0, 2_000, 0));
    other.groupId = STATION_GROUP_ID;
    killPatrol(twin);
    const patrol = addShip(twin, "police-station-patrol", vec(0, 4_000, 0));
    patrol.groupId = STATION_GROUP_ID;
    const port = recordingPort(twin);

    // Act
    const entry = evaluateAtWake(twin, () => contextOf(twin, { port }));

    // Assert
    expect(entry).toBe("calm");
    expect(port.calls).toStrictEqual([]);
  });

  it("should lower its alert and launch nothing without a launch port", () => {
    // Arrange
    const twin = stationTwin();
    killPatrol(twin);
    const station = twin.world.station;
    station.alert = YELLOW;

    // Act
    const entry = evaluateAtWake(twin, () => contextOf(twin, {}));

    // Assert
    expect(entry).toBe("calm");
    expect(station.alert).toBe(GREEN);
    expect(station.pending).toBeUndefined();
  });
});

describe("the station's record under any sequence of events", () => {
  it("should keep the alert 1 to 3, never raise yellow with a target to red, keep its marks unique, live and at most 24, and restore to the same hash", () => {
    fc.assert(
      fc.property(
        fc.array(stationStepArbitrary(), { size: "medium" }),
        (steps) => {
          // Arrange
          const twin = stationTwin();
          const ships = Array.from({ length: SEQUENCE_SHIPS }, (_, i) =>
            addShip(twin, i % 2 === 0 ? "pirate" : "trader", shipOffset(i)),
          );
          const bodies = [PLAYER_ID, ...ships.map((s) => s.id)];
          const station = twin.world.station;

          for (const step of steps) {
            const before = station.alert;
            const ctx = contextOf(twin, {
              random: () => step.draw,
              askGroupForHelp: () => undefined,
            });
            const live = (id: EntityId | undefined): boolean =>
              id !== undefined && ctx.view.isValid(id);
            const heldYellow = before === YELLOW && live(station.target);

            // Act
            applyStationStep(twin, ctx, step, bodies);

            // Assert
            expect(station.alert).toBeGreaterThanOrEqual(GREEN);
            expect(station.alert).toBeLessThanOrEqual(RED);
            if (heldYellow && step.kind !== "kill") {
              expect(station.alert).not.toBe(RED);
            }
            expect(station.marks.length).toBeLessThanOrEqual(24);
            expect(
              [...new Set(station.marks)].sort((a, b) => a - b),
            ).toStrictEqual(station.marks);
            if (step.kind !== "kill") {
              const view = contextOf(twin, {}).view;
              expect(station.marks.every((id) => view.isValid(id))).toBe(true);
            }
          }
          const restored = restoreWorld(
            parseWorldSnapshot(
              JSON.parse(JSON.stringify(snapshotWorld(twin.world))),
            ),
          );
          expect(hashWorld(twin.state, restored)).toBe(
            hashWorld(twin.state, twin.world),
          );
        },
      ),
      { numRuns: 40 },
    );
  });
});

/** The station fixtures of plan 25-06 (`25-06-SUMMARY.md`): 36 recorded situations. */
const STATION_FIXTURES = readdirSync(
  join(process.cwd(), "tests/oracles/ai/fixtures/station"),
)
  .filter((name) => name.endsWith(".json"))
  .map((name) => name.replace(/\.json$/, ""))
  .sort();

describe("the station's recorded situations (oolite-stationAI.js, plan 25-06)", () => {
  it("should hold the 36 fixtures of plan 25-06", () => {
    expect(STATION_FIXTURES).toHaveLength(36);
  });

  it.each(STATION_FIXTURES)("should replay station/%s", (name) => {
    const result = replayStation(loadAiFixture(`station/${name}`));

    expect(result.states, "station states").toStrictEqual(
      result.expectedStates,
    );
    expect(result.entries, "evaluations").toStrictEqual(result.expectedEntries);
    expect(result.decisions, "decisions").toStrictEqual(
      result.expectedDecisions,
    );
    expect(result.events, "events to the station").toStrictEqual(
      result.expectedEvents,
    );
    expect(result.drawsLeft, "draws left over").toBe(0);
    expect(result.unneededExclusions, "exclusions").toStrictEqual([]);
  });
});

// The replay

/** The draw sites of the script's start, which the record does not have. */
const START_DRAW_SITES = [
  "Resources/Scripts/oolite-priorityai.js:1184:",
  "Resources/Scripts/oolite-priorityai.js:578:",
];

/** The cut salvager entry's scan draw (`checkScannerWithPredicate`, AI-14). */
const SCAN_DRAW_SITE = "Resources/Scripts/oolite-priorityai.js:705:";

/** The cut launch of the calm salvager entry (AI-14). */
const CUT_CALLS = ["launchScavenger"];

/** The recorded calls the responder decides; the rest are internal steps. */
const DECISION_CALLS = [
  "setBounty",
  "launchDefenseShip",
  "launchPatrol",
  "requestHelpFromGroup",
];

/** The entry each recorded behaviour belongs to. */
const ENTRY_OF: Readonly<Record<string, string>> = {
  behaviourStationLaunchDefenseShips: "fight",
  behaviourStationRespondToDistressCall: "distress",
  behaviourStationLaunchSalvager: "calm",
  behaviourStationLaunchPatrol: "calm",
};

/** A station state as the trace prints it. */
interface StateLine {
  readonly tick: number;
  readonly alert: number;
  readonly target: EntityId | null;
  readonly marks: readonly EntityId[];
  readonly wakeAt: number;
  readonly distress: readonly [EntityId, EntityId, number] | null;
}

/** What one replay produced, beside what the trace recorded. */
interface StationReplay {
  readonly states: StateLine[];
  readonly expectedStates: StateLine[];
  readonly entries: string[];
  readonly expectedEntries: string[];
  readonly decisions: string[];
  readonly expectedDecisions: string[];
  readonly events: string[];
  readonly expectedEvents: string[];
  readonly drawsLeft: number;
  readonly unneededExclusions: string[];
}

/**
 * Replay one recorded station fixture through the responder: each recorded
 * evaluation (`wake`) through `thinkStation`, each injected engine event
 * through `deliverStationEvent`, with the fixture's facts (`fakeView` at the
 * tick, with the responder's marks over it), its accuracy and its recorded
 * draws; its decisions, `launchPatrol` included, are compared call for call.
 * Two exclusions and one excuse:
 *
 * - the script's start: its draws at `:1184` and `:578`, and the first wake,
 *   which seeds `wakeAt` (production arms it through `startStation`, from its
 *   own "stationstart" stream, so the replay takes none of the start's
 *   recorded draws); the help request of that first evaluation reaches no
 *   handler, since the start sets them after it;
 * - the cut salvager entry: the scan draw at `:705` and `launchScavenger`,
 *   each of which must fall on an evaluation the responder ran as its calm
 *   step;
 * - the salvage excuse (E-374): at a tick that records `launchScavenger` and
 *   no `launchPatrol`, Oolite's evaluation ended in the salvager entry, and
 *   the responder's falls through to the patrol entry, so its patrol decision
 *   there is dropped. An excuse that drops nothing is reported.
 */
function replayStation(fixture: AiFixture): StationReplay {
  const facts = fixture.facts.stations.find((s) => s.isMainStation);
  if (facts?.script === undefined) throw new Error("no main station script");
  const script = facts.script;
  const stationId = facts.id;
  const trace = fixture.trace;
  const firstWake = trace.find((e) => e.type === "wake");
  if (firstWake?.type !== "wake") throw new Error("no recorded evaluation");

  const record: StationRecord = {
    alert: script.alertLevel,
    launched: 0,
    marks: [...script.defenseTargets].sort((a, b) => a - b),
    wakeAt: firstWake.tick,
  };
  if (facts.target !== null) record.target = facts.target;

  // The recorded draws the responder may take, in order.
  const draws: number[] = [];
  const scanDrawTicks: number[] = [];
  const cutCallTicks: number[] = [];
  const startDraws: string[] = [];
  const callsAt = new Map<number, string[]>();
  let tick = 0;
  for (const entry of trace) {
    if ("tick" in entry) tick = entry.tick;
    if (entry.type === "draw") {
      if (entry.site.includes("oolite-priorityai.js:1200:")) {
        throw new Error(
          "a player-role draw at :1200: recorded without the group",
        );
      }
      const start = START_DRAW_SITES.find((site) =>
        entry.site.startsWith(site),
      );
      if (start !== undefined) {
        startDraws.push(start);
        continue;
      }
      if (entry.site.startsWith(SCAN_DRAW_SITE)) {
        scanDrawTicks.push(tick);
        continue;
      }
      draws.push(entry.value);
    }
    if (entry.type === "call") {
      callsAt.set(tick, [...(callsAt.get(tick) ?? []), entry.member]);
      if (CUT_CALLS.includes(entry.member)) cutCallTicks.push(tick);
    }
  }
  // Each tick of the salvage excuse, with the patrol decisions it dropped.
  const excuses = new Map<number, number>();
  for (const [at, calls] of callsAt) {
    if (
      CUT_CALLS.includes("launchScavenger") &&
      calls.includes("launchScavenger") &&
      !calls.includes("launchPatrol")
    ) {
      excuses.set(at, 0);
    }
  }
  let nextDraw = 0;
  const random = (): number => {
    const value = draws[nextDraw];
    if (value === undefined) throw new Error(`a draw too many at tick ${tick}`);
    nextDraw += 1;
    return value;
  };

  // The responder's marks over the fixture's bounties.
  const marked = new Map<EntityId, { value: number; tick: number }>();
  const decisions: string[] = [];
  const events: string[] = [];
  const entries: string[] = [];
  let firstEvaluation = false;
  let view: WorldView = markedView(fixture, 0, marked);
  const ctx: StationContext = {
    get view() {
      return view;
    },
    mark: (target, bits) => {
      const before =
        target === view.playerId
          ? view.playerStanding().legalStatus
          : (view.ship(target)?.bounty ?? 0);
      const value = markOffender(before, bits);
      marked.set(target, { value, tick });
      decisions.push(`setBounty ${String(target)} ${String(value)}`);
    },
    askGroupForHelp: () => {
      const target = record.target;
      if (!firstEvaluation && target !== undefined && view.isValid(target)) {
        deliverStationEvent(record, ctx, {
          to: stationId,
          name: "helpRequestReceived",
          a: stationId,
          b: target,
        });
      }
      decisions.push("requestHelpFromGroup");
    },
    random,
    accuracy: script.accuracy,
    port: {
      launchPolice: (target) => {
        decisions.push(`launchPolice ${String(target)}`);
      },
      launchDefenseShip: () => {
        decisions.push("launchDefenseShip");
        return "queued";
      },
      launchPatrol: () => {
        const dropped = excuses.get(tick);
        if (dropped === undefined) decisions.push("launchPatrol");
        else excuses.set(tick, dropped + 1);
      },
      // The harness's launch adds no ship to the group and queues none.
      patrolQueued: () => false,
    },
    observe: (event) => {
      events.push(eventLine(event.name, [event.a, event.b]));
    },
  };

  const states: StateLine[] = [];
  const expectedStates: StateLine[] = [];
  const expectedDecisions: string[] = [];
  const expectedEvents: string[] = [];
  const expectedEntries: string[] = [];
  const unneeded: string[] = [];
  const distress: [EntityId, EntityId, number | null] = [0, 0, null];
  tick = 0;
  for (const entry of trace) {
    if ("tick" in entry) tick = entry.tick;
    view = markedView(fixture, tick, marked);
    switch (entry.type) {
      case "wake": {
        expect(record.wakeAt, `the wake at ${String(tick)}`).toBe(entry.tick);
        firstEvaluation = entry === firstWake;
        const kind = thinkStation(record, ctx);
        firstEvaluation = false;
        entries.push(`${String(tick)} ${String(kind)}`);
        const calm = kind === "calm";
        if (calm && !scanDrawTicks.includes(tick)) {
          unneeded.push(`no scan draw at the calm step of ${String(tick)}`);
        }
        break;
      }
      case "walk":
        expectedEntries.push(
          `${String(tick)} ${ENTRY_OF[entry.behaviour] ?? entry.behaviour}`,
        );
        break;
      case "event":
        if (entry.to !== stationId) break;
        expectedEvents.push(
          eventLine(aiEventName(entry.name), entry.args.map(refId)),
        );
        if (entry.depth === 0 && entry.from === "engine") {
          deliverStationEvent(record, ctx, {
            to: stationId,
            name: aiEventName(entry.name),
            ...(entry.args[0] === undefined || refId(entry.args[0]) === 0
              ? {}
              : { a: refId(entry.args[0]) }),
            ...(entry.args[1] === undefined || refId(entry.args[1]) === 0
              ? {}
              : { b: refId(entry.args[1]) }),
          });
        }
        break;
      case "call":
        if (entry.member === "setBounty") {
          expectedDecisions.push(
            `setBounty ${String(entry.ship)} ${JSON.stringify(entry.args[0])}`,
          );
        } else if (DECISION_CALLS.includes(entry.member)) {
          expectedDecisions.push(entry.member);
        }
        break;
      case "param":
        if (entry.ship !== stationId) break;
        if (entry.key === "oolite_distressAggressor")
          distress[0] = refId(entry.value);
        if (entry.key === "oolite_distressSender")
          distress[1] = refId(entry.value);
        if (entry.key === "oolite_distressTimestamp") {
          distress[2] = typeof entry.value === "number" ? entry.value : null;
        }
        break;
      case "stationState":
        expectedStates.push({
          tick,
          alert: entry.alertLevel,
          target: entry.target,
          marks: entry.defenseTargets,
          wakeAt: wakeTickOfSeconds(entry.wakeTime),
          distress:
            distress[2] === null
              ? null
              : [
                  distress[0],
                  distress[1],
                  Math.round(distress[2] * TICKS_PER_SECOND),
                ],
        });
        states.push({
          tick,
          alert: record.alert,
          target: record.target ?? null,
          marks: [...record.marks],
          wakeAt: record.wakeAt ?? 0,
          distress:
            record.distress === undefined
              ? null
              : [
                  record.distress.aggressor,
                  record.distress.sender,
                  record.distress.tick,
                ],
        });
        break;
      default:
        break;
    }
  }
  if (startDraws.join(" ") !== START_DRAW_SITES.join(" ")) {
    unneeded.push(`the start draws ${startDraws.join(", ")}`);
  }
  for (const cut of cutCallTicks) {
    if (!entries.includes(`${String(cut)} calm`)) {
      unneeded.push(`a cut launch at ${String(cut)}, not a calm step`);
    }
  }
  for (const [at, dropped] of excuses) {
    if (dropped === 0) {
      unneeded.push(`a patrol excuse at ${String(at)} that dropped nothing`);
    }
  }
  for (const scan of scanDrawTicks) {
    if (!entries.includes(`${String(scan)} calm`)) {
      unneeded.push(`a scan draw at ${String(scan)}, not a calm step`);
    }
  }
  return {
    states,
    expectedStates,
    entries,
    expectedEntries,
    decisions,
    expectedDecisions,
    events,
    expectedEvents,
    drawsLeft: draws.length - nextDraw,
    unneededExclusions: unneeded,
  };
}

/** One event as the replay compares it: its name and its argument ids. */
function eventLine(
  name: string,
  args: readonly (EntityId | undefined)[],
): string {
  const ids = args.map((id) => String(id ?? 0)).filter((id) => id !== "0");
  return `${name}(${ids.join(", ")})`;
}

/** The recorded event name as Wegolite's (`shipBeingAttacked` is `shipAttacked`). */
function aiEventName(name: string): AiEvent["name"] {
  switch (name) {
    case "shipBeingAttacked":
      return "shipAttacked";
    case "offenceCommittedNearby":
    case "distressMessageReceived":
    case "helpRequestReceived":
    case "shipTargetLost":
      return name;
    default:
      throw new Error(`no injected station event ${name}`);
  }
}

/**
 * The fixture's view at `tick` with the responder's marks over its bounties:
 * a mark stands until a recorded change of that ship's bounty comes after it.
 * The station's group is the facts group the recorded main station leads.
 */
function markedView(
  fixture: AiFixture,
  tick: number,
  marked: ReadonlyMap<EntityId, { value: number; tick: number }>,
): WorldView {
  const base = fakeView(fixture, tick);
  const markOf = (id: EntityId): number | undefined => {
    const mark = marked.get(id);
    if (mark === undefined) return undefined;
    const changed = fixture.changes.some(
      (c) =>
        c.ship === id &&
        c.bounty !== undefined &&
        c.tick > mark.tick &&
        c.tick <= tick,
    );
    return changed ? undefined : mark.value;
  };
  const stationGroup = fixture.facts.groups.find(
    ({ leader }) => leader === base.mainStation(),
  );
  return {
    ...base,
    groupMembers: (group) =>
      base.groupMembers(
        group === STATION_GROUP_ID && stationGroup !== undefined
          ? stationGroup.id
          : group,
      ),
    ship: (id) => {
      const ship = base.ship(id);
      const mark = markOf(id);
      return ship === undefined || mark === undefined
        ? ship
        : { ...ship, bounty: mark };
    },
    playerStanding: () => {
      const standing = base.playerStanding();
      const mark = markOf(base.playerId);
      return mark === undefined ? standing : { ...standing, legalStatus: mark };
    },
  };
}

// Helpers

/** The Lave twin without its populated ships, the player at rest. */
function emptyTwin(): AiWorldTwin {
  const twin = aiWorldTwin({
    arrange: (world) => {
      for (const entity of [...world.store.live]) killEntity(world, entity.id);
    },
  });
  twin.state.speed = 0;
  twin.state.dockArmed = true; // clear of the dock it launched from
  return twin;
}

/** The main station's position. */
function stationAt(twin: AiWorldTwin): Vec3 {
  return twin.layout.station.position;
}

/** An empty twin with the player `STAND_OFF` from the station, facing it. */
function stationTwin(): AiWorldTwin {
  const twin = emptyTwin();
  twin.state.position = add(stationAt(twin), STAND_OFF);
  twin.state.orientation = quatFromUnitVectors(vec(0, 0, -1), vec(-1, 0, 0));
  settle(twin);
  return twin;
}

/** Kill the patrol the twin's armed start launched. */
function killPatrol(twin: AiWorldTwin): void {
  const patrols = twin.world.store.live.filter(
    ({ role }) => role === "police-station-patrol",
  );
  expect(patrols).toHaveLength(1);
  for (const { id } of patrols) killEntity(twin.world, id);
  commitWorld(twin.world);
}

/** `reconsiderNow`'s delay for the twin's station. */
function reactionSeconds(twin: AiWorldTwin): number {
  return 0.1 + (10 - stationAccuracy(twin.world)) / 10;
}

/** Step the twin idle until its new ships have thought (`SETTLE_TICKS`). */
function settle(twin: AiWorldTwin): void {
  for (let i = 0; i < SETTLE_TICKS; i += 1) twin.step();
}

/** One idle second: the pulse laser is ready again. */
function recharge(twin: AiWorldTwin): void {
  for (let i = 0; i < TICKS_PER_SECOND; i += 1) twin.step();
}

/** A lone Viper with the police tree at `at`. */
function addPolice(twin: AiWorldTwin, at: Vec3): Entity {
  return spawn(twin, {
    at,
    key: "viper",
    role: "police",
    scanClass: "CLASS_POLICE",
    ai: createPriorityAi("police", twin.state.tick),
  });
}

/** What an attacker of the station is. */
interface AttackerFacts {
  readonly bounty?: number;
  readonly scanClass?: ScanClass;
  /** From 3 km off the station on -X. */
  readonly offset?: Vec3;
}

/** An inert ship 3 km from the station that attacks it, with no AI. */
function addAttacker(twin: AiWorldTwin, facts: AttackerFacts): Entity {
  const ship = spawn(twin, {
    at: add(
      add(stationAt(twin), vec(-3_000, 0, 0)),
      facts.offset ?? vec(0, 0, 0),
    ),
    key: "cobra3-trader",
    role: "trader",
    scanClass: facts.scanClass ?? "CLASS_NEUTRAL",
    ai: null,
  });
  ship.bounty = facts.bounty ?? 0;
  ship.nav.targetId = MAIN_STATION_ID;
  ship.nav.behaviour = "ATTACK_TARGET";
  return ship;
}

/** What `spawn` makes. */
interface SpawnFacts {
  readonly at: Vec3;
  readonly key: string;
  readonly role: string;
  readonly scanClass: ScanClass;
  readonly ai: Entity["ai"];
}

/** Spawn a ship of the committed record `key` at `at`. */
function spawn(twin: AiWorldTwin, facts: SpawnFacts): Entity {
  const record = twin.content.records.find((entry) => entry.key === facts.key);
  if (record === undefined) throw new Error(`no record ${facts.key}`);
  const result = spawnEntity(
    twin.world,
    {
      kind: "ship",
      specKey: record.key,
      scanClass: facts.scanClass,
      position: facts.at,
      orientation: identity(),
      radius: record.radius,
      speed: 0,
      ai: facts.ai,
      maxEnergy: record.maxEnergy,
      energyRechargeRate: 0,
      role: facts.role,
    },
    twin.state.tick,
  );
  if (!result.ok) throw new Error(`the ship was refused: ${result.reason}`);
  return result.entity;
}

/** A laser record from `source` on `target`. */
function laser(
  twin: AiWorldTwin,
  source: EntityId,
  target: EntityId,
): HitRecord {
  const from =
    source === PLAYER_ID
      ? twin.state.position
      : (twin.world.store.get(source)?.position ?? stationAt(twin));
  return {
    kind: "laser",
    target,
    source,
    amount: 1,
    sourcePosition: { ...from },
  };
}

/** Resolve `records` as the tick's ledger, with no shot, as `stepSim` would. */
function resolveHits(
  twin: AiWorldTwin,
  records: readonly HitRecord[],
  stationRandom?: () => number,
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
    undefined,
    undefined,
    records,
    npcStepFactsFor(twin.options, twin.combat),
    stationRandom,
  );
}

/** An inert ship near the station that attacks nothing: its hit is a stray one. */
function addStray(twin: AiWorldTwin, offset: Vec3): Entity {
  const stray = addAttacker(twin, { offset });
  stray.nav.targetId = 0;
  stray.nav.behaviour = "IDLE";
  return stray;
}

/**
 * A launch port that writes down each decision as `[kind, target]` and queues
 * nothing. A patrol waits when it wrote one down or `twin`'s queue holds one,
 * as the armed start's may.
 */
function recordingPort(twin: AiWorldTwin): StationLaunchPort & {
  readonly calls: [string, EntityId][];
} {
  const calls: [string, EntityId][] = [];
  return {
    calls,
    launchPolice: (target) => {
      calls.push(["police", target]);
    },
    launchDefenseShip: (target) => {
      calls.push(["defence", target]);
      return "queued";
    },
    launchPatrol: () => {
      calls.push(["patrol", NO_ENTITY]);
    },
    patrolQueued: () =>
      calls.some(([kind]) => kind === "patrol") ||
      (twin.world.station.pending ?? []).some(({ kind }) => kind === "patrol"),
  };
}

/** Draws that answer `values` in order and fail when one more is taken. */
function scripted(values: readonly number[]): () => number {
  let next = 0;
  return () => {
    const value = values[next];
    if (value === undefined) throw new Error("a draw too many");
    next += 1;
    return value;
  };
}

/** The station's world context at the twin's tick, with `extra` over it. */
function contextOf(
  twin: AiWorldTwin,
  extra: Partial<StationContext>,
): StationContext {
  const facts = npcStepFactsFor(twin.options, twin.combat);
  const view = stepView(
    twin.world,
    twin.state,
    twin.layout,
    facts.playerLaw,
    facts,
  );
  return {
    ...worldStationContext(twin.world, view, facts.playerLaw, scripted([])),
    ...extra,
  };
}

/** One event to the twin's station handlers. */
function eventToStation(
  twin: AiWorldTwin,
  ctx: StationContext,
  event: Omit<AiEvent, "to">,
): void {
  deliverStationEvent(twin.world.station, ctx, {
    to: MAIN_STATION_ID,
    ...event,
  });
}

/** The script's mark on a distress call's aggressor (`bounty | 8`, `:5991`). */
const INNOCENT_ATTACKED = 8;

/** The ships of a random sequence: more than the 24 defence targets Oolite keeps. */
const SEQUENCE_SHIPS = 28;

/** An inert, idle ship of `role` at `offset` from 3 km off the station on -X. */
function addShip(
  twin: AiWorldTwin,
  role: string,
  offset: Vec3,
  scanClass: ScanClass = "CLASS_NEUTRAL",
): Entity {
  return spawn(twin, {
    at: add(add(stationAt(twin), vec(-3_000, 0, 0)), offset),
    key: "cobra3-trader",
    role,
    scanClass,
    ai: null,
  });
}

/** A clean trader calling for help and the pirate, of `scanClass`, that attacks it. */
function distressPair(
  twin: AiWorldTwin,
  scanClass: ScanClass = "CLASS_NEUTRAL",
): { readonly aggressor: Entity; readonly sender: Entity } {
  const sender = addShip(twin, "trader", vec(0, 2_000, 0));
  const aggressor = addShip(twin, "pirate", vec(0, 4_000, 0), scanClass);
  aggressor.nav.targetId = sender.id;
  aggressor.nav.behaviour = "ATTACK_TARGET";
  return { aggressor, sender };
}

/**
 * The twin's station context with `port`, whose help request comes back to
 * the station at once, as the world's drain after its evaluation delivers it.
 */
function respondingContext(
  twin: AiWorldTwin,
  port: StationLaunchPort,
): StationContext {
  const ctx: StationContext = contextOf(twin, {
    port,
    askGroupForHelp: () => {
      const target = twin.world.station.target;
      if (target === undefined) return;
      eventToStation(twin, ctx, {
        name: "helpRequestReceived",
        a: MAIN_STATION_ID,
        b: target,
      });
    },
  });
  return ctx;
}

/** Move the twin's clock to the station's wake and evaluate it there. */
function evaluateAtWake(
  twin: AiWorldTwin,
  context: () => StationContext,
): ReturnType<typeof thinkStation> {
  const wake = twin.world.station.wakeAt;
  if (wake === undefined) throw new Error("no wake pending");
  twin.state.tick = wake;
  return thinkStation(twin.world.station, context());
}

/** The offset of the `i`-th ship of a random sequence: some beyond the scanner. */
function shipOffset(i: number): Vec3 {
  return vec(0, 1_000 * (i + 1), 0);
}

/** One step of a random station sequence. */
interface StationStep {
  readonly kind:
    | "attacked"
    | "offence"
    | "distress"
    | "help"
    | "lost"
    | "think"
    | "hit"
    | "kill";
  readonly who: number;
  readonly other: number;
  readonly draw: number;
}

function stationStepArbitrary(): fc.Arbitrary<StationStep> {
  return fc.record({
    kind: fc.constantFrom(
      "attacked",
      "offence",
      "distress",
      "help",
      "lost",
      "think",
      "hit",
      "kill",
    ),
    who: fc.nat(),
    other: fc.nat(),
    draw: fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }),
  });
}

/** Apply `step` to the twin's station, the bodies picked from `bodies` by index. */
function applyStationStep(
  twin: AiWorldTwin,
  ctx: StationContext,
  step: StationStep,
  bodies: readonly EntityId[],
): void {
  const who = bodies[step.who % bodies.length] ?? PLAYER_ID;
  const other = bodies[step.other % bodies.length] ?? PLAYER_ID;
  const station = twin.world.station;
  switch (step.kind) {
    case "attacked":
      eventToStation(twin, ctx, { name: "shipAttacked", a: who });
      return;
    case "offence":
      eventToStation(twin, ctx, {
        name: "offenceCommittedNearby",
        a: who,
        b: other,
      });
      return;
    case "distress":
      eventToStation(twin, ctx, {
        name: "distressMessageReceived",
        a: who,
        b: other,
      });
      return;
    case "help":
      eventToStation(twin, ctx, {
        name: "helpRequestReceived",
        a: other,
        b: who,
      });
      return;
    case "lost":
      eventToStation(twin, ctx, {
        name: "shipTargetLost",
        ...(station.target === undefined ? {} : { a: station.target }),
      });
      return;
    case "think":
      thinkStation(station, ctx);
      return;
    case "hit":
      hitMainStation(station, ctx, who);
      return;
    case "kill":
      if (who !== PLAYER_ID) killEntity(twin.world, who);
      commitWorld(twin.world);
      return;
  }
}

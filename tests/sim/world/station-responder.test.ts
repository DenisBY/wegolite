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

import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import { TICKS_PER_SECOND, wakeTickAfter } from "../../../src/sim/ai/time.js";
import type { HitRecord } from "../../../src/sim/combat/ledger.js";
import { resolveShots } from "../../../src/sim/combat/step.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { add, identity, quatFromUnitVectors, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { npcStepFactsFor } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import {
  MAIN_STATION_ID,
  PLAYER_ID,
} from "../../../src/sim/world/ids.js";
import type { EntityId, ScanClass } from "../../../src/sim/world/ids.js";
import { stationAccuracy } from "../../../src/sim/world/threat.js";
import { killEntity, spawnEntity } from "../../../src/sim/world/world.js";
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
    const events = resolveHits(twin, [
      laser(twin, friend.id, MAIN_STATION_ID),
    ]);

    // Assert
    expect(friend.bounty).toBe(0);
    expect(twin.world.station.alert).toBe(GREEN);
    expect(twin.world.station.target).toBeUndefined();
    expect(twin.world.station.marks).toStrictEqual([]);
    expect(events.filter(({ kind }) => kind === "aiFaulted")).toStrictEqual(
      [],
    );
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
    at: add(add(stationAt(twin), vec(-3_000, 0, 0)), facts.offset ?? vec(0, 0, 0)),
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
  return { kind: "laser", target, source, amount: 1, sourcePosition: { ...from } };
}

/** Resolve `records` as the tick's ledger, with no shot, as `stepSim` would. */
function resolveHits(
  twin: AiWorldTwin,
  records: readonly HitRecord[],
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
  );
}

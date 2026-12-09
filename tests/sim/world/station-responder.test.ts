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
import { MAIN_STATION_ID, PLAYER_ID } from "../../../src/sim/world/ids.js";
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
    const port = recordingPort();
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
    const port = recordingPort();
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
      const port = recordingPort();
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
      const port = recordingPort();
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
    const port = recordingPort();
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
      ...(withPort ? { port: recordingPort() } : {}),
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

      hitMainStation(station, ctx, stray.id);
      eventToStation(twin, ctx, { name: "shipAttacked", a: stray.id });

      expect(station.wakeAt).toBeUndefined();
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

/** A launch port that writes down each decision as `[kind, target]`. */
function recordingPort(): StationLaunchPort & {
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
    },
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

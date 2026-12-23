// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The station record's four optional fields (plan 25-12): `target` (Oolite's
 * `primaryTarget` of the station), `distress` (the remembered call: aggressor,
 * sender and tick), `wakeAt` (the next evaluation) and `pending` (the launch
 * queue, at most 8). Each is absent at rest and omitted from the hash and the
 * snapshot exactly when absent, so a calm world hashes as before.
 *
 * The view answers the station as Oolite's scripts read it:
 * `station.alertCondition` is the raw level (`OOJSStation.m:250-251`),
 * `hasHostileTarget` needs a target and a yellow or red level
 * (`StationEntity.m:1110-1113`), the defence targets are the record's marks,
 * and a ship of the station's group reads red while the station fights
 * strictly within the scanner range (`ShipEntity.m:12911-12920`).
 */

import { isDeepStrictEqual } from "node:util";

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import { configurationAcquireCombatTarget } from "../../../src/sim/ai/priority/configurations.js";
import { friendlyStation } from "../../../src/sim/ai/priority/helpers.js";
import { writeConstructorState } from "../../../src/sim/ai/priority/state.js";
import type { AiContext } from "../../../src/sim/ai/types.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { add, identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { createShipControl } from "../../../src/sim/world/control-impl.js";
import type { SpawnInit } from "../../../src/sim/world/entity.js";
import { ensureStationGroup } from "../../../src/sim/world/group-members.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLAYER_ID,
  STATION_GROUP_ID,
  WITCHPOINT_BUOY_ID,
} from "../../../src/sim/world/ids.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import { MAX_STATION_PENDING } from "../../../src/sim/world/limits.js";
import { MAX_ESCORTS } from "../../../src/sim/world/population/escorts.js";
import { REPOP_GATE_COUNT } from "../../../src/sim/world/population/repop-streams.js";
import { sanitizeStation } from "../../../src/sim/world/sanitize.js";
import {
  hashWorld,
  serializeStation,
} from "../../../src/sim/world/serialize.js";
import {
  parseWorldSnapshot,
  restoreWorld,
  snapshotWorld,
} from "../../../src/sim/world/snapshot.js";
import { createWorldView } from "../../../src/sim/world/view-impl.js";
import type { WorldView } from "../../../src/sim/world/view.js";
import {
  STATION_PENDING_ROLES,
  STATION_TARGETED_KINDS,
  createStationRecord,
  createWorld,
  isPristineStation,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type {
  StationPending,
  StationRecord,
  World,
} from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout } = laveFixture();
const SCANNER_RANGE = 25_600;

describe("the station record's optional fields", () => {
  it("should be absent on a new station, which stays pristine", () => {
    // Arrange
    const station = createStationRecord();

    // Act
    const keys = Object.keys(station);

    // Assert
    expect(keys).toEqual(["alert", "launched", "marks"]);
    expect(isPristineStation(station)).toBe(true);
  });

  it("should make the station not pristine while any of them is present", () => {
    // Arrange
    const stations: StationRecord[] = [
      { ...createStationRecord(), target: 101 },
      {
        ...createStationRecord(),
        distress: { aggressor: 101, sender: 102, tick: 40 },
      },
      { ...createStationRecord(), wakeAt: 0 },
      {
        ...createStationRecord(),
        pending: [{ kind: "defence", role: "police", target: 101 }],
      },
    ];

    // Act
    const pristine = stations.map(isPristineStation);

    // Assert
    expect(pristine).toEqual([false, false, false, false]);
  });
});

describe("serializeStation", () => {
  it("should print a record without the new fields exactly as before", () => {
    // Arrange
    const station = { alert: 3, launched: 2, marks: [101, 102] };

    // Act
    const line = serializeStation(station);

    // Assert
    expect(line).toBe("station:3,2,101/102");
  });

  it("should change the hash of a calm world by a target alone", () => {
    // Arrange
    const calm = createWorld(25_12);
    const targeted = createWorld(25_12);
    targeted.station.target = PLAYER_ID;

    // Act
    const before = hashOf(calm);
    const after = hashOf(targeted);

    // Assert
    expect(after).not.toBe(before);
  });

  it("should always print equal text for equal records and different text otherwise", () => {
    fc.assert(
      fc.property(stationArb(), stationArb(), (a, b) => {
        // Arrange
        const same = isDeepStrictEqual(a, b);

        // Act
        const equalText = serializeStation(a) === serializeStation(b);

        // Assert
        expect(equalText).toBe(same);
      }),
      { numRuns: 500 },
    );
  });
});

describe("the station record through the snapshot", () => {
  it("should write no key for an absent field", () => {
    // Arrange
    const world = createWorld(25_12);
    world.station.alert = 2;

    // Act
    const station = stationSnapshotOf(world);

    // Assert
    expect(station).toEqual({ alert: 2, launched: 0, marks: [] });
  });

  it("should read an empty launch queue as absent", () => {
    // Arrange
    const snapshot = jsonOf(createWorld(25_12));
    snapshot["station"] = { alert: 1, launched: 0, marks: [], pending: [] };

    // Act
    const restored = restoreWorld(parseWorldSnapshot(snapshot));

    // Assert
    expect(Object.hasOwn(restored.station, "pending")).toBe(false);
  });

  it.each([
    ["a target that is no id", { target: "101" }, "station.target"],
    ["a target below the player", { target: 0 }, "station.target"],
    ["a target above uint32", { target: 2 ** 32 }, "station.target"],
    [
      "a distress call without its tick",
      { distress: { aggressor: 101, sender: 102 } },
      "station.distress.tick",
    ],
    [
      "a distress call with another key",
      { distress: { aggressor: 101, sender: 102, tick: 1, why: 1 } },
      "station.distress",
    ],
    ["a negative wake tick", { wakeAt: -1 }, "station.wakeAt"],
    ["a queue that is no list", { pending: {} }, "station.pending"],
    [
      "a ninth queued launch",
      {
        pending: Array.from({ length: MAX_STATION_PENDING + 1 }, () => ({
          kind: "police",
          role: "police",
          target: 101,
        })),
      },
      "station.pending",
    ],
    [
      "an unknown launch kind",
      { pending: [{ kind: "salvager", role: "police", target: 101 }] },
      "station.pending[0].kind",
    ],
    [
      "an unknown launch role",
      { pending: [{ kind: "police", role: "hunter", target: 101 }] },
      "station.pending[0].role",
    ],
  ])("should refuse %s, naming the field", (_name, fields, path) => {
    // Arrange
    const snapshot = jsonOf(createWorld(25_12));
    snapshot["station"] = { alert: 1, launched: 0, marks: [], ...fields };

    // Act
    const parse = (): unknown => parseWorldSnapshot(snapshot);

    // Assert
    expect(parse).toThrow(`snapshot.${path}`);
  });

  it("should always round-trip a record with its hash", () => {
    fc.assert(
      fc.property(stationArb(), (station) => {
        // Arrange
        const world = createWorld(25_12);
        world.station = structuredClone(station);
        const before = hashOf(world);

        // Act
        const restored = roundTrip(world);

        // Assert
        expect(restored.station).toEqual(station);
        expect(hashOf(restored)).toBe(before);
      }),
    );
  });
});

describe("sanitizeStation and the optional fields", () => {
  it("should keep valid fields and count no repair", () => {
    fc.assert(
      fc.property(stationArb(), (station) => {
        // Arrange
        const world = createWorld(25_12);
        world.station = structuredClone(station);

        // Act
        const repairs = sanitizeStation(world);

        // Assert
        expect(repairs).toBe(0);
        expect(world.station).toEqual(station);
      }),
    );
  });

  it("should remove an empty launch queue without a repair", () => {
    // Arrange
    const world = createWorld(25_12);
    world.station.pending = [];

    // Act
    const repairs = sanitizeStation(world);

    // Assert
    expect(repairs).toBe(0);
    expect(Object.hasOwn(world.station, "pending")).toBe(false);
  });

  it.each([
    ["target", { target: Number.NaN }],
    ["distress", { distress: { aggressor: 101, sender: 102 } }],
    [
      "distress",
      {
        distress: Object.defineProperties([], {
          aggressor: { value: 101 },
          sender: { value: 102 },
          tick: { value: 1 },
        }),
      },
    ],
    ["wakeAt", { wakeAt: 1.5 }],
    [
      "pending",
      { pending: [{ kind: "salvager", role: "police", target: 101 }] },
    ],
  ])("should remove a malformed %s and count one repair", (key, fields) => {
    // Arrange
    const world = createWorld(25_12);
    Object.assign(world.station, fields);

    // Act
    const repairs = sanitizeStation(world);

    // Assert
    expect(repairs).toBe(1);
    expect(Object.hasOwn(world.station, key)).toBe(false);
  });
});

describe("the view of the main station", () => {
  it("should answer the raw alert level, green for a pristine record", () => {
    // Arrange
    const world = createWorld(25_12);

    // Act
    const alert = viewOf(world).alertCondition(MAIN_STATION_ID);

    // Assert
    expect(alert).toBe(1);
  });

  it("should answer the record's target while it is valid, and none once it is gone", () => {
    // Arrange
    const world = createWorld(25_12);
    const aggressor = spawnShip(world, layout.station.position);
    world.station.target = aggressor;
    const live = viewOf(world).stationTarget();
    const entity = world.store.get(aggressor);
    if (entity === undefined) throw new Error("no aggressor");
    entity.dead = true;

    // Act
    const gone = viewOf(world).stationTarget();

    // Assert
    expect(live).toBe(aggressor);
    expect(gone).toBe(NO_ENTITY);
  });

  it("should answer the marks as the defence targets, whatever their bounty", () => {
    // Arrange
    const world = createWorld(25_12);
    const clean = spawnShip(world, layout.station.position, { bounty: 0 });
    const wanted = spawnShip(world, layout.station.position, { bounty: 60 });
    world.station.marks = [clean, wanted];

    // Act
    const targets = viewOf(world).defenseTargets(MAIN_STATION_ID);

    // Assert
    expect(targets).toEqual([clean, wanted]);
  });

  it("should still answer yellow for a live buoy", () => {
    // Arrange
    const world = createWorld(25_12);
    world.station.alert = 3;

    // Act
    const alert = viewOf(world).alertCondition(WITCHPOINT_BUOY_ID);

    // Assert
    expect(alert).toBe(2);
  });

  it("should always answer the raw level, and a hostile target only with a target at yellow or red", () => {
    fc.assert(
      fc.property(fc.constantFrom(1, 2, 3), fc.boolean(), (alert, targeted) => {
        // Arrange
        const world = createWorld(25_12);
        const aggressor = spawnShip(world, layout.station.position);
        world.station.alert = alert;
        if (targeted) world.station.target = aggressor;
        const view = viewOf(world);

        // Act
        const condition = view.alertCondition(MAIN_STATION_ID);
        const hostile = view.hasHostileTarget(MAIN_STATION_ID);

        // Assert
        expect(condition).toBe(alert);
        expect(hostile).toBe(targeted && alert >= 2);
      }),
    );
  });
});

describe("the player's hostile target in the station", () => {
  it("should be true only while the station targets the player at yellow or red", () => {
    fc.assert(
      fc.property(fc.constantFrom(1, 2, 3), fc.boolean(), (alert, atPlayer) => {
        // Arrange
        const world = createWorld(25_12);
        const other = spawnShip(world, offset(1_000));
        world.station.alert = alert;
        world.station.target = atPlayer ? PLAYER_ID : other;
        const player = initFlightState(layout);
        player.mode = "inFlight";
        const view = createWorldView(world, player, layout, 0, undefined, {
          playerIdentTarget: MAIN_STATION_ID,
        });

        // Act
        const hostile = view.hasHostileTarget(PLAYER_ID);

        // Assert
        expect(hostile).toBe(atPlayer && alert >= 2);
      }),
    );
  });
});

describe("the alert of a ship in the station's group", () => {
  it("should read red while the station fights within the scanner range", () => {
    // Arrange
    const world = fightingStation(3);
    const patrol = spawnShip(world, offset(1_000), {
      groupId: STATION_GROUP_ID,
    });

    // Act
    const alert = viewOf(world).alertCondition(patrol);

    // Assert
    expect(alert).toBe(3);
  });

  it.each([
    ["the station is green", 1, 1_000],
    ["the station has no target", 3, 1_000],
    ["the station is exactly at the scanner range", 3, SCANNER_RANGE],
  ])("should read yellow when %s", (name, alert, distance) => {
    // Arrange
    const world = fightingStation(alert);
    if (name === "the station has no target") delete world.station.target;
    const patrol = spawnShip(world, offset(distance), {
      groupId: STATION_GROUP_ID,
    });
    // The sum is exact, so the distance is exactly `distance`.
    expect(offset(distance).x - layout.station.position.x).toBe(distance);

    // Act
    const condition = viewOf(world).alertCondition(patrol);

    // Assert
    expect(condition).toBe(2);
  });
});

describe("an AI reading the station's target", () => {
  it("should find the station unfriendly only for the ship it targets at yellow or red", () => {
    // Arrange
    const world = fightingStation(2);
    const aggressor = world.station.target as EntityId;
    const bystander = priorityShip(world, offset(2_000));

    // Act
    const forAggressor = friendlyStation(aiContext(world, aggressor), 3);
    const forBystander = friendlyStation(aiContext(world, bystander), 3);

    // Assert
    expect(forAggressor).toBe(false);
    expect(forBystander).toBe(true);
  });

  it("should leave the station friendly for its target while it is green", () => {
    // Arrange
    const world = fightingStation(1);
    const aggressor = world.station.target as EntityId;

    // Act
    const friendly = friendlyStation(aiContext(world, aggressor), 3);

    // Assert
    expect(friendly).toBe(true);
  });

  it("should let a patrol ship without a target take the target of its fighting station", () => {
    // Arrange
    const world = fightingStation(3);
    const aggressor = world.station.target as EntityId;
    const patrol = priorityShip(world, offset(1_500), {
      groupId: STATION_GROUP_ID,
    });

    // Act
    configurationAcquireCombatTarget(aiContext(world, patrol));

    // Assert
    expect(world.store.get(patrol)?.nav.targetId).toBe(aggressor);
  });
});

// Helpers

/** A record over small domains, so that equal records come up often. */
function stationArb(): fc.Arbitrary<StationRecord> {
  // Plain objects, as in a world: `isDeepStrictEqual` also compares prototypes.
  const plain = { noNullPrototype: true } as const;
  const id = fc.constantFrom(PLAYER_ID, 101, 102, 4_294_967_295);
  const tick = fc.constantFrom(0, 720, 4_294_967_295);
  const role = fc.constantFrom(...STATION_PENDING_ROLES);
  // Every kind of queued launch (plan 26-07); a traffic group needs a live
  // world, so the group round-trips in the codec tests instead.
  const pending: fc.Arbitrary<StationPending> = fc.oneof(
    fc.record(
      {
        kind: fc.constantFrom(...STATION_TARGETED_KINDS),
        role,
        target: id,
      },
      plain,
    ),
    fc.record({ kind: fc.constant("patrol" as const), role }, plain),
    fc.record(
      {
        kind: fc.constant("traffic" as const),
        roll: fc.constantFrom(0, 3, 4_294_967_295),
        gate: fc.constantFrom(0, 17, REPOP_GATE_COUNT - 1),
        member: fc.constantFrom(0, MAX_ESCORTS),
      },
      plain,
    ),
  );
  return fc.record(
    {
      alert: fc.constantFrom(1, 2, 3),
      launched: fc.constantFrom(0, 1),
      marks: fc.constantFrom([], [101], [101, 102]),
      launchBlockedUntil: tick,
      target: id,
      distress: fc.record({ aggressor: id, sender: id, tick }, plain),
      wakeAt: tick,
      pending: fc.array(pending, {
        minLength: 1,
        maxLength: MAX_STATION_PENDING,
      }),
    },
    { ...plain, requiredKeys: ["alert", "launched", "marks"] },
  );
}

/** A world whose station holds a live ship as its target at `alert`. */
function fightingStation(alert: number): World {
  const world = createWorld(25_12);
  ensureStationGroup(world);
  const aggressor = spawnShip(world, offset(3_000));
  world.station.alert = alert;
  world.station.target = aggressor;
  return world;
}

/** The station's position moved `distance` m along +x. */
function offset(distance: number): Vec3 {
  return add(layout.station.position, vec(distance, 0, 0));
}

function spawnShip(
  world: World,
  position: Vec3,
  extra: Partial<SpawnInit> = {},
): EntityId {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "viper",
      scanClass: "CLASS_NEUTRAL",
      position,
      orientation: identity(),
      radius: 35,
      ...extra,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity.id;
}

/** A ship running a started priority AI. */
function priorityShip(
  world: World,
  position: Vec3,
  extra: Partial<SpawnInit> = {},
): EntityId {
  const ai = createPriorityAi("police", 0);
  writeConstructorState(ai, 7_200);
  return spawnShip(world, position, { ai, ...extra });
}

function aiContext(world: World, self: EntityId): AiContext {
  const player = initFlightState(layout);
  const ai = world.store.get(self)?.ai ?? createPriorityAi("trader", 0);
  return {
    self,
    view: createWorldView(world, player, layout),
    ctl: createShipControl(world, self, player.tick),
    ai,
    random: () => 0.5,
  };
}

function viewOf(world: World): WorldView {
  return createWorldView(world, initFlightState(layout), layout);
}

function hashOf(world: World): string {
  return hashWorld(initFlightState(layout), world);
}

function jsonOf(world: World): Record<string, unknown> {
  return JSON.parse(JSON.stringify(snapshotWorld(world))) as Record<
    string,
    unknown
  >;
}

function stationSnapshotOf(world: World): unknown {
  return jsonOf(world)["station"];
}

function roundTrip(world: World): World {
  return restoreWorld(parseWorldSnapshot(jsonOf(world)));
}

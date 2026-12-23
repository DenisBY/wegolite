// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The strip-and-rehash proof of FOUND-23 (D-02, D-09, plan 34-03): the world
 * snapshot moves from version 6 to version 7 once, and every new per-entity
 * field is hashed pristine-omit, so a world that sets none of them hashes
 * byte-identically to version 6.
 *
 * The proof has three parts, each independent of the code under test:
 *  - the pristine text below is the text `v6-hash.test.ts` holds, which is the
 *    pin `v5-hash.test.ts` made before the version-6 bump (copied verbatim,
 *    never regenerated), and `twoShipWorld` still prints it;
 *  - setting one field alone prints exactly its one segment, after the last v6
 *    segment, in the fixed order of `V7_ORDER`;
 *  - deleting the v7 segments from the text reproduces the pristine text.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { initFlightState } from "../../../src/sim/flight/state.js";
import { fnv1a32 } from "../../../src/sim/hash.js";
import { identity, vec } from "../../../src/sim/math.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import { MAX_ENTITIES } from "../../../src/sim/world/ids.js";
import {
  MAX_ECM_BLASTS,
  MAX_ENTITY_MISSILES,
  MAX_UINT32,
  MISSILE_KEYS,
} from "../../../src/sim/world/limits.js";
import type { MissileKey } from "../../../src/sim/world/limits.js";
import {
  hashWorld,
  serializeEntity,
  serializeWorldSection,
} from "../../../src/sim/world/serialize.js";
import {
  parseWorldSnapshot,
  restoreWorld,
  snapshotWorld,
} from "../../../src/sim/world/snapshot.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout } = laveFixture();

/** The fixed order of the v7 segments, after the last v6 one (`facc:`). */
const V7_ORDER = ["mis", "mnx", "ecm"] as const;

type SegmentLabel = (typeof V7_ORDER)[number];

function shipInit(index: number, extra: Partial<SpawnInit> = {}): SpawnInit {
  return {
    kind: "ship",
    specKey: "viper",
    scanClass: "CLASS_NEUTRAL",
    position: vec(100 * (index + 1), -20 * index, 30),
    orientation: identity(),
    radius: 35,
    speed: 12.5,
    ...extra,
  };
}

function spawnOk(world: World, init: SpawnInit): Entity {
  const result = spawnEntity(world, init, 3);
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/**
 * A hand-built two-ship world that sets no v5, v6 or v7 field: a drifting ship
 * with cargo and a plain one (`v6-hash.test.ts`'s helper, verbatim).
 */
function twoShipWorld(): World {
  const world = createWorld(0x1234abcd);
  spawnOk(world, shipInit(0, { cargo: 3, velocity: vec(1.5, 0, -2) }));
  spawnOk(world, shipInit(1));
  return world;
}

/**
 * The pristine world section of `twoShipWorld`, the pin of `v6-hash.test.ts`
 * (itself the HEAD pin of `v5-hash.test.ts`) copied verbatim: a world with no
 * v5, v6 or v7 field set.
 */
const PRISTINE_SECTION = [
  "worldSeed=305441741",
  "nextId=103",
  "rng=805026686",
  "aiDropped=0",
  'e101=ship;CLASS_NEUTRAL;"viper";owner:0;spawn:3;r:35.000000;speed:12.500000;p:100.000000,0.000000,30.000000;q:1.000000,0.000000,0.000000,0.000000;rng:658377868,53225510;nav:IDLE,0,100.000000,0.000000,30.000000,0.000000,12.500000;ai:none;repairs:0;en:200.000000,200.000000,1.000000;steer:rate:0.000000,0.000000,0.000000,0.000000,acc:-100.000000,fr:0.000000,0.000000,po:0,jk:0.000000,0.000000,0.000000,pa:0,es:0,t0,sv:z,ep:0;vel:1.500000,0.000000,-2.000000;cargo:3',
  'e102=ship;CLASS_NEUTRAL;"viper";owner:0;spawn:3;r:35.000000;speed:12.500000;p:200.000000,-20.000000,30.000000;q:1.000000,0.000000,0.000000,0.000000;rng:2846077771,1691758949;nav:IDLE,0,200.000000,-20.000000,30.000000,0.000000,12.500000;ai:none;repairs:0;en:200.000000,200.000000,1.000000;steer:rate:0.000000,0.000000,0.000000,0.000000,acc:-100.000000,fr:0.000000,0.000000,po:0,jk:0.000000,0.000000,0.000000,pa:0,es:0,t0,sv:z,ep:0',
].join("\n");

interface FieldCase {
  readonly name: string;
  readonly label: SegmentLabel;
  /** Set the field away from pristine. */
  readonly apply: (entity: Entity) => void;
  /** The exact text of the one segment it must print. */
  readonly segment: string;
}

const FIELD_CASES: readonly FieldCase[] = [
  {
    name: "one standard missile",
    label: "mis",
    apply: (e) => {
      e.missiles = ["EQ_MISSILE"];
    },
    segment: "mis:EQ_MISSILE",
  },
  {
    name: "one hardened missile",
    label: "mis",
    apply: (e) => {
      e.missiles = ["EQ_HARDENED_MISSILE"];
    },
    segment: "mis:EQ_HARDENED_MISSILE",
  },
  {
    name: "a hardened missile in front of two standard ones",
    label: "mis",
    apply: (e) => {
      e.missiles = ["EQ_HARDENED_MISSILE", "EQ_MISSILE", "EQ_MISSILE"];
    },
    segment: "mis:EQ_HARDENED_MISSILE,EQ_MISSILE,EQ_MISSILE",
  },
  {
    name: "the most missiles",
    label: "mis",
    apply: (e) => {
      e.missiles = Array.from(
        { length: MAX_ENTITY_MISSILES },
        (): MissileKey => "EQ_MISSILE",
      );
    },
    segment: `mis:${Array.from({ length: 32 }, () => "EQ_MISSILE").join(",")}`,
  },
  {
    name: "a next launch at tick 1",
    label: "mnx",
    apply: (e) => {
      e.nextMissileTick = 1;
    },
    segment: "mnx:1",
  },
  {
    name: "a next launch at the last tick",
    label: "mnx",
    apply: (e) => {
      e.nextMissileTick = MAX_UINT32;
    },
    segment: "mnx:4294967295",
  },
  {
    name: "an E.C.M. fitted",
    label: "ecm",
    apply: (e) => {
      e.hasEcm = true;
    },
    segment: "ecm:1",
  },
];

describe("the v7 bounds (FOUND-23)", () => {
  it("should hold as many E.C.M. blasts as entities, so play cannot reach the bound early", () => {
    expect(MAX_ECM_BLASTS).toBe(256);
    expect(MAX_ENTITIES).toBe(256);
    expect(MAX_ECM_BLASTS).toBe(MAX_ENTITIES);
  });

  it("should know exactly the standard and the hardened missile, in that order", () => {
    expect([...MISSILE_KEYS]).toEqual(["EQ_MISSILE", "EQ_HARDENED_MISSILE"]);
    expect(Object.isFrozen(MISSILE_KEYS)).toBe(true);
  });
});

describe("a v7 world that sets no new field hashes as v6 did (FOUND-23, D-02)", () => {
  it("should print the pinned pristine section", () => {
    expect(serializeWorldSection(twoShipWorld())).toBe(PRISTINE_SECTION);
  });

  it("should print no v7 segment label for a pristine entity", () => {
    const world = twoShipWorld();
    for (const entity of world.store.live) {
      const labels = labelsOf(serializeEntity(entity));
      for (const label of V7_ORDER) expect(labels).not.toContain(label);
    }
  });

  it("should spawn with no missile, print no mis: for none and one for a single missile", () => {
    // Arrange
    const world = twoShipWorld();
    const target = world.store.live[1] as Entity;
    const pristineLine = serializeEntity(target);

    // Act
    const spawned = [...target.missiles];
    target.missiles = [];
    const atPristine = serializeEntity(target);
    target.missiles = ["EQ_MISSILE"];
    const oneMissile = serializeEntity(target);

    // Assert
    expect(spawned).toEqual([]);
    expect(atPristine).toBe(pristineLine);
    expect(labelsOf(oneMissile)).toContain("mis");
  });

  it("should spawn with a next launch tick of 0, print no mnx: at 0 and mnx:1 at 1", () => {
    // Arrange
    const world = twoShipWorld();
    const target = world.store.live[1] as Entity;
    const pristineLine = serializeEntity(target);

    // Act
    const spawned = target.nextMissileTick;
    target.nextMissileTick = 0;
    const atPristine = serializeEntity(target);
    target.nextMissileTick = 1;
    const nextTick = serializeEntity(target);

    // Assert
    expect(spawned).toBe(0);
    expect(atPristine).toBe(pristineLine);
    expect(nextTick).toBe(`${pristineLine};mnx:1`);
  });

  it("should spawn without an E.C.M., print no ecm: without one and ecm:1 with one", () => {
    // Arrange
    const world = twoShipWorld();
    const target = world.store.live[1] as Entity;
    const pristineLine = serializeEntity(target);

    // Act
    const spawned = target.hasEcm;
    target.hasEcm = false;
    const atPristine = serializeEntity(target);
    target.hasEcm = true;
    const fitted = serializeEntity(target);

    // Assert
    expect(spawned).toBe(false);
    expect(atPristine).toBe(pristineLine);
    expect(fitted).toBe(`${pristineLine};ecm:1`);
  });

  it("should restore a pristine ship to the pristine load and the same section", () => {
    // Arrange
    const world = twoShipWorld();

    // Act
    const restored = restoreWorld(
      parseWorldSnapshot(
        JSON.parse(JSON.stringify(snapshotWorld(world))) as unknown,
      ),
    );

    // Assert
    expect(
      restored.store.live.map((entity) => [
        entity.missiles,
        entity.nextMissileTick,
        entity.hasEcm,
      ]),
    ).toEqual([
      [[], 0, false],
      [[], 0, false],
    ]);
    expect(serializeWorldSection(restored)).toBe(PRISTINE_SECTION);
  });
});

describe("each v7 field alone prints exactly its segment (strip-and-rehash)", () => {
  it.each(FIELD_CASES.map((c) => [c.name, c] as const))(
    "%s",
    (_name, fieldCase) => {
      // Arrange
      const pristine = twoShipWorld();
      const world = twoShipWorld();
      const target = world.store.live[1] as Entity;
      const pristineLine = serializeEntity(pristine.store.live[1] as Entity);

      // Act
      fieldCase.apply(target);
      const line = serializeEntity(target);

      // Assert
      const printed = segmentsOf(line).filter((segment) =>
        V7_ORDER.some((label) => segment.startsWith(`${label}:`)),
      );
      expect(printed).toEqual([fieldCase.segment]);
      expect(segmentsOf(line).at(-1)).toBe(fieldCase.segment);
      const stripped = strip(line, fieldCase.label);
      expect(stripped).toBe(pristineLine);
      expect(fnv1a32(stripped)).toBe(fnv1a32(pristineLine));
      expect(hashWorld(initFlightState(layout), world)).not.toBe(
        hashWorld(initFlightState(layout), pristine),
      );
    },
  );
});

describe("the v7 segments follow the v6 tail in V7_ORDER", () => {
  it("should print every implemented v7 segment after facc:, in V7_ORDER", () => {
    // Arrange: a ship with the last v5 and the last v6 segment printed.
    const world = twoShipWorld();
    const target = world.store.live[0] as Entity;
    target.lightsActive = true;
    target.fuelAccumulator = 0.5;
    const v6Line = serializeEntity(target);
    const cases = oneCasePerLabel();

    // Act: assign in reverse order, so the text order cannot follow assignment.
    for (const c of [...cases].reverse()) c.apply(target);
    const line = serializeEntity(target);

    // Assert
    const labels = labelsOf(line);
    const facc = labels.indexOf("facc");
    const v7Labels = labels.slice(facc + 1);
    expect(facc).toBe(labelsOf(v6Line).length - 1);
    expect(v7Labels).toEqual(V7_ORDER.filter((l) => v7Labels.includes(l)));
    expect(v7Labels).toEqual(cases.map((c) => c.label));
    // Every v7 entity field is set, so the whole V7_ORDER prints.
    expect(v7Labels).toEqual([...V7_ORDER]);
    expect(stripAll(line)).toBe(v6Line);
  });

  it("should strip a world with every implemented v7 field set back to the pristine section", () => {
    // Arrange
    const world = twoShipWorld();
    for (const entity of world.store.live) {
      for (const c of oneCasePerLabel()) c.apply(entity);
    }

    // Act
    const stripped = serializeWorldSection(world)
      .split("\n")
      .map((line) => (line.startsWith("e") ? stripAll(line) : line))
      .join("\n");

    // Assert
    expect(serializeWorldSection(world)).not.toBe(PRISTINE_SECTION);
    expect(stripped).toBe(PRISTINE_SECTION);
  });
});

describe("the missile load segment (FOUND-23, D-10)", () => {
  it("should hash two loads of the same missiles in another order differently", () => {
    // Arrange
    const first = twoShipWorld();
    const second = twoShipWorld();
    (first.store.live[1] as Entity).missiles = [
      "EQ_MISSILE",
      "EQ_HARDENED_MISSILE",
    ];
    (second.store.live[1] as Entity).missiles = [
      "EQ_HARDENED_MISSILE",
      "EQ_MISSILE",
    ];

    // Act
    const lines = [first, second].map((world) =>
      segmentsOf(serializeEntity(world.store.live[1] as Entity)).at(-1),
    );

    // Assert
    expect(lines).toEqual([
      "mis:EQ_MISSILE,EQ_HARDENED_MISSILE",
      "mis:EQ_HARDENED_MISSILE,EQ_MISSILE",
    ]);
    expect(hashWorld(initFlightState(layout), first)).not.toBe(
      hashWorld(initFlightState(layout), second),
    );
  });

  it("should keep the order of a load from the spawn through the hash, the snapshot and the restore", () => {
    // Arrange
    const load: readonly MissileKey[] = [
      "EQ_HARDENED_MISSILE",
      "EQ_MISSILE",
      "EQ_HARDENED_MISSILE",
      "EQ_MISSILE",
      "EQ_MISSILE",
    ];
    const world = createWorld(0x1234abcd);
    const spawned = spawnOk(world, shipInit(0, { missiles: load }));

    // Act
    const snapshot = snapshotWorld(world);
    const restored = restoreWorld(
      parseWorldSnapshot(JSON.parse(JSON.stringify(snapshot)) as unknown),
    );
    const again = snapshotWorld(restored);

    // Assert
    expect(spawned.missiles).toEqual(load);
    expect(segmentsOf(serializeEntity(spawned)).at(-1)).toBe(
      "mis:EQ_HARDENED_MISSILE,EQ_MISSILE,EQ_HARDENED_MISSILE,EQ_MISSILE,EQ_MISSILE",
    );
    expect(snapshot.entities[0]?.missiles).toEqual(load);
    expect((restored.store.live[0] as Entity).missiles).toEqual(load);
    expect(again).toEqual(snapshot);
    expect(hashWorld(initFlightState(layout), restored)).toBe(
      hashWorld(initFlightState(layout), world),
    );
  });

  it("should leave the entity line pristine exactly when the load is empty, and print it in order otherwise", () => {
    const pristineLine = serializeEntity(
      twoShipWorld().store.live[1] as Entity,
    );
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...MISSILE_KEYS), {
          maxLength: MAX_ENTITY_MISSILES,
        }),
        (missiles) => {
          // Arrange
          const world = createWorld(0x1234abcd);
          spawnOk(world, shipInit(0, { cargo: 3, velocity: vec(1.5, 0, -2) }));
          const target = spawnOk(world, shipInit(1, { missiles }));

          // Act
          const line = serializeEntity(target);

          // Assert
          expect(line === pristineLine).toBe(missiles.length === 0);
          expect(line).toBe(
            missiles.length === 0
              ? pristineLine
              : `${pristineLine};mis:${missiles.join(",")}`,
          );
        },
      ),
      { numRuns: 500 },
    );
  });
});

describe("the next launch tick and the E.C.M. fitting segments (FOUND-23, D-09)", () => {
  it("should print mis:, mnx: and ecm: in that order after every v6 segment", () => {
    // Arrange: every v6 segment printed, on a hulk with a crew.
    const world = twoShipWorld();
    const target = world.store.live[1] as Entity;
    target.temperature = 61;
    target.heatInsulation = 6;
    target.hulk = true;
    target.selfDestructTick = 1202;
    target.escapePodsLaunched = 2;
    target.crew = {
      seed: [12, 200, 7, 0, 255, 99],
      originSystem: 7,
      legalStatus: 64,
      insuranceCredits: 250,
    };
    target.fuelAccumulator = 0.5;

    // Act: the v7 fields in reverse order.
    target.hasEcm = true;
    target.nextMissileTick = 4800;
    target.missiles = ["EQ_MISSILE", "EQ_HARDENED_MISSILE"];
    const labels = labelsOf(serializeEntity(target));

    // Assert
    expect(labels.slice(-10)).toEqual([
      "tmp",
      "ins",
      "hulk",
      "sd",
      "pods",
      "crew",
      "facc",
      "mis",
      "mnx",
      "ecm",
    ]);
    expect(segmentsOf(serializeEntity(target)).slice(-3)).toEqual([
      "mis:EQ_MISSILE,EQ_HARDENED_MISSILE",
      "mnx:4800",
      "ecm:1",
    ]);
  });

  it("should leave the entity line pristine exactly when the next launch tick is 0", () => {
    const pristineLine = serializeEntity(
      twoShipWorld().store.live[1] as Entity,
    );
    fc.assert(
      fc.property(fc.integer({ min: 0, max: MAX_UINT32 }), (tick) => {
        // Arrange
        const world = createWorld(0x1234abcd);
        spawnOk(world, shipInit(0, { cargo: 3, velocity: vec(1.5, 0, -2) }));
        const target = spawnOk(world, shipInit(1, { nextMissileTick: tick }));

        // Act
        const line = serializeEntity(target);

        // Assert
        expect(line === pristineLine).toBe(tick === 0);
      }),
      { numRuns: 500 },
    );
  });
});

describe("a missile in flight needs no field of its own (FOUND-23, D-11)", () => {
  it("should round-trip an entity of kind missile with its owner, target, flown distance, spawn tick and velocity", () => {
    // Arrange: a missile three ticks after its launch by ship 101 at ship 102.
    const world = twoShipWorld();
    const [launcher, victim] = world.store.live as [Entity, Entity];
    const missile = spawnOk(world, {
      kind: "missile",
      specKey: "missile",
      scanClass: "CLASS_MISSILE",
      position: vec(140, 0, 30),
      orientation: identity(),
      radius: 2,
      speed: 750,
      ownerId: launcher.id,
      velocity: vec(0, 0, 740),
    });
    missile.nav.targetId = victim.id;
    missile.odometer = 18.75;
    missile.steer.pitchingOver = true;
    const before = structuredClone(missile);

    // Act
    const restored = restoreWorld(
      parseWorldSnapshot(
        JSON.parse(JSON.stringify(snapshotWorld(world))) as unknown,
      ),
    );

    // Assert
    const copy = restored.store.live[2];
    expect(copy).toEqual(before);
    expect(copy).toMatchObject({
      kind: "missile",
      scanClass: "CLASS_MISSILE",
      specKey: "missile",
      ownerId: 101,
      spawnTick: 3,
      odometer: 18.75,
      velocity: { x: 0, y: 0, z: 740 },
      nav: { targetId: 102 },
      steer: { pitchingOver: true },
      missiles: [],
      nextMissileTick: 0,
      hasEcm: false,
    });
    expect(hashWorld(initFlightState(layout), restored)).toBe(
      hashWorld(initFlightState(layout), world),
    );
    // The missile prints no v7 segment: it holds no load, timer or E.C.M.
    const labels = labelsOf(serializeEntity(missile));
    for (const label of V7_ORDER) expect(labels).not.toContain(label);
  });
});

// Helpers

/** The segments of one entity line (the steering segment holds no `;`). */
function segmentsOf(line: string): string[] {
  return line.split(";");
}

/** The label of every segment of one entity line. */
function labelsOf(line: string): string[] {
  return segmentsOf(line).map((segment) =>
    segment.slice(0, segment.indexOf(":")),
  );
}

/** `line` with the segment labelled `label` removed. */
function strip(line: string, label: string): string {
  return segmentsOf(line)
    .filter((segment) => !segment.startsWith(`${label}:`))
    .join(";");
}

/** `line` with every v7 segment removed. */
function stripAll(line: string): string {
  return V7_ORDER.reduce((text, label) => strip(text, label), line);
}

/** The first field case of each label that has one, in V7_ORDER. */
function oneCasePerLabel(): FieldCase[] {
  return V7_ORDER.flatMap((label) => {
    const first = FIELD_CASES.find((c) => c.label === label);
    return first === undefined ? [] : [first];
  });
}

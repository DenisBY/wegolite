// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The strip-and-rehash proof of FOUND-21 (D-02, D-06, plan 27-02): the world
 * snapshot moves from version 5 to version 6 once, and every new per-entity
 * field is hashed pristine-omit, so a world that sets none of them hashes
 * byte-identically to version 5.
 *
 * The proof has three parts, each independent of the code under test:
 *  - the pristine text below is the text `v5-hash.test.ts` pinned before the
 *    bump (copied verbatim, never regenerated), and `twoShipWorld` still prints
 *    it;
 *  - setting one field alone prints exactly its one segment, after the last v5
 *    segment, in the fixed order of `V6_ORDER`;
 *  - deleting the v6 segments from the text reproduces the pristine text.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { initFlightState } from "../../../src/sim/flight/state.js";
import { fnv1a32 } from "../../../src/sim/hash.js";
import { identity, vec } from "../../../src/sim/math.js";
import type { CrewRecord } from "../../../src/sim/world/crew.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import {
  MAX_ESCAPE_PODS,
  MAX_FUEL_ACCUMULATOR,
  MAX_HEAT_INSULATION,
  MAX_SHIP_TEMPERATURE,
  MIN_HEAT_INSULATION,
} from "../../../src/sim/world/limits.js";
import {
  hashWorld,
  serializeEntity,
  serializeWorldSection,
} from "../../../src/sim/world/serialize.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout } = laveFixture();

/** The fixed order of the v6 segments, after the last v5 one (`lights:`). */
const V6_ORDER = ["tmp", "ins", "hulk", "sd", "pods", "crew", "facc"] as const;

type SegmentLabel = (typeof V6_ORDER)[number];

/** The pristine cabin temperature, `SHIP_MIN_CABIN_TEMP` (`ShipEntity.m:209`). */
const PRISTINE_TEMPERATURE = 60;

/** The pristine heat insulation, `DEFAULT_HEAT_INSULATION` (`ShipEntity.m:697`). */
const PRISTINE_HEAT_INSULATION = 1;

/** The pristine NPC fuel accumulator, Oolite's 1.0 for every ship (`ShipEntity.m:557`). */
const PRISTINE_FUEL_ACCUMULATOR = 1;

/** A rescued trader's crew record and its hash text. */
const CREW: CrewRecord = {
  seed: [12, 200, 7, 0, 255, 99],
  originSystem: 7,
  legalStatus: 64,
  insuranceCredits: 250,
};
const CREW_TEXT = "12.200.7.0.255.99.7.64.250";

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
 * A hand-built two-ship world that sets no v5 or v6 field: a drifting ship with
 * cargo and a plain one (`v5-hash.test.ts`'s helper, verbatim).
 */
function twoShipWorld(): World {
  const world = createWorld(0x1234abcd);
  spawnOk(world, shipInit(0, { cargo: 3, velocity: vec(1.5, 0, -2) }));
  spawnOk(world, shipInit(1));
  return world;
}

/**
 * The pristine world section of `twoShipWorld`, the HEAD pin of
 * `v5-hash.test.ts` copied verbatim: a world with no v5 or v6 field set.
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
  /** The v6 segments the field needs printed before it (a tick needs a hulk). */
  readonly needs?: readonly string[];
}

const FIELD_CASES: readonly FieldCase[] = [
  {
    name: "temperature 61",
    label: "tmp",
    apply: (e) => {
      e.temperature = 61;
    },
    segment: "tmp:61.000000",
  },
  {
    name: "temperature one ulp above 60",
    label: "tmp",
    apply: (e) => {
      e.temperature = PRISTINE_TEMPERATURE + 2 ** -47;
    },
    segment: "tmp:60.000000",
  },
  {
    name: "temperature 0",
    label: "tmp",
    apply: (e) => {
      e.temperature = 0;
    },
    segment: "tmp:0.000000",
  },
  {
    name: "heat insulation 6 (Oolite's courier)",
    label: "ins",
    apply: (e) => {
      e.heatInsulation = 6;
    },
    segment: "ins:6.000000",
  },
  {
    name: "heat insulation one ulp above 1",
    label: "ins",
    apply: (e) => {
      e.heatInsulation = PRISTINE_HEAT_INSULATION + 2 ** -52;
    },
    segment: "ins:1.000000",
  },
  {
    name: "heat insulation at its lower bound",
    label: "ins",
    apply: (e) => {
      e.heatInsulation = MIN_HEAT_INSULATION;
    },
    segment: "ins:0.125000",
  },
  {
    name: "an abandoned hulk",
    label: "hulk",
    apply: (e) => {
      e.hulk = true;
    },
    segment: "hulk:1",
  },
  {
    name: "a self-destruct tick of 1200 on a hulk",
    label: "sd",
    apply: (e) => {
      e.hulk = true;
      e.selfDestructTick = 1200;
    },
    segment: "sd:1200",
    needs: ["hulk:1"],
  },
  {
    name: "a self-destruct tick of 0 on a hulk",
    label: "sd",
    apply: (e) => {
      e.hulk = true;
      e.selfDestructTick = 0;
    },
    segment: "sd:0",
    needs: ["hulk:1"],
  },
  {
    name: "one launched escape pod",
    label: "pods",
    apply: (e) => {
      e.escapePodsLaunched = 1;
    },
    segment: "pods:1",
  },
  {
    name: "the most launched escape pods",
    label: "pods",
    apply: (e) => {
      e.escapePodsLaunched = MAX_ESCAPE_PODS;
    },
    segment: "pods:65",
  },
  {
    name: "a crew record",
    label: "crew",
    apply: (e) => {
      e.crew = { ...CREW, seed: [...CREW.seed] };
    },
    segment: "crew:12.200.7.0.255.99.7.64.250",
  },
  {
    name: "fuel accumulator 0.5 on a ship without injectors",
    label: "facc",
    apply: (e) => {
      e.fuelAccumulator = 0.5;
    },
    segment: "facc:0.500000",
  },
  {
    name: "fuel accumulator one ulp below 1 on a ship without injectors",
    label: "facc",
    apply: (e) => {
      e.fuelAccumulator = PRISTINE_FUEL_ACCUMULATOR - 2 ** -53;
    },
    segment: "facc:1.000000",
  },
  {
    name: "fuel accumulator 0 on a ship without injectors",
    label: "facc",
    apply: (e) => {
      e.fuelAccumulator = 0;
    },
    segment: "facc:0.000000",
  },
];

describe("the held-pod crew suffix of an NPC hold (FOUND-21)", () => {
  it("should print +<crew> after the amount of a scooped pod with crew", () => {
    // Arrange
    const world = twoShipWorld();
    const target = world.store.live[1] as Entity;
    target.holdScooped = [
      { commodity: "slaves", amount: 1, crew: CREW },
      { commodity: "food", amount: 2 },
    ];

    // Act
    const hold = segmentsOf(serializeEntity(target)).find((segment) =>
      segment.startsWith("hold:"),
    );

    // Assert
    expect(hold).toBe('hold:0,"slaves",1+12.200.7.0.255.99.7.64.250,"food",2');
  });

  it("should print a pod without crew as before", () => {
    // Arrange
    const world = twoShipWorld();
    const target = world.store.live[1] as Entity;
    target.holdScooped = [{ commodity: "food", amount: 2 }];

    // Act
    const hold = segmentsOf(serializeEntity(target)).find((segment) =>
      segment.startsWith("hold:"),
    );

    // Assert
    expect(hold).toBe('hold:0,"food",2');
  });

  it("should strip back to the crewless text when the suffix is removed", () => {
    // Arrange
    const withCrew = twoShipWorld();
    const without = twoShipWorld();
    (withCrew.store.live[1] as Entity).holdScooped = [
      { commodity: "slaves", amount: 1, crew: CREW },
    ];
    (without.store.live[1] as Entity).holdScooped = [
      { commodity: "slaves", amount: 1 },
    ];

    // Act
    const line = serializeEntity(withCrew.store.live[1] as Entity);

    // Assert
    expect(line.replace(`+${CREW_TEXT}`, "")).toBe(
      serializeEntity(without.store.live[1] as Entity),
    );
    expect(line).not.toBe(serializeEntity(without.store.live[1] as Entity));
  });
});

describe("a v6 world that sets no new field hashes as v5 did (FOUND-21, D-02)", () => {
  it("should print the pinned pristine section", () => {
    expect(serializeWorldSection(twoShipWorld())).toBe(PRISTINE_SECTION);
  });

  it("should print no v6 segment label for a pristine entity", () => {
    const world = twoShipWorld();
    for (const entity of world.store.live) {
      const labels = labelsOf(serializeEntity(entity));
      for (const label of V6_ORDER) expect(labels).not.toContain(label);
    }
  });

  it("should print no tmp: segment at exactly 60, and one at the next double above", () => {
    // Arrange
    const world = twoShipWorld();
    const target = world.store.live[1] as Entity;
    const pristineLine = serializeEntity(target);
    const next = PRISTINE_TEMPERATURE + 2 ** -47;

    // Act
    target.temperature = PRISTINE_TEMPERATURE;
    const atPristine = serializeEntity(target);
    target.temperature = next;
    const oneUlpOff = serializeEntity(target);

    // Assert
    expect(next).toBeGreaterThan(PRISTINE_TEMPERATURE);
    expect(atPristine).toBe(pristineLine);
    expect(labelsOf(oneUlpOff)).toContain("tmp");
  });
});

describe("each v6 field alone prints exactly its segment (strip-and-rehash)", () => {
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
        V6_ORDER.some((label) => segment.startsWith(`${label}:`)),
      );
      const needs = fieldCase.needs ?? [];
      expect(printed).toEqual([...needs, fieldCase.segment]);
      expect(segmentsOf(line).at(-1)).toBe(fieldCase.segment);
      const stripped = [...needs, fieldCase.segment]
        .map((segment) => segment.slice(0, segment.indexOf(":")))
        .reduce((text, label) => strip(text, label), line);
      expect(stripped).toBe(pristineLine);
      expect(fnv1a32(stripped)).toBe(fnv1a32(pristineLine));
      expect(hashWorld(initFlightState(layout), world)).not.toBe(
        hashWorld(initFlightState(layout), pristine),
      );
    },
  );
});

describe("the v6 segments follow the v5 tail in V6_ORDER", () => {
  it("should print every implemented v6 segment after lights:, in V6_ORDER", () => {
    // Arrange
    const world = twoShipWorld();
    const target = world.store.live[0] as Entity;
    target.bounty = 9;
    target.lightsActive = true;
    const v5Line = serializeEntity(target);
    const cases = oneCasePerLabel();

    // Act: assign in reverse order, so the text order cannot follow assignment.
    for (const c of [...cases].reverse()) c.apply(target);
    const line = serializeEntity(target);

    // Assert
    const labels = labelsOf(line);
    const lights = labels.indexOf("lights");
    const v6Labels = labels.slice(lights + 1);
    expect(v6Labels).toEqual(V6_ORDER.filter((l) => v6Labels.includes(l)));
    expect(v6Labels).toEqual(cases.map((c) => c.label));
    // Every v6 entity field is set, so the whole V6_ORDER prints.
    expect(v6Labels).toEqual([...V6_ORDER]);
    expect(stripAll(line)).toBe(v5Line);
  });

  it("should strip a world with every implemented v6 field set back to the pristine section", () => {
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

describe("a fast-check property over the cabin temperature", () => {
  it("should leave the entity line pristine exactly when the temperature is 60", () => {
    const pristineLine = serializeEntity(
      twoShipWorld().store.live[1] as Entity,
    );
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: MAX_SHIP_TEMPERATURE, noNaN: true }),
        (temperature) => {
          // Arrange
          const world = createWorld(0x1234abcd);
          spawnOk(world, shipInit(0, { cargo: 3, velocity: vec(1.5, 0, -2) }));
          const target = spawnOk(world, shipInit(1, { temperature }));

          // Act
          const line = serializeEntity(target);

          // Assert
          expect(line === pristineLine).toBe(
            temperature === PRISTINE_TEMPERATURE,
          );
        },
      ),
      { numRuns: 500 },
    );
  });
});

describe("the heat insulation segment (FOUND-21, D-14)", () => {
  it("should print ins: right after tmp: when both are set", () => {
    // Arrange
    const world = twoShipWorld();
    const target = world.store.live[1] as Entity;
    target.heatInsulation = 6;
    target.temperature = 61;

    // Act
    const segments = segmentsOf(serializeEntity(target));

    // Assert
    expect(segments.slice(-2)).toEqual(["tmp:61.000000", "ins:6.000000"]);
  });

  it("should spawn with the pristine insulation 1 and print no ins:", () => {
    // Arrange
    const world = createWorld(0x1234abcd);

    // Act
    const target = spawnOk(world, shipInit(1, {}));

    // Assert
    expect(target.heatInsulation).toBe(PRISTINE_HEAT_INSULATION);
    expect(labelsOf(serializeEntity(target))).not.toContain("ins");
  });

  it("should leave the entity line pristine exactly when the insulation is 1", () => {
    const pristineLine = serializeEntity(
      twoShipWorld().store.live[1] as Entity,
    );
    fc.assert(
      fc.property(
        fc.double({
          min: MIN_HEAT_INSULATION,
          max: MAX_HEAT_INSULATION,
          noNaN: true,
        }),
        (heatInsulation) => {
          // Arrange
          const world = createWorld(0x1234abcd);
          spawnOk(world, shipInit(0, { cargo: 3, velocity: vec(1.5, 0, -2) }));
          const target = spawnOk(world, shipInit(1, { heatInsulation }));

          // Act
          const line = serializeEntity(target);

          // Assert
          expect(line === pristineLine).toBe(
            heatInsulation === PRISTINE_HEAT_INSULATION,
          );
        },
      ),
      { numRuns: 500 },
    );
  });
});

describe("the per-ship fuel accumulator segment (D-07, plan 27-03)", () => {
  it("should spawn every NPC at Oolite's 1.0 and print neither inj: nor facc:", () => {
    // Arrange
    const world = createWorld(0x1234abcd);

    // Act
    const target = spawnOk(world, shipInit(1, {}));

    // Assert
    expect(target.hasInjectors).toBe(false);
    expect(target.fuelAccumulator).toBe(PRISTINE_FUEL_ACCUMULATOR);
    const labels = labelsOf(serializeEntity(target));
    expect(labels).not.toContain("inj");
    expect(labels).not.toContain("facc");
  });

  it("should print nothing new for a ship without injectors at exactly 1, and facc: one ulp below", () => {
    // Arrange
    const world = twoShipWorld();
    const target = world.store.live[1] as Entity;
    const pristineLine = serializeEntity(target);
    const below = PRISTINE_FUEL_ACCUMULATOR - 2 ** -53;

    // Act
    target.fuelAccumulator = PRISTINE_FUEL_ACCUMULATOR;
    const atPristine = serializeEntity(target);
    target.fuelAccumulator = below;
    const oneUlpOff = serializeEntity(target);

    // Assert
    expect(below).toBeLessThan(PRISTINE_FUEL_ACCUMULATOR);
    expect(atPristine).toBe(pristineLine);
    expect(labelsOf(oneUlpOff)).toContain("facc");
  });

  it.each([
    [1, "inj:1.000000"],
    [0.5, "inj:0.500000"],
    [0, "inj:0.000000"],
  ])(
    "should print a ship with injectors at %s as the v5 inj: text and never facc:",
    (accumulator, expected) => {
      // Arrange
      const world = twoShipWorld();
      const target = world.store.live[1] as Entity;

      // Act
      target.hasInjectors = true;
      target.fuelAccumulator = accumulator;
      const segments = segmentsOf(serializeEntity(target));

      // Assert
      expect(segments.filter((s) => s.startsWith("inj:"))).toEqual([expected]);
      expect(labelsOf(serializeEntity(target))).not.toContain("facc");
    },
  );

  it("should leave the entity line pristine exactly when a ship without injectors holds 1", () => {
    const pristineLine = serializeEntity(
      twoShipWorld().store.live[1] as Entity,
    );
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: MAX_FUEL_ACCUMULATOR, noNaN: true }),
        (fuelAccumulator) => {
          // Arrange
          const world = createWorld(0x1234abcd);
          spawnOk(world, shipInit(0, { cargo: 3, velocity: vec(1.5, 0, -2) }));
          const target = spawnOk(world, shipInit(1, { fuelAccumulator }));

          // Act
          const line = serializeEntity(target);

          // Assert
          expect(line === pristineLine).toBe(
            fuelAccumulator === PRISTINE_FUEL_ACCUMULATOR,
          );
        },
      ),
      { numRuns: 500 },
    );
  });
});

describe("the abandoned-ship segments (FOUND-21, plan 27-03)", () => {
  it("should print hulk:, sd: and pods: after tmp: and ins: and before crew:", () => {
    // Arrange
    const world = twoShipWorld();
    const target = world.store.live[1] as Entity;
    target.crew = { ...CREW, seed: [...CREW.seed] };
    target.escapePodsLaunched = 2;
    target.selfDestructTick = 1202;
    target.hulk = true;
    target.heatInsulation = 6;
    target.temperature = 61;

    // Act
    const segments = segmentsOf(serializeEntity(target));

    // Assert
    expect(segments.slice(-6)).toEqual([
      "tmp:61.000000",
      "ins:6.000000",
      "hulk:1",
      "sd:1202",
      "pods:2",
      `crew:${CREW_TEXT}`,
    ]);
  });

  it("should print nothing new for a pristine ship: no hulk, no tick, no pods", () => {
    // Arrange
    const world = createWorld(0x1234abcd);

    // Act
    const target = spawnOk(world, shipInit(1, {}));

    // Assert
    expect(target.hulk).toBe(false);
    expect(target.selfDestructTick).toBeUndefined();
    expect(target.escapePodsLaunched).toBe(0);
    const labels = labelsOf(serializeEntity(target));
    for (const label of ["hulk", "sd", "pods"]) {
      expect(labels).not.toContain(label);
    }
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

/** `line` with every v6 segment removed. */
function stripAll(line: string): string {
  return V6_ORDER.reduce((text, label) => strip(text, label), line);
}

/** The first field case of each label that has one, in V6_ORDER. */
function oneCasePerLabel(): FieldCase[] {
  return V6_ORDER.flatMap((label) => {
    const first = FIELD_CASES.find((c) => c.label === label);
    return first === undefined ? [] : [first];
  });
}

// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's docking-corridor boolean, `-[DockEntity shipIsInDockingCorridor:]`
 * (`DockEntity.m:604-774`), as `shipIsInDockingCorridor` (E-135, plan 22.2-03).
 *
 * Expected values come from the C's rules, never from a run of the predicate:
 * past the tunnel end is NO first; the lane is YES at any z; a launching ship
 * is YES; the 1.5x footprint is YES unless the nose is inside and opposite
 * edges are crossed; everything else is NO.
 *
 * Three layers: three real Coriolis poses through the whole predicate (the
 * tracer), the decision on synthetic port-frame boxes one step either side of
 * every strict inequality (as `dock-corridor.test.ts` does for the classifier)
 * with the relation to `classifyCorridor` as a seeded property, and the per-ship
 * parts: totality, the per-kind aperture and NPC boxes converted from Oolite's
 * model axes.
 */

import fc from "fast-check";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  classifyCorridor,
  corridorExempt,
  dockSnapshot,
  SAFETY_FACTOR,
  shipIsInDockingCorridor,
  slotTwistedForShip,
  wegoliteShipBox,
} from "../../src/sim/dock/corridor.js";
import type { DockSnapshot } from "../../src/sim/dock/corridor.js";
import { DOCK_DIMENSION_MAX } from "../../src/sim/dock/geometry.js";
import type { DockGeometry } from "../../src/sim/dock/geometry.js";
import { portFrame } from "../../src/sim/dock/port-frame.js";
import { vec } from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";
import { deriveSystemLayout } from "../../src/sim/world/layout.js";
import { STATION_KINDS } from "../../src/content/stations.js";
import type { StationKind } from "../../src/content/stations.js";
import {
  laveDockGeometry,
  placeShipInPortFrame,
} from "../helpers/dock-pose.js";
import { laveFixture } from "../helpers/lave.js";
import { dockGeometryOf, stationSpecOf } from "../helpers/stations.js";

const fixture = laveFixture();
const { layout } = fixture;
const geometry = laveDockGeometry();
const { ww, hh } = geometry.corridor;
const depth = geometry.port.depth;

/** One step either side of a strict inequality. */
const STEP = 1e-6;

interface Box {
  readonly min: Vec3;
  readonly max: Vec3;
}

/** The layout of the Lave system with its station swapped to `kind`. */
function layoutOf(kind: StationKind): typeof layout {
  return deriveSystemLayout(
    { ...fixture.system, station: kind },
    stationSpecOf(kind),
  );
}

/**
 * Roll that puts the ship's wings along the slot's long axis (Oolite's twist):
 * the Coriolis and icosahedron slots are taller than wide, the dodecahedron's is
 * wider than tall, so the Cobra and the python need a quarter turn in the last.
 */
function matchedRoll(dock: DockGeometry, box: Box): number {
  const twisted = slotTwistedForShip(dock.port, {
    width: box.max.x - box.min.x,
    height: box.max.y - box.min.y,
  });
  return twisted ? 0 : Math.PI / 2;
}

describe("shipIsInDockingCorridor: three real Coriolis poses", () => {
  it("is exempt in the slot-matched lane with the nose 30 m inside", () => {
    const pose = placeShipInPortFrame(layout, geometry, {
      nosePastPlane: 30,
      rollFromMatched: 0,
      lateral: 0,
    });
    expect(
      shipIsInDockingCorridor(layout, 0, geometry, pose, geometry.ship, false),
    ).toBe(true);
  });

  it("is not exempt 300 m to the side of the dock axis, nose 10 m in front of the mouth", () => {
    const pose = placeShipInPortFrame(layout, geometry, {
      nosePastPlane: -10,
      rollFromMatched: 0,
      lateral: 300,
    });
    expect(
      shipIsInDockingCorridor(layout, 0, geometry, pose, geometry.ship, false),
    ).toBe(false);
  });

  it("is not exempt once the whole box is beyond the 250 m tunnel end", () => {
    // The box is 81.37 m long, so the far face is at depth + 100 - 81.37 past
    // the plane, beyond the end.
    const pose = placeShipInPortFrame(layout, geometry, {
      nosePastPlane: geometry.port.depth + 100,
      rollFromMatched: 0,
      lateral: 0,
    });
    expect(
      shipIsInDockingCorridor(layout, 0, geometry, pose, geometry.ship, false),
    ).toBe(false);
  });
});

describe("corridorExempt", () => {
  /** A box in the lane at any z, from x/y inside the aperture. */
  const slim = { x: 10, y: 10 };

  function exempt(min: Vec3, max: Vec3, launching = false): boolean {
    return corridorExempt({ min, max }, depth, ww, hh, launching);
  }

  it("is exempt in the lane at any z: nose far outside, half inside, fully inside", () => {
    const x = slim.x;
    const y = slim.y;
    expect(exempt(vec(-x, -y, 500), vec(x, y, 581))).toBe(true);
    expect(exempt(vec(-x, -y, -40), vec(x, y, 41))).toBe(true);
    expect(exempt(vec(-x, -y, -150), vec(x, y, -69))).toBe(true);
  });

  it("is past the end only when max.z is below -depth: exactly -depth is not past", () => {
    const x = slim.x;
    const y = slim.y;
    expect(exempt(vec(-x, -y, -depth - 81), vec(x, y, -depth))).toBe(true);
    expect(exempt(vec(-x, -y, -depth - 81), vec(x, y, -depth - STEP))).toBe(
      false,
    );
  });

  it("checks the tunnel end before the launching exemption", () => {
    const outside = { min: vec(-300, -10, -10), max: vec(300, 10, 70) };
    expect(exempt(outside.min, outside.max, false)).toBe(false);
    expect(exempt(outside.min, outside.max, true)).toBe(true);

    const pastEnd = {
      min: vec(-300, -10, -depth - 81),
      max: vec(300, 10, -depth - 1),
    };
    expect(exempt(pastEnd.min, pastEnd.max, true)).toBe(false);
  });

  it("treats an x or y edge exactly at the aperture as out of the lane", () => {
    // The nose is inside (min.z < 0), so leaving the lane shows as a straddle
    // once the opposite edge is crossed too: max.x exactly at ww crosses no
    // edge (true), a step beyond crosses both (false); one step inside both
    // edges is in the lane (true).
    expect(exempt(vec(-ww - 5, -10, -10), vec(ww, 10, 70))).toBe(true);
    expect(exempt(vec(-ww - 5, -10, -10), vec(ww + STEP, 10, 70))).toBe(false);
    expect(exempt(vec(-ww + STEP, -10, -10), vec(ww - STEP, 10, 70))).toBe(
      true,
    );
    expect(exempt(vec(-10, -hh - 5, -10), vec(10, hh + STEP, 70))).toBe(false);
    expect(exempt(vec(-10, -hh + STEP, -10), vec(10, hh - STEP, 70))).toBe(
      true,
    );
  });

  it("is exempt in the footprint with the nose outside, but not past 1.5 x the aperture", () => {
    const boundary = SAFETY_FACTOR * ww;
    expect(exempt(vec(30, -10, 5), vec(60, 10, 90))).toBe(true);
    expect(exempt(vec(30, -10, 0), vec(boundary - STEP, 10, 90))).toBe(true);
    expect(exempt(vec(30, -10, 0), vec(boundary, 10, 90))).toBe(false);
    expect(exempt(vec(-boundary, -10, 0), vec(60, 10, 90))).toBe(false);
    expect(exempt(vec(-boundary + STEP, -10, 0), vec(60, 10, 90))).toBe(true);

    const yBoundary = SAFETY_FACTOR * hh;
    expect(exempt(vec(-10, 30, 0), vec(10, yBoundary - STEP, 90))).toBe(true);
    expect(exempt(vec(-10, 30, 0), vec(10, yBoundary, 90))).toBe(false);
  });

  it("requires the nose to be inside strictly: min.z of 0 is a nose outside, a step below is inside", () => {
    // Opposite x edges crossed: a straddle once the nose is inside.
    expect(exempt(vec(-ww - 5, -10, 0), vec(ww + 5, 10, 80))).toBe(true);
    expect(exempt(vec(-ww - 5, -10, -STEP), vec(ww + 5, 10, 80))).toBe(false);
  });

  it("is not exempt for a straddle on x or on y with the nose inside", () => {
    expect(exempt(vec(-ww - 5, -10, -10), vec(ww + 5, 10, 70))).toBe(false);
    expect(exempt(vec(-10, -hh - 5, -10), vec(10, hh + 5, 70))).toBe(false);
  });

  it("is exempt when only one edge is crossed with the nose inside", () => {
    expect(exempt(vec(-10, -10, -10), vec(ww + 5, 10, 70))).toBe(true);
    expect(exempt(vec(-ww - 5, -10, -10), vec(10, 10, 70))).toBe(true);
    expect(exempt(vec(-10, -10, -10), vec(10, hh + 5, 70))).toBe(true);
    expect(exempt(vec(-10, -hh - 5, -10), vec(10, 10, 70))).toBe(true);
  });

  it("is not exempt for a non-finite box", () => {
    expect(exempt(vec(Number.NaN, -10, -10), vec(10, 10, 70))).toBe(false);
    expect(
      exempt(vec(-10, -10, -10), vec(10, Number.POSITIVE_INFINITY, 70)),
    ).toBe(false);
  });
});

describe("corridorExempt against classifyCorridor", () => {
  function snapshotOf(box: Box): DockSnapshot {
    return {
      frame: portFrame(layout, 0),
      corners: [],
      box,
      centre: vec(0, 0, 0),
      axes: [vec(1, 0, 0), vec(0, 1, 0), vec(0, 0, 1)],
    };
  }

  /** A finite box around the port: edges near and beyond 1.5 x the aperture. */
  const boxArbitrary = fc
    .tuple(
      fc.double({ min: -3 * ww, max: 2 * ww, noNaN: true }),
      fc.double({ min: 1e-3, max: 3 * ww, noNaN: true }),
      fc.double({ min: -3 * hh, max: 2 * hh, noNaN: true }),
      fc.double({ min: 1e-3, max: 3 * hh, noNaN: true }),
      fc.double({ min: -depth - 200, max: 200, noNaN: true }),
      fc.double({ min: 1e-3, max: 500, noNaN: true }),
    )
    .map(([x, dx, y, dy, z, dz]): Box => ({
      min: vec(x, y, z),
      max: vec(x + dx, y + dy, z + dz),
    }));

  it("is exempt exactly where the classifier says lane, band or capture, plus the footprint with the nose outside; a straddle never is", () => {
    fc.assert(
      fc.property(boxArbitrary, (box) => {
        const outcome = classifyCorridor(snapshotOf(box), geometry).outcome;
        const pastEnd = box.max.z < -depth;
        const inFootprint =
          box.min.x > -SAFETY_FACTOR * ww &&
          box.max.x < SAFETY_FACTOR * ww &&
          box.min.y > -SAFETY_FACTOR * hh &&
          box.max.y < SAFETY_FACTOR * hh;
        const expected =
          outcome === "lane" || outcome === "capture" || outcome === "band"
            ? true
            : outcome === "outside" &&
              !pastEnd &&
              inFootprint &&
              box.min.z >= 0;

        expect(corridorExempt(box, depth, ww, hh, false)).toBe(expected);
        if (outcome === "straddle") {
          expect(corridorExempt(box, depth, ww, hh, false)).toBe(false);
        }
      }),
      { seed: 22203, numRuns: 2000 },
    );
  });
});

describe("shipIsInDockingCorridor: totality", () => {
  const goodPose = placeShipInPortFrame(layout, geometry, {
    nosePastPlane: 30,
    rollFromMatched: 0,
    lateral: 0,
  });

  function answer(
    pose = goodPose,
    box: Box = geometry.ship,
    launching = false,
    stationAngle = 0,
    dock: DockGeometry = geometry,
  ): boolean {
    return shipIsInDockingCorridor(
      layout,
      stationAngle,
      dock,
      pose,
      box,
      launching,
    );
  }

  it("answers true for the good pose, so every false below comes from its bad input", () => {
    expect(answer()).toBe(true);
  });

  it("is false for a pose with a non-finite position or orientation", () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(answer({ ...goodPose, position: vec(bad, 0, 0) })).toBe(false);
      expect(
        answer({
          ...goodPose,
          orientation: { ...goodPose.orientation, w: bad },
        }),
      ).toBe(false);
    }
  });

  it("is false for a non-finite station angle", () => {
    expect(answer(goodPose, geometry.ship, false, Number.NaN)).toBe(false);
  });

  it("is false for a box with a non-finite, zero, negative or oversized extent", () => {
    const { min, max } = geometry.ship;
    const boxes: readonly Box[] = [
      { min: vec(Number.NaN, min.y, min.z), max },
      { min, max: vec(max.x, Number.POSITIVE_INFINITY, max.z) },
      { min, max: vec(min.x, max.y, max.z) },
      { min: vec(min.x, min.y, max.z), max },
      { min: max, max: min },
      { min, max: vec(min.x + DOCK_DIMENSION_MAX + 1, max.y, max.z) },
      { min: vec(-1e308, min.y, min.z), max: vec(1e308, max.y, max.z) },
    ];
    for (const box of boxes) {
      expect(answer(goodPose, box)).toBe(false);
      expect(answer(goodPose, box, true)).toBe(false);
    }
  });

  it("is false, and does not throw, for a ship too large for the port's aperture growth", () => {
    const tinyPort: DockGeometry = {
      ...geometry,
      port: { width: 1e-9, height: 1e-9, depth: geometry.port.depth },
    };
    expect(() =>
      answer(goodPose, geometry.ship, false, 0, tinyPort),
    ).not.toThrow();
    expect(answer(goodPose, geometry.ship, false, 0, tinyPort)).toBe(false);
  });
});

describe("shipIsInDockingCorridor: every station kind uses its own port", () => {
  it.each(STATION_KINDS)(
    "%s: the footprint edge sits at 1.5 x the aperture the dock geometry precomputes for the player's box",
    (kind) => {
      const dock = dockGeometryOf(kind);
      const kindLayout = layoutOf(kind);
      const rollFromMatched = matchedRoll(dock, dock.ship);
      const place = (lateral: number) =>
        placeShipInPortFrame(kindLayout, dock, {
          nosePastPlane: 30,
          rollFromMatched,
          lateral,
        });
      const at = (lateral: number) =>
        shipIsInDockingCorridor(
          kindLayout,
          0,
          dock,
          place(lateral),
          dock.ship,
          false,
        );

      // The slot-matched pose is in the lane of this kind's own port.
      expect(at(0)).toBe(true);

      // Shifting along i moves the port-frame box by exactly that much, so the
      // box's upper x edge reaches 1.5 x ww at one lateral value.
      const maxX = dockSnapshot(kindLayout, place(0), dock, 0).box.max.x;
      const edge = SAFETY_FACTOR * dock.corridor.ww - maxX;
      expect(at(edge - STEP)).toBe(true);
      expect(at(edge + STEP)).toBe(false);
    },
  );

  it("grows the aperture from the ship's own box: a 250 m wide, 40 m tall box fits the Coriolis slot", () => {
    // By Oolite's rule (`DockEntity.m:636-654`): the Coriolis port is 103.4123
    // wide and 241.888 tall, the box is wider than tall and the port taller
    // than wide, so the slot is twisted for it and the box's height (40) is
    // compared with the port's width (fits: ww stays 103.4123) and the box's
    // width (250) with the port's height (250 > 0.9 x 241.888, so one growth
    // to 302.36, which fits). Halved, hh is 151.18, so with the wings along
    // the slot's tall axis the box (+-125 on j) is in the lane. Had the width
    // and height been swapped, hh would stay 120.94 and the box would cross
    // both edges.
    const wide: Box = { min: vec(-125, -20, -40), max: vec(125, 20, 40) };
    const wideDock: DockGeometry = { ...geometry, ship: wide };
    const pose = placeShipInPortFrame(layout, wideDock, {
      nosePastPlane: 30,
      rollFromMatched: 0,
      lateral: 0,
    });
    expect(
      shipIsInDockingCorridor(layout, 0, geometry, pose, wide, false),
    ).toBe(true);
  });
});

describe("wegoliteShipBox", () => {
  interface NpcRecord {
    readonly key: string;
    readonly boundingBox: {
      readonly min: readonly [number, number, number];
      readonly max: readonly [number, number, number];
    };
  }

  const npcShips = JSON.parse(
    readFileSync(
      new URL("../../src/content/generated/ships-npc.json", import.meta.url),
      "utf8",
    ),
  ) as NpcRecord[];

  /** The compiled box of one NPC, in Oolite's model axes, as vectors. */
  function modelBox(key: string): Box {
    const record = npcShips.find((ship) => ship.key === key);
    if (record === undefined) throw new Error(`no NPC ship "${key}"`);
    const [minX, minY, minZ] = record.boundingBox.min;
    const [maxX, maxY, maxZ] = record.boundingBox.max;
    return { min: vec(minX, minY, minZ), max: vec(maxX, maxY, maxZ) };
  }

  it("negates z only: min.z' = -max.z and max.z' = -min.z", () => {
    const converted = wegoliteShipBox({
      min: vec(-1, -2, -3),
      max: vec(4, 5, 6),
    });
    expect(converted.min).toEqual(vec(-1, -2, -6));
    expect(converted.max).toEqual(vec(4, 5, 3));
  });

  it("converts the cobra3-trader box to the player's dock box within 1e-4", () => {
    const converted = wegoliteShipBox(modelBox("cobra3-trader"));
    const { min, max } = geometry.ship;
    expect(Math.abs(converted.min.x - min.x)).toBeLessThan(1e-4);
    expect(Math.abs(converted.min.y - min.y)).toBeLessThan(1e-4);
    expect(Math.abs(converted.min.z - min.z)).toBeLessThan(1e-4);
    expect(Math.abs(converted.max.x - max.x)).toBeLessThan(1e-4);
    expect(Math.abs(converted.max.y - max.y)).toBeLessThan(1e-4);
    expect(Math.abs(converted.max.z - max.z)).toBeLessThan(1e-4);
  });

  it.each(["coriolis", "dodecahedron", "icosahedron"] as const)(
    "exempts the python in the matched %s slot and not 300 m to the side",
    (kind) => {
      const dock = dockGeometryOf(kind);
      const kindLayout = layoutOf(kind);
      const pythonBox = wegoliteShipBox(modelBox("python"));
      const pythonDock: DockGeometry = { ...dock, ship: pythonBox };
      const rollFromMatched = matchedRoll(dock, pythonBox);
      const inSlot = placeShipInPortFrame(kindLayout, pythonDock, {
        nosePastPlane: 30,
        rollFromMatched,
        lateral: 0,
      });
      const aside = placeShipInPortFrame(kindLayout, pythonDock, {
        nosePastPlane: -10,
        rollFromMatched,
        lateral: 300,
      });

      expect(
        shipIsInDockingCorridor(kindLayout, 0, dock, inSlot, pythonBox, false),
      ).toBe(true);
      expect(
        shipIsInDockingCorridor(kindLayout, 0, dock, aside, pythonBox, false),
      ).toBe(false);
    },
  );
});

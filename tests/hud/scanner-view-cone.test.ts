// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The scanner's view-cone lines turn with the cockpit view, as Oolite's
 * `drawScannerGrid` does (`HeadUpDisplay.m:4013-4046`): they open up the
 * scanner for the fore view, down for aft, left for port and right for
 * starboard.
 */

import { describe, expect, it } from "vitest";

import { buildHudModel } from "../../src/app/hud-model.js";
import { viewConeEnds } from "../../src/render/hud/draw.js";
import { FACINGS } from "../../src/sim/combat/mounts.js";
import type { Facing } from "../../src/sim/combat/mounts.js";
import { createPlayerCombatState } from "../../src/sim/combat/state.js";
import { initFlightState } from "../../src/sim/flight/state.js";
import { laveFixture } from "../helpers/lave.js";

const WW = 324;
const HH = 72;
const TAN_FOV = Math.tan((28.6 * Math.PI) / 180);
const COS_FOV = 1 / Math.hypot(1, TAN_FOV);
const SIN_FOV = TAN_FOV * COS_FOV;

/** The canvas direction (x right, y down) a view's cone opens towards. */
const OPENS_TOWARDS: Record<Facing, readonly [number, number]> = {
  fore: [0, -1],
  aft: [0, 1],
  port: [-1, 0],
  starboard: [1, 0],
};

describe("viewConeEnds", () => {
  it.each(FACINGS)(
    "opens the %s view's cone towards its own side, symmetric about the axis",
    (view) => {
      const [a, b] = viewConeEnds(view, WW, HH, SIN_FOV, COS_FOV);
      const [dx, dy] = OPENS_TOWARDS[view];
      // Both ends lie on the view's side of the centre.
      expect(a[0] * dx + a[1] * dy).toBeGreaterThan(0);
      expect(b[0] * dx + b[1] * dy).toBeGreaterThan(0);
      // The two ends mirror each other across the view's axis.
      if (dx === 0) {
        expect(a[0]).toBeCloseTo(-b[0], 9);
        expect(a[1]).toBeCloseTo(b[1], 9);
      } else {
        expect(a[1]).toBeCloseTo(-b[1], 9);
        expect(a[0]).toBeCloseTo(b[0], 9);
      }
    },
  );

  it("keeps Oolite's ellipse-scaled ends: fore at (+-ww sin, -hh cos), port at (-ww cos, +-hh sin)", () => {
    const [foreA] = viewConeEnds("fore", WW, HH, SIN_FOV, COS_FOV);
    expect(foreA[0]).toBeCloseTo(-WW * SIN_FOV, 9);
    expect(foreA[1]).toBeCloseTo(-HH * COS_FOV, 9);
    const [portA] = viewConeEnds("port", WW, HH, SIN_FOV, COS_FOV);
    expect(portA[0]).toBeCloseTo(-WW * COS_FOV, 9);
    expect(portA[1]).toBeCloseTo(-HH * SIN_FOV, 9);
  });
});

describe("buildHudModel's scanner view", () => {
  it.each(FACINGS)("follows the cockpit view %s", (view) => {
    const fixture = laveFixture();
    const combat = { ...createPlayerCombatState(), view };
    const model = buildHudModel(
      initFlightState(fixture.layout),
      fixture.layout,
      fixture.config,
      "",
      70,
      0,
      "",
      [],
      { combat },
    );
    expect(model.scannerView).toBe(view);
  });

  it("is the fore view without a combat state", () => {
    const fixture = laveFixture();
    const model = buildHudModel(
      initFlightState(fixture.layout),
      fixture.layout,
      fixture.config,
      "",
      70,
    );
    expect(model.scannerView).toBe("fore");
  });
});

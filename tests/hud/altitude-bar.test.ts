// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The ALT bar shows the altitude above the nearest planet or sun surface over
 * Oolite's 40 km dial and changes colour with it, as Oolite's
 * `drawAltitudeBar:` does (`HeadUpDisplay.m:2265-2303`): green from 0.75,
 * yellow below 0.75, red below 0.25 and flashing below 0.10. It used to be a
 * constant 0.92 placeholder.
 */

import { describe, expect, it } from "vitest";

import { buildHudModel } from "../../src/app/hud-model.js";
import {
  HUD_COLOR,
  HUD_CRITICAL_COLOR,
  HUD_RED,
  HUD_SCANNER_NEUTRAL_COLOR,
  altitudeBarColor,
} from "../../src/render/hud/draw.js";
import { initFlightState } from "../../src/sim/flight/state.js";
import { add, normalizeVec, scale, sub } from "../../src/sim/math.js";
import { laveFixture } from "../helpers/lave.js";

describe("altitudeBarColor", () => {
  it.each([
    [1, false, HUD_COLOR],
    [0.75, false, HUD_COLOR],
    [0.7499, false, HUD_SCANNER_NEUTRAL_COLOR],
    [0.25, false, HUD_SCANNER_NEUTRAL_COLOR],
    [0.2499, false, HUD_RED],
    [0.2499, true, HUD_RED],
    [0.1, true, HUD_RED],
    [0.0999, false, HUD_RED],
    [0.0999, true, HUD_CRITICAL_COLOR],
    [0, true, HUD_CRITICAL_COLOR],
  ])("colours altitude %f (flash %s) as %s", (altitude, flash, colour) => {
    expect(altitudeBarColor(altitude, flash)).toBe(colour);
  });
});

describe("buildHudModel's ALT bar", () => {
  /** The bar at `altitude` metres above Lave's planet surface. */
  function barAtAltitude(altitude: number): number {
    const fixture = laveFixture();
    const { planet } = fixture.layout;
    const state = initFlightState(fixture.layout);
    const outward = normalizeVec(sub(state.position, planet.position));
    const position = add(
      planet.position,
      scale(outward, planet.radius + altitude),
    );
    return buildHudModel(
      { ...state, position },
      fixture.layout,
      fixture.config,
      "",
      70,
    ).bars.altitude;
  }

  it("is the altitude over the 40 km dial, not a constant", () => {
    expect(barAtAltitude(4_000)).toBeCloseTo(0.1, 6);
    expect(barAtAltitude(20_000)).toBeCloseTo(0.5, 6);
    expect(barAtAltitude(30_000)).toBeCloseTo(0.75, 6);
  });

  it("is full from 40 km up and empty at the surface", () => {
    expect(barAtAltitude(40_000)).toBe(1);
    expect(barAtAltitude(90_000)).toBe(1);
    expect(barAtAltitude(0)).toBeCloseTo(0, 6);
  });
});

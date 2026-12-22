// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The CT bar changes colour with the cabin as Oolite's `drawCabinTempBar:`
 * does (`HeadUpDisplay.m:2213-2225`; Phase 30, plan 30-06, FIDELITY E-421):
 * green up to 0.25, yellow above it, red above 0.80 and flashing above 0.90.
 * The flash is the white of the ALT bar (E-247), not Oolite's `redplus_color`.
 */

import { describe, expect, it } from "vitest";

import {
  HUD_COLOR,
  HUD_CRITICAL_COLOR,
  HUD_RED,
  HUD_SCANNER_NEUTRAL_COLOR,
  cabinTempBarColor,
} from "../../src/render/hud/draw.js";

describe("cabinTempBarColor", () => {
  it.each([
    [0, false, HUD_COLOR],
    // A new game's cabin, 60 of 256: green.
    [60 / 256, false, HUD_COLOR],
    [0.25, false, HUD_COLOR],
    [0.2501, false, HUD_SCANNER_NEUTRAL_COLOR],
    // Half of the gauge, where the overheating warning comes.
    [0.5, false, HUD_SCANNER_NEUTRAL_COLOR],
    [0.8, false, HUD_SCANNER_NEUTRAL_COLOR],
    [0.8001, false, HUD_RED],
    [0.8001, true, HUD_RED],
    [0.9, false, HUD_RED],
    [0.9, true, HUD_RED],
    [0.9001, false, HUD_RED],
    [0.9001, true, HUD_CRITICAL_COLOR],
    [0.95, false, HUD_RED],
    [0.95, true, HUD_CRITICAL_COLOR],
    [1, true, HUD_CRITICAL_COLOR],
  ])("colours cabin %f (flash %s) as %s", (temperature, flash, colour) => {
    expect(cabinTempBarColor(temperature, flash)).toBe(colour);
  });

  it("flashes between red and the ALT bar's white above 0.9", () => {
    expect(new Set([true, false].map((f) => cabinTempBarColor(1, f)))).toEqual(
      new Set([HUD_RED, HUD_CRITICAL_COLOR]),
    );
  });
});

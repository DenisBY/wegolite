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
 */

import { describe, expect, it } from "vitest";

import { shipIsInDockingCorridor } from "../../src/sim/dock/corridor.js";
import {
  laveDockGeometry,
  placeShipInPortFrame,
} from "../helpers/dock-pose.js";
import { laveFixture } from "../helpers/lave.js";

const { layout } = laveFixture();
const geometry = laveDockGeometry();

describe("the tracer: three real Coriolis poses", () => {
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

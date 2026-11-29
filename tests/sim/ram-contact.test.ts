// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The browser ram spec's measured contact distance against the hull data
 * (Phase 22.2, plan 22.2-08).
 *
 * `tests/e2e/docking-traffic.spec.ts` places the ship `RAM_RUN_UP` metres
 * outside `HULL_SIDE_CONTACT`, a distance measured once with the stage's own
 * contact test. If the committed Coriolis or Cobra hull is regenerated and the
 * true distance moves in by `RAM_RUN_UP` or more, the ship would start inside
 * the hull and the spec would no longer measure a 3 m/s ram; if it moves out,
 * only the spec's tick bound would fail. This pins the literal in the fast
 * gate: it must equal the contact distance measured now, to within a tolerance
 * well below `RAM_RUN_UP`.
 */

import { describe, expect, it } from "vitest";

import { PLAYER_HULL_KEY } from "../../src/sim/combat/aim.js";
import { quatFromUnitVectors, scale, vec } from "../../src/sim/math.js";
import { HULL_SIDE_CONTACT } from "../e2e/helpers/ram-contact.js";
import {
  firstContactDistance,
  sideDirection,
} from "../helpers/station-contact.js";
import { SCENES } from "../helpers/station-scene.js";

/**
 * The scan steps 0.1 m and the literal is rounded to 0.01 m. The tolerance is
 * far below `RAM_RUN_UP` (10 m), so a drift that matters fails here first.
 */
const TOLERANCE = 0.2;

describe("the browser ram spec's contact distance", () => {
  const { layout, hulls } = SCENES.coriolis;

  it("equals the player's first contact with the Coriolis along the port's right axis", () => {
    const side = sideDirection(layout, 0);
    // The spec flies the ship in nose first towards the station's centre.
    const measured = firstContactDistance(
      layout,
      hulls,
      PLAYER_HULL_KEY,
      side,
      0,
      quatFromUnitVectors(vec(0, 0, -1), scale(side, -1)),
    );
    expect(Math.abs(measured - HULL_SIDE_CONTACT)).toBeLessThanOrEqual(
      TOLERANCE,
    );
  });
});

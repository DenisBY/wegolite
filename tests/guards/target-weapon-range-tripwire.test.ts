// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Tripwire: the target-weapon-range scope cut of the injector sites (CBT-20,
 * plan 23-09; the deferred-work rule).
 *
 * Oolite's sniper (`ShipEntity.m:4419`) and fly-to (4647) close at injector
 * speed on a target that outranges them (`[target weaponRange] > weaponRange`).
 * The world view carries no weapon range for another body, so
 * `targetOutrangesSelf()` (`src/sim/npc/behaviours/attack.ts`) answers false
 * and the todo `2026-12-02-target-weapon-range-for-injector-sites.md` holds
 * the fix. The first consumer of a target's weapon range is a view member that
 * carries it: this guard fails once `src/sim/world/view.ts` declares a member
 * whose name mentions a weapon range while the cut still answers false, so the
 * two sites are wired in the same change.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { targetOutrangesSelf } from "../../src/sim/npc/behaviours/attack.js";
import { withoutComments } from "./source-scan.js";

const VIEW_MODULE = "src/sim/world/view.ts";

describe("the target-weapon-range tripwire (plan 23-09)", () => {
  it("should fail while the view carries a weapon range and the injector sites ignore it", () => {
    // Arrange
    const source = readFileSync(VIEW_MODULE, "utf8");

    // Act
    const declared = declaresWeaponRange(source);

    // Assert
    expect(
      declared && !targetOutrangesSelf(),
      `${VIEW_MODULE} declares a weapon range: wire targetOutrangesSelf (attack.ts) for ShipEntity.m:4419 and 4647, then retire this guard and the todo`,
    ).toBe(false);
  });

  it("should see a weapon-range member in a synthetic view", () => {
    // Arrange
    const synthetic = [
      "export interface ShipView extends BodyView {",
      "  readonly weaponRange: number;",
      "}",
    ].join("\n");

    // Act + Assert
    expect(declaresWeaponRange(synthetic)).toBe(true);
    expect(declaresWeaponRange("// readonly weaponRange: number;\n")).toBe(
      false,
    );
  });
});

// Helpers

/** A member declaration whose name mentions a weapon range, comments ignored. */
function declaresWeaponRange(source: string): boolean {
  return /\b\w*weapon\w*range\w*\s*[?]?\s*[:(]/i.test(withoutComments(source));
}

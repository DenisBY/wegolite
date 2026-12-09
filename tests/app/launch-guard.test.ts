// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/** The question before a launch with restricted cargo (D-07, LAW-07, plan 25-18). */

import { describe, expect, it } from "vitest";

import {
  createLaunchGuardState,
  launchWarningText,
  stepLaunchGuard,
} from "../../src/app/launch-guard.js";
import type {
  LaunchGuardResult,
  LaunchGuardState,
} from "../../src/app/launch-guard.js";
import type { Cargo } from "../../src/sim/economy/cargo.js";
import {
  manifestPenalty,
  restrictedGoods,
} from "../../src/sim/law/contraband.js";
import { formatLegalStatus } from "../../src/ui/station-model.js";
import { commoditiesFixture } from "../helpers/commodities.js";
import { labelsFixture } from "../helpers/labels.js";

const COMMODITIES = commoditiesFixture();
const LABELS = labelsFixture();

const SLAVES_WARNING =
  "Restricted cargo: Slaves (10 t). Launching will make your legal status Offender (10). Press again to launch.";

describe("stepLaunchGuard", () => {
  it("should hold the first press with 10 t of slaves and say what the launch costs", () => {
    const first = press(createLaunchGuardState(), 0, { slaves: 10 });

    expect(first.forward).toBe(false);
    expect(first.warning).toBe(SLAVES_WARNING);
    expect(launchWarningText(first.state)).toBe(SLAVES_WARNING);
  });

  it("should launch on the second press and forget the question", () => {
    const first = press(createLaunchGuardState(), 0, { slaves: 10 });

    const second = press(first.state, 0, { slaves: 10 });

    expect(second.forward).toBe(true);
    expect(second.warning).toBeUndefined();
    expect(launchWarningText(second.state)).toBe("");
  });

  it("should launch at once with a hold of legal goods", () => {
    const result = press(createLaunchGuardState(), 0, { food: 20 });

    expect(result.forward).toBe(true);
    expect(result.warning).toBeUndefined();
  });

  it("should launch at once when the status would not rise: 10 with 1 t of narcotics", () => {
    const result = press(createLaunchGuardState(), 10, { narcotics: 1 });

    expect(result.forward).toBe(true);
    expect(result.warning).toBeUndefined();
  });

  it.each([
    { status: 1, cargo: { slaves: 4 }, resulting: "Offender (5)" },
    { status: 45, cargo: { slaves: 10 }, resulting: "Offender (47)" },
    { status: 45, cargo: { slaves: 18 }, resulting: "Fugitive (63)" },
    {
      status: 0,
      cargo: { slaves: 5, firearms: 5 },
      resulting: "Offender (10)",
    },
    { status: 0, cargo: { narcotics: 10 }, resulting: "Offender (20)" },
  ])(
    "should name $resulting for a status of $status and $cargo",
    ({ status, cargo, resulting }) => {
      const { warning } = press(createLaunchGuardState(), status, cargo);

      expect(warning).toContain(
        `Launching will make your legal status ${resulting}.`,
      );
    },
  );

  it("should name every restricted good with its quantity and unit, and no legal one", () => {
    const { warning } = press(createLaunchGuardState(), 0, {
      food: 3,
      firearms: 5,
      slaves: 5,
    });

    expect(warning).toMatch(
      /^Restricted cargo: Slaves \(5 t\), Firearms \(5 t\)\. /u,
    );
  });

  it("should ask again when the goods changed between the presses, though the number did not", () => {
    const first = press(createLaunchGuardState(), 0, { slaves: 10 });

    const second = press(first.state, 0, { slaves: 5, firearms: 5 });

    expect(second.forward).toBe(false);
    expect(second.warning).toBe(
      "Restricted cargo: Slaves (5 t), Firearms (5 t). Launching will make your legal status Offender (10). Press again to launch.",
    );
  });

  it("should ask again when the resulting status changed between the presses", () => {
    const first = press(createLaunchGuardState(), 0, { slaves: 10 });

    const second = press(first.state, 1, { slaves: 10 });

    expect(second.forward).toBe(false);
    expect(second.warning).toContain("Offender (11)");
  });

  it("should launch a hold that no longer costs anything, and forget the question", () => {
    const first = press(createLaunchGuardState(), 0, { slaves: 10 });

    const second = press(first.state, 0, { food: 10 });

    expect(second.forward).toBe(true);
    expect(launchWarningText(second.state)).toBe("");
  });
});

/** One launch press with `cargo` in the hold and the legal `status`. */
function press(
  state: LaunchGuardState,
  status: number,
  cargo: Cargo,
): LaunchGuardResult {
  return stepLaunchGuard(state, {
    status,
    penalty: manifestPenalty(cargo, COMMODITIES, "export"),
    goods: restrictedGoods(cargo, COMMODITIES, "export"),
    formatStatus: (value) => formatLegalStatus(LABELS, value),
  });
}

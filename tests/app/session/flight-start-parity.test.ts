// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The flight-start seam reproduces the in-flight Continue exactly (Phase 26.1,
 * D-14). This is the proof the twins and specs lean on when they move from an
 * in-flight save to a docked fixture plus a descriptor (26.1-06, 26.1-07), and
 * it is written while the old in-flight restore still exists, before 26.1-11
 * deletes it.
 *
 * For each pose, the old path Continues `inFlightSaveAt` and the new path
 * Continues `flightStartAt`'s docked save with its descriptor, both through
 * `continueSession` (the production content load, parser, world anchor, sim
 * driver and router). The two must start equal field by field (flight state,
 * combat state, profile, market, market seed, lifecycle epoch and anchor) and
 * hash-equal (flight and world), and stay hash-equal after 240 zero-input
 * ticks of each session's own driver. The death ram's death comes at tick
 * offset 1682, after the window, so the window compares two live sessions.
 *
 * Precondition (round-3 item 15): the seam writes zero rates and a disengaged
 * torus as constants, which equal what the old branch copied only because
 * every in-flight fixture holds zero rates and no torus. The test asserts that
 * on each old blob, so a fixture with rates would fail here, not drift.
 */

import { describe, expect, it } from "vitest";

import { hashFlight } from "../../../src/sim/flight/state.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import {
  DEATH_RAM_POSE,
  DEATH_SEED_ITEMS,
  DEATH_TARGET,
  flightStartAt,
  inFlightSaveAt,
} from "../../e2e/helpers/save-fixtures.js";
import type {
  FixturePose,
  FlightStartOptions,
} from "../../e2e/helpers/save-fixtures.js";
import { systemByName } from "../../e2e/helpers/chart.js";
import { continueSession } from "../../helpers/continue-session.js";
import type { ContinuedSession } from "../../helpers/continue-session.js";

/** The ticks both sessions run after the start (the death ram dies at 1682). */
const PARITY_TICKS = 240;

interface ParityCase {
  readonly name: string;
  readonly system: string;
  readonly pose: FixturePose;
  readonly target: string | undefined;
  readonly options: FlightStartOptions;
}

const CASES: readonly ParityCase[] = [
  {
    name: "the death ram at Lave, target Diso, with the seed's equipment",
    system: "Lave",
    pose: DEATH_RAM_POSE,
    target: DEATH_TARGET,
    options: DEATH_SEED_ITEMS,
  },
  {
    name: "an unnormalized, moving pose at Onisqu at epoch 3",
    system: "Onisqu",
    pose: {
      position: [2_000_000, -15_000.5, 40_000.25],
      orientation: [0.9, 0.1, 0.3, 0.2],
      speed: 120,
    },
    target: undefined,
    options: { epoch: 3, legalStatus: 20, kills: 7 },
  },
];

describe("the flight-start seam against the in-flight Continue (D-14)", () => {
  describe.each(CASES)("$name", ({ system, pose, target, options }) => {
    it("should build two fixtures with the same target and a rate-free, torus-free old flight", () => {
      // Arrange
      const oldSave = inFlightSaveAt(system, pose, target, options);
      const seam = flightStartAt(system, pose, target, options);

      // Act
      const oldBlob = JSON.parse(oldSave) as Record<string, unknown>;
      const newBlob = JSON.parse(seam.save) as Record<string, unknown>;

      // Assert
      expect(newBlob.targetSystem).toEqual(oldBlob.targetSystem);
      expect(newBlob.mode).toBe("docked");
      expect(oldBlob.flight).toMatchObject({
        pitchRate: 0,
        rollRate: 0,
        torus: false,
      });
    });

    it("should start field-for-field and hash-for-hash equal", async () => {
      // Arrange and act
      const { before, after } = await bothStarts(system, pose, target, options);

      // Assert
      expect(after.ctx.core.state?.mode).toBe("inFlight");
      expect(after.ctx.core.state).toEqual(before.ctx.core.state);
      expect(after.ctx.core.combat).toEqual(before.ctx.core.combat);
      expect(after.ctx.core.profile).toEqual(before.ctx.core.profile);
      expect(after.ctx.core.market).toEqual(before.ctx.core.market);
      expect(after.ctx.core.marketSeed).toBe(before.ctx.core.marketSeed);
      expect(lifecycleOf(after).epoch).toBe(lifecycleOf(before).epoch);
      expect(lifecycleOf(after).anchorNextEntityId).toBe(
        lifecycleOf(before).anchorNextEntityId,
      );
      expect(lifecycleOf(after).world).toBeDefined();
      expect(hashFlightOf(after)).toBe(hashFlightOf(before));
      expect(hashWorldOf(after)).toBe(hashWorldOf(before));
    });

    it(`should stay hash-equal after ${String(PARITY_TICKS)} zero-input ticks`, async () => {
      // Arrange
      const { before, after } = await bothStarts(system, pose, target, options);

      // Act
      const tickBefore = before.driver.advanceTicks(PARITY_TICKS);
      const tickAfter = after.driver.advanceTicks(PARITY_TICKS);

      // Assert
      expect(tickBefore).toBe(PARITY_TICKS);
      expect(tickAfter).toBe(PARITY_TICKS);
      expect(before.ctx.runtime.gameOver).toBe(false);
      expect(hashWorldOf(after)).toBe(hashWorldOf(before));
      expect(after.ctx.core.state).toEqual(before.ctx.core.state);
    });
  });
});

// Helpers

/** The old in-flight Continue (`before`) and the seam start (`after`). */
async function bothStarts(
  system: string,
  pose: FixturePose,
  target: string | undefined,
  options: FlightStartOptions,
): Promise<{ before: ContinuedSession; after: ContinuedSession }> {
  const record = systemByName(system);
  const seam = flightStartAt(system, pose, target, options);
  const before = await continueSession(
    record,
    inFlightSaveAt(system, pose, target, options),
  );
  const after = await continueSession(record, seam.save, seam.flight);
  return { before, after };
}

function lifecycleOf({ ctx }: ContinuedSession) {
  const lifecycle = ctx.core.worldLifecycle;
  if (lifecycle === undefined) throw new Error("the session has no lifecycle");
  return lifecycle;
}

function hashFlightOf({ ctx }: ContinuedSession): string {
  const { state } = ctx.core;
  if (state === undefined) throw new Error("the session has no flight state");
  return hashFlight(state);
}

function hashWorldOf(session: ContinuedSession): string {
  const { state, combat } = session.ctx.core;
  if (state === undefined) throw new Error("the session has no flight state");
  return hashWorld(state, lifecycleOf(session).world, combat);
}

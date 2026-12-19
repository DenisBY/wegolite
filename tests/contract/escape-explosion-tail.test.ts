// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The escape pod's wait for the abandoned ship's explosion (Phase 31, CONTEXT
 * D-01): the rescue comes on the last tick of the explosion's fade, the duration of
 * `oolite-default-ship-explosion` after Oolite's `ESCAPE_SEQUENCE_TIME`.
 * `src/sim` may not import content, so `ESCAPE_EXPLOSION_TAIL_TICKS` is a
 * literal, pinned here to the compiled effect: a change of the effect's
 * duration fails this test instead of leaving the rescue out of step with the
 * picture.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { TICKS_PER_SECOND } from "../../src/sim/ai/time.js";
import {
  ESCAPE_EXPLOSION_TAIL_TICKS,
  ESCAPE_RESCUE_TICKS,
  ESCAPE_SEQUENCE_TICKS,
} from "../../src/sim/player/escape-pod.js";

/** Oolite's `ESCAPE_SEQUENCE_TIME` (`PlayerEntity.h`), in seconds. */
const ESCAPE_SEQUENCE_TIME = 10.0;

describe("ESCAPE_EXPLOSION_TAIL_TICKS", () => {
  it("should be the duration of the compiled default ship explosion, in ticks", () => {
    const effects = JSON.parse(
      readFileSync("src/content/generated/explosions.json", "utf8"),
    ) as { key: string; duration: number }[];

    const explosion = effects.find(
      (effect) => effect.key === "oolite-default-ship-explosion",
    );

    expect(explosion?.duration).toBe(1.5);
    expect(ESCAPE_EXPLOSION_TAIL_TICKS).toBe(
      Math.round((explosion?.duration ?? Number.NaN) * TICKS_PER_SECOND),
    );
  });

  it("should follow Oolite's 10 seconds of the escape sequence in the ride's length", () => {
    expect(ESCAPE_SEQUENCE_TICKS).toBe(
      Math.round(ESCAPE_SEQUENCE_TIME * TICKS_PER_SECOND),
    );
    expect(ESCAPE_RESCUE_TICKS).toBe(
      ESCAPE_SEQUENCE_TICKS + ESCAPE_EXPLOSION_TAIL_TICKS,
    );
  });
});

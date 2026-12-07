// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player's fleeing status machine (AI-04, plan 23.1-06) against Oolite's
 * `PlayerEntity.m:3081-3097` at pin 7437f22. Every expected status is read off
 * the C's else-if chain (first match wins), never off a run of the port:
 *
 * ```
 * 3082 docked, green, or yellow with energy == maxEnergy      -> NONE
 * 3084 UNLIKELY and (energy > 0.6 maxEnergy or not red)        -> NONE
 * 3086 (MAYBE or UNLIKELY) and cargo_dump_time > last_shot     -> CARGO
 * 3088 MAYBE and last_shot_time + 10 > t                       -> NONE
 * 3090 LIKELY and last_shot_time + 10 > t                      -> UNLIKELY
 * 3092 NONE, red, last_shot_time + 10 < t, speed > 0.75 max    -> MAYBE
 * 3094 (MAYBE or CARGO), red, + 10 < t, fast, energy < 0.5 max,
 *      a shield < 0.25 of its max                              -> LIKELY
 * ```
 *
 * The Cobra's `maxEnergy` is 256 and each shield's maximum 128, so the
 * thresholds are 153.6 (60 %), 128 (50 %) and 32 (25 %); 75 % of the 350 m/s
 * top speed is 262.5. Ten seconds is 1200 ticks: elapsed 1199 is recent, 1201
 * is stale, and 1200 is neither.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  FLEE_WINDOW_TICKS,
  PLAYER_FLEEING_CARGO,
  PLAYER_FLEEING_LIKELY,
  PLAYER_FLEEING_MAYBE,
  PLAYER_FLEEING_NONE,
  PLAYER_FLEEING_UNLIKELY,
  isPlayerFleeing,
  stepFleeing,
} from "../../../src/sim/combat/fleeing.js";
import type {
  FleeingInputs,
  PlayerFleeingStatus,
} from "../../../src/sim/combat/fleeing.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { createWorld } from "../../../src/sim/world/world.js";
import {
  FIRE,
  JETTISON,
  jettisonOptions,
  stepJettison,
} from "../../helpers/jettison-scenario.js";
import type { JettisonScene } from "../../helpers/jettison-scenario.js";
import { laveFixture } from "../../helpers/lave.js";
import { playerInFlight } from "../../helpers/scoop-scenario.js";

describe("stepFleeing", () => {
  it("should turn NONE into MAYBE at red when the player stopped firing 10 s ago and flies above 75 % of top speed", () => {
    // Arrange: PlayerEntity.m:3092-3093.
    const inputs: FleeingInputs = {
      ...STEADY,
      alert: RED,
      ticksSinceShot: 1201,
      speed: 300,
    };

    // Act
    const next = stepFleeing(PLAYER_FLEEING_NONE, inputs);

    // Assert
    expect(next).toBe(PLAYER_FLEEING_MAYBE);
  });

  it("should keep NONE at red while the speed is exactly 75 % of top speed", () => {
    // `flightSpeed > 0.75 * maxFlightSpeed` is strict.
    const inputs = { ...RUNNING, speed: 262.5 };
    expect(stepFleeing(PLAYER_FLEEING_NONE, inputs)).toBe(PLAYER_FLEEING_NONE);
  });

  it("should turn MAYBE into LIKELY at red on low energy and a weak forward shield", () => {
    // Arrange: PlayerEntity.m:3094-3095.
    const inputs = { ...RUNNING, energy: 100, fwdShield: 31 };

    // Act / Assert
    expect(stepFleeing(PLAYER_FLEEING_MAYBE, inputs)).toBe(
      PLAYER_FLEEING_LIKELY,
    );
  });

  it("should turn MAYBE into LIKELY on a weak aft shield alone", () => {
    const inputs = { ...RUNNING, energy: 100, aftShield: 31 };
    expect(stepFleeing(PLAYER_FLEEING_MAYBE, inputs)).toBe(
      PLAYER_FLEEING_LIKELY,
    );
  });

  it("should keep MAYBE when the energy is exactly half or both shields are at a quarter", () => {
    // `energy < maxEnergy * 0.5` and `shield < max * 0.25` are strict.
    const halfEnergy = { ...RUNNING, energy: 128, fwdShield: 0 };
    const quarterShields = {
      ...RUNNING,
      energy: 100,
      fwdShield: 32,
      aftShield: 32,
    };
    expect(stepFleeing(PLAYER_FLEEING_MAYBE, halfEnergy)).toBe(
      PLAYER_FLEEING_MAYBE,
    );
    expect(stepFleeing(PLAYER_FLEEING_MAYBE, quarterShields)).toBe(
      PLAYER_FLEEING_MAYBE,
    );
  });

  it("should not turn NONE straight into LIKELY on a weak run", () => {
    // :3092 matches first for NONE, so the weak run is MAYBE for one update.
    const inputs = { ...RUNNING, energy: 10, fwdShield: 0, aftShield: 0 };
    expect(stepFleeing(PLAYER_FLEEING_NONE, inputs)).toBe(PLAYER_FLEEING_MAYBE);
  });

  it("should drop MAYBE to NONE when the player fired within 10 s", () => {
    // PlayerEntity.m:3088-3089.
    const inputs = { ...RUNNING, ticksSinceShot: 0 };
    expect(stepFleeing(PLAYER_FLEEING_MAYBE, inputs)).toBe(PLAYER_FLEEING_NONE);
  });

  it("should drop LIKELY to UNLIKELY when the player fired within 10 s", () => {
    // PlayerEntity.m:3090-3091; 100 energy keeps :3084 from matching next time.
    const inputs = { ...RUNNING, energy: 100, ticksSinceShot: 600 };
    expect(stepFleeing(PLAYER_FLEEING_LIKELY, inputs)).toBe(
      PLAYER_FLEEING_UNLIKELY,
    );
  });

  it("should return UNLIKELY to NONE above 60 % energy at red", () => {
    // PlayerEntity.m:3084-3085: 153.6 is 60 % of 256, and the test is strict.
    const above = { ...RUNNING, energy: 154 };
    const at = { ...RUNNING, energy: 153.6 };
    expect(stepFleeing(PLAYER_FLEEING_UNLIKELY, above)).toBe(
      PLAYER_FLEEING_NONE,
    );
    expect(stepFleeing(PLAYER_FLEEING_UNLIKELY, at)).toBe(
      PLAYER_FLEEING_UNLIKELY,
    );
  });

  it("should return UNLIKELY to NONE below red whatever the energy", () => {
    const yellow = { ...RUNNING, alert: YELLOW, energy: 20 };
    expect(stepFleeing(PLAYER_FLEEING_UNLIKELY, yellow)).toBe(
      PLAYER_FLEEING_NONE,
    );
  });

  it("should keep UNLIKELY at red on low energy, whatever the shot time", () => {
    // No branch after :3084 starts from UNLIKELY except the cargo dump.
    for (const ticksSinceShot of [0, 1200, 12_000]) {
      const inputs = { ...RUNNING, energy: 100, ticksSinceShot };
      expect(stepFleeing(PLAYER_FLEEING_UNLIKELY, inputs)).toBe(
        PLAYER_FLEEING_UNLIKELY,
      );
    }
  });

  it("should reset to NONE at yellow only with the energy exactly full", () => {
    // `energy == maxEnergy` is exact: one ulp below 256 is not full.
    const belowFull = 256 - Number.EPSILON * 128;
    expect(belowFull).toBeLessThan(256);
    const full = { ...RUNNING, alert: YELLOW, energy: 256 };
    const almost = { ...RUNNING, alert: YELLOW, energy: belowFull };
    expect(stepFleeing(PLAYER_FLEEING_MAYBE, full)).toBe(PLAYER_FLEEING_NONE);
    expect(stepFleeing(PLAYER_FLEEING_MAYBE, almost)).toBe(
      PLAYER_FLEEING_MAYBE,
    );
    expect(stepFleeing(PLAYER_FLEEING_LIKELY, almost)).toBe(
      PLAYER_FLEEING_LIKELY,
    );
  });

  it("should turn MAYBE or UNLIKELY into CARGO on a cargo dump after the last shot, before the shot test", () => {
    // PlayerEntity.m:3086-3087 precedes :3088, so a recent shot does not
    // undo it.
    const dumped = {
      ...RUNNING,
      energy: 100,
      ticksSinceShot: 0,
      cargoDumpedSinceShot: true,
    };
    expect(stepFleeing(PLAYER_FLEEING_MAYBE, dumped)).toBe(
      PLAYER_FLEEING_CARGO,
    );
    expect(stepFleeing(PLAYER_FLEEING_UNLIKELY, dumped)).toBe(
      PLAYER_FLEEING_CARGO,
    );
    expect(stepFleeing(PLAYER_FLEEING_NONE, dumped)).toBe(PLAYER_FLEEING_NONE);
  });

  it("should let the UNLIKELY recovery win over a cargo dump", () => {
    // :3084 is tested before :3086.
    const inputs = { ...RUNNING, energy: 200, cargoDumpedSinceShot: true };
    expect(stepFleeing(PLAYER_FLEEING_UNLIKELY, inputs)).toBe(
      PLAYER_FLEEING_NONE,
    );
  });

  it("should turn CARGO into LIKELY on the weak terms of :3094", () => {
    const inputs = { ...RUNNING, energy: 100, aftShield: 0 };
    expect(stepFleeing(PLAYER_FLEEING_CARGO, inputs)).toBe(
      PLAYER_FLEEING_LIKELY,
    );
  });

  it("should report fleeing exactly from CARGO up (OOJSShip.m:982-984)", () => {
    expect(ALL_STATUSES.map(isPlayerFleeing)).toEqual([
      false,
      false,
      false,
      true,
      true,
    ]);
  });

  it("should always give NONE when docked or at green, from any status", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...ALL_STATUSES),
        inputsArb(fc.constantFrom(DOCKED, GREEN)),
        (status, inputs) => {
          expect(stepFleeing(status, inputs)).toBe(PLAYER_FLEEING_NONE);
        },
      ),
    );
  });

  it("should always give NONE at yellow with full energy, from any status", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...ALL_STATUSES),
        inputsArb(fc.constant(YELLOW)),
        (status, inputs) => {
          expect(stepFleeing(status, { ...inputs, energy: 256 })).toBe(
            PLAYER_FLEEING_NONE,
          );
        },
      ),
    );
  });

  it("should always keep a fresh state at NONE at green, for any input", () => {
    // The empty edge: the pristine status never leaves NONE without red or
    // yellow, so a run that stays green hashes as before.
    fc.assert(
      fc.property(inputsArb(fc.constant(GREEN)), (inputs) => {
        expect(stepFleeing(PLAYER_FLEEING_NONE, inputs)).toBe(
          PLAYER_FLEEING_NONE,
        );
      }),
    );
  });

  it("should always pass through MAYBE to reach LIKELY from NONE", () => {
    // From NONE the next status is NONE or MAYBE, never CARGO or LIKELY.
    fc.assert(
      fc.property(inputsArb(fc.constantFrom(...ALERTS)), (inputs) => {
        expect([PLAYER_FLEEING_NONE, PLAYER_FLEEING_MAYBE]).toContain(
          stepFleeing(PLAYER_FLEEING_NONE, inputs),
        );
      }),
    );
  });
});

describe("stepFleeing at the 10-second boundary (1199, 1200, 1201 ticks)", () => {
  it("should hold the window at 1200 ticks", () => {
    expect(FLEE_WINDOW_TICKS).toBe(1200);
  });

  it("should always drop MAYBE to NONE at 1199 ticks and keep it at 1200", () => {
    fc.assert(
      fc.property(redInputsArb(), (inputs) => {
        const at = (ticksSinceShot: number): PlayerFleeingStatus =>
          stepFleeing(PLAYER_FLEEING_MAYBE, { ...inputs, ticksSinceShot });
        expect(at(1199)).toBe(PLAYER_FLEEING_NONE);
        expect(at(1200)).toBe(PLAYER_FLEEING_MAYBE);
      }),
    );
  });

  it("should always take MAYBE to LIKELY at 1201 ticks exactly when the run is fast and weak", () => {
    fc.assert(
      fc.property(redInputsArb(), (inputs) => {
        const weakAndFast =
          inputs.speed > 262.5 &&
          inputs.energy < 128 &&
          (inputs.fwdShield < 32 || inputs.aftShield < 32);
        const next = stepFleeing(PLAYER_FLEEING_MAYBE, {
          ...inputs,
          ticksSinceShot: 1201,
        });
        expect(next).toBe(
          weakAndFast ? PLAYER_FLEEING_LIKELY : PLAYER_FLEEING_MAYBE,
        );
      }),
    );
  });

  it("should always turn a fast NONE into MAYBE at 1201 ticks only", () => {
    fc.assert(
      fc.property(redInputsArb(), (inputs) => {
        const fast = { ...inputs, speed: 300 };
        const at = (ticksSinceShot: number): PlayerFleeingStatus =>
          stepFleeing(PLAYER_FLEEING_NONE, { ...fast, ticksSinceShot });
        expect(at(1199)).toBe(PLAYER_FLEEING_NONE);
        expect(at(1200)).toBe(PLAYER_FLEEING_NONE);
        expect(at(1201)).toBe(PLAYER_FLEEING_MAYBE);
      }),
    );
  });

  it("should always drop LIKELY to UNLIKELY at 1199 ticks and keep it at 1200 and 1201", () => {
    fc.assert(
      fc.property(redInputsArb(), (inputs) => {
        const at = (ticksSinceShot: number): PlayerFleeingStatus =>
          stepFleeing(PLAYER_FLEEING_LIKELY, { ...inputs, ticksSinceShot });
        expect(at(1199)).toBe(PLAYER_FLEEING_UNLIKELY);
        expect(at(1200)).toBe(PLAYER_FLEEING_LIKELY);
        expect(at(1201)).toBe(PLAYER_FLEEING_LIKELY);
      }),
    );
  });
});

describe("the CARGO branch through a real dump (plan 24-08)", () => {
  it.each([
    ["MAYBE", PLAYER_FLEEING_MAYBE],
    ["UNLIKELY", PLAYER_FLEEING_UNLIKELY],
  ] as const)(
    "should turn %s into CARGO on the tick after a dump",
    (_name, status) => {
      // The machine reads the tick's start, so the dump's own tick still sees
      // `cargo_dump_time` as it was (PlayerEntity.m:2384-2386, :3086).
      const scene = atRed(status);

      stepJettison(scene, JETTISON);
      const onDumpTick = scene.combat.fleeing;
      stepJettison(scene);

      expect(onDumpTick).toBe(status);
      expect(scene.combat.fleeing).toBe(PLAYER_FLEEING_CARGO);
    },
  );

  it("should not take CARGO when a shot followed the dump", () => {
    // From NONE the dump's tick and the shot's leave CARGO out of reach; the
    // UNLIKELY set after them can only move through the latch at red.
    const scene = atRed(PLAYER_FLEEING_NONE);
    stepJettison(scene, JETTISON);
    stepJettison(scene, FIRE);
    scene.combat.fleeing = PLAYER_FLEEING_UNLIKELY;

    stepJettison(scene);

    expect(scene.combat.fleeing).toBe(PLAYER_FLEEING_UNLIKELY);
  });

  it("should still take CARGO 200 s after the dump when no shot followed", () => {
    // Both tick clocks saturate at 100 s; the latch keeps the order.
    const scene = atRed(PLAYER_FLEEING_NONE);
    stepJettison(scene, JETTISON);
    for (let tick = 0; tick < 24_000; tick += 1) stepJettison(scene);
    scene.combat.energy = LOW_ENERGY;
    scene.combat.fleeing = PLAYER_FLEEING_MAYBE;

    stepJettison(scene);

    expect(scene.combat.fleeing).toBe(PLAYER_FLEEING_CARGO);
  });

  it("should forget the dump at a launch", () => {
    // `loadCargoPods` sets `cargo_dump_time = 0` (PlayerEntity.m:418).
    const scene = atRed(PLAYER_FLEEING_NONE);
    stepJettison(scene, JETTISON);
    const docked = initFlightState(laveFixture().layout);

    stepJettison({ ...scene, player: docked }, ZERO_INTENT, [
      { kind: "launch" },
    ]);
    scene.combat.fleeing = PLAYER_FLEEING_UNLIKELY;
    stepJettison(scene);

    expect(scene.combat.fleeing).toBe(PLAYER_FLEEING_UNLIKELY);
  });
});

// Helpers

/** Energy below a quarter of 256, which puts the player at red. */
const LOW_ENERGY = 40;

/** A slow player at red with one pod and no shot fired, at `status`. */
function atRed(status: PlayerFleeingStatus): JettisonScene {
  const combat = createPlayerCombatState();
  combat.energy = LOW_ENERGY;
  combat.fleeing = status;
  combat.hold = [{ commodity: "food", amount: 1 }];
  return {
    player: playerInFlight(100),
    world: createWorld(24),
    combat,
    options: jettisonOptions(),
  };
}

/** Oolite's `ALERT_CONDITION_*` (`ShipEntity.h:169-172`). */
const DOCKED = 0;
const GREEN = 1;
const YELLOW = 2;
const RED = 3;
const ALERTS = [DOCKED, GREEN, YELLOW, RED] as const;

const ALL_STATUSES: readonly PlayerFleeingStatus[] = [
  PLAYER_FLEEING_UNLIKELY,
  PLAYER_FLEEING_NONE,
  PLAYER_FLEEING_MAYBE,
  PLAYER_FLEEING_CARGO,
  PLAYER_FLEEING_LIKELY,
];

/** The Cobra's top speed (`max_flight_speed` 350); 0.75 of it is 262.5. */
const TOP_SPEED = 350;

/** Full banks and shields, idle, never fired, at green. */
const STEADY: FleeingInputs = {
  alert: GREEN,
  ticksSinceShot: 12_000,
  speed: 0,
  maxSpeed: TOP_SPEED,
  energy: 256,
  fwdShield: 128,
  aftShield: 128,
  cargoDumpedSinceShot: false,
};

/** At red, fast, not firing for 100 s, full shields, energy 150 (below 60 %). */
const RUNNING: FleeingInputs = {
  ...STEADY,
  alert: RED,
  speed: 300,
  energy: 150,
};

/** Any inputs with the alert from `alert` and no cargo dump. */
function inputsArb(alert: fc.Arbitrary<number>): fc.Arbitrary<FleeingInputs> {
  return fc.record({
    alert,
    ticksSinceShot: fc.nat({ max: 12_000 }),
    speed: fc.double({ min: 0, max: 2 * TOP_SPEED, noNaN: true }),
    maxSpeed: fc.constant(TOP_SPEED),
    energy: fc.double({ min: 0, max: 256, noNaN: true }),
    fwdShield: fc.double({ min: 0, max: 128, noNaN: true }),
    aftShield: fc.double({ min: 0, max: 128, noNaN: true }),
    cargoDumpedSinceShot: fc.constant(false),
  });
}

/** Any inputs at red with no cargo dump; the boundary tests set the shot time. */
function redInputsArb(): fc.Arbitrary<FleeingInputs> {
  return inputsArb(fc.constant(RED));
}

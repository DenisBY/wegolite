// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The stepper of the collisions-on acceptance variant (Phase 23.1 D-26,
 * `npc-flight-collisions.variant.ts`).
 *
 * The frozen harness (`./detectors.ts`) steps with collisions off and is not
 * edited. This module copies its private step options (`runStepOptions`, with
 * the flight table read through `realNpcFlightTable` as its private
 * `npcFlight` does) and sets `combat.collisions: true`, so the collision stage
 * of Phase 18 runs. Everything else is the frozen harness's own code: the
 * set-up, the sample, the observer and the breach lines are imported.
 *
 * A collision can destroy a flyer, and the frozen `sampleSeed` throws on a
 * destroyed flyer. The stepper checks every flyer after each `stepSim` call,
 * before sampling: a destroyed flyer makes the step a `deaths` result, which
 * the variant reports as a breach (`flyerDeathBreaches`), never as the thrown
 * error.
 *
 * Test-only: this module imports from `src/` and is never part of a bundle.
 */

import { DEFAULT_LASER_MOUNTS } from "../../src/sim/combat/mounts.js";
import { ZERO_INTENT } from "../../src/sim/flight/controller.js";
import type { StepOptions } from "../../src/sim/flight/step.js";
import { stepSim } from "../../src/sim/sim.js";
import { DT } from "../../src/sim/time.js";
import type { EntityId } from "../../src/sim/world/ids.js";
import { hashWorld } from "../../src/sim/world/serialize.js";
import { realHullTable } from "../helpers/hull-table.js";
import { laveFixture } from "../helpers/lave.js";
import { realNpcFlightTable } from "../helpers/npc-flight.js";
import { realNpcWeapons } from "../helpers/npc-weapons.js";
import { committedTrafficContent } from "../helpers/traffic-fixture.js";
import { sampleSeed } from "./detectors.js";
import type { Sample, SeedSetup } from "./detectors.js";
import { MAX_FLYER_DEATHS } from "./thresholds-collisions.js";

/** One flyer the collision stage destroyed. */
export interface FlyerDeath {
  readonly flyerId: EntityId;
  /** The tick of the step that destroyed it (tick 0 is the first step). */
  readonly tick: number;
}

/** What one step of the variant produced. */
export type CollisionsStep =
  | { readonly kind: "sample"; readonly sample: Sample }
  | { readonly kind: "deaths"; readonly deaths: readonly FlyerDeath[] };

let stepOptionsCache: StepOptions | undefined;

/**
 * The step options of the variant: the frozen run's options (the real flight
 * table, hulls, weapons and masses) with the collision stage on.
 */
export function collisionsStepOptions(): StepOptions {
  if (stepOptionsCache !== undefined) return stepOptionsCache;
  const { system } = laveFixture();
  const content = committedTrafficContent();
  stepOptionsCache = {
    hyperspace: {
      fuel: 7,
      origin: { id: system.id, x: system.chartX, y: system.chartY },
      shipMasses: content.masses,
    },
    npcFlight: realNpcFlightTable(),
    combat: {
      mounts: DEFAULT_LASER_MOUNTS,
      hulls: realHullTable(),
      npcWeapons: realNpcWeapons(),
      collisions: true,
    },
  };
  return stepOptionsCache;
}

/** The flyers of `setup` that are destroyed or gone, in flyer order. */
function destroyedFlyers(setup: SeedSetup, tick: number): FlyerDeath[] {
  const deaths: FlyerDeath[] = [];
  for (const flyer of setup.flyers) {
    const entity = setup.world.store.get(flyer.id);
    if (entity === undefined || entity.dead) {
      deaths.push({ flyerId: flyer.id, tick });
    }
  }
  return deaths;
}

/**
 * A stepper for a set-up seed with collisions on: each call runs one
 * `stepSim`, calls `hashWorld` (a throw is reported on the sample, never
 * propagated) and returns the sample of the new tick, or the destroyed flyers
 * when the step destroyed any. After a `deaths` result the seed is over.
 */
export function createCollisionsStepper(
  setup: SeedSetup,
): () => CollisionsStep {
  const { config } = laveFixture();
  const stepOptions = collisionsStepOptions();
  let tick = 0;
  return (): CollisionsStep => {
    const events = stepSim(
      setup.player,
      setup.world,
      setup.layout,
      config,
      ZERO_INTENT,
      [],
      DT,
      stepOptions,
      undefined,
    );
    const thisTick = tick;
    tick += 1;
    const deaths = destroyedFlyers(setup, thisTick);
    if (deaths.length > 0) return { kind: "deaths", deaths };
    let hashFailed = false;
    try {
      hashWorld(setup.player, setup.world);
    } catch {
      hashFailed = true;
    }
    let aiFaulted = 0;
    for (const event of events) {
      if (event.kind === "aiFaulted") aiFaulted += 1;
    }
    return {
      kind: "sample",
      sample: sampleSeed(setup, { aiFaulted, hashFailed }),
    };
  };
}

/** The breach lines of a seed's flyer deaths (empty within `MAX_FLYER_DEATHS`). */
export function flyerDeathBreaches(deaths: readonly FlyerDeath[]): string[] {
  if (deaths.length <= MAX_FLYER_DEATHS) return [];
  return deaths.map(
    (death) =>
      `flyer ${String(death.flyerId)} destroyed at tick ${String(death.tick)} (limit ${String(MAX_FLYER_DEATHS)} flyer deaths)`,
  );
}

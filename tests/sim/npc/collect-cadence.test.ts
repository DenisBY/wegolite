// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A pirate kills a laden trader and collects its pods, the same at 30, 60 and
 * 144 Hz (AI-12, QUAL-12, plan 24-16).
 *
 * Both ships fly their real trees through `stepSim` with the compiled weapons,
 * hulls, debris and collisions. Nothing commands them: the pirate Boa robs and
 * shoots the trader, which a few hits destroy, the explosion releases its
 * pods, and the Boa goes after them. Its kind has `has_scoop` 0.75, so the
 * roll of `npcHasScoop` is part of the replay.
 *
 * The log is indexed by tick, never by frame, and the frame runner is a copy of
 * the one in `npc-cadence.test.ts`, as in every cadence test.
 */

import { beforeAll, describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import { TICKS_PER_SECOND } from "../../../src/sim/ai/time.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import { clampFrameDelta } from "../../../src/sim/loop.js";
import { add, identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { DT, MAX_STEPS_PER_FRAME } from "../../../src/sim/time.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import { realNpcWeapons } from "../../helpers/npc-weapons.js";
import {
  FAR,
  npcScoopOptions,
  playerInFlight,
  stepScene,
} from "../../helpers/scoop-scenario.js";

const CADENCES = [30, 60, 144] as const;

/** Two simulated minutes: the last pod is in the hold after about 110 s. */
const SCENARIO_TICKS = 120 * TICKS_PER_SECOND;

/** Sample the world hash every this many ticks, besides the event ticks. */
const SAMPLE_EVERY = 60;

const TIMEOUT_MS = 120_000;

const logs = new Map<number, Log>();

beforeAll(() => {
  for (const hz of CADENCES) logs.set(hz, replay(hz));
}, TIMEOUT_MS);

describe("a pirate that kills a laden trader and collects its pods", () => {
  it("should kill the trader itself and scoop every pod and plate it released", () => {
    const { captureTicks, hold, kills, released } = logAt(60);

    expect(kills.map(({ byPirate }) => byPirate)).toEqual([true]);
    expect(released.length).toBeGreaterThan(1);
    expect(hold).toHaveLength(released.length);
    expect(hold).toEqual(expect.arrayContaining([...released]));
    expect(captureTicks).toHaveLength(released.length);
  });

  it.each([30, 144])(
    "should hash the world at %i Hz as at 60 Hz, tick by tick",
    (hz) => {
      expect([...logAt(hz).samples]).toEqual([...logAt(60).samples]);
    },
  );

  it.each([30, 144])(
    "should put the same pods in the pirate's hold at %i Hz as at 60 Hz, on the same ticks",
    (hz) => {
      expect(logAt(hz).hold).toEqual(logAt(60).hold);
      expect(logAt(hz).captureTicks).toEqual(logAt(60).captureTicks);
      expect(logAt(hz).kills).toEqual(logAt(60).kills);
    },
  );
});

// Helpers

interface Pod {
  readonly commodity: string;
  readonly amount: number;
}

/** What one run recorded; compared across cadences. */
interface Log {
  /** The world hash by tick. */
  readonly samples: Map<number, string>;
  readonly kills: { readonly tick: number; readonly byPirate: boolean }[];
  /** The contents of the trader's pods and plates as they left the wreck. */
  released: readonly Pod[];
  /** The ticks on which a pod went into the pirate's hold. */
  readonly captureTicks: number[];
  /** The scooped pods in the pirate's hold at the end, the latest first. */
  hold: readonly Pod[];
}

function logAt(hz: number): Log {
  const log = logs.get(hz);
  if (log === undefined) throw new Error(`no run at ${String(hz)} Hz`);
  return log;
}

function options(): StepOptions {
  const base = npcScoopOptions();
  const { aiSystem, combat } = base;
  if (aiSystem === undefined || combat?.debris === undefined) {
    throw new Error("the options lack the AI facts or the debris content");
  }
  const { goods, market } = aiSystem;
  return {
    ...base,
    combat: {
      ...combat,
      npcWeapons: realNpcWeapons(),
      debris: { ...combat.debris, goods, market },
    },
  };
}

class Scenario {
  readonly log: Log = {
    samples: new Map(),
    kills: [],
    released: [],
    captureTicks: [],
    hold: [],
  };
  done = false;
  private readonly world = createWorld(24);
  private readonly player = playerInFlight();
  private readonly combat = createPlayerCombatState();
  private readonly options = options();
  private readonly startTick = this.player.tick;
  private readonly pirate = this.ship("boa-pirate", "pirate", {
    offset: vec(0, 0, -60_000),
    energy: 450,
    cargo: 0,
  });
  private readonly trader = this.ship("cobra3-trader", "trader", {
    offset: vec(0, 0, -66_000),
    energy: 60,
    cargo: 15,
  });

  private ship(
    specKey: string,
    role: "pirate" | "trader",
    init: {
      readonly offset: Vec3;
      readonly energy: number;
      readonly cargo: number;
    },
  ): Entity {
    const hull = this.options.combat?.hulls?.get(specKey);
    if (hull === undefined) throw new Error(`no hull ${specKey}`);
    const result = spawnEntity(
      this.world,
      {
        kind: "ship",
        specKey,
        scanClass: "CLASS_NEUTRAL",
        position: add(FAR, init.offset),
        orientation: identity(),
        radius: hull.collisionRadius,
        maxEnergy: init.energy,
        cargo: init.cargo,
        role,
        ai: createPriorityAi(role, this.player.tick),
      },
      this.player.tick,
    );
    if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
    return result.entity;
  }

  private sample(): void {
    this.log.samples.set(
      this.player.tick,
      hashWorld(this.player, this.world, this.combat),
    );
  }

  /** One fixed step of the scenario. */
  step(): void {
    const { log, pirate, player, trader, world } = this;
    const held = pirate.holdScooped.length;
    const events = stepScene(player, world, this.combat, this.options);
    for (const event of events) {
      if (event.kind !== "shipDestroyed" || event.id !== trader.id) continue;
      log.kills.push({
        tick: player.tick,
        byPirate: event.killer === pirate.id,
      });
      log.released = world.store.live
        .filter(({ kind }) => kind === "cargo")
        .map((pod) => ({ commodity: pod.podCommodity, amount: pod.podAmount }));
      this.sample();
    }
    if (pirate.holdScooped.length > held) {
      log.captureTicks.push(player.tick);
      this.sample();
    }
    if (player.tick % SAMPLE_EVERY === 0) this.sample();
    if (player.tick >= this.startTick + SCENARIO_TICKS) {
      log.hold = pirate.holdScooped;
      this.sample();
      this.done = true;
    }
  }
}

/** The frame runner of `npc-cadence.test.ts`. */
function replay(hz: number): Log {
  const scenario = new Scenario();
  let accumulator = 0;
  while (!scenario.done) {
    accumulator += clampFrameDelta(1 / hz);
    let stepsThisFrame = 0;
    while (
      accumulator >= DT &&
      stepsThisFrame < MAX_STEPS_PER_FRAME &&
      !scenario.done
    ) {
      scenario.step();
      accumulator -= DT;
      stepsThisFrame += 1;
    }
    if (stepsThisFrame === MAX_STEPS_PER_FRAME) accumulator = 0;
  }
  return scenario.log;
}

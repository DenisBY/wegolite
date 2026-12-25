// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Every end that a missile's own AI decides, from the launch to the world after
 * it, for a missile of the player and of an NPC (Phase 35, AI-06, CBT-22, plan
 * 35-12). The rules are Oolite's: D-01 and D-02 of
 * `.planning/phases/35-missile-flight-and-blast/35-CONTEXT.md`, and the answer
 * to an E.C.M. pulse (`oolite-priorityai.js:5669-5715`, `oolite-missileAI.js:88-105`,
 * pin 7437f22). The rows of a target that docks or jumps follow the measured
 * lines `Verdict dock: confirmed` and `Verdict jump: confirmed` of
 * `35-PROBES.md` beside it.
 *
 * Not here, because the missile does not decide them: a missile that is shot
 * down, that touches a hull before its first look, or that meets the planet or
 * the sun. Those ends are in `./missile-gates.test.ts` (plan 35-21).
 *
 * The missile runs its real tree in the real step. One missile per scene, so
 * the salvo rule has no part in this.
 */

import { describe, expect, it } from "vitest";

import { AI_REGISTRY } from "../../../src/sim/ai/registry.js";
import { TICKS_PER_SECOND } from "../../../src/sim/ai/time.js";
import type { AiEventName } from "../../../src/sim/ai/types.js";
import { playerLaserRay } from "../../../src/sim/combat/aim.js";
import { missileBlastDamage } from "../../../src/sim/combat/blast.js";
import type { SimEvent } from "../../../src/sim/events.js";
import {
  add,
  length,
  normalizeVec,
  quatFromUnitVectors,
  rotate,
  scale,
  sub,
  vec,
} from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { ecmProofAnswer } from "../../../src/sim/world/ecm-proof.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { PLAYER_ID } from "../../../src/sim/world/ids.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import type { MissileKey } from "../../../src/sim/world/limits.js";
import { missilePoseOf } from "../../../src/sim/world/missile-ends.js";
import { retireShip } from "../../../src/sim/world/retire.js";
import type { EcmAnswer } from "../../../src/sim/world/view.js";
import type { MissileFacts } from "../../../src/sim/world/warheads.js";
import { killEntity, postAiEvent } from "../../../src/sim/world/world.js";
import {
  launchAndStep,
  missilesOf,
  missileWarheads,
  missileWorld,
  stepMissiles,
  stepWithEnds,
  stepWithRegistry,
} from "../../helpers/missile-scenario.js";
import type { MissileScene } from "../../helpers/missile-scenario.js";
import { FAR } from "../../helpers/scoop-scenario.js";
import { hullRadius, spawnShip } from "../npc/world-support.js";

/** The player's place in every scene, and that of an NPC that launches; both face -Z. */
const PLAYER_AT = FAR;
const NPC_AT = add(FAR, vec(5_000, 0, 1_000));

const AHEAD = vec(0, 0, -1);

const LAUNCHERS = ["the player", "an NPC"] as const;
type Launcher = (typeof LAUNCHERS)[number];

/** So much that no blast kills the ship. */
const ENERGY = 1_000_000;

/** The reach of the blast beyond a hull: 32.5 m times the root of 180. */
const REACH = 436;

/** The desired range of the launch evasion, which no other behaviour of a missile sets. */
const EVASION_RANGE = 100_000;

/** Beyond this distance a missile loses its target (`ShipEntity.m:8696-8716`). */
const LOST_RANGE = 32_000;

interface Flight {
  readonly scene: MissileScene;
  readonly target: Entity;
  readonly missile: Entity;
}

interface LaunchOptions {
  readonly missileKey?: MissileKey;
  /** Where the target stands from the launcher; 4 km ahead by default. */
  readonly offset?: Vec3;
}

/** `launcher` has fired at a parked Python. */
function launch(
  launcher: Launcher,
  { missileKey = "EQ_MISSILE", offset = scale(AHEAD, 4_000) }: LaunchOptions,
): Flight {
  const scene = missileWorld();
  const byPlayer = launcher === "the player";
  const from = byPlayer ? PLAYER_AT : NPC_AT;
  const target = spawnShip(scene.world, {
    specKey: "python",
    position: add(from, offset),
    radius: hullRadius("python"),
  });
  const launcherId = byPlayer
    ? PLAYER_ID
    : spawnShip(scene.world, {
        specKey: "viper",
        position: NPC_AT,
        radius: hullRadius("viper"),
      }).id;
  const { missile } = launchAndStep(scene, {
    launcherId,
    targetId: target.id,
    missileKey,
  });
  return { scene, target, missile };
}

/** Whether `missile` looks at its priorities in the next step. */
const looksNext = ({ scene, missile }: Flight): boolean =>
  missile.ai?.wakeTick === scene.player.tick + 1;

/** Step until `done`, `before` acting ahead of every step. */
function flyUntil(
  flight: Flight,
  done: () => boolean,
  seconds: number,
  before: () => void = () => undefined,
): void {
  for (let i = 0; i < seconds * TICKS_PER_SECOND; i += 1) {
    if (done()) return;
    before();
    stepMissiles(flight.scene, 1);
    expect(missilesOf(flight.scene.world)).toEqual([flight.missile]);
  }
  throw new Error("the missile did not come that far");
}

/** Fly on until the missile homes, and half a second longer. */
function flyHoming(flight: Flight): void {
  const { scene, missile } = flight;
  flyUntil(flight, () => missile.nav.behaviour === "INTERCEPT_TARGET", 2);
  stepMissiles(scene, TICKS_PER_SECOND / 2);
  expect(missile.nav.behaviour).toBe("INTERCEPT_TARGET");
}

/** The gap between the hulls of the missile and its target. */
const gapOf = ({ missile, target }: Flight): number =>
  length(sub(target.position, missile.position)) -
  target.radius -
  missile.radius;

/** The step in which the missile ends. */
type LastStep = () => SimEvent[];

const oneStep =
  ({ scene }: Flight): LastStep =>
  () =>
    stepMissiles(scene, 1);

/** The next step, with `events` for the missile already in the queue. */
const stepHearing =
  (
    { scene, missile }: Flight,
    ...events: readonly { readonly name: AiEventName; readonly a?: EntityId }[]
  ): LastStep =>
  () => {
    // Phase 37 posts a pulse from inside the world step.
    for (const event of events) {
      postAiEvent(scene.world, { to: missile.id, ...event });
    }
    return stepMissiles(scene, 1);
  };

/** A pulse in the next step to which a hardened missile answers `answer`. */
function pulseWith(
  { scene, missile }: Flight,
  answer: EcmAnswer,
): { readonly name: AiEventName; readonly a: EntityId } {
  const tick = scene.player.tick + 1;
  for (let a = 1; a <= 1_000; a += 1) {
    if (ecmProofAnswer(scene.world.worldSeed, missile.id, tick, a) === answer)
      return { name: "shipHitByECM", a };
  }
  throw new Error(`no source gives ${answer}`);
}

/** Shoot the target of a homing missile; the shot passes far from the missile. */
function destroyTarget({ scene, target }: Flight): void {
  target.energy = 0.001;
  const laser = "EQ_WEAPON_PULSE_LASER";
  const side = vec(1, 0, 0);
  const ray = playerLaserRay(
    sub(target.position, scale(side, 1_000)),
    quatFromUnitVectors(AHEAD, side),
    "fore",
    laser,
  );
  const events = stepWithRegistry(scene, AI_REGISTRY, [
    { shooter: PLAYER_ID, ray, laser },
  ]);
  expect(events).toContainEqual(
    expect.objectContaining({ kind: "shipDestroyed", id: target.id }),
  );
}

interface End extends LaunchOptions {
  readonly end: string;
  readonly blast: boolean;
  /** Fly the missile to the step before its end; the result does that step. */
  readonly approach: (flight: Flight) => LastStep;
}

/** The target of a homing missile disappears, and nothing else happens (D-01). */
const homingLoses =
  (lose: (flight: Flight) => void) =>
  (flight: Flight): LastStep => {
    flyHoming(flight);
    expect(gapOf(flight)).toBeGreaterThan(1_000);
    lose(flight);
    expect(
      flight.scene.world.store.live.some(
        ({ id, dead }) => id === flight.target.id && !dead,
      ),
    ).toBe(false);
    return oneStep(flight);
  };

const ENDS: readonly End[] = [
  {
    end: "within 25 m of its target",
    blast: true,
    approach: (flight) => {
      flyUntil(flight, () => gapOf(flight) < 25, 20);
      expect(gapOf(flight)).toBeGreaterThan(0);
      return oneStep(flight);
    },
  },
  {
    end: "its target destroyed while it homes (D-01)",
    blast: true,
    approach: homingLoses(destroyTarget),
  },
  {
    end: "its target removed while it homes (D-01)",
    blast: true,
    approach: homingLoses(({ scene, target }) => {
      killEntity(scene.world, target.id);
    }),
  },
  {
    end: "its target docked while it homes (D-01)",
    blast: true,
    approach: homingLoses(({ scene, target }) => {
      expect(retireShip(scene.world, target.id, "docked")).toBe(true);
    }),
  },
  {
    end: "its target jumped away while it homes (D-01)",
    blast: true,
    approach: homingLoses(({ scene, target }) => {
      expect(retireShip(scene.world, target.id, "jumped")).toBe(true);
    }),
  },
  {
    end: "a pulse that a hardened missile answers with a detonation",
    blast: true,
    missileKey: "EQ_HARDENED_MISSILE",
    approach: (flight) => {
      flyHoming(flight);
      return stepHearing(flight, pulseWith(flight, "detonate"));
    },
  },
  {
    end: "its target moved beyond 32,000 m (D-02)",
    blast: false,
    approach: (flight) => {
      const { scene, missile, target } = flight;
      flyHoming(flight);
      target.position = add(missile.position, scale(AHEAD, LOST_RANGE + 1_000));
      const lost = scene.player.tick;
      // It coasts to its next look. Measured in Oolite: 0.74 to 1.10 s; the
      // rule gives 0.6 s for the best accuracy of a missile and 1.1 s for the
      // worst (`reconsiderNow`, `oolite-priorityai.js:459-468`).
      flyUntil(flight, () => looksNext(flight), 2);
      const waited = scene.player.tick + 1 - lost;
      expect(waited).toBeGreaterThanOrEqual(0.6 * TICKS_PER_SECOND);
      expect(waited).toBeLessThanOrEqual(1.1 * TICKS_PER_SECOND + 2);
      return oneStep(flight);
    },
  },
  {
    end: "its target gone before its first look (D-02)",
    blast: false,
    approach: (flight) => {
      const { scene, missile, target } = flight;
      stepMissiles(scene, 1);
      killEntity(scene.world, target.id);
      flyUntil(flight, () => looksNext(flight), 2);
      expect(missile.nav.behaviour).toBe("IDLE");
      return oneStep(flight);
    },
  },
  {
    end: "its target gone during the launch evasion (D-02)",
    blast: false,
    offset: scale(AHEAD, -2_000),
    approach: (flight) => {
      const { scene, missile, target } = flight;
      flyUntil(flight, () => missile.nav.desiredRange === EVASION_RANGE, 2);
      stepMissiles(scene, TICKS_PER_SECOND);
      killEntity(scene.world, target.id);
      flyUntil(flight, () => looksNext(flight), 2);
      expect(missile.nav.desiredRange).toBe(EVASION_RANGE);
      return oneStep(flight);
    },
  },
  {
    end: "its 30,000 m spent (D-02)",
    blast: false,
    approach: (flight) => {
      const { missile, target } = flight;
      // It flies the whole way after a target that keeps its distance.
      flyUntil(
        flight,
        () => missile.odometer > 30_000 && looksNext(flight),
        50,
        () => {
          target.position = add(missile.position, scale(AHEAD, 5_000));
        },
      );
      expect(missile.nav.behaviour).toBe("INTERCEPT_TARGET");
      // It looks every 5 s, at 750 m/s.
      expect(missile.odometer).toBeLessThan(30_000 + 5 * 750 + 10);
      return oneStep(flight);
    },
  },
  {
    end: "a pulse that reaches a standard missile (D-02)",
    blast: false,
    approach: (flight) => {
      flyHoming(flight);
      return stepHearing(flight, { name: "shipHitByECM", a: PLAYER_ID });
    },
  },
  {
    end: "a pulse that destroys a hardened missile (D-02)",
    blast: false,
    missileKey: "EQ_HARDENED_MISSILE",
    approach: (flight) => {
      flyHoming(flight);
      return stepHearing(flight, pulseWith(flight, "destroy"));
    },
  },
];

const ROWS = LAUNCHERS.flatMap((launcher) =>
  ENDS.map(({ end, ...row }) => {
    const outcome = row.blast ? "with a blast" : "without a blast";
    const title = `a missile of ${launcher}, ${outcome}: ${end}`;
    return [title, { launcher, ...row }] as const;
  }),
);

/** A ship parked beside the missile and a little ahead, its hull 100 m from the missile's middle. */
function bystanderOf({ scene, missile }: Flight): Entity {
  const radius = hullRadius("viper");
  const side = normalizeVec(vec(1, 0, -0.25));
  const ship = spawnShip(scene.world, {
    specKey: "viper",
    position: add(missile.position, scale(side, 100 + radius)),
    radius,
  });
  ship.maxEnergy = ENERGY;
  ship.energy = ENERGY;
  return ship;
}

function factsOf(missileKey: MissileKey = "EQ_MISSILE"): MissileFacts {
  const facts = missileWarheads().get(missileKey);
  if (facts === undefined) throw new Error(`no facts of ${missileKey}`);
  return facts;
}

/**
 * Take `lastStep` with a ship parked 100 m from the missile. The missile ends
 * once, at its pose before that step, with a blast that takes the exact damage
 * from the ship or without one, and leaves nothing behind.
 */
function expectEnd(
  flight: Flight,
  lastStep: LastStep,
  blast: boolean,
  missileKey?: MissileKey,
): void {
  const { scene, missile } = flight;
  const { world } = scene;
  const bystander = bystanderOf(flight);
  const { position, orientation, speed, drift } = missilePoseOf(missile);
  const forward = rotate(orientation, AHEAD);

  const events = lastStep();

  // The scene can show a blast: the ship is there and in reach.
  expect(world.store.get(bystander.id)).toBe(bystander);
  expect(length(sub(bystander.position, position))).toBeLessThan(REACH);
  const damage = missileBlastDamage(
    factsOf(missileKey),
    add(drift, scale(forward, speed)),
    sub(bystander.position, position),
    bystander.radius,
    vec(0, 0, 0),
  );
  expect(damage).toBeGreaterThan(10);
  expect(ENERGY - bystander.energy).toBeCloseTo(blast ? damage : 0, 6);

  expect(
    events.filter(
      ({ kind }) => kind === "missileDetonated" || kind === "missileDestroyed",
    ),
  ).toEqual([
    blast
      ? { kind: "missileDetonated", missile: missile.id, position, forward }
      : { kind: "missileDestroyed", position, forward },
  ]);
  expect(
    events.filter(
      (event) => event.kind === "entityRemoved" && event.id === missile.id,
    ),
  ).toHaveLength(1);

  const expectNoTrace = (): void => {
    expect(world.store.get(missile.id)).toBeUndefined();
    expect(missilesOf(world)).toEqual([]);
    expect(world.missileEnds).toEqual([]);
    expect(world.missileLaunches).toEqual([]);
  };
  expectNoTrace();
  const energy = bystander.energy;
  const after = stepMissiles(scene, TICKS_PER_SECOND);
  expectNoTrace();
  expect(after.filter(({ kind }) => /^missile|^aiFaulted$/.test(kind))).toEqual(
    [],
  );
  expect(bystander.energy).toBeGreaterThanOrEqual(energy);
}

describe("the ends a missile decides", () => {
  it("are 12 for each launcher", () => {
    expect(ROWS).toHaveLength(24);
  });

  it.each(ROWS)("%s", (_title, { launcher, blast, approach, ...options }) => {
    const flight = launch(launcher, options);
    expectEnd(flight, approach(flight), blast, options.missileKey);
    if (blast) return;

    // A detonation at the same place would have hurt the ship.
    const twin = launch(launcher, options);
    approach(twin);
    expectEnd(
      twin,
      () => stepWithEnds(twin.scene, new Map([[twin.missile.id, "detonate"]])),
      true,
      options.missileKey,
    );
  });
});

describe("a missile with two reasons to end in one step ends once, by the first", () => {
  it.each<{
    readonly pulses: readonly EcmAnswer[];
    readonly missileKey: MissileKey;
    readonly blast: boolean;
  }>([
    {
      pulses: ["detonate", "destroy"],
      missileKey: "EQ_HARDENED_MISSILE",
      blast: true,
    },
    {
      pulses: ["destroy", "detonate"],
      missileKey: "EQ_HARDENED_MISSILE",
      blast: false,
    },
    {
      pulses: ["none", "detonate"],
      missileKey: "EQ_HARDENED_MISSILE",
      blast: true,
    },
    {
      pulses: ["detonate", "destroy"],
      missileKey: "EQ_MISSILE",
      blast: false,
    },
  ])(
    "$missileKey, two pulses of which a hardened one would answer $pulses: blast $blast",
    ({ pulses, missileKey, blast }) => {
      const flight = launch("an NPC", { missileKey });
      flyHoming(flight);
      const events = pulses.map((answer) => pulseWith(flight, answer));

      expectEnd(flight, stepHearing(flight, ...events), blast, missileKey);
    },
  );

  const inRange = { name: "shipAchievedDesiredRange" } as const;
  const standardPulse = { name: "shipHitByECM", a: PLAYER_ID } as const;

  it.each([
    ["heard before the trigger", [standardPulse], false],
    ["heard after the trigger", [inRange, standardPulse], true],
  ] as const)(
    "a standard missile within 25 m of its target, with a pulse %s",
    (_name, events, blast) => {
      const flight = launch("an NPC", {});
      flyUntil(flight, () => gapOf(flight) < 25, 20);

      expectEnd(flight, stepHearing(flight, ...events), blast);
    },
  );

  it("a hardened missile within 25 m of its target, with a pulse it ignores", () => {
    const flight = launch("an NPC", { missileKey: "EQ_HARDENED_MISSILE" });
    flyUntil(flight, () => gapOf(flight) < 25, 20);

    expectEnd(
      flight,
      stepHearing(flight, pulseWith(flight, "none")),
      true,
      "EQ_HARDENED_MISSILE",
    );
  });
});

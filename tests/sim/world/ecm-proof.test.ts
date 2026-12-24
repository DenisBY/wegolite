// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A missile's answer to an E.C.M. pulse (Phase 35, CBT-22, plan 35-12): the
 * shares of `_ecmProofMissileResponse` (`oolite-missileAI.js:88-105`, pin
 * 7437f22), what tells two pulses apart, and that the draw is stored nowhere.
 * What the missile then does is in `tests/sim/ai/priority/missile-tree.test.ts`.
 */

import { describe, expect, it } from "vitest";

import { npcStepFactsFor } from "../../../src/sim/sim.js";
import { ecmProofAnswer } from "../../../src/sim/world/ecm-proof.js";
import type { MissileKey } from "../../../src/sim/world/limits.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import { stepView } from "../../../src/sim/world/view-impl.js";
import type { EcmAnswer, WarheadView } from "../../../src/sim/world/view.js";
import { add, vec } from "../../../src/sim/math.js";
import { launchAndStep, missileWorld } from "../../helpers/missile-scenario.js";
import type { MissileScene } from "../../helpers/missile-scenario.js";
import { FAR } from "../../helpers/scoop-scenario.js";
import { hullRadius, layout, spawnShip } from "../npc/world-support.js";

const SEED = 20_261_225;

type Shares = Readonly<Record<EcmAnswer, number>>;

/** The share of each answer, in per cent. */
function sharesOf(answers: readonly EcmAnswer[]): Shares {
  const share = (wanted: EcmAnswer): number =>
    (100 * answers.filter((answer) => answer === wanted).length) /
    answers.length;
  return {
    none: share("none"),
    detonate: share("detonate"),
    destroy: share("destroy"),
  };
}

const times = <T>(count: number, make: (i: number) => T): T[] =>
  Array.from({ length: count }, (_, i) => make(i));

describe("ecmProofAnswer", () => {
  it("should leave the missile alone in 90 % of the pulses, detonate it in 5 % and destroy it in 5 %", () => {
    const answers = times(100_000, (i) =>
      ecmProofAnswer(
        SEED,
        100 + (i % 40),
        1_000 + 60 * Math.floor(i / 400),
        1 + (Math.floor(i / 40) % 10),
      ),
    );

    const { none, detonate, destroy } = sharesOf(answers);
    expect(Math.abs(none - 90)).toBeLessThan(0.5);
    expect(Math.abs(detonate - 5)).toBeLessThan(0.4);
    expect(Math.abs(destroy - 5)).toBeLessThan(0.4);
  });

  it("should give the same answer to the same pulse", () => {
    const answer = (i: number): EcmAnswer =>
      ecmProofAnswer(SEED, 100 + (i % 7), i, i % 5);

    expect(times(1_000, answer)).toEqual(times(1_000, answer));
  });

  it.each<[string, (i: number) => EcmAnswer, (i: number) => EcmAnswer]>([
    [
      "the next pulse, half a second later",
      (i) => ecmProofAnswer(SEED, 100, i, 1),
      (i) => ecmProofAnswer(SEED, 100, i + 60, 1),
    ],
    [
      "a pulse of another source in the same step",
      (i) => ecmProofAnswer(SEED, 100, i, 1),
      (i) => ecmProofAnswer(SEED, 100, i, 2),
    ],
    [
      "the pulse in another missile",
      (i) => ecmProofAnswer(SEED, 100, i, 1),
      (i) => ecmProofAnswer(SEED, 101, i, 1),
    ],
    [
      "the pulse in another world",
      (i) => ecmProofAnswer(SEED, 100, i, 1),
      (i) => ecmProofAnswer(SEED + 1, 100, i, 1),
    ],
    [
      "the pulse with source and tick exchanged",
      (i) => ecmProofAnswer(SEED, 100, i, 100_001),
      (i) => ecmProofAnswer(SEED, 100, 100_001, i),
    ],
  ])("should answer %s independently", (_name, first, second) => {
    const pairs = times(100_000, (i): readonly [EcmAnswer, EcmAnswer] => [
      first(i),
      second(i),
    ]);

    // Whatever the first answer was, one in ten of the second has an effect:
    // 10 % of 100,000 and 10 % of about 10,000, within 5 standard errors.
    const effects = (answers: readonly EcmAnswer[]): number =>
      100 - sharesOf(answers).none;
    const after = (hit: boolean): EcmAnswer[] =>
      pairs.flatMap(([a, b]) => ((a !== "none") === hit ? [b] : []));
    expect(after(true).length).toBeGreaterThan(9_000);
    expect(Math.abs(effects(after(true)) - 10)).toBeLessThan(1.5);
    expect(Math.abs(effects(after(false)) - 10)).toBeLessThan(0.5);
  });
});

describe("WarheadView.ecmAnswer", () => {
  function launched(missileKey: MissileKey): {
    readonly scene: MissileScene;
    readonly id: number;
  } {
    const scene = missileWorld({ worldSeed: SEED });
    const at = add(FAR, vec(5_000, 0, 0));
    const [launcher, target] = [at, add(at, vec(0, 0, -5_000))].map(
      (position) =>
        spawnShip(scene.world, {
          specKey: "viper",
          position,
          radius: hullRadius("viper"),
        }),
    );
    if (launcher === undefined || target === undefined)
      throw new Error("no scene");
    const { missile } = launchAndStep(scene, {
      launcherId: launcher.id,
      targetId: target.id,
      missileKey,
    });
    return { scene, id: missile.id };
  }

  /** What the missile knows of its warhead now. */
  function warheadNow(
    { player, world, combat, options }: MissileScene,
    id: number,
  ): WarheadView {
    const facts = npcStepFactsFor(options, combat, { player, layout, world });
    const warhead = stepView(world, player, layout, undefined, facts).warhead(
      id,
    );
    if (warhead === undefined) throw new Error("the missile has no warhead");
    return warhead;
  }

  /** The answers to 1,000 pulses, ten sources in each of 100 ticks. */
  function pulses(scene: MissileScene, id: number): EcmAnswer[] {
    const { player } = scene;
    const tick = player.tick;
    const answers = times(100, (i) => {
      player.tick = tick + i;
      const warhead = warheadNow(scene, id);
      return times(10, (source) => warhead.ecmAnswer(source));
    }).flat();
    player.tick = tick;
    return answers;
  }

  it("should destroy a standard missile at every pulse", () => {
    const { scene, id } = launched("EQ_MISSILE");

    expect(new Set(pulses(scene, id))).toEqual(new Set(["destroy"]));
  });

  it("should draw for a hardened missile from the world's seed, its id, the tick and the source", () => {
    const { scene, id } = launched("EQ_HARDENED_MISSILE");
    const { tick } = scene.player;

    const answers = pulses(scene, id);

    expect(answers).toEqual(
      times(1_000, (i) =>
        ecmProofAnswer(SEED, id, tick + Math.floor(i / 10), i % 10),
      ),
    );
    expect(new Set(answers).size).toBe(3);
  });

  it("should change neither the world nor a stored stream", () => {
    const { scene, id } = launched("EQ_HARDENED_MISSILE");
    const { world } = scene;
    const streams = () =>
      structuredClone([world.rng, ...world.store.live.map(({ rng }) => rng)]);
    const hash = (): string => hashWorld(scene.player, world, scene.combat);
    const before = { hash: hash(), streams: streams() };

    pulses(scene, id);

    expect({ hash: hash(), streams: streams() }).toEqual(before);
  });
});

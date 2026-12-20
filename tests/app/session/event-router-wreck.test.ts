// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The path from a burning wreck to the explosion layer (Phase 29, QUAL-14,
 * D-05, D-12; Phase 32, D-08).
 *
 * A wreck is stepped in the real simulation until it burns out; the events of
 * every step go through the real router with the real dock-feedback
 * subscriber, over a recording double of the scene's explosion layer. What the
 * layer receives is what the player would see: one cloud drawn with the
 * compiled wreckage setting, no flash, where the wreck was and drifting with
 * it, when the wreck's model has no debris record; with the compiled debris
 * records, the clouds the model lists in Oolite (D-08). Nothing is credited,
 * and a pod or a plate that is destroyed draws nothing. The docking cases use
 * the real layer instead of the double.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";
import * as THREE from "three";

import { createSessionState } from "../../../src/app/session/context.js";
import type { SessionState } from "../../../src/app/session/context.js";
import {
  createDockFeedbackFlow,
  createEventRouter,
} from "../../../src/app/session/event-router.js";
import { ExplosionCatalogueSchema } from "../../../src/content/schemas/explosion.js";
import { DebrisCatalogueSchema } from "../../../src/content/schemas/ship-debris.js";
import type { DebrisRecord } from "../../../src/content/types.js";
import { createExplosionLayer } from "../../../src/render/bodies/explosions.js";
import { createLaserShotLayer } from "../../../src/render/bodies/laser-shots.js";
import type { SystemScene } from "../../../src/render/system-scene.js";
import { DEFAULT_LASER_MOUNTS } from "../../../src/sim/combat/mounts.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { stepFlight } from "../../../src/sim/flight/step.js";
import { identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import { killShip } from "../../../src/sim/world/kill.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { debrisFixture, FIXTURE_WRECKS } from "../../helpers/debris-fixture.js";
import { realHullTable } from "../../helpers/hull-table.js";
import { laveFixture } from "../../helpers/lave.js";

const lave = laveFixture();
const { layout, config } = lave;

const SETTINGS = ExplosionCatalogueSchema.parse(
  JSON.parse(readFileSync("src/content/generated/explosions.json", "utf8")),
);
const WRECKAGE_SETTING = SETTINGS.find(
  (record) => record.key === "oolite-wreckage-explosion",
);
const SHIP_SETTING = SETTINGS.find(
  (record) => record.key === "oolite-default-ship-explosion",
);
const FRAGMENT_SETTING = SETTINGS.find(
  (record) => record.key === "oolite-fragment-explosion",
);
const FRAGMENT_B_SETTING = SETTINGS.find(
  (record) => record.key === "oolite-fragment-explosion-b",
);

/** The compiled debris records (ships-debris.json), each wreck with its list. */
const DEBRIS: readonly DebrisRecord[] = DebrisCatalogueSchema.parse(
  JSON.parse(readFileSync("src/content/generated/ships-debris.json", "utf8")),
);

/** Far from the station and the planet, so nothing mass-locks the player. */
const FAR = vec(1e7, 0, 0);

/** A wreck of energy 50 burns out on its 7th tick (`heat-death-blast.test.ts`). */
const BURN_OUT_TICKS = 7;

interface Rig {
  readonly ctx: SessionState;
  readonly added: unknown[][];
  readonly dispatch: (events: readonly SimEvent[]) => void;
}

/** The real router with the real dock-feedback subscriber over a recording layer. */
function rig(
  options: {
    scene?: boolean;
    setting?: boolean;
    /** The debris records and every setting by key (Phase 32, D-08). */
    models?: readonly DebrisRecord[];
  } = {},
): Rig {
  const ctx = createSessionState({
    system: lave.system,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  ctx.core.state = initFlightState(layout);
  ctx.core.state.flightTime = 12.5;
  const added: unknown[][] = [];
  if (options.scene !== false) {
    ctx.core.scene = {
      explosions: {
        add: (...args: unknown[]) => {
          added.push(args);
        },
      },
    } as unknown as SystemScene;
  }
  ctx.core.npcTraffic = {
    ...(options.setting === false
      ? {}
      : { explosion: SHIP_SETTING, wreckageExplosion: WRECKAGE_SETTING }),
    ...(options.models === undefined
      ? {}
      : {
          debrisModels: options.models,
          explosionSettings: new Map(
            SETTINGS.map((record) => [record.key, record] as const),
          ),
        }),
  } as unknown as SessionState["core"]["npcTraffic"];
  const noop = (): undefined => undefined;
  const router = createEventRouter(ctx, {
    stationFlow: noop,
    damageFlow: noop,
    hudMessages: noop,
    dockFeedback: createDockFeedbackFlow(ctx, {
      messages: { enqueue: noop },
    }),
    hyperspaceFlow: noop,
  });
  return {
    ctx,
    added,
    dispatch: (events) => {
      for (const event of events) router.dispatch(event);
    },
  };
}

function flyingPlayer(): FlightState {
  const state = initFlightState(layout);
  stepFlight(state, layout, config, ZERO_INTENT, [{ kind: "launch" }], DT);
  stepFlight(state, layout, config, ZERO_INTENT, [{ kind: "skipLaunch" }], DT);
  state.position = FAR;
  state.orientation = identity();
  state.speed = 0;
  return state;
}

function spawnWreck(world: World, at: Vec3, velocity: Vec3): number {
  const model = FIXTURE_WRECKS[0];
  if (model === undefined) throw new Error("no wreck model");
  const result = spawnEntity(
    world,
    {
      kind: "wreckage",
      specKey: model.key,
      scanClass: "CLASS_NO_DRAW",
      position: at,
      orientation: identity(),
      radius: model.radius,
      speed: 0,
      velocity,
      ai: null,
      maxEnergy: 50,
      energyRechargeRate: 0,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity.id;
}

/** Step the real simulation until `limit` ticks have run; every event, in order. */
function runTicks(world: World, limit: number): SimEvent[] {
  const player = flyingPlayer();
  const combat = createPlayerCombatState();
  const all: SimEvent[] = [];
  for (let i = 0; i < limit; i += 1) {
    all.push(
      ...stepSim(
        player,
        world,
        layout,
        config,
        ZERO_INTENT,
        [],
        DT,
        {
          combat: {
            mounts: DEFAULT_LASER_MOUNTS,
            hulls: realHullTable(),
            debris: debrisFixture(),
          },
        },
        combat,
      ),
    );
  }
  return all;
}

describe("a wreck that burns out shows one wreckage cloud (QUAL-14, D-05)", () => {
  it("adds the cloud once, with the wreckage setting, no flash and the wreck's own place, radius and drift", () => {
    expect(WRECKAGE_SETTING).toBeDefined();
    const world = createWorld(61);
    const at = vec(1e7, 0, -90);
    const wreckId = spawnWreck(world, at, vec(3, 0, 0));
    const events = runTicks(world, BURN_OUT_TICKS);
    // The wreck is gone, and the world told the app of it only by the signal.
    expect(world.store.get(wreckId)).toBeUndefined();
    const { added, dispatch } = rig();
    dispatch(events);
    expect(added).toHaveLength(1);
    const [position, radius, setting, flightTime, options] = added[0] ?? [];
    expect(setting).toBe(WRECKAGE_SETTING);
    expect(setting).not.toBe(SHIP_SETTING);
    expect(flightTime).toBe(12.5);
    expect(radius).toBeCloseTo(FIXTURE_WRECKS[0]?.radius ?? Number.NaN, 5);
    // Where the wreck was when it burned out: it drifts first, then burns.
    const drifted = 3 * DT * BURN_OUT_TICKS;
    expect((position as Vec3).x).toBeCloseTo(at.x + drifted, 3);
    expect((position as Vec3).z).toBeCloseTo(at.z, 3);
    // No flash, and the cloud drifts with the wreck.
    expect(options).toEqual({ flash: false, velocity: { x: 3, y: 0, z: 0 } });
  });

  it("draws nothing while the wreck is still burning", () => {
    const world = createWorld(62);
    spawnWreck(world, vec(1e7, 0, -90), vec(0, 0, 0));
    const events = runTicks(world, BURN_OUT_TICKS - 1);
    const { added, dispatch } = rig();
    dispatch(events);
    expect(added).toEqual([]);
  });

  it("draws nothing for a pod or a plate that is destroyed", () => {
    const world = createWorld(63);
    const events: SimEvent[] = [];
    for (const [kind, specKey] of [
      ["cargo", "barrel"],
      ["cargo", "alloy"],
    ] as const) {
      const result = spawnEntity(
        world,
        {
          kind,
          specKey,
          scanClass: "CLASS_CARGO",
          position: vec(1e7, 0, -90),
          orientation: identity(),
          radius: 5,
          speed: 0,
          ai: null,
          maxEnergy: 1,
          energyRechargeRate: 0,
        },
        0,
      );
      if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
      killShip(world, result.entity.id, 0, events);
    }
    const { added, dispatch } = rig();
    dispatch(events);
    expect(events).toEqual([]);
    expect(added).toEqual([]);
  });

  it("does nothing, and does not throw, with no scene", () => {
    const { added, dispatch } = rig({ scene: false });
    expect(() => {
      dispatch([
        {
          kind: "wreckExploded",
          position: vec(1, 2, 3),
          radius: 20,
          specKey: "wreckage-component",
          velocity: vec(0, 0, 0),
        },
      ]);
    }).not.toThrow();
    expect(added).toEqual([]);
  });

  it("does nothing, and does not throw, with no wreckage setting (traffic off)", () => {
    const event: SimEvent = {
      kind: "wreckExploded",
      position: vec(1, 2, 3),
      radius: 20,
      specKey: "wreckage-component",
      velocity: vec(0, 0, 0),
    };
    const noSetting = rig({ setting: false });
    expect(() => {
      noSetting.dispatch([event]);
    }).not.toThrow();
    const noTraffic = rig();
    noTraffic.ctx.core.npcTraffic = undefined;
    expect(() => {
      noTraffic.dispatch([event]);
    }).not.toThrow();
    expect(noSetting.added).toEqual([]);
    expect(noTraffic.added).toEqual([]);
  });

  it("uses the same wreckage setting whatever the radius", () => {
    const { added, dispatch } = rig();
    const radii = [5, 20, 80];
    for (const radius of radii) {
      dispatch([
        {
          kind: "wreckExploded",
          position: vec(0, 0, 0),
          radius,
          specKey: "wreckage-component",
          velocity: vec(0, 0, 0),
        },
      ]);
    }
    expect(added.map((call) => call[1])).toEqual(radii);
    for (const call of added) expect(call[2]).toBe(WRECKAGE_SETTING);
  });
});

describe("a wreck draws the explosions its model lists in Oolite (Phase 32, D-08)", () => {
  const VELOCITY = vec(3, -1, 2);

  function exploded(specKey: string): SimEvent {
    return {
      kind: "wreckExploded",
      position: vec(10, 20, 30),
      radius: 17.28,
      specKey,
      velocity: VELOCITY,
    };
  }

  it("draws a wreckage-component wreck as the wreckage cloud and the fragments, neither with a flash, both drifting with it", () => {
    expect(FRAGMENT_SETTING).toBeDefined();
    const { added, dispatch } = rig({ models: DEBRIS });
    dispatch([exploded("wreckage-component")]);
    expect(added).toHaveLength(2);
    expect(added.map((call) => call[2])).toEqual([
      WRECKAGE_SETTING,
      FRAGMENT_SETTING,
    ]);
    for (const [index, call] of added.entries()) {
      const [position, radius, , flightTime, options] = call;
      expect(position).toEqual(vec(10, 20, 30));
      expect(radius).toBe(17.28);
      expect(flightTime).toBe(12.5);
      // Each add its own seed variant, so the two clouds differ.
      expect(options).toEqual({
        flash: false,
        velocity: VELOCITY,
        variant: index,
      });
    }
  });

  it("shows a wreckage-component wreck on the real layer as the cloud mesh and the fragments mesh, no flash", () => {
    const built = rig({ models: DEBRIS });
    const explosions = createExplosionLayer(() => new THREE.Texture(), "/");
    built.ctx.core.scene = { explosions } as unknown as SystemScene;
    built.dispatch([exploded("wreckage-component")]);
    explosions.update(vec(0, 0, 0), new THREE.Quaternion(), 12.6);
    const shown = explosions.root.children
      .filter((mesh) => mesh.visible)
      .map((mesh) => [mesh.name, (mesh as THREE.InstancedMesh).count]);
    expect(shown).toEqual([
      ["explosionCloud:oolite-particle-cloud2.png", 10],
      ["explosionCloud:oolite-particle-fragments.png", 5],
    ]);
  });

  // The todo's table (`shipdata.plist:4232, 4564-4583`), written out, not
  // read from the compiled records.
  it.each([
    [
      "wreckage-component",
      ["oolite-wreckage-explosion", "oolite-fragment-explosion"],
    ],
    [
      "more-wreckage2",
      ["oolite-wreckage-explosion", "oolite-fragment-explosion-b"],
    ],
    ["more-wreckage3", ["oolite-wreckage-explosion"]],
    ["more-wreckage4", ["oolite-fragment-explosion"]],
    ["more-wreckage5", ["oolite-fragment-explosion-b"]],
  ] as const)(
    "draws a %s wreck as exactly %j, none with a flash",
    (model, settings) => {
      const { added, dispatch } = rig({ models: DEBRIS });
      dispatch([exploded(model)]);
      expect(
        added.map((call) => (call[2] as { readonly key: string }).key),
      ).toEqual(settings);
      for (const call of added) {
        expect(call[4]).toMatchObject({ flash: false, velocity: VELOCITY });
      }
    },
  );

  it("keeps Phase 29's wreckage cloud for a spec key that has no debris record", () => {
    const { added, dispatch } = rig({ models: DEBRIS });
    dispatch([exploded("no-such-wreck")]);
    expect(added).toHaveLength(1);
    expect(added[0]?.[2]).toBe(WRECKAGE_SETTING);
    expect(added[0]?.[4]).toEqual({ flash: false, velocity: VELOCITY });
  });

  it("keeps the wreckage cloud for a record with no list, and skips a listed key that is not compiled", () => {
    const wreck = DEBRIS.find((record) => record.key === "wreckage-component");
    if (wreck === undefined) throw new Error("no wreckage-component record");
    const models: DebrisRecord[] = [
      { ...wreck, key: "unlisted", explosionType: null },
      {
        ...wreck,
        key: "half-compiled",
        explosionType: ["no-such-setting", "oolite-fragment-explosion-b"],
      },
    ];
    const { added, dispatch } = rig({ models });
    dispatch([exploded("unlisted")]);
    expect(added.map((call) => call[2])).toEqual([WRECKAGE_SETTING]);
    added.length = 0;
    dispatch([exploded("half-compiled")]);
    expect(added.map((call) => call[2])).toEqual([FRAGMENT_B_SETTING]);
    // The skipped key keeps its index: the variant is the list position.
    expect(added[0]?.[4]).toEqual({
      flash: false,
      velocity: VELOCITY,
      variant: 1,
    });
  });

  it("draws nothing for a listed wreck without the explosion settings (traffic off)", () => {
    const noSetting = rig({ setting: false, models: DEBRIS });
    if (noSetting.ctx.core.npcTraffic === undefined) {
      throw new Error("no traffic content");
    }
    noSetting.ctx.core.npcTraffic = {
      debrisModels: DEBRIS,
    } as unknown as SessionState["core"]["npcTraffic"];
    expect(() => {
      noSetting.dispatch([exploded("wreckage-component")]);
    }).not.toThrow();
    expect(noSetting.added).toEqual([]);
  });
});

describe("docking empties the explosion and laser shot layers (Phase 29 review, IN-03; todo 2026-12-16)", () => {
  const WRECK_EXPLODED: SimEvent = {
    kind: "wreckExploded",
    position: vec(1, 2, 3),
    radius: 20,
    specKey: "wreckage-component",
    velocity: vec(0, 0, 0),
  };
  const SHIP_DESTROYED: SimEvent = {
    kind: "shipDestroyed",
    id: 101,
    position: vec(4, 5, 6),
    radius: 20,
    velocity: vec(0, 0, 0),
    specKey: "viper",
    killer: 0,
  };
  const DOCKED: SimEvent = { kind: "docked", via: "manual", clockDelta: 0 };

  const LASER_FIRED: SimEvent = {
    kind: "laserFired",
    shooter: 0,
    playerShot: true,
    from: vec(0, 0, 0),
    to: vec(0, 0, -100),
    laserKind: "pulse",
  };

  /**
   * The rig over the real layers; `shown` draws one frame of the explosions on
   * the flight clock, `shotsShown` one frame of the laser shots (the draw
   * range in quads, as the renderer would draw it).
   */
  function withRealLayer(): Rig & {
    readonly shown: () => number;
    readonly shotsShown: () => number;
  } {
    const built = rig();
    const explosions = createExplosionLayer(() => new THREE.Texture(), "/");
    const shots = createLaserShotLayer();
    built.ctx.core.scene = { explosions, shots } as unknown as SystemScene;
    return {
      ...built,
      shown: () => {
        explosions.update(
          vec(0, 0, 0),
          new THREE.Quaternion(),
          built.ctx.core.state?.flightTime ?? Number.NaN,
        );
        return explosions.root.children.filter((mesh) => mesh.visible).length;
      },
      shotsShown: () => {
        const state = built.ctx.core.state;
        shots.update(
          vec(0, 0, 0),
          state?.flightTime ?? Number.NaN,
          state === undefined
            ? undefined
            : { position: state.position, orientation: state.orientation },
        );
        return shots.root.visible ? shots.root.geometry.drawRange.count / 6 : 0;
      },
    };
  }

  it("shows no cloud of the last flight at the next launch, and draws the next flight's", () => {
    const { dispatch, shown } = withRealLayer();
    dispatch([WRECK_EXPLODED, SHIP_DESTROYED]);
    // The cloud mesh and the ship's flash.
    expect(shown()).toBe(2);

    // The flight clock stands still while docked, so nothing expires there.
    dispatch([DOCKED]);
    expect(shown()).toBe(0);
    dispatch([{ kind: "launched" }]);
    expect(shown()).toBe(0);

    dispatch([WRECK_EXPLODED]);
    expect(shown()).toBe(1);
  });

  it("shows no laser shot of the last flight at the next launch, and draws the next flight's", () => {
    const { dispatch, shotsShown } = withRealLayer();
    dispatch([LASER_FIRED]);
    expect(shotsShown()).toBe(1);

    // The flight clock stands still while docked, so the shot would not expire.
    dispatch([DOCKED]);
    expect(shotsShown()).toBe(0);
    dispatch([{ kind: "launched" }]);
    expect(shotsShown()).toBe(0);

    dispatch([LASER_FIRED]);
    expect(shotsShown()).toBe(1);
  });

  it("does nothing, and does not throw, with no scene", () => {
    const { dispatch } = rig({ scene: false });
    expect(() => {
      dispatch([DOCKED]);
    }).not.toThrow();
  });
});

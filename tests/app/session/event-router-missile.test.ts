// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The path from a missile's events to the explosion layer (Phase 35, CBT-22,
 * D-06, D-06a, D-07, D-08).
 *
 * The real router with the real dock-feedback subscriber over a recording double
 * of the scene's explosion layer: a detonation asks for the detonation look,
 * every other end for the break-up look, a launch for the textures, and no arm
 * reads an id, a velocity or the world.
 *
 * Then the whole path: the events of whole steps of a world, through the same
 * router, into the real explosion layer, of which only the texture loader is a
 * double.
 */

import { readFileSync } from "node:fs";

import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { createSessionState } from "../../../src/app/session/context.js";
import type { SessionState } from "../../../src/app/session/context.js";
import {
  createDockFeedbackFlow,
  createEventRouter,
} from "../../../src/app/session/event-router.js";
import { ExplosionCatalogueSchema } from "../../../src/content/schemas/explosion.js";
import { createExplosionLayer } from "../../../src/render/bodies/explosions.js";
import type { SystemScene } from "../../../src/render/system-scene.js";
import { playerLaserRay } from "../../../src/sim/combat/aim.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { add, rotate, scale, sub, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { PLAYER_ID } from "../../../src/sim/world/ids.js";
import { requestMissileLaunch } from "../../../src/sim/world/missile-launch.js";
import type { MissileLaunchRequest } from "../../../src/sim/world/missile-launch.js";
import { laveFixture } from "../../helpers/lave.js";
import {
  launchAndStep,
  missilesOf,
  missileWorld,
  stepMissiles,
  stepWithEnds,
} from "../../helpers/missile-scenario.js";
import type { MissileScene } from "../../helpers/missile-scenario.js";
import { FAR } from "../../helpers/scoop-scenario.js";
import {
  FACING_PLUS_Z,
  hullRadius,
  spawnShip,
} from "../../sim/npc/world-support.js";

const lave = laveFixture();

const SHIP_SETTING = ExplosionCatalogueSchema.parse(
  JSON.parse(readFileSync("src/content/generated/explosions.json", "utf8")),
).find((record) => record.key === "oolite-default-ship-explosion");

const FLIGHT_TIME = 12.5;

/** The traffic content of a rig: with the ship setting, without it, or none. */
type Traffic = "setting" | "no setting" | "off";

/** Every call on the explosion layer, in order: the method, then its arguments. */
type Calls = unknown[][];

function recordingScene(calls: Calls): SystemScene {
  const record =
    (method: string) =>
    (...args: unknown[]): void => {
      calls.push([method, ...args]);
    };
  return {
    explosions: {
      add: record("add"),
      addCollapse: record("addCollapse"),
      addMissileBurst: record("addMissileBurst"),
      loadMissileBurst: record("loadMissileBurst"),
    },
  } as unknown as SystemScene;
}

/** The real router with the real dock-feedback subscriber; the rest is deaf. */
function routerFor(
  ctx: SessionState,
  enqueue: (...args: unknown[]) => void,
): (event: SimEvent) => void {
  const noop = (): undefined => undefined;
  const router = createEventRouter(ctx, {
    stationFlow: noop,
    damageFlow: noop,
    hudMessages: noop,
    dockFeedback: createDockFeedbackFlow(ctx, { messages: { enqueue } }),
    hyperspaceFlow: noop,
  });
  return (event) => {
    router.dispatch(event);
  };
}

interface Rig {
  readonly ctx: SessionState;
  readonly calls: Calls;
  readonly messages: unknown[][];
  readonly dispatch: (event: SimEvent) => void;
}

/** The real router with the real dock-feedback subscriber over a recording layer. */
function rig(traffic: Traffic = "setting"): Rig {
  const ctx = createSessionState({
    system: lave.system,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  ctx.core.state = initFlightState(lave.layout);
  ctx.core.state.flightTime = FLIGHT_TIME;
  const calls: Calls = [];
  ctx.core.scene = recordingScene(calls);
  ctx.core.npcTraffic = (
    traffic === "off"
      ? undefined
      : traffic === "setting"
        ? { explosion: SHIP_SETTING }
        : {}
  ) as SessionState["core"]["npcTraffic"];
  const messages: unknown[][] = [];
  const dispatch = routerFor(ctx, (...args) => {
    messages.push(args);
  });
  return { ctx, calls, messages, dispatch };
}

const POSITION = vec(100, -20, 3000);
const FORWARD = vec(0, 0.6, -0.8);

const launched: SimEvent = {
  kind: "missileLaunched",
  missile: 102,
  shooter: 101,
  target: 103,
};

function detonated(position: Vec3, forward: Vec3): SimEvent {
  return { kind: "missileDetonated", missile: 102, position, forward };
}

function destroyed(position: Vec3, forward: Vec3): SimEvent {
  return { kind: "missileDestroyed", position, forward };
}

const ENDS = [
  ["missileDetonated", "detonation", detonated],
  ["missileDestroyed", "breakup", destroyed],
] as const;

describe("a missile's events reach the explosion layer (D-06, D-07)", () => {
  it.each(ENDS)(
    "%s adds one burst of the %s look: two vectors, the look and the time, no id and no velocity",
    (_kind, look, event) => {
      const { calls, dispatch } = rig();
      dispatch(event(POSITION, FORWARD));
      expect(calls).toStrictEqual([
        ["addMissileBurst", POSITION, FORWARD, look, FLIGHT_TIME],
      ]);
    },
  );

  it("asks for the textures at a launch and draws nothing", () => {
    const { calls, dispatch } = rig();
    dispatch(launched);
    expect(calls).toStrictEqual([["loadMissileBurst"]]);
  });

  it("gives two ends of one step two bursts, in the order of their events", () => {
    const { calls, dispatch } = rig();
    const other = vec(-700, 40, 90);
    dispatch(destroyed(other, FORWARD));
    dispatch(detonated(POSITION, FORWARD));
    expect(calls).toStrictEqual([
      ["addMissileBurst", other, FORWARD, "breakup", FLIGHT_TIME],
      ["addMissileBurst", POSITION, FORWARD, "detonation", FLIGHT_TIME],
    ]);
  });

  it("reads the live scene and the flight time at the call", () => {
    const { ctx, calls, dispatch } = rig();
    const later: Calls = [];
    ctx.core.scene = recordingScene(later);
    if (ctx.core.state !== undefined) ctx.core.state.flightTime = 40;
    dispatch(launched);
    dispatch(detonated(POSITION, FORWARD));
    expect(calls).toEqual([]);
    expect(later).toStrictEqual([
      ["loadMissileBurst"],
      ["addMissileBurst", POSITION, FORWARD, "detonation", 40],
    ]);
  });

  it.each(["no setting", "off"] as const)(
    "needs no compiled ship explosion setting (traffic content: %s)",
    (traffic) => {
      const { calls, dispatch } = rig(traffic);
      dispatch(launched);
      dispatch(detonated(POSITION, FORWARD));
      dispatch(destroyed(POSITION, FORWARD));
      expect(calls.map(([method]) => method)).toEqual([
        "loadMissileBurst",
        "addMissileBurst",
        "addMissileBurst",
      ]);
    },
  );

  it("shows no message", () => {
    const { messages, dispatch } = rig();
    dispatch(launched);
    dispatch(detonated(POSITION, FORWARD));
    dispatch(destroyed(POSITION, FORWARD));
    expect(messages).toEqual([]);
  });

  it("reads no id of the event and nothing of the world", () => {
    const { ctx, calls, dispatch } = rig();
    const forbidden = (name: string): PropertyDescriptor => ({
      get: () => {
        throw new Error(`the router read ${name}`);
      },
    });
    Object.defineProperty(
      ctx.core,
      "worldLifecycle",
      forbidden("the world lifecycle"),
    );
    const sealed = (event: SimEvent, ids: readonly string[]): SimEvent =>
      ids.reduce<SimEvent>(
        (copy, id) => Object.defineProperty(copy, id, forbidden(id)),
        { ...event },
      );
    expect(() => {
      dispatch(sealed(launched, ["missile", "shooter", "target"]));
      dispatch(sealed(detonated(POSITION, FORWARD), ["missile"]));
    }).not.toThrow();
    expect(calls).toHaveLength(2);
  });

  it("does nothing, and does not throw, without a scene or before a flight", () => {
    const { ctx, calls, messages, dispatch } = rig();
    ctx.core.scene = undefined;
    const all = [
      launched,
      detonated(POSITION, FORWARD),
      destroyed(POSITION, FORWARD),
    ];
    expect(() => {
      for (const event of all) dispatch(event);
      // A session that has not flown yet: no scene and no flight state.
      ctx.core.state = undefined;
      for (const event of all) dispatch(event);
    }).not.toThrow();
    expect(calls).toEqual([]);
    expect(messages).toEqual([]);
  });
});

const TEXTURE_URLS = [
  "/base/textures/oolite-particle-blur.png",
  "/base/textures/oolite-particle-cloud2.png",
  "/base/textures/oolite-particle-flash.png",
];

/** A session over `scene`'s player whose explosion layer is the real one. */
function drawingRig(scene: MissileScene) {
  const urls: string[] = [];
  const layer = createExplosionLayer((url) => {
    urls.push(url);
    return new THREE.Texture();
  }, "/base/");
  const ctx = createSessionState({
    system: lave.system,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  ctx.core.state = scene.player;
  ctx.core.scene = {
    explosions: layer,
    // The player's laser is drawn by another layer, which this test leaves out.
    shots: { add: () => undefined },
  } as unknown as SystemScene;
  const dispatch = routerFor(ctx, () => undefined);
  const mesh = layer.root.getObjectByName("explosionMissileBurst");
  if (!(mesh instanceof THREE.Mesh)) throw new Error("no missile burst mesh");
  const geometry = mesh.geometry as THREE.InstancedBufferGeometry;
  return {
    urls,
    dispatch: (events: readonly SimEvent[]) => {
      for (const event of events) dispatch(event);
    },
    /**
     * One frame `after` seconds from now with the camera at `eye`: the bursts
     * live in it, the sprites drawn and the first sprite's centre.
     */
    frame(eye: Vec3, after: number) {
      layer.update(
        eye,
        new THREE.Quaternion(),
        scene.player.flightTime + after,
      );
      const centres = geometry.getAttribute("iCentre");
      return {
        bursts: layer.missileBurstCounts(),
        sprites: geometry.instanceCount,
        first: [centres.getX(0), centres.getY(0), centres.getZ(0)],
      };
    },
  };
}

const ofKind = <K extends SimEvent["kind"]>(
  events: readonly SimEvent[],
  kind: K,
): Extract<SimEvent, { kind: K }>[] =>
  events.filter(
    (event): event is Extract<SimEvent, { kind: K }> => event.kind === kind,
  );

function park(scene: MissileScene, specKey: string, position: Vec3): Entity {
  return spawnShip(scene.world, {
    specKey,
    position,
    orientation: FACING_PLUS_Z,
    radius: hullRadius(specKey),
  });
}

/** The player launches at a parked Python 12 km ahead of it. */
function playerLaunch(scene: MissileScene): MissileLaunchRequest {
  const python = park(scene, "python", add(FAR, vec(0, 0, -12_000)));
  return {
    launcherId: PLAYER_ID,
    targetId: python.id,
    missileKey: "EQ_MISSILE",
  };
}

/**
 * The player's fore laser, 1,500 m behind the missile and along its nose, fires
 * in whole steps until the missile is gone.
 */
function shootDown(scene: MissileScene, missile: Entity): SimEvent[] {
  const { player, world, combat, options } = scene;
  player.orientation = { ...missile.orientation };
  const mount = playerLaserRay(
    vec(0, 0, 0),
    player.orientation,
    "fore",
    "EQ_WEAPON_PULSE_LASER",
  ).origin;
  const nose = rotate(missile.orientation, vec(0, 0, -1));
  player.position = sub(sub(missile.position, scale(nose, 1_500)), mount);
  const events: SimEvent[] = [];
  for (let i = 0; i < 60 && missilesOf(world).length > 0; i += 1) {
    events.push(
      ...stepSim(
        player,
        world,
        lave.layout,
        lave.config,
        { ...ZERO_INTENT, fire: true },
        [],
        DT,
        options,
        combat,
      ),
    );
  }
  return events;
}

const ENDINGS = [
  {
    how: "detonates",
    kind: "missileDetonated",
    bursts: { detonation: 1, breakup: 0 },
    end: (scene: MissileScene, missile: Entity) =>
      stepWithEnds(scene, new Map([[missile.id, "detonate"]])),
  },
  {
    how: "is shot down",
    kind: "missileDestroyed",
    bursts: { detonation: 0, breakup: 1 },
    end: shootDown,
  },
] as const;

describe("from a real step to the drawn sprites (D-06a, D-08)", () => {
  it.each(ENDINGS)(
    "asks for the textures at the launch and draws the burst where a missile $how",
    ({ kind, bursts, end }) => {
      const scene = missileWorld();
      const rig = drawingRig(scene);
      const request = playerLaunch(scene);
      rig.dispatch(stepMissiles(scene, 5));
      expect(rig.urls).toEqual([]);

      const { missile, events } = launchAndStep(scene, request, 60);
      expect(ofKind(events, "missileLaunched")).toHaveLength(1);
      rig.dispatch(events);
      expect([...rig.urls].sort()).toEqual(TEXTURE_URLS);
      expect(rig.frame(missile.position, 0).sprites).toBe(0);

      const last = end(scene, missile);
      const [ended] = ofKind(last, kind);
      if (ended === undefined) throw new Error(`no ${kind}`);
      rig.dispatch(last);

      // 500 m behind the end as the camera looks, along -Z.
      const eye = add(ended.position, vec(0, 0, 500));
      const young = rig.frame(eye, 0.05);
      expect(young.bursts).toEqual(bursts);
      expect(young.sprites).toBeGreaterThan(0);
      // The first sprite is the burst's own light, on its centre.
      expect(young.first[0]).toBeCloseTo(0, 3);
      expect(young.first[1]).toBeCloseTo(0, 3);
      expect(young.first[2]).toBeCloseTo(-500, 3);
      // It stays there: a missile's speed would have carried it over 200 m.
      expect(rig.frame(eye, 0.3).first).toEqual(young.first);
    },
  );

  it("asks for no texture again at a second launch", () => {
    const scene = missileWorld();
    const rig = drawingRig(scene);
    const request = playerLaunch(scene);
    rig.dispatch(launchAndStep(scene, request, 60).events);
    const second = launchAndStep(scene, request).events;
    expect(ofKind(second, "missileLaunched")).toHaveLength(1);
    rig.dispatch(second);
    expect([...rig.urls].sort()).toEqual(TEXTURE_URLS);
  });

  it("keeps eight bursts of nine ends in one step (ends without a blast)", () => {
    const scene = missileWorld();
    const rig = drawingRig(scene);
    for (let i = 1; i <= 9; i += 1) {
      const at = add(FAR, vec(2_000 * i, 0, 0));
      requestMissileLaunch(scene.world, {
        launcherId: park(scene, "viper", at).id,
        targetId: park(scene, "python", add(at, vec(0, 0, 12_000))).id,
        missileKey: "EQ_MISSILE",
      });
    }
    rig.dispatch(stepMissiles(scene, 1));
    const missiles = missilesOf(scene.world);
    expect(missiles).toHaveLength(9);

    // Self-destruction is an end without a blast: no blast reaches a neighbour.
    const events = stepWithEnds(
      scene,
      new Map(missiles.map(({ id }) => [id, "selfDestruct"])),
    );
    expect(ofKind(events, "missileDestroyed")).toHaveLength(9);
    expect(() => {
      rig.dispatch(events);
    }).not.toThrow();

    const drawn = rig.frame(FAR, 0.05);
    expect(drawn.bursts).toEqual({ detonation: 0, breakup: 8 });
    expect(drawn.sprites).toBeGreaterThan(0);
  });
});

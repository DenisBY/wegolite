// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The render driver's redraw decision against a fake session context (Phase 8,
 * D-12 step 3, G-8).
 *
 * Node only, no DOM, no WebGL: a real `SessionState`, the real redraw gate and
 * recording doubles for everything the driver draws with. The decision keys on
 * the identity of the live flight state, the live scene and the live nebula
 * revision, so each of them is replaced or advanced behind the driver's back and
 * the next frame must draw. A driver that had captured any of them at
 * construction would keep skipping.
 */

import { readFileSync } from "node:fs";

import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { describe, expect, it } from "vitest";

import {
  IDLE_SETTLE_DRAWS,
  createRedrawGate,
} from "../../../src/app/redraw-gate.js";
import type { RedrawGate } from "../../../src/app/redraw-gate.js";
import { createNpcModelLoader } from "../../../src/app/npc-models.js";
import type { NpcModelLoader } from "../../../src/app/npc-models.js";
import { createSessionState } from "../../../src/app/session/context.js";
import type { SessionState } from "../../../src/app/session/context.js";
import {
  DEAD_CAMERA_SETBACK_M,
  DEAD_COAST_SPEED_MPS,
  GAME_OVER_FADE_SECONDS,
  createRenderDriver,
  dockContactBoxSize,
  dustShadowOccluders,
  shipBoxSizes,
} from "../../../src/app/session/render-driver.js";
import type { ShadowBodyCandidate } from "../../../src/app/session/render-driver.js";
import type { System } from "../../../src/content/types.js";
import { sceneLightingFor } from "../../../src/render/lighting.js";
import type { Rgb } from "../../../src/render/lighting.js";
import { MAX_SHADOW_OCCLUDERS } from "../../../src/render/shadow.js";
import type { RenderDriver } from "../../../src/app/session/render-driver.js";
import type { WegoliteProbe } from "../../../src/app/probe.js";
import { createWorldLifecycle } from "../../../src/app/session/world-lifecycle.js";
import type { Hud } from "../../../src/render/hud/hud.js";
import type { GameOverOverlay } from "../../../src/ui/game-over.js";
import { createMessageQueue } from "../../../src/render/hud/messages.js";
import type { MessageQueue } from "../../../src/render/hud/messages.js";
import type { SystemScene } from "../../../src/render/system-scene.js";
import { prepareFrameCounters } from "../../../src/render/frame-counters.js";
import {
  computeCockpitCamera,
  computeSlotLaunchCamera,
  computeViewCamera,
  LAUNCH_PRE_ROLL_DURATION,
  launchViewElapsed,
  launchViewStationAngle,
  preRollPose,
  preRollViewTime,
} from "../../../src/render/launch-camera.js";
import {
  createEventRouter,
  createStationFlow,
} from "../../../src/app/session/event-router.js";
import { createSimDriver } from "../../../src/app/session/sim-driver.js";
import type { SimDriver } from "../../../src/app/session/sim-driver.js";
import { createGameLoop } from "../../../src/app/game-loop.js";
import { createLaunchSequence } from "../../../src/app/launch-sequence.js";
import type { KeyboardInputSource } from "../../../src/input/keyboard.js";
import { launchOrientation } from "../../../src/sim/flight/launch.js";
import { interpolatePose } from "../../../src/render/sync.js";
import {
  PlayerController,
  ScriptedLaunchController,
  ZERO_INTENT,
} from "../../../src/sim/flight/controller.js";
import { stepFlight } from "../../../src/sim/flight/step.js";
import { DT } from "../../../src/sim/time.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import {
  hashFlight,
  initFlightState,
  poseOf,
} from "../../../src/sim/flight/state.js";
import { createHintController } from "../../../src/app/hints.js";
import { createBindingMap } from "../../../src/input/bindings.js";
import { formatClock } from "../../../src/render/hud/format.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { marketSeedForSystem } from "../../../src/sim/economy/market.js";
import {
  HYPERSPACE_COUNTDOWN_STEPS,
  countdownSecondsRemaining,
} from "../../../src/sim/hyperspace/countdown.js";
import {
  add,
  axisAngle,
  identity,
  mul,
  normalizeVec,
  quatFromUnitVectors,
  rotate,
  scale,
  sub,
  vec,
} from "../../../src/sim/math.js";
import type { Quat, Vec3 } from "../../../src/sim/math.js";
import type { Facing } from "../../../src/sim/combat/mounts.js";
import { length } from "../../../src/sim/math.js";
import {
  engageTorus,
  nearestSurfaceDistance,
  torusFactor,
} from "../../../src/sim/flight/torus.js";
import { createShipField } from "../../../src/sim/world/ship-field.js";
import { createDust, dustColourFor } from "../../../src/render/bodies/dust.js";
import type { DustFrame } from "../../../src/render/bodies/dust.js";
import {
  NO_ENTITY,
  PLAYER_ID,
  STATION_NAV_BUOY_ID,
} from "../../../src/sim/world/ids.js";
import { buoyPosition } from "../../../src/sim/world/statics.js";
import {
  debrisContacts,
  npcContacts,
} from "../../../src/sim/world/contacts.js";
import type {
  DebrisContact,
  NpcContact,
} from "../../../src/sim/world/contacts.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import { spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import type { TrafficContent } from "../../../src/app/session/traffic.js";
import { populateInertWorld } from "../../../src/sim/world/populate.js";
import type { HudModel } from "../../../src/render/hud/draw.js";
import type { HintId } from "../../../src/settings/schema.js";
import type { SystemLayout } from "../../../src/sim/world/layout.js";
import { laveInertRecords } from "../../helpers/inert-world.js";
import { laveDockGeometry } from "../../helpers/dock-pose.js";
import { laveFixture } from "../../helpers/lave.js";
import {
  commoditiesFixture,
  commodityUnits,
} from "../../helpers/commodities.js";
import { holdPods, holdPodsUsed } from "../../../src/sim/economy/cargo.js";
import { newProfile } from "../../../src/sim/player/profile.js";
import type { PlayerProfile } from "../../../src/sim/player/profile.js";
import type { ScoopStatus } from "../../../src/render/hud/draw.js";

const { system, layout, config } = laveFixture();

/** The renderer double's drawing buffer, in pixels. */
const DRAWING_BUFFER_WIDTH = 1920;
const DRAWING_BUFFER_HEIGHT = 1280;

interface Harness {
  readonly ctx: SessionState;
  readonly gate: RedrawGate;
  readonly driver: RenderDriver;
  readonly renders: number[];
  readonly probeUpdates: number[];
  readonly nebula: { revision: number };
  /** The driver's real message queue, so a row's countdown can be read. */
  readonly messages: MessageQueue;
  /** The HUD canvas double, so its `hidden` flag and marks can be read. */
  readonly hudCanvas: HudCanvasDouble;
  /**
   * The renderer's canvas style double: `filter` is the live value, `writes`
   * every assignment in order (the dead view's fade, D-01).
   */
  readonly canvasStyle: CanvasStyleDouble;
  /** The launch pre-roll the driver reads (quick 261118-os8); idle by default. */
  readonly preRoll: { preRolling: boolean; preRollElapsed: number };
}

/** A scene double: the driver's gate only reads the nebula revision. */
function fakeScene(nebula: { revision: number }): SystemScene {
  return {
    nebulae: { revision: () => nebula.revision },
  } as unknown as SystemScene;
}

/** A loader no test opens or feeds: the rows that do not care about models. */
function idleLoader(): NpcModelLoader {
  return createNpcModelLoader(
    { loadNpcModel: () => new Promise<GLTF>(() => undefined) },
    () => undefined,
  );
}

/** The HUD canvas members the driver writes. */
interface HudCanvasDouble {
  hidden: boolean;
  readonly attributes: Set<string>;
  toggleAttribute(name: string, force: boolean): boolean;
}

/** The `#view` canvas style the driver writes its fade filter to. */
interface CanvasStyleDouble {
  filter: string;
  readonly writes: string[];
}

interface HarnessOptions {
  readonly npcModels?: NpcModelLoader;
  /** Called from inside `renderer.render`, to order it against other calls. */
  readonly onRender?: () => void;
}

function harness(options: HarnessOptions = {}): Harness {
  const ctx = createSessionState({
    system,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  const gate = createRedrawGate();
  const renders: number[] = [];
  const probeUpdates: number[] = [];
  const nebula = { revision: 0 };
  const messages = createMessageQueue();
  const preRoll = { preRolling: false, preRollElapsed: 0 };
  const hudCanvas: HudCanvasDouble = {
    hidden: false,
    attributes: new Set<string>(),
    toggleAttribute(name: string, force: boolean) {
      if (force) this.attributes.add(name);
      else this.attributes.delete(name);
      return force;
    },
  };
  let filter = "";
  const canvasStyle: CanvasStyleDouble = {
    get filter() {
      return filter;
    },
    set filter(value: string) {
      filter = value;
      this.writes.push(value);
    },
    writes: [],
  };
  ctx.core.state = initFlightState(layout);
  ctx.core.scene = fakeScene(nebula);
  const renderer = {
    domElement: { style: canvasStyle },
    // The flight frame draws through `drawFrame`, which resets these once per
    // drawn frame (plan 22.3-15).
    info: {
      autoReset: true,
      reset: () => undefined,
      render: { calls: 0, triangles: 0, frame: 0 },
    },
    render: () => {
      renders.push(1);
      options.onRender?.();
    },
    // The dust's line intensity and point gate read the drawing buffer.
    getDrawingBufferSize: (target: THREE.Vector2) =>
      target.set(DRAWING_BUFFER_WIDTH, DRAWING_BUFFER_HEIGHT),
  } as unknown as THREE.WebGLRenderer;
  // `buildRenderer` prepares the real renderer; `drawFrame` refuses one that
  // was not.
  prepareFrameCounters(renderer);
  const driver = createRenderDriver(ctx, {
    renderer,
    hudCanvas: hudCanvas as unknown as HTMLCanvasElement,
    probe: {} as WegoliteProbe,
    redrawGate: gate,
    messages,
    galaxyById: new Map([[system.id, system]]),
    updateProbe: () => probeUpdates.push(1),
    renderStation: () => undefined,
    targetSystem: () => undefined,
    npcModels: options.npcModels ?? idleLoader(),
    launchSequence: preRoll,
  });
  return {
    ctx,
    gate,
    driver,
    renders,
    probeUpdates,
    nebula,
    messages,
    hudCanvas,
    canvasStyle,
    preRoll,
  };
}

/** Run `frames` loop frames as frame() does: decide, then record a drawn frame. */
function runFrames(h: Harness, frames: number): number {
  let drawn = 0;
  for (let index = 0; index < frames; index += 1) {
    if (h.driver.shouldDraw()) {
      drawn += 1;
      h.gate.drawn(h.driver.drawKeys());
    }
  }
  return drawn;
}

describe("shouldDraw", () => {
  it("draws the settle frames of a docked session and then stops", () => {
    const h = harness();
    expect(h.ctx.core.state?.mode).toBe("docked");
    for (let index = 0; index < IDLE_SETTLE_DRAWS; index += 1) {
      expect(h.driver.shouldDraw()).toBe(true);
      h.gate.drawn(h.driver.drawKeys());
    }
    expect(h.driver.shouldDraw()).toBe(false);
    expect(runFrames(h, 20)).toBe(0);
  });

  it("draws again when the live FlightState object is replaced (a Load)", () => {
    const h = harness();
    expect(runFrames(h, 10)).toBe(IDLE_SETTLE_DRAWS);
    const before = h.ctx.core.state;
    // Structurally equal, a different object: identity is the key (G-8).
    h.ctx.core.state = { ...(before as FlightState) };
    expect(runFrames(h, 10)).toBe(IDLE_SETTLE_DRAWS);
    expect(runFrames(h, 10)).toBe(0);
  });

  it("draws again when the live scene object is replaced (a jump or a quality change)", () => {
    const h = harness();
    expect(runFrames(h, 10)).toBe(IDLE_SETTLE_DRAWS);
    h.ctx.core.scene = fakeScene(h.nebula);
    expect(runFrames(h, 10)).toBe(IDLE_SETTLE_DRAWS);
    expect(runFrames(h, 10)).toBe(0);
  });

  it("draws again when the live scene's nebula revision advances", () => {
    const h = harness();
    expect(runFrames(h, 10)).toBe(IDLE_SETTLE_DRAWS);
    h.nebula.revision += 1;
    expect(runFrames(h, 10)).toBe(IDLE_SETTLE_DRAWS);
    expect(runFrames(h, 10)).toBe(0);
  });

  it("draws again after a redraw request", () => {
    const h = harness();
    expect(runFrames(h, 10)).toBe(IDLE_SETTLE_DRAWS);
    h.gate.request();
    expect(runFrames(h, 10)).toBe(IDLE_SETTLE_DRAWS);
  });

  it("goes quiet while paused in flight and wakes when resumed", () => {
    const h = harness();
    (h.ctx.core.state as FlightState).mode = "inFlight";
    expect(runFrames(h, 5)).toBe(5);
    h.ctx.runtime.paused = true;
    expect(runFrames(h, 10)).toBe(IDLE_SETTLE_DRAWS);
    expect(runFrames(h, 10)).toBe(0);
    h.ctx.runtime.paused = false;
    expect(runFrames(h, 5)).toBe(5);
  });

  it("always draws an inFlight session", () => {
    const h = harness();
    (h.ctx.core.state as FlightState).mode = "inFlight";
    expect(runFrames(h, 30)).toBe(30);
  });

  it("drawKeys returns the live state, scene and nebula revision", () => {
    const h = harness();
    const state = h.ctx.core.state;
    const scene = h.ctx.core.scene;
    h.nebula.revision = 4;
    expect(h.driver.drawKeys()).toEqual([state, scene, 4]);
    expect(h.driver.drawKeys()[0]).toBe(state);
    expect(h.driver.drawKeys()[1]).toBe(scene);
    h.ctx.core.scene = undefined;
    expect(h.driver.drawKeys()).toEqual([state, undefined, 0]);
  });
});

describe("renderFrame", () => {
  it("returns without drawing or publishing while the session is not loaded", () => {
    const h = harness();
    h.ctx.core.state = undefined;
    h.driver.renderFrame(0);
    expect(h.renders).toHaveLength(0);
    expect(h.probeUpdates).toHaveLength(0);
  });
});

/** An Object3D double: the sync step only sets position and quaternion. */
function fakeObject() {
  return {
    visible: true,
    position: { set: () => undefined },
    quaternion: { set: () => undefined },
  };
}

/** What the NPC layer double is handed each frame. */
type NpcUpdate = (
  contacts: readonly NpcContact[],
  cameraWorld: unknown,
  models: ReadonlyMap<string, GLTF>,
) => void;

/** What the explosion layer double is handed each frame. */
type ExplosionUpdate = (
  cameraWorld: unknown,
  cameraQuaternion: unknown,
  flightTime: number,
) => void;

/** What the debris layer double is handed each frame. */
type DebrisUpdate = (
  contacts: readonly DebrisContact[],
  cameraWorld: unknown,
  models: ReadonlyMap<string, GLTF>,
  info: unknown,
  flightTime: number,
) => void;

/** A scene double complete enough for a full `renderFrame` in flight. */
function flyableScene(
  nebula: { revision: number },
  npcUpdate: NpcUpdate = () => undefined,
  explosionUpdate: ExplosionUpdate = () => undefined,
  debrisUpdate: DebrisUpdate = () => undefined,
): SystemScene {
  return {
    npcs: { update: npcUpdate },
    npcFlashers: { update: () => undefined, count: 0 },
    debris: { update: debrisUpdate },
    shots: { update: () => undefined },
    explosions: { update: explosionUpdate },
    // A real camera: the driver projects the dust with its matrices.
    camera: new THREE.PerspectiveCamera(57.2, 1.5),
    planet: { mesh: fakeObject(), update: () => undefined },
    sun: {
      sun: fakeObject(),
      glare: fakeObject(),
      glareAlpha: 0,
      starGlare: fakeObject(),
      starGlareAlpha: 0,
      coronaFlare: system.corona_flare,
      update: () => undefined,
      setGlare: () => undefined,
      setStarGlare: () => undefined,
    },
    // A real root: `applyFrame` reads the placed root's squared distance for
    // the flashers' fade.
    station: {
      root: new THREE.Object3D(),
      update: () => undefined,
      updateFlashers: () => undefined,
      flasherCount: 0,
    },
    ship: fakeObject(),
    navBuoy: fakeObject(),
    witchpoint: fakeObject(),
    buoys: [],
    starfield: fakeObject(),
    dust: { update: () => undefined, setColour: () => undefined },
    scene: {},
    nebulae: { revision: () => nebula.revision },
  } as unknown as SystemScene;
}

/** One buoy update as the buoy double recorded it. */
interface BuoyClocks {
  readonly tumble: number;
  readonly flashers: number | undefined;
}

/**
 * Record the clocks a frame hands the station flashers and a buoy: the lights'
 * time, and the buoy's tumble time (the laser hit-test pose).
 */
function recordFlasherClocks(scene: SystemScene): {
  readonly station: number[];
  readonly buoys: BuoyClocks[];
} {
  const station: number[] = [];
  const buoys: BuoyClocks[] = [];
  (
    scene.station as {
      updateFlashers: (elapsedSeconds: number, distance: number) => void;
    }
  ).updateFlashers = (elapsedSeconds) => station.push(elapsedSeconds);
  Object.assign(scene, {
    buoys: [
      {
        update: (tumble: number, flashers?: number) =>
          buoys.push({ tumble, flashers }),
        setSubentityVisible: () => undefined,
      },
    ],
  });
  return { station, buoys };
}

/** One `Dust.update` call as the dust double recorded it. */
interface DustCall {
  readonly delta: Vec3;
  readonly frame: DustFrame;
}

/**
 * A dust double that records each frame. The driver reuses its matrix, so the
 * recorded frame keeps a copy of the view-projection it was handed.
 */
function recordingDust(calls: DustCall[]) {
  return {
    setColour: () => undefined,
    update: (delta: Vec3, frame: DustFrame) =>
      calls.push({
        delta,
        frame: { ...frame, viewProjection: frame.viewProjection.clone() },
      }),
  };
}

describe("renderFrame NPC contacts (WORLD-15)", () => {
  /** An in-flight harness whose HUD double records the model it is handed. */
  function flying(
    withWorld: boolean,
    harnessOptions: HarnessOptions = {},
    npcUpdate: NpcUpdate = () => undefined,
  ): {
    readonly h: Harness;
    readonly models: HudModel[];
  } {
    const h = harness(harnessOptions);
    const models: HudModel[] = [];
    h.ctx.core.layout = layout;
    h.ctx.core.config = config;
    h.ctx.core.scene = flyableScene(h.nebula, npcUpdate);
    h.ctx.runtime.hud = {
      draw: (model: HudModel) => models.push(model),
    } as unknown as Hud;
    if (withWorld) {
      const lifecycle = createWorldLifecycle({
        traffic: true,
        populate: (world) => {
          populateInertWorld(world, layout, laveInertRecords());
        },
      });
      lifecycle.begin(marketSeedForSystem(system.id));
      h.ctx.core.worldLifecycle = lifecycle;
      // Fly 5 km from the first ship so at least one contact is in range.
      const first = npcContacts(lifecycle.world)[0];
      if (first === undefined) throw new Error("the world has no ship");
      h.ctx.core.state = {
        ...initFlightState(layout),
        mode: "inFlight",
        position: {
          x: first.position.x + 5_000,
          y: first.position.y,
          z: first.position.z,
        },
      };
    } else {
      h.ctx.core.state = { ...initFlightState(layout), mode: "inFlight" };
    }
    return { h, models };
  }

  it("hands buildHudModel the live world's contacts: the three static ones, then one per ship", () => {
    const { h, models } = flying(true);
    h.driver.renderFrame(0);

    expect(models).toHaveLength(1);
    const contacts = models[0]?.contacts ?? [];
    expect(contacts).toHaveLength(3 + 12);
    expect(contacts.slice(0, 3).map((contact) => contact.id)).toEqual([
      "station",
      "navBuoy",
      "witchpoint",
    ]);
    const ships = contacts.slice(3);
    expect(ships.every((contact) => contact.id === "ship")).toBe(true);
    expect(
      ships.every(
        (contact) => contact.kind === "ship" || contact.kind === "police",
      ),
    ).toBe(true);
    // The probe lists the ids of visible contacts from this model: the ship 5 km away is one.
    expect(ships.some((contact) => contact.visible)).toBe(true);
    expect(h.ctx.core.lastModel).toBe(models[0]);
  });

  it("plots the world's pods in scanner range as cargo, after the ships (CBT-11)", () => {
    const { h, models } = flying(true);
    const world = h.ctx.core.worldLifecycle?.world;
    const player = h.ctx.core.state;
    if (world === undefined || player === undefined)
      throw new Error("no world");
    for (const distance of [5_000, 30_000]) {
      const result = spawnEntity(
        world,
        {
          kind: "cargo",
          specKey: "barrel",
          scanClass: "CLASS_CARGO",
          position: {
            x: player.position.x + distance,
            y: player.position.y,
            z: player.position.z,
          },
          orientation: identity(),
          radius: 4,
        },
        0,
      );
      if (!result.ok) throw new Error(result.reason);
    }
    h.driver.renderFrame(0);

    const beyondShips = (models[0]?.contacts ?? []).slice(3 + 12);
    expect(beyondShips.map(({ id, kind }) => ({ id, kind }))).toEqual([
      { id: "cargo", kind: "cargo" },
    ]);
    expect(beyondShips[0]?.visible).toBe(true);
    expect(beyondShips[0]?.distance).toBeCloseTo(5_000, 6);
  });

  it("shows exactly today's three contacts with no world (docked, traffic off)", () => {
    const { h, models } = flying(false);
    expect(h.ctx.core.worldLifecycle).toBeUndefined();
    h.driver.renderFrame(0);
    expect(models[0]?.contacts.map((contact) => contact.id)).toEqual([
      "station",
      "navBuoy",
      "witchpoint",
    ]);
  });

  it("hands the police lights the NPC layer's contacts, camera and loaded models, and the flasher clock (plan 25-17)", () => {
    const npcCalls: unknown[][] = [];
    const lightCalls: unknown[][] = [];
    const { h } = flying(true, {}, (...args) => npcCalls.push(args));
    const scene = h.ctx.core.scene;
    if (scene === undefined) throw new Error("no scene");
    Object.assign(scene, {
      npcFlashers: {
        update: (...args: unknown[]) => lightCalls.push(args),
        count: 0,
      },
    });
    const clocks = recordFlasherClocks(scene);
    h.driver.renderFrame(0);

    expect(lightCalls).toHaveLength(1);
    const [contacts, cameraWorld, models] = npcCalls[0] ?? [];
    const [lightContacts, lightCamera, lightModels, seconds] =
      lightCalls[0] ?? [];
    expect(Array.isArray(contacts) ? contacts.length : 0).toBe(12);
    expect(lightContacts).toBe(contacts);
    expect(lightCamera).toBe(cameraWorld);
    expect(lightModels).toBe(models);
    expect(seconds).toBe(clocks.station[0]);
  });

  it("shows exactly the three contacts for a lifecycle whose world has ended", () => {
    const { h, models } = flying(true);
    h.ctx.core.worldLifecycle?.end();
    h.driver.renderFrame(0);
    expect(models[0]?.contacts).toHaveLength(3);
  });
});

describe("renderFrame explosions (WORLD-17)", () => {
  it("updates the explosion layer with the camera, its orientation and the flight clock before the render", () => {
    const log: string[] = [];
    const calls: unknown[][] = [];
    const h = harness({ onRender: () => log.push("render") });
    h.ctx.core.layout = layout;
    h.ctx.core.config = config;
    const scene = flyableScene(h.nebula, undefined, (...args) => {
      log.push("explosions.update");
      calls.push(args);
    });
    h.ctx.core.scene = scene;
    h.ctx.runtime.hud = { draw: () => undefined } as unknown as Hud;
    h.ctx.core.state = {
      ...initFlightState(layout),
      mode: "inFlight",
      flightTime: 42.5,
    };
    h.driver.renderFrame(0);
    expect(calls).toHaveLength(1);
    const [cameraWorld, quaternion, flightTime] = calls[0] ?? [];
    expect(quaternion).toBe(scene.camera.quaternion);
    expect(flightTime).toBe(42.5);
    expect(cameraWorld).toMatchObject({
      x: expect.any(Number) as number,
      y: expect.any(Number) as number,
      z: expect.any(Number) as number,
    });
    expect(log).toEqual(["explosions.update", "render"]);
  });
});

describe("renderFrame debris (WORLD-17)", () => {
  const DEBRIS_MODELS = [
    { key: "barrel", glb: "models/barrel.glb", radius: 4 },
    { key: "wreck1", glb: "models/wreck1.glb", radius: 20 },
  ];

  /** A flying session whose world holds two pods and a wreck beside its ships. */
  function debrisWorld() {
    const log: string[] = [];
    const requested: string[] = [];
    const calls: unknown[][] = [];
    const real = createNpcModelLoader(
      {
        loadNpcModel: (glb) => {
          requested.push(glb);
          return new Promise<GLTF>(() => undefined);
        },
      },
      (key) => `models/${key}.glb`,
    );
    const loader: NpcModelLoader = {
      ...real,
      open: () => {
        log.push("open");
        real.open();
      },
    };
    const h = harness({
      npcModels: loader,
      onRender: () => log.push("render"),
    });
    h.ctx.core.layout = layout;
    h.ctx.core.config = config;
    h.ctx.core.scene = flyableScene(
      h.nebula,
      () => log.push("npcs.update"),
      undefined,
      (...args) => {
        log.push("debris.update");
        calls.push(args);
      },
    );
    h.ctx.runtime.hud = { draw: () => undefined } as unknown as Hud;
    h.ctx.core.npcTraffic = {
      debrisModels: DEBRIS_MODELS,
    } as unknown as TrafficContent;
    const lifecycle = createWorldLifecycle({
      traffic: true,
      populate: (world) => {
        populateInertWorld(world, layout, laveInertRecords());
        for (const [kind, specKey, x] of [
          ["cargo", "barrel", 100],
          ["wreckage", "wreck1", 200],
          ["cargo", "barrel", 300],
        ] as const) {
          const result = spawnEntity(
            world,
            {
              kind,
              specKey,
              scanClass: "CLASS_CARGO",
              position: { x, y: 0, z: 0 },
              orientation: identity(),
              radius: 4,
            },
            0,
          );
          if (!result.ok) throw new Error(result.reason);
        }
      },
    });
    lifecycle.begin(marketSeedForSystem(system.id));
    h.ctx.core.worldLifecycle = lifecycle;
    h.ctx.core.state = {
      ...initFlightState(layout),
      mode: "inFlight",
      flightTime: 7.25,
    };
    return { h, log, requested, calls, loader };
  }

  it("hands the debris layer the frame's debris contacts, the loader's models, the catalogue and the flight time", () => {
    const { h, log, calls, loader } = debrisWorld();
    h.driver.renderFrame(0);
    expect(calls).toHaveLength(1);
    const [contacts, cameraWorld, models, info, flightTime] = calls[0] ?? [];
    expect(contacts).toEqual(debrisContacts(h.ctx.core.worldLifecycle?.world));
    expect((contacts as DebrisContact[]).map((c) => c.specKey)).toEqual([
      "barrel",
      "wreck1",
      "barrel",
    ]);
    expect(models).toBe(loader.loaded());
    expect(info).toBe(h.ctx.core.npcTraffic?.debrisModels);
    expect(flightTime).toBe(7.25);
    expect(cameraWorld).toMatchObject({
      x: expect.any(Number) as number,
      y: expect.any(Number) as number,
      z: expect.any(Number) as number,
    });
    // After the NPC layer, before the render.
    expect(log.slice(0, 3)).toEqual(["npcs.update", "debris.update", "render"]);
  });

  it("requests the debris keys through the same loader only once its latch is open", () => {
    const { h, requested } = debrisWorld();
    h.driver.renderFrame(0);
    // The first in-flight frame opens the latch after its render: no fetch.
    expect(requested).toEqual([]);
    h.driver.renderFrame(0);
    expect(requested).toContain("models/barrel.glb");
    expect(requested).toContain("models/wreck1.glb");
    // One fetch per key, however many pieces share it.
    expect(requested.filter((glb) => glb === "models/barrel.glb")).toHaveLength(
      1,
    );
  });

  it("hands an empty catalogue with no traffic content and empty contacts with no world", () => {
    const { h, calls } = debrisWorld();
    h.ctx.core.npcTraffic = undefined;
    h.ctx.core.worldLifecycle?.end();
    h.driver.renderFrame(0);
    expect(calls[0]?.[0]).toEqual([]);
    expect(calls[0]?.[3]).toEqual([]);
  });
});

describe("renderFrame NPC models (WORLD-15, DATA-13)", () => {
  /** The calls the driver makes, in order, as the rows below read them. */
  function observed() {
    const log: string[] = [];
    const requested: string[] = [];
    const updates: {
      readonly contacts: readonly NpcContact[];
      readonly models: ReadonlyMap<string, GLTF>;
    }[] = [];
    const real = createNpcModelLoader(
      {
        loadNpcModel: (glb) => {
          log.push(`fetch ${glb}`);
          requested.push(glb);
          return new Promise<GLTF>(() => undefined);
        },
      },
      (key) => `models/${key}.glb`,
    );
    const loader: NpcModelLoader = {
      ...real,
      open: () => {
        log.push("open");
        real.open();
      },
    };
    const { h } = flyingWorld(loader, log, updates);
    return { h, log, requested, updates, loader };
  }

  function flyingWorld(
    loader: NpcModelLoader,
    log: string[],
    updates: {
      readonly contacts: readonly NpcContact[];
      readonly models: ReadonlyMap<string, GLTF>;
    }[],
  ) {
    const h = harness({
      npcModels: loader,
      onRender: () => log.push("render"),
    });
    h.ctx.core.layout = layout;
    h.ctx.core.config = config;
    h.ctx.core.scene = flyableScene(h.nebula, (contacts, _camera, models) => {
      log.push("npcs.update");
      updates.push({ contacts, models });
    });
    h.ctx.runtime.hud = { draw: () => undefined } as unknown as Hud;
    const lifecycle = createWorldLifecycle({
      traffic: true,
      populate: (world) => {
        populateInertWorld(world, layout, laveInertRecords());
      },
    });
    lifecycle.begin(marketSeedForSystem(system.id));
    h.ctx.core.worldLifecycle = lifecycle;
    return { h, lifecycle };
  }

  function setMode(h: Harness, mode: FlightState["mode"]): void {
    if (h.ctx.core.state === undefined) throw new Error("no state");
    h.ctx.core.state = { ...h.ctx.core.state, mode };
  }

  it("requests no model in a docked or launching frame, even though the world is populated", () => {
    const { h, requested, log } = observed();
    expect(npcContacts(h.ctx.core.worldLifecycle?.world)).toHaveLength(12);
    setMode(h, "docked");
    h.driver.renderFrame(0);
    h.driver.renderFrame(0);
    setMode(h, "launching");
    h.driver.renderFrame(0);
    h.driver.renderFrame(0);
    expect(requested).toEqual([]);
    expect(log).not.toContain("open");
  });

  it("renders, then opens, in the first in-flight frame, and fetches in the next one", () => {
    const { h, requested, log } = observed();
    setMode(h, "launching");
    h.driver.renderFrame(0);
    log.length = 0;

    setMode(h, "inFlight");
    h.driver.renderFrame(0);
    // The first in-flight frame draws, then opens, and starts no fetch.
    expect(log).toEqual(["npcs.update", "render", "open"]);
    expect(requested).toEqual([]);
    expect(h.probeUpdates).toHaveLength(2);

    h.driver.renderFrame(0);
    const keys = new Set(
      npcContacts(h.ctx.core.worldLifecycle?.world).map(
        (contact) => contact.specKey,
      ),
    );
    expect(keys.size).toBeGreaterThan(0);
    expect(new Set(requested)).toEqual(
      new Set([...keys].map((key) => `models/${key}.glb`)),
    );
    // One fetch per key, however many ships share it.
    expect(requested).toHaveLength(keys.size);
    // The fetches start before this frame's render, after the previous one.
    expect(log.indexOf("render", 3)).toBeGreaterThan(
      log.findIndex((entry) => entry.startsWith("fetch ")),
    );
  });

  it("never opens the loader from a frame the redraw gate skipped", () => {
    const { h, requested, log } = observed();
    setMode(h, "inFlight");
    h.driver.renderFrame(0, false);
    h.driver.renderFrame(0, false);
    expect(log).not.toContain("render");
    expect(log).not.toContain("open");
    expect(requested).toEqual([]);
    // The skipped frames still feed the layer, so it never lags the world.
    expect(log.filter((entry) => entry === "npcs.update")).toHaveLength(2);
  });

  it("feeds the layer the frame's contacts and the loader's models before every render", () => {
    const { h, log, updates, loader } = observed();
    setMode(h, "inFlight");
    h.driver.renderFrame(0);
    h.driver.renderFrame(0);
    expect(updates).toHaveLength(2);
    for (const update of updates) {
      expect(update.contacts).toHaveLength(12);
      expect(update.models).toBe(loader.loaded());
    }
    expect(log.slice(0, 2)).toEqual(["npcs.update", "render"]);
  });

  it("keeps the scanner showing a ship whose model never loaded", () => {
    const { h } = observed();
    const models: HudModel[] = [];
    h.ctx.runtime.hud = {
      draw: (model: HudModel) => models.push(model),
    } as unknown as Hud;
    const first = npcContacts(h.ctx.core.worldLifecycle?.world)[0];
    if (first === undefined) throw new Error("the world has no ship");
    h.ctx.core.state = {
      ...initFlightState(layout),
      mode: "inFlight",
      position: {
        x: first.position.x + 5_000,
        y: first.position.y,
        z: first.position.z,
      },
    };
    h.driver.renderFrame(0);
    h.driver.renderFrame(0);
    // Every fetch is still pending: no model is loaded, the ships are listed.
    expect(models.at(-1)?.contacts.filter((c) => c.id === "ship")).toHaveLength(
      12,
    );
  });
});

describe("renderFrame NPC model prefetch (plan 21-11, D-07)", () => {
  const CATALOGUE = [{ key: "viper" }, { key: "adder" }, { key: "mamba" }];

  const MISSILE_MODELS = [{ key: "missile" }, { key: "ecm-proof-missile" }];

  /** A session whose loader records the order of prefetch, open and request. */
  function prefetching(withTraffic: boolean, withMissiles = false) {
    const log: string[] = [];
    const prefetched: string[][] = [];
    const real = idleLoader();
    const loader: NpcModelLoader = {
      ...real,
      open: () => {
        log.push("open");
        real.open();
      },
      prefetch: (keys) => {
        const list = [...keys];
        prefetched.push(list);
        log.push("prefetch");
        real.prefetch(list);
      },
    };
    const h = harness({
      npcModels: loader,
      onRender: () => log.push("render"),
    });
    h.ctx.core.layout = layout;
    h.ctx.core.config = config;
    h.ctx.core.scene = flyableScene(h.nebula);
    h.ctx.runtime.hud = { draw: () => undefined } as unknown as Hud;
    if (withTraffic) {
      h.ctx.core.npcTraffic = {
        catalogue: CATALOGUE,
        ...(withMissiles ? { missileModels: MISSILE_MODELS } : {}),
      } as unknown as TrafficContent;
    }
    const lifecycle = createWorldLifecycle({
      traffic: true,
      populate: (world) => {
        populateInertWorld(world, layout, laveInertRecords());
      },
    });
    lifecycle.begin(marketSeedForSystem(system.id));
    h.ctx.core.worldLifecycle = lifecycle;
    return { h, log, prefetched };
  }

  function setMode(h: Harness, mode: FlightState["mode"]): void {
    if (h.ctx.core.state === undefined) throw new Error("no state");
    h.ctx.core.state = { ...h.ctx.core.state, mode };
  }

  it("prefetches every catalogue key once, on the first docked frame, before the latch opens", () => {
    const { h, log, prefetched } = prefetching(true);
    setMode(h, "docked");
    h.driver.renderFrame(0);
    h.driver.renderFrame(0);
    expect(prefetched).toEqual([["viper", "adder", "mamba"]]);

    setMode(h, "inFlight");
    h.driver.renderFrame(0);
    h.driver.renderFrame(0);
    // Still once; the in-flight latch opens on the first in-flight frame as before.
    expect(prefetched).toHaveLength(1);
    expect(log.indexOf("prefetch")).toBeLessThan(log.indexOf("open"));
    expect(log.filter((entry) => entry === "open")).toHaveLength(2);
  });

  it("queues the missile keys once, behind the catalogue's keys (plan 35-06)", () => {
    const { h, prefetched } = prefetching(true, true);
    setMode(h, "docked");
    h.driver.renderFrame(0);
    h.driver.renderFrame(0);
    expect(prefetched).toEqual([
      ["viper", "adder", "mamba", "missile", "ecm-proof-missile"],
    ]);
  });

  it("never prefetches with no traffic content", () => {
    const { h, prefetched } = prefetching(false);
    setMode(h, "docked");
    h.driver.renderFrame(0);
    h.driver.renderFrame(0);
    expect(prefetched).toEqual([]);
  });

  it("never prefetches from a frame in flight or launching", () => {
    const { h, prefetched } = prefetching(true);
    setMode(h, "launching");
    h.driver.renderFrame(0);
    setMode(h, "inFlight");
    h.driver.renderFrame(0);
    expect(prefetched).toEqual([]);
  });

  it("prefetches from a docked frame the redraw gate skipped", () => {
    const { h, prefetched } = prefetching(true);
    setMode(h, "docked");
    h.driver.renderFrame(0, false);
    expect(prefetched).toHaveLength(1);
  });
});

describe("renderFrame ident frame (INPUT-01, D-03)", () => {
  /**
   * A flying session whose camera sits `behind` metres behind the first ship
   * along +Z (the ship is dead ahead of the fore view), with that ship locked.
   */
  function locked(behind: number) {
    const models: HudModel[] = [];
    const h = harness();
    h.ctx.core.layout = layout;
    h.ctx.core.config = config;
    h.ctx.core.scene = flyableScene(h.nebula);
    h.ctx.runtime.hud = {
      draw: (model: HudModel) => models.push(model),
    } as unknown as Hud;
    const lifecycle = createWorldLifecycle({
      traffic: true,
      populate: (world) => {
        populateInertWorld(world, layout, laveInertRecords());
      },
    });
    lifecycle.begin(marketSeedForSystem(system.id));
    h.ctx.core.worldLifecycle = lifecycle;
    const ship = [...(lifecycle.world?.store.live ?? [])].find(
      (entity) => entity.kind === "ship",
    );
    if (ship === undefined) throw new Error("the world has no ship");
    const pose = {
      position: vec(ship.position.x, ship.position.y, ship.position.z + behind),
      orientation: identity(),
    };
    h.ctx.core.previousPose = pose;
    h.ctx.core.currentPose = pose;
    h.ctx.core.state = {
      ...initFlightState(layout),
      mode: "inFlight",
      position: pose.position,
    };
    const combat = createPlayerCombatState();
    combat.identTarget = ship.id;
    h.ctx.core.combat = combat;
    return { h, models, combat };
  }

  it("frames the locked ship dead ahead of the view, near the sights", () => {
    const { h, models } = locked(5_000);
    h.driver.renderFrame(0);
    const frame = models[0]?.identFrame;
    expect(frame).not.toBeNull();
    // The view sits 7.25 m above the ship's centre line, so the ship is a
    // hair below the sights; it is dead ahead horizontally.
    expect(frame?.x).toBeCloseTo(960, 3);
    expect(frame?.y).toBeGreaterThan(540);
    expect(frame?.y).toBeLessThan(560);
  });

  it("draws no frame with the locked ship behind the camera", () => {
    const { h, models } = locked(-5_000);
    h.driver.renderFrame(0);
    expect(models[0]?.identFrame).toBeNull();
  });

  it("draws no frame once the lock is dropped", () => {
    const { h, models, combat } = locked(5_000);
    h.driver.renderFrame(0);
    expect(models[0]?.identFrame).not.toBeNull();
    combat.identTarget = NO_ENTITY;
    h.driver.renderFrame(0);
    expect(models[1]?.identFrame).toBeNull();
  });

  it("looks the locked ship up through the view: an aft view sees it behind", () => {
    const { h, models, combat } = locked(-5_000);
    combat.view = "aft";
    h.driver.renderFrame(0);
    expect(models[0]?.identFrame).not.toBeNull();
    combat.view = "fore";
    h.driver.renderFrame(0);
    expect(models[1]?.identFrame).toBeNull();
  });

  it("frames a locked nav buoy at its live position (plan 18-06, PD-02)", () => {
    const { h, models, combat } = locked(5_000);
    const world = h.ctx.core.worldLifecycle?.world;
    if (world === undefined) throw new Error("no world");
    world.buoys.navBuoy.offset = vec(200, 0, 0);
    const moved = buoyPosition(world, layout, "navBuoy");
    const pose = {
      position: vec(moved.x, moved.y, moved.z + 5_000),
      orientation: identity(),
    };
    h.ctx.core.previousPose = pose;
    h.ctx.core.currentPose = pose;
    if (h.ctx.core.state !== undefined)
      h.ctx.core.state.position = pose.position;
    combat.identTarget = STATION_NAV_BUOY_ID;

    h.driver.renderFrame(0);
    const frame = models[0]?.identFrame;
    expect(frame).not.toBeNull();
    // Dead ahead of the view horizontally: framed where the buoy now is, not
    // 200 m aside at its layout position.
    expect(frame?.x).toBeCloseTo(960, 3);

    // Back at its layout position the buoy is 200 m to the left of the view
    // axis: the frame follows it off centre.
    world.buoys.navBuoy.offset = vec(0, 0, 0);
    h.driver.renderFrame(0);
    const stale = models[1]?.identFrame;
    expect(stale).not.toBeNull();
    expect(stale?.x).toBeLessThan(950);
  });

  it("draws no frame with no combat state or no world", () => {
    const { h, models } = locked(5_000);
    h.ctx.core.combat = undefined;
    h.driver.renderFrame(0);
    expect(models[0]?.identFrame).toBeNull();
    const second = locked(5_000);
    second.h.ctx.core.worldLifecycle?.end();
    second.h.driver.renderFrame(0);
    expect(second.models[0]?.identFrame).toBeNull();
  });
});

describe("renderFrame hyperspace countdown row (quick task 261118-cyn)", () => {
  // Oolite writes the countdown into the message queue from the update, once
  // per changed count, with a 1 s row time (`PlayerEntity.m:3443-3450`,
  // `Universe.m:6258-6267`, descriptions.plist `witch-to-x-in-y-seconds`).
  /** An in-flight session whose HUD double records every model it is handed. */
  function counting() {
    const models: HudModel[] = [];
    const h = harness();
    h.ctx.core.layout = layout;
    h.ctx.core.config = config;
    h.ctx.core.scene = flyableScene(h.nebula);
    h.ctx.runtime.hud = {
      draw: (model: HudModel) => models.push(model),
    } as unknown as Hud;
    h.ctx.core.state = {
      ...initFlightState(layout),
      mode: "inFlight",
      flightTime: 10,
    };
    return { h, models, state: h.ctx.core.state };
  }

  const countdownText = (steps: number) =>
    `Witchspace to ${system.name} in ${String(countdownSecondsRemaining(steps))} s.`;

  it("writes Oolite's countdown text into the bottom row of the queue at full alpha", () => {
    const { h, models, state } = counting();
    h.messages.enqueue("Torus disengaged", 4);
    state.hyperspaceTarget = { id: system.id, dist: 0, fuelCost: 1 };
    state.hyperspaceCountdown = HYPERSPACE_COUNTDOWN_STEPS;
    h.driver.renderFrame(0);
    const text = countdownText(HYPERSPACE_COUNTDOWN_STEPS);
    expect(text).toBe(`Witchspace to ${system.name} in 15 s.`);
    const model = models.at(-1);
    expect(model?.messageRows.at(-1)).toEqual({ text, alpha: 1 });
    expect(model?.message).toBe(text);
    // The queue holds the row: it replaced "Torus disengaged" without scrolling.
    expect(h.messages.size).toBe(1);
    expect(h.messages.current(10)).toBe(text);
  });

  it("fades the written row over its 1 s row time (the pulse)", () => {
    const { h, models, state } = counting();
    state.hyperspaceTarget = { id: system.id, dist: 0, fuelCost: 1 };
    state.hyperspaceCountdown = HYPERSPACE_COUNTDOWN_STEPS;
    h.driver.renderFrame(0);
    // Half a second later on the message clock, the count is unchanged.
    state.flightTime = 10.5;
    state.hyperspaceCountdown = HYPERSPACE_COUNTDOWN_STEPS - 50;
    h.driver.renderFrame(0);
    const row = models.at(-1)?.messageRows.at(-1);
    expect(row?.text).toBe(countdownText(HYPERSPACE_COUNTDOWN_STEPS));
    expect(row?.alpha).toBeCloseTo(0.5, 9);
  });

  it("writes nothing once the countdown is back at 0, and the last count is gone after 1 s", () => {
    const { h, models, state } = counting();
    state.hyperspaceTarget = { id: system.id, dist: 0, fuelCost: 1 };
    state.hyperspaceCountdown = HYPERSPACE_COUNTDOWN_STEPS;
    h.driver.renderFrame(0);
    state.hyperspaceCountdown = 0;
    state.hyperspaceTarget = null;
    state.flightTime = 11.01;
    h.driver.renderFrame(0);
    expect(
      models
        .at(-1)
        ?.messageRows.some((row) => row.text.startsWith("Witchspace to")),
    ).toBe(false);
    expect(h.messages.size).toBe(0);
  });
});

describe("renderFrame message clock (quick task 261117-u3m)", () => {
  // Oolite draws the message area on every screen, docked ones included, and
  // counts each row down with the frame delta (Universe.m:4735-4736,
  // 4810-4827; GuiDisplayGen.m:1308-1312, 1327-1336). The rows run on the
  // flight time plus the docked wall time the frame loop accumulates.
  function session(mode: FlightState["mode"], flightTime: number) {
    const models: HudModel[] = [];
    const h = harness();
    h.ctx.core.layout = layout;
    h.ctx.core.config = config;
    h.ctx.core.scene = flyableScene(h.nebula);
    h.ctx.runtime.hud = {
      draw: (model: HudModel) => models.push(model),
    } as unknown as Hud;
    h.ctx.core.state = { ...initFlightState(layout), mode, flightTime };
    return { h, models };
  }

  it("counts a row down on docked frames that draw nothing", () => {
    const { h, models } = session("docked", 10);
    h.messages.enqueue("Docking computers engaged", 4.5);
    h.driver.renderFrame(0, false);
    h.ctx.runtime.dockedMessageSeconds += 4.4;
    h.driver.renderFrame(0, false);
    expect(h.messages.size).toBe(1);
    h.ctx.runtime.dockedMessageSeconds += 0.2;
    h.driver.renderFrame(0, false);
    expect(h.messages.size).toBe(0);
    // No HUD is drawn while docked.
    expect(models).toHaveLength(0);
  });

  it("draws the same rows and alpha in flight whatever the constant docked offset", () => {
    const rowsAt = (offset: number) => {
      const { h, models } = session("inFlight", 10);
      h.ctx.runtime.dockedMessageSeconds = offset;
      h.messages.enqueue("Torus disengaged", 4);
      h.driver.renderFrame(0);
      (h.ctx.core.state as FlightState).flightTime = 13.5;
      h.driver.renderFrame(0);
      return models.map((model) => model.messageRows);
    };
    const plain = rowsAt(0);
    expect(rowsAt(250.75)).toEqual(plain);
    expect(plain[1]?.at(-1)).toEqual({ text: "Torus disengaged", alpha: 0.5 });
  });

  it("does not draw a message posted at docking that expired while docked on the first in-flight frame", () => {
    const { h, models } = session("docked", 10);
    h.messages.enqueue("Docking computers engaged", 4.5);
    h.driver.renderFrame(0, false);
    h.ctx.runtime.dockedMessageSeconds += 5;
    h.driver.renderFrame(0, false);
    h.ctx.core.state = {
      ...(h.ctx.core.state as FlightState),
      mode: "inFlight",
    };
    h.driver.renderFrame(0);
    expect(
      models
        .at(-1)
        ?.messageRows.some((row) => row.text === "Docking computers engaged"),
    ).toBe(false);
  });
});

describe("renderFrame launch view from inside the dock slot (quick 261118-l26, 261118-os8, 261118-spu)", () => {
  /** A real sim launch, `steps` launching steps in, with its last two poses. */
  function launchingSession(steps: number) {
    const h = harness();
    const models: HudModel[] = [];
    const angles: number[] = [];
    h.ctx.core.layout = layout;
    h.ctx.core.config = config;
    h.ctx.core.dockGeometry = laveDockGeometry();
    const scene = flyableScene(h.nebula);
    (scene.station as { update: (angle: number) => void }).update = (
      angle: number,
    ) => angles.push(angle);
    h.ctx.core.scene = scene;
    h.ctx.runtime.hud = {
      draw: (model: HudModel) => models.push(model),
    } as unknown as Hud;
    const state = initFlightState(layout);
    stepFlight(state, layout, config, ZERO_INTENT, [{ kind: "launch" }], DT);
    let previous = poseOf(state);
    for (let index = 0; index < steps; index += 1) {
      previous = poseOf(state);
      stepFlight(state, layout, config, ZERO_INTENT, [], DT);
    }
    h.ctx.core.state = state;
    h.ctx.core.previousPose = previous;
    h.ctx.core.currentPose = poseOf(state);
    return { h, models, angles, scene, state };
  }

  it("draws from the slot camera at the interpolated pose and station angle, with the hull hidden and the HUD shown (quick 261118-spu)", () => {
    for (const [steps, alpha] of [
      [0, 0.5],
      [24, 0.25],
      [120, 1],
      [239, 0.75],
    ] as const) {
      const { h, models, angles, scene, state } = launchingSession(steps);
      expect(state.mode).toBe("launching");
      h.driver.renderFrame(alpha);
      // One view timeline: the launch starts where the pre-roll ends.
      const tau =
        LAUNCH_PRE_ROLL_DURATION +
        launchViewElapsed(state.launchElapsed, alpha);
      const pose = interpolatePose(
        h.ctx.core.previousPose,
        h.ctx.core.currentPose,
        alpha,
      );
      const expected = computeSlotLaunchCamera(
        layout,
        laveDockGeometry().port.depth,
        config.launchSpeed,
        pose.position,
        pose.orientation,
        tau,
      );
      expect(h.ctx.core.previousCameraWorld).toEqual(expected.position);
      expect(angles).toEqual([launchViewStationAngle(layout, tau)]);
      expect(scene.ship.visible).toBe(false);
      // Quick 261118-spu (OD-1): the HUD is drawn while launching, as Oolite
      // draws it; the compass blip is hidden and the roll bar reads 0 (OD-2,
      // OD-3) although the sim rolls with the station.
      expect(h.hudCanvas.hidden).toBe(false);
      // The page overlay's version and system lines stay hidden (D-02).
      expect(h.hudCanvas.attributes.has("data-launching")).toBe(true);
      expect(models).toHaveLength(1);
      expect(models[0]?.compass.blip).toBe(false);
      expect(models[0]?.bars.roll).toBe(0);
      expect(state.rollRate).toBe(layout.stationRollRadPerSec);
      expect(h.renders).toHaveLength(1);
    }
  });

  it("runs the station flashers while launching on the flight clock (Phase 22.3, research Open Question 5)", () => {
    const h = harness();
    h.ctx.core.layout = layout;
    h.ctx.core.config = config;
    h.ctx.core.dockGeometry = laveDockGeometry();
    const scene = flyableScene(h.nebula);
    const clocks: number[] = [];
    (
      scene.station as {
        updateFlashers: (elapsedSeconds: number, distance: number) => void;
      }
    ).updateFlashers = (elapsedSeconds) => clocks.push(elapsedSeconds);
    h.ctx.core.scene = scene;
    h.ctx.runtime.hud = { draw: () => undefined } as unknown as Hud;

    const state = initFlightState(layout);
    expect(state.mode).toBe("docked");
    stepFlight(state, layout, config, ZERO_INTENT, [{ kind: "launch" }], DT);
    const afterLaunch = state.flightTime;
    const previous = poseOf(state);
    stepFlight(state, layout, config, ZERO_INTENT, [], DT);
    // The clock contract (`step.ts`): a tick that starts outside `docked`
    // advances the flight time by one step.
    expect(state.mode).toBe("launching");
    expect(state.flightTime - afterLaunch).toBeCloseTo(DT, 12);

    h.ctx.core.state = state;
    h.ctx.core.previousPose = previous;
    h.ctx.core.currentPose = poseOf(state);
    h.driver.renderFrame(1);
    expect(clocks).toEqual([state.flightTime]);
  });

  it("shows and draws the HUD in flight, still without the hull", () => {
    const { h, models, angles, scene, state } = launchingSession(10);
    h.ctx.core.state = { ...state, mode: "inFlight" };
    h.driver.renderFrame(1);
    expect(h.hudCanvas.hidden).toBe(false);
    expect(h.hudCanvas.attributes.has("data-launching")).toBe(false);
    expect(models).toHaveLength(1);
    expect(scene.ship.visible).toBe(false);
    expect(angles).toEqual([state.stationAngle]);
  });

  it("draws from the plain cockpit pose when the dock geometry is missing", () => {
    const { h, state } = launchingSession(24);
    h.ctx.core.dockGeometry = undefined;
    expect(() => {
      h.driver.renderFrame(1);
    }).not.toThrow();
    expect(h.ctx.core.previousCameraWorld).toEqual(
      computeCockpitCamera(state.position, state.orientation).position,
    );
  });

  /** A docked session with the real layout, dock data and a recording scene. */
  function dockedSession() {
    const h = harness();
    const models: HudModel[] = [];
    const angles: number[] = [];
    const quaternions: { x: number; y: number; z: number; w: number }[] = [];
    h.ctx.core.layout = layout;
    h.ctx.core.config = config;
    h.ctx.core.dockGeometry = laveDockGeometry();
    const scene = flyableScene(h.nebula);
    (scene.station as { update: (angle: number) => void }).update = (
      angle: number,
    ) => angles.push(angle);
    (
      scene.camera as unknown as {
        quaternion: { set: (...q: number[]) => void };
      }
    ).quaternion.set = (x = 0, y = 0, z = 0, w = 0) => {
      quaternions.push({ x, y, z, w });
    };
    h.ctx.core.scene = scene;
    h.ctx.runtime.hud = {
      draw: (model: HudModel) => models.push(model),
    } as unknown as Hud;
    const state = initFlightState(layout);
    h.ctx.core.state = state;
    h.ctx.core.previousPose = poseOf(state);
    h.ctx.core.currentPose = poseOf(state);
    return { h, models, angles, quaternions, scene, state };
  }

  it("draws a docked session in the pre-roll from the slot, rolled at the view time, with the launch-start HUD shown (quick 261118-os8, 261118-spu)", () => {
    const dock = laveDockGeometry();
    for (const [elapsed, alpha] of [
      [0, 1],
      [DT, 0.5],
      [0.75, 0.25],
      [179 * DT, 1],
    ] as const) {
      const { h, models, angles, scene, state } = dockedSession();
      h.preRoll.preRolling = true;
      h.preRoll.preRollElapsed = elapsed;
      expect(state.mode).toBe("docked");
      const hashBefore = hashFlight(state);
      const clockBefore = state.clockSeconds;
      h.driver.renderFrame(alpha);
      const tau = preRollViewTime(elapsed, alpha);
      const pose = preRollPose(layout, dock, tau);
      const expected = computeSlotLaunchCamera(
        layout,
        dock.port.depth,
        config.launchSpeed,
        pose.position,
        pose.orientation,
        tau,
      );
      expect(h.ctx.core.previousCameraWorld).toEqual(expected.position);
      expect(angles).toEqual([launchViewStationAngle(layout, tau)]);
      expect(scene.ship.visible).toBe(false);
      // Quick 261118-spu (OD-1, PD-1): the HUD is shown and reads the launch
      // start values; the live sim state stays docked and unwritten.
      expect(h.hudCanvas.hidden).toBe(false);
      expect(h.hudCanvas.attributes.has("data-launching")).toBe(true);
      expect(models).toHaveLength(1);
      const model = models[0];
      expect(model?.speed).toBe(config.launchSpeed);
      expect(model?.clockSeconds).toBe(clockBefore + 600);
      expect(model?.clockText).toBe(formatClock(clockBefore + 600));
      expect(model?.condition).toBe("yellow");
      expect(model?.aegis).toBe("dockingRange");
      expect(model?.compass.blip).toBe(false);
      expect(model?.bars.roll).toBe(0);
      expect(h.ctx.core.state).toBe(state);
      expect(h.ctx.core.state?.mode).toBe("docked");
      expect(hashFlight(state)).toBe(hashBefore);
      expect(state.clockSeconds).toBe(clockBefore);
      expect(h.renders).toHaveLength(1);
    }
  });

  it("keeps a docked session drawn every frame while the pre-roll runs, and frozen otherwise (quick 261118-os8)", () => {
    const { h } = dockedSession();
    h.preRoll.preRolling = true;
    expect(runFrames(h, 5)).toBe(5);
    h.preRoll.preRolling = false;
    // The gate's settle draws, then nothing while docked.
    runFrames(h, 10);
    expect(runFrames(h, 5)).toBe(0);
  });

  it("runs the station and buoy lights through the pre-roll, up to the flight time the launch starts from (code review IN-05)", () => {
    const { h, scene, state } = dockedSession();
    const clocks = recordFlasherClocks(scene);
    const start = state.flightTime;
    h.preRoll.preRolling = true;
    for (const elapsed of [0, 0.75, 1.5]) {
      h.preRoll.preRollElapsed = elapsed;
      h.driver.renderFrame(1);
    }
    // The flight time stands still while docked. Oolite keeps every flasher
    // running there, so the lights run through the 1.5 s pre-roll and reach
    // the flight time the simulated launch starts from; the buoys' tumble, the
    // hit-test pose, stays on the flight clock.
    expect(state.flightTime).toBe(start);
    expect(clocks.station).toEqual([start - 1.5, start - 0.75, start]);
    expect(clocks.buoys).toEqual([
      { tumble: start, flashers: start - 1.5 },
      { tumble: start, flashers: start - 0.75 },
      { tumble: start, flashers: start },
    ]);
  });

  it("drops data-launching and keeps the HUD hidden for a docked session with no pre-roll", () => {
    const { h, models } = dockedSession();
    h.hudCanvas.attributes.add("data-launching");
    h.driver.renderFrame(1);
    expect(h.hudCanvas.attributes.has("data-launching")).toBe(false);
    expect(h.hudCanvas.hidden).toBe(true);
    expect(models).toHaveLength(0);
  });

  it("fires no hint in the pre-roll or the launch; hints read the live state (quick 261118-spu, PD-3)", () => {
    const { h, state } = dockedSession();
    h.ctx.runtime.hints = createHintController({
      bindings: createBindingMap(),
    });
    const enqueued: string[] = [];
    const enqueue = h.messages.enqueue.bind(h.messages);
    h.messages.enqueue = (text: string, seconds: number) => {
      enqueued.push(text);
      enqueue(text, seconds);
    };
    // The docked panel announces the launch hint before the press, as today.
    h.driver.renderFrame(1);
    const announced = h.ctx.station.stationMessage;
    expect(announced).not.toBe("");
    expect(enqueued).toEqual([]);

    h.preRoll.preRolling = true;
    for (const elapsed of [0, 0.5, 179 * DT]) {
      h.preRoll.preRollElapsed = elapsed;
      h.driver.renderFrame(1);
      expect(h.ctx.station.stationMessage).toBe(announced);
    }
    h.preRoll.preRolling = false;
    stepFlight(state, layout, config, ZERO_INTENT, [{ kind: "launch" }], DT);
    for (let index = 0; index < 120; index += 1) {
      h.ctx.core.previousPose = poseOf(state);
      stepFlight(state, layout, config, ZERO_INTENT, [], DT);
      h.ctx.core.currentPose = poseOf(state);
      expect(state.mode).toBe("launching");
      h.driver.renderFrame(1);
      expect(h.ctx.station.stationMessage).toBe(announced);
    }
    expect(enqueued).toEqual([]);
  });

  it("draws the launch step at the launch pose with the full twist: the launched handler snaps previousPose (quick 261118-os8)", () => {
    const dock = laveDockGeometry();
    const { h, quaternions, state } = dockedSession();
    // As `stepOnce` does: shift the pose window, step, dispatch, then record.
    h.ctx.core.previousPose = h.ctx.core.currentPose;
    stepFlight(state, layout, config, ZERO_INTENT, [{ kind: "launch" }], DT, {
      dock,
    });
    expect(state.mode).toBe("launching");
    const none = (): void => undefined;
    const flow = createStationFlow(h.ctx, {
      launchSequence: { reset: none, markSeen: none },
      docked: { show: none, hide: none },
      hudCanvas: { hidden: true },
      messages: { enqueue: none },
      syncStationNav: none,
      syncEconomyProbe: none,
      commitProfile: () => false,
      persistSettings: none,
      ensureSelection: none,
      renderStation: none,
      autosave: none,
      closeFlightStatus: none,
      closeChart: none,
    });
    flow({ kind: "launched" });
    h.ctx.core.currentPose = poseOf(state);
    h.driver.renderFrame(0.5);
    const expected = computeSlotLaunchCamera(
      layout,
      dock.port.depth,
      config.launchSpeed,
      state.position,
      launchOrientation(layout, dock),
      LAUNCH_PRE_ROLL_DURATION,
    );
    const camera = h.ctx.core.previousCameraWorld;
    if (camera === undefined) throw new Error("no camera drawn");
    expect(Math.abs(camera.x - expected.position.x)).toBeLessThan(1e-9);
    expect(Math.abs(camera.y - expected.position.y)).toBeLessThan(1e-9);
    expect(Math.abs(camera.z - expected.position.z)).toBeLessThan(1e-9);
    const drawn = quaternions.at(-1);
    if (drawn === undefined) throw new Error("no camera orientation");
    const twisted = launchOrientation(layout, dock);
    const dotq = Math.abs(
      drawn.w * twisted.w +
        drawn.x * twisted.x +
        drawn.y * twisted.y +
        drawn.z * twisted.z,
    );
    expect(dotq).toBeGreaterThan(1 - 1e-12);
  });
});

describe("renderFrame live buoys (plan 18-08, D-05, PD-01, PD-02)", () => {
  /** A buoy body double: its root and every subentity visibility it was given. */
  function bodyDouble(root: THREE.Group) {
    const calls: boolean[] = [];
    return {
      root,
      calls,
      update: () => undefined,
      setSubentityVisible(visible: boolean): void {
        calls.push(visible);
      },
    };
  }

  /** A flying session 5 km from the witchpoint, with real buoy groups. */
  function session(withWorld: boolean) {
    const h = harness();
    const models: HudModel[] = [];
    h.ctx.core.layout = layout;
    h.ctx.core.config = config;
    const navBuoy = new THREE.Group();
    const witchpoint = new THREE.Group();
    const navBody = bodyDouble(navBuoy);
    const witchpointBody = bodyDouble(witchpoint);
    h.ctx.core.scene = {
      ...flyableScene(h.nebula),
      navBuoy,
      witchpoint,
      buoys: [navBody, witchpointBody],
    } as unknown as SystemScene;
    h.ctx.runtime.hud = {
      draw: (model: HudModel) => models.push(model),
    } as unknown as Hud;
    if (withWorld) {
      const lifecycle = createWorldLifecycle({ traffic: true });
      lifecycle.begin(marketSeedForSystem(system.id));
      h.ctx.core.worldLifecycle = lifecycle;
    }
    const w = layout.witchpoint.position;
    const pose = {
      position: vec(w.x, w.y, w.z + 5_000),
      orientation: identity(),
    };
    h.ctx.core.previousPose = pose;
    h.ctx.core.currentPose = pose;
    h.ctx.core.state = {
      ...initFlightState(layout),
      mode: "inFlight",
      position: pose.position,
    };
    return { h, models, navBuoy, witchpoint, navBody, witchpointBody };
  }

  function contactIds(model: HudModel | undefined): string[] {
    return (model?.contacts ?? []).map((contact) => contact.id);
  }

  it("draws both buoys at their layout positions with no world, as with a pristine world", () => {
    const bare = session(false);
    bare.h.driver.renderFrame(0);
    const pristine = session(true);
    pristine.h.driver.renderFrame(0);
    for (const s of [bare, pristine]) {
      expect(s.navBuoy.visible).toBe(true);
      expect(s.witchpoint.visible).toBe(true);
      expect(s.navBody.calls).toEqual([true]);
      expect(s.witchpointBody.calls).toEqual([true]);
      expect(contactIds(s.models[0])).toEqual([
        "station",
        "navBuoy",
        "witchpoint",
      ]);
    }
    expect(pristine.witchpoint.position.toArray()).toEqual(
      bare.witchpoint.position.toArray(),
    );
    expect(pristine.navBuoy.position.toArray()).toEqual(
      bare.navBuoy.position.toArray(),
    );
    expect(pristine.models[0]?.contacts).toEqual(bare.models[0]?.contacts);
  });

  it("hides a destroyed nav buoy, draws a moved witchpoint buoy without its subentity, and plots both so on the next frame", () => {
    const s = session(true);
    s.h.driver.renderFrame(0);
    const before = s.witchpoint.position.clone();
    const witchpointContact = s.models[0]?.contacts[2];

    const world = s.h.ctx.core.worldLifecycle?.world;
    if (world === undefined) throw new Error("no world");
    world.staticHealth.navBuoy = 0;
    world.buoys.witchpoint.offset = vec(50, 0, 0);
    world.buoys.witchpoint.subentityEnergy = 0;
    s.h.driver.renderFrame(0);

    expect(s.navBuoy.visible).toBe(false);
    expect(s.witchpoint.visible).toBe(true);
    expect(s.witchpoint.position.x - before.x).toBeCloseTo(50, 6);
    expect(s.witchpoint.position.y).toBeCloseTo(before.y, 9);
    expect(s.witchpoint.position.z).toBeCloseTo(before.z, 9);
    expect(s.witchpointBody.calls.at(-1)).toBe(false);
    expect(s.navBody.calls.at(-1)).toBe(true);

    const model = s.models[1];
    expect(contactIds(model)).toEqual(["station", "witchpoint"]);
    const moved = model?.contacts[1];
    expect(moved?.id).toBe("witchpoint");
    expect(moved?.x).not.toBeCloseTo(witchpointContact?.x ?? NaN, 6);
  });
});

describe("renderFrame dust factor over the live buoys (WORLD-30, D-13)", () => {
  /** Directly away from the planet, so no other body is near the witchpoint. */
  const AWAY = normalizeVec(
    sub(layout.witchpoint.position, layout.planet.position),
  );
  const NEAR_WITCHPOINT = add(layout.witchpoint.position, scale(AWAY, 5_000));

  /** An in-flight session at `position` with a dust double that records. */
  function flyingAt(position: Vec3, withWorld: boolean) {
    const h = harness();
    const dustCalls: DustCall[] = [];
    h.ctx.core.layout = layout;
    h.ctx.core.config = config;
    h.ctx.core.scene = {
      ...flyableScene(h.nebula),
      dust: recordingDust(dustCalls),
    } as unknown as SystemScene;
    h.ctx.runtime.hud = { draw: () => undefined } as unknown as Hud;
    if (withWorld) {
      const lifecycle = createWorldLifecycle({ traffic: true });
      lifecycle.begin(marketSeedForSystem(system.id));
      h.ctx.core.worldLifecycle = lifecycle;
    }
    const pose = { position, orientation: identity() };
    h.ctx.core.previousPose = pose;
    h.ctx.core.currentPose = pose;
    h.ctx.core.state = {
      ...initFlightState(layout),
      mode: "inFlight",
      position,
    };
    h.ctx.core.previousCameraWorld = vec(0, 0, 0);
    const world = h.ctx.core.worldLifecycle?.world;
    /** The factor of the frame just drawn. */
    const drawn = (): number => {
      h.driver.renderFrame(0);
      const call = dustCalls.at(-1);
      if (call === undefined) throw new Error("no dust frame");
      return call.frame.hyperspeedFactor;
    };
    /** The factor over a field of the same world, as the rule reads it. */
    const overWorld = (): number => {
      if (world === undefined) throw new Error("no world");
      return torusFactor(
        nearestSurfaceDistance(
          position,
          layout,
          createShipField(world, undefined, undefined),
        ),
        config.scannerRange,
      );
    };
    return { h, world, drawn, overWorld };
  }

  it("is Oolite's minimum beside a live buoy, with a world or without one", () => {
    expect(flyingAt(NEAR_WITCHPOINT, true).drawn()).toBe(32);
    expect(flyingAt(NEAR_WITCHPOINT, false).drawn()).toBe(32);
  });

  it("follows a destroyed buoy on the frame drawn after the destruction", () => {
    const s = flyingAt(NEAR_WITCHPOINT, true);
    expect(s.drawn()).toBe(32);
    if (s.world === undefined) throw new Error("no world");
    s.world.staticHealth.witchpoint = 0;
    const freed = s.drawn();
    expect(freed).toBeGreaterThan(32);
    expect(freed).toBe(s.overWorld());
  });

  it("measures a moved buoy from where it stands now", () => {
    // 3 km from the buoy's new place, though 120 km from its layout position.
    const point = add(layout.witchpoint.position, scale(AWAY, 120_000));
    const s = flyingAt(point, true);
    if (s.world === undefined) throw new Error("no world");
    const before = s.drawn();
    expect(before).toBeGreaterThan(32);
    s.world.buoys.witchpoint.offset = scale(AWAY, 117_000);
    const moved = s.drawn();
    expect(moved).toBe(32);
    expect(moved).toBe(s.overWorld());
  });

  it("is the number of the layout alone with no world", () => {
    const point = add(layout.witchpoint.position, scale(AWAY, 120_000));
    expect(flyingAt(point, false).drawn()).toBe(
      torusFactor(nearestSurfaceDistance(point, layout), config.scannerRange),
    );
  });
});

describe("renderFrame dead scene (D-01)", () => {
  const POSITION = vec(1_000, 200, -300);
  const ORIENTATION = axisAngle(0, 1, 0, 0.7);
  const FLIGHT_TIME = 42.5;

  /** A dead, latched session with recording doubles for what the frame feeds. */
  function dying(seconds = 0) {
    const h = harness();
    const explosionCalls: unknown[][] = [];
    const shotCalls: unknown[][] = [];
    const dustCalls: DustCall[] = [];
    const overlayFilters: string[] = [];
    h.ctx.core.layout = layout;
    h.ctx.core.config = config;
    const scene = flyableScene(h.nebula, undefined, (...args) => {
      explosionCalls.push(args);
    });
    Object.assign(scene, {
      shots: { update: (...args: unknown[]) => shotCalls.push(args) },
      dust: recordingDust(dustCalls),
    });
    h.ctx.core.scene = scene;
    h.ctx.runtime.hud = { draw: () => undefined } as unknown as Hud;
    h.ctx.runtime.gameOverOverlay = {
      setFilter: (filter: string) => overlayFilters.push(filter),
    } as unknown as GameOverOverlay;
    const state: FlightState = {
      ...initFlightState(layout),
      mode: "dead",
      flightTime: FLIGHT_TIME,
      position: POSITION,
      orientation: ORIENTATION,
    };
    h.ctx.core.state = state;
    h.ctx.core.previousPose = poseOf(state);
    h.ctx.core.currentPose = h.ctx.core.previousPose;
    h.ctx.runtime.gameOver = true;
    h.ctx.runtime.gameOverSeconds = seconds;
    return { h, scene, explosionCalls, shotCalls, dustCalls, overlayFilters };
  }

  /** Back in flight on a fresh state: what a new session shows. */
  function revive(h: Harness): void {
    const state: FlightState = {
      ...initFlightState(layout),
      mode: "inFlight",
      flightTime: FLIGHT_TIME,
    };
    h.ctx.core.state = state;
    h.ctx.core.previousPose = poseOf(state);
    h.ctx.core.currentPose = h.ctx.core.previousPose;
    h.ctx.runtime.gameOver = false;
    h.ctx.runtime.gameOverSeconds = 0;
  }

  it("draws from Oolite's aft view set back 100 m along the ship's forward, with the hull hidden", () => {
    const { h, scene, explosionCalls } = dying();
    expect(DEAD_CAMERA_SETBACK_M).toBe(100);
    h.driver.renderFrame(0);

    const forward = rotate(ORIENTATION, vec(0, 0, -1));
    const expected = computeViewCamera(
      add(POSITION, scale(forward, DEAD_CAMERA_SETBACK_M)),
      ORIENTATION,
      "aft",
      vec(0, 0, 0),
    );
    expect(explosionCalls[0]?.[0]).toEqual(expected.position);
    expect(scene.ship.visible).toBe(false);
  });

  it("coasts the aft camera at 160 m/s along the ship's forward, away from the death point (G-20-1)", () => {
    expect(DEAD_COAST_SPEED_MPS).toBe(160);
    const { h, explosionCalls } = dying();
    const forward = rotate(ORIENTATION, vec(0, 0, -1));
    const cameras: Vec3[] = [];
    for (const seconds of [0, 2.5, 30]) {
      h.ctx.runtime.gameOverSeconds = seconds;
      h.driver.renderFrame(0);
      const expected = computeViewCamera(
        add(
          POSITION,
          scale(
            forward,
            DEAD_CAMERA_SETBACK_M + DEAD_COAST_SPEED_MPS * seconds,
          ),
        ),
        ORIENTATION,
        "aft",
        vec(0, 0, 0),
      ).position;
      const drawn = explosionCalls.at(-1)?.[0] as Vec3;
      expect(drawn.x).toBeCloseTo(expected.x, 6);
      expect(drawn.y).toBeCloseTo(expected.y, 6);
      expect(drawn.z).toBeCloseTo(expected.z, 6);
      cameras.push(drawn);
    }
    // 2.5 s of coast is 400 m along the forward axis, away from what it sees.
    const moved = sub(cameras[1] as Vec3, cameras[0] as Vec3);
    expect(moved.x).toBeCloseTo(forward.x * 400, 6);
    expect(moved.y).toBeCloseTo(forward.y * 400, 6);
    expect(moved.z).toBeCloseTo(forward.z * 400, 6);
  });

  it("keeps the station and buoy lights flashing while the world stands still (code review IN-05)", () => {
    const { h, scene } = dying();
    const clocks = recordFlasherClocks(scene);
    // The police lights (plan 25-17) run on the same clock.
    const lights: number[] = [];
    Object.assign(scene, {
      npcFlashers: {
        update: (...args: unknown[]) => {
          const seconds = args[3];
          if (typeof seconds === "number") lights.push(seconds);
        },
        count: 0,
      },
    });
    for (const seconds of [0, 2.5, 30]) {
      h.ctx.runtime.gameOverSeconds = seconds;
      h.driver.renderFrame(0);
    }
    // Oolite updates every flasher on every tick while the player is dead; the
    // lights run on with the seconds since the death, while the buoys' tumble
    // (the frozen world's hit-test pose) stays at the death tick.
    expect(clocks.station).toEqual([42.5, 45, 72.5]);
    expect(lights).toEqual(clocks.station);
    expect(clocks.buoys).toEqual([
      { tumble: 42.5, flashers: 42.5 },
      { tumble: 42.5, flashers: 45 },
      { tumble: 42.5, flashers: 72.5 },
    ]);
  });

  it("hides the HUD canvas and marks it data-dead while dead, and neither once back in flight", () => {
    const { h } = dying();
    h.driver.renderFrame(0);
    expect(h.hudCanvas.hidden).toBe(true);
    expect(h.hudCanvas.attributes.has("data-dead")).toBe(true);

    revive(h);
    h.driver.renderFrame(0);
    expect(h.hudCanvas.hidden).toBe(false);
    expect(h.hudCanvas.attributes.has("data-dead")).toBe(false);
  });

  it("feeds the explosion and shot layers the effect time, the flight time plus the seconds since death", () => {
    const { h, explosionCalls, shotCalls } = dying(2.5);
    h.driver.renderFrame(0);
    expect(explosionCalls[0]?.[2]).toBe(FLIGHT_TIME + 2.5);
    expect(shotCalls[0]?.[1]).toBe(FLIGHT_TIME + 2.5);
  });

  it("feeds both layers the flight time exactly while alive", () => {
    const { h, explosionCalls, shotCalls } = dying();
    revive(h);
    h.driver.renderFrame(0);
    expect(explosionCalls[0]?.[2]).toBe(FLIGHT_TIME);
    expect(shotCalls[0]?.[1]).toBe(FLIGHT_TIME);
  });

  it("fades the canvas and the game-over text to grey over GAME_OVER_FADE_SECONDS", () => {
    expect(GAME_OVER_FADE_SECONDS).toBe(5);
    const { h, overlayFilters } = dying();
    const seen: string[] = [];
    for (const seconds of [0, 2.5, 5, 9]) {
      h.ctx.runtime.gameOverSeconds = seconds;
      h.driver.renderFrame(0);
      seen.push(h.canvasStyle.filter);
    }
    expect(seen).toEqual([
      "saturate(1)",
      "saturate(0.5)",
      "saturate(0)",
      "saturate(0)",
    ]);
    // The overlay gets the same strings, written when they change.
    expect(overlayFilters).toEqual([
      "saturate(1)",
      "saturate(0.5)",
      "saturate(0)",
    ]);
  });

  it("sets no filter in flight, and writes a string only when it changes", () => {
    const { h, overlayFilters } = dying();
    revive(h);
    h.driver.renderFrame(0);
    h.driver.renderFrame(0);
    expect(h.canvasStyle.filter).toBe("");
    expect(h.canvasStyle.writes).toEqual([""]);
    expect(overlayFilters).toEqual([""]);
  });

  it("always writes the filter on a driver's first frame, clearing a stale one", () => {
    const { h } = dying();
    revive(h);
    h.canvasStyle.filter = "saturate(0)";
    h.canvasStyle.writes.length = 0;
    h.driver.renderFrame(0);
    expect(h.canvasStyle.filter).toBe("");
    expect(h.canvasStyle.writes).toEqual([""]);
  });

  it("gives the dust a zero delta and no motion on the first dead frame although the camera moved, and on the next", () => {
    const { h, dustCalls } = dying();
    // The camera of the last live frame: far from the 100 m aft camera.
    h.ctx.core.previousCameraWorld = vec(0, 0, 0);
    h.driver.renderFrame(0);
    h.driver.renderFrame(0);
    expect(dustCalls).toHaveLength(2);
    for (const call of dustCalls) {
      expect(call.delta).toEqual(vec(0, 0, 0));
      expect(call.frame.atHyperspeed).toBe(false);
      expect(length(call.frame.velocity)).toBe(0);
    }
  });

  it("feeds the dust the coasting camera's delta, its coast velocity or none for a zero delta, and points while dead (G-20-1)", () => {
    const { h, dustCalls } = dying();
    // The frozen death tick: above the maximum speed with the torus engaged.
    const frozen = h.ctx.core.state as FlightState;
    frozen.speed = config.maxSpeed * 6;
    frozen.torus.factor = 6;
    const forward = rotate(ORIENTATION, vec(0, 0, -1));
    h.ctx.core.previousCameraWorld = vec(1e6, 0, 0);
    const near = (actual: Vec3, expected: Vec3, digits = 6) => {
      expect(actual.x).toBeCloseTo(expected.x, digits);
      expect(actual.y).toBeCloseTo(expected.y, digits);
      expect(actual.z).toBeCloseTo(expected.z, digits);
    };
    for (const seconds of [0, 0.5, 0.5, 0.75, 600]) {
      h.ctx.runtime.gameOverSeconds = seconds;
      h.driver.renderFrame(0);
    }
    expect(dustCalls).toHaveLength(5);
    expect(dustCalls[0]?.delta).toEqual(vec(0, 0, 0));
    near(dustCalls[1]?.delta ?? vec(NaN, NaN, NaN), scale(forward, 80));
    expect(dustCalls[2]?.delta).toEqual(vec(0, 0, 0));
    near(dustCalls[3]?.delta ?? vec(NaN, NaN, NaN), scale(forward, 40));
    near(dustCalls[4]?.delta ?? vec(NaN, NaN, NaN), scale(forward, 95_880), 4);
    const coast = scale(forward, DEAD_COAST_SPEED_MPS);
    const expectedVelocities = [
      vec(0, 0, 0),
      coast,
      vec(0, 0, 0),
      coast,
      coast,
    ];
    for (const [index, call] of dustCalls.entries()) {
      near(call.frame.velocity, expectedVelocities[index] ?? vec(NaN, 0, 0));
      // Points while dead, whatever the frozen speed: never warp lines.
      expect(call.frame.atHyperspeed).toBe(false);
    }
    // Never a zero delta with a motion: nothing moves on a still frame.
    for (const call of dustCalls) {
      const still =
        call.delta.x === 0 && call.delta.y === 0 && call.delta.z === 0;
      if (still) expect(length(call.frame.velocity)).toBe(0);
    }
  });

  it("feeds the dust the flight state's velocity, the live factor near the station and points in ordinary flight", () => {
    const { h, dustCalls } = dying();
    revive(h);
    const alive = h.ctx.core.state as FlightState;
    alive.speed = 210;
    alive.impulse = vec(1, 2, 3);
    alive.drift = vec(-4, 0, 5);
    // A stale sim factor must not reach the dust (it is not Oolite's factor).
    alive.torus.factor = 4;
    h.ctx.core.previousCameraWorld = vec(0, 0, 0);
    h.driver.renderFrame(0);
    expect(dustCalls).toHaveLength(1);
    const call = dustCalls[0];
    if (call === undefined) throw new Error("no dust frame");
    const forward = rotate(alive.orientation, vec(0, 0, -1));
    const expected = add(scale(forward, 210), vec(-3, 2, 8));
    expect(call.frame.velocity.x).toBeCloseTo(expected.x, 9);
    expect(call.frame.velocity.y).toBeCloseTo(expected.y, 9);
    expect(call.frame.velocity.z).toBeCloseTo(expected.z, 9);
    expect(call.frame.atHyperspeed).toBe(false);
    // Near the station Oolite's factor is its minimum, 32.
    expect(call.frame.hyperspeedFactor).toBe(32);
    expect(call.frame.drawingBufferWidthPx).toBe(DRAWING_BUFFER_WIDTH);
    expect(call.delta.x !== 0 || call.delta.y !== 0 || call.delta.z !== 0).toBe(
      true,
    );
  });

  it("passes the sim's own factor with the torus engaged far from every body, and hyperspeed above the maximum speed", () => {
    const { h, dustCalls } = dying();
    revive(h);
    const alive = h.ctx.core.state as FlightState;
    // Far out of every mass lock: well past the planet, away from the sun.
    alive.position = add(
      layout.planet.position,
      scale(sub(layout.planet.position, layout.sun.position), 0.5),
    );
    h.ctx.core.previousPose = poseOf(alive);
    h.ctx.core.currentPose = h.ctx.core.previousPose;
    const engagement = engageTorus(alive, layout);
    expect(engagement.engaged).toBe(true);
    expect(alive.torus.factor).toBeGreaterThan(32);
    alive.speed = config.maxSpeed * alive.torus.factor;
    h.driver.renderFrame(0);
    const call = dustCalls[0];
    if (call === undefined) throw new Error("no dust frame");
    expect(call.frame.hyperspeedFactor).toBe(alive.torus.factor);
    expect(call.frame.atHyperspeed).toBe(true);
  });

  it("projects the dust with the camera of the frame being drawn, not the previous one", () => {
    const { h, dustCalls, scene } = dying();
    revive(h);
    const alive = h.ctx.core.state as FlightState;
    const turned = axisAngle(0, 1, 0, 0.9);
    h.driver.renderFrame(0);
    alive.orientation = turned;
    h.ctx.core.previousPose = poseOf(alive);
    h.ctx.core.currentPose = h.ctx.core.previousPose;
    h.driver.renderFrame(0);
    expect(dustCalls).toHaveLength(2);
    const pose = computeViewCamera(alive.position, turned, "fore");
    const view = new THREE.Matrix4()
      .makeRotationFromQuaternion(
        new THREE.Quaternion(
          pose.quaternion.x,
          pose.quaternion.y,
          pose.quaternion.z,
          pose.quaternion.w,
        ),
      )
      .invert();
    const expected = new THREE.Matrix4().multiplyMatrices(
      scene.camera.projectionMatrix,
      view,
    );
    const drawn = dustCalls[1]?.frame.viewProjection.elements ?? [];
    for (const [index, value] of expected.elements.entries()) {
      expect(drawn[index]).toBeCloseTo(value, 9);
    }
    // The first frame looked elsewhere: a one-frame lag would fail above.
    const first = dustCalls[0]?.frame.viewProjection.elements ?? [];
    expect(
      first.some(
        (value, index) =>
          Math.abs(value - (expected.elements[index] ?? 0)) > 1e-3,
      ),
    ).toBe(true);
  });

  it("draws every dead frame while the view is shown, before and long after the fade, with or without traffic (D-01e)", () => {
    const { h } = dying(4.9);
    expect(runFrames(h, 20)).toBe(20);
    h.ctx.core.npcTraffic = {
      debrisModels: [],
    } as unknown as TrafficContent;
    expect(runFrames(h, 20)).toBe(20);
    for (const seconds of [6, 60, 600]) {
      h.ctx.runtime.gameOverSeconds = seconds;
      expect(runFrames(h, 20)).toBe(20);
    }
  });

  it("draws the dead scene from the live fields on a context restore", () => {
    const { h } = dying(7);
    h.driver.renderFrame(0);
    expect(h.renders).toHaveLength(1);
  });

  it("draws the same dust on a paused redraw as on the last live frame, in both forms (todo 2026-11-24)", () => {
    for (const hyperspeed of [false, true]) {
      const { h, scene } = dying();
      revive(h);
      const dust = createDust();
      Object.assign(scene, { dust });
      const alive = h.ctx.core.state as FlightState;
      // Far from every body, so the line form runs at a real torus factor.
      alive.position = add(
        layout.planet.position,
        scale(sub(layout.planet.position, layout.sun.position), 0.5),
      );
      alive.speed = hyperspeed ? config.maxSpeed * 40 : config.maxSpeed;
      h.ctx.core.previousPose = poseOf(alive);
      h.ctx.core.currentPose = h.ctx.core.previousPose;
      h.ctx.core.previousCameraWorld = sub(alive.position, vec(0, 0, 7));
      h.driver.renderFrame(0);
      const visible = hyperspeed ? dust.lines : dust.points;
      expect(visible.visible).toBe(true);
      const copy = () => ({
        positions: Array.from(visible.geometry.getAttribute("position").array),
        colours: Array.from(visible.geometry.getAttribute("color").array),
      });
      const live = copy();
      // Paused: the sim does not advance; the loop skips one draw and the
      // redraw gate draws the next.
      h.ctx.runtime.paused = true;
      h.driver.renderFrame(0, false);
      h.driver.renderFrame(0);
      expect(visible.visible).toBe(true);
      expect(copy()).toEqual(live);
    }
  });
});

describe("renderFrame dead debris drift (D-01c, D-01d)", () => {
  const FLIGHT_TIME = 7.25;

  /** Where a piece is drawn at `at` seconds, in the dead camera's frame. */
  interface PieceSpec {
    /** Metres along the camera's view axis at `at`. */
    readonly depth: number;
    /** Metres along the camera's right axis at `at`. */
    readonly lateral: number;
    /** Metres per second along the view axis and the right axis. */
    readonly speed: readonly [number, number];
    /** The `gameOverSeconds` at which `depth` and `lateral` hold. */
    readonly at: number;
    readonly radius?: number;
  }

  /** A latched dead session whose world holds the given pieces. */
  function deadDebris(pieces: readonly PieceSpec[]) {
    const h = harness();
    const debrisCalls: unknown[][] = [];
    h.ctx.core.layout = layout;
    h.ctx.core.config = config;
    h.ctx.core.scene = flyableScene(h.nebula, undefined, undefined, (...args) =>
      debrisCalls.push(args),
    );
    h.ctx.runtime.hud = { draw: () => undefined } as unknown as Hud;
    const state: FlightState = {
      ...initFlightState(layout),
      mode: "dead",
      flightTime: FLIGHT_TIME,
      position: vec(0, 0, 0),
      orientation: identity(),
    };
    const deadCamera = computeViewCamera(
      add(state.position, scale(vec(0, 0, -1), DEAD_CAMERA_SETBACK_M)),
      state.orientation,
      "aft",
      vec(0, 0, 0),
    );
    const axis = rotate(deadCamera.quaternion, vec(0, 0, -1));
    const right = rotate(deadCamera.quaternion, vec(1, 0, 0));
    const lifecycle = createWorldLifecycle({
      traffic: true,
      populate: (world) => {
        populateInertWorld(world, layout, laveInertRecords());
        for (const piece of pieces) {
          const velocity = add(
            scale(axis, piece.speed[0]),
            scale(right, piece.speed[1]),
          );
          const drawn = add(
            deadCamera.position,
            add(scale(axis, piece.depth), scale(right, piece.lateral)),
          );
          const result = spawnEntity(
            world,
            {
              kind: "wreckage",
              specKey: "wreck1",
              scanClass: "CLASS_CARGO",
              position: sub(drawn, scale(velocity, piece.at)),
              orientation: identity(),
              radius: piece.radius ?? 4,
              velocity,
            },
            0,
          );
          if (!result.ok) throw new Error(result.reason);
        }
      },
    });
    lifecycle.begin(marketSeedForSystem(system.id));
    h.ctx.core.worldLifecycle = lifecycle;
    h.ctx.core.state = state;
    h.ctx.core.previousPose = poseOf(state);
    h.ctx.core.currentPose = h.ctx.core.previousPose;
    h.ctx.runtime.gameOver = true;
    const world = lifecycle.world;
    if (world === undefined) throw new Error("the lifecycle has no world");
    return { h, state, world, debrisCalls };
  }

  /** The entity position plus its velocity times `seconds`, in float64. */
  function driftedPosition(entity: DebrisContact, seconds: number): Vec3 {
    return {
      x: entity.position.x + entity.velocity.x * seconds,
      y: entity.position.y + entity.velocity.y * seconds,
      z: entity.position.z + entity.velocity.z * seconds,
    };
  }

  it("draws each moving piece at its sim position plus velocity x the seconds since death, and tumbles it on the effect time", () => {
    const { h, world, debrisCalls } = deadDebris([
      { depth: 500, lateral: 0, speed: [30, -12], at: 0, radius: 4 },
    ]);
    const [entity] = debrisContacts(world);
    if (entity === undefined) throw new Error("no debris");

    for (const seconds of [0, 2.5]) {
      debrisCalls.length = 0;
      h.ctx.runtime.gameOverSeconds = seconds;
      h.driver.renderFrame(0);
      const [contacts, , , , time] = debrisCalls[0] ?? [];
      const drawn = (contacts as readonly DebrisContact[])[0];
      expect(drawn?.position).toEqual(driftedPosition(entity, seconds));
      expect(drawn?.orientation).toEqual(entity.orientation);
      expect(drawn?.radius).toBe(entity.radius);
      expect(drawn?.specKey).toBe(entity.specKey);
      expect(drawn?.velocity).toEqual(entity.velocity);
      expect(time).toBe(FLIGHT_TIME + seconds);
    }
  });

  it("draws a piece at rest where it lies", () => {
    const { h, world, debrisCalls } = deadDebris([
      { depth: 500, lateral: 0, speed: [0, 0], at: 0 },
    ]);
    h.ctx.runtime.gameOverSeconds = 12;
    h.driver.renderFrame(0);
    const drawn = (debrisCalls[0]?.[0] as readonly DebrisContact[])[0];
    expect(drawn?.position).toEqual(debrisContacts(world)[0]?.position);
  });

  it("has no time limit: the pose and the tumble time follow 30 s and 45 s, and a context restore draws 45 s", () => {
    const { h, world, debrisCalls } = deadDebris([
      { depth: 500, lateral: 0, speed: [30, -12], at: 0 },
    ]);
    const [entity] = debrisContacts(world);
    if (entity === undefined) throw new Error("no debris");
    const positions: Vec3[] = [];
    for (const seconds of [30, 45]) {
      debrisCalls.length = 0;
      h.ctx.runtime.gameOverSeconds = seconds;
      h.driver.renderFrame(0);
      const [contacts, , , , time] = debrisCalls[0] ?? [];
      const drawn = (contacts as readonly DebrisContact[])[0];
      expect(drawn?.position).toEqual(driftedPosition(entity, seconds));
      expect(time).toBe(FLIGHT_TIME + seconds);
      positions.push(drawn?.position ?? vec(0, 0, 0));
    }
    expect(positions[0]).not.toEqual(positions[1]);
    // The context-restore draw reads the live fields at 45 s.
    const rendersBefore = h.renders.length;
    debrisCalls.length = 0;
    h.driver.renderFrame(0);
    expect(h.renders.length).toBe(rendersBefore + 1);
    expect(debrisCalls[0]?.[4]).toBe(FLIGHT_TIME + 45);
    const restored = (debrisCalls[0]?.[0] as readonly DebrisContact[])[0];
    expect(restored?.position).toEqual(driftedPosition(entity, 45));
  });

  it("leaves the sim untouched: the hashes and every debris entity are the same across dead frames", () => {
    const { h, state, world } = deadDebris([
      { depth: 500, lateral: 0, speed: [30, -12], at: 0 },
      { depth: 800, lateral: 100, speed: [0, 0], at: 0 },
    ]);
    const snapshot = () =>
      structuredClone(
        world.store.live
          .filter((entity) => entity.kind === "wreckage")
          .map((entity) => ({
            position: entity.position,
            velocity: entity.velocity,
          })),
      );
    const worldBefore = hashWorld(state, world);
    const flightBefore = hashFlight(state);
    const poseBefore = structuredClone({
      position: state.position,
      orientation: state.orientation,
    });
    const entitiesBefore = snapshot();
    expect(entitiesBefore).toHaveLength(2);
    // The camera coasts on these frames; none of it reaches the sim (G-20-1).
    for (const seconds of [0, 2.5, 5, 45, 600]) {
      h.ctx.runtime.gameOverSeconds = seconds;
      h.driver.renderFrame(0);
    }
    expect(hashWorld(state, world)).toBe(worldBefore);
    expect(hashFlight(state)).toBe(flightBefore);
    expect({
      position: state.position,
      orientation: state.orientation,
    }).toEqual(poseBefore);
    expect(snapshot()).toEqual(entitiesBefore);
  });

  it("draws every dead frame whatever the debris: at rest or moving, in view or out of it, or no world", () => {
    const pieces = deadDebris([
      { depth: 500, lateral: 0, speed: [0, 0], at: 0 },
      { depth: 500, lateral: 0, speed: [30, -12], at: 0 },
      { depth: 500, lateral: 600, speed: [0, 0], at: 0 },
    ]);
    for (const seconds of [4.9, 6, 60, 600]) {
      pieces.h.ctx.runtime.gameOverSeconds = seconds;
      expect(runFrames(pieces.h, 20)).toBe(20);
    }
    const none = deadDebris([]);
    none.h.ctx.core.worldLifecycle = undefined;
    for (const seconds of [6, 600]) {
      none.h.ctx.runtime.gameOverSeconds = seconds;
      expect(runFrames(none.h, 20)).toBe(20);
    }
  });
});

describe("renderFrame sun glare (Phase 22.3 plan 16, WORLD-28)", () => {
  /** The centred alpha at 10 sun radii: 0.03 x 0.0085 (plan 22.3-16). */
  const CENTRED = 2.55e-4;
  const R = layout.sun.radius;
  const OUTWARD = normalizeVec(
    sub(layout.planet.position, layout.sun.position),
  );
  /** The viewpoint 10 sun radii from the sun on the sun-to-planet line. */
  const EYE = add(layout.sun.position, scale(OUTWARD, 10 * R));
  const TO_SUN = scale(OUTWARD, -1);
  /** Each view's yaw about the ship's up axis (`src/render/launch-camera.ts`). */
  const VIEW_YAW: Readonly<Record<Facing, number>> = {
    fore: 0,
    aft: Math.PI,
    port: Math.PI / 2,
    starboard: -Math.PI / 2,
  };

  function expectRelative(actual: number | undefined, expected: number) {
    expect(actual).toBeDefined();
    expect(Math.abs((actual ?? Number.NaN) - expected)).toBeLessThanOrEqual(
      expected * 1e-6,
    );
  }

  /** A session whose sun double records every alpha the driver hands it. */
  function session() {
    const h = harness();
    const glare: number[] = [];
    const starGlare: number[] = [];
    h.ctx.core.layout = layout;
    h.ctx.core.config = config;
    const scene = flyableScene(h.nebula);
    Object.assign(scene, {
      sun: {
        ...scene.sun,
        setGlare: (alpha: number) => glare.push(alpha),
        setStarGlare: (alpha: number) => starGlare.push(alpha),
      },
    });
    h.ctx.core.scene = scene;
    h.ctx.runtime.hud = { draw: () => undefined } as unknown as Hud;
    return { h, glare, starGlare };
  }

  /**
   * The ship pose whose `view` camera sits at `eye`: the orientation turns the
   * ship's forward onto `forward`, and the ship is placed so the view's own
   * offset lands the camera on the viewpoint.
   */
  function shipFor(
    cameraForward: Vec3,
    view: Facing,
    eye: Vec3 = EYE,
  ): { position: Vec3; orientation: Quat } {
    // The view turns the ship about its own up axis (`launch-camera.ts`:
    // aft pi, port +pi/2, starboard -pi/2), so the ship takes the camera's
    // orientation turned back by that yaw.
    const camera = quatFromUnitVectors(vec(0, 0, -1), cameraForward);
    const orientation = mul(camera, axisAngle(0, 1, 0, -VIEW_YAW[view]));
    const placed = computeViewCamera(vec(0, 0, 0), orientation, view);
    // The view under test really looks along `cameraForward`.
    const looks = rotate(placed.quaternion, vec(0, 0, -1));
    expect(length(sub(looks, cameraForward))).toBeLessThan(1e-12);
    return { position: sub(eye, placed.position), orientation };
  }

  function fly(h: Harness, pose: { position: Vec3; orientation: Quat }) {
    const state: FlightState = {
      ...initFlightState(layout),
      mode: "inFlight",
      position: pose.position,
      orientation: pose.orientation,
    };
    h.ctx.core.state = state;
    h.ctx.core.previousPose = poseOf(state);
    h.ctx.core.currentPose = h.ctx.core.previousPose;
  }

  it("hands the sun body Oolite's alpha in flight with the fore view on the sun at 10 sun radii", () => {
    const { h, glare } = session();
    fly(h, shipFor(TO_SUN, "fore"));
    h.driver.renderFrame(0);
    expect(glare).toHaveLength(1);
    expectRelative(glare[0], CENTRED);
  });

  it("hands 0 while docked without the pre-roll, on the settle frames the gate still draws", () => {
    const { h, glare } = session();
    fly(h, shipFor(TO_SUN, "fore"));
    h.driver.renderFrame(0);
    expectRelative(glare.at(-1), CENTRED);

    const docked: FlightState = {
      ...(h.ctx.core.state as FlightState),
      mode: "docked",
    };
    h.ctx.core.state = docked;
    let drawnDocked = 0;
    for (let frame = 0; frame < IDLE_SETTLE_DRAWS + 2; frame += 1) {
      const draw = h.driver.shouldDraw();
      if (draw) drawnDocked += 1;
      h.driver.renderFrame(0, draw);
      expect(glare.at(-1), `docked frame ${String(frame)}`).toBe(0);
    }
    expect(drawnDocked).toBe(IDLE_SETTLE_DRAWS);
  });

  it("hands the star glare's alpha from the camera's distance looking away from the sun at 1.1 sun radii, and 0 docked", () => {
    // 0.005 x (1 - 0.1 / (16 x 0.028528))^2 by hand: OOSunEntity.m:590-599 at
    // Lave's corona_flare. The ship sits 32 m from the camera, which would
    // change the value by more than the tolerance.
    const { h, glare, starGlare } = session();
    const eye = add(layout.sun.position, scale(OUTWARD, 1.1 * R));
    fly(h, shipFor(OUTWARD, "fore", eye));
    h.driver.renderFrame(0);
    expect(starGlare).toHaveLength(1);
    expectRelative(starGlare[0], 3.049156e-3);
    // The direct-vision glare reads the view's axis and draws none here.
    expect(glare.at(-1)).toBe(0);

    h.ctx.core.state = {
      ...(h.ctx.core.state as FlightState),
      mode: "docked",
    };
    h.driver.renderFrame(0);
    expect(starGlare).toHaveLength(2);
    expect(starGlare.at(-1)).toBe(0);
  });

  it("hands no star glare outside its altitude, 1.46 sun radii from Lave's sun", () => {
    const { h, starGlare } = session();
    const eye = add(layout.sun.position, scale(OUTWARD, 1.46 * R));
    fly(h, shipFor(OUTWARD, "fore", eye));
    h.driver.renderFrame(0);
    expect(starGlare).toEqual([0]);
  });

  /** A flying session drawn from `view`, its camera looking along `cameraForward`. */
  function flyingView(view: Facing, cameraForward: Vec3): number | undefined {
    const { h, glare } = session();
    const combat = createPlayerCombatState();
    combat.view = view;
    h.ctx.core.combat = combat;
    fly(h, shipFor(cameraForward, view));
    h.driver.renderFrame(0);
    return glare.at(-1);
  }

  it("tests each view's own axis: the aft, port and starboard views with the sun on them", () => {
    // Each ship is turned so the view's axis (the ship's aft, left or right)
    // faces the sun, as Oolite's per-view cases test (`PlayerEntity.m:2300-2321`).
    expectRelative(flyingView("aft", TO_SUN), CENTRED);
    expectRelative(flyingView("port", TO_SUN), CENTRED);
    expectRelative(flyingView("starboard", TO_SUN), CENTRED);
  });

  it("hands 0 to the fore view with the sun astern", () => {
    expect(flyingView("fore", OUTWARD)).toBe(0);
  });

  it("tests the dead view's aft axis from the coasted camera", () => {
    const { h, glare } = session();
    // The dead camera is the aft view of the ship moved along its forward by
    // the setback (`render-driver.ts`), so the ship sits that far behind the
    // pose that would put the aft camera on the eye.
    const { orientation, position: aftShip } = shipFor(TO_SUN, "aft");
    const forward = rotate(orientation, vec(0, 0, -1));
    const position = sub(aftShip, scale(forward, DEAD_CAMERA_SETBACK_M));
    const state: FlightState = {
      ...initFlightState(layout),
      mode: "dead",
      position,
      orientation,
    };
    h.ctx.core.state = state;
    h.ctx.core.previousPose = poseOf(state);
    h.ctx.core.currentPose = h.ctx.core.previousPose;
    h.ctx.runtime.gameOver = true;
    h.ctx.runtime.gameOverSeconds = 0;
    h.ctx.runtime.gameOverOverlay = {
      setFilter: () => undefined,
    } as unknown as GameOverOverlay;
    h.driver.renderFrame(0);
    expectRelative(glare.at(-1), CENTRED);
  });

  it("passes the station's box from the dock geometry: the sunward inside-box case shades, none without it", () => {
    // Half of 0.9 x the station radius from its centre toward the sun, the
    // view on the sun: inside the station's 0.9 radius and nearer the sun than
    // its centre, Oolite's inside-box case (`CollisionRegion.m:412-448`).
    const station = layout.station;
    const towardSun = normalizeVec(sub(layout.sun.position, station.position));
    const viewpoint = add(
      station.position,
      scale(towardSun, 0.45 * station.radius),
    );
    const orientation = quatFromUnitVectors(vec(0, 0, -1), towardSun);
    const offset = computeViewCamera(
      vec(0, 0, 0),
      orientation,
      "fore",
    ).position;
    const pose = { position: sub(viewpoint, offset), orientation };

    const withBox = session();
    withBox.h.ctx.core.dockGeometry = laveDockGeometry();
    fly(withBox.h, pose);
    withBox.h.driver.renderFrame(0);
    expect(withBox.glare.at(-1)).toBe(0);

    const without = session();
    without.h.ctx.core.dockGeometry = undefined;
    fly(without.h, pose);
    without.h.driver.renderFrame(0);
    expect(without.glare.at(-1)).toBeGreaterThan(0);
  });
});

describe("renderFrame dust colour (Phase 22.3 plan 12, WORLD-27, FIDELITY E-240)", () => {
  /** The galaxy-0 records, read from the committed generated bytes. */
  const galaxyZero = JSON.parse(
    readFileSync(
      new URL(
        "../../../src/content/generated/systems/g0.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ) as System[];
  const biramabi = galaxyZero.find((record) => record.name === "Biramabi");
  if (biramabi === undefined) throw new Error("g0.json has no Biramabi");

  /** Biramabi's dust colour, 0.5 x sun_color + 0.5 (the plan's hand value). */
  const BIRAMABI_SUNLIT: Rgb = [0.604708, 0.872367, 0.911209];
  /** Lave's: its sun is white. */
  const LAVE_SUNLIT: Rgb = [1, 1, 1];
  /**
   * Lave's shaded dust colour: Oolite's `stars_ambient` (`sceneLightingFor`,
   * its own tests) raised to the shadow floor of the sunlit colour (E-246).
   */
  const LAVE_AMBIENT = dustColourFor(
    false,
    LAVE_SUNLIT,
    sceneLightingFor(system.sun_color, system.ambient_level).ambient,
  );

  /**
   * The player's compiled collision radius, read from the generated hull
   * table (`oolite_template_cobra3-player`), not restated as a literal.
   */
  const PLAYER_RADIUS = (() => {
    const hulls = JSON.parse(
      readFileSync(
        new URL(
          "../../../src/content/generated/ships-hulls.json",
          import.meta.url,
        ),
        "utf8",
      ),
    ) as { key: string; collisionRadius: number }[];
    const player = hulls.find(
      (hull) => hull.key === "oolite_template_cobra3-player",
    );
    if (player === undefined) throw new Error("no player hull");
    return player.collisionRadius;
  })();

  const SUN = layout.sun.position;
  const R = layout.sun.radius;
  const TO_PLANET = normalizeVec(sub(layout.planet.position, SUN));
  /** A unit vector from the sun perpendicular to the planet's direction. */
  const CLEAR = normalizeVec(sub(vec(0, 1, 0), scale(TO_PLANET, TO_PLANET.y)));
  /** A point 10 sun radii from the sun off the planet's line: no shadow. */
  const OPEN = add(SUN, scale(CLEAR, 10 * R));
  /** 1.5 planet radii behind the planet on the sun line: in its shadow. */
  const BEHIND_PLANET = add(
    layout.planet.position,
    scale(TO_PLANET, 1.5 * layout.planet.radius),
  );

  function expectRgb(actual: readonly number[] | undefined, expected: Rgb) {
    expect(actual).toBeDefined();
    for (const [index, value] of expected.entries()) {
      expect(
        Math.abs((actual?.[index] ?? Number.NaN) - value),
        `channel ${String(index)}`,
      ).toBeLessThan(1e-6);
    }
  }

  /** A session whose dust double records every colour the driver sets. */
  function session(record: System = system) {
    const h = harness();
    h.ctx.core.system = record;
    h.ctx.core.layout = layout;
    h.ctx.core.config = config;
    const colours: Rgb[] = [];
    const scene = flyableScene(h.nebula);
    Object.assign(scene, {
      dust: {
        update: () => undefined,
        setColour: (rgb: Rgb) => colours.push(rgb),
      },
    });
    h.ctx.core.scene = scene;
    h.ctx.runtime.hud = { draw: () => undefined } as unknown as Hud;
    return { h, colours, scene };
  }

  /** The ship pose whose fore camera sits at `point`, looking at the sun. */
  function poseAt(point: Vec3): { position: Vec3; orientation: Quat } {
    const forward = normalizeVec(sub(SUN, point));
    const orientation = quatFromUnitVectors(vec(0, 0, -1), forward);
    const offset = computeViewCamera(
      vec(0, 0, 0),
      orientation,
      "fore",
    ).position;
    return { position: sub(point, offset), orientation };
  }

  function flyAt(
    h: Harness,
    point: Vec3,
    mode: FlightState["mode"] = "inFlight",
  ) {
    const state: FlightState = {
      ...initFlightState(layout),
      mode,
      ...poseAt(point),
    };
    h.ctx.core.state = state;
    h.ctx.core.previousPose = poseOf(state);
    h.ctx.core.currentPose = h.ctx.core.previousPose;
  }

  /** A world holding one NPC ship of `radius` at `position`. */
  function worldWithShip(h: Harness, position: Vec3, radius: number) {
    const lifecycle = createWorldLifecycle({
      traffic: true,
      populate: (world) => {
        const result = spawnEntity(
          world,
          {
            kind: "ship",
            specKey: "test-hull",
            scanClass: "CLASS_NEUTRAL",
            position,
            orientation: identity(),
            radius,
          },
          0,
        );
        if (!result.ok) throw new Error(result.reason);
      },
    });
    lifecycle.begin(marketSeedForSystem(system.id));
    h.ctx.core.worldLifecycle = lifecycle;
  }

  it("sets the ambient colour with the camera behind the planet", () => {
    const { h, colours } = session();
    flyAt(h, BEHIND_PLANET);
    h.driver.renderFrame(0);
    expect(colours).toHaveLength(1);
    expectRgb(colours[0], LAVE_AMBIENT);
  });

  it("sets Biramabi's sunlit colour in the open in a Biramabi system record", () => {
    const { h, colours } = session(biramabi);
    flyAt(h, OPEN);
    h.driver.renderFrame(0);
    expectRgb(colours.at(-1), BIRAMABI_SUNLIT);
  });

  it("sets the colour before the frame's dust update", () => {
    const { h, scene } = session(biramabi);
    const order: string[] = [];
    Object.assign(scene, {
      dust: {
        update: () => order.push("update"),
        setColour: () => order.push("setColour"),
      },
    });
    flyAt(h, OPEN);
    h.driver.renderFrame(0);
    expect(order).toEqual(["setColour", "update"]);
  });

  it("sets the ambient colour 600 m sunward of the station inside its contact box, the sunlit one without the dock geometry", () => {
    // 600 m from the centre toward the sun: outside the hull's 500 m half
    // extent, inside 0.9 x the Coriolis radius (about 701 m) and inside the
    // contact box's shortest side, 1000 m, less the player's 72.7 m: Oolite's
    // nearer-the-sun exception (`CollisionRegion.m:415-449`) shades the player.
    const station = layout.station.position;
    const point = add(station, scale(normalizeVec(sub(SUN, station)), 600));
    const withBox = session();
    withBox.h.ctx.core.dockGeometry = laveDockGeometry();
    flyAt(withBox.h, point);
    withBox.h.driver.renderFrame(0);
    expectRgb(withBox.colours.at(-1), LAVE_AMBIENT);

    const without = session();
    without.h.ctx.core.dockGeometry = undefined;
    flyAt(without.h, point);
    without.h.driver.renderFrame(0);
    expectRgb(without.colours.at(-1), LAVE_SUNLIT);
  });

  it("is shaded by an 81 m ship and not by an 80.7 m one against the player's compiled radius", () => {
    // Oolite scales a ship occluder to 0.9 of its radius and returns "not
    // shaded" when that is smaller than the viewer (`cr_e2 = collision_radius
    // x 0.90f; if (cr_e2 < e1rad) return NO;`, `CollisionRegion.m:392-401` at
    // 7437f22). The player's compiled radius is 72.6973 m, so the threshold is
    // 72.6973 / 0.9 = 80.7748 m: 0.9 x 81 = 72.9 shades, 0.9 x 80.7 = 72.63
    // does not. The ship sits 300 m toward the sun from the open camera, where
    // it subtends asin(72.9 / 300) = 0.245 rad against the sun's 0.100 rad.
    expect(PLAYER_RADIUS / 0.9).toBeGreaterThan(80.7);
    expect(PLAYER_RADIUS / 0.9).toBeLessThan(81);
    const shipAt = add(OPEN, scale(normalizeVec(sub(SUN, OPEN)), 300));

    const big = session(biramabi);
    worldWithShip(big.h, shipAt, 81);
    flyAt(big.h, OPEN);
    big.h.driver.renderFrame(0);
    expectRgb(
      big.colours.at(-1),
      dustColourFor(
        false,
        BIRAMABI_SUNLIT,
        sceneLightingFor(biramabi.sun_color, biramabi.ambient_level).ambient,
      ),
    );

    const small = session(biramabi);
    worldWithShip(small.h, shipAt, 80.7);
    flyAt(small.h, OPEN);
    small.h.driver.renderFrame(0);
    expectRgb(small.colours.at(-1), BIRAMABI_SUNLIT);
  });

  it("keeps the dust's colour while docked although the camera moves through the planet's shadow", () => {
    const { h, scene } = session(biramabi);
    const dust = createDust();
    Object.assign(scene, { dust });
    flyAt(h, OPEN);
    h.driver.renderFrame(0);
    const colourOf = () => {
      // Each vertex's RGB over its alpha is the base colour (rule P).
      const attribute = dust.points.geometry.getAttribute("color");
      for (let vertex = 0; vertex < attribute.count; vertex += 1) {
        const a = attribute.getW(vertex);
        if (a > 0.05) {
          return [
            attribute.getX(vertex) / a,
            attribute.getY(vertex) / a,
            attribute.getZ(vertex) / a,
          ] as const;
        }
      }
      throw new Error("no visible mote");
    };
    expectRgb(colourOf(), BIRAMABI_SUNLIT);

    for (const point of [
      BEHIND_PLANET,
      add(BEHIND_PLANET, scale(TO_PLANET, 1_000)),
      add(BEHIND_PLANET, scale(TO_PLANET, 2_000)),
    ]) {
      flyAt(h, point, "docked");
      h.driver.renderFrame(0);
      expectRgb(colourOf(), BIRAMABI_SUNLIT);
    }

    // The same point in flight does take the shaded colour.
    flyAt(h, BEHIND_PLANET);
    h.driver.renderFrame(0);
    expectRgb(
      colourOf(),
      dustColourFor(
        false,
        BIRAMABI_SUNLIT,
        sceneLightingFor(biramabi.sun_color, biramabi.ambient_level).ambient,
      ),
    );
  });
});

describe("dustShadowOccluders: the dust's occluder list (FIDELITY E-240)", () => {
  const camera = vec(0, 0, 0);
  const noBox = () => undefined;

  it("lists the planet, then the station as a ship with the dock contact box (1000 x 1000 x 1034.298 m)", () => {
    const occluders = dustShadowOccluders({
      camera,
      layout,
      stationBox: dockContactBoxSize(laveDockGeometry().contact),
      bodies: [],
      boxFor: noBox,
    });
    expect(occluders).toHaveLength(2);
    expect(occluders[0]?.isShip).toBe(false);
    expect(occluders[0]?.radius).toBe(layout.planet.radius);
    const station = occluders[1];
    expect(station?.isShip).toBe(true);
    expect(station?.radius).toBe(layout.station.radius);
    expect(station?.boundingBox?.x).toBeCloseTo(1_000, 3);
    expect(station?.boundingBox?.y).toBeCloseTo(1_000, 3);
    expect(station?.boundingBox?.z).toBeCloseTo(1_034.298, 3);
    expect(dockContactBoxSize(undefined)).toBeUndefined();
  });

  it("gives an NPC ship its compiled record's box size and leaves bodies under 75 m out", () => {
    const catalogue = JSON.parse(
      readFileSync(
        new URL(
          "../../../src/content/generated/ships-npc.json",
          import.meta.url,
        ),
        "utf8",
      ),
    ) as TrafficContent["catalogue"];
    const boxes = shipBoxSizes(catalogue);
    // The Anaconda's compiled box: 2 x 38.7652, 2 x 31.2808, 2 x 83.2673 m.
    const occluders = dustShadowOccluders({
      camera,
      layout,
      stationBox: undefined,
      bodies: [
        { position: vec(0, 0, -500), radius: 86.34, specKey: "anaconda" },
        { position: vec(0, 0, -400), radius: 74.9, specKey: "python" },
        { position: vec(0, 0, -300), radius: 75, specKey: "pod" },
      ],
      boxFor: (key) => boxes.get(key),
    });
    expect(occluders).toHaveLength(4);
    const anaconda = occluders[2];
    expect(anaconda?.isShip).toBe(true);
    expect(anaconda?.boundingBox?.x).toBeCloseTo(77.5304, 3);
    expect(anaconda?.boundingBox?.y).toBeCloseTo(62.5616, 3);
    expect(anaconda?.boundingBox?.z).toBeCloseTo(166.5346, 3);
    // Exactly 75 m is listed (`>=`); a key with no hull record has no box.
    expect(occluders[3]?.radius).toBe(75);
    expect(occluders[3]?.boundingBox).toBeUndefined();
  });

  it("marks a body in the planet's shadow as not sunlit", () => {
    const behind = add(
      layout.planet.position,
      scale(
        normalizeVec(sub(layout.planet.position, layout.sun.position)),
        1.5 * layout.planet.radius,
      ),
    );
    const [, , shaded] = dustShadowOccluders({
      camera,
      layout,
      stationBox: undefined,
      bodies: [{ position: behind, radius: 100, specKey: "x" }],
      boxFor: noBox,
    });
    expect(shaded?.sunlit).toBe(false);
  });

  it("keeps the 256 nearest of more qualifying bodies, ties in list order", () => {
    const bodies: ShadowBodyCandidate[] = [];
    // 300 bodies at decreasing distance, two of them at the same distance.
    for (let index = 0; index < 300; index += 1) {
      bodies.push({
        position: vec(0, 0, -(10_000 - index * 10)),
        radius: 100,
        specKey: `b${String(index)}`,
      });
    }
    // The tie: b299's distance along another axis, pushed after it.
    bodies.push({ position: vec(7_010, 0, 0), radius: 100, specKey: "tie" });
    const occluders = dustShadowOccluders({
      camera,
      layout,
      stationBox: undefined,
      bodies,
      boxFor: noBox,
    });
    const kept = occluders.slice(2);
    expect(kept).toHaveLength(MAX_SHADOW_OCCLUDERS);
    // The nearest are the last pushed: b299 and its tie, then b298 down.
    expect(kept[0]?.position).toEqual(bodies[299]?.position);
    expect(kept[1]?.position).toEqual(bodies[300]?.position);
    const farthestKept = Math.max(...kept.map((o) => length(o.position)));
    expect(farthestKept).toBe(10_000 - 45 * 10);
    // The same list reversed keeps the same distances.
    const reversed = dustShadowOccluders({
      camera,
      layout,
      stationBox: undefined,
      bodies: [...bodies].reverse(),
      boxFor: noBox,
    }).slice(2);
    expect(reversed.map((o) => length(o.position)).sort()).toEqual(
      kept.map((o) => length(o.position)).sort(),
    );
    // Reversed, the tie comes first in the list and so first among equals.
    expect(reversed[0]?.position).toEqual(vec(7_010, 0, 0));
  });
});

describe("renderFrame scoop indicator (Phase 30, D-03, plan 30-05)", () => {
  /** A Cobra with working scoops, in a pod's capacity of 20. */
  const WITH_SCOOP: PlayerProfile = {
    ...newProfile(),
    equipment: ["EQ_FUEL_SCOOPS"],
  };

  /** Where fuel flows at 350 m/s: 1.12 sun radii from the centre, as in plan 30-04. */
  const AT_THE_SUN = add(
    layout.sun.position,
    vec(1.12 * layout.sun.radius, 0, 0),
  );

  /** An in-flight session whose HUD double records the models it is handed. */
  function inFlight(
    profile: PlayerProfile,
    position: Vec3 = AT_THE_SUN,
    speed = 350,
  ) {
    const h = harness();
    const models: HudModel[] = [];
    h.ctx.core.layout = layout;
    h.ctx.core.config = config;
    h.ctx.core.scene = flyableScene(h.nebula);
    h.ctx.runtime.hud = {
      draw: (model: HudModel) => models.push(model),
    } as unknown as Hud;
    h.ctx.core.profile = profile;
    h.ctx.core.combat = createPlayerCombatState();
    h.ctx.core.commodities = commoditiesFixture();
    h.ctx.core.state = {
      ...initFlightState(layout),
      mode: "inFlight",
      position,
      speed,
    };
    return { h, models };
  }

  /** The indicator's state on the one frame `renderFrame` draws. */
  function stateOf(session: ReturnType<typeof inFlight>): ScoopStatus {
    session.h.driver.renderFrame(0);
    expect(session.models).toHaveLength(1);
    return session.models[0]?.scoop.status ?? "none";
  }

  /** A pod in the world that is being towed by `hauler`. */
  function towedPod(world: World, hauler: number) {
    const result = spawnEntity(
      world,
      {
        kind: "cargo",
        specKey: "barrel",
        scanClass: "CLASS_CARGO",
        position: vec(1e7, 0, 0),
        orientation: identity(),
        radius: 4,
      },
      0,
    );
    if (!result.ok) throw new Error(result.reason);
    result.entity.nav.behaviour = "TRACTORED";
    result.entity.nav.targetId = hauler;
    return result.entity;
  }

  function worldOf(session: ReturnType<typeof inFlight>): World {
    const lifecycle = createWorldLifecycle({
      traffic: true,
      populate: (world) => {
        populateInertWorld(world, layout, laveInertRecords());
      },
    });
    lifecycle.begin(marketSeedForSystem(system.id));
    session.h.ctx.core.worldLifecycle = lifecycle;
    const { world } = lifecycle;
    if (world === undefined) throw new Error("the lifecycle has no world");
    return world;
  }

  it("shows nothing without working Fuel Scoops, even at the sun", () => {
    expect(stateOf(inFlight(newProfile()))).toBe("none");
    const damaged = { ...WITH_SCOOP, damagedEquipment: ["EQ_FUEL_SCOOPS"] };
    expect(stateOf(inFlight(damaged))).toBe("none");
  });

  it("is ready with working scoops away from the sun and with room in the hold", () => {
    expect(stateOf(inFlight(WITH_SCOOP, layout.station.position, 0))).toBe(
      "ready",
    );
  });

  it("is active for a ship that skims the sun, and ready again at a full tank, at rest or out of the zone", () => {
    expect(stateOf(inFlight({ ...WITH_SCOOP, fuel: 3 }))).toBe("active");
    expect(stateOf(inFlight({ ...WITH_SCOOP, fuel: 70 }))).toBe("ready");
    expect(stateOf(inFlight({ ...WITH_SCOOP, fuel: 3 }, AT_THE_SUN, 0))).toBe(
      "ready",
    );
    const outside = add(
      layout.sun.position,
      vec(1.2 * layout.sun.radius, 0, 0),
    );
    expect(stateOf(inFlight({ ...WITH_SCOOP, fuel: 3 }, outside))).toBe(
      "ready",
    );
  });

  it("is active while a pod is towed to the ship, and for no other hauler", () => {
    const towing = inFlight(WITH_SCOOP, layout.station.position, 0);
    towedPod(worldOf(towing), PLAYER_ID);
    expect(stateOf(towing)).toBe("active");

    const other = inFlight(WITH_SCOOP, layout.station.position, 0);
    towedPod(worldOf(other), PLAYER_ID + 1);
    expect(stateOf(other)).toBe("ready");
  });

  it("stops being active the frame after the tow ends", () => {
    const session = inFlight(WITH_SCOOP, layout.station.position, 0);
    const pod = towedPod(worldOf(session), PLAYER_ID);
    expect(stateOf(session)).toBe("active");
    pod.nav.behaviour = "IDLE";
    session.h.driver.renderFrame(0);
    expect(session.models[1]?.scoop.status).toBe("ready");
  });

  it("counts the pods of the hold: full at the capacity, and the pulse wins over it", () => {
    const pods = (count: number) =>
      Array.from({ length: count }, () => ({ commodity: "food", amount: 1 }));
    const some = inFlight(WITH_SCOOP, layout.station.position, 0);
    if (some.h.ctx.core.combat === undefined)
      throw new Error("no combat state");
    some.h.ctx.core.combat.hold = pods(19);
    expect(stateOf(some)).toBe("ready");

    const full = inFlight(WITH_SCOOP, layout.station.position, 0);
    if (full.h.ctx.core.combat === undefined)
      throw new Error("no combat state");
    full.h.ctx.core.combat.hold = pods(20);
    expect(stateOf(full)).toBe("full");

    const skimming = inFlight({ ...WITH_SCOOP, fuel: 3 });
    if (skimming.h.ctx.core.combat === undefined) {
      throw new Error("no combat state");
    }
    skimming.h.ctx.core.combat.hold = pods(20);
    expect(stateOf(skimming)).toBe("active");
  });

  it("counts the docked manifest in the launch pre-roll, when the cargo is not yet pods", () => {
    const pre = (food: number) => {
      const h = harness();
      const models: HudModel[] = [];
      h.ctx.core.layout = layout;
      h.ctx.core.config = config;
      h.ctx.core.dockGeometry = laveDockGeometry();
      h.ctx.core.scene = flyableScene(h.nebula);
      h.ctx.runtime.hud = {
        draw: (model: HudModel) => models.push(model),
      } as unknown as Hud;
      h.ctx.core.profile = { ...WITH_SCOOP, cargo: { food } };
      h.ctx.core.combat = createPlayerCombatState();
      h.ctx.core.commodities = commoditiesFixture();
      const state = initFlightState(layout);
      h.ctx.core.state = state;
      h.ctx.core.previousPose = poseOf(state);
      h.ctx.core.currentPose = poseOf(state);
      h.preRoll.preRolling = true;
      h.driver.renderFrame(1);
      return models[0]?.scoop.status;
    };
    expect(pre(19)).toBe("ready");
    expect(pre(20)).toBe("full");
  });

  it("counts a docked manifest of mixed units as the pods the launch makes (review IN-01)", () => {
    const commodities = commoditiesFixture();
    const units = commodityUnits(commodities);
    const pre = (cargo: PlayerProfile["cargo"]) => {
      const h = harness();
      const models: HudModel[] = [];
      h.ctx.core.layout = layout;
      h.ctx.core.config = config;
      h.ctx.core.dockGeometry = laveDockGeometry();
      h.ctx.core.scene = flyableScene(h.nebula);
      h.ctx.runtime.hud = {
        draw: (model: HudModel) => models.push(model),
      } as unknown as Hud;
      h.ctx.core.profile = { ...WITH_SCOOP, cargo };
      h.ctx.core.combat = createPlayerCombatState();
      // As the session loads them: the catalogue and its unit map together.
      h.ctx.core.commodities = commodities;
      h.ctx.core.commodityUnits = units;
      const state = initFlightState(layout);
      h.ctx.core.state = state;
      h.ctx.core.previousPose = poseOf(state);
      h.ctx.core.currentPose = poseOf(state);
      h.preRoll.preRolling = true;
      h.driver.renderFrame(1);
      return models[0]?.scoop.status;
    };
    // 17 t of food are 17 pods and 1,500 kg of gold are 2 (Oolite keeps 499 kg
    // in the safe and packs the rest in pods of 1,000 kg); 499,999 g of gems
    // stay in the safe, and 500,000 g make the twentieth pod of 20.
    const below = { food: 17, gold: 1_500, gem_stones: 499_999 };
    const full = { food: 17, gold: 1_500, gem_stones: 500_000 };
    expect(holdPods(below, commodities)).toHaveLength(19);
    expect(holdPodsUsed(below, units)).toBe(19);
    expect(holdPods(full, commodities)).toHaveLength(20);
    expect(holdPodsUsed(full, units)).toBe(20);
    expect(pre(below)).toBe("ready");
    expect(pre(full)).toBe("full");
  });

  it("publishes the same pulse time on a paused clock: the flight time, not the wall clock", () => {
    const session = inFlight(WITH_SCOOP, AT_THE_SUN);
    session.h.ctx.core.profile = { ...WITH_SCOOP, fuel: 3 };
    (session.h.ctx.core.state as FlightState).flightTime = 41.25;
    session.h.driver.renderFrame(0);
    session.h.driver.renderFrame(0);
    expect(session.models.map((model) => model.scoop.time)).toEqual([
      41.25, 41.25,
    ]);
  });
});

describe("renderFrame fuel scoop text (Phase 30, D-02, plan 30-05)", () => {
  const TEXT = "Fuel scoop active.";
  const FRAME = 1 / 60;
  const AT_THE_SUN = add(
    layout.sun.position,
    vec(1.12 * layout.sun.radius, 0, 0),
  );

  /** A ship with working scoops and a half empty tank, in flight at the sun. */
  function skimmer() {
    const h = harness();
    const models: HudModel[] = [];
    h.ctx.core.layout = layout;
    h.ctx.core.config = config;
    h.ctx.core.scene = flyableScene(h.nebula);
    h.ctx.runtime.hud = {
      draw: (model: HudModel) => models.push(model),
    } as unknown as Hud;
    h.ctx.core.profile = {
      ...newProfile(),
      equipment: ["EQ_FUEL_SCOOPS"],
      fuel: 30,
    };
    h.ctx.core.combat = createPlayerCombatState();
    const state: FlightState = {
      ...initFlightState(layout),
      mode: "inFlight",
      position: AT_THE_SUN,
      speed: 350,
    };
    h.ctx.core.state = state;
    return { h, models, state };
  }

  /** The text row of the last drawn model, or undefined. */
  function textRow(models: readonly HudModel[]) {
    return models.at(-1)?.messageRows.find((row) => row.text === TEXT);
  }

  it("keeps the text at full strength for as long as fuel flows, and starts and stops with the indicator", () => {
    const { h, models, state } = skimmer();
    const frames = 5 * 60;
    for (let index = 0; index < frames; index += 1) {
      state.flightTime = 10 + index * FRAME;
      h.driver.renderFrame(0);
      expect(models.at(-1)?.scoop.status, `frame ${String(index)}`).toBe(
        "active",
      );
      expect(textRow(models)?.alpha, `frame ${String(index)}`).toBe(1);
    }

    // The ship stops skimming: the indicator leaves its active state on this
    // frame and the text begins its one second of fading on the same frame.
    state.speed = 0;
    state.flightTime = 10 + frames * FRAME;
    h.driver.renderFrame(0);
    expect(models.at(-1)?.scoop.status).toBe("ready");
    const fading = textRow(models)?.alpha ?? 0;
    expect(fading).toBeGreaterThan(0.9);
    expect(fading).toBeLessThan(1);

    state.flightTime = 10 + frames * FRAME + 0.5;
    h.driver.renderFrame(0);
    expect(textRow(models)?.alpha).toBeCloseTo(0.5 - FRAME, 6);
    state.flightTime = 10 + (frames - 1) * FRAME + 1;
    h.driver.renderFrame(0);
    expect(textRow(models)).toBeUndefined();
  });

  it("shows the text beside a running jump countdown, each in a row of its own", () => {
    const { h, models, state } = skimmer();
    state.hyperspaceTarget = { id: system.id, dist: 0, fuelCost: 1 };
    state.hyperspaceCountdown = HYPERSPACE_COUNTDOWN_STEPS;
    const countdown = `Witchspace to ${system.name} in 15 s.`;
    // The count stands for its own second; the text is on every frame of it.
    for (let index = 0; index < 59; index += 1) {
      state.flightTime = 10 + index * FRAME;
      h.driver.renderFrame(0);
      const rows = models.at(-1)?.messageRows ?? [];
      expect(rows.at(-1)?.text, `frame ${String(index)}`).toBe(countdown);
      expect(rows.at(-2), `frame ${String(index)}`).toEqual({
        text: TEXT,
        alpha: 1,
      });
    }
  });

  it("shows no text for a ship that does not skim: no scoop, a full tank or no speed", () => {
    for (const change of [
      (s: ReturnType<typeof skimmer>) => {
        s.h.ctx.core.profile = { ...s.h.ctx.core.profile, equipment: [] };
      },
      (s: ReturnType<typeof skimmer>) => {
        s.h.ctx.core.profile = { ...s.h.ctx.core.profile, fuel: 70 };
      },
      (s: ReturnType<typeof skimmer>) => {
        s.state.speed = 0;
      },
    ]) {
      const session = skimmer();
      change(session);
      session.h.driver.renderFrame(0);
      expect(textRow(session.models)).toBeUndefined();
    }
  });
});

/**
 * The session's own sim driver over a render harness's context and message
 * queue, so a frame runs as the frame loop runs it: the fixed steps its delta
 * owes, then the render. Nothing is pressed.
 */
function simDriverFor(h: Harness): SimDriver {
  const idle = { pitch: 0, roll: 0, speed: 0, precision: false };
  h.ctx.runtime.input = {
    drainCommands: () => [],
    frame: () => idle,
  } as unknown as KeyboardInputSource;
  h.ctx.runtime.loop = createGameLoop();
  const none = () => undefined;
  return createSimDriver(h.ctx, {
    pending: [],
    player: new PlayerController(),
    scripted: new ScriptedLaunchController(),
    launchSequence: createLaunchSequence(() => 0),
    router: createEventRouter(h.ctx, {
      stationFlow: none,
      damageFlow: none,
      hudMessages: none,
      dockFeedback: none,
      hyperspaceFlow: none,
    }),
    messages: h.messages,
    equipmentSet: () => new Set<string>(),
    targetSystem: () => undefined,
    autosave: none,
    onPreRollStart: none,
    onLaunchWarning: none,
    markHookMutation: none,
  });
}

describe("renderFrame cabin overheating warning (Phase 30, D-01, plan 30-06)", () => {
  const TEXT = "Cabin overheating";
  const SKIM = "Fuel scoop active.";
  const FRAME = 1 / 60;
  const IDLE = { pitch: 0, roll: 0, speed: 0, precision: false };
  const AT_THE_SUN = add(
    layout.sun.position,
    vec(1.12 * layout.sun.radius, 0, 0),
  );
  /** Far from the sun and the planet: no heat but what the cabin brings. */
  const IN_DEEP_SPACE = add(layout.sun.position, vec(1e9, 0, 0));

  /**
   * A ship with working scoops and a half empty tank in flight, with a cabin,
   * and the session's sim driver beside the render driver.
   */
  function pilot(cabinTemp: number, position = AT_THE_SUN) {
    const h = harness();
    const models: HudModel[] = [];
    h.ctx.core.layout = layout;
    h.ctx.core.config = config;
    h.ctx.core.scene = flyableScene(h.nebula);
    h.ctx.runtime.hud = {
      draw: (model: HudModel) => models.push(model),
    } as unknown as Hud;
    h.ctx.core.profile = {
      ...newProfile(),
      equipment: ["EQ_FUEL_SCOOPS"],
      fuel: 30,
    };
    const combat = createPlayerCombatState();
    combat.cabinTemp = cabinTemp;
    h.ctx.core.combat = combat;
    const state: FlightState = {
      ...initFlightState(layout),
      mode: "inFlight",
      position,
      speed: 350,
    };
    h.ctx.core.state = state;
    const sim = simDriverFor(h);
    /** One fixed step of the session, then one drawn frame. */
    const frame = () => {
      sim.stepOnce([], IDLE);
      h.driver.renderFrame(0);
    };
    return { h, models, state, combat, sim, frame };
  }

  /** The texts of the last drawn model's rows, with their strength. */
  function rowsOf(models: readonly HudModel[]) {
    return models.at(-1)?.messageRows ?? [];
  }

  function warningRow(models: readonly HudModel[]) {
    return rowsOf(models).find((row) => row.text === TEXT);
  }

  it("shows the line for four seconds at half of the gauge, and no second one", () => {
    const { models, state, frame } = pilot(130);
    let shownAt = Number.NaN;
    let goneAt = Number.NaN;
    for (let index = 0; index < 12 * 60; index += 1) {
      const time = 10 + index * FRAME;
      state.flightTime = time;
      frame();
      const row = warningRow(models);
      if (row !== undefined && Number.isNaN(shownAt)) shownAt = time;
      if (row === undefined && !Number.isNaN(shownAt) && Number.isNaN(goneAt)) {
        goneAt = time;
      }
      if (!Number.isNaN(goneAt)) {
        expect(row, `frame ${String(index)}`).toBeUndefined();
      }
    }

    expect(shownAt).toBe(10);
    expect(goneAt - shownAt).toBeGreaterThan(3.9);
    expect(goneAt - shownAt).toBeLessThan(4.1);
  });

  it("shows nothing below half of the gauge, though the sun heats the cabin", () => {
    // The sun adds about 0.013 degrees a step here: 60 steps end near 127.76.
    const { models, state, combat, frame } = pilot(127);
    for (let index = 0; index < 60; index += 1) {
      state.flightTime = 10 + index * FRAME;
      frame();
    }

    expect(combat.cabinTemp).toBeGreaterThan(127.5);
    expect(combat.cabinTemp).toBeLessThan(128);
    expect(warningRow(models)).toBeUndefined();
  });

  it("shows the line beside the skim text and a countdown of 15 s, and all three rows can be read", () => {
    const { h, models, state, sim } = pilot(130);
    // The step raises the line; the frames below draw it without stepping, so
    // the countdown stays where it is set.
    state.flightTime = 10;
    sim.stepOnce([], IDLE);
    state.hyperspaceTarget = { id: system.id, dist: 0, fuelCost: 1 };
    state.hyperspaceCountdown = HYPERSPACE_COUNTDOWN_STEPS;
    const countdown = `Witchspace to ${system.name} in 15 s.`;

    for (let index = 0; index < 59; index += 1) {
      state.flightTime = 10 + index * FRAME;
      h.driver.renderFrame(0);
      const rows = rowsOf(models);
      const texts = rows.map((row) => row.text).filter((text) => text !== "");
      expect(texts, `frame ${String(index)}`).toEqual(
        expect.arrayContaining([TEXT, SKIM, countdown]),
      );
      // The warning and the skim text are at full strength; the countdown's
      // row time is its own one second, which it fades through as always.
      for (const text of [TEXT, SKIM]) {
        expect(
          rows.find((row) => row.text === text)?.alpha,
          `${text} on frame ${String(index)}`,
        ).toBe(1);
      }
      expect(
        rows.find((row) => row.text === countdown)?.alpha,
        `the countdown on frame ${String(index)}`,
      ).toBeGreaterThan(0);
    }
  });

  it("shows no line for a cabin that lasers brought to 200 degrees in empty space", () => {
    const { models, state, frame } = pilot(200, IN_DEEP_SPACE);
    for (let index = 0; index < 60; index += 1) {
      state.flightTime = 10 + index * FRAME;
      frame();
    }

    expect(warningRow(models)).toBeUndefined();
  });

  it("warns of the sun that heats a cabin which lasers had brought to 200 degrees", () => {
    const { models, state, combat, frame } = pilot(200, IN_DEEP_SPACE);
    state.flightTime = 10;
    frame();
    expect(warningRow(models)).toBeUndefined();

    state.position = AT_THE_SUN;
    combat.cabinTemp = 200.1;
    state.flightTime = 10 + FRAME;
    frame();

    expect(warningRow(models)?.alpha).toBe(1);
  });

  it("warns again on the next approach, after the cabin fell below 120 degrees", () => {
    const { models, state, combat, frame } = pilot(130);
    state.flightTime = 10;
    frame();
    expect(warningRow(models)).toBeDefined();

    // The first line has gone; a cabin that is still hot gets no second one.
    state.flightTime = 20;
    frame();
    expect(warningRow(models)).toBeUndefined();

    combat.cabinTemp = 119;
    state.flightTime = 21;
    frame();
    combat.cabinTemp = 130;
    state.flightTime = 22;
    frame();

    expect(warningRow(models)?.alpha).toBe(1);
  });

  it("keeps the heat shield's insulation in the question: a cabin the shield cools gets no line", () => {
    // 3 sun radii out the sun gives about 139 degrees: above the bare ship's
    // threshold of 100 and its cabin of 130, below the shield's threshold of 200.
    const THREE_RADII = add(
      layout.sun.position,
      vec(3 * layout.sun.radius, 0, 0),
    );
    const bare = pilot(130, THREE_RADII);
    bare.state.flightTime = 10;
    bare.frame();
    expect(warningRow(bare.models)).toBeDefined();

    const shielded = pilot(130, THREE_RADII);
    shielded.h.ctx.core.profile = {
      ...shielded.h.ctx.core.profile,
      equipment: ["EQ_FUEL_SCOOPS", "EQ_HEAT_SHIELD"],
    };
    shielded.state.flightTime = 10;
    shielded.frame();
    expect(warningRow(shielded.models)).toBeUndefined();
  });

  it("drops a line that a step asked for when a dock ends the frame", () => {
    const { h, models, state, sim } = pilot(130);
    state.flightTime = 10;
    sim.stepOnce([], IDLE);
    // The ship docks before the frame is drawn: the docked HUD is hidden, and
    // the line must not wait for the next launch either.
    state.mode = "docked";
    h.driver.renderFrame(0);
    state.mode = "inFlight";
    state.position = IN_DEEP_SPACE;
    h.driver.renderFrame(0);

    expect(warningRow(models)).toBeUndefined();
  });

  /**
   * The review's case (WR-01): a Cobra climbs straight up out of Lave's air at
   * 350 m/s from 4,370 m with its cabin at 128.18. The first step, with no air
   * factor yet, cools it to 127.999; the friction then lifts it to 128.001 and
   * 128.003 on steps 2 and 3, and from step 4 on the thinner air lets it cool.
   * Only the states after steps 2 and 3 are at 128 or more and heating: fewer
   * steps than a 30 Hz frame holds.
   */
  function climb() {
    const h = harness();
    const models: HudModel[] = [];
    h.ctx.core.layout = layout;
    h.ctx.core.config = config;
    h.ctx.core.scene = flyableScene(h.nebula);
    h.ctx.runtime.hud = {
      draw: (model: HudModel) => models.push(model),
    } as unknown as Hud;
    const combat = createPlayerCombatState();
    combat.cabinTemp = 128.18;
    h.ctx.core.combat = combat;
    const state: FlightState = {
      ...initFlightState(layout),
      mode: "inFlight",
      // The nose of the identity pose is -z: away from the planet's centre.
      position: add(
        layout.planet.position,
        vec(0, 0, -(layout.planet.radius + 4_370)),
      ),
      orientation: identity(),
      speed: 350,
      flightTime: 10,
    };
    h.ctx.core.state = state;
    h.ctx.core.previousPose = poseOf(state);
    h.ctx.core.currentPose = poseOf(state);
    return { h, models, combat, sim: simDriverFor(h) };
  }

  it("climbs through a peak of the cabin just above 128 degrees that lasts a few steps", () => {
    const { combat, sim } = climb();
    const cabins: number[] = [];
    for (let step = 0; step < 12; step += 1) {
      sim.stepOnce([], IDLE);
      cabins.push(combat.cabinTemp);
    }

    // The precondition of the cadence case below: the cabin reaches 128 by
    // less than a hundredth of a degree and is below it again within 12 steps.
    expect(Math.max(...cabins)).toBeGreaterThanOrEqual(128);
    expect(Math.max(...cabins)).toBeLessThan(128.01);
    expect(cabins.at(-1)).toBeLessThan(128);
  });

  it.each([30, 60, 144])(
    "shows the line exactly once for that peak at %i frames a second",
    (hz) => {
      const { h, models, sim } = climb();
      let appearances = 0;
      let showing = false;
      for (let frame = 0; frame < 6 * hz; frame += 1) {
        h.driver.renderFrame(sim.advanceFrame(1 / hz));
        const shown = warningRow(models) !== undefined;
        if (shown && !showing) appearances += 1;
        showing = shown;
      }

      expect(appearances).toBe(1);
    },
  );
});

describe("renderFrame ALT hint (Phase 30, D-07, D-08, plan 30-06)", () => {
  const ALT_TEXT =
    "ALT: altitude — fly slowly near a planet, or the ship overheats";
  const SEEN_ALREADY: HintId[] = [
    "launch",
    "torus",
    "torusDisengage",
    "speed",
    "pitchRoll",
    "aegis",
  ];

  /**
   * A system with round numbers: a planet of 60 km at the origin and a sun of
   * `sunRadius` at `sunAt`, so that a dial is exact where the test says it is.
   */
  function session(
    position: Vec3,
    sunRadius = 1_000_000,
    sunAt: Vec3 = vec(1e9, 0, 0),
  ) {
    const h = harness();
    const models: HudModel[] = [];
    const shown: string[] = [];
    const custom: SystemLayout = {
      ...layout,
      planet: { position: vec(0, 0, 0), radius: 60_000 },
      sun: { position: sunAt, radius: sunRadius },
    };
    h.ctx.core.layout = custom;
    h.ctx.core.config = config;
    h.ctx.core.scene = flyableScene(h.nebula);
    h.ctx.runtime.hud = {
      draw: (model: HudModel) => models.push(model),
    } as unknown as Hud;
    h.ctx.runtime.hints = createHintController({
      bindings: createBindingMap(),
      seen: SEEN_ALREADY,
    });
    h.ctx.core.profile = newProfile();
    h.ctx.core.combat = createPlayerCombatState();
    const state: FlightState = {
      ...initFlightState(layout),
      mode: "inFlight",
      position,
      speed: 0,
    };
    h.ctx.core.state = state;
    const enqueue = h.messages.enqueue.bind(h.messages);
    h.messages.enqueue = (text: string, seconds: number) => {
      shown.push(text);
      enqueue(text, seconds);
    };
    return { h, models, shown, state };
  }

  it("comes once, on the frame the ship is below 10 km over the planet, with the bar red", () => {
    const { h, models, shown, state } = session(vec(0, 60_000 + 9_000, 0));

    h.driver.renderFrame(0);
    expect(models.at(-1)?.bars.altitude).toBeCloseTo(0.225, 12);
    expect(shown).toEqual([ALT_TEXT]);

    state.flightTime = 1;
    h.driver.renderFrame(0);
    state.flightTime = 2;
    h.driver.renderFrame(0);
    expect(shown).toEqual([ALT_TEXT]);
  });

  it("does not come at exactly 10 km, where the bar is still yellow, and comes just below it", () => {
    const at = session(vec(0, 60_000 + 10_000, 0));
    at.h.driver.renderFrame(0);
    expect(at.models.at(-1)?.bars.altitude).toBe(0.25);
    expect(at.shown).toEqual([]);

    const below = session(vec(0, 60_000 + 9_999, 0));
    below.h.driver.renderFrame(0);
    expect(below.models.at(-1)?.bars.altitude).toBeLessThan(0.25);
    expect(below.shown).toEqual([ALT_TEXT]);
  });

  it("does not come for the sun's surface: 9 km over a small sun far from the planet, the bar is red and no hint is posted", () => {
    const sunAt = vec(0, 0, 5_000_000);
    const { h, models, shown } = session(
      vec(0, 0, 5_000_000 - 20_000 - 9_000),
      20_000,
      sunAt,
    );

    h.driver.renderFrame(0);

    expect(models.at(-1)?.bars.altitude).toBeCloseTo(0.225, 12);
    expect(shown).toEqual([]);
  });

  it("does not come above the 40 km dial", () => {
    const high = session(vec(0, 60_000 + 40_000, 0));
    high.h.driver.renderFrame(0);
    expect(high.shown).toEqual([]);
  });
});

describe("renderFrame escape pod ride (Phase 31, D-04)", () => {
  const R = layout.sun.radius;
  const OUTWARD = normalizeVec(
    sub(layout.planet.position, layout.sun.position),
  );
  /** 10 sun radii from the sun, looking at it: the glare is above 0 there. */
  const EYE = add(layout.sun.position, scale(OUTWARD, 10 * R));
  const TO_SUN = scale(OUTWARD, -1);
  const ORIENTATION = quatFromUnitVectors(vec(0, 0, -1), TO_SUN);
  /** The pod moved 40 m along its forward between the two poses. */
  const STEP = scale(TO_SUN, 40);

  /** A session in `mode` with recording doubles for the HUD, the glare and the explosions. */
  function riding(mode: FlightState["mode"]) {
    const h = harness();
    const draws: HudModel[] = [];
    const messageDraws: (readonly unknown[])[] = [];
    const cameras: unknown[] = [];
    const glare: number[] = [];
    h.ctx.core.layout = layout;
    h.ctx.core.config = config;
    const scene = flyableScene(h.nebula, undefined, (cameraWorld) => {
      cameras.push(cameraWorld);
    });
    Object.assign(scene, {
      sun: { ...scene.sun, setGlare: (alpha: number) => glare.push(alpha) },
    });
    h.ctx.core.scene = scene;
    h.ctx.runtime.hud = {
      draw: (model: HudModel) => draws.push(model),
      drawMessages: (rows: readonly unknown[]) => messageDraws.push(rows),
    } as unknown as Hud;
    const combat = createPlayerCombatState();
    // The eject sets the view fore (`PlayerEntity.m:5813`).
    combat.view = "fore";
    h.ctx.core.combat = combat;
    const state: FlightState = {
      ...initFlightState(layout),
      mode,
      position: EYE,
      orientation: ORIENTATION,
    };
    h.ctx.core.state = state;
    h.ctx.core.previousPose = {
      ...poseOf(state),
      position: sub(EYE, STEP),
    };
    h.ctx.core.currentPose = poseOf(state);
    return { h, scene, draws, messageDraws, cameras, glare };
  }

  it("should draw the message rows alone, never the full HUD, and keep the HUD canvas shown", () => {
    // Arrange
    const { h, draws, messageDraws } = riding("escapePod");
    h.messages.enqueue("Escape sequence active.", 4.5);

    // Act
    h.driver.renderFrame(0.5);

    // Assert
    expect(draws).toHaveLength(0);
    expect(messageDraws).toHaveLength(1);
    const model = h.ctx.core.lastModel;
    expect(model).toBeDefined();
    expect(messageDraws[0]).toBe(model?.messageRows);
    expect(model?.messageRows.at(-1)).toEqual({
      text: "Escape sequence active.",
      alpha: 1,
    });
    expect(h.hudCanvas.hidden).toBe(false);
    expect(h.hudCanvas.attributes.has("data-dead")).toBe(false);
  });

  it("should draw the full HUD once back in flight", () => {
    // Arrange
    const { h, draws, messageDraws } = riding("inFlight");

    // Act
    h.driver.renderFrame(0.5);

    // Assert
    expect(draws).toHaveLength(1);
    expect(messageDraws).toHaveLength(0);
  });

  it("should look forward from the pod's interpolated pose, with the sun glare of that view", () => {
    // Arrange
    const pod = riding("escapePod");
    const flight = riding("inFlight");
    const pose = interpolatePose(
      pod.h.ctx.core.previousPose,
      pod.h.ctx.core.currentPose,
      0.5,
    );
    const expected = computeViewCamera(pose.position, pose.orientation, "fore");

    // Act
    pod.h.driver.renderFrame(0.5);
    flight.h.driver.renderFrame(0.5);

    // Assert
    const camera = pod.cameras[0] as Vec3;
    expect(camera.x).toBeCloseTo(expected.position.x, 6);
    expect(camera.y).toBeCloseTo(expected.position.y, 6);
    expect(camera.z).toBeCloseTo(expected.position.z, 6);
    const drawn = pod.scene.camera.quaternion;
    expect(drawn.x).toBeCloseTo(expected.quaternion.x, 12);
    expect(drawn.y).toBeCloseTo(expected.quaternion.y, 12);
    expect(drawn.z).toBeCloseTo(expected.quaternion.z, 12);
    expect(drawn.w).toBeCloseTo(expected.quaternion.w, 12);
    // The glare is the view's, as in flight (a view with no camera draws 0).
    expect(pod.glare[0]).toBeGreaterThan(0);
    expect(pod.glare).toEqual(flight.glare);
  });
});

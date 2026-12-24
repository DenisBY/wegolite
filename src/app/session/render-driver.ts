// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The render driver (Phase 8, D-12 step 3, ARCHITECTURE.md section 4.2).
 *
 * Everything that brings the scene graph, the HUD and the probe up to date for
 * one loop frame, and the redraw gate's decision about whether that frame has
 * to reach the GPU. The bodies are the ones `createGameSession` carried before
 * the split. The driver is read-only on simulation state: it never advances the
 * flight state, it only draws it.
 *
 * Per frame it also feeds the NPC ships (WORLD-15): the contact keys go to the
 * per-session model loader, the instanced NPC layer of the scene draws the
 * loaded models, and the loader is opened, once, right after the first
 * in-flight frame has been drawn, so no NPC model or texture is requested
 * before that frame (DATA-13, owner decision 2026-11-14, option A).
 *
 * Every live field is read through `ctx` inside the function that needs it and
 * is never copied to a factory-level variable (G-8): a Load replaces the flight
 * state, a jump or a quality change replaces the scene, and the nebula textures
 * arrive after the scene is built, so a held copy would make the redraw gate
 * compare against a dead object and skip a frame that has to be drawn.
 */

import * as THREE from "three";
import type { System } from "../../content/types.js";
import type { FlightState } from "../../sim/flight/state.js";
import { nearestSurfaceDistance, torusFactor } from "../../sim/flight/torus.js";
import { countdownSecondsRemaining } from "../../sim/hyperspace/countdown.js";
import {
  hostilesNearPlayer,
  planetAltitudeDial,
} from "../../sim/combat/alert.js";
import { isSkimming } from "../../sim/combat/heat.js";
import { towedToPlayer } from "../../sim/combat/scoop.js";
import { identTargetSnapshot } from "../../sim/combat/ident.js";
import { add, dot, length, rotate, scale, sub, vec } from "../../sim/math.js";
import type { Vec3 } from "../../sim/math.js";
import { playerCollisionRadius } from "../../sim/npc/stats.js";
import { holdPodsUsed } from "../../sim/economy/cargo.js";
import { FUEL_CAPACITY } from "../../sim/player/outfitting.js";
import type { DockBox } from "../../sim/dock/geometry.js";
import { aegisStatus } from "../../sim/world/aegis.js";
import { capsuleNearPlayer } from "../../sim/world/capsule.js";
import {
  cargoContacts,
  debrisContacts,
  npcContacts,
} from "../../sim/world/contacts.js";
import type { DebrisContact } from "../../sim/world/contacts.js";
import type { SystemLayout } from "../../sim/world/layout.js";
import { createShipField } from "../../sim/world/ship-field.js";
import {
  buoyPosition,
  isBuoyDestroyed,
  isBuoySubentityAttached,
} from "../../sim/world/statics.js";
import type { BuoyKey } from "../../sim/world/statics.js";
import type { World } from "../../sim/world/world.js";
import {
  computeSlotLaunchCamera,
  computeViewCamera,
  LAUNCH_PRE_ROLL_DURATION,
  launchViewElapsed,
  launchViewStationAngle,
  preRollPose,
  preRollViewTime,
} from "../../render/launch-camera.js";
import type { CameraPose } from "../../render/launch-camera.js";
import { drawFrame } from "../../render/frame-counters.js";
import { starGlareAlpha } from "../../render/bodies/star-glare.js";
import {
  PLAYER_SUN_GLARE_FILTER,
  sunGlareAlpha,
} from "../../render/bodies/sun-glare.js";
import {
  dustColourFor,
  dustSunlitColourFor,
} from "../../render/bodies/dust.js";
import { sceneLightingFor } from "../../render/lighting.js";
import type { Rgb } from "../../render/lighting.js";
import {
  MAX_SHADOW_OCCLUDERS,
  MINIMUM_SHADOWING_ENTITY_RADIUS,
  playerSunlit,
  shadowAtPointOcclusion,
} from "../../render/shadow.js";
import type {
  BoxSize,
  OcclusionBody,
  ShadowOccluder,
} from "../../render/shadow.js";
import { MESSAGE_DURATION_SECONDS } from "../../render/hud/messages.js";
import type { MessageQueue } from "../../render/hud/messages.js";
import {
  applyBuoyState,
  applyFrame,
  applyStationRoll,
  interpolatePose,
} from "../../render/sync.js";
import type { BuoyViewState, BuoyViewStates } from "../../render/sync.js";
import {
  HUD_DESIGN_HEIGHT,
  HUD_DESIGN_WIDTH,
  HUD_MESSAGE_ROWS,
} from "../../render/hud/draw.js";
import { projectIdentFrame } from "../../render/hud/projection.js";
import type { IdentFrame } from "../../render/hud/projection.js";
import { buildHudModel, preRollHudState } from "../hud-model.js";
import type { HudScoopFacts } from "../hud-model.js";
import { hintGauges } from "../hints.js";
import type { HintContext } from "../hints.js";
import type { LaunchSequence } from "../launch-sequence.js";
import type { NpcModelLoader } from "../npc-models.js";
import type { WegoliteProbe } from "../probe.js";
import type { RedrawGate } from "../redraw-gate.js";
import type { SessionState } from "./context.js";
import { scoopFittingFor } from "./step-options.js";
import type { TrafficContent } from "./traffic.js";

/**
 * D-01: the seconds the picture takes to fade to black and white after the
 * death. Oolite's `gameover-seconds-to-bw-fadeout` default of 5.0
 * (`gameOverFadeToBW`, `PlayerEntity.m:3566-3568` at the pin).
 */
export const GAME_OVER_FADE_SECONDS = 5;

/**
 * D-01: how far behind the dead ship the camera sits, along the ship's own
 * forward axis: `getDestroyedBy:` moves the player 100 m forward
 * (`moveForward:100.0`, `PlayerEntity.m:6187-6221` at the pin) and looks aft
 * (`VIEW_AFT`), so the view sees the ship it left behind. The coast
 * (`DEAD_COAST_SPEED_MPS`) starts from this setback.
 */
export const DEAD_CAMERA_SETBACK_M = 100;

/**
 * G-20-1 (owner decision 2026-11-24, D-01e): the speed at which the dead camera
 * coasts on, along the ship's forward axis. Oolite's `getDestroyedBy:` sets
 * `flightSpeed = 160.0f` (`PlayerEntity.m:6211` at the pin) with the velocity
 * and the turn rates zeroed (`:6212-6215`); the dead player is not docked, so
 * `performInFlightUpdates:` (`:2419-2425`) keeps moving it by
 * `moveForward:delta_t * flightSpeed` (`:3413-3414`) along its forward axis,
 * while `VIEW_AFT` looks back along the opposite one: the camera travels
 * straight away from the death point it looks at. Wegolite reproduces this
 * render-only on the presentation clock (`gameOverSeconds`), never in the sim.
 */
export const DEAD_COAST_SPEED_MPS = 160;

/** What the driver calls outside the session context. */
export interface RenderDriverDeps {
  readonly renderer: THREE.WebGLRenderer;
  readonly hudCanvas: HTMLCanvasElement;
  readonly probe: WegoliteProbe;
  readonly redrawGate: RedrawGate;
  readonly messages: MessageQueue;
  readonly galaxyById: ReadonlyMap<string, System>;
  /** The probe publisher's per-frame publication. */
  readonly updateProbe: () => void;
  /** Redraw the station shell (a hint shown while docked). */
  readonly renderStation: () => void;
  /** The committed hyperspace target, resolved at call time. */
  readonly targetSystem: () => System | undefined;
  /**
   * The per-session NPC model loader. The driver feeds it the frame's contact
   * keys every frame and opens it, once, after drawing the first in-flight
   * frame (DATA-13); it is the only place that does. It also starts the
   * one-shot background prefetch while docked with traffic content (plan 21-11,
   * D-07).
   */
  readonly npcModels: NpcModelLoader;
  /**
   * The launch pre-roll timer (quick 261118-os8): while it runs the docked
   * session is drawn from inside the dock slot.
   */
  readonly launchSequence: Pick<
    LaunchSequence,
    "preRolling" | "preRollElapsed"
  >;
}

/**
 * The buoys as the live world has them this frame (plan 18-08, D-05, PD-01,
 * PD-02): where each is (`buoyPosition`), whether it is destroyed and whether
 * its subentity is attached. With no world both are alive, whole and at their
 * layout positions. Read by layout key; no entity id leaves the sim.
 */
export function buoyViewStates(
  world: World | undefined,
  layout: SystemLayout,
): BuoyViewStates {
  const one = (key: BuoyKey): BuoyViewState => ({
    position: buoyPosition(world, layout, key),
    destroyed: world !== undefined && isBuoyDestroyed(world, key),
    subentityAttached:
      world === undefined || isBuoySubentityAttached(world, key),
  });
  return { witchpoint: one("witchpoint"), navBuoy: one("navBuoy") };
}

/**
 * The main station's box for the shadow tests: the dock geometry's
 * station-local contact proxy as sizes (`2 halfX`, `2 halfY`,
 * `zMax - zMin`), `undefined` while there is no dock geometry. It is the
 * contact proxy of the system's station kind, not Oolite's
 * `totalBoundingBox` with subentities (FIDELITY E-240, E-245).
 */
export function dockContactBoxSize(
  contact: DockBox | undefined,
): BoxSize | undefined {
  if (contact === undefined) return undefined;
  return {
    x: 2 * contact.halfX,
    y: 2 * contact.halfY,
    z: contact.zMax - contact.zMin,
  };
}

/** A world body that may shade the camera: a ship or debris contact. */
export interface ShadowBodyCandidate {
  readonly position: Vec3;
  readonly radius: number;
  readonly specKey: string;
}

/** What `dustShadowOccluders` reads. */
export interface DustShadowInput {
  /** The drawn camera's world position. */
  readonly camera: Vec3;
  readonly layout: SystemLayout;
  /** The main station's box: the dock geometry's contact proxy, as sizes. */
  readonly stationBox: BoxSize | undefined;
  /**
   * The world's ship contacts, then its debris contacts, each in ascending
   * id order (`npcContacts`, `debrisContacts`).
   */
  readonly bodies: readonly ShadowBodyCandidate[];
  /** A compiled hull's box size by spec key, `undefined` for none. */
  readonly boxFor: (specKey: string) => BoxSize | undefined;
}

/**
 * The occluders of the dust's sunlit test (FIDELITY E-240), in Oolite's
 * order: the planet (no ship, always listed), then the main station, then
 * every world body of at least `MINIMUM_SHADOWING_ENTITY_RADIUS`. Every one
 * but the planet is a ship (`isShip`), as Oolite's station, NPC ships, buoys
 * and debris are `ShipEntity`s, so the 0.9 radius factor and the nearer-the-
 * sun exception apply to them (`CollisionRegion.m:391-397, 414-418`). Each
 * carries its own `sunlit`, tested against the planet alone with the same
 * primitive: the one-level approximation of Oolite's region-pass state.
 *
 * The station's box is the dock contact proxy, a body's the compiled hull's
 * box by its spec key (a debris piece's pod, plate or wreck key has none).
 * When more than `MAX_SHADOW_OCCLUDERS` bodies qualify, the nearest to the
 * camera are kept, ordered by squared distance and then by list position
 * (ascending id within the ships and within the debris), so list order alone
 * never changes the selection. The buoys are not listed: their compiled hull
 * (59.1 m) is under the 75 m minimum.
 */
export function dustShadowOccluders(
  input: DustShadowInput,
): readonly ShadowOccluder[] {
  const { camera, layout, stationBox, bodies, boxFor } = input;
  const planet: OcclusionBody = {
    position: layout.planet.position,
    radius: layout.planet.radius,
    isShip: false,
  };
  const sunlitAgainstPlanet = (position: Vec3, radius: number): boolean =>
    !shadowAtPointOcclusion(position, radius, planet, layout.sun).shaded;

  const qualifying: { body: ShadowBodyCandidate; distance2: number }[] = [];
  for (const body of bodies) {
    if (!(body.radius >= MINIMUM_SHADOWING_ENTITY_RADIUS)) continue;
    const offset = sub(body.position, camera);
    qualifying.push({ body, distance2: dot(offset, offset) });
  }
  // Array sort is stable, so equal distances keep their list order.
  const kept =
    qualifying.length > MAX_SHADOW_OCCLUDERS
      ? qualifying
          .sort((a, b) => a.distance2 - b.distance2)
          .slice(0, MAX_SHADOW_OCCLUDERS)
      : qualifying;

  return [
    { ...planet, sunlit: true },
    {
      position: layout.station.position,
      radius: layout.station.radius,
      isShip: true,
      boundingBox: stationBox,
      sunlit: sunlitAgainstPlanet(
        layout.station.position,
        layout.station.radius,
      ),
    },
    ...kept.map(({ body }): ShadowOccluder => ({
      position: body.position,
      radius: body.radius,
      isShip: true,
      boundingBox: boxFor(body.specKey),
      sunlit: sunlitAgainstPlanet(body.position, body.radius),
    })),
  ];
}

/**
 * The compiled NPC hulls' box sizes by spec key: `max - min` per axis of each
 * record's `boundingBox`, the box `debrisContentFrom` reads
 * (`src/app/session/traffic.ts`).
 */
export function shipBoxSizes(
  catalogue: TrafficContent["catalogue"],
): ReadonlyMap<string, BoxSize> {
  return new Map(
    catalogue.map((ship): [string, BoxSize] => {
      const { min, max } = ship.boundingBox;
      return [
        ship.key,
        { x: max[0] - min[0], y: max[1] - min[1], z: max[2] - min[2] },
      ];
    }),
  );
}

/** Oolite's `fuel-scoop-active` (`descriptions.plist:545`). */
const FUEL_SCOOP_ACTIVE_TEXT = "Fuel scoop active.";

/** The line of the overheating warning (D-01, FIDELITY E-420). */
const CABIN_OVERHEATING_TEXT = "Cabin overheating";

/**
 * A debris contact drawn `seconds` after the death (D-01c): the position
 * advanced by the contact's velocity, every other field kept.
 */
function driftedContact(
  contact: DebrisContact,
  seconds: number,
): DebrisContact {
  return {
    ...contact,
    position: {
      x: contact.position.x + contact.velocity.x * seconds,
      y: contact.position.y + contact.velocity.y * seconds,
      z: contact.position.z + contact.velocity.z * seconds,
    },
  };
}

export function createRenderDriver(ctx: SessionState, deps: RenderDriverDeps) {
  const {
    renderer,
    hudCanvas,
    probe,
    redrawGate,
    messages,
    galaxyById,
    updateProbe,
    renderStation,
    targetSystem,
    npcModels,
    launchSequence,
  } = deps;

  /**
   * The last fade filter written to the canvas and the game-over overlay;
   * unknown until the driver's first frame, which therefore always writes it
   * (a canvas reused by a new session never keeps a stale filter).
   */
  let lastFilter: string | undefined;
  /** Whether the previous frame was drawn in the dead mode (the dust jump). */
  let deadFrameSeen = false;
  /** Whether the one-shot background model prefetch has run (plan 21-11, D-07). */
  let prefetchStarted = false;
  /** The dust's view-projection and buffer size, reused every frame. */
  const dustViewProjection = new THREE.Matrix4();
  const dustBufferSize = new THREE.Vector2();
  /**
   * The system's two dust colours, computed once per installed system (a
   * jump or a Load replaces `ctx.core.system`) and kept for its frames.
   */
  let dustColours:
    | { readonly system: System; readonly sunlit: Rgb; readonly ambient: Rgb }
    | undefined;
  function dustColoursFor(system: System): { sunlit: Rgb; ambient: Rgb } {
    if (dustColours?.system !== system) {
      dustColours = {
        system,
        sunlit: dustSunlitColourFor(system.sun_color),
        ambient: sceneLightingFor(system.sun_color, system.ambient_level)
          .ambient,
      };
    }
    return dustColours;
  }
  /** The NPC hulls' box sizes by spec key, rebuilt when the catalogue changes. */
  let boxCatalogue: TrafficContent["catalogue"] | undefined;
  let boxes: ReadonlyMap<string, BoxSize> = new Map();
  function shipBoxes(
    catalogue: TrafficContent["catalogue"] | undefined,
  ): ReadonlyMap<string, BoxSize> {
    if (catalogue !== boxCatalogue) {
      boxCatalogue = catalogue;
      boxes = shipBoxSizes(catalogue ?? []);
    }
    return boxes;
  }
  /**
   * What the drawn image depends on besides the simulation: the flight state
   * object (replaced by a Load), the scene (replaced by a jump, a quality
   * change or a test swap) and the nebula textures, which arrive after the
   * scene is built.
   */
  function drawKeys(): readonly unknown[] {
    // Read at this call, never kept: the keys compare the live objects by identity.
    const { state, scene } = ctx.core;
    return [state, scene, scene?.nebulae?.revision() ?? 0];
  }

  /**
   * Whether the loop's next frame has to reach the GPU (see `redraw-gate.ts`).
   * A docked or paused session simulates nothing, so its image cannot change;
   * a docked session in the launch pre-roll moves its camera every step and is
   * drawn (quick 261118-os8). The dead view is drawn every frame, as flight is,
   * because its camera coasts (owner 2026-11-24, G-20-1, D-01e): the image
   * changes on every frame until Space or a click, so no visibility bound
   * applies.
   */
  function shouldDraw(): boolean {
    const { paused } = ctx.runtime;
    const { state } = ctx.core;
    const frozenDocked = state?.mode === "docked" && !launchSequence.preRolling;
    return redrawGate.next(paused || frozenDocked, drawKeys());
  }

  /**
   * Bring the scene graph, the HUD and the probe up to date, and draw them.
   *
   * @param draw False skips the WebGL draw and the HUD canvas draw; only the
   *   frame loop passes it, for a frame `shouldDraw` found unchanged. Every
   *   direct caller draws.
   */
  function renderFrame(alpha: number, draw = true): void {
    const currentState = ctx.core.state;
    const currentLayout = ctx.core.layout;
    const currentConfig = ctx.core.config;
    const currentScene = ctx.core.scene;
    const currentHud = ctx.runtime.hud;
    if (
      currentState === undefined ||
      currentLayout === undefined ||
      currentConfig === undefined ||
      currentScene === undefined ||
      currentHud === undefined
    ) {
      return;
    }

    // WORLD-02: the live projection aspect, published from the one camera that
    // is actually rendered. `start()`, every frame and `swapSystem()` all pass
    // through here, so a rebuilt scene can never leave the field stale.
    probe.aspect = currentScene.camera.aspect;

    // Plan 21-11, D-07: the first docked frame with traffic content starts the
    // background download of every catalogue hull, once, so the models are
    // ready before launch. It is a second entry beside the in-flight latch below
    // (which is unchanged) and the simulation never reads it; with traffic off
    // there is no catalogue and nothing is requested. The two missile hulls
    // (Phase 35, D-14) follow the catalogue's, so that the ships a player meets
    // first load first.
    if (!prefetchStarted && currentState.mode === "docked") {
      const catalogue = ctx.core.npcTraffic?.catalogue;
      if (catalogue !== undefined && catalogue.length > 0) {
        prefetchStarted = true;
        const missileModels = ctx.core.npcTraffic?.missileModels ?? [];
        npcModels.prefetch(
          [...catalogue, ...missileModels].map((record) => record.key),
        );
      }
    }

    // The launch view and the cockpit supply a world pose; while docked the
    // first-person pose is derived from the interpolated ship pose.
    const pose = interpolatePose(
      ctx.core.previousPose,
      ctx.core.currentPose,
      alpha,
    );
    const launching = currentState.mode === "launching";
    // Quick 261118-os8: the presentation pre-roll before the sim launch; the
    // sim stays docked while it runs.
    const preRolling =
      currentState.mode === "docked" && launchSequence.preRolling;
    const launchView = preRolling || launching;
    // D-01: the dead view is Oolite's aft view set back 100 m. The first dead
    // frame forgets the previous camera, so the 100 m move gives the dust a
    // zero delta instead of a jump (the warm Load clears it the same way).
    const dead = currentState.mode === "dead";
    if (dead && !deadFrameSeen) ctx.core.previousCameraWorld = undefined;
    deadFrameSeen = dead;
    // D-10 (quick 261118-l26, 261118-os8): the view time of the drawn frame on
    // one timeline, the pre-roll then the launch time of the interpolated pose.
    // The station is rolled at that same time, so the slot walls hold still
    // against a camera that rolls with the hull.
    const viewTime = preRolling
      ? preRollViewTime(launchSequence.preRollElapsed, alpha)
      : launching
        ? LAUNCH_PRE_ROLL_DURATION +
          launchViewElapsed(currentState.launchElapsed, alpha)
        : 0;
    // The pre-roll pose, computed once: the camera is drawn from it and the
    // pre-roll HUD reads it (quick 261118-spu, PD-1).
    const preRollViewPose = preRolling
      ? preRollPose(currentLayout, ctx.core.dockGeometry, viewTime)
      : null;
    applyStationRoll(
      currentScene,
      launchView
        ? launchViewStationAngle(currentLayout, viewTime)
        : currentState.stationAngle,
    );
    let camera: CameraPose | null = null;
    // The ship position each camera pose is built from: Oolite's `position`,
    // which the glare's distance factor reads (`OOSunEntity.m:566-568`).
    let shipPosition = pose.position;
    if (launchView) {
      // The cockpit view from inside the dock slot (owner decisions
      // 2026-11-18, option 1 and the pre-roll). The slot depth is the
      // station's dock data, read live at this call (G-8); without it the
      // view is the cockpit. The pre-roll draws the launch pose at the mouth
      // rolled to the view time; the launch draws the interpolated sim pose.
      const viewPose = preRollViewPose ?? pose;
      shipPosition = viewPose.position;
      camera = computeSlotLaunchCamera(
        currentLayout,
        ctx.core.dockGeometry?.port.depth,
        currentConfig.launchSpeed,
        viewPose.position,
        viewPose.orientation,
        viewTime,
      );
    } else if (
      currentState.mode === "inFlight" ||
      currentState.mode === "escapePod"
    ) {
      // CBT-04: the camera follows the sim's current view (also the weapon
      // facing); a missing combat state is the fore view. The escape pod's
      // ride uses the same camera from the pod's pose: the eject sets the view
      // fore, so the player watches the abandoned ship drift away ahead
      // (Phase 31, D-04).
      camera = computeViewCamera(
        pose.position,
        pose.orientation,
        ctx.core.combat?.view ?? "fore",
        ctx.core.dockFeedback.shakeOffset(currentState.flightTime),
      );
    } else if (dead) {
      // `getDestroyedBy:` moves the ship 100 m along its local -Z and looks aft,
      // and the ship then coasts on at 160 m/s (G-20-1, D-01e): the camera is
      // the frozen pose plus forward x (setback + speed x presentation time),
      // a local computed in float64 and never written to the sim. The player's
      // own hull stays hidden below.
      const coastDistance =
        DEAD_CAMERA_SETBACK_M +
        DEAD_COAST_SPEED_MPS * ctx.runtime.gameOverSeconds;
      shipPosition = add(
        pose.position,
        scale(rotate(pose.orientation, vec(0, 0, -1)), coastDistance),
      );
      camera = computeViewCamera(
        shipPosition,
        pose.orientation,
        "aft",
        vec(0, 0, 0),
      );
    }
    // D-01: while dead the sim clock is frozen, so the explosions, the shots
    // and the debris run on the effect clock, the flight time plus the seconds
    // since the death; alive, `gameOverSeconds` is 0 and it is the flight time.
    const effectTime = currentState.flightTime + ctx.runtime.gameOverSeconds;
    // The station and buoy flashers keep flashing in the dead view and the
    // launch pre-roll (code review IN-05), as Oolite's do: Oolite updates every
    // entity on every unpaused tick, the world around a dead player and a
    // docked player's station included (`GameController.m:339-348`,
    // `Universe.m:6547`), and each flasher advances its own time on its
    // parent's subentity update (`ShipEntity.m:2466-2470`,
    // `OOFlasherEntity.m:135-139`). Their clock is the effect clock; in the
    // pre-roll, where the flight time stands still, it runs up to the flight
    // time the launch starts from, so the lights do not jump when the
    // simulated launch takes over. The buoys' tumble stays on the flight
    // clock, the pose the laser hit test reads (CBT-17).
    const flasherTime = preRolling
      ? currentState.flightTime - (LAUNCH_PRE_ROLL_DURATION - viewTime)
      : effectTime;
    const cameraWorld = applyFrame(
      currentScene,
      ctx.core.previousPose,
      ctx.core.currentPose,
      alpha,
      currentLayout,
      camera,
      currentState.flightTime,
      flasherTime,
    );
    // Oolite's direct-vision glare (plan 22.3-16, FIDELITY E-245): the alpha
    // the next drawn frame uses, set on every frame, drawn or not, so the
    // redraw gate's settle draws after docking draw none. While docked without
    // the pre-roll there is no cockpit camera and the glare is 0: Oolite shows
    // a GUI screen there and draws no glare (`!displayGUI`, `Universe.m:4661`).
    // The launch view keeps the glare by the formula (owner decision
    // 2026-11-30: the station launches the ship toward the planet). No other
    // GUI gate is needed: behind the opaque galactic chart the frame loop
    // returns before this function and paints nothing (`frame-loop.ts`), so
    // the next drawn frame after it closes recomputes the glare; the save
    // screen opens only docked; the pause overlay is not gated, because the
    // frame under it is not redrawn while paused (`shouldDraw`).
    // The station occluder's box: the dock geometry's station-local contact
    // proxy, as sizes (Oolite's inside-box case, `CollisionRegion.m:412-448`).
    const stationBox = dockContactBoxSize(ctx.core.dockGeometry?.contact);
    const glare =
      camera === null
        ? 0
        : sunGlareAlpha({
            viewpoint: cameraWorld,
            viewForward: rotate(camera.quaternion, vec(0, 0, -1)),
            shipPosition,
            layout: currentLayout,
            filter: PLAYER_SUN_GLARE_FILTER,
            stationBox,
          });
    currentScene.sun.setGlare(glare);
    // Oolite's star glare (FIDELITY's "Star glare" row), set on every frame,
    // drawn or not, as the glare above: from the camera's distance, never the
    // ship's; 0 while docked, as behind Oolite's GUI screen; the pause keeps
    // the frame drawn before it.
    const starGlare =
      camera === null
        ? 0
        : starGlareAlpha({
            cameraDistance: length(
              sub(cameraWorld, currentLayout.sun.position),
            ),
            sunRadius: currentLayout.sun.radius,
            coronaFlare: currentScene.sun.coronaFlare,
          });
    currentScene.sun.setStarGlare(starGlare);
    // Plan 18-08: the buoys as the live world has them, read at this frame and
    // not kept (G-8). The one value feeds the scene and the scanner, so a
    // destroyed buoy leaves both on the same frame and a moved one is drawn,
    // plotted and pointed at in one place.
    const buoys = buoyViewStates(ctx.core.worldLifecycle?.world, currentLayout);
    applyBuoyState(currentScene, buoys, cameraWorld);
    // WORLD-15: id-free ship contacts from the live world, read at this frame
    // and not kept (G-8); no world (docked, traffic off) is empty. The one
    // array feeds the dust's shadow test, the model requests, the instanced
    // NPC layer and the scanner. WORLD-17: the pods, plates and wrecks, as
    // id-free debris contacts, likewise (the shadow test, the debris layer and,
    // for the pods and plates, the scanner).
    const world = ctx.core.worldLifecycle?.world;
    const contacts = npcContacts(world);
    const debris = debrisContacts(world);
    // D-04: dust is camera-local. The world delta comes from the one transform
    // path; the field wraps inside its box, so it never drifts to the origin.
    const currentDust = currentScene.dust;
    // Oolite's dust colour (FIDELITY E-240, `DustEntity.m:304-307`): the
    // system's pale sun colour while the player is sunlit, the ambient colour
    // in shadow, set before this frame's update so the first in-flight frame
    // already draws it. The sunlit test runs only while the dust is live in a
    // cockpit or launch view: docked without the pre-roll there is no camera,
    // and while dead or paused the field keeps its last colour (the next live
    // frame recomputes it); behind the galactic chart the loop does not call
    // this function.
    // The player's sphere is the capsule's in the pod: Oolite's shadow test
    // reads `collision_radius` (`CollisionRegion.m:383`), which `setMesh:`
    // sets at the eject.
    if (camera !== null && !dead && !ctx.runtime.paused) {
      const colours = dustColoursFor(ctx.core.system);
      const sunlit = playerSunlit(
        {
          position: cameraWorld,
          radius: playerCollisionRadius(currentState.mode),
        },
        currentLayout.sun,
        dustShadowOccluders({
          camera: cameraWorld,
          layout: currentLayout,
          stationBox,
          bodies: [...contacts, ...debris],
          boxFor: (specKey) =>
            shipBoxes(ctx.core.npcTraffic?.catalogue).get(specKey),
        }),
      );
      currentDust.setColour(
        dustColourFor(sunlit, colours.sunlit, colours.ambient),
      );
    }
    const cameraDelta =
      ctx.core.previousCameraWorld === undefined
        ? vec(0, 0, 0)
        : sub(cameraWorld, ctx.core.previousCameraWorld);
    // Oolite's dust form (FIDELITY E-224, `DustEntity.m:270-295`): points
    // unless the ship is above its maximum flight speed (Oolite's
    // `atHyperspeed`, `PlayerEntity.m:2740`, the speed test and never the torus
    // factor), then lines from each mote to the mote minus velocity / the live
    // hyperspeed factor (`DustEntity.m:246-249`). The motion of a line comes
    // from the velocity, never from the camera delta, so a paused frame is
    // still. While dead Wegolite draws points: the flight state's speed is the
    // frozen death-tick speed, and Oolite keeps a stale hyperspeed flag
    // (`PlayerEntity.m:2740` is not rerun while dead) and would draw warp
    // lines, so this is a recorded Wegolite choice; the velocity is the dead
    // camera's coast (forward x the coast speed on a frame where it moved, zero
    // otherwise, G-20-1).
    const cameraMoved =
      cameraDelta.x !== 0 || cameraDelta.y !== 0 || cameraDelta.z !== 0;
    const forward = rotate(currentState.orientation, vec(0, 0, -1));
    const velocity = dead
      ? scale(forward, cameraMoved ? DEAD_COAST_SPEED_MPS : 0)
      : add(
          scale(forward, currentState.speed),
          add(currentState.impulse, currentState.drift),
        );
    // The live factor, recomputed from the distance every frame as Oolite's
    // `hyperspeedFactor` is on every update (`PlayerEntity.m:2954-2973`),
    // engaged or not; the sim's `torus.factor` is not it, because
    // `disengageTorus` sets that to 1 while the speed is still above the
    // maximum. It reads the live buoys of the world this frame draws, through
    // the same field the sim's drive reads (WORLD-30, D-13); the drive reads
    // the world its tick started with, so after a tick that destroys or moves
    // a buoy the drive follows on the next tick and the dust at once, as every
    // field query of the flight step lags the tick that changed the world.
    const hyperspeedFactor = torusFactor(
      nearestSurfaceDistance(
        currentState.position,
        currentLayout,
        world === undefined
          ? undefined
          : createShipField(world, undefined, undefined),
      ),
      currentConfig.scannerRange,
    );
    // `applyFrame` put the camera at the render origin for this frame; the
    // dust group sits at the origin with world axes, so its vertices are
    // projected by this frame's projection x view.
    currentScene.camera.updateMatrixWorld();
    dustViewProjection.multiplyMatrices(
      currentScene.camera.projectionMatrix,
      currentScene.camera.matrixWorldInverse,
    );
    renderer.getDrawingBufferSize(dustBufferSize);
    currentDust.update(cameraDelta, {
      velocity,
      atHyperspeed: !dead && currentState.speed > currentConfig.maxSpeed,
      hyperspeedFactor,
      viewProjection: dustViewProjection,
      drawingBufferWidthPx: dustBufferSize.x,
    });
    ctx.core.previousCameraWorld = cameraWorld;
    // The cockpit view never shows the player's own hull, the launch included.
    currentScene.ship.visible = false;

    // A no-op until the loader is open; the layer draws only loaded keys, so a
    // ship whose model has not arrived still shows on the scanner.
    npcModels.request(contacts.map((contact) => contact.specKey));
    currentScene.npcs.update(contacts, cameraWorld, npcModels.loaded());
    // Plan 25-17: the police Vipers' flashers, for the contacts whose lamps
    // are lit, from the same contacts, camera and models, on the station's
    // flasher clock (they keep flashing in the dead view, as Oolite's do).
    currentScene.npcFlashers.update(
      contacts,
      cameraWorld,
      npcModels.loaded(),
      flasherTime,
    );
    // WORLD-17: the pods, plates and wrecks, as id-free debris contacts read
    // at this frame and not kept. Their models ride the same per-session
    // loader and its first-in-flight-frame latch (DATA-13), so a cold start
    // requests no debris GLB; a key whose model has not arrived is not drawn.
    npcModels.request(debris.map((contact) => contact.specKey));
    // D-01c, D-01d: debris already in flight keeps moving on screen only, with
    // no time limit: each piece is drawn at its last sim position plus its
    // velocity times the seconds since the death (a render-side extrapolation;
    // the sim is frozen and nothing is written back). The pose is computed
    // before the layer's camera subtraction, in float64.
    const drawnDebris = ctx.runtime.gameOver
      ? debris.map((contact) =>
          driftedContact(contact, ctx.runtime.gameOverSeconds),
        )
      : debris;
    currentScene.debris.update(
      drawnDebris,
      cameraWorld,
      npcModels.loaded(),
      ctx.core.npcTraffic?.debrisModels ?? [],
      effectTime,
    );
    // CBT-05: the shots added by `laserFired` this frame or earlier, drawn
    // camera-relative and retired after their 0.09 s of flight time.
    currentScene.shots.update(cameraWorld, effectTime, {
      position: currentState.position,
      orientation: currentState.orientation,
    });
    // WORLD-17: the explosions added by `shipDestroyed`, drawn camera-relative
    // facing the camera and retired by flight time. Presentation only: the
    // layer reads no sim stream and writes nothing back.
    currentScene.explosions.update(
      cameraWorld,
      currentScene.camera.quaternion,
      effectTime,
    );

    // D-01: the fade to black and white covers the scene and, through the
    // overlay, the four lines (Oolite saturates the whole frame). Written only
    // when it changes; a CSS filter costs no draw call.
    const filter = dead
      ? `saturate(${String(
          1 - Math.min(1, ctx.runtime.gameOverSeconds / GAME_OVER_FADE_SECONDS),
        )})`
      : "";
    if (filter !== lastFilter) {
      lastFilter = filter;
      renderer.domElement.style.filter = filter;
      ctx.runtime.gameOverOverlay?.setFilter(filter);
    }

    if (draw) {
      drawFrame(renderer, currentScene.scene, currentScene.camera);
      redrawGate.drawn(drawKeys());
      // The first in-flight frame has now been drawn and this call's
      // `updateProbe` publishes it; model requests start from the next frame
      // (DATA-13, owner decision 2026-11-14, option A; Key Decisions row
      // "Defer NPC model requests until the first in-flight frame").
      if (currentState.mode === "inFlight") npcModels.open();
    }

    // The message rows' clock: the flight time plus the docked wall time
    // (quick task 261117-u3m). Oolite draws the message area on every screen,
    // docked ones included, and counts each row down with the frame delta
    // (Universe.m:4735-4736, 4810-4827; GuiDisplayGen.m:1308-1312,
    // 1327-1336), so the rows are advanced on every frame, docked or not
    // drawn, before the HUD is considered. Oolite does not clear the area at
    // docking (only a docking report or a mission screen does,
    // PlayerEntity.m:11318-11337), so neither does Wegolite.
    const messageClock =
      currentState.flightTime + ctx.runtime.dockedMessageSeconds;
    messages.advance(messageClock);
    // Whether fuel flows now (`isSkimming`, plan 30-04), asked once per frame
    // of the live state. Only a ship in flight skims (D-14), and the question
    // never reads the `fuelScooped` events (D-11), which come seconds apart at
    // low speed.
    const skimming =
      currentState.mode === "inFlight" &&
      isSkimming(currentState.position, currentState.speed, currentLayout.sun, {
        working: scoopFittingFor(ctx.core.profile).working,
        fuel: ctx.core.profile.fuel,
        capacity: FUEL_CAPACITY,
      });
    // D-09 (quick task 261118-cyn): Oolite writes the countdown into the
    // message queue from the player's update, not the draw, on every frame of
    // the countdown with a 1 s row time (`PlayerEntity.m:3443-3450`); the
    // queue writes only a changed count once its 1 s repeat time has passed
    // (`Universe.m:6258-6267`). The text is descriptions.plist
    // `witch-to-x-in-y-seconds`, the seconds Oolite's `round`.
    const countdownTarget = currentState.hyperspaceTarget;
    if (currentState.hyperspaceCountdown > 0 && countdownTarget !== null) {
      const destination =
        galaxyById.get(countdownTarget.id)?.name ?? "(Unknown)";
      const seconds = countdownSecondsRemaining(
        currentState.hyperspaceCountdown,
      );
      messages.displayCountdown(
        `Witchspace to ${destination} in ${String(seconds)} s.`,
        1,
      );
    }
    // D-02 (FIDELITY E-419): "Fuel scoop active." stays on the screen for as
    // long as fuel flows, where Oolite shows it for one second only
    // (`PlayerEntity.m:2653`, `Universe.m:6258-6267`). It asks the same
    // question as the scoop indicator and nothing else (D-11), so the text
    // and the indicator start and stop on the same frame; the text then fades
    // within a second.
    if (skimming) messages.sustain(FUEL_SCOOP_ACTIVE_TEXT, 1);
    // D-01 (FIDELITY E-420): "Cabin overheating" once per approach, when the
    // sun or the air heats the cabin to half of the CT gauge. The sim driver
    // asks once per fixed step (review WR-01) and leaves the answer pending;
    // this frame posts it and clears it. One call is enough: the kept row
    // lives four seconds by itself, and no countdown or skim text writes over
    // it (plan 30-05). Only a ship in flight warns, so a line asked for by a
    // step that a dock followed in the same frame is dropped.
    if (ctx.core.heatWarningPending) {
      ctx.core.heatWarningPending = false;
      if (currentState.mode === "inFlight") {
        messages.sustain(CABIN_OVERHEATING_TEXT, MESSAGE_DURATION_SECONDS);
      }
    }

    // The flight HUD is drawn while launching and in the launch pre-roll, as
    // Oolite draws it while launching (`Universe.m:4718-4732` at 7437f22 skips
    // it only when dead, in the escape sequence or at game start; quick
    // 261118-spu). `buildHudModel` hides the compass blip and holds the roll
    // bar at 0 while launching. A docked session without a pre-roll shows the
    // status panel (D-09), not the HUD. The pre-roll HUD reads the launch start
    // state (`preRollHudState`, PD-1); the live state is never written.
    const hudHidden = (currentState.mode === "docked" && !preRolling) || dead;
    hudCanvas.hidden = hudHidden;
    const hudState =
      preRollViewPose === null
        ? currentState
        : preRollHudState(
            currentState,
            currentLayout,
            currentConfig,
            ctx.core.dockGeometry,
            preRollViewPose,
          );
    // The page overlay's version and system lines are hidden by CSS while the
    // HUD canvas shows (D-02); the mark keeps them hidden for the whole launch
    // view, the pre-roll included (quick 261118-os8).
    hudCanvas.toggleAttribute("data-launching", launchView);
    // The same for the dead view (D-01): the HUD canvas is hidden and the
    // 20-05 CSS rule keeps the page's version and system lines hidden too.
    hudCanvas.toggleAttribute("data-dead", dead);
    if (!hudHidden && draw) {
      // Oolite's message rows (quick task 261117-pij): the bottom
      // HUD_MESSAGE_ROWS of the ten, newest at the bottom.
      const rows = messages.rows(messageClock, HUD_MESSAGE_ROWS);
      const message = messages.current(messageClock);
      const model = buildHudModel(
        hudState,
        currentLayout,
        currentConfig,
        message,
        ctx.core.profile.fuel,
        ctx.core.dockFeedback.flashAlpha(currentState.flightTime),
        targetSystem()?.name ?? "",
        contacts,
        {
          combat: ctx.core.combat,
          identFrame: identFrameFor(currentScene.camera, camera),
          viewAspect: currentScene.camera.aspect,
          messageRows: rows,
          buoys,
          // The pods and plates in scanner range (CBT-11), drawn as Oolite
          // draws `CLASS_CARGO` (`ShipEntity.m:5655-5657`).
          cargo: cargoContacts(
            debris,
            hudState.position,
            currentLayout.scannerRange,
          ),
          // Oolite's hostiles flag (`PlayerEntity.m:2935-2950`), read from
          // the live world at this frame and not kept (G-8).
          hostiles: hostilesNearPlayer(
            ctx.core.worldLifecycle?.world,
            hudState.position,
            currentLayout,
          ),
          scoop: scoopFacts(skimming),
        },
      );
      // D-04: during the escape pod's ride Oolite skips the HUD and still
      // draws the message area (`Universe.m:4718-4736`). The model is still
      // built and kept, so the HUD probe reads fresh rows and contacts.
      if (currentState.mode === "escapePod") {
        currentHud.drawMessages(model.messageRows);
      } else {
        currentHud.draw(model);
      }
      ctx.core.lastModel = model;
    }
    // Hints read the live sim state on purpose, never the pre-roll copy
    // (quick 261118-spu, PD-3).
    showHint(currentState);
    updateProbe();
  }

  /**
   * The scoop indicator's facts for this frame (D-03), read from the live
   * profile, hold and world and kept nowhere. The pods are the ones Oolite
   * counts (`PlayerEntity.m:4440`): the docked manifest's while the launch
   * pre-roll still shows the docked ship (the cargo becomes pods at the launch
   * step), the hold's in flight. A towed pod makes the scoop active as fuel
   * does (`skimming`, asked once for the frame).
   *
   * The manifest's pods are counted with `holdPodsUsed`, which builds no pod:
   * for a validated hold it equals the length of `holdPods`, the pods the
   * launch makes (`cargo.ts`; the property test in `tests/sim/economy/
   * cargo.test.ts`). The loaded commodities still gate it, as before.
   */
  function scoopFacts(skimming: boolean): HudScoopFacts {
    const profile = ctx.core.profile;
    const fitting = scoopFittingFor(profile);
    const manifestPods =
      ctx.core.state?.mode === "docked" && ctx.core.commodities !== undefined
        ? holdPodsUsed(profile.cargo, ctx.core.commodityUnits)
        : 0;
    return {
      working: fitting.working,
      pods: manifestPods + (ctx.core.combat?.hold.length ?? 0),
      capacity: fitting.capacityPods,
      towing: towedToPlayer(ctx.core.worldLifecycle?.world),
      skimming,
    };
  }

  /**
   * D-03: the frame around the ident-locked target, projected through the
   * pose the scene is drawn from this frame (the current view, shake
   * included), or null with no lock, no world, no layout, no in-flight pose or
   * the target out of view. A static target (the station, a buoy) is framed at
   * its live position and layout radius (plan 18-06). The lock's entity id
   * never leaves the sim (`identTargetSnapshot`).
   */
  function identFrameFor(
    live: THREE.PerspectiveCamera,
    pose: CameraPose | null,
  ): IdentFrame | null {
    const combat = ctx.core.combat;
    if (combat === undefined || pose === null) return null;
    const target = identTargetSnapshot(
      combat,
      ctx.core.worldLifecycle?.world,
      ctx.core.layout,
    );
    if (target === undefined) return null;
    return projectIdentFrame(
      pose,
      live.fov,
      live.aspect,
      target,
      HUD_DESIGN_WIDTH,
      HUD_DESIGN_HEIGHT,
    );
  }

  /**
   * D-11: one first-use hint at a time, never a modal or overlay. A hint is a
   * Wegolite message, posted for `MESSAGE_DURATION_SECONDS` on its own row, so
   * it never delays a reply posted after it.
   */
  function showHint(currentState: FlightState): void {
    const currentHints = ctx.runtime.hints;
    if (currentHints === undefined) return;
    const currentLayout = ctx.core.layout;
    const context: HintContext = {
      mode: currentState.mode,
      massLocked: currentState.torus.massLocked,
      torusEngaged: currentState.torus.engaged,
      speedInput: ctx.core.currentFrame.speed,
      pitchRollInput:
        ctx.core.currentFrame.pitch !== 0 || ctx.core.currentFrame.roll !== 0,
      flightTime: currentState.flightTime,
      // D-07: the same rule that draws the aegis "S" (quick task 261118-cyn).
      inDockingRange:
        currentLayout !== undefined &&
        aegisStatus(currentState.position, currentLayout) === "dockingRange",
      // D-13: a live capsule inside the scanner's range, as a boolean.
      capsuleNearby: capsuleNearPlayer(
        ctx.core.worldLifecycle?.world,
        currentState.position,
      ),
      // The bars `buildHudModel` stored for this frame (quick task 261118-ioj).
      // The ALT hint reads the planet's dial of the live state, never the bar
      // (D-08).
      gauges: hintGauges(
        ctx.core.lastModel?.bars,
        currentLayout === undefined
          ? 1
          : planetAltitudeDial(currentState.position, currentLayout),
      ),
    };
    const hint = currentHints.maybeShow(context);
    if (hint === null) return;
    probe.hint = hint;
    if (currentState.mode === "docked") {
      ctx.station.stationMessage = hint;
      renderStation();
    } else messages.enqueue(hint, MESSAGE_DURATION_SECONDS);
  }

  return { renderFrame, shouldDraw, drawKeys, showHint };
}

/** The driver's shape, derived so no interface spells renderFrame's parameters. */
export type RenderDriver = ReturnType<typeof createRenderDriver>;

// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The world step (FOUND-11, FOUND-13, D-04, D-14; ARCHITECTURE section 5.3).
 *
 * `stepWorld` runs after the flight step (see `src/sim/sim.ts`) and never
 * touches the `FlightState`: the player comes in read-only through the
 * `WorldView`. Phases, in order: update (then the ship, buoy and debris drift),
 * think, commit.
 *
 * Every pass over the entities walks ascending ids by index over a length
 * snapshot taken at the start of the pass. An entity spawned during a tick is
 * therefore first updated and first thinks on the next tick, and an entity
 * killed earlier in the tick is skipped (Oolite still updates it,
 * Universe.m:6540; PROJECT.md Key Decisions row (c)). The one exception is
 * the repopulator (`repopulate`, Phase 26): it runs after the world fields are
 * repaired and before any pass takes its snapshot, as Oolite repopulates
 * before its update loop counts the entities (`Universe.m:6427-6433`; FIDELITY
 * E-391), so a ship it adds is updated and thinks in the same tick. Id order,
 * not Oolite's distance order (Universe.m sortedEntities), is a determinism
 * device (row (a)).
 *
 * Every think draws only from the thinking entity's own "ai" stream, so
 * spawning or killing another entity never changes its draws (D-04).
 *
 * Abandoned hulls (AI-10, plan 32-09). A hulk has no AI but is still steered:
 * Oolite's `abandonShip` leaves it `BEHAVIOUR_IDLE` with desired speed 0 and
 * its thrust halved and capped at 5 (`ShipEntity.m:11597-11603`), so it takes
 * its sticks to 0 (`behaviour_idle:`, `:3708-3722`) and slows to a stop at that
 * thrust (`applyThrust:`, `:5808-5843`; `hulkThrust`, `./drift.ts`); having
 * released its escorts (`:11609-11632`) it re-aims nobody. A hull whose
 * `selfDestructTick` the escape-pod response set (police and station
 * defenders, `oolite-priorityai.js:5579-5589`) is destroyed with no killer
 * once the absolute tick has come (`OOJSShip.m:3123-3125`), in the pass after
 * the debris drift where a burnt-out wreck explodes; the tick is absolute, so
 * a save and a load keep the hull's moment, and the sanitizer unsets it on a
 * ship that is no hulk before the pass reads it.
 *
 * Fault containment (FOUND-15, D-04): `invoke` is the only containment point.
 * A throw from an AI module's `think` or `onEvent` is caught there, the entity
 * becomes nullAI (`ai = null`, hash line `ai:none`), one `aiFaulted` event is
 * emitted and the step goes on. `stepSim` never wraps `stepWorld`, and nothing
 * else here has a try/catch, so a defect in the simulation itself still throws.
 */

import { AI_REGISTRY } from "../ai/registry.js";
import { PLAYER_MASS_KG } from "../combat/constants.js";
import {
  loseCapturedPod,
  npcScoopFacts,
  npcTractorHauler,
  outOfTractorRange,
  playerTractorHauler,
  releaseTow,
  scoopUp,
  tractorStep,
} from "../combat/scoop.js";
import type { PlayerCapture, ScoopFacts } from "../combat/scoop.js";
import type {
  AiContext,
  AiEvent,
  AiModule,
  AiThinkOutcome,
} from "../ai/types.js";
import type { AiFaultSite, SimEvent } from "../events.js";
import type { FlightState } from "../flight/state.js";
import { add, rotate, scale, vec } from "../math.js";
import { BEHAVIOUR_ROUTES, steerShip } from "../npc/dispatch.js";
import { refreshEscorts } from "../npc/escort.js";
import { runProximityPass } from "../npc/proximity.js";
import {
  PLAYER_COLLISION_RADIUS_M,
  playerCollisionRadius,
  statsFor,
} from "../npc/stats.js";
import { startPendingTrackingCurves } from "../npc/tracking-curve.js";
import type { AiShipKind, NpcFlightStats, NpcStepFacts } from "../npc/stats.js";
import { createRngState, rngNext } from "../rng.js";
import { flushPlayerComms } from "./comms.js";
import { createShipControl } from "./control-impl.js";
import {
  dockingPortOf,
  exitFactsOf,
  dockingSteerFor,
  flushJumpOuts,
  flyLaunching,
  isLaunching,
  stepDepartures,
} from "./departure.js";
import type { DockingPort, ExitFacts } from "./departure.js";
import { isEscapeCapsule } from "./capsule.js";
import { debrisMassOf, wreckHeatDrain } from "./debris.js";
import type { BlastPush, DebrisContent, DebrisContext } from "./debris.js";
import { liveDoppelgangerId } from "./doppelganger.js";
import { hulkThrust, stepBuoyDrift, stepShipDrift } from "./drift.js";
import { flushPodEjections } from "./eject.js";
import type { Entity } from "./entity.js";
import { MAIN_STATION_ID, NO_ENTITY, PLAYER_ID } from "./ids.js";
import type { EntityId } from "./ids.js";
import { killShip } from "./kill.js";
import type { SystemLayout } from "./layout.js";
import { MAX_AI_EVENTS_PER_TICK, MAX_UINT32 } from "./limits.js";
import { noteLostTarget } from "./lost-target.js";
import { missilePoseOf, requestMissileEnd } from "./missile-ends.js";
import type { MissilePose } from "./missile-ends.js";
import { releaseMissiles } from "./missile-launch.js";
import { stepNpcDumps } from "./npc-dump.js";
import { npcHoldScoop } from "./npc-hold.js";
import { repopulate } from "./population/repopulate.js";
import {
  sanitizeBuoyStates,
  sanitizeEcmBlasts,
  sanitizeEntity,
  sanitizeGroups,
  sanitizePopulator,
  sanitizeStaticHealth,
  sanitizeStation,
} from "./sanitize.js";
import {
  deliverStationEvent,
  stationRandomFor,
  thinkStation,
  worldStationContext,
} from "./station-responder.js";
import type { StationContext } from "./station-responder.js";
import { releasePending, stationLaunchPort } from "./station-launch.js";
import { stepView } from "./view-impl.js";
import type { WorldView } from "./view.js";
import {
  commitWorld,
  countAiDropped,
  postAiEvent,
  requestFire,
} from "./world.js";
import type { World } from "./world.js";

/** A ship's local forward axis: Wegolite's axes are Oolite's with z negated. */
const LOCAL_FORWARD = vec(0, 0, -1);

/** The most passes one AI event drain makes; events posted in a pass arrive in the next. */
export const MAX_AI_EVENT_PASSES = 8;

/**
 * The most events one drain dequeues, counting events skipped at delivery. Every
 * drain also draws from the tick's shared budget (`MAX_AI_EVENTS_PER_TICK`,
 * `World.aiTickBudget`, Phase 23 D-16).
 */
export const MAX_AI_EVENTS_PER_DRAIN = 4096;

/** A registry of AI modules keyed by `AiKey`; injectable for tests. */
export type AiRegistry = Readonly<Record<string, AiModule>>;

/**
 * The module registered under `key`, or undefined. Looked up with
 * `Object.hasOwn`, never by plain indexing: a key such as "constructor"
 * resolves through `Object.prototype` and would throw a TypeError inside the
 * fixed step (T-08-53).
 */
function aiModuleFor(registry: AiRegistry, key: string): AiModule | undefined {
  return Object.hasOwn(registry, key) ? registry[key] : undefined;
}

/**
 * Advance the world one fixed step. `tick` is `player.tick`, which the flight
 * step already advanced this step. Returns the events of this tick.
 *
 * `dt` may be any positive finite value (tests step others), but the
 * tracking-curve clock counts ticks of `1 / TICKS_PER_SECOND` whatever `dt` it
 * is given: a caller that passes another `dt` moves that clock by one tick per
 * step, not by `dt` (Phase 14 review IN-02).
 *
 * `playerPush` is the caller's accumulator of the blasts' push on the player
 * during this step (plan 23-29: a wreck that burns out explodes, FIDELITY
 * E-150); the player is pushed only in flight and only with it, and the
 * caller adds it to the player's drift (`stepSim`), so the world step itself
 * never writes the `FlightState`.
 *
 * `playerCaptures` is the caller's accumulator of the pods the player's scoop
 * took during this step, in capture order (CBT-11, Phase 24 D-01): a captured
 * pod leaves the world here, and the caller puts its contents into the hold
 * (`stepSim`, `stowCaptures`). Without it, or without the player's scoop facts
 * or the debris content, no pod in tow by the player is pulled or captured: it
 * keeps its `TRACTORED` behaviour, so nothing is lost.
 *
 * `stationRandom` is the main station's random source for this tick
 * (`stationRandomFor`, plan 25-13): `stepSim` hands the same one to this step
 * and to `resolveShots`, so the station's draws of one tick continue over its
 * evaluation, events and hits. Without it the step forks the same stream for
 * the world's seed and the tick.
 */
export function stepWorld(
  world: World,
  player: FlightState,
  layout: SystemLayout,
  dt: number,
  registry: AiRegistry = AI_REGISTRY,
  npc?: NpcStepFacts,
  playerPush?: BlastPush,
  playerCaptures?: PlayerCapture[],
  stationRandom?: () => number,
): SimEvent[] {
  if (!Number.isFinite(dt) || dt <= 0) {
    throw new RangeError(
      `Wegolite: stepWorld requires a positive finite dt, received ${String(dt)}.`,
    );
  }
  const tick = player.tick;
  const events: SimEvent[] = [];
  repairWorldFields(world);
  // The repopulation clock (Phase 26, WORLD-19), before the length snapshot as
  // Oolite repopulates before its update loop takes its count
  // (`Universe.m:6427-6433`): ships it adds are updated in this tick.
  if (npc?.repopulation !== undefined) {
    repopulate(world, npc.repopulation, layout, tick, events, npc.flight);
  }
  // The tick's shared AI event budget (D-16): every drain below, the per-think
  // drains and `drainAiEventsNow` after this step draw from it.
  world.aiTickBudget = MAX_AI_EVENTS_PER_TICK;
  // The length snapshot: spawns made during the tick land at indices >= n.
  const n = world.store.live.length;

  // Update. Every live entity that has an AI is flown by the native steering
  // (`steerShip`, plan 14-11), in ascending id order over the length snapshot,
  // with its own flight constants (`statsFor`, Oolite's defaults for a kind with
  // no row). An entity with no AI (an inert ship, or one whose module faulted)
  // is not steered: its speed field is not integrated (Phase 12 D-02), though its
  // drift velocity is (`stepShipDrift` below). Each steered ship draws only from its own "combat" stream,
  // through a local copy written back after the call, so spawning or removing
  // another ship never changes its draws (D-04). Events the steering posts go to
  // the ship's own AI through `postAiEvent` and are delivered at the next drain.
  // There is no try/catch: steering is total (tests/sim/npc/steering.property).
  let view: WorldView | undefined;
  // The player's body radius is the compiled constant, never lazily loaded hull
  // data, so a range to the player (`rangeToPrimaryTarget`) and every steered
  // hash are independent of when an asset loads (T-14-47).
  const getView = (): WorldView =>
    (view ??= stepView(world, player, layout, npc?.playerLaw, npc));
  // The docking stand-in's port facts of this tick (plan 23-17, D-01), at the
  // station angle the flight step has already advanced; undefined without a
  // port or ship boxes, and then nothing docks.
  const port = dockingPortOf(layout, player.stationAngle, npc);
  const exit = exitFactsOf(layout, player, npc);
  // The missiles' poses before their move of this step (Phase 35,
  // `./missile-ends.ts`, step 1 of the order of the tick), for an end that
  // their AI asks for below. No missile, no map.
  let startPoses: Map<EntityId, MissilePose> | undefined;
  const scope = drainScope(
    world,
    registry,
    tick,
    getView,
    events,
    port,
    exit,
    npc,
    stationRandom ?? stationRandomFor(world, tick),
    () => startPoses,
  );
  for (let i = 0; i < n; i += 1) {
    const entity = world.store.live[i];
    if (entity === undefined || entity.dead) continue;
    keepPoliceClean(world, entity);
    if (entity.kind === "missile") {
      const pose = missilePoseOf(entity);
      if (entity.ai === null) {
        // Its module faulted, so nobody would ever end it and it would coast
        // for ever: it ends without a blast.
        requestMissileEnd(world, entity, false, pose);
      } else {
        startPoses ??= new Map();
        startPoses.set(entity.id, pose);
      }
    }
    // A ship with no AI is not steered, except a hulk, which coasts on IDLE
    // at its reduced thrust (`ShipEntity.m:11597-11603`, `steerEntity`).
    if (entity.ai === null && !entity.hulk) continue;
    steerEntity(world, entity, getView(), dt, npc, port);
    // A hulk has released its escorts (`ShipEntity.m:11609-11632`) and leads
    // nobody: a ship that still names it as owner is not re-aimed.
    if (entity.hulk) continue;
    // The escort leader refresh (ShipEntity.m:2427-2436): right after the
    // leader's own update, every steered ship it owns gets its formation
    // destination. It writes other ships, so it lives here and not in
    // `steerShip`; the leader has moved, so a higher-id follower reads the
    // fresh destination in the same tick.
    refreshEscorts(world, entity);
  }
  // Drift (CBT-18, D-02, PD-02): every live ship with a non-zero velocity (a
  // rebound or a blast push) is braked by 5 x its thrust and moved by it
  // (ShipEntity.m:5816-5823, Entity.m:878-881), steered or not, and so is each
  // live buoy with its thrust 100; a body at rest is never written. Then the
  // debris drift (D-01, D16-19): every live cargo or wreckage piece moves by
  // its velocity, and wreckage burns down (D16-11); a wreck that burns out
  // explodes with a blast when the step has debris content (plan 23-29).
  // The player's abandoned ship drifts unbraked from the tick after its spawn
  // (Phase 31); a stale id that names another ship reaches the pass as none.
  // An escape capsule in tow is pulled and moved forward first, once
  // (`stepTowedCapsules`, plan 32-08), and its drift is not braked.
  const tow = towContext(tick, player, npc, playerCaptures, getView);
  stepTowedCapsules(world, dt, tow);
  stepShipDrift(
    world,
    dt,
    npc,
    liveDoppelgangerId(world, player.doppelgangerId),
    tick,
  );
  stepBuoyDrift(world, dt);
  const blast = heatDeathBlastContext(
    tick,
    layout,
    player,
    npc?.debris,
    playerPush,
  );
  stepDebris(world, tick, dt, events, blast, tow);
  // The self-destruct of an abandoned police or defence hull (plan 32-09,
  // D-01), where a burnt-out wreck explodes: Oolite's timer fires between two
  // updates, so the hull has moved this tick and explodes before any think.
  stepSelfDestructs(world, tick, events, selfDestructContext(blast, npc));
  // The queued dumps that are due (plan 24-12). Oolite queues them as delayed
  // calls (OOJSShip.m:2185-2187), which its run loop makes between two updates,
  // so never in the middle of one. Here, after everything moved and before the
  // first drain, a pod first drifts on the next tick, like one a think below
  // throws out, and a pirate in scan hears of it before it thinks.
  stepNpcDumps(world, tick, npc, getView);

  // Think. The view is shared with the update phase and built lazily, only when
  // a steered ship or a module is about to run, so a world with no AI allocates
  // no closures per tick. Queued AI events are delivered first in first out
  // before and after the thinks (Pitfall 7), and the queue is empty when the
  // step returns. After the think of a module that declares `drainAfterThink`
  // (Phase 23 D-16), the events that think posted, from the queue length
  // before it (the watermark) on, are delivered at once, with what their
  // handlers post, in FIFO passes: a higher-id recipient hears them before it
  // thinks in this tick, a lower-id one right after the sender's think. Events
  // queued before the watermark wait for the drain after the thinks. Every
  // drain shares the tick's budget. The main station's evaluation, when its
  // wake is due, comes first (plan 25-13): its record is not an entity, and
  // it has the lowest id of the bodies that think. Oolite delivers the help
  // request of that evaluation inside it (`requestHelpFromGroup`), so the
  // events it posted are drained from its watermark right after it, as for a
  // module that declares `drainAfterThink`: the station hears its own
  // request, and a ship of its group that thinks in this tick has heard it.
  drainAiEvents(scope);
  const stationWake = world.station.wakeAt;
  if (stationWake !== undefined && stationWake > 0 && tick >= stationWake) {
    const watermark = world.aiQueue.length;
    runStation(scope, "think", (ctx) => {
      thinkStation(world.station, ctx);
    });
    drainAiEvents(scope, watermark);
  }
  for (let i = 0; i < n; i += 1) {
    const entity = world.store.live[i];
    if (entity === undefined || entity.dead || entity.ai === null) continue;
    const ai = entity.ai;
    const wakeDue = ai.wakeTick > 0 && tick >= ai.wakeTick;
    const thinkDue = tick >= ai.nextThinkTick;
    if (!wakeDue && !thinkDue) continue;
    if (wakeDue) ai.wakeTick = 0;
    thinkNow(scope, entity);
  }
  drainAiEvents(scope);
  // The departures (plans 23-17 and 23-18, D-01, D-04), after the final drain
  // and before the proximity pass. A launch end runs the ship's
  // initialisation think through the think path above (`invoke` and the
  // per-think drain), then sends `shipLaunchedFromStation` and delivers it at
  // once. A ship holding docking instructions that this tick's update carried
  // 90 % into the slot leaves through `retireShip`; the commit below emits its
  // `entityRemoved`.
  stepDepartures(world, exit, port, {
    tick,
    think: (entity) => {
      thinkNow(scope, entity);
    },
    drain: (from) => {
      drainAiEvents(scope, from);
    },
    roleInCategory: (role, category) =>
      getView().roleInCategory(role, category),
  });
  // The dock's release of one queued station launch (plan 25-14,
  // `DockEntity.m:1130-1145`), after the departures and before the tracking
  // curves start, so a ship launched now with a target starts its curve in
  // this tick, as one that took a target in a think does.
  releasePending(world, port, player, npc?.launch, tick, npc?.repopulation);
  // The missile launches asked for since the last step (Phase 35, AI-06), at
  // the same point for the same reasons: a new missile neither moved nor
  // thought in this step, and its tracking curve starts below. Launcher and
  // target hear of the launch at once, as in Oolite (`ShipEntity.m:10678-10680`):
  // the events are delivered from the watermark on. A launch that a handler asks
  // for here is dropped: like fire, a launch is a think-time action.
  const launchMark = world.aiQueue.length;
  releaseMissiles(world, player, npc, tick, events, getView);
  drainAiEvents(scope, launchMark);
  world.missileLaunches.length = 0;
  // Oolite's `addTarget:` restarts the target's tracking curve when the target
  // is set (ShipEntity.m:8659-8665). `setTarget` leaves the start pending, and
  // it runs here, after the final drain and before anything moves, so it samples
  // the target positions `addTarget:` would have sampled, at this tick.
  startPendingTrackingCurves(world, getView, tick);
  // Oolite's collision pass clears every ship's proximity alert and sets the
  // new ones (CollisionRegion.m:269-312); `setProximityAlert:` is read by the
  // next update, so an alert set at the end of tick N steers tick N+1.
  runProximityPass(world, player, getView, npc);
  // The NPC comms the player received this tick (plan 23-15, D-09), in
  // posting order, the NPCs that left by witchspace (D-12), in leaving order,
  // and the dumped pods (Phase 24, D-03), in dump order, before the commit's
  // removals: the three queues are empty when the step returns.
  flushPlayerComms(world, events);
  flushJumpOuts(world, events);
  flushPodEjections(world, events);

  // Sanitize every live entity before the commit, so no non-finite or
  // out-of-domain value reaches a hash or a snapshot (T-08-21, T-08-44).
  for (let i = 0; i < world.store.live.length; i += 1) {
    const entity = world.store.live[i];
    if (entity !== undefined && !entity.dead) sanitizeEntity(entity);
  }

  // Commit. One entityRemoved per removal, ascending (Pitfall 13).
  for (const id of commitWorld(world))
    events.push({ kind: "entityRemoved", id });
  return events;
}

/**
 * One think of `entity` through the step's think path: its module's `think`
 * inside `invoke`, then, for a module that declares `drainAfterThink`, the
 * events that think posted, from the queue length before it on (D-16). An
 * entity with no AI, or whose key names no module, does nothing.
 */
function thinkNow(scope: DrainScope, entity: Entity): void {
  const { world, registry, tick, getView, events, port, exit, startPoses } =
    scope;
  if (entity.ai === null) return;
  const module = aiModuleFor(registry, entity.ai.aiKey);
  if (module === undefined) return;
  const watermark = world.aiQueue.length;
  invoke(
    world,
    entity,
    module,
    getView(),
    tick,
    events,
    port,
    exit,
    startPoses?.(),
    "think",
    (ctx) => module.think(ctx),
  );
  if (module.drainAfterThink === true) {
    drainAiEvents(scope, watermark);
  }
}

/**
 * What a drain, a think and a delivery read: the step's world, registry,
 * tick, view, events, port and exit facts, and the main station's context,
 * built at most once per scope (plan 25-13).
 */
interface DrainScope {
  readonly world: World;
  readonly registry: AiRegistry;
  readonly tick: number;
  readonly getView: () => WorldView;
  readonly events: SimEvent[];
  readonly port: DockingPort | undefined;
  readonly exit: ExitFacts | undefined;
  /** The missiles' poses before their move; undefined outside `stepWorld`. */
  readonly startPoses:
    (() => ReadonlyMap<EntityId, MissilePose> | undefined) | undefined;
  readonly station: () => StationContext;
}

/** A `DrainScope` whose station context is built on first use. */
function drainScope(
  world: World,
  registry: AiRegistry,
  tick: number,
  getView: () => WorldView,
  events: SimEvent[],
  port: DockingPort | undefined,
  exit: ExitFacts | undefined,
  npc: NpcStepFacts | undefined,
  stationRandom: () => number,
  startPoses?: DrainScope["startPoses"],
): DrainScope {
  let station: StationContext | undefined;
  return {
    world,
    registry,
    tick,
    getView,
    events,
    port,
    exit,
    startPoses,
    station: () =>
      (station ??= worldStationContext(
        world,
        getView(),
        npc?.playerLaw,
        stationRandom,
        // The world's launch port (plan 25-14), absent without the launch facts.
        stationLaunchPort(world, getView(), npc?.launch, tick),
      )),
  };
}

/**
 * Run one of the main station's entry points with its context, contained as
 * an entity's module call is (`invoke`): a throw clears the station's target
 * and wake, pushes one `aiFaulted` with `MAIN_STATION_ID` and `site`, and the
 * tick goes on. The record's other fields keep what the call wrote, as an
 * entity keeps the draws its module made; `sanitizeStation` repairs any
 * out-of-domain value at the next step.
 */
export function runStation(
  scope: Pick<DrainScope, "world" | "events" | "station">,
  site: AiFaultSite,
  call: (ctx: StationContext) => void,
): void {
  const ctx = scope.station();
  try {
    call(ctx);
  } catch {
    delete scope.world.station.target;
    delete scope.world.station.wakeAt;
    scope.events.push({ kind: "aiFaulted", id: MAIN_STATION_ID, site });
  }
}

/**
 * The debris pass (D-01, D16-19, D16-11), in ascending id over a length
 * snapshot, for every live, non-dead entity of kind `cargo` or `wreckage`:
 *
 * - Tow (cargo only, CBT-11, AI-12): a pod or plate in tow is pulled or
 *   captured first, as Oolite runs a ship's behaviour before it moves it
 *   (`towPod`, `../combat/scoop.ts`); only with a `tow` context. A
 *   captured pod is marked dead and takes no further part.
 * - Drift: the piece moves by `velocity * dt`; a zero velocity writes nothing.
 *   Ships and buoys drift in `stepShipDrift` and `stepBuoyDrift` (`./drift.ts`).
 * - Burn-down (wreckage only, D16-11): a wreck's energy is its remaining
 *   lifetime (D-02: Oolite's `setEnergy:lifetime`, `Universe.m:5516`), not
 *   health. Each step it loses `wreckHeatDrain(ageSeconds, dt)` with
 *   `ageSeconds = (tick - spawnTick) * dt`: the temperature `1000 - 10 x age`
 *   times `dt` while above 256 (`ShipEntity.m:2254-2272`, the `1e-8 T` cooling
 *   term dropped). This is arithmetic from the C, LOW confidence, never measured
 *   in a running Oolite. The energy is floored at 0 in the same write, so the
 *   sanitiser never repairs it, and at 0 the wreck leaves through `killShip`
 *   with no killer: it is marked dead, posts no `shipDestroyed` (Pitfall 10),
 *   credits nobody, and the commit at the end of `stepWorld` emits its
 *   `entityRemoved`. With a `blast` context it explodes as Oolite's does
 *   (`takeHeatDamage:` into `getDestroyedBy:nil`, `ShipEntity.m:11690-11697`,
 *   whose `becomeExplosion` deals momentum, `8123-8126`; plan 23-29, Phase 23
 *   D-06, FIDELITY E-150): one blast with its own mass and radius
 *   (`blastDebrisPiece`), which draws nothing; `killShip` also posts the
 *   render-only `wreckExploded` event for the wreck's cloud (Phase 29, D-05,
 *   D-12), with no credit and no `shipDestroyed`. A receiver with a higher id
 *   drifts with its push in this same pass, a lower one from the next tick.
 *   No new state is read: the age comes from the hashed `spawnTick`.
 *
 * Total: a non-finite result is repaired by the sanitise pass that follows in
 * `stepWorld`, as for any other field.
 */
export function stepDebris(
  world: World,
  tick: number,
  dt: number,
  events: SimEvent[],
  blast?: DebrisContext,
  tow?: TowContext,
): void {
  const live = world.store.live;
  const n = live.length;
  for (let i = 0; i < n; i += 1) {
    const entity = live[i];
    if (entity === undefined || entity.dead) continue;
    if (entity.kind !== "cargo" && entity.kind !== "wreckage") continue;
    if (tow !== undefined && entity.kind === "cargo") {
      towPod(world, entity, tow, dt);
      if (entity.dead) continue;
    }
    driftEntity(entity, dt);
    if (entity.kind !== "wreckage") continue;
    const ageSeconds = (tick - entity.spawnTick) * dt;
    entity.energy = Math.max(0, entity.energy - wreckHeatDrain(ageSeconds, dt));
    if (entity.energy === 0) {
      killShip(world, entity.id, NO_ENTITY, events, blast);
    }
  }
}

/**
 * The self-destruct pass (AI-10, plan 32-09, D-01): every live ship whose
 * `selfDestructTick` has come (`tick >= selfDestructTick`, an absolute tick, so
 * a save and a load keep it) is destroyed through `killShip` with no killer.
 * That is Oolite's `ship.explode()` from the timer the
 * `shipLaunchedEscapePod` response starts (`oolite-priorityai.js:5579-5589`),
 * whose `RemoveOrExplodeShip` sets the energy to 1 and deals 500,000,000 of
 * damage from nil (`OOJSShip.m:3123-3125`): a normal explosion with its
 * `shipDestroyed` event, its blast and its debris (`debris`), and no kill
 * credit and no bounty for anyone. Only a hulk carries the tick (the
 * sanitizer unsets it on any other ship and the snapshot decoder refuses it),
 * and the kill marks the hull dead, so it explodes once. One ascending pass
 * over a length snapshot of the live store; a ship killed earlier in the tick
 * is skipped.
 */
function stepSelfDestructs(
  world: World,
  tick: number,
  events: SimEvent[],
  debris: DebrisContext | undefined,
): void {
  const live = world.store.live;
  const n = live.length;
  for (let i = 0; i < n; i += 1) {
    const entity = live[i];
    if (entity === undefined || entity.dead || entity.kind !== "ship") continue;
    const due = entity.selfDestructTick;
    if (due === undefined || tick < due) continue;
    killShip(world, entity.id, NO_ENTITY, events, debris);
  }
}

/**
 * The debris context of a self-destruct on this tick (plan 32-09): the burn-
 * out wrecks' blast context with the hull octrees when they are loaded, so an
 * exploding hull's wrecks lie on its hull as a kill's do (`../combat/step.ts`
 * `debrisContext`); undefined without debris content, and then the hull is
 * only destroyed.
 */
function selfDestructContext(
  blast: DebrisContext | undefined,
  npc: NpcStepFacts | undefined,
): DebrisContext | undefined {
  const octrees = npc?.octrees;
  if (blast === undefined || octrees === undefined) return blast;
  return { ...blast, octrees };
}

/**
 * The tow pass of the escape capsules (LAW-05, AI-17, plan 32-08): one
 * ascending pass over a length snapshot of the live store, for every live,
 * non-dead escape capsule (`isEscapeCapsule`) whose behaviour is `TRACTORED`,
 * only with a `tow` context. It runs between the steer loop and
 * `stepShipDrift`, so a capsule in tow moves exactly once per tick:
 *
 * - `towPod`, the same tractor rule and capture as a pod's
 *   (`behaviour_tractored:`, `ShipEntity.m:3729-3803`); a captured capsule is
 *   marked dead and the pass moves on.
 * - The forward move of `applyThrust:` (`5808-5843`): the tractor leaves the
 *   capsule's thrust at 0 (`3799-3802`), so its speed neither ramps nor brakes
 *   (`dt_thrust` is 0), and `moveForward:` still moves it along its nose by
 *   `speed x dt` (`5843`), as `applyThrust` does for a steered ship
 *   (`../npc/flight.ts`). A capsule with no speed is not written.
 *
 * `stepShipDrift` then moves it by its velocity, unbraked (its thrust is 0),
 * and `stepDebris` never sees it: it is a ship. With no AI (`scoopIn`) it is
 * never steered.
 */
function stepTowedCapsules(
  world: World,
  dt: number,
  tow: TowContext | undefined,
): void {
  if (tow === undefined) return;
  const live = world.store.live;
  const n = live.length;
  for (let i = 0; i < n; i += 1) {
    const entity = live[i];
    if (entity === undefined || !isEscapeCapsule(entity)) continue;
    if (entity.nav.behaviour !== "TRACTORED") continue;
    towPod(world, entity, tow, dt);
    if (entity.dead || entity.speed === 0) continue;
    const forward = rotate(entity.orientation, LOCAL_FORWARD);
    entity.position = add(entity.position, scale(forward, dt * entity.speed));
  }
}

/** What the debris pass needs to tow pods to a ship (CBT-11, AI-12). */
interface TowContext {
  /** The tick being stepped: a capsule let go first thinks on the next. */
  readonly tick: number;
  /** Where the masses of the pods come from. */
  readonly content: DebrisContent;
  /** Absent: a pod in tow by the player is left as it is. */
  readonly player?: PlayerTow;
  /** The NPC kinds' stats, for their tractor points. */
  readonly flight: NpcStepFacts["flight"];
  /** The NPC kinds' scoops and holds; a pod in tow by any other kind waits. */
  readonly kinds: readonly AiShipKind[] | undefined;
  /** The step's view, for the scan of a ship that captures a pod. */
  readonly getView: () => WorldView;
}

/** The player as the ship that tows. */
interface PlayerTow {
  readonly state: FlightState;
  /** The scoop, and the hold as this step began. */
  readonly facts: ScoopFacts;
  /** The caller's accumulator, in capture order. */
  readonly captures: PlayerCapture[];
}

/**
 * One tick of a pod in tow (`ShipEntity.m:3729-3803`): the capture once it is
 * in reach, otherwise the pull (`tractorStep`). A pod that is not in tow is left
 * alone. A pod whose hauler has left the world is let go ("should correct
 * 'uncollidable objects' bug", `2395-2405`).
 */
function towPod(world: World, pod: Entity, tow: TowContext, dt: number): void {
  if (pod.nav.behaviour !== "TRACTORED") return;
  const mass = debrisMassOf(pod, tow.content);
  if (mass === undefined) return;
  if (pod.nav.targetId === PLAYER_ID) {
    if (tow.player !== undefined) {
      towPodToPlayer(world, pod, tow, tow.player, mass, dt);
    }
    return;
  }
  const ship = world.store.get(pod.nav.targetId);
  if (ship?.kind !== "ship") {
    releaseTow(pod, tow.tick);
    return;
  }
  towPodToNpc(world, pod, ship, tow, mass, dt);
}

/**
 * Oolite puts a captured pod into the hold at once, so "full" counts this
 * tick's earlier captures. A pod in reach of a full hold is let go and flies
 * free; Oolite leaves it in tow until room frees (FIDELITY.md PD-05). A pod out
 * of reach is let go when the scoop stops working, the hold fills or the pod is
 * out of the tractor's range (`3767-3794`), which counts the hauler's collision
 * radius: the capsule's while the pod rides (`setMesh:`, Phase 31). A pod in
 * reach is captured even when the scoop was damaged meanwhile, as in Oolite
 * (`3736-3741`).
 */
function towPodToPlayer(
  world: World,
  pod: Entity,
  { tick, getView }: TowContext,
  { state, facts, captures }: PlayerTow,
  mass: number,
  dt: number,
): void {
  const hauler = playerTractorHauler(state);
  const full = facts.held + captures.length >= facts.capacityPods;
  if (tractorStep(pod, hauler, mass, dt) === "inReach") {
    if (full) releaseTow(pod, tick);
    else scoopUp(world, pod, captures, getView);
    return;
  }
  if (
    full ||
    !facts.working ||
    outOfTractorRange(pod, hauler.point, playerCollisionRadius(state.mode))
  ) {
    releaseTow(pod, tick);
  }
}

/**
 * The same for an NPC (AI-12), which loses a pod out of reach only by its range:
 * Oolite asks about the scoop and the hold there for the player alone
 * (`3768-3778`). A pod in reach of a full hold is let go, as for the player, and
 * so is the pod of a ship without its kind's facts, which scoops nothing (a
 * world restored with the AI off).
 */
function towPodToNpc(
  world: World,
  pod: Entity,
  ship: Entity,
  { tick, flight, kinds, getView }: TowContext,
  mass: number,
  dt: number,
): void {
  const facts = npcScoopFacts(world, ship, kinds);
  if (facts === undefined) {
    releaseTow(pod, tick);
    return;
  }
  const hauler = npcTractorHauler(ship, statsFor(flight, ship.specKey));
  if (tractorStep(pod, hauler, mass, dt) === "inReach") {
    if (facts.held >= facts.capacityPods) releaseTow(pod, tick);
    else scoopUpByNpc(world, ship, pod, getView);
    return;
  }
  if (outOfTractorRange(pod, hauler.point, ship.radius)) releaseTow(pod, tick);
}

/**
 * `scoopUp:` for an NPC with room in its hold (`ShipEntity.m:11249-11378`), in
 * Oolite's order: the pod goes into the hold at index 0 (`11343`), it leaves the
 * world (`STATUS_IN_HOLD`, `11344`, makes it no valid target), and only then the
 * scooper hears `shipScoopedOther` (`11351`) and its rivals lose the pod
 * (`11360-11375`). A pod with no contents goes into no hold, but the event is
 * sent ("always fire, even without commodity"). A salvaged escape capsule's
 * crew goes into the hold with it (plan 32-08; `npcHoldScoop` copies it).
 */
function scoopUpByNpc(
  world: World,
  ship: Entity,
  pod: Entity,
  getView: () => WorldView,
): void {
  const { podCommodity: commodity, podAmount: amount, crew } = pod;
  const hasContents = commodity !== "" && amount > 0;
  if (hasContents) {
    npcHoldScoop(ship, {
      commodity,
      amount,
      ...(crew === null ? {} : { crew }),
    });
  }
  world.store.kill(pod.id);
  postAiEvent(world, {
    to: ship.id,
    name: "shipScoopedOther",
    a: pod.id,
    ...(hasContents ? { commodity } : {}),
  });
  loseCapturedPod(world, pod.id, ship.id, getView);
}

/**
 * What the debris pass needs to tow pods, or undefined without debris content.
 * The player tows only with its scoop facts and the caller's accumulator.
 */
function towContext(
  tick: number,
  player: FlightState,
  npc: NpcStepFacts | undefined,
  captures: PlayerCapture[] | undefined,
  getView: () => WorldView,
): TowContext | undefined {
  const content = npc?.debris;
  if (content === undefined) return undefined;
  const facts = npc?.playerScoop;
  return {
    tick,
    content,
    flight: npc?.flight,
    kinds: npc?.system?.shipKinds,
    getView,
    ...(facts === undefined || captures === undefined
      ? {}
      : { player: { state: player, facts, captures } }),
  };
}

/**
 * The blast context of a wreck that burns out on `tick` (plan 23-29), or
 * undefined without debris content (no blast, as before). It carries the
 * layout, so the live buoys are receivers, and, while the player is in flight
 * and the caller passed an accumulator, the player's body (its position,
 * `PLAYER_COLLISION_RADIUS_M`, `PLAYER_MASS_KG`) with `playerPush`. A
 * launching or docked player is never pushed (FIDELITY E-147, kept by Phase 23
 * D-07), the same rule as the kills' context (`../combat/step.ts`). No hull
 * octrees: a wreck releases nothing.
 */
function heatDeathBlastContext(
  tick: number,
  layout: SystemLayout,
  player: FlightState,
  content: DebrisContent | undefined,
  playerPush: BlastPush | undefined,
): DebrisContext | undefined {
  if (content === undefined) return undefined;
  return {
    tick,
    content,
    layout,
    ...(player.mode === "inFlight" && playerPush !== undefined
      ? {
          player: {
            position: player.position,
            radius: PLAYER_COLLISION_RADIUS_M,
            mass: PLAYER_MASS_KG,
          },
          playerPush,
        }
      : {}),
  };
}

/** Move `entity` by `velocity * dt` (nothing for a zero or malformed velocity). */
function driftEntity(entity: Entity, dt: number): void {
  const velocity: unknown = entity.velocity;
  const position: unknown = entity.position;
  if (typeof velocity !== "object" || velocity === null) return;
  if (typeof position !== "object" || position === null) return;
  const v = entity.velocity;
  if (v.x === 0 && v.y === 0 && v.z === 0) return;
  const p = entity.position;
  entity.position = {
    x: p.x + v.x * dt,
    y: p.y + v.y * dt,
    z: p.z + v.z * dt,
  };
}

/**
 * "reset any inadvertant legal mishaps" (`ShipEntity.m:2141-2151`), the part of
 * a police ship's own update that its AI takes no part in: a bounty that a mark
 * left on it is 0 again, and a police target is lost. The loss is Oolite's plain
 * `noteLostTarget`, so the behaviour and the frustration stay. Any other ship and
 * a clean police ship with no police target are not touched.
 */
function keepPoliceClean(world: World, entity: Entity): void {
  if (entity.scanClass !== "CLASS_POLICE") return;
  if (entity.bounty > 0) entity.bounty = 0;
  const target = entity.nav.targetId;
  // A ship that targets itself has no primary target (`:8725-8730`).
  if (target === entity.id) return;
  if (world.store.get(target)?.scanClass !== "CLASS_POLICE") return;
  noteLostTarget(world, entity);
}

/**
 * One native update of `entity` (plan 14-11): its own flight stats, a draw over
 * a local copy of its own "combat" stream written back after the call, and an
 * emit that queues the event for the ship's own AI. The event is built without
 * an `a` or `b` key when it has no such argument (exactOptionalPropertyTypes).
 */
function steerEntity(
  world: World,
  entity: Entity,
  view: WorldView,
  dt: number,
  npc: NpcStepFacts | undefined,
  port: DockingPort | undefined,
): void {
  // A launching ship ignores its behaviour and keeps moving (plan 23-18,
  // D-04; `ShipEntity.m:2364-2370`), with no draw.
  if (isLaunching(entity)) {
    flyLaunching(entity, statsFor(npc?.flight, entity.specKey), dt);
    return;
  }
  const stream = createRngState(entity.rng.combat);
  // The docking facts exist only for a ship holding docking instructions
  // (plan 23-17), so every other ship steers exactly as before.
  const docking =
    port === undefined ? undefined : dockingSteerFor(port, entity);
  // D-05: `ctx.fire` and `ctx.fireAft` exist only for a pilot that opted in
  // through its AI params (`fire: true`). A ship with no AI is never steered
  // (a hulk is, but has no AI either), so an inert, populated or abandoned ship
  // has no way to ask. Each call queues the ship's id
  // and facing through the one push `ShipControl.fire` shares and takes no draw:
  // the gate at the drain draws (CBT-19, plan 23.1-04 for the aft request).
  const fires = entity.ai?.params["fire"] === true;
  const stats = statsFor(npc?.flight, entity.specKey);
  steerShip(entity, {
    view,
    stats: entity.hulk ? hulkStatsOf(stats) : stats,
    dt,
    draw: () => rngNext(stream),
    emit: (event) => {
      postAiEvent(world, {
        to: entity.id,
        name: event.name,
        ...(event.a === undefined ? {} : { a: event.a }),
        ...(event.b === undefined ? {} : { b: event.b }),
      });
    },
    ...(fires
      ? {
          fire: () => requestFire(world, entity.id),
          fireAft: () => requestFire(world, entity.id, "aft"),
        }
      : {}),
    ...(docking === undefined ? {} : { docking }),
  });
  entity.rng.combat = stream.s;
}

/** The hulk stats per flight table row (`hulkStatsOf`). */
const HULK_STATS = new WeakMap<NpcFlightStats, NpcFlightStats>();

/**
 * The flight stats of a hulk of the kind `stats` describes: the same with the
 * thrust replaced by its hulk thrust (`hulkThrust`, `ShipEntity.m:11601-11603`),
 * so the thrust ramp of its IDLE coast slows it at `SHIP_THRUST_FACTOR` times
 * that. The stats object is the flight table's shared row, so the copy is
 * cached per row (a `WeakMap`): no allocation per tick.
 */
function hulkStatsOf(stats: NpcFlightStats): NpcFlightStats {
  const cached = HULK_STATS.get(stats);
  if (cached !== undefined) return cached;
  const copy: NpcFlightStats = { ...stats, thrust: hulkThrust(stats.thrust) };
  HULK_STATS.set(stats, copy);
  return copy;
}

/**
 * Repair the world-level hashed state: the stream state, the drop count, the
 * static health, the buoy states (a repair of the last two is counted
 * nowhere, FOUND-18, PD-01, PD-02), the v5 world records `station`,
 * `groups` and `populator` (FOUND-20, plan 21-06; review SIM-WR-02) and the
 * running E.C.M. blasts (`sanitizeEcmBlasts`, plan 34-04), in the
 * order `hashWorld` repairs them. A repaired record leaf becomes its pristine
 * value, not a clamp (21-06's recorded design). On a valid world every call
 * repairs nothing and keeps each array's identity, so no hash moves.
 */
function repairWorldFields(world: World): void {
  const s = world.rng.s;
  if (!Number.isSafeInteger(s) || s < 0 || s > MAX_UINT32) world.rng.s = 0;
  if (!Number.isSafeInteger(world.aiDropped) || world.aiDropped < 0) {
    world.aiDropped = 0;
  } else if (world.aiDropped > MAX_UINT32) {
    world.aiDropped = MAX_UINT32;
  }
  sanitizeStaticHealth(world);
  sanitizeBuoyStates(world);
  sanitizeGroups(world);
  sanitizePopulator(world);
  sanitizeStation(world);
  sanitizeEcmBlasts(world);
}

/**
 * Run `call` with `entity`'s context: its own control and a random closure over
 * a local copy of its own "ai" stream, written back after the call, so another
 * entity's spawn or death never changes its draws (D-04).
 *
 * The one containment point (FOUND-15, D-04): only the module call is guarded.
 * A throw sets `entity.ai = null` (nullAI) and pushes one `aiFaulted` event
 * with the entity id and `site`; the caught value is never read, stored or
 * formatted, and `entity.repairs` is not touched. The stream is written back on
 * both paths, so the draws the module made before it threw are kept.
 *
 * Inline self-delivery (Phase 23 D-21): when `module` declares
 * `drainAfterThink` and handles events, `invoke` installs `world.aiInline` for
 * the call, holding the entity id and a closure that runs `module.onEvent` on
 * this same `ctx` (the same params, the same random stream), and restores the
 * previous sink after it, also when the call throws. `postAiEvent` hands an
 * event addressed to the entity to that closure, so the handler runs inside
 * the caller and never through a nested `invoke`. A throw inside an inline
 * handler is the caller's fault: it propagates to this one containment point,
 * which faults the entity with the caller's `site`.
 *
 * No silent idle (AI-13, plan 23-25; round-2 R2-M11): for a module that
 * declares `drainAfterThink`, the entity's behaviour id is held in a local
 * before the call and compared after it. When the call did not throw and it
 * moved the ship from an id `BEHAVIOUR_ROUTES` routes into one it does not
 * (which `steerShip` runs as the idle fallback), one `aiFaulted` with the site
 * `idleFallback` is pushed and the AI stays. Staying in an unrouted id, or
 * moving between two, pushes nothing; leaving to a routed id (by the AI or by
 * the steering's own IDLE) and coming back is a new entry. An inline delivery
 * runs inside its caller's call, so its write is the caller's. Nothing is
 * stored on the entity or the world, and modules without the flag keep the
 * silent fallback.
 *
 * No silent null walk (Phase 26.1, D-12, D-16): when the call did not throw
 * and returned the `noBehaviour` think outcome (a started priority component
 * whose walk selected no behaviour), one `aiFaulted` with the site
 * `noBehaviour` is pushed and the AI stays, as Oolite logs "had all
 * priorities fail" and carries on (`oolite-priorityai.js:212-216`).
 */
function invoke(
  world: World,
  entity: Entity,
  module: AiModule,
  view: WorldView,
  tick: number,
  events: SimEvent[],
  port: DockingPort | undefined,
  exit: ExitFacts | undefined,
  startPoses: ReadonlyMap<EntityId, MissilePose> | undefined,
  site: AiFaultSite,
  call: (ctx: AiContext) => void | AiThinkOutcome,
): void {
  if (entity.ai === null) return;
  const stream = createRngState(entity.rng.ai);
  // Built outside the guarded region: a failure in the sim's own helpers is
  // never swallowed.
  const ctx: AiContext = {
    self: entity.id,
    view,
    ctl: createShipControl(
      world,
      entity.id,
      tick,
      view,
      port,
      exit,
      startPoses,
    ),
    ai: entity.ai,
    random: () => rngNext(stream),
  };
  const onEvent = module.onEvent;
  const previous = world.aiInline;
  if (module.drainAfterThink === true && onEvent !== undefined) {
    world.aiInline = {
      actor: entity.id,
      deliver: (event) => {
        onEvent(ctx, event);
      },
      depth: 0,
    };
  }
  const behaviourBefore = entity.nav.behaviour;
  let faulted = false;
  let outcome: void | AiThinkOutcome = undefined;
  try {
    outcome = call(ctx);
  } catch {
    faulted = true;
    entity.ai = null;
    events.push({ kind: "aiFaulted", id: entity.id, site });
  } finally {
    world.aiInline = previous;
  }
  entity.rng.ai = stream.s;
  if (
    !faulted &&
    typeof outcome === "object" &&
    outcome.kind === "noBehaviour"
  ) {
    events.push({ kind: "aiFaulted", id: entity.id, site: "noBehaviour" });
  }
  if (
    module.drainAfterThink === true &&
    !faulted &&
    BEHAVIOUR_ROUTES.has(behaviourBefore) &&
    !BEHAVIOUR_ROUTES.has(entity.nav.behaviour)
  ) {
    events.push({ kind: "aiFaulted", id: entity.id, site: "idleFallback" });
  }
}

/**
 * Deliver the queued events from index `from` on (0: the whole queue; a
 * watermark: only the events posted since, D-16) first in first out, in
 * passes: a pass takes the events queued at or after `from` when it starts,
 * and events posted during it arrive in the next. At most
 * `MAX_AI_EVENT_PASSES` passes, `MAX_AI_EVENTS_PER_DRAIN` dequeued events and
 * what is left of the tick's shared budget (`world.aiTickBudget`; an event
 * skipped at delivery still spends one unit of each); when a bound is reached
 * every event still queued at or after `from` is dropped and counted in
 * `world.aiDropped`, so a fan-out handler costs bounded work. Events before
 * `from` are left in place for a later drain.
 */
function drainAiEvents(scope: DrainScope, from = 0): void {
  const { world } = scope;
  let passes = 0;
  let dequeued = 0;
  while (world.aiQueue.length > from) {
    const budget = Math.min(
      MAX_AI_EVENTS_PER_DRAIN - dequeued,
      world.aiTickBudget,
    );
    if (passes >= MAX_AI_EVENT_PASSES || !(budget > 0)) {
      countAiDropped(world, world.aiQueue.length - from);
      world.aiQueue.length = from;
      return;
    }
    passes += 1;
    const batch = world.aiQueue.splice(from, budget);
    dequeued += batch.length;
    world.aiTickBudget -= batch.length;
    for (const event of batch) deliverAiEvent(scope, event);
  }
}

/**
 * Deliver the AI events queued since `stepWorld` returned, at once (FOUND-19,
 * D-04, D-12). `resolveShots` calls it between the kills and the second
 * `commitWorld`, so the tick boundary holds no queued AI event.
 *
 * It returns at once when `world.aiQueue` is empty on entry (no handler can
 * run; the common case, because `stepWorld` already drained). Otherwise it
 * builds the view lazily exactly as `stepWorld` does, runs the same drain (same
 * pass and budget caps, same `aiDropped` accounting, same containment in
 * `invoke`; it draws from the same tick's budget, `world.aiTickBudget`, which
 * the `stepWorld` before it reset, Phase 23 D-16) and truncates `world.fireQueue` back to its length on entry, so a
 * `ctl.fire` request made by an `onEvent` handler during this drain is
 * discarded (fire is a think-time action; inside `resolveShots` the length on
 * entry is 0, and a later in-step caller keeps the think phase's requests).
 * `world.missileLaunches` and `world.missileEnds` are cut back the same way, so
 * a launch or a missile's end that a handler asks for here is dropped too
 * (Phase 35).
 *
 * Handlers here run after `stepWorld`'s sanitise pass, `startPendingTrackingCurves`
 * and `runProximityPass`, so two rules follow:
 *
 * - Every live, non-dead entity is sanitised after the drain (`sanitizeEntity`,
 *   the same loop as `stepWorld`'s pre-commit pass, T-08-21), so an
 *   out-of-domain value a handler wrote is repaired and counted in that
 *   entity's `repairs` before the second commit; an in-domain world stays
 *   bit-identical with no repair counted, and an empty queue costs nothing.
 * - A `setTarget` made here leaves the tracking curve pending across the
 *   boundary (it is hashed as pending, so the snapshot round trip holds) and
 *   `steerShip` starts it on the next update, one tick later than the
 *   think-tick rule, deterministically.
 *
 * The kill path posts `shipTargetLost` only to a killer whose target was the
 * victim (Phase 23 D-13, `./kill.ts`); every other holder learns of the loss
 * from its own steering's `noteLostTargetAndGoIdle` on its next update, once,
 * as in Oolite. Such a killer still in a tracking behaviour hears a second,
 * target-less `shipTargetLost` from its steering on its next update, as
 * Oolite's does, so an `onEvent` stays idempotent for that event, as the
 * flight script's is.
 *
 * `npc` is the tick's `NpcStepFacts` (`resolveShots` passes the ones `stepSim`
 * built), so a handler's view reads the same system facts and ident lock as
 * the thinks; absent, the view answers their documented empty values.
 */
export function drainAiEventsNow(
  world: World,
  player: FlightState,
  layout: SystemLayout,
  tick: number,
  events: SimEvent[],
  registry: AiRegistry = AI_REGISTRY,
  npc?: NpcStepFacts,
  stationRandom?: () => number,
): void {
  if (world.aiQueue.length === 0) {
    flushPlayerComms(world, events);
    flushJumpOuts(world, events);
    flushPodEjections(world, events);
    return;
  }
  let view: WorldView | undefined;
  const getView = (): WorldView =>
    (view ??= stepView(world, player, layout, npc?.playerLaw, npc));
  const fireLength = world.fireQueue.length;
  const launchLength = world.missileLaunches.length;
  const endLength = world.missileEnds.length;
  const port = dockingPortOf(layout, player.stationAngle, npc);
  const exit = exitFactsOf(layout, player, npc);
  drainAiEvents(
    drainScope(
      world,
      registry,
      tick,
      getView,
      events,
      port,
      exit,
      npc,
      stationRandom ?? stationRandomFor(world, tick),
    ),
  );
  world.fireQueue.length = Math.min(world.fireQueue.length, fireLength);
  world.missileLaunches.length = Math.min(
    world.missileLaunches.length,
    launchLength,
  );
  world.missileEnds.length = Math.min(world.missileEnds.length, endLength);
  // A handler here may have sent comms the player received (plan 23-15),
  // jumped out (D-12) or dumped a pod (Phase 24, D-03).
  flushPlayerComms(world, events);
  flushJumpOuts(world, events);
  flushPodEjections(world, events);
  for (let i = 0; i < world.store.live.length; i += 1) {
    const entity = world.store.live[i];
    if (entity !== undefined && !entity.dead) sanitizeEntity(entity);
  }
}

/**
 * What an immediate delivery reads: the tick's world, player, layout, events,
 * registry and `NpcStepFacts`, and the view its handlers read, built at most
 * once per context (`resolveShots` builds one context per tick's reactions).
 */
export interface ImmediateDelivery {
  readonly world: World;
  readonly player: FlightState;
  readonly layout: SystemLayout;
  readonly tick: number;
  readonly events: SimEvent[];
  readonly registry: AiRegistry;
  readonly npc: NpcStepFacts | undefined;
  readonly view: () => WorldView;
  /** The main station's context for the tick (plan 25-13), built at most once. */
  readonly station: () => StationContext;
}

/**
 * Deliver one event now, inside its caller, as Oolite runs a script event at
 * the site that raises it (plan 25-11: the offence broadcast of a laser hit,
 * `ShipEntity.m:12298-12302`). It follows the drain's rules for one event:
 *
 * - it spends one unit of the tick's budget (`world.aiTickBudget`); with the
 *   budget spent, the event is dropped and counted in `world.aiDropped`;
 * - the recipient must be a live entity with an AI whose module handles
 *   events, and runs in the same contained `invoke` (a throw faults that
 *   entity with one `aiFaulted` and nothing else);
 * - a fire request the handler makes is discarded (`world.fireQueue` is cut
 *   back to its length on entry): fire is a think-time action; so are a launch
 *   request (`world.missileLaunches`, Phase 35) and a missile's end
 *   (`world.missileEnds`);
 * - every live entity is sanitised after it, as after `drainAiEventsNow`,
 *   because the drain that follows skips that pass when its queue is empty.
 *
 * Events the handler posts stay queued for the drain that follows
 * (`drainAiEventsNow`), and so do its comms, jump-outs and pod ejections.
 */
export function deliverAiEventNow(
  delivery: ImmediateDelivery,
  event: AiEvent,
): void {
  const { world, player, layout, npc } = delivery;
  if (!(world.aiTickBudget > 0)) {
    countAiDropped(world, 1);
    return;
  }
  world.aiTickBudget -= 1;
  const fireLength = world.fireQueue.length;
  const launchLength = world.missileLaunches.length;
  const endLength = world.missileEnds.length;
  deliverAiEvent(
    {
      world,
      registry: delivery.registry,
      tick: delivery.tick,
      getView: delivery.view,
      events: delivery.events,
      port: dockingPortOf(layout, player.stationAngle, npc),
      exit: exitFactsOf(layout, player, npc),
      startPoses: undefined,
      station: delivery.station,
    },
    event,
  );
  world.fireQueue.length = Math.min(world.fireQueue.length, fireLength);
  world.missileLaunches.length = Math.min(
    world.missileLaunches.length,
    launchLength,
  );
  world.missileEnds.length = Math.min(world.missileEnds.length, endLength);
  for (let i = 0; i < world.store.live.length; i += 1) {
    const entity = world.store.live[i];
    if (entity !== undefined && !entity.dead) sanitizeEntity(entity);
  }
}

/**
 * Deliver one event to a live entity with an AI whose module handles events,
 * or to the main station's handlers (`deliverStationEvent`, plan 25-13),
 * contained as an entity's are (`runStation`).
 */
function deliverAiEvent(scope: DrainScope, event: AiEvent): void {
  const { world, registry, tick, getView, events, port, exit, startPoses } =
    scope;
  if (event.to === MAIN_STATION_ID) {
    runStation(scope, "event", (ctx) => {
      deliverStationEvent(world.station, ctx, event);
    });
    return;
  }
  const target = world.store.get(event.to);
  if (target === undefined || target.ai === null) return;
  const module = aiModuleFor(registry, target.ai.aiKey);
  const onEvent = module?.onEvent;
  if (module === undefined || onEvent === undefined) return;
  invoke(
    world,
    target,
    module,
    getView(),
    tick,
    events,
    port,
    exit,
    startPoses?.(),
    "event",
    (ctx) => onEvent(ctx, event),
  );
}

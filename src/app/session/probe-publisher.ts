// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The read-only probe publisher (Phase 8, D-12 step 2, ARCHITECTURE.md 4.2).
 *
 * Everything the session publishes on `window.__wegolite` and the `?test=1`
 * hook lives here: the per-frame probe fields, the economy and save probes, the
 * test hook binding and the two dev-seam profile mutations. The bodies are the
 * ones `createGameSession` carried before the split, reading live fields
 * through `ctx` at every call (G-8) and publishing the identical field set; the
 * probe shape is frozen (D-13).
 *
 * The publisher owns no state of its own. `updateProbe`, `syncEconomyProbe` and
 * `syncSaveProbe` only read the session; `bindTestHook` is the one writer, and
 * it only points the hook at the live flight state.
 *
 * Plan 08-16 (D-13, the one deliberate post-split probe change) adds `probe.sim`
 * (published only while a flight state exists, deleted otherwise and on
 * `withdrawProbe`) and the two sim hook members, `worldHash` (computed on demand
 * from the live state and world, never per frame) and `advanceTicks` (delegated
 * to the sim driver, which owns the manual-clock refusal rule).
 *
 * Plan 13-14 adds `probe.combat` (values and a lock flag from the player's
 * combat state, never an entity id) and the hook member `spawnTestShooter`.
 * Plan 14-18 adds the hook member `spawnTestFlyers` (three scripted flying NPCs).
 * Plan 17-10 adds `spawnTestAttacker` (one Viper that attacks the player and fires).
 * Plan 21-16 adds `spawnTestAnarchy` (one inert ship of every catalogue record).
 * Plan 24-17 adds `spawnTestPods` (cargo pods at rest ahead of the scoop).
 * Plan 32-04 adds `spawnTestCapsules` (escape capsules at rest ahead of the player).
 * Plan 35-08 adds `launchTestMissile` (a missile launch), in the test bundles only.
 * Plan 35-22 adds `stageTestBursts` and `missileCounts` beside it, there only too.
 */

import type * as THREE from "three";
import {
  capacityPodsFor,
  holdPodsUsed,
  unloadCargoPods,
} from "../../sim/economy/cargo.js";
import type { HoldPod } from "../../sim/economy/cargo.js";
import type { FlightState } from "../../sim/flight/state.js";
import type { Vec3 } from "../../sim/math.js";
import { SINGLE_INSTANCE_KEYS } from "../../sim/player/outfitting.js";
import { MAX_EQUIPMENT_KEYS, setCredits } from "../../sim/player/profile.js";
import type { PlayerProfile } from "../../sim/player/profile.js";
import {
  TEST_SHOOTER_KEY,
  spawnTestAnarchy,
  spawnTestAttacker,
  spawnTestCapsules,
  spawnTestFlyers,
  spawnTestPods,
  spawnTestShooter,
} from "../../sim/ai/test-spawn.js";
import { identTargetSnapshot } from "../../sim/combat/ident.js";
import { portQuaternion } from "../../sim/dock/port-frame.js";
import { hashWorld } from "../../sim/world/serialize.js";
import { doppelgangerAlive } from "../../sim/world/doppelganger.js";
import { liveEntityCount } from "../../sim/world/world.js";
import { maxRelativeMagnitude } from "../../render/sync.js";
import { frameCounts } from "../../render/frame-counters.js";
import type { MessageQueue } from "../../render/hud/messages.js";
import { createTestHook, readMemory } from "../probe.js";
import type {
  WegoliteProbe,
  WegoliteSaveProbe,
  WegoliteSimTestHook,
} from "../probe.js";
import type { LaunchSequence } from "../launch-sequence.js";
import type { RedrawGate } from "../redraw-gate.js";
import type { SceneManager } from "../scene-manager.js";
import type { SessionState } from "./context.js";
import {
  countMissilesForTest,
  launchMissileForTest,
  stageBurstsForTest,
} from "./missile-launch-seam.js";
import { testFlyerRecords } from "./traffic.js";

/**
 * Whether the bundle carries the browser tests' missile launch (Phase 35, plan
 * 35-08), replaced by a literal at build time: `false` in every deployed bundle
 * (vite.config.ts), so the hook member and the seam fold away, and `true` in
 * the browser-test bundles (vite.e2e.config.ts, vite.seams.config.ts) and under
 * Vitest (vitest.config.ts).
 */
declare const __WEGOLITE_MISSILE_LAUNCH__: boolean;

/** What the publisher calls outside the probe. */
export interface ProbePublisherDeps {
  readonly probe: WegoliteProbe;
  readonly renderer: THREE.WebGLRenderer;
  readonly scenes: Pick<SceneManager, "quality">;
  readonly saveProbe: WegoliteSaveProbe;
  readonly redrawGate: RedrawGate;
  readonly messages: MessageQueue;
  /** Commit an accepted profile change (refresh the station, notify the seam). */
  readonly commitProfile: (next: PlayerProfile) => boolean;
  /** The two scene operations the `?test=1` hook drives. */
  readonly swapSystem: () => Promise<void>;
  readonly disposeSystem: () => void;
  /** The `?test=1` calibration card (plan 22.3-14), owned by the session's card host. */
  readonly showCalibrationCard: (distance: number | null) => void;
  /**
   * The sim driver's `advanceTicks`, late-bound by the facade so construction
   * order never matters. The driver owns the refusal rule.
   */
  readonly advanceTicks: (n: number) => number;
  /** The launch pre-roll timer, published as `launch.preRolling` (quick 261118-os8). */
  readonly launchSequence: Pick<
    LaunchSequence,
    "preRolling" | "preRollElapsed"
  >;
}

export interface ProbePublisher {
  /** Publish the per-frame probe fields from the live session. */
  updateProbe: () => void;
  /** Point the `?test=1` hook at `activeState`; boot and every in-session Load. */
  bindTestHook: (activeState: FlightState) => void;
  /**
   * Record a `?test=1` live-state mutation: taint the profile and request a
   * redraw. The hook's mutate callback is this function itself.
   */
  markHookMutation: () => void;
  /** Publish the live economy and station probes. */
  syncEconomyProbe: () => void;
  /** Publish the save bookkeeping into the save probe. */
  syncSaveProbe: () => void;
  /** Remove the hook, save and Save/Load screen probes from the page object. */
  withdrawProbe: () => void;
}

/** The hold of a session without a combat state: no pods. */
const NO_HELD_PODS: readonly HoldPod[] = [];

export function toTuple(position: Vec3): [number, number, number] {
  return [position.x, position.y, position.z];
}

export function createProbePublisher(
  ctx: SessionState,
  deps: ProbePublisherDeps,
): ProbePublisher {
  const {
    probe,
    renderer,
    scenes,
    saveProbe,
    redrawGate,
    messages,
    commitProfile,
    swapSystem,
    disposeSystem,
    showCalibrationCard,
    advanceTicks,
    launchSequence,
  } = deps;

  function syncEconomyProbe(): void {
    const currentMarket = ctx.core.market;
    if (currentMarket === undefined || ctx.core.marketSeed === undefined)
      return;
    const pendingProbe =
      ctx.station.stationPending === null
        ? null
        : "kind" in ctx.station.stationPending
          ? { kind: "fit" as const, key: ctx.station.stationPending.key }
          : { kind: "trade" as const, key: ctx.station.stationPending.key };
    // D-01: in flight the manifest keeps only the safe and the rest rides in
    // the combat state's pods; `cargo` and `holdPods` publish the hold as
    // docking will merge it (identical to the manifest while docked, when the
    // hold is empty), and `pods` copies the list in order (review round 1
    // finding 3; T-24-29: fresh objects, never an alias).
    const combat = ctx.core.combat;
    const hold = combat === undefined ? NO_HELD_PODS : combat.hold;
    probe.economy = {
      credits: ctx.core.profile.credits,
      cargo: { ...unloadCargoPods(ctx.core.profile.cargo, hold) },
      marketSeed: ctx.core.marketSeed,
      marketSystemId: currentMarket.systemId,
      market: currentMarket.goods.map((good) => ({
        key: good.key,
        price: good.price,
        stock: good.stock,
      })),
      fuel: ctx.core.profile.fuel,
      missiles: ctx.core.profile.missiles.length,
      passengerBerths: ctx.core.profile.passengerBerths,
      holdPods:
        hold.length +
        holdPodsUsed(ctx.core.profile.cargo, ctx.core.commodityUnits),
      capacityPods: capacityPodsFor(
        ctx.core.profile.equipment,
        ctx.core.profile.passengerBerths,
      ),
      lastTrade: ctx.station.lastTrade,
      damagedEquipment: [...ctx.core.profile.damagedEquipment],
      pods: hold.map((pod) => ({
        commodity: pod.commodity,
        amount: pod.amount,
      })),
    };
    probe.station = {
      open: ctx.core.state?.mode === "docked",
      screen: ctx.station.stationScreen,
      selectedKey: ctx.station.stationSelection,
      page: ctx.station.stationPage,
      pending: pendingProbe,
      message: ctx.station.stationMessage,
    };
  }

  /**
   * The one place a `?test=1` live-state mutation is recorded: the profile is
   * tainted (autosave refuses a tainted profile) and a redraw is requested. The
   * hook's mutate callback and the sim driver's `advanceTicks` both call it.
   */
  function markHookMutation(): void {
    ctx.runtime.testTainted = true;
    // The hook moved the live state under a possibly quiet loop.
    redrawGate.request();
  }

  /**
   * The world hash, read on demand from the live state and the live lifecycle
   * world (G-8: nothing captured). It is a read: no taint, no redraw request.
   * A stale hook (menu mode, or after dispose) gets the `""` sentinel rather
   * than a TypeError from `hashWorld`.
   */
  function worldHash(): string {
    const liveState = ctx.core.state;
    if (liveState === undefined || ctx.runtime.disposed) return "";
    return hashWorld(
      liveState,
      ctx.core.worldLifecycle?.world,
      ctx.core.combat,
    );
  }

  /**
   * The hook's shooter seam (CBT-07): one firing Viper 1,500 m ahead of the
   * player, in the live world. It needs a ship in flight, a live world and the
   * loaded traffic content (traffic on); anything else returns false and
   * changes nothing, taint included. The session is tainted before the world is
   * touched, so no autosave can make the spawned ship durable (T-13-27).
   *
   * `cargo` (Phase 16, D16-09) is the optional cargo capsule count, so a kill
   * of the shooter releases pods. The page may pass anything: after the taint,
   * a defined value that is not a number returns false with nothing spawned,
   * and a number is handed to the sim, whose `spawnEntity` accepts an integer
   * 0 to `MAX_ENTITY_CARGO` and refuses anything else (false, nothing spawned).
   * Absent, the spawn is exactly the Phase 15 one.
   */
  function spawnShooter(cargo?: unknown): boolean {
    const liveState = ctx.core.state;
    if (
      liveState === undefined ||
      ctx.runtime.disposed ||
      liveState.mode !== "inFlight"
    ) {
      return false;
    }
    const world = ctx.core.worldLifecycle?.world;
    const record = ctx.core.npcTraffic?.records.find(
      (candidate) => candidate.key === TEST_SHOOTER_KEY,
    );
    if (world === undefined || record === undefined) return false;
    markHookMutation();
    if (cargo === undefined) {
      return spawnTestShooter(world, liveState, record, liveState.tick);
    }
    if (typeof cargo !== "number") return false;
    return spawnTestShooter(world, liveState, record, liveState.tick, cargo);
  }

  /**
   * The hook's attacking-NPC seam (Phase 17, D-02): one Viper 3,000 m ahead of
   * the player that attacks it with Phase 14's attack behaviours and fires
   * through the NPC fire gate. For manual checks and UAT only; no browser spec.
   * It needs a ship in flight, a live world and the loaded traffic content with
   * the Viper; anything else returns false and changes nothing, taint included.
   * The session is tainted before the world is touched, so no autosave can make
   * the attacker durable (T-17-24).
   */
  function spawnAttacker(): boolean {
    const liveState = ctx.core.state;
    if (
      liveState === undefined ||
      ctx.runtime.disposed ||
      liveState.mode !== "inFlight"
    ) {
      return false;
    }
    const world = ctx.core.worldLifecycle?.world;
    const record = ctx.core.npcTraffic?.records.find(
      (candidate) => candidate.key === TEST_SHOOTER_KEY,
    );
    if (world === undefined || record === undefined) return false;
    markHookMutation();
    return spawnTestAttacker(world, liveState, record, liveState.tick);
  }

  /**
   * The hook's flying-NPC seam (WORLD-07, plan 14-18): a Shuttle flying to the
   * station, a Viper intercepting the player and an Adder fleeing it, 3,000 m
   * from the player. It needs a ship in flight, a live world, the layout and the
   * loaded traffic content with the three hulls; anything else returns false and
   * changes nothing, taint included. The session is tainted before the world is
   * touched, so no autosave can make a spawned ship durable (T-14-29). If the
   * sim spawner still refuses after it spawned a ship, the earlier ship stays,
   * the hook returns false and the session stays tainted.
   */
  function spawnFlyers(): boolean {
    const liveState = ctx.core.state;
    const liveLayout = ctx.core.layout;
    if (
      liveState === undefined ||
      liveLayout === undefined ||
      ctx.runtime.disposed ||
      liveState.mode !== "inFlight"
    ) {
      return false;
    }
    const world = ctx.core.worldLifecycle?.world;
    const traffic = ctx.core.npcTraffic;
    if (world === undefined || traffic === undefined) return false;
    const records = testFlyerRecords(traffic);
    if (records === undefined) return false;
    markHookMutation();
    return spawnTestFlyers(
      world,
      liveState,
      records,
      traffic.flight,
      liveState.tick,
      liveLayout.station.position,
    );
  }

  /**
   * The hook's full-anarchy seam (plan 21-16, QUAL-09 staged): one inert ship of
   * every record of the loaded catalogue on a ring ahead of the player, for the
   * draw-call spike. It needs a ship in flight, a live world and the loaded
   * traffic content; anything else returns false and changes nothing, taint
   * included. The session is tainted before the world is touched, so no
   * autosave can make a spawned ship durable. The sim spawner is all or nothing:
   * with no room for every ship it returns false and spawns none. If the sim
   * spawner refuses (no room, no valid record), nothing is spawned, but the
   * session stays tainted.
   */
  function spawnAnarchy(): boolean {
    const liveState = ctx.core.state;
    if (
      liveState === undefined ||
      ctx.runtime.disposed ||
      liveState.mode !== "inFlight"
    ) {
      return false;
    }
    const world = ctx.core.worldLifecycle?.world;
    const traffic = ctx.core.npcTraffic;
    if (world === undefined || traffic === undefined) return false;
    markHookMutation();
    return spawnTestAnarchy(world, liveState, traffic.records, liveState.tick);
  }

  /**
   * The hook's cargo pod seam (plan 24-17, CBT-11): `count` pods of 1 t of Food
   * at rest ahead of the player's scoop. It needs a ship in flight, a live world
   * and the pod model, which loads with the traffic content; anything else
   * returns false and changes nothing, taint included. The session is tainted
   * before the world is touched, so no autosave can make a pod durable.
   *
   * The page may pass anything as `count`: after the taint, a defined value that
   * is not a number returns false, and a number is handed to the sim, which
   * accepts an integer 1 to `MAX_TEST_PODS` and spawns all the pods or none.
   */
  function spawnPods(count?: unknown): boolean {
    const liveState = ctx.core.state;
    if (
      liveState === undefined ||
      ctx.runtime.disposed ||
      liveState.mode !== "inFlight"
    ) {
      return false;
    }
    const world = ctx.core.worldLifecycle?.world;
    const pod = ctx.core.npcTraffic?.debris?.pod;
    if (world === undefined || pod === undefined) return false;
    markHookMutation();
    if (count !== undefined && typeof count !== "number") return false;
    return spawnTestPods(world, liveState, pod, liveState.tick, count);
  }

  /**
   * The hook's escape capsule seam (plan 32-04, AI-17): `count` capsules at rest
   * ahead of the player on the scoop line or the nose line, with the fixed test
   * crews and no AI. It needs a ship in flight, a live world and the capsule
   * model, which loads with the traffic content; anything else returns false
   * and changes nothing, taint included. The session is tainted before the
   * world is touched, so no autosave can make a capsule durable.
   *
   * The page may pass anything: after the taint, a defined `count` that is not
   * a number or a defined `line` other than `"scoop"` or `"nose"` returns
   * false; the sim accepts an integer 1 to `MAX_TEST_PODS` and spawns all the
   * capsules or none.
   */
  function spawnCapsules(count?: unknown, line?: unknown): boolean {
    const liveState = ctx.core.state;
    if (
      liveState === undefined ||
      ctx.runtime.disposed ||
      liveState.mode !== "inFlight"
    ) {
      return false;
    }
    const world = ctx.core.worldLifecycle?.world;
    const model = ctx.core.npcTraffic?.debris?.capsule;
    if (world === undefined || model === undefined) return false;
    markHookMutation();
    if (count !== undefined && typeof count !== "number") return false;
    if (line !== undefined && line !== "scoop" && line !== "nose") return false;
    return spawnTestCapsules(
      world,
      liveState,
      model,
      liveState.tick,
      count,
      line,
    );
  }

  /** The sim members of the hook, bound at call time (G-8). */
  const simHook: WegoliteSimTestHook = {
    worldHash,
    advanceTicks: (n) => advanceTicks(n),
    spawnTestShooter: spawnShooter,
    spawnTestFlyers: spawnFlyers,
    spawnTestAttacker: spawnAttacker,
    spawnTestAnarchy: spawnAnarchy,
    spawnTestPods: spawnPods,
    spawnTestCapsules: spawnCapsules,
  };

  // The hook's missile launch (plan 35-08): one launch between any two ships,
  // served by the next world step. It needs a ship in flight, a live world and
  // the warhead table, which loads with the traffic content; anything else
  // returns false and changes nothing, taint included. While the player is
  // docked the world is not stepped, so a request made then would stay queued.
  // The session is tainted before the world is touched, so no autosave can keep
  // a missile. The seam checks the request, which may be anything.
  if (__WEGOLITE_MISSILE_LAUNCH__) {
    simHook.launchTestMissile = (request) => {
      const liveState = ctx.core.state;
      if (
        liveState === undefined ||
        ctx.runtime.disposed ||
        liveState.mode !== "inFlight"
      ) {
        return false;
      }
      const world = ctx.core.worldLifecycle?.world;
      if (world === undefined || ctx.core.npcTraffic?.warheads === undefined) {
        return false;
      }
      markHookMutation();
      return launchMissileForTest(world, liveState, request);
    };
    // Missile bursts before the player (plan 35-22), through the scene's own
    // layer. The world is only required, never touched; the taint and the
    // redraw are the ones of every other member that changes something.
    simHook.stageTestBursts = (look, offsets) => {
      const liveState = ctx.core.state;
      if (
        liveState === undefined ||
        ctx.runtime.disposed ||
        liveState.mode !== "inFlight"
      ) {
        return false;
      }
      const scene = ctx.core.scene;
      if (ctx.core.worldLifecycle?.world === undefined || scene === undefined) {
        return false;
      }
      markHookMutation();
      return stageBurstsForTest(scene, liveState, look, offsets);
    };
    // A read, like the world hash: no taint, no redraw request.
    simHook.missileCounts = () => {
      const world = ctx.core.worldLifecycle?.world;
      const scene = ctx.core.scene;
      if (world === undefined || scene === undefined || ctx.runtime.disposed) {
        return null;
      }
      return countMissilesForTest(world, scene);
    };
  }

  /**
   * Point the `?test=1` hook at `activeState`. Called at boot and after every
   * in-session Load, so a hook never mutates a replaced state object (G-8).
   */
  function bindTestHook(activeState: FlightState): void {
    probe.test = createTestHook(
      activeState,
      {
        swapSystem,
        disposeSystem,
        showCalibrationCard,
        renderFrames: () => ({
          drawn: frameCounts(renderer).renders,
          threeFrames: renderer.info.render.frame,
        }),
      },
      markHookMutation,
      {
        setCredits: applyTestCredits,
        grantEquipment: applyTestEquipment,
      },
      simHook,
    );
  }

  /** `?test=1` seam: replace the balance; never persisted by the hook itself. */
  function applyTestCredits(credits: number): boolean {
    return commitProfile(setCredits(ctx.core.profile, credits));
  }

  /**
   * `?test=1` seam: grant only a key the validated catalogue knows and that is
   * held at most once (`SINGLE_INSTANCE_KEYS`), so no laser and no key outside
   * the save's allow-list ever enters `equipment` (CONTEXT D-03, Pitfall 13).
   * That is the eight single-instance keys F3 sells, the escape pod among
   * them since Phase 31, so a granted key that takes internal damage has its
   * repair row. A damaged key is refused, and both lists count against the 64-key
   * bound, so the hook cannot build a profile the save would refuse.
   */
  function applyTestEquipment(key: string): boolean {
    const catalogue = ctx.core.equipmentCatalogue;
    if (catalogue === undefined) return false;
    if (catalogue.every((item) => item.key !== key)) return false;
    if (!SINGLE_INSTANCE_KEYS.has(key)) return false;
    if (ctx.core.profile.damagedEquipment.includes(key)) return false;
    if (ctx.core.profile.equipment.includes(key)) return false;
    if (
      ctx.core.profile.equipment.length +
        ctx.core.profile.damagedEquipment.length >=
      MAX_EQUIPMENT_KEYS
    ) {
      return false;
    }
    return commitProfile({
      ...ctx.core.profile,
      equipment: [...ctx.core.profile.equipment, key],
    });
  }

  function syncSaveProbe(): void {
    saveProbe.status = ctx.save.saveStatus;
    saveProbe.attempts = ctx.save.saveAttempts;
    saveProbe.writes = ctx.save.saveWrites;
    saveProbe.committed = ctx.save.saveCommitted;
    // D-23: the probe reports the last COMMITTED revision, never the one a
    // queued write merely requested.
    saveProbe.revision = ctx.save.saveCommittedRevision;
    saveProbe.lastClock = ctx.save.saveLastClock;
    saveProbe.skipReason = ctx.save.saveSkipReason;
    saveProbe.unavailable = ctx.save.saveUnavailable;
    saveProbe.notice = ctx.save.saveScreenNotice;
  }

  /**
   * Whether the stored hold differs from the published `economy.pods` (review
   * round 4 R4-3): a different length, or a different commodity or amount at
   * any index. A plain loop, so an unchanged hold allocates nothing per frame.
   * An economy not yet published counts as no difference (R5-12):
   * `syncEconomyProbe` would publish nothing without a market anyway.
   */
  function heldPodsChanged(): boolean {
    const published = probe.economy?.pods;
    if (published === undefined) return false;
    const combat = ctx.core.combat;
    const hold = combat === undefined ? NO_HELD_PODS : combat.hold;
    if (hold.length !== published.length) return true;
    for (let i = 0; i < hold.length; i += 1) {
      const pod = hold[i];
      const shown = published[i];
      if (
        pod === undefined ||
        shown === undefined ||
        pod.commodity !== shown.commodity ||
        pod.amount !== shown.amount
      ) {
        return true;
      }
    }
    return false;
  }

  function updateProbe(): void {
    // R4-3: in flight the hold changes without a profile commit (cargo damage,
    // and later the jettison, the rotation and the scoop), so the economy probe
    // follows the hold here, every frame, only when it changed.
    if (ctx.core.state?.mode === "inFlight" && heldPodsChanged()) {
      syncEconomyProbe();
    }
    const counts = frameCounts(renderer);
    probe.calls = counts.calls;
    probe.triangles = counts.triangles;
    probe.renders = counts.renders;
    probe.memory = readMemory(renderer);
    probe.paused = ctx.runtime.paused;
    // DEATH-01: the death is published only while the session is latched game
    // over, a copy of the cause (a key string, never an entity id).
    const deathCause = ctx.runtime.gameOverCause;
    if (ctx.runtime.gameOver && deathCause !== undefined) {
      probe.death = {
        dead: true,
        cause: {
          damage: deathCause.damage,
          ...(deathCause.culprit === undefined
            ? {}
            : { culprit: deathCause.culprit }),
          ...(deathCause.missile === undefined
            ? {}
            : { missile: deathCause.missile }),
        },
      };
    } else {
      delete probe.death;
    }
    probe.systemId = ctx.core.system.id;
    probe.quality = scenes.quality();
    probe.atmosphere = ctx.core.scene?.planet.atmosphere !== undefined;
    probe.nebulae = ctx.core.scene?.nebulae?.quadCount ?? 0;
    probe.chart = {
      open: ctx.chart.chartOpen,
      camera: {
        centre: {
          x: ctx.chart.chartCamera.centre.x,
          y: ctx.chart.chartCamera.centre.y,
        },
        spanX: ctx.chart.chartCamera.spanX,
        spanY: 2 * ctx.chart.chartCamera.spanX,
      },
      ...(ctx.core.hyperspaceTargetId === undefined
        ? {}
        : { targetId: ctx.core.hyperspaceTargetId }),
      ...(ctx.chart.chartSelectedId === undefined
        ? {}
        : { selectedId: ctx.chart.chartSelectedId }),
    };
    probe.hyperspace = {
      ...(ctx.core.hyperspaceTargetId === undefined
        ? {}
        : { targetId: ctx.core.hyperspaceTargetId }),
      countdown: ctx.core.state?.hyperspaceCountdown ?? 0,
      lastJump: ctx.core.lastJump,
      lastRefusal: ctx.core.lastRefusal,
    };
    probe.saveScreen = {
      open: ctx.save.saveScreenOpen,
      row: ctx.save.saveLoad?.selection() ?? "save",
      confirming: ctx.save.saveLoad?.isConfirming() ?? false,
      notice: ctx.save.saveScreenNotice,
    };

    const currentState = ctx.core.state;
    if (currentState !== undefined) {
      probe.mode = currentState.mode;
      probe.clock = currentState.clockSeconds;
      probe.flightTime = currentState.flightTime;
      probe.position = toTuple(currentState.position);
      probe.orientation = [
        currentState.orientation.w,
        currentState.orientation.x,
        currentState.orientation.y,
        currentState.orientation.z,
      ];
      probe.speed = currentState.speed;
      probe.angular = {
        pitch: currentState.pitchRate,
        roll: currentState.rollRate,
      };
      probe.torus = {
        engaged: currentState.torus.engaged,
        factor: currentState.torus.factor,
        massLocked: currentState.torus.massLocked,
      };
      probe.launch = {
        count: currentState.launchCount,
        elapsed: currentState.launchElapsed,
        seen: ctx.core.launchSeen,
        // Quick 261118-os8: the presentation pre-roll; `mode` stays the sim's.
        preRolling: launchSequence.preRolling,
        preRollElapsed: launchSequence.preRollElapsed,
      };
      probe.dock = {
        dockCount: currentState.dockCount,
        scrapeCount: currentState.scrapeTicks,
        bounceCount: currentState.bounceCount,
        shake: ctx.core.dockFeedback.shakeStrength(currentState.flightTime),
        flash: ctx.core.dockFeedback.flashAlpha(currentState.flightTime),
        outcome: currentState.mode === "docked" ? "docked" : "inFlight",
        lastClockDelta: ctx.core.lastDockClockDelta,
      };
      // Plan 08-16: a fresh plain object of primitives, so no property is a
      // reference into the world, and no hash is computed per frame.
      const lifecycle = ctx.core.worldLifecycle;
      probe.sim = {
        tick: currentState.tick,
        epoch: lifecycle?.epoch ?? 0,
        entities:
          lifecycle?.world === undefined ? 0 : liveEntityCount(lifecycle.world),
        worldLive: lifecycle?.world !== undefined,
        traffic: ctx.runtime.testFlags.traffic,
        clock: ctx.runtime.testFlags.manualClock ? "manual" : "realtime",
        aiFaults: ctx.runtime.aiFaults,
        doppelganger:
          lifecycle?.world !== undefined &&
          doppelgangerAlive(lifecycle.world, currentState),
      };
    } else {
      delete probe.sim;
    }

    // Plan 13-14: values only. The lock is a flag: the locked entity's id never
    // leaves the sim (T-13-28, tests/guards/entity-id-scope.test.ts).
    const combat = ctx.core.combat;
    if (combat !== undefined) {
      probe.combat = {
        view: combat.view,
        fwdShield: combat.fwdShield,
        aftShield: combat.aftShield,
        energy: combat.energy,
        laserTemp: combat.laserTemp[combat.view],
        cabinTemp: combat.cabinTemp,
        identLocked:
          identTargetSnapshot(
            combat,
            ctx.core.worldLifecycle?.world,
            ctx.core.layout,
          ) !== undefined,
      };
    } else {
      delete probe.combat;
    }

    if (probe.test !== undefined) probe.test.tainted = ctx.runtime.testTainted;
    // G-8: the queue depth is published so a proof can read a queued message
    // before and after an in-session Load.
    probe.messages = messages.size;

    const currentLayout = ctx.core.layout;
    const currentScene = ctx.core.scene;
    if (currentLayout !== undefined && currentScene !== undefined) {
      probe.bodies = [
        currentScene.planet.mesh.name,
        currentScene.sun.sun.name,
        currentScene.starfield.name,
        currentScene.station.root.name,
        currentScene.ship.name,
        currentScene.navBuoy.name,
        currentScene.witchpoint.name,
      ];
      probe.shipVisible = currentScene.ship.visible;
      probe.dust = {
        active: currentScene.dust.active,
        count: currentScene.dust.count,
      };
      const stationQuat = portQuaternion(
        currentLayout,
        currentState?.stationAngle ?? 0,
      );
      probe.world = {
        planet: toTuple(currentLayout.planet.position),
        sun: toTuple(currentLayout.sun.position),
        station: toTuple(currentLayout.station.position),
        stationKind: currentLayout.stationKind,
        // The render's own fact (null while the body is meshless), never the
        // session's: the browser proof of "the model is drawn" waits on it.
        stationModel: currentScene.station.modelKind ?? null,
        stationFlashers: currentScene.station.flasherCount,
        // The police lights of the last drawn frame (plan 25-17).
        npcFlashers: currentScene.npcFlashers.count,
        // The overlay's current alpha (plan 22.3-16): the render's own fact.
        sunGlare: currentScene.sun.glareAlpha,
        // The star-glare overlay's current alpha (plan 28-08), likewise.
        starGlare: currentScene.sun.starGlareAlpha,
        stationOrientation: [
          stationQuat.w,
          stationQuat.x,
          stationQuat.y,
          stationQuat.z,
        ],
        navBuoy: toTuple(currentLayout.navBuoy.position),
        witchpoint: toTuple(currentLayout.witchpoint.position),
        maxRelativeMagnitude: maxRelativeMagnitude(currentScene),
      };
    }

    const currentHud = ctx.runtime.hud;
    if (currentHud !== undefined) {
      const model = ctx.core.lastModel;
      probe.hud = {
        drawn: currentHud.drawn,
        elements: [...currentHud.elements],
        designScale: currentHud.designScale,
        letterbox: [currentHud.letterbox[0], currentHud.letterbox[1]],
        lift: currentHud.lift,
        contacts:
          model === undefined
            ? []
            : model.contacts
                .filter((contact) => contact.visible)
                .map((contact) => contact.id),
        contactKinds:
          model === undefined
            ? []
            : model.contacts
                .filter((contact) => contact.visible)
                .map((contact) => contact.kind),
        compass:
          model === undefined
            ? { target: "planet", forward: false, blip: false }
            : {
                target: model.compass.target,
                forward: model.compass.forward,
                blip: model.compass.blip,
              },
        aegis: model === undefined ? "none" : model.aegis,
        scoop: model === undefined ? "none" : model.scoop.status,
        message: model === undefined ? "" : model.message,
        messageRows:
          model === undefined ? [] : model.messageRows.map((row) => row.text),
        fuelText: model === undefined ? "" : model.fuelText,
        fuel: model === undefined ? 0 : model.bars.fuel,
        shieldFwd: model === undefined ? 0 : model.bars.shieldFwd,
        shieldAft: model === undefined ? 0 : model.bars.shieldAft,
        // A new array, so the probe never aliases the drawn model's banks.
        energyBanks:
          model === undefined
            ? [0, 0, 0, 0]
            : [
                model.bars.energyBanks[0],
                model.bars.energyBanks[1],
                model.bars.energyBanks[2],
                model.bars.energyBanks[3],
              ],
        hyperspaceTarget: model === undefined ? "" : model.hyperspaceTarget,
        bounds: currentHud.bounds,
      };
    }

    probe.hints =
      ctx.runtime.hints === undefined ? [] : [...ctx.runtime.hints.seen];
  }

  function withdrawProbe(): void {
    delete probe.sim;
    delete probe.combat;
    delete probe.test;
    delete probe.save;
    delete probe.saveScreen;
  }

  return {
    updateProbe,
    bindTestHook,
    markHookMutation,
    syncEconomyProbe,
    syncSaveProbe,
    withdrawProbe,
  };
}

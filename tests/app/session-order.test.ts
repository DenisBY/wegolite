// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The event router's pinned order and routing table (Phase 8, D-12 step 8,
 * review 10b4108 L251 and Round 2 review 820a435 L69).
 *
 * Node only. Part one pins `EVENT_SUBSCRIBER_ORDER` and the declarative
 * `EVENT_KIND_SUBSCRIBER` table, written out literally so a drive-by edit fails
 * here. Part two drives the real subscribers with recording collaborator doubles
 * and asserts, for eight characterized arms, the side-effect sequence the arm
 * had before the move (collaborator calls and context writes, in order), the
 * emission order across a multi-event sequence, and that an unknown kind passes
 * through harmlessly.
 *
 * Indexing the table with a `SimEvent` kind would compile against 14 kinds and
 * fail once plan 08-11 widens the union, so this file indexes it only through
 * `ROUTED_EVENT_KINDS` (typed `RoutedKind`) or after `isRoutedKind`.
 *
 * The last describe pins the frame shell's phase order (Phase 8, D-12 step 9,
 * RESEARCH Pattern 1): the drains, the two freeze branches, the station
 * actions, the sim driver and the single gated render.
 */

import { readFileSync } from "node:fs";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createCombatMessageTimes,
  createSessionState,
} from "../../src/app/session/context.js";
import type { SessionState } from "../../src/app/session/context.js";
import { createFrameLoop } from "../../src/app/session/frame-loop.js";
import { parseTestFlags } from "../../src/app/session/test-flags.js";
import {
  EVENT_KIND_SUBSCRIBER,
  EVENT_SUBSCRIBER_ORDER,
  IDENT_LOCKED_TEMPLATE,
  ROUTED_EVENT_KINDS,
  createDockFeedbackFlow,
  createEventRouter,
  createHudMessages,
  createHyperspaceFlow,
  createStationFlow,
  formatIdentLocked,
  isRoutedKind,
} from "../../src/app/session/event-router.js";
import type {
  EventRouterSubscribers,
  RoutedKind,
  SubscriberName,
} from "../../src/app/session/event-router.js";
import type { DockFeedback } from "../../src/app/dock-feedback.js";
import { createJettisonGuardState } from "../../src/app/jettison-guard.js";
import {
  createLaunchGuardState,
  launchWarningText,
  stepLaunchGuard,
} from "../../src/app/launch-guard.js";
import type { LaunchGuardState } from "../../src/app/launch-guard.js";
import { trafficContent } from "../../src/app/session/traffic.js";
import { NpcShipCatalogueSchema } from "../../src/content/schemas/ship-npc.js";
import type { GameLoop } from "../../src/app/game-loop.js";
import type { ActionId } from "../../src/input/actions.js";
import type { KeyboardInputSource } from "../../src/input/keyboard.js";
import { createPlayerCombatState } from "../../src/sim/combat/state.js";
import type { Command } from "../../src/sim/commands.js";
import type { SettingsV1 } from "../../src/settings/schema.js";
import type { SystemScene } from "../../src/render/system-scene.js";
import { RESERVED_EVENT_KINDS } from "../../src/sim/events.js";
import type { SimEvent } from "../../src/sim/events.js";
import type { WorldLifecycle } from "../../src/app/session/world-lifecycle.js";
import { createWorldLifecycle } from "../../src/app/session/world-lifecycle.js";
import { initFlightState, poseOf } from "../../src/sim/flight/state.js";
import type { FlightState } from "../../src/sim/flight/state.js";
import {
  MESSAGE_ROWS,
  createMessageQueue,
} from "../../src/render/hud/messages.js";
import { commoditiesFixture } from "../helpers/commodities.js";
import { laveFixture } from "../helpers/lave.js";

const lave = laveFixture();

/** One representative event per routed kind (an object per kind, no shared state). */
const EVENTS: Readonly<Record<RoutedKind, SimEvent>> = {
  launched: { kind: "launched" },
  launchComplete: { kind: "launchComplete" },
  docked: { kind: "docked", via: "manual", clockDelta: 1200 },
  dockDenied: { kind: "dockDenied", reason: "notInstalled" },
  torusEngaged: { kind: "torusEngaged", factor: 2 },
  torusDisengaged: { kind: "torusDisengaged", reason: "input" },
  torusRefused: { kind: "torusRefused", reason: "massLock" },
  massLockChanged: { kind: "massLockChanged", locked: true },
  bounce: { kind: "bounce", speed: 3, cause: "hull", axis: "x" },
  scrape: { kind: "scrape" },
  compassTargetChanged: { kind: "compassTargetChanged", target: "planet" },
  hyperspaceCountdownStarted: {
    kind: "hyperspaceCountdownStarted",
    destinationId: "g0-s7",
    fuelCost: 10,
    countdownSteps: 1800,
  },
  hyperspaceCountdownCancelled: {
    kind: "hyperspaceCountdownCancelled",
    destinationId: "g0-s7",
  },
  hyperspaceRefused: { kind: "hyperspaceRefused", reason: "insufficient fuel" },
  hyperspaceJumped: {
    kind: "hyperspaceJumped",
    destinationId: "g0-s7",
    clockDeltaSeconds: 576,
    fuelCost: 10,
  },
  laserRefused: { kind: "laserRefused", reason: "overheat" },
  identEngaged: { kind: "identEngaged" },
  identLocked: { kind: "identLocked", specKey: "viper" },
  identLost: { kind: "identLost" },
  identOff: { kind: "identOff", wasEngaged: true },
  laserFired: {
    kind: "laserFired",
    shooter: 101,
    playerShot: false,
    from: { x: 0, y: 0, z: 0 },
    to: { x: 0, y: 0, z: -100 },
    laserKind: "pulse",
  },
  shipDestroyed: {
    kind: "shipDestroyed",
    velocity: { x: 7, y: 8, z: 9 },
    id: 101,
    position: { x: 10, y: 20, z: 30 },
    radius: 40,
    specKey: "viper",
    killer: 100,
  },
  equipmentDamaged: { kind: "equipmentDamaged", key: "EQ_DOCK_COMP" },
  cargoDestroyed: { kind: "cargoDestroyed", commodity: "food", amount: 1 },
  playerDestroyed: {
    kind: "playerDestroyed",
    velocity: { x: 0, y: 0, z: 0 },
    position: { x: 1, y: 2, z: 3 },
    cause: { damage: "laser", culprit: "viper" },
  },
  commsMessage: {
    kind: "commsMessage",
    from: 101,
    key: "oolite-comms-surrender",
    params: {},
  },
  cargoScooped: {
    kind: "cargoScooped",
    scooper: 1,
    commodity: "food",
    amount: 1,
    holdFull: false,
  },
  podEjected: {
    kind: "podEjected",
    pod: 101,
    owner: 100,
    commodity: "food",
  },
  jettisonRefused: { kind: "jettisonRefused", reason: "torus" },
  cargoRotated: { kind: "cargoRotated", commodity: "food" },
  killRewarded: {
    kind: "killRewarded",
    decicredits: 500,
    counted: true,
    kills: 1,
  },
  fuelScooped: { kind: "fuelScooped" },
  legalStatusChanged: {
    kind: "legalStatusChanged",
    from: "clean",
    to: "offender",
  },
  aiFaulted: { kind: "aiFaulted", id: 101, site: "think" },
  wreckExploded: {
    kind: "wreckExploded",
    position: { x: 10, y: 20, z: 30 },
    radius: 20,
    specKey: "wreckage-component",
    velocity: { x: 1, y: 2, z: 3 },
  },
  escapePodLaunched: { kind: "escapePodLaunched", holdCargoLost: true },
  ejectRefused: { kind: "ejectRefused", reason: "noPod" },
  missileLaunched: {
    kind: "missileLaunched",
    missile: 102,
    shooter: 101,
    target: 103,
  },
  missileDetonated: {
    kind: "missileDetonated",
    missile: 102,
    position: { x: 0, y: 0, z: 0 },
    forward: { x: 0, y: 0, z: -1 },
  },
  missileDestroyed: {
    kind: "missileDestroyed",
    position: { x: 0, y: 0, z: 0 },
    forward: { x: 0, y: 0, z: -1 },
  },
};

describe("the pinned subscriber order and routing table", () => {
  it("dispatches in the order stationFlow, worldLifecycle, damageFlow, hudMessages, dockFeedback, hyperspaceFlow, deathFlow, aiFaultLog", () => {
    expect([...EVENT_SUBSCRIBER_ORDER]).toEqual([
      "stationFlow",
      "worldLifecycle",
      "damageFlow",
      "hudMessages",
      "dockFeedback",
      "hyperspaceFlow",
      "deathFlow",
      "aiFaultLog",
    ]);
  });

  it("maps each of the 40 routed kinds to exactly one subscriber tuple", () => {
    expect(EVENT_KIND_SUBSCRIBER).toEqual({
      launched: ["stationFlow", "worldLifecycle"],
      launchComplete: ["stationFlow"],
      docked: ["stationFlow", "worldLifecycle"],
      dockDenied: ["hudMessages"],
      torusEngaged: ["hudMessages"],
      torusDisengaged: ["hudMessages"],
      torusRefused: ["hudMessages"],
      massLockChanged: ["hudMessages"],
      bounce: ["dockFeedback"],
      scrape: ["dockFeedback"],
      compassTargetChanged: ["hudMessages"],
      hyperspaceCountdownStarted: ["hudMessages", "hyperspaceFlow"],
      hyperspaceCountdownCancelled: ["hudMessages"],
      hyperspaceRefused: ["hyperspaceFlow"],
      hyperspaceJumped: ["hyperspaceFlow"],
      laserRefused: ["hudMessages"],
      identEngaged: ["hudMessages"],
      identLocked: ["hudMessages"],
      identLost: ["hudMessages"],
      identOff: ["hudMessages"],
      laserFired: ["dockFeedback"],
      shipDestroyed: ["dockFeedback"],
      equipmentDamaged: ["damageFlow"],
      cargoDestroyed: ["damageFlow"],
      playerDestroyed: ["deathFlow"],
      commsMessage: ["hudMessages"],
      cargoScooped: ["hudMessages"],
      podEjected: ["hudMessages"],
      jettisonRefused: ["hudMessages"],
      cargoRotated: ["hudMessages"],
      killRewarded: ["damageFlow"],
      fuelScooped: ["damageFlow"],
      legalStatusChanged: ["hudMessages"],
      aiFaulted: ["aiFaultLog"],
      wreckExploded: ["dockFeedback"],
      escapePodLaunched: ["stationFlow"],
      ejectRefused: ["hudMessages"],
      missileLaunched: ["dockFeedback"],
      missileDetonated: ["dockFeedback"],
      missileDestroyed: ["dockFeedback"],
    });
    expect(ROUTED_EVENT_KINDS).toHaveLength(40);
    expect(Object.keys(EVENT_KIND_SUBSCRIBER).sort()).toEqual(
      [...ROUTED_EVENT_KINDS].sort(),
    );
    // All but three kinds have one subscriber. launched and docked have the
    // ordered pair (plan 08-15), so the world lifecycle runs after the station
    // flow; the countdown start has the HUD message first and then the
    // hyperspace subscriber's station prefetch (plan 22.1-09).
    const pairs: Readonly<Record<string, readonly string[]>> = {
      launched: ["stationFlow", "worldLifecycle"],
      docked: ["stationFlow", "worldLifecycle"],
      hyperspaceCountdownStarted: ["hudMessages", "hyperspaceFlow"],
    };
    for (const kind of ROUTED_EVENT_KINDS) {
      const pair = pairs[kind];
      if (pair !== undefined) {
        expect(EVENT_KIND_SUBSCRIBER[kind]).toEqual(pair);
      } else {
        expect(EVENT_KIND_SUBSCRIBER[kind]).toHaveLength(1);
      }
    }
  });

  it("keeps every tuple a subsequence of the dispatch order", () => {
    for (const kind of ROUTED_EVENT_KINDS) {
      const positions = EVENT_KIND_SUBSCRIBER[kind].map((name) =>
        EVENT_SUBSCRIBER_ORDER.indexOf(name),
      );
      expect(positions).toEqual([...positions].sort((a, b) => a - b));
      expect(positions.every((position) => position >= 0)).toBe(true);
    }
  });

  it("offers each of the routed kinds to exactly the subscribers its table entry names", () => {
    for (const kind of ROUTED_EVENT_KINDS) {
      const ctx = createSessionState({
        system: lave.system,
        saveStatus: "absent",
        saveSkipReason: "",
      });
      const offered: string[] = [];
      const record = (name: SubscriberName) => (event: SimEvent) => {
        offered.push(`${name}:${event.kind}`);
      };
      const router = createEventRouter(ctx, {
        stationFlow: record("stationFlow"),
        worldLifecycle: record("worldLifecycle"),
        damageFlow: record("damageFlow"),
        hudMessages: record("hudMessages"),
        dockFeedback: record("dockFeedback"),
        hyperspaceFlow: record("hyperspaceFlow"),
        deathFlow: record("deathFlow"),
        aiFaultLog: record("aiFaultLog"),
      });
      router.dispatch(EVENTS[kind]);
      expect(offered).toEqual(
        EVENT_KIND_SUBSCRIBER[kind].map((name) => `${name}:${kind}`),
      );
    }
  });

  it("reaches only stationFlow for a docked event", () => {
    const ctx = createSessionState({
      system: lave.system,
      saveStatus: "absent",
      saveSkipReason: "",
    });
    const offered: string[] = [];
    const record = (name: SubscriberName) => () => {
      offered.push(name);
    };
    createEventRouter(ctx, {
      stationFlow: record("stationFlow"),
      damageFlow: record("damageFlow"),
      hudMessages: record("hudMessages"),
      dockFeedback: record("dockFeedback"),
      hyperspaceFlow: record("hyperspaceFlow"),
      deathFlow: record("deathFlow"),
    }).dispatch(EVENTS.docked);
    expect(offered).toEqual(["stationFlow"]);
  });
});

interface Harness {
  readonly ctx: SessionState;
  readonly log: string[];
  readonly router: ReturnType<typeof createEventRouter>;
  /** The scrape-throttle and flight-time knobs the arms read. */
  readonly settings: { launchSeen: boolean };
}

/** The real subscribers wired to doubles that all append to one call log. */
function harness(): Harness {
  const ctx = createSessionState({
    system: lave.system,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  const log: string[] = [];
  ctx.core.state = initFlightState(lave.layout);
  ctx.core.state.flightTime = 12.5;
  const settings = { launchSeen: false };
  ctx.runtime.settings = settings as unknown as SettingsV1;
  ctx.runtime.input = {
    setContext: (context: string) => {
      log.push(
        `input.setContext ${context} screen=${ctx.station.stationScreen} page=${String(ctx.station.stationPage)} pending=${ctx.station.stationPending === null ? "null" : "set"} notice=${ctx.station.stationNotice} message=${ctx.station.stationMessage}`,
      );
    },
    clearAll: () => {
      log.push("input.clearAll");
    },
  } as unknown as KeyboardInputSource;
  ctx.core.dockFeedback = {
    trigger: (kind: string, time: number) => {
      log.push(`dockFeedback.trigger ${kind} ${String(time)}`);
    },
  } as unknown as DockFeedback;

  // Each post is logged with its duration in seconds (quick task 261117-pij:
  // Oolite's message rows take a per-message duration).
  const messages = {
    enqueue: (text: string, seconds: number) => {
      log.push(`messages.enqueue ${text} for ${String(seconds)}`);
    },
    clearPrevious: () => {
      log.push("messages.clearPrevious");
    },
  };
  const initialPose = ctx.core.currentPose;
  const hudCanvas = {
    get hidden(): boolean {
      return false;
    },
    set hidden(value: boolean) {
      log.push(`hudCanvas.hidden ${String(value)}`);
    },
  };
  const subscribers: EventRouterSubscribers = {
    stationFlow: createStationFlow(ctx, {
      launchSequence: {
        reset: () => {
          log.push("launchSequence.reset");
        },
        markSeen: () => {
          log.push("launchSequence.markSeen");
        },
      },
      docked: {
        show: (name: string) => {
          log.push(`docked.show ${name}`);
        },
        hide: () => {
          log.push("docked.hide");
        },
      },
      hudCanvas,
      messages,
      syncStationNav: () => {
        log.push("syncStationNav");
      },
      syncEconomyProbe: () => {
        log.push("syncEconomyProbe");
      },
      commitProfile: (next) => {
        log.push(
          `commitProfile food=${String(next.cargo.food ?? 0)} credits=${String(next.credits)}`,
        );
        if (next === ctx.core.profile) return false;
        ctx.core.profile = next;
        return true;
      },
      persistSettings: () => {
        log.push(
          `persistSettings launchSeen=${String(ctx.core.launchSeen)} settingsLaunchSeen=${String(settings.launchSeen)}`,
        );
      },
      ensureSelection: () => {
        log.push("ensureSelection");
      },
      renderStation: () => {
        log.push(`renderStation message=${ctx.station.stationMessage}`);
      },
      autosave: () => {
        log.push(
          `autosave poseSet=${String(ctx.core.currentPose !== initialPose)} clockDelta=${String(ctx.core.lastDockClockDelta)}`,
        );
      },
      closeFlightStatus: () => {
        log.push("closeFlightStatus");
        ctx.flightStatus.open = false;
        ctx.runtime.input?.setContext(ctx.flightStatus.contextBefore);
      },
      closeChart: () => {
        // The chart restores its saved context and clears the open flag.
        log.push("closeChart");
        ctx.chart.chartOpen = false;
        ctx.runtime.input?.setContext(ctx.chart.contextBeforeChart);
      },
    }),
    damageFlow: (event) => {
      log.push(`damageFlow ${event.kind}`);
    },
    hudMessages: createHudMessages({ messages }, ctx),
    dockFeedback: createDockFeedbackFlow(ctx, { messages }),
    hyperspaceFlow: createHyperspaceFlow(ctx, {
      messages,
      refusalCopy: (reason, blocker) => {
        log.push(
          `refusalCopy ${reason}${blocker === undefined ? "" : ` blocker=${blocker}`} lastRefusal=${ctx.core.lastRefusal?.reason ?? "none"}`,
        );
        return `copy:${reason}${blocker === undefined ? "" : `:${blocker}`}`;
      },
      handleHyperspaceJumped: (event) => {
        log.push(`handleHyperspaceJumped ${event.destinationId}`);
      },
      prefetchStation: (destinationId) => {
        log.push(`prefetchStation ${destinationId}`);
      },
    }),
  };
  return { ctx, log, router: createEventRouter(ctx, subscribers), settings };
}

/** Dirty station fields: the reset writes must precede the first collaborator. */
function dirtyStation(ctx: SessionState): void {
  ctx.station.stationScreen = "market";
  ctx.station.stationPending = { kind: "fit", key: "EQ_FUEL" };
  ctx.station.stationNotice = "n";
  ctx.station.stationMessage = "m";
  ctx.station.stationPage = 2;
}

const LAUNCHED = [
  "launchSequence.reset",
  "input.setContext flight screen=home page=1 pending=null notice= message=",
  "docked.hide",
  "syncStationNav",
  "hudCanvas.hidden false",
  "messages.enqueue Launching — stand by for 4",
  "syncEconomyProbe",
];

const LAUNCH_COMPLETE = [
  "launchSequence.markSeen",
  "persistSettings launchSeen=true settingsLaunchSeen=true",
  "messages.enqueue Arrows pitch and roll · W and S change speed for 4",
];

const DOCKED_MANUAL = [
  "launchSequence.reset",
  "input.setContext dockHome screen=home page=1 pending=null notice= message=",
  "docked.show Lave",
  "ensureSelection",
  "renderStation message=",
  "syncStationNav",
  "input.clearAll",
  "autosave poseSet=true clockDelta=1200",
];

describe("event arm sequences (the pre-move side-effect order)", () => {
  it("launched: station reset, flight context, overlay hidden, HUD shown, message, probe", () => {
    const { ctx, log, router } = harness();
    dirtyStation(ctx);
    router.dispatch(EVENTS.launched);
    expect(log).toEqual(LAUNCHED);
  });

  it("launchComplete: marks the timeline seen, persists the setting once, then the hint", () => {
    const { log, router } = harness();
    router.dispatch(EVENTS.launchComplete);
    expect(log).toEqual(LAUNCH_COMPLETE);
  });

  it("launchComplete: does not persist a setting that is already set", () => {
    const { log, router, settings } = harness();
    settings.launchSeen = true;
    router.dispatch(EVENTS.launchComplete);
    expect(log).toEqual([
      "launchSequence.markSeen",
      "messages.enqueue Arrows pitch and roll · W and S change speed for 4",
    ]);
  });

  it("docked (manual): station reset, dock screen, one render, held input cleared, pose, autosave last", () => {
    const { ctx, log, router } = harness();
    dirtyStation(ctx);
    router.dispatch(EVENTS.docked);
    expect(log).toEqual(DOCKED_MANUAL);
    const state = ctx.core.state;
    expect(state).toBeDefined();
    if (state === undefined) return;
    expect(ctx.core.previousPose).toEqual(poseOf(state));
    expect(ctx.core.currentPose).toBe(ctx.core.previousPose);
  });

  it("docked (computer): announces the computer and renders a second time before the pose and autosave", () => {
    const { ctx, log, router } = harness();
    router.dispatch({ kind: "docked", via: "computer", clockDelta: 1200 });
    expect(log).toEqual([
      "launchSequence.reset",
      "input.setContext dockHome screen=home page=1 pending=null notice= message=",
      "docked.show Lave",
      "ensureSelection",
      "renderStation message=",
      "syncStationNav",
      "messages.enqueue Docking computers engaged for 4.5",
      "renderStation message=Docking computers engaged",
      "input.clearAll",
      "autosave poseSet=true clockDelta=1200",
    ]);
    expect(ctx.station.stationMessage).toBe("Docking computers engaged");
  });

  it("docked (escape pod): shows the rescue line and renders a second time before the pose and autosave (D-07)", () => {
    const { ctx, log, router } = harness();
    router.dispatch({ kind: "escapePodLaunched", holdCargoLost: true });
    log.length = 0;
    router.dispatch({ kind: "docked", via: "escapePod", clockDelta: 259_200 });
    expect(log).toEqual([
      "launchSequence.reset",
      "input.setContext dockHome screen=home page=1 pending=null notice= message=",
      "docked.show Lave",
      "ensureSelection",
      "renderStation message=",
      "syncStationNav",
      "messages.enqueue Rescued after 3 days. Escape pod and hold cargo lost. for 4",
      "renderStation message=Rescued after 3 days. Escape pod and hold cargo lost.",
      "input.clearAll",
      "autosave poseSet=true clockDelta=259200",
    ]);
    expect(ctx.station.stationMessage).toBe(
      "Rescued after 3 days. Escape pod and hold cargo lost.",
    );
  });

  it("docked (escape pod) after an eject that emptied no hold cargo: the rescue line names only the pod (D-07)", () => {
    const { ctx, router } = harness();
    router.dispatch({ kind: "escapePodLaunched", holdCargoLost: false });
    router.dispatch({ kind: "docked", via: "escapePod", clockDelta: 259_200 });
    expect(ctx.station.stationMessage).toBe(
      "Rescued after 3 days. Escape pod lost.",
    );
  });

  it("docked with a pod and a fine due: the hold is unloaded, the fine charged, the station rendered, the autosave last (LAW-02)", () => {
    const { ctx, log, router } = harness();
    const combat = createPlayerCombatState();
    combat.hold = [{ commodity: "food", amount: 1 }];
    combat.standing.legalStatus = 7;
    combat.markedForFines = true;
    ctx.core.combat = combat;
    ctx.core.profile = { ...ctx.core.profile, credits: 10_000 };
    router.dispatch(EVENTS.docked);
    expect(log).toEqual([
      "commitProfile food=1 credits=10000",
      "commitProfile food=1 credits=6500",
      ...DOCKED_MANUAL,
    ]);
  });

  it("docked behind an open chart: the chart closes first, so the final input context is dockHome (WORLD-11)", () => {
    const { ctx, log, router } = harness();
    ctx.chart.chartOpen = true;
    ctx.chart.contextBeforeChart = "flight";
    router.dispatch(EVENTS.docked);
    expect(ctx.chart.chartOpen).toBe(false);
    expect(log.slice(0, 3)).toEqual([
      "closeChart",
      "input.setContext flight screen=home page=1 pending=null notice= message=",
      "launchSequence.reset",
    ]);
    const contexts = log.filter((line) => line.startsWith("input.setContext"));
    expect(contexts.at(-1)).toMatch(/^input\.setContext dockHome /);
    expect(log.slice(3)).toEqual([
      "input.setContext dockHome screen=home page=1 pending=null notice= message=",
      ...DOCKED_MANUAL.slice(2),
    ]);
  });

  it("docked behind the open status overlay: the overlay closes first, so the final input context is dockHome (Phase 24, D-07)", () => {
    const { ctx, log, router } = harness();
    ctx.flightStatus.open = true;
    router.dispatch(EVENTS.docked);
    expect(ctx.flightStatus.open).toBe(false);
    expect(log.slice(0, 3)).toEqual([
      "closeFlightStatus",
      "input.setContext flight screen=home page=1 pending=null notice= message=",
      "launchSequence.reset",
    ]);
    const contexts = log.filter((line) => line.startsWith("input.setContext"));
    expect(contexts.at(-1)).toMatch(/^input\.setContext dockHome /);
  });

  it("docked with the chart closed never closes it, and the steps keep their order (WORLD-11)", () => {
    const { ctx, log, router } = harness();
    expect(ctx.chart.chartOpen).toBe(false);
    router.dispatch(EVENTS.docked);
    expect(log).not.toContain("closeChart");
    expect(log).toEqual(DOCKED_MANUAL);
  });

  it("dockDenied: fixed copy for each reason, for Oolite's 4.5 s", () => {
    const first = harness();
    first.router.dispatch({ kind: "dockDenied", reason: "notInstalled" });
    expect(first.log).toEqual([
      "messages.enqueue No docking computer fitted for 4.5",
    ]);
    const second = harness();
    second.router.dispatch({ kind: "dockDenied", reason: "outsideAegis" });
    expect(second.log).toEqual([
      "messages.enqueue Too far from the station to engage docking computer for 4.5",
    ]);
  });

  it.each([
    {
      reason: "redAlert",
      // Oolite's autopilot-red-alert with the device's name (D-08).
      text: "Red Alert! Cannot engage docking computer.",
    },
    {
      reason: "denied",
      // Oolite's autopilot-denied (descriptions.plist:499).
      text: "Station refuses to issue docking instructions.",
    },
  ] as const)(
    "dockDenied $reason: the law's text, for Oolite's 4.5 s (LAW-03, D-08)",
    ({ reason, text }) => {
      const { log, router } = harness();
      router.dispatch({ kind: "dockDenied", reason });
      expect(log).toEqual([`messages.enqueue ${text} for 4.5`]);
    },
  );

  it("bounce: triggers the feedback envelope at the flight time, then the message", () => {
    const { log, router } = harness();
    router.dispatch(EVENTS.bounce);
    expect(log).toEqual([
      "dockFeedback.trigger bounce 12.5",
      "messages.enqueue Hull contact - roll 90 degrees and line up with the slot for 4",
    ]);
  });

  it("scrape: triggers every time, but the message at most once per simulated second", () => {
    const { ctx, log, router } = harness();
    router.dispatch(EVENTS.scrape);
    expect(log).toEqual([
      "dockFeedback.trigger scrape 12.5",
      "messages.enqueue Scrape - ease toward the centre of the slot for 4",
    ]);
    expect(ctx.core.lastScrapeMessageTime).toBe(12.5);

    log.length = 0;
    router.dispatch(EVENTS.scrape);
    expect(log).toEqual(["dockFeedback.trigger scrape 12.5"]);
  });

  it("hyperspaceRefused: records the refusal before the copy is looked up and shown", () => {
    const { ctx, log, router } = harness();
    router.dispatch(EVENTS.hyperspaceRefused);
    expect(log).toEqual([
      // Oolite clears the last message before it builds the refusal
      // (PlayerEntity.m:6552-6600).
      "messages.clearPrevious",
      "refusalCopy insufficient fuel lastRefusal=insufficient fuel",
      "messages.enqueue copy:insufficient fuel for 4.5",
    ]);
    expect(ctx.core.lastRefusal).toEqual({ reason: "insufficient fuel" });
  });

  it("hyperspaceRefused with a ship blocker: passes the blocker to the copy and stores only the reason", () => {
    const { ctx, log, router } = harness();
    router.dispatch({
      kind: "hyperspaceRefused",
      reason: "blocked",
      blocker: "ship",
    });
    expect(log).toEqual([
      // Oolite clears the last message before it builds the refusal
      // (PlayerEntity.m:6552-6600).
      "messages.clearPrevious",
      "refusalCopy blocked blocker=ship lastRefusal=blocked",
      "messages.enqueue copy:blocked:ship for 4.5",
    ]);
    // The probe shape stays `{ reason }`: the blocker never reaches it (T-12-11).
    expect(ctx.core.lastRefusal).toEqual({ reason: "blocked" });
    expect(Object.keys(ctx.core.lastRefusal ?? {})).toEqual(["reason"]);
  });

  it("hyperspaceJumped: hands the event to the arrival and does nothing else", () => {
    const { log, router } = harness();
    router.dispatch(EVENTS.hyperspaceJumped);
    expect(log).toEqual(["handleHyperspaceJumped g0-s7"]);
  });

  it("the HUD-message kinds print their fixed copy with Oolite's durations, and nothing when a mass lock begins", () => {
    const { log, router } = harness();
    router.dispatch(EVENTS.torusEngaged);
    router.dispatch(EVENTS.torusDisengaged);
    router.dispatch({ kind: "torusDisengaged", reason: "massLock" });
    router.dispatch({ kind: "torusDisengaged", reason: "toggle" });
    router.dispatch(EVENTS.torusRefused);
    router.dispatch(EVENTS.massLockChanged);
    router.dispatch({ kind: "massLockChanged", locked: false });
    router.dispatch(EVENTS.compassTargetChanged);
    router.dispatch({
      kind: "hyperspaceCountdownStarted",
      destinationId: lave.system.id,
      fuelCost: 10,
      countdownSteps: 1800,
    });
    router.dispatch({
      kind: "hyperspaceCountdownStarted",
      destinationId: "no-such-system",
      fuelCost: 10,
      countdownSteps: 1800,
    });
    router.dispatch(EVENTS.hyperspaceCountdownCancelled);
    expect(log).toEqual([
      "messages.enqueue Torus engaged at 2.0× for 4",
      "messages.enqueue Torus disengaged for 4",
      // PlayerEntity.m:2757: mass lock stops a running drive, 4.5 s.
      "messages.enqueue Hyperspeed mass-locked. for 4.5",
      "messages.enqueue Torus disengaged for 4",
      // PlayerEntityControls.m:1172: the J refusal, 1.5 s.
      "messages.enqueue Hyperspeed mass-locked. for 1.5",
      // Both massLockChanged events post nothing (Oolite has no lock-onset message).
      "messages.enqueue Compass target: planet for 4",
      // PlayerEntityControls.m:834-839: the countdown start clears the last
      // message and scrolls nothing; the countdown text is drawn in place
      // over the bottom row (Universe.m:6258-6267), known destination or not.
      // The hyperspace subscriber then asks for the destination's station
      // hull artifact (Phase 22.1, O3), whatever the destination is: the
      // lookup that may find nothing is the injected collaborator's.
      "messages.clearPrevious",
      `prefetchStation ${lave.system.id}`,
      "messages.clearPrevious",
      "prefetchStation no-such-system",
      // PlayerEntityControls.m:853-861 and 1520-1528: the cancel clears the
      // last message, then posts witch-user-abort for 3 s.
      "messages.clearPrevious",
      "messages.enqueue Hyperspace countdown cancelled for 3",
    ]);
  });

  it.each<{ when: string; event: SimEvent; lines: string[] }>([
    {
      when: "a jettison at torus speed",
      // hold-locked, 3 s (PlayerEntity.m:5930-5933).
      event: { kind: "jettisonRefused", reason: "torus" },
      lines: [
        "messages.enqueue Cargo ejection system offline (speed too high). for 3",
      ],
    },
    // A full world: Oolite has no line for it (FIDELITY E-354).
    {
      when: "a jettison into a full world",
      event: { kind: "jettisonRefused", reason: "cap" },
      lines: [],
    },
    {
      when: "a rotated hold",
      // ready-to-eject-commodity, 3 s (PlayerEntity.m:5966).
      event: { kind: "cargoRotated", commodity: "food" },
      lines: ["messages.enqueue Ready to eject Food. for 3"],
    },
  ])("posts Oolite's line, if it has one, for $when", ({ event, lines }) => {
    const { ctx, log, router } = harness();
    ctx.core.commodities = commoditiesFixture();

    router.dispatch(event);

    expect(log).toEqual(lines);
  });

  it.each([EVENTS.launched, EVENTS.docked])(
    "asks for a jettison confirmation again after $kind",
    (event) => {
      const { ctx, router } = harness();
      ctx.core.jettisonGuard = {
        held: false,
        armed: { at: 10, commodity: "Food" },
        confirmedAt: 20,
      };

      router.dispatch(event);

      expect(ctx.core.jettisonGuard).toEqual(createJettisonGuardState());
    },
  );

  it.each([EVENTS.launched, EVENTS.docked])(
    "forgets the question before a launch with restricted cargo after $kind (D-07)",
    (event) => {
      const { ctx, router } = harness();
      ctx.core.launchGuard = armedLaunchGuard();
      expect(launchWarningText(ctx.core.launchGuard)).not.toBe("");

      router.dispatch(event);

      expect(launchWarningText(ctx.core.launchGuard)).toBe("");
    },
  );

  describe("the countdown start and cancel on the real message queue (quick task 261117-u3m)", () => {
    function realQueue() {
      const ctx = createSessionState({
        system: lave.system,
        saveStatus: "absent",
        saveSkipReason: "",
      });
      ctx.core.state = initFlightState(lave.layout);
      const messages = createMessageQueue();
      const router = createEventRouter(ctx, {
        stationFlow: () => undefined,
        damageFlow: () => undefined,
        hudMessages: createHudMessages({ messages }, ctx),
        dockFeedback: () => undefined,
        hyperspaceFlow: () => undefined,
      });
      return { messages, router };
    }

    const start: SimEvent = {
      kind: "hyperspaceCountdownStarted",
      destinationId: lave.system.id,
      fuelCost: 10,
      countdownSteps: 1800,
    };

    it("a countdown start scrolls nothing and leaves the rows as they were", () => {
      const { messages, router } = realQueue();
      messages.enqueue("Torus disengaged", 4);
      const before = messages.rows(0, MESSAGE_ROWS);
      router.dispatch(start);
      expect(messages.rows(0.5, MESSAGE_ROWS).map((row) => row.text)).toEqual(
        before.map((row) => row.text),
      );
      expect(messages.size).toBe(1);
    });

    it("a cancel posts the abort on the bottom row and leaves no countdown row", () => {
      const { messages, router } = realQueue();
      messages.enqueue("Torus disengaged", 4);
      messages.rows(0, MESSAGE_ROWS);
      router.dispatch(start);
      router.dispatch(EVENTS.hyperspaceCountdownCancelled);
      const rows = messages.rows(1, MESSAGE_ROWS);
      expect(rows.at(-1)?.text).toBe("Hyperspace countdown cancelled");
      expect(rows.some((row) => row.text.startsWith("Witchspace to"))).toBe(
        false,
      );
    });

    it("start, cancel, start, cancel within 6 s shows the abort both times", () => {
      const { messages, router } = realQueue();
      router.dispatch(start);
      router.dispatch(EVENTS.hyperspaceCountdownCancelled);
      const first = messages.rows(1, MESSAGE_ROWS);
      router.dispatch(start);
      router.dispatch(EVENTS.hyperspaceCountdownCancelled);
      const second = messages.rows(2, MESSAGE_ROWS);
      expect(first.at(-1)?.text).toBe("Hyperspace countdown cancelled");
      expect(second.at(-1)?.text).toBe("Hyperspace countdown cancelled");
      expect(second.at(-2)?.text).toBe("Hyperspace countdown cancelled");
      expect(messages.size).toBe(2);
    });
  });
});

describe("a multi-event sequence", () => {
  it("is handled in emission order with no interleaving", () => {
    const { ctx, log, router } = harness();
    dirtyStation(ctx);
    for (const event of [
      EVENTS.launched,
      EVENTS.launchComplete,
      EVENTS.massLockChanged,
      EVENTS.docked,
    ]) {
      router.dispatch(event);
    }
    expect(log).toEqual([...LAUNCHED, ...LAUNCH_COMPLETE, ...DOCKED_MANUAL]);
  });
});

describe("the world lifecycle subscriber (plan 08-15)", () => {
  /** A recording lifecycle double on the same log as the station collaborators. */
  function withLifecycle(): Harness & { readonly lifecycle: WorldLifecycle } {
    const built = harness();
    built.ctx.core.marketSeed = 4321;
    const lifecycle: WorldLifecycle = {
      world: undefined,
      epoch: 0,
      begin: (seed) => {
        built.log.push(`worldLifecycle.begin ${String(seed)}`);
      },
      resume: () => {
        built.log.push("worldLifecycle.resume");
      },
      end: () => {
        built.log.push("worldLifecycle.end");
      },
      resetForRestore: () => {
        built.log.push("worldLifecycle.resetForRestore");
        return true;
      },
    };
    built.ctx.core.worldLifecycle = lifecycle;
    return { ...built, lifecycle };
  }

  it("launched: begins the world with the live market seed after every station side effect", () => {
    const { log, router } = withLifecycle();
    router.dispatch(EVENTS.launched);
    expect(log).toEqual([...LAUNCHED, "worldLifecycle.begin 4321"]);
  });

  it("docked: ends the world after every station side effect, the autosave included", () => {
    const { log, router } = withLifecycle();
    router.dispatch(EVENTS.docked);
    expect(log).toEqual([...DOCKED_MANUAL, "worldLifecycle.end"]);
  });

  it("launched without a market seed begins nothing", () => {
    const { ctx, log, router } = withLifecycle();
    ctx.core.marketSeed = undefined;
    router.dispatch(EVENTS.launched);
    expect(log).toEqual(LAUNCHED);
  });

  it("does nothing without a lifecycle and for every other routed kind", () => {
    const bare = harness();
    bare.router.dispatch(EVENTS.launched);
    bare.router.dispatch(EVENTS.docked);
    expect(bare.log).toEqual([...LAUNCHED, ...DOCKED_MANUAL]);

    for (const kind of ROUTED_EVENT_KINDS) {
      if (kind === "launched" || kind === "docked") continue;
      const { log, router } = withLifecycle();
      router.dispatch(EVENTS[kind]);
      expect(log.some((entry) => entry.startsWith("worldLifecycle"))).toBe(
        false,
      );
    }
  });

  it("drives the real lifecycle: launch begins epoch 1, a second launch is dock-separated", () => {
    const { ctx, router } = harness();
    ctx.core.marketSeed = 99;
    const real = createWorldLifecycle({ traffic: false });
    ctx.core.worldLifecycle = real;
    router.dispatch(EVENTS.launched);
    expect(real.epoch).toBe(1);
    expect(real.world).toBeDefined();
    router.dispatch(EVENTS.docked);
    expect(real.world).toBeUndefined();
    expect(real.epoch).toBe(1);
    router.dispatch(EVENTS.launched);
    expect(real.epoch).toBe(2);
  });
});

describe("combat and ident messages (CBT-05, INPUT-01, D-03, OQ5)", () => {
  /** The harness with the committed NPC records, as a traffic-on session has. */
  function withTraffic(): Harness {
    const h = harness();
    h.ctx.core.npcTraffic = trafficContent(
      NpcShipCatalogueSchema.parse(
        JSON.parse(
          readFileSync("src/content/generated/ships-npc.json", "utf8"),
        ),
      ),
    );
    return h;
  }

  /** Advance the flight clock and offer `event`, as a held key does each tick. */
  function at(h: Harness, flightTime: number, event: SimEvent): void {
    if (h.ctx.core.state !== undefined)
      h.ctx.core.state.flightTime = flightTime;
    h.router.dispatch(event);
  }

  const overheat: SimEvent = { kind: "laserRefused", reason: "overheat" };
  const noEnergy: SimEvent = { kind: "laserRefused", reason: "noEnergy" };

  it("shows an overheated refusal three times in three simulated seconds, not once per tick", () => {
    const h = harness();
    // Held fire for 3 s at 120 Hz: 360 refusals.
    for (let tick = 0; tick < 360; tick += 1) at(h, tick / 120, overheat);
    expect(
      h.log.filter(
        (entry) => entry === "messages.enqueue Weapon system overheated. for 3",
      ),
    ).toHaveLength(3);
  });

  it("shows the no-energy refusal once a second and gates the two kinds independently", () => {
    const h = harness();
    at(h, 0, overheat);
    at(h, 0, noEnergy);
    at(h, 0.5, overheat);
    at(h, 0.5, noEnergy);
    at(h, 1, noEnergy);
    expect(h.log).toEqual([
      "messages.enqueue Weapon system overheated. for 3",
      "messages.enqueue Weapon system inactive (no energy left). for 3",
      "messages.enqueue Weapon system inactive (no energy left). for 3",
    ]);
  });

  it("uses Oolite's wording for each ident event", () => {
    const h = withTraffic();
    at(h, 1, { kind: "identEngaged" });
    at(h, 1, { kind: "identLocked", specKey: "viper" });
    at(h, 1, { kind: "identLost" });
    at(h, 1, { kind: "identOff", wasEngaged: true });
    at(h, 3, { kind: "identOff", wasEngaged: false });
    expect(h.log).toEqual([
      "messages.enqueue Ident system active. for 2",
      "messages.enqueue Ident system locked onto GalCop Viper. for 4.5",
      "messages.enqueue Target lost. for 3",
      "messages.enqueue Ident system deactivated. for 2",
      "messages.enqueue Missiles on safety. for 2",
    ]);
  });

  it("gates each ident kind once per simulated second", () => {
    const h = withTraffic();
    at(h, 0, { kind: "identLocked", specKey: "viper" });
    at(h, 0.4, { kind: "identLocked", specKey: "viper" });
    at(h, 1, { kind: "identLocked", specKey: "viper" });
    expect(h.log).toHaveLength(2);
  });

  it("falls back to the spec key when the catalogue has no such record", () => {
    const h = harness();
    at(h, 1, { kind: "identLocked", specKey: "mystery" });
    expect(h.log).toEqual([
      "messages.enqueue Ident system locked onto mystery. for 4.5",
    ]);
  });

  it("ships the name-only lock template (D-03 pending owner confirmation)", () => {
    expect(IDENT_LOCKED_TEMPLATE).toBe("Ident system locked onto [name].");
  });

  it("formatIdentLocked fills [name] and [class] from the record, the D-03 literal included", () => {
    const viper = { name: "GalCop Viper", scanClass: "CLASS_POLICE" };
    expect(
      formatIdentLocked("Ident system locked onto [name] ([class]).", viper),
    ).toBe("Ident system locked onto GalCop Viper (police).");
    expect(formatIdentLocked(IDENT_LOCKED_TEMPLATE, viper)).toBe(
      "Ident system locked onto GalCop Viper.",
    );
  });

  it("starts with empty gates and shows the first message immediately after a Load reset", () => {
    const h = harness();
    expect(h.ctx.core.lastCombatMessageTimes.overheat).toBeNull();
    at(h, 5, overheat);
    expect(h.ctx.core.lastCombatMessageTimes.overheat).toBe(5);
    h.log.length = 0;
    at(h, 5.2, overheat);
    expect(h.log).toEqual([]);
    h.ctx.core.lastCombatMessageTimes = createCombatMessageTimes();
    at(h, 5.2, overheat);
    expect(h.log).toEqual(["messages.enqueue Weapon system overheated. for 3"]);
  });

  it("enqueues nothing for energyLow, shipHit and laserFired", () => {
    const h = harness();
    h.router.dispatch({ kind: "energyLow", id: 1 } as unknown as SimEvent);
    h.router.dispatch({
      kind: "shipHit",
      id: 1,
      amount: 10,
      shield: true,
    } as unknown as SimEvent);
    h.router.dispatch({ kind: "laserFired" } as unknown as SimEvent);
    expect(h.log).toEqual([]);
  });
});

describe("laserFired reaches the scene's shot layer (CBT-05, A4)", () => {
  function withShots(): {
    readonly h: Harness;
    readonly added: unknown[];
  } {
    const h = harness();
    const added: unknown[] = [];
    h.ctx.core.scene = {
      shots: {
        add: (...args: unknown[]) => {
          added.push(args);
        },
      },
    } as unknown as SystemScene;
    return { h, added };
  }

  it("adds from, to, the laser kind, the flight clock, an anchor and a colour, and nothing else", () => {
    const { h, added } = withShots();
    h.router.dispatch(EVENTS.laserFired);
    expect(added).toEqual([
      // An NPC shot has no anchor: it stays where it was fired. This event
      // carries no specKey, so no colour either.
      [
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: -100 },
        "pulse",
        12.5,
        undefined,
        undefined,
      ],
    ]);
    // No message and no feedback envelope.
    expect(h.log).toEqual([]);
  });

  describe("the shot's colour (quick 261119-i9g)", () => {
    function withColors(): ReturnType<typeof withShots> {
      const shots = withShots();
      shots.h.ctx.core.npcTraffic = trafficContent(
        NpcShipCatalogueSchema.parse(
          JSON.parse(
            readFileSync("src/content/generated/ships-npc.json", "utf8"),
          ),
        ),
      );
      return shots;
    }

    function colorOf(added: readonly unknown[]): unknown {
      const [, , , , , color] = added[0] as unknown[];
      return color;
    }

    it("hands the shot layer the Viper's authored magenta", () => {
      const { h, added } = withColors();
      h.router.dispatch({ ...EVENTS.laserFired, specKey: "viper" } as SimEvent);
      expect(colorOf(added)).toEqual([1, 0, 1]);
    });

    it("hands it nothing for a hull that authors no laser_color", () => {
      const { h, added } = withColors();
      h.router.dispatch({ ...EVENTS.laserFired, specKey: "adder" } as SimEvent);
      expect(added).toHaveLength(1);
      expect(colorOf(added)).toBeUndefined();
    });

    it("hands it nothing for the player's shot, which has no specKey", () => {
      const { h, added } = withColors();
      h.router.dispatch({
        ...EVENTS.laserFired,
        shooter: 100,
        playerShot: true,
      } as SimEvent);
      expect(added).toHaveLength(1);
      expect(colorOf(added)).toBeUndefined();
    });

    it("hands it nothing when the session has no traffic", () => {
      const { h, added } = withShots();
      h.ctx.core.npcTraffic = undefined;
      h.router.dispatch({ ...EVENTS.laserFired, specKey: "viper" } as SimEvent);
      expect(added).toHaveLength(1);
      expect(colorOf(added)).toBeUndefined();
    });

    it("never stores the shooter's id or the hull key", () => {
      const { h, added } = withColors();
      h.router.dispatch({ ...EVENTS.laserFired, specKey: "viper" } as SimEvent);
      const text = JSON.stringify(added);
      expect(text).not.toContain("101");
      expect(text).not.toContain("viper");
    });
  });

  it("anchors the player's own shot to the player's pose", () => {
    const { h, added } = withShots();
    h.router.dispatch({
      ...EVENTS.laserFired,
      shooter: 100,
      playerShot: true,
    } as SimEvent);
    const [, , , , anchor] = added[0] as unknown[];
    expect(anchor).toEqual({
      position: h.ctx.core.state?.position,
      orientation: h.ctx.core.state?.orientation,
    });
  });

  it("never stores the shooter's id", () => {
    const { h, added } = withShots();
    h.router.dispatch(EVENTS.laserFired);
    expect(JSON.stringify(added)).not.toContain("101");
  });

  it("does nothing, and does not throw, with no scene", () => {
    const h = harness();
    h.ctx.core.scene = undefined;
    expect(() => {
      h.router.dispatch(EVENTS.laserFired);
    }).not.toThrow();
    expect(h.log).toEqual([]);
  });
});

describe("shipDestroyed reaches the scene's explosion layer (WORLD-17, D16-21)", () => {
  const SETTING = {
    key: "oolite-default-ship-explosion",
    alpha: 0.85,
    brightness: 1,
    colorOrder: "rgb",
    count: 25,
    duration: 1.5,
    growthRate: 1.5,
    size: 2.5,
    spread: 1,
    texture: "oolite-particle-cloud2.png",
  };

  function withExplosions(): {
    readonly h: Harness;
    readonly added: unknown[];
  } {
    const h = harness();
    const added: unknown[] = [];
    h.ctx.core.scene = {
      explosions: {
        add: (...args: unknown[]) => {
          added.push(args);
        },
      },
    } as unknown as SystemScene;
    h.ctx.core.npcTraffic = {
      explosion: SETTING,
    } as unknown as SessionState["core"]["npcTraffic"];
    return { h, added };
  }

  it("is routed to dockFeedback only, and entityRemoved stays unrouted", () => {
    expect(EVENT_KIND_SUBSCRIBER.shipDestroyed).toEqual(["dockFeedback"]);
    expect(isRoutedKind("entityRemoved")).toBe(false);
  });

  it("adds the position, the radius, the compiled setting and the flight clock, once", () => {
    const { h, added } = withExplosions();
    h.router.dispatch(EVENTS.shipDestroyed);
    // D-02: the event's velocity rides to the layer as the add's option.
    expect(added).toEqual([
      [
        { x: 10, y: 20, z: 30 },
        40,
        SETTING,
        12.5,
        { velocity: { x: 7, y: 8, z: 9 } },
      ],
    ]);
    // No message and no feedback envelope.
    expect(h.log).toEqual([]);
  });

  // Plan 32-04 (D-06): the arm reads the spec key, only to send the escape
  // capsule to the collapse (tests/app/session/event-router-capsule.test.ts);
  // it still never reads the id or the killer.
  it("never reads the id or the killer", () => {
    const { h, added } = withExplosions();
    const event = {
      kind: "shipDestroyed",
      velocity: { x: 0, y: 0, z: 0 },
      position: { x: 1, y: 2, z: 3 },
      radius: 5,
      specKey: "viper",
      get id(): never {
        throw new Error("the arm read the entity id");
      },
      get killer(): never {
        throw new Error("the arm read the killer");
      },
    } as unknown as SimEvent;
    expect(() => {
      h.router.dispatch(event);
    }).not.toThrow();
    expect(added).toHaveLength(1);
  });

  it("does nothing, and does not throw, with no scene", () => {
    const { h } = withExplosions();
    h.ctx.core.scene = undefined;
    expect(() => {
      h.router.dispatch(EVENTS.shipDestroyed);
    }).not.toThrow();
    expect(h.log).toEqual([]);
  });

  it("does nothing, and does not throw, with no explosion setting (traffic off)", () => {
    const { h, added } = withExplosions();
    // Traffic content without a compiled setting, then no traffic at all.
    h.ctx.core.npcTraffic = {} as SessionState["core"]["npcTraffic"];
    expect(() => {
      h.router.dispatch(EVENTS.shipDestroyed);
    }).not.toThrow();
    h.ctx.core.npcTraffic = undefined;
    h.router.dispatch(EVENTS.shipDestroyed);
    expect(added).toEqual([]);
    expect(h.log).toEqual([]);
  });

  it("leaves the world untouched", () => {
    const { h, added } = withExplosions();
    h.ctx.core.marketSeed = 7;
    const real = createWorldLifecycle({ traffic: false });
    real.begin(7);
    const worldBefore = real.world;
    h.ctx.core.worldLifecycle = real;
    h.router.dispatch(EVENTS.shipDestroyed);
    expect(added).toHaveLength(1);
    expect(real.epoch).toBe(1);
    expect(real.world).toBe(worldBefore);
  });
});

describe("an unrouted kind", () => {
  it("is offered to no subscriber and never throws", () => {
    const { log, router } = harness();
    const reserved = { kind: "reservedFutureKind" } as unknown as SimEvent;
    expect(() => {
      router.dispatch(reserved);
    }).not.toThrow();
    expect(log).toEqual([]);
  });

  it("reserved kinds pass through", () => {
    const events: Readonly<
      Record<(typeof RESERVED_EVENT_KINDS)[number], SimEvent>
    > = {
      laserFired: {
        kind: "laserFired",
        shooter: 101,
        playerShot: false,
        from: { x: 0, y: 0, z: 0 },
        to: { x: 0, y: 0, z: 1 },
        laserKind: "pulse",
      },
      shipHit: {
        kind: "shipHit",
        target: 101,
        source: 102,
        amount: 1,
        shield: false,
      },
      shipDestroyed: {
        kind: "shipDestroyed",
        velocity: { x: 0, y: 0, z: 0 },
        id: 101,
        position: { x: 0, y: 0, z: 0 },
        radius: 1,
        specKey: "x",
        killer: 0,
      },
      entityRemoved: { kind: "entityRemoved", id: 101 },
      commsMessage: { kind: "commsMessage", from: 101, key: "k", params: {} },
      missileLaunched: {
        kind: "missileLaunched",
        missile: 102,
        shooter: 101,
        target: 103,
      },
      missileDetonated: {
        kind: "missileDetonated",
        missile: 102,
        position: { x: 0, y: 0, z: 0 },
        forward: { x: 0, y: 0, z: -1 },
      },
      ecmFired: {
        kind: "ecmFired",
        source: 101,
        position: { x: 0, y: 0, z: 0 },
      },
      shipSpawned: { kind: "shipSpawned", id: 101, specKey: "x" },
      playerDestroyed: {
        kind: "playerDestroyed",
        velocity: { x: 0, y: 0, z: 0 },
        position: { x: 0, y: 0, z: 0 },
        cause: { damage: "laser" },
      },
      proximityWarning: { kind: "proximityWarning", id: 101, other: 102 },
      energyLow: { kind: "energyLow", id: 101 },
    };
    for (const kind of RESERVED_EVENT_KINDS) {
      // playerDestroyed is routed to deathFlow (DEATH-01): the table pins above
      // and the death-flow tests cover it, so it is no longer a silent kind.
      if (kind === "playerDestroyed") continue;
      // commsMessage is routed to hudMessages (plan 23-13, D-09); its own
      // tests are tests/app/session/event-router-comms.test.ts.
      if (kind === "commsMessage") continue;
      // missileLaunched and missileDetonated are routed to dockFeedback (Phase
      // 35, D-07); their own tests are
      // tests/app/session/event-router-missile.test.ts.
      if (kind === "missileLaunched" || kind === "missileDetonated") continue;
      const { ctx, log, router } = harness();
      ctx.core.marketSeed = 7;
      const real = createWorldLifecycle({ traffic: false });
      real.begin(7);
      const worldBefore = real.world;
      ctx.core.worldLifecycle = real;
      expect(() => {
        router.dispatch(events[kind]);
      }).not.toThrow();
      expect(log).toEqual([]);
      expect(real.epoch).toBe(1);
      expect(real.world).toBe(worldBefore);
    }
  });

  it("does not treat inherited object keys as routed kinds", () => {
    const { log, router } = harness();
    for (const kind of ["constructor", "toString", "__proto__"]) {
      router.dispatch({ kind } as unknown as SimEvent);
    }
    expect(log).toEqual([]);
  });

  it("isRoutedKind accepts every routed kind and nothing else", () => {
    for (const kind of ROUTED_EVENT_KINDS) {
      expect(isRoutedKind(kind)).toBe(true);
    }
    expect(isRoutedKind("reservedFutureKind")).toBe(false);
    expect(isRoutedKind("constructor")).toBe(false);
    expect(isRoutedKind("toString")).toBe(false);
  });
});

describe("frame phase order", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  interface FrameHarness {
    readonly ctx: SessionState;
    readonly frame: (now: number) => void;
    readonly log: string[];
    readonly pending: Command[];
    readonly probe: { frames: number };
    readonly advanceDeltas: number[];
    readonly handled: {
      chart: (readonly ActionId[])[];
      flightStatus: (readonly ActionId[])[];
      saveScreen: (readonly ActionId[])[];
    };
    readonly toggle: { pause: boolean };
    /** What `requestAnimationFrame` was asked to run, in call order. */
    readonly scheduled: FrameRequestCallback[];
  }

  /**
   * A frame loop over a docked Lave state with recording doubles. Every
   * collaborator appends its name to one log, written out literally in the
   * expectations from the pre-move `frame()` (never derived from the code
   * under test).
   */
  function frameHarness(
    options: {
      readonly mode?: FlightState["mode"];
      readonly stationActions?: readonly ActionId[];
      readonly flightStatusActions?: readonly ActionId[];
      /** Parse `?test=1&clock=manual` into the session's flags. */
      readonly manualClock?: boolean;
    } = {},
  ): FrameHarness {
    const ctx = createSessionState({
      system: lave.system,
      saveStatus: "absent",
      saveSkipReason: "",
    });
    const state = initFlightState(lave.layout);
    if (options.mode !== undefined) state.mode = options.mode;
    ctx.core.state = state;
    ctx.core.layout = lave.layout;
    ctx.core.config = lave.config;
    if (options.manualClock === true) {
      ctx.runtime.testFlags = parseTestFlags("?test=1&clock=manual");
    }

    const log: string[] = [];
    const pending: Command[] = [];
    const probe = { frames: 0 };
    const advanceDeltas: number[] = [];
    const handled: FrameHarness["handled"] = {
      chart: [],
      flightStatus: [],
      saveScreen: [],
    };
    const toggle = { pause: false };
    const scheduled: FrameRequestCallback[] = [];
    let nextRafId = 100;
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      scheduled.push(callback);
      nextRafId += 1;
      return nextRafId;
    });

    const chartActions: readonly ActionId[] = ["chartUp"];
    const saveScreenActions: readonly ActionId[] = ["saveScreenUp"];
    ctx.runtime.input = {
      consumePauseToggle: () => {
        log.push("consumePauseToggle");
        return toggle.pause;
      },
      drainChartActions: () => {
        log.push("drainChartActions");
        return chartActions;
      },
      drainFlightStatusActions: () => {
        log.push("drainFlightStatusActions");
        return options.flightStatusActions ?? [];
      },
      drainSaveScreenActions: () => {
        log.push("drainSaveScreenActions");
        return saveScreenActions;
      },
      drainStationActions: () => {
        log.push("drainStationActions");
        return options.stationActions ?? [];
      },
      drainCommands: () => {
        log.push("drainCommands");
        return [];
      },
    } as unknown as KeyboardInputSource;
    ctx.runtime.loop = {} as unknown as GameLoop;

    const frame = createFrameLoop(ctx, {
      probe,
      pending,
      redrawGate: {
        request: () => {
          log.push("redrawGate.request");
        },
      },
      simDriver: {
        advanceFrame: (delta) => {
          log.push("advanceFrame");
          advanceDeltas.push(delta);
          return 0.5;
        },
        advanceBehind: (delta) => {
          log.push("advanceBehind");
          advanceDeltas.push(delta);
        },
      },
      renderFrame: (alpha, draw) => {
        log.push(`renderFrame ${String(alpha)} ${String(draw)}`);
      },
      shouldDraw: () => {
        log.push("shouldDraw");
        return true;
      },
      pause: () => {
        log.push("pause");
      },
      resume: () => {
        log.push("resume");
      },
      handleChartActions: (actions) => {
        handled.chart.push(actions);
      },
      handleFlightStatusActions: (actions) => {
        handled.flightStatus.push(actions);
      },
      refreshFlightStatus: () => {
        log.push("refreshFlightStatus");
      },
      handleSaveScreenActions: (actions) => {
        handled.saveScreen.push(actions);
      },
      applyStationAction: () => {
        log.push("applyStationAction");
      },
      updateProbe: () => {
        log.push("updateProbe");
      },
    });
    return {
      ctx,
      frame,
      log,
      pending,
      probe,
      advanceDeltas,
      handled,
      toggle,
      scheduled,
    };
  }

  const LAUNCH: Command = { kind: "launch" };

  it("runs a normal docked frame in the pinned phase order", () => {
    const { frame, log, probe, handled, advanceDeltas } = frameHarness({
      stationActions: ["stationMarket"],
    });

    frame(1000);

    expect(log).toEqual([
      "consumePauseToggle",
      "drainChartActions",
      "drainFlightStatusActions",
      "drainSaveScreenActions",
      "drainStationActions",
      "applyStationAction",
      "advanceFrame",
      "shouldDraw",
      "renderFrame 0.5 true",
    ]);
    // The drained edges reach their handlers, once each.
    expect(handled.chart).toEqual([["chartUp"]]);
    expect(handled.saveScreen).toEqual([["saveScreenUp"]]);
    expect(advanceDeltas).toEqual([0]);
    expect(probe.frames).toBe(1);
  });

  it("under the manual clock keeps every phase except the sim driver and draws at alpha 1", () => {
    const { frame, log, probe, advanceDeltas } = frameHarness({
      manualClock: true,
      stationActions: ["stationMarket"],
    });

    frame(1000);

    expect(log).toEqual([
      "consumePauseToggle",
      "drainChartActions",
      "drainFlightStatusActions",
      "drainSaveScreenActions",
      "drainStationActions",
      "applyStationAction",
      "shouldDraw",
      "renderFrame 1 true",
    ]);
    expect(log).not.toContain("drainCommands");
    expect(log).not.toContain("advanceFrame");
    expect(advanceDeltas).toEqual([]);
    expect(probe.frames).toBe(1);
  });

  it("without the manual clock the flag-less frame still reaches the sim driver", () => {
    const { frame, log } = frameHarness();
    frame(1000);
    expect(log).toContain("advanceFrame");
    expect(log).toContain("renderFrame 0.5 true");
  });

  it("reschedules itself before anything else and records the id", () => {
    const { ctx, frame, scheduled } = frameHarness();

    frame(1000);

    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]).toBe(frame);
    expect(ctx.runtime.rafId).toBe(101);
  });

  it("passes the elapsed seconds, and zero on the first frame, to the sim driver", () => {
    const { frame, advanceDeltas } = frameHarness();

    frame(1000);
    frame(1016);

    expect(advanceDeltas).toHaveLength(2);
    expect(advanceDeltas[0]).toBe(0);
    expect(advanceDeltas[1]).toBeCloseTo(0.016, 10);
  });

  it("toggles pause before any drain: pause when running, resume when paused", () => {
    const running = frameHarness();
    running.toggle.pause = true;
    running.frame(1000);
    expect(running.log.slice(0, 2)).toEqual(["consumePauseToggle", "pause"]);

    const paused = frameHarness();
    paused.ctx.runtime.paused = true;
    paused.toggle.pause = true;
    paused.frame(1000);
    expect(paused.log.slice(0, 2)).toEqual(["consumePauseToggle", "resume"]);
  });

  it("hands F5 in flight to the status overlay once, after the chart edges", () => {
    const { frame, log, handled } = frameHarness({
      mode: "inFlight",
      flightStatusActions: ["stationStatus"],
    });

    frame(1000);

    expect(handled.flightStatus).toEqual([["stationStatus"]]);
    expect(log.slice(0, 4)).toEqual([
      "consumePauseToggle",
      "drainChartActions",
      "drainFlightStatusActions",
      "drainSaveScreenActions",
    ]);
  });

  it("applies no station action in flight", () => {
    const { frame, log } = frameHarness({
      mode: "inFlight",
      stationActions: ["stationMarket"],
    });

    frame(1000);

    expect(log).not.toContain("applyStationAction");
    expect(log).toContain("advanceFrame");
  });

  it("docked behind the open chart: drains, empties pending, never steps or draws", () => {
    const { ctx, frame, log, pending, probe, handled, advanceDeltas } =
      frameHarness();
    ctx.chart.chartOpen = true;
    pending.push(LAUNCH);

    frame(1000);

    expect(log).toEqual([
      "consumePauseToggle",
      "drainChartActions",
      "drainFlightStatusActions",
      "drainSaveScreenActions",
      "drainCommands",
      "drainStationActions",
      "redrawGate.request",
      "updateProbe",
    ]);
    // The chart wins a tie: the Save/Load actions are drained, not handled.
    expect(handled.chart).toEqual([["chartUp"]]);
    expect(handled.saveScreen).toEqual([]);
    expect(pending.length).toBe(0);
    expect(log).not.toContain("advanceFrame");
    expect(log).not.toContain("advanceBehind");
    expect(advanceDeltas).toEqual([]);
    expect(log.some((entry) => entry.startsWith("renderFrame"))).toBe(false);
    expect(probe.frames).toBe(1);
  });

  it("in flight behind the open chart: drains, empties pending, steps behind it with the frame's delta, never draws (WORLD-11)", () => {
    const { ctx, frame, log, pending, probe, handled, advanceDeltas } =
      frameHarness({ mode: "inFlight" });
    ctx.chart.chartOpen = true;
    pending.push(LAUNCH);

    frame(1000);
    frame(1016);

    expect(log.slice(0, 9)).toEqual([
      "consumePauseToggle",
      "drainChartActions",
      "drainFlightStatusActions",
      "drainSaveScreenActions",
      "drainCommands",
      "drainStationActions",
      "advanceBehind",
      "redrawGate.request",
      "updateProbe",
    ]);
    expect(handled.chart).toEqual([["chartUp"], ["chartUp"]]);
    expect(handled.saveScreen).toEqual([]);
    expect(pending.length).toBe(0);
    // The simulation advances with the frame's delta; the full driver path
    // (advanceFrame) is never taken, and nothing is painted.
    expect(advanceDeltas).toHaveLength(2);
    expect(advanceDeltas[0]).toBe(0);
    expect(advanceDeltas[1]).toBeCloseTo(0.016, 10);
    expect(log).not.toContain("advanceFrame");
    expect(log.some((entry) => entry.startsWith("renderFrame"))).toBe(false);
    expect(log).not.toContain("shouldDraw");
    expect(probe.frames).toBe(2);
  });

  it("in flight behind the open chart while paused: the freeze order, no step", () => {
    const { ctx, frame, log, pending } = frameHarness({ mode: "inFlight" });
    ctx.chart.chartOpen = true;
    ctx.runtime.paused = true;
    pending.push(LAUNCH);

    frame(1000);

    expect(log).not.toContain("advanceBehind");
    expect(log).not.toContain("advanceFrame");
    expect(pending.length).toBe(0);
  });

  it("in flight behind the open chart under the manual clock: only advanceTicks steps", () => {
    const { ctx, frame, log } = frameHarness({
      mode: "inFlight",
      manualClock: true,
    });
    ctx.chart.chartOpen = true;

    frame(1000);

    expect(log).not.toContain("advanceBehind");
    expect(log).not.toContain("advanceFrame");
    expect(log).toContain("updateProbe");
  });

  it("in flight behind the open status overlay: drains, steps behind it, refreshes the panel, never draws (Phase 24, D-07)", () => {
    const { ctx, frame, log, pending, advanceDeltas } = frameHarness({
      mode: "inFlight",
    });
    ctx.flightStatus.open = true;
    ctx.core.currentFrame = { pitch: 1, roll: 1, speed: 1, precision: true };
    pending.push(LAUNCH);

    frame(1000);

    expect(log).toEqual([
      "consumePauseToggle",
      "drainChartActions",
      "drainFlightStatusActions",
      "drainSaveScreenActions",
      "drainCommands",
      "drainStationActions",
      "advanceBehind",
      "refreshFlightStatus",
      "redrawGate.request",
      "updateProbe",
    ]);
    expect(pending).toEqual([]);
    expect(ctx.core.currentFrame).toEqual({
      pitch: 0,
      roll: 0,
      speed: 0,
      precision: false,
    });
    frame(1016);
    expect(advanceDeltas[1]).toBeCloseTo(0.016, 10);
  });

  it("behind the open status overlay the world stands still while paused and under the manual clock", () => {
    const paused = frameHarness({ mode: "inFlight" });
    paused.ctx.flightStatus.open = true;
    paused.ctx.runtime.paused = true;
    paused.frame(1000);
    expect(paused.log).not.toContain("advanceBehind");
    expect(paused.log).not.toContain("advanceFrame");

    const manual = frameHarness({ mode: "inFlight", manualClock: true });
    manual.ctx.flightStatus.open = true;
    manual.frame(1000);
    expect(manual.log).not.toContain("advanceBehind");
    expect(manual.log).toContain("refreshFlightStatus");
  });

  it("freezes behind the open save screen: drains, empties pending, never steps or draws", () => {
    const { ctx, frame, log, pending, probe, handled } = frameHarness();
    ctx.save.saveScreenOpen = true;
    pending.push(LAUNCH);

    frame(1000);

    expect(log).toEqual([
      "consumePauseToggle",
      "drainChartActions",
      "drainFlightStatusActions",
      "drainSaveScreenActions",
      "drainCommands",
      "drainStationActions",
      "redrawGate.request",
      "updateProbe",
    ]);
    expect(handled.saveScreen).toEqual([["saveScreenUp"]]);
    expect(pending.length).toBe(0);
    expect(log).not.toContain("advanceFrame");
    expect(log.some((entry) => entry.startsWith("renderFrame"))).toBe(false);
    expect(probe.frames).toBe(1);
  });

  it("does not fire a launch queued behind the chart once the chart closes", () => {
    const { ctx, frame, log, pending } = frameHarness();
    ctx.chart.chartOpen = true;
    pending.push(LAUNCH);

    frame(1000);
    ctx.chart.chartOpen = false;
    log.length = 0;
    frame(1016);

    expect(pending.length).toBe(0);
    expect(log).toContain("advanceFrame");
  });

  it("drains commands, empties pending, never steps, but still draws while paused", () => {
    const { ctx, frame, log, pending, probe } = frameHarness({
      stationActions: ["stationMarket"],
    });
    ctx.runtime.paused = true;
    pending.push(LAUNCH);

    frame(1000);

    expect(log).toEqual([
      "consumePauseToggle",
      "drainChartActions",
      "drainFlightStatusActions",
      "drainSaveScreenActions",
      "drainStationActions",
      "drainCommands",
      "shouldDraw",
      "renderFrame 0 true",
    ]);
    expect(pending.length).toBe(0);
    expect(probe.frames).toBe(1);
  });

  it("counts every frame but does nothing else before the session has started", () => {
    const { ctx, frame, log, probe } = frameHarness();
    ctx.core.state = undefined;

    frame(1000);
    frame(1016);

    expect(probe.frames).toBe(2);
    expect(log).toEqual([]);
  });

  // Quick task 261117-fpp: the Settings FPS counter is ticked with the frame's
  // own `now`, right after the frame count and before every guard, so frames
  // behind the chart and paused frames count too.
  describe("the FPS counter tick", () => {
    function withCounter(harness: FrameHarness): FrameHarness {
      harness.ctx.runtime.fpsCounter = {
        frame: (now: number) => harness.log.push(`fps ${String(now)}`),
      } as never;
      return harness;
    }

    it("ticks with the frame's timestamp before the pause toggle", () => {
      const { frame, log, probe } = withCounter(frameHarness());

      frame(1234);

      expect(log[0]).toBe("fps 1234");
      expect(log.indexOf("consumePauseToggle")).toBe(1);
      expect(log.filter((entry) => entry.startsWith("fps "))).toEqual([
        "fps 1234",
      ]);
      expect(probe.frames).toBe(1);
    });

    it("still ticks once behind the open chart", () => {
      const { ctx, frame, log, probe } = withCounter(frameHarness());
      ctx.chart.chartOpen = true;

      frame(2000);

      expect(log.filter((entry) => entry.startsWith("fps "))).toEqual([
        "fps 2000",
      ]);
      expect(log[0]).toBe("fps 2000");
      expect(probe.frames).toBe(1);
    });

    it("still ticks once while paused", () => {
      const { ctx, frame, log, probe } = withCounter(frameHarness());
      ctx.runtime.paused = true;

      frame(3000);

      expect(log.filter((entry) => entry.startsWith("fps "))).toEqual([
        "fps 3000",
      ]);
      expect(log[0]).toBe("fps 3000");
      expect(probe.frames).toBe(1);
    });
  });
});

/** A launch question that 10 t of slaves left open on Home (D-07). */
function armedLaunchGuard(): LaunchGuardState {
  return stepLaunchGuard(createLaunchGuardState(), {
    status: 0,
    penalty: 10,
    goods: [{ key: "slaves", name: "Slaves", quantity: 10, unit: "t" }],
    formatStatus: String,
  }).state;
}

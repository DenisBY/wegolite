// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The sim driver (Phase 8, D-12 step 8, D-14, ARCHITECTURE.md section 4.2).
 *
 * Everything between "the keyboard was drained" and "a fixed step ran" for one
 * rendered frame: the command drain, the launch filter, the question before a
 * launch with restricted cargo (D-07), the launch pre-roll,
 * the pre-launch autosave, the hyperspace edge mapping, one input frame shared
 * by every step, the game loop's accumulator and the single place a flight
 * step is taken.
 *
 * The launch pre-roll (quick 261118-os8, design decisions 1, 2 and 10): in a
 * real-time session the drain turns a launch that passes the filter into
 * `startPreRoll()` and forwards no launch command. Every fixed step then goes
 * through `stepFixed`, which advances the pre-roll timer while the sim takes
 * ordinary docked steps, and on the step that ends it takes the D-17
 * pre-launch anchor (still docked, before `beginLaunch`) and steps the sim
 * with the launch command first. Under the manual clock the pre-roll has no
 * length, and the drain keeps the direct path: the anchor in the drain and the
 * launch on the first step, so `advanceTicks(n)` steps exactly n ticks (D-09).
 *
 * `stepOnce` is that single place: the session has exactly one step call site.
 * Since plan 08-15 it is `stepSim` (the flight step, then the world step over the
 * live world, which is absent while docked); plans 08-14 and 08-16 share the
 * per-step options through `buildStepOptions`. The bodies are the ones `frame()`
 * carried before the split, in the same order.
 *
 * The other phases of `frame()` (the pause toggle, the chart and save-screen
 * freezes, the station actions, the paused branch and the render) stay in the
 * facade until split step 9. The frame loop's chart branch steps the simulation
 * behind the opaque chart in flight through `advanceBehind` (WORLD-11), which
 * reaches the same single `stepOnce` call site with no commands and the zero
 * input frame.
 */

import type { CommsStrings } from "../../content/schemas/comms.js";
import type { Commodity, System } from "../../content/types.js";
import { DEFAULT_BINDINGS } from "../../input/actions.js";
import { labelFor } from "../../input/bindings.js";
import type { KeyboardInputSource } from "../../input/keyboard.js";
import type { MessageQueue } from "../../render/hud/messages.js";
import {
  airFriction,
  isCabinHeating,
  outsideTemperature,
} from "../../sim/combat/heat.js";
import type { InternalDamageFacts } from "../../sim/combat/internal-damage.js";
import { isHoldLocked, isPlayerPodEjected } from "../../sim/combat/jettison.js";
import type { Command } from "../../sim/commands.js";
import type {
  PlayerController,
  ScriptedLaunchController,
} from "../../sim/flight/controller.js";
import { flightView } from "../../sim/flight/controller.js";
import type { FlightState } from "../../sim/flight/state.js";
import { poseOf } from "../../sim/flight/state.js";
import type { InputFrame } from "../../sim/state.js";
import type { SystemLayout } from "../../sim/world/layout.js";
import { formatLegalStatus } from "../../ui/station-model.js";
import { manifestPenalty, restrictedGoods } from "../../sim/law/contraband.js";
import {
  escapePodStatusFor,
  heatInsulationFor,
} from "../../sim/player/outfitting.js";
import { stepSim } from "../../sim/sim.js";
import { DT } from "../../sim/time.js";
import { stepHeatWarning } from "../heat-warning.js";
import { mapHyperspaceBeginEdges } from "../hyperspace-commands.js";
import {
  JETTISON_PROMPT_SECONDS,
  recordJettison,
  stepJettisonGuard,
} from "../jettison-guard.js";
import { stepLaunchGuard } from "../launch-guard.js";
import type { LaunchSequence } from "../launch-sequence.js";
import type { SessionState } from "./context.js";
import { crewContentOf } from "./crew-content.js";
import { commodityName } from "./event-router.js";
import type { EventRouter } from "./event-router.js";
import {
  buildStepOptions,
  internalDamageFactsFor,
  scoopFittingFor,
} from "./step-options.js";
import type { AiStepContent, RepopulationStepContent } from "./step-options.js";
import type { TrafficAi, TrafficContent } from "./traffic.js";

/** What the driver calls outside the session context. */
export interface SimDriverDeps {
  /** The queue the Launch button and the launch-skip key push onto. */
  readonly pending: Command[];
  readonly player: Pick<PlayerController, "update">;
  readonly scripted: Pick<ScriptedLaunchController, "update">;
  readonly launchSequence: Pick<
    LaunchSequence,
    | "advance"
    | "startPreRoll"
    | "advancePreRoll"
    | "cancelPreRoll"
    | "preRolling"
    | "preRollSkipped"
  >;
  /** Every event of a step is dispatched here, in emission order. */
  readonly router: EventRouter;
  /** The HUD queue, for the jettison prompt, which is no sim event (D-04). */
  readonly messages: Pick<MessageQueue, "enqueue" | "clearPrevious">;
  /** The owned equipment, as a read-only set rebuilt only when it changes. */
  readonly equipmentSet: () => ReadonlySet<string>;
  /** The committed target record, resolved through the validated catalogue. */
  readonly targetSystem: () => System | undefined;
  /** The pre-launch anchor write (D-17). */
  readonly autosave: () => void;
  /**
   * A launch press started the pre-roll (quick 261118-os8, design decision 8):
   * the session hides the station shell and switches the input context, as the
   * "launched" handler does for the sim launch. Called once per pre-roll.
   */
  readonly onPreRollStart: () => void;
  /**
   * A launch press was held back by the question before a launch with
   * restricted cargo (D-07). Docked Home is not redrawn every frame, so the
   * session redraws it to show the question.
   */
  readonly onLaunchWarning: () => void;
  /**
   * Record a `?test=1` live-state mutation (the probe publisher's taint
   * callback): `advanceTicks` calls it before its first step so every autosave
   * during and after the call is skipped.
   */
  readonly markHookMutation: () => void;
  /**
   * The session's galaxy list, the chart of the priority AI's system facts
   * (plan 23-24). Absent, the chart is the current system alone, rebuilt when
   * the system changes.
   */
  readonly galaxy?: readonly System[];
}

/**
 * The most ticks one `advanceTicks` call steps (RESEARCH A1): a synchronous
 * bounded loop, so a bad argument cannot freeze the tab for long.
 */
export const MAX_ADVANCE_TICKS = 200_000;

/**
 * The input frame of a step taken behind the opaque chart (WORLD-11): nothing
 * the pilot presses while the chart is open steers the ship, as in Oolite. One
 * frozen frame shared by every such step.
 */
const ZERO_FRAME: InputFrame = Object.freeze({
  pitch: 0,
  roll: 0,
  speed: 0,
  precision: false,
});

/** The command the pre-roll releases on the step that ends it. */
const LAUNCH: Command = Object.freeze({ kind: "launch" });

/** What one drain hands to the fixed steps. */
interface Drained {
  readonly commands: readonly Command[];
  readonly frameInput: InputFrame;
}

export function createSimDriver(ctx: SessionState, deps: SimDriverDeps) {
  const {
    pending,
    player,
    scripted,
    launchSequence,
    router,
    messages,
    equipmentSet,
    targetSystem,
    autosave,
    onPreRollStart,
    onLaunchWarning,
    markHookMutation,
  } = deps;

  /**
   * The last AI step content and the inputs it was built from. `chartSystem`
   * is the current system the one-system chart was built from when no galaxy
   * list is given (review finding F8), else undefined.
   */
  let aiContentCache:
    | {
        readonly ai: TrafficAi;
        readonly commodities: readonly Commodity[];
        readonly chartSystem: System | undefined;
        readonly comms: CommsStrings | undefined;
        readonly galaxy: readonly System[] | undefined;
        readonly content: AiStepContent;
      }
    | undefined;

  /**
   * The priority AI's step content (plan 23-24): only with the AI flag on
   * (D-19) and the AI tables and commodities loaded; undefined otherwise, so
   * the step carries no `aiSystem` and AI-off play is unchanged. One object per
   * loaded content, so `buildStepOptions` derives each system's facts once.
   * It carries the crew tables (`crewContentOf`, Phase 32) when the comms are
   * loaded and the galaxy holds 256 systems; a new comms object or galaxy list
   * rebuilds it.
   */
  function aiStepContent(): AiStepContent | undefined {
    const ai = ctx.core.npcTraffic?.ai;
    const { commodities } = ctx.core;
    if (
      !ctx.runtime.testFlags.ai ||
      ai === undefined ||
      commodities === undefined
    ) {
      return undefined;
    }
    const chartSystem = deps.galaxy === undefined ? ctx.core.system : undefined;
    const { comms } = ctx.core;
    const { galaxy } = deps;
    if (
      aiContentCache === undefined ||
      aiContentCache.ai !== ai ||
      aiContentCache.commodities !== commodities ||
      aiContentCache.chartSystem !== chartSystem ||
      aiContentCache.comms !== comms ||
      aiContentCache.galaxy !== galaxy
    ) {
      // The crew tables of the NPC abandonment (Phase 32, AI-10): only with
      // the comms loaded and a 256-system galaxy, else no NPC abandons.
      const crew = crewContentOf(comms, galaxy);
      aiContentCache = {
        ai,
        commodities,
        chartSystem,
        comms,
        galaxy,
        content: Object.freeze({
          galaxy: galaxy ?? [ctx.core.system],
          commodities,
          roleCategories: ai.roleCategories,
          shipKinds: ai.shipKinds,
          // The main station's launch records (plan 25-14): with the AI
          // content only, so traffic or the AI off launch nothing.
          launchRecords: ai.launchRecords,
          ...(crew === undefined ? {} : { crew }),
        }),
      };
    }
    return aiContentCache.content;
  }

  /**
   * The last repopulator content and the inputs it was built from: the traffic
   * content's populator records and the live layout (a jump replaces it).
   */
  let repopulationContentCache:
    | {
        readonly records: TrafficContent["populationRecords"];
        readonly lanes: SystemLayout;
        readonly content: RepopulationStepContent;
      }
    | undefined;

  /**
   * The repopulator's content (Phase 26, WORLD-19): only with the session's
   * `repop` flag on and the traffic content and its AI tables loaded;
   * undefined otherwise, so the step carries no repopulation facts. One object
   * per loaded content and layout, so `buildStepOptions` derives each system's
   * facts once.
   */
  function repopulationStepContent(
    lanes: SystemLayout,
  ): RepopulationStepContent | undefined {
    const traffic = ctx.core.npcTraffic;
    if (!ctx.runtime.testFlags.repop || traffic?.ai === undefined) {
      return undefined;
    }
    const records = traffic.populationRecords;
    if (
      repopulationContentCache === undefined ||
      repopulationContentCache.records !== records ||
      repopulationContentCache.lanes !== lanes
    ) {
      repopulationContentCache = {
        records,
        lanes,
        content: Object.freeze({
          records,
          autoAi: traffic.ai.autoAiMap,
          lanes,
        }),
      };
    }
    return repopulationContentCache.content;
  }

  /**
   * The player's internal-damage facts for the step (CBT-08, D-01, D-03), cached
   * on the session core and rebuilt only when the profile, the equipment
   * catalogue or the commodities object changes (the `equipmentSet()` pattern;
   * the step runs at 120 Hz). Undefined until both catalogues are loaded, so no
   * roll happens and no probability is ever guessed. The pods are not facts: the
   * roll reads the combat state's stored hold (Phase 24, D-01).
   */
  function internalDamageFacts(): InternalDamageFacts | undefined {
    const { profile, equipmentCatalogue, commodities } = ctx.core;
    if (equipmentCatalogue === undefined || commodities === undefined) {
      return undefined;
    }
    const key = ctx.core.internalDamageKey;
    if (
      key === undefined ||
      key.profile !== profile ||
      key.catalogue !== equipmentCatalogue ||
      key.commodities !== commodities
    ) {
      ctx.core.internalDamageKey = {
        profile,
        catalogue: equipmentCatalogue,
        commodities,
      };
      ctx.core.internalDamageCache = internalDamageFactsFor(
        profile,
        equipmentCatalogue,
      );
    }
    return ctx.core.internalDamageCache;
  }

  /**
   * One fixed step. A jump can commit mid-frame, so the state, the layout, the
   * config and the system are read live for every step after a swap (never a
   * frame-captured origin).
   */
  function stepOnce(
    stepCommands: readonly Command[],
    frameInput: InputFrame,
  ): void {
    const liveState = ctx.core.state;
    const liveLayout = ctx.core.layout;
    const liveConfig = ctx.core.config;
    if (
      liveState === undefined ||
      liveLayout === undefined ||
      liveConfig === undefined
    ) {
      return;
    }
    // D-01: a dead world is frozen. The frame loop's reset stops the lethal
    // frame before it reaches here; this is the backstop for any other caller
    // (the hook, `advanceBehind`), and it returns before the pose shift, the
    // controller update and every dispatch.
    if (liveState.mode === "dead") return;
    ctx.core.previousPose = ctx.core.currentPose;
    const modeBefore = liveState.mode;
    const tickBefore = liveState.tick;
    const controller = liveState.mode === "launching" ? scripted : player;
    const intent = controller.update(flightView(liveState), frameInput);
    // Ownership travels beside the command, never inside it: one read-only
    // set per step, derived from the profile (T-04-19).
    const internalDamage = internalDamageFacts();
    const aiContent = aiStepContent();
    const population = repopulationStepContent(liveLayout);
    const stepOptions = buildStepOptions({
      fuel: ctx.core.profile.fuel,
      system: ctx.core.system,
      target: targetSystem(),
      // The origin system's station mass: the countdown completes where the
      // player is, in the system being left, so this is the live layout's mass
      // and never the destination's (Phase 22.1, WORLD-20).
      stationMass: liveLayout.stationMass,
      equipment: equipmentSet(),
      dock: ctx.core.dockGeometry,
      // The compiled NPC masses (WORLD-10), present only with traffic on; the
      // key is omitted without them (exactOptionalPropertyTypes).
      ...(ctx.core.npcTraffic === undefined
        ? {}
        : { shipMasses: ctx.core.npcTraffic.masses }),
      // The combat facts (CBT-05, CBT-07): the mounts come only from the
      // validated profile (T-13-24); the hull table and the NPC weapons exist
      // only with traffic on, and their keys are omitted without them.
      laserMounts: ctx.core.profile.laserMounts,
      // The compiled NPC flight table (AI-01), from the same traffic content;
      // omitted with traffic off.
      ...(ctx.core.npcTraffic === undefined
        ? {}
        : { npcFlight: ctx.core.npcTraffic.flight }),
      // The compiled warhead facts (Phase 35), present only with traffic on.
      ...(ctx.core.npcTraffic?.warheads === undefined
        ? {}
        : { warheads: ctx.core.npcTraffic.warheads }),
      ...(ctx.core.hulls === undefined ? {} : { hulls: ctx.core.hulls }),
      ...(ctx.core.npcTraffic === undefined
        ? {}
        : { npcWeapons: ctx.core.npcTraffic.weapons }),
      // The compiled debris content (WORLD-17, plan 16-06), present only with
      // traffic on and a loaded debris catalogue; omitted otherwise.
      ...(ctx.core.npcTraffic?.debris === undefined
        ? {}
        : { debris: ctx.core.npcTraffic.debris }),
      // The player's internal-damage facts (CBT-08), present only with both
      // catalogues loaded; omitted otherwise (no roll).
      ...(internalDamage === undefined ? {} : { internalDamage }),
      // The player's cargo scoop (CBT-11), read live: a scoop damaged by one
      // step is gone in the next.
      scoop: scoopFittingFor(ctx.core.profile),
      // The player's heat insulation (CBT-13), read live the same way: a shield
      // damaged by one step insulates nothing in the next.
      heatInsulation: heatInsulationFor(
        ctx.core.profile.equipment,
        ctx.core.profile.damagedEquipment,
      ),
      // The escape pod (DEATH-09), read live the same way: a pod damaged by one
      // step cannot eject in the next.
      escapePod: escapePodStatusFor(
        ctx.core.profile.equipment,
        ctx.core.profile.damagedEquipment,
      ),
      // The priority AI's system facts (plan 23-24), only with the AI flag on.
      ...(aiContent === undefined ? {} : { ai: aiContent }),
      // The repopulator's content (WORLD-19), only when the session asks for
      // repopulation; its facts need the AI content too.
      ...(population === undefined ? {} : { population, repop: true }),
    });
    // The one integration point (D-14): the world is read live on every step,
    // so a launch in one step creates the world the next step runs.
    const events = stepSim(
      liveState,
      ctx.core.worldLifecycle?.world,
      liveLayout,
      liveConfig,
      intent,
      stepCommands,
      DT,
      stepOptions,
      // The player's combat state, read live; undefined only for a session
      // that has not finished booting, which then steps without combat.
      ctx.core.combat,
    );
    if (events.some(isPlayerPodEjected)) {
      ctx.core.jettisonGuard = recordJettison(
        ctx.core.jettisonGuard,
        tickBefore,
      );
    }
    for (const event of events) router.dispatch(event);
    askHeatWarning();
    // The view timeline advances on the same fixed steps as the simulation,
    // and only after the step that entered `launching` (which does not move
    // the ship either).
    if (modeBefore === "launching") {
      launchSequence.advance(DT, liveState.mode === "inFlight");
    }
    ctx.core.currentPose = poseOf(liveState);
  }

  /**
   * D-01 (FIDELITY E-420): whether this step brought the cabin to half of the
   * CT gauge while the sun or the air heats it, asked once per fixed step on
   * the state the step left, after its events (a death has reset the warning
   * and left no ship in flight). Asked once per rendered frame it depended on
   * the frame rate: a crossing that lasts fewer steps than a frame holds was
   * missed at 30 Hz and seen at 60 (review WR-01). The question is whether the
   * next cabin step ends hotter, with the live insulation, so the heat of
   * laser hits alone never warns. The answer waits in
   * `ctx.core.heatWarningPending` for the render driver, which posts the line.
   */
  function askHeatWarning(): void {
    const { state, layout, combat, profile } = ctx.core;
    // Only a ship in flight warns. The gate is a positive comparison, so a
    // mode added later stays out (tests/guards/dead-mode-gates.test.ts).
    if (
      state?.mode === "inFlight" &&
      layout !== undefined &&
      combat !== undefined
    ) {
      const heating = isCabinHeating(combat.cabinTemp, {
        outside: outsideTemperature(state.position, layout.sun),
        friction: airFriction(combat.airResistanceFactor),
        speed: state.speed,
        insulation: heatInsulationFor(
          profile.equipment,
          profile.damagedEquipment,
        ),
      });
      if (stepHeatWarning(ctx.core.heatWarning, combat.cabinTemp, heating)) {
        ctx.core.heatWarningPending = true;
      }
    }
  }

  /**
   * One fixed step of a rendered frame or of `advanceTicks`, with the launch
   * pre-roll around `stepOnce` (quick 261118-os8, design decisions 1 and 10).
   * Without a pre-roll it is `stepOnce`. A pre-roll whose state is no longer
   * docked on the home screen (a restore, a new game) is cancelled and the step
   * runs normally. Otherwise the timer advances by one step; while it runs the
   * step is an ordinary docked step. On the step that ends it the D-17 anchor
   * is written (still docked, before `beginLaunch` applies the +600 s), then
   * the sim steps with the launch command first. A skipped pre-roll leaves
   * `skipLaunch` on `pending`, so the next frame skips the sim launch exactly
   * as the key does while launching (D-10, the +600 s applied once). The
   * launch is injected here, never queued on `pending`: a paused frame empties
   * `pending`, and the loop hands drained commands to a frame's first step only.
   */
  function stepFixed(
    stepCommands: readonly Command[],
    frameInput: InputFrame,
  ): void {
    if (!launchSequence.preRolling) {
      stepOnce(stepCommands, frameInput);
      return;
    }
    const liveState = ctx.core.state;
    if (
      liveState === undefined ||
      liveState.mode !== "docked" ||
      ctx.station.stationScreen !== "home"
    ) {
      launchSequence.cancelPreRoll();
      stepOnce(stepCommands, frameInput);
      return;
    }
    if (!launchSequence.advancePreRoll(DT)) {
      stepOnce(stepCommands, frameInput);
      return;
    }
    const skipped = launchSequence.preRollSkipped;
    autosave();
    stepOnce([LAUNCH, ...stepCommands], frameInput);
    if (skipped) pending.push({ kind: "skipLaunch" });
  }

  /**
   * The frame with its raw jettison key replaced by the confirmed request
   * (D-04), and what the guard has to say: the prompt of a press that only armed
   * it, forced past the queue's repeat rule because every such press must say
   * so, or the refusal at torus speed.
   */
  function guardJettison(
    currentState: FlightState,
    frame: InputFrame,
  ): InputFrame {
    const held = frame.jettison === true;
    const next = ctx.core.combat?.hold[0];
    const { config } = ctx.core;
    const { state, forward, refused, prompt } = stepJettisonGuard(
      ctx.core.jettisonGuard,
      {
        held: held && currentState.mode === "inFlight",
        tick: currentState.tick,
        torus: config !== undefined && isHoldLocked(currentState, config),
        commodity:
          next === undefined ? undefined : commodityName(ctx, next.commodity),
        keyLabel: labelFor(
          ctx.runtime.bindings ?? DEFAULT_BINDINGS,
          "jettison",
        ),
      },
    );
    ctx.core.jettisonGuard = state;
    if (prompt !== undefined) {
      messages.clearPrevious();
      messages.enqueue(prompt, JETTISON_PROMPT_SECONDS);
    }
    if (refused) router.dispatch({ kind: "jettisonRefused", reason: "torus" });
    return forward === held ? frame : { ...frame, jettison: forward };
  }

  /**
   * Whether a launch press from Home goes on (D-07): the question before a
   * launch that raises the legal status through the exported goods. A press
   * that it holds back asks the question on Home. Without the combat state or
   * the catalogue no penalty can be known, and the router charges none either.
   */
  function confirmLaunch(): boolean {
    const { combat, commodities, labels } = ctx.core;
    if (combat === undefined || commodities === undefined) return true;
    const { cargo } = ctx.core.profile;
    const { state, forward, warning } = stepLaunchGuard(ctx.core.launchGuard, {
      status: combat.standing.legalStatus,
      penalty: manifestPenalty(cargo, commodities, "export"),
      goods: restrictedGoods(cargo, commodities, "export"),
      formatStatus: (status) =>
        labels === undefined
          ? String(status)
          : formatLegalStatus(labels, status),
    });
    ctx.core.launchGuard = state;
    if (warning !== undefined) onLaunchWarning();
    return forward;
  }

  /**
   * The drain both entry points share (Pitfall 3): the keyboard commands plus
   * `pending`, the launch filter, the launch pre-roll start or the pre-launch
   * autosave, the hyperspace edge mapping and one input frame stored in
   * `ctx.core.currentFrame`. Keeping one path means the manual clock cannot
   * drift from the realtime one.
   */
  function drain(
    currentState: FlightState,
    currentInput: KeyboardInputSource,
  ): Drained {
    let drained: Command[] = [
      ...currentInput.drainCommands(),
      ...pending,
    ].filter(
      (command) =>
        command.kind !== "launch" ||
        (currentState.mode === "docked" &&
          ctx.station.stationScreen === "home"),
    );
    pending.length = 0;
    const launchPressed =
      currentState.mode === "docked" &&
      ctx.station.stationScreen === "home" &&
      drained.some((command) => command.kind === "launch");
    if (launchPressed && !launchSequence.preRolling && !confirmLaunch()) {
      // D-07: the press only asked. Neither the pre-roll nor the pre-launch
      // anchor happens; a press while the pre-roll runs is never asked, and
      // neither is the launch that `stepFixed` injects at its end.
      drained = drained.filter((command) => command.kind !== "launch");
    } else if (launchPressed) {
      // Quick 261118-os8: in a real-time session a launch starts the pre-roll
      // and reaches the sim only on the step that ends it (`stepFixed`), where
      // the D-17 anchor is taken. A press while one runs changes nothing.
      const wasPreRolling = launchSequence.preRolling;
      if (launchSequence.startPreRoll()) {
        drained = drained.filter((command) => command.kind !== "launch");
        if (!wasPreRolling) onPreRollStart();
      } else {
        // No pre-roll (the manual clock, D-09): the pre-launch anchor is
        // taken here, while the state is still docked, before `beginLaunch`
        // applies the +600 s transition on the first step (D-17).
        autosave();
      }
    }
    // D-06: while a countdown runs, the same key aborts it at no cost. The
    // mapping walks the drained array in input order, so two presses drained
    // into one frame start then cancel (G-6), and no app timer or double
    // command exists.
    const commands = mapHyperspaceBeginEdges(
      drained,
      currentState.hyperspaceCountdown > 0,
    );
    // One immutable frame per rendered frame, shared by every fixed step.
    const frameInput = guardJettison(currentState, currentInput.frame());
    ctx.core.currentFrame = frameInput;
    return { commands, frameInput };
  }

  /**
   * The not-paused branch of a rendered frame: drain, filter, anchor, map, take
   * one input frame and run the whole fixed steps the delta owes. Returns the
   * interpolation alpha.
   */
  function advanceFrame(delta: number): number {
    const currentState = ctx.core.state;
    const currentInput = ctx.runtime.input;
    const currentLoop = ctx.runtime.loop;
    if (
      currentState === undefined ||
      currentInput === undefined ||
      currentLoop === undefined
    ) {
      return 0;
    }

    const { commands, frameInput } = drain(currentState, currentInput);
    return currentLoop.advance(delta, commands, (stepCommands) => {
      stepFixed(stepCommands, frameInput);
    });
  }

  /**
   * The steps of the chart branch (WORLD-11) and of the status overlay branch
   * (Phase 24, D-07): the simulation keeps running behind the opaque overlay in
   * flight, as in Oolite. It runs the whole fixed steps the
   * delta owes (the same `MAX_STEPS_PER_FRAME` and `MAX_FRAME_DELTA` bounds as
   * `advanceFrame`, D-03) with no commands and the zero input frame, so
   * nothing pressed while the overlay is open steers the ship. It never drains
   * the keyboard (the frame loop already did), never touches `pending` and
   * never autosaves: the pre-launch anchor belongs to the docked drain.
   */
  function advanceBehind(delta: number): void {
    const currentState = ctx.core.state;
    const currentInput = ctx.runtime.input;
    const currentLoop = ctx.runtime.loop;
    if (
      currentState === undefined ||
      currentInput === undefined ||
      currentLoop === undefined
    ) {
      return;
    }
    ctx.core.currentFrame = ZERO_FRAME;
    currentLoop.advance(delta, [], (stepCommands) => {
      stepOnce(stepCommands, ZERO_FRAME);
    });
  }

  /**
   * The manual clock (D-09): step exactly `n` fixed ticks synchronously and
   * return the new tick. Honoured only under `?test=1&clock=manual`; every
   * unsafe call is refused with the tick unchanged and nothing stepped, drained
   * or tainted: a disposed session (checked first), a flag-less session, an `n`
   * that is not a safe integer in 1..`MAX_ADVANCE_TICKS`, a paused session, an
   * open Save/Load screen, an open chart or status overlay while not in flight,
   * a session without a state, or a latched game over (a dead world is frozen,
   * D-01; the refusal comes before `markHookMutation`, so it does not taint).
   *
   * The session is tainted before the first step (so the pre-launch autosave
   * and every docked autosave inside or after the call skip), the
   * drain runs once, the drained commands go to the first tick only and every
   * tick shares the one input frame. With the chart or the F5 status overlay
   * open in flight it steps behind it as the frame loop does (WORLD-11): no
   * drain, no commands and the zero input frame. The loop stops early when a step disposes or
   * pauses the session, opens the Save/Load screen, latches the game over (the
   * step that killed the player) or changes whether the chart or the status
   * overlay is open (a step that opens it, or a dock or a jump that closes it).
   *
   * A step that throws is not caught: the error reaches the caller (a test
   * spec). The session is already tainted, so no save can be written, and
   * `ctx.core.currentFrame` and `pending` stay as the drain left them; that is
   * accepted for a test-only hook.
   */
  function advanceTicks(n: number): number {
    const currentState = ctx.core.state;
    const currentInput = ctx.runtime.input;
    if (
      ctx.runtime.disposed ||
      !ctx.runtime.testFlags.manualClock ||
      !Number.isSafeInteger(n) ||
      n < 1 ||
      n > MAX_ADVANCE_TICKS ||
      ctx.runtime.paused ||
      ((ctx.chart.chartOpen || ctx.flightStatus.open) &&
        currentState?.mode !== "inFlight") ||
      ctx.save.saveScreenOpen ||
      ctx.runtime.gameOver ||
      currentState === undefined ||
      currentInput === undefined
    ) {
      return currentState?.tick ?? 0;
    }

    markHookMutation();
    const chartOpenAtStart = ctx.chart.chartOpen;
    const statusOpenAtStart = ctx.flightStatus.open;
    let commands: readonly Command[] = [];
    let frameInput: InputFrame = ZERO_FRAME;
    if (chartOpenAtStart || statusOpenAtStart) {
      // Behind an opaque overlay: no drain, no commands, the zero frame.
      ctx.core.currentFrame = ZERO_FRAME;
    } else {
      ({ commands, frameInput } = drain(currentState, currentInput));
    }
    for (let step = 0; step < n; step += 1) {
      stepFixed(step === 0 ? commands : [], frameInput);
      if (
        ctx.runtime.disposed ||
        ctx.runtime.paused ||
        ctx.chart.chartOpen !== chartOpenAtStart ||
        ctx.flightStatus.open !== statusOpenAtStart ||
        ctx.save.saveScreenOpen ||
        ctx.runtime.gameOver
      ) {
        break;
      }
    }
    return ctx.core.state?.tick ?? 0;
  }

  return { advanceFrame, advanceBehind, advanceTicks, stepOnce };
}

export type SimDriver = ReturnType<typeof createSimDriver>;

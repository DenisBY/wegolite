// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The composed simulation step (FOUND-11, D-14).
 *
 * `stepSim` is the one function the session calls per fixed step: it runs the
 * unchanged `stepFlight` first and then `stepWorld`. The world side mutates
 * the `FlightState` in two places only: the collision stage
 * (`./combat/collide.ts`, CBT-18, D-01), inside `resolveShots`, which writes
 * the player's `drift` and `position` when the player's hull touches a ship,
 * pod or plate (only with the app's `CombatOptions.collisions` opt-in), and
 * the explosion blast (`./world/debris.ts`, D-03), whose push on the in-flight
 * player is added to its `drift` (only with debris content): the push of the
 * wrecks that burnt out in `stepWorld` right after it (plan 23-29, here), and
 * the push of the tick's kills after them (`resolveShots`). The world
 * enters `stepFlight` read-only, as a ship field (WORLD-10): mass lock and
 * jump blockage count the NPC ships, and `stepFlight` never mutates the
 * world.
 */

import { AI_REGISTRY } from "./ai/registry.js";
import {
  alertFlags,
  dialAltitude,
  flightAlertCondition,
  hostilesNearPlayer,
  stationHostileToPlayer,
} from "./combat/alert.js";
import type { FlightAlertCondition } from "./combat/alert.js";
import { stationContactByOctree } from "./combat/collide.js";
import { COBRA_MAX_ENERGY } from "./combat/constants.js";
import { NO_LASER } from "./combat/mounts.js";
import type { LaserMounts } from "./combat/mounts.js";
import { dockScrapeRecords } from "./combat/dock-scrape.js";
import { isPlayerFleeing, stepFleeing } from "./combat/fleeing.js";
import type { FleeingInputs } from "./combat/fleeing.js";
import type { PodTickFacts } from "./combat/ident.js";
import { rotatePlayerCargo, stepPlayerJettison } from "./combat/jettison.js";
import type { HitRecord } from "./combat/ledger.js";
import { cabinTempGauge } from "./combat/shields.js";
import { stellarContacts } from "./combat/stellar.js";
import {
  applyPlayerPush,
  resolveShots,
  stepPlayerCombat,
} from "./combat/step.js";
import type { ShotRequest } from "./combat/step.js";
import { stowCaptures } from "./combat/scoop.js";
import type { PlayerCapture } from "./combat/scoop.js";
import type { PlayerCombatState } from "./combat/state.js";
import type { Command } from "./commands.js";
import type { SimEvent } from "./events.js";
import type { FlightConfig } from "./flight/config.js";
import type { ControlIntent } from "./flight/controller.js";
import { sanitizeFlightState } from "./flight/sanitize.js";
import type { FlightState } from "./flight/state.js";
import { requireStepDt, stepFlight } from "./flight/step.js";
import type { FlightTickFacts, StepOptions } from "./flight/step.js";
import { massLocked as bodyMassLocked } from "./flight/torus.js";
import { dockFineDraw, marksForFinesOnDocking } from "./law/dock-check.js";
import type { DockLawFacts } from "./law/dock-check.js";
import { legalStatusWord } from "./law/legal-status.js";
import type { NpcStepFacts, PlayerThreatFacts } from "./npc/stats.js";
import { mountRange } from "./npc/weapons.js";
import {
  ESCAPE_RESCUE_TICKS,
  ESCAPE_SEQUENCE_TICKS,
  ejectEscapePod,
  rescueClockDelta,
} from "./player/escape-pod.js";
import { MAX_MISSILES } from "./player/outfitting.js";
import { explodeDoppelganger } from "./world/doppelganger.js";
import { NO_ENTITY } from "./world/ids.js";
import type { SystemLayout } from "./world/layout.js";
import type { BlastPush } from "./world/debris.js";
import { createShipField } from "./world/ship-field.js";
import { stationRandomFor } from "./world/station-responder.js";
import { stepWorld } from "./world/step.js";
import type { World } from "./world/world.js";

/**
 * One fixed step: `stepFlight`, then, only when a combat state is passed,
 * `stepPlayerCombat`, then, only when a world is passed, the player is
 * launching, in flight or riding the escape pod after the flight step, and the
 * flight events hold no
 * `hyperspaceJumped`, the player's cargo keys (`stepPlayerJettison`, then
 * `rotatePlayerCargo`, with a combat state and in flight) and `stepWorld`, then
 * `resolveShots`. Returns the flight events followed by the combat and cargo
 * events, the world events and the resolution events.
 *
 * Jump-step rule (PROJECT.md Key Decisions row (h)): on the step that emits
 * `hyperspaceJumped` the player is still at the departure pose and `layout` is
 * still the origin's; the app installs the arrival pose and replaces the world
 * right after the step, when it dispatches the event, so the old world is not
 * stepped on that tick. The contact pass (`stellarContacts`) does not run on it
 * either (D-17): the arrival never moves a dead player, so a death in the old
 * system would be shown in the new one. The rule is deterministic and identical
 * at every frame cadence, because it reads only the step's own events.
 *
 * `resolveShots` gets the layout too: the AI events the kills post are delivered
 * at once, before the tick's second commit (`drainAiEventsNow`, FOUND-19), and
 * that drain builds a world view over the layout.
 *
 * Ship field: when a world is passed, one `ShipField` is built from it before
 * the flight step, so the flight step sees the world as it stood at the end of
 * the previous tick (the world is stepped after the flight step). The field is
 * read-only and is built once per tick.
 *
 * Slot damage (DOCK-09): each `scrape` flight event of the tick becomes one
 * `"scrape"` record from the main station (`dockScrapeRecords`), passed to
 * `resolveShots`, which applies it after the collision records. It needs no
 * world and no hull table.
 *
 * Contact with the planet or the sun (DEATH-03, Phase 29): `stellarContacts`
 * reads the poses once, after the world step and before `resolveShots`, whose
 * collision stage moves ships at once, so a push out of a shallow contact on
 * the same tick does not undo it (D-18; Oolite finds every pair of a frame
 * before it answers one, `CollisionRegion.m:324-349`). The player's record
 * needs no world and no hull table.
 *
 * Burning (DEATH-07, Phase 30): a cabin above 256 degrees gives one `"heat"`
 * record from `stepPlayerCombat`, passed to `resolveShots`, which applies it
 * last. It needs no world and no hull table either.
 *
 * Combat (CBT-04 to CBT-07, DOCK-10): the optional trailing `combat` state is
 * the player's views, lasers, shields and energy. A caller that passes none
 * has no player combat step (no lasers, shields, cabin heat or ident lock). The
 * cabin reads the sun of `layout` at the pose the flight step left, and takes no
 * step on the tick of a jump (Phase 30, D-14). Shots are
 * queued before the world step and resolved after it, so a hit lands at one
 * fixed point of the tick and `stepWorld` always sees the energy of the
 * previous tick (RESEARCH A6). The shots are resolved against the world only
 * when the world was stepped this tick, and then whether or not `combat` was
 * passed: the NPC shots, the ledger, the kills, the immediate AI drain and the
 * second `commitWorld` never depend on the player's combat state.
 *
 * The escape pod (Phase 31, DEATH-02): the eject command, and the end of the
 * ride, are handled before `stepFlight`, after the tick's start reads (the
 * fleeing inputs, the station contact, the dock law), the sanitiser and the dt
 * check. `ejectEscapePod` (`./player/escape-pod.ts`) needs the combat state
 * and the world, which `stepFlight` does not have. The eject's events lead the
 * tick's events. The rescue fact goes to `stepFlight`, which docks the pod
 * through `enterDocked`; the world is not stepped on that tick. The abandoned
 * ship (`./world/doppelganger.ts`) is spawned by the eject and explodes in the
 * same block on tick E+1200, before the world step of that tick.
 *
 * Legal status (LAW-01, D-03): with a combat state, a tick after which the word
 * for the player's status differs from the word before it ends with one
 * `legalStatusChanged`, its last event.
 */
export function stepSim(
  player: FlightState,
  world: World | undefined,
  layout: SystemLayout,
  config: FlightConfig,
  intent: ControlIntent,
  commands: readonly Command[],
  dt: number,
  options?: StepOptions,
  combat?: PlayerCombatState,
): SimEvent[] {
  // A dead player freezes the simulation (D-01): no field, tick or hash moves.
  if (player.mode === "dead") return [];
  const wordBefore = combat && legalStatusWord(combat.standing.legalStatus);
  // The ship field weighs NPC ships by their compiled masses and pods, plates
  // and wrecks by the debris models (D-06, D-06a).
  const debris = options?.combat?.debris;
  const ships =
    world === undefined
      ? undefined
      : createShipField(world, options?.hyperspace?.shipMasses, debris);
  // The fleeing machine's inputs as Oolite's update start sees them (review
  // fix F1): `updateAlertCondition` runs before the frame's controls, fire,
  // flight and bookkeeping (`PlayerEntity.m:2384-2432`), so the alert, the
  // speed, the energy, the shields and the last shot are all taken before this
  // tick's flight and combat steps, and a change made on tick N is first read
  // on tick N + 1.
  const fleeingStart =
    world === undefined || combat === undefined
      ? undefined
      : fleeingInputsAtStart(combat, { player, layout, world }, config);
  // The player's station contact (Phase 22.2, D-04, D-05, D-05a): the collision
  // stage's whenever both hulls are loaded and this tick has a world and a
  // combat state (the conditions under which the stage holds the player);
  // otherwise the dock contact box answers.
  const stationOctree =
    world !== undefined &&
    combat !== undefined &&
    stationContactByOctree(options, layout);
  const flightFacts: FlightTickFacts = { stationOctree };
  // The docking computer's law (LAW-03, D-08), read at the tick's start as
  // Oolite's `handleAutopilotOn:` reads the alert its update already set; only
  // on a tick that asks the computer, and only with a combat state.
  const dockLaw =
    combat !== undefined &&
    commands.some((command) => command.kind === "dockingComputer")
      ? dockLawAtStart(combat, { player, layout, world })
      : undefined;
  const tickAtStart = player.tick;
  // The pod block (Phase 31, DEATH-02): every start-of-tick change of the
  // escape pod, after the tick's start reads above (Oolite's
  // `updateAlertCondition` runs before `pollControls:`, where the eject
  // happens, `PlayerEntity.m:2380-2440`) and before the flight, combat, world
  // and shot stages, so another ship's shot resolved later in this tick finds
  // no player to hit (Oolite updates the player before the other ships fire).
  const podEvents: SimEvent[] = [];
  let escapeRescue: FlightTickFacts["escapeRescue"];
  let podTick: PodTickFacts | undefined;
  const ejectAsked = commands.some(
    (command) => command.kind === "ejectEscapePod",
  );
  if (ejectAsked || player.mode === "escapePod") {
    // The shared guard, in `stepFlight`'s own order: the sanitiser, then the
    // dt check. No change below runs before the dt check, so a bad dt throws
    // with the flight state, the combat state and the world as they were (but
    // for the sanitiser's own repair), and each change acts on a sanitised
    // pose; `stepFlight`'s sanitiser then finds nothing to repair.
    sanitizeFlightState(player, layout, config);
    requireStepDt(dt, "stepSim");
    // A copy, never the reference, taken before the eject moves the pose: the
    // position the tick's targets are measured from (`updateIdentTarget`). No
    // field stores it (D-13).
    podTick = {
      dt,
      startPosition: {
        x: player.position.x,
        y: player.position.y,
        z: player.position.z,
      },
    };
    // One eject per tick: a second command finds the pod and is silent.
    if (ejectAsked) {
      podEvents.push(...ejectEscapePod(player, combat, world, options, config));
    }
    // The abandoned ship's explosion (D-01), by the same live timer as the
    // rescue below and with the same `>=`: tick E+1200, Oolite's
    // `shot_time > ESCAPE_SEQUENCE_TIME` (`PlayerEntity.m:2678`, `:2717`). It
    // is resolved here, before the world step of the tick. The id is cleared
    // whether or not anything exploded (an NPC may have destroyed the ship, or
    // the id may be stale), so no later tick tries again.
    if (
      player.mode === "escapePod" &&
      combat !== undefined &&
      world !== undefined &&
      player.doppelgangerId !== NO_ENTITY &&
      combat.shotTicks.fore >= ESCAPE_SEQUENCE_TICKS
    ) {
      explodeDoppelganger(world, player.doppelgangerId, podEvents);
      player.doppelgangerId = NO_ENTITY;
    }
    // The rescue, by the live forward shot timer read after the eject. On
    // every ride tick after the eject tick E it equals its start-of-tick value
    // (k on tick E+k); on tick E the eject has just set it to 0, and before
    // the eject it may be the saturated timer of a player who never fired, so
    // it is never read before the eject. `>=` at the start of tick E+1380 is
    // Oolite's strict test after its eject frame's bookkeeping (see
    // `./player/escape-pod.ts`).
    if (
      player.mode === "escapePod" &&
      combat !== undefined &&
      world !== undefined &&
      combat.shotTicks.fore >= ESCAPE_RESCUE_TICKS
    ) {
      // "reset legal status again! Could have changed if a previously launched
      // missile hit a clean NPC while in the escape pod" (`PlayerEntity.m:2681-2683`).
      combat.standing.legalStatus = 0;
      // Keyed on the eject tick E: (E + 1380) - 1380. No field stores it (D-13).
      escapeRescue = {
        clockDelta: rescueClockDelta(
          world.worldSeed,
          tickAtStart - combat.shotTicks.fore,
        ),
      };
    }
  }
  const events = stepFlight(
    player,
    layout,
    config,
    intent,
    commands,
    dt,
    options,
    ships,
    {
      ...flightFacts,
      ...(dockLaw === undefined ? {} : { dockLaw }),
      ...(escapeRescue === undefined ? {} : { escapeRescue }),
    },
  );
  const flightEvents = [...events];
  // The eject's events lead the tick's events, before the flight events.
  events.unshift(...podEvents);
  // The fine roll of a docking by computer (LAW-03, plan 25-16), before the
  // tick's events leave, so the app's docked case finds the mark.
  if (combat !== undefined && world !== undefined) {
    rollDockingFine(combat, flightEvents, {
      worldSeed: world.worldSeed,
      tick: tickAtStart,
      government: options?.government,
    });
  }
  // The slot's band damage (DOCK-09, D-05): one record per band tick, read
  // from the speed the band tick had, before any later stage can touch it.
  const stationScrapes = dockScrapeRecords(flightEvents, player, layout, dt);

  let shots: ShotRequest[] = [];
  let heatRecords: readonly HitRecord[] = [];
  if (combat !== undefined) {
    const stepped = stepPlayerCombat(
      combat,
      player,
      intent,
      commands,
      flightEvents,
      options,
      dt,
      layout,
    );
    events.push(...stepped.events);
    shots = stepped.shots;
    heatRecords = stepped.heatRecords;
  }

  const jumped = flightEvents.some(
    (event) => event.kind === "hyperspaceJumped",
  );
  let worldStepped = false;
  let facts: NpcStepFacts | undefined;
  // The main station's random source of this tick (plan 25-13): one stream,
  // handed to the world step and the shot resolution, so the station's draws
  // continue over its evaluation, its events and the hits on it.
  const stationRandom =
    world === undefined ? undefined : stationRandomFor(world, player.tick);
  if (
    world !== undefined &&
    // The world steps on while the pod rides (Phase 31): Oolite's universe
    // updates every entity in the escape sequence too.
    (player.mode === "launching" ||
      player.mode === "inFlight" ||
      player.mode === "escapePod") &&
    !jumped
  ) {
    // The dump key, then the rotate key (D-03), work in flight only: Oolite polls
    // them there and in the witchspace countdown (`PlayerEntityControls.m:658-663`,
    // 1465-1479), which Wegolite flies in flight. Before the facts, so they carry
    // the hold the dump left.
    if (combat !== undefined && player.mode === "inFlight") {
      events.push(
        ...stepPlayerJettison(combat, {
          player,
          world,
          layout,
          config,
          intent,
          options,
          firedThisTick: shots.length > 0,
        }),
      );
      for (const command of commands) {
        if (command.kind === "rotateCargo") {
          events.push(...rotatePlayerCargo(combat));
        }
      }
    }
    facts = npcStepFactsFor(options, combat, { player, layout, world }, config);
    if (combat !== undefined && fleeingStart !== undefined) {
      facts = stepPlayerFleeing(combat, facts, fleeingStart);
    }
    // The burnt-out wrecks' blasts on the in-flight player (plan 23-29): the
    // world step accumulates, this step adds it to the drift once.
    const heatDeathPush: BlastPush = { x: 0, y: 0, z: 0 };
    // The pods the player's scoop took (CBT-11): the world step accumulates,
    // this step puts them into the hold, before the collision stage reads it.
    const captures: PlayerCapture[] = [];
    events.push(
      ...stepWorld(
        world,
        player,
        layout,
        dt,
        AI_REGISTRY,
        facts,
        heatDeathPush,
        captures,
        stationRandom,
      ),
    );
    applyPlayerPush(player, heatDeathPush);
    if (combat !== undefined && facts.playerScoop !== undefined) {
      events.push(
        ...stowCaptures(combat, captures, facts.playerScoop.capacityPods),
      );
      // A scooped pod is no target (`isValidTarget`, `PlayerEntity.m:3614`) and
      // `primaryTarget` drops it without a message (`ShipEntity.m:8718-8733`),
      // so the lock goes here, before `updateIdentTarget` would report it lost.
      if (captures.some(({ pod }) => pod === combat.identTarget)) {
        combat.identTarget = NO_ENTITY;
      }
    }
    worldStepped = true;
  }
  // Before the collision stage moves a ship (D-18), and never on the jump tick,
  // where the player still stands in the system it has left (D-17).
  const stellarRecords = jumped
    ? []
    : stellarContacts(world, worldStepped, player, layout);

  events.push(
    ...resolveShots(
      world,
      worldStepped,
      player,
      combat,
      shots,
      options,
      dt,
      layout,
      undefined,
      undefined,
      stationScrapes,
      facts,
      stationRandom,
      stellarRecords,
      heatRecords,
      podTick,
    ),
  );
  if (combat !== undefined && wordBefore !== undefined) {
    const word = legalStatusWord(combat.standing.legalStatus);
    if (word !== wordBefore) {
      events.push({ kind: "legalStatusChanged", from: wordBefore, to: word });
    }
  }
  return events;
}

/**
 * What the fleeing machine reads (`PlayerEntity.m:3081-3097`), taken at the
 * tick's start, before the flight and combat steps, as Oolite's
 * `updateAlertCondition` reads it at the start of the player's update (review
 * fix F1): the alert condition (`playerAlertCondition`), `flightSpeed`, the
 * energy, both shields, `t - last_shot_time` (`lastShotTicks`, which runs
 * while docked) and the dump latch as the previous tick left them.
 */
function fleeingInputsAtStart(
  combat: PlayerCombatState,
  alert: PlayerAlertInputs,
  config: FlightConfig,
): FleeingInputs {
  return {
    alert: playerAlertCondition(combat, alert),
    ticksSinceShot: combat.lastShotTicks,
    speed: alert.player.speed,
    maxSpeed: config.maxSpeed,
    energy: combat.energy,
    fwdShield: combat.fwdShield,
    aftShield: combat.aftShield,
    cargoDumpedSinceShot: combat.cargoDumpedSinceShot,
  };
}

/**
 * One step of the player's fleeing status (`PlayerEntity.m:3081-3097`, plan
 * 23.1-06) on the inputs taken at the tick's start (`fleeingInputsAtStart`).
 * Writes `combat.fleeing` and returns the facts with `playerFleeing` set while
 * the status is at or above CARGO.
 *
 * It runs only on the ticks `stepSim` steps the world: not on the jump tick
 * and not while docked, where Oolite's machine would answer NONE from the
 * docked alert, which `dockReset` already wrote (FIDELITY E-329).
 */
function stepPlayerFleeing(
  combat: PlayerCombatState,
  facts: NpcStepFacts,
  inputs: FleeingInputs,
): NpcStepFacts {
  combat.fleeing = stepFleeing(combat.fleeing, inputs);
  return isPlayerFleeing(combat.fleeing)
    ? { ...facts, playerFleeing: true }
    : facts;
}

/**
 * What the docking computer reads of the law (`DockLawFacts`): the player's
 * alert condition (red is `ALERT_CONDITION_RED`), the legal status and the
 * main station's hostility to the player, all before this tick's flight step.
 */
function dockLawAtStart(
  combat: PlayerCombatState,
  inputs: PlayerAlertInputs,
): DockLawFacts {
  return {
    redAlert: playerAlertCondition(combat, inputs) === ALERT_CONDITION.red,
    legalStatus: combat.standing.legalStatus,
    stationHostile:
      inputs.world !== undefined && stationHostileToPlayer(inputs.world),
  };
}

/**
 * Oolite's fine roll of a fast docking (`PlayerEntityControls.m:4725-4734`):
 * on the tick a docking by computer completes, an offender may be marked for
 * fines (`marksForFinesOnDocking`, the keyed draw `dockFineDraw` of the
 * tick's start). An existing mark stays, as `markForFines` returns early; a
 * clean player and a step without the government fact never roll.
 */
function rollDockingFine(
  combat: PlayerCombatState,
  flightEvents: readonly SimEvent[],
  facts: {
    readonly worldSeed: number;
    readonly tick: number;
    readonly government: number | undefined;
  },
): void {
  const { worldSeed, tick, government } = facts;
  if (government === undefined || combat.markedForFines === true) return;
  const legalStatus = combat.standing.legalStatus;
  if (legalStatus <= 0) return;
  if (
    !flightEvents.some(
      (event) => event.kind === "docked" && event.via === "computer",
    )
  ) {
    return;
  }
  const draw = dockFineDraw(worldSeed, tick);
  if (marksForFinesOnDocking({ draw, government, legalStatus })) {
    combat.markedForFines = true;
  }
}

/** What the player's alert condition is read from besides the combat state. */
export interface PlayerAlertInputs {
  readonly player: FlightState;
  readonly layout: SystemLayout;
  /** The world whose ships may be hostile to the player; none when absent. */
  readonly world: World | undefined;
}

/** Oolite's `ALERT_CONDITION_*` (`ShipEntity.h:169-172`) for a flight alert. */
const ALERT_CONDITION: Readonly<Record<FlightAlertCondition, number>> = {
  green: 1,
  yellow: 2,
  red: 3,
};

/**
 * The player's alert condition (`PlayerEntity.m:5117-5137`): 0 docked, else
 * the flight alert from the flags (`PlayerEntity.m:2976-2993`) with the inputs
 * the HUD's condition light uses (`conditionOf`, `src/app/hud-model.ts`): the
 * torus mass lock or the body mass lock, the energy, the cabin temperature,
 * the altitude dial and the hostiles near the player.
 */
function playerAlertCondition(
  combat: PlayerCombatState,
  inputs: PlayerAlertInputs,
): number {
  const { player, layout, world } = inputs;
  if (player.mode === "docked") return 0;
  const flags = alertFlags({
    massLocked:
      player.torus.massLocked || bodyMassLocked(player.position, layout),
    energy: combat.energy,
    maxEnergy: COBRA_MAX_ENERGY,
    heatLevel: cabinTempGauge(combat),
    altitudeDial: dialAltitude(player.position, layout),
    hostiles: hostilesNearPlayer(world, player.position, layout),
  });
  return ALERT_CONDITION[flightAlertCondition(flags)];
}

/**
 * The facts `stepSim` hands to the world step and to the tick's immediate AI
 * drain, built once per stepped tick. Absent keys are omitted
 * (exactOptionalPropertyTypes), so a caller that supplies none of them builds
 * `{}` and every world steps as before.
 *
 * - `flight`, `masses`: the steering facts (`StepOptions.npcFlight`,
 *   `hyperspace.shipMasses`). The player's collision radius is the compiled
 *   constant, so no hull table is read here.
 * - `system`: `StepOptions.aiSystem` (Phase 23, plan 23-04; the app fills it in
 *   plan 23-24).
 * - `playerIdentTarget`: the player's locked ident target
 *   (`PlayerCombatState.identTarget` as `stepPlayerCombat` left it this tick),
 *   omitted when none is locked (`NO_ENTITY`) or when there is no combat state.
 *   Oolite's ident lock makes the locked ship the player's primary target
 *   (`PlayerEntity.m:3739-3746`), which the NPC AI reads.
 * - `playerAlert` (plan 23-34): the player's alert condition, read by
 *   `WorldView.alertCondition(PLAYER_ID)`; built only with both a combat state
 *   and `alert`, the inputs besides it (`stepSim` passes both). Its reader in
 *   the priority AI is `threatAssessment`'s player term
 *   (`oolite-priorityai.js:1386-1392`), which needs `full` false: in the
 *   trader and escort reach `oddsAssessment` runs only after
 *   `conditionInCombat()` returned true (`:1573-1590`, `full` from it at
 *   `:1138-1140`), so the term first matters for the pirate conditions of
 *   Phase 23.1 (`:3621`, `:6278`). D8's fixed player role does not make it
 *   false, because `this.playerRole` is undefined after the constructor until
 *   `shipInRoleCategory(player)` runs (`:63`, `:1316-1322`).
 * - `playerScore` (plan 23-34): `combat.standing.kills`, Oolite's
 *   `player.score`; omitted when 0 or without a combat state (the view reads 0).
 * - `playerThreat` (plan 23-38): the player's hull facts of
 *   `WorldView.threatAssessment` (`OOJSShip.m:3797-3916`): the top speed
 *   `config.maxSpeed`, `COBRA_MAX_ENERGY`, the four pylons (`MAX_MISSILES`),
 *   the fitted lasers (`options.combat.mounts`, every facing empty when
 *   absent) and the owned `EQ_ECM` and `EQ_FUEL_INJECTION`
 *   (`options.equipment`). Built only with both a combat state and `config`
 *   (`stepSim` passes both); the view's player then answers 0 without it.
 * - `playerWeaponRange` (plan 23.1-05): the range of the laser on the
 *   player's current view facing (`combat.view`, from `options.combat.mounts`),
 *   Oolite's `currentWeaponStats` (`PlayerEntity.m:5426-5433`), which
 *   `WorldView.targetWeaponRange(PLAYER_ID)` reads at the injector sites
 *   (`ShipEntity.m:4419`, 4647). Omitted without a combat state or when that
 *   facing holds no laser (the view reads 0).
 * - `playerHold` (plan 23.1-07): the player's hold capacity from
 *   `options.combat.internalDamage` (`capacityPods`) and the held pods, the
 *   length of the combat state's stored hold (Phase 24, D-01; 0 without a
 *   combat state), which `WorldView.cargoSpace(PLAYER_ID)` reads for a
 *   pirate's victim scan (`oolite-priorityai.js:2302`). Omitted without those
 *   facts (the view reads an empty hold of capacity 0).
 * - `playerScoop` (CBT-11, plan 24-07): the player's scoop fitting
 *   (`options.combat.scoop`) with the held pods, the length of the stored hold,
 *   which the tractor reads; it does not depend on the internal-damage facts.
 *   Omitted without that fitting or without a combat state. Kept while the
 *   player rides the escape pod (Phase 31): Oolite removes only the pod from
 *   the equipment, so a pod in tow at the eject is still pulled, released or
 *   scooped by the towed pod's own update (`ShipEntity.m:3729-3803`), and the
 *   pod takes no new one, as it has no collider.
 * - `playerLaw` (plan 25-03): the combat state itself, so a script's write to
 *   the player's status is read by the next ship in the same tick.
 * - `playerFleeing` (plan 23.1-06) is not built here: `stepSim` adds it after
 *   the fleeing machine has stepped on the inputs it took at the tick's start
 *   (`stepPlayerFleeing`), so a builder that reads the combat state before the
 *   machine never hands the AI the previous tick's answer.
 * - `dock`, `hulls`, `debris` (plans 23-17 and 23-18): the main station's port
 *   (`StepOptions.dock`), the NPC hull boxes and the whole debris content
 *   (`options.combat.debris`), whose pod, plate and wreck masses the launch
 *   occupancy test weighs.
 * - `octrees` (plan 32-09): the hull octrees (`options.combat.hulls`), on
 *   which the world step's self-destruct places an exploding hull's wrecks.
 * - `launch` (plan 25-14): the main station's launch facts
 *   (`StepOptions.stationLaunch`), which the launch rules and the release of
 *   the queue read; omitted without them, and then nothing is launched.
 * - `repopulation` (Phase 26): the repopulator's facts
 *   (`StepOptions.repopulation`); omitted without them, and then the
 *   repopulation clock never arms.
 */
export function npcStepFactsFor(
  options: StepOptions | undefined,
  combat: PlayerCombatState | undefined,
  alert?: PlayerAlertInputs,
  config?: FlightConfig,
): NpcStepFacts {
  const flight = options?.npcFlight;
  const masses = options?.hyperspace?.shipMasses;
  const warheads = options?.warheads;
  const system = options?.aiSystem;
  const identTarget = combat?.identTarget ?? NO_ENTITY;
  const score = combat?.standing.kills ?? 0;
  const weaponRange =
    combat === undefined
      ? 0
      : mountRange((options?.combat?.mounts ?? NO_MOUNTS)[combat.view]);
  const dock = options?.dock;
  const launch = options?.stationLaunch;
  const repopulation = options?.repopulation;
  const debris = options?.combat?.debris;
  const hold = options?.combat?.internalDamage;
  const scoop = options?.combat?.scoop;
  const hulls = debris?.hulls;
  const octrees = options?.combat?.hulls;
  return {
    ...(flight === undefined ? {} : { flight }),
    ...(masses === undefined ? {} : { masses }),
    ...(warheads === undefined ? {} : { warheads }),
    ...(system === undefined ? {} : { system }),
    ...(identTarget === NO_ENTITY ? {} : { playerIdentTarget: identTarget }),
    ...(combat === undefined || alert === undefined
      ? {}
      : { playerAlert: playerAlertCondition(combat, alert) }),
    ...(score === 0 ? {} : { playerScore: score }),
    ...(combat === undefined ? {} : { playerLaw: combat }),
    ...(combat === undefined || config === undefined
      ? {}
      : { playerThreat: playerThreatFacts(options, config) }),
    ...(weaponRange === 0 ? {} : { playerWeaponRange: weaponRange }),
    ...(hold === undefined
      ? {}
      : {
          playerHold: {
            capacity: hold.capacityPods,
            held: combat?.hold.length ?? 0,
          },
        }),
    ...(scoop === undefined || combat === undefined
      ? {}
      : { playerScoop: { ...scoop, held: combat.hold.length } }),
    ...(dock === undefined ? {} : { dock }),
    ...(launch === undefined ? {} : { launch }),
    ...(repopulation === undefined ? {} : { repopulation }),
    ...(hulls === undefined ? {} : { hulls }),
    ...(debris === undefined ? {} : { debris }),
    ...(octrees === undefined ? {} : { octrees }),
  };
}

/** Every facing empty: a step without combat options fits no laser. */
const NO_MOUNTS: LaserMounts = Object.freeze({
  fore: NO_LASER,
  aft: NO_LASER,
  port: NO_LASER,
  starboard: NO_LASER,
});

/** The player's hull facts of the threat assessment (see `npcStepFactsFor`). */
function playerThreatFacts(
  options: StepOptions | undefined,
  config: FlightConfig,
): PlayerThreatFacts {
  const equipment = options?.equipment;
  return {
    maxFlightSpeed: config.maxSpeed,
    maxEnergy: COBRA_MAX_ENERGY,
    missileCapacity: MAX_MISSILES,
    weapons: options?.combat?.mounts ?? NO_MOUNTS,
    hasEcm: equipment?.has("EQ_ECM") ?? false,
    hasFuelInjection: equipment?.has("EQ_FUEL_INJECTION") ?? false,
  };
}

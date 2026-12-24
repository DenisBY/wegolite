// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The ordered event router (Phase 8, D-12 step 8, ARCHITECTURE.md section 4.2).
 *
 * `handleEvent` used to be one switch over every `SimEvent` kind. It is now six
 * gameplay subscribers (`stationFlow`, `damageFlow`, `hudMessages`,
 * `dockFeedback`, `hyperspaceFlow`, `deathFlow`), the world lifecycle subscriber the
 * router builds itself (`worldLifecycle`, plan 08-15) and a router that offers each event to them in
 * `EVENT_SUBSCRIBER_ORDER`. Which subscribers handle which kind is the
 * declarative table `EVENT_KIND_SUBSCRIBER`; the order tests pin it. The
 * `worldLifecycle` subscriber runs right after `stationFlow` on `launched` and
 * `docked`, so every station side effect completes before the world is begun
 * or ended. Every gameplay arm body is the one `handleEvent` carried before the
 * split, with its statement order unchanged.
 *
 * Phase 19 (D-01, D-04, D-07): `equipmentDamaged` and `cargoDestroyed` are
 * routed to `damageFlow` alone. For a damaged item it commits the profile in one
 * atomic update and prints Oolite's HUD message only when its own commit took
 * effect (a destroyed pod has already left the stored hold, Phase 24 D-01, so it
 * only prints), as
 * `hyperspaceFlow` prints `hyperspaceRefused`: only the subscriber that ran the
 * commit knows whether it did (a refused, repeated or stale event prints
 * nothing, T-19-17). It writes no save (D-11). Plan 25-01 (D1) adds
 * `killRewarded` to it for the same reason: the bounty line needs the balance
 * after the commit.
 *
 * Phase 20 (DEATH-01, DEATH-06): `playerDestroyed` is routed to `deathFlow`
 * alone, the seventh subscriber. The router installs the session latch
 * even when a caller supplies no `deathFlow` (the `worldLifecycle` precedent), so
 * no wiring can drop it: the latch is set synchronously inside the dispatch of
 * the lethal tick's event, before any later step, frame, timer or key handler.
 *
 * Quick 261212-dnv (v2.4 audit W-2): `aiFaulted` is routed to `aiFaultLog`
 * alone, the eighth and last subscriber. The router installs
 * `createAiFaultLog(ctx)` when a caller supplies none, so ordinary play prints
 * one `Wegolite:` console warning per faulted entity per world.
 *
 * Order independence with plan 08-11 (which widens `SimEvent` with reserved
 * kinds in the same wave): the table is keyed to the literal `RoutedKind` union
 * of the 34 routed kinds, never to the full `SimEvent` kind union, and every
 * read of it with a value that is not already a `RoutedKind` goes through
 * `isRoutedKind`. The only mention of the full union's kind type is the
 * `satisfies` check on `ROUTED_EVENT_KINDS`. There is no exhaustive check and no
 * throwing default: an unrouted kind passes through harmlessly.
 *
 * Node-safe: every collaborator arrives through the subscriber deps, so a unit
 * test passes recording doubles.
 */

import type { Commodity, CommodityUnit } from "../../content/types.js";
import type { ExplosionSettings } from "../../render/bodies/explosions.js";
import { MESSAGE_DURATION_SECONDS } from "../../render/hud/messages.js";
import type { MessageQueue } from "../../render/hud/messages.js";
import type {
  DockDeniedReason,
  HyperspaceRefusal,
  PlayerDeathCause,
  SimEvent,
  WitchspaceBlocker,
} from "../../sim/events.js";
import { isPlayerPodEjected } from "../../sim/combat/jettison.js";
import { poseOf } from "../../sim/flight/state.js";
import { PLAYER_COMMS_REF } from "../../sim/ai/priority/comms.js";
import { expandComms } from "../../ui/comms-text.js";
import { crewName } from "../../ui/crew-name.js";
import {
  COMMANDER_NAME,
  SHIP_NAME,
  legalStatusLabel,
} from "../../ui/station-model.js";
import type { DockingReport, FineReport } from "../../ui/station-model.js";
import { rescueLines } from "../../ui/rescue-report.js";
import {
  loadCargoPods,
  setCargo,
  unloadCargoPods,
} from "../../sim/economy/cargo.js";
import { manifestPenalty } from "../../sim/law/contraband.js";
import type { ManifestCheck } from "../../sim/law/contraband.js";
import { dockingFine } from "../../sim/law/fine.js";
import type { DockingFine } from "../../sim/law/fine.js";
import { legalStatusWord, markOffender } from "../../sim/law/legal-status.js";
import { SLAVES_KEY, settleRescuees } from "../../sim/law/rescue.js";
import { ratingIndex } from "../../sim/law/rating.js";
import { applyEquipmentDamaged } from "../../sim/player/damage.js";
import type { CrewRecord } from "../../sim/world/crew.js";
import type { System } from "../../content/schemas/system.js";
import { crewContentOf } from "./crew-content.js";
import {
  addScoopedFuel,
  withoutEscapePod,
} from "../../sim/player/outfitting.js";
import { PLAYER_COLLISION_RADIUS_M } from "../../sim/npc/stats.js";
import { ESCAPE_CAPSULE_KEY } from "../../sim/world/capsule.js";
import { notePlayerLaunch } from "../../sim/world/departure.js";
import {
  formatDecicredits,
  grantCredits,
  setCredits,
} from "../../sim/player/profile.js";
import type { PlayerProfile } from "../../sim/player/profile.js";
import {
  shouldEmitScrapeMessage,
  shouldEmitThrottledMessage,
} from "../dock-feedback.js";
import { createHeatWarningState } from "../heat-warning.js";
import { createJettisonGuardState } from "../jettison-guard.js";
import { createLaunchGuardState } from "../launch-guard.js";
import type { LaunchSequence } from "../launch-sequence.js";
import { buildGameOverLines, resolveCulpritName } from "../../ui/game-over.js";
import type { StationShell } from "../../ui/station.js";
import { createAiFaultLog } from "./ai-fault-log.js";
import type { CombatMessageKind, SessionState } from "./context.js";

/** The dispatch order: each event is offered to the subscribers in this order. */
export const EVENT_SUBSCRIBER_ORDER = [
  "stationFlow",
  "worldLifecycle",
  "damageFlow",
  "hudMessages",
  "dockFeedback",
  "hyperspaceFlow",
  "deathFlow",
  "aiFaultLog",
] as const;

export type SubscriberName = (typeof EVENT_SUBSCRIBER_ORDER)[number];

/**
 * The subscribers the facade must supply; the router builds `worldLifecycle`
 * and, when none is given, the latch-only `deathFlow` and the `aiFaultLog`.
 */
export type GameplaySubscriberName = Exclude<
  SubscriberName,
  "worldLifecycle" | "deathFlow" | "aiFaultLog"
>;

/**
 * The event kinds the router handles: a literal list, so it does not depend on
 * how many kinds `SimEvent` has. The `satisfies` clause fails typecheck when a
 * listed kind is not a real `SimEvent` kind.
 */
export const ROUTED_EVENT_KINDS = [
  "launched",
  "launchComplete",
  "docked",
  "dockDenied",
  "torusEngaged",
  "torusDisengaged",
  "torusRefused",
  "massLockChanged",
  "bounce",
  "scrape",
  "compassTargetChanged",
  "hyperspaceCountdownStarted",
  "hyperspaceCountdownCancelled",
  "hyperspaceRefused",
  "hyperspaceJumped",
  "laserRefused",
  "identEngaged",
  "identLocked",
  "identLost",
  "identOff",
  "laserFired",
  // D16-21: the explosion, for the presentation subscriber (Phase 15 OD-2).
  "shipDestroyed",
  // Phase 19 (D-01, D-04): internal damage, committed by `damageFlow`.
  "equipmentDamaged",
  "cargoDestroyed",
  // Phase 20 (DEATH-01): the player's death, handled by `deathFlow` alone.
  "playerDestroyed",
  // Plan 23-13 (D-09): an NPC's comms message reaching the player.
  "commsMessage",
  // Plan 24-07 (CBT-11): a pod the player's scoop put into the hold.
  "cargoScooped",
  // Plan 24-11 (D-03, D-05): a pod a ship threw out; the HUD names the player's.
  "podEjected",
  // Plan 24-11 (D-05): a jettison at torus speed, and the hold's next commodity.
  "jettisonRefused",
  "cargoRotated",
  // Plan 25-01 (D1): the player's reward for a kill, paid by `damageFlow`.
  "killRewarded",
  // Phase 30 (DEATH-05, D-11): one tenth of fuel skimmed from the sun.
  "fuelScooped",
  // Plan 25-05 (D-03): the HUD line that names the player's new legal status.
  "legalStatusChanged",
  // Quick 261212-dnv (v2.4 audit W-2): a contained NPC AI fault, to the console.
  "aiFaulted",
  // Phase 29 (D-05, D-12): a wreck's burn-out cloud, render-only, no credit.
  "wreckExploded",
  // Phase 31 (DEATH-02): the eject, whose pod leaves the profile.
  "escapePodLaunched",
  // Phase 31 (D-09): a double press without a working pod, to the HUD.
  "ejectRefused",
  // Phase 35 (D-07): a missile's launch and its two ends, to the explosion
  // layer: the detonation look, or the break-up look for any other end.
  "missileLaunched",
  "missileDetonated",
  "missileDestroyed",
] as const satisfies readonly SimEvent["kind"][];

export type RoutedKind = (typeof ROUTED_EVENT_KINDS)[number];

/**
 * The declarative routing table: each routed kind and the ordered tuple of the
 * subscribers that handle it. Typecheck fails when a routed kind has no entry
 * or an entry names an unknown subscriber.
 */
export const EVENT_KIND_SUBSCRIBER: Readonly<
  Record<RoutedKind, readonly SubscriberName[]>
> = {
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
};

/** Whether `kind` is one of the routed kinds; a reserved or unknown kind is not. */
export function isRoutedKind(kind: string): kind is RoutedKind {
  return Object.hasOwn(EVENT_KIND_SUBSCRIBER, kind);
}

/** A subscriber handles the kinds it owns and ignores every other event. */
export type EventSubscriber = (event: SimEvent) => void;

/**
 * What the facade passes: the five gameplay subscribers and `deathFlow`.
 * `worldLifecycle` is optional and only for a test that records it; the router
 * builds the real one from `ctx` when it is absent, so the facade never changes.
 * `deathFlow` is optional for the same reason: when absent the router installs
 * the latch-only `createDeathFlow(ctx)`, so the session latch (DEATH-06) can
 * never be dropped by a construction path (T-20-11). `aiFaultLog` is optional
 * and only for a test that records it; when absent the router installs
 * `createAiFaultLog(ctx)` (quick 261212-dnv).
 */
export type EventRouterSubscribers = Readonly<
  Record<GameplaySubscriberName, EventSubscriber>
> & {
  readonly worldLifecycle?: EventSubscriber;
  readonly deathFlow?: EventSubscriber;
  readonly aiFaultLog?: EventSubscriber;
};

/** What the station subscriber calls outside the session context. */
export interface StationFlowDeps {
  readonly launchSequence: Pick<LaunchSequence, "reset" | "markSeen">;
  readonly docked: Pick<StationShell, "show" | "hide">;
  readonly hudCanvas: Pick<HTMLCanvasElement, "hidden">;
  readonly messages: Pick<MessageQueue, "enqueue">;
  readonly syncStationNav: () => void;
  readonly syncEconomyProbe: () => void;
  /**
   * Commit an accepted profile change (the station controller's
   * `commitProfile`): the launch commits the safe manifest and the dock the
   * merged one (D-01).
   */
  readonly commitProfile: (next: PlayerProfile) => boolean;
  readonly persistSettings: () => void;
  readonly ensureSelection: () => void;
  readonly renderStation: () => void;
  readonly autosave: () => void;
  /**
   * Close the galactic chart (restoring its saved input context). A dock that
   * completes behind an open chart closes it first (WORLD-11).
   */
  readonly closeChart: () => void;
  /** Close the in-flight status overlay; it restores its saved context. */
  readonly closeFlightStatus: () => void;
  /** The UI-side generator in [0, 1) that picks the fine's sentence; `Math.random` by default. */
  readonly commsRandom?: () => number;
  /**
   * The session's galaxy, the 256 systems a rescued crew is named and
   * described from (`crewContentOf`, cross-plan contract R1-50). Absent, or a
   * chart of other than 256 systems (a test session's), the settlement still
   * pays and the report shows no rescue line.
   */
  readonly galaxy?: readonly System[];
}

/**
 * The text of each docking computer refusal, exhaustive over the reasons, so a
 * new reason fails to compile until it has a text. The two law texts are
 * Oolite's (`descriptions.plist:495-501`): `autopilot-denied` as it is, and
 * `autopilot-red-alert` with the device's name, "docking computer" (D-08, the
 * owner's naming rule of 2026-11-27).
 */
const DOCK_DENIED_TEXT: Readonly<Record<DockDeniedReason, string>> = {
  notInstalled: "No docking computer fitted",
  outsideAegis: "Too far from the station to engage docking computer",
  redAlert: "Red Alert! Cannot engage docking computer.",
  denied: "Station refuses to issue docking instructions.",
};

/**
 * The line a refused double Escape shows (Phase 31, D-09), exhaustive over the
 * reasons, so a new reason fails to compile until it has a text. Newcomer text
 * with no Oolite source: Oolite does not arm the key without a working pod and
 * prints nothing (`PlayerEntityControls.m:1434-1463`; FIDELITY row of plan
 * 31-08).
 */
const EJECT_REFUSED_TEXT: Readonly<
  Record<Extract<SimEvent, { kind: "ejectRefused" }>["reason"], string>
> = {
  noPod: "No escape pod fitted.",
  podDamaged: "Escape pod damaged.",
};

/**
 * Oolite's `escape-sequence` (`descriptions.plist:538`), shown at the eject for
 * 4.5 s (`PlayerEntity.m:5913`).
 */
const ESCAPE_SEQUENCE_TEXT = "Escape sequence active.";
const ESCAPE_SEQUENCE_SECONDS = 4.5;

const SECONDS_PER_HOUR = 3600;
const SECONDS_PER_DAY = 86_400;

/**
 * The line the rescue shows (Phase 31, D-07, D-08): how long it took and what
 * was lost, "Rescued after 3 days. Escape pod and hold cargo lost.", or
 * "Rescued after 3 days. Escape pod lost." when the hold was empty at the
 * eject. Below a day the span is in hours (the delta over 3,600, rounded),
 * from a day on in days (the delta over 86,400, rounded; "1 day" for one).
 * Oolite's draw gives 12 hours to about 8.4 days (`PlayerEntity.m:5830`).
 * "Hold cargo", because the safe survives the eject (D-08). The clause follows
 * the eject, not the hold at the rescue: a pod the scoops were already pulling
 * in may be scooped during the ride and reaches the manifest (EX-01). Newcomer
 * text with no Oolite source: Oolite says nothing at the rescue (FIDELITY
 * E-433).
 */
export function rescueLine({
  clockDelta,
  holdCargoLost,
}: {
  clockDelta: number;
  holdCargoLost: boolean;
}): string {
  const span =
    clockDelta < SECONDS_PER_DAY
      ? countOf(Math.round(clockDelta / SECONDS_PER_HOUR), "hour")
      : countOf(Math.round(clockDelta / SECONDS_PER_DAY), "day");
  const lost = holdCargoLost
    ? "Escape pod and hold cargo lost."
    : "Escape pod lost.";
  return `Rescued after ${span}. ${lost}`;
}

/** "1 day", "3 days". */
function countOf(count: number, unit: string): string {
  return `${String(count)} ${unit}${count === 1 ? "" : "s"}`;
}

/**
 * `scoop-got-slave` (`descriptions.plist`), shown when the comms strings are
 * not loaded: the line never names anybody, so nothing is lost.
 */
const SCOOP_GOT_SLAVE_TEXT = "You captured a slave.";

/**
 * The HUD line of one scooped capsule's crew member (LAW-05, plan 32-08):
 * Oolite's choice by the crew's record (`ShipEntity.m:11321-11328`), its legal
 * status first ("scoop-captured-character"), then its insurance
 * ("scoop-rescued-character"), else "scoop-got-slave". `[characterName]` is
 * the crew's generated name (`crewName`) at the current system, expanded
 * through the comms strings as an NPC's comms are. Without the crew content
 * (comms not loaded, or not a 256-system galaxy) it is the slave line, which
 * names nobody. The text reaches the HUD only through the message queue.
 */
function scoopedCrewLine(
  ctx: SessionState,
  crew: CrewRecord,
  galaxy: readonly System[] | undefined,
  random: () => number,
): string {
  const strings = ctx.core.comms;
  if (strings === undefined) return SCOOP_GOT_SLAVE_TEXT;
  const content = crewContentOf(strings, galaxy);
  const key =
    content === undefined
      ? "scoop-got-slave"
      : crew.legalStatus !== 0
        ? "scoop-captured-character"
        : crew.insuranceCredits !== 0
          ? "scoop-rescued-character"
          : "scoop-got-slave";
  const params =
    content === undefined || key === "scoop-got-slave"
      ? {}
      : { characterName: crewName(crew, content, ctx.core.system.name) };
  const text = expandComms(key, params, {
    strings,
    systemDescription: ctx.core.labels?.systemDescription ?? [],
    systemName: ctx.core.system.name,
    random,
  });
  return text ?? SCOOP_GOT_SLAVE_TEXT;
}

/** A docking report, or null when it holds neither rescue lines nor a fine. */
function dockReportOf(
  rescue: readonly string[],
  fine: FineReport | null,
): DockingReport | null {
  return rescue.length === 0 && fine === null ? null : { rescue, fine };
}

/** A fine takes up a day (`getFined`, `PlayerEntity.m:10473`). */
const FINE_SECONDS = 24 * 3600;

/**
 * The report of a paid fine (D-05): one of Oolite's three sentences with the
 * full fine (`PlayerEntity.m:10469-10471`). A second line of Wegolite's own
 * gives the status after the fine: when the money was short, what was paid and
 * which status is left; when the fine was paid in full, the status it is now
 * (D-06; FIDELITY "Sentence after a fine paid in part"). The report also carries that
 * status word for the tag of the block (G-25-4), so tag and sentence read the
 * same value. Null without comms or labels.
 */
function fineReport(
  ctx: SessionState,
  due: DockingFine,
  random: () => number,
): FineReport | null {
  const { comms, labels, system } = ctx.core;
  if (comms === undefined || labels === undefined) return null;
  const status = legalStatusWord(due.status);
  const sentence = expandComms(
    "fined-@-credits",
    {},
    {
      strings: comms,
      systemDescription: labels.systemDescription,
      systemName: system.name,
      random,
    },
  );
  const lines: string[] = [];
  if (sentence !== undefined) {
    lines.push(sentence.replace("%@", () => formatDecicredits(due.fine)));
  }
  const word = legalStatusLabel(labels, status);
  lines.push(
    due.paid < due.fine
      ? `You could pay only ${formatDecicredits(due.paid)}. Your legal status is still ${word}.`
      : `Your legal status is now ${word}.`,
  );
  return { lines, status };
}

/**
 * launched, launchComplete and docked: the station and launch transitions;
 * escapePodLaunched: the eject's change to the profile and the start of the
 * ride (the line, the input context, the target, the pose).
 */
export function createStationFlow(
  ctx: SessionState,
  deps: StationFlowDeps,
): EventSubscriber {
  const {
    launchSequence,
    docked,
    hudCanvas,
    messages,
    syncStationNav,
    syncEconomyProbe,
    commitProfile,
    persistSettings,
    ensureSelection,
    renderStation,
    autosave,
    closeChart,
    closeFlightStatus,
  } = deps;
  const commsRandom = deps.commsRandom ?? Math.random;
  /**
   * Whether the last eject emptied a hold that held cargo, for the rescue
   * line (D-07). Set at `escapePodLaunched`, read at the rescue's docking. The
   * ride is never saved (D-12), so neither is this.
   */
  let ejectLostHoldCargo = false;
  /**
   * D-01, Oolite's `loadCargoPods` at launch (`PlayerEntity.m:410-418`): the
   * whole hold becomes the ordered pod list of the combat state, and the
   * manifest keeps only the safe. Without a combat state or the commodity list
   * nothing moves, so no cargo can be lost; an empty hold commits nothing.
   */
  const loadHold = (): void => {
    const combat = ctx.core.combat;
    const commodities = ctx.core.commodities;
    if (combat === undefined || commodities === undefined) return;
    const loaded = loadCargoPods(ctx.core.profile.cargo, commodities);
    if (loaded.pods.length === 0) return;
    combat.hold = [...combat.hold, ...loaded.pods];
    commitProfile({ ...ctx.core.profile, cargo: loaded.manifest });
  };
  /**
   * LAW-05, D-12, Oolite's `processEscapePods` (`PlayerEntityContracts.m:61-145`),
   * first at docking (`PlayerEntity.m:6325-6370`): the crewed hold entries
   * leave the hold and their crews are settled (`settleRescuees`), keyed by
   * the live world's seed and the docked tick (the world is still live:
   * `stationFlow` runs before `worldLifecycle` ends it). The credits and the
   * Slaves tonnes are committed in one profile, and only then do the crewed
   * entries leave `combat.hold` and the rescue lines reach the report.
   * Without a combat state, a flight state or a live world (only a test
   * session lacks them) nothing is settled.
   */
  const settleHold = (): void => {
    const { combat, state, profile, system } = ctx.core;
    const world = ctx.core.worldLifecycle?.world;
    if (combat === undefined || state === undefined || world === undefined) {
      return;
    }
    if (combat.hold.every((pod) => pod.crew === undefined)) return;
    const settled = settleRescuees(
      combat.hold,
      system.government,
      world.worldSeed,
      state.tick,
    );
    // `setCredits` returns its own input for a total that is not a safe
    // non-negative integer, and `commitProfile` refuses only an unchanged
    // profile, so the refusal is read here, before anything is committed.
    // On a refusal nothing is settled: the crewed entries stay in
    // `combat.hold`, in order, and `unloadHold` leaves them there.
    //
    // The refusal is reachable only within about 27.5 million decicredits of
    // `Number.MAX_SAFE_INTEGER`: the largest settlement of one docking is 35
    // crews (`MAX_HELD_PODS`) in the legal-status branches, each paid
    // `(5 + government) * legalStatus` (`PlayerEntityContracts.m:98`, the
    // branch with both insurance and a legal status, and `:126`, the legal
    // status only) at government 7 and a legal status up to
    // `MAX_CREW_LEGAL_STATUS` 65,535 (`src/sim/world/limits.ts`):
    // `(5 + 7) * 65535 * 35` = 27,524,700 decicredits, negligible against
    // `Number.MAX_SAFE_INTEGER` (the insurance branches pay at most 5,000 per
    // crew). Its known side effects are accepted: the kept entries are
    // invisible to docked capacity (the free space comes from the manifest
    // only, `src/sim/economy/trade.ts` `planBuy`, `src/ui/station-model.ts`);
    // the probe counts them as ordinary pods (`probe-publisher.ts`); the next
    // launch appends the manifest's pods behind them (`loadHold` above), so a
    // purchase that fills the free space the station shows can lose pods: the
    // next combat step's `sanitizeCombat` (`src/sim/combat/step.ts`) cuts the
    // hold to `MAX_HELD_PODS` (`src/sim/combat/state.ts`), dropping the
    // loaded pods past 35, the last ones loaded. A cut happens only when the
    // kept entries plus the loaded pods exceed 35; with one kept rescuee and
    // the 20 t hold nothing is cut, and the hold carries the kept entry over
    // its capacity until the next docking. A docked save drops the kept
    // entries (`combatFromSave` keeps no hold, `src/persistence/autosave.ts`).
    const credited = setCredits(profile, profile.credits + settled.credits);
    if (credited === profile) return;
    const next =
      settled.slaves === 0
        ? credited
        : {
            ...credited,
            cargo: setCargo(
              credited.cargo,
              SLAVES_KEY,
              (credited.cargo[SLAVES_KEY] ?? 0) + settled.slaves,
            ),
          };
    if (!commitProfile(next)) return;
    combat.hold = [...settled.hold];
    const content = crewContentOf(ctx.core.comms, deps.galaxy);
    const rescue =
      content === undefined
        ? []
        : rescueLines(settled.records, content, system.name);
    ctx.core.dockReport = dockReportOf(
      rescue,
      ctx.core.dockReport?.fine ?? null,
    );
  };
  /**
   * D-01, Oolite's `unloadCargoPods` at docking (`PlayerEntity.m:263-279`):
   * every held pod without a crew merges back into the manifest and leaves the
   * hold, before the station opens and before the docking autosave. A crewed
   * entry stays in the hold, in order: after a settlement there is none, and
   * after a refused one merging it would lose its crew as one tonne of
   * Slaves (`unloadCargoPods` ignores the crew).
   */
  const unloadHold = (): void => {
    const combat = ctx.core.combat;
    if (combat === undefined) return;
    const crewless = combat.hold.filter((pod) => pod.crew === undefined);
    if (crewless.length === 0) return;
    const merged = unloadCargoPods(ctx.core.profile.cargo, crewless);
    combat.hold = combat.hold.filter((pod) => pod.crew !== undefined);
    commitProfile({ ...ctx.core.profile, cargo: merged });
  };
  /**
   * LAW-07, the main station's check of the manifest (`StationEntity.m:150-164`):
   * on launch the exported goods, before the hold becomes pods
   * (`PlayerEntity.m:6409-6416`), on docking the imported ones, after the pods
   * merge back and before the fine (`PlayerEntity.m:6333-6345`). The penalty
   * is ORed in, so a repeated check adds nothing. Wegolite has only main
   * stations, whose market is always monitored (`StationEntity.m:134-140`).
   * The smuggler role Oolite adds is the recorded D8 cut.
   */
  const checkManifest = (check: ManifestCheck): void => {
    const { combat, commodities } = ctx.core;
    if (combat === undefined || commodities === undefined) return;
    combat.standing.legalStatus = markOffender(
      combat.standing.legalStatus,
      manifestPenalty(ctx.core.profile.cargo, commodities, check),
    );
  };
  /**
   * LAW-02, the fine of a player the police marked (`PlayerEntity.m:6363-6369`).
   * Status and clock follow only an accepted payment (T-25-21). The mark stays:
   * a hyperspace arrival alone clears it (K3). Home shows the report until the
   * launch (D-05).
   */
  const payFine = (): void => {
    const { combat, state, profile, system } = ctx.core;
    if (state === undefined || combat?.markedForFines !== true) return;
    const due = dockingFine(
      combat.standing.legalStatus,
      profile.credits,
      system.government,
    );
    if (due === undefined) return;
    if (!commitProfile(setCredits(profile, due.credits))) return;
    combat.standing.legalStatus = due.status;
    state.clockSeconds += FINE_SECONDS;
    ctx.core.dockReport = dockReportOf(
      ctx.core.dockReport?.rescue ?? [],
      fineReport(ctx, due, commsRandom),
    );
  };
  return (event) => {
    switch (event.kind) {
      case "launched":
        ctx.core.jettisonGuard = createJettisonGuardState();
        ctx.core.launchGuard = createLaunchGuardState();
        ctx.core.dockReport = null;
        launchSequence.reset();
        ctx.station.stationScreen = "home";
        ctx.station.stationPending = null;
        ctx.station.stationNotice = "";
        ctx.station.stationMessage = "";
        ctx.station.stationPage = 1;
        ctx.runtime.input?.setContext("flight");
        docked.hide();
        syncStationNav();
        hudCanvas.hidden = false;
        // Quick 261118-os8: collapse the interpolation window onto the launch
        // pose, as the "docked" case does. The docked pose is the untwisted
        // station base orientation and lacks the launch twist, so frames drawn
        // after the launch step would otherwise show the twist half applied.
        if (ctx.core.state !== undefined) {
          ctx.core.previousPose = poseOf(ctx.core.state);
        }
        messages.enqueue("Launching — stand by", MESSAGE_DURATION_SECONDS);
        // LAW-07: the export check reads the whole manifest, before the hold
        // becomes pods (D-01). D-17: no write here. The pre-launch anchor was
        // taken in `frame()` while the state was still docked, so the save
        // holds the status without the penalty; the HUD names the new word
        // when the launch completes (D-03).
        checkManifest("export");
        loadHold();
        syncEconomyProbe();
        break;
      case "launchComplete":
        launchSequence.markSeen();
        ctx.core.launchSeen = true;
        if (
          ctx.runtime.settings !== undefined &&
          !ctx.runtime.settings.launchSeen
        ) {
          ctx.runtime.settings.launchSeen = true;
          persistSettings();
        }
        messages.enqueue(
          "Arrows pitch and roll · W and S change speed",
          MESSAGE_DURATION_SECONDS,
        );
        announceLegalStatus(ctx, messages);
        break;
      case "docked": {
        // LAW-05, D-12: the rescued crews are settled first, before the
        // unload, the import check and the fine, as Oolite orders them.
        settleHold();
        // D-01: the pods merge into the manifest next, so the market, the
        // station screens and the docking autosave below all see the whole hold.
        unloadHold();
        // LAW-07: the import check, before the fine, as Oolite orders them.
        checkManifest("import");
        payFine();
        ctx.core.jettisonGuard = createJettisonGuardState();
        ctx.core.launchGuard = createLaunchGuardState();
        // A dock behind the chart (WORLD-11): the simulation keeps running
        // behind an open chart, so the dock can complete under it. Close the
        // chart first: it restores its saved input context, then the station
        // sets `dockHome` below, so the station shell never shows beneath an
        // open chart and the final input context is the docked one.
        // The status overlay (Phase 24, D-07) closes for the same reason.
        if (ctx.chart.chartOpen) closeChart();
        if (ctx.flightStatus.open) closeFlightStatus();
        // D-12: the exact delta is the event's, never a wall/frame comparison.
        ctx.core.lastDockClockDelta = event.clockDelta;
        launchSequence.reset();
        ctx.station.stationScreen = "home";
        ctx.station.stationPending = null;
        ctx.station.stationNotice = "";
        ctx.station.stationMessage = "";
        ctx.station.stationPage = 1;
        ctx.runtime.input?.setContext("dockHome");
        docked.show(ctx.core.system.name);
        ensureSelection();
        renderStation();
        syncStationNav();
        if (event.via === "computer") {
          // Oolite's docking-computer messages last 4.5 s
          // (PlayerEntityControls.m:4754).
          messages.enqueue("Docking computers engaged", 4.5);
          ctx.station.stationMessage = "Docking computers engaged";
          renderStation();
        } else if (event.via === "escapePod") {
          // D-07: how long the rescue took and what was lost, on the station
          // home until the next launch and on the message rows.
          const line = rescueLine({
            clockDelta: event.clockDelta,
            holdCargoLost: ejectLostHoldCargo,
          });
          ejectLostHoldCargo = false;
          messages.enqueue(line, MESSAGE_DURATION_SECONDS);
          ctx.station.stationMessage = line;
          renderStation();
        }
        // D-09/D-15: stop any held input and collapse the interpolation window
        // onto the docked pose so the camera does not smear across the teleport.
        ctx.runtime.input?.clearAll();
        const currentState = ctx.core.state;
        if (currentState !== undefined) {
          const dockedPose = poseOf(currentState);
          ctx.core.previousPose = dockedPose;
          ctx.core.currentPose = dockedPose;
        }
        // D-17: both manual and computer docking anchor once, after the station
        // screen, selection and docked pose are ready. No other path writes on
        // docking.
        autosave();
        break;
      }
      case "escapePodLaunched": {
        // DEATH-02: the eject uses up the pod. Oolite removes the item at the
        // launch (`removeEquipmentItem`, `PlayerEntity.m:5883`), so no later
        // commit, autosave or rescue keeps a pod that was used. No save here:
        // the pod is never saved (D-12).
        commitProfile(withoutEscapePod(ctx.core.profile));
        ejectLostHoldCargo = event.holdCargoLost;
        messages.enqueue(ESCAPE_SEQUENCE_TEXT, ESCAPE_SEQUENCE_SECONDS);
        // The chart and the status overlay close as at a dock, each restoring
        // its saved context, before the ride's context is set (D-03).
        if (ctx.chart.chartOpen) closeChart();
        if (ctx.flightStatus.open) closeFlightStatus();
        ctx.runtime.input?.setContext("escapeSequence");
        // "we're staying in this system" (`PlayerEntity.m:5886-5887`): the
        // target and the chart's selection become the current system, as
        // the hyperspace arrival clears the selection.
        ctx.core.hyperspaceTargetId = ctx.core.system.id;
        ctx.chart.chartSelectedId = undefined;
        // The pod starts about 54 m from the ship: collapse the
        // interpolation window onto its pose, as the docked arm does.
        const podState = ctx.core.state;
        if (podState !== undefined) {
          const podPose = poseOf(podState);
          ctx.core.previousPose = podPose;
          ctx.core.currentPose = podPose;
        }
        break;
      }
    }
  };
}

/**
 * The ident lock message, Oolite's `ident-locked` string with its `[name]`
 * token (`descriptions.plist:527`). The one place the wording lives, so the
 * decision below is a one-line change.
 *
 * D-03: owner-confirmed 2026-11-15 as Oolite (name only); the literal form is
 * "Ident system locked onto [name] ([class])." and was declined
 * (Key Decisions, plan 13-15). `formatIdentLocked` already renders `[class]`.
 */
export const IDENT_LOCKED_TEMPLATE = "Ident system locked onto [name].";

/** The fields of an NPC record the lock message reads. */
export interface IdentRecord {
  readonly name: string;
  /** The compiled scan class, such as `CLASS_POLICE`. */
  readonly scanClass: string;
}

/**
 * Fill the lock template: `[name]` is the record's name and `[class]` its scan
 * class without the `CLASS_` prefix, lowercased (`CLASS_POLICE` is "police").
 */
export function formatIdentLocked(
  template: string,
  record: IdentRecord,
): string {
  const scanClass = record.scanClass.replace(/^CLASS_/, "").toLowerCase();
  return template
    .split("[name]")
    .join(record.name)
    .split("[class]")
    .join(scanClass);
}

/**
 * The display name of an ident lock's spec key (plan 18-06, CBT-17): the NPC
 * traffic catalogue's name, else the compiled target name (the station, the
 * buoys, pods and plates, from the static artifact), else the key itself.
 * Every name comes from compiled content; with traffic off neither table is
 * loaded and the key is the name.
 */
export function identName(
  specKey: string,
  catalogue:
    readonly { readonly key: string; readonly name: string }[] | undefined,
  targetNames: ReadonlyMap<string, string> | undefined,
): string {
  return (
    catalogue?.find((record) => record.key === specKey)?.name ??
    targetNames?.get(specKey) ??
    specKey
  );
}

/**
 * Oolite's time for an incoming comms message:
 * `addCommsMessage:... forCount:4.5` (`PlayerEntity.m:10446`).
 */
export const COMMS_MESSAGE_SECONDS = 4.5;

/**
 * Oolite's comms line as the player receives it (`PlayerEntity.m:10446`):
 * the sender's display name, a colon, a line break and the text after one
 * space, so the name and the text are separate rows once wrapped.
 */
export function formatCommsLine(senderName: string, text: string): string {
  return `${senderName}:\n ${text}`;
}

/**
 * The display name of a comms sender, read from the world at the event: the
 * entity's spec key through `identName` (the NPC catalogue's name, else the
 * compiled target name, else the key). The live list still holds a ship that
 * died this tick until the tick-end commit; a sender no longer in the world
 * has no name to show (undefined). The sender's id is read from the event
 * during its dispatch and never stored (per-world id scope, CONTEXT D-06 as
 * amended 2026-11-12; `tests/guards/entity-id-scope.test.ts`).
 */
function commsSenderName(
  ctx: SessionState,
  event: Extract<SimEvent, { kind: "commsMessage" }>,
): string | undefined {
  const entity = ctx.core.worldLifecycle?.world?.store.live.find(
    (candidate) => candidate.id === event.from,
  );
  if (entity === undefined) return undefined;
  return identName(
    entity.specKey,
    ctx.core.npcTraffic?.catalogue,
    ctx.core.targetNames,
  );
}

/**
 * The texts Oolite's `entityCommsParams(entity)` gives a ship
 * (`oolite-priorityai.js:795-835`, pin 7437f22): `oolite_entityClass` is the
 * `shipClassName`, `oolite_entityName` the `shipUniqueName` or else the
 * `displayName`, and `oolite_entityCrew` the first crew member's name
 * (`player.name` for the player).
 */
export interface CommsEntityNames {
  readonly className: string;
  readonly name: string;
  readonly crew: string;
}

/** An entity reference as the sim writes it (`commsEntityRef`, `#<id>`). */
const COMMS_ENTITY_REF = /^#\d+$/;

/**
 * The params of a `commsMessage` with every entity reference (`#<id>`, plan
 * 23-15's `commsEntityRef`) replaced by the entity's text, picked by the
 * param's name: `oolite_entityClass` the class, `oolite_entityCrew` the crew
 * name and any other name the entity's name. A param that is not a reference
 * passes through unchanged. Undefined when a referenced entity has no names
 * (`names` answers undefined: it left the world, or it is a body the HUD does
 * not name), and then the message is dropped, as for a sender that left.
 * `names` receives the reference itself; it is read during the event's
 * dispatch and never stored (per-world id scope, CONTEXT D-06).
 */
export function resolveCommsParams(
  params: Readonly<Record<string, string>>,
  names: (ref: string) => CommsEntityNames | undefined,
): Readonly<Record<string, string>> | undefined {
  const resolved: Record<string, string> = {};
  for (const [key, value] of Object.entries(params)) {
    if (!COMMS_ENTITY_REF.test(value)) {
      resolved[key] = value;
      continue;
    }
    const entity = names(value);
    if (entity === undefined) return undefined;
    resolved[key] =
      key === "oolite_entityClass"
        ? entity.className
        : key === "oolite_entityCrew"
          ? entity.crew
          : entity.name;
  }
  return resolved;
}

/**
 * The comms names of an entity reference at the event, read from the world:
 * the player (`PLAYER_COMMS_REF`) is the standard scenario's Cobra Mark III
 * flown by its commander (`SHIP_NAME`, `COMMANDER_NAME`); an NPC in the live
 * list (the one whose reference the sim wrote) is its compiled
 * name (`identName`) for all three, as Wegolite models no NPC crew (FIDELITY
 * E-310). Anything else, a ship that left or a static body (the planet, the
 * sun, the main station and the buoys, which hold no live record), has no
 * names (FIDELITY E-311).
 */
function commsEntityNames(
  ctx: SessionState,
  ref: string,
): CommsEntityNames | undefined {
  if (ref === PLAYER_COMMS_REF) {
    return { className: SHIP_NAME, name: SHIP_NAME, crew: COMMANDER_NAME };
  }
  const entity = ctx.core.worldLifecycle?.world?.store.live.find(
    (candidate) => `#${String(candidate.id)}` === ref,
  );
  if (entity === undefined) return undefined;
  const name = identName(
    entity.specKey,
    ctx.core.npcTraffic?.catalogue,
    ctx.core.targetNames,
  );
  return { className: name, name, crew: name };
}

/** What the HUD message subscriber calls outside the session context. */
export interface HudMessagesDeps {
  readonly messages: Pick<MessageQueue, "enqueue" | "clearPrevious">;
  /**
   * The UI-side generator in [0, 1) that picks among a comms entry's
   * alternatives and draws `%R` names (D-09: never a sim stream);
   * `Math.random` by default.
   */
  readonly commsRandom?: () => number;
  /**
   * The session's galaxy, the 256 systems a scooped capsule's crew is named
   * from (`crewContentOf`, plan 32-08). Absent, or a chart of other than 256
   * systems, the scoop message names nobody.
   */
  readonly galaxy?: readonly System[];
}

/**
 * The fixed HUD messages the session prints for a sim event, each with
 * Oolite's duration where Oolite has the message and `MESSAGE_DURATION_SECONDS`
 * otherwise. `ctx` supplies the flight clock and the per-kind one-second gate
 * of the weapon and ident messages, and the NPC records the lock message names
 * a ship from.
 *
 * `commsMessage` (plan 23-13, D-09) shows an NPC's comms as Oolite's player
 * receives it (`PlayerEntity.m:10440-10448`): only in flight (not docked, not
 * dead), as `"<displayName>:\n <text>"` for 4.5 s in the comms colour, the
 * text expanded here from the compiled comms strings (`expandComms`); the
 * queue wraps it and applies the repeat rule (`Universe.m:6362-6389`).
 * Wegolite adds no cap of its own.
 */
export function createHudMessages(
  deps: HudMessagesDeps,
  ctx: SessionState,
): EventSubscriber {
  const { messages } = deps;
  const commsRandom = deps.commsRandom ?? Math.random;
  /**
   * Post `text` for `seconds` for `kind` unless that kind posted within the
   * last simulated second (OQ5, Pitfall 9, T-13-25). Every message shows at
   * once on its own row, so a reply to a key is never delayed.
   */
  const throttled = (
    kind: CombatMessageKind,
    seconds: number,
    text: () => string,
  ): void => {
    const now = ctx.core.state?.flightTime ?? 0;
    if (!shouldEmitThrottledMessage(ctx.core.lastCombatMessageTimes[kind], now))
      return;
    messages.enqueue(text(), seconds);
    ctx.core.lastCombatMessageTimes[kind] = now;
  };
  return (event) => {
    switch (event.kind) {
      case "dockDenied":
        // D-11: fixed copy, for Oolite's 4.5 s of a docking computer
        // message (PlayerEntityControls.m:4754).
        messages.enqueue(DOCK_DENIED_TEXT[event.reason], 4.5);
        break;
      case "ejectRefused":
        // D-09: only a double press reaches the simulation, so a single
        // Escape never prints this. It clears the last message first, as
        // Oolite's refusals of a jump do (`PlayerEntity.m:6584-6586`), so a
        // second double press prints the line again within the queue's 6 s
        // repeat window (FIDELITY E-434).
        messages.clearPrevious();
        messages.enqueue(
          EJECT_REFUSED_TEXT[event.reason],
          MESSAGE_DURATION_SECONDS,
        );
        break;
      case "torusEngaged":
        messages.enqueue(
          `Torus engaged at ${event.factor.toFixed(1)}×`,
          MESSAGE_DURATION_SECONDS,
        );
        break;
      case "torusDisengaged":
        // Oolite descriptions.plist "jump-mass-locked", shown for 4.5 s by
        // PlayerEntity.m:2757 when mass lock stops a running drive (IN-01);
        // an input or toggle stop keeps "Torus disengaged".
        if (event.reason === "massLock") {
          messages.enqueue("Hyperspeed mass-locked.", 4.5);
        } else {
          messages.enqueue("Torus disengaged", MESSAGE_DURATION_SECONDS);
        }
        break;
      case "torusRefused":
        // Oolite descriptions.plist "jump-mass-locked": a refused request, not
        // a drive that stopped, shown for 1.5 s (PlayerEntityControls.m:1172).
        // Oolite posts nothing when a mass lock begins.
        messages.enqueue("Hyperspeed mass-locked.", 1.5);
        break;
      case "compassTargetChanged":
        messages.enqueue(
          `Compass target: ${event.target}`,
          MESSAGE_DURATION_SECONDS,
        );
        break;
      case "hyperspaceCountdownStarted":
        // `beginWitchspaceCountdown:` clears the last message, then
        // `displayCountdownMessage` writes the countdown into the bottom row
        // without scrolling (PlayerEntityControls.m:834-839,
        // Universe.m:6258-6267). Nothing is posted here: the render driver
        // writes the countdown into the queue on every frame
        // (`MessageQueue.displayCountdown`, quick task 261118-cyn).
        messages.clearPrevious();
        break;
      case "hyperspaceCountdownCancelled":
        // `cancelWitchspaceCountdown` clears the last message
        // (PlayerEntityControls.m:853-861), then witch-user-abort is posted
        // for 3 s (PlayerEntityControls.m:1520-1528).
        messages.clearPrevious();
        messages.enqueue("Hyperspace countdown cancelled", 3);
        break;
      case "laserRefused":
        // CBT-05: the sim emits one refusal per tick of a held fire key
        // (descriptions.plist:524, 525). The two reasons gate independently;
        // both last 3 s (PlayerEntity.m:5462, 5479).
        if (event.reason === "overheat") {
          throttled("overheat", 3, () => "Weapon system overheated.");
        } else {
          throttled(
            "noEnergy",
            3,
            () => "Weapon system inactive (no energy left).",
          );
        }
        break;
      case "identEngaged":
        // ident-on lasts 2 s (PlayerEntityControls.m:4768).
        throttled("identEngaged", 2, () => "Ident system active.");
        break;
      case "identLocked":
        // ident-locked-onto-target lasts 4.5 s (PlayerEntity.m:10917).
        throttled("identLocked", 4.5, () => {
          // The event carries the spec key only; the name comes from the
          // session's compiled catalogues (`identName`) and the class from the
          // NPC record, each falling back to the key (never an id).
          const catalogue = ctx.core.npcTraffic?.catalogue;
          const ship = catalogue?.find(
            (candidate) => candidate.key === event.specKey,
          );
          return formatIdentLocked(IDENT_LOCKED_TEMPLATE, {
            name: identName(event.specKey, catalogue, ctx.core.targetNames),
            scanClass: ship?.scanClass ?? event.specKey,
          });
        });
        break;
      case "identLost":
        // target-lost lasts 3 s (PlayerEntity.m:2838).
        throttled("identLost", 3, () => "Target lost.");
        break;
      case "identOff":
        // ident-off and missile-safe last 2 s (PlayerEntityControls.m:1412,
        // 1415).
        throttled("identOff", 2, () =>
          event.wasEngaged
            ? "Ident system deactivated."
            : "Missiles on safety.",
        );
        break;
      case "commsMessage": {
        // `receiveCommsMessage:from:` shows a message only in flight.
        if (ctx.runtime.gameOver || ctx.core.state?.mode === "docked") break;
        const strings = ctx.core.comms;
        if (strings === undefined) break;
        const name = commsSenderName(ctx, event);
        if (name === undefined) break;
        const params = resolveCommsParams(event.params, (ref) =>
          commsEntityNames(ctx, ref),
        );
        if (params === undefined) break;
        const text = expandComms(event.key, params, {
          strings,
          systemDescription: ctx.core.labels?.systemDescription ?? [],
          systemName: ctx.core.system.name,
          random: commsRandom,
        });
        if (text === undefined) break;
        messages.enqueue(
          formatCommsLine(name, text),
          COMMS_MESSAGE_SECONDS,
          "comms",
        );
        break;
      }
      case "cargoScooped":
        messages.clearPrevious();
        if (event.crew !== undefined) {
          // A capsule's crew instead of the commodity (ShipEntity.m:11317-11330).
          messages.enqueue(
            scoopedCrewLine(ctx, event.crew, deps.galaxy, commsRandom),
            4.5,
          );
        } else {
          // ShipEntity.m:11337-11339.
          messages.enqueue(
            describeCommodity(
              ctx.core.commodities?.find(
                ({ key }) => key === event.commodity,
              ) ?? {
                name: event.commodity,
                unit: "t",
              },
              event.amount,
            ),
            4.5,
          );
        }
        // hold-full (descriptions.plist:547, PlayerEntity.m:5152-5157).
        if (event.holdFull) messages.enqueue("Cargo hold full.", 4.5);
        break;
      case "podEjected": {
        // commodity-ejected, 3 s with forceDisplay (PlayerEntity.m:5938).
        if (!isPlayerPodEjected(event)) break;
        messages.clearPrevious();
        messages.enqueue(`${commodityName(ctx, event.commodity)} ejected.`, 3);
        break;
      }
      case "jettisonRefused":
        // hold-locked, 3 s (PlayerEntity.m:5930-5933), posted on every frame of
        // a held key and held back by the queue's repeat rule, as in Oolite. A
        // full world has no line (FIDELITY E-354).
        if (event.reason === "torus") {
          messages.enqueue(
            "Cargo ejection system offline (speed too high).",
            3,
          );
        }
        break;
      case "cargoRotated":
        // ready-to-eject-commodity, 3 s (PlayerEntity.m:5966).
        messages.enqueue(
          `Ready to eject ${commodityName(ctx, event.commodity)}.`,
          3,
        );
        break;
      case "legalStatusChanged":
        announceLegalStatus(ctx, messages);
        break;
    }
  };
}

/**
 * Tell the player their legal status when its word is not the one they were
 * last told (D-03; FIDELITY "Legal status line"): "Legal status: Offender".
 * Only in flight: a change on any other screen waits, with the word still
 * unannounced, for the next call in flight.
 */
export function announceLegalStatus(
  ctx: SessionState,
  messages: Pick<MessageQueue, "enqueue">,
): void {
  const { state, combat, labels } = ctx.core;
  const inFlight = state?.mode === "inFlight";
  if (!inFlight || combat === undefined || labels === undefined) return;
  const word = legalStatusWord(combat.standing.legalStatus);
  if (word === ctx.core.announcedStatus) return;
  messages.enqueue(
    `Legal status: ${legalStatusLabel(labels, word)}`,
    MESSAGE_DURATION_SECONDS,
  );
  ctx.core.announcedStatus = word;
}

/** A commodity's display name; its key until the catalogue is loaded. */
export function commodityName(ctx: SessionState, key: string): string {
  return (
    ctx.core.commodities?.find((commodity) => commodity.key === key)?.name ??
    key
  );
}

/** Oolite's unit words, one and several (descriptions.plist:1907-1912). */
const UNIT_WORDS: Readonly<
  Record<CommodityUnit, readonly [one: string, several: string]>
> = {
  t: ["ton", "tons"],
  kg: ["kilogram", "kilograms"],
  g: ["gram", "grams"],
};

/** Oolite's `describeCommodity:amount:` (Universe.m:4008-4045): "1 ton Food". */
export function describeCommodity(
  commodity: Pick<Commodity, "name" | "unit">,
  amount: number,
): string {
  const [one, several] = UNIT_WORDS[commodity.unit];
  return `${String(amount)} ${amount === 1 ? one : several} ${commodity.name}`;
}

/** D-08 copy is app-owned and fixed; the sim event carries facts only. */
export function bounceMessage(event: {
  cause: "hull" | "straddle";
  axis: "x" | "y" | "z";
}): string {
  if (event.cause === "straddle") {
    return "Too wide for the slot - roll 90 degrees to match the opening";
  }
  if (event.axis === "x") {
    return "Hull contact - roll 90 degrees and line up with the slot";
  }
  return "Hull contact - pull away and line up with the slot";
}

/** What the dock-feedback subscriber calls outside the session context. */
export interface DockFeedbackDeps {
  readonly messages: Pick<MessageQueue, "enqueue">;
}

/**
 * bounce and scrape (the dock-feedback envelopes and their messages),
 * laserFired (CBT-05), shipDestroyed (WORLD-17, D16-21) and wreckExploded
 * (Phase 29, D-05, D-12): the session's presentation-feedback subscriber, so
 * the pinned subscriber order is unchanged. A shot goes to the scene's shot
 * layer as positions, a laser kind and, for an NPC hull with an authored
 * shipdata `laser_color`, its colour; the shooter id is never stored. An
 * explosion goes to the scene's explosion layer as a position, a radius and
 * the drift: the arm never reads the destroyed ship's id or its killer, and
 * writes nothing to the world. A burnt-out wreck's clouds go there too, with
 * the settings its model lists in Oolite (Phase 32, D-08) and no flash, as the
 * event holds no id and nobody to credit. A missile's burst goes to the same
 * layer as the position and the nose of its end, with no velocity, so it stays
 * where the missile ended (D-06a), and no id is read.
 */
export function createDockFeedbackFlow(
  ctx: SessionState,
  deps: DockFeedbackDeps,
): EventSubscriber {
  const { messages } = deps;
  return (event) => {
    switch (event.kind) {
      case "laserFired":
        // Read the live scene at call time (G-8): a jump replaces it.
        ctx.core.scene?.shots.add(
          event.from,
          event.to,
          event.laserKind,
          ctx.core.state?.flightTime ?? 0,
          // The player's own shots ride with the ship, as in Oolite.
          event.playerShot && ctx.core.state !== undefined
            ? {
                position: ctx.core.state.position,
                orientation: ctx.core.state.orientation,
              }
            : undefined,
          // An NPC hull's authored laser_color replaces its weapon's colour
          // (Oolite, ShipEntity.m:6469-6474). Read at call time (G-8): traffic
          // off has no map, so a shot keeps its laser's colour. The key is the
          // hull's catalogue name, never an entity id.
          event.specKey === undefined
            ? undefined
            : ctx.core.npcTraffic?.laserColors.get(event.specKey),
        );
        break;
      case "shipDestroyed": {
        // Read the live scene and the compiled setting at call time (G-8);
        // traffic off has no setting, so nothing is drawn.
        const setting = ctx.core.npcTraffic?.explosion;
        const scene = ctx.core.scene;
        if (scene !== undefined && setting !== undefined) {
          if (event.specKey === ESCAPE_CAPSULE_KEY) {
            // D-06: the escape capsule draws the owner's "Collapse" and
            // nothing else (a FIDELITY divergence from Oolite's builtins).
            scene.explosions.addCollapse(
              event.position,
              ctx.core.state?.flightTime ?? 0,
              { velocity: event.velocity },
            );
            break;
          }
          scene.explosions.add(
            event.position,
            event.radius,
            setting,
            ctx.core.state?.flightTime ?? 0,
            // D-02: the burst drifts with the dead ship (a copy in the event).
            { velocity: event.velocity },
          );
        }
        break;
      }
      case "wreckExploded": {
        // Read the live scene and the compiled settings at call time (G-8);
        // traffic off has no setting, so nothing is drawn. Oolite's wreckage
        // explosions have no flash (D-05).
        const traffic = ctx.core.npcTraffic;
        const setting = traffic?.wreckageExplosion;
        const scene = ctx.core.scene;
        if (scene === undefined || traffic === undefined) break;
        const flightTime = ctx.core.state?.flightTime ?? 0;
        const record = traffic.debrisModels?.find(
          (model) => model.key === event.specKey,
        );
        const listed = record?.explosionType ?? null;
        if (listed === null) {
          // No record or no list: Phase 29's wreckage cloud, the safe default.
          if (setting !== undefined) {
            scene.explosions.add(
              event.position,
              event.radius,
              setting,
              flightTime,
              { flash: false, velocity: event.velocity },
            );
          }
          break;
        }
        // D-08: each setting the wreck model lists (Oolite's explosion_type,
        // ShipEntity.m:7966-7980), drifting with the wreck. A key that is not
        // a compiled setting draws nothing. Each add takes its index as the
        // seed variant, so two clouds of one wreck draw different particles.
        listed.forEach((key, index) => {
          const listedSetting = traffic.explosionSettings?.get(key);
          if (listedSetting === undefined) return;
          scene.explosions.add(
            event.position,
            event.radius,
            listedSetting,
            flightTime,
            { flash: false, velocity: event.velocity, variant: index },
          );
        });
        break;
      }
      case "missileLaunched":
        // D-08: asked for while the missile flies, because the detonation's
        // flash lasts 0.16 s. The layer asks once.
        ctx.core.scene?.explosions.loadMissileBurst();
        break;
      case "missileDetonated":
      case "missileDestroyed":
        ctx.core.scene?.explosions.addMissileBurst(
          event.position,
          event.forward,
          event.kind === "missileDetonated" ? "detonation" : "breakup",
          ctx.core.state?.flightTime ?? 0,
        );
        break;
      case "bounce":
        ctx.core.dockFeedback.trigger(
          "bounce",
          ctx.core.state?.flightTime ?? 0,
        );
        messages.enqueue(bounceMessage(event), MESSAGE_DURATION_SECONDS);
        break;
      case "scrape": {
        // Pitfall 8: the sim emits one scrape per correcting tick (120 Hz);
        // the message line is throttled to one per simulated second.
        const now = ctx.core.state?.flightTime ?? 0;
        ctx.core.dockFeedback.trigger("scrape", now);
        if (shouldEmitScrapeMessage(ctx.core.lastScrapeMessageTime, now)) {
          messages.enqueue(
            "Scrape - ease toward the centre of the slot",
            MESSAGE_DURATION_SECONDS,
          );
          ctx.core.lastScrapeMessageTime = now;
        }
        break;
      }
    }
  };
}

/** What the hyperspace subscriber calls outside the session context. */
export interface HyperspaceFlowDeps {
  readonly messages: Pick<MessageQueue, "enqueue" | "clearPrevious">;
  /**
   * The refusal's HUD line. `blockerId` is the blocking ship of a `ship`
   * refusal, passed through from the event during its dispatch and never
   * stored (plan 23-32).
   */
  readonly refusalCopy: (
    reason: HyperspaceRefusal,
    blocker?: WitchspaceBlocker,
    blockerId?: Extract<SimEvent, { kind: "hyperspaceRefused" }>["blockerId"],
  ) => string;
  readonly handleHyperspaceJumped: (event: {
    destinationId: string;
    clockDeltaSeconds: number;
    fuelCost: number;
  }) => void;
  /**
   * Start loading the destination system's station hull artifact, without
   * waiting for it (Phase 22.1, decision O3): the session wires
   * `prefetchStationFor` (station-install.ts) here. Fire-and-forget: it never
   * throws.
   */
  readonly prefetchStation: (destinationId: string) => void;
}

/**
 * hyperspaceCountdownStarted, hyperspaceRefused and hyperspaceJumped: the
 * destination station's prefetch, the refusal copy and the arrival.
 */
export function createHyperspaceFlow(
  ctx: SessionState,
  deps: HyperspaceFlowDeps,
): EventSubscriber {
  const { messages, refusalCopy, handleHyperspaceJumped, prefetchStation } =
    deps;
  return (event) => {
    switch (event.kind) {
      case "hyperspaceCountdownStarted":
        // The countdown runs 15 s before the arrival (Oolite's witchspace
        // countdown): the destination's station artifact loads in that time,
        // so the arrival rarely meets a load still in flight.
        prefetchStation(event.destinationId);
        break;
      case "hyperspaceRefused":
        ctx.core.lastRefusal = { reason: event.reason };
        // witchJumpChecklist clears the last message and posts every refusal
        // for 4.5 s (PlayerEntity.m:6552-6600).
        messages.clearPrevious();
        messages.enqueue(
          refusalCopy(event.reason, event.blocker, event.blockerId),
          4.5,
        );
        break;
      case "hyperspaceJumped":
        handleHyperspaceJumped(event);
        break;
    }
  };
}

/**
 * Oolite's `"@-damaged"` (`descriptions.plist:895`): the message for an item
 * the internal-damage roll damaged. `%@` is the equipment's display name.
 */
export const EQUIPMENT_DAMAGED_TEMPLATE = "%@ damaged.";

/**
 * Oolite's `"@-destroyed"` (`descriptions.plist:896`): the message for a cargo
 * pod the internal-damage roll destroyed. `%@` is the commodity's display name.
 */
export const CARGO_DESTROYED_TEMPLATE = "%@ destroyed.";

/** Fill a damage template: `%@` is replaced by `name`. */
export function formatDamageMessage(template: string, name: string): string {
  return template.split("%@").join(name);
}

/** What the damage subscriber calls outside the session context. */
export interface DamageFlowDeps {
  /** Replace the live profile; returns false when nothing was committed. */
  readonly commitProfile: (next: PlayerProfile) => boolean;
  readonly messages: Pick<MessageQueue, "enqueue" | "clearPrevious">;
}

/** How long the bounty line stays, in seconds (`PlayerEntity.m:6084`). */
const BOUNTY_MESSAGE_SECONDS = 6;

/** How long "Right On, Commander!" stays, in seconds (`PlayerEntity.m:6091`). */
const CONGRATULATION_SECONDS = 4;

/** Oolite congratulates on every 256th counted kill (`PlayerEntity.m:6089`). */
const CONGRATULATION_KILLS = 256;

/**
 * The lines Oolite prints for a kill's reward, in its order
 * (`PlayerEntity.m:6082-6093`): the bounty with the new balance when more than
 * 9 decicredits were paid, then the congratulation. Nothing before the
 * compiled texts are loaded.
 */
function killRewardLines(
  ctx: SessionState,
  reward: Extract<SimEvent, { kind: "killRewarded" }>,
): { readonly text: string; readonly seconds: number }[] {
  const strings = ctx.core.comms;
  if (strings === undefined) return [];
  const lines: { text: string; seconds: number }[] = [];
  const add = (
    key: string,
    seconds: number,
    params: Readonly<Record<string, string>> = {},
  ): void => {
    const text = expandComms(key, params, {
      strings,
      systemDescription: ctx.core.labels?.systemDescription ?? [],
      systemName: ctx.core.system.name,
      // Neither text has alternatives to choose from.
      random: () => 0,
    });
    if (text !== undefined) lines.push({ text, seconds });
  };
  if (reward.decicredits > 9) {
    // The expander looks a token up by its whole text, `|dcr` included.
    add("bounty-awarded", BOUNTY_MESSAGE_SECONDS, {
      "score|dcr": formatDecicredits(reward.decicredits),
      "credits|dcr": formatDecicredits(ctx.core.profile.credits),
    });
  }
  if (reward.counted && reward.kills % CONGRATULATION_KILLS === 0) {
    add("right-on-commander", CONGRATULATION_SECONDS);
  }
  return lines;
}

/**
 * equipmentDamaged and cargoDestroyed (Phase 19, D-01, D-04, D-07), and
 * killRewarded (plan 25-01, D1): what a fight changes in the profile; and
 * fuelScooped (Phase 30, D-11), the tenth of fuel a sun skim adds to it, without
 * a message.
 * `equipmentDamaged` applies the pure profile operation, commits it once, and
 * prints Oolite's message only when `commitProfile` returned true. A refused
 * operation returns the same profile, so nothing is committed and nothing is
 * printed (T-19-17), as Oolite prints each message only for the change it makes
 * (`PlayerEntity.m:6155-6171`). `cargoDestroyed` (Phase 24, D-01) only prints:
 * the sim posts it for the pod it removed from the stored hold
 * (`PlayerEntity.m:6105-6113`), so the profile has nothing to lose. Each message
 * clears the previous one first and lasts 4.5 s (`PlayerEntity.m:6110-6111,
 * 6164-6171`). `killRewarded` pays the bounty at the kill and prints its lines;
 * a grant the profile refuses (a balance beyond the safe integers) prints
 * nothing. No save is written here (D-11): the damage and the reward become
 * durable at the existing triggers.
 */
export function createDamageFlow(
  ctx: SessionState,
  deps: DamageFlowDeps,
): EventSubscriber {
  const { commitProfile, messages } = deps;
  return (event) => {
    switch (event.kind) {
      case "equipmentDamaged": {
        // descriptions.plist:895; PlayerEntity.m:6155-6171.
        if (
          !commitProfile(applyEquipmentDamaged(ctx.core.profile, event.key))
        ) {
          return;
        }
        const name =
          ctx.core.equipmentCatalogue?.find(
            (record) => record.key === event.key,
          )?.name ?? event.key;
        messages.clearPrevious();
        messages.enqueue(
          formatDamageMessage(EQUIPMENT_DAMAGED_TEMPLATE, name),
          4.5,
        );
        break;
      }
      case "cargoDestroyed": {
        // descriptions.plist:896; PlayerEntity.m:6105-6113: Oolite prints the
        // message for the pod it removes. The sim has already removed that pod
        // from the stored hold (D-01); the manifest holds only the safe, which
        // internal damage never touches, so there is nothing to commit.
        const name =
          ctx.core.commodities?.find((record) => record.key === event.commodity)
            ?.name ?? event.commodity;
        messages.clearPrevious();
        messages.enqueue(
          formatDamageMessage(CARGO_DESTROYED_TEMPLATE, name),
          4.5,
        );
        break;
      }
      case "killRewarded":
        if (!commitProfile(grantCredits(ctx.core.profile, event.decicredits))) {
          return;
        }
        for (const { text, seconds } of killRewardLines(ctx, event)) {
          messages.enqueue(text, seconds);
        }
        break;
      case "fuelScooped":
        commitProfile(addScoopedFuel(ctx.core.profile));
        break;
    }
  };
}

export interface EventRouter {
  /** Offer one event to every subscriber that handles its kind, in order. */
  dispatch(event: SimEvent): void;
}

/**
 * The world lifecycle subscriber (plan 08-15; D-02): `launched` begins a world
 * from the live market seed, `docked` ends it. It tests the kind with `if`, not
 * a `case` label, and reads the lifecycle and the seed from `ctx` at call time.
 *
 * `docked` also empties the scene's explosion layer: the flight clock that
 * retires its clouds stands still while docked, so a live one would show again
 * at the next launch.
 *
 * With traffic on, the player's launch then blocks the new world's slot for
 * 6 s from the launch step's tick (`notePlayerLaunch`, plan 25-14;
 * `PlayerEntity.m:6467`), so no NPC leaves the station right behind the
 * player. A world without traffic is left as it was.
 *
 * The world is born on the launch step's tick (Phase 26.1, D-09), so its
 * ships, their AI and the station's first evaluation count from the live
 * session tick. A `launched` event always comes with a state; the `?? 0`
 * only keeps the call total, so a world is never left unbuilt.
 */
export function createWorldLifecycleFlow(ctx: SessionState): EventSubscriber {
  return (event) => {
    if (event.kind === "launched") {
      const seed = ctx.core.marketSeed;
      if (seed !== undefined) {
        ctx.core.worldLifecycle?.begin(seed, ctx.core.state?.tick ?? 0);
      }
      const world = ctx.core.worldLifecycle?.world;
      const tick = ctx.core.state?.tick;
      if (
        ctx.runtime.testFlags.traffic &&
        world !== undefined &&
        tick !== undefined
      ) {
        notePlayerLaunch(world, tick);
      }
    } else if (event.kind === "docked") {
      ctx.core.worldLifecycle?.end();
      ctx.core.scene?.explosions.clear();
      ctx.core.scene?.shots.clear();
    }
  };
}

/**
 * Latch the session as game over (DEATH-06, D-12). Called synchronously from
 * the `playerDestroyed` dispatch, so no later step, frame, timer or key handler
 * can run before it. Idempotent: it returns false and changes nothing when the
 * session is already latched (the cause is the first event's). It resets the
 * loop accumulator and clears held input as the first shutdown steps; the rest
 * of the death flow (overlays, HUD, explosion) is `createDeathFlow`'s.
 */
export function latchGameOver(
  ctx: SessionState,
  cause: PlayerDeathCause,
): boolean {
  if (ctx.runtime.gameOver) return false;
  ctx.runtime.gameOver = true;
  ctx.runtime.gameOverSeconds = 0;
  ctx.runtime.gameOverCause = cause;
  ctx.runtime.loop?.reset();
  ctx.runtime.input?.clearAll();
  return true;
}

/**
 * How many bursts each of Oolite's two explosion loops adds for the player:
 * the `becomeLargeExplosion:4.0` argument of `getDestroyedBy:`
 * (`src/Core/Entities/PlayerEntity.m:6208` at the pin `7437f22`), read as
 * Oolite reads it. 4.0 sizes nothing: each of the two loops runs while the
 * remainder is above 0.5, so 4.0 adds four small bursts, fast sparks of 100 to
 * 400 m/s for 1.5 s, and four big ones, slow clouds of `1 + r/2` to four times
 * that for 1.0 s growing from `2r` (`src/Core/Entities/ShipEntity.m:8308-8320`:
 * the small-burst loop at 8311-8314, the big-burst loop at 8317-8320;
 * `src/Core/Entities/OOParticleSystem.m:244-353`), each burst sized from the
 * collision radius `r` itself. Wegolite draws each burst as one Phase 16 cloud
 * at that radius whose kind carries Oolite's speed range, lifetime and start
 * size (D-01a, `ExplosionAddOptions.kind`); the particle form is the one
 * divergence the owner kept (D-01).
 */
export const PLAYER_EXPLOSION_FACTOR = 4;

/**
 * The setting the player's explosion draws with: the compiled
 * `oolite-default-ship-explosion` record of `src/content/generated/explosions.json`
 * without its key, the setting every compiled hull explodes with (D16-22). It
 * is restated like `DEFAULT_SHIP_EXPLOSION_KEY` (`src/app/session/traffic.ts`)
 * and pinned to the generated file by a unit test. It is not loaded: the
 * explosion catalogue joins the boot load only with traffic on, a traffic-off
 * cold start must request no explosion chunk (`tests/e2e/budget.spec.ts`,
 * Phase 16 criterion 4), and a load started at the death would delay the
 * explosion or lose it on a failed fetch. The constant keeps the death flow
 * independent of the traffic setting (the orchestrator's decision of
 * 2026-11-22, not an owner decision), and a player does die with traffic off:
 * in the docking slot and on contact with the planet or the sun.
 */
export const PLAYER_EXPLOSION_SETTINGS: ExplosionSettings = Object.freeze({
  alpha: 0.8500000238418579,
  brightness: 1,
  colorOrder: "rgb",
  count: 25,
  duration: 1.5,
  growthRate: 1.5,
  size: 2.5,
  spread: 1,
  texture: "oolite-particle-cloud2.png",
});

/** What the death flow calls outside the session context. */
export interface DeathFlowDeps {
  /** Close the galactic chart (a no-op when closed; restores its saved context). */
  readonly closeChart: () => void;
  /** Close the in-flight status overlay (a no-op when closed; restores its saved context). */
  readonly closeFlightStatus: () => void;
  /** Close the F2 screen (a no-op when closed; restores its saved context). */
  readonly closeSaveScreen: () => void;
  readonly launchSequence: Pick<LaunchSequence, "reset">;
  readonly hudCanvas: Pick<HTMLCanvasElement, "hidden">;
  readonly messages: Pick<MessageQueue, "clear">;
}

/**
 * playerDestroyed (DEATH-01, DEATH-06, D-01, D-08): the session's one death
 * subscriber. It latches the session first; everything else the death does
 * follows only a successful latch, so a second event repeats nothing. Without
 * `deps` it is the latch alone (the router's default, T-20-11). With them it
 * also shuts the session down around the frozen world: it closes an open chart,
 * the F5 status overlay and an open F2 screen (each restores a saved context, so
 * the `gameOver` context is set after them), clears the HUD message queue
 * (Oolite's "No messages for the dead"), resets the launch sequence, hides the
 * HUD canvas and adds the player's explosion to the live scene.
 */
export function createDeathFlow(
  ctx: SessionState,
  deps?: DeathFlowDeps,
): EventSubscriber {
  return (event) => {
    if (event.kind !== "playerDestroyed") return;
    if (!latchGameOver(ctx, event.cause)) return;
    if (deps === undefined) return;
    deps.closeChart();
    deps.closeFlightStatus();
    deps.closeSaveScreen();
    ctx.runtime.input?.setContext("gameOver");
    deps.messages.clear();
    ctx.core.heatWarning = createHeatWarningState();
    ctx.core.heatWarningPending = false;
    deps.launchSequence.reset();
    deps.hudCanvas.hidden = true;
    // DEATH-01, D-02, D-03, D-05: the four lines in the dispatch that latched.
    // The culprit's name comes from compiled content only (never the key); a
    // harness without the DOM has no overlay and shows nothing. The static names
    // load only with traffic on, so the session's own station, which kills in its
    // docking slot without traffic, is named from its spec (Phase 29, D-04).
    const { culprit } = event.cause;
    const station = ctx.core.stationDef;
    const culpritName =
      resolveCulpritName(
        culprit,
        ctx.core.npcTraffic?.catalogue,
        ctx.core.targetNames,
      ) ?? (station?.key === culprit ? station?.name : undefined);
    const kills = ctx.core.combat?.standing.kills ?? 0;
    ctx.runtime.gameOverOverlay?.show(
      buildGameOverLines(
        event.cause,
        culpritName,
        ctx.core.profile.credits,
        ctx.core.labels?.rating[ratingIndex(kills)] ?? "",
        kills,
      ),
    );
    // Read the live scene at call time (G-8); with no scene nothing is drawn.
    const scene = ctx.core.scene;
    if (scene === undefined) return;
    const flightTime = ctx.core.state?.flightTime ?? 0;
    // Oolite's two loops (becomeLargeExplosion:4.0): the first
    // `PLAYER_EXPLOSION_FACTOR` adds are small bursts, the next as many big
    // ones, each with its own seed variant (1 to 8). One flash for the whole
    // explosion, on the first add (D-01b, DIV-9); `flash` is passed on every
    // add, because an absent `flash` defaults to true.
    for (let k = 1; k <= 2 * PLAYER_EXPLOSION_FACTOR; k += 1) {
      scene.explosions.add(
        event.position,
        PLAYER_COLLISION_RADIUS_M,
        PLAYER_EXPLOSION_SETTINGS,
        flightTime,
        {
          kind: k <= PLAYER_EXPLOSION_FACTOR ? "small" : "big",
          variant: k,
          flash: k === 1,
          // D-02: every burst drifts with the dead player's velocity.
          velocity: event.velocity,
        },
      );
    }
  };
}

/**
 * Build the router. `ctx` is required, never optional: the `worldLifecycle`
 * subscriber is wired here from `ctx.core.worldLifecycle` and
 * `ctx.core.marketSeed`, and the latch-only `deathFlow` and the `aiFaultLog`
 * are installed when none is supplied, so the facade never has to change for
 * any of them.
 */
export function createEventRouter(
  ctx: SessionState,
  subscribers: EventRouterSubscribers,
): EventRouter {
  const all: Readonly<Record<SubscriberName, EventSubscriber>> = {
    ...subscribers,
    worldLifecycle: subscribers.worldLifecycle ?? createWorldLifecycleFlow(ctx),
    deathFlow: subscribers.deathFlow ?? createDeathFlow(ctx),
    aiFaultLog: subscribers.aiFaultLog ?? createAiFaultLog(ctx),
  };
  return {
    dispatch(event) {
      // An unrouted kind (a reserved or unknown one) is ignored, never thrown.
      const kind: string = event.kind;
      if (!isRoutedKind(kind)) return;
      const handlers = EVENT_KIND_SUBSCRIBER[kind];
      for (const name of EVENT_SUBSCRIBER_ORDER) {
        if (handlers.includes(name)) all[name](event);
      }
    },
  };
}

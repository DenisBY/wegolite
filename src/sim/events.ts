// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The event boundary (Pattern 4).
 *
 * The simulation reports what happened; the app owns the wording. No UI copy
 * lives here, and no event carries a string the HUD would print verbatim.
 */

import type { CompassTarget } from "./flight/state.js";
import type {
  HyperspaceRefusal,
  WitchspaceBlocker,
} from "./hyperspace/countdown.js";
import type { Vec3 } from "./math.js";
import type { CrewRecord } from "./world/crew.js";
import type { EntityId } from "./world/ids.js";

export type { HyperspaceRefusal, WitchspaceBlocker };

export type TorusDisengageReason = "input" | "massLock" | "toggle";

/** Why a contact response fired: a straddle or the hull SAT (D-05, D-09). */
export type BounceCause = "hull" | "straddle";

/** The port-frame axis a bounce normal is most aligned with. */
export type BounceAxis = "x" | "y" | "z";

/**
 * Why a Shift+C docking request was refused (D-11/D-12): no computer, no
 * station found, red alert (D-08), or the station refuses a fugitive or a
 * player it fights (LAW-03, K2; `./law/dock-check.ts`).
 */
export type DockDeniedReason =
  "notInstalled" | "outsideAegis" | "redAlert" | "denied";

/** Oolite's five laser weapon types (ShipEntity.h:152-162); the Thargoid laser is NPC-only. */
export type LaserKind = "pulse" | "beam" | "military" | "mining" | "thargoid";

/**
 * Where a contained AI fault happened: a `think` call or an `onEvent`
 * delivery. `idleFallback` (AI-13, plan 23-25) is no throw: a module that
 * declares `drainAfterThink` (the priority family) moved its ship from a
 * routed behaviour id into one `BEHAVIOUR_ROUTES` does not route, which steers
 * with the idle fallback; the module keeps running. `noBehaviour` (Phase
 * 26.1, D-12, D-16) is no throw either: a started priority component whose
 * walk selected no behaviour (every priority failed, or its tree is unknown);
 * the module keeps running, as Oolite logs "had all priorities fail" and
 * carries on (`oolite-priorityai.js:212-216`).
 */
export type AiFaultSite = "think" | "event" | "idleFallback" | "noBehaviour";

/** The player's legal standing, reserved for the legal-status phase. */
export type LegalStatus = "clean" | "offender" | "fugitive";

/**
 * The kind of one damage record (Phase 27, the v2.5 shared seam):
 *
 * - `"laser"`: Oolite's `takeEnergyDamage` (`PlayerEntity.m:5599-5700`);
 * - `"scrape"`: a collision's `takeScrapeDamage` (`PlayerEntity.m:5701-5753`);
 * - `"stellar"`: contact with the sun or the planet, Oolite's
 *   `kOODamageTypeHitASun` and `kOODamageTypeHitAPlanet` (`ShipEntity.m:11007`),
 *   produced since Phase 29 (`./combat/stellar.ts`), the culprit naming the
 *   body;
 * - `"heat"`: the damage of a cabin above 256 degrees, Oolite's
 *   `kOODamageTypeHeat` (`ShipEntity.m:11693-11697`), produced since Phase 30
 *   (`./combat/heat.ts`), the culprit naming the planet or the sun the ship
 *   burns near, or nothing far from both;
 * - `"blast"`: a missile's detonation, Oolite's `dealEnergyDamage`
 *   (`ShipEntity.m:7599-7658`), produced since Phase 35
 *   (`./combat/blast.ts`), the culprit left out.
 */
export type DamageKind = "laser" | "scrape" | "stellar" | "heat" | "blast";

/**
 * What killed the player (D-04): the kind of the lethal damage record and its
 * culprit. `culprit` is the spec key of an NPC ship, the ident key of a
 * static source (a buoy, or the main station's kind: `coriolis-station`,
 * `dodecahedron-station` or `icosahedron-station`), or `planet` or `sun` for a
 * stellar body, omitted when unknown, and never an entity id.
 */
export interface PlayerDeathCause {
  readonly damage: DamageKind;
  readonly culprit?: string;
  /**
   * Whose missile killed the player (Phase 35, D-09): the player's own or
   * another's; absent for a death without a missile. `playerDeathCause`
   * (`./combat/death.ts`) sets it from plan 35-19 on.
   */
  readonly missile?: "own" | "other";
}

/**
 * What became of one repopulator gate whose draw passed in a fire (Phase 26,
 * WORLD-19). A gate whose draw failed is not listed, so being listed means the
 * draw passed and there is no separate "fired" code. Each listed gate has
 * exactly one code, the first that applies in this order:
 *
 * - `cap-skipped`: its role cap was full (`rollGate`'s `capped`);
 * - `cut`: a gate Wegolite decides but never launches (FIDELITY E-203, E-390);
 * - `empty`: its builder made no ship;
 * - `ceiling-skipped`: the group did not fit under the entity ceiling (D-01)
 *   or the world's own bounds;
 * - `queue-full`: the station's traffic queue had no room for the group;
 * - `created`: the group was created or queued.
 */
export type RepopGateOutcome =
  | "cap-skipped"
  | "cut"
  | "empty"
  | "ceiling-skipped"
  | "queue-full"
  | "created";

/** One listed gate of a `repopulated` event: its ordinal and its outcome. */
export interface RepopulatedGate {
  readonly gate: number;
  readonly outcome: RepopGateOutcome;
}

export type SimEvent =
  | { kind: "launched" }
  | { kind: "launchComplete" }
  | { kind: "torusEngaged"; factor: number }
  | { kind: "torusDisengaged"; reason: TorusDisengageReason }
  /**
   * A `j` request refused while mass-locked (a body or a ship). The drive never
   * ran, so this is not a disengage; the app prints Oolite's "Hyperspeed
   * mass-locked." for it. A running drive that mass lock stops prints the same
   * text (`torusDisengaged` with reason "massLock"); an input or toggle stop
   * keeps "Torus disengaged".
   */
  | { kind: "torusRefused"; reason: "massLock" }
  | { kind: "massLockChanged"; locked: boolean }
  | { kind: "compassTargetChanged"; target: CompassTarget }
  /**
   * A docking. `via` is how: flown by hand, by the docking computer, or the
   * escape pod's rescue docking (`"escapePod"`, produced by the pod branch of
   * `stepFlight` through `enterDocked`, Phase 31).
   */
  | {
      kind: "docked";
      via: "manual" | "computer" | "escapePod";
      clockDelta: number;
    }
  | { kind: "dockDenied"; reason: DockDeniedReason }
  /**
   * The player ejected (Phase 31, DEATH-02): the flight mode is `"escapePod"`
   * from this tick to the rescue docking. Oolite's `launchEscapeCapsule`
   * (`PlayerEntity.m:5806-5926`), which prints "escape-sequence" for 4.5 s
   * (`:5913`); the app owns the text. `holdCargoLost` is whether the eject
   * emptied a hold that held cargo (`:5910`): the rescue line names the lost
   * hold cargo only then, because a pod scooped during the ride reaches the
   * manifest at the rescue.
   */
  | { kind: "escapePodLaunched"; holdCargoLost: boolean }
  /**
   * An eject command in flight without a working pod (Phase 31, D-09): none
   * fitted, or the fitted one damaged. Oolite does not arm the key without a
   * pod and prints nothing (`PlayerEntityControls.m:1434-1463`); the app turns
   * the reason into a newcomer line. Every other refusal (docked, launching,
   * dead, already in the pod) is silent, as Oolite polls the key in flight only
   * (`PlayerEntityControls.m:658-663`).
   */
  | { kind: "ejectRefused"; reason: "noPod" | "podDamaged" }
  | {
      kind: "hyperspaceCountdownStarted";
      destinationId: string;
      fuelCost: number;
      countdownSteps: number;
    }
  | { kind: "hyperspaceCountdownCancelled"; destinationId: string }
  | {
      kind: "hyperspaceJumped";
      destinationId: string;
      /** Exactly `576 * dist^2`; the app adds it to the profile's clock. */
      clockDeltaSeconds: number;
      /** Exact integer fuel to deduct from the profile (never a float). */
      fuelCost: number;
    }
  | {
      kind: "hyperspaceRefused";
      reason: HyperspaceRefusal;
      /** Present exactly when `reason` is `blocked`: what blocked the jump. */
      blocker?: WitchspaceBlocker;
      /**
       * Present exactly when `blocker` is `ship`: the blocking ship, the first
       * that blocks in Oolite's `sortedEntities` order (`ShipField.blockingShip`,
       * plan 23-32). The app names it from the world during the event's
       * dispatch (Oolite's `[blocker name]`, PlayerEntity.m:6552) and never
       * stores it (per-world id scope, CONTEXT D-06). Not hashed.
       */
      blockerId?: EntityId;
    }
  | { kind: "scrape" }
  | {
      kind: "bounce";
      /** The impact speed along the contact normal, in m/s. */
      speed: number;
      cause: BounceCause;
      axis: BounceAxis;
    }
  // Reserved presentation and audio kinds (ARCHITECTURE section 7.6; see the
  // RESERVED_EVENT_KINDS comment below for who emits what and when).
  | {
      kind: "laserFired";
      shooter: EntityId;
      /** True for the player's own shot, which the renderer keeps on the ship. */
      playerShot: boolean;
      from: Vec3;
      to: Vec3;
      laserKind: LaserKind;
      /**
       * The NPC shooter's hull key (the role-name style of PROJECT.md row (g),
       * the name `shipDestroyed` and `identLocked` carry), absent on the
       * player's shots. The app maps it to the shot's colour (an authored
       * shipdata `laser_color`, quick 261119-i9g); the sim reads no colour.
       */
      specKey?: string;
    }
  | {
      kind: "shipHit";
      target: EntityId;
      source: EntityId;
      /** The damage the hit delivered. */
      amount: number;
      /** True when the struck shield absorbed all of it (PlayerEntity.m:5639-5668). */
      shield: boolean;
    }
  /**
   * CBT-05: the held fire key was refused. `overheat` is the facing's laser at
   * or above the cut-out; `noEnergy` is an energy bank at or below the shot's
   * cost (`PlayerEntity.m:5460`, `:5478`). Emitted every tick the key is held
   * and refused, so the app owns any throttling of the wording. Not a reserved
   * kind: it is the refusal side of `laserFired`.
   */
  | { kind: "laserRefused"; reason: "overheat" | "noEnergy" }
  /**
   * INPUT-01, D-04: the ident key (R) engaged the ident system. Emitted on every
   * R press in flight, also when a lock existed and was cleared first (Oolite's
   * `handleButtonIdent`). The app owns the wording.
   */
  | { kind: "identEngaged" }
  /**
   * The ident system locked the ship in the sights of the current view. Carries
   * the spec key only, never an entity id (an id does not outlive its world);
   * the app owns the wording and looks the ship's name up from its own tables.
   */
  | { kind: "identLocked"; specKey: string }
  /**
   * The locked ship left scanner range or the world (`updateTargeting`,
   * `PlayerEntity.m:3699-3712`). Ident stays engaged.
   */
  | { kind: "identLost" }
  /**
   * The untarget key (U) dropped the lock and switched ident off.
   * `wasEngaged` is false for a press with ident already off (Oolite then says
   * "Missiles on safety."), true otherwise ("Ident system deactivated.").
   */
  | { kind: "identOff"; wasEngaged: boolean }
  | {
      kind: "shipDestroyed";
      id: EntityId;
      position: Vec3;
      radius: number;
      specKey: string;
      /** `NO_ENTITY` when nothing is credited. */
      killer: EntityId;
      /**
       * A value copy of the dying ship's total velocity at the kill (D-02,
       * `shipVelocity`): the drift plus the forward axis times the speed. Never
       * an alias of the entity's drift. The explosion bursts drift with it
       * (`OOParticleSystem.m:274`, `:324`). Events are not hashed.
       */
      velocity: Vec3;
    }
  | { kind: "entityRemoved"; id: EntityId }
  | {
      kind: "commsMessage";
      from: EntityId;
      /** A comms string-table key; the app owns the wording. */
      key: string;
      /** String substitutions for the key; empty when there are none. */
      params: Readonly<Record<string, string>>;
    }
  | {
      kind: "missileLaunched";
      missile: EntityId;
      shooter: EntityId;
      target: EntityId;
    }
  /**
   * A missile's blast (Phase 35, AI-06). `position` and `forward`, the unit
   * vector of its nose, are value copies of its pose at the blast. Posted once,
   * by `killShip`, instead of a `missileDestroyed`.
   */
  | {
      kind: "missileDetonated";
      missile: EntityId;
      position: Vec3;
      forward: Vec3;
    }
  | { kind: "ecmFired"; source: EntityId; position: Vec3 }
  /**
   * Phase 24, CBT-11: the player's scoop put one pod into the hold (`stepSim`,
   * `./combat/scoop.ts`). `commodity` is the commodity key and `amount` the
   * pod's quantity; the pod itself has left the world. `holdFull` is true when
   * this pod filled the hold (Oolite's `HOLD_FULL`, `ShipEntity.m:11347-11348`).
   * `crew` is the crew of a scooped escape capsule (LAW-05, plan 32-08), a copy
   * of the hold entry's, for the scoop message (`ShipEntity.m:11317-11330`);
   * absent for a pod with no crew. An event field, never hashed.
   */
  | {
      kind: "cargoScooped";
      scooper: EntityId;
      commodity: string;
      amount: number;
      holdFull: boolean;
      readonly crew?: CrewRecord;
    }
  /**
   * The player's reward for one kill (D1, LAW-04, LAW-08), posted by
   * `settleKill` (`./combat/kill-credit.ts`) when the player survived the tick
   * and something was paid or counted. The sim has already raised the tally;
   * the app adds `decicredits` to the profile and prints Oolite's lines.
   * `counted` says whether the kill raised the tally, `kills` is the tally
   * after it. Not a reserved kind.
   */
  | {
      kind: "killRewarded";
      decicredits: number;
      counted: boolean;
      kills: number;
    }
  /**
   * The player's Fuel Scoops skimmed one tenth of a light year of fuel from the
   * sun (Phase 30, DEATH-05, D-11), posted by `stepPlayerCombat`
   * (`./combat/step.ts`), one event for each whole tenth on the step that
   * completes it and never one per tick. The sim does not own the tank: the app
   * adds the tenth to the profile before the next step (`addScoopedFuel`), and
   * so does the Node replay. No text, sound or indicator depends on it, because
   * at low speed the tenths come seconds apart (`isSkimming` answers for those).
   * Not a reserved kind.
   */
  | { kind: "fuelScooped" }
  | { kind: "shipSpawned"; id: EntityId; specKey: string }
  /**
   * An NPC left the system by witchspace (Phase 23 D-12, plan 23.1-18): the
   * ship `id` that opened the wormhole (`exitSystemFor`, `./world/departure.ts`)
   * or a follower sucked into it, one event per ship, in the order they leave.
   * `position` is a copy of the ship's position as it leaves and `wormhole` the
   * id of the ship that opened the wormhole (its own id for the opener), the
   * world's reference for that wormhole. It is the event the deferred jump
   * rings and flash will read (Oolite's `addWitchspaceJumpEffectForShip:`,
   * `WormholeEntity.m:295`; FIDELITY "NPC jump effects (D-12)"). Not a reserved
   * kind and not routed yet; its ids follow the id-lifetime rule below.
   */
  | {
      kind: "shipJumpedOut";
      id: EntityId;
      position: Vec3;
      wormhole: EntityId;
    }
  /**
   * The word for the player's legal status changed in this tick (LAW-01, plan
   * 25-05). Posted by `stepSim`, at most once per tick and last, from the word
   * before the tick to the word after it, so several offences of one tick are
   * one event. A new number under the same word posts nothing. No entity id and
   * no UI text.
   */
  | { kind: "legalStatusChanged"; from: LegalStatus; to: LegalStatus }
  /**
   * Posted by `killPlayer` (`./combat/death.ts`, DEATH-01), once, on the tick
   * the player's energy bank is emptied in flight. `position` is a copy of the
   * player's position and `cause` names what killed it (D-04). `velocity` is a
   * copy of the player's total velocity at the death (D-02, `playerVelocity`),
   * which the player's explosion drifts with.
   */
  | {
      kind: "playerDestroyed";
      position: Vec3;
      cause: PlayerDeathCause;
      velocity: Vec3;
    }
  /**
   * A ship threw a cargo pod out (Phase 24, D-03): `pod` is the spawned entity
   * and `owner` the dumper, `PLAYER_ID` for the player. `commodity` is what the
   * pod holds, "" for an anonymous one; the event carries it because the pod can
   * be gone by the end of its first tick (docked, shot or crashed). Queued by
   * `ejectPod` (`./world/eject.ts`), once per pod that spawned.
   */
  | {
      kind: "podEjected";
      pod: EntityId;
      owner: EntityId;
      commodity: string;
    }
  /**
   * A jettison with a pod held was refused (Phase 24, D-03), once per tick of
   * the request: at `torus` speed, or because the world is too full for another
   * piece (`cap`). The pod stays in the hold. The app reports a key held at
   * torus speed with the same event (`src/app/jettison-guard.ts`).
   */
  | { kind: "jettisonRefused"; reason: "torus" | "cap" }
  /**
   * The player rotated the hold (Phase 24, D-03): `commodity` is what the next
   * jettison throws out.
   */
  | { kind: "cargoRotated"; commodity: string }
  | { kind: "proximityWarning"; id: EntityId; other: EntityId }
  | { kind: "energyLow"; id: EntityId }
  // A diagnostic kind, not a reserved presentation kind (FOUND-15, D-04):
  // `stepWorld` emits it once per contained AI fault. See the comment below.
  | { kind: "aiFaulted"; id: EntityId; site: AiFaultSite }
  /**
   * Phase 19, CBT-08: the player's internal-damage roll took one installed item
   * out of service. `key` is the catalogue equipment key. Carries no entity id
   * and no UI text; the app owns the wording and the profile update. Not a
   * reserved kind.
   */
  | { kind: "equipmentDamaged"; key: string }
  /**
   * Phase 19, CBT-08: the player's internal-damage roll destroyed one cargo pod.
   * `commodity` is the commodity key and `amount` the quantity the pod held. No
   * entity id and no UI text; the app owns the wording and the profile update.
   * Not a reserved kind.
   */
  | { kind: "cargoDestroyed"; commodity: string; amount: number }
  /**
   * The repopulation clock fired (Phase 26, WORLD-19; `repopulate`,
   * `./world/population/repopulate.ts`): once per fire, posted by `stepWorld`
   * before its passes. `roll` is the fire's number, 1 for the first; `gates`
   * lists the gates whose draw passed, in script order, each with its
   * {@link RepopGateOutcome}.
   * A diagnostic kind: not reserved, not routed, no entity id, no UI text.
   */
  | {
      kind: "repopulated";
      roll: number;
      gates: readonly RepopulatedGate[];
    }
  /**
   * A wreck burned out (Phase 29, QUAL-14, D-12): posted once, by `killShip`,
   * when a piece of wreckage leaves the world. Render-only: the explosion it
   * asks the app to draw (Oolite's wreckage cloud, no flash, D-05) belongs to
   * no ship. It carries no entity id, nobody to credit and no UI text, and it
   * is not a kill, so no `shipDestroyed`, tally, bounty or legal change follows
   * from it. `position`, `radius` and `velocity` are value copies of the wreck's
   * place, collision radius and total velocity (`shipVelocity`) at that moment,
   * never aliases. `specKey` names the wreck's model, so the render can draw
   * that model's fragments (plan 32-05, D-08); the event stays unhashed. Not a
   * reserved kind.
   */
  | {
      kind: "wreckExploded";
      position: Vec3;
      radius: number;
      /** The wreck model's spec key, for the render's fragments (D-08). */
      specKey: string;
      velocity: Vec3;
    }
  /**
   * A missile ended without a blast (Phase 35, D-02, D-06): posted once, by
   * `killShip`. Render-only: the break-up it asks the app to draw stays where
   * the missile ended, so the event carries no velocity (D-06a). It carries no
   * entity id, nobody to credit and no UI text. `position` and `forward`, the
   * unit vector of the missile's nose, are value copies of its pose at that
   * moment, never aliases. Not a reserved kind.
   */
  | {
      kind: "missileDestroyed";
      position: Vec3;
      forward: Vec3;
    };

/**
 * The 12 presentation and audio kinds reserved ahead of their producers so the
 * vocabulary is fixed before Phases 13 and 17 consume it (Pitfall 13). Where
 * each first appears: 8 `entityRemoved` (by `stepWorld`, one per committed
 * removal, ascending); 13 lasers and hits (`laserFired`, `shipHit`); 15
 * destruction (`shipDestroyed`, through `killShip`, and a second group of
 * `entityRemoved` after the ledger's commit, `combat/step.ts`); the player's
 * death (`playerDestroyed`, posted by `killPlayer`); later, comms
 * (`commsMessage`), spawning (`shipSpawned`) and missiles (`missileLaunched`,
 * by the launch drain of `stepWorld`, and `missileDetonated`, by `killShip`,
 * since Phase 35); `ecmFired`, `energyLow` and `proximityWarning` have no producer yet. `cargoScooped` and `podEjected`
 * (Phase 24) and `legalStatusChanged` (plan 25-05) were reserved too and left
 * the list when they got their producers and their router arms.
 *
 * Phase 13 emits `laserFired` and `shipHit` (`../sim.ts` through
 * `combat/step.ts`); `energyLow` and `proximityWarning` stay unemitted for now
 * (RESEARCH A5). Phase 13 also adds the non-reserved `laserRefused` and the
 * four ident kinds `identEngaged`, `identLocked`, `identLost` and `identOff`.
 * Phase 15 emits `shipDestroyed` and the second `entityRemoved` group.
 *
 * The field names follow ARCHITECTURE section 7.6, with the one deviation
 * recorded as PROJECT.md Key Decisions row (g): section 7.6's laser `kind` is
 * `laserKind` here because `kind` is the SimEvent discriminant.
 *
 * Id lifetime: an EntityId in a payload is valid only for the world and tick
 * that emitted the event. A consumer reacts to it within that tick and never
 * stores it, because the next world reissues 101 for a different entity
 * (per-world id scope, CONTEXT D-06 as amended 2026-11-12).
 */
export const RESERVED_EVENT_KINDS = [
  "laserFired",
  "shipHit",
  "shipDestroyed",
  "entityRemoved",
  "commsMessage",
  "missileLaunched",
  "missileDetonated",
  "ecmFired",
  "shipSpawned",
  "playerDestroyed",
  "proximityWarning",
  "energyLow",
] as const satisfies readonly SimEvent["kind"][];

/*
 * `aiFaulted` (FOUND-15, D-04) is a diagnostic kind and is not part of
 * `RESERVED_EVENT_KINDS` (the 12-kind pin stays). `stepWorld` emits one per
 * fault: an AI module that throws in `think` or `onEvent` is replaced by nullAI
 * (`entity.ai = null`) and the entity stays in the world. It also emits one,
 * with the site `idleFallback` and the AI kept, each time a `drainAfterThink`
 * module moves its ship from a routed behaviour id into an unrouted one (AI-13,
 * plan 23-25), so no priority ship idles silently. The app router routes it
 * to the console warning subscriber `aiFaultLog` (quick 261212-dnv), which
 * prints one warning per faulted entity per world. Its `id` follows the
 * id-lifetime rule above: valid only for the world and tick that emitted it.
 * It carries no exception text, only the entity id and the call site.
 */

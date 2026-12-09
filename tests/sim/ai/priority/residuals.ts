// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The measured D-16 residuals of the escort, group and D-22 replays (Phase 23
 * plan 23-33): every event the oracle delivered nested (depth 1) inside the
 * sender's think to another ship, which Wegolite delivers in the per-think
 * FIFO drain after that think. Each is of one of the kinds D-21 names, with
 * its reason; FIDELITY.md's "AI event delivery order (D-16, D-21)" row quotes
 * this table. A fixture the table does not list replays with none.
 *
 * The recipients' drain-time handler runs are compared against the oracle's
 * nested handler entries (`replayTimeline`), so a residual is a difference of
 * order only, never of outcome.
 */

import type { PinnedResidual } from "./replay.js";

/** The residual kinds D-21 leaves (`23-CONTEXT.md` D-21, "What still differs"). */
export const D21_RESIDUAL_KINDS = Object.freeze([
  // The self handler runs inline at the call, before a group member (or
  // another recipient) Oolite served before it in the same think, whose
  // handler then runs in the drain.
  "self-order",
  // Another ship's handler runs in a FIFO pass after the think, where Oolite
  // runs it synchronously inside the sender's think.
  "fifo",
  // The steering runs before the think in Wegolite's step.
  "steer-then-think",
] as const);

export type D21ResidualKind = (typeof D21_RESIDUAL_KINDS)[number];

/** A pinned residual with its D-21 kind. */
export interface KindedResidual extends PinnedResidual {
  readonly kind: D21ResidualKind;
}

/** The pinned residuals by fixture id. */
export const RESIDUALS: Readonly<Record<string, readonly KindedResidual[]>> =
  Object.freeze({
    "escort/defensive-entry": [
      {
        tick: 31,
        from: 3,
        to: 2,
        name: "helpRequestReceived",
        kind: "self-order",
        why: "as escort/mother-attacked: escort 3's behaviourRepelCurrentTarget asks its escort group for help (requestHelpFromGroup, ShipEntityAI.m:315-345); Oolite runs escort 2's handler, then escort 3's own, in group order; Wegolite runs 3's own inline at the call and 2's in the drain",
      },
    ],
    "escort/escort-dock": [
      {
        tick: 273,
        from: 1,
        to: 2,
        name: "escortDock",
        kind: "fifo",
        why: "the docking mother's clearance releases her escorts (behaviourDockWithStation, :2995-3008): dockEscorts posts escortDock to each escort inside her think (doScriptEvent, ShipEntity.m:12130); Wegolite runs escort 2's handler in the per-think FIFO drain after it (D-16)",
      },
      {
        tick: 273,
        from: 1,
        to: 3,
        name: "escortDock",
        kind: "fifo",
        why: "as escort 2: dockEscorts posts escortDock to the second escort inside the mother's think (ShipEntity.m:12130); Wegolite runs escort 3's handler in the per-think FIFO drain after it (D-16)",
      },
    ],
    "escort/mother-attacked": [
      {
        tick: 31,
        from: 3,
        to: 2,
        name: "helpRequestReceived",
        kind: "self-order",
        why: "escort 3's behaviourRepelCurrentTarget asks its escort group for help (requestHelpFromGroup, ShipEntityAI.m:315-345); Oolite runs escort 2's handler, then escort 3's own, in group order; Wegolite runs 3's own inline at the call and 2's in the drain",
      },
    ],
    "escort/mother-attacking": [
      {
        tick: 31,
        from: 3,
        to: 2,
        name: "helpRequestReceived",
        kind: "self-order",
        why: "escort 3's behaviourDestroyCurrentTarget asks the escort group for help: escort 2 comes before escort 3 itself in group order (ShipEntityAI.m:315-345); Wegolite runs 3's own inline, 2's in the drain",
      },
    ],
    "escort/offer-accepted": [
      {
        tick: 91,
        from: 2,
        to: 1,
        name: "shipAcceptedEscort",
        kind: "self-order",
        why: "acceptAsEscort posts shipAcceptedEscort to the mother, then escortAccepted to the offerer (ShipEntity.m:11971-11972); Wegolite runs the offerer's own escortAccepted inline and the mother's in the drain",
      },
    ],
    "escort/witchspace-entry-requested": wormholeResiduals(),
    "escort/wormhole-suggested": wormholeResiduals(),
    "group/attacker-distracted": [
      {
        tick: 200,
        from: 1,
        to: 2,
        name: "distressMessageReceived",
        kind: "self-order",
        why: "trader 1's shipBeingAttacked response broadcasts a distress call (ShipEntityAI.m:681-743); Oolite runs ship 2's handler inside the response, before trader 1's own helpRequestReceived; Wegolite runs trader 1's own inline and ship 2's in the drain",
      },
      {
        tick: 200,
        from: 1,
        to: 2,
        name: "shipAttackerDistracted",
        kind: "self-order",
        why: "D-22's noteDistraction before the target switch (:1062-1074, :5446-5452): Oolite runs ship 2's handler inside trader 1's response, before trader 1's own helpRequestReceived; Wegolite in the drain, after it",
      },
    ],
    "group/distress": [
      {
        tick: 130,
        from: 1,
        to: 2,
        name: "distressMessageReceived",
        kind: "fifo",
        why: "trader 1's distress call reaches the second trader inside the response in Oolite, in the drain in Wegolite",
      },
    ],
    "group/help-member-self": [
      {
        tick: 321,
        from: 2,
        to: 1,
        name: "helpRequestReceived",
        kind: "self-order",
        why: "the requester (2) enumerates its group 1, 2, 3 (ShipEntityAI.m:332-335): Oolite runs 1's handler before 2's own; Wegolite runs 2's own inline at the call, then 1's in the drain",
      },
      {
        tick: 321,
        from: 2,
        to: 3,
        name: "helpRequestReceived",
        kind: "fifo",
        why: "member 3 comes after the requester in group order: the same order, but in the drain",
      },
    ],
    "group/help-same-tick-high-first": [
      {
        tick: 321,
        from: 2,
        to: 1,
        name: "helpRequestReceived",
        kind: "fifo",
        why: "the requester 2 leads its group [2, 1], so its own handler runs first in both; member 1's runs inside 2's think in Oolite, in the drain in Wegolite, before 1's own wake on the same tick in both",
      },
    ],
    "group/help-same-tick-low-first": [
      {
        tick: 321,
        from: 1,
        to: 2,
        name: "helpRequestReceived",
        kind: "fifo",
        why: "the requester 1 leads its group [1, 2]: member 2's handler runs inside 1's think in Oolite, in the drain in Wegolite, before 2's own wake on the same tick in both",
      },
    ],
    "trader/repels-attacker": [
      {
        tick: 31,
        from: 3,
        to: 2,
        name: "helpRequestReceived",
        kind: "self-order",
        why: "escort 3's help request reaches escort 2 before escort 3 itself in group order; Wegolite runs 3's own inline, 2's in the drain",
      },
      {
        tick: 61,
        from: 1,
        to: 2,
        name: "shipTargetLost",
        kind: "fifo",
        why: "behaviourRepelCurrentTarget's escort-group walk (:3517-3527, D-22 standDownEscorts), the trader first: Oolite's noteLostTarget runs escort 2's handler inside the walk, Wegolite in the drain",
      },
      {
        tick: 61,
        from: 1,
        to: 3,
        name: "shipTargetLost",
        kind: "fifo",
        why: "the same walk for escort 3, after escort 2",
      },
    ],
  });

/** The leader's jump: exitSystem wormholes both escorts, then notifyGroupOfWormhole repeats it. */
function wormholeResiduals(): readonly KindedResidual[] {
  const why = (escort: number, by: string) =>
    `${by} gives escort ${String(escort)} the wormhole; Oolite runs its wormholeSuggested handler (:5645-5659) inside the leader's think, Wegolite in the drain, in the same order`;
  const beforeSelf =
    "; Oolite runs it before the leader's own shipWillEnterWormhole (WormholeEntity.m:298), which only this replay delivers (the world posts nothing to a ship it retires in the same call, D-02)";
  return [
    {
      tick: 2462,
      from: 1,
      to: 2,
      name: "wormholeSuggested",
      kind: "self-order",
      why:
        why(2, "the jump (ShipEntity.m:11752-11755, ShipEntityAI.m:609-633)") +
        beforeSelf,
    },
    {
      tick: 2462,
      from: 1,
      to: 3,
      name: "wormholeSuggested",
      kind: "self-order",
      why: why(3, "the jump") + beforeSelf,
    },
    {
      tick: 2462,
      from: 1,
      to: 2,
      name: "wormholeSuggested",
      kind: "fifo",
      why: why(2, "notifyGroupOfWormhole (ShipEntityAI.m:1424-1437)"),
    },
    {
      tick: 2462,
      from: 1,
      to: 3,
      name: "wormholeSuggested",
      kind: "fifo",
      why: why(3, "notifyGroupOfWormhole"),
    },
  ];
}

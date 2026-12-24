// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The write side of the AI seam (FOUND-13, D-06; ARCHITECTURE section 7.3).
 *
 * Types only. A `ShipControl` is created for one actor in one world
 * (`createShipControl` in `./control-impl.ts`); every method is addressed by id
 * as the architecture specifies, but a call whose id is not the actor, or whose
 * argument lies outside the shared serialised domain of `./limits.ts`, is
 * ignored. The member set is pinned by an exhaustive
 * `Record<keyof ShipControl, true>` in `tests/sim/world/control.test.ts`
 * (Pitfall 19).
 *
 * Per-world id scope (CONTEXT D-06 as amended 2026-11-12): both the actor id and
 * a `setTarget` target are ids of the control's own world. The control writes
 * only to its own world, and an id means something only in the world that
 * issued it.
 *
 * The closed cross-ship set (Phase 23 D-16, amended by D-22 and D-23; plan
 * 23-06). Oolite's priority AI writes a few things on other ships
 * synchronously: the shared `oolite_intership` fields and the group leader.
 * Those writes are the members below that name a second ship. Each is still
 * addressed by the actor's id (a call from anyone else is ignored), each
 * writes at once, so a ship that thinks later in the same tick (a higher id)
 * reads the new value in that tick and a ship that already thought reads it at
 * its next think, and each refuses, without clamping or throwing, anything
 * outside its closed contract. The law writes of Phase 25 (`markOffender`,
 * `reduceOffence`, `markTargetForFines`) follow the same rules and can reach the
 * player too; there is no general write of a bounty. The escort release
 * (`dockEscorts`, quick task 261209-mow) follows them too: it writes the group
 * and owner of the actor's escorts.
 */

import type { Vec3 } from "../math.js";
import type { BehaviourId, EntityId, SharedParamKey } from "./ids.js";

/**
 * The station's answer to a docking request (Oolite's `dockingInstructions`
 * dictionary, `OOMakeDockingInstructions`, `DockEntity.m:249-403`), as the
 * D-01 stand-in gives it (`./departure.ts`, plan 23-17). The stand-in has no
 * queue, so it never answers `HOLD_POSITION`, `TRY_AGAIN_LATER`,
 * `TOO_BIG_TO_DOCK` or `DOCKING_REFUSED`.
 */
export interface DockingInstructions {
  /** `ai_message`: the pre-queue `APPROACH` or `BACK_OFF`, or a stage's `APPROACH_COORDINATES`. */
  readonly aiMessage: "APPROACH" | "BACK_OFF" | "APPROACH_COORDINATES";
  /** `destination`: where to fly, in world metres. */
  readonly destination: Vec3;
  /** `speed`: the advised speed in m/s (the ship takes at most its maximum). */
  readonly speed: number;
  /** `range`: the advised range of `destination` in metres. */
  readonly range: number;
  /** `match_rotation`: roll to match the station on the way. */
  readonly matchRotation: boolean;
  /** `docking_stage`: -1 for a pre-queue answer, 4 to 9 on the slot axis. */
  readonly dockingStage: number;
}

/**
 * What a ship's script can mark another ship for, the closed list of
 * `ShipControl.markOffender`.
 */
export type ScriptOffence =
  "seenByPolice" | "attackedInnocent" | "attackedPolice";

export interface ShipControl {
  /**
   * Set the actor's target entity id (0 clears it). A target write also drops
   * a held wormhole (Oolite's one `_primaryTarget`). The script-side clear
   * (plan 23-35, R2-H3): a clear by a ship whose module drains after its
   * think, while that module runs, tells the ship of a lost valid target or
   * held wormhole as Oolite's `noteLostTarget` does, with its own
   * `shipTargetLost` delivered at the call (D-21).
   */
  setTarget(id: EntityId, target: EntityId): void;
  setDestination(id: EntityId, destination: Vec3): void;
  setDesiredRange(id: EntityId, range: number): void;
  setDesiredSpeed(id: EntityId, speed: number): void;
  perform(id: EntityId, behaviour: BehaviourId): void;
  /** Ask to be woken `ticks` ticks from now; the earlier wake wins. */
  scheduleWake(id: EntityId, ticks: number): void;
  /**
   * Queue one shot of the actor's `facing` weapon (CBT-07, Pitfall 19; fore when
   * omitted). The shot is not resolved here: the world fire queue is drained
   * once per tick after the world step, at the one fixed point where every shot
   * of the tick is resolved by the same hit rule and the same damage function
   * the player's shots use. A call for any entity but the actor, a facing that
   * is not one of the four, and a second call by the same actor for the same
   * facing in the same tick, are ignored; a fore and an aft call in one tick
   * queue two requests. An AI asking for aft, port or starboard fire is
   * Phase 23 (CBT-19): nothing in Phase 21 does.
   *
   * The facing is spelled as its literal union, the same four names as
   * `Facing` in `../combat/mounts.ts`: this seam imports only types from
   * `./ids.js` and `../math.js` (`tests/guards/ai-zone.test.ts`), and the
   * implementation types the parameter as `Facing`, so the compiler pins the two
   * together.
   */
  fire(id: EntityId, facing?: "fore" | "aft" | "port" | "starboard"): void;
  /**
   * Write one field of another ship's shared AI state (D-16, D-23), never a
   * whole key. The fields are the ones Oolite writes cross-ship
   * (`oolite-priorityai.js`, pin 7437f22): `cd` `cargodemand` (`:3681`) and
   * `cargodemanded` (`:3672`), non-negative finite counts, and
   * `cargodemandmet` (`:2081`), a boolean; `cd` `cargoDropped`
   * (`oolite_cargoDropped`), the value 0 only: the group reset of
   * `configurationForgetCargoDemand` (`:4808-4815`; the D-22 amendment of
   * Phase 23.1, plan 23.1-11); `prole` `role` (`:1184`), a role string; `crp`
   * `personality` (`:547`), a string. Every other field or value is refused:
   * `cd`'s `cargodemandpaid`, which Oolite writes only on the ship itself
   * (`:3460`, `:1519`, `:1568`), a `cargoDropped` other than 0, and the
   * comms role. Applied only when `id` is the live
   * actor and `target` is a live ship running the actor's AI key whose AI has
   * started (Oolite's `oolite_intership` exists only after the constructor,
   * `:52`).
   */
  writeShared(
    id: EntityId,
    target: EntityId,
    key: SharedParamKey,
    field: string,
    value: number | boolean | string,
  ): void;
  /**
   * Stand the actor's escort group down from `target` (D-22;
   * `behaviourRepelCurrentTarget`, `oolite-priorityai.js:3517-3530`). The walk
   * is Oolite's `escortGroup.ships` order: the actor first, always, even with
   * no escort (Oolite creates the group on first read with the ship as its
   * leader and member, `ShipEntity.m:5991-5999`), then its live escorts by
   * formation slot, each counted only when it runs the actor's AI key. Each
   * ship walked loses `target` from its defense targets; each whose target is
   * `target` has it cleared, its primary aggressor cleared when that is
   * `target`, and gets one `shipTargetLost` (`a` and `b` = `target`;
   * `noteLostTarget`, `ShipEntity.m:8774-8797`). It only narrows.
   */
  standDownEscorts(id: EntityId, target: EntityId): void;
  /**
   * Tell the actor's current target, read at the call (before the target
   * switch that follows it in Oolite), that the actor turned to `whom`:
   * `shipAttackerDistracted` with `a` = `whom`, posted when that target is a
   * live ship (D-22; `noteDistraction`, `oolite-priorityai.js:1062-1074`).
   * The actor's target is not changed.
   */
  noteDistraction(id: EntityId, whom: EntityId): void;
  /**
   * Make `leader` the leader of the group `groupId` (`group.leader = ...`,
   * `configurationAppointGroupLeader`, `oolite-priorityai.js:4747-4760`): the
   * group's record takes the new leader when the actor and `leader` are both
   * live members of that group (their `groupId` is `groupId`). The record
   * already holds the leader, so the hash prints it on the `groups:` line and
   * no field is added. Which member to choose is the caller's (plan 23-16).
   */
  appointGroupLeader(id: EntityId, groupId: EntityId, leader: EntityId): void;
  /**
   * Join the group of the actor's target (`behaviourJoinTargetGroup`,
   * `oolite-priorityai.js:3377-3386`: `this.ship.target.group.addShip(
   * this.ship)`, then `this.ship.group = this.ship.target.group`; the D-22
   * amendment of Phase 23.1, plan 23.1-14). Applied only when `id` is the
   * live actor, its target (read at the call) is a live ship, and `groupId`
   * is that target's group and has a record. The write goes through
   * `addGroupMember` (`./group-members.ts`, Oolite's `setGroup:`): the actor
   * is swap-removed from its old group, its owner cleared as `removeShip:`
   * clears it (`OOShipGroup.m:289-290`), and it is appended to the group's
   * member order; no new owner is set, as the behaviour sets none. Every
   * other call (another group, a dead or absent target, a group with no
   * record, a malformed id) is refused and writes nothing.
   */
  joinGroup(id: EntityId, groupId: EntityId): void;
  /**
   * Ask the actor's group for help against its target (Oolite's
   * `requestHelpFromGroup`, `groupAttackTarget`, `ShipEntityAI.m:315-348`;
   * plan 23-35): `helpRequestReceived(a = actor, b = target)` to every live
   * group member in group order, the actor at its own position, and to the
   * escorts of a member with a separate escort group; a lone actor gets it
   * itself; nothing without a valid target. The actor's own event is
   * delivered at the call when its module drains after its think (D-21).
   * Needs the actor's view: a control built without one does nothing.
   */
  requestHelpFromGroup(id: EntityId): void;
  /**
   * Broadcast a distress call (Oolite's JS `broadcastDistressMessage`,
   * `broadcastDistressMessageWithDumping:NO`, `ShipEntityAI.m:683-760`; plan
   * 23-35): with a primary aggressor, and unless the remaining message time
   * beats `2 * randf()` (one draw of the actor's combat stream),
   * `distressMessageReceived(a = aggressor, b = actor)` to every NPC ship of
   * the unpowered scan in scan order when the actor's bounty is 0. No cargo
   * is dumped. Needs the actor's view: a control built without one does
   * nothing.
   */
  broadcastDistressMessage(id: EntityId): void;
  /**
   * Offer to escort `mother` and answer Oolite's boolean (`offerToEscort`,
   * `suggestEscortTo:`, `acceptAsEscort:` and `canAcceptEscort:`,
   * `ShipEntityAI.m:641-675`, `ShipEntity.m:11905-11983`; plan 23-35):
   * false on any refusal, in the C's order; true without an event for a ship
   * already in the mother's escort group; on acceptance the actor becomes the
   * mother's escort (owner, the lowest free formation slot, the mother's
   * group) before `shipAcceptedEscort` goes to the mother and the actor's own
   * `escortAccepted` is delivered at the call (D-21), then true. Needs the
   * actor's view: a control built without one answers false and writes
   * nothing.
   */
  offerToEscort(id: EntityId, mother: EntityId): boolean;
  /**
   * Broadcast a comms message (Oolite's JS `ship.commsMessage(message)`, the
   * generic broadcast with the unpiloted override, `OOJSShip.m:2363-2364`,
   * `ShipEntity.m:12373-12397`; plan 23-15, D-09): `key` is a compiled comms
   * key and `params` a flat record of short strings, never text. Every
   * scanned NPC with an AI gets `commsMessageReceived` with the actor in `a`;
   * when the player is within `SCANNER_MAX_RANGE` the actor's message expiry
   * runs 6 s and, unless the player is docked, the player gets a
   * `commsMessage` sim event. A malformed key or params is ignored (see
   * `broadcastComms` in `./comms.ts`). Needs the actor's view: a control
   * built without one does nothing.
   */
  commsMessage(
    id: EntityId,
    key: string,
    params: Readonly<Record<string, string>>,
  ): void;
  /**
   * Ask `station` for docking instructions and recall the answer (the JS
   * `ship.requestDockingInstructions()`, `OOJSShip.m:3621-3637`, into
   * `requestDockingCoordinates`, `ShipEntityAI.m:486-553`; plan 23-17, D-01):
   * the D-01 stand-in (`dockingInstructionsFor` in `./departure.ts`) answers,
   * the instruction is held in the actor's AI (its `dock` slot), and the
   * actor's destination, desired speed (at most its maximum), desired range
   * and target (the station) are set from it. Returns the answer, or null
   * when there is none (then a held instruction is dropped). A call by
   * anyone but the live actor, for any station but the main one, by a ship
   * without a priority-built AI or a compiled box, or on a control built
   * without the step's port facts answers null and writes nothing.
   */
  requestDockingInstructions(
    id: EntityId,
    station: EntityId,
  ): DockingInstructions | null;
  /**
   * Jump out of the system (the JS `ship.exitSystem(destination)`,
   * `OOJSShip.m:3049-3075`, into `performHyperSpaceExitReplace:toSystem:`,
   * `ShipEntityAI.m:2392-2459`; plan 23-19, D-02) and answer Oolite's
   * boolean: false with no motor, when already leaving, with no system within
   * `0.1 x fuel` LY, when blocked (the actor's own `shipWitchspaceBlocked`
   * with the blocker in `a` is delivered at the call, D-21) and for a
   * destination outside the list; true once the fuel is spent, the group
   * and escorts are given the wormhole and the actor has left through the
   * D-02 stand-in (`exitSystemFor` in `./departure.ts`). Without a
   * `destination` (or -1) a listed system is drawn from the actor's combat
   * stream. A call by anyone but the live actor, or on a control built
   * without the actor's view or the step's exit facts, answers false and
   * writes nothing.
   */
  exitSystem(id: EntityId, destination?: number): boolean;
  /**
   * Tell the group and escorts of the wormhole the actor opened (the JS
   * `ship.notifyGroupOfWormhole()`, `wormholeEntireGroup`,
   * `ShipEntityAI.m:635-639`). Writes nothing: the JS calls it only right
   * after `exitSystem` answered true (`oolite-priorityai.js:3089`, `:3256`),
   * when the actor has left and `exitSystemFor` has already given its group
   * and escorts their wormholes.
   */
  notifyGroupOfWormhole(id: EntityId): void;
  /**
   * Enter the wormhole the actor holds from where it is (the native
   * `enterWormhole:`, `ShipEntity.m:11730-11760`, into `suckInShip:`,
   * `WormholeEntity.m:239-308`; plan 23-19, D-02): the actor leaves as
   * jumped when it can fly into the wormhole at its top speed before the
   * wormhole collapses, and nothing happens otherwise. A follower that flies
   * into its wormhole is sucked in by the world step without this call (the
   * collision of `manageCollisions`, `ShipEntity.m:11010-11015`). A call by
   * anyone but the live actor, for an actor holding no wormhole, or on a
   * control built without the step's exit facts does nothing.
   */
  enterWormhole(id: EntityId): void;
  /**
   * Throw `count` pods out of the actor's hold, the first inside the call and
   * one every 0.75 s after it (the JS `ship.dumpCargo(count)`,
   * `OOJSShip.m:2157-2190`; plan 24-13, LAW-06; `scheduleNpcDump` in
   * `./npc-dump.ts`). The ships the actor scans hear of each pod
   * (`cargoDumpedNearby`). A count that is not an integer from 1 to 64 is
   * ignored, where Oolite reports a script error (`:2180-2182`). A call by
   * anyone but the live actor, or on a control built without the actor's view
   * or without debris content in the step's exit facts, does nothing.
   */
  dumpCargo(id: EntityId, count: number): void;
  /**
   * Mark `target`, the player or a live ship, for `offence`: its bits are ORed
   * into the player's legal status or the ship's bounty (Phase 25, LAW-01).
   *
   * - `seenByPolice`, 7 (`oolite-priorityai.js:5123-5176`), and
   *   `attackedPolice`, 15 (`:5363-5373`), call the script function
   *   `setBounty`, which refuses no class (`ShipEntity.m:7118`).
   * - `attackedInnocent`, 8 (`:5049-5055`), writes the script property
   *   `bounty`, which a police ship refuses (`ShipEntity.m:7102-7116`).
   *
   * The player is never refused (`PlayerEntity.m:5982-6005`). A police ship
   * that was marked is clean again at its own next update
   * (`ShipEntity.m:2143-2146`). Nothing is written for a dead or unknown
   * target, or for the player in a step without a combat state.
   */
  markOffender(id: EntityId, target: EntityId, offence: ScriptOffence): void;
  /**
   * Take a fifth off the status of `target`, the player or a live ship, for
   * drawing an attacker off the police: `setBounty(bounty*4/5, "assisting
   * police")` (`oolite-priorityai.js:5316-5322`, `ShipEntity.m:7118`), once per
   * call. Which ships deserve it is the handler's question (`:5316-5320`).
   * Nothing is written where `markOffender` writes nothing.
   */
  reduceOffence(id: EntityId, target: EntityId): void;
  /**
   * Mark the actor's current target for fines and answer whether this call did
   * (the JS `ship.markTargetForFines()`, `OOJSShip.m:3351-3368`,
   * `ShipEntity.m:12434-12440`): true when the target is the player or a live
   * ship, has a status above 0 and was not marked yet; the player also must not
   * be docked. Oolite reads `legalStatus`, which for a Thargoid or a rock is
   * not its bounty (`ShipEntity.m:7146-7153`); the one caller picks only
   * neutral ships and the player (`oolite-priorityai.js:2193`), so the bounty
   * is read here.
   */
  markTargetForFines(id: EntityId): boolean;
  /**
   * Light or put out the actor's lamps (the JS `ship.lightsActive = on`,
   * `OOJSShip.m:1728-1734`, `oolite-priorityai.js:4835-4844`; plan 25-07),
   * `Entity.lightsActive`. A call by anyone but the live actor, or with a value
   * that is no boolean, writes nothing.
   */
  setLights(id: EntityId, on: boolean): void;
  /**
   * Give `target` the primary role `role` (the JS `ship.primaryRole = role`,
   * `OOJSShip.m:1249-1256`; plan 25-07), `Entity.role`: the actor itself, which
   * takes its escort role to offer itself and gets its old one back when it is
   * refused (`oolite-priorityai.js:4782-4788`), or the leader of the actor's
   * group (`:4761-4765`, plan 25-10). Any other target, and a role outside
   * `ROLE_PATTERN` or longer than `MAX_ROLE_LENGTH`, is ignored (T-25-18).
   */
  setPrimaryRole(id: EntityId, target: EntityId, role: string): void;
  /**
   * Release the actor's escorts to dock on their own (Oolite's `dockEscorts`,
   * `ShipEntity.m:12104-12136`, called from `oolite-priorityai.js:3002-3003`;
   * quick task 261209-mow): the actor's live escorts in `escortsOf` order,
   * copied before any write; each that is a member of the actor's group
   * leaves it through `addGroupMember`, an owner that still names the actor
   * is cleared, then `escortDock` is posted with `n` = `i * 3 + 1.5`,
   * Oolite's float delay, which the JS handler ignores (`:6081-6084`),
   * delivered as any posted event (no timer, no field). `setTargetStation:`
   * has no counterpart: no script reads it (`tools/ai-harness/ai-host.ts`).
   * A call by anyone but the live actor writes nothing.
   */
  dockEscorts(id: EntityId): void;
  /**
   * Start the self-destruct timer of the actor, an abandoned hulk (Phase 32,
   * AI-10, D-01): `selfDestructTick` becomes the current tick plus 1,200, 10 s
   * at 120 ticks per second, and the world step destroys the hull at that
   * tick with no killer (`./step.ts`). Oolite's
   * `new Timer(this.ship.script, function(){this.ship.explode()}, 10)`
   * (`oolite-priorityai.js:5579-5589`) runs on the ship script, so it outlives
   * the null AI the hulk gets right after the response. The timer is written
   * once, as Oolite's `__oolite_self_destruct` guard keeps the first timer: a
   * call for a ship that already has one, that is not a hulk, or by anyone but
   * the live actor writes nothing.
   */
  startSelfDestruct(id: EntityId): void;
  /**
   * End the actor, a missile, with its blast (Phase 35, AI-06): Oolite's
   * `ship.dealEnergyDamage(...)` followed by `ship.explode()`
   * (`oolite-priorityai.js:5733-5770`). It is carried out in the same step,
   * from the pose the missile had before its move (`./missile-ends.ts`, with
   * the order of the tick). The first end a missile asks for in a step stands. A
   * call for a body that is no missile, or by anyone but the live actor, writes
   * nothing.
   *
   * A request made in a drain after the ledger (`drainAiEventsNow`,
   * `deliverAiEventNow`) is dropped. So an E.C.M. pulse (Phase 37) must reach
   * the missiles from inside the world step.
   */
  detonate(id: EntityId): void;
  /**
   * End the actor, a missile, without a blast (Phase 35, AI-06): Oolite's
   * `ship.explode()` alone (`behaviourMissileSelfDestruct`,
   * `oolite-priorityai.js:3787-3789`). The rules of `detonate` hold.
   */
  selfDestruct(id: EntityId): void;
}

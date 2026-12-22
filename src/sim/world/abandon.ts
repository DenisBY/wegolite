// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * An NPC that is losing a fight abandons its ship (Phase 32, AI-10, AI-17):
 * the end of Oolite's `takeEnergyDamage:` and its `abandonShip`
 * (`ShipEntity.m:11566-11572`, `:11576-11638`, pin 7437f22), with
 * `launchEscapeCapsule` (`:10808-10853`) and `launchPodWithCrew:`
 * (`:2047-2069`).
 *
 * The rule (`shouldAbandon`, `:11569`). A ship that survived a hit abandons
 * when its energy is below an eighth of its maximum, or below 64 and below
 * twice the hit's damage; when it has an escape pod (`npcHasEscapePod`,
 * `./pod-fit.ts`); and when one draw in four says so
 * (`(ranrot_rand() & 3) == 0`). The test sits after the owner filter's branch,
 * so a hit by the ship's own owner is tested too. The draw is the first byte
 * of a stateless "abandon" fork keyed by the ship, the tick and the hit's
 * ordinal among the ship's hits of the tick, so no stored stream moves and two
 * hits of one tick roll apart. `shouldAbandon` also asks what `abandonShip`
 * needs to succeed, the capsule model and the debris gate: Oolite's
 * `abandonShip` does nothing when no capsule can be launched (`:11589`), and
 * the caller delivers the ship's events of the tick inline only once both
 * pass. The spawn can still refuse the launch after that (a full store, a
 * spent id range, an eject point outside the spawn domain): the ship stays as
 * it was, its events already delivered inline.
 *
 * The hand-off (`abandonShip`), in Oolite's order:
 *
 * 1. The crew. Oolite gives a ship its crew when it is set up and the capsule
 *    takes it over, the ship's legal status ORed in (`:10827-10832`). Wegolite
 *    makes the character here, from the stateless "crew" stream keyed by the
 *    ship and the tick (`makeCrew`, `./crew-character.ts`), cast in the role
 *    and given the origin `crewRuleOf` reads off the ship while it still has
 *    its AI record. Nothing reads a crew earlier, so the character is the same
 *    as one made at set-up from that stream would be.
 * 2. The escorts are listed and the ship's group noted, before the launch: the
 *    capsule's owner is the ship (`:2062`), and a list read after the launch
 *    would count it among the ship's escorts.
 * 3. The capsule (`launchCapsule`, `./eject.ts`): the shuttle AI, first due on
 *    the tick after the launch, the ship as owner, the open stream the roll
 *    came from for the six jitter draws. A launch that is refused ends here
 *    with the ship as it was (`:11589`, `launchEscapeCapsule` returning nil).
 * 4. `launchEscapeCapsule`'s writes (`:10836-10839`): no crew, a hulk, and the
 *    pod gone (`escapePodsLaunched`, Oolite's removal of `EQ_ESCAPE_POD`,
 *    `:11594-11596`).
 * 5. `shipLaunchedEscapePod` with the capsule to the ship's AI, delivered at
 *    once (`:10847-10848`, inside `launchEscapeCapsule`), so the response sees
 *    a hulk that still has its AI.
 * 6. The rest of `abandonShip` (`:11597-11604`): no AI (`nullAI.plist`),
 *    `BEHAVIOUR_IDLE`, frustration 0, `CLASS_CARGO`, desired speed 0. Wegolite
 *    also clears the primary target, which Oolite leaves set and nothing reads
 *    on a ship without an AI. The halved thrust of `:11601-11603` is derived
 *    from `hulk` where the hulk coasts (plan 32-09).
 * 7. The ship leaves its group and its owner (`:11605-11608`). A ship that
 *    led its group stays the record's stored leader, which reads as none once
 *    it is out of the group (`groupLeader`, `./view.ts`; `setGroup:`'s
 *    `setLeader:nil`, `:5978-5980`, taken when the group is not the ship's own
 *    escort group, where Oolite keeps the leader and releases every escort in
 *    the same call, and `removeShip:`, `OOShipGroup.m:277-278`), so a member
 *    appoints another. A follower that abandons leaves its leader unchanged.
 * 8. Every escort listed in step 2 leaves the group when it is still in the
 *    ship's noted group, and loses the ship as owner when it still has it
 *    (`:11609-11624`, Oolite's `setOwner:escort`, a ship owning itself, which
 *    is Wegolite's no owner). Her escorts still in the station's launch queue
 *    are released as well, in the queue (`releaseQueuedEscorts`).
 *
 * Passenger pods (`:10842-10846`) are not launched: every compiled
 * `has_escape_pod` is a chance in 0..1, which Oolite's count reads as at most
 * one pod.
 *
 * This module forks only the "abandon" purpose
 * (`tests/guards/v25-seams-tripwire.test.ts`); the fitting roll is
 * `./pod-fit.ts`'s and the crew stream `./crew-character.ts`'s.
 */

import { createShuttleAi } from "../ai/priority.js";
import { maxEscorts } from "../ai/priority/state.js";
import type { TreeId } from "../ai/priority/trees.js";
import type { HitReaction } from "../combat/ledger.js";
import { wegoliteShipBox } from "../dock/corridor.js";
import { vec } from "../math.js";
import { massFor, shipKindFor, statsFor } from "../npc/stats.js";
import type { AiShipKind, NpcStepFacts } from "../npc/stats.js";
import { createRngState, forkSeed, mix32, rngNext } from "../rng.js";
import type { RngState } from "../rng.js";
import type { CapsuleModel } from "./capsule.js";
import { makeCrew } from "./crew-character.js";
import type { CrewContent, CrewOriginRule } from "./crew-character.js";
import { debrisAdmitted, hullMassOf, hullOf } from "./debris.js";
import { launchCapsule } from "./eject.js";
import type { EjectSource } from "./eject.js";
import type { Entity } from "./entity.js";
import { escortIdsOf } from "./escort-order.js";
import { addGroupMember } from "./group-members.js";
import { NO_ENTITY } from "./ids.js";
import { MAX_SYSTEM_INDEX } from "./limits.js";
import { npcHasEscapePod } from "./pod-fit.js";
import { parseRoleToken } from "./populate.js";
import { ESCORT_PRIMARY_ROLE } from "./population/escorts.js";
import {
  STATION_PATROL_ROLE,
  WITCHPOINT_PATROL_ROLE,
} from "./population/police.js";
import { STATION_LAUNCH_TREE } from "./population/spawn.js";
import { deliverAiEventNow } from "./step.js";
import type { ImmediateDelivery } from "./step.js";
import type { World } from "./world.js";

export { npcHasEscapePod } from "./pod-fit.js";

/**
 * What the abandonment needs of the content (`CombatOptions.ejection`): the
 * tables a crew character is made from. Absent, no NPC abandons its ship.
 */
export interface EjectionFacts {
  readonly crew: CrewContent;
}

/** The role a crew is cast in and where its origin system comes from. */
export interface CrewRule {
  readonly role: string;
  readonly origin: CrewOriginRule;
}

/** `energy < maxEnergy * 0.125` (`ShipEntity.m:11569`). */
const ABANDON_ENERGY_FRACTION = 0.125;

/** `energy < 64` of the second test (`ShipEntity.m:11569`). */
const ABANDON_LOW_ENERGY = 64;

/**
 * Whether `ship`, having survived `hit`, abandons now (`ShipEntity.m:11569`,
 * see the module comment): the open stream of its roll when it does, else
 * undefined.
 *
 * `ordinal` counts the ship's hits of the tick from 0. The stream is taken
 * only when the energy test and the pod pass, as Oolite's `&&` draws only
 * then; it is stateless, so a refusal after the draw (no capsule model, a
 * world too full for another piece) moves nothing. The returned stream has
 * given its one byte; `abandonShip` takes the launch's draws from it.
 */
export function shouldAbandon(
  world: World,
  ship: Entity,
  hit: HitReaction,
  kinds: readonly AiShipKind[] | undefined,
  capsule: CapsuleModel | undefined,
  tick: number,
  ordinal: number,
): RngState | undefined {
  const energy = hit.energyRemaining;
  const low =
    energy < ship.maxEnergy * ABANDON_ENERGY_FRACTION ||
    (energy < ABANDON_LOW_ENERGY && energy < hit.amount * 2);
  if (!low || !npcHasEscapePod(world, ship, kinds)) return undefined;
  const stream = createRngState(
    mix32(
      mix32(forkSeed(world.worldSeed, ship.id, "abandon"), tick >>> 0),
      ordinal >>> 0,
    ),
  );
  if ((Math.floor(rngNext(stream) * 256) & 3) !== 0) return undefined;
  if (capsule === undefined || !debrisAdmitted(world)) return undefined;
  return stream;
}

/** The police script's space-lane tree (`policeTreeFor`, `../ai/priority/trees.ts`). */
const LANE_PATROL_TREE: TreeId = "police";

/**
 * The role a patrol ship takes to escort its leader (`oolite_escortRole` of
 * `oolite-policeAI.js`, `../ai/priority/flags.ts`). A set-up escort of a
 * police mother has the role `escort` here (`setUpOneEscort:`,
 * `ShipEntity.m:1694`, writes `wingman` in Oolite; see FIDELITY).
 */
const WINGMAN_ROLE = "wingman";

const DRAWN_ORIGIN: CrewOriginRule = { kind: "drawn" };

/**
 * `ship`'s home system as a crew's origin (`setSingleCrewWithRole:`,
 * `ShipEntity.m:6870-6877`). Oolite's home system is the system a ship was set
 * up in until something else is written (`:714`); a ship here with none set
 * (-1, which no population or launch path leaves) takes a drawn origin, so
 * `makeCrew` is never asked for a system outside the galaxy.
 */
function homeOrigin(ship: Entity): CrewOriginRule {
  const system = ship.homeSystem;
  return Number.isInteger(system) && system >= 0 && system <= MAX_SYSTEM_INDEX
    ? { kind: "home", system }
    : DRAWN_ORIGIN;
}

/**
 * The role the populator created a police ship as: `police` or `interceptor`
 * by the tech level (`oolite-populator.js:2052-2058`, `:2079-2090`). The
 * ship's own role no longer says which, since `newShipWithRole:` makes an
 * interceptor's primary role `police` (`Universe.m:3652-3655`), so it is read
 * off the hull: `interceptor` when the hull's roles hold `interceptor` and
 * not `police` (stock: the Viper is `police`, the Viper Interceptor
 * `interceptor` and `wingman`), else `police`.
 */
function createdPoliceRole(
  ship: Entity,
  kinds: readonly AiShipKind[] | undefined,
): string {
  const roles = (shipKindFor(kinds, ship.specKey)?.roles ?? []).map(
    (token) => parseRoleToken(token)?.role,
  );
  return roles.includes("interceptor") && !roles.includes("police")
    ? "interceptor"
    : "police";
}

/**
 * The role `ship`'s crew is cast in and where its origin system comes from
 * (`castInRole:`, `OOCharacter.m:218-283`), read off the ship as it is at the
 * abandonment, while it still has its AI record. Oolite crews a ship once,
 * when it is created, so each rule reads what the creation left on the ship:
 *
 * - A police or defence launch (the tree `defense-ship`): `police` when the
 *   ship's role is `police` (`StationEntity.m:1345-1346`) or its scan class is
 *   CLASS_POLICE (`isPolice`, `ShipEntity.m:6332-6336`), else `hunter`
 *   (`StationEntity.m:1429-1435`), from its home system.
 * - A station patrol (the tree `police-station-patrol`). The two kinds carry
 *   one tree and one role and are told apart by the escort capacity their AI
 *   record was created with: 0 for the patrol the station launched
 *   (`stationLaunchSpawn`, `./population/spawn.ts`), which is `police` from
 *   its home system (`StationEntity.m:1690-1692`); 16 for the populator's
 *   (`PATROL_MAX_ESCORTS`, `./population/police.ts`), which is crewed as the
 *   populator's police ships below. Nothing writes the capacity of a ship of
 *   this role later (`escortCapacity`, `./requests.ts`).
 * - A ship of a witchpoint wing (the tree or the role
 *   `police-witchpoint-patrol`): `interceptor`, the role `_addInterceptors`
 *   creates the group with (`oolite-populator.js:2103-2110`), and a drawn
 *   origin.
 * - A ship of a lane patrol (the tree `police`) and the populator's station
 *   patrol: the role it was created as (`createdPoliceRole`) and a drawn
 *   origin.
 *   The two rules above are the populated rule, for packs added in space
 *   (`addShipAt:withRole:`). The lane patrols and witchpoint wings the
 *   repopulator launches from a station take them too, which is FIDELITY
 *   E-450; the repopulator never launches a station patrol.
 * - A `wingman` on none of those trees: `police`, from its home system
 *   (`ShipEntity.m:1693-1695`, `:1716-1718`). A set-up escort has the role
 *   `escort` and takes the escort branch below; this branch is for a ship the
 *   police script gave the role on none of the patrol trees, which no stock
 *   path produces (kept from the plan).
 * - An `escort`: `pirate` when its mother has a bounty, else `hunter`
 *   (`:1696-1698`), from its home system. Oolite reads the mother's bounty
 *   once, at set-up; here it is read at the abandonment, the mother's while
 *   she is a live ship and otherwise the escort's own (FIDELITY).
 * - Any other ship: its own role and a drawn origin.
 *
 * The populator's ships are crewed by `addShipAt:withRole:` with the role
 * they were added as and `Ranrot() & 255` as origin (`Universe.m:2642-2645`;
 * `:1991-1995` and `:2556-2560` for the other entries). `castInRole:` has no
 * `interceptor` branch, so such a character keeps `basicSetUp`'s values.
 *
 * The police rules go by the tree, which is written once, at creation: on
 * patrol a ship takes the role `wingman` to escort its leader, and the leader
 * its script's leader role (`configurationEscortGroupLeader`,
 * `configurationAppointGroupLeader`, `oolite-priorityai.js:4747-4790`), and
 * neither changes the crew Oolite gave it.
 *
 * `kinds` are the system's ship kinds, which are not reachable from `world`.
 */
export function crewRuleOf(
  world: World,
  ship: Entity,
  kinds: readonly AiShipKind[] | undefined,
): CrewRule {
  const tree = ship.ai?.params["tree"];
  if (tree === STATION_LAUNCH_TREE) {
    const police = ship.role === "police" || ship.scanClass === "CLASS_POLICE";
    return { role: police ? "police" : "hunter", origin: homeOrigin(ship) };
  }
  if (tree === STATION_PATROL_ROLE) {
    // The creation marker: a launched patrol has no escort capacity, the
    // populator's has 16. A change of the populator's capacity must keep it
    // apart from 0, or this rule needs another marker; the populator's patrol
    // cases of `tests/sim/world/abandon.test.ts` fail when the two meet.
    if (ship.ai !== null && maxEscorts(ship.ai) === 0) {
      return { role: "police", origin: homeOrigin(ship) };
    }
    return { role: createdPoliceRole(ship, kinds), origin: DRAWN_ORIGIN };
  }
  if (tree === WITCHPOINT_PATROL_ROLE || ship.role === WITCHPOINT_PATROL_ROLE) {
    return { role: "interceptor", origin: DRAWN_ORIGIN };
  }
  if (tree === LANE_PATROL_TREE) {
    return { role: createdPoliceRole(ship, kinds), origin: DRAWN_ORIGIN };
  }
  if (ship.role === WINGMAN_ROLE) {
    return { role: "police", origin: homeOrigin(ship) };
  }
  if (ship.role === ESCORT_PRIMARY_ROLE) {
    const mother = world.store.get(ship.ownerId);
    // The store hands out live entities only, so a destroyed mother is none.
    const bounty = mother?.kind === "ship" ? mother.bounty : ship.bounty;
    return { role: bounty > 0 ? "pirate" : "hunter", origin: homeOrigin(ship) };
  }
  return { role: ship.role, origin: DRAWN_ORIGIN };
}

/**
 * Where the capsule leaves `ship`: its hull's eject point, box and mass, as
 * an NPC's cargo dump reads them (`./npc-dump.ts`; `dumpItem:`,
 * `ShipEntity.m:10928-10935`). A ship with no hull record in the step's
 * content, which the app's catalogue never leaves out, launches from behind
 * its collision sphere, and one with no usable mass is not pushed back.
 */
function ejectSourceOf(
  ship: Entity,
  capsule: CapsuleModel,
  npc: NpcStepFacts | undefined,
): Pick<EjectSource, "position" | "box" | "mass"> {
  const hull =
    npc?.debris === undefined ? undefined : hullOf(npc.debris, ship.specKey);
  const r = ship.radius;
  const box =
    hull === undefined
      ? { min: vec(-r, -r, -r), max: vec(r, r, r) }
      : wegoliteShipBox(hull.boundingBox);
  return {
    position:
      statsFor(npc?.flight, ship.specKey).aftEjectPosition ??
      vec(0, 0, box.max.z + capsule.radius),
    box,
    mass: hullMassOf(hull) ?? massFor(npc, ship.specKey),
  };
}

/**
 * The release of `ship`'s escorts that wait in the station's launch queue
 * (`abandonShip`'s loop, `ShipEntity.m:11609-11624`): Oolite put each in her
 * escort group with her as owner when it was queued (`setUpOneEscort:`,
 * `:1748-1752`), so the loop takes them out too. A queued traffic entry names
 * the founder of its group once she has launched (`StationTrafficLaunch.group`);
 * when `ship` founded a group of her own escorts (a record of her id without
 * `addedAsGroup`: a freighter, courier or smuggler, every other ship of whose
 * group is her escort), each entry that names her takes the nil group, which
 * launches its escort with no group and no owner and founds none
 * (`releaseTraffic`, `./station-launch.ts`), whatever becomes of the hulk
 * before then. A pack's founder (`addedAsGroup`) and an escort that founded the
 * group after its mother's death release nobody: their queued ships are no
 * escorts of theirs.
 */
function releaseQueuedEscorts(world: World, ship: Entity): void {
  const { pending } = world.station;
  if (pending === undefined || ship.role === ESCORT_PRIMARY_ROLE) return;
  const record = world.groups.find(({ id }) => id === ship.id);
  if (record === undefined || record.addedAsGroup === true) return;
  world.station.pending = pending.map((entry) =>
    entry.kind === "traffic" && entry.group === ship.id
      ? { ...entry, group: NO_ENTITY }
      : entry,
  );
}

/**
 * `ship` abandons at `tick`: the crew leaves in a capsule and the ship is a
 * hulk (see the module comment for the order and the Oolite lines). `stream`
 * is the open stream `shouldAbandon` returned, `context` the tick's immediate
 * delivery, `kinds` the system's ship kinds.
 *
 * Returns the capsule, or undefined when the launch was refused, which leaves
 * the ship as it was (its events of the tick already delivered inline by the
 * caller).
 */
export function abandonShip(
  world: World,
  ship: Entity,
  tick: number,
  facts: EjectionFacts,
  capsule: CapsuleModel,
  context: ImmediateDelivery,
  stream: RngState,
  kinds: readonly AiShipKind[] | undefined,
): Entity | undefined {
  const rule = crewRuleOf(world, ship, kinds);
  const crew = makeCrew(
    {
      worldSeed: world.worldSeed,
      shipId: ship.id,
      tick,
      role: rule.role,
      bounty: ship.bounty,
      origin: rule.origin,
    },
    facts.crew,
  );
  // Before the launch: the capsule's owner is the ship too.
  const escorts = escortIdsOf(world, ship.id);
  const escortGroup = ship.groupId;
  const launched = launchCapsule(
    world,
    { kind: "npc", entity: ship },
    ejectSourceOf(ship, capsule, context.npc),
    crew,
    capsule,
    tick,
    stream,
    createShuttleAi(tick + 1),
    ship.id,
  );
  if (launched === undefined) return undefined;
  // Oolite sets no `_destination` for a launched capsule, so it is the
  // witchpoint (`ShipEntity.h:192`; `launchPodWithCrew:`, `ShipEntity.m:2047-2072`),
  // and the shuttle AI flies to it for the second between its choice of a body
  // and its next think. A capsule relaunched from a hold keeps its launch point
  // (FIDELITY E-455).
  launched.nav.destination = vec(0, 0, 0);

  ship.crew = null;
  ship.hulk = true;
  ship.escapePodsLaunched = 1;
  if (ship.ai !== null) {
    deliverAiEventNow(context, {
      to: ship.id,
      name: "shipLaunchedEscapePod",
      a: launched.id,
    });
  }

  ship.ai = null;
  ship.nav.behaviour = "IDLE";
  ship.steer.frustration = 0;
  ship.scanClass = "CLASS_CARGO";
  ship.nav.desiredSpeed = 0;
  ship.nav.targetId = NO_ENTITY;

  addGroupMember(world, NO_ENTITY, ship.id);
  ship.ownerId = NO_ENTITY;
  for (const id of escorts) {
    const escort = world.store.get(id);
    if (escort === undefined) continue;
    if (escort.groupId === escortGroup) addGroupMember(world, NO_ENTITY, id);
    if (escort.ownerId === ship.id) escort.ownerId = NO_ENTITY;
  }
  releaseQueuedEscorts(world, ship);
  return launched;
}

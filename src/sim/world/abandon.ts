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
 * the caller delivers the ship's events of the tick inline only when the
 * launch will be admitted.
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
 * 7. The ship leaves its group and its owner (`:11605-11608`).
 * 8. Every escort listed in step 2 leaves the group when it is still in the
 *    ship's noted group, and loses the ship as owner when it still has it
 *    (`:11609-11624`, Oolite's `setOwner:escort`, a ship owning itself, which
 *    is Wegolite's no owner).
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
import type { HitReaction } from "../combat/ledger.js";
import { wegoliteShipBox } from "../dock/corridor.js";
import { vec } from "../math.js";
import { massFor, statsFor } from "../npc/stats.js";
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
import { npcHasEscapePod } from "./pod-fit.js";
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

/**
 * The role `ship`'s crew is cast in and its origin (`castInRole`,
 * `OOCharacter.m:218-283`): the ship's own role and a drawn origin system,
 * the crew of a ship added by the populator (`Universe.m:1991-1995`).
 *
 * `kinds` are the system's ship kinds, which are not reachable from `world`.
 */
export function crewRuleOf(
  world: World,
  ship: Entity,
  kinds: readonly AiShipKind[] | undefined,
): CrewRule {
  // Read by the rules of a launched, patrolling or escorting ship.
  void world;
  void kinds;
  return { role: ship.role, origin: { kind: "drawn" } };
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
 * `ship` abandons at `tick`: the crew leaves in a capsule and the ship is a
 * hulk (see the module comment for the order and the Oolite lines). `stream`
 * is the open stream `shouldAbandon` returned, `context` the tick's immediate
 * delivery, `kinds` the system's ship kinds.
 *
 * Returns the capsule, or undefined when the launch was refused, which leaves
 * the ship as it was.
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
  return launched;
}

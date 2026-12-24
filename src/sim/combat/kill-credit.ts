// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The settlement of a kill (D1, D11, LAW-04, LAW-08): Oolite's
 * `collectBountyFor:`, which `noteTargetDestroyed:` calls on the killer
 * (`ShipEntity.m:8806-8808`) for the player (`PlayerEntity.m:6042-6094`) and
 * for an NPC (`ShipEntity.m:8338-8344`).
 *
 * It is the one consumer of the kill credit in the sim. The credit is the
 * damage ledger's (`./ledger.ts`): the source of the record that emptied the
 * victim, whatever the entity ids. `tests/guards/kill-credit-consumers.test.ts`
 * keeps every other file from reading it.
 */

import type { SimEvent } from "../events.js";
import { DEBRIS_BOUNTY, killReward } from "../law/bounty.js";
import type { KillVictim } from "../law/bounty.js";
import {
  markOffender,
  mayBeMarkedAsOffender,
  OFFENCE_KILLED_POLICE,
} from "../law/legal-status.js";
import { PLAYER_ID } from "../world/ids.js";
import type { EntityId } from "../world/ids.js";
import { MAX_KILL_TALLY } from "../world/limits.js";
import { staticTargetById } from "../world/statics.js";
import type { World } from "../world/world.js";
import type { PlayerStanding } from "./state.js";

/** A buoy as a victim: the stock buoys have no bounty (`shipdata.plist`). */
const BUOY_VICTIM: KillVictim = { scanClass: "CLASS_BUOY", bounty: 0 };

/**
 * What the settlement needs of the victim `id`, read while it is alive;
 * undefined when it is neither a buoy nor a live entity, and for a wreck, whose
 * end counts for nobody (`counts_as_kill = false` and no bounty,
 * `shipdata.plist:4245`): `killReward` would count its class as a full kill.
 */
export function killVictimOf(
  world: World,
  id: EntityId,
): KillVictim | undefined {
  if (staticTargetById(id) !== undefined) return BUOY_VICTIM;
  const entity = world.store.get(id);
  if (entity === undefined || entity.kind === "wreckage") return undefined;
  return {
    scanClass: entity.scanClass,
    bounty: entity.kind === "cargo" ? DEBRIS_BOUNTY : entity.bounty,
    ...(entity.hulk ? { hulk: true } : {}),
  };
}

/** One kill to settle. */
export interface KillSettlement {
  readonly victim: KillVictim;
  /** The ledger's credit for the kill. */
  readonly killer: EntityId;
  /** The player's standing; undefined for a player who does not survive the tick. */
  readonly standing: PlayerStanding | undefined;
}

/**
 * Settle one kill. A player who survives the tick takes the "killed police"
 * mark, the tally and one `killRewarded` (pushed to `rewards` when something
 * was paid or counted; the app adds the credits). A live NPC takes the mark
 * and nothing else. Nobody else is settled with.
 */
export function settleKill(
  world: World,
  { victim, killer, standing }: KillSettlement,
  rewards: SimEvent[],
): void {
  const killedPolice = victim.scanClass === "CLASS_POLICE";
  if (killer !== PLAYER_ID) {
    const ship = world.store.get(killer);
    if (killedPolice && ship && mayBeMarkedAsOffender(ship.scanClass)) {
      ship.bounty = markOffender(ship.bounty, OFFENCE_KILLED_POLICE);
    }
    return;
  }
  if (standing === undefined) return;
  if (killedPolice) {
    standing.legalStatus = markOffender(
      standing.legalStatus,
      OFFENCE_KILLED_POLICE,
    );
  }
  const { decicredits, counted } = killReward(victim);
  if (counted) standing.kills = Math.min(standing.kills + 1, MAX_KILL_TALLY);
  if (decicredits > 0 || counted) {
    rewards.push({
      kind: "killRewarded",
      decicredits,
      counted,
      kills: standing.kills,
    });
  }
}

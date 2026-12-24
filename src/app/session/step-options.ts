// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The per-step `StepOptions` builder (Phase 8, D-12 step 8, D-14).
 *
 * The session derives the same read-only facts for every fixed step: the owned
 * equipment, the fuel, the origin system, the committed target, the origin
 * station's and the buoys' witchspace masses and the dock geometry. This module is the one place
 * that assembles them, so the live session and a Node tick replay (plans 08-14
 * and 08-16) cannot drift apart.
 *
 * Phase 19 adds the player's internal-damage facts (`internalDamageFactsFor`),
 * which the session derives from the live profile and the loaded catalogues.
 * The Node tick replay (`tests/helpers/tick-script.ts`) builds none: the roll
 * only emits events that the session's damage flow commits to the profile, and
 * the replay neither routes them nor hashes the profile, so its world hash
 * cannot move.
 *
 * It must stay importable by the Playwright Node runner: pure, no DOM, no Three,
 * no `import.meta.glob`, and nothing beyond `src/sim` and one type import from
 * `src/content/types.ts`.
 */

import type { Commodity, Equipment, System } from "../../content/types.js";
import type { NpcWeapons } from "../../sim/combat/aim.js";
import type { HullTable } from "../../sim/combat/hit.js";
import type { InternalDamageFacts } from "../../sim/combat/internal-damage.js";
import type { LaserMounts } from "../../sim/combat/mounts.js";
import type { ScoopFitting } from "../../sim/combat/scoop.js";
import type { DockGeometry } from "../../sim/dock/geometry.js";
import { capacityPodsFor } from "../../sim/economy/cargo.js";
import { firstGenerationMarket } from "../../sim/economy/market.js";
import type { StepOptions } from "../../sim/flight/step.js";
import { NAV_BUOY_MASS } from "../../sim/hyperspace/countdown.js";
import type {
  AiRoleCategory,
  AiShipKind,
  AiSystemFacts,
  NpcFlightStats,
  RepopulationFacts,
  StationLaunchFacts,
} from "../../sim/npc/stats.js";
import {
  FUEL_CAPACITY,
  providesCargoScoop,
} from "../../sim/player/outfitting.js";
import type { EscapePodStatus } from "../../sim/player/outfitting.js";
import type { PlayerProfile } from "../../sim/player/profile.js";
import type { CrewContent } from "../../sim/world/crew-character.js";
import type { DebrisContent, PodMarketEntry } from "../../sim/world/debris.js";
import { buildNeighbourhood } from "../../sim/world/neighbourhood.js";
import type { PopulationRecord } from "../../sim/world/population/groups.js";
import {
  repopulatorRates,
  systemFactsFrom,
} from "../../sim/world/population/plan.js";
import type { LaneBodies } from "../../sim/world/population/plan.js";
import type { AutoAiTable } from "../../sim/world/population/spawn.js";
import type { ShipMass } from "../../sim/world/ship-field.js";
import type { WarheadTable } from "../../sim/world/warheads.js";

/**
 * The static content the priority AI's system facts are derived from (Phase
 * 23, plan 23-24): present only with the AI flag on (D-19), and absent means
 * the step carries no `aiSystem`, as before plan 23-24.
 */
export interface AiStepContent {
  /**
   * The session's galaxy list: the arrival's galaxy gives the chart and the
   * neighbourhood (records of another galaxy are ignored).
   */
  readonly galaxy: readonly System[];
  /** The commodity catalogue: the goods and the first-generation market. */
  readonly commodities: readonly Commodity[];
  /** The compiled role categories. */
  readonly roleCategories: readonly AiRoleCategory[];
  /** The kind facts of the compiled NPC records (`aiShipKindsFrom`). */
  readonly shipKinds: readonly AiShipKind[];
  /**
   * The populator records the main station launches from (plan 25-14): those
   * with the role `police` or `interceptor` (`stationLaunchRecordsFrom`).
   * Absent means the step carries no `stationLaunch`, and the station
   * launches nothing.
   */
  readonly launchRecords?: readonly PopulationRecord[];
  /**
   * The crew tables of the current galaxy for the NPC abandonment (Phase 32,
   * AI-10; `crewContentOf`): the tables an escape capsule's crew is made from.
   * Absent means the step carries no `combat.ejection`, and no NPC abandons
   * its ship.
   */
  readonly crew?: CrewContent;
}

/**
 * What the repopulator builds its facts from beside the AI content (Phase 26,
 * WORLD-19): the traffic content's populator records, in catalogue order, its
 * role-to-AI table, and the live system's layout, whose planet and sun give
 * the lane lengths. Present only with traffic on.
 */
export interface RepopulationStepContent {
  readonly records: readonly PopulationRecord[];
  readonly autoAi: AutoAiTable;
  readonly lanes: LaneBodies;
}

/** The facts one fixed step needs; every field is read live by the caller. */
export interface StepOptionsInput {
  readonly fuel: number;
  /** The live origin system. */
  readonly system: System;
  /** The committed target record, when one is committed. */
  readonly target: System | undefined;
  /**
   * The witchspace blockage mass of the live system's main station, the live
   * layout's `stationMass` (Phase 22.1, WORLD-20). Required, so a caller that
   * leaves it out fails to compile instead of silently disabling the blockage
   * (T-22.1-11). It is the origin system's: the blockage is evaluated where the
   * countdown completes, in the system being left.
   */
  readonly stationMass: number;
  /** One read-only set per step, derived from the profile (T-04-19). */
  readonly equipment: ReadonlySet<string>;
  /** The validated dock geometry; absent before the boot install. */
  readonly dock: DockGeometry | undefined;
  /**
   * The compiled NPC ship masses keyed by spec key, for ship jump blockage
   * (WORLD-10). Absent when the session has none; the session and the Node
   * replay hand the same list to the step.
   */
  readonly shipMasses?: readonly ShipMass[];
  /**
   * The laser fitted on each facing, read from the validated profile (T-13-24);
   * a mount never travels in a command.
   */
  readonly laserMounts: LaserMounts;
  /**
   * The loaded hull table (CBT-07, D-01). Absent until the lazy hull chunk has
   * loaded, and always absent with traffic off: a shot is then drawn but hits
   * nothing.
   */
  readonly hulls?: HullTable;
  /** The NPC weapons per facing keyed by spec key; absent with traffic off. */
  readonly npcWeapons?: ReadonlyMap<string, NpcWeapons>;
  /**
   * The compiled NPC flight table (AI-01, plan 14-18), from `flightTableFrom`;
   * absent with traffic off. The session and the Node replay hand the same list
   * to the step.
   */
  readonly npcFlight?: readonly NpcFlightStats[];
  /**
   * The compiled warhead facts of each missile type (Phase 35, AI-06, CBT-22),
   * from `warheadTableFrom`; absent with traffic off, and absent means no
   * missile is launched.
   */
  readonly warheads?: WarheadTable;
  /**
   * The compiled debris content (WORLD-17, plan 16-06), from
   * `debrisContentFrom`. Absent with traffic off, and absent means a kill
   * releases no debris. The session and the Node replay hand the same content
   * to the step.
   */
  readonly debris?: DebrisContent;
  /**
   * The player's internal-damage facts (CBT-08, D-01, D-03), from
   * `internalDamageFactsFor`. Absent until both the equipment catalogue and the
   * commodities are loaded, and absent means no roll: a probability is never
   * guessed.
   */
  readonly internalDamage?: InternalDamageFacts;
  /**
   * The player's cargo scoop and hold capacity (CBT-11, Phase 24), from
   * `scoopFittingFor`. Absent means the player scoops nothing, neither pods nor
   * fuel: the sun skim's fact (DEATH-05) is built from it and from `fuel`.
   */
  readonly scoop?: ScoopFitting;
  /**
   * The player's heat insulation (CBT-13, Phase 30), from `heatInsulationFor`:
   * 1 bare, 2 with a working External Heat Shielding. Absent means the
   * insulation of a ship with no equipment.
   */
  readonly heatInsulation?: number;
  /**
   * The state of the player's escape pod (Phase 31, DEATH-09), from
   * `escapePodStatusFor`. Absent means none: an eject is refused for want of
   * a pod.
   */
  readonly escapePod?: EscapePodStatus;
  /**
   * The priority AI's static content (plan 23-24); absent with the AI flag
   * off, and absent means no `aiSystem`.
   */
  readonly ai?: AiStepContent;
  /**
   * The repopulator's content (Phase 26); present only with traffic on, and
   * absent means no repopulation.
   */
  readonly population?: RepopulationStepContent;
  /**
   * Whether the session asks for repopulation (Phase 26, WORLD-19); false when
   * absent. The step carries the repopulation facts only when this is true and
   * both the traffic content (`population`) and the AI content (`ai`) are
   * given (T-26-29). The sim driver passes the session's `repop` flag.
   */
  readonly repop?: boolean;
}

/**
 * The read-only facts of the player's internal-damage roll (CBT-08, D-01, D-03)
 * derived from the live profile and the loaded catalogues.
 *
 * `items` follow `profile.equipment` order (Oolite's insertion order), each with
 * its compiled `damageProbability` (0 for a key the catalogue lacks). A key with
 * probability 0 stays listed, as the pick walks every installed item in
 * Oolite (`PlayerEntity.m:6130-6137`), but it adds nothing there and the roll
 * counts it toward neither the damageable slots nor the odds (`:6119-6126`,
 * `canBeDamaged`), so it never changes the roll.
 * `capacityPods` is Oolite's `maxAvailableCargoSpace` (`ShipEntity.m:7198-7201`),
 * the hold's capacity and not its free space, and the roll's n_considered term
 * (`PlayerEntity.m:6099-6101`). The pods are not facts: they are the combat
 * state's stored hold (Phase 24, D-01), which the roll edits in place.
 * Pure; never mutates the profile or the catalogue.
 */
export function internalDamageFactsFor(
  profile: Pick<PlayerProfile, "equipment" | "passengerBerths">,
  catalogue: readonly Pick<Equipment, "key" | "damageProbability">[],
): InternalDamageFacts {
  const probabilities = new Map<string, number>();
  for (const record of catalogue) {
    probabilities.set(record.key, record.damageProbability);
  }
  return {
    items: profile.equipment.map((key) => ({
      key,
      damageProbability: probabilities.get(key) ?? 0,
    })),
    capacityPods: capacityPodsFor(profile.equipment, profile.passengerBerths),
  };
}

/**
 * The player's cargo scoop (CBT-11, Phase 24 D-01) as the sim reads it: whether
 * it is fitted and undamaged (`providesCargoScoop`) and Oolite's
 * `maxAvailableCargoSpace` in pods. The held pods are not facts: they are the
 * combat state's stored hold. Pure.
 */
export function scoopFittingFor(
  profile: Pick<
    PlayerProfile,
    "equipment" | "damagedEquipment" | "passengerBerths"
  >,
): ScoopFitting {
  return {
    working: providesCargoScoop(profile.equipment, profile.damagedEquipment),
    capacityPods: capacityPodsFor(profile.equipment, profile.passengerBerths),
  };
}

/**
 * The debris content per system, derived once per content object and system
 * (plan 21-15): a pod's draw is a pure function of the content, so the same
 * object comes back for the same inputs and no step rebuilds the market. The
 * inner key is the system id and its economy, the two inputs
 * `firstGenerationMarket` reads (review APP-IN-02): in shipped content the id
 * determines the economy, but the cache is module-wide, so a caller that reuses
 * one content object with a synthetic system of the same id and another economy
 * must not get the first market.
 */
const debrisBySystem = new WeakMap<DebrisContent, Map<string, DebrisContent>>();

/**
 * The debris content with the current system's first-generation market (plan
 * 21-15, CBT-11's pod clause): the stock per commodity key of the system's
 * first-generation market (`firstGenerationMarket`, the market at
 * `marketSeedForSystem(system.id)`), a pure function of the system and its seed. It is never the player-modified live
 * market (RESEARCH A6): what the player buys or sells must not change a pod's
 * contents, and the Node replay (which has no live market) builds the same
 * options. Content without `goods`, or already carrying a `market`, passes
 * through unchanged. The result is frozen.
 */
function debrisWithMarket(
  debris: DebrisContent,
  system: Pick<System, "id" | "economy">,
): DebrisContent {
  if (debris.goods === undefined || debris.market !== undefined) return debris;
  let bySystem = debrisBySystem.get(debris);
  if (bySystem === undefined) {
    bySystem = new Map();
    debrisBySystem.set(debris, bySystem);
  }
  const key = `${system.id}:${String(system.economy)}`;
  const cached = bySystem.get(key);
  if (cached !== undefined) return cached;
  const market: readonly PodMarketEntry[] = Object.freeze(
    firstGenerationMarket(system, debris.goods).goods.map(
      (good): PodMarketEntry =>
        Object.freeze({
          key: good.key,
          quantity: good.stock,
        }),
    ),
  );
  const derived: DebrisContent = Object.freeze({ ...debris, market });
  bySystem.set(key, derived);
  return derived;
}

/**
 * The system facts per AI content object, keyed by the system's id and the
 * fields the facts read, so no step rebuilds the neighbourhood or the market
 * (the `debrisBySystem` pattern).
 */
const aiSystemBySystem = new WeakMap<
  AiStepContent,
  Map<string, AiSystemFacts>
>();

/**
 * The priority AI's facts of `system` (`AiSystemFacts`, plan 23-04; filled
 * here by plan 23-24): Oolite's `system.ID` (the system index), the galaxy,
 * government and economy; the chart, the galaxy list's records of the
 * system's galaxy, and its `buildNeighbourhood`; the commodity records as the
 * goods and the system's first-generation market quantities as the market
 * (`firstGenerationMarket`, never the player-modified live market, as the pod
 * draw of plan 21-15); and the role categories and ship kinds as given.
 * Frozen and cached per content object and system.
 */
export function aiSystemFactsFor(
  system: System,
  content: AiStepContent,
): AiSystemFacts {
  let bySystem = aiSystemBySystem.get(content);
  if (bySystem === undefined) {
    bySystem = new Map();
    aiSystemBySystem.set(content, bySystem);
  }
  const key = [
    system.id,
    system.galaxy,
    system.systemIndex,
    system.government,
    system.economy,
  ].join(":");
  const cached = bySystem.get(key);
  if (cached !== undefined) return cached;
  const chart = Object.freeze(
    content.galaxy.filter((entry) => entry.galaxy === system.galaxy),
  );
  const market: readonly PodMarketEntry[] = Object.freeze(
    firstGenerationMarket(system, content.commodities).goods.map(
      (good): PodMarketEntry =>
        Object.freeze({ key: good.key, quantity: good.stock }),
    ),
  );
  const facts: AiSystemFacts = Object.freeze({
    systemId: system.systemIndex,
    galaxy: system.galaxy,
    government: system.government,
    economy: system.economy,
    neighbourhood: buildNeighbourhood(chart, system.systemIndex),
    chart,
    goods: Object.freeze([...content.commodities]),
    market,
    roleCategories: content.roleCategories,
    shipKinds: content.shipKinds,
  });
  bySystem.set(key, facts);
  return facts;
}

/** The launch facts per records list and system (the `aiSystemBySystem` pattern). */
const launchFactsByRecords = new WeakMap<
  readonly PopulationRecord[],
  Map<string, StationLaunchFacts>
>();

/**
 * The main station's launch facts of `system` (plan 25-14): the content's
 * launch records, the system's raw tech level (`techLevelRaw`, the plist
 * `techlevel` that `setEquivalentTechLevel:` receives, `Universe.m:1600`)
 * and its index. Frozen and cached per records list and system.
 */
export function stationLaunchFactsFor(
  system: System,
  records: readonly PopulationRecord[],
): StationLaunchFacts {
  let bySystem = launchFactsByRecords.get(records);
  if (bySystem === undefined) {
    bySystem = new Map();
    launchFactsByRecords.set(records, bySystem);
  }
  const key = [system.id, system.systemIndex, system.techLevelRaw].join(":");
  const cached = bySystem.get(key);
  if (cached !== undefined) return cached;
  const facts: StationLaunchFacts = Object.freeze({
    records,
    techlevel: system.techLevelRaw,
    systemIndex: system.systemIndex,
  });
  bySystem.set(key, facts);
  return facts;
}

/** The repopulation facts per content objects and system (the `launchFactsByRecords` pattern). */
const repopulationFactsByContent = new WeakMap<
  RepopulationStepContent,
  WeakMap<AiStepContent, Map<string, RepopulationFacts>>
>();

/**
 * The repopulator's facts of `system` (Phase 26, WORLD-19): its system facts
 * (`systemFactsFrom`, with the neighbourhood of the AI facts, so the
 * arrival's galaxy only, and the lane lengths of the live layout), their
 * repopulator rates (`repopulatorRates`, plan 26-05), and the traffic
 * content's populator records and role-to-AI table. Frozen and cached per
 * content objects and system.
 */
export function repopulationFactsFor(
  system: System,
  ai: AiStepContent,
  population: RepopulationStepContent,
): RepopulationFacts {
  let byAi = repopulationFactsByContent.get(population);
  if (byAi === undefined) {
    byAi = new WeakMap();
    repopulationFactsByContent.set(population, byAi);
  }
  let bySystem = byAi.get(ai);
  if (bySystem === undefined) {
    bySystem = new Map();
    byAi.set(ai, bySystem);
  }
  const key = [
    system.id,
    system.galaxy,
    system.systemIndex,
    system.government,
    system.economy,
    system.techLevelRaw,
  ].join(":");
  const cached = bySystem.get(key);
  if (cached !== undefined) return cached;
  const facts = systemFactsFrom(
    system,
    aiSystemFactsFor(system, ai).neighbourhood,
    population.lanes,
  );
  const derived: RepopulationFacts = Object.freeze({
    rates: repopulatorRates(facts),
    system: facts,
    records: population.records,
    autoAi: population.autoAi,
  });
  bySystem.set(key, derived);
  return derived;
}

/**
 * Build one step's options. `hyperspace.stationMass` is always the input's
 * `stationMass` and `hyperspace.buoyMass` is always `NAV_BUOY_MASS`.
 * Optional keys are omitted rather than set to
 * `undefined` (`exactOptionalPropertyTypes`): `target` only when a target is
 * committed, `shipMasses` only when the caller has them, `dock` only when the
 * geometry exists, `npcFlight` and `warheads` only when the caller has them, and
 * `combat.hulls`, `combat.npcWeapons`, `combat.debris`,
 * `combat.internalDamage`, `combat.scoop` and `combat.heatInsulation` only when the caller has them, and
 * `escapePod` likewise. `combat.skim`
 * is present exactly when `combat.scoop` is, with or without a target. `combat.debris`
 * carries the current system's first-generation market when the content has
 * `goods` (plan 21-15). `combat` itself is always present: it carries the mounts.
 * `aiSystem` is present only with the AI content (`aiSystemFactsFor`, plan
 * 23-24, D-19), and `stationLaunch` only with the AI content and its launch
 * records (`stationLaunchFactsFor`, plan 25-14). `combat.ejection` is present
 * only with the AI content and its crew tables (`AiStepContent.crew`, Phase
 * 32, AI-10): without it no NPC abandons its ship. `repopulation` is present
 * only when `repop` is true and both the traffic and the AI content are given
 * (`repopulationFactsFor`, Phase 26; research open question 4).
 */
export function buildStepOptions(input: StepOptionsInput): StepOptions {
  const {
    fuel,
    system,
    target,
    stationMass,
    equipment,
    dock,
    shipMasses,
    laserMounts,
    hulls,
    npcWeapons,
    npcFlight,
    warheads,
    debris,
    internalDamage,
    scoop,
    heatInsulation,
    escapePod,
    ai,
    population,
    repop,
  } = input;
  const hyperspace = {
    fuel,
    origin: {
      id: system.id,
      x: system.chartX,
      y: system.chartY,
    },
    ...(target === undefined
      ? {}
      : {
          target: {
            id: target.id,
            x: target.chartX,
            y: target.chartY,
          },
        }),
    stationMass,
    // Every system has both buoys, so the buoy mass is always supplied (D-09).
    buoyMass: NAV_BUOY_MASS,
    ...(shipMasses === undefined ? {} : { shipMasses }),
  };
  const combat = {
    mounts: laserMounts,
    // The collision stage is opt-in (CBT-18): the app turns it on; the frozen
    // acceptance harness never does.
    collisions: true,
    ...(hulls === undefined ? {} : { hulls }),
    ...(npcWeapons === undefined ? {} : { npcWeapons }),
    ...(debris === undefined
      ? {}
      : { debris: debrisWithMarket(debris, system) }),
    ...(internalDamage === undefined ? {} : { internalDamage }),
    ...(scoop === undefined
      ? {}
      : {
          scoop,
          skim: { working: scoop.working, fuel, capacity: FUEL_CAPACITY },
        }),
    ...(heatInsulation === undefined ? {} : { heatInsulation }),
    // The one switch of the NPC abandonment (Phase 32, AI-10): only with the
    // AI content's crew tables.
    ...(ai?.crew === undefined ? {} : { ejection: { crew: ai.crew } }),
  };
  const base = {
    equipment,
    hyperspace,
    combat,
    // The system's government (plan 25-16): the docking computer's fine roll.
    government: system.government,
    ...(escapePod === undefined ? {} : { escapePod }),
    ...(npcFlight === undefined ? {} : { npcFlight }),
    ...(warheads === undefined ? {} : { warheads }),
    ...(ai === undefined ? {} : { aiSystem: aiSystemFactsFor(system, ai) }),
    ...(ai?.launchRecords === undefined
      ? {}
      : { stationLaunch: stationLaunchFactsFor(system, ai.launchRecords) }),
    ...(repop !== true || ai === undefined || population === undefined
      ? {}
      : { repopulation: repopulationFactsFor(system, ai, population) }),
  };
  return dock === undefined ? base : { dock, ...base };
}

// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The hand-ported priority AI (AI-02, FOUND-20): the composition root
 * (Phase 23 plan 23-08, round-3 R3-M2).
 *
 * The engine (`./priority/engine.ts`) receives its tables through
 * `makePriorityAi(tables)` and imports no table module, so no import cycle
 * runs through it. This file alone imports the table modules, builds
 * `PRIORITY_TABLES` and the module `registry.ts` registers; no file under
 * `src/sim/ai/priority/` imports this one (lint refuses `../priority.js` one
 * level down, and `tests/guards/ai-zone.test.ts` refuses an import from
 * `./priority/` in any other file directly in `src/sim/ai/`). A module's top
 * level reads an imported value only from a module that does not import it
 * back.
 *
 * At this plan the tables hold no tree and no start, and the handler sets are
 * plan 23-05's table, which holds no set: plans 23-11, 23-22, 23-23 and 23-33
 * hand theirs in here.
 *
 * `createPriorityAi` is the only builder of a priority AI record; its state
 * shape and packing live in `./priority/state.ts` (D-24), re-exported here.
 */

import type { AiComponent } from "./types.js";
import { makePriorityAi } from "./priority/engine.js";
import type { PriorityHandlerSets, PriorityTables } from "./priority/engine.js";
import { writeEntry } from "./priority/state.js";

export {
  priorityOnEvent,
  type PriorityHandler,
  type PriorityHandlerSet,
  type PriorityHandlerSets,
} from "./priority/engine.js";
export {
  PRIORITY_PARAM_KEYS,
  PRIORITY_PARAM_SOURCES,
  type PriorityParamKey,
  type PriorityParamShape,
} from "./priority/state.js";

/**
 * The handler sets of the priority AI, keyed by the `hs` id (plan 23-05).
 * Empty until plan 23-11 ports `applyHandlers` and the `responseComponent_*`
 * handlers and replaces it with its `HANDLER_SETS`.
 */
export const PRIORITY_HANDLER_SETS: PriorityHandlerSets = Object.freeze({});

/** The tables the priority module is built over. */
export const PRIORITY_TABLES: PriorityTables = Object.freeze({
  trees: Object.freeze({}),
  treeStarts: Object.freeze({}),
  handlerSets: PRIORITY_HANDLER_SETS,
});

/** The registered priority module. */
export const priorityAi = makePriorityAi(PRIORITY_TABLES);

/**
 * A priority AI record for the tree `tree`, its initialisation think due at
 * `dueTick` (the spawn tick, or a launch end; Oolite's `aiStarted`,
 * `ShipEntity.m:2347-2351`, `:2355-2363`), with the escort capacity
 * `maxEscorts` (Oolite's `_maxEscortCount`, packed in `gp` when it is not 0).
 */
export function createPriorityAi(
  tree: string,
  dueTick: number,
  maxEscorts = 0,
): AiComponent {
  const ai: AiComponent = {
    aiKey: "priority",
    params: { tree },
    wakeTick: 0,
    nextThinkTick: dueTick,
  };
  if (maxEscorts !== 0) writeEntry(ai, "maxEscorts", maxEscorts);
  return ai;
}

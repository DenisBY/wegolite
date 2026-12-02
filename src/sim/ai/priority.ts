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
 * The tables hold the trader and escort trees and their starts (plans 23-23
 * and 23-33, `TREES` and `TREE_STARTS`), plan 23-11's
 * `HANDLER_SETS` with plan 23-22's kill entry spread in, and plan 23-22's
 * `RESPONSES`.
 *
 * `createPriorityAi` is the only builder of a priority AI record; its state
 * shape and packing live in `./priority/state.ts` (D-24), re-exported here.
 */

import type { AiComponent } from "./types.js";
import { makePriorityAi } from "./priority/engine.js";
import type { PriorityHandlerSets, PriorityTables } from "./priority/engine.js";
import { HANDLER_SETS, STANDARD_SET_IDS } from "./priority/handlers.js";
import type { HandlerSet } from "./priority/handlers.js";
import { RESPONSES, STANDARD_KILL_ENTRY } from "./priority/responses.js";
import { writeEntry } from "./priority/state.js";
import { TREE_STARTS, TREES } from "./priority/trees.js";

export {
  priorityOnEvent,
  type PriorityHandlerSets,
} from "./priority/engine.js";
export {
  PRIORITY_PARAM_KEYS,
  PRIORITY_PARAM_SOURCES,
  type PriorityParamKey,
  type PriorityParamShape,
} from "./priority/state.js";

/**
 * The handler sets the module is built over: plan 23-11's `HANDLER_SETS`,
 * with plan 23-22's kill entry of `responsesAddStandard`
 * (`STANDARD_KILL_ENTRY`, `oolite-priorityai.js:4905`) spread into every set
 * of `STANDARD_SET_IDS`, the sets composed from `responsesAddStandard`
 * (`:4888-4924`; round-4 R4-M2), each result frozen. The entry is spread, not
 * spelled, so the event name stays in `./priority/responses.ts` alone (D-17,
 * round-2 R2-H1); the spread happens here, not in the leaf
 * `./priority/handlers.ts`, so no top-level read crosses an import cycle
 * (round-3 R3-M2).
 */
function composeHandlerSets(): PriorityHandlerSets {
  const sets: Record<string, HandlerSet> = { ...HANDLER_SETS };
  for (const id of STANDARD_SET_IDS) {
    sets[id] = Object.freeze({ ...HANDLER_SETS[id], ...STANDARD_KILL_ENTRY });
  }
  return Object.freeze(sets);
}

/**
 * The tables the priority module is built over: the trader and escort trees
 * and their starts by tree id (`TREES`, `TREE_STARTS`, plans 23-23 and 23-33,
 * `./priority/trees.ts`), the composed handler sets (`composeHandlerSets`)
 * and the responses `RESPONSES` (plan 23-22, `./priority/responses.ts`).
 */
export const PRIORITY_TABLES: PriorityTables = Object.freeze({
  trees: TREES,
  treeStarts: TREE_STARTS,
  handlerSets: composeHandlerSets(),
  responses: RESPONSES,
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

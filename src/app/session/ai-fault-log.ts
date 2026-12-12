// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The AI-fault console line (quick 261212-dnv, v2.4 milestone audit W-2).
 *
 * `stepWorld` emits `aiFaulted` when an NPC's AI module throws in `think` or
 * `onEvent` (the module is replaced by nullAI) or when a priority module moves
 * its ship into an unrouted behaviour (`idleFallback`). Without a subscriber a
 * fault outside the acceptance seeds showed only as a ship gone idle. This
 * subscriber, which the router installs by default, prints one browser console
 * warning that starts with `Wegolite:` and names the entity id, its role and
 * ship spec key (or its static kind, or "not in the live world"), the fault
 * site and the world epoch. The browser console guard of the e2e specs never
 * allowlists a `Wegolite` warning, so a fault in a guarded spec fails it.
 *
 * It never throws: every read of the world is optional, so a diagnostic cannot
 * abort the dispatch of the frame's events. The event carries no exception
 * text, and the line adds none.
 *
 * Id holder (per-world id scope, PROJECT.md "Entity id uniqueness is per
 * world"): the event's id is read during its dispatch and compared only with
 * the world live at that dispatch.
 */

import type { SimEvent } from "../../sim/events.js";
import type { World } from "../../sim/world/world.js";
import type { SessionState } from "./context.js";

/** What the AI-fault log calls outside the session context. */
export interface AiFaultLogDeps {
  /** Prints one line; defaults to `console.warn`. */
  readonly warn?: (line: string) => void;
}

/**
 * A subscriber: declared here rather than imported from `event-router.ts`,
 * which imports this module, so the two do not form an import cycle.
 */
type AiFaultSubscriber = (event: SimEvent) => void;

/** Build the `aiFaultLog` subscriber; it ignores every kind but `aiFaulted`. */
export function createAiFaultLog(
  ctx: SessionState,
  deps: AiFaultLogDeps = {},
): AiFaultSubscriber {
  const warn =
    deps.warn ??
    ((line: string): void => {
      console.warn(line);
    });
  return (event) => {
    if (event.kind !== "aiFaulted") return;
    const lifecycle = ctx.core.worldLifecycle;
    const world = lifecycle?.world;
    const epoch = lifecycle?.epoch ?? 0;
    const id: number = event.id;
    warn(
      `Wegolite: NPC AI fault "${event.site}" on entity ${String(id)} (${subjectOf(world, id)}) in world epoch ${String(epoch)}`,
    );
  };
}

/** The live world's view of the faulted id, as the line names it. */
function subjectOf(world: World | undefined, id: number): string {
  const entity = world?.store.live.find((candidate) => candidate.id === id);
  if (entity !== undefined) {
    const role = entity.role === "" ? "none" : entity.role;
    return `role ${role}, ship ${entity.specKey}`;
  }
  const body = world?.statics.find((candidate) => candidate.id === id);
  if (body !== undefined) return body.kind;
  return "not in the live world";
}

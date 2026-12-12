// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The AI-fault console line (quick 261212-dnv, v2.4 milestone audit W-2).
 *
 * `stepWorld` emits `aiFaulted` when an NPC's AI module throws in `think` or
 * `onEvent` (the module is replaced by nullAI), when a priority module moves
 * its ship into an unrouted behaviour (`idleFallback`), or when a started
 * priority module's think selects no behaviour (`noBehaviour`, Phase 26.1; the
 * module keeps running in both of the last two). Without a subscriber a
 * fault outside the acceptance seeds showed only as a ship gone idle. This
 * subscriber, which the router installs by default, prints one browser console
 * warning that starts with `Wegolite:` and names the entity id, its role and
 * ship spec key (or its static kind, or "not in the live world"), the fault
 * site and the world epoch. The browser console guard of the e2e specs never
 * allowlists a `Wegolite` warning, so a fault in a guarded spec fails it.
 * Each printed warning adds one to `ctx.runtime.aiFaults`, which the probe
 * publishes as `probe.sim.aiFaults`.
 *
 * It never throws: every read of the world is optional, so a diagnostic cannot
 * abort the dispatch of the frame's events. The event carries no exception
 * text, and the line adds none.
 *
 * No flooding: a faulted entity is reported once per world, whatever the site,
 * because `idleFallback` can repeat on every think. A new world (a launch, an
 * arrival, an in-flight Continue or Load, a same-epoch resume included) may
 * report a reused id again.
 *
 * Id holder (per-world id scope, PROJECT.md "Entity id uniqueness is per
 * world" and the AI-fault Key Decisions row of quick 261212-dnv): the reported
 * ids are held per `World` object in a `WeakMap`, so every new world starts
 * with an empty set and an old world's set is collected with its world;
 * nothing here holds a world alive. The holder is keyed by the world, never by
 * the epoch, because `resume` builds a new world without a bump. An id is
 * compared only with events of the world live at the dispatch and is never
 * read against another world's store. With no live world the line is printed
 * and nothing is held. The console line names the id together with its world
 * epoch, so a reader cannot take it for the same number in another world.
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
  const reported = new WeakMap<World, Set<number>>();
  return (event) => {
    if (event.kind !== "aiFaulted") return;
    const lifecycle = ctx.core.worldLifecycle;
    const world = lifecycle?.world;
    const epoch = lifecycle?.epoch ?? 0;
    const id: number = event.id;
    if (world !== undefined) {
      let ids = reported.get(world);
      if (ids === undefined) {
        ids = new Set<number>();
        reported.set(world, ids);
      }
      if (ids.has(id)) return;
      ids.add(id);
    }
    // Only a printed warning counts, so the probe and the console agree.
    ctx.runtime.aiFaults += 1;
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

// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Tripwire: the pirate salvage predicates stay cut until cargo collection
 * lands (Phase 23.1 plan 23.1-09; todo
 * `2026-12-04-pirate-salvage-collection.md`, Phase 24; FIDELITY E-342).
 *
 * `conditionScannerContainsSalvageForGroup` and `...ForMe`
 * (`oolite-priorityai.js:2339-2376`, pin 7437f22) are ported literally, with
 * their `__ltcache` and `__cache` writes and the scan's offset draw
 * (`:705`), except one term: `s.commodity != null` reads the named constant
 * `SALVAGE_POD_COMMODITY`, null while no ship can collect a pod. A pod does
 * exist and is scannable today (a death releases pods with contents,
 * `debris.ts`, and the pirates' scanner configuration does not skip
 * unpowered bodies), so the cut is in that term, not in the scan.
 *
 * (a) Behaviour: one pirate with cargo scoops, free hold space and a top
 * speed above a slow pod in its scan answers false to both predicates, each
 * after exactly one draw (a constant false would take none and shift the
 * stream); a ship that cannot scoop answers `...ForMe` false with no draw.
 *
 * (b) Source: the guard fails, naming the todo, on the first sign of a
 * working collect path under `src/sim`, comments stripped:
 *
 * - a `"COLLECT_TARGET"` string literal outside the `BEHAVIOUR_IDS` list of
 *   `src/sim/world/ids.ts` (performing the behaviour);
 * - a read of `Entity.podCommodity` in `src/sim/world/view*.ts` or
 *   `src/sim/ai/**` (a view member exposing a pod's commodity to the AI).
 *   `holdComposition`'s read of the drawn pods' `pod.commodity`
 *   (`view-impl.ts`) is not that field and is a named non-match;
 * - `SALVAGE_POD_COMMODITY` missing from `conditions-pirate.ts` or no longer
 *   referenced in either salvage predicate (the term no longer cut).
 *
 * It does not key on the name `behaviourCollectSalvage`: Oolite's pirate
 * trees name it as a node, and its cut stub (applying the `standard`
 * handlers, performing nothing, plan 23.1-14) passes. It keys on tokens, so it
 * is a tripwire, not a proof.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { listSrcFiles, withoutComments } from "./source-scan.js";
import {
  conditionScannerContainsSalvageForGroup,
  conditionScannerContainsSalvageForMe,
} from "../../src/sim/ai/priority/conditions-pirate.js";
import { ltcacheEntry, writeSlot } from "../../src/sim/ai/priority/state.js";
import type { AiComponent, AiContext } from "../../src/sim/ai/types.js";
import { identity, vec } from "../../src/sim/math.js";
import { npcStepFactsFor } from "../../src/sim/sim.js";
import { createShipControl } from "../../src/sim/world/control-impl.js";
import type { SpawnInit } from "../../src/sim/world/entity.js";
import type { EntityId } from "../../src/sim/world/ids.js";
import { createWorldView } from "../../src/sim/world/view-impl.js";
import type { WorldView } from "../../src/sim/world/view.js";
import { spawnEntity } from "../../src/sim/world/world.js";
import type { World } from "../../src/sim/world/world.js";
import { aiWorldTwin } from "../helpers/ai-world.js";
import { startedComponent } from "../sim/ai/priority/replay.js";

const REPO_ROOT = process.cwd();

const TODO = ".planning/todos/pending/2026-12-04-pirate-salvage-collection.md";

const RULE =
  `the pirate salvage predicates are cut (SALVAGE_POD_COMMODITY answers null, FIDELITY E-342) ` +
  `while no ship can collect a pod; a collect path is appearing, so port the commodity term, ` +
  `behaviourCollectSalvage and its perform, and standard_shipScoopedOther together (todo ${TODO}, Phase 24)`;

/** The salvage predicates' module. */
const PIRATE_MODULE = "src/sim/ai/priority/conditions-pirate.ts";

/** The behaviour id list, the one place `"COLLECT_TARGET"` may be quoted. */
const IDS_MODULE = "src/sim/world/ids.ts";

interface SourceFile {
  readonly path: string;
  readonly source: string;
}

/** `source` without the `BEHAVIOUR_IDS` array literal. */
function withoutBehaviourIds(source: string): string {
  const start = source.indexOf("export const BEHAVIOUR_IDS = [");
  if (start === -1) return source;
  const end = source.indexOf("]", start);
  return end === -1 ? source : source.slice(0, start) + source.slice(end + 1);
}

/** Whether `path` is a view module or under the AI. */
function readsForTheAi(path: string): boolean {
  return (
    /^src\/sim\/world\/view[^/]*\.ts$/.test(path) ||
    path.startsWith("src/sim/ai/")
  );
}

/** The body of the exported function `name` in `source`, or undefined. */
function functionBody(source: string, name: string): string | undefined {
  const start = source.search(new RegExp(`^export function ${name}\\(`, "m"));
  if (start === -1) return undefined;
  const end = source.indexOf("\n}", start);
  return end === -1 ? undefined : source.slice(start, end + 2);
}

/** One line per violation of rule (b) over `files`. */
function salvageScan(files: readonly SourceFile[]): string[] {
  const violations: string[] = [];
  for (const { path, source } of files) {
    const code = withoutComments(source);
    const scanned = path === IDS_MODULE ? withoutBehaviourIds(code) : code;
    if (/["'`]COLLECT_TARGET["'`]/.test(scanned)) {
      violations.push(`${path}: a "COLLECT_TARGET" literal: ${RULE}`);
    }
    if (readsForTheAi(path) && /\bpodCommodity\b/.test(code)) {
      violations.push(`${path}: a podCommodity read: ${RULE}`);
    }
    if (path === PIRATE_MODULE) {
      if (!/\bconst SALVAGE_POD_COMMODITY\b/.test(code)) {
        violations.push(`${path}: SALVAGE_POD_COMMODITY missing: ${RULE}`);
      }
      for (const name of [
        "conditionScannerContainsSalvageForGroup",
        "conditionScannerContainsSalvageForMe",
      ]) {
        const body = functionBody(code, name);
        if (body === undefined || !body.includes("SALVAGE_POD_COMMODITY")) {
          violations.push(
            `${path}: ${name} no longer reads SALVAGE_POD_COMMODITY: ${RULE}`,
          );
        }
      }
    }
  }
  return violations;
}

/** Every `.ts` file under `src/sim`, read from the working tree. */
function simTree(): SourceFile[] {
  return listSrcFiles()
    .filter((path) => path.startsWith("src/sim/"))
    .map((path) => ({
      path,
      source: readFileSync(join(REPO_ROOT, path), "utf8"),
    }));
}

/** The tree with `path`'s source replaced (or added). */
function withFile(
  tree: readonly SourceFile[],
  path: string,
  source: string,
): SourceFile[] {
  return [...tree.filter((f) => f.path !== path), { path, source }];
}

/** The tree with `path`'s source edited by `edit`. */
function editFile(
  tree: readonly SourceFile[],
  path: string,
  edit: (source: string) => string,
): SourceFile[] {
  const file = tree.find((f) => f.path === path);
  if (file === undefined) throw new Error(`no ${path}`);
  return withFile(tree, path, edit(file.source));
}

describe("the salvage predicates with a pod in the scan (a)", () => {
  /** A live world, its view and two ships: one that can scoop, one that cannot. */
  function scene(): {
    readonly world: World;
    readonly view: WorldView;
    readonly scooper: EntityId;
    readonly bare: EntityId;
    readonly pod: EntityId;
  } {
    const twin = aiWorldTwin();
    const world = twin.world;
    const facts = npcStepFactsFor(twin.options, twin.combat);
    const kinds = facts.system?.shipKinds ?? [];
    const speedOf = (specKey: string): number =>
      facts.flight?.find((row) => row.specKey === specKey)?.maxFlightSpeed ?? 0;
    const scooping = kinds.find(
      (k) => k.hasScoop && k.maxCargo > 0 && speedOf(k.specKey) > 100,
    );
    const plain = kinds.find((k) => !k.hasScoop && speedOf(k.specKey) > 0);
    if (scooping === undefined || plain === undefined) {
      throw new Error(
        "no scooping or plain ship kind in the committed content",
      );
    }
    const spawn = (init: Partial<SpawnInit>): EntityId => {
      const result = spawnEntity(
        world,
        {
          kind: "ship",
          specKey: plain.specKey,
          scanClass: "CLASS_NEUTRAL",
          position: vec(60_000, 0, 60_000),
          orientation: identity(),
          radius: 30,
          speed: 0,
          ...init,
        },
        twin.state.tick,
      );
      if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
      return result.entity.id;
    };
    const scooper = spawn({ specKey: scooping.specKey, role: "pirate" });
    const bare = spawn({
      specKey: plain.specKey,
      role: "pirate",
      position: vec(60_500, 0, 60_000),
    });
    const pod = spawn({
      kind: "cargo",
      specKey: "barrel",
      scanClass: "CLASS_CARGO",
      position: vec(61_000, 0, 60_000),
      radius: 5,
      speed: 3,
      podCommodity: "food",
      podAmount: 1,
    });
    const view = createWorldView(
      world,
      twin.state,
      twin.layout,
      0,
      undefined,
      facts,
    );
    return { world, view, scooper, bare, pod };
  }

  /** A context for `self` with `pod` in its scan and the draws counted. */
  function contextFor(
    world: World,
    view: WorldView,
    self: EntityId,
    pod: EntityId,
  ): { readonly ctx: AiContext; readonly draws: number[] } {
    const ai: AiComponent = startedComponent("replay", view.tick);
    writeSlot(ai.params, "scan", [pod]);
    const draws: number[] = [];
    const ctx: AiContext = {
      self,
      view,
      ctl: createShipControl(world, self, view.tick),
      ai,
      random: () => {
        draws.push(0.5);
        return 0.5;
      },
    };
    return { ctx, draws };
  }

  it("should see the pod as every other term of the predicate needs it", () => {
    // Arrange
    const { view, scooper, pod } = scene();

    // Assert: what makes the predicates true but for the cut term.
    const ship = view.ship(scooper);
    expect(view.equipment(scooper, "EQ_CARGO_SCOOPS")).toBe(true);
    expect(view.cargoSpace(scooper).available).toBeGreaterThan(0);
    expect(view.body(pod)?.scanClass).toBe("CLASS_CARGO");
    expect(view.body(pod)?.speed).toBeLessThan(ship?.maxSpeed ?? 0);
  });

  it.each([
    [
      "conditionScannerContainsSalvageForGroup",
      conditionScannerContainsSalvageForGroup,
    ],
    [
      "conditionScannerContainsSalvageForMe",
      conditionScannerContainsSalvageForMe,
    ],
  ] as const)(
    "should answer %s false after one draw while the commodity term is cut",
    (_name, condition) => {
      // Arrange
      const { world, view, scooper, pod } = scene();
      const { ctx, draws } = contextFor(world, view, scooper, pod);

      // Act
      const found = condition(ctx);

      // Assert
      expect(found, RULE).toBe(false);
      expect(draws).toHaveLength(1);
    },
  );

  it("should remember the scooping pirate's top speed for the group", () => {
    // Arrange
    const { world, view, scooper, pod } = scene();
    const { ctx } = contextFor(world, view, scooper, pod);

    // Act
    conditionScannerContainsSalvageForGroup(ctx);

    // Assert: the `__ltcache` maxspeed of `:2357`.
    expect(
      ltcacheEntry(ctx.ai, "conditionScannerContainsSalvageForGroup"),
    ).toBe(view.ship(scooper)?.maxSpeed);
  });

  it("should answer conditionScannerContainsSalvageForMe false with no draw on a ship that cannot scoop (:2369-2372)", () => {
    // Arrange
    const { world, view, bare, pod } = scene();
    const { ctx, draws } = contextFor(world, view, bare, pod);

    // Act
    const found = conditionScannerContainsSalvageForMe(ctx);

    // Assert
    expect(found).toBe(false);
    expect(draws).toEqual([]);
  });
});

describe("no collect path under src/sim (b)", () => {
  const tree = simTree();

  it("should hold on the current tree", () => {
    // Act / Assert
    expect(salvageScan(tree)).toEqual([]);
  });

  it("should keep its inventory: the one quoted id and holdComposition's pod read", () => {
    // Arrange
    const ids = tree.find((f) => f.path === IDS_MODULE)?.source ?? "";
    const view =
      tree.find((f) => f.path === "src/sim/world/view-impl.ts")?.source ?? "";

    // Assert
    expect(withoutComments(ids)).toMatch(/"COLLECT_TARGET"/);
    expect(withoutComments(view)).toMatch(/\bpod\.commodity\b/);
  });

  it("should fail on a COLLECT_TARGET perform", () => {
    // Arrange
    const changed = withFile(
      tree,
      "src/sim/ai/priority/behaviours-collect.ts",
      'export function collect(ctx: AiContext): void {\n  ctx.ctl.perform(ctx.self, "COLLECT_TARGET");\n}\n',
    );

    // Act / Assert
    expect(salvageScan(changed)).toEqual([
      `src/sim/ai/priority/behaviours-collect.ts: a "COLLECT_TARGET" literal: ${RULE}`,
    ]);
  });

  it("should fail on a view member returning entity.podCommodity", () => {
    // Arrange
    const changed = editFile(
      tree,
      "src/sim/world/view-impl.ts",
      (source) =>
        `${source}\nexport function podCommodityOf(entity: Entity): string {\n  return entity.podCommodity;\n}\n`,
    );

    // Act / Assert
    expect(salvageScan(changed)).toEqual([
      `src/sim/world/view-impl.ts: a podCommodity read: ${RULE}`,
    ]);
  });

  it("should fail when a salvage predicate no longer reads SALVAGE_POD_COMMODITY", () => {
    // Arrange: the term inlined in the ...ForMe predicate.
    const changed = editFile(tree, PIRATE_MODULE, (source) => {
      const body = functionBody(source, "conditionScannerContainsSalvageForMe");
      if (body === undefined) throw new Error("no ...ForMe predicate");
      return source.replace(
        body,
        body.replaceAll("SALVAGE_POD_COMMODITY", "s.commodity"),
      );
    });

    // Act / Assert
    expect(salvageScan(changed)).toEqual([
      `${PIRATE_MODULE}: conditionScannerContainsSalvageForMe no longer reads SALVAGE_POD_COMMODITY: ${RULE}`,
    ]);
  });

  it("should pass holdComposition's pod.commodity read (the named non-match)", () => {
    // Arrange
    const changed = withFile(
      tree,
      "src/sim/world/view-hold.ts",
      "export function amounts(pods: readonly Pod[]): Map<string, number> {\n  const out = new Map<string, number>();\n  for (const pod of pods) out.set(pod.commodity, (out.get(pod.commodity) ?? 0) + pod.amount);\n  return out;\n}\n",
    );

    // Act / Assert
    expect(salvageScan(changed)).toEqual([]);
  });

  it("should pass the behaviourCollectSalvage cut stub", () => {
    // Arrange
    const changed = withFile(
      tree,
      "src/sim/ai/priority/behaviours-salvage.ts",
      'export function behaviourCollectSalvage(ctx: AiContext): void { applyHandlers(ctx, "standard"); }\n',
    );

    // Act / Assert
    expect(salvageScan(changed)).toEqual([]);
  });
});

// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Guard: ATTACK_BROADSIDE stays unreachable for every NPC Wegolite builds
 * (OQ5, the Q3 vote of plan 23.1-16 round 1, adopted 2:1; CBT-19, AI-13).
 *
 * Plan 23.1-16 ports the attack dispatcher's broadside selection terms
 * literally (`ShipEntity.m:4134-4136, 4171-4173`, `src/sim/npc/behaviours/
 * attack.ts`), but not the broadside behaviour itself: ATTACK_BROADSIDE runs
 * the recorded idle fallback (`src/sim/npc/dispatch.ts`). That cut is correct
 * only while no ship Wegolite builds carries a port or starboard weapon. This
 * guard replaces the aft tripwire of plan 21-12 (retired with its marker in
 * the same commit) and covers the three sources
 * the vote's condition names:
 *
 * 1. every compiled NPC record (`src/content/generated/ships-npc.json`):
 *    `portWeapon` and `starboardWeapon` are `EQ_WEAPON_NONE`;
 * 2. every populator write path: no file under `src/sim/world/population/`
 *    writes a port or starboard mount (`setWeapons` writes only `fore` and
 *    `aft`), plus a behaviour case on `setWeapons` at every level and facing
 *    mask;
 * 3. every equipment write path: a scan of `src/sim/**` and `src/app/session/**`
 *    (comments blanked by `withoutComments`, then parsed) for a non-none value
 *    written to an NPC side mount. A site is a `port` or `starboard` key of an
 *    object literal, a `.port` / `.starboard` / `["port"]` assignment, or a
 *    computed write into a `weaponTypes` or `mounts` value. An
 *    `"EQ_WEAPON_<X>"` literal other than `EQ_WEAPON_NONE` on any such site
 *    fails everywhere. Inside a weapon set (a receiver or binding named
 *    `weaponTypes`, `mounts` or `weapons`, or an object literal, or one it is
 *    spread into, that has a `fore` key), the value must be `null`,
 *    `undefined`, `NO_LASER`, `"EQ_WEAPON_NONE"` or a same-facing copy
 *    (`<x>.port` for `port`), or the site must be on the allowlist or an
 *    exclusion below, each with its line at the plan's base and its reason.
 *    Safe by shape, so on neither list: `addEntity`'s copy of the init's facings
 *    (world.ts:999-1007), the encode copy (snapshot.ts:660-665), the spread copy
 *    of a planned ship (population/spawn.ts:477) and the all-null sets of
 *    population/kit.ts:506 and sanitize.ts:828. The docking `port`
 *    (`src/sim/dock/**`, the `DockingPort` parameters of world/departure.ts and
 *    world/step.ts) is a parameter or a binding, never a weapon-set key, and
 *    `src/sim/dock/**` is skipped outright.
 *
 * The snapshot path, decided (R2-M3): `parseWeaponTypes` (snapshot.ts) and
 * `sanitizeEntity` (sanitize.ts) keep any valid side type, and
 * `tests/sim/world/v5-hash.test.ts` round-trips arbitrary side types with no
 * repair, so the codec stays unchanged (no format change, no D-08 amendment).
 * A restored save that carries a side weapon is the one way to reach the cut;
 * the restore case below pins what happens then: `restoreWorld` keeps the port
 * pulse laser, `npcWeaponType` reads it (the flight row from `statsFor` has no
 * side weapon), the dispatcher selects ATTACK_BROADSIDE and the next step runs
 * the idle fallback, without a throw and deterministically.
 */

import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";

import { NO_LASER } from "../../src/sim/combat/mounts.js";
import { identity, vec } from "../../src/sim/math.js";
import { BEHAVIOUR_ROUTES, steerShip } from "../../src/sim/npc/dispatch.js";
import {
  PLAYER_COLLISION_RADIUS_M,
  flightTableFrom,
  statsFor,
} from "../../src/sim/npc/stats.js";
import type { FlightRecord } from "../../src/sim/npc/stats.js";
import { npcWeaponType } from "../../src/sim/npc/weapons.js";
import { DT } from "../../src/sim/time.js";
import type { Entity } from "../../src/sim/world/entity.js";
import { setWeapons } from "../../src/sim/world/population/kit.js";
import {
  parseWorldSnapshot,
  restoreWorld,
  snapshotWorld,
} from "../../src/sim/world/snapshot.js";
import { createWorldView } from "../../src/sim/world/view-impl.js";
import { createWorld, spawnEntity } from "../../src/sim/world/world.js";
import { layout, playerAt } from "../sim/npc/world-support.js";
import { listFilesUnder, withoutComments } from "./source-scan.js";

const RULE =
  "broadside-unreachable (OQ5, the Q3 vote of plan 23.1-16): ATTACK_BROADSIDE is not ported, so no compiled record, populator write or equipment write may give a ship a port or starboard weapon";

const SIDES = ["port", "starboard"] as const;
type Side = (typeof SIDES)[number];

// --- Source 1: the compiled records ---------------------------------------

interface NpcRecord {
  readonly key: string;
  readonly portWeapon: string;
  readonly starboardWeapon: string;
}

function committedRecords(): NpcRecord[] {
  return JSON.parse(
    readFileSync("src/content/generated/ships-npc.json", "utf8"),
  ) as NpcRecord[];
}

function recordViolations(records: readonly NpcRecord[]): string[] {
  return records
    .filter(
      (record) =>
        record.portWeapon !== NO_LASER || record.starboardWeapon !== NO_LASER,
    )
    .map(
      (record) =>
        `ships-npc.json: "${record.key}" mounts a port or starboard weapon: ${RULE}`,
    );
}

// --- Sources 2 and 3: the write sites -------------------------------------

/** One write of a value to a port or starboard mount found in a source. */
interface SideSite {
  readonly file: string;
  readonly line: number;
  readonly side: Side | "computed";
  readonly value: string;
  readonly inWeaponSet: boolean;
}

const WEAPON_SET_NAME = /(?:^|\.)(?:weaponTypes|mounts|weapons)$/;

function isSide(name: string): name is Side {
  return (SIDES as readonly string[]).includes(name);
}

function propertyName(name: ts.PropertyName): string | undefined {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name)) return name.text;
  return undefined;
}

function hasForeKey(literal: ts.ObjectLiteralExpression): boolean {
  return literal.properties.some(
    (property) =>
      (ts.isPropertyAssignment(property) ||
        ts.isShorthandPropertyAssignment(property)) &&
      propertyName(property.name) === "fore",
  );
}

/**
 * Whether an object literal is a weapon set: it, or a literal it is spread
 * into (through parentheses, a conditional or `Object.freeze`), has a `fore`
 * key, or it is the value of a binding or key named like one.
 */
function isWeaponSetLiteral(literal: ts.ObjectLiteralExpression): boolean {
  let node: ts.Node = literal;
  for (;;) {
    if (ts.isObjectLiteralExpression(node) && hasForeKey(node)) return true;
    const parent: ts.Node = node.parent;
    if (
      ts.isParenthesizedExpression(parent) ||
      ts.isConditionalExpression(parent) ||
      ts.isSpreadAssignment(parent) ||
      (ts.isCallExpression(parent) &&
        parent.expression.getText() === "Object.freeze")
    ) {
      node = parent;
      continue;
    }
    if (ts.isObjectLiteralExpression(parent)) {
      node = parent;
      continue;
    }
    if (ts.isPropertyAssignment(parent) || ts.isVariableDeclaration(parent)) {
      return WEAPON_SET_NAME.test(parent.name.getText());
    }
    if (
      ts.isBinaryExpression(parent) &&
      parent.operatorToken.kind === ts.SyntaxKind.EqualsToken
    ) {
      return WEAPON_SET_NAME.test(parent.left.getText());
    }
    return false;
  }
}

/** The receiver's text with parentheses, casts and non-null assertions removed. */
function receiverText(expression: ts.Expression, sf: ts.SourceFile): string {
  let node = expression;
  while (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isTypeAssertionExpression(node) ||
    ts.isSatisfiesExpression(node)
  ) {
    node = node.expression;
  }
  return node.getText(sf);
}

const ASSIGNMENTS = new Set([
  ts.SyntaxKind.EqualsToken,
  ts.SyntaxKind.QuestionQuestionEqualsToken,
  ts.SyntaxKind.BarBarEqualsToken,
  ts.SyntaxKind.AmpersandAmpersandEqualsToken,
]);

/** Every port or starboard write site of one source (comments blanked first). */
function sideSites(file: string, source: string): SideSite[] {
  const sf = ts.createSourceFile(
    file,
    withoutComments(source),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const sites: SideSite[] = [];
  const add = (
    node: ts.Node,
    side: Side | "computed",
    value: string,
    inWeaponSet: boolean,
  ): void => {
    const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
    sites.push({ file, line: line + 1, side, value, inWeaponSet });
  };
  const visit = (node: ts.Node): void => {
    if (
      ts.isPropertyAssignment(node) ||
      ts.isShorthandPropertyAssignment(node)
    ) {
      const name = propertyName(node.name);
      if (
        name !== undefined &&
        isSide(name) &&
        ts.isObjectLiteralExpression(node.parent)
      ) {
        const value = ts.isPropertyAssignment(node)
          ? node.initializer.getText(sf)
          : name;
        add(node, name, value, isWeaponSetLiteral(node.parent));
      }
    } else if (
      ts.isBinaryExpression(node) &&
      ASSIGNMENTS.has(node.operatorToken.kind)
    ) {
      const left = node.left;
      const value = node.right.getText(sf);
      if (ts.isPropertyAccessExpression(left) && isSide(left.name.text)) {
        const receiver = receiverText(left.expression, sf);
        add(node, left.name.text, value, WEAPON_SET_NAME.test(receiver));
      } else if (ts.isElementAccessExpression(left)) {
        const receiver = receiverText(left.expression, sf);
        const index = left.argumentExpression;
        if (ts.isStringLiteral(index) && isSide(index.text)) {
          add(node, index.text, value, WEAPON_SET_NAME.test(receiver));
        } else if (
          !ts.isStringLiteral(index) &&
          WEAPON_SET_NAME.test(receiver)
        ) {
          add(node, "computed", value, true);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return sites;
}

/** A non-none weapon literal: fails on any site, weapon set or not. */
function isArmedLiteral(value: string): boolean {
  return (
    /^["'`]EQ_WEAPON_[A-Z0-9_]+["'`]$/.test(value) && !value.includes(NO_LASER)
  );
}

function isSafeValue(site: SideSite): boolean {
  const value = site.value;
  if (["null", "undefined", "NO_LASER", `"${NO_LASER}"`].includes(value)) {
    return true;
  }
  return site.side !== "computed" && value.endsWith(`.${site.side}`);
}

/** A named site the scan accepts, with its line at the plan's base and why. */
interface NamedSite {
  readonly file: string;
  readonly side: Side;
  readonly value: string;
  readonly atBase: string;
  readonly reason: string;
}

/** Sites that write a side mount of an NPC weapon set, each accepted. */
const ALLOWLIST: readonly NamedSite[] = Object.freeze([
  ...SIDES.map((side) => ({
    file: "src/sim/npc/stats.ts",
    side,
    value: `mountOf(record.${side}Weapon)`,
    atBase: "src/sim/npc/stats.ts:290-291",
    reason:
      "the compiled record's own side weapon (aiShipKindsFrom), which source 1 pins to none",
  })),
  ...SIDES.map((side) => ({
    file: "src/app/session/traffic.ts",
    side,
    value: side,
    atBase: "src/app/session/traffic.ts:286-298",
    reason:
      "npcWeaponsOf, the fire path's authored weapon set (a laser and a muzzle offset per facing) built from the compiled record, which source 1 pins to none; it writes no weaponTypes (R3-L3)",
  })),
  ...SIDES.map((side) => ({
    file: "src/sim/world/snapshot.ts",
    side,
    value: `parseWeaponType(read(o, "${side}"), \`\${path}.${side}\`)`,
    atBase: "src/sim/world/snapshot.ts:1386-1394",
    reason:
      "parseWeaponTypes, the decode of a saved value; covered by the restore case",
  })),
  ...SIDES.map((side) => ({
    file: "src/sim/world/view-impl.ts",
    side,
    value: `of("${side}")`,
    atBase: "src/sim/world/view-impl.ts:571-580",
    reason:
      "weaponsOf, the view's read of the ship's own weapon on that facing (weaponTypeOn); a copy, no write",
  })),
]);

/** Four-facing sets that are not NPC weapon mounts at all. */
const EXCLUSIONS: readonly NamedSite[] = Object.freeze([
  ...SIDES.map((side) => ({
    file: "src/sim/combat/state.ts",
    side,
    value: "value",
    atBase: "src/sim/combat/state.ts:78-80",
    reason: "perFacing, the player's per-facing temperatures",
  })),
  ...SIDES.map((side) => ({
    file: "src/sim/combat/constants.ts",
    side,
    value: `Object.freeze(${side})`,
    atBase: "src/sim/combat/constants.ts:213-225",
    reason:
      "the player's Cobra mount and view offsets (vectors); the player's LaserMounts, which the NPC dispatcher never reads",
  })),
  ...SIDES.map((side, i) => ({
    file: "src/sim/world/threat.ts",
    side,
    value: String(4 * 2 ** i),
    atBase: "src/sim/world/threat.ts:89-94",
    reason: "FACING_BIT, the OOWeaponFacing bit of each facing (numbers)",
  })),
]);

const SKIPPED_DIRS = ["src/sim/dock/"];

function named(list: readonly NamedSite[], site: SideSite): boolean {
  return list.some(
    (entry) =>
      entry.file === site.file &&
      entry.side === site.side &&
      entry.value === site.value,
  );
}

function siteViolation(site: SideSite, accepted: boolean): string | undefined {
  const where = `${site.file}:${String(site.line)}`;
  if (isArmedLiteral(site.value)) {
    return `${where}: a ${site.side} weapon ${site.value} written: ${RULE}`;
  }
  if (!site.inWeaponSet || isSafeValue(site) || accepted) return undefined;
  return `${where}: a ${site.side} mount of a weapon set written from ${site.value}: ${RULE}`;
}

/** The violations of the population sources: no allowlist, no exclusion. */
function populationViolations(sources: ReadonlyMap<string, string>): string[] {
  const found: string[] = [];
  for (const [file, source] of sources) {
    for (const site of sideSites(file, source)) {
      const violation = siteViolation(site, false);
      if (violation !== undefined) found.push(violation);
    }
  }
  return found;
}

/** The violations of the equipment sources, with the allowlist and exclusions. */
function equipmentViolations(sources: ReadonlyMap<string, string>): string[] {
  const found: string[] = [];
  for (const [file, source] of sources) {
    for (const site of sideSites(file, source)) {
      const accepted = named(ALLOWLIST, site) || named(EXCLUSIONS, site);
      const violation = siteViolation(site, accepted);
      if (violation !== undefined) found.push(violation);
    }
  }
  return found;
}

function treeSources(roots: readonly string[]): Map<string, string> {
  const sources = new Map<string, string>();
  for (const root of roots) {
    for (const file of listFilesUnder(root)) {
      if (!file.endsWith(".ts")) continue;
      if (SKIPPED_DIRS.some((dir) => file.startsWith(dir))) continue;
      sources.set(file, readFileSync(file, "utf8"));
    }
  }
  return sources;
}

const POPULATION_ROOT = "src/sim/world/population";
const EQUIPMENT_ROOTS = ["src/sim", "src/app/session"];

describe("broadside-unreachable: source 1, the compiled records", () => {
  it("passes on the tree: no compiled record mounts a port or starboard weapon", () => {
    const records = committedRecords();
    expect(records.length).toBeGreaterThan(0);
    expect(recordViolations(records)).toEqual([]);
  });

  it("fails, naming OQ5, the Q3 vote and plan 23.1-16, when a record mounts a port weapon", () => {
    const records = committedRecords().map((record) =>
      record.key === "adder"
        ? { ...record, portWeapon: "EQ_WEAPON_PULSE_LASER" }
        : record,
    );
    const found = recordViolations(records);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('"adder"');
    expect(found[0]).toContain("OQ5");
    expect(found[0]).toContain("Q3 vote");
    expect(found[0]).toContain("plan 23.1-16");
  });
});

describe("broadside-unreachable: source 2, the populator write paths", () => {
  it("passes on the tree: no population source writes a side mount", () => {
    const sources = treeSources([POPULATION_ROOT]);
    expect(sources.size).toBeGreaterThan(0);
    expect(sources.has("src/sim/world/population/kit.ts")).toBe(true);
    expect(populationViolations(sources)).toEqual([]);
  });

  it("setWeapons leaves the side mounts empty at every level, facing mask and draw", () => {
    for (const level of [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5]) {
      for (let mask = 0; mask < 16; mask += 1) {
        for (const draw of [0, 0.5, 0.999]) {
          const mounts = { fore: null, aft: null, port: null, starboard: null };
          setWeapons(mounts, mask, level, true, () => draw);
          expect(
            mounts.port,
            `level ${String(level)} mask ${String(mask)}`,
          ).toBeNull();
          expect(mounts.starboard).toBeNull();
          expect(Object.keys(mounts).sort()).toEqual([
            "aft",
            "fore",
            "port",
            "starboard",
          ]);
        }
      }
    }
  });

  it("fails when setWeapons writes a port mount", () => {
    const kit = readFileSync("src/sim/world/population/kit.ts", "utf8");
    const write = "    mounts.aft = aft;\n";
    expect(kit).toContain(write);
    const mutated = kit.replace(
      write,
      `${write}    (mounts as { port?: string }).port = fore;\n`,
    );
    const found = populationViolations(
      new Map([["src/sim/world/population/kit.ts", mutated]]),
    );
    expect(found).toHaveLength(1);
    expect(found[0]).toContain("src/sim/world/population/kit.ts:");
    expect(found[0]).toContain("OQ5");
    expect(found[0]).toContain("plan 23.1-16");
  });
});

describe("broadside-unreachable: source 3, the equipment write paths", () => {
  it("passes on the tree under the allowlist and the exclusions", () => {
    const sources = treeSources(EQUIPMENT_ROOTS);
    expect(sources.has("src/app/session/traffic.ts")).toBe(true);
    expect(equipmentViolations(sources)).toEqual([]);
  });

  it("names a live site with every allowlist and exclusion entry", () => {
    const sites = [...treeSources(EQUIPMENT_ROOTS)].flatMap(([file, source]) =>
      sideSites(file, source),
    );
    for (const entry of [...ALLOWLIST, ...EXCLUSIONS]) {
      expect(
        sites.some(
          (site) =>
            site.file === entry.file &&
            site.side === entry.side &&
            site.value === entry.value &&
            site.inWeaponSet,
        ),
        `${entry.atBase} (${entry.reason})`,
      ).toBe(true);
    }
  });

  it("fails on a port weapon written through weaponTypes", () => {
    const found = equipmentViolations(
      new Map([
        [
          "src/sim/world/equip.ts",
          'export function fit(entity: Entity): void {\n  entity.weaponTypes.port = "EQ_WEAPON_PULSE_LASER";\n}\n',
        ],
      ]),
    );
    expect(found).toEqual([
      expect.stringContaining("src/sim/world/equip.ts:2: a port weapon"),
    ]);
    expect(found[0]).toContain("Q3 vote");
  });

  it("fails on a starboard weapon in an object literal assigned to weaponTypes", () => {
    const found = equipmentViolations(
      new Map([
        [
          "src/app/session/equip.ts",
          'entity.weaponTypes = {\n  ...entity.weaponTypes,\n  starboard: "EQ_WEAPON_BEAM_LASER",\n};\n',
        ],
      ]),
    );
    expect(found).toEqual([
      expect.stringContaining("src/app/session/equip.ts:3: a starboard weapon"),
    ]);
  });

  it("fails on a side value that is not a same-facing copy in a weapon set or its init", () => {
    const found = equipmentViolations(
      new Map([
        [
          "src/sim/world/equip.ts",
          [
            "const init = { weaponTypes: { ...ship.weaponTypes, port: record.portWeapon } };",
            "const mounts = { fore: a, aft: b, port: c, starboard: d };",
            "mounts[facing] = upgrade;",
          ].join("\n"),
        ],
      ]),
    );
    expect(found).toHaveLength(4);
    expect(found[0]).toContain("src/sim/world/equip.ts:1:");
    expect(
      found.slice(1, 3).every((line) => line.includes("equip.ts:2:")),
    ).toBe(true);
    expect(found[3]).toContain("equip.ts:3: a computed mount");
  });

  it("does not trip on the docking port, the per-facing temperatures or the player's empty mounts", () => {
    const found = equipmentViolations(
      new Map([
        [
          "src/sim/world/departure.ts",
          "export function f(port: DockingPort): unknown {\n  const p = { port };\n  return p;\n}\n",
        ],
        [
          "src/sim/combat/state.ts",
          "function perFacing(value: number) {\n  return { fore: value, aft: value, port: value, starboard: value };\n}\n",
        ],
        [
          "src/sim/sim.ts",
          "const NO_MOUNTS = Object.freeze({ fore: NO_LASER, aft: NO_LASER, port: NO_LASER, starboard: NO_LASER });\n",
        ],
        [
          "src/sim/world/world.ts",
          "const e = { weaponTypes: { fore: init.weaponTypes.fore, aft: init.weaponTypes.aft, port: init.weaponTypes.port, starboard: init.weaponTypes.starboard } };\n",
        ],
      ]),
    );
    expect(found).toEqual([]);
  });
});

// --- The restore case -----------------------------------------------------

const VIPER = "viper";
const PULSE = "EQ_WEAPON_PULSE_LASER";

/**
 * A world with a Viper whose port carries a pulse laser (a save Wegolite never
 * writes, but `parseWeaponTypes` accepts), 300 m behind its target, round-tripped
 * through `snapshotWorld`, `parseWorldSnapshot` and `restoreWorld`.
 */
function restoredViper(): {
  ship: Entity;
  world: ReturnType<typeof restoreWorld>;
} {
  const world = createWorld(1);
  const spawn = (position: ReturnType<typeof vec>, port: string | null) => {
    const result = spawnEntity(
      world,
      {
        kind: "ship",
        specKey: VIPER,
        scanClass: "CLASS_NEUTRAL",
        position,
        orientation: identity(),
        radius: 35,
        weaponTypes: { fore: null, aft: null, port, starboard: null },
      },
      0,
    );
    if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
    return result.entity;
  };
  const ship = spawn(vec(0, 0, 0), PULSE);
  const target = spawn(vec(0, 0, -300), null);
  ship.steer.accuracy = 3;
  ship.nav.behaviour = "ATTACK_TARGET";
  ship.nav.targetId = target.id;
  const snapshot = parseWorldSnapshot(
    JSON.parse(JSON.stringify(snapshotWorld(world))),
  );
  const restored = restoreWorld(snapshot);
  const found = restored.store.live.find((entity) => entity.id === ship.id);
  if (found === undefined) throw new Error("the ship did not restore");
  return { ship: found, world: restored };
}

/** Two steering steps of the restored ship; the behaviour after each. */
function runRestored(): { behaviours: string[]; ship: Entity; draws: number } {
  const { ship, world } = restoredViper();
  const records = JSON.parse(
    readFileSync("src/content/generated/ships-npc.json", "utf8"),
  ) as FlightRecord[];
  // the ship's own flight row, as the world step builds it (step.ts)
  const stats = statsFor(flightTableFrom(records), ship.specKey);
  let draws = 0;
  const behaviours: string[] = [];
  const player = playerAt();
  player.position = vec(0, 0, 50000);
  for (let tick = 1; tick <= 2; tick += 1) {
    player.tick = tick;
    steerShip(ship, {
      view: createWorldView(world, player, layout, PLAYER_COLLISION_RADIUS_M),
      stats,
      dt: DT,
      draw: () => {
        draws += 1;
        return 0.5;
      },
      emit: () => {},
    });
    behaviours.push(ship.nav.behaviour);
  }
  return { behaviours, ship, draws };
}

describe("broadside-unreachable: a restored save with a port weapon (R2-M3, R3-H1)", () => {
  /**
   * The flight row has no side weapon, so only `npcWeaponType`, the ship's own
   * weapon, sees the port pulse laser. A mutant whose side terms read the
   * compiled row never selects ATTACK_BROADSIDE and fails here, as does any
   * change to the selection (4134-4136) or to the idle fallback of
   * ATTACK_BROADSIDE (OQ5, plan 23.1-16).
   */
  it("keeps the port weapon, selects ATTACK_BROADSIDE and then runs the idle fallback, deterministically", () => {
    const { ship: restored } = restoredViper();
    expect(restored.weaponTypes.port).toBe(PULSE);
    const records = JSON.parse(
      readFileSync("src/content/generated/ships-npc.json", "utf8"),
    ) as FlightRecord[];
    const stats = statsFor(flightTableFrom(records), VIPER);
    expect(stats.specKey).toBe(VIPER);
    expect(npcWeaponType(restored, stats, "port")).toBe(PULSE);
    expect(BEHAVIOUR_ROUTES.has("ATTACK_BROADSIDE")).toBe(false);

    const first = runRestored();
    expect(
      first.behaviours[0],
      "OQ5, plan 23.1-16: the dispatcher must select ATTACK_BROADSIDE (4134-4136) for a restored port weapon",
    ).toBe("ATTACK_BROADSIDE");
    expect(
      first.behaviours[1],
      "OQ5, plan 23.1-16: ATTACK_BROADSIDE runs the recorded idle fallback",
    ).toBe("ATTACK_BROADSIDE");

    const second = runRestored();
    expect(second.behaviours).toEqual(first.behaviours);
    expect(second.draws).toBe(first.draws);
    expect(second.ship).toEqual(first.ship);
  });
});

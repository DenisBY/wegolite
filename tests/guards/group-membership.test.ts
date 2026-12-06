// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The group membership guard (plan 23.1-23, review R13-L4 and R13-L8).
 *
 * Oolite's group member order (`OOShipGroup.m:247-296`) holds only while every
 * membership change goes through one writer: `addGroupMember` in
 * `src/sim/world/group-members.ts` swaps a leaving ship out at once and
 * appends a joining one, and the commit's `leaveGroupsAtCommit` swaps out the
 * dead. A direct write of an entity's `groupId` elsewhere would skip the swap.
 * This guard scans every `.ts` file under `src`, comments stripped, and fails
 * on:
 *
 * - a write of an entity's `groupId` (a dotted assignment, a bracket
 *   assignment with the `"groupId"` key, or an `Object.assign` whose source
 *   object literal has a `groupId` key) outside group-members.ts and the
 *   corrupt-value repair of `sanitizeEntity` in sanitize.ts;
 * - a write of `memberOrder` (an assignment, an element assignment, a
 *   `delete`, a mutating array call, or an object-literal key) outside
 *   group-members.ts, sanitize.ts and snapshot.ts (the snapshot write and
 *   restore).
 *
 * Entity creation (the object literals of `spawnEntity` and of the restore)
 * is not a membership change and is not matched; neither are the
 * `memberOrder?:` type members. The scan is a tripwire on the source text,
 * not a proof: a write through an alias is not seen.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { lineOf, listSrcFiles, withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

const WRITER = "src/sim/world/group-members.ts";
const SANITIZE = "src/sim/world/sanitize.ts";
const SNAPSHOT = "src/sim/world/snapshot.ts";

/** The one `groupId` write sanitize.ts may make: the corrupt-value repair. */
const SANITIZE_REPAIR = /\bentity\.groupId\s*=\s*groupId\.value\b/g;

const GROUP_ID_WRITES: readonly RegExp[] = [
  // entity.groupId = x, ??=, ||=, &&=
  /\.\s*groupId\s*(?:\?\?|\|\||&&)?=(?!=)/g,
  // entity["groupId"] = x
  /\[\s*["'`]groupId["'`]\s*\]\s*(?:\?\?|\|\||&&)?=(?!=)/g,
  // Object.assign(entity, { groupId: x })
  /Object\s*\.\s*assign\s*\([^;]*?\{[^{}]*?\bgroupId\s*:/g,
];

const MEMBER_ORDER_WRITES: readonly RegExp[] = [
  // record.memberOrder = x, record["memberOrder"] = x, compound forms
  /(?:\.\s*memberOrder|\[\s*["'`]memberOrder["'`]\s*\])\s*(?:\?\?|\|\||&&)?=(?!=)/g,
  // record.memberOrder[i] = x
  /\.\s*memberOrder\s*\[[^\]]*\]\s*=(?!=)/g,
  // delete record.memberOrder
  /\bdelete\s+[\w.?[\]"'`]*memberOrder\b/g,
  // record.memberOrder.push(...) and the other mutating calls
  /\.\s*memberOrder\s*(?:\?\.|\.)\s*(?:push|pop|shift|unshift|splice|sort|reverse|fill|copyWithin)\s*\(/g,
  // { memberOrder: x }
  /\bmemberOrder\s*:/g,
];

describe("group membership writes", () => {
  it("should find no write of an entity's groupId or of memberOrder outside the one writer", () => {
    // Arrange
    const files = listSrcFiles().map((path) => ({
      path,
      source: readFileSync(join(REPO_ROOT, path), "utf8"),
    }));

    // Act
    const found = violations(files);

    // Assert
    expect(found).toEqual([]);
  });

  it.each([
    ["a dotted groupId write", "entity.groupId = 7;"],
    ["a compound groupId write", "entity.groupId ??= 7;"],
    ["a bracket groupId write", 'entity["groupId"] = 7;'],
    [
      "an Object.assign groupId write",
      "Object.assign(entity, { groupId: 7 });",
    ],
    ["a memberOrder assignment", "record.memberOrder = [102, 101];"],
    ["a memberOrder element write", "record.memberOrder[0] = 102;"],
    ["a memberOrder delete", "delete record.memberOrder;"],
    ["a memberOrder push", "record.memberOrder.push(103);"],
    [
      "a memberOrder object key",
      "const r = { id: 1, leader: 1, memberOrder: [] };",
    ],
  ])(
    "should fail on %s outside the allowed files and pass on it in a comment",
    (_name, line) => {
      // Arrange
      const path = "src/sim/world/control-impl.ts";
      const written = `function f(): void {\n  ${line}\n}\n`;
      const commented = `function f(): void {\n  // ${line}\n  /* ${line} */\n}\n`;

      // Act
      const caught = violations([{ path, source: written }]);
      const ignored = violations([{ path, source: commented }]);

      // Assert
      expect(caught).toHaveLength(1);
      expect(caught[0]).toContain(`${path}:2`);
      expect(ignored).toEqual([]);
    },
  );

  it("should allow sanitize.ts only its corrupt-value repair of groupId", () => {
    const repair = "entity.groupId = groupId.value;";
    const other = "entity.groupId = 7;";
    expect(violations([{ path: SANITIZE, source: repair }])).toEqual([]);
    expect(violations([{ path: SANITIZE, source: other }])).toHaveLength(1);
  });

  it("should not match reads, comparisons, type members or entity creation", () => {
    const source = [
      "if (entity.groupId === 7 || entity.groupId !== 8) return;",
      "const id = entity.groupId;",
      "interface R { memberOrder?: number[]; }",
      "const e = { id, groupId: init.groupId ?? 0 };",
      "if (record.memberOrder === undefined) return;",
    ].join("\n");
    expect(
      violations([{ path: "src/sim/world/control-impl.ts", source }]),
    ).toEqual([]);
  });
});

// Helpers

interface SourceFile {
  readonly path: string;
  readonly source: string;
}

/** `<path>:<line>` of every membership write outside its allowed files. */
function violations(files: readonly SourceFile[]): string[] {
  const out: string[] = [];
  for (const { path, source } of files) {
    const cleaned = withoutComments(source);
    if (path !== WRITER) {
      // The repair's own write starts at the dot after `entity`.
      const allowed = new Set(
        path === SANITIZE
          ? [...cleaned.matchAll(SANITIZE_REPAIR)].map(
              (m) => m.index + "entity".length,
            )
          : [],
      );
      for (const pattern of GROUP_ID_WRITES) {
        for (const match of cleaned.matchAll(pattern)) {
          if (allowed.has(match.index)) continue;
          out.push(
            `${path}:${String(lineOf(cleaned, match.index))} writes an entity's groupId directly; join or leave a group through addGroupMember (src/sim/world/group-members.ts)`,
          );
        }
      }
    }
    if (path !== WRITER && path !== SANITIZE && path !== SNAPSHOT) {
      for (const pattern of MEMBER_ORDER_WRITES) {
        for (const match of cleaned.matchAll(pattern)) {
          out.push(
            `${path}:${String(lineOf(cleaned, match.index))} writes a group's memberOrder outside group-members.ts; change membership through addGroupMember`,
          );
        }
      }
    }
  }
  return out;
}

// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Guard: two writers of `emissiveIntensity` under `src/render` (Phase 22.3,
 * plan 07, T-22.3-32).
 *
 * The asset cache applies Oolite's emission once to every loaded material,
 * shared ones included (the NPC ships and debris draw the cache's materials
 * uncloned), and `src/render/emissive.ts` is the helper it and the station and
 * buoy bodies call. Both write by assignment. A second writer elsewhere could
 * scale a shared material twice, so traffic would glow at 2.484 squared. The
 * guard fails, by file and line, on any `src/render` source other than
 * `src/render/asset-cache.ts` and `src/render/emissive.ts` that assigns
 * `emissiveIntensity` (`=`, `*=`, `+=`, `-=`, `/=`) or sets it as an
 * object-literal key (`new THREE.MeshStandardMaterial({ emissiveIntensity: 2 })`,
 * `Object.assign(material, { emissiveIntensity: x })`).
 *
 * Forms it cannot see (it reads tokens, comments stripped): a shorthand
 * property `{ emissiveIntensity }`, a computed key (`["emissive" + "Intensity"]`),
 * a spread of an object that carries the key, `Reflect.set` or a write through
 * a string-keyed index. It is a tripwire, not a proof.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { listSrcFiles, withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

const ALLOWED = ["src/render/asset-cache.ts", "src/render/emissive.ts"];

const WRITE = /\bemissiveIntensity\s*(?:[*+/-]?=(?!=)|:)/;

const RULE =
  "writes emissiveIntensity outside src/render/asset-cache.ts and src/render/emissive.ts: a second writer can scale a shared material twice (T-22.3-32)";

interface SourceFile {
  readonly path: string;
  readonly source: string;
}

/** Every line under `src/render` that writes `emissiveIntensity`. */
function writers(files: readonly SourceFile[]): string[] {
  const found: string[] = [];
  for (const { path, source } of files) {
    if (!path.startsWith("src/render/")) continue;
    withoutComments(source)
      .split("\n")
      .forEach((line, index) => {
        if (WRITE.test(line)) found.push(`${path}:${String(index + 1)}`);
      });
  }
  return found;
}

/** The writers that are not allowed, as `<path>:<line>: <rule>`. */
function violations(files: readonly SourceFile[]): string[] {
  return writers(files)
    .filter((at) => !ALLOWED.some((allowed) => at.startsWith(`${allowed}:`)))
    .map((at) => `${at}: ${RULE}`);
}

function srcTree(): SourceFile[] {
  return listSrcFiles().map((path) => ({
    path,
    source: readFileSync(join(REPO_ROOT, path), "utf8"),
  }));
}

function withFile(
  tree: readonly SourceFile[],
  path: string,
  source: string,
): SourceFile[] {
  return [...tree.filter((file) => file.path !== path), { path, source }];
}

describe("asset-cache.ts and emissive.ts are the only emissiveIntensity writers (T-22.3-32)", () => {
  const tree = srcTree();

  it("passes on the current tree", () => {
    expect(tree.length).toBeGreaterThanOrEqual(100);
    const found = violations(tree);
    expect(found, found.join("\n")).toEqual([]);
  });

  it("finds the two allowed writers (positive control)", () => {
    const files = new Set(writers(tree).map((at) => at.split(":")[0]));
    expect([...files].sort()).toEqual([...ALLOWED].sort());
  });

  it.each([
    {
      form: "an assignment",
      source: "export function f(m) {\n  m.emissiveIntensity = 2;\n}\n",
    },
    {
      form: "a compound multiply",
      source: "export function f(m) {\n  m.emissiveIntensity *= 2.484;\n}\n",
    },
    {
      form: "a constructor's object-literal key",
      source:
        "export const m = new THREE.MeshStandardMaterial({\n  emissiveIntensity: 2,\n});\n",
    },
    {
      form: "an Object.assign key",
      source:
        "export function f(m, x) {\n  Object.assign(m, { emissiveIntensity: x });\n}\n",
    },
  ])("fails by name on $form outside the two allowed files", ({ source }) => {
    const path = "src/render/bodies/glow.ts";
    const found = violations(withFile(tree, path, source));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/^src\/render\/bodies\/glow\.ts:2: /);
    expect(found[0]).toContain("T-22.3-32");
  });

  it("does not fire on a read, a comparison or a comment", () => {
    const source = [
      "// m.emissiveIntensity = 3;",
      "export const read = (m) => m.emissiveIntensity * 2;",
      "export const same = (m) => m.emissiveIntensity === 2.484;",
      "",
    ].join("\n");
    expect(
      violations(withFile(tree, "src/render/bodies/glow.ts", source)),
    ).toEqual([]);
  });
});

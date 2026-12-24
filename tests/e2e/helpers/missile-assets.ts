// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The missile assets that no first load may request (Phase 34 D-14, plan
 * 34-13): the two missile models, the four textures they reference and the
 * exhaust texture. Both cold-start checks read this list (`budget.spec.ts` with
 * traffic off, `traffic.spec.ts` with traffic on).
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Oolite's exhaust texture; no compiled record names it. */
export const EXHAUST_TEXTURE = "/textures/oolite-exhaust-blur.png";

/** What the compiled catalogue and its GLBs must give, sorted. */
const EXPECTED_PATHS: readonly string[] = [
  "/models/ecm-proof-missile.glb",
  "/models/missile.glb",
  EXHAUST_TEXTURE,
  "/textures/oolite_missile_diffuse.webp",
  "/textures/oolite_missile_diffuse_emissive.png",
  "/textures/oolite_missile_hardhead_diffuse.webp",
  "/textures/oolite_missile_hardhead_diffuse_emissive.png",
].sort();

/**
 * The URL paths of both missile GLBs (`ships-missiles.json`), of every texture
 * those GLBs reference (read from each GLB's JSON chunk: length at byte 12, text
 * from byte 20) and of the exhaust texture, sorted.
 *
 * @throws {Error} when the list is not the seven expected paths, or when one of
 * them has no file under `public/`: a check against a wrong or empty list would
 * pass without measuring anything.
 */
export function missileAssetPaths(): readonly string[] {
  const root = process.cwd();
  const records = JSON.parse(
    readFileSync(
      join(root, "src", "content", "generated", "ships-missiles.json"),
      "utf8",
    ),
  ) as readonly { readonly glb: string }[];
  const found = new Set<string>([EXHAUST_TEXTURE]);
  for (const record of records) {
    const glbUrl = new URL(`/${record.glb}`, "http://localhost");
    found.add(glbUrl.pathname);
    const bytes = readFileSync(join(root, "public", record.glb));
    const jsonLength = bytes.readUInt32LE(12);
    const json = JSON.parse(
      bytes.subarray(20, 20 + jsonLength).toString("utf8"),
    ) as { readonly images?: readonly { readonly uri: string }[] };
    for (const image of json.images ?? []) {
      found.add(new URL(image.uri, glbUrl).pathname);
    }
  }
  const paths = [...found].sort();
  if (paths.join("\n") !== EXPECTED_PATHS.join("\n")) {
    throw new Error(
      `the missile asset paths changed: expected ${EXPECTED_PATHS.join(", ")}, found ${paths.join(", ")}`,
    );
  }
  const missing = paths.filter(
    (path) => !existsSync(join(root, "public", path)),
  );
  if (missing.length > 0) {
    throw new Error(`missile assets missing in public/: ${missing.join(", ")}`);
  }
  return paths;
}

// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The explosion settings compiler (DATA-16, D16-22).
 *
 * The default ship explosion and the wreckage cloud (compiled for Phase 29,
 * plan 27-09) are compiled from the vendored plist, with Oolite's defaults for
 * absent keys (`OOExplosionCloudEntity.m:34-38, 70-88`) checked on
 * hand-written entries, and compared with the committed generated file so a
 * drift in either fails.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { isContentError } from "../content-error.js";
import type { ContentError } from "../content-error.js";
import { parseOpenStep } from "../openstep/parser.js";
import {
  EXPLOSIONS_PATH,
  EXPLOSIONS_SOURCE_FILE,
  EXPLOSION_KEYS,
  compileExplosions,
  emitExplosions,
} from "./explosions.js";
import { PARTICLE_TEXTURES } from "./textures.js";

const REPO = new URL("../../../", import.meta.url);

function readText(relative: string): string {
  return readFileSync(new URL(relative, REPO), "utf8");
}

const vendored = parseOpenStep(
  readText(EXPLOSIONS_SOURCE_FILE),
  EXPLOSIONS_SOURCE_FILE,
);

/**
 * A plist holding the default key with the given body and empty wreckage and
 * fragment entries (every compiled key must be present).
 */
function withDefault(body: string): ReturnType<typeof parseOpenStep> {
  return parseOpenStep(
    `{ "oolite-default-ship-explosion" = { ${body} }; "oolite-wreckage-explosion" = { }; ` +
      `"oolite-fragment-explosion" = { }; "oolite-fragment-explosion-b" = { }; }`,
    "test.plist",
  );
}

/** Oolite's defaults for every key (`OOExplosionCloudEntity.m:34-38, 70-88`). */
const ALL_DEFAULTS = {
  alpha: Math.fround(0.85),
  colorOrder: "rgb",
  count: 25,
  // kExplosionCloudDuration, read with oo_doubleForKey.
  duration: 0.9,
  growthRate: 1.5,
  size: 2.5,
  spread: 1,
  brightness: 1,
  texture: "oolite-particle-cloud2.png",
};

function caught(run: () => unknown): ContentError {
  try {
    run();
  } catch (error) {
    if (isContentError(error)) return error;
    throw error;
  }
  throw new Error("expected a content error");
}

describe("compileExplosions", () => {
  it("compiles the default ship explosion, the wreckage cloud and the two fragment settings from the vendored plist", () => {
    expect(EXPLOSION_KEYS).toEqual([
      "oolite-default-ship-explosion",
      "oolite-wreckage-explosion",
      "oolite-fragment-explosion",
      "oolite-fragment-explosion-b",
    ]);
    expect(compileExplosions(vendored)).toEqual([
      {
        key: "oolite-default-ship-explosion",
        alpha: Math.fround(0.85),
        colorOrder: "rgb",
        count: 25,
        duration: 1.5,
        growthRate: 1.5,
        size: 2.5,
        // Absent from the entry: OOExplosionCloudEntity.m:81-86 defaults.
        spread: 1,
        brightness: 1,
        texture: "oolite-particle-cloud2.png",
      },
      // explosions.plist lines 14-22, the slower clouds of fragment
      // explosions; spread and brightness are absent and take the defaults.
      {
        key: "oolite-wreckage-explosion",
        alpha: Math.fround(0.85),
        colorOrder: "rgb",
        count: 10,
        duration: 4.5,
        growthRate: Math.fround(0.6),
        size: 2.5,
        spread: 1,
        brightness: 1,
        texture: "oolite-particle-cloud2.png",
      },
      // explosions.plist lines 24-33, the fragments of the wreck models
      // (plan 32-01, D-07); brightness is absent and takes the default.
      {
        key: "oolite-fragment-explosion",
        alpha: Math.fround(0.25),
        colorOrder: "rgb",
        count: 5,
        duration: 1.85,
        growthRate: 7,
        size: 1,
        spread: Math.fround(0.3),
        brightness: 1,
        texture: "oolite-particle-fragments.png",
      },
      // explosions.plist lines 35-43; spread and brightness are absent.
      {
        key: "oolite-fragment-explosion-b",
        alpha: Math.fround(0.25),
        colorOrder: "rgb",
        count: 5,
        duration: 1.75,
        growthRate: 5,
        size: 1,
        spread: 1,
        brightness: 1,
        texture: "oolite-particle-fragments2.png",
      },
    ]);
  });

  it("takes Oolite's default for every absent key", () => {
    expect(compileExplosions(withDefault(""))).toEqual([
      { key: "oolite-default-ship-explosion", ...ALL_DEFAULTS },
      { key: "oolite-wreckage-explosion", ...ALL_DEFAULTS },
      { key: "oolite-fragment-explosion", ...ALL_DEFAULTS },
      { key: "oolite-fragment-explosion-b", ...ALL_DEFAULTS },
    ]);
  });

  it("stores the float keys as float32 and keeps the authored duration", () => {
    const [record] = compileExplosions(
      withDefault(
        "alpha = 0.3; growth_rate = 0.6; size = 1.1; spread = 0.3; brightness = 2.2; duration = 0.1;",
      ),
    );
    expect(record).toMatchObject({
      alpha: Math.fround(0.3),
      growthRate: Math.fround(0.6),
      size: Math.fround(1.1),
      spread: Math.fround(0.3),
      brightness: Math.fround(2.2),
      duration: 0.1,
    });
  });

  it("raises a brightness below 1 to 1 (OOExplosionCloudEntity.m:82-83)", () => {
    const [record] = compileExplosions(withDefault("brightness = 0.25;"));
    expect(record?.brightness).toBe(1);
  });

  it("only ever names a shipped particle texture", () => {
    for (const record of compileExplosions(vendored)) {
      expect(PARTICLE_TEXTURES).toContain(record.texture);
    }
    const error = caught(() =>
      compileExplosions(withDefault('texture = "oolite-particle-flash2.png";')),
    );
    expect(error.code).toBe("SCHEMA");
    expect(error.message).toContain("oolite-default-ship-explosion.texture");
  });

  it("fails as a SCHEMA error naming a missing entry", () => {
    const error = caught(() =>
      compileExplosions(parseOpenStep("{ }", "empty.plist")),
    );
    expect(error.code).toBe("SCHEMA");
    expect(error.message).toContain("oolite-default-ship-explosion");
  });

  it("fails as a SCHEMA error naming a missing wreckage entry", () => {
    const error = caught(() =>
      compileExplosions(
        parseOpenStep(
          '{ "oolite-default-ship-explosion" = { }; }',
          "test.plist",
        ),
      ),
    );
    expect(error.code).toBe("SCHEMA");
    expect(error.message).toContain("oolite-wreckage-explosion");
  });

  it.each([
    ["alpha = 1.5;", "alpha"],
    ['color_order = "rgba";', "color_order"],
    ["count = 26;", "count"],
    ["count = 0;", "count"],
    ["count = 2.5;", "count"],
    ["duration = 0;", "duration"],
    ["size = -1;", "size"],
    ['texture = "../oolite-particle-cloud2.png";', "texture"],
    ['alpha = "high";', "alpha"],
    ["texture = 3;", "texture"],
  ])("fails %s as a SCHEMA error naming the key and field", (body, field) => {
    const error = caught(() => compileExplosions(withDefault(body)));
    expect(error.code).toBe("SCHEMA");
    expect(error.message).toContain(`oolite-default-ship-explosion.${field}`);
  });

  it("fails when an entry is not a dictionary", () => {
    const error = caught(() =>
      compileExplosions(
        parseOpenStep(
          '{ "oolite-default-ship-explosion" = "cloud"; }',
          "test.plist",
        ),
      ),
    );
    expect(error.code).toBe("SCHEMA");
    expect(error.message).toContain("oolite-default-ship-explosion");
  });
});

describe("emitExplosions", () => {
  it("writes the committed generated file", () => {
    const emitted = emitExplosions(vendored);
    expect(emitted.path).toBe(EXPLOSIONS_PATH);
    expect(Buffer.from(emitted.bytes).toString("utf8")).toBe(
      readText(EXPLOSIONS_PATH),
    );
  });

  it("compiles exactly the four settings, no chunk or spark entry (plan 32-01, D-07)", () => {
    const text = readText(EXPLOSIONS_PATH);
    expect(text).not.toMatch(/oolite-wreckage-chunk|hull-spark/);
    const keys = (JSON.parse(text) as { key: string }[]).map(
      (record) => record.key,
    );
    expect(keys).toEqual([
      "oolite-default-ship-explosion",
      "oolite-wreckage-explosion",
      "oolite-fragment-explosion",
      "oolite-fragment-explosion-b",
    ]);
  });
});

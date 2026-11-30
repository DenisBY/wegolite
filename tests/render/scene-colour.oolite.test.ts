// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The scene-colour capture measured in real Oolite (Phase 22.3 plan 01,
 * WORLD-22 to WORLD-25 and WORLD-27): shape and physical consistency.
 *
 * `tests/fixtures/oolite-reference/scene-colour.json` holds the displayed bytes
 * Oolite 1.93.1-255 drew in the reference container (`tools/oolite-reference/
 * README.md`, section "Scene colour measurement (Phase 22.3)"): a calibration
 * card of known tile bytes, drawn by Oolite with Oren-Nayar at its fallback
 * gloss 0.5, lit at several angles and in its own shade, with bloom as launched
 * and after one F9. Every measured number is a string (`String(value)` as logged,
 * or a reader mean rounded to 4 decimals and printed the same way), so a JSON
 * number anywhere fails the parse.
 *
 * The physical checks hold for any monotone display pipeline, so they catch a
 * mis-parsed fixture (a swapped tile, a swapped pose, a shifted rectangle)
 * without assuming Oolite's model: a shaded tile reads below the same tile lit,
 * and within one pose the grey tiles and the white tile read in byte order on
 * every channel. Coloured tiles are left out of the order check: Oolite's ACES
 * matrices mix channels, so a coloured tile's channel can read below a grey
 * tile with a smaller byte.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";
import { z } from "zod";

/** A measured number: the exact string a JS number prints as. */
const MeasuredNumber = z
  .string()
  .refine(
    (text) => Number.isFinite(Number(text)) && String(Number(text)) === text,
    { message: "not the String(value) of a finite number" },
  );
const Rgb = z.tuple([MeasuredNumber, MeasuredNumber, MeasuredNumber]);
const Rect = z.tuple([
  MeasuredNumber,
  MeasuredNumber,
  MeasuredNumber,
  MeasuredNumber,
]);

const SYSTEM_KEYS = ["lave", "oresri", "isence", "biramabi"] as const;
const TILE_NAMES = [
  "grey-30",
  "grey-87",
  "grey-150",
  "grey-220",
  "red",
  "green",
  "blue",
  "white",
] as const;
/** The grey tiles and white, in byte order: the per-channel order check. */
const ORDERED_TILES = [
  "grey-30",
  "grey-87",
  "grey-150",
  "grey-220",
  "white",
] as const;

const SystemKey = z.enum(SYSTEM_KEYS);
const TileName = z.enum(TILE_NAMES);
const Pass = z.enum(["1", "2"]);
const Bloom = z.enum(["on", "off"]);

const Session = z
  .object({
    name: z.string().min(1),
    system: SystemKey,
    startUtc: z.string().min(1),
    endUtc: z.string().min(1),
    detailLevel: z.enum(["DETAIL_LEVEL_SHADERS", "DETAIL_LEVEL_EXTRAS"]),
    sdrToneMapper: z.literal("OOSDR_TONEMAPPER_ACES"),
    bloomDefault: Bloom,
    renderer: z.string().min(1),
    fovValue: MeasuredNumber,
    accepted: z.string().min(1),
    elapsedSeconds: MeasuredNumber,
    wrapperGitSha: z.string().min(1),
    window: z.string().regex(/^\d+x\d+$/),
    cardSizePx: z.tuple([MeasuredNumber, MeasuredNumber]),
    bloomCheck: z.enum(["passed", "failed", "not-applicable"]),
    bloomCheckPatch: z.string().min(1),
    bloomCheckDelta: MeasuredNumber,
    records: z.record(z.string(), MeasuredNumber),
  })
  .strict();

const Source = z
  .object({
    oolite: z.string().min(1),
    appimageSha256: z.string().regex(/^[0-9a-f]{64}$/),
    wrapperGitSha: z.string().min(1),
    measured: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    probe: z.string().min(1),
    detailLevel: z.enum(["DETAIL_LEVEL_SHADERS", "DETAIL_LEVEL_EXTRAS"]),
    sdrToneMapper: z.literal("OOSDR_TONEMAPPER_ACES"),
    window: z.string().regex(/^\d+x\d+$/),
    renderer: z.string().min(1),
    saturation: MeasuredNumber,
    bloomDefault: Bloom,
    bloomCheck: z.enum(["passed", "failed", "not-applicable"]),
    ditherMeanLevels: MeasuredNumber,
    devicePixelRatio: MeasuredNumber,
    devicePixelRatioSource: z.string().min(1),
    sessions: z.array(Session).min(1),
    cardForm: z.enum(["textured", "untextured"]),
    cardGloss: MeasuredNumber,
    cardSpecular: z.literal("0, 0, 0"),
    cardGlossCheck: z.enum(["oren-nayar-0.5", "lambert"]),
    cardGlossCheckLevel: MeasuredNumber,
    gammaCorrect: z.enum(["on", "off"]),
    gammaCorrectSource: z.string().min(1),
    note: z.string().includes("outside the repository"),
  })
  .strict();

const CardTile = z
  .object({
    name: TileName,
    rect: Rect,
    mean: Rgb,
    sd: Rgb,
    ndotv: MeasuredNumber,
    centre: Rgb,
  })
  .strict();

const Card = z
  .object({
    system: SystemKey,
    pose: z.string().regex(/^card-(\d\.\d\d|shade)$/),
    pass: Pass,
    bloom: Bloom,
    ndotl: MeasuredNumber,
    serial: MeasuredNumber,
    tiles: z.array(CardTile).length(TILE_NAMES.length),
  })
  .strict();

/** A lobe patch of the white-specular card (no diffuse term: Fresnel 1, kD 0). */
const Specular = z
  .object({
    system: SystemKey,
    pose: z.string().regex(/^spec-\d\d$/),
    pass: Pass,
    bloom: Bloom,
    serial: MeasuredNumber,
    ndotl: MeasuredNumber,
    ndotv: MeasuredNumber,
    halfAngleDeg: MeasuredNumber,
    mirrorOffsetDeg: MeasuredNumber,
    rect: Rect,
    mean: Rgb,
    sd: Rgb,
    saturated: z.enum(["true", "false"]),
  })
  .strict();

/** The lit card poses, by the NdotL their names state, and the shaded pose. */
const LIT_POSES = ["card-0.15", "card-0.40", "card-0.70", "card-1.00"] as const;
const CARD_POSES = [...LIT_POSES, "card-shade"] as const;

/** A lobe channel above this is treated as saturated: it cannot show a tint error. */
const SATURATION_LEVEL = 240;

const Fixture = z
  .object({
    source: Source,
    systems: z.array(
      z
        .object({
          key: SystemKey,
          galaxy: MeasuredNumber,
          id: MeasuredNumber,
          name: z.string().min(1),
          sunColor: Rgb,
          ambientLevel: MeasuredNumber,
          loggedSunColor: Rgb,
          loggedAmbientLevel: MeasuredNumber,
        })
        .strict(),
    ),
    tiles: z.array(
      z
        .object({
          name: TileName,
          byte: Rgb,
          decode: z.enum(["srgb-map", "none"]),
        })
        .strict(),
    ),
    cards: z.array(Card).min(1),
    specular: z.array(Specular),
    scene: z.tuple([]),
    overlaps: z.tuple([]),
    coronaProfile: z.tuple([]),
    stars: z.tuple([]),
    dust: z.tuple([]),
    flashers: z.tuple([]),
  })
  .strict();

type CardRecord = z.infer<typeof Card>;

const raw: unknown = JSON.parse(
  readFileSync(
    new URL("../fixtures/oolite-reference/scene-colour.json", import.meta.url),
    "utf8",
  ),
);

function channels(rgb: readonly [string, string, string]): number[] {
  return rgb.map(Number);
}

function tileMean(card: CardRecord, name: string): number[] {
  const tile = card.tiles.find((t) => t.name === name);
  if (tile === undefined) throw new Error(`no tile ${name} in ${card.pose}`);
  return channels(tile.mean);
}

describe("scene-colour Oolite capture", () => {
  const fixture = Fixture.parse(raw);

  it("parses: every measured number a String(value) string, every record a known system, tile and pass", () => {
    const systems = new Set(fixture.systems.map((s) => s.key));
    for (const card of fixture.cards) {
      expect(systems.has(card.system)).toBe(true);
      expect(new Set(card.tiles.map((t) => t.name)).size).toBe(
        TILE_NAMES.length,
      );
    }
    expect(fixture.tiles.map((t) => t.name)).toEqual([...TILE_NAMES]);
    // The recorded gloss follows the self-check: 0.5 with Oren-Nayar, 1 with Lambert.
    const { cardGloss, cardGlossCheck } = fixture.source;
    expect([cardGloss, cardGlossCheck]).toSatisfy(
      ([gloss, check]: [string, string]) =>
        (gloss === "0.5" && check === "oren-nayar-0.5") ||
        (gloss === "1" && check === "lambert"),
    );
  });

  it("reads every shaded tile below the same tile lit, per system, bloom state and channel", () => {
    let compared = 0;
    for (const shade of fixture.cards.filter((c) => c.pose === "card-shade")) {
      const litPoses = fixture.cards.filter(
        (c) =>
          c.system === shade.system &&
          c.bloom === shade.bloom &&
          c.pose !== "card-shade",
      );
      expect(litPoses.length).toBeGreaterThan(0);
      for (const lit of litPoses) {
        for (const name of TILE_NAMES) {
          const dark = tileMean(shade, name);
          const bright = tileMean(lit, name);
          dark.forEach((value, c) => {
            expect(
              value,
              `${shade.system} ${name} ${lit.pose} ch${c}`,
            ).toBeLessThan(bright[c] ?? Number.NaN);
          });
          compared += 1;
        }
      }
    }
    expect(compared).toBeGreaterThan(0);
  });

  it("reads the grey tiles and white in byte order on every channel within each pose", () => {
    for (const card of fixture.cards) {
      for (let i = 1; i < ORDERED_TILES.length; i += 1) {
        const lower = tileMean(card, ORDERED_TILES[i - 1] ?? "");
        const higher = tileMean(card, ORDERED_TILES[i] ?? "");
        lower.forEach((value, c) => {
          expect(
            value,
            `${card.system} ${card.pose} pass ${card.pass} ${ORDERED_TILES[i - 1]} < ${ORDERED_TILES[i]} ch${c}`,
          ).toBeLessThan(higher[c] ?? Number.NaN);
        });
      }
    }
  });

  it("has every system's five card poses in both passes, the lit ones at the NdotL their names state", () => {
    for (const system of SYSTEM_KEYS) {
      for (const pose of CARD_POSES) {
        for (const pass of ["1", "2"] as const) {
          const records = fixture.cards.filter(
            (c) => c.system === system && c.pose === pose && c.pass === pass,
          );
          expect(records, `${system} ${pose} pass ${pass}`).toHaveLength(1);
        }
      }
    }
    for (const card of fixture.cards.filter((c) => c.pose !== "card-shade")) {
      const stated = Number(card.pose.slice("card-".length));
      expect(
        Math.abs(Number(card.ndotl) - stated),
        `${card.system} ${card.pose} logged ${card.ndotl}`,
      ).toBeLessThanOrEqual(0.02);
    }
  });

  it("has one record per (system, pose, pass, tile)", () => {
    const keys = fixture.cards.flatMap((c) =>
      c.tiles.map((t) => `${c.system}|${c.pose}|${c.pass}|${t.name}`),
    );
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("never reads a bloom-off tile darker at a larger NdotL, per system, tile and channel", () => {
    for (const system of SYSTEM_KEYS) {
      const off = LIT_POSES.map((pose) =>
        fixture.cards.find(
          (c) => c.system === system && c.pose === pose && c.bloom === "off",
        ),
      );
      for (const name of TILE_NAMES) {
        for (let i = 1; i < off.length; i += 1) {
          const lower = off[i - 1];
          const higher = off[i];
          if (lower === undefined || higher === undefined) {
            throw new Error(`${system}: missing bloom-off ${LIT_POSES[i]}`);
          }
          const a = tileMean(lower, name);
          const b = tileMean(higher, name);
          a.forEach((value, c) => {
            expect(
              value,
              `${system} ${name} ${lower.pose} <= ${higher.pose} ch${c}`,
            ).toBeLessThanOrEqual(b[c] ?? Number.NaN);
          });
        }
      }
    }
  });

  it("holds Biramabi's specular lobe at several mirror offsets in both passes, two or more bloom-off patches unsaturated", () => {
    const lobes = fixture.specular.filter((s) => s.system === "biramabi");
    const poses = new Set(lobes.map((s) => s.pose));
    expect(poses.size).toBeGreaterThanOrEqual(4);
    for (const pose of poses) {
      expect(
        new Set(lobes.filter((s) => s.pose === pose).map((s) => s.pass)),
        pose,
      ).toEqual(new Set(["1", "2"]));
    }
    for (const lobe of lobes) {
      const saturated = channels(lobe.mean).some((v) => v > SATURATION_LEVEL);
      expect(lobe.saturated, `${lobe.pose} pass ${lobe.pass}`).toBe(
        String(saturated),
      );
    }
    const unsaturatedOff = lobes.filter(
      (s) => s.bloom === "off" && s.saturated === "false",
    );
    expect(unsaturatedOff.length).toBeGreaterThanOrEqual(2);
  });
});

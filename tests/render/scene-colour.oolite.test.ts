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
 *
 * The source block carries the placement audit of the Phase 22.3 UAT
 * (`source.placementAudit`, G-22.3-2): the records whose reader rectangle or
 * pixel sits on the wrong thing, the doubtful ones and flasher A's true peak.
 * Its misplaced records stay unchanged until the todo
 * `2026-12-01-scene-colour-capture-placement` corrects them, and
 * `tests/guards/scene-colour-capture-tripwire.test.ts` keeps every other file
 * from reading them.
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

/** The record arrays a misplaced entry can name. */
const MisplacedRecords = z.enum(["scene", "flashers", "overlaps", "dust"]);

/** The Phase 22.3 UAT placement audit (G-22.3-2): notes only, no record value. */
const PlacementAudit = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    origin: z.string().min(1),
    rule: z.string().min(1),
    misplaced: z
      .array(
        z
          .object({
            records: MisplacedRecords,
            system: SystemKey,
            /** The record's point, or its pose for dust. */
            name: z.string().min(1).optional(),
            pass: Pass.optional(),
            why: z.string().min(1),
          })
          .strict(),
      )
      .min(1),
    doubtful: z.array(z.string().min(1)).min(1),
    flasherA: z.string().min(1),
    captures: z.string().includes("outside the repository"),
  })
  .strict();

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
    /** A card session's card, in pixels (absent in a scene-only session). */
    cardSizePx: z.tuple([MeasuredNumber, MeasuredNumber]).optional(),
    bloomCheck: z.enum(["passed", "failed", "not-applicable"]),
    bloomCheckPatch: z.string().min(1),
    bloomCheckDelta: MeasuredNumber,
    records: z.record(z.string(), MeasuredNumber),
    /** The probe's GLARE lines: the filter read, set to 1 for sun-close, restored. */
    glareLog: z.array(z.string().startsWith("GLARE ")).optional(),
    /**
     * Per pass: the sun-close camera distance, limb and corona band in pixels.
     * `limbPxPredicted` (`f d / (d^2 - 1)`) and `bandSpanPx` (ring 4 less the
     * limb) are ON-AXIS projections, kept as the record of what plan
     * 22.3-01's reader computed (decision D3, debug session
     * sun-corona-dimmer-than-oolite): the shot's sun is 200 px right of the
     * window centre, where Oolite's eye-facing billboard is stretched, so the
     * measured 181 px against the predicted 171.183 px is that perspective,
     * not a saturated inner corona. Do not read ring radii from them;
     * `tests/render/sun.test.ts` (`ringRadiusAt`) does it from the pose.
     */
    sunClose: z
      .array(
        z.record(z.string(), z.union([z.string(), z.array(MeasuredNumber)])),
      )
      .optional(),
    /** What the reader found and left out (dust counts per pose and pass). */
    readerNotes: z.array(z.string()).optional(),
    /** The dust shot pairs the reader used (a pair whose shot fell into the next pose is left out). */
    dustPairs: z.array(z.string()).optional(),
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
    placementAudit: PlacementAudit,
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

/** Pose geometry: names and enums as strings, every number a string, vectors as string arrays. */
const Geometry = z.record(
  z.string(),
  z.union([z.string(), z.array(MeasuredNumber)]),
);

const ScenePoint = z
  .object({
    system: SystemKey,
    point: z.string().min(1),
    pass: Pass,
    bloom: Bloom,
    serial: MeasuredNumber,
    rect: Rect,
    mean: Rgb,
    sd: Rgb,
    geometry: Geometry,
  })
  .strict();

/**
 * A 5 x 5 patch of the sun-close corona band. `radiusSun` is the ring radius
 * plan 22.3-01's reader aimed at (Oolite's ring radii without their radius
 * noise, 1 + w/15, 1 + w/3 and 1 + w/1.5 with w = 8 x corona_flare, and the
 * midpoints between them) and `radiusPx` its ON-AXIS projection
 * `f rho d / (d^2 - rho^2)` from the sun's projected centre; the
 * `sun-corona` scene point's `geometry.radiusSun` is the same reading. The
 * shot's sun is 200 px off the view axis, so the patch's true ring radius is
 * 4 to 5 % smaller (Lave's "ring2" lies at 1.025, not 1.076). The fields stay
 * as the record of what the reader computed (decision D3, debug session
 * sun-corona-dimmer-than-oolite); never use `radiusSun` as a ring radius.
 * `tests/render/sun.test.ts` takes each pixel's ring radius from the pose
 * (`ringRadiusAt`) and checks that `radiusSun` stays the on-axis reading.
 */
const CoronaPatch = z
  .object({
    system: SystemKey,
    pass: Pass,
    bloom: Bloom,
    ring: z.enum(["ring1", "ring1-2", "ring2", "ring2-3", "ring3"]),
    radiusPx: MeasuredNumber,
    radiusSun: MeasuredNumber,
    rect: Rect,
    mean: Rgb,
    sd: Rgb,
  })
  .strict();

const Star = z
  .object({
    system: SystemKey,
    shot: z.literal("planet"),
    pass: Pass,
    bloom: Bloom,
    pixel: z.tuple([MeasuredNumber, MeasuredNumber]),
    peak: Rgb,
    max3x3: Rgb,
    around: Rgb,
  })
  .strict();

const DustMote = z
  .object({
    system: SystemKey,
    pose: z.enum(["dust-black", "dust-card"]),
    background: z.enum(["black", "card"]),
    pass: Pass,
    bloom: Bloom,
    shot: MeasuredNumber,
    pixel: z.tuple([MeasuredNumber, MeasuredNumber]),
    peak: Rgb,
    around: Rgb,
    sunlit: z.enum(["true", "false"]),
  })
  .strict();

const FlasherPeak = z
  .object({
    system: SystemKey,
    shot: MeasuredNumber,
    pass: Pass,
    bloom: Bloom,
    serial: MeasuredNumber,
    pixel: z.tuple([MeasuredNumber, MeasuredNumber]),
    peak: Rgb,
    capturedAt: z.string().min(1),
    projected: z.tuple([MeasuredNumber, MeasuredNumber]),
  })
  .strict();

/** The scene points every system has, in both passes (planet-cloud is Lave's and Biramabi's only). */
const SCENE_POINTS = [
  "coriolis-lit",
  "coriolis-shaded",
  "planet-land",
  "planet-sea",
  "planet-polar",
  "planet-terminator",
  "planet-night",
  "sun-disc",
  "sun-corona",
  "sun-glare-ref",
  "sun-surround",
] as const;
const CLOUD_SYSTEMS = ["lave", "biramabi"] as const;
const OVERLAP_POINTS = {
  lave: ["overlap-flasher-hull", "overlap-limb-planet", "overlap-limb-space"],
  biramabi: ["overlap-limb-planet", "overlap-limb-space"],
} as const;
const RECORD_ARRAYS = [
  "cards",
  "specular",
  "scene",
  "overlaps",
  "coronaProfile",
  "stars",
  "dust",
  "flashers",
] as const;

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
    scene: z.array(ScenePoint),
    overlaps: z.array(ScenePoint),
    coronaProfile: z.array(CoronaPatch),
    stars: z.array(Star),
    dust: z.array(DustMote),
    flashers: z.array(FlasherPeak),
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

  it("has every system's Coriolis, planet and sun points in both passes, and Lave's and Biramabi's cloud", () => {
    for (const system of SYSTEM_KEYS) {
      for (const point of SCENE_POINTS) {
        const passes = new Set(
          fixture.scene
            .filter((s) => s.system === system && s.point === point)
            .map((s) => s.pass),
        );
        expect(passes, `${system} ${point}`).toEqual(new Set(["1", "2"]));
      }
    }
    // Plan 22.3-11's three-model vote (2026-11-30) found that the
    // `planet-cloud` rects are not cloud: plan 22.3-01 picked them by look, and
    // both sit on land (Biramabi's (368, 542) on a teal island, Lave's
    // (404, 338) on pale land). They stay in the fixture as plan 22.3-01's
    // record and are read as terrain; the polar cloud is the `planet-polar`
    // patch (FIDELITY E-238 and E-244).
    const cloudy = new Set(
      fixture.scene
        .filter((s) => s.point === "planet-cloud")
        .map((s) => s.system),
    );
    expect(cloudy).toEqual(new Set(CLOUD_SYSTEMS));
  });

  it("has five corona-profile patches per system and pass, ring 1 to ring 3 outward", () => {
    for (const system of SYSTEM_KEYS) {
      for (const pass of ["1", "2"] as const) {
        const rings = fixture.coronaProfile.filter(
          (c) => c.system === system && c.pass === pass,
        );
        expect(rings, `${system} pass ${pass}`).toHaveLength(5);
        // The on-axis `radiusSun` (see `CoronaPatch`) orders the patches as
        // their true ring radii do, since all five lie on one ray from the
        // sun's centre; it does not give those radii.
        const radii = rings.map((c) => Number(c.radiusSun));
        expect(radii).toEqual([...radii].sort((a, b) => a - b));
      }
    }
  });

  it("counts every session's records, and the counts sum to the fixture's arrays", () => {
    const totals = new Map<string, number>();
    for (const session of fixture.source.sessions) {
      const counts = Object.values(session.records).map(Number);
      expect(counts.length, session.name).toBeGreaterThan(0);
      expect(Math.min(...counts), session.name).toBeGreaterThan(0);
      for (const [key, count] of Object.entries(session.records)) {
        totals.set(key, (totals.get(key) ?? 0) + Number(count));
      }
    }
    for (const key of RECORD_ARRAYS) {
      expect(totals.get(key) ?? 0, key).toBe(fixture[key].length);
    }
  });

  it("reads each system's bloom-off shaded Coriolis face below its lit face on every channel", () => {
    for (const system of SYSTEM_KEYS) {
      const face = (point: string): number[] => {
        const found = fixture.scene.find(
          (s) => s.system === system && s.point === point && s.bloom === "off",
        );
        if (found === undefined)
          throw new Error(`${system}: no bloom-off ${point}`);
        return channels(found.mean);
      };
      const lit = face("coriolis-lit");
      face("coriolis-shaded").forEach((value, c) => {
        expect(value, `${system} ch${c}`).toBeLessThan(lit[c] ?? Number.NaN);
      });
    }
  });

  it("holds the overlap points in both passes", () => {
    for (const [system, points] of Object.entries(OVERLAP_POINTS)) {
      for (const point of points) {
        const passes = new Set(
          fixture.overlaps
            .filter((o) => o.system === system && o.point === point)
            .map((o) => o.pass),
        );
        expect(passes, `${system} ${point}`).toEqual(new Set(["1", "2"]));
      }
    }
  });

  it("resolves every misplaced entry of the placement audit to the records it names", () => {
    // The audit's own counts (Phase 22.3 UAT, G-22.3-2): one bloom-on record
    // per scene entry, Lave's 8 flasher-over-hull patches, its one dust-card
    // mote and its 16 flasher peaks.
    const { misplaced } = fixture.source.placementAudit;
    const kinds = misplaced.map((entry) => entry.records);
    expect(kinds.filter((kind) => kind === "scene")).toHaveLength(5);
    for (const kind of ["flashers", "overlaps", "dust"] as const) {
      expect(
        kinds.filter((k) => k === kind),
        kind,
      ).toHaveLength(1);
    }
    for (const entry of misplaced) {
      const label = `${entry.records} ${entry.system} ${entry.name ?? "-"} ${entry.pass ?? "-"}`;
      const matchesPass = (pass: string): boolean =>
        entry.pass === undefined || pass === entry.pass;
      switch (entry.records) {
        case "scene": {
          expect(entry.pass, label).toBe("1");
          const found = fixture.scene.filter(
            (r) =>
              r.system === entry.system &&
              r.point === entry.name &&
              matchesPass(r.pass),
          );
          expect(found, label).toHaveLength(1);
          expect(found[0]?.bloom, label).toBe("on");
          break;
        }
        case "overlaps": {
          const found = fixture.overlaps.filter(
            (r) =>
              r.system === entry.system &&
              r.point === entry.name &&
              matchesPass(r.pass),
          );
          expect(entry.system, label).toBe("lave");
          expect(entry.name, label).toBe("overlap-flasher-hull");
          expect(found, label).toHaveLength(8);
          break;
        }
        case "dust": {
          const found = fixture.dust.filter(
            (r) =>
              r.system === entry.system &&
              r.pose === entry.name &&
              matchesPass(r.pass),
          );
          expect(entry.system, label).toBe("lave");
          expect(entry.name, label).toBe("dust-card");
          expect(found, label).toHaveLength(1);
          break;
        }
        case "flashers": {
          const found = fixture.flashers.filter(
            (r) => r.system === entry.system && matchesPass(r.pass),
          );
          expect(entry.system, label).toBe("lave");
          expect(found, label).toHaveLength(16);
          break;
        }
        default: {
          const _exhaustive: never = entry.records;
          throw new Error(`unknown records ${String(_exhaustive)}`);
        }
      }
    }
  });

  it("checks the F9 bloom toggle in every session whose bloom starts on", () => {
    for (const session of fixture.source.sessions) {
      if (session.bloomDefault === "on") {
        expect(session.bloomCheck, session.name).toBe("passed");
      }
    }
    expect(fixture.source.bloomCheck).not.toBe("failed");
  });
});

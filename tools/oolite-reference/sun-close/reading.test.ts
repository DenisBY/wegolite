// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The reader of the close-range sun captures on images whose content is
 * known (Phase 28 plan 01, D-09): synthetic windows built here with the
 * projection written out again (focal length 640 / tan(28.6 deg), principal
 * point the window's centre, pixel centres at +0.5), so a wrong angle, bin,
 * median, mask or statistic in `reading.ts` shows before any capture is read.
 */

import { readFileSync } from "node:fs";

import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { SystemSchema } from "../../../src/content/schemas/system.js";
import { sunDiscColour } from "../../../src/render/bodies/sun.js";
import {
  DITHER_MEAN_LEVELS,
  ooliteHdrForLevel,
  ooliteLevelOfHdr,
} from "../../../src/render/oolite-output.js";
import { createRanrot } from "../../../src/sim/economy/ranrot.js";

import {
  amplitudeVerdict,
  artefactCandidates,
  azimuthDegrees,
  backgroundHdr,
  bandBinBound,
  directionAtAngles,
  discEdge,
  e8CellRays,
  e8DroppedBins,
  ensembleMemberSeed,
  fitScale,
  frameProfile,
  kNodeWeights,
  meanRingRadii,
  parsePoseLine,
  poseCells,
  poseCoverage,
  poseProfile,
  rayAngleDegrees,
  ringAngleDegrees,
  starGlareCheck,
  SUN_CLOSE_RULE,
  SUN_CLOSE_VIEW,
  windowMedian,
  windowPixelsBeyond,
  type CapturedPose,
  type CaptureImage,
  type FrameProfile,
  type PoseCells,
  type Vec3,
} from "./reading.js";

const WIDTH = 1280;
const HEIGHT = 720;
const DEGREE = Math.PI / 180;
/** The focal length in pixels, written out from fovValue 57.2 and the half-width 640. */
const FOCAL_PX = 640 / Math.tan(28.6 * DEGREE);

/**
 * The POSE line of `lave-3R-axis` as session lave-1 logged it on 2026-12-15
 * (run oolite-sun-close-lave-1-try1; numbers only).
 */
const REAL_POSE_LINE =
  "06:24:13.631 [wegolite-sun-close]: POSE serial=1 name=lave-3R-axis eyeRadii=3 hold=60 clock=33.20994710922241 frames=475 eye=-564256.0737675807,-245271.9932172731,670634.5915809355 ship=-564226.7327282509,-245267.06258705113,670623.2622065551 sun=-783274.8086357117,-340475.50834178925,755203.6722278595 right=0.36020737886428833,0,0.9328722357749939 up=-0.35055720806121826,0.9267078042030334,0.13535967469215393 forward=-0.8644999861717224,-0.37578263878822327,0.33380699157714844 viewOffset=0,7.25,31 planet=0,0,452760 planetRadius=41160 station=-49474.3203125,60752.15625,427652.3984375 stationRadius=779.3702392578125";

const galaxy0 = z
  .array(SystemSchema)
  .parse(
    JSON.parse(
      readFileSync(
        new URL(
          "../../../src/content/generated/systems/g0.json",
          import.meta.url,
        ),
        "utf8",
      ),
    ),
  );

/** The three captured systems, from the compiled galaxy-0 records. */
const SYSTEMS = {
  lave: systemById(7),
  oresri: systemById(43),
  isence: systemById(35),
} as const;

/**
 * The capture table (28-01-PLAN.md Task 2): name, system, eye distance in sun
 * radii, the sun's off-axis angle and the direction it is displaced to in the
 * window ("a" is +x, 0 degrees; "b" the upper left, 135 degrees).
 */
const BAND_POSES = [
  ["lave-2R-off25a", "lave", 2, 25, 0],
  ["lave-2R-off25b", "lave", 2, 25, 135],
  ["lave-3R-axis", "lave", 3, 0, 0],
  ["lave-3R-off20a", "lave", 3, 20, 0],
  ["lave-3R-off25b", "lave", 3, 25, 135],
  ["lave-4R-axis", "lave", 4, 0, 0],
  ["lave-4R-off20a", "lave", 4, 20, 0],
  ["lave-4R-off25b", "lave", 4, 25, 135],
  ["oresri-1p5R-side80", "oresri", 1.5, 80, 0],
  ["oresri-2p1R-off40a", "oresri", 2.1, 40, 0],
  ["oresri-3R-off20a", "oresri", 3, 20, 0],
  ["isence-2R-off25a", "isence", 2, 25, 0],
  ["isence-3R-off20a", "isence", 3, 20, 0],
] as const;

describe("SUN_CLOSE_VIEW", () => {
  it("should derive the focal length from the horizontal field of view", () => {
    expect(SUN_CLOSE_VIEW.focalLengthPx).toBeCloseTo(FOCAL_PX, 9);
    expect(SUN_CLOSE_VIEW.focalLengthPx).toBeCloseTo(1173.843, 3);
    expect(SUN_CLOSE_VIEW.principalPoint).toEqual([640, 360]);
  });
});

describe("rayAngleDegrees", () => {
  it("should read 10 degrees at the pixel distance f tan(10 deg) from an on-axis sun", () => {
    const pose = onAxisPose(3);
    const offset = FOCAL_PX * Math.tan(10 * DEGREE);

    expect(rayAngleDegrees(pose, [640 + offset, 360])).toBeCloseTo(10, 9);
    expect(rayAngleDegrees(pose, [640, 360 - offset])).toBeCloseTo(10, 9);
  });

  it("should always be 0 at the projected sun centre and grow along any screen ray leaving it", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 60, noNaN: true }),
        fc.double({ min: 0, max: 360, noNaN: true }),
        fc.double({ min: 0, max: 360, noNaN: true }),
        fc.double({ min: 1, max: 1000, noNaN: true }),
        fc.double({ min: 1, max: 1000, noNaN: true }),
        (offAxis, displacement, heading, near, further) => {
          // Arrange: a sun `offAxis` degrees off the view axis, displaced toward `displacement`.
          const tangent = Math.tan(offAxis * DEGREE);
          const pose = poseLookingAlongZ([
            tangent * Math.cos(displacement * DEGREE),
            tangent * Math.sin(displacement * DEGREE),
            1,
          ]);
          const centre = [
            640 + FOCAL_PX * tangent * Math.cos(displacement * DEGREE),
            360 - FOCAL_PX * tangent * Math.sin(displacement * DEGREE),
          ] as const;
          const along = (pixels: number) =>
            [
              centre[0] + pixels * Math.cos(heading * DEGREE),
              centre[1] + pixels * Math.sin(heading * DEGREE),
            ] as const;

          // Act
          const atCentre = rayAngleDegrees(pose, centre);
          const atNear = rayAngleDegrees(pose, along(near));
          const atFurther = rayAngleDegrees(pose, along(near + further));

          // Assert
          expect(atCentre).toBeLessThan(1e-6);
          expect(atNear).toBeGreaterThan(atCentre);
          expect(atFurther).toBeGreaterThan(atNear);
        },
      ),
    );
  });
});

describe("azimuthDegrees", () => {
  it("should count from the camera's up toward its right about an on-axis sun", () => {
    const pose = onAxisPose(3);

    expect(azimuthDegrees(pose, [640, 260])).toBeCloseTo(0, 9);
    expect(azimuthDegrees(pose, [740, 360])).toBeCloseTo(90, 9);
    expect(azimuthDegrees(pose, [640, 460])).toBeCloseTo(180, 9);
    expect(azimuthDegrees(pose, [540, 360])).toBeCloseTo(270, 9);
  });
});

describe("frameProfile", () => {
  it("should reproduce a radial ramp of 8 levels per degree bin by bin", () => {
    // Arrange: every pixel holds round(8 x theta), so a 0.25-degree bin b holds levels about 2 b + 1.
    const pose = onAxisPose(3);
    const image = imageOf((theta) => Math.min(255, Math.round(8 * theta)));
    const cells = poseCells(pose);

    // Act
    const profile = frameProfile({ image, cells });

    // Assert
    expect(cells.bins.length).toBeGreaterThan(100);
    cells.bins.forEach((bin, index) => {
      const level = profile.binLevels[index];
      expect(level?.[1], `bin ${String(bin.bin)}`).toBeGreaterThanOrEqual(
        Math.min(255, 2 * bin.bin),
      );
      expect(level?.[1], `bin ${String(bin.bin)}`).toBeLessThanOrEqual(
        Math.min(255, 2 * bin.bin + 2),
      );
      expect(level?.[0]).toBe(level?.[1]);
      expect(level?.[2]).toBe(level?.[1]);
    });
  });

  it("should keep a cell's median when one bright speck lies in it", () => {
    // Arrange: a flat sky of level 50 with a 3 x 3 speck of 255 around pixel (1000, 200).
    const pose = onAxisPose(3);
    const cells = poseCells(pose);
    const image = imageOf(() => 50);
    for (let row = 199; row <= 201; row += 1) {
      for (let column = 999; column <= 1001; column += 1) {
        image.data.fill(
          255,
          (row * WIDTH + column) * 4,
          (row * WIDTH + column) * 4 + 3,
        );
      }
    }
    const speckCell = cellIndexOfPixel(cells, 200 * WIDTH + 1000);

    // Act
    const profile = frameProfile({ image, cells });

    // Assert
    expect(speckCell).toBeGreaterThanOrEqual(0);
    expect(profile.cellLevels[speckCell]).toEqual([50, 50, 50]);
  });

  it("should take the median of each channel on its own", () => {
    const pose = onAxisPose(3);
    const cells = poseCells(pose);
    const image = imageOf(() => 0);
    for (let pixel = 0; pixel < WIDTH * HEIGHT; pixel += 1) {
      image.data[pixel * 4] = 10;
      image.data[pixel * 4 + 1] = 20;
      image.data[pixel * 4 + 2] = 30;
    }

    const profile = frameProfile({ image, cells });

    expect(profile.binLevels[40]).toEqual([10, 20, 30]);
  });

  it("should refuse an image that is not the 1280 x 720 window", () => {
    const cells = poseCells(onAxisPose(3));
    const image = {
      width: 640,
      height: 360,
      data: new Uint8Array(640 * 360 * 4),
    };

    expect(() => frameProfile({ image, cells })).toThrow(/1280 x 720/);
  });
});

describe("poseCells", () => {
  it("should count a cell only from 20 pixels and a bin only from 2 counted sectors", () => {
    const cells = poseCells(onAxisPose(3));

    expect(
      cells.cells.every(
        (cell) => cell.pixelCount >= SUN_CLOSE_RULE.MIN_PIXELS_PER_CELL,
      ),
    ).toBe(true);
    expect(
      cells.bins.every((bin) => bin.cells.length >= SUN_CLOSE_RULE.MIN_SECTORS),
    ).toBe(true);
    // The window's corner lies atan(hypot(640, 360) / f) = 32.0 degrees off the axis: no bin beyond it.
    const corner = Math.atan(Math.hypot(640, 360) / FOCAL_PX) / DEGREE;
    expect(Math.max(...cells.bins.map((bin) => bin.bin)) * 0.25).toBeLessThan(
      corner,
    );
  });

  it("should drop the pixels within the planet's angular radius plus 0.5 degrees", () => {
    // Arrange: a planet of angular radius 2 degrees whose centre ray passes 300 px right of the centre.
    const direction: Vec3 = [300 / FOCAL_PX, 0, 1];
    const distance = 1e6;
    const scale = distance / Math.hypot(...direction);
    const eye = onAxisPose(3).eye;
    const pose: CapturedPose = {
      ...onAxisPose(3),
      planet: [
        eye[0] + direction[0] * scale,
        eye[1] + direction[1] * scale,
        eye[2] + direction[2] * scale,
      ],
      planetRadius: distance * Math.sin(2 * DEGREE),
    };
    const pxPerDegree = FOCAL_PX * DEGREE;

    // Act
    const cells = poseCells(pose);
    const unmasked = poseCells(onAxisPose(3));

    // Assert: 2.3 degrees from the centre ray is masked, 2.8 degrees is read.
    const inside = 360 * WIDTH + Math.round(940 - 2.3 * pxPerDegree);
    const outside = 360 * WIDTH + Math.round(940 - 2.8 * pxPerDegree);
    expect(cellIndexOfPixel(unmasked, inside)).toBeGreaterThanOrEqual(0);
    expect(cellIndexOfPixel(cells, 360 * WIDTH + 940)).toBe(-1);
    expect(cellIndexOfPixel(cells, inside)).toBe(-1);
    expect(cellIndexOfPixel(cells, outside)).toBeGreaterThanOrEqual(0);
  });

  it("should drop the pixels within 1 degree of the station-centre ray", () => {
    const direction: Vec3 = [0, 200 / FOCAL_PX, 1];
    const eye = onAxisPose(3).eye;
    const pose: CapturedPose = {
      ...onAxisPose(3),
      station: [eye[0], eye[1] + direction[1] * 1e5, eye[2] + 1e5],
    };
    const pxPerDegree = FOCAL_PX * DEGREE;

    const cells = poseCells(pose);

    expect(cellIndexOfPixel(cells, 160 * WIDTH + 640)).toBe(-1);
    expect(
      cellIndexOfPixel(
        cells,
        Math.round(160 + 0.8 * pxPerDegree) * WIDTH + 640,
      ),
    ).toBe(-1);
    expect(
      cellIndexOfPixel(
        cells,
        Math.round(160 + 1.3 * pxPerDegree) * WIDTH + 640,
      ),
    ).toBeGreaterThanOrEqual(0);
  });
});

describe("discEdge", () => {
  it("should find a disc of known angular radius within 0.05 degrees", () => {
    // Arrange: at 4 radii the analytic edge is atan(4 / 15) = 14.93 degrees; the disc drawn is 0.3 degrees wider.
    const pose = onAxisPose(4);
    const drawn = Math.atan(4 / 15) / DEGREE + 0.3;
    const image = imageOf((theta) => (theta < drawn ? 255 : 100));

    // Act
    const edge = discEdge({ image, pose });

    // Assert
    expect(edge.analyticDegrees).toBeCloseTo(Math.atan(4 / 15) / DEGREE, 9);
    expect(edge.sectors).toHaveLength(24);
    expect(Math.abs((edge.edgeDegrees ?? NaN) - drawn)).toBeLessThan(0.05);
    // 2 px along the radius at 15.2 degrees subtend 2 cos^2(15.2 deg) / f radians.
    expect(edge.toleranceDegrees).toBeCloseTo(
      (2 * Math.cos(drawn * DEGREE) ** 2) / FOCAL_PX / DEGREE,
      3,
    );
  });

  it("should report no edge when the frame holds no step near the analytic angle", () => {
    const edge = discEdge({ image: imageOf(() => 255), pose: onAxisPose(4) });

    expect(edge.edgeDegrees).toBeNull();
    expect(edge.sectors).toHaveLength(0);
  });

  it("should keep only the sectors whose centre line is on the window", () => {
    // At 3 radii the edge is 20.56 degrees, 440 px out: beyond the window's 360 px half-height.
    const pose = onAxisPose(3);
    const drawn = Math.atan(3 / 8) / DEGREE;
    const image = imageOf((theta) => (theta < drawn ? 255 : 100));

    const edge = discEdge({ image, pose });

    expect(edge.sectors.length).toBeGreaterThanOrEqual(2);
    expect(edge.sectors.length).toBeLessThan(24);
    expect(Math.abs((edge.edgeDegrees ?? NaN) - drawn)).toBeLessThan(0.05);
  });
});

describe("windowMedian", () => {
  it("should read the median of the pixels beyond the cut and ignore the ones inside it", () => {
    // Arrange: level 200 inside 20 degrees, 7 beyond, and a few stars of 255 beyond.
    const pose = onAxisPose(3);
    const image = imageOf((theta) => (theta < 20 ? 200 : 7));
    image.data.fill(255, 0, 4 * 50);
    const pixels = windowPixelsBeyond({ pose, minAngleDegrees: 25 });

    // Act
    const median = windowMedian({ image, pixels });

    // Assert
    expect(pixels.length).toBeGreaterThan(1000);
    expect(median).toEqual([7, 7, 7]);
  });

  it("should refuse an empty pixel set", () => {
    expect(() =>
      windowMedian({ image: imageOf(() => 0), pixels: new Uint32Array(0) }),
    ).toThrow(/at least one/);
  });
});

describe("parsePoseLine", () => {
  it("should read a real POSE line of the probe", () => {
    const pose = parsePoseLine(REAL_POSE_LINE);

    expect(pose.serial).toBe(1);
    expect(pose.name).toBe("lave-3R-axis");
    expect(pose.eyeRadii).toBe(3);
    expect(pose.holdSeconds).toBe(60);
    expect(pose.clock).toBe(33.20994710922241);
    expect(pose.frames).toBe(475);
    expect(pose.eye).toEqual([
      -564256.0737675807, -245271.9932172731, 670634.5915809355,
    ]);
    expect(pose.sun).toEqual([
      -783274.8086357117, -340475.50834178925, 755203.6722278595,
    ]);
    expect(pose.viewOffset).toEqual([0, 7.25, 31]);
    expect(pose.planetRadius).toBe(41160);
    expect(pose.stationRadius).toBe(779.3702392578125);
  });

  it("should place the real line's eye 3 sun radii from Lave's sun", () => {
    const pose = parsePoseLine(REAL_POSE_LINE);
    const laveSunRadius = 84449.09375;

    const distance = Math.hypot(
      pose.eye[0] - pose.sun[0],
      pose.eye[1] - pose.sun[1],
      pose.eye[2] - pose.sun[2],
    );

    expect(distance / laveSunRadius).toBeCloseTo(3, 6);
  });

  it("should reject a truncated line", () => {
    const withoutLastField = REAL_POSE_LINE.slice(
      0,
      REAL_POSE_LINE.lastIndexOf(" stationRadius="),
    );
    const cutInsideAVector = REAL_POSE_LINE.slice(
      0,
      REAL_POSE_LINE.indexOf(",-0.37578263878822327"),
    );

    expect(() => parsePoseLine(withoutLastField)).toThrow(/17 fields/);
    expect(() => parsePoseLine(cutInsideAVector)).toThrow();
  });

  it("should reject a line that is not a POSE line", () => {
    expect(() =>
      parsePoseLine(REAL_POSE_LINE.replace("POSE serial", "POSE-END serial")),
    ).toThrow(/not a POSE line/);
  });

  it("should reject a line whose eye is the ship position", () => {
    const ship = /ship=(\S+)/.exec(REAL_POSE_LINE)?.[1] ?? "";
    const line = REAL_POSE_LINE.replace(/eye=\S+/, `eye=${ship}`);

    expect(() => parsePoseLine(line)).toThrow(/ship \+ viewOffset/);
  });

  it("should accept the eye at ship plus the offset in a rotated basis and reject the transposed basis", () => {
    // Arrange: a basis with no axis aligned (rotations of 30, 50 and 70 degrees about x, y and z).
    const basis = rotatedBasis(30, 50, 70);
    const ship: Vec3 = [1000, -2000, 3000];
    const offset: Vec3 = [0, 7.25, 31];
    const eyeIn = (b: readonly [Vec3, Vec3, Vec3]): Vec3 => [
      ship[0] + b[0][0] * offset[0] + b[1][0] * offset[1] + b[2][0] * offset[2],
      ship[1] + b[0][1] * offset[0] + b[1][1] * offset[1] + b[2][1] * offset[2],
      ship[2] + b[0][2] * offset[0] + b[1][2] * offset[1] + b[2][2] * offset[2],
    ];
    const transposed: readonly [Vec3, Vec3, Vec3] = [
      [basis[0][0], basis[1][0], basis[2][0]],
      [basis[0][1], basis[1][1], basis[2][1]],
      [basis[0][2], basis[1][2], basis[2][2]],
    ];
    const lineWithEye = (eye: Vec3): string =>
      `POSE serial=2 name=rotated eyeRadii=3 hold=60 clock=1.5 frames=10 eye=${eye.join(",")} ship=${ship.join(",")} sun=0,0,0 right=${basis[0].join(",")} up=${basis[1].join(",")} forward=${basis[2].join(",")} viewOffset=${offset.join(",")} planet=1,2,3 planetRadius=1 station=4,5,6 stationRadius=1`;

    // Act and assert
    expect(parsePoseLine(lineWithEye(eyeIn(basis))).eye).toEqual(eyeIn(basis));
    expect(() => parsePoseLine(lineWithEye(eyeIn(transposed)))).toThrow(
      /ship \+ viewOffset/,
    );
  });
});

describe("poseProfile", () => {
  it("should give an alternating series the standard error sd / sqrt(N)", () => {
    // Arrange: 16 frames alternating 10 and 12: mean 11, sd sqrt(16 / 15), negative lag-1 correlation.
    const series = Array.from({ length: 16 }, (_, i) =>
      i % 2 === 0 ? 10 : 12,
    );

    // Act
    const statistics = binStatistics([series]);

    // Assert
    expect(statistics.mean).toBeCloseTo(11, 12);
    expect(statistics.sd).toBeCloseTo(Math.sqrt(16 / 15), 12);
    expect(statistics.sessions[0]?.rho1).toBe(0);
    expect(statistics.se).toBeCloseTo(Math.sqrt(16 / 15) / 4, 12);
  });

  it("should widen the standard error of a strongly autocorrelated series", () => {
    // Arrange: the ramp 0..15 has the lag-1 autocorrelation 276.25 / 340 = 0.8125.
    const ramp = Array.from({ length: 16 }, (_, i) => i);
    const sd = Math.sqrt(340 / 15);

    // Act
    const statistics = binStatistics([ramp]);

    // Assert
    expect(statistics.sessions[0]?.rho1).toBeCloseTo(0.8125, 12);
    expect(statistics.se).toBeCloseTo(
      (sd / 4) * Math.sqrt(1.8125 / 0.1875),
      12,
    );
    expect(statistics.se).toBeGreaterThan(3 * (sd / 4));
  });

  it("should cap the lag-1 autocorrelation at 0.9", () => {
    const ramp = Array.from({ length: 200 }, (_, i) => i);

    const statistics = binStatistics([ramp]);

    expect(statistics.sessions[0]?.rho1).toBe(0.9);
    expect(statistics.se).toBeCloseTo(
      (statistics.sd / Math.sqrt(200)) * Math.sqrt(1.9 / 0.1),
      12,
    );
  });

  it("should combine two sessions by frame count", () => {
    // Arrange: 16 frames about 10 and 12 frames about 20, both alternating by 1.
    const first = Array.from({ length: 16 }, (_, i) => (i % 2 === 0 ? 9 : 11));
    const second = Array.from({ length: 12 }, (_, i) =>
      i % 2 === 0 ? 19 : 21,
    );
    const seFirst = Math.sqrt(16 / 15) / Math.sqrt(16);
    const seSecond = Math.sqrt(12 / 11) / Math.sqrt(12);

    // Act
    const statistics = binStatistics([first, second]);

    // Assert
    expect(statistics.n).toBe(28);
    expect(statistics.mean).toBeCloseTo((16 * 10 + 12 * 20) / 28, 12);
    expect(statistics.se).toBeCloseTo(
      Math.sqrt(16 ** 2 * seFirst ** 2 + 12 ** 2 * seSecond ** 2) / 28,
      12,
    );
    expect(statistics.sd).toBeCloseTo(
      Math.sqrt((15 * (16 / 15) + 11 * (12 / 11)) / 26),
      12,
    );
    expect(statistics.sessions.map((session) => session.n)).toEqual([16, 12]);
    expect(statistics.sessions.map((session) => session.mean)).toEqual([
      10, 20,
    ]);
  });

  it("should give a constant series a zero spread and a zero standard error", () => {
    const statistics = binStatistics([Array.from({ length: 16 }, () => 255)]);

    expect(statistics.mean).toBe(255);
    expect(statistics.sd).toBe(0);
    expect(statistics.se).toBe(0);
  });

  it("should run the same statistics on every counted cell", () => {
    const series = Array.from({ length: 16 }, (_, i) =>
      i % 2 === 0 ? 10 : 12,
    );
    const profile = poseProfile({
      cells: ONE_BIN,
      sessions: [series.map((value) => frameOf(value))],
    });

    expect(profile.cells.map((cell) => [cell.bin, cell.sector])).toEqual([
      [40, 3],
      [40, 4],
    ]);
    expect(profile.cells[0]?.statistics[1].mean).toBeCloseTo(11, 12);
    expect(profile.cells[1]?.statistics[1].sd).toBeCloseTo(
      Math.sqrt(16 / 15),
      12,
    );
  });
});

describe("ringAngleDegrees", () => {
  it("should give Oolite's billboard angle atan(r d / (d^2 - r^2))", () => {
    // 28-RESEARCH.md "Ring angles": ring 0 at 2, 3 and 4 radii.
    expect(ringAngleDegrees(2, 1)).toBeCloseTo(33.69, 2);
    expect(ringAngleDegrees(3, 1)).toBeCloseTo(20.56, 2);
    expect(ringAngleDegrees(4, 1)).toBeCloseTo(14.93, 2);
  });

  it("should put a ring wider than the eye's distance behind the eye", () => {
    // Oresri's ring 4 (1 + 8 x 0.067471 radii) seen from 1.5 radii: 93.00 degrees.
    expect(ringAngleDegrees(1.5, 1 + 8 * 0.067471)).toBeCloseTo(93.0, 1);
  });
});

describe("poseCoverage", () => {
  it.each(BAND_POSES)(
    "should find 2 sectors in every band and in the background of %s",
    (_name, system, eyeRadii, offAxisDegrees, displacementAzimuthDegrees) => {
      const coverage = poseCoverage({
        eyeRadii,
        offAxisDegrees,
        displacementAzimuthDegrees,
        coronaFlare: SYSTEMS[system].corona_flare,
        coronaHues: SYSTEMS[system].corona_hues,
      });

      expect(coverage.bands).toHaveLength(4);
      coverage.bands.forEach((band, ring) => {
        expect(band.sectors, `band ${String(ring)}`).toBeGreaterThanOrEqual(2);
      });
      expect(coverage.background.sectors).toBeGreaterThanOrEqual(2);
    },
  );

  it("should place the bands between the analytic mean ring angles", () => {
    // Lave at 3 radii: rings at 20.56, 21.22, 22.54, 24.37 and 26.19 degrees (28-RESEARCH.md).
    const coverage = poseCoverage({
      eyeRadii: 3,
      offAxisDegrees: 0,
      displacementAzimuthDegrees: 0,
      coronaFlare: SYSTEMS.lave.corona_flare,
      coronaHues: SYSTEMS.lave.corona_hues,
    });

    [20.56, 21.22, 22.54, 24.37, 26.19].forEach((angle, ring) => {
      expect(coverage.ringAnglesDegrees[ring]).toBeCloseTo(angle, 2);
    });
    // Band 0 holds the bins whose lower edge lies in [20.56, 21.22): bins 83 and 84.
    expect(coverage.bands[0]?.bins.map((bin) => bin.bin)).toEqual([83, 84]);
    // The background starts at the first bin edge at or beyond 27.19 degrees: bin 109.
    expect(coverage.background.bins[0]?.bin).toBe(109);
  });

  it("should miss the background of Oresri at 2.1 radii when the sun is only 25 degrees off axis", () => {
    // The planning check: ring 4 lies at 57.8 degrees there and the farthest pixel at about 55.
    const coverage = poseCoverage({
      eyeRadii: 2.1,
      offAxisDegrees: 25,
      displacementAzimuthDegrees: 0,
      coronaFlare: SYSTEMS.oresri.corona_flare,
      coronaHues: SYSTEMS.oresri.corona_hues,
    });

    expect(coverage.ringAnglesDegrees[4]).toBeCloseTo(57.8, 1);
    expect(coverage.background.sectors).toBe(0);
  });

  it("should read a captured pose with its masks", () => {
    // Arrange: the on-axis pose with a planet whose mask swallows the window's right half and more.
    const pose = onAxisPose(3);
    const masked: CapturedPose = {
      ...pose,
      planet: [pose.eye[0] + 0.3e6, pose.eye[1], pose.eye[2] + 1e6],
      planetRadius: 0.5e6,
    };
    const corona = { coronaFlare: 0.028528, coronaHues: 0.621948 };

    // Act
    const open = poseCoverage({ pose, ...corona });
    const covered = poseCoverage({ pose: masked, ...corona });

    // Assert
    expect(open.background.sectors).toBeGreaterThan(covered.background.sectors);
  });
});

describe("starGlareCheck", () => {
  const oresri = {
    coronaFlare: SYSTEMS.oresri.corona_flare,
    discColour: sunDiscColour(SYSTEMS.oresri.sun_color),
  };

  it("should stop at Oresri 2.0 radii, where the glare is too faint to read", () => {
    const glare = starGlareCheck({ eyeRadii: 2, ...oresri });

    expect(glare.verdict).toBe("stop");
    expect(Math.abs(glare.alpha - 2.7141e-5)).toBeLessThan(1e-9);
  });

  it.each([2.1, 3])("should find no glare at Oresri %s radii", (eyeRadii) => {
    const glare = starGlareCheck({ eyeRadii, ...oresri });

    expect(glare.verdict).toBe("none");
    expect(glare.alpha).toBe(0);
  });

  it("should call Oresri's glare at 1.5 radii lit on every channel", () => {
    const glare = starGlareCheck({ eyeRadii: 1.5, ...oresri });

    expect(glare.verdict).toBe("lit");
    expect(glare.alpha).toBeCloseTo(1.441e-3, 7);
    expectLevels(glare.undithered, [66.09, 61.16, 50.42]);
  });

  it("should call the glare lit at 1.95 radii and stop at 1.96, where blue falls below 2 levels", () => {
    const lit = starGlareCheck({ eyeRadii: 1.95, ...oresri });
    const faint = starGlareCheck({ eyeRadii: 1.96, ...oresri });

    expect(lit.verdict).toBe("lit");
    expectLevels(lit.undithered, [6.67, 5.84, 3.57]);
    expect(faint.verdict).toBe("stop");
    expectLevels(faint.undithered, [5.42, 4.52, 1.17]);
  });

  it("should find no glare at Lave 2 radii", () => {
    const glare = starGlareCheck({
      eyeRadii: 2,
      coronaFlare: SYSTEMS.lave.corona_flare,
      discColour: sunDiscColour(SYSTEMS.lave.sun_color),
    });

    expect(glare.verdict).toBe("none");
  });

  it.each(BAND_POSES)(
    "should never stop a band pose of the table: %s",
    (_name, system, eyeRadii) => {
      const glare = starGlareCheck({
        eyeRadii,
        coronaFlare: SYSTEMS[system].corona_flare,
        discColour: sunDiscColour(SYSTEMS[system].sun_color),
      });

      expect(["none", "lit"]).toContain(glare.verdict);
    },
  );
});

describe("e8CellRays", () => {
  /** The rays E8 casts into one cell, from the rule's constants (60 at the defaults). */
  const RAYS_PER_CELL =
    (SUN_CLOSE_RULE.WEGOLITE_RADIAL_SAMPLES *
      (360 / SUN_CLOSE_RULE.AZIMUTH_SECTORS)) /
    SUN_CLOSE_RULE.WEGOLITE_AZIMUTH_STEP_DEGREES;

  it("should keep every ray of a cell well inside the window", () => {
    // Arrange
    const pose = onAxisPose(3);

    // Act
    const rays = e8CellRays(pose, 40, 3);

    // Assert
    expect(rays).toHaveLength(RAYS_PER_CELL);
  });

  it("should place each ray on E8's sub-grid of its bin and sector", () => {
    // Arrange
    const pose = asymmetricPose();
    const [bin, sector] = [20, 7];
    const radial = SUN_CLOSE_RULE.WEGOLITE_RADIAL_SAMPLES;
    const perRadial = RAYS_PER_CELL / radial;

    // Act
    const rays = e8CellRays(pose, bin, sector);

    // Assert
    expect(rays).toHaveLength(RAYS_PER_CELL);
    rays.forEach((ray, index) => {
      const k = Math.floor(index / perRadial);
      const m = index % perRadial;
      const theta =
        (bin + (k + 0.5) / radial) * SUN_CLOSE_RULE.ANGLE_BIN_DEGREES;
      const phi =
        sector * (360 / SUN_CLOSE_RULE.AZIMUTH_SECTORS) +
        (m + 0.5) * SUN_CLOSE_RULE.WEGOLITE_AZIMUTH_STEP_DEGREES;
      expect(Math.abs(rayAngleDegrees(pose, ray.pixel) - theta)).toBeLessThan(
        1e-9,
      );
      expect(Math.abs(azimuthDegrees(pose, ray.pixel) - phi)).toBeLessThan(
        1e-9,
      );
    });
  });

  it("should give each ray the world direction of its pixel position", () => {
    // Arrange
    const pose = asymmetricPose();

    // Act
    const rays = e8CellRays(pose, 20, 7);

    // Assert: E1's projection read backwards, written out here.
    for (const ray of rays) {
      const x = (ray.pixel[0] - 640) / FOCAL_PX;
      const y = (ray.pixel[1] - 360) / FOCAL_PX;
      const along = [0, 1, 2].map(
        (axis) =>
          (pose.right[axis] ?? NaN) * x -
          (pose.up[axis] ?? NaN) * y +
          (pose.forward[axis] ?? NaN),
      );
      const size = Math.hypot(...along);
      along.forEach((component, axis) => {
        expect(
          Math.abs((ray.direction[axis] ?? NaN) - component / size),
        ).toBeLessThan(1e-9);
      });
    }
  });

  it("should keep no ray of a cell wholly outside the window", () => {
    // Arrange
    const pose = onAxisPose(3);

    // Act
    const rays = e8CellRays(pose, 200, 3);

    // Assert
    expect(rays).toHaveLength(0);
  });

  it("should keep only the unmasked rays of a cell half under the planet mask", () => {
    // Arrange: a planet whose mask of 1.3 degrees is centred on the cell's first corner.
    const open = onAxisPose(3);
    const [bin, sector] = [40, 6];
    const toPlanet = directionAtAngles(open, 10.125, 90);
    const maskDegrees = 1.3;
    const distance =
      1000 /
      Math.sin((maskDegrees - SUN_CLOSE_RULE.MASK_MARGIN_DEGREES) * DEGREE);
    const pose: CapturedPose = {
      ...open,
      planet: [
        open.eye[0] + toPlanet[0] * distance,
        open.eye[1] + toPlanet[1] * distance,
        open.eye[2] + toPlanet[2] * distance,
      ],
      planetRadius: 1000,
    };
    const angleToPlanet = (direction: Vec3): number =>
      Math.acos(
        direction[0] * toPlanet[0] +
          direction[1] * toPlanet[1] +
          direction[2] * toPlanet[2],
      ) / DEGREE;

    // Act
    const rays = e8CellRays(pose, bin, sector);

    // Assert
    const unmasked = e8CellRays(open, bin, sector).filter(
      (ray) => angleToPlanet(ray.direction) > maskDegrees,
    );
    expect(unmasked.length).toBeGreaterThan(0);
    expect(unmasked.length).toBeLessThan(RAYS_PER_CELL);
    expect(rays).toEqual(unmasked);
  });
});

describe("e8DroppedBins", () => {
  it("should drop a bin with one counted cell wholly outside the window", () => {
    // Arrange: 25 degrees from an on-axis sun lies inside the window to the right, outside it upward.
    const pose = onAxisPose(3);
    const cells = [
      [100, 0],
      [100, 6],
    ] as const;

    // Act
    const dropped = e8DroppedBins(pose, cells);

    // Assert
    expect(dropped).toEqual([100]);
  });

  it("should keep a bin whose counted cells all keep rays", () => {
    // Arrange
    const pose = onAxisPose(3);
    const cells = [
      [100, 5],
      [100, 6],
      [40, 0],
    ] as const;

    // Act
    const dropped = e8DroppedBins(pose, cells);

    // Assert
    expect(dropped).toEqual([]);
  });

  it("should list each dropped bin once, ascending", () => {
    // Arrange
    const pose = onAxisPose(3);
    const cells = [
      [200, 3],
      [100, 0],
      [100, 12],
      [40, 0],
    ] as const;

    // Act
    const dropped = e8DroppedBins(pose, cells);

    // Assert
    expect(dropped).toEqual([100, 200]);
  });
});

describe("kNodeWeights", () => {
  const NODES = SUN_CLOSE_RULE.K_NODES;

  it("should be the unit vector at each node", () => {
    NODES.forEach((node, index) => {
      // Act
      const weights = kNodeWeights(node, NODES);

      // Assert
      weights.forEach((weight, other) => {
        expect(weight).toBeCloseTo(other === index ? 1 : 0, 12);
      });
    });
  });

  it("should always sum to 1", () => {
    fc.assert(
      fc.property(scaleInSearchSpan(), (k) => {
        // Act
        const weights = kNodeWeights(k, NODES);

        // Assert
        const sum = weights.reduce((total, weight) => total + weight, 0);
        expect(Math.abs(sum - 1)).toBeLessThan(1e-12);
      }),
    );
  });

  it("should always reproduce a polynomial of degree below the node count", () => {
    fc.assert(
      fc.property(
        scaleInSearchSpan(),
        fc.array(fc.double({ min: -1, max: 1, noNaN: true }), {
          minLength: NODES.length,
          maxLength: NODES.length,
        }),
        (k, coefficients) => {
          // Arrange
          const polynomial = (x: number): number =>
            coefficients.reduce(
              (total, coefficient, power) => total + coefficient * x ** power,
              0,
            );

          // Act
          const weights = kNodeWeights(k, NODES);

          // Assert
          const interpolated = weights.reduce(
            (total, weight, index) =>
              total + weight * polynomial(NODES[index] ?? NaN),
            0,
          );
          expect(Math.abs(interpolated - polynomial(k))).toBeLessThan(1e-12);
        },
      ),
    );
  });
});

describe("fitScale", () => {
  const TOLERANCE = SUN_CLOSE_RULE.K_FIT_TOLERANCE;
  const [LOWER_END, UPPER_END] = SUN_CLOSE_RULE.K_SEARCH;

  it("should find the minimum of a parabola", () => {
    // Act
    const k = fitScale((x) => (x - 1.03) ** 2);

    // Assert
    expect(Math.abs(k - 1.03)).toBeLessThan(TOLERANCE);
  });

  it("should find the lower of two basins, where a plain golden-section search returns 0.9605", () => {
    // Act
    const k = fitScale(
      (x) => ((x - 0.96) * (x - 1.16)) ** 2 + (0.01 * (x - 1.16)) ** 2,
    );

    // Assert
    expect(Math.abs(k - 1.16)).toBeLessThan(TOLERANCE);
  });

  it("should find a global minimum between grid points, where refining only the lowest grid point returns 0.83", () => {
    // Act
    const k = fitScale(
      (x) => ((x - 0.83) * (x - 1.147)) ** 2 + (0.001 * (x - 1.147)) ** 2,
    );

    // Assert
    expect(Math.abs(k - 1.147)).toBeLessThan(TOLERANCE);
  });

  it("should return the lower end of the span for a constant objective", () => {
    // Act
    const k = fitScale(() => 7);

    // Assert
    expect(Math.abs(k - LOWER_END)).toBeLessThan(TOLERANCE);
  });

  it("should return the upper end of the span for an objective decreasing over it", () => {
    // Act
    const k = fitScale((x) => -x);

    // Assert
    expect(Math.abs(k - UPPER_END)).toBeLessThan(TOLERANCE);
  });

  it("should have K_SEARCH span the scale nodes", () => {
    expect(SUN_CLOSE_RULE.K_SEARCH).toEqual([
      SUN_CLOSE_RULE.K_NODES[0],
      SUN_CLOSE_RULE.K_NODES.at(-1),
    ]);
  });
});

describe("bandBinBound", () => {
  const FLOOR =
    SUN_CLOSE_RULE.BAND_FLOOR_LEVELS +
    SUN_CLOSE_RULE.MEDIAN_QUANTISATION_LEVELS;
  const QUIET = {
    seOolite: 0,
    sdWegolite: 0,
    slopeLevelsPerDegree: 0,
    pixelAngleDegrees: 0.05,
  };

  it("should be the floor of 1.5 levels for zero noise and slope", () => {
    expect(FLOOR).toBe(1.5);
    expect(bandBinBound(QUIET)).toBe(FLOOR);
  });

  it("should equal the quadrature sum on numbers computed by hand", () => {
    // Arrange: 3^2 (0.4^2 + 0.3^2) = 2.25 and (1 px x 0.05 deg x 40 levels per degree)^2 = 4.
    const input = {
      seOolite: 0.4,
      sdWegolite: 0.3,
      slopeLevelsPerDegree: 40,
      pixelAngleDegrees: 0.05,
    };

    // Act
    const bound = bandBinBound(input);

    // Assert
    expect(bound).toBeCloseTo(2.5, 12);
  });

  it.each([
    ["Oolite's standard error", { seOolite: 1 }, { seOolite: 2 }],
    ["Wegolite's member spread", { sdWegolite: 1 }, { sdWegolite: 2 }],
    ["the slope", { slopeLevelsPerDegree: 100 }, { slopeLevelsPerDegree: 200 }],
  ])("should grow with %s", (_, smaller, larger) => {
    expect(bandBinBound({ ...QUIET, ...larger })).toBeGreaterThan(
      bandBinBound({ ...QUIET, ...smaller }),
    );
    expect(bandBinBound({ ...QUIET, ...smaller })).toBeGreaterThan(FLOOR);
  });
});

describe("artefactCandidates", () => {
  it("should find nothing on a linear gradient", () => {
    // Arrange
    const pose = cellsOf((bin) => 200 - 2 * (bin - 120));

    // Act
    const candidates = artefactCandidates(pose);

    // Assert
    expect(candidates).toEqual([]);
  });

  it("should find a step of 20 levels along theta as radial candidates", () => {
    // Arrange
    const pose = cellsOf((bin) => 100 + (bin >= 140 ? 20 : 0));

    // Act
    const candidates = artefactCandidates(pose);

    // Assert: the triples centred on bins 139 and 140, in each of the six sectors and three channels.
    expect(candidates.every((candidate) => candidate.kind === "radial")).toBe(
      true,
    );
    expect(new Set(candidates.map((candidate) => candidate.bin))).toEqual(
      new Set([139, 140]),
    );
    expect(candidates).toHaveLength(2 * 6 * 3);
    expect(Math.abs(candidates[0]?.secondDifference ?? NaN)).toBeCloseTo(20, 9);
    expect(candidates[0]?.threshold).toBe(10);
  });

  it("should find a step of 20 levels across sectors as azimuthal candidates", () => {
    // Arrange
    const pose = cellsOf((_, sector) => 100 + (sector >= 3 ? 20 : 0));

    // Act
    const candidates = artefactCandidates(pose);

    // Assert
    expect(
      candidates.every((candidate) => candidate.kind === "azimuthal"),
    ).toBe(true);
    expect(new Set(candidates.map((candidate) => candidate.sector))).toEqual(
      new Set([2, 3]),
    );
  });

  it("should skip a kink at an analytic ring angle and find the same kink away from the rings", () => {
    // Arrange: ring 2 of Lave's corona at 3 R lies in bin 88; bin 140 is 13 degrees past ring 4.
    const ringBin = Math.floor(
      ringAngleDegrees(3, meanRingRadii(LAVE_CORONA)[2]) /
        SUN_CLOSE_RULE.ANGLE_BIN_DEGREES,
    );
    const kinkAt = (kink: number) => (bin: number) =>
      200 - 20 * Math.max(0, bin - kink);
    const onRing = cellsOf(kinkAt(ringBin), {
      fromBin: ringBin - 12,
      toBin: ringBin + 12,
    });
    const away = cellsOf(kinkAt(140));

    // Act
    const [onRingCandidates, awayCandidates] = [
      artefactCandidates(onRing),
      artefactCandidates(away),
    ];

    // Assert
    expect(onRingCandidates).toEqual([]);
    expect(new Set(awayCandidates.map((candidate) => candidate.bin))).toEqual(
      new Set([140]),
    );
  });

  it("should not take noise of the cells' own standard error for a step", () => {
    // Arrange: cell means scattered by up to 2.5 standard errors of 3 levels about a gradient.
    const scatter = (bin: number, sector: number): number =>
      2.5 * 3 * Math.sin(12.9898 * bin + 78.233 * sector);
    const pose = cellsOf(
      (bin, sector) => 150 - (bin - 120) + scatter(bin, sector),
      { se: 3 },
    );
    const largest = Math.max(
      ...pose.cells.map((cell) =>
        Math.abs((cell[2] ?? NaN) - (150 - (cell[0] - 120))),
      ),
    );

    // Act
    const candidates = artefactCandidates(pose);

    // Assert
    expect(largest).toBeGreaterThan(5);
    expect(candidates).toEqual([]);
  });
});

describe("ensembleMemberSeed", () => {
  const MEMBERS = Array.from(
    { length: SUN_CLOSE_RULE.MIN_SEEDS },
    (_, index) => index + 1,
  );

  it("should be MurmurHash3's 32-bit finaliser: 0x514e28b7 for member 1", () => {
    expect(ensembleMemberSeed(1)).toBe(0x514e28b7);
  });

  it("should give every member its own unsigned 32-bit seed", () => {
    // Act
    const seeds = MEMBERS.map((member) => ensembleMemberSeed(member));

    // Assert
    expect(new Set(seeds).size).toBe(MEMBERS.length);
    for (const seed of seeds) {
      expect(Number.isInteger(seed)).toBe(true);
      expect(seed).toBeGreaterThanOrEqual(0);
      expect(seed).toBeLessThan(2 ** 32);
    }
  });

  it.each([
    ["session 1 (draws 1 to 3)", 0],
    ["a candidate session 2 (draws 4 to 6)", 3],
  ])(
    "should spread the hue offsets and warm-up phases of %s over the members",
    (_, skipped) => {
      // Arrange: T2's session order, two hue draws and then U, from each member's own generator.
      const draws = MEMBERS.map((member) => {
        const random = createRanrot(ensembleMemberSeed(member));
        for (let i = 0; i < skipped; i += 1) random.randf();
        const hue =
          360 * 3 * 0.0038 * Math.abs(random.randf() - random.randf());
        return { hue, u: random.randf() };
      });
      const phases = draws.map((draw) => draw.u);

      // Act
      const span = Math.max(...phases) - Math.min(...phases);
      const meanHue =
        draws.reduce((sum, draw) => sum + draw.hue, 0) / draws.length;
      const secondDifferences = phases
        .slice(2)
        .map((u, i) => u - 2 * (phases[i + 1] ?? NaN) + (phases[i] ?? NaN));
      const nearInteger = secondDifferences.filter(
        (d) => Math.abs(d - Math.round(d)) < 0.01,
      ).length;

      // Assert
      expect(span).toBeGreaterThan(0.8);
      expect(meanHue).toBeGreaterThan(0.5);
      expect(nearInteger).toBeLessThan(secondDifferences.length / 2);
    },
  );
});

describe("amplitudeVerdict", () => {
  const GATED = { gated: true, reportOnly: false };
  const UNLISTED = { gated: false, reportOnly: false };

  it("should pass a listed pose-channel whose ratio lies in the band", () => {
    // Act
    const result = amplitudeVerdict({
      sdOolite: [2, 2, 2],
      sdWegolite: [3, 3, 3],
      ...GATED,
    });

    // Assert
    expect(result.verdict).toBe("pass");
    expect(result.q).toBeCloseTo(1.5, 12);
    expect(result.sOolite).toBeCloseTo(2, 12);
    expect(result.sWegolite).toBeCloseTo(3, 12);
  });

  it("should fail a listed pose-channel with a ratio of 3", () => {
    const result = amplitudeVerdict({
      sdOolite: [2, 2],
      sdWegolite: [6, 6],
      ...GATED,
    });

    expect(result.verdict).toBe("fail");
    expect(result.q).toBeCloseTo(3, 12);
  });

  it("should fail a listed pose-channel whose ratio is a third", () => {
    const result = amplitudeVerdict({
      sdOolite: [3, 3],
      sdWegolite: [1, 1],
      ...GATED,
    });

    expect(result.verdict).toBe("fail");
  });

  it("should pool the bins by their squares", () => {
    // Arrange: Q = sqrt((9 + 16) / (1 + 4)), S_O = sqrt(5 / 2), S_W = sqrt(25 / 2).
    const result = amplitudeVerdict({
      sdOolite: [1, 2],
      sdWegolite: [3, 4],
      ...GATED,
    });

    expect(result.q).toBeCloseTo(Math.sqrt(5), 12);
    expect(result.sOolite).toBeCloseTo(Math.sqrt(2.5), 12);
    expect(result.sWegolite).toBeCloseTo(Math.sqrt(12.5), 12);
  });

  it.each([
    ["S_O 0.5 and S_W 1.5, a ratio of 3", 0.5, 1.5, "pass", 3],
    ["S_O 0.5 and S_W 2", 0.5, 2, "fail", 4],
    ["S_O 0 and S_W 1.9", 0, 1.9, "pass", null],
    ["S_O 0 and S_W 2.5", 0, 2.5, "fail", null],
  ] as const)(
    "should give a listed pose-channel whose Oolite spread fell below 1 level the S_W test: %s",
    (_, sdOolite, sdWegolite, verdict, q) => {
      const result = amplitudeVerdict({
        sdOolite: [sdOolite, sdOolite],
        sdWegolite: [sdWegolite, sdWegolite],
        ...GATED,
      });

      expect(result.verdict).toBe(verdict);
      if (q === null) expect(result.q).toBeNull();
      else expect(result.q).toBeCloseTo(q, 12);
    },
  );

  it.each([
    ["at least 2 levels", 2, "fail"],
    ["below 2 levels", 1.99, "pass"],
  ] as const)(
    "should judge an unlisted pose-channel by its Wegolite spread alone: %s",
    (_, sdWegolite, verdict) => {
      const result = amplitudeVerdict({
        sdOolite: [1.5],
        sdWegolite: [sdWegolite],
        ...UNLISTED,
      });

      expect(result.verdict).toBe(verdict);
    },
  );

  it.each([
    ["listed", GATED],
    ["unlisted", UNLISTED],
    ["report-only", { gated: true, reportOnly: true }],
  ] as const)(
    "should report no-bins for a %s pose-channel without bins",
    (_, mode) => {
      const result = amplitudeVerdict({
        sdOolite: [],
        sdWegolite: [],
        ...mode,
      });

      expect(result).toEqual({
        verdict: "no-bins",
        q: null,
        sOolite: null,
        sWegolite: null,
      });
    },
  );

  it.each([
    ["a listed pose-channel with a ratio of 5", [2], [10], true],
    ["a listed one with S_O 0.5 and S_W 2.5", [0.5], [2.5], true],
    ["an unlisted one with S_W 2.5", [1.5], [2.5], false],
  ] as const)(
    "should only report, never pass or fail, with reportOnly: %s",
    (_, sdOolite, sdWegolite, gated) => {
      const result = amplitudeVerdict({
        sdOolite,
        sdWegolite,
        gated,
        reportOnly: true,
      });

      expect(result.verdict).toBe("reported");
      expect(result.sWegolite).toBeCloseTo(sdWegolite[0], 12);
      expect(result.q).toBeCloseTo(sdWegolite[0] / sdOolite[0], 12);
    },
  );

  it("should refuse bins that do not match", () => {
    expect(() =>
      amplitudeVerdict({ sdOolite: [1, 2], sdWegolite: [1], ...GATED }),
    ).toThrow(/same bins/);
  });
});

describe("backgroundHdr", () => {
  it.each([0.49, 0.5, 0.51, 1])(
    "should model a grey background of %s levels as black: HDR exactly 0",
    (level) => {
      expect(backgroundHdr([level, level, level])).toEqual([0, 0, 0]);
    },
  );

  it("should invert the tone map at B less the dither mean just above the black branch", () => {
    // Act
    const hdr = backgroundHdr([1.01, 1.01, 1.01]);

    // Assert
    expect(hdr).toEqual(ooliteHdrForLevel([0.51, 0.51, 0.51]));
    for (const channel of hdr) expect(channel).toBeCloseTo(0.003262, 5);
  });

  it.each([7.25, 31])(
    "should round-trip a lit grey background of %s levels",
    (level) => {
      // Act
      const shown = ooliteLevelOfHdr(backgroundHdr([level, level, level]));

      // Assert
      for (const channel of shown) {
        expect(Math.abs(channel + DITHER_MEAN_LEVELS - level)).toBeLessThan(
          1e-6,
        );
      }
    },
  );

  it("should keep a mixed background per channel", () => {
    // Act
    const hdr = backgroundHdr([0.6, 0.4, 20]);

    // Assert
    expect(hdr[0]).toBe(0);
    expect(hdr[1]).toBe(0);
    expect(hdr[2]).toBe(ooliteHdrForLevel([0, 0, 19.5])[2]);
    expect(hdr[2]).toBeGreaterThan(0);
  });
});

// Helpers

function systemById(index: number) {
  const id = `g0-s${String(index)}`;
  const system = galaxy0.find((candidate) => candidate.id === id);
  if (system === undefined) throw new Error(`no system ${id} in galaxy 0`);
  return system;
}

function expectLevels(
  levels: readonly number[],
  expected: readonly number[],
): void {
  expected.forEach((level, channel) => {
    expect(Math.abs((levels[channel] ?? NaN) - level)).toBeLessThan(0.01);
  });
}

/** A pose 1000 m sun radius, the eye `eyeRadii` radii out, the sun on the view axis, nothing else in view. */
function onAxisPose(eyeRadii: number): CapturedPose {
  const eye: Vec3 = [0, 0, -1000 * eyeRadii];
  return {
    serial: 1,
    name: "synthetic",
    eyeRadii,
    holdSeconds: 60,
    clock: 0,
    frames: 0,
    eye,
    ship: [0, -7.25, eye[2] - 31],
    sun: [0, 0, 0],
    right: [1, 0, 0],
    up: [0, 1, 0],
    forward: [0, 0, 1],
    viewOffset: [0, 7.25, 31],
    planet: [0, 0, -1e7],
    planetRadius: 1000,
    station: [0, 1e5, -1e7],
    stationRadius: 100,
  };
}

/** A pose at the origin looking along +z with the sun in the direction given. */
function poseLookingAlongZ(sunDirection: Vec3): CapturedPose {
  return {
    ...onAxisPose(3),
    eye: [0, 0, 0],
    ship: [0, -7.25, -31],
    sun: [sunDirection[0] * 1e5, sunDirection[1] * 1e5, sunDirection[2] * 1e5],
  };
}

/** A grey window whose level at each pixel is a function of its angle from the view axis, in degrees. */
function imageOf(levelAt: (thetaDegrees: number) => number): CaptureImage {
  const data = new Uint8Array(WIDTH * HEIGHT * 4);
  for (let row = 0; row < HEIGHT; row += 1) {
    for (let column = 0; column < WIDTH; column += 1) {
      const theta =
        Math.atan(Math.hypot(column + 0.5 - 640, row + 0.5 - 360) / FOCAL_PX) /
        DEGREE;
      const at = (row * WIDTH + column) * 4;
      data.fill(levelAt(theta), at, at + 3);
      data[at + 3] = 255;
    }
  }
  return { width: WIDTH, height: HEIGHT, data };
}

/** The index of the counted cell that owns a pixel, or -1 when no cell reads it. */
function cellIndexOfPixel(cells: PoseCells, pixel: number): number {
  const at = cells.pixels.indexOf(pixel);
  if (at < 0) return -1;
  return cells.cells.findIndex(
    (_, index) =>
      (cells.pixelStart[index] ?? 0) <= at &&
      at < (cells.pixelStart[index + 1] ?? 0),
  );
}

/** The basis right, up, forward after rotations about x, y and z, in degrees. */
function rotatedBasis(
  x: number,
  y: number,
  z: number,
): readonly [Vec3, Vec3, Vec3] {
  const [cx, sx] = [Math.cos(x * DEGREE), Math.sin(x * DEGREE)];
  const [cy, sy] = [Math.cos(y * DEGREE), Math.sin(y * DEGREE)];
  const [cz, sz] = [Math.cos(z * DEGREE), Math.sin(z * DEGREE)];
  return [
    [cy * cz, cy * sz, -sy],
    [sx * sy * cz - cx * sz, sx * sy * sz + cx * cz, sx * cy],
    [cx * sy * cz + sx * sz, cx * sy * sz - sx * cz, cx * cy],
  ];
}

/** One kept bin of two counted cells, for statistics on series written by hand. */
const ONE_BIN: PoseCells = {
  cells: [
    { bin: 40, sector: 3, pixelCount: 20 },
    { bin: 40, sector: 4, pixelCount: 20 },
  ],
  bins: [{ bin: 40, cells: [0, 1] }],
  pixelStart: new Uint32Array([0, 20, 40]),
  pixels: new Uint32Array(40),
};

function frameOf(value: number): FrameProfile {
  return {
    cellLevels: [
      [value, value, value],
      [value, value, value],
    ],
    binLevels: [[value, value, value]],
  };
}

/** E4 of the green channel of `ONE_BIN`'s bin for the session series given. */
function binStatistics(sessions: readonly (readonly number[])[]) {
  const profile = poseProfile({
    cells: ONE_BIN,
    sessions: sessions.map((series) => series.map((value) => frameOf(value))),
  });
  const statistics = profile.bins[0]?.statistics[1];
  if (statistics === undefined) throw new Error("the bin has no statistics");
  return statistics;
}

/**
 * A pose with no basis vector on a world axis, a roll, and the sun 10 degrees
 * off the view axis toward neither screen axis, the eye 3 radii out.
 */
function asymmetricPose(): CapturedPose {
  const [right, up, forward] = rotatedBasis(20, 35, 50);
  const tilt = Math.tan(10 * DEGREE);
  const toSun = [0, 1, 2].map(
    (axis) =>
      (forward[axis] ?? NaN) +
      tilt * (0.6 * (right[axis] ?? NaN) + 0.8 * (up[axis] ?? NaN)),
  );
  const size = Math.hypot(...toSun);
  const eye: Vec3 = [1200, -3400, 5600];
  return {
    ...onAxisPose(3),
    eye,
    ship: [
      eye[0] - 7.25 * up[0] - 31 * forward[0],
      eye[1] - 7.25 * up[1] - 31 * forward[1],
      eye[2] - 7.25 * up[2] - 31 * forward[2],
    ],
    sun: [
      eye[0] + (3000 * (toSun[0] ?? NaN)) / size,
      eye[1] + (3000 * (toSun[1] ?? NaN)) / size,
      eye[2] + (3000 * (toSun[2] ?? NaN)) / size,
    ],
    right,
    up,
    forward,
  };
}

/** A scale k inside the rule's search span. */
function scaleInSearchSpan(): fc.Arbitrary<number> {
  return fc.double({
    min: SUN_CLOSE_RULE.K_SEARCH[0],
    max: SUN_CLOSE_RULE.K_SEARCH[1],
    noNaN: true,
  });
}

/** Lave's corona, as compiled. */
const LAVE_CORONA = { coronaFlare: 0.028528, coronaHues: 0.621948 };

/**
 * A pose record 3 radii from Lave's sun whose cell list holds sectors 0 to 5
 * of the bins given (30 to 40 degrees by default, past ring 4), each cell's
 * mean the same on every channel.
 */
function cellsOf(
  meanAt: (bin: number, sector: number) => number,
  options: { fromBin?: number; toBin?: number; se?: number } = {},
) {
  const { fromBin = 120, toBin = 160, se = 0.2 } = options;
  const cells: [number, number, ...number[]][] = [];
  for (let bin = fromBin; bin <= toBin; bin += 1) {
    for (let sector = 0; sector < 6; sector += 1) {
      const mean = meanAt(bin, sector);
      cells.push([bin, sector, mean, mean, mean, se, se, se, 1, 1, 1]);
    }
  }
  return { eyeRadii: 3, ...LAVE_CORONA, cells };
}

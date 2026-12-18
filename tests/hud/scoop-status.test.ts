// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The scoop indicator, Oolite's `drawScoopStatus:` (`HeadUpDisplay.m:2857-2955`,
 * `hud.plist:60-66`; Phase 30, D-03, plan 30-05): nothing without a working
 * scoop, steady green when ready, a pulse from the top section to the bottom
 * one while the scoop works, dark green with a red lower part when the hold is
 * full. The state is Oolite's `dialFuelScoopStatus` (`PlayerEntity.m:4437-4450`).
 *
 * The tests read the model, the colour function and the recorded draw calls;
 * no pixel is looked at (PROJECT.md, D-08).
 */

import { describe, expect, it, vi } from "vitest";

import { buildHudModel, scoopStatusOf } from "../../src/app/hud-model.js";
import type { HudScoopFacts } from "../../src/app/hud-model.js";
import {
  HUD_ELEMENTS,
  HUD_LAYOUT,
  HUD_RED,
  drawHud,
  scoopSections,
} from "../../src/render/hud/draw.js";
import type {
  HudModel,
  HudScoop,
  ScoopStatus,
} from "../../src/render/hud/draw.js";
import { initFlightState } from "../../src/sim/flight/state.js";
import { laveFixture } from "../helpers/lave.js";

/** A working scoop with room in the hold and nothing scooped now. */
const READY: HudScoopFacts = {
  working: true,
  pods: 0,
  capacity: 20,
  towing: false,
  skimming: false,
};

/** Oolite's `alpha * alpha * 0.5 * (1 + sin(8 t - k))` at the default alpha 0.75. */
function pulseAlpha(time: number, k: number): number {
  return 0.75 * 0.75 * 0.5 * (1 + Math.sin(8 * time - k));
}

/** The red, green and blue of a `#rrggbb` colour. */
function rgbOf(hex: string): readonly [number, number, number] {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

describe("scoopStatusOf (PlayerEntity.m:4437-4450)", () => {
  it("is none without facts and without a working scoop", () => {
    expect(scoopStatusOf(undefined)).toBe("none");
    expect(scoopStatusOf({ ...READY, working: false })).toBe("none");
  });

  it("is none for a broken scoop whatever else is going on", () => {
    const broken = { ...READY, working: false };
    expect(scoopStatusOf({ ...broken, skimming: true })).toBe("none");
    expect(scoopStatusOf({ ...broken, towing: true })).toBe("none");
    expect(scoopStatusOf({ ...broken, pods: 99 })).toBe("none");
  });

  it("is ready with a working scoop and room in the hold", () => {
    expect(scoopStatusOf(READY)).toBe("ready");
    expect(scoopStatusOf({ ...READY, pods: 19 })).toBe("ready");
  });

  it("is full from the capacity on, and only then", () => {
    expect(scoopStatusOf({ ...READY, pods: 20 })).toBe("full");
    expect(scoopStatusOf({ ...READY, pods: 25 })).toBe("full");
  });

  it("is active while fuel flows, and while a pod is towed", () => {
    expect(scoopStatusOf({ ...READY, skimming: true })).toBe("active");
    expect(scoopStatusOf({ ...READY, towing: true })).toBe("active");
  });

  it("is active with a full hold: the pulse wins over the full hold", () => {
    const full = { ...READY, pods: 20 };
    expect(scoopStatusOf({ ...full, skimming: true })).toBe("active");
    expect(scoopStatusOf({ ...full, towing: true })).toBe("active");
  });

  it("answers ready or full for any count a malformed fact can carry", () => {
    for (const pods of [Number.NaN, -3, Infinity]) {
      expect(["ready", "full"]).toContain(scoopStatusOf({ ...READY, pods }));
    }
  });
});

describe("scoopSections (HeadUpDisplay.m:2879-2896)", () => {
  const scoop = (status: ScoopStatus, time = 0): HudScoop => ({
    status,
    time,
  });

  it("draws nothing for none", () => {
    expect(scoopSections(scoop("none"))).toBeNull();
  });

  it("draws three steady green sections at alpha 0.75 when ready", () => {
    const sections = scoopSections(scoop("ready", 3.3));
    expect(sections).toHaveLength(3);
    for (const section of sections ?? []) {
      expect([section.red, section.green, section.blue]).toEqual([0, 255, 0]);
      expect(section.alpha).toBe(0.75);
    }
  });

  it("pulses from the top section to the bottom one while active", () => {
    for (const time of [0, 0.4, 2.71]) {
      const sections = scoopSections(scoop("active", time)) ?? [];
      expect(sections).toHaveLength(3);
      sections.forEach((section, index) => {
        expect([section.red, section.green, section.blue]).toEqual([0, 255, 0]);
        expect(section.alpha).toBeCloseTo(pulseAlpha(time, index), 12);
      });
    }
  });

  it("peaks at the top section first and the middle one a radian of phase later", () => {
    const top = Math.PI / 16;
    const atTop = scoopSections(scoop("active", top)) ?? [];
    expect(atTop[0]?.alpha).toBeCloseTo(0.75 * 0.75, 12);
    const later = scoopSections(scoop("active", top + 1 / 8)) ?? [];
    expect(later[1]?.alpha).toBeCloseTo(0.75 * 0.75, 12);
  });

  it("stays between nothing and 0.5625 for any finite time", () => {
    for (const time of [0, 1e-9, 12.5, 1e6, -7.25]) {
      for (const section of scoopSections(scoop("active", time)) ?? []) {
        expect(section.alpha).toBeGreaterThanOrEqual(0);
        expect(section.alpha).toBeLessThanOrEqual(0.5625);
      }
    }
  });

  it("draws the pulse at its mean when the time is not finite", () => {
    const mean = 0.75 * 0.75 * 0.5;
    for (const time of [Number.NaN, Infinity, -Infinity]) {
      const sections = scoopSections(scoop("active", time)) ?? [];
      expect(sections).toHaveLength(3);
      for (const section of sections) expect(section.alpha).toBe(mean);
    }
  });

  it("draws dark green over a HUD-red lower part at alpha 0.5625 when the hold is full", () => {
    const [top, middle, bottom] = scoopSections(scoop("full", 5)) ?? [];
    expect([top?.red, top?.green, top?.blue]).toEqual([0, 191, 0]);
    expect([middle?.red, middle?.green, middle?.blue]).toEqual([0, 191, 0]);
    expect([bottom?.red, bottom?.green, bottom?.blue]).toEqual(rgbOf(HUD_RED));
    for (const section of [top, middle, bottom]) {
      expect(section?.alpha).toBe(0.5625);
    }
  });

  it("does not depend on the time unless the scoop is active", () => {
    for (const status of ["ready", "full"] as const) {
      expect(scoopSections(scoop(status, 1))).toEqual(
        scoopSections(scoop(status, 9.9)),
      );
    }
  });
});

describe("the twelfth HUD element, drawScoop (D-03)", () => {
  const fixture = laveFixture();
  const rect = HUD_LAYOUT.scoop;
  const centre = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };

  /** One filled polygon as the context recorded it, in absolute design px. */
  interface Polygon {
    readonly points: Array<[number, number]>;
    readonly fillStyle: string;
  }

  function modelWith(scoop: HudScoop): HudModel {
    return {
      ...buildHudModel(
        initFlightState(fixture.layout),
        fixture.layout,
        fixture.config,
        "",
        70,
      ),
      scoop,
    };
  }

  /** Every polygon `drawHud` fills for `model`, translation applied. */
  function filledPolygons(model: HudModel, lift = 0): Polygon[] {
    const polygons: Polygon[] = [];
    let current: Array<[number, number]> = [];
    let offset = 0;
    const stack: number[] = [];
    const context = {
      save: vi.fn(() => stack.push(offset)),
      restore: vi.fn(() => {
        offset = stack.pop() ?? 0;
      }),
      translate: vi.fn((_dx: number, dy: number) => {
        offset += dy;
      }),
      clearRect: vi.fn(),
      beginPath: vi.fn(() => {
        current = [];
      }),
      closePath: vi.fn(),
      moveTo: vi.fn((x: number, y: number) => current.push([x, y + offset])),
      lineTo: vi.fn((x: number, y: number) => current.push([x, y + offset])),
      ellipse: vi.fn(),
      arc: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(function (this: { fillStyle: string }) {
        polygons.push({ points: current, fillStyle: this.fillStyle });
      }),
      strokeRect: vi.fn(),
      fillRect: vi.fn(),
      fillText: vi.fn(),
      strokeStyle: "",
      fillStyle: "",
      lineWidth: 1,
      globalAlpha: 1,
      font: "",
      textAlign: "left",
      textBaseline: "alphabetic",
    } as unknown as CanvasRenderingContext2D;
    drawHud(context, model, lift);
    return polygons;
  }

  /** The indicator's polygons: the filled ones that lie inside its rectangle. */
  function scoopPolygons(model: HudModel, lift = 0): Polygon[] {
    return filledPolygons(model, lift).filter((polygon) =>
      polygon.points.every(
        ([x, y]) =>
          x >= rect.x &&
          x <= rect.x + rect.width &&
          y >= rect.y - lift &&
          y <= rect.y + rect.height - lift,
      ),
    );
  }

  it("is the twelfth element, at hud.plist's place beside the scanner's box", () => {
    expect(HUD_ELEMENTS).toHaveLength(12);
    expect(HUD_ELEMENTS).toContain("scoop");
    expect(rect).toEqual({ x: 645, y: 855, width: 36, height: 36 });
    expect(centre).toEqual({ x: 663, y: 873 });
  });

  it("draws nothing for none", () => {
    expect(scoopPolygons(modelWith({ status: "none", time: 0 }))).toEqual([]);
  });

  it("draws five quads for a working scoop: one diamond and two chevrons of two", () => {
    for (const status of ["ready", "active", "full"] as const) {
      const polygons = scoopPolygons(modelWith({ status, time: 1.5 }));
      expect(polygons, status).toHaveLength(5);
      for (const polygon of polygons) expect(polygon.points).toHaveLength(4);
    }
  });

  it("mirrors Oolite's y: the diamond is above the wide chevron, which is above the narrow one", () => {
    const [diamond, wideLeft, wideRight, narrowLeft, narrowRight] =
      scoopPolygons(modelWith({ status: "ready", time: 0 }));
    const mean = (polygon: Polygon | undefined) =>
      (polygon?.points ?? []).reduce((sum, [, y]) => sum + y, 0) / 4;
    expect(mean(diamond)).toBeLessThan(mean(wideLeft));
    expect(mean(wideLeft)).toBeLessThan(mean(narrowLeft));
    expect(mean(wideLeft)).toBe(mean(wideRight));
    expect(mean(narrowLeft)).toBe(mean(narrowRight));
  });

  it("places the vertices on Oolite's grid of eighths around the centre", () => {
    const w = rect.width / 8;
    const h = rect.height / 8;
    const at = (vx: number, vy: number): [number, number] => [
      centre.x + w * vx,
      centre.y - h * vy,
    ];
    const polygons = scoopPolygons(modelWith({ status: "ready", time: 0 }));
    expect(polygons.map((polygon) => polygon.points)).toEqual([
      [at(0, 1), at(-2, 2), at(0, 3), at(2, 2)],
      [at(0, -1), at(-4, 1), at(-4, 2), at(0, 0)],
      [at(0, -1), at(4, 1), at(4, 2), at(0, 0)],
      [at(0, -4), at(-2, -2), at(-2, -1), at(0, -2)],
      [at(0, -4), at(2, -2), at(2, -1), at(0, -2)],
    ]);
  });

  it("fills each section in the colour the colour function gives, the chevron pairs alike", () => {
    const scoop: HudScoop = { status: "full", time: 0 };
    const sections = scoopSections(scoop) ?? [];
    const style = (index: number) => {
      const section = sections[index];
      return `rgba(${String(section?.red)}, ${String(section?.green)}, ${String(section?.blue)}, ${String(section?.alpha)})`;
    };
    expect(
      scoopPolygons(modelWith(scoop)).map((polygon) => polygon.fillStyle),
    ).toEqual([style(0), style(1), style(1), style(2), style(2)]);
  });

  it("fills the ready and the pulsing sections in the colour function's colours too", () => {
    for (const scoop of [
      { status: "ready", time: 2.2 },
      { status: "active", time: 2.2 },
      { status: "active", time: Number.NaN },
    ] satisfies HudScoop[]) {
      const sections = scoopSections(scoop) ?? [];
      const style = (index: number) => {
        const section = sections[index];
        return `rgba(${String(section?.red)}, ${String(section?.green)}, ${String(section?.blue)}, ${String(section?.alpha)})`;
      };
      expect(
        scoopPolygons(modelWith(scoop)).map((polygon) => polygon.fillStyle),
        `${scoop.status} at ${String(scoop.time)}`,
      ).toEqual([style(0), style(1), style(1), style(2), style(2)]);
    }
  });

  it("is drawn in the lifted block with the aegis: the lift moves it up with the others", () => {
    const plain = scoopPolygons(modelWith({ status: "ready", time: 0 }), 0);
    const lifted = scoopPolygons(modelWith({ status: "ready", time: 0 }), 100);
    expect(lifted).toHaveLength(5);
    lifted.forEach((polygon, index) => {
      polygon.points.forEach(([x, y], corner) => {
        const [px, py] = plain[index]?.points[corner] ?? [0, 0];
        expect(x).toBe(px);
        expect(y).toBe(py - 100);
      });
    });
  });

  it("draws the same frame for the same time, so a paused clock stands still", () => {
    const styles = (time: number) =>
      scoopPolygons(modelWith({ status: "active", time })).map(
        (polygon) => polygon.fillStyle,
      );
    expect(styles(4.25)).toEqual(styles(4.25));
    expect(styles(4.3)).not.toEqual(styles(4.25));
  });

  it("draws a frame for a time that is not finite instead of failing", () => {
    expect(() =>
      filledPolygons(modelWith({ status: "active", time: Number.NaN })),
    ).not.toThrow();
  });
});

describe("buildHudModel's scoop (D-03)", () => {
  const fixture = laveFixture();
  const state = initFlightState(fixture.layout);

  function modelWith(
    scoop: HudScoopFacts | undefined,
    flightTime = 0,
  ): HudModel {
    return buildHudModel(
      { ...state, flightTime },
      fixture.layout,
      fixture.config,
      "",
      70,
      0,
      "",
      [],
      scoop === undefined ? {} : { scoop },
    );
  }

  it("reads none when the caller has no scoop facts", () => {
    expect(modelWith(undefined).scoop.status).toBe("none");
  });

  it("derives the state from the facts, in Oolite's order", () => {
    expect(modelWith(READY).scoop.status).toBe("ready");
    expect(modelWith({ ...READY, pods: 20 }).scoop.status).toBe("full");
    expect(modelWith({ ...READY, pods: 20, skimming: true }).scoop.status).toBe(
      "active",
    );
  });

  it("takes the pulse time from the flight state, as the scanner's flash does", () => {
    expect(modelWith(READY, 12.5).scoop.time).toBe(12.5);
    expect(modelWith(READY, 0).scoop.time).toBe(0);
  });
});

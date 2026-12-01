// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The route-neutral draw counters (Phase 22.3, plan 15).
 *
 * A structural fake of Three r187's renderer models what matters for the
 * counters: `render()` advances `info.render.frame`, resets the counters when
 * `info.autoReset` is true (`WebGLRenderer.js:1710, 1744`), draws the scene
 * (5 calls, 12 triangles) and then, as the HDR route's output pass does
 * (`WebGLOutput.js:289-292`), runs a nested render of one full-screen triangle
 * that resets the counters again when `autoReset` is true.
 */

import * as THREE from "three";
import { describe, expect, it } from "vitest";

import {
  drawFrame,
  frameCounts,
  prepareFrameCounters,
} from "../../src/render/frame-counters.js";

interface FakeInfo {
  autoReset: boolean;
  readonly render: {
    calls: number;
    triangles: number;
    points: number;
    lines: number;
    frame: number;
  };
  reset(): void;
}

interface FakeRenderer {
  readonly info: FakeInfo;
  renderCalls: number;
  render(scene: THREE.Object3D, camera: THREE.Camera): void;
}

const SCENE_CALLS = 5;
const SCENE_TRIANGLES = 12;

function fakeInfo(): FakeInfo {
  const info: FakeInfo = {
    autoReset: true,
    render: { calls: 0, triangles: 0, points: 0, lines: 0, frame: 0 },
    reset() {
      info.render.calls = 0;
      info.render.triangles = 0;
      info.render.points = 0;
      info.render.lines = 0;
    },
  };
  return info;
}

/** A renderer on the HDR route: the scene draws, then the nested output pass. */
function hdrRouteRenderer(): FakeRenderer {
  const info = fakeInfo();
  const fake: FakeRenderer = {
    info,
    renderCalls: 0,
    render() {
      fake.renderCalls += 1;
      info.render.frame += 1;
      if (info.autoReset) info.reset();
      info.render.calls += SCENE_CALLS;
      info.render.triangles += SCENE_TRIANGLES;
      // The output pass's nested render of its full-screen triangle.
      info.render.frame += 1;
      if (info.autoReset) info.reset();
      info.render.calls += 1;
      info.render.triangles += 1;
    },
  };
  return fake;
}

/**
 * A renderer whose context is lost, its counters still holding the last drawn
 * frame's: r187's `render` returns before it touches the frame number or the
 * counters (`if ( _isContextLost === true ) return;`, `WebGLRenderer.js:1650`).
 */
function lostContextRenderer(): FakeRenderer {
  const info = fakeInfo();
  info.render.calls = SCENE_CALLS;
  info.render.triangles = SCENE_TRIANGLES;
  info.render.frame = 2;
  const fake: FakeRenderer = {
    info,
    renderCalls: 0,
    render() {
      fake.renderCalls += 1;
    },
  };
  return fake;
}

function asRenderer(fake: FakeRenderer): THREE.WebGLRenderer {
  return fake as unknown as THREE.WebGLRenderer;
}

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera();

describe("frame counters across a nested output render", () => {
  it("counts every draw of one frame, the output pass included, and one drawn frame", () => {
    const renderer = asRenderer(hdrRouteRenderer());
    prepareFrameCounters(renderer);

    drawFrame(renderer, scene, camera);

    expect(frameCounts(renderer)).toEqual({
      calls: 6,
      triangles: 13,
      renders: 1,
    });
  });

  it("still counts the whole frame when the renderer's autoReset is back on (a context restore that did not copy the flag, code review IN-02)", () => {
    const fake = hdrRouteRenderer();
    const renderer = asRenderer(fake);
    prepareFrameCounters(renderer);
    // r187 replaces `info` on a restore and copies the flag across
    // (`WebGLRenderer.js:1133-1141`); a Three that did not would leave it on.
    fake.info.autoReset = true;

    drawFrame(renderer, scene, camera);

    expect(frameCounts(renderer)).toEqual({
      calls: 6,
      triangles: 13,
      renders: 1,
    });
  });

  it("the hazard it removes: with Three's autoReset left on, the nested render leaves only the output pass", () => {
    const fake = hdrRouteRenderer();

    fake.render(scene, camera);

    expect(fake.info.render.calls).toBe(1);
    expect(fake.info.render.triangles).toBe(1);
    expect(fake.info.render.frame).toBe(2);
  });

  it("reports the last frame's calls, not a sum, and counts each drawn frame", () => {
    const renderer = asRenderer(hdrRouteRenderer());
    prepareFrameCounters(renderer);

    drawFrame(renderer, scene, camera);
    drawFrame(renderer, scene, camera);
    drawFrame(renderer, scene, camera);

    expect(frameCounts(renderer)).toEqual({
      calls: 6,
      triangles: 13,
      renders: 3,
    });
  });

  it("keeps each renderer's drawn frames apart", () => {
    const first = asRenderer(hdrRouteRenderer());
    const second = asRenderer(hdrRouteRenderer());
    prepareFrameCounters(first);
    prepareFrameCounters(second);

    drawFrame(first, scene, camera);
    drawFrame(first, scene, camera);
    drawFrame(second, scene, camera);

    expect(frameCounts(first).renders).toBe(2);
    expect(frameCounts(second).renders).toBe(1);
  });

  it("does not count a render refused on a lost context, and keeps the last drawn frame's counts", () => {
    const fake = lostContextRenderer();
    const renderer = asRenderer(fake);
    prepareFrameCounters(renderer);

    drawFrame(renderer, scene, camera);

    expect(fake.renderCalls).toBe(1);
    expect(frameCounts(renderer)).toEqual({
      calls: SCENE_CALLS,
      triangles: SCENE_TRIANGLES,
      renders: 0,
    });
  });

  it("refuses to draw with a renderer whose counters were not prepared, and renders nothing", () => {
    const fake = hdrRouteRenderer();

    expect(() => {
      drawFrame(asRenderer(fake), scene, camera);
    }).toThrow(/frame counters not prepared for this renderer/);
    expect(fake.renderCalls).toBe(0);
  });

  it("reads 0 renders, and the info counters, for a renderer never prepared that never draws", () => {
    const fake = hdrRouteRenderer();
    fake.info.render.calls = 3;
    fake.info.render.triangles = 12;

    expect(frameCounts(asRenderer(fake))).toEqual({
      calls: 3,
      triangles: 12,
      renders: 0,
    });
  });
});

// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The session's calibration card host (plan 22.3-14, T-22.3-28): one card at
 * most, bounded input, freed on release and dispose, never freed twice, and
 * moved when the active system scene changes.
 */

import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";

import { createCalibrationCardHost } from "../../../src/app/session/calibration-card-host.js";

interface StubScene {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
}

function stubScene(): StubScene {
  return {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 1e7),
  };
}

function cards(scene: THREE.Scene): THREE.Mesh[] {
  return scene.children.filter(
    (child): child is THREE.Mesh =>
      child instanceof THREE.Mesh && child.name === "calibration-card",
  );
}

function onlyCard(scene: THREE.Scene): THREE.Mesh {
  const found = cards(scene);
  expect(found).toHaveLength(1);
  const card = found[0];
  if (card === undefined) throw new Error("no calibration card in the scene");
  return card;
}

function materialOf(mesh: THREE.Mesh): THREE.Material {
  const material = mesh.material;
  if (Array.isArray(material)) throw new Error("the card has one material");
  return material;
}

function setup(initial: StubScene | undefined) {
  let active: StubScene | undefined = initial;
  let redraws = 0;
  const host = createCalibrationCardHost({
    activeScene: () => active,
    requestRedraw: () => {
      redraws += 1;
    },
  });
  return {
    host,
    redraws: () => redraws,
    setActive: (next: StubScene | undefined) => {
      active = next;
    },
  };
}

describe("showing the calibration card", () => {
  it("adds exactly one card to the active scene and requests one redraw", () => {
    const scene = stubScene();
    const { host, redraws } = setup(scene);
    host.show(300);
    onlyCard(scene.scene);
    expect(redraws()).toBe(1);
  });

  it.each([
    ["too near", 5],
    ["too far", 20_000],
    ["NaN", Number.NaN],
    ["infinite", Number.POSITIVE_INFINITY],
    ["a string at runtime", "300" as never],
  ])("ignores a distance that is %s", (_label, distance) => {
    const scene = stubScene();
    const { host, redraws } = setup(scene);
    expect(() => host.show(distance)).not.toThrow();
    expect(cards(scene.scene)).toHaveLength(0);
    expect(redraws()).toBe(0);
  });

  it("accepts the bounds of the range", () => {
    const scene = stubScene();
    const { host } = setup(scene);
    host.show(10);
    onlyCard(scene.scene);
    host.show(10_000);
    onlyCard(scene.scene);
  });

  it("keeps one card on a repeated call and frees the first once", () => {
    const scene = stubScene();
    const { host, redraws } = setup(scene);
    host.show(300);
    const first = onlyCard(scene.scene);
    const freed = vi.spyOn(materialOf(first), "dispose");

    host.show(300);
    const second = onlyCard(scene.scene);
    expect(second).not.toBe(first);
    expect(freed).toHaveBeenCalledTimes(1);
    expect(redraws()).toBe(2);
  });

  it("does nothing without an active system scene", () => {
    const { host, redraws } = setup(undefined);
    expect(() => host.show(300)).not.toThrow();
    expect(redraws()).toBe(0);
  });

  it("moves the card to the new scene when the active scene changes", () => {
    const first = stubScene();
    const second = stubScene();
    const { host, setActive } = setup(first);
    host.show(300);
    const old = onlyCard(first.scene);
    const freed = vi.spyOn(materialOf(old), "dispose");

    setActive(second);
    host.show(300);
    expect(cards(first.scene)).toHaveLength(0);
    expect(freed).toHaveBeenCalledTimes(1);
    onlyCard(second.scene);
  });
});

describe("removing the calibration card", () => {
  it("removes and frees it on show(null), once", () => {
    const scene = stubScene();
    const { host } = setup(scene);
    host.show(300);
    const card = onlyCard(scene.scene);
    const freed = vi.spyOn(materialOf(card), "dispose");

    host.show(null);
    expect(cards(scene.scene)).toHaveLength(0);
    expect(freed).toHaveBeenCalledTimes(1);
    host.show(null);
    expect(freed).toHaveBeenCalledTimes(1);
  });

  it("removes and frees it on release, and a second release frees nothing", () => {
    const scene = stubScene();
    const { host } = setup(scene);
    host.show(300);
    const card = onlyCard(scene.scene);
    const freed = vi.spyOn(materialOf(card), "dispose");

    host.release();
    expect(cards(scene.scene)).toHaveLength(0);
    expect(freed).toHaveBeenCalledTimes(1);
    host.release();
    expect(freed).toHaveBeenCalledTimes(1);
  });

  it("frees it on dispose, from the scene it was added to even after the active scene left", () => {
    const scene = stubScene();
    const { host, setActive } = setup(scene);
    host.show(300);
    const card = onlyCard(scene.scene);
    const freed = vi.spyOn(materialOf(card), "dispose");

    setActive(undefined);
    host.dispose();
    expect(cards(scene.scene)).toHaveLength(0);
    expect(freed).toHaveBeenCalledTimes(1);
    host.dispose();
    expect(freed).toHaveBeenCalledTimes(1);
  });
});

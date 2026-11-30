// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's `flasher` subentities: the model, the wave, the colour cycle and
 * the one reader every flashing body shares (the buoys, and from plan 22.3-06
 * the three main stations).
 *
 * The content build resolves each ship's flashers from `shipdata.plist` into
 * the GLB scene `extras` (`flasherLights` in
 * `tools/oolite-ingest/convert/glb.ts`), one list per ship key under
 * `extras.oolite.flashers`. `GLTFLoader` puts a scene's extras on
 * `gltf.scene.userData`, which is where the reader looks.
 *
 * Colour contract: a light's `colors` are Oolite's raw colour components, the
 * HSB value with the saturation scaled by 0.75 that `flasherLights` builds
 * (`glb.ts`, after `setUpColors`). They are drawn as they are, in the working
 * space, through the tone map (plan 22.3-06); no reader converts them a
 * second time.
 *
 * The extras are data fetched at runtime, so the reader is a boundary: it
 * checks every field and caps the list at `MAX_FLASHERS`, failing by name, so
 * a corrupted asset can neither reach the renderer nor size a buffer.
 */

import type { GLTF } from "three/addons/loaders/GLTFLoader.js";

/** One flasher as the build wrote it (see `FlasherLight` in the ingest tool). */
export interface FlasherLight {
  /** glTF coordinates: Oolite's position with Z negated. */
  readonly position: readonly [number, number, number];
  /** Oolite's `size`: the billboard spans twice this on each axis. */
  readonly size: number;
  /** Oolite's `frequency` as authored; the wave runs at twice this. */
  readonly frequency: number;
  readonly phase: number;
  readonly brightFraction: number;
  /** Oolite's raw colour components, one entry per colour of the cycle. */
  readonly colors: readonly (readonly [number, number, number])[];
}

/**
 * The most lights one list may carry. Every stock list holds at most 14 (the
 * main stations); the cap bounds what a corrupted asset can allocate.
 */
export const MAX_FLASHERS = 32;

/**
 * Oolite's flasher brightness for one moment (`OOFlasherEntity.m` `update:`).
 *
 *   wave = sin(2 * frequency * pi * (time + phase))
 *
 * mapped so the light rests at `brightFraction` and swings to 1 and to 0. A
 * zero frequency is a steady light at full brightness.
 */
export function flasherBrightness(
  light: Pick<FlasherLight, "frequency" | "phase" | "brightFraction">,
  elapsedSeconds: number,
): number {
  if (light.frequency === 0) return 1;
  const wave = Math.sin(
    2 * light.frequency * Math.PI * (elapsedSeconds + light.phase),
  );
  const fraction = light.brightFraction;
  const threshold = Math.cos(fraction * Math.PI);
  if (wave > threshold) {
    return fraction + ((1 - fraction) / (1 - threshold)) * (wave - threshold);
  }
  if (wave < threshold) {
    return fraction + (fraction / (threshold + 1)) * (wave - threshold);
  }
  return fraction;
}

/**
 * Which colour of the cycle a flasher shows.
 *
 * Oolite steps to the next colour when the wave turns upward below zero, that
 * is at its minimum: once per period, at three quarters of the way through.
 * Oolite keeps a running state for that step; here it is computed from the
 * time alone, so a paused, reloaded or replayed scene shows the same light.
 */
export function flasherColourIndex(
  light: Pick<FlasherLight, "frequency" | "phase">,
  elapsedSeconds: number,
  count: number,
): number {
  if (count <= 1 || light.frequency === 0) return 0;
  // The wave's argument in half-turns; one period is 2, the minimum is at 1.5.
  const halfTurns = 2 * light.frequency * (elapsedSeconds + light.phase);
  const periods = Math.floor((halfTurns + 0.5) / 2);
  return ((periods % count) + count) % count;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTriple(value: unknown): value is readonly [number, number, number] {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((item) => typeof item === "number" && Number.isFinite(item))
  );
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** The `oolite.flashers` map of a loaded model's scene extras, if any. */
function flasherMap(gltf: GLTF): Readonly<Record<string, unknown>> | null {
  const userData: unknown = gltf.scene.userData;
  if (!isRecord(userData)) return null;
  const oolite = userData["oolite"];
  if (!isRecord(oolite)) return null;
  const flashers = oolite["flashers"];
  return isRecord(flashers) ? flashers : null;
}

/**
 * Whether the model's scene extras carry a flasher list for `key`, whatever
 * its contents. A model built before its flashers were compiled has none (its
 * hull can still be drawn); a list that is present but malformed is refused by
 * `readFlasherList`.
 */
export function hasFlasherList(gltf: GLTF, key: string): boolean {
  const map = flasherMap(gltf);
  return map !== null && map[key] !== undefined;
}

function parseLight(
  item: unknown,
  index: number,
  key: string,
  label: string,
): FlasherLight {
  const record = isRecord(item) ? item : {};
  const { position, size, frequency, phase, brightFraction, colors } = record;
  if (
    !isTriple(position) ||
    !isFiniteNumber(size) ||
    size <= 0 ||
    !isFiniteNumber(frequency) ||
    !isFiniteNumber(phase) ||
    !isFiniteNumber(brightFraction) ||
    brightFraction <= 0 ||
    brightFraction >= 1 ||
    !Array.isArray(colors) ||
    colors.length === 0 ||
    !colors.every(isTriple)
  ) {
    throw new Error(
      `Wegolite: flasher ${String(index)} of "${key}" in the ${label} is malformed.`,
    );
  }
  return { position, size, frequency, phase, brightFraction, colors };
}

/**
 * Read the flashers filed under `key` from a loaded model's scene extras.
 *
 * `label` names the model in the messages ("buoy model", "coriolis station
 * model").
 *
 * @throws {Error} when the list is missing or empty, holds more than
 *   `MAX_FLASHERS` lights, or has a malformed light (a non-finite triple, a
 *   non-positive size, a bright fraction outside (0, 1), an empty or malformed
 *   colour list): a body is drawn from its own record or not at all.
 */
export function readFlasherList(
  gltf: GLTF,
  key: string,
  label: string,
): FlasherLight[] {
  const list = flasherMap(gltf)?.[key];
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error(
      `Wegolite: the ${label} carries no flasher lights for "${key}".`,
    );
  }
  if (list.length > MAX_FLASHERS) {
    throw new Error(
      `Wegolite: the ${label} carries ${String(list.length)} flasher lights for "${key}", more than ${String(MAX_FLASHERS)}.`,
    );
  }
  return list.map((item: unknown, index) =>
    parseLight(item, index, key, label),
  );
}

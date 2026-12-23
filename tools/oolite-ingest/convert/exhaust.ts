// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * `shipdata.plist` `exhaust` → the plumes of a compiled record (DATA-19).
 *
 * Each entry of the list is one string of six numbers, possibly with several
 * spaces between them: `OOExhaustPlumeEntity.m:69-83` reads the position from
 * the first three and the scale from the last three.
 */

import { contentError } from "../content-error.js";
import {
  MAX_EXHAUST_PLUMES,
  MAX_EXHAUST_SCALE_Z,
  MIN_EXHAUST_SCALE_Z,
  type ExhaustPlume,
} from "../../../src/content/schemas/exhaust.js";
import { SHIPDATA_FILE } from "./ships.js";

function fail(key: string, detail: string): never {
  throw contentError("SCHEMA", SHIPDATA_FILE, key, { excerpt: detail });
}

/**
 * The plumes of the record `key` in the authored order, as float32 numbers with
 * negative zero normalised to zero; none when the key is absent.
 *
 * @throws {ContentError} SCHEMA naming the key when the value is not a list of
 * strings of exactly six finite numbers, holds more than `MAX_EXHAUST_PLUMES`
 * plumes, or has a z scale outside 0.5 to 2.0, which Oolite would replace by
 * 1.0 (`OOExhaustPlumeEntity.m:86-92`).
 */
export function exhaustExtra(
  key: string,
  extras: Record<string, unknown>,
): ExhaustPlume[] {
  const value = extras["exhaust"];
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    return fail(key, `exhaust is not a list: ${JSON.stringify(value)}`);
  }
  if (value.length > MAX_EXHAUST_PLUMES) {
    return fail(
      key,
      `exhaust has ${String(value.length)} plumes, more than ${String(MAX_EXHAUST_PLUMES)}`,
    );
  }
  return value.map((line: unknown): ExhaustPlume => {
    const parts =
      typeof line === "string" ? line.trim().split(/\s+/).map(Number) : [];
    if (parts.length !== 6 || !parts.every((part) => Number.isFinite(part))) {
      return fail(
        key,
        `exhaust plume is not six numbers: ${JSON.stringify(line)}`,
      );
    }
    const [x = 0, y = 0, z = 0, width = 0, height = 0, length = 0] = parts.map(
      (part) => {
        const single = Math.fround(part);
        return single === 0 ? 0 : single;
      },
    );
    if (length < MIN_EXHAUST_SCALE_Z || length > MAX_EXHAUST_SCALE_Z) {
      return fail(
        key,
        `exhaust z scale is outside 0.5 to 2.0: ${JSON.stringify(line)}`,
      );
    }
    return { position: [x, y, z], scale: [width, height, length] };
  });
}

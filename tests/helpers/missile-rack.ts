// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

import type { MissileKey } from "../../src/sim/world/limits.js";

/** A rack of `count` plain missiles, for a test that only means a count. */
export function plainRack(count: number): readonly MissileKey[] {
  return Array.from({ length: count }, (): MissileKey => "EQ_MISSILE");
}

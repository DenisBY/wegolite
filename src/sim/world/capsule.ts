// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The NPC escape capsule (AI-17, Phase 32): the one place in `src` that names
 * its record key.
 *
 * Oolite's capsule is the `escape-capsule` record of `shipdata.plist`
 * (`:4414-4417`, like the template at `:2085-2126`), whose key is also its only
 * role (`:2125`). Every other module refers to it through `ESCAPE_CAPSULE_KEY`:
 * the tripwire `tests/guards/capsule-explosion-tripwire.test.ts` allows the
 * quoted key on exactly one non-comment line of `src`, this module's constant,
 * so the key has one spelling (plan 32-04, D-09).
 *
 * Pure simulation: no Three.js, no DOM and no content import; the capsule's
 * record values reach the world through the step options.
 */

import type { Entity } from "./entity.js";

/**
 * The escape capsule's record key and primary role, `escape-capsule`. The only
 * quoted spelling of the key in `src` (the capsule tripwire).
 */
export const ESCAPE_CAPSULE_KEY = "escape-capsule";

/**
 * Whether `entity` is a live escape capsule: a ship that is not dead, whose
 * record is the capsule's and which is not an abandoned hulk.
 */
export function isEscapeCapsule(entity: Entity): boolean {
  return (
    entity.kind === "ship" &&
    !entity.dead &&
    entity.specKey === ESCAPE_CAPSULE_KEY &&
    !entity.hulk
  );
}

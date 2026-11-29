// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The measured numbers of the traffic-on station ram (Phase 22.2, plan 22.2-08),
 * shared by the browser spec (`tests/e2e/docking-traffic.spec.ts`) and the unit
 * test that pins them to the stage's own contact test
 * (`tests/sim/ram-contact.test.ts`), so the literal cannot drift from the hull
 * data unnoticed.
 */

/**
 * The distance from the Coriolis' centre along the port's right axis at which
 * the player's hull (nose to the centre) first touches the station's octree at
 * station angle 0, in metres (the stage's own contact test, measured 2026-11-28).
 */
export const HULL_SIDE_CONTACT = 535.07;

/** The run-up of the ram: the ship starts this far outside the contact, in m. */
export const RAM_RUN_UP = 10;

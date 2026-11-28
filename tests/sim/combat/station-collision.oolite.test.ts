// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player against the Coriolis faceplate, replayed against real Oolite
 * (Phase 22.2 plan 01, D-06a, WORLD-21 and DOCK-09).
 *
 * `tests/fixtures/oolite-reference/station-collision.json` holds numbers read
 * from Oolite 1.93.1-255 in the reference container (`tools/oolite-reference/
 * README.md`, section "Station collision measurement (Phase 22.2)"): the
 * player's Cobra flying nose first into the faceplate, 300 m beside the dock
 * axis, at a set approach speed with the engine at rest. Every measured number
 * is the string `String(value)` exactly as the probe logged it. For each
 * contact the fixture keeps the frame callback before the contact (`pre`, the
 * state the collision pass tested and the response started from) and the one
 * after it (`post`), with the frame time of the contact frame.
 *
 * The replay feeds `pre` to the kernel (`collideWithShip`, the station as the
 * other side, never destroyable and never moved), applies the player's drift
 * braking for the frame (`brakePlayerDrift`, the C moves, then brakes, in the
 * same update) and routes the damage through `routeScrapeDamage` followed by
 * the frame's shield and energy recharge, then compares with `post`: 0.001 m/s
 * per velocity component and 0.001 points on both shields and the energy. Any
 * contact outside that is a DIFFERS: it is never a pass (D-06a: if real Oolite
 * differs, what real Oolite does is ported, through a replan).
 *
 * The position is not compared: the C's nudge is `10 x getTimeDelta`
 * (`ShipEntity.m:11138`), which depends on the frame time of the machine, and
 * the kernel's nudge is the fixed tick. The bump records (E-131, D-03a) are
 * numbers for the owner's decision and are checked for shape and internal
 * consistency only.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";
import { z } from "zod";

import { PLAYER_MASS_KG } from "../../../src/sim/combat/constants.js";
import { collideWithShip } from "../../../src/sim/combat/response.js";
import {
  rechargeEnergyAndShields,
  routeScrapeDamage,
} from "../../../src/sim/combat/shields.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import { brakePlayerDrift } from "../../../src/sim/flight/drift.js";
import { vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";

/** Replay tolerance: 0.001 m/s per velocity component, 0.001 points of shield or energy. */
const TOLERANCE = 0.001;

/** A measured number: the exact string a JS number prints as. */
const MeasuredNumber = z
  .string()
  .refine(
    (text) => Number.isFinite(Number(text)) && String(Number(text)) === text,
    { message: "not the String(value) of a finite number" },
  );
const MeasuredVec3 = z.tuple([MeasuredNumber, MeasuredNumber, MeasuredNumber]);
type MeasuredVec3Type = z.infer<typeof MeasuredVec3>;

const Sample = z.object({
  position: MeasuredVec3,
  velocity: MeasuredVec3,
  forward: MeasuredVec3,
  forwardShield: MeasuredNumber,
  aftShield: MeasuredNumber,
  energy: MeasuredNumber,
});

const Faceplate = z.object({
  session: z.string().min(1),
  approachSpeed: MeasuredNumber,
  contactFrame: MeasuredNumber,
  frameDt: MeasuredNumber,
  contactPart: z.object({
    dataKey: z.string().min(1),
    isSubEntity: z.enum(["true", "false"]),
    mass: MeasuredNumber,
  }),
  pre: Sample,
  post: Sample,
  stationPosition: MeasuredVec3,
  stationVelocity: MeasuredVec3,
});

const Bump = z.object({
  session: z.string().min(1),
  approachSpeed: MeasuredNumber,
  pythonMass: MeasuredNumber,
  pythonRadius: MeasuredNumber,
  firstContactFrame: MeasuredNumber,
  lastContactFrame: MeasuredNumber,
  jamFrames: MeasuredNumber,
  jamSeconds: MeasuredNumber,
  frameDts: z.array(MeasuredNumber).min(1),
  contactFrames: MeasuredNumber,
  pushFrames: MeasuredNumber,
  otherCallPushFrames: MeasuredNumber,
});

const Fixture = z.object({
  source: z.object({
    oolite: z.string().min(1),
    appimageSha256: z.string().regex(/^[0-9a-f]{64}$/),
    wrapperGitSha: z.string().min(1),
    wrapperToolTree: z.string().min(1),
    measured: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    probe: z.string().min(1),
    note: z.string().min(1),
  }),
  station: z.object({
    key: z.string().min(1),
    mass: MeasuredNumber,
    collisionRadius: MeasuredNumber,
    energy: MeasuredNumber,
  }),
  player: z.object({
    mass: MeasuredNumber,
    collisionRadius: MeasuredNumber,
    maxForwardShield: MeasuredNumber,
    maxAftShield: MeasuredNumber,
    maxEnergy: MeasuredNumber,
    thrust: MeasuredNumber,
  }),
  faceplate: z.array(Faceplate),
  bump: z.array(Bump),
});

const ShipsClient = z.array(
  z.object({
    key: z.string(),
    mass: z.number(),
    collisionRadius: z.number(),
  }),
);

const fixture = Fixture.parse(
  JSON.parse(
    readFileSync(
      new URL(
        "../../fixtures/oolite-reference/station-collision.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ),
);

const ships = ShipsClient.parse(
  JSON.parse(
    readFileSync(
      new URL(
        "../../../src/content/generated/ships-client.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ),
);

function toVec(v: MeasuredVec3Type): Vec3 {
  return vec(Number(v[0]), Number(v[1]), Number(v[2]));
}

function add(a: Vec3, b: Vec3): Vec3 {
  return vec(a.x + b.x, a.y + b.y, a.z + b.z);
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return vec(a.x - b.x, a.y - b.y, a.z - b.z);
}

function within(actual: number, expected: number): number {
  return Math.abs(actual - expected);
}

describe("station collision measurement (Oolite 1.93.1-255)", () => {
  it("holds only measured numbers as exact strings, one record per session", () => {
    // Fixture.parse above rejects a JSON number or a rounded string anywhere.
    const sessions = [
      ...fixture.faceplate.map((f) => f.session),
      ...fixture.bump.map((b) => b.session),
    ];
    expect(new Set(sessions).size).toBe(sessions.length);
    expect(fixture.faceplate.length).toBeGreaterThan(0);
  });

  it("measured the compiled Coriolis and the compiled player mass", () => {
    const compiled = ships.find((ship) => ship.key === fixture.station.key);
    expect(compiled).toBeDefined();
    expect(fixture.station.mass).toBe(String(compiled?.mass));
    expect(fixture.station.collisionRadius).toBe(
      String(compiled?.collisionRadius),
    );
    expect(fixture.player.mass).toBe(String(PLAYER_MASS_KG));
  });

  describe.each(fixture.faceplate)(
    "faceplate contact $session at $approachSpeed m/s",
    (contact) => {
      it("is a contact with the station itself, the whole hull's mass", () => {
        expect(contact.contactPart.dataKey).toBe(fixture.station.key);
        expect(contact.contactPart.isSubEntity).toBe("false");
        expect(contact.contactPart.mass).toBe(fixture.station.mass);
      });

      it("approached at the set speed with the station at rest", () => {
        const v = toVec(contact.pre.velocity);
        const speed = Math.hypot(v.x, v.y, v.z);
        expect(within(speed, Number(contact.approachSpeed))).toBeLessThan(1e-5);
        expect(toVec(contact.stationVelocity)).toEqual(vec(0, 0, 0));
      });

      it("rebounds the player as the kernel does (verdict SAME on velocity)", () => {
        const dt = Number(contact.frameDt);
        const response = collideWithShip({
          self: {
            position: toVec(contact.pre.position),
            velocity: toVec(contact.pre.velocity),
            mass: PLAYER_MASS_KG,
            energy: Number(contact.pre.energy),
            destroyable: true,
          },
          other: {
            position: toVec(contact.stationPosition),
            velocity: toVec(contact.stationVelocity),
            mass: Number(fixture.station.mass),
            energy: Number(fixture.station.energy),
            destroyable: false,
          },
        });
        expect(response.kind).toBe("collided");
        if (response.kind !== "collided") return;

        const moved = add(toVec(contact.pre.velocity), response.dv1);
        const braked = brakePlayerDrift(
          moved,
          dt,
          Number(fixture.player.thrust),
          1,
        );
        const measured = toVec(contact.post.velocity);
        const error = sub(braked, measured);
        expect(Math.abs(error.x)).toBeLessThanOrEqual(TOLERANCE);
        expect(Math.abs(error.y)).toBeLessThanOrEqual(TOLERANCE);
        expect(Math.abs(error.z)).toBeLessThanOrEqual(TOLERANCE);
      });

      it("splits the damage between shield and energy as the kernel does (verdict SAME)", () => {
        const dt = Number(contact.frameDt);
        const pre = contact.pre;
        const response = collideWithShip({
          self: {
            position: toVec(pre.position),
            velocity: toVec(pre.velocity),
            mass: PLAYER_MASS_KG,
            energy: Number(pre.energy),
            destroyable: true,
          },
          other: {
            position: toVec(contact.stationPosition),
            velocity: toVec(contact.stationVelocity),
            mass: Number(fixture.station.mass),
            energy: Number(fixture.station.energy),
            destroyable: false,
          },
        });
        expect(response.kind).toBe("collided");
        if (response.kind !== "collided") return;

        const state = createPlayerCombatState();
        state.fwdShield = Number(pre.forwardShield);
        state.aftShield = Number(pre.aftShield);
        state.energy = Number(pre.energy);
        if (response.applied1) {
          routeScrapeDamage(
            state,
            response.dam1,
            sub(toVec(contact.stationPosition), toVec(pre.position)),
            toVec(pre.forward),
          );
        }
        // The player's update recharges after `manageCollisions` in the same frame.
        rechargeEnergyAndShields(state, dt);

        expect(
          within(state.fwdShield, Number(contact.post.forwardShield)),
        ).toBeLessThanOrEqual(TOLERANCE);
        expect(
          within(state.aftShield, Number(contact.post.aftShield)),
        ).toBeLessThanOrEqual(TOLERANCE);
        expect(
          within(state.energy, Number(contact.post.energy)),
        ).toBeLessThanOrEqual(TOLERANCE);
      });
    },
  );

  describe.each(fixture.bump)(
    "python bump $session at $approachSpeed m/s",
    (bump) => {
      it("has frames, seconds and counts that agree with each other", () => {
        const first = Number(bump.firstContactFrame);
        const last = Number(bump.lastContactFrame);
        expect(last).toBeGreaterThanOrEqual(first);
        expect(Number(bump.jamFrames)).toBe(last - first + 1);
        expect(Number(bump.contactFrames)).toBeLessThanOrEqual(
          Number(bump.jamFrames),
        );
        expect(Number(bump.contactFrames)).toBeGreaterThanOrEqual(1);
        expect(Number(bump.pushFrames)).toBeLessThanOrEqual(
          Number(bump.jamFrames),
        );
        expect(Number(bump.otherCallPushFrames)).toBeLessThanOrEqual(
          Number(bump.pushFrames),
        );
        expect(bump.frameDts).toHaveLength(Number(bump.jamFrames));
        const summed = bump.frameDts.reduce(
          (sum, text) => sum + Number(text),
          0,
        );
        expect(within(summed, Number(bump.jamSeconds))).toBeLessThan(1e-9);
        expect(Number(bump.jamSeconds)).toBeGreaterThan(0);
      });
    },
  );
});

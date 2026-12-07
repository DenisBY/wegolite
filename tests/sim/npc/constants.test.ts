// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The NPC steering ledger is pinned to the Oolite literals it cites (AI-01,
 * plan 14-09, PITFALLS 6). Each expected number is written from the Oolite
 * source line named beside it, never from the module under test; a drift in the
 * ledger fails here. The pins are the single place a later plan has to touch
 * when it changes a ledger value deliberately.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { TICKS_PER_SECOND } from "../../../src/sim/ai/time.js";
import { SCANNER_MAX_RANGE as COMBAT_SCANNER_MAX_RANGE } from "../../../src/sim/combat/constants.js";
import * as ledger from "../../../src/sim/npc/constants.js";
import { listSrcFiles } from "../../guards/source-scan.js";

describe("the flight model constants", () => {
  it.each([
    ["SHIP_THRUST_FACTOR", ledger.SHIP_THRUST_FACTOR, 5], // ShipEntity.h:46
    ["STICK_ROLL_RATE", ledger.STICK_ROLL_RATE, 2], // ShipEntity.m:7021
    ["STICK_PITCH_RATE", ledger.STICK_PITCH_RATE, 4], // ShipEntity.m:7022
    ["STICK_REVERSAL_FACTOR", ledger.STICK_REVERSAL_FACTOR, 4], // ShipEntity.m:7026, 7028
    ["STICK_ZERO_FACTOR", ledger.STICK_ZERO_FACTOR, 2], // ShipEntity.m:7034, 7036
    ["MIN_HYPERSPEED_FACTOR", ledger.MIN_HYPERSPEED_FACTOR, 32], // PlayerEntity.h:296
  ])("%s is %d", (_name, actual, expected) => {
    expect(actual).toBe(expected);
  });

  it("the stock stats are 160, 2.0, 1.0 and 15.0 (ShipEntity.m:263-270)", () => {
    expect(ledger.DEFAULT_MAX_FLIGHT_SPEED).toBe(160);
    expect(ledger.DEFAULT_MAX_FLIGHT_ROLL).toBe(2);
    expect(ledger.DEFAULT_MAX_FLIGHT_PITCH).toBe(1);
    expect(ledger.DEFAULT_THRUST).toBe(15);
  });

  it("SCANNER_MAX_RANGE is 25600 (Entity.h:49) and agrees with the combat ledger", () => {
    expect(ledger.SCANNER_MAX_RANGE).toBe(25600);
    expect(ledger.SCANNER_MAX_RANGE).toBe(COMBAT_SCANNER_MAX_RANGE);
  });

  it("MAX_COS is cos(5 degrees) rounded to 0.995 (ShipEntity.h:142-143)", () => {
    expect(ledger.MAX_COS).toBe(0.995);
    expect(ledger.MAX_COS2).toBe(0.995 * 0.995);
    // "cos(5 degrees) is close enough": 0.99619, so 0.995 sits just below it.
    expect(Math.cos((5 * Math.PI) / 180)).toBeGreaterThan(ledger.MAX_COS);
  });
});

describe("the navigation steering constants", () => {
  it.each([
    ["TRACK_MIN_D", ledger.TRACK_MIN_D, 0.004], // ShipEntity.m:9464
    ["TRACK_PRECISION", ledger.TRACK_PRECISION, 0.9025], // :9466
    ["TRACK_MAX_COS_CEILING", ledger.TRACK_MAX_COS_CEILING, 0.99999], // :9488-9490
    ["TRACK_STICK_STEP", ledger.TRACK_STICK_STEP, 0.125], // :9530
    ["TRACK_FACTOR_CAP", ledger.TRACK_FACTOR_CAP, 8], // :9527
    ["TRACK_PITCH_FALLBACK", ledger.TRACK_PITCH_FALLBACK, 0.01], // :9564
    ["PITCHING_OVER_COS", ledger.PITCHING_OVER_COS, 0.707], // :9513
    ["FLY_TO_MIN_CONFIDENCE", ledger.FLY_TO_MIN_CONFIDENCE, 0.2], // :5071-5072
    ["FLY_TO_ETA_SPEED_FACTOR", ledger.FLY_TO_ETA_SPEED_FACTOR, 0.51], // :5085
    ["FLY_TO_NO_THRUST_SLOWDOWN", ledger.FLY_TO_NO_THRUST_SLOWDOWN, 4], // :5086
    [
      "FLY_TO_TURN_SPEED_COEFFICIENT",
      ledger.FLY_TO_TURN_SPEED_COEFFICIENT,
      0.05,
    ], // :5087
    ["FLY_TO_ORBIT_FACTOR", ledger.FLY_TO_ORBIT_FACTOR, 5], // :5095
    ["FLY_TO_SPEED_CUT", ledger.FLY_TO_SPEED_CUT, 0.5], // :5096
    ["FLY_TO_FRUSTRATION_RELIEF", ledger.FLY_TO_FRUSTRATION_RELIEF, 0.25], // :5119
    ["FLY_TO_FRUSTRATION_LIMIT", ledger.FLY_TO_FRUSTRATION_LIMIT, 15], // :5124
    ["FLY_TO_SLOWDOWN_LIMIT_FACTOR", ledger.FLY_TO_SLOWDOWN_LIMIT_FACTOR, 10], // :5124
    ["FLY_TO_SLOWDOWN_RESET_FACTOR", ledger.FLY_TO_SLOWDOWN_RESET_FACTOR, 5], // :5127
    ["FACE_PRECISION", ledger.FACE_PRECISION, 0.9], // :4927
    ["FACE_MIN_RANGE", ledger.FACE_MIN_RANGE, 1], // :4926
    ["FACE_FRUSTRATION_LIMIT", ledger.FACE_FRUSTRATION_LIMIT, 15], // :4945
    ["FACE_ESCAPE_PITCH", ledger.FACE_ESCAPE_PITCH, 0.5], // :4950
    ["FACE_DAMPING_FRUSTRATION", ledger.FACE_DAMPING_FRUSTRATION, 5], // :4958
    ["FACE_DAMPING_CONFIDENCE", ledger.FACE_DAMPING_CONFIDENCE, 0.5], // :4958
    ["FACE_DAMPING_SHARE", ledger.FACE_DAMPING_SHARE, 0.5], // :4959
  ])("%s is %d", (_name, actual, expected) => {
    expect(actual).toBe(expected);
  });
});

describe("the combat AI tiers (ShipEntity.h:123-137)", () => {
  const tiers = {
    COMBAT_AI_CONFIDENCE_FACTOR: 1250000, // :123
    COMBAT_AI_ISNT_AWFUL: 0, // :124
    COMBAT_AI_IS_SMART: 5, // :126
    COMBAT_AI_FLEES_BETTER: 6, // :128
    COMBAT_AI_DOGFIGHTER: 6.5, // :130
    COMBAT_AI_TRACKS_CLOSER: 7.5, // :132
    COMBAT_AI_USES_SNIPING: 8.5, // :133
    COMBAT_AI_FLEES_BETTER_2: 9, // :135
    COMBAT_AI_STANDARD_REACTION_TIME: 1.5, // :137
  } as const;

  it("every tier has its Oolite value", () => {
    for (const [name, value] of Object.entries(tiers)) {
      expect((ledger as Record<string, unknown>)[name], name).toBe(value);
    }
  });

  it("the ledger exports exactly these COMBAT_AI_ names, each once", () => {
    const exported = Object.keys(ledger)
      .filter((name) => name.startsWith("COMBAT_AI_"))
      .sort();
    expect(exported).toEqual(Object.keys(tiers).sort());
  });

  it("no other file under src/sim defines a COMBAT_AI_ constant", () => {
    const definitions = new Map<string, string[]>();
    for (const path of listSrcFiles().filter((file) =>
      file.startsWith("src/sim/"),
    )) {
      const text = readFileSync(path, "utf8");
      for (const match of text.matchAll(
        /^\s*(?:export\s+)?const\s+(COMBAT_AI_[A-Z0-9_]+)\b/gm,
      )) {
        const name = match[1];
        if (name === undefined) continue;
        definitions.set(name, [...(definitions.get(name) ?? []), path]);
      }
    }
    for (const [name, files] of definitions) {
      expect(files, name).toHaveLength(1);
    }
    expect([...definitions.keys()].sort()).toEqual(Object.keys(tiers).sort());
  });
});

describe("the target sensing and trackPrimaryTarget constants (plan 14-12)", () => {
  it.each([
    ["CAN_TRACK_RANGE2_FACTOR", ledger.CAN_TRACK_RANGE2_FACTOR, 1.5625], // ShipEntity.m:8706
    ["AIM_TOLERANCE_BASE", ledger.AIM_TOLERANCE_BASE, 240], // :1138
    ["AIM_TOLERANCE_ACCURACY_FACTOR", ledger.AIM_TOLERANCE_ACCURACY_FACTOR, 18], // :1138
    ["AIM_BEST_COS_AWFUL", ledger.AIM_BEST_COS_AWFUL, 0.99999], // :9764
    ["AIM_BEST_COS_BETTER", ledger.AIM_BEST_COS_BETTER, 0.999999], // :9767
    ["AIM_BEST_COS_DEADLY", ledger.AIM_BEST_COS_DEADLY, 0.9999999], // :9773
    ["AIM_DEADLY_DIVISOR", ledger.AIM_DEADLY_DIVISOR, 5], // :9775
    ["AIM_TOLERANCE_SCALE", ledger.AIM_TOLERANCE_SCALE, 100000000], // :9804
    ["AIM_AFT_AWFUL_FACTOR", ledger.AIM_AFT_AWFUL_FACTOR, 1.3], // :9777-9778
    ["PRIMARY_MIN_D", ledger.PRIMARY_MIN_D, 0.004], // :9121
    ["PRIMARY_MIN_D_PRECISE", ledger.PRIMARY_MIN_D_PRECISE, 0.0004], // :9131
    ["PRIMARY_MISSED_SHOT_STEP", ledger.PRIMARY_MISSED_SHOT_STEP, 0.0001], // :9136
    ["PRIMARY_MIN_D_FLOOR", ledger.PRIMARY_MIN_D_FLOOR, 0.001], // :9137
    ["AIM_MISSED_SHOT_DIVISOR", ledger.AIM_MISSED_SHOT_DIVISOR, 4], // :9769
    ["PRIMARY_MAX_FACTOR", ledger.PRIMARY_MAX_FACTOR, 8], // :9122
    ["PRIMARY_R_MAX_FACTOR", ledger.PRIMARY_R_MAX_FACTOR, 0.125], // :9123
    ["PRIMARY_PITCH_DIVISOR", ledger.PRIMARY_PITCH_DIVISOR, 0.125], // :9128
    ["PRIMARY_PRECISE_MULTIPLIER", ledger.PRIMARY_PRECISE_MULTIPLIER, 3], // :9132-9133
    ["PRIMARY_PITCH_OVER_START_COS", ledger.PRIMARY_PITCH_OVER_START_COS, -0.5], // :9158
    ["PRIMARY_PITCH_OVER_END_COS", ledger.PRIMARY_PITCH_OVER_END_COS, 0.707], // :9166
    ["PRIMARY_PITCH_LIMIT_SHARE", ledger.PRIMARY_PITCH_LIMIT_SHARE, 0.9], // :9212
    ["PRIMARY_AVOID_RANGE_FACTOR", ledger.PRIMARY_AVOID_RANGE_FACTOR, 100], // :9079
    ["PRIMARY_AVOID_DOT", ledger.PRIMARY_AVOID_DOT, -0.1], // :9084
    ["PRIMARY_JINK_RANGE", ledger.PRIMARY_JINK_RANGE, 2000], // :9090-9091
    ["PRIMARY_JINK_BOOST", ledger.PRIMARY_JINK_BOOST, 3], // :9093
  ])("%s is %d", (_name, actual, expected) => {
    expect(actual).toBe(expected);
  });
});

describe("the tracking-curve sampling gate", () => {
  it("TRACKING_SAMPLE_TICKS is round(reaction time / 3 * 120) = 60 (ShipEntity.m:5444-5449, 717)", () => {
    // A third of the 1.5 s reaction time is 0.5 s, 60 ticks at 120 Hz.
    expect(ledger.TRACKING_SAMPLE_TICKS).toBe(60);
    expect(ledger.TRACKING_SAMPLE_TICKS).toBe(
      Math.round((1.5 / 3) * TICKS_PER_SECOND),
    );
  });
});

describe("the accuracy draw (ShipEntity.m:667)", () => {
  it("is randf() * 10 - 5", () => {
    expect(ledger.ACCURACY_DRAW_SPAN).toBe(10);
    expect(ledger.ACCURACY_DRAW_OFFSET).toBe(-5);
  });
});

describe("avoid collision, flee and evasive action (plan 14-13)", () => {
  it.each([
    [
      "PROXIMITY_AVOID_DISTANCE_FACTOR",
      ledger.PROXIMITY_AVOID_DISTANCE_FACTOR,
      10,
    ], // Universe.h:101
    ["AVOID_MIDPOINT", ledger.AVOID_MIDPOINT, 0.5], // ShipEntity.m:5929
    ["FLEE_FRUSTRATION_RELIEF", ledger.FLEE_FRUSTRATION_RELIEF, 0.25], // :4862
    ["FLEE_FRUSTRATION_LIMIT", ledger.FLEE_FRUSTRATION_LIMIT, 15], // :4867
    ["EVASIVE_JINK_Z", ledger.EVASIVE_JINK_Z, 400], // :9098, ShipEntityAI.m:383
    ["EVASIVE_JINK_SPAN", ledger.EVASIVE_JINK_SPAN, 256], // :8985
    ["EVASIVE_JINK_OFFSET", ledger.EVASIVE_JINK_OFFSET, 128], // :8989-8999
    ["FLEE_EVASIVE_ASPECT", ledger.FLEE_EVASIVE_ASPECT, 0.9995], // ShipEntityAI.m:387
    ["FLEE_EVASIVE_CHANCE", ledger.FLEE_EVASIVE_CHANCE, 0.15], // ShipEntityAI.m:388
    ["EVASIVE_ROLL_AGREEMENT", ledger.EVASIVE_ROLL_AGREEMENT, 0.3], // :9016
    ["EVASIVE_FRUSTRATION_LIMIT", ledger.EVASIVE_FRUSTRATION_LIMIT, 0.5], // :4021
  ])("%s is %d", (_name, actual, expected) => {
    expect(actual).toBe(expected);
  });
});

describe("attack (plan 14-14)", () => {
  it.each([
    ["ASPECT_ZERO_SNAP", ledger.ASPECT_ZERO_SNAP, 1e-12], // Wegolite addition, not an Oolite number
    ["NO_WEAPON_RANGE", ledger.NO_WEAPON_RANGE, 0], // [nil weaponRange], ShipEntity.m:443-466, 13041-13044
    ["COMBAT_IN_RANGE_FACTOR", ledger.COMBAT_IN_RANGE_FACTOR, 0.035], // ShipEntity.h:56
    ["COMBAT_OUT_RANGE_FACTOR", ledger.COMBAT_OUT_RANGE_FACTOR, 0.5], // :58
    ["COMBAT_WEAPON_RANGE_FACTOR", ledger.COMBAT_WEAPON_RANGE_FACTOR, 1.2], // :60
    ["COMBAT_JINK_OFFSET", ledger.COMBAT_JINK_OFFSET, 500], // :61
    ["NPC_MAX_WEAPON_TEMP", ledger.NPC_MAX_WEAPON_TEMP, 256], // :116
    ["NPC_WEAPON_CUTOUT_F32", ledger.NPC_WEAPON_CUTOUT_F32, 0.8500000238418579], // 0.85f as float32, :117
    ["NPC_WEAPON_TEMP_READY", ledger.NPC_WEAPON_TEMP_READY, 64], // 0.25 * 256, :119
    [
      "NPC_WEAPON_TEMP_USABLE",
      ledger.NPC_WEAPON_TEMP_USABLE,
      Math.fround(217.6), // 0.85f * 256.0f = 217.60000610351562 (the nearest float to 217.6)
    ], // :117, 120
    ["ATTACK_DESIRED_RANGE_SPAN", ledger.ATTACK_DESIRED_RANGE_SPAN, 1250], // ShipEntityAI.m:354
    ["ATTACK_DESIRED_RANGE_BASE", ledger.ATTACK_DESIRED_RANGE_BASE, 750], // :354
    ["ATTACK_SMART_EVASIVE_CHANCE", ledger.ATTACK_SMART_EVASIVE_CHANCE, 0.75], // ShipEntity.m:4102
    ["SNIPER_WEAPON_RANGE", ledger.SNIPER_WEAPON_RANGE, 12500], // :4160
    ["SNIPER_ENTRY_RANGE", ledger.SNIPER_ENTRY_RANGE, 12500], // :4160
    ["SNIPER_BOUNCE_RANGE", ledger.SNIPER_BOUNCE_RANGE, 15000], // :4414-4415
    ["SNIPER_SCANNER_SHARE", ledger.SNIPER_SCANNER_SHARE, 0.8], // :4417
    ["SNIPER_SLOW_DIVISOR", ledger.SNIPER_SLOW_DIVISOR, 10], // :4426
    ["SNIPER_FRUSTRATION_LIMIT", ledger.SNIPER_FRUSTRATION_LIMIT, 3], // :4438
    ["ATTACK_FRUSTRATION_JINK_Z", ledger.ATTACK_FRUSTRATION_JINK_Z, 1000], // :4441, 4699
    ["ATTACK_SUCCESS_GOOD", ledger.ATTACK_SUCCESS_GOOD, 0.999], // :4432, 4690
    [
      "FLY_TO_TARGET_FRUSTRATION_LIMIT",
      ledger.FLY_TO_TARGET_FRUSTRATION_LIMIT,
      3,
    ], // :4696
    ["FLY_TO_TARGET_BACK_OFF_BASE", ledger.FLY_TO_TARGET_BACK_OFF_BASE, 10000], // :4652
    ["FLY_TO_TARGET_AIMED_ASPECT", ledger.FLY_TO_TARGET_AIMED_ASPECT, 0.8], // :4658-4659
    ["FLY_TO_TARGET_SLOW_ASPECT", ledger.FLY_TO_TARGET_SLOW_ASPECT, -0.25], // :4672
    [
      "FLY_FROM_SLOW_FRUSTRATION_DIVISOR",
      ledger.FLY_FROM_SLOW_FRUSTRATION_DIVISOR,
      4,
    ], // :4747
    ["FLY_FROM_FRUSTRATION_LIMIT", ledger.FLY_FROM_FRUSTRATION_LIMIT, 10], // :4750
    ["FLY_FROM_CHANCE", ledger.FLY_FROM_CHANCE, 0.3], // :4751, 4753, 4757
    ["FLY_FROM_SPEED_FACTOR", ledger.FLY_FROM_SPEED_FACTOR, 2], // :4759, 4768
    ["FLY_FROM_HALVING", ledger.FLY_FROM_HALVING, 2], // :4758, 4763
    ["FLY_FROM_MIN_SPEED_SHARE", ledger.FLY_FROM_MIN_SPEED_SHARE, 0.5], // :4771
    ["FLY_FROM_JINK_WEIGHT", ledger.FLY_FROM_JINK_WEIGHT, 15], // :4775
    ["FLY_FROM_TURN_DIVISOR", ledger.FLY_FROM_TURN_DIVISOR, 6.28], // :4775
    ["FLY_FROM_DODGE_FRONT", ledger.FLY_FROM_DODGE_FRONT, 0.99999], // :4794
    ["FLY_FROM_DODGE_BEHIND", ledger.FLY_FROM_DODGE_BEHIND, -0.999], // :4794
    ["SIX_HEAD_ON_SHARE", ledger.SIX_HEAD_ON_SHARE, 0.5], // :4511
    ["SIX_VECTOR_IN_DISTANCE", ledger.SIX_VECTOR_IN_DISTANCE, 750], // :4523
    ["SIX_STANDSTILL_SPEED", ledger.SIX_STANDSTILL_SPEED, 0.2], // :4523
    ["SIX_STANDSTILL_ID_MASK", ledger.SIX_STANDSTILL_ID_MASK, 14], // :4523
    ["SIX_STANDSTILL_ID_BOUND", ledger.SIX_STANDSTILL_ID_BOUND, 4], // :4523
    ["SIX_VECTOR_IN_MAX_SHARE", ledger.SIX_VECTOR_IN_MAX_SHARE, 0.4], // :4526
    ["SIX_BEHIND_SHARE", ledger.SIX_BEHIND_SHARE, 0.5], // :4533
    ["TWELVE_ABOVE", ledger.TWELVE_ABOVE, 1250], // :4552
    ["SIX_CONFIDENCE_LIMIT", ledger.SIX_CONFIDENCE_LIMIT, 0.85], // :4559
    ["SIX_FRUSTRATION_RELIEF", ledger.SIX_FRUSTRATION_RELIEF, 0.75], // :4562
    ["SIX_FRUSTRATION_LIMIT", ledger.SIX_FRUSTRATION_LIMIT, 10], // :4565
    ["SIX_VECTOR_IN_ASPECT", ledger.SIX_VECTOR_IN_ASPECT, 0.75], // :4565
    ["BREAK_OFF_SLOW_FRUSTRATION", ledger.BREAK_OFF_SLOW_FRUSTRATION, 15], // :3917
    [
      "BREAK_OFF_HAND_OVER_FRUSTRATION",
      ledger.BREAK_OFF_HAND_OVER_FRUSTRATION,
      10,
    ], // :3932
    ["BREAK_OFF_FAR_RANGE", ledger.BREAK_OFF_FAR_RANGE, 3000], // :3921
    ["BREAK_OFF_ROLL_COEFFICIENT", ledger.BREAK_OFF_ROLL_COEFFICIENT, 1.6], // :3921
    ["BREAK_OFF_DOGFIGHT_ASPECT", ledger.BREAK_OFF_DOGFIGHT_ASPECT, -0.75], // :3930
    ["BREAK_OFF_HAND_OVER_ASPECT", ledger.BREAK_OFF_HAND_OVER_ASPECT, 0.85], // :3932
    ["DOGFIGHT_CLOSE_FACTOR", ledger.DOGFIGHT_CLOSE_FACTOR, 2.5], // :3957
    ["DOGFIGHT_BEHIND_ASPECT", ledger.DOGFIGHT_BEHIND_ASPECT, -0.5], // :3962, 3964
    ["DOGFIGHT_SIDE_ASPECT", ledger.DOGFIGHT_SIDE_ASPECT, 0.3], // :3967
    ["DOGFIGHT_BREAK_OFF_ASPECT", ledger.DOGFIGHT_BREAK_OFF_ASPECT, 0.85], // :3974
    ["DOGFIGHT_FRUSTRATION_LIMIT", ledger.DOGFIGHT_FRUSTRATION_LIMIT, 10], // :3982
  ])("%s is %d", (_name, actual, expected) => {
    expect(actual).toBe(expected);
  });

  it("the speed factor tables are the literals of the cited lines", () => {
    expect(ledger.FLY_TO_TARGET_SPEEDS).toEqual({
      aimedTarget: 1.25, // :4660
      aimedMax: 0.8, // :4660
      matchTarget: 1.05, // :4663
      matchMax: 0.25, // :4663
      patient: 0.1, // :4666
      farTarget: 1.5, // :4670
      slowTarget: 0.5, // :4673
      slowBehindTarget: 1.25, // :4675
      slowMax: 0.5, // :4673, 4675
      approachTarget: 3, // :4683
    });
    expect(ledger.SIX_SPEEDS).toEqual({
      closeTarget: 0.9, // :4505, 4515
      closeMax: 0.4, // :4505
      slowTarget: 1.2, // :4507
      nearMax: 0.8, // :4515
    });
    expect(ledger.DOGFIGHT_SPEEDS).toEqual({
      behindShare: 0.5, // :3966
      sideShare: 0.1, // :3969
      frontFactor: 2.5, // :3972
    });
  });

  it("the weapon temperature tiers agree with the 0.25 and 0.85 shares of 256 (ShipEntity.h:116-120)", () => {
    expect(ledger.NPC_WEAPON_TEMP_READY).toBe(0.25 * 256);
    // The float product WEAPON_COOLING_CUTOUT * NPC_MAX_WEAPON_TEMP (0.85f *
    // 256.0f): multiplying by 256 is exact, so 217.60000610351562 (D-07).
    expect(ledger.NPC_WEAPON_TEMP_USABLE).toBe(Math.fround(0.85) * 256);
    expect(ledger.NPC_WEAPON_TEMP_USABLE).toBe(
      ledger.NPC_WEAPON_CUTOUT_F32 * 256,
    );
  });
});

describe("the proximity pass and escort formation (plan 14-15)", () => {
  it.each([
    ["PROXIMITY_WARN_DISTANCE2", ledger.PROXIMITY_WARN_DISTANCE2, 16], // Universe.h:99-100 (4 x 4)
    ["PROXIMITY_MIN_MASS", ledger.PROXIMITY_MIN_MASS, 2000], // ShipEntity.m:6107
    ["PROXIMITY_ZONE_SELF_FACTOR", ledger.PROXIMITY_ZONE_SELF_FACTOR, 2], // :6126
    ["PROXIMITY_FORWARD_STRETCH", ledger.PROXIMITY_FORWARD_STRETCH, 0.25], // :6123
    ["FORMATION_ETA_LIMIT", ledger.FORMATION_ETA_LIMIT, 5], // :5010
    ["FORMATION_ETA_SLOPE", ledger.FORMATION_ETA_SLOPE, 0.05], // :5011
    ["FORMATION_FRUSTRATION_RELIEF", ledger.FORMATION_FRUSTRATION_RELIEF, 0.25], // :5030
    ["FORMATION_FRUSTRATION_LIMIT", ledger.FORMATION_FRUSTRATION_LIMIT, 15], // :5035
    ["FORMATION_FAR_SCANNER_SHARE", ledger.FORMATION_FAR_SCANNER_SHARE, 0.5], // :5038
    ["ESCORT_SPACING_FACTOR", ledger.ESCORT_SPACING_FACTOR, 3], // oolite-global-prefix.js:175
  ])("%s is %d", (_name, actual, expected) => {
    expect(actual).toBe(expected);
  });

  it("the V escort pattern is the four vectors of oolite-global-prefix.js:165-170", () => {
    expect(ledger.ESCORT_PATTERN).toEqual([
      [-2, -1],
      [2, -1],
      [-3, -3],
      [3, -3],
    ]);
  });
});

describe("collecting a pod (plan 24-14)", () => {
  it.each([
    ["COLLECT_SLOWDOWN", ledger.COLLECT_SLOWDOWN, 96], // :3843
    [
      "COLLECT_TURN_SPEED_COEFFICIENT",
      ledger.COLLECT_TURN_SPEED_COEFFICIENT,
      0.005,
    ], // :3844
    ["COLLECT_SPEED_CUT", ledger.COLLECT_SPEED_CUT, 0.75], // :3847
    ["COLLECT_RANGE_FACTOR", ledger.COLLECT_RANGE_FACTOR, 0.5], // :3863
    ["COLLECT_FRUSTRATION_RATE", ledger.COLLECT_FRUSTRATION_RATE, 0.9], // :3873
    ["COLLECT_FRUSTRATION_LIMIT", ledger.COLLECT_FRUSTRATION_LIMIT, 10], // :3874
    ["COLLECT_FRUSTRATION_REPEAT", ledger.COLLECT_FRUSTRATION_REPEAT, 5], // :3877
  ])("%s is %d", (_name, actual, expected) => {
    expect(actual).toBe(expected);
  });
});

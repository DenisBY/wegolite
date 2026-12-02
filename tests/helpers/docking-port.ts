// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The docking stand-in's facts for sim tests (plan 23-17, D-01): the Lave
 * Coriolis port (`laveDockGeometry`), the NPC hulls' compiled bounding boxes
 * and the real flight table, read from the committed generated JSON with
 * `readFileSync` (the sim may not import content), as the app hands them to
 * the step through `NpcStepFacts`.
 */

import { readFileSync } from "node:fs";

import { vec } from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";
import type { NpcStepFacts } from "../../src/sim/npc/stats.js";
import { laveDockGeometry } from "./dock-pose.js";
import { realNpcFlightTable } from "./npc-flight.js";

interface BoxRecord {
  readonly key: string;
  readonly boundingBox: {
    readonly min: readonly [number, number, number];
    readonly max: readonly [number, number, number];
  };
}

type HullBoxes = NonNullable<NpcStepFacts["hulls"]>;

let cachedHulls: HullBoxes | undefined;

/** Every NPC record's bounding box in Oolite model axes, by spec key. */
export function npcHullBoxes(): HullBoxes {
  cachedHulls ??= (() => {
    const records = JSON.parse(
      readFileSync(
        new URL("../../src/content/generated/ships-npc.json", import.meta.url),
        "utf8",
      ),
    ) as BoxRecord[];
    return new Map(
      records.map(
        (record): [string, { boundingBox: { min: Vec3; max: Vec3 } }] => {
          const { min, max } = record.boundingBox;
          return [
            record.key,
            {
              boundingBox: {
                min: vec(min[0], min[1], min[2]),
                max: vec(max[0], max[1], max[2]),
              },
            },
          ];
        },
      ),
    );
  })();
  return cachedHulls;
}

/** The step facts that let the stand-in answer and capture at Lave. */
export function dockingFacts(): NpcStepFacts {
  return {
    flight: realNpcFlightTable(),
    dock: laveDockGeometry(),
    hulls: npcHullBoxes(),
  };
}

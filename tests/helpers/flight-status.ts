// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * What the in-flight status overlay needs in a Node test (Phase 24, D-07): the
 * compiled content its model is built from, and a mount double that records the
 * models it was handed. No DOM.
 */

import { readFileSync } from "node:fs";

import type { SessionState } from "../../src/app/session/context.js";
import { parseEquipment } from "../../src/content/equipment.js";
import { createPlayerCombatState } from "../../src/sim/combat/state.js";
import type { FlightStatusMount } from "../../src/ui/flight-status.js";
import type { StatusModel } from "../../src/ui/station-model.js";
import { commoditiesFixture } from "./commodities.js";
import { labelsFixture } from "./labels.js";
import { laveFixture } from "./lave.js";

const catalogue = parseEquipment(
  JSON.parse(
    readFileSync(
      new URL("../../src/content/generated/equipment.json", import.meta.url),
      "utf8",
    ),
  ) as unknown,
);

/** One recorded mount call; `close` and `dispose` carry no model. */
export interface MountCall {
  readonly call: "open" | "render" | "close" | "dispose";
  readonly model?: StatusModel;
}

/** Seed the content the status model reads and install a recording mount. */
export function installFlightStatus(ctx: SessionState): MountCall[] {
  ctx.core.labels = labelsFixture();
  ctx.core.equipmentCatalogue = catalogue;
  ctx.core.commodities = commoditiesFixture();
  ctx.core.layout = laveFixture().layout;
  ctx.core.combat = createPlayerCombatState();
  const calls: MountCall[] = [];
  const mount: FlightStatusMount = {
    open: (model) => {
      calls.push({ call: "open", model });
    },
    render: (model) => {
      calls.push({ call: "render", model });
    },
    close: () => {
      calls.push({ call: "close" });
    },
    dispose: () => {
      calls.push({ call: "dispose" });
    },
  };
  ctx.flightStatus.mount = mount;
  return calls;
}

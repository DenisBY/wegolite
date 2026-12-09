// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

import type { AiContext } from "../types.js";

export function configurationLightsOff(ctx: AiContext): void {
  void ctx;
}

export function configurationLightsOn(ctx: AiContext): void {
  void ctx;
}

export const LAW_CONFIGURATIONS = Object.freeze({
  configurationLightsOff,
  configurationLightsOn,
});

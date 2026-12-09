// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

import type { AiContext } from "../types.js";

export function conditionScannerContainsFineableOffender(
  ctx: AiContext,
): boolean {
  return ctx.self < 0;
}

export const LAW_CONDITIONS = Object.freeze({
  conditionScannerContainsFineableOffender,
});

// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/** The collect half of `behaviour_intercept_target:` (AI-12, `ShipEntity.m:3827-3882`). */

import type { BehaviourStep } from "../dispatch.js";

/** Steers nothing yet: the tests come first (plan 24-14). */
export const behaviourCollectTarget: BehaviourStep = () => undefined;

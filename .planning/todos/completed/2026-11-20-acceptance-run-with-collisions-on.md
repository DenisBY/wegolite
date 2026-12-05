---
created: 2026-11-20T00:00:00.000Z
title: Add a separate 20-seed acceptance variant with collisions on
source: Phase 18 UAT owner decision 2026-11-20 (18-12-SUMMARY owner question 3, review L189)
area: sim
severity: minor
resolves_phase: 26
files:
  - tests/acceptance/
audit_acknowledged:
  milestone: v2.3
  at: 2026-11-24
---

## Problem

The 20-seed NPC acceptance run (`npm run test:acceptance`, `tests/acceptance/`) runs with collisions off, so it
does not exercise the collision stage that Phase 18 added. The owner decided on 2026-11-20 that a collisions-on
run is wanted, as a separate variant.

## Fix

1. Add a SEPARATE 20-seed acceptance variant with collisions on. Do not change the frozen harness or its
   thresholds and detectors; that is the owner's approval rule, and the variant needs the owner's approval of the
   harness addition at the time it is written.
2. Schedule it for the next NPC-behaviour phase. Rerun it by hand on the remote test machine and record the
   result in that plan's SUMMARY, as for the existing run.

This todo is a test-coverage item, not a divergence: its goal is a collisions-on acceptance measurement
alongside the frozen run.

## Resolution

Closed by plan 23.1-01 (Phase 23.1 D-26, owner approval 2026-12-04). The collisions-on variant lives beside the
frozen run in its own files: `tests/acceptance/thresholds-collisions.ts` (the frozen values re-exported unchanged,
plus `MAX_FLYER_DEATHS = 0` and an empty accepted-crossings list, committed before the first run in commit
`22b0a9be`), `tests/acceptance/npc-flight-collisions.variant.ts`, `tests/acceptance/collisions-run.ts`,
`vitest.acceptance-collisions.config.ts` and the npm script `test:acceptance:collisions`. The frozen harness, its
thresholds and detectors are unchanged, and the variant is in no gate. The first run on the remote (snapshot
`22b0a9be`, 2026-12-05) passed 21 of 21 cases with no flyer death; the per-seed record is in `23.1-01-SUMMARY.md`.
Plan 23.1-21 reruns the variant by hand after the switch-on (`AI_DEFAULT = true`, plan 23.1-20).

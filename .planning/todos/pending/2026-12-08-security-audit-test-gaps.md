---
created: 2026-12-08T10:30:00.000Z
title: Test gaps found by the Phase 24 security audit
source: gsd-security-auditor, 24-SECURITY.md notes
area: testing
severity: minor
files:
  - tests/guards/economy-purity.test.ts:291
  - tests/persistence/save-v6.test.ts
  - src/app/session/save-controller.ts:344
---

## Problem

No threat is open. Three small gaps remain:

1. The guard "never writes station markup as HTML" reads only `src/ui/station.ts`. The F5 renderer moved to
   `src/ui/status-panel.ts` in plan 24-02, and `src/ui/flight-status.ts` is new. Both write text only today, but a
   regression there would fail no test.
2. `parseSave` refuses a `__proto__` pod key, an extra key in a pod, 36 pods with the cargo bay, and duplicate
   `EQ_FUEL_SCOOPS`, but no committed test pins these four cases.
3. Older than Phase 24, only under `?test=1`, found by reading and not reproduced: `writeManualSave` does not recheck
   `testTainted`. A page that opens the overwrite question untainted, calls a test hook and then confirms could save the
   test change.

## Solution

1. Add both files to the guard's list.
2. Add the four cases to `save-v6.test.ts`.
3. Reproduce it first, then refuse a tainted session in `writeManualSave` too, next to its game-over check.

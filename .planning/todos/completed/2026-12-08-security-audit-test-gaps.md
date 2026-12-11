---
created: 2026-12-08T10:30:00.000Z
title: Test gaps found by the security audits of Phases 23, 23.1, 24 and 25
source: gsd-security-auditor, notes in 25-SECURITY.md, 24-SECURITY.md, 23.1-SECURITY.md and 23-SECURITY.md
area: testing
severity: minor
files:
  - tests/guards/economy-purity.test.ts:291
  - tests/persistence/save-v6.test.ts
  - src/app/session/save-controller.ts:344
  - src/sim/world/step.ts:1049
---

## Problem

No threat is open. These small gaps remain. Items 1 to 3 come from Phase 24, 4 to 6 from
Phase 23.1, 7 and 8 from Phase 23, 9 from Phase 25. **Items 1, 2 and 4 are done** (validate-phase of Phases 23.1 and 24, 2026-12-08),
and so is **item 6** (`AGENTS.md`, owner approval 2026-12-08) and **item 9** (validate-phase of Phase 25, 2026-12-10); 3, 5, 7 and 8 were
closed in Phase 26 (see Closed below):

1. The guard "never writes station markup as HTML" reads only `src/ui/station.ts`. The F5 renderer moved to
   `src/ui/status-panel.ts` in plan 24-02, and `src/ui/flight-status.ts` is new. Both write text only today, but a
   regression there would fail no test.
2. `parseSave` refuses a `__proto__` pod key, an extra key in a pod, 36 pods with the cargo bay, and duplicate
   `EQ_FUEL_SCOOPS`, but no committed test pins these four cases.
3. Older than Phase 24, only under `?test=1`, found by reading and not reproduced: `writeManualSave` does not recheck
   `testTainted`. A page that opens the overwrite question untainted, calls a test hook and then confirms could save the
   test change.
4. The decoder refuses a `memberOrder` id above `MAX_UINT32` (`src/sim/world/snapshot.ts:1643-1663`), but the rejection
   table in `tests/sim/world/snapshot-codec.test.ts` has no row for it.
5. No test enforces the freeze of the acceptance harness: nothing reads `FROZEN_HARNESS_FILES`
   (`tests/acceptance/thresholds.ts:484`), and `src/sim/ai/test-spawn.ts`, which is on the list, changed four times
   without the owner's trailer. The frozen function `spawnTestFlyers` itself is unchanged.
6. `AGENTS.md` asks for a rerun of `test:acceptance` after NPC changes, but not of `test:acceptance:collisions`.
7. The checks that need Oolite's source (fixture reruns, digest refusals, the verbatim FIDELITY check) skip without
   `OOLITE_SRC`, so no gate runs them. A hand edit that keeps a fixture valid would pass `verify-full`. They were green
   on 2026-12-08.
8. `tests/guards/departure-path.test.ts` does not see a direct `store.kill(` on a ship.
9. Phase 25 (T-25-27, T-25-28): no committed test drives the hit-reaction path `deliverAiEventNow`
   (`src/sim/world/step.ts:1049-1078`) with the AI tick budget used up (the delivery must be dropped and `aiDropped`
   rise), or checks that a handler's fire request inside a hit reaction is discarded. The drain path is covered
   (`tests/sim/world/step.test.ts:1219`, `tests/sim/world/kill.test.ts:479`); a scratch run confirmed the hit path.

## Solution

1. Add both files to the guard's list.
2. Add the four cases to `save-v6.test.ts`.
3. Reproduce it first, then refuse a tainted session in `writeManualSave` too, next to its game-over check.
4. Add the row.
5. Pin the hash of `spawnTestFlyers` and of the other frozen files in a guard test, or move the other test hooks out of
   `test-spawn.ts`.
6. Name the variant in the same `AGENTS.md` paragraph, for changes to the collision code (owner's file: ask first).
7. Name one command for these checks and run it at every phase close, or give a gate the checkout.
8. Scan for `store.kill(` too, with today's harmless callers on an allow-list.
9. Add both cases to `tests/sim/combat/offence-broadcast.test.ts`, driving a hit through `resolveShots`.

## Closed

Closed on 2026-12-11 by plan 26-18; the four items left open were done in Phase 26:

- Item 3 (plan 26-03): reproduced first, then `writeManualSave` refuses a tainted session next to its game-over check,
  `a77319a3`; the untainted confirm's test finishes its write inside the test, `68e2963f`.
- Item 5 (plan 26-01): `tests/guards/frozen-harness.test.ts` pins the frozen harness, the frozen thresholds and the
  text of `spawnTestFlyers` by SHA-256 and requires the owner's trailer for a change, `492c9ee9`.
- Item 7 (plan 26-18): `npm run test:oolite-src` runs every check that needs Oolite's source and exits 78 (`EX_CONFIG`)
  without `OOLITE_SRC`; its file list `tests/oolite-src-manifest.json` is held equal to a walk of `tests/` and `tools/`
  by `tests/guards/oolite-src-manifest.test.ts`, `c1159992` (failing guard) and `8912d04b` (command). Running it at
  every phase close is proposed for `AGENTS.md` (the owner's file) in `26-18-SUMMARY.md`.
- Item 8 (plan 26-03): `tests/guards/departure-path.test.ts` scans for a direct `store.kill(` too, with today's
  callers on an allow-list, `3497f255`.

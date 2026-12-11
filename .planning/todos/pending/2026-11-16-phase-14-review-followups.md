---
created: 2026-11-16T09:00:00.000Z
title: Phase 14 review follow-ups (acceptance in CI, detector blind spot, dt coupling)
area: tests
severity: minor
files:
  - package.json
  - compose.yaml
  - tests/acceptance/detectors.ts
  - src/sim/world/step.ts
  - tests/acceptance/detectors.test.ts
audit_acknowledged:
  milestone: v2.2
  at: 2026-11-16
---

## Problem

Items the Phase 14 review triage deferred (see `14-REVIEW-DISPOSITION.md`).

- IN-04 (owner decided 2026-11-16: manual rerun rule, now in `AGENTS.md`; revisit adding it to `verify-full` when a later phase changes NPC behaviour): `test:acceptance` (20 seeds) is in no gate, so a change under
  `src/sim/npc/**`, `src/sim/world/**` or `src/content/generated/ships-npc.json` can break a frozen
  threshold unseen. Either add it to `verify-full` or a scheduled run, or document that it must be rerun
  by hand after such a change.
- IN-05 (residual risk 6): the frozen detectors cannot see a permanently idle attack, escort or face
  flyer (the stuck check covers goal scripts only, and the frozen window needs a nonzero desired speed).
  A per-flyer "never left IDLE for a window while a target or leader existed" tally needs the owner's
  `Detector-change-approved-by-owner` trailer.
- IN-02: `stepWorld` accepts any positive `dt`, but the tracking-curve clock is in ticks of
  `1 / TICKS_PER_SECOND`. Add a docblock note, or assert `dt === DT` if no test passes another value.
- WINDOWS.md entry 3 (waived): the stage-A boundary test at `tests/acceptance/detectors.test.ts:164-177`
  asserts only a boolean. Strengthen it with a known-answer point when the acceptance harness is next
  opened (trailer plus a 20-epoch rerun).

## IN-04 answered (owner, 2026-12-04, Phase 23.1 D-27)

Revisited at Phase 23.1, the phase that switches NPC AI and fire on: the frozen 20-seed run stays a manual rerun
after every plan touching `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json`; it is not added to `verify-full`
or CI. The other items of this todo stay pending.

## Status (Phase 26, plan 26-15, 2026-12-11)

- IN-02: done by plan 26-03 (the `dt` and tick-clock note in `stepWorld`'s docblock).
- IN-05: closed for the priority-AI ships of ordinary play by the traffic acceptance run
  (`npm run test:acceptance:traffic`, `tests/acceptance/traffic.traffic.ts`): R1 (no `aiFaulted`
  at any site, `idleFallback` included), R4 (every live priority ship holds a pending wake) and R5
  (the idle window: no ship with a primary target or a leader stays idle more than 21,600 steps).
  Its first full run passed 21 of 21 cases on the remote machine at `d6af0666`. The frozen
  flyers' blind spot that IN-05 describes stays as it is and is accepted: the test pilots of the
  frozen harness never fly in ordinary play, and changing their detectors would need the owner's
  trailer.
- WINDOWS.md entry 3 (the stage-A boundary test): still pending; it needs the owner's
  `Detector-change-approved-by-owner` trailer and a 20-epoch rerun.

---
created: 2026-12-21T00:00:00.000Z
title: Give a towed cargo pod its hauler as owner, and no owner after the tow
source: Phase 32 code review, finding EX-10 (32-REVIEW-FIX.md), the cargo-pod residual
area: sim
severity: minor
files:
  - src/sim/combat/scoop.ts
  - tests/sim/world/tow-capsule.test.ts
audit_acknowledged:
  milestone: v2.5
  at: 2026-12-22
---

## Problem

Oolite sets the owner of every pod a scoop takes in tow to the hauler (`getTractoredBy:`, `setOwner:other`,
`ShipEntity.m:11220`) and, when the pod escapes the tractor beam, to the pod itself, which is Wegolite's no owner
(`behaviour_tractored:`, `setOwner:self`, `ShipEntity.m:3787`). The Phase 32 fix pass ported both writes for escape
capsules only (`scoopIn` and `releaseTow`, `src/sim/combat/scoop.ts:206-208`). A Wegolite cargo pod keeps the owner
it had through a tow and its release, and `tests/sim/world/tow-capsule.test.ts` ("a cargo pod let go of a tow") pins
that. The gap is older than Phase 32: the tow came with Phase 24.

A pod's owner is read by the laser kill's `byOwner` flag (`src/sim/combat/ledger.ts`) and the hit owner filter
(`src/sim/combat/step.ts`). Correction (2026-12-22, review of plan 33-09): no effect on play is known, because a
Wegolite cargo pod never has an owner (`spawnCargoPiece`, `src/sim/world/debris.ts`), not even its dumper.

Second part, found by the same review: a capsule that reaches the scoop of a full hold keeps the hauler as owner and
no AI in Oolite and only tumbles (`ShipEntity.m:3736-3740`, `:11257-11261`). Wegolite gives it a fresh shuttle AI and
no owner (`releaseTow` from `src/sim/world/step.ts:717` and `:752`), so it flies away. FIDELITY E-461 has both.

## Solution

Port both writes for cargo pods (owner = hauler in `scoopIn`, no owner in `releaseTow`) and turn the pinning test
round, or record the difference as a FIDELITY row with its reason. For the second part, let a capsule in reach of a full hold tumble without an AI, and
leave the release out of range as it is. Check the readers of a pod's owner first: the
kill credit, the hit filter and the scoop of a pod the player dumped.

## When to act

With the next change to scooping or towing. It blocks nothing.

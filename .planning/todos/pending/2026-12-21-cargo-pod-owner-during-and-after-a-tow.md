---
created: 2026-12-21T00:00:00.000Z
title: Give a towed cargo pod its hauler as owner, and no owner after the tow
source: Phase 32 code review, finding EX-10 (32-REVIEW-FIX.md), the cargo-pod residual
area: sim
severity: minor
files:
  - src/sim/combat/scoop.ts
  - tests/sim/world/tow-capsule.test.ts
---

## Problem

Oolite sets the owner of every pod a scoop takes in tow to the hauler (`getTractoredBy:`, `setOwner:other`,
`ShipEntity.m:11220`) and, when the pod escapes the tractor beam, to the pod itself, which is Wegolite's no owner
(`behaviour_tractored:`, `setOwner:self`, `ShipEntity.m:3787`). The Phase 32 fix pass ported both writes for escape
capsules only (`scoopIn` and `releaseTow`, `src/sim/combat/scoop.ts:206-208`). A Wegolite cargo pod keeps the owner
it had through a tow and its release, and `tests/sim/world/tow-capsule.test.ts` ("a cargo pod let go of a tow") pins
that. The gap is older than Phase 32: the tow came with Phase 24.

A pod's owner is read by the laser kill's `byOwner` flag (`src/sim/combat/ledger.ts`) and the hit owner filter
(`src/sim/combat/step.ts`), so a pod an NPC jettisoned and another ship then towed still counts as its dumper's.

## Solution

Port both writes for cargo pods (owner = hauler in `scoopIn`, no owner in `releaseTow`) and turn the pinning test
round, or record the difference as a FIDELITY row with its reason. Check the readers of a pod's owner first: the
kill credit, the hit filter and the scoop of a pod the player dumped.

## When to act

With the next change to scooping or towing. It blocks nothing.

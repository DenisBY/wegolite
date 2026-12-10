# Phase 26: Repopulation and Milestone Acceptance - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-12-10
**Phase:** 26-repopulation-and-milestone-acceptance
**Areas discussed:** behaviour when the system is full, differences found by the Oolite comparison, worth-including todos

The questions were asked in Russian; they are recorded here in English.

---

## Behaviour when the system is full

| Option | Description | Selected |
|--------|-------------|----------|
| Wait for room (recommended) | New arrivals wait until room frees up; nothing disappears. The threshold comes from a long anarchy soak; if debris turns out to starve the traffic, come back to the owner with numbers | ✓ |
| Remove far debris | Pods and wrecks far from the player disappear to make room; a divergence with a FIDELITY row | |
| Raise the limit | Raise 256 if the remote frame measurement allows; costlier in performance | |

**User's choice:** Wait for room.

---

## Differences found by the comparison with headless Oolite

| Option | Description | Selected |
|--------|-------------|----------|
| Fix clear bugs (recommended) | Clear port errors are fixed in this phase; everything else goes into the report and todos, without widening the phase | ✓ |
| Fix everything in the phase | The phase does not close until traffic is within the thresholds | |
| Record only | Record the result and fix nothing in this phase | |

**User's choice:** Fix clear bugs, record the rest.

---

## Worth-including todos (multi-select)

| Option | Description | Selected |
|--------|-------------|----------|
| Security audit test gaps (recommended) | Hash guard for the frozen acceptance harness, one command for the Oolite-source checks at phase close, two small tests | ✓ |
| safeCourse and NaN (recommended) | A rare random property failure in the full suite (non-finite coordinate for a tiny destination) | ✓ |
| Explosion look as in Oolite (not recommended now) | Screenshots of a real Oolite explosion and a visible explosion for a burnt-out wreck; rendering work not needed for the goal | |

**User's choice:** the two recommended todos.

## Claude's Discretion

Repopulator rates and fixtures, the planet launch port, the traffic scenario and comparison thresholds and sample
size, the opt-in browser journey, the per-tick cost measurement, and the milestone close-out. These go to research
and, where disputed, to model consensus.

## Deferred Ideas

None raised in the discussion. The reviewed but unfolded todos are listed in CONTEXT.md `<deferred>`.

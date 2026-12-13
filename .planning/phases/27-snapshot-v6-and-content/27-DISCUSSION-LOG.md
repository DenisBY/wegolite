# Phase 27: Snapshot v6 and Content - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-12-13
**Phase:** 27-snapshot-v6-and-content
**Areas discussed:** Re-pin authority for v2.5, Number of acceptance rounds, Capsule model loading

The discussion was held in Russian. The options and answers below are translated into English.

---

## Re-pin authority for v2.5

| Option | Description | Selected |
|--------|-------------|----------|
| Extend to v2.5 (recommended) | The same conditions and the same three exceptions as in v2.4. Executors do not stop at every expected move, and each re-pin is recorded in the SUMMARY with a measured cause. | ✓ |
| Model consensus | Every re-pin first goes to a reviewer vote with a measured cause. Stricter, but slower, and it spends model limits. | |
| Extend, but not for Phase 27 | Any move in Phase 27 means something is wrong, so re-pins are forbidden there; the standing approval applies in Phases 28-33. | |

**User's choice:** Extend to v2.5.
**Notes:** Phase 27's own success criterion still treats any move as a defect (CONTEXT D-02), so the approval has no effect in this phase in practice.

---

## Number of acceptance rounds

| Option | Description | Selected |
|--------|-------------|----------|
| Two rounds (recommended) | As in the roadmap: after the v6 bump and after the catalogue change. A move points straight at its cause. About 1.5 h of remote time. | ✓ |
| One round at the end | Run once after both changes. Half the cost, but a move needs a bisect and another rerun. | |
| By plan order | One round if the planner puts the bump and the catalogue change next to each other; two if other `src/sim/` work comes between them. | |

**User's choice:** Two rounds.
**Notes:** A fact checked during the discussion: `src/sim` and `src/content` have not changed since `c1fe4d92` (the 26.1-16 acceptance runs), so those results can serve as the baseline if they are recorded per seed.

---

## Capsule model loading

| Option | Description | Selected |
|--------|-------------|----------|
| Only when a pod is owned (recommended) | With traffic off, the capsule is prefetched in the background while docked only if the player owns the escape pod. Same pattern as the Dodecahedron and Icosahedron. | ✓ |
| Always in the background while docked | Prefetch the capsule always, even with traffic off and no pod. Simpler, but every session pays 3.7 MB. | |
| On demand at the eject | Load at the eject. No extra bytes at all, but on a slow network the capsule may be missing for the first seconds of the 10 s sequence. | |

**User's choice:** Only when a pod is owned.
**Notes:** With traffic on, the capsule joins the existing NPC prefetch (Phase 21 D-07). The traffic-off trigger is built in Phase 31.

---

## Claude's Discretion

- The bounds of the new fields in `src/sim/world/limits.ts`.
- The compiled form of `has_escape_pod` (both the fuzzy probability and the pod count, as Oolite reads it) and of `heat_insulation`.
- The plan split, the reserved RNG purpose names, and the FIDELITY and Key Decisions rows.

## Deferred Ideas

- The traffic-off capsule prefetch trigger: Phase 31.

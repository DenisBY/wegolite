---
phase: 29-planet-and-sun-contact
fixed_at: 2026-12-16T15:55:46Z
review_path: .planning/phases/29-planet-and-sun-contact/29-REVIEW.md
iteration: 1
findings_in_scope: 3
fixed: 3
skipped: 0
status: all_fixed
---

# Phase 29: Code Review Fix Report

**Source review:** `29-REVIEW.md` (WR-01, IN-01 and IN-02 from gsd-code-reviewer; IN-03 to IN-06 from the external review by Codex gpt-6.2-sol)
**Scope:** WR-01, IN-02 and IN-03, as set by the orchestrator. Fixed in one worktree.

| Finding | Outcome | Commit | Note |
|---|---|---|---|
| WR-01 | fixed | `afeb56f3` | `add` takes a slot that draws nothing at its time, by the same two conditions `update` uses, and replaces the earliest start only when all 16 draw. Four new tests failed before the fix, the five-ship case among them. |
| IN-03 | fixed | `325f4a00` | The layer has a `clear()`; the world lifecycle subscriber calls it on `docked`, after it ends the world. The subscriber order and the routing table are unchanged. Two new tests failed before the fix. |
| IN-02 | fixed | `2e5f6ffc` | The test now varies the radius alone and says so. |
| IN-01 | out of scope | - | A detector decision, taken separately. |
| IN-04 | out of scope | - | Todo `2026-12-16-comms-from-a-ship-that-dies-this-tick.md`. |
| IN-05, IN-06 | out of scope | - | Rejected by the orchestrator. |

Nothing under `src/sim/` changed, and no golden, hash, threshold or acceptance file. The `FIDELITY.md` citations into `explosions.ts` and
`event-router.ts` moved with their lines; each names the same line of code as before.

## WR-01: equal starts

The search begins after the slot taken last, not at slot 0. With slot 0 first, each further explosion of the same instant would replace the
previous one, because all starts are equal. A test of twenty simultaneous explosions keeps the last sixteen. This test, and the one for a
flash that outlives its cloud, also pass on the old code: they guard the new search.

## The laser shot layer (checked, not changed)

The shot layer (`src/render/bodies/laser-shots.ts`) has the same fault, for a shorter time. It also retires its shots by the flight clock, and
nothing empties it at docking. A scratch run with the real layer and the real flight step showed that a shot fired on the last tick before the
dock is still drawn after 10 s docked, and goes 11 ticks (0.09 s) after the launch step. The 1.5 s launch pre-roll draws the scene while that
clock stands still, so such a shot would stand still in the launch view for about 1.6 s. It needs a shot within 0.09 s before the dock. This
follows from the code and the scratch run; it was not seen in a browser.

The ring of that layer is sound: every shot lasts 0.09 s, so the oldest slot is always the first to expire.

## Verification

All runs in local Docker, in the fix worktree, at `2e5f6ffc`:

- `npx vitest run` over `tests/render`, `tests/app/session`, `tests/app/session-order.test.ts`, `tests/app/session-source.test.ts`,
  `tests/app/dispose.test.ts`, `tests/guards` and `tests/contract/fidelity.test.ts`: exit 0, 128 files, 3334 passed, 2 skipped.
- `lint` exit 0, `typecheck` exit 0.
- Not run: the full suite, the browser specs and the remote gate, which the orchestrator runs.

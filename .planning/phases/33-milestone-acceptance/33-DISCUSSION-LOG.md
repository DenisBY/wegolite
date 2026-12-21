# Phase 33: Milestone Acceptance - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md; this log preserves the alternatives considered.

**Date:** 2026-12-21
**Phase:** 33-milestone-acceptance
**Areas discussed:** capsules from behind the station, the old screenshots todo, CI before the release

The questions were put in one round in Russian and are translated here. The research's third question (a difference that is no clear
mistake) was not asked: the owner's Phase 26 rule (D-02) was carried forward and shown to the owner.

---

## Capsules that approach the station from behind

| Option | Description | Selected |
|--------|-------------|----------|
| Record, do not fix (recommended) | A known difference: a FIDELITY.md row and the todo corrected by the measurements; goes with the real docking queue | ✓ |
| Fix in this phase | A route around the station; its own plan, with a risk of moving other traffic | |

**User's choice:** Record, do not fix
**Notes:** Measured before asking: at Lave the crash needs a start within about 15 degrees of straight behind; a trader docks from there;
capsules from the lane docked in 6 of 6 systems.

---

## The old reference-measurement todo

| Option | Description | Selected |
|--------|-------------|----------|
| Close without screenshots (recommended) | They do not affect the acceptance; the look of explosions has its own todos | ✓ |
| Capture now | Pairs of images from the Oolite session, shown to the owner | |
| Leave the todo open | Change nothing | |

**User's choice:** Close without screenshots

---

## CI before the release

| Option | Description | Selected |
|--------|-------------|----------|
| Draft pull request before the release (recommended) | Push a branch before the final runs, get real CI times, fix before the release | ✓ |
| Only at the release | As before: push `main` at the release and fix afterwards if CI fails | |

**User's choice:** Draft pull request before the release
**Notes:** The question said that the repository is public, so the v2.5 code becomes visible before the release, and that the site is not
updated.

---

## Claude's Discretion

- The comparison scenarios and thresholds of the research, file names and the plan split.

## Deferred Ideas

- Routing ships around the station, with WORLD-13.

# Project Retrospective

*A living document updated after each milestone. Lessons feed forward into future planning.*

v1.0 (Phases 1-7) closed before this file existed; its record is in `MILESTONES.md` and `milestones/v1.0-*`.

## Milestone: v2.0 — Foundation

**Shipped:** 2026-11-13
**Phases:** 1 | **Plans:** 16 | **Sessions:** not tracked

### What Was Built
- `game-session.ts` split in nine gated steps into a typed `SessionState` and controllers, leaving a 532-line facade with the same exports and an unchanged probe shape
- A multi-entity world in `src/sim/world` with per-world ids, seeded per-entity streams (`mix32` derivation), a world hash equal to the v1 flight hash until the first spawn, and a strict snapshot codec
- A typed AI seam (`WorldView`, `ShipControl`, integer-tick timers, a scripted test pilot) and an id-ordered world step with a bounded AI event queue
- A tick-stepping test hook (`advanceTicks`, `worldHash`, `probe.sim`) with browser/Node hash parity

### What Worked
- Safety nets before the refactor: the frozen probe shape, pinned v1 flight hashes and a recorded verify-full baseline (plan 08-01/08-02) made every split step checkable as green or red on its own merits
- One step per commit, with a gate on each, and verify-full on a detached worktree at the risky steps (D-12); no split step had to be reverted
- Narrowing the milestone to Phase 8 (2026-11-13) after three independent model reviews; it removed speculative persistence (Phase 11) and phases with no consumer (9, 10)
- Recording each divergence from Oolite as a Key Decisions row with source citations as it was made, rather than at the end

### What Was Inefficient
- The phase base was red: two stale e2e assertions (D-1) from an unrelated redesign commit were found only by the 08-01 baseline, so the gates could not be read until they were fixed
- Flaky e2e specs under host load (D-2 and two more seen in 08-16) cost reruns of the slow verify-full gate on an already slow machine
- The milestone was planned as 16 phases and then cut to one, so the roadmap, requirements and decisions written for Phases 9-23 needed a scope rewrite in the middle of execution
- The Nyquist validation (`08-VALIDATION.md`) was left as a draft

### Patterns Established
- A frozen observable contract (probe shape, flight hashes, golden vectors) is pinned before any structural refactor, and changes to it come only in one deliberate, announced commit (D-13)
- Determinism rules live in lint (`src/sim` bans on unseeded randomness, wall clock, `for..in`, bare sort) and in source-scan guards, each proven by a negative control
- Seams with no production consumer yet are labelled provisional in the roadmap and PROJECT.md until a later phase exercises them
- Gate choice follows the change type: pure `src/sim` work runs test, lint and typecheck; browser-facing work runs verify; verify-full only at the gated steps and for release

### Key Lessons
1. Run the full gate on the phase base before the first change; a red base hides every later signal.
2. Make e2e assertions latch on events instead of polling one-frame values; otherwise slow hosts turn them into flakes.
3. Cut scope at the first point where the next phases have no consumer; a provisional seam is fine if it is labelled and has a named phase that will prove it.
4. Contain errors at a seam (WR-01) before the first real module plugs into it, not after.

### Cost Observations
- Model mix: not tracked
- Sessions: not tracked
- Notable: on this slow machine verify-full dominates wall time, so the policy of running it only at the gated steps (D-12) saved the most time

---

## Milestone: v2.1 — World Population Base

**Shipped:** 2026-11-14
**Phases:** 4 | **Plans:** 27

### What Was Built
- NPC content: nine role ships compiled from Oolite with provenance, lazy-loaded outside the first load.
- Ship mass: a float32 build-time hull octree, bit-exact on 16 meshes; jump blockage uses the computed Coriolis mass.
- Save schema v3: world epoch, counters and next entity id; NPCs regenerated at the leg anchor, never saved.
- Inert world lifecycle: 12 inert ships drawn and on the scanner, counted by mass lock and blockage, cleared at jump commit and repopulated on arrival, world running behind the chart.

### What Worked
- Scope kept to "the technical minimum" (inert ships, no AI or combat); the audit found 12/12 requirements and no blockers.
- Staged requirements (DATA-11, SAVE-08) let early phases pin fields and semantics before the phase that completes them.
- Containing the AI fault and refusing malformed spawns in Phase 12's first plan, before the populator existed.

### What Was Inefficient
- Later phases edited files covered by earlier VERIFICATION.md reports, so phases 9-11 read `stale` at close and needed an override.
- Phase 12 took 14 plans; the browser check was left to UAT at the end.

### Patterns Established
- The simulation never depends on render assets: mass lock, blockage and the scanner read the world and compiled masses only.
- Owner decisions on fidelity differences (Coriolis mass) are recorded as Key Decisions with the Oolite source cited.

### Key Lessons
1. Check cross-phase file ownership when verifying early phases; re-verify at milestone end or accept stale reports explicitly.
2. A one-line invariant hole (WR-01: end() before begin()) is cheaper to fix in the phase than to carry as a todo.

### Cost Observations
- Model mix: not tracked
- Sessions: not tracked
- Notable: verify-full remains the dominant cost on this machine

---

## Milestone: v2.2 - Weapons and NPC Flight

**Shipped:** 2026-11-16
**Phases:** 2 | **Plans:** 35

### What Was Built
- Views, lasers and shields: four cockpit views, lasers bought per facing that hit ships by their Oolite octree hull, shields and energy banks with a live HUD, docking resets, Oolite's Escape/P/R bindings, save schema v4 (laser mounts) and the FOUND-17 fix (a refused arrival no longer keeps the origin world).
- NPC flight and steering: Oolite's flight model and nine native behaviours ported from an independent source-cited oracle (139 fixtures, 1,015 checks), a frozen `Entity.steer` record in the world hash (snapshot v3), a frozen 20-seed acceptance run (21/21), and a dev-only AILib spike kept out of `dist` by `check:dist`.

### What Worked
- An oracle written independently of the port, with the thresholds committed before the port: the 139 fixtures passed first time on the later behaviours, and the acceptance run could not be tuned after the fact.
- Re-verifying the earlier phase at close (Phase 13) instead of overriding the stale report: one verifier run, no regression, a clean closeout.
- Having three of the owner's own models (Fable, Opus, Sonnet) triage the review findings independently; they agreed on nine of ten and Fable caught one the reviewer missed.

### What Was Inefficient
- Two owner checkpoints (14-17, 14-19) were answered by a model panel while the owner slept, and the verifier correctly held the phase at `human_needed` until the owner ratified them the next day.
- Executors took many hours per plan on the slow remote gate; a wrong spec assertion (14-18) and a guard failure from a doc comment (14-11) each cost a rerun.
- The 20-seed acceptance run is in no gate, so its protection depends on a manual rerun rule (recorded in `AGENTS.md`).

### Patterns Established
- Delegating a reversible owner checkpoint requires unanimity of the panel, a stop on disagreement or irreversible risk, and explicit ratification before the phase closes.
- Schema bounds that mirror runtime domains are restated in content with a test pinning equality, because content never imports the sim.
- Frozen test harnesses change only with an owner trailer; known weaknesses are waived in `WINDOWS.md` with a reason, not edited silently.

### Key Lessons
1. A later phase that edits files an earlier phase covers makes that phase `stale` at close; re-run the verifier then, it is cheaper than an override.
2. A silent fallback (stats rows that fail a domain check fall back to defaults) needs the same bounds at build time, or bad data flies unnoticed.
3. Acceptance evidence that no gate re-runs decays; either put it in a gate or write the rerun rule down.

### Cost Observations
- Model mix: not tracked
- Sessions: not tracked
- Notable: verify-full (about 9-10 minutes on the remote machine) stays the dominant gate cost

---

## Milestone: v2.3 - Combat and Death

**Shipped:** 2026-11-24
**Phases:** 6 | **Plans:** 78

### What Was Built
- A damage ledger and one idempotent kill path (snapshot v4, one golden regeneration, pristine-omit hashing), so no snapshot ever holds a dead entity.
- Wreckage, cargo pods and alloy plates by Oolite's rule under an entity cap of 256, in fixed instanced render layers, with debris assets vendored from the checkout.
- NPC laser fire through Oolite's fire gate (engine and test pilots only) and hits on the player through shields and energy.
- Station and buoy hits by Oolite's subentity rule, destroyable buoys, and ship-ship and ship-buoy collisions by mass and closing speed.
- Equipment damage persisted in save schema v5 with an F3 repair, and player death through one path with a page-reload game over.

### What Worked
- Designing every hashed field of the milestone in Phase 15's first plans: no later phase bumped the snapshot, and Phases 16 and 17 ran side by side on a frozen field set.
- One kill path that every later damage source (NPC fire, collisions, buoys, the player's death) had to route through; the milestone integration check found every seam wired.
- Recording each divergence from Oolite in FIDELITY.md before its code, and turning each into a todo with a tripwire instead of leaving it silent.
- Remote `verify-full` at the phase gate without an owner checkpoint (from Phase 19): no phase waited on the owner for a mechanical gate.

### What Was Inefficient
- Phase 18 took 22 plans: the collision-response oracle, the statics hull table and the subentity rule each needed more passes than planned, and 15 review Info findings stayed open.
- UAT found presentation gaps that plan verification missed (Phase 17's gauges and fire period; Phase 20's frozen dead view and illegible game-over lines), costing five gap-closure plans (17-11 to 17-13, 20-12, 20-13).
- A major owner-reported bug (docked F-keys, Phase 19 UAT) was captured as a todo and never diagnosed inside the milestone.
- No milestone audit was run before the first close attempt; the close stopped and went back to audit.

### Patterns Established
- Pristine-omit hashing: a new field is hashed only when it leaves its default, so worlds that never use a feature keep their pinned hashes.
- A behaviour that the frozen acceptance run cannot tolerate (fire, collisions) is opt-in per pilot or world, so the frozen worlds stay byte-identical.
- Fix-later items carry a guard test that fails on the first consumer (tripwire todos).

### Key Lessons
1. Freeze the data shape of a milestone up front; parallel phases are then safe and the save and snapshot move once.
2. Owner UAT on a visual or feel requirement is the real gate; schedule room for one gap-closure round in every phase with a dead view, HUD or screen change.
3. A major user-facing bug reported during UAT needs a debug session in the same phase, or an explicit decision to defer it, not just a todo.
4. Run `/gsd-audit-milestone` before `/gsd-complete-milestone`; the close relies on it.

### Cost Observations
- Model mix: not tracked
- Sessions: not tracked
- Notable: 730 commits in 8 days; the remote `verify-full` (147 Chromium specs) and the by-hand 20-seed acceptance run remain the dominant gate costs

---

## Milestone: v2.4 - Pirates and Police

**Shipped:** 2026-12-13
**Phases:** 11 (four inserted) | **Plans:** 206

### What Was Built
- A 29-record NPC catalogue with aft weapons, fuel injection and atlased models, and every new hashed field of the milestone in one snapshot v5 bump.
- Oolite's own populator, ported line by line and matched against recorded output of its unmodified script (66 fixtures, 1,477 groups), with whole-group placement under a measured limit of 152 entities and repopulation every 20 s.
- Per-system main station types that collide with NPC ships as in Oolite, and Oolite's tone mapping, sun-colour lighting and station flashers.
- Oolite's priority AI hand-ported as plain hashable data, replayed against traces of the original JavaScript for traders, escorts, pirates and police; NPC fore and aft laser fire on in ordinary play.
- Fuel Scoops, scooping, jettison and loot; Offender and Fugitive by Oolite's bit-flag rules, bounties at the kill, the combat rating, fines and refused clearance.
- Post-audit fixes: save format 7 docked only (no in-flight save, as in Oolite), one playing tab with compare-and-set writes, real time at 25-30 fps, each world born on the session tick.

### What Worked
- Oracles recorded from Oolite's own code before the port: the populator script run unmodified in `node:vm` and AI traces of the original JavaScript turned "faithful" into an exact, testable claim, and the headless Oolite container settled several disputes by measurement.
- Whole-code reviews by zone after the milestone audit (save, determinism, AI core) found defects that per-phase review had missed; inserting one fix phase (26.1) before the close kept them out of the release.
- Model consensus for test and golden decisions, and a narrow cross-AI review of every plan diff, kept the owner's questions to behaviour and fidelity.
- Per-plan executor model choice (Opus for risky plans, Sonnet for mechanical ones) shown to the owner before each phase.

### What Was Inefficient
- Four inserted phases (22.1, 22.2, 22.3, 26.1) and three phases of 24 to 38 plans: the AI port and the scene fidelity work were sized far below their real cost.
- The in-flight save took three phases of design (anchor epoch, held pods, schema v6) before review showed Oolite has none; the D-01 reversal removed most of it.
- Browser specs on software WebGL kept failing on frame-count waits under fixed time budgets (loot-loop, traffic, docking), costing several full `verify-full` reruns.
- Executors left hung wait loops (`until ! pgrep -f` matching itself) that ran for hours unseen.

### Patterns Established
- Record an oracle from Oolite's own code first, then port; a divergence the oracle shows is a FIDELITY row or a fix, never silent.
- A late whole-code review by zone, with a fix phase inserted before the milestone close.
- Frame-bound waits in browser specs get a frame-bound budget, not the default timeout.
- Write paths to shared browser storage are compare-and-set, and a page that can lose ownership stops all its writers.

### Key Lessons
1. Check Oolite's actual model before designing around a feature it lacks; the in-flight save cost more to build and remove than any requirement it served.
2. Size AI and rendering-fidelity phases from a measured slice, not from the requirement count.
3. Run zone reviews before the audit, not after it, so fix work lands inside the planned phases.
4. Every executor brief bans self-matching wait loops, and the orchestrator checks for long-running shells after each agent.

### Cost Observations
- Model mix: not tracked (Opus orchestrator and risky executors, Sonnet mechanical executors and verifiers, external reviewers through OpenCode)
- Sessions: not tracked
- Notable: about 2,020 commits in 19 days; remote `verify-full` (223 Chromium specs, about 45 min) and the three acceptance runs remain the dominant gate costs

---

## Milestone: v2.5 - Sun, Planet and Pod

**Shipped:** 2026-12-22
**Phases:** 7 (none inserted) | **Plans:** 64

### What Was Built
- One snapshot v6 bump for every new hashed field, with the capsule model and the two new NPC record fields, moving no golden or acceptance result.
- Oolite's close-range sun: disc fan, corona rings, shimmer and star glare, checked against captures of headless Oolite.
- Solid planet and sun, cabin heat in the sun and the air, Heat Shielding, sun skimming with its HUD indicator, and NPC ships that heat, burn and refuel.
- The player's Escape Pod from the purchase to the rescue, and NPC crews that abandon ship in capsules the player can scoop for insurance or a bounty.
- An acceptance phase with a frozen comparison of abandonment and capsules against headless Oolite.

### What Worked
- The field design came first, so Phases 28 to 33 needed no second snapshot bump.
- The NPC abandonment stayed behind one switch until the last plan of its phase, so half-built behaviour never reached ordinary play.
- Thresholds and instruments were frozen before the first judged number. The comparison then found a real port error (the destination of a new capsule), which unit tests had not.
- A separate narrow review of late fixes, with four models, found the one test nobody had written.

### What Was Inefficient
- The release gate had never run on GitHub's runners during the milestone. The acceptance phase needed five CI runs and a change from four to nine browser shards.
- The first frozen commit was named before its CI run ended; it came back red and the seven final runs were made again.
- The companion ejection run has a floor that rests on one capsule. A correct fix moved that capsule, and the run fails since.

### Patterns Established
- A draft pull request runs CI on the milestone's code before the release.
- A table of what each kind of later change repeats, so that a record edit does not cost a full gate.
- A miss of a frozen rule is recorded with its cause and shown to the owner; the rule is not changed on the result that failed.

### Key Lessons
1. Freeze a commit only after CI on it has ended.
2. A coverage floor needs several independent samples; one chance event is no floor.
3. Give long simulation tests a time budget from the slowest full run, not from a run alone.
4. Run CI on a draft pull request from the first phase of a milestone, not from the last.

### Cost Observations
- Model mix: not tracked (Opus orchestrator and critical executors, Sonnet mechanical executors and verifiers, external reviewers Codex, DeepSeek and SubQ)
- Sessions: not tracked
- Notable: about 740 commits in 10 days; the remote `verify-full` took 52 minutes and the traffic run 36

---

## Cross-Milestone Trends

### Process Evolution

| Milestone | Sessions | Phases | Key Change |
|-----------|----------|--------|------------|
| v1.0 | not tracked | 7 | Docker-only gates, deterministic fixed-step simulation, content compiled from Oolite configs |
| v2.0 | not tracked | 1 | Safety nets before refactoring, gate by change type, scope cut to one phase mid-milestone |
| v2.1 | not tracked | 4 | Technical-minimum scope, staged requirements, simulation independent of render assets |
| v2.2 | not tracked | 2 | Independent oracle plus frozen thresholds, delegated owner checkpoints with ratification, re-verify instead of override |
| v2.3 | not tracked | 6 | Up-front field design with one snapshot and one save bump, one kill path, divergences recorded before code, automatic remote gate |
| v2.4 | not tracked | 11 | Oracles recorded from Oolite's own code, model consensus for test decisions, zone reviews with an inserted fix phase before close |
| v2.5 | not tracked | 7 | Comparison with headless Oolite on frozen rules as an acceptance phase, CI on a draft pull request before the release |

### Cumulative Quality

| Milestone | Tests | Coverage | Zero-Dep Additions |
|-----------|-------|----------|-------------------|
| v1.0 | not recorded | not recorded | not recorded |
| v2.0 | 2,407 unit, 128 Chromium specs | not recorded | 0 (no new npm packages) |
| v2.1 | 132 Chromium specs (unit count not recorded) | not recorded | 0 |
| v2.2 | 4,997 unit tests in 203 files | not recorded | 0 (no new npm packages) |
| v2.3 | 7,546 unit tests, 147 Chromium specs | not recorded | 0 (no new npm packages) |
| v2.4 | 17,153+ unit tests in 521 files, 223 Chromium specs | not recorded | 0 (no new npm packages; version bumps only) |
| v2.5 | 20,051 unit tests (19,703 + 348), 239 browser tests | not recorded | 0 (no new npm packages; version bumps only) |

### Top Lessons (Verified Across Milestones)

1. Determinism is protected by tooling (lint bans, pinned hashes, guards), not by review alone.
2. Flaky browser specs under load recur; treat them as a hygiene backlog item rather than rerunning indefinitely.

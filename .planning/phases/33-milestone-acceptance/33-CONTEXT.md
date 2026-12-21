# Phase 33: Milestone Acceptance - Context

**Gathered:** 2026-12-21
**Status:** Ready for planning (research done first, `33-RESEARCH.md`; no top-up research needed, see D-13)

<domain>
## Phase Boundary

The acceptance of milestone v2.5, with no new player capability: equal world hashes at 30, 60 and 144 Hz with every new hazard, the five
player stories in the browser, NPC abandonment and capsule behaviour compared with headless Oolite against thresholds written first, the
release gate on the remote, and the close-out records with the milestone audit. Requirement: QUAL-16.

The research (`33-RESEARCH.md`) lists what already meets the criteria, the gaps and the comparison design. This file records the owner's
decisions and the facts measured after it.

</domain>

<decisions>
## Implementation Decisions

### Capsules that approach the station from behind (owner, 2026-12-21)
- **D-01:** **Do not fix it in this phase.** Record it as a known difference in FIDELITY.md (a new row, or an extension of the NPC docking
  stand-in row E-265; the planner picks) and keep the todo `2026-12-21-stand-in-dock-approach-from-behind` pending, to go with the faithful
  docking queue (WORLD-13, deferred by S10). No change to `src/sim/world/departure.ts`.
- **D-02:** Correct that todo with the measurements below, and answer its step 1 (the trader). Its sentence that planet-launched shuttles
  "start on the planet side and would cross the station" is wrong: the dock faces the planet (`src/sim/dock/port-frame.ts`, `k` points
  toward the planet), so the planet side is the dock's side. Correct the same claim wherever it is repeated
  (`2026-12-19-population-shuttles-shuttle-tree`, if it says so). The tripwire in `shuttle.test.ts` stays; only the todo's reason changes.

  Measured 2026-12-21 on the Node twin (no traffic, player parked, start at rest 30 km from the station's centre, HEAD `929b6617`; a
  scratch run, not committed). The angle is from the axis straight behind the dock:

  | Ship | System | Start | Result |
  |---|---|---|---|
  | capsule | Lave (g0-s7) | 0, 5, 10, 15 degrees | destroyed by the station after about 73,000 ticks, 519 to 629 m from its centre |
  | capsule | Lave | 20 degrees | docked after 97,629 ticks, with one hit on the way |
  | capsule | Lave | 30, 45 degrees | docked, no hit |
  | trader (`cobra3-trader`, tree `trader`) | Lave | 0, 20, 45 degrees | docked after about 28,000 ticks, no hit |
  | capsule | g0-s7, 12, 25, 31, 33, 120 | on the line to the witchpoint | docked in 6 of 6, no hit |

  The witchpoint lies 78 to 170 degrees from the dock's axis over the 256 systems of galaxy 0 (median 102, 90th percentile 141). In g0-s33
  the lane start is 10 degrees from straight behind and still docked, so the width of the cone at Lave does not carry over to every
  system. One run per case: these are readings, not rates.

### The old reference-measurement todo (owner, 2026-12-21)
- **D-03:** Close `2026-11-14-measure-oolite-reference-in-docker` **without** the explosion and debris screenshots, and say so in the
  todo when moving it to `completed/`. The look of explosions stays with `2026-12-19-player-explosion-burst-model` and
  `2026-12-19-explosion-designs-for-later`. No capture session in this phase.

### CI before the release (owner, 2026-12-21)
- **D-04:** Run the project's CI on GitHub **before the release** through a **draft pull request** from a branch. The owner approved the push
  of the v2.5 commits to the public repository for this purpose. — **Reversibility:** one-way — the pushed commits are public and may be
  cached even if the branch is deleted; the owner accepted this, so no further checkpoint is needed.
  - When: after the last planned code change (CI margins, the two tests, any port fix from the comparison) and **before** the final runs.
  - Do not push `main`, do not merge the pull request, do not tag and do not release: the release stays a separate step after the
    milestone audit. The site is not affected: `pages.yml` deploys only after a `push` run on `main`.
  - Before the push, scan the outgoing range for secrets. A pattern scan on 2026-12-21 found none, and `AGENTS.md` and `.planning/` are
    already public on `origin/main`.
- **D-05:** Raise the margins in the plan before that run, as the research proposes: `capsule-collapse` to 1,800 s, `capsule-rescue` to
  600 s, and the Chromium suite from four to six shards. In `verify.yml` change only the matrix, the job name, the command and the
  comment; permissions and pinned actions stay.
- **D-06:** Read the run by the todo's rule: a spec at 60 % or more of its timeout gets a higher timeout in this phase, and the longest shard
  must stay under 35 minutes. Record the measured shares in `2026-11-16-ci-e2e-timeout-margins`; the todo stays open as the standing watch.
  A red run is fixed before the final runs. A fix that touches only tests or the workflow does not void runs it cannot affect.

### Settled before this discussion (recorded so nobody reopens them)
- **D-07:** The comparison thresholds are committed, and pinned in `tests/guards/frozen-harness.test.ts`, before any probe output exists; no
  threshold is loosened after a run (ROADMAP "First plan"; Phase 26). They go in their own new file: the Phase 26 files are frozen.
- **D-08:** A difference that is a clear port error is fixed here, with a test that failed first. Any other difference is recorded with a
  todo and does not hold the milestone (owner, Phase 26 D-02). The owner is asked only when a difference changes what a player sees.
- **D-09:** The acceptance thresholds and detectors stay frozen. Test, golden and re-pin questions go to the model consensus, not to the
  owner.

### Process steps and multi-rule decisions
- **D-10 [informational]:** The final runs happen once, at one commit, on the remote, after the last `src/sim` change: the 20-seed, collisions
  and traffic runs, `verify-full`, `npm run test:oolite-src` and `e2e-cross`; the companion ejection run too if this phase changes the
  files AGENTS.md names for it.
- **D-11 [informational]:** The milestone audit (`/gsd-audit-milestone`) comes after the final runs.
- **D-12 [informational]:** Phase order: thresholds, then the tests and CI margins beside them, the Oolite sessions, the Wegolite measure and
  verdicts, the draft pull request, the records, the final runs. The research's six-plan split is a starting point.
- **D-13 [informational]:** The discussion opened no research question. The one new item, the draft pull request, was checked here:
  `verify.yml` runs on every `pull_request` with no draft filter, and `pages.yml` publishes only for `push` runs on `main`.

### Claude's Discretion
- The comparison scenarios C0 to C7, their counts and threshold rules, as designed in the research, subject to plan review.
- The planet story as one more case in `tests/e2e/cabin-heat.spec.ts`, the capsule case in `ai-cadence.test.ts`, file names, the plan split.
- The branch name and text of the draft pull request (English; no private details).
- The close-out record fixes 1 to 9 of the research's audit list.

### Folded Todos
- `2026-11-16-ci-e2e-timeout-margins` (must): named by the ROADMAP; D-05, D-06. Stays open.
- `2026-11-14-measure-oolite-reference-in-docker` (worth, owner): closed by D-03.
- `2026-12-21-stand-in-dock-approach-from-behind` (text and FIDELITY only): D-01, D-02. Stays open.
- `2026-12-05-station-queue-congestion-deaths` (text only): its "milestone v2.5" is stale since S10; correct it with the other places the
  research lists (PROJECT.md row, FIDELITY E-343, the tripwire's texts, `docs/PERFORMANCE.md`). Stays open.
- `2026-12-13-world-13-faithful-station-queue` (text only): add the comparison's docking result and D-01. Stays open.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase inputs
- `.planning/phases/33-milestone-acceptance/33-RESEARCH.md`: criteria status, comparison design, close-out list, CI projection, plan split
- `.planning/ROADMAP.md`: Phase 33 section, "Owner decisions in force" S1-S10, "Recorded decisions this milestone changes"
- `.planning/REQUIREMENTS.md`: QUAL-16
- `AGENTS.md`: gates, the runs outside every gate, the frozen thresholds rule

### The comparison
- `.planning/milestones/v2.4-phases/26-repopulation-and-milestone-acceptance/26-COMPARISON.md` and `26-CONTEXT.md` (D-02): method and difference classes
- `tools/oolite-reference/README.md`: the reference container, `run-remote.sh`, earlier measurements
- `tests/measure/oolite-comparison-thresholds.ts` (import, never edit) and `tests/guards/frozen-harness.test.ts` (the pins)
- `tests/measure/ejection-staging.ts`, `tests/measure/ejection-soak-rules.ts` (import, never edit)
- `/home/opencode/git/oolite` at `7437f22`: `src/Core/Entities/ShipEntity.m`, `src/Core/Scripting/OOJSShip.m`,
  `Resources/AIs/oolite-shuttleAI.js`, `Resources/Scripts/oolite-priorityai.js` (line numbers in the research)

### CI and close-out
- `.github/workflows/verify.yml`, `.github/workflows/pages.yml`
- `.planning/todos/pending/2026-11-16-ci-e2e-timeout-margins.md`: the 60 % and the 35 to 40 minute rules
- `FIDELITY.md` rows E-265 and E-343; `NOTICE`, `ASSETS.md`, `CHANGELOG.md`, `.planning/PROJECT.md` Key Decisions
- `.planning/milestones/v2.4-MILESTONE-AUDIT.md`: the form of the milestone audit

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `runAtCadence` in `tests/sim/world/ai-cadence.test.ts` and the staging in `tests/sim/world/ejection-switch.test.ts`: the capsule cadence case.
- The helpers of `tests/e2e/cabin-heat.spec.ts` (`poseAt`, `startFlight`, `advance`, `read`, `expectClean`): the planet story.
- `aiWorldTwin`, `parkPlayer`, `runTwin` in `tests/helpers/ai-world.ts`: the Wegolite side of the comparison.
- `proportionsAgree`, `poissonCountsAgree`, `poissonInterval` in `tests/measure/oolite-comparison-thresholds.ts`.
- `/home/opencode/oolite-probes/repop-probe-src/script.js`: the kept probe, a template for the new one (outside the repository).

### Established Patterns
- Thresholds as code, pinned in the commit that creates them; derived numbers under `tests/fixtures/oolite-reference/`.
- Long runs only on the remote through the wrapper, from committed HEAD, one session at a time.

### Integration Points
- No production code changes are planned; only a clear port error (D-08) may touch `src/sim`.

</code_context>

<specifics>
## Specific Ideas

- In the judged docking scenario (research C5) the capsule starts on the dock's side: a start from straight behind measures the known
  difference of D-01, not the capsule.

</specifics>

<deferred>
## Deferred Ideas

- Routing ships around the station, or Oolite's holding lanes: with WORLD-13 (D-01).

### Reviewed Todos (not folded)
- Every other pending todo can wait; the list with one reason per todo is in `33-RESEARCH.md`, "Todo triage (proposal)", bucket
  "Can wait".

</deferred>

---

*Phase: 33-milestone-acceptance*
*Context gathered: 2026-12-21*

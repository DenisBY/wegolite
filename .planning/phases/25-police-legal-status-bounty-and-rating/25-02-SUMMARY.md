---
phase: 25-police-legal-status-bounty-and-rating
plan: 02
subsystem: testing
tags: [oolite-reference, measurement, legal-status, bounty, station, police]

requires:
  - phase: 23
    provides: "the reference container workflow and the wreck and bump probes this probe is modelled on"
provides:
  - "A1 settled: Oolite's setBounty and bounty setter round to nearest, half up (outcome NEAREST, Math.floor(x + 0.5))"
  - "A7 observed, K1 confirmed: hit 1 on a calm main station queues no police, hits 2 and 3 queue 4 each"
  - "tools/oolite-reference/steps/law-probe.steps and the README section Law measurement (Phase 25)"
affects: [25-03, 25-04, 25-09, 25-13, 25-14]

actuals:
  tokens: 2218
  tasks: 2
  commits: 2
plan_head_before: 04b9df06433478451b81312b690eb29fc8f8f9c6
plan_head_after: c655e4be3de0b1883eef3d1a12a2230f7d525dd7

tech-stack:
  added: []
  patterns:
    - "station.dockedPolice is max_police minus defenders_launched, so a probe can read how many ships each hit queued before any of them leaves the dock"

key-files:
  created:
    - tools/oolite-reference/steps/law-probe.steps
  modified:
    - tools/oolite-reference/README.md

key-decisions:
  - "A1 outcome: NEAREST. 25-03 and 25-04 use Math.floor(x + 0.5)"

patterns-established: []

requirements-completed: [LAW-01, AI-05]

coverage:
  - id: D1
    description: "Measured conversion of a fractional bounty, with the outcome NEAREST named in the README"
    requirement: LAW-01
    verification:
      - kind: other
        ref: "tools/oolite-reference/run-remote.sh --steps tools/oolite-reference/steps/law-probe.steps --addons /tmp/oolite-probes/law --out /tmp/oolite-law-probe-a1 --timeout 300"
        status: pass
    human_judgment: false
  - id: D2
    description: "Measured police launches for three hits on a calm main station, K1 confirmed in the README"
    requirement: AI-05
    verification:
      - kind: other
        ref: "tools/oolite-reference/run-remote.sh --steps tools/oolite-reference/steps/law-probe.steps --addons /tmp/oolite-probes/law --out /tmp/oolite-law-probe-a7-long --timeout 600"
        status: pass
    human_judgment: false

duration: 11min
completed: 2026-12-08
status: complete
---

# Phase 25 Plan 02: Law Measurement Summary (outcome NEAREST, K1 confirmed)

**A running Oolite 1.93.1-255 stores 5.6 as 6 (outcome NEAREST, half up), and on a calm main station the first hit queues no police while the second and third queue four each.**

## Performance

- **Duration:** about 11 min
- **Started:** 2026-12-08T21:37:31Z
- **Completed:** 2026-12-08T21:48:21Z
- **Tasks:** 2
- **Files modified:** 2

## Accomplishments

- A1 is a measured fact. `setBounty` and the `bounty` setter gave the same numbers, on a trader and on the player: 0.8 to 1, 1.6 to 2, 2.4 to 2, 4.5 to 5, 5.4 to 5, 5.5 to 6, 5.6 to 6, 12 to 12. Oolite's own `bounty * 4 / 5` took 7 to 6 and 64 to 51.
- A7 is observed and K1 confirmed. Alert 1, no target and bounty 0 before the first hit; then:

| Hit | Alert | Target | Bounty | Police queued by this hit | Queued in all |
| --- | ----- | ------ | ------ | ------------------------- | ------------- |
| 1   | 3     | player | 64     | 0                         | 0             |
| 2   | 3     | player | 96     | 4                         | 4             |
| 3   | 3     | player | 96     | 4                         | 8             |

## Logged lines

```text
LAW-BOUNTY who=player via=setBounty in=5.6 out=6
LAW-BOUNTY who=player via=setter in=5.6 out=6
LAW-BOUNTY who=player via=x4/5 from=7 in=5.6 out=6
LAW-BOUNTY who=player via=x4/5 from=64 in=51.2 out=51
LAW-STATION hit=0 frame=12 t=0 alert=1 target=none bounty=0 dockedPolice=8 dockedDefenders=3 queued=0 launched=0 out=0/0
LAW-STATION hit=1 frame=12 t=0.000 alert=3 target=player bounty=64 dockedPolice=8 dockedDefenders=3 queued=0 launched=0 out=0/0 stationEnergy=24999
LAW-STATION hit=2 frame=13 t=0.169 alert=3 target=player bounty=96 dockedPolice=4 dockedDefenders=0 queued=4 launched=0 out=0/0 stationEnergy=24999
LAW-STATION hit=3 frame=14 t=0.369 alert=3 target=player bounty=96 dockedPolice=0 dockedDefenders=0 queued=8 launched=0 out=0/0 stationEnergy=24999
```

## Observations that differ from the plan

1. **Launch times.** The plan expected one ship per 6 s. The gaps were 8 to 10 s in the 180 s session (launches at 6.29, 16.62, 26.97, 37.20, 45.36, 55.79, 64.76 and 74.88 s) and 10 to 17 s in the 70 s session (6.22, 23.43, 39.99, 50.30 and 67.13 s). 6 s is the minimum; by the source the dock also waits, in steps of 2 s, until no ship is in a cone within 2 km of the port (`DockEntity.m:906-970`). Six of eight were out after 60 s. A test must not expect eight launches in 48 s.
2. **No defence ship.** The plan allowed one from the station's own evaluation. With three hits inside 0.37 s the shared counter was already at 8, so none came in 180 s. All eight had the primary role `police`, the hull `viper` and the script `Oolite Defense Ship AI`.
3. **Two of the eight police died of scrape damage against the station** (20.83 s and 56.55 s). The player stood behind the station, so they had to fly round it. `dockedPolice` stayed 0, so the counter did not fall at a death.

Not measured: a single hit with no second one (whether and when the evaluation then launches a defence ship), and negative fractions.

## Task Commits

1. **Task 1: One session logs what setBounty stores for fractional values** - `ca653417` (docs)
2. **Task 2: The same session hits a calm station three times and counts the launches** - `c655e4be` (docs)

## Files Created/Modified

- `tools/oolite-reference/steps/law-probe.steps` - the repeatable session
- `tools/oolite-reference/README.md` - section "Law measurement (Phase 25)" and the entry in the list of shipped steps files

The probe OXP stays at `/tmp/oolite-probes/law`, the logs at `/tmp/oolite-law-probe-a1`, `-a7` and `-a7-long`. None of it is in the repository.

## Decisions Made

None beyond the plan: the outcome is the one its table assigns to a logged 6.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing Critical] The station part ran twice, the second time for 180 s instead of 60**
- **Found during:** Task 2
- **Issue:** the first session (70 s after the first hit) ended with five of eight launches, and only three police were left without a logged reason.
- **Fix:** the probe watches for 180 s and logs the death of each launched ship; the steps file waits 360 s for the last marker. The queue counts were the same in both sessions.
- **Files modified:** tools/oolite-reference/steps/law-probe.steps (and the probe, outside the repository)
- **Committed in:** `c655e4be`

**Total deviations:** 1 auto-fixed. **Impact on plan:** one more session, no scope change.

## Verification

| Check | Result |
| ----- | ------ |
| Task 1 session (`--out /tmp/oolite-law-probe-a1`) | exit 0, 36 `LAW-BOUNTY who` lines |
| Task 2 session (`--out /tmp/oolite-law-probe-a7`), probe 0.0.2 and a 70 s watch | exit 0, `LAW-STATION` lines present |
| Task 2 session with the committed steps file (`--out /tmp/oolite-law-probe-a7-long`), probe 0.0.3 | exit 0, 8 launches |
| `LAW-BOUNTY who` lines of all three sessions | identical |
| Acceptance: steps file present; `Outcome: NEAREST`, `Law measurement (Phase 25)` and `K1` in the README; commits change only the README and the steps file | pass |
| `prettier --check` on the README (lint container) | pass |
| Unit suite, full lint, typecheck | not run: no code or test changed |

## Issues Encountered

The session scratchpad is shared with the parallel 25-01 executor: both used `edit1.py` and `edit2.py` there. The 25-01 files replaced mine after mine had run, and my worktree shows no foreign change. I moved to a subdirectory of my own.

## User Setup Required

None.

## Next Phase Readiness

25-03 and 25-04 look up NEAREST. 25-09, 25-13 and 25-14 can use the queue counts 0, 4 and 4 as observed, with the launch times above. LAW-01 and AI-05 are listed because the plan names them; this plan only measures for them, and the later plans deliver them.

## Self-Check: PASSED

- FOUND: tools/oolite-reference/steps/law-probe.steps, tools/oolite-reference/README.md
- FOUND: ca653417, c655e4be

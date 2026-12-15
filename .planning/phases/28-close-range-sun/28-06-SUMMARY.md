---
phase: 28-close-range-sun
plan: 06
subsystem: rendering
tags: [sun, corona, shimmer, candidate, replay, footage, frame-time, owner-decision]

requires:
  - phase: 28-close-range-sun (plan 28-05)
    provides: "createCoronaShimmer, the band replay of rules T2, T3 and T7, the sun-close-replay stage"
  - phase: 28-close-range-sun (plan 28-01)
    provides: "the sun-close fixture, SUN_CLOSE_RULE, rule-guard.sh, the close-range probe and its poses"
provides:
  - "createCandidateShimmer and CandidateShimmer (slowestPeriodSeconds) in sun-corona.ts"
  - "selectCoronaShimmerVariant in sun.ts and the test-only flag shimmer=candidate (both temporary, for 28-07 to remove)"
  - "the candidate's temporary T2, T3 and 7 R cases"
  - "the steps verb record NAME SECONDS and ffmpeg in the reference image"
  - "PERFORMANCE.md, Close-range sun shimmer cost (Phase 28, D-03)"
affects: [28-07, phase-28-verification]

actuals:
  tokens: 19612 # chars/4 of the plan's diff before this file (78449 chars)
  tasks: 3
  commits: 4 # git rev-list --count, before the commit that closes the plan
plan_head_before: ab1fa60fe1f9f3c4946993d19a4f5c39720020ad
plan_head_after: bfccbbfb865bbdcbf764efb5eb5a49da10839d1b

tech-stack:
  added: ["ffmpeg 7:5.1.9-0+deb12u1 (Debian package, reference image only)"]
  patterns:
    - "Two variants of a render body behind a selector that only the test flags can set"

key-files:
  created:
    - tools/oolite-reference/steps/sun-close-video-lave.steps
    - tools/oolite-reference/steps/sun-close-video-oresri.steps
  modified:
    - src/render/bodies/sun-corona.ts
    - src/render/bodies/sun.ts
    - src/app/session/test-flags.ts
    - src/app/session/start-session.ts
    - tests/app/session/test-flags.test.ts
    - tests/render/sun-corona.test.ts
    - tests/render/sun.test.ts
    - tests/render/sun-close.oolite.test.ts
    - tests/helpers/sun-close.ts
    - tools/oolite-reference/Dockerfile
    - tools/oolite-reference/entrypoint.sh
    - tools/oolite-reference/README.md
    - docs/PERFORMANCE.md

key-decisions:
  - "The candidate is 4 to 6 waves with 7 to 12 crests around the ring, values drawn from the sun's own seeded generator"
  - "D-03, owner, 2026-12-15, after the four side-by-side videos: oolite. Oolite's shimmer ships and 28-07 removes the candidate"

requirements-completed: [WORLD-29]

coverage:
  - id: D1
    description: "A candidate shimmer exists behind the test-only flag; production always draws Oolite's"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/render/sun-corona.test.ts; tests/render/sun.test.ts; tests/app/session/test-flags.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "The candidate passes rules T2 and T3 and the 7 R fit; its T7 values are reported, not gated"
    requirement: WORLD-29
    verification:
      - kind: unit
        ref: "tests/render/sun-close.oolite.test.ts#candidate shimmer (temporary, D-03) (remote, both readings)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Both variants stay within the replay budgets, and the replay file within 400 s"
    requirement: WORLD-29
    verification:
      - kind: other
        ref: "remote runs at fe20300d: candidate 41.19 s alone; 42.49 s and 41.64 s in the full run; file 87.31 s"
        status: pass
    human_judgment: false
  - id: D4
    description: "Both variants cost the same by the criterion fixed before measuring, and meet the frame budgets"
    requirement: WORLD-29
    verification:
      - kind: other
        ref: "docs/PERFORMANCE.md, Close-range sun shimmer cost (Phase 28, D-03)"
        status: pass
    human_judgment: false
  - id: D5
    description: "The owner picks the shimmer that ships from side-by-side video with Oolite"
    requirement: WORLD-29
    verification:
      - kind: manual_procedural
        ref: "Task 3 checkpoint: the owner chose oolite on 2026-12-15"
        status: pass
    human_judgment: true
    rationale: "D-03 is a visual choice reserved for the owner, who has made it"

duration: 90min
completed: 2026-12-15
status: complete
---

# Phase 28 Plan 06: Candidate corona shimmer, footage and cost Summary

**A drifting-wave candidate for the corona's shimmer passes the gated capture checks and costs the same as Oolite's; after four side-by-side videos the owner kept Oolite's shimmer.**

All three tasks are done.

## Decision (Task 3, D-03)

**Choice: `oolite`.** The owner chose it on 2026-12-15, after the four side-by-side videos: keep Oolite's shimmer.

Oolite's shimmer ships, so there is no divergence and no reviewer-agreement round. The candidate does not ship; its removal list is under "For 28-07".

## The checkpoint as put to the owner

**Decision:** Which corona shimmer ships: Oolite's own, or the Wegolite candidate?

Close to the sun the corona's edge shimmers. Oolite's shimmer cross-fades between two sets of random values, one per degree around the ring: a slow stage moves the blend from one set to the other, and at each wrap a fresh set comes in (`OOSunEntity.m:293-302`, `:476-480`). The candidate replaces those random sets with a few smooth waves drifting slowly around the ring, with the same ring sizes and colours.

**Videos**, 20 s each, in `/home/opencode/oolite-probes/sun-close-video/`:

- `side-by-side-lave.mp4` and `side-by-side-oresri.mp4`: left real Oolite, middle Wegolite with Oolite's shimmer, right Wegolite with the candidate. Each pane is labelled.
- `side-by-side-lave-same-rate.mp4` and `side-by-side-oresri-same-rate.mp4`: the same three panes, all at Oolite's frame rate, so the motion is sampled alike.

The Oolite pane comes from the headless reference container, which has no GPU. It draws about 22 frames per second there (22.16 at Lave, 22.26 at Oresri), and its game time runs at 1.000 of real time, so nothing was retimed. The browser's recorder keeps 25 pictures per second, while the game itself drew 60, so the videos do not show how smooth either variant is in play.

Differences between the panes that are **not** the shimmer:

- Oolite's nebula clouds are switched off, as in the measurements, so only the stars stay behind the sun.
- Oolite's direct-vision sun glare is switched off too, also as in the measurements. Wegolite draws it at the default filter in both its panes, so their sky is dark grey beside the sun (about 16 of 255 levels at Lave and 6 to 10 at Oresri) where Oolite's is black (about 1).
- The Wegolite panes show the HUD, the footer and, in the first seconds, the key hints. The Oolite pane's HUD is hidden.
- The panes do not show the same instant, so single streaks and patches do not line up.

**Cost** (docs/PERFORMANCE.md, "Close-range sun shimmer cost (Phase 28, D-03)"), unpaced p95 of the frame time, each row read twice:

| Scene | Oolite's shimmer | Candidate |
| --- | --- | --- |
| Lave, 2 sun radii, off axis | 4.80 ms, 4.70 ms | 5.10 ms, 4.60 ms |
| Oresri, 1.5 sun radii, side-on | 4.50 ms, 4.40 ms | 4.60 ms, 4.70 ms |

By the criterion fixed before measuring (within the larger of 0.2 ms and 10 %) the two cost the same, in both readings. No budget was missed.

**Match with the Oolite captures.** Oolite's shimmer passed the band comparison and the 7 R fit (28-05). The candidate passed both as well: all 13 poses, with no case failed, skipped or kept out of the default run. These checks compare average brightness with wide allowances. They do not test how strong the candidate's shimmer is or what its pattern looks like: a candidate with half the strength passes them too. Its strength is only reported (below): 0.77 to 1.43 times Oolite's at 12 of the 13 poses, and 0.37 to 0.45 times at `lave-4R-axis`, where Oolite's own variation is about a quarter of a level.

With the candidate, Oolite's half-turn of the pattern where the line from you to the sun crosses one world axis can show as a jump; with Oolite's random values it cannot be seen. The videos hold one pose each, so they do not show this.

The choice is reversible: the other variant can be rebuilt later from git history.

**Options**

| Option | For | Against |
| --- | --- | --- |
| `oolite`: keep Oolite's shimmer | Faithful to Oolite, the fidelity rule's default; matched against the captures (28-05); no new FIDELITY divergence | Fine per-degree variation that cross-fades; whatever the videos show of it |
| `candidate`: ship the Wegolite candidate | Smooth, slowly drifting structure with Oolite's ring sizes and colours | A recorded divergence from Oolite: a FIDELITY row gives your visual choice as the reason; the reviewer models are asked to agree right after this choice (the fidelity rule), and the phase waits for that. No capture check or cost check failed |

**Reply** "oolite" or "candidate", or describe a problem with the videos. On "candidate", this file gets the section "Reviewer agreement (D-03)" with status pending, and the orchestrator runs a narrow cross-AI review before 28-07.

## What the four videos show

I extracted frames at 0, 6, 12 and 18 s of each file, outside the repository, and looked at them. Each shows three labelled panes in the stated order, with the sun's edge at the same place in all three. Between frames the stars and the disc stay still and the corona changes.

- **Oolite and Wegolite with Oolite's shimmer:** fine radial streaks, some faintly reddish or bluish, at other places in every frame.
- **Candidate:** no fine streaks; broad soft bright and dim patches whose place changes.

Mean brightness change of a corona patch between frames 2 s apart, in levels, over nine pairs (own-rate files; the same-rate files agree within 0.2):

| File | Oolite | Wegolite, Oolite's shimmer | Candidate |
| --- | --- | --- | --- |
| Lave | 1.9 to 3.2 | 1.6 to 3.3 | 0.3 to 4.9 |
| Oresri | 1.6 to 2.3 | 1.5 to 2.6 | 1.5 to 4.0 |

## The candidate

`createCandidateShimmer` fills the noise with 0.5 plus a sum of 4 to 6 waves with 7 to 12 crests around the ring (30 to 51 degrees long). Each drifts at 0.25 to 1 times Oolite's stage speed, with a weight of 0.5 to 1; the sum never leaves 0.5 by more than 0.48. The draws come from the sun's own generator, so a system always shows the same waves.

The values were changed once. The first (5 to 8 waves, 2 to 12 crests) passed the local replay too, but left Lave's band almost even on the GPU browser, so they were changed by eye.

## Budget readings (remote, `fe20300d`, without coverage)

Seconds. Budgets per variant: 100 alone, 180 in the full run; the file's total must stay under 400.

| Run | Variant | Hook Lave | Hook Oresri | Hook Isence | In-scope cases | Total |
| --- | --- | --- | --- | --- | --- | --- |
| Alone | candidate | 26.87 | 7.90 | 6.34 | 0.08 | **41.19** |
| Full `npm test` | Oolite's | 27.20 | 8.40 | 6.83 | 0.06 | **42.49** |
| Full `npm test` | candidate | 26.64 | 8.23 | 6.70 | 0.07 | **41.64** |

- The file's total in the full run is **87.31 s**. No budget was overrun.
- The alone run passed its 29 candidate cases; the filter left out the other 347. The full run passed 17 894 tests in stage 1 (175 skipped, 1 file skipped) and 376 in stage 2, exit 0, 709 s.
- The timeouts stay 900 s for hooks and 500 s for the cases that read the replay, more than 5 times the loaded readings and more than 100 s.
- `docker ps` was empty before and after the full run, and the events log holds exactly one start:

```text
2026-12-15T20:06:45.796917857+01:00 container start c8e9a9a75cb2... (com.docker.compose.oneoff=True, project=wegolite, service=test, image=wegolite-ci, name=wegolite-test-run-1254cbef07e4, wegolite-remote-run=1797361599-712686)
```

- **One lost run.** The first full run ended after 538 s with a reset connection (exit 255), still in stage 1 and before any hook line, because the remote WSL guest restarted at 20:06. The cause is unknown; in the rerun the guest's free memory never fell below 6.7 GB. It counts as no measurement, and the run was repeated once.
- No CI run exists yet.

## Replay of the candidate against the captures

| Fit | Lave | Oresri | Isence | Pooled |
| --- | --- | --- | --- | --- |
| k, candidate | 0.9927 | 0.9919 | 0.9918 | 0.9922 |
| k, Oolite's shimmer | 0.9998 | 0.9976 | 1.0011 | 0.9989 |

Bins over their bound (T3), candidate: 0 of 636 at Lave (6 allowed), 0 of 1173 at Oresri (11), 0 of 267 at Isence (2). No case is skipped.

Q is the spread of Wegolite's simulated sessions over Oolite's. T7 is report-only for the candidate by 28-01's rule, so no Q below was gated. The spreads are in levels, red, green, blue.

| Pose | Largest residual / bound | RMS | Q | Spread, Oolite | Spread, candidate |
| --- | --- | --- | --- | --- | --- |
| `lave-2R-off25a` | 0.504 | 0.350 | 0.953, 0.962, 1.087 | 0.726, 0.722, 0.638 | 0.692, 0.695, 0.694 |
| `lave-2R-off25b` | 0.570 | 0.358 | 1.352, 1.268, 1.332 | 0.684, 0.734, 0.698 | 0.925, 0.930, 0.929 |
| `lave-3R-axis` | 0.633 | 0.326 | 1.130, 1.124, 1.162 | 0.451, 0.454, 0.437 | 0.510, 0.510, 0.508 |
| `lave-3R-off20a` | 0.696 | 0.396 | 1.049, 0.874, 1.016 | 0.546, 0.659, 0.567 | 0.573, 0.576, 0.576 |
| `lave-3R-off25b` | 0.471 | 0.330 | 0.769, 0.819, 0.827 | 0.518, 0.489, 0.483 | 0.398, 0.400, 0.399 |
| `lave-4R-axis` | 0.316 | 0.309 | 0.441, 0.374, 0.453 | 0.231, 0.273, 0.225 | 0.102, 0.102, 0.102 |
| `lave-4R-off20a` | 0.375 | 0.312 | 1.358, 1.245, 1.329 | 0.373, 0.407, 0.379 | 0.506, 0.506, 0.504 |
| `lave-4R-off25b` | 0.479 | 0.343 | 1.244, 1.224, 1.277 | 0.441, 0.451, 0.432 | 0.549, 0.552, 0.552 |
| `oresri-1p5R-side80` | 0.548 | 0.307 | 1.433, 1.352, 1.413 | 0.758, 0.778, 0.673 | 1.086, 1.052, 0.951 |
| `oresri-2p1R-off40a` | 0.890 | 0.483 | 1.242, 1.154, 1.219 | 0.787, 0.790, 0.618 | 0.978, 0.912, 0.753 |
| `oresri-3R-off20a` | 0.708 | 0.388 | 0.831, 0.912, 0.815 | 0.894, 0.765, 0.719 | 0.743, 0.697, 0.586 |
| `isence-2R-off25a` | 0.958 | 0.565 | 0.977, 0.914, 0.993 | 1.177, 1.211, 0.952 | 1.150, 1.107, 0.945 |
| `isence-3R-off20a` | 0.965 | 0.539 | 1.006, 1.053, 1.052 | 0.726, 0.671, 0.598 | 0.730, 0.707, 0.629 |

The two largest residuals are at Isence, close to their bound. The local and both remote runs printed the same values.

### The 7 R fit

| System | k, no offset (gated) | RMS | k, own offset (report) | RMS |
| --- | --- | --- | --- | --- |
| Lave | 1.0448 | 1.377 | 1.0448 | 1.377 |
| Oresri | 1.0690 | 0.939 | 1.0669 | 0.873 |
| Isence | 0.9341 | 1.991 | 0.9325 | 2.103 |
| Biramabi | 0.9466 | 1.869 | 0.9484 | 1.704 |
| Pooled | 0.9960 | | | |

This fit averages around the whole ring, where whole waves cancel. It therefore says nothing about the candidate's waves: it read the same before and after the change of values.

### Can the candidate's cases fail?

Faults planted in mounted copies, never in the tree; 29 candidate cases each:

| Fault | Failing cases |
| --- | --- |
| Noise swing halved | **0**: strength is not gated for the candidate |
| Mean noise 0.35 instead of 0.5 | 9: pose and exceedance cases, pooled k 1.0782 |
| One ring's varying activity +30 % | 1: Isence, 6 exceedances of 2 allowed |
| Warm-up ignores the member's draw | 1: Isence, 3 exceedances of 2 allowed |
| T7 gated instead of report-only | 3: the report-only case of each system |

## Footage

- **Oolite:** reference image rebuilt with ffmpeg, id `sha256:71d9a267680801af6f8f5f636ddef79e6c0167f2f73b476464803eb9c3dc7d5d`. One run per system, both `exit=0`: 1280x720, 40 s recorded at 30 frames per second from a 70 s hold, bloom off. Frame rates and game-time ratios are in the checkpoint text.
- **Wegolite:** Playwright's `recordVideo` in the `wegolite-pw-mcp` container (RTX 4060, 1280x720), so the screenshot fallback was not needed. Served was the browser-test bundle built from the tree of `fe20300d`, traffic off. The page drew 59.7 to 60.0 frames per second; `recordVideo` stores 25.
- **Labels** are drawn in (the build has drawtext).

| Pose | Variant | Offset of the pose in the clip | Eye distance | Signed sun direction | Sun-to-eye vector | Roll |
| --- | --- | --- | --- | --- | --- | --- |
| `lave-2R-off25a` | Oolite's | 0.946 s | 0 % | 7.5e-6 degrees | 0 % | 1.7e-6 degrees |
| `lave-2R-off25a` | candidate | 0.738 s | 0 % | 7.5e-6 degrees | 0 % | 1.7e-6 degrees |
| `oresri-2p1R-off40a` | Oolite's | 0.684 s | 0 % | 6.2e-7 degrees | 0 % | 2.5e-7 degrees |
| `oresri-2p1R-off40a` | candidate | 0.693 s | 0 % | 6.2e-7 degrees | 0 % | 2.5e-7 degrees |

The last four columns are the differences from 28-01's pose, read from the probe; they were the same at the end of each clip. The limits were 0.5 %, 0.5 degree, 0.5 % and 1 degree. The cost rows' poses passed the same check (at most 7.5e-6 degrees). Oolite's `viewOffset` with z negated equals `VIEW_OFFSET`, and the ship position differs from the POSE line's by at most 6.7e-6 m.

## Cost

Conditions are in docs/PERFORMANCE.md. Frame times in ms, about 19 000 to 20 000 frames per row:

| Reading | Scene | Shimmer | p50 | p95 | p99 | max | Above 16.7 ms | Calls | Triangles |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Lave | Oolite's | 1.40 | 4.80 | 8.70 | 23.00 | 0.12 % | 6 | 3242 |
| 1 | Lave | candidate | 1.40 | 5.10 | 8.70 | 22.10 | 0.08 % | 6 | 3242 |
| 1 | Oresri | Oolite's | 1.40 | 4.50 | 8.50 | 22.00 | 0.12 % | 7 | 3243 |
| 1 | Oresri | candidate | 1.40 | 4.60 | 8.50 | 26.40 | 0.11 % | 7 | 3243 |
| 2 | Lave | Oolite's | 1.40 | 4.70 | 8.50 | 20.60 | 0.11 % | 6 | 3242 |
| 2 | Lave | candidate | 1.40 | 4.60 | 8.70 | 22.30 | 0.12 % | 6 | 3242 |
| 2 | Oresri | Oolite's | 1.40 | 4.40 | 8.30 | 21.50 | 0.11 % | 7 | 3243 |
| 2 | Oresri | candidate | 1.40 | 4.70 | 8.70 | 23.80 | 0.10 % | 7 | 3243 |

- **Equal cost: yes** in all four pairs. The differences are +0.30, +0.10, -0.10 and +0.30 ms against allowances of 0.44 to 0.48 ms.
- **Budgets: met** (p95 at most 16.7 ms, 80 calls, 250 000 triangles). No frame took more than 33.3 ms.
- **Microbenchmark** (`step` plus `writeCoronaArrays`, remote, two readings, p50 / p95 in µs): Lave, Oolite's 14.4 / 17.0 and 14.5 / 17.4, candidate 16.9 / 18.9 and 19.1 / 21.3; Oresri, Oolite's 15.2 / 18.2 and 15.2 / 17.9, candidate 18.9 / 20.9 and 19.1 / 21.0. The candidate takes 2.5 to 4.6 µs more per frame at the median.

## Task Commits

1. **Task 1, RED:** `9102db97` test(28-06): hold a candidate corona shimmer to D-03's bounds and the captures
2. **Task 1, GREEN:** `fe20300d` feat(28-06): draw a candidate corona shimmer behind the test-only flag (D-03)
3. **Task 2:** `91ec2082` feat(28-06): record the reference Oolite on video and measure both shimmers' cost

RED: 15 failed, 292 passed against stubs. GREEN: 307 passed.

## Verification

| Check | Result |
| --- | --- |
| Remote `verify` at `fe20300d` | exit 0, 987 s; 17 894 + 376 tests passed in the two stages (175 skipped), 33 browser tests passed; hooks 27.82, 8.71, 6.77 s (Oolite's) and 26.70, 8.55, 6.83 s (candidate) |
| Tracer gate | taken from that `verify`, which runs every Task 1 test end to end at the committed tree |
| Local lint, typecheck (Task 1's tree) | exit 0 |
| Local lint and `tests/guards` with Task 2's edits | exit 0; 674 passed |
| `rule-guard.sh "$PLAN_BASE"` at `91ec2082` | exit 0 |
| `src/sim`, `package.json`, `package-lock.json` | unchanged, so no NPC acceptance run is due |
| Media in the plan's commits | none |
| Bundle container, its network and volume | removed |

Task 2 changes no code that `verify` runs, so `verify` was not repeated at `91ec2082`.

## Deviations from Plan

- **The glare in the footage.** The plan keeps 28-01's probe settings, and those switch Oolite's direct-vision glare off. The plan's checkpoint text does not mention it, so the sentence about the grey sky is added.
- **More statements at the checkpoint** than the plan's text: the HUD, the recorder's rate, the instants of the panes, and what the capture checks do not cover.
- **Acceptance count:** `rg -c 'selectCoronaShimmerVariant' src/app/session/start-session.ts` prints 2, not the plan's 1, because the import line counts too. There is one call.
- **Second readings** of the cost rows and the microbenchmark, beyond the plan's one.
- **Cases as helpers:** the replay's case bodies became shared functions so that both variants run the same assertions.
- **First recording attempt failed:** my script found no X display in the `wegolite-pw-mcp` container. I started an Xvfb of my own in it on display :98 and stopped it by its id.

## Seen in passing, not changed

- Since the remote's restart the local tunnel to the shared browser (`localhost:8931`) is down.
- The base image digest named in `tools/oolite-reference/README.md` (`734a72b3...`) differs from the one the Dockerfile pins (`e67eeead...`). It did before this plan.

## Known Stubs

None. The selector, the `shimmer` flag and the losing variant are temporary by plan; 28-07 removes them.

## For 28-07

**Oolite's shimmer (`createCoronaShimmer`) ships.** 28-07 is free to start and takes its `oolite` branch. Nothing is removed yet; all of this is in the tree at `bfccbbfb`:

| File | To remove |
| --- | --- |
| `src/render/bodies/sun-corona.ts` | `CoronaShimmerVariant`, `CANDIDATE_WAVES`, `CandidateShimmer`, `createCandidateShimmer` |
| `src/render/bodies/sun.ts` | `selectedShimmerVariant`, `selectCoronaShimmerVariant`, `selectedCoronaShimmerVariant`, the two imports they need, and the choice in `createSun`, which then calls `createCoronaShimmer` directly |
| `src/app/session/test-flags.ts` | the `shimmer` field, its parsing and its paragraph in the module comment |
| `src/app/session/start-session.ts` | the import and the call of `selectCoronaShimmerVariant` |
| `tests/app/session/test-flags.test.ts` | the three `shimmer` tests and the sentence in the header comment |
| `tests/render/sun-corona.test.ts` | `describe("createCandidateShimmer (temporary, D-03)")`, the helpers `candidateOf` and `expectClosedField`, the imports, the sentence in the header comment |
| `tests/render/sun.test.ts` | `describe("with the candidate shimmer selected (temporary, D-03)")` with its `afterEach`; `describe("candidate shimmer (temporary, D-03): the corona band fit of decision D2")`; the `variant` parameters of the fit helpers; the imports |
| `tests/render/sun-close.oolite.test.ts` | the two `describe` blocks titled "candidate shimmer (temporary, D-03)" (band replay per system, pooled fit); the `variant` parameters of the shared replay helpers |
| `tests/helpers/sun-close.ts` | `createSunWith`, the `variant` parameters and option, the candidate branch of `sessionShimmer`, the candidate's clause in the comment of `startReplaySession`, the imports |

Points to watch:

- **T7 must stay gated.** `amplitudeOf` in `sun-close.oolite.test.ts` passes `reportOnly: variant === "candidate"`. Without variants Oolite's shimmer must still get the gated form.
- **The baseline's cases stay.** The bodies that both variants share (`runReplay`, `expectBandProfile` and the others) now carry Oolite's own cases.
- **`drawHueOffsetAndSpeed` and `tickSeconds`** in `sun-corona.ts` were split out of `createCoronaShimmer` for the candidate. Oolite's shimmer uses them, so they work as they are or inlined.
- **Not the candidate:** several tests use `candidate` as a lambda parameter in a `find`, and `reading.ts` has artefact candidates. `reading.ts` also documents T7's `reportOnly`; it is a pinned rule file and stays.
- **`docs/PERFORMANCE.md`**, "Close-range sun shimmer cost (Phase 28, D-03)", says the two shimmers are compared "behind the test-only flag `shimmer`". The measurement stays; after the removal the sentence needs the past tense and the outcome.

The steps verb `record`, ffmpeg in the reference image and the two footage steps files stay.

WORLD-29 is not ticked in REQUIREMENTS.md: 28-07 declares it too and is not done.

## Self-Check: PASSED

The created files exist, the four videos exist outside the repository, and every commit named above is an ancestor of HEAD.

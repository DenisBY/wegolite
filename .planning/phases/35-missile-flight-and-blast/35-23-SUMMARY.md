---
phase: 35-missile-flight-and-blast
plan: 23
subsystem: rendering
status: complete
tags: [missile, explosion, gpu, frame-time, shader, performance]

requires:
  - phase: 35-missile-flight-and-blast
    provides: "stageTestBursts and missileCounts (35-22), launchTestMissile (35-08), the burst layer (35-03, 35-15), the section Missiles in flight of docs/PERFORMANCE.md (35-15)"
provides:
  - "The frame time of four detonations at 150 m on a real GPU: unpaced p95 4.00 ms against a limit of 16.7 ms"
  - "The longest frame of a session's first burst: 7.70 ms against a limit of 50 ms, after a fix"
  - "A warm-up of the burst's shader in the frame after its textures arrive"
  - "round/salvo-frames.txt: every frame interval of the session, and the counts of every group"
affects: [35-16, 36]

estimate:
  tokens: 60000
  tasks: 2
actuals:
  tokens: 35215
  tasks: 2
  commits: 4
plan_head_before: 52444dfea0bb7bca9b419436d4dfa2c6d07119ef
plan_head_after: 589fd49de1950c07e9fe4a978301ca4b68c71e43

tech-stack:
  added: []
  patterns:
    - "A layer whose shader would compile at a visible moment draws one sprite of size zero as soon as its textures have arrived"

key-files:
  created:
    - .planning/phases/35-missile-flight-and-blast/round/salvo-frames.txt
  modified:
    - docs/PERFORMANCE.md
    - src/render/bodies/missile-burst.ts
    - tests/render/missile-burst.test.ts

key-decisions:
  - "The burst's shader compiles and its textures upload when the textures arrive, not at the first burst: the frame of about 0.1 s moves into the missile's flight."

requirements-completed: [CBT-22]

coverage:
  - id: D1
    description: "Four detonations about 150 m ahead keep the unpaced p95 at or below 16.7 ms on the test machine's GPU"
    requirement: CBT-22
    verification:
      - kind: other
        ref: "the gate of Task 2 over round/salvo-frames.txt and docs/PERFORMANCE.md, snapshot 6b666c55"
        status: pass
    human_judgment: false
  - id: D2
    description: "The first burst of a session makes no frame longer than 50 ms"
    requirement: CBT-22
    verification:
      - kind: other
        ref: "the gate of Task 2, reading first, snapshot 6b666c55"
        status: pass
      - kind: unit
        ref: "tests/render/missile-burst.test.ts, the shader is compiled when the textures arrive, not at the first burst"
        status: pass
    human_judgment: false

duration: 42 min
completed: 2026-12-25
---

# Phase 35 Plan 23: The cost of a salvo on the GPU Summary

**Four detonations 150 m ahead cost no frame time that the reading can show (p95 4.00 ms with and without them), and the first burst of a session no longer stalls for 0.1 s, because its shader now compiles when the textures arrive.**

## Task Commits

`$START`: `52444dfea0bb7bca9b419436d4dfa2c6d07119ef`

1. **Task 1, the criteria:** `c5fdf77e` (docs), with no measured number and no record
2. **Task 1, one proven group:** `54eff68d` (test)
3. **Task 2, the warm-up:** `6b666c55` (perf)
4. **Task 2, the readings:** `589fd49d` (docs)

## The readings

Test machine, NVIDIA GeForce RTX 4060 (ANGLE, D3D12), Chromium 159.0.8154.6 headed, 1920x1080, vsync and frame limit off, snapshot `6b666c55`, one session.

| Row | p50 (ms) | p95 (ms) | Longest (ms) | Criterion | Result |
| --- | --- | --- | --- | --- | --- |
| Four detonations, 30 s, 10 of 10 groups with four | 2.30 | 4.00 | 11.10 | p95 at most 16.7 | holds |
| The same scene without a burst, 30 s | 2.40 | 4.00 | 8.90 | - | baseline |
| First detonation of a session, alone | 2.30 | 4.10 | 7.70 | longest at most 50 | holds |
| Control, a real missile's detonation | 2.40 | 4.20 | 7.50 | - | - |
| Warm-up, the 3 s after the textures are asked for | 2.50 | 4.10 | 107.20 | - | see below |

- **Proof line of the record:** `proof group=1 t=0.00 detonations=4 breakups=0 longest=7.60`. The first one, at `c5fdf77e` before the warm-up, was `proof group=1 t=0.00 detonations=4 breakups=0 longest=89.70` and stands in `54eff68d`.
- **The salvo's row proves that it fits, not what it costs.** The bursts leave the frame interval unchanged, so something other than the GPU sets it. That the method can see overdraw at all was checked outside the record: eight detonations 45 m away raised the median from 2.4 to 6.8 ms between 0.25 and 0.5 s after their start (p95 of that reading 7.5 ms, longest frame 43.2 ms).
- **The first burst failed at first:** 108.40 ms at `c5fdf77e`. The plan's own remedy was applied and all readings were taken again.
- **The stall has moved, not gone.** One frame of about 0.1 s now falls right after the first launch, when the textures have arrived. The table in `docs/PERFORMANCE.md` has it as a row of its own.
- **"New to the driver" holds for the browser only.** Every session had a fresh browser profile. The graphics driver of the host may keep a cache of its own, which I did not clear; the stall of 0.1 s came back in each of the four sessions, so such a cache does not hide it.

**Pictures.** Four overlapping clouds that fill most of the view, over a planet that fills half of it. They are on dev-host in the phase's probe directory, `oolite-probes/phase-35/35-23-pictures/` in the home directory (`group-0ms.png` to `group-900ms.png`, `empty.png`), with the sampler `read.cjs` and the scripts that made the record and the table. The names give the wait before the picture was asked for; the picture itself is some tenths of a second later.

## How the page was served

The browser-test bundle of the named commit, built and served on the test machine in a container of its own (compose project `wegolite-35-gpu`), port 4173 bound to loopback, opened by the GPU browser on the same machine. Container, network and volume of that project are removed, as are the GPU browser with its tunnel and the scratch directories of this plan on both machines.

## Remote browser runs

| Spec | Command | Commit | Counts | Exit | Last line |
| --- | --- | --- | --- | --- | --- |
| missile-stage.spec.ts | `wegolite-remote-run.sh run --rm e2e sh -lc "npm run build:e2e && npx playwright test missile-stage.spec.ts missile.spec.ts --project=chromium"` | 589fd49d | 1 passed, 0 failed | exit 0 | `8 passed (3.8m)`, then `exit=0 elapsed=236s snapshot=589fd49d` |
| missile.spec.ts | the same run | 589fd49d | 7 passed, 0 failed | exit 0 | the same |
| anarchy.spec.ts, capsule-collapse.spec.ts | `wegolite-remote-run.sh run --rm e2e sh -lc "npm run build:e2e && npx playwright test anarchy.spec.ts capsule-collapse.spec.ts --project=chromium"` | 589fd49d | 3 passed, 0 failed (`population-anarchy.spec.ts` matches the name too) | exit 0 | `3 passed (3.8m)`, then `exit=0 elapsed=228s snapshot=589fd49d` |

`589fd49d` differs from `6b666c55` in the documentation and the record only.

## Verification

All on the test machine. The `<automated>` chains were run in parts, because Vitest, lint and typecheck go through the quick runner.

| Check | Tree | Exit | Last line or counts |
| --- | --- | --- | --- |
| Task 1's gate, the text part | `54eff68d`, again before `589fd49d` | 0 | prints nothing |
| Task 2's gate, the part over the record | tree of `589fd49d` | 0 | salvo p95 4.00, 11560 frames, 30000 ms; first 7.70, 2300 ms; 10 groups |
| `missile-burst`, `missile-burst-tone`, `explosion-layer` and `tests/guards` (`private-addresses` among them) | tree of `589fd49d` | 0 | 54 files, 976 tests passed |
| lint | tree of `589fd49d` | 0 | `All matched files use Prettier code style!` |
| typecheck | tree of `589fd49d` | 0 | silent |
| `verify` | 589fd49d | 0 | 632 test files passed, 1 skipped; 21,037 tests passed, 184 skipped; browser `34 passed (2.2m)`; `exit=0 elapsed=979s` |

The new test failed before the fix ("expected false to be true", the mesh was not drawn) and passes with it. `verify-full` was not run; it belongs to the phase gate. No golden, twin hash or frozen run moved.

## Deviations from Plan

1. **[Orchestrator's decision] The page was served from the test machine, not from dev-host.** The purpose is the same, and no address was needed.
2. **[Rule 1 - Bug, foreseen by the plan] The warm-up of the burst's shader**, in `6b666c55`. A burst that is live when the textures arrive draws no extra sprite.
3. **The hook is checked after "New game", not as the first thing on the page.** `window.__wegolite.test` does not exist on the title screen. The script still ends with an error before any reading if `missileCounts` is no function.
4. **One reading more than planned:** `warm-up`, so that the stall that moved is on record and not hidden. The gate does not read it.
5. **The reading `control` starts two frames before the frame that first counted the detonation,** because the burst starts at an unknown frame of the flight. `longest` of a group covers the burst's 2.3 s.

## Issues Encountered

None open.

## Known Stubs

None.

## Next Phase Readiness

- **Phase 36:** the player's first launch will show the frame of about 0.1 s. `docs/PERFORMANCE.md` has the number. An asynchronous compile (`renderer.compileAsync`) could remove most of it; nothing was tried.
- The textures belong to a scene, so the warm-up runs once per scene. Whether the stall returns in a second scene of the same session was not measured.

## Self-Check: PASSED

The files named here exist; `c5fdf77e`, `54eff68d`, `6b666c55` and `589fd49d` are ancestors of HEAD.

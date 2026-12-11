---
phase: 26-repopulation-and-milestone-acceptance
plan: 13
subsystem: measurement
status: complete
tags: [repopulation, soak, entity-ceiling, frame-time, owner-decision, WORLD-19]

requires:
  - phase: 26-01
    provides: the frozen soak rules (tests/measure/repop-soak-rules.ts)
  - phase: 26-08
    provides: REPOPULATION_ENTITY_LIMIT and hasRoomFor, provisional at 152
  - phase: 26-12
    provides: repopulation switched on in ordinary play
provides:
  - "tests/measure/repop-soak.measure.ts: the repopulation soak, in no gate"
  - "REPOPULATION_ENTITY_LIMIT 152, no longer provisional: the owner's decision with its data"
  - "docs/PERFORMANCE.md section on the soak and the GPU frame sample"
affects: [26-16]

actuals:
  tokens: 19500
  tasks: 3
  commits: 2
plan_head_before: cbcb922623c5189b7254878b164d860cc7bf82cf
plan_head_after: 049c41050a4c99e61df164296ec7ca9d8fa6e4ed

tech-stack:
  added: []
  patterns: []

key-files:
  created:
    - tests/measure/repop-soak.measure.ts
  modified:
    - src/sim/world/limits.ts
    - docs/PERFORMANCE.md
    - .planning/PROJECT.md
    - FIDELITY.md

key-decisions:
  - "Repopulation ceiling (D-01, Phase 26): the owner keeps 152 (2026-12-11) after the soak and the GPU sample (PROJECT.md, FIDELITY E-394)"

requirements-completed: [WORLD-19]

coverage:
  - id: D1
    description: "The soak ran both Onisqu reading runs with equal hashes, the listener run and the Dizaoner worst-load run, and printed the outcome"
    requirement: "WORLD-19"
    verification:
      - kind: integration
        ref: "wegolite-remote-run.sh on 248aa2ac: vitest --config vitest.measure.config.ts tests/measure/repop-soak.measure.ts, exit 0, 11 of 11"
        status: pass
    human_judgment: false
  - id: D2
    description: "A 30 s fight sample on the remote GPU reads a frame p95 of at most 16.7 ms"
    requirement: "WORLD-19"
    verification: []
    human_judgment: true
    rationale: "The paced p95 reads 16.8 ms, literally over the rule. It is read as the 60 Hz interval on a 0.1 ms timer; unpaced it is 3.3 ms."
  - id: D3
    description: "The ceiling is recorded with its data and the owner's decision"
    requirement: "WORLD-19"
    verification:
      - kind: unit
        ref: "tests/contract/fidelity.test.ts (with OOLITE_SRC), 24 of 24"
        status: pass
    human_judgment: false

duration: not measured as one figure (the soak alone 3787 s, then the wait for the owner)
completed: 2026-12-11
---

# Phase 26 Plan 13: The repopulation soak and the D-01 ceiling Summary

**The repopulation ceiling stays at 152 by the owner's decision: an hour of the full anarchy never reached it, and the busiest system refused 8 of 35 arriving groups.**

Outcome class: commit on the CPU soak (no stop rule fired); on the GPU sample the frame rule taken literally is a cost stop (paced p95 16.8 ms against 16.7). The owner chose keep-152.

## Task commits

| Task | Commit | What |
| --- | --- | --- |
| 1 | `248aa2ac` | the soak; the GPU sample was taken by the orchestrator and changed no file |
| 2 | this SUMMARY | the class and the owner's decision |
| 3 | `049c4105` | `limits.ts` doc, PERFORMANCE.md, three Key Decisions rows, FIDELITY E-394 |

## The decision

- **By the frozen rules:** the Onisqu readings and Dizaoner's peak and cost all classify as commit. The frame rule is discussed under "GPU frame sample".
- **Why the owner was asked anyway:** Dizaoner, which the rules judge by peak and cost only, did what D-01 asks to be told about. Debris held arrivals back for minutes in a kill-heavy session.
- **The models:** three were asked. Two said 152, one weakly 176.
- **The owner (2026-12-11, through the orchestrator):** keep 152. The constant does not change, so nothing is rerun.
- **The note against it:** in a busy system pods and plates push ships out over a long session of kills. Dizaoner had 134 ships at the start and 100 at minute 60 (134 and 147 entities in all). Part of the drop is the injector, docking and jumps. Scooping or leaving clears it. A longer stay was not measured.

## Soak readings

Remote wrapper at `248aa2ac`, exit 0, 11 of 11 cases, 3787 s. Each run is 60 simulated minutes with 30 injected kills, none missed. The full table is in `docs/PERFORMANCE.md`.

| Reading | Onisqu 1 | Onisqu 2 | Listener (not judged) | Dizaoner (peak and cost only) |
| --- | --- | --- | --- | --- |
| Final hash | `20748945` | `20748945` | `aaf62ac5` | `15c73bec` |
| Peak live (stop at 200) | 137 | 137 | 138 | 168 |
| Ships, pods, plates, wrecks at the peak | 105, 22, 10, 0 | same | 108, 19, 11, 0 | 128, 38, 2, 0 |
| Firing gates | 19 | 19 | 19 | 35 |
| Ceiling-skipped (stop above 50 %) | 0 | 0 | 0 | 8 (22.9 %) |
| Starvation window (stop above 120 s) | 0 s | 0 s | 0 s | 360.1 s (not judged) |
| First refusal to the next arrival, at most | 0 s | 0 s | 0 s | 240.1 s |
| Longest time with no arrival | 503.6 s | 503.6 s | 503.6 s | 360.1 s |
| Queue-full, queue peak | 0, 6 | 0, 6 | 0, 6 | 0, 7 |
| `stepSim` p99 (stop above 8.3 ms) | 2.553 | 2.661 | 3.308 | 3.287 |
| p99 on fire ticks, ms | 3.413 | 3.407 | 3.465 | 4.075 |
| Wrecks drawn, suppressed | 47, 1 | 47, 1 | 49, 6 | 57, 57 |
| World groups, peak of 256 | 26 | 26 | 26 | 28 |

- **Onisqu did not test the ceiling:** it stayed below 152. Its 503.6 s with no arrival had no refusal in it.
- **The starvation window** is the strictest of three readings, chosen before the run. The others give Dizaoner 240.1 s and 140.1 s, so the choice changes nothing.
- **Dizaoner's 57 suppressed wrecks** mean that no wreck ever appeared there: it starts above the 0.5 gate's 128. That predates this phase; the todo is `2026-12-11-wrecks-never-spawn-in-busy-systems.md`, recorded by the orchestrator.

## Class 1b: nine ship-to-ship rams, confirmed from the log

Each of the 9 (Onisqu 4, listener 3, Dizaoner 2; the two Onisqu readings are one run) is a ram:

1. A ship takes damage from another ship in two ways only: a laser hit or a collision scrape (`HitRecord.kind`, `src/sim/combat/ledger.ts`). The scrape between ships comes from `collideWithShip` alone (`src/sim/combat/collide.ts`).
2. Every laser shot posts `laserFired`. The monitor keeps each ship's last shot for the whole run, and for all 9 the credited killer's is null: it never fired. So the lethal hit was a scrape.
3. The victims' energy agrees: undamaged at the last one-second sample before each death.

| Run | Tick | Victim | Credited ship | Evidence beyond the above |
| --- | --- | --- | --- | --- |
| Onisqu, listener | 179,209 | adder 173 | krait | both on AVOID_COLLISION, 482 m/s relative |
| Onisqu, listener | 340,211 | krait 172 and krait 174 | krait, krait | both died on the same tick 58 m apart; each ram credited to a krait, read as each other |
| Onisqu | 414,331 | mamba 208 | boa-pirate | both on AVOID_COLLISION, 288 m/s relative |
| Dizaoner | 34,382 | sidewinder 208 | cobra3-pirate | same tick, victim and speeds as the ram judged in 23.1-18 |
| Dizaoner | 40,377 | mamba-escort 122 | mamba | same tick and victim as the ram judged in 23.1-18 |

## GPU frame sample (the orchestrator's)

RTX 4060, Chromium headed under Xvfb, 1920x1080 at pixel ratio 1, standard quality, dev server of `cbcb9226`, Onisqu at epoch 13, running clock, remote lock held. In 1800 s the live count reached 135 at most (88.8 % of 152). The sample ran from 129 to 152 live, part of it Vipers the test hook spawned.

| Reading, 30 s | Frames | p50 | p95 | p99 | max | Draw calls |
| --- | --- | --- | --- | --- | --- | --- |
| Fight, 60 Hz paced | 1806 | 16.7 | 16.8 | 16.8 | 16.8 | 27-38 |
| Fight, unpaced | 12759 | 2.3 | 3.3 | 6.9 | 20.6 | 27-38 |
| Control: title screen, paced | 1801 | 16.7 | 16.7 | 16.8 | 16.8 | - |

Taken literally, 16.8 ms is over the rule's 16.7. The evidence that it is the 60 Hz interval on Chromium's 0.1 ms timer: no frame was longer than 16.8, 1806 frames came in 30 s, the empty title screen reads 16.7 and 16.8, and unpaced it is 3.3. Phase 25 read the same figure the same way ("Police lights on the GPU"). The player's shields were hit only in the first seconds, because each move left the attackers behind.

## Verification

- `docker compose run --rm typecheck` and `docker compose run --rm lint`: exit 0.
- FIDELITY contract with `OOLITE_SRC` on pin 7437f22: 24 of 24.
- `tests/contract`, the frozen-harness and sim-purity guards, `debris-reserve` and `thresholds-traffic`: 214 passed, 1 skipped (the excerpt check that needs `OOLITE_SRC`, run above).
- `git diff --quiet a23a908f -- tests/measure/soak.measure.ts`: exit 0.
- No remote gate: the constant did not change.

## Deviations from Plan

- **Frame sample at 88.8 %, not 90 %.** The plan's fallback for a count that 1800 s do not reach.
- **Comms floor not asserted.** The listener's "at least 1 message" is a reading here (it heard 1), because comms are not what this soak measures.
- **Kill injector.** The player is named as the killer, with no bounty paid and no blast push. The rules do not say who the killer is.
- **Listener's parking manoeuvre.** It runs as monitored steps, so its fires and kills carry their ticks.

## Known Stubs

None.

## Self-Check: PASSED

The created file, both commits and the `docs/PERFORMANCE.md` section exist.

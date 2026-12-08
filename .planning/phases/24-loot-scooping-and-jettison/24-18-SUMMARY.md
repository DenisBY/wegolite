---
phase: 24-loot-scooping-and-jettison
plan: 18
subsystem: testing
tags: [e2e, cargo, scooping, jettison, saves, soak, phase-gate]

requires:
  - phase: 24-04
    provides: "the probe's ordered economy.pods"
  - phase: 24-09
    provides: "F5 in flight, and the cargo option of the docked save fixture"
  - phase: 24-11
    provides: "the jettison and rotate keys with the confirmation"
  - phase: 24-17
    provides: "spawnTestPods and cargo contacts on the scanner"
provides:
  - "tests/e2e/loot-loop.spec.ts: the jettison, scoop and dock journey, and the arrival-save journey"
  - "Key Decisions row: Pods never expire (Phase 24)"
  - "The signed-off validation map of Phase 24"
affects: [25, 26]

actuals:
  tokens: 5640
  tasks: 3
  commits: 5
plan_head_before: 03bf5f029327a182e572d6f0fb9fd4a59d1b74d8
plan_head_after: 4237d9721ce460c6c133835f4726ae2d27a2ce3e

tech-stack:
  added: []
  patterns: []

key-files:
  created:
    - tests/e2e/loot-loop.spec.ts
  modified:
    - .planning/PROJECT.md
    - .planning/phases/24-loot-scooping-and-jettison/24-VALIDATION.md

key-decisions:
  - "Pods never expire: the frozen soak rule did not fire on the finished phase (peaks 167 and 167 of 200, p99 2.169 and 2.182 ms of 8.3), so there is no lifetime or eviction and MAX_ENTITIES stays 256"

patterns-established: []

requirements-completed: [CBT-11, LAW-06, AI-12, SAVE-11]

coverage:
  - id: D1
    description: "In one flight the player jettisons a pod, scoops another, sees it on F5 and finds it in the station's manifest after docking"
    requirement: CBT-11
    verification:
      - kind: e2e
        ref: "tests/e2e/loot-loop.spec.ts#a pod is jettisoned, another is scooped, and the station's manifest shows it after docking"
        status: pass
    human_judgment: false
  - id: D2
    description: "Held pods in rotated order come back from the hyperspace arrival save after a reload, without the test hook"
    requirement: SAVE-11
    verification:
      - kind: e2e
        ref: "tests/e2e/loot-loop.spec.ts#held pods come back from the arrival save in their rotated order"
        status: pass
    human_judgment: false
  - id: D3
    description: "Pods without a lifetime do not reach the entity-cap rule with the finished phase"
    requirement: AI-12
    verification:
      - kind: other
        ref: "tests/measure/soak.measure.ts on the remote machine at 9ab468b3"
        status: pass
    human_judgment: false
  - id: D4
    description: "The finished phase passes the release gate and the 20-seed NPC acceptance"
    verification:
      - kind: other
        ref: "verify-full on the remote machine at c49cc38d"
        status: pass
      - kind: other
        ref: "npm run test:acceptance on the remote machine at e7e865c0"
        status: pass
    human_judgment: false

duration: 94min
completed: 2026-12-08
status: complete
---

# Phase 24 Plan 18: The loot loop in the browser and the phase gate Summary

**Two browser journeys play the loot loop through the jettison, the scoop, docking and a real arrival save, and the finished phase passes the soak rule, `verify-full` and the 20-seed run.**

## Performance

- **Started:** 2026-12-08T00:46:41Z
- **Completed:** 2026-12-08T02:21Z, most of it remote runs
- **Tasks:** 3 of 3
- **Files changed:** 3 (this file not)

`actuals.tokens` is the added lines (22,551 characters / 4). `actuals.commits` does not include the commit of this file.

## Gates

Each gate ran once, on its own, on the remote test machine (13th Gen Intel Core i5-13400F). The commits after `9ab468b3` change only files under `.planning/`.

| Gate | Commit | Result |
| --- | --- | --- |
| Soak, `tests/measure/soak.measure.ts` | `9ab468b3` | 3 of 3 passed, exit 0, 1963 s; **the rule did not fire** |
| 20-seed acceptance, `npm run test:acceptance` | `e7e865c0` | 21 of 21 passed, exit 0, 88 s |
| `verify-full` | `c49cc38d` | exit 0, 2265 s |

`verify-full` in detail: 463 unit files passed and 1 skipped; 14,857 unit tests passed and 87 skipped; 190 Chromium tests and 2 seam tests passed.

### Soak readings

The rule fires at 200 live entities, or at a p99 `stepSim` above 8.3 ms, in either reading run.

| Run | Peak live | p99 `stepSim` | Mean | Final hash |
| --- | --- | --- | --- | --- |
| Reading 1 | 167 | 2.169 ms | 1.468 ms | `427b7e1f` |
| Reading 2 | 167 | 2.182 ms | 1.489 ms | `427b7e1f` |
| Listener (not judged) | 164 | 2.325 ms | 1.499 ms | `4403d446` |

- The peaks and the reading hash equal those of plan 24-16 at `bae14991`.
- Phase 23.1 peaked at 149, so the phase adds 18 and leaves 33 to the rule.
- The soak does not count dumped or scooped pods. It shows the load with those behaviours in the simulation, not how often they ran.

### Cadence

These ran inside `verify-full` and passed:

- `tests/sim/world/scoop-cadence.test.ts` (3 tests), `tests/sim/npc/collect-cadence.test.ts` (5) and the 30 and 144 Hz cases of `tests/sim/combat/jettison.test.ts` (38 in the file).
- The tick-parity twins, `tests/app/session/tick-parity.test.ts` (32).

## Accomplishments

- **Jettison, scoop, dock.** With one tonne of Food and Fuel Scoops, the first Shift+D asks and the second throws the pod out. The scoop then takes another pod ("1 ton Food"), F5 lists it in flight, and after docking the station's manifest has it and the held list is empty. The scanner's cargo contacts show that the scooped pod is not the one thrown out.
- **Arrival save.** At `/`, without the test hook, three tonnes of Food and one of Computers launch as four pods. Shift+R puts the Computers in front. After the jump to Diso and a reload, `economy.pods` has the same order element by element, and F5 lists 3 t of Food and 1 t of Computers.
- **Pod lifetime.** `PROJECT.md` has the row "Pods never expire (Phase 24)" with the readings.
- **Validation map.** Every row has a green automated command, with the real paths and plan numbers. `nyquist_compliant` and `wave_0_complete` are true.

## Task Commits

1. **Task 1: the scoop, jettison and dock journey (tracer)** - `e05ce5ec` (test), corrected in `9ab468b3`
2. **Task 2: the arrival-save journey** - `9ab468b3` (test)
3. **Task 3: soak, gates and records** - `e7e865c0`, `c49cc38d`, `4237d972` (docs)

## Deviations from Plan

**1. The first journey failed on its first remote run, 3 of 3, and the spec was changed.** At `e05ce5ec` the scoop worked, but the jettisoned pod was no longer on the scanner afterwards (0 cargo contacts, 1 expected). The ship had stopped just outside the port, and a pod leaves backwards, towards the station. Wegolite destroys a pod that hits the station and docks one that enters the corridor, as the FIDELITY rows E-218 and E-221 record. I did not trace which of the two happened; that the station took the pod is inferred. The journey now jettisons 20 km from the station, and the same assertion holds. No game code changed.

**2. The tracer gate and Task 2 overlap.** I wrote Task 2 while Task 1's run was still going, and committed the fix for Task 1 together with Task 2 before the fixed journey had passed. Both then passed in the same run. A bisect will find the first journey red at `e05ce5ec`.

**3. The manual dock follows `docking-traffic.spec.ts`,** which flies the ship in from outside the mouth, and not the pose of `autosave.spec.ts` inside it. The session has traffic on. The dock-frame hooks are the same.

**4. The second journey seeds its jump target** in the docked save (`targetSystem`) and does not click it on the chart. `core-loop.spec.ts` covers the chart.

**5. `save-load` and `autosave` did not run in a separate remote run with the new spec.** All three ran in `verify-full`.

**6. The acceptance ran before `verify-full`,** because it is short.

**7. `24-VALIDATION.md`:**

- The row for the in-flight round trip named `autosave.test.ts`, which has no such case. It now names `save-v6.test.ts`, which has.
- Two rows for the new journeys were added.
- `status` stays `draft`, because `validate-phase` sets it.

**8. `PROJECT.md` was read only in part, and `STATE.md` not at all.**

## Verification

- Local, in Docker: `typecheck` and `lint` passed on the tree of `9ab468b3`, and `lint` again with the `PROJECT.md` row. `verify-full` repeats both at `c49cc38d`.
- Remote: `loot-loop.spec.ts` in Chromium with `--repeat-each=3` at `9ab468b3`: 6 passed, exit 0, 473 s. Both journeys passed once more in `verify-full`.
- After `c49cc38d` only `24-VALIDATION.md` and this file changed; no gate ran on them.
- `tests/measure/soak.measure.ts` does not differ from `2ee25430`. No golden or twin hash moved.

## Requirements

All four are listed as completed, on this evidence:

- **CBT-11:** F3 purchase, damage and repair (24-05), geometry and tractor rule (24-07), held until docking (24-04 and the first journey), pods with a commodity and amount (24-06).
- **LAW-06:** jettison (24-08, 24-10, 24-11 and the first journey), and pirates break off when the demand is met (24-13). The break-off has integration tests and no browser journey.
- **AI-12:** collect, tractored, salvage and dibs (24-14 to 24-16). These have simulation tests and no browser journey.
- **SAVE-11:** schema v6 (24-01, 24-04) and the second journey.

## Threats

- T-24-24: the soak above; the rule did not fire.
- T-24-25: the second journey reloads a real arrival save and compares the pods and their order.
- No security-relevant surface beyond the plan's threat model, and no package was installed.

## Known Stubs

None.

## Skills read

`typescript-best-practices`, `principle-type-system-discipline`, `principle-boundary-discipline`, `principle-test-behavior-not-implementation`, `render-skills-pointer` and `playwright-best-practices`.

## Self-Check: PASSED

The five commits are on the branch, `tests/e2e/loot-loop.spec.ts` exists and no file was deleted. `STATE.md` and `ROADMAP.md` are unchanged. The acceptance searches of the three tasks hold.

---
phase: quick-261212-do6
plan: 01
subsystem: testing
status: complete
tags: [e2e, playwright, production-bundle, ci, release-gate]
requires: []
provides:
  - "the production-bundle smoke (npm run test:e2e:prod, playwright.prod.config.ts, tests/e2e-prod/)"
  - "the smoke as the last stage of e2e, verify-full and verify-checks (CI checks job)"
affects: [compose.yaml, .github/workflows/verify.yml, tests/contract/container-contract.test.ts]
tech-stack:
  added: []
  patterns:
    - "a second Playwright config with its own testDir, origin and output dir under node_modules (seam precedent)"
    - "a settings seed written by the production saveSettings over an in-memory Storage"
key-files:
  created:
    - playwright.prod.config.ts
    - tests/e2e-prod/production-smoke.spec.ts
  modified:
    - package.json
    - compose.yaml
    - tests/contract/container-contract.test.ts
    - README.md
    - CHANGELOG.md
    - .github/workflows/verify.yml
decisions:
  - "Step f proves a populated system by probe.sim.entities above POPULATED_FLOOR (traffic-off Lave baseline 0 plus 10), not by a ship on the scanner (orchestrator option A, 2026-12-12)"
  - "The production bundle is built by npm run build into node_modules/.wegolite-prod, never dist/, and served on 127.0.0.1:4176"
metrics:
  duration: "49 min (2942 s, including about 10 min waiting for the remote lock)"
  completed: 2026-12-12
actuals:
  tokens: 6450
  tasks: 3
  commits: 5
plan_head_before: 9cd541b23e3e10da7bffa5a5acc27442353bc8ec
plan_head_after: ff880e0d4b8e5caa3e8996a55c38a81859c51e9a
---

# Phase quick-261212-do6 Plan 01: Browser smoke on the production bundle Summary

A Playwright smoke now runs the bundle players get: `npm run build` (vite.config.ts, traffic default true) into `node_modules/.wegolite-prod`, served on 127.0.0.1:4176 and opened at `/` with no URL flag. It proves the title, a New Game, a skipped launch into flight, traffic on, a populated Lave, both AI table chunks fetched, and a clean console and network. It runs in `e2e`, `verify-full` and `verify-checks` (so in CI's checks job), not in `verify`.

## Commits

| Hash | Subject |
|------|---------|
| 61b28af1 | test(261212-do6): smoke the production bundle with its default flags |
| 27df4f7a | build(261212-do6): run the production-bundle smoke in e2e, verify-full and verify-checks |
| 5870602b | test(261212-do6): print the scanner readout when the smoke sees no ship |
| 00514697 | test(261212-do6): prove the populated system by an entity floor, not the scanner |
| ff880e0d | docs(261212-do6): document the production-bundle smoke |

## Results

| Check | Where | Result | Duration |
|-------|-------|--------|----------|
| typecheck | local Docker | pass (after T1, after each spec edit) | 35 s |
| lint (eslint + prettier --check) | local Docker | pass after T1, T2, T3 | 2 min 50 s / 2 min 23 s / 2 min 8 s |
| container contract test | local Docker | 28 passed (after T2 and T3) | 1.6 s / 0.9 s |
| workflow diff-scope gate | local | pass: 6 changed lines, all comment or `name:` lines | - |
| smoke, run 1 (scanner check) | remote e2e, snapshot 61b28af1 | FAIL at step f (contacts `["station","navBuoy"]`) | test 1.0 min, elapsed 69 s |
| smoke, run 2 (rerun) | remote e2e, snapshot 5870602b | FAIL at step f, same readout | test 1.0 min, elapsed 67 s |
| smoke, diagnostic 300 s sample | remote e2e, throwaway branch, snapshot fe6fbe4a (not merged, branch deleted) | as expected, see Observations | elapsed 317 s |
| smoke, final (entity floor) | remote e2e, snapshot 00514697 | **pass**, `1 passed (7.2s)` | test 3.0 s, wrapper elapsed 10 s (build included) |
| verify-checks | remote, snapshot ff880e0d | **pass**, exit=0; unit 506 files / 16880 tests passed; seam spec 2 passed (45.8 s); production smoke last, 1 passed (6.1 s) | test 3.7 s, wrapper elapsed 713 s |

`verify-full` (the release gate) was left to the orchestrator's gate. The contract test pins that its chain carries the same stage.

## Check-to-discriminator mapping (why the browser-test bundle fails it)

| Step | Check | Browser-test bundle (`build:e2e`, no hook) |
|------|-------|---------------------------------------------|
| b, e | `probe.test` undefined | passes too: it guards against a hook leaking into production (T-261212-do6-01) |
| c | `launch.seen` true | passes too: it guards that the seed took, so the run stays short |
| e | `sim.traffic` true | **fails**: traffic default is false |
| e, f | `sim.entities > 0` and `> POPULATED_FLOOR` (10) | **fails**: a traffic-off world has 0 (tests/e2e/tick-hook.spec.ts:148) |
| g | `ships-npc-*.js`, `auto-ai-map-*.js`, `role-categories-*.js` fetched with 200 | **fails**: none is fetched with traffic off (start-session.ts loader branch) |
| h | no off-origin or non-GET request, no console or page error, no own warning | a cleanliness guard on both |

## Deviations from Plan

### Orchestrator amendment

**1. [Option A, orchestrator decision 2026-12-12] Step f: scanner ship replaced by a population floor**
- **Found during:** Task 1 step 5. The scanner poll failed on both allowed remote runs. The plan's stop rule applied, and I returned a decision checkpoint.
- **Change:** step f asserts `sim.entities > POPULATED_FLOOR`, where `POPULATED_FLOOR = TRAFFIC_OFF_ENTITIES (0) + 10`. Sources for the numbers: tests/e2e/tick-hook.spec.ts pins 0 for a traffic-off Lave world in flight (the probe never counts the five statics or the player); tests/e2e/traffic.spec.ts pins 28 for the populated Lave; the shipped bundle had 28 at launch in the remote runs. With the +10 margin, no traffic-off world, stray entity or single small group passes, and a population whose draws or AI shift its count still has room below 28. The spec header, the plan's must-have truth and step f text, the README and the CHANGELOG now say "a populated system".
- **Commit:** 00514697 (also 5870602b, the readout aid that made the failure diagnosable).

### Auto-fixed

**2. [Rule 3 - Blocking] The workflow comment wrap kept the phrase on one line**
- The first wrap split "production-bundle / smoke" across two lines. The plan's check (`rg -c 'production-bundle smoke' verify.yml >= 2`) then counted only 1, so I rewrapped the comment. It is still comment-only; the diff-scope gate passes.

## Observations for the orchestrator

From the 300 s diagnostic sample of the production bundle (remote, 2026-12-12; New Game at Lave, launch skipped, no player input):
- No NPC came within scanner range in 180 s of straight-line flight from Lave's station (speed 175). The station stayed on the scanner throughout; contacts were `["station","navBuoy"]` and kinds `["station","buoy"]` the whole time. Is that faithful to Oolite, where traffic usually shows near the main station soon after launch? It may deserve its own look; it is out of scope here.
- The player died at about 180 s (tick 6484; mode `dead`). The likely cause is flying into the planet along the launch axis; I did not investigate it.
- `sim.entities` went 28 at launch, then 29 from about 31 s, then 30 from about 163 s. That growth looks like the repopulator firing in the shipped bundle, but its timing depends on draws, so the smoke does not assert it.
- Steps g and h passed in the sample. The only console warnings were the engine's GL ReadPixels stall on 127.0.0.1:4176.

Other items:
- Read the first CI run's checks job duration against its 60-minute timeout (todo 2026-11-16-ci-e2e-timeout-margins). The smoke adds one production build plus about 4 to 7 s of test on the remote; CI on SwiftShader is slower.
- The parallel quick task 261212-dnv also adds a CHANGELOG entry; keep both if the merge conflicts.

## Hand-over items

**(a) Repopulation decision and probe proposal (plan decision 1).** Repopulation is not observed directly in the browser. Without the hook it is `traffic && ai`, pinned in Node (tests/app/session/test-flags.test.ts); its arming and firing in the production combination are pinned by tests/app/session/repop-session.test.ts. The smoke proves both inputs in the shipped bundle: `sim.traffic`, and the AI table chunks. **Proposal, not implemented:** add `ai` and `repop` fields to `probe.sim` (src/app/probe.ts, src/app/session/probe-publisher.ts) and re-record tests/fixtures/probe-shape.json. That would let the smoke read both settings directly. It collides with 261212-dnv, so it belongs in a follow-up task.

**(b) Proposed AGENTS.md sentences (for the owner; AGENTS.md not edited):**
- "Docker workflow": change the verify-full comment to "Run the full release gate (the same chain with the full Chromium e2e suite, the WR-04 seam spec and the production-bundle smoke; CI runs it split into parallel jobs)".
- After the rule that starts "Browser specs run against the browser-test bundle", add: "The one exception is the production-bundle smoke (`npm run test:e2e:prod`, `playwright.prod.config.ts`, `tests/e2e-prod/`): it builds `npm run build` into `node_modules/.wegolite-prod` (never `dist/`), serves it on 127.0.0.1:4176 and opens it with no URL flag. It runs in `e2e`, `verify-full` and `verify-checks` (CI's checks job), not in `verify`."
- In the reviewer brief's command list, add `docker compose run --rm e2e sh -lc "npm run test:e2e:prod"` (the production-bundle smoke; it builds its own bundle).

## Known Stubs

None.

## Threat Flags

None. No production code changed. The workflow diff is two comment lines and one step name: triggers, permissions, `uses:` pins, `persist-credentials`, `timeout-minutes` and `run:` lines are all unchanged, and no `${{ }}` expression was added.

## Self-Check: PASSED

- FOUND: playwright.prod.config.ts, tests/e2e-prod/production-smoke.spec.ts
- FOUND commits on HEAD: 61b28af1, 27df4f7a, 5870602b, 00514697, ff880e0d

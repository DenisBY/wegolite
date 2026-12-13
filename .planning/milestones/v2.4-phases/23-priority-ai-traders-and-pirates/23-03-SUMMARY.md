---
phase: 23-priority-ai-traders-and-pirates
plan: 03
subsystem: testing
tags: [oracle, ai-harness, node-vm, zod, priority-ai, fixtures]

requires:
  - phase: 14-npc-oracle-harness
    provides: the AI-11 spike harness (tools/ai-harness/load.ts, host.ts) and the oracle-independence and harness-isolation guards
  - phase: 22-population
    provides: the pinned-recorder pattern (PopulatorPinError, byte-for-byte rerun, compact sorted fixtures)
provides:
  - tools/ai-harness/ai-host.ts, the multi-ship stub engine of the priority-AI recorder
  - tools/ai-harness/ai-record.ts (recordAiScenario, writeFixture, writeAll, drawSites, the CLI, AiPinError re-export)
  - readPinnedAiScripts / AiPinError / createAiContext / runPinnedScript / deliverInContext in tools/ai-harness/load.ts
  - tests/oracles/ai/schema.ts (AI_ORACLE_PIN, AI_SCRIPT_SHA256, AI_ROLE_FILES, AiFixtureSchema, DRAW_SITE_PATTERN)
  - seven recorded fixtures under tests/oracles/ai/fixtures/{core,trader}/
affects: [23-07, 23-08, 23-10, 23-12, 23-23, 23-25, 23.1]

actuals:
  tokens: 131000   # chars/4 over the realized diff: ~32,000 code and tests, ~99,000 recorded fixture JSON
  tasks: 3
  commits: 3
plan_head_before: 1c04fdc8c116079c568b71b979e1153609f7edbe
plan_head_after: 7180bbd5

tech-stack:
  added: []
  patterns:
    - "Eval wrappers on every condition/configuration/behaviour/responseComponent prototype method, installed before the role's aiStarted, so priority lists capture the wrappers"
    - "Controller instance methods (setParameter, setPriorities, applyHandlers, communicate) wrapped after Reflect.construct through a Proxy on worldScripts['oolite-libPriorityAI']; private parameters mirrored through setParameter"
    - "Priority lists copied with path-tagged behaviours so the chosen entry is recorded as a walk path ([2, 't', 1])"
    - "Per-ship Math.random with the V8 stack frame-2 site; current-ship stack pushed on start, wake, injection and event delivery"

key-files:
  created:
    - tools/ai-harness/ai-host.ts
    - tools/ai-harness/ai-record.ts
    - tools/ai-harness/ai-record.test.ts
    - tests/oracles/ai/schema.ts
    - tests/oracles/ai/ai.self.test.ts
    - tests/oracles/ai/fixtures/trader/calm-dock.json
    - tests/oracles/ai/fixtures/core/first-wake.json
    - tests/oracles/ai/fixtures/core/reconsider-bands.json
    - tests/oracles/ai/fixtures/core/earlier-wake.json
    - tests/oracles/ai/fixtures/core/ltcache-expiry.json
    - tests/oracles/ai/fixtures/core/stale-cache-handler.json
    - tests/oracles/ai/fixtures/core/walker.json
  modified:
    - tools/ai-harness/load.ts
    - .prettierignore

key-decisions:
  - "Trace entries use `type` as the discriminant, because the plan's eval entry already has a `kind` field (the function kind)"
  - "An `event` entry is recorded only when the recipient has a handler of that name; its depth is the number of active script entries"
  - "Engine paths the stub does not model land in inventory.missing and the recorder refuses to write: commsMessage broadcast, docking queue branches, escort-group addShip, Ship.roleIsInCategory, System.infoForSystem, Timer, expandDescription, Vector3D.randomDirection; exitSystem and offerToEscort return a per-ship scripted engine answer from the facts (absent: missing)"

patterns-established:
  - "Scenario injections (setPriorities, reconsiderIn, reconsiderNow, engine events) evaluate a fixed expression; names and arguments ride in __harnessEvent"
  - "Fixture = header (pin, seven scripts with sha256 and line count) + scenario + facts + changes + injections + start ticks + per-ship draws + trace + empty inventory.missing"

requirements-completed: [AI-02]

coverage:
  - id: D1
    description: "Recorder reads the library and six role AIs only from a 7437f22 tree, checks every SHA-256 before any runInContext, refuses with AiPinError"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tools/ai-harness/ai-record.test.ts#refuses a tree whose role AI is not the pinned file"
        status: pass
    human_judgment: false
  - id: D2
    description: "Stub engine host cases without OOLITE_SRC: script-side target clear (R2-H3), lazy escort group (R4-M3), shared leader group (R5-M1)"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tools/ai-harness/ai-record.test.ts#ai-host"
        status: pass
    human_judgment: false
  - id: D3
    description: "Seven fixtures recorded from Oolite's own JS, strict schema, empty inventory.missing, rerun byte for byte from the pinned tree"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tools/ai-harness/ai-record.test.ts#reruns byte for byte (OOLITE_SRC set)"
        status: pass
      - kind: unit
        ref: "tests/oracles/ai/ai.self.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "Draw-site report and check over all fixtures; the CLI prints the reached sites"
    verification:
      - kind: unit
        ref: "tests/oracles/ai/ai.self.test.ts#draw sites are well formed and inside their pinned file"
        status: pass
    human_judgment: false

duration: 75min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 03: Priority-AI trace recorder Summary

**A pinned, digest-checked recorder that runs Oolite's priority AI library and trader AI in node:vm against a multi-ship stub engine, with seven strict fixtures (calm docking plus the six core timing and cache scenarios) that rerun byte for byte.**

## Performance

- **Duration:** about 75 min
- **Started:** 2026-12-02 (worktree base 1c04fdc8)
- **Completed:** 2026-12-02
- **Tasks:** 3 of 3
- **Files:** 14 (7 code and test files, 7 fixtures)

## Accomplishments

- `tools/ai-harness/ai-host.ts`: one library context, a role context per ship and a recording Proxy per ship and station. It covers per-ship `Math.random` with `file:line:column` sites, the `tick / 120` clock with the strict wake, and starts in ascending id. Events are delivered synchronously with their nesting depth. Eval entries record the entry state (parameters, `__cache`, `__ltcache`, `playerRole`), arguments, result, draws, parameter writes, calls and sets. The host also records walk paths, `handlers`, `comms`, `intership` and `param` entries, the script-side target clear (R2-H3), the lazy escort group (R4-M3) and the shared leader group (R5-M1). `requestHelpFromGroup` is modelled (`groupAttackTarget`), and so is the far-away pre-queue docking answer. `AI_HARNESS_SENTINEL` is on every vm global.
- `tools/ai-harness/load.ts`: `readPinnedAiScripts` checks all seven SHA-256 digests before returning any source (`AiPinError(expected, actual, file)`). The header's trust paragraph is updated. The shuttle spike is unchanged and passes.
- `tests/oracles/ai/schema.ts`: a strict zod contract (zod only) for the facts, changes, injections, per-ship draws and engine draws, and the 15 trace entry kinds. `inventory.missing` must be empty.
- Fixtures: `trader/calm-dock`, `core/first-wake`, `core/reconsider-bands`, `core/earlier-wake`, `core/ltcache-expiry`, `core/stale-cache-handler` and `core/walker`. The walker fixture ends at `[2, "t", 1]` and covers every `_reconsiderList` field.
- `ai.self.test.ts` covers parsing, the pin, empty `missing`, draw accounting, the strict wake, the reconsider-band float64 wake times, the calm-dock start order (`:1200`, then `:578`), the walker path and the draw-site check. The draw-site check is report-only; plan 23-10's manifest completes it.

## Task Commits

1. **Task 1 (tracer): calm docking recorded and replayed byte for byte** - `666efc3c` (feat)
2. **Task 2: the six core scenarios** - `db9a5575` (feat)
3. **Task 3: draw-site report and check** - `7180bbd5` (test)

## Verification

- `docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npx vitest run tools/ai-harness tests/oracles/ai tests/guards/oracle-independence.test.ts tests/guards/harness-isolation.test.ts`: 7 files, 96 passed, 0 skipped (the rerun cases ran).
- Without `OOLITE_SRC`: `tests/oracles/ai`, `tools/ai-harness/ai-record.test.ts`, `spike.test.ts` and the two guards gave 36 passed and 12 skipped (the rerun and pin cases are skipped, never passed). That run was at the Task 1 state.
- `docker compose run --rm typecheck` and `docker compose run --rm lint` (eslint and prettier): exit 0.
- Full suite on the remote (`wegolite-remote-run.sh run --rm test`, snapshot 7180bbd5): exit 0, 354 s. The printed snapshot equals this worktree's HEAD. On the remote the rerun cases are skipped, because the remote has no Oolite tree.
- The tracer gate was rerun after Task 1, before Task 2 started; it passed.
- No `src/` change, so the frozen 20-seed acceptance run (QUAL-12) is not due.

### Mutations (checked by hand, then reverted)

- **R4-M3:** a stub `escortGroup` that reads null for a lone ship fails "a lone ship's escort group holds the ship itself…".
- **R5-M1:** a host that builds the leader's `group` as a second object fails "a leader with escorts and no group id reads one object…".
- **Task 3:** a `core/first-wake.json` draw site edited to `oolite-priorityai.js:578` fails "draw sites are well formed and inside their pinned file".

## Draw sites reached (for plans 23-07 and 23-10)

- `Resources/Scripts/oolite-priorityai.js:578:41` (`setPriorities` first wake)
- `Resources/Scripts/oolite-priorityai.js:1200:46` (`playerRoleAssessment`, lone ship)
- `Resources/Scripts/oolite-priorityai.js:4233:12` (`configurationSelectRandomTradeStation`)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing critical] Schema fields needed to replay a call in isolation**
- **Found during:** Task 1
- **Issue:** The plan's fact and trace list could not replay every recorded function on its own.
- **Fix:** The schema adds these fields:
  - `eval.args`, which response handlers take.
  - `call.on` and `set.on` for group-object writers, where `ship` is the caller.
  - `intership.by`, the ship that wrote the entry.
  - An `inject` trace kind, with `injections` in the scenario (the walker's `setPriorities`, `reconsiderIn` and engine events).
  - `changes` (per-tick fact changes) and `scenario.synthetic` (the semantics of scenario-defined functions).
  - `header.scripts` with each script's line count, which Task 3 needs.
  - Station `market` (`conditionCargoIsProfitableHere` reads it) and the extra ship facts the trader path reads: `name`, `scannerRange`, `alertCondition`, `entityPersonality`, `hasHostileTarget`, `isFleeing`, `isPirate`, `defenseTargets`, `aggressor` and `engine` answers.
  - Top-level `groups` facts.
  - The trace discriminant is `type`, because the plan's eval entry already uses `kind`.
- **Files modified:** tests/oracles/ai/schema.ts
- **Commit:** 666efc3c

**2. [Scope] Engine broadcasts only partly modelled**
- **Found during:** Task 1
- **Issue:** The truth names help, distress, comms, wormhole, escort-dock and attack notifications.
- **What was built:** the synchronous delivery mechanism (with depth), `requestHelpFromGroup` (`groupAttackTarget`), the self-delivered target events and injected engine events.
- **Not modelled yet:** the `commsMessage` broadcast, distress (its `engineDraw` seam exists), `notifyGroupOfWormhole`, `dockEscorts` and attack notifications. The stub reports each of these in `inventory.missing`, so a scenario that reaches one is refused rather than recorded wrongly.
- **Engine answers:** `exitSystem` and `offerToEscort` return a per-ship scripted engine answer from the facts instead of a computed one. `ai-host.ts` is in plan 23-07's file list, and 23-07's scenarios reach these paths.
- **Commit:** 666efc3c

**3. [Process] Plan commit ledger not written**
- The worktree sandbox refuses writes into the git directory, so `gsd-plan-head-before-23-03` was not created. `commits: 3` was measured with `git rev-list --count 1c04fdc8..HEAD`.

### Interpretation notes

- **`core/reconsider-bands`:** each band's `reconsiderNow` is the trader's own `behaviourReconsider` call (`:3465-3471`) on its first wake. The wake time was cleared just before, so the band delay is always written. This is real Oolite flow, not an injection.
- **`core/stale-cache-handler`:** the `helpRequestReceived` is an engine-injected event (`from: "engine"`, ally = bystander #3). A requester's `requestHelpFromGroup` does not deliver it, so the scenario stays a single-ship cache test.
- **`trader/calm-dock` docking answer:** the trader sits 25,400 m from the station centre and 25,900 m from the dock, so the far-away pre-queue `APPROACH` answer (`DockEntity.m:268-272`) is Oolite's real branch for this geometry. The stub refuses every other branch.

**Total deviations:** 1 auto-fixed (Rule 2), 1 scope note, 1 process note. **Impact:** the schema is a superset of the plan's list. Plans 23-07 and 23-10 extend the stub where `missing` points.

## Known Stubs

None that feed the game. The unmodelled engine paths are listed in deviation 2. They are refusals (`inventory.missing`), not silent defaults.

## Threat Flags

None. The recorder only reads the seven pinned files, after their digests are checked.

## Open questions

- Fixture size: `core/reconsider-bands.json` is 259 KB (16 ships, full entry snapshots per eval). Plan 23-08 should decide whether it needs a codec like the population oracle's.

## Skills read

- .claude/skills/typescript-best-practices/SKILL.md
- .claude/skills/principle-type-system-discipline/SKILL.md
- .claude/skills/principle-boundary-discipline/SKILL.md
- .claude/skills/principle-test-behavior-not-implementation/SKILL.md
- .claude/skills/render-skills-pointer/SKILL.md
- vitest (on demand, Tasks 1 and 3)

## Self-Check: PASSED

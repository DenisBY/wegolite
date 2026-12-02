---
phase: 23-priority-ai-traders-and-pirates
plan: 14
subsystem: sim/ai (priority AI route, station, witchspace and cargo conditions) and sim/world (the D-15 hold view)
tags: [priority-ai, oolite-port, replay, fast-check, d-15, d-08, rng-fork, tripwire]
requires:
  - phase: 23-04
    provides: AiSystemFacts (goods, first-generation market, neighbourhood, ship kinds)
  - phase: 23-07
    provides: the trader fixtures (plain-boundary-low/high, courier-transit, empty-hold, not-profitable-jump)
  - phase: 23-08
    provides: the replay harness (replayEval, fakeView, restoreEntryState)
  - phase: 23-12
    provides: flags.ts tree constants, eval-replay.ts, friendlyStation/hostileStation, distance
  - phase: 23-34
    provides: the WorldView member record and the hand-built fakes
provides:
  - "src/sim/rng.ts: the stateless RngPurpose \"hold\" (code 11), never stored, not in ENTITY_RNG_PURPOSES"
  - "WorldView.holdComposition(id): the D-15 hold, one drawPodContents call of count cargo on the first-generation market from the hold fork, summed per commodity in goods order"
  - "WorldView.marketCommodity(commodity): price_economic, peak_export, peak_import from the system facts' goods"
  - "WorldView.hyperspaceMotor(id) and AiShipKind.hyperspaceMotor (aiShipKindsFrom reads the compiled hyperspaceMotor)"
  - "src/sim/ai/priority/conditions-route.ts: ROUTE_CONDITIONS (15 conditions by Oolite name), RouteCondition"
  - "tests/guards/npc-cargo-after-spawn-tripwire.test.ts: the D-15 tripwire"
  - "FIDELITY row \"Trader hold for the AI's profit test\" (E-263) and the PROJECT.md Key Decisions row for D-15"
affects: [23-16, 23-19, 23-22, 23-23, 23-24, 23-25, 24]
actuals:
  tokens: 28746 # chars/4 over the realized diff (114985 chars)
  tasks: 3
  commits: 4
plan_head_before: a832637202fbdb090fd47959e556c28499f3be39
plan_head_after: bdb1755551553234c058381626c14fbb13fd3618
tech-stack:
  added: []
  patterns:
    - "A per-read stateless fork in the view (\"hold\"): the view derives AI-visible state the world does not store, without touching any stored stream"
    - "Constant-false conditions are typed constants (`RouteCondition`) so the registry keeps one call signature"
key-files:
  created:
    - src/sim/ai/priority/conditions-route.ts
    - tests/sim/ai/priority/conditions-route.replay.test.ts
    - tests/sim/world/hold.test.ts
    - tests/guards/npc-cargo-after-spawn-tripwire.test.ts
  modified:
    - src/sim/rng.ts
    - src/sim/world/view.ts
    - src/sim/world/view-impl.ts
    - src/sim/npc/stats.ts
    - tests/sim/ai/priority/replay.ts
    - tests/sim/ai/priority/eval-replay.ts
    - tests/sim/ai/priority/helpers.property.test.ts
    - tests/sim/world/view.test.ts
    - tests/sim/rng.test.ts
    - tests/helpers/ai-facts.ts
    - tests/content/ships-npc.test.ts
    - tests/sim/ai/test-pilot.test.ts
    - tests/sim/ai/flight-script.test.ts
    - tests/sim/npc/oracle-runner.ts
    - FIDELITY.md
    - .planning/PROJECT.md
key-decisions:
  - "The hold draw uses resolvePodCargoKind, the kind the pod release resolves, so the AI's hold and the release follow one rule and differ only by fork (D-15)"
  - "The profit sum reads the market through a second view member, marketCommodity, rather than widening holdComposition's entries, so holdComposition keeps the plan's { commodity, quantity } shape"
  - "WorldView.hyperspaceMotor reads the kind's compiled hyperspace_motor through AiShipKind (false without facts), because CanWitchspaceOut/OnRoute test ship.hasHyperspaceMotor and no view member answered it"
  - "FriendlyStationExists iterates the main station only: a v2.4 system has one station (engine.ts nearestStation)"
  - "The ws slot holds the witchspace destination at index 1 (-1 none) and a held wormhole as a non-zero reference at index 2; plan 23-19 decides the wormhole's encoding"
patterns-established:
  - "Replay options gain wrapView, so a replay can count or forbid a view read (the courier's hold is never read)"
requirements-completed: [AI-02, AI-03]
coverage:
  - id: D1
    description: "conditionCargoIsProfitableHere reproduces the plain trader's >= 0 boundary pair (low false, high true), the courier's short-circuit before any hold read, the empty hold cached false without sampling, and every recorded eval of the four families"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/conditions-route.replay.test.ts#conditionCargoIsProfitableHere (D-15, :2500-2559)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The hold is drawn by D-15's rule from the stateless hold fork; the ai and combat streams are unchanged by any number of reads, two reads agree, and a kill's released pods are unchanged by earlier reads"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/world/hold.test.ts"
        status: pass
      - kind: unit
        ref: "tests/sim/world/debris-pod.test.ts; tests/sim/world/debris.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "The route, station and witchspace conditions reproduce every recorded eval of the core, trader, escort and group fixtures; the unreached ones are pinned as unreached and have cases from Oolite's lines; the four never-satisfied conditions answer false"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/conditions-route.replay.test.ts#every route condition over the trader, escort, group and core fixtures"
        status: pass
    human_judgment: false
  - id: D4
    description: "Every route condition is total over generated worlds and params (200 cases each)"
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/helpers.property.test.ts"
        status: pass
    human_judgment: false
  - id: D5
    description: "The cargo-after-spawn tripwire and the FIDELITY row (verbatim excerpt checked against the pinned tree)"
    verification:
      - kind: unit
        ref: "tests/guards/npc-cargo-after-spawn-tripwire.test.ts"
        status: pass
      - kind: unit
        ref: "OOLITE_SRC=<git archive 7437f22 src Resources> tests/contract/fidelity.test.ts (24 of 24, verbatim included)"
        status: pass
    human_judgment: false
  - id: D6
    description: "Lint, typecheck, the full suite and the frozen 20-seed acceptance on the remote"
    verification:
      - kind: other
        ref: "docker compose run --rm lint; docker compose run --rm typecheck"
        status: pass
      - kind: other
        ref: "~/.claude/scripts/wegolite-remote-run.sh run --rm test (snapshot bdb17555)"
        status: pass
      - kind: other
        ref: "~/.claude/scripts/wegolite-remote-run.sh run --rm test npm run test:acceptance (snapshot bdb17555, 21/21)"
        status: pass
    human_judgment: false
duration: 29 min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 14: Route, station, witchspace and cargo conditions Summary

**A trader decides whether its cargo is profitable here as Oolite does, from a hold the view draws without stored state (D-15): one `drawPodContents` call of count `cargo` on the first-generation market from a new stateless "hold" fork, summed per commodity in the goods' order. The fifteen route, station and witchspace conditions the trader and escort reach are ported in `ROUTE_CONDITIONS` and reproduce every recorded eval of the core, trader, escort and group fixtures; a tripwire and a FIDELITY row hold the hold-versus-release divergence until Phase 24.**

## Performance

- **Duration:** 29 min
- **Started:** 2026-12-02T08:27:14Z
- **Completed:** 2026-12-02T08:56:22Z
- **Tasks:** 3 of 3
- **Files:** 20 (4 created, 16 modified)

## Accomplishments

- **The "hold" fork and `WorldView.holdComposition`** (D-15): code 11 in `RNG_PURPOSE_CODES`, stateless, outside `ENTITY_RNG_PURPOSES`. A live dynamic entity with `cargo > 0` and system facts gets one `drawPodContents(resolvePodCargoKind(entity), fork(worldSeed, id, "hold"), goods, market, cargo)` draw, summed per commodity and listed in the goods' order as `cargoListForScripting` lists the market's goods (`ShipEntity.m:7235-7267`). `cargo == 0`, a missing id or no facts read an empty hold without forking. `marketCommodity` gives the sum its `price_economic` and peaks.
- **`conditionCargoIsProfitableHere`** in the C's order (`:2500-2559`): the route checks (destination here true, home here false, `noDockingUntilDestination` in transit false) before any hold read, no main station false, then the long-term cache: `cargoSpaceUsed == 0` caches false before sampling, else the sum from the last commodity to the first, cached as `profit >= 0`.
- **The other conditions**: `CanWitchspaceOut`, `CanWitchspaceOnRoute`, `FriendlyStationExists` (cached in `__cache`), `FriendlyStationNearby`, `HostileStationNearby`, `HasSelectedStation` (forgets an invalid or non-station selection), `SelectedStationNearby`, `SelectedStationNearMainPlanet`, `MainPlanetNearby`, `WitchspaceEntryRequested`; `InInterstellarSpace`, `SunskimPossible`, `ReadyToSunskim` and `WormholeNearby` answer false, each with a comment naming what Wegolite lacks and plan 23-25's cut row.
- **`WorldView.hyperspaceMotor`** from the kind's compiled `hyperspace_motor` (`AiShipKind.hyperspaceMotor`, built by `aiShipKindsFrom`); content test: the gecko, sidewinder and viper have none, the anaconda and cobra3-trader have one (`shipdata.plist:2287`, `:3569`, `:3846`).
- **The tripwire** fails on any assignment to a `cargo` property under `src/` outside the sanitiser's two repairs, naming the FIDELITY row and Phase 24, with synthetic failing inputs (the plan's `entity.cargo -= 1` in a new src file among them) and a vacuity floor (the two allowed lines and the spawn and snapshot object-literal writers must be seen).
- **FIDELITY row "Trader hold for the AI's profit test"** (E-263, `oolite-priorityai.js:2538-2555`, verbatim check passed against `git archive 7437f22`) and the PROJECT.md Key Decisions row "Trader hold drawn without stored state until Phase 24 (Phase 23, D-15)".

## Task Commits

1. **Task 1: the courier's profit decision end to end (tracer)**: `68574a79` (feat). Tracer gate: end-of-phase mode with an automated-only `<verify>`; the verify was re-run before Task 2 and passed.
2. **Task 2: the other route, station and witchspace conditions** (TDD): RED `28dfd64a` (test), GREEN `168ae8ac` (feat).
3. **Task 3: the D-15 tripwire and FIDELITY row**: `bdb17555` (test).

## TDD

`workflow.tdd_mode` is false, so the classifier gate was not run; RED precedes GREEN for the TDD task.

- **Task 2 RED (`28dfd64a`)**: 32 of 485 failed (`tests/sim/ai/priority`, `tests/sim/world/view.test.ts`, `tests/content/ships-npc.test.ts`): 18 `TypeError: ROUTE_CONDITIONS[name] is not a function` (and the sweeps over them), `view.hyperspaceMotor is not a function`, the content test's `expected undefined to be false`, the registry's key list and the exhaustive member record. Semantic assessment: every target ran and failed on the missing conditions or the missing member, none on a fixture, load or syntax fault. The sweeps of the unreached conditions passed at RED (they assert zero recorded evals, which holds without the port), and the totality property of the one Task 1 condition passed.
- **GREEN (`168ae8ac`)**: 499 of 499 on the same files.

## Mutations (made by hand, run, reverted; the files compared equal to their backups)

| Mutation | Failing tests |
|----------|---------------|
| The hold read before the route checks (Task 1 acceptance) | the courier-transit short-circuit (`expected 2 to be +0` hold reads), the empty-hold case, the plain-trader read count |
| The multiplier's sign dropped (always +1) | `trader/plain-boundary-low` replay, the boundary pair, the family sweep |
| `WitchspaceEntryRequested` threshold raised past the restored wormhole | the `conditionWitchspaceEntryRequested` sweep |
| `CanWitchspaceOnRoute`'s `<=` made `<` | the exactly-3.6-LY case |

## Decisions Made

See `key-decisions`. None needs a new locked decision; the view members beyond `holdComposition` are recorded as deviations.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] No view member answered `ship.hasHyperspaceMotor`**
- **Found during:** Task 2 (`CanWitchspaceOut`, `CanWitchspaceOnRoute`, `:1785`, `:1800`)
- **Issue:** the compiled NPC record carries `hyperspaceMotor`, but neither `AiShipKind` nor `WorldView` exposed it to the AI zone.
- **Fix:** `AiShipKind.hyperspaceMotor` (and `AiShipKindRecord.hyperspaceMotor`, read by `aiShipKindsFrom`), `WorldView.hyperspaceMotor(id)` (false without facts or for any non-dynamic id), the fake views, `rowSystemFacts`, two record literals in `tests/content/ships-npc.test.ts`, and a content test against `shipdata.plist`.
- **Files:** `src/sim/npc/stats.ts`, `src/sim/world/view.ts`, `src/sim/world/view-impl.ts`, tests
- **Commit:** `28dfd64a`, `168ae8ac`

**2. [Rule 3 - Blocking] The profit sum needs the market's economy facts**
- **Found during:** Task 1
- **Issue:** `conditionCargoIsProfitableHere` reads `market[commodity].price_economic`, `peak_export` and `peak_import`; the AI zone cannot read `AiSystemFacts`.
- **Fix:** `WorldView.marketCommodity(commodity)` from the facts' goods (fakeView: the main station's recorded market).
- **Commit:** `68574a79`

**3. [Rule 3 - Blocking] Pinned purpose codes and fakes**
- `tests/sim/rng.test.ts` pins the purpose codes exactly; it now pins `hold: 11` with a literal fork vector test. `tests/sim/ai/priority/helpers.property.test.ts` holds a fourth hand-built view (besides the three the plan named), which typecheck found; it gained the new members (with generated holds, routes and motors for the totality property).
- **Commits:** `68574a79`, `28dfd64a`

**4. [Rule 3 - Blocking] The replay harness did not restore the witchspace plan**
- **Found during:** Task 2
- **Issue:** `oolite_witchspaceDestination` and `oolite_witchspaceWormhole` were in `UNREAD_PARAMETERS`; `CanWitchspaceOnRoute` and `WitchspaceEntryRequested` read them.
- **Fix:** `restoreEntryState` packs them into `ws` (`[entry, destination, wormhole]`, -1/-1/0 unset; a `{ ref: "wormhole:N" }` as N); `oolite_witchspaceEntry` stays unread (plan 23-16). `oolitePark` decodes `oolite_selectedStation`, `__cache.oolite_friendlyStationExists` and `__ltcache.oolite_conditionCargoIsProfitableHere`; `ReplayOptions.wrapView` lets a replay count or forbid a view read. The 23-12 replays pass unchanged.
- **Files:** `tests/sim/ai/priority/replay.ts`, `tests/sim/ai/priority/eval-replay.ts`
- **Commits:** `68574a79`, `28dfd64a`

### Interpretation notes (for plan 23-25's manifest)

- `CanWitchspaceOut`, `MainPlanetNearby` and `SelectedStationNearMainPlanet` have no recorded eval in the four families; each is pinned as unreached by the sweep and has cases read off Oolite's lines (fuel 3 against a 3.6 LY nearest system, no motor; four planet radii strict; no selection, no planet).
- `InInterstellarSpace` is recorded only by pirate fixtures (all false); Wegolite has no interstellar space.
- `FriendlyStationExists` reads the main station as `system.stations` (one station per v2.4 system).
- Without system facts the hold reads empty and the market lists nothing, so `CargoIsProfitableHere` answers true for a laden ship (Oolite's answer for an empty sum); the AI never runs without the facts (plan 23-24). A commodity the market does not list adds nothing, where Oolite would throw; the hold is drawn from the same goods, so it cannot occur.
- `SelectedStationNearby` of a station that is no longer a body reads distance 0 (true), as the ported `distance` answers 0 for no entity; Oolite would read the stale entity's position.

**Total deviations:** 4 auto-fixed (all blocking). **Impact:** three new view members beyond the plan's one (`marketCommodity`, `hyperspaceMotor`), one new `AiShipKind` field; no new hashed field (D-08), no world-hash change.

## Verification

- Local (Docker): `tests/sim/ai`, `tests/sim/npc`, `tests/guards/ai-zone.test.ts`, `tests/sim/world/{hold,view,debris,debris-pod}.test.ts`, `tests/sim/rng.test.ts`, `tests/content/ships-npc.test.ts`, the tripwire and `tests/contract/fidelity.test.ts` pass; the fidelity contract also passed 24 of 24 with `OOLITE_SRC` on `git archive 7437f22 src Resources` (verbatim excerpts included); `lint` clean; `typecheck` clean.
- Remote full suite: snapshot `bdb17555` (equal to HEAD), `Test Files 394 passed | 1 skipped (395)`, `Tests 13009 passed | 83 skipped (13092)`, `exit=0 elapsed=368s`.
- QUAL-12 (`src/sim/world/**` and `src/sim/npc/**` changed): the frozen 20-seed acceptance on the remote, snapshot `bdb17555`, **21 of 21** passed, `exit=0 elapsed=93s`.
- No twin hash or golden was re-pinned.

## Issues Encountered

None.

## Next Phase Readiness

- Plan 23-16 writes `ws` (the destination at index 1) through `setWitchspaceRouteTo`; plan 23-19 decides the wormhole reference at index 2 and can read `WorldView.hyperspaceMotor` for `exitSystem`'s motor check.
- Plan 23-24 must fill `AiSystemFacts.goods` and `market` and build `shipKinds` with `aiShipKindsFrom` over the compiled records (which now also carry the motor).
- Phase 24: when anything first changes an NPC's `cargo` after spawn, the tripwire fails; make the hold a stored, shared state and retire the FIDELITY divergence.

---
*Phase: 23-priority-ai-traders-and-pirates*
*Completed: 2026-12-02*

Skills read: typescript-best-practices, principle-type-system-discipline, principle-boundary-discipline, principle-test-behavior-not-implementation, render-skills-pointer (`.claude/skills/*/SKILL.md`); vitest loaded through the Skill tool.

## Self-Check: PASSED

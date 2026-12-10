# Phase 26: Repopulation and Milestone Acceptance - Research

**Researched:** 2026-12-10
**Domain:** Porting Oolite's repopulator (`systemWillRepopulate`) into a deterministic fixed-step simulation, plus the v2.4 milestone acceptance (traffic scenario, Oolite comparison, release gate)
**Confidence:** HIGH for the port and the in-repo patterns (read from source this session); MEDIUM for the headless-Oolite comparison design (the probe and the container behaviour under a run were not exercised this session)

## Summary

The repopulator is short, self-contained JavaScript: 30 Bernoulli gates per 20 s tick (15 incoming, 14 outgoing, one shuttle gate), each `Math.random() < $repopulatorFrequency*.<key>`. Some gates add a per-role cap check, and each passing gate calls an `_add*` builder at one of four places: a wormhole point 2 to 5 km from the witchpoint, the main station (a launch queue), the main planet (`_repositionForLaunch`) or the TRIANGLE. Wegolite already holds most of what the port needs. The per-system rates are almost all in `entryRates` (`src/sim/world/population/plan.ts`). Every kept builder takes a `PopulationDraws`, so a repopulation draw source can drive them unchanged. The clock (`PopulatorClock { nextTick, rolls }`) is already hashed, snapshotted and sanitised. The station launch path (`launchFromStation`, `World.station.pending`, `releasePending`) exists. What is missing:

- the repopulator rate table, which differs from `entryRates` in three places (see the pitfalls);
- the gate table and the per-tick evaluator;
- the station-branch builders, the planet launch, and the returning and outbound pirate legs;
- a widened launch queue for traffic;
- the global ceiling of D-01;
- the patrol replacement.

The acceptance half reuses three established patterns:

- the frozen harness's "thresholds first, own config, run by hand on the remote" discipline (`tests/acceptance/*.variant.ts` and `thresholds-collisions.ts`);
- the measured soak with a frozen header (`tests/measure/soak.measure.ts`), which already holds the "no `aiFaulted`, every live AI has a pending wake" checks that answer AI-13 and IN-05;
- the 30/60/144 Hz fixed-step cadence runner (`tests/sim/ai/scenarios/fight-twin.scenario.test.ts`, `tests/sim/world/population/cadence.test.ts`).

The repopulator fixtures come from extending the Phase 22 recorder (`tools/ai-harness/populator-record.ts` and `populator-host.ts`), which already runs the pinned `oolite-populator.js` under `node:vm` with tagged draws.

**Primary recommendation:**

1. The first plan commits every threshold: the traffic scenario's, the Oolite comparison's and the repopulation soak's frozen header with the ceiling rule.
2. Then record the repopulator fixtures.
3. Then port, in this order: the rates (pure), the clock and the incoming witchpoint arrivals, the outgoing station launches, the planet launches, then the patrol replacement.
4. Then wire the app, with repopulation opt-in under `?test=1` as `ai=1` is.
5. Then measure the ceiling, and only after that run the acceptance scenario, the Oolite comparison and the close-out.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

"D-NN" is a decision of this phase. "D1" to "D13" are the owner's milestone decisions of 2026-11-25 (ROADMAP.md,
REQUIREMENTS.md "Scope decisions").

#### Inherited (binding, not re-decided)
- **Fidelity rule.** Oolite's behaviour, data and text are the default, and every divergence needs a FIDELITY row.
- **The ROADMAP scope note.** A Continue regenerates the system at the leg anchor, so killed pirates return. It re-arms
  the repopulation clock from the world seed. Standing, kills and held pods persist. The real-Oolite comparison gives
  rates, not an oracle, so the player-attack acceptance is an in-Wegolite test.
- **No world while docked** (PROJECT.md, the row on world lifecycle and epoch bump points). The repopulator runs only
  in flight, as part of the world's step.
- **Pods and plates never expire** (D16-06), and traffic is never shrunk (Phase 24 CONTEXT). `MAX_ENTITIES` is 256
  (PROJECT.md, the row "Entity cap after the AI fight soak").
- **Hashed state.** New hashed world state is a widen-only, pristine-omit amendment inside snapshot v5 (Phase 23 D-08).
  The populator clock (`PopulatorClock`, `src/sim/world/world.ts`) is already hashed and snapshotted.
- **The frozen 20-seed acceptance run.** It stays a manual rerun on the remote machine after every plan that touches
  `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json` (Phase 23.1 D-27). Its thresholds and detectors stay
  frozen: a change needs the owner's `Detector-change-approved-by-owner` trailer.
- **The collisions-on variant** was settled in Phase 23.1 (D-26, plan 23.1-01; the todo is completed). It is rerun by
  hand after changes to the combat and collision code. The roadmap's open question, "does the traffic run close the
  collisions-on todo", is therefore already answered.
- **Station launches** go through `launchFromStation` (`src/sim/world/departure.ts`), Phase 23 D-04.
- **The main station** stays a static with one hashed record (D2 as amended by Phase 25 D-01).

#### Behaviour when the system is full
- **D-01: When the system nears its entity limit, new arrivals wait for room. Nothing already in the world is
  removed** (owner, 2026-12-10).
  - Oolite's per-role caps come first, ported as written: light pirate packs < 6, medium < 4, heavy < 2, independent
    pirates < 40, medium hunters < 5, heavy hunters < 3.
  - Wegolite's global ceiling then decides whether a rolled arrival is created. A skipped arrival is simply not
    created; it is not queued for later. The ceiling number comes from a measured soak of a full anarchy with repeated
    kills (criterion 1) and is recorded with its data.
  - No ship, pod, plate or wreck disappears to make room, and `MAX_ENTITIES` stays 256.
  - **Return to the owner** if the soak shows long-lived debris starving the traffic, for example repopulation
    blocked for minutes in a kill-heavy session. Bring the measured numbers; do not change the rule silently.
  - The skipped arrivals need a FIDELITY row: Oolite has no global ceiling (its universe holds up to 2048 entities).
  - **Reversibility:** reversible. The ceiling is one constant and one check at the spawn site.

#### Differences found by the comparison with headless Oolite
- **D-02: Clear port bugs are fixed in this phase. Every other difference is recorded and becomes a todo** (owner,
  2026-12-10).
  - The comparison's thresholds are committed before the first run (ROADMAP "First plan").
  - A difference beyond the thresholds that traces to a clear error in the port is fixed here, with a test. Examples:
    a wrong rate, a missing role, a misread cap.
  - Any other difference goes into the comparison report and a pending todo, and the phase is not widened for it.
    Examples: sampling noise, a cut ship class, a Wegolite stand-in.
  - The thresholds are not loosened after a run to make it pass.

#### Folded Todos
- **`2026-12-08-station-patrol-replacement.md`** (must include: `resolves_phase: 26`, and its tripwire
  `tests/guards/station-patrol-tripwire.test.ts` fires on the first populator writer).
  - Port the calm main station's patrol launch: role `police-station-patrol`, reconsidered every 60 s while the
    station's group has no patrol. It runs under the same ceiling as D-01 and shares the station's launch counter.
  - Close the FIDELITY row Phase 25 wrote for the cut (D-02 of Phase 25), and confirm E-328 (`patrolReportIn`).
- **`2026-11-14-measure-oolite-reference-in-docker.md`** (must include: criterion 4 runs on this container).
  - Only the comparison work is in scope. The explosion-look captures in the same todo stay pending (see Deferred).
- **`2026-11-16-ci-e2e-timeout-margins.md`** (must include: the new opt-in browser journey and any new spec follow
  the 60 % rule; the ROADMAP names it).
- **`2026-11-16-phase-14-review-followups.md`** (must include, in part).
  - IN-05, the frozen detectors' blind spot for a permanently idle flyer, is answered by the new traffic scenario's
    "no faulted AI and no silent idle fallback" assertion (AI-13, criterion 3). That assertion lives in the scenario's
    own file and does not touch the frozen detectors, so no owner trailer is needed. The planner records IN-05 as
    closed by that assertion, or says why it is not.
  - IN-02 (the `dt` docblock or assert in `stepWorld`) is cheap and may go in the same plan.
  - The boundary-test item needs the trailer and stays pending.
- **`2026-12-08-security-audit-test-gaps.md`** (worth including; the owner approved it on 2026-12-10). Open items
  3, 5, 7 and 8:
  - 3: reproduce, then refuse a tainted session in `writeManualSave`;
  - 5: pin the frozen harness files (`FROZEN_HARNESS_FILES`) with a guard;
  - 7: one named command for the Oolite-source checks, run at the phase and milestone close;
  - 8: `store.kill(` in the departure-path guard.
  - Item 5 protects the acceptance runs this phase relies on. Item 7 belongs to the release gate.
- **`2026-12-07-safe-course-non-finite-on-denormal-destination.md`** (worth including; owner approved on 2026-12-10).
  `view.safeCourse` returns a non-finite coordinate for a denormal destination. The unseeded property can fail a full
  remote run, and with it the release gate.

### Claude's Discretion
The rest follows Oolite. Technical questions go to research, then to the standing model consensus where disputed;
the owner gets only plain-language behaviour or fidelity questions. Research settles:
- The repopulator's rates. These are the `$repopulatorFrequencyIncoming` and `$repopulatorFrequencyOutgoing` values,
  computed in the populator's planning half (`src/sim/world/population/plan.ts` notes them as Phase 26).
  - The rates must be checked against recorded fixtures of Oolite's repopulator.
  - The cut classes are excluded: thargoids, the Aegis raiders if the planner finds them unported, and the medium and
    heavy hunter packs. Light hunters are counted by their group leader's role.
- **Pirates launched from the planet.** With only the main station, a GalCop station, `_pirateLaunch`
  (`oolite-populator.js:2683-2698`) always returns the main planet. `_repositionForLaunch` (`:2416-2452`) places the
  ships 250 m above the surface on the "sneak" side away from the sun and the station, facing outward at max speed.
  Port it as written.
- **The traffic acceptance scenario's thresholds** and the Oolite comparison's sample size (about 20 samples per
  system) and thresholds. Both are committed before any run (ROADMAP "First plan"; PITFALLS "How comparing against
  headless Oolite can mislead": hash the reference JavaScript first, several runs per scenario, game-clock logs).
- **The opt-in browser journey** that plays the whole acceptance story, and how it opts in (traffic and AI flags, as
  the existing traffic specs do).
- **Per-tick cost with up to about 110 ships** (pitfall M5), measured on the remote GPU before the ceiling is
  committed.
- **The milestone close-out:**
  - the FIDELITY rows and excerpts;
  - the Key Decisions rows and amendments listed under "Recorded decisions this milestone changes";
  - CHANGELOG `Unreleased`;
  - the NOTICE and ASSETS provenance check;
  - the milestone audit.

### Deferred Ideas (OUT OF SCOPE)

#### Reviewed todos, not folded (bucket: can wait)
- `2026-11-14` explosion-look captures and `2026-12-02-burnt-out-wreck-visible-explosion.md`. These are rendering
  work, not needed for the phase goal. The owner chose to leave them (2026-12-10), and they stay pending.
- `2026-12-10-flown-docking-computer.md`: a new capability; its own phase or milestone item.
- `2026-12-09-station-salvager-with-scavengers.md`, `2026-12-05-station-queue-congestion-deaths.md`: v2.5 (WORLD-13,
  scavengers).
- `2026-11-25-missiles-and-ecm.md`, `2026-12-04-asteroids-mining-and-rock-hermits.md`: later milestones.
- `2026-12-04-system-threat-level-on-data-screen.md`: reads the population rates this phase ports. It is a separate
  presentation decision for the owner.
- `2026-12-06-npc-player-alert-read-point.md`, `2026-11-20-torus-nearest-surface-live-buoys.md`: they touch
  `src/sim/world/` but need their own Oolite measurement or decision. If a Phase 26 plan changes the same lines, the
  planner flags it.
- All other pending todos (rendering, HUD texts, UI, tooling, outfitting, Node 26, OSV-Scanner, and the
  `2026-12-09-light-mask-oolite-particle-blur.md` look question) are unrelated to this phase.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description (REQUIREMENTS.md:19, :47, :68, :69) | Research Support |
|----|-------------|------------------|
| WORLD-19 | The system is repopulated every 20 s by Oolite's rates (witchpoint arrivals, station launches), deterministically and bounded by a populator ceiling and entity-cap rule set from measured data. | §1 the port (flow, caps, rates, timer, streams, clock), §2 the fixtures, §3 the planet launch, §4 the patrol, §5 the ceiling and the soak |
| AI-13 | Every behaviour a ported tree can request exists natively or is a recorded cut, checked by a reachability test; no ported ship falls back to idle silently, and the acceptance runs assert no faulted AI. | §6: the `aiFaulted` sites `think`/`event`/`idleFallback`, the pending-wake check, the reachability guard's `launchPatrol` flip from cut to port, a tree-coverage floor |
| QUAL-12 | Determinism holds with full traffic: equal world hash at 30, 60 and 144 Hz in a populated combat scenario; the frozen 20-seed run stays 21 of 21 after every plan touching `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json`; a new traffic acceptance scenario in its own file runs 20 seeds against thresholds committed first. | §6: the cadence test pattern, the new `*.traffic.ts` config and thresholds file, the plans that need the frozen rerun (§11) |
| QUAL-13 | In an anarchy pirates attack the player unprompted; a destroyed pirate pays its bounty and its cargo can be scooped; firing on a clean trader makes the player an Offender and brings the police; traffic composition and behaviour rates compared with headless Oolite, thresholds first. | §7 the stories and the browser journey, §8 the comparison design |
</phase_requirements>

## Project Constraints (from CLAUDE.md / AGENTS.md)

- Everything runs in Docker. Tests pass only in the container (`docker compose run --rm test`, `typecheck`, `lint`, `verify`, `verify-full`). A host run is not evidence. Full suites and browser specs run on the remote machine (192.168.178.51) through the wrapper. Run only targeted tests, lint and typecheck locally.
- No database. Saves stay in IndexedDB. No OXP support (a probe OXP is a throwaway kept outside the repo).
- Licensing: GPL-2.0-or-later code. Oolite-derived art and config are CC BY-NC-SA 3.0. Oolite output (logs, screenshots) is never committed. A new asset needs `NOTICE`/`ASSETS.md` provenance.
- `src/sim/` imports no Three.js or DOM. It is pure, fixed-step and deterministic. Bounds live in `src/sim/world/limits.ts` only. Every new sim function is total on malformed input and covered by a fast-check property.
- Generated content (`src/content/generated/*`) is never hand-edited.
- Fidelity rule: every divergence gets a `FIDELITY.md` row with reviewer agreement. Significant decisions get a `.planning/PROJECT.md` Key Decisions row.
- After any plan touching `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json`, rerun the frozen run (`npm run test:acceptance`) by hand on the remote machine and record the result in the SUMMARY. After changes under `src/sim/combat/**` or to the collision and avoidance code, also rerun `test:acceptance:collisions`. The thresholds and detectors are frozen (`Detector-change-approved-by-owner` trailer).
- Gate per change type: pure `src/sim/` needs `test`, `lint` and `typecheck`. Browser-facing code needs `verify`. Render, input, persistence or network-guard changes need `verify-full` on the remote.
- Keep changes surgical. Documentation is in English. CHANGELOG `Unreleased` follows Keep a Changelog, in the same commit as the user-visible change.
- Before any planning, triage the pending todos (done in CONTEXT.md).
- Codebase-memory MCP: use `search_graph`, `trace_path` and `get_code_snippet` before grepping. Prefer `rg`. Read Oolite behaviour from `/home/opencode/git/oolite` (pin 7437f22) and never fetch it over the network.
- Scratch reproductions live under `/tmp` and are mounted into the container. Never add scratch files to the repo.
- Skills: the planner names `vitest` and `javascript-testing-expert` for property and scenario tasks, `playwright-best-practices` for the browser journey (minus its screenshot and pixel patterns: D-08 forbids pixel evidence), and `threejs-performance` only if a plan measures render cost. The repopulator is pure sim and needs no render skill.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Repopulator rates, gates, caps, ceiling, clock | Simulation core (`src/sim/world/population/`, `src/sim/world/step.ts`) | — | Deterministic world state, hashed and snapshotted. No DOM. |
| Station launches of traffic and the patrol | Simulation core (`station-launch.ts`, `station-responder.ts`, `departure.ts`) | — | Launch queue and dock release already live here (D-04). |
| Planet launch placement | Simulation core (`population/` with `layout.ts` geometry) | — | Pure geometry over `SystemLayout`. |
| Facts handed to the step (rates, records, AI table, launch facts) | App session (`src/app/session/step-options.ts`, `traffic.ts`) | Simulation core | The app owns content and flags and builds `StepOptions`, as it already does for `stationLaunch`. |
| Opt-in flag (`repop=1` under `?test=1`) | App session (`test-flags.ts`) | Browser specs | Mirrors `ai=1` (`test-flags.ts:59-60`). |
| Repopulator fixtures | Dev tooling (`tools/ai-harness/`) | Tests (`tests/oracles/population/`) | Runs the pinned Oolite script in `node:vm`. Never shipped (`check:dist`). |
| Traffic acceptance, soak, comparison | Tests and measures (`tests/acceptance/`, `tests/measure/`) | Remote machine | Run by hand on the remote and recorded in SUMMARY files. |
| Headless Oolite comparison | `tools/oolite-reference/` (remote Docker) | Probe OXP outside the repo | Not a gate. Its output is not committed. |

## Standard Stack

No new dependency. Everything is in the pinned toolchain `[VERIFIED: package.json:29-49]`: `vitest 5.1.1`, `fast-check 4.11.0`, `typescript 6.0.2`, `tsx 4.23.15`, `three 0.187.0`, `zod 4.6.7`. Playwright runs from the baked image.

| Tool | Version | Purpose | Why |
|------|---------|---------|-----|
| Vitest | 5.1.1 | Unit, oracle replay, scenario, cadence, guard tests; separate configs for acceptance runs | Existing gate tool |
| fast-check | 4.11.0 | Totality properties of every new sim function (AGENTS rule) | Existing |
| tsx | 4.23.15 | Running the recorder (`OOLITE_SRC=... npx tsx tools/ai-harness/populator-record.ts`) | Existing recorder pattern |
| Playwright (image) | baked | The opt-in browser journey | Existing |
| `tools/oolite-reference/run-remote.sh` | Oolite 1.93.1-255 AppImage | Comparison samples | Existing container |

## Package Legitimacy Audit

No external package is installed in this phase.

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| (none) | — | — | — | — | — | — |

**Packages removed due to [SLOP] verdict:** none.
**Packages flagged as suspicious [SUS]:** none.

## Architecture Patterns

### System Architecture Diagram

```
  stepSim (fixed step 1/120 s)
     |
     v
  stepWorld(world, player, layout, dt, registry, npc /* StepOptions facts */)
     |
     |-- repairWorldFields
     |-- [NEW] repopulate(world, tick, repopFacts?)        <- only when repopFacts present (traffic && ai && repop flag)
     |      |
     |      |-- clock pristine? -> arm: nextTick = wakeTickAfter(tick, 20 * u0)     (u0 from fork(worldSeed, "repop"), salt ARM)
     |      |-- tick >= nextTick ? no -> return
     |      |-- roll r = clock.rolls ; clock.rolls += 1 ; nextTick = wakeTickAfter(tick, 20)
     |      |-- for gate g in REPOPULATOR_GATES (30, script order):
     |      |      u = gateDraw(worldSeed, r, g)            (per-roll, per-gate fork: cut gates move nothing)
     |      |      u < rate[g] ?  (raw double: NaN never fires, Infinity always fires)
     |      |        -> status cut?           -> record, nothing spawned
     |      |        -> role cap (countPrimaryRole < N)? no -> skip
     |      |        -> build group plan with PopulationDraws(r, g)   (existing builders)
     |      |        -> D-01 ceiling: live + queued + groupSize <= REPOPULATION_ENTITY_LIMIT ? no -> skip (not queued)
     |      |        -> place:  WORMHOLE (witchpoint 2-5 km)  -> spawn group now (atomic, trial spawn)
     |      |                   PLANET (_repositionForLaunch) -> spawn group now at sneak side, +maxSpeed drift
     |      |                   STATION                        -> append members to the launch queue (back)
     |      v
     |-- update / think / drains (existing)
     |-- station think (calm step) -> [NEW] patrol check -> queue patrol (back of queue, launched++)
     |-- stepDepartures
     |-- releasePending  -> launchFromStation (one per tick, 6 s block)   <- police/defence (front) + traffic/patrol (back)
     |-- proximity, flushes, sanitize, commit
```

### Recommended Project Structure

```
src/sim/world/population/
├── plan.ts          # + repopulatorRates(facts): the two $repopulatorFrequency* tables (per 20 s), script lines cited
├── repop-table.ts   # NEW: frozen, append-only REPOPULATOR_GATES (ordinal, direction, key, place, cap, builder|null, status, cutReason)
├── repop-streams.ts # NEW: gate and group draw sources for (worldSeed, roll, gateOrdinal), same tags as streams.ts
├── repopulate.ts    # NEW: the evaluator (clock, gates, caps, ceiling, placement dispatch)
├── launch.ts        # NEW: _repositionForLaunch (planet) and the wormhole position (_wormholePos)
├── traders.ts / pirates.ts / police.ts   # + station, outbound and returning branches the builders already note
src/sim/world/
├── station-launch.ts     # + traffic and patrol entries in the queue (back insertion), release builds from (roll, gate, member)
├── station-responder.ts  # calm step + behaviourStationLaunchPatrol's launch
├── limits.ts             # + REPOPULATION_ENTITY_LIMIT, + the traffic queue bound
├── world.ts              # widen STATION_PENDING_KINDS (and the record shape) inside snapshot v5
src/app/session/
├── step-options.ts / traffic.ts / test-flags.ts   # repop facts and the `repop=1` opt-in
tests/acceptance/
├── thresholds-traffic.ts     # NEW, committed first, never edited after the first run
├── traffic-run.ts            # NEW runner helpers (no frozen file imported for writing)
├── traffic.traffic.ts        # NEW registration (own config `vitest.acceptance-traffic.config.ts`)
tests/measure/repop-soak.measure.ts   # NEW, frozen header first
tools/ai-harness/populator-record.ts  # + --repopulate mode
tests/oracles/population/repop/       # NEW fixtures + self-test
```

### Pattern 1: Per-roll, per-gate forked streams (statistically equal, replay-exact)

**What:** Oolite draws every gate, sub-branch and builder draw from one global `Math.random`, so cut gates (thargoids, hunters, assassins, shuttles) shift every later draw. Phase 22 solved the same problem with stateless forks per entry, group and tag (`src/sim/world/population/streams.ts:1-26`, "statistically equal to Oolite, not stream-equal; the replay tests feed the recorded draws through the same PopulationDraws interface and are exact"). Repopulation does the same with the roll counter as the key. `forkSeed(worldSeed, roll, "repop")` (`src/sim/rng.ts:200-211`; purpose `repop: 8`, `src/sim/rng.ts:150`) is then mixed with the gate ordinal and a tag code.
**When to use:** every repopulator draw. Never `world.rng`, never an entity-id fork, never `Math.random`.
**Example:**
```typescript
// Source: pattern of src/sim/world/population/streams.ts (countDraws / populationDraws)
export function gateDraw(worldSeed: number, roll: number, gate: number): number {
  return rngNext(createRngState(mix32(mix32(forkSeed(worldSeed, roll, "repop"), gate + 1), GATE_TAG)));
}
export function repopDraws(worldSeed: number, roll: number, gate: number): PopulationDraws {
  // identical to populationDraws(...) but seeded from forkSeed(worldSeed, roll, "repop") and gate + 1
}
```
`GATE_TAG` and the arming salt are new constants, pinned by literal vectors as `tests/sim/rng.test.ts` pins the existing ones.

### Pattern 2: The atomic group spawn with an entity limit (D-05 of Phase 22, reused for D-01)

`spawnPlannedGroups` already skips a whole group that does not fit `entityLimit - liveEntityCount(world)` and trial-spawns into a scratch world first, so no partial group enters the world (`src/sim/world/population/spawn.ts:30-37`, `:690-716`). The repopulator calls the same path with `REPOPULATION_ENTITY_LIMIT` as the limit for witchpoint and planet arrivals. For station launches the check happens at roll time and counts the queued entries too.

### Pattern 3: A frozen measurement or acceptance file with its own config

The model is `vitest.acceptance-collisions.config.ts` plus `thresholds-collisions.ts` plus `npc-flight-collisions.variant.ts`: an own `include` glob, so the frozen run and the new run never pick up each other's file; a thresholds file committed first and never edited after the first run (a breach becomes a todo for the model consensus, never an edit); thresholds re-exported, never restated.

### Anti-Patterns to Avoid
- **Reusing `entryRates().pflight`/`pfmedium`/`pfheavy` as the outgoing pack rates.** They include the remote raids. The script assigns the outgoing rates and the `*Return` rates before the remote loop (see Pitfall 1).
- **Zeroing a non-finite repopulation rate** (plan.ts's T-22-09 rule for counts). In g7-s162 the outgoing smuggler rate is `+Infinity` and fires every tick in Oolite. Compare the raw double.
- **Queueing a skipped arrival for later.** D-01 forbids it.
- **Putting repopulated traffic at the front of `World.station.pending`.** Police use `withPriority:YES` (front). `launchShipWithRole` and `launchPatrol` use `withPriority:NO` (back) (`StationEntity.m:1708`, `:1730`).
- **Editing `tests/acceptance/thresholds.ts` or any `FROZEN_HARNESS_FILES` member.** The new scenario imports from them read-only.
- **Turning repopulation on for every `?test=1&traffic=1` session.** The existing traffic specs and Node twins pin hashes over windows that can cross the first repopulation tick.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Strict-greater 20 s timer in ticks | Own tick arithmetic | `wakeTickAfter(nowTick, delaySeconds)` (`src/sim/ai/time.ts:77-95`) | Already "first tick strictly past", clamped to the uint32 domain |
| Group spawn that fits or skips whole | A new spawn loop | `spawnPlannedGroups` / `trialSpawns` (`population/spawn.ts:609-735`) | Handles group records, `MAX_WORLD_GROUPS`, partial-refusal rollback |
| Ship kit (weapons, skill, fuel, bounty, cargo kind, escorts, injector, accuracy) | Per-branch code | The kept builders (`traders.ts`, `pirates.ts`, `police.ts`, `escorts.ts`, `kit.ts` `setReturnFuel` already ported, `kit.ts:293-305`) | Already oracle-replayed against the Phase 22 fixtures |
| Station launch | Direct `spawnEntity` at the dock | `launchFromStation` via `releasePending` (`departure.ts:1161-1212`, `station-launch.ts`) | D-04. Corridor occupancy, 6 s block, paused AI, launch end |
| Unit random direction | `Math.random` triplets | A capped rejection sampler in `placement.ts` style (`MAX_PLACEMENT_TRIES`) mirroring `OORandomUnitVector` (`OOVector.m:76-87`) | Totality cap, recorded fallback |
| Hash and snapshot of the clock | New fields | `PopulatorClock` (`world.ts:427-430`), `serializePopulator` (`serialize.ts:342-343`), sanitizer (`sanitize.ts:1512-1527`) | Already pristine-omit |
| Frozen-file pinning | git-log trailer parsing in CI | Content SHA-256 in a guard | Shallow CI clones cannot see trailers |
| Oolite script execution for fixtures | A rewrite of the populator | `node:vm` loader with digest pin (`populator-record.ts`, `PopulatorPinError`) | Pinned digest `96a734a6...` matches the checkout (verified this session) |

**Key insight:** almost every piece the repopulator calls already exists and is oracle-replayed. The new risk is the glue: the rate table's three deviations from `entryRates`, the draw-site keys, queue order and the ceiling.

## 1. The repopulator port (WORLD-19)

### 1.1 Flow `[VERIFIED: oolite-populator.js:1027-1300, read this session]`

Guard: `if (system.sun.isGoingNova || !system.mainStation || !system.mainPlanet) return;` (`:1031-1034`). In Wegolite this is always false: no nova, and the main station and planet always exist.

| # | Gate key (`$repopulatorFrequency…`) | Script lines | Extra draws in the branch (script order) | Cap (`countShipsWithPrimaryRole`) | Place | Builder | Wegolite status (recommended) |
|---|---|---|---|---|---|---|---|
| 0 | Incoming.traderFreighters | 1038-1042 | `_wormholePos` | — | wormhole | `_addFreighter` | port (arriving branch exists) |
| 1 | Incoming.traderCouriers | 1043-1054 | `< 0.5` short/long, `_wormholePos` | — | wormhole | `_addCourierShort/Long` | port |
| 2 | Incoming.traderSmugglers | 1055-1059 | `_wormholePos` | — | wormhole | `_addSmuggler` | port |
| 3 | Incoming.pirateLightPacks | 1062-1069 | `_wormholePos` | `pirate-light-freighter < 6` | wormhole | `_addLightPirateRemote` | port (remote exists) |
| 4 | Incoming.pirateLightPacksReturn | 1070-1077 | idem | `pirate-light-freighter < 6` | wormhole | `_addLightPirateReturn` (returning=true) | port (new leg) |
| 5 | Incoming.pirateMediumPacks | 1078-1085 | | `pirate-medium-freighter < 4` | wormhole | `_addMediumPirateRemote` | port |
| 6 | Incoming.pirateMediumPacksReturn | 1086-1093 | | `pirate-medium-freighter < 4` | wormhole | `_addMediumPirateReturn` | port (new leg) |
| 7 | Incoming.pirateHeavyPacks | 1094-1101 | | `pirate-heavy-freighter < 2` | wormhole | `_addHeavyPirateRemote` | port |
| 8 | Incoming.pirateHeavyPacksReturn | 1102-1109 | | `pirate-heavy-freighter < 2` | wormhole | `_addHeavyPirateReturn` | port (new leg) |
| 9 | Incoming.hunterMediumPacks | 1112-1119 | | `hunter-medium < 5` | wormhole | — | cut (WORLD-08b) |
| 10 | Incoming.hunterMediumPacksReturn | 1120-1127 | | `hunter-medium < 5` | wormhole | — | cut |
| 11 | Incoming.hunterHeavyPacks | 1128-1135 | | `hunter-heavy < 3` | wormhole | — | cut |
| 12 | Incoming.hunterHeavyPacksReturn | 1136-1143 | | `hunter-heavy < 3` | wormhole | — | cut |
| 13 | Incoming.thargoidScouts | 1146-1150 | | — | TRIANGLE | — | cut (D-09) |
| 14 | Incoming.thargoidStrikes | 1151-1155 | | — | TRIANGLE | — | cut (D-09) |
| 15 | Outgoing.traderFreighters | 1160-1164 | `_tradeStation(true)` | — | station | `_addFreighter` (station branch) | port (data branch exists, launch new) |
| 16 | Outgoing.traderCouriers | 1165-1176 | `< 0.5`, `_tradeStation(true)` | — | station | couriers | port |
| 17 | Outgoing.traderSmugglers | 1177-1181 | `_tradeStation(false)` | — | station | `_addSmuggler` | port |
| 18 | Outgoing.pirateIndependents | 1184-1191 | `_pirateLaunch` | `pirate < 40` | planet | `_addIndependentPirate` | port |
| 19 | Outgoing.pirateLightPacks | 1192-1207 | `< 0.83` local/outbound, `_pirateLaunch` | `pirate-light-freighter < 6` | planet | `_addLightPirateLocal/Outbound` | port |
| 20 | Outgoing.pirateMediumPacks | 1208-1223 | `< 0.5`, `_pirateLaunch` | `pirate-medium-freighter < 4` | planet | Local/Outbound | port |
| 21 | Outgoing.pirateHeavyPacks | 1224-1239 | `< 0.5`, `_pirateLaunch` | `pirate-heavy-freighter < 2` | planet | Local/Outbound | port |
| 22 | Outgoing.pirateAegisRaiders | 1240-1243 | (none outside the builder) | **none** | planet | `_addAegisRaiders` (`:1954-1979`) | **port recommended** (see below) |
| 23 | Outgoing.hunterLightPacks | 1246-1253 | `_hunterLaunch` | `hunter < 30` | station | `_addLightHunter` | port |
| 24 | Outgoing.hunterMediumPacks | 1254-1262 | | `hunter-medium < 6` | station | — | cut |
| 25 | Outgoing.hunterHeavyPacks | 1263-1271 | | `hunter-heavy < 3` | station | — | cut |
| 26 | Outgoing.assassins | 1274-1281 | | `assassin-medium + assassin-heavy < 30` | station | — | cut (WORLD-08b) |
| 27 | Outgoing.policePacks | 1284-1291 | `_policeLaunch` | `police < 30` | station | `_addPolicePatrol` | port |
| 28 | Outgoing.policeInterceptors | 1292-1299 | `_policeLaunch` | `police-witchpoint-patrol < 30` | station | `_addInterceptors` | port |
| 29 | Generic `0.005 * techlevel` (shuttle) | 1302-1307 | `_tradeStation(true)` | — | station | `launchShuttle` | cut (WORLD-08b, shuttles) |

**Caps.** CONTEXT D-01 lists six caps. The script has eleven, and "ported as written" governs, so the port also needs `hunter < 30`, `police < 30` and `police-witchpoint-patrol < 30`. The medium-hunter cap differs by direction (incoming `< 5`, outgoing `< 6`). The assassin cap belongs to a cut gate. Flag this to the planner. It is not a conflict with D-01, which says "ported as written".

**Short-circuit order.** The gate draw comes first. The cap is evaluated only after the gate passes. A sub-branch draw (`< 0.83`, `< 0.5`) is taken only inside the cap (`:1196-1206`, `:1212-1222`). With per-gate streams the order changes no other gate, but the replay against recorded draws must consume them in this order.

**Aegis raiders.** `_addAegisRaiders` needs the role `pirate-aegis-raider`. The committed catalogue has three records with it `[VERIFIED: rg -c over src/content/generated/ships-npc.json = 3]`. The AI map routes the role to `oolite-pirateInterceptorAI.js` (`auto-ai-map.json`; Oolite `autoAImap.plist:29`). The rate is non-zero only when `government == 0 && techlevel < 8` (`oolite-populator.js:333-340`). Everything it needs exists once the planet launch is ported: injector, `setWeapons(2.7)`, `setSkill(3)`, fuel 7, bounty `50 + gov + floor(r*36)`. `EQ_SHIELD_BOOSTER` and `EQ_ECM` are recorded cut writes (`table.ts:219-223`). **Recommend port**: it is cheaper than a FIDELITY cut row, and CONTEXT allows either.

### 1.2 Rates `[VERIFIED: oolite-populator.js:232-623]`

Everything is in groups per hour and is divided by 180 at the end (`:610-623`). The division runs per key, so key order does not affect any value.

| Key | Formula (script) | Available in `entryRates` today? |
|---|---|---|
| In.traderFreighters | Σ freighter `rate` (`:304`) | yes: `freighters` |
| In.traderCouriers | Σ `20/(10+(14-local.tl)*5)/second.length` (`:315`), **without** the bottleneck `couriers *= 1.5` | **no**: `couriers` includes the quirk (`plan.ts:227-230`). Equal only when `!bottleneck`. |
| In.traderSmugglers | Σ smuggler `rate` (`:319`) | yes: `smugglers` |
| In.pirateLight/Medium/HeavyPacks | Σ over raiding `verylocals` of `rlight/3`, `rmedium`, `rheavy` (`:460-462`) | internal only (`pflightremote` etc., `plan.ts:247-249`). Export it. |
| In.pirate*PacksReturn | `found ? pflight/6, pfmedium/2, pfheavy/2 : 0`, where `found` = any verylocal with lower government, **computed before the remote loop** (`:391-410`) | **no**: needs the pre-loop `pflight`/`pfmedium`/`pfheavy` |
| Out.traderFreighters | = In.traderFreighters (`:305`) | yes |
| Out.traderCouriers | `20/(10+(14-system.tl)*5)` (`:324-325`) | no (own-system formula) |
| Out.traderSmugglers | `(20/(10+system.tl*5))/locals.length` (`:326-327`) | no. **`+Infinity` when `locals.length == 0`** |
| Out.pirateAegisRaiders | `gov==0 && tl<8 ? 1/(8-tl) : 0` (`:333-340`) | no |
| Out.pirateIndependents | `pindependents` after the boosts and the halving loop (`:376-381`) | internal only (`plan.ts:239-275`). Export it. |
| Out.pirateLight/Medium/HeavyPacks | `pflight`, `pfmedium`, `pfheavy` **assigned at `:382-384`, before the remote loop** | **no**: `entryRates` keeps adding the remote raids |
| Out.hunterLightPacks | `hlight` after `/3`, plus `police` when gov ≤ 1 (`:480`, `:574-582`) | yes: `hlight` |
| Out.policePacks | `police` after `/3`, 0 when gov ≤ 1 (`:591`) | yes: `police` |
| Out.policeInterceptors | `interceptors` (`:592`) | yes: `interceptors` |
| Out.hunterMedium/HeavyPacks, In.hunter*, Out.assassins, In.thargoid* | `:482-561`, `:595-608` | cut gates. Compute them anyway for the fixture comparison (the assassin rate takes two planning `Math.random()` draws, `:595`; a cut, so it is recorded, not compared) |

**Isolated system.** `[VERIFIED: scratch run this session, `docker compose run --rm test npx tsx /scratch/locals.ts` over `galaxySystems(0..7)` and `buildNeighbourhood`]` output: `{"total":2048,"minLocals":0,"zeroLocals":["g7-s162"],"zeroVerylocals":337}`. In g7-s162 the outgoing smuggler gate fires on every tick in Oolite (`Math.random() < Infinity`), so the port fires there too. A FIDELITY "faithful quirk" row plus one example test.

**Recommendation:** add `repopulatorRates(facts): { incoming: Readonly<Record<IncomingKey, number>>; outgoing: Readonly<Record<OutgoingKey, number>> }` beside `entryRates` in `plan.ts`. Keep the script's operator order. Divide by 180 per key. Do **not** clamp non-finite values. Iterate keys from a fixed array, never `Object.keys` (PITFALLS porting checklist).

### 1.3 Timer `[VERIFIED: Universe.m:6410-6430, :1293, :1679; Universe.h:167]`

- Armed at every system set-up: `next_repopulation = randf() * SYSTEM_REPOPULATION_INTERVAL` (20.0f).
- Each `update:` subtracts `delta_t` (the frame time times time acceleration) and fires when `next_repopulation < 0` (strict).
- Firing calls the world script, then **resets** `next_repopulation = 20` (`Universe.m:6418`). The overshoot is dropped, so the period is 20 s plus the part of a frame.
- `repopulateSystem` runs before the update's entity loop (`:6427-6433`).
- It is skipped only for `STATUS_START_GAME` (`:6412`). The universe also updates while the player is docked (`GameController.m:336-348` calls `update:` with no docked check), so Oolite repopulates while docked. Wegolite has no world while docked: an existing recorded divergence ("World lifecycle and epoch bump points" row, `.planning/PROJECT.md:262`).

**Wegolite mapping (recommended):**
- `PopulatorClock` (`world.ts:426-430`, both uint32, pristine `{0, 0}`, `world.ts:451-459`).
- **Arm lazily** on the first repopulation-enabled step of a world while the clock is pristine: `nextTick = wakeTickAfter(tick, 20 * u0)`, with `u0` from `mix32(forkSeed(worldSeed, 0, "repop"), ARM_SALT)`. `Math.fround(u0)` mirrors `randf()` as float32 if you want; it is a choice, so record it.
- A Continue or arrival creates a fresh world, so the clock is pristine again and is re-armed from the world seed (the scope note). A world with no repopulation facts never arms, keeps `{0,0}` and hashes as before.
- **Fire** when `tick >= nextTick`: roll `r = rolls`, `rolls += 1`, then `nextTick = wakeTickAfter(tick, 20)`. That is the first tick strictly past T + 20 s, which is 2401 ticks at `TICKS_PER_SECOND = 120` (`ai/time.ts:21`) and `DT = 1/120` (`src/sim/step.ts:8`). This matches the reset-to-20 semantics in ticks.
- Placement in the step: at the top of `stepWorld`, after `repairWorldFields` and **before** the length snapshot `n` (`step.ts:170-176`), which mirrors Oolite calling it before `ent_count = n_entities`. New witchpoint and planet ships are then updated in the same tick, as in Oolite. Wegolite's header rule "an entity spawned during a tick is first updated on the next tick" (`step.ts:12-16`) applies to spawns made during the passes, so note the exception in the header. Placing it after the commit is the alternative. Both are deterministic. Pick one and record it.
- Only in flight: the world exists only in flight (inherited).

**Tripwire:** the first writer of `populator.nextTick`/`rolls` outside `sanitize.ts`, `serialize.ts`, `snapshot.ts` and `world.ts` fails `tests/guards/station-patrol-tripwire.test.ts` (`:39-45`, `:59-70`). The plan that adds the writer either adds the patrol launch in the same plan and retires the guard, or narrows the guard (add `src/sim/world/population/repopulate.ts` to `POPULATOR_WRITERS`) and leaves the patrol rule and the todo-pending rule for the patrol plan.

### 1.4 Placement helpers `[VERIFIED: oolite-populator.js:2348-2356, 2656-2737]`
- `_wormholePos`: `v = randomDirection() * (2000 + Math.random()*3000)`, and `if (v.z < 0 && |v.x|+|v.y| < 1000) v.z = -v.z`. These are Oolite axes. Wegolite negates Z (`layout.ts:100-103`), so port in Oolite axes and convert once, or flip the test to `v.z > 0` with a comment. `randomDirection` is `OORandomUnitVector` (`OOVector.m:76-87`): a rejection loop on `randf()-0.5` triplets inside a sphere of radius 0.5, then normalised.
- `_tradeStation(usemain)`: `usemain && Math.random() < 0.67 && _launchReady(main)`, else a loop over `system.stations`. Wegolite has only the main station (hermits are cut, D-09), so it always returns the main station. The draws still happen in Oolite. They do not matter with per-gate streams; record a "draws taken, no effect" note.
- `_launchReady(station)`: `Σ (16 - dock.launchingQueueLength) >= 8` over the docks (`:2639-2653`).
- `_pirateLaunch`: one `Math.random()*stats.length` pick. A station qualifies only with pirate or chaotic allegiance. Otherwise `system.mainPlanet`. In Wegolite this is always the planet. Oolite anarchies with a pirate rock hermit launch some pirates there: a comparison difference to record (D-02, "a Wegolite stand-in").
- `_hunterLaunch` and `_policeLaunch` always give the main station.

### 1.5 Station launches: the new queue work
- Oolite: `_addShips` and `_addGroup` with `pos.isStation` call `pos.launchShipWithRole(role)` per ship (`:2359-2414`). **Corrected after cross-AI review round 1 (A1):** the JS `station.launchShipWithRole` reaches `launchIndependentShip:` (`OOJSStation.m:589`, `StationEntity.m:1225-1295`), not the engine `launchShipWithRole:` (`:1715-1733`) this paragraph first cited. It swaps one trader in ten to a `sunskim-trader` hull with the primary role `trader` (`:1237-1242`), gives traders bounty 0, plentiful cargo and fuel 70 when they have none (`:1259-1273`), calls `addShipToLaunchQueue:withPriority:NO` (the **back** of the queue), gives the ship its own escort group as its group with itself as leader (`:1277-1281`; `_addGroup` then overwrites the group with a new `ShipGroup`, `oolite-populator.js:2384-2400`), and, with the station as the mother's owner, calls `setUpEscorts`, so each escort is queued behind the mother (`:1283-1288`, `ShipEntity.m:1751-1752`).
- Wegolite today: `World.station.pending` holds only `{ kind: "police" | "defence", role: "police" | "interceptor", target }` `[VERIFIED: world.ts:310-316, :330-334]`, it is bounded by `MAX_STATION_PENDING = 8` `[VERIFIED: limits.ts:334-339]`, and a police entry goes to the **front** (`station-launch.ts:18-24`). In production only `releasePending` calls `launchFromStation` (codebase-memory `trace_path`, this session).
- **Recommended:** widen the pending record inside snapshot v5 (widen-only, pristine-omit, Phase 23 D-08) with `kind: "traffic"` (plus `"patrol"` for §4) carrying `{ roll, gate, member }`. Insert at the back. `releasePending` rebuilds the planned group deterministically from `repopDraws(worldSeed, roll, gate)` (a pure builder call) and launches member `member`. No ship kit is serialised, and a snapshot restores the same ships. Put the traffic queue bound in `limits.ts`; Oolite's dock has 16 slots (`_launchReady`), so `MAX_STATION_TRAFFIC_PENDING = 16` is the natural format bound. Keep `MAX_STATION_PENDING = 8` for the police and defence entries so their semantics are unchanged.
- Group identity at launch: a leaderless `_addGroup` group (hunters, police, interceptors) takes the first launched ship as founding id and leader (the existing rule, `spawn.ts:39-48`). A queued member whose group's founder died before it launched founds a new record. Test that edge.
- Escorts of a station-launched freighter (corrected, A1): each escort is its own queue entry behind the mother, counted by the traffic bound and by the ceiling; the populator sets the escorts' weapons and bounties at queue time (`oolite-populator.js:1433-1450`, `:1563-1564`), which a release-time rebuild from the same streams reproduces. Open Question 2.
- `station.launched` (`defenders_launched`) is **not** raised by traffic launches. In Oolite only police, defence and patrol count. The patrol shares that counter (§4).

### 1.6 Clock, hash, snapshot, Continue (summary)
- The clock is already in the hash (`serialize.ts:342-343`, `repop:<nextTick>,<rolls>`), the snapshot (`snapshot.ts:374-377`, `:837-838`, `:906-907`, `:1847`) and the sanitizer. No format work is needed for the clock.
- The widened `pending` entries need the codec, the sanitizer, the hash and the parser's rejection rows (the pattern of the `memberOrder` amendment in plan 23.1-23).
- Continue and arrival: a new world, so the clock is pristine and is re-armed at the first in-flight step (deterministic from the world seed and the tick).

## 2. Recording fixtures of Oolite's repopulator

**Existing route** `[VERIFIED: tools/ai-harness/populator-record.ts:1-28, populator-host.ts:1-35]`. Oolite's own `oolite-populator.js` runs unmodified in `node:vm` after a digest check (`PopulatorPinError`). Every `Math.random()` is tagged by the host. The host already models `system.mainPlanet`, `system.mainStation`, `countShipsWithPrimaryRole` (`populator-host.ts:1299`, `:1459-1518`), `addShips`, `addGroup` and `Vector3D`. 69 fixtures exist under `tests/oracles/population/fixtures/` (g0 to g7 systems, seeds 1 and 2, plus `edge-draws.json`). `POPULATION_SCRIPT_SHA256 = "96a734a6cfc1ee39a7db7798716101640887e58d5fe947e56e2fcc4946e04df4"` `[VERIFIED: tests/oracles/population/schema.ts:46-47]` equals `sha256sum` of the checkout's file run this session.

**Recommended extension (a `--repopulate N` mode, a new fixture family `tests/oracles/population/repop/`):**
1. After `startUp` and `systemWillPopulate`, read `worldScripts.populator.$repopulatorFrequencyIncoming` and `$repopulatorFrequencyOutgoing` (every key with its exact double; JSON keeps doubles round-trip). These are the **rate fixtures**: the port's `repopulatorRates(facts)` must equal them bit for bit for every system of the existing selection (`population-systems.ts`), plus g7-s162 for the `Infinity` key. JSON cannot hold `Infinity`, so encode it as a tagged string in the codec.
2. Call `systemWillRepopulate()` N times (for example 60, that is 20 game minutes) with the host's tagged `Math.random`, recording per call:
   - the gate draws and the fired gate keys, captured by wrapping the host's global `log` for class `universe.populate.repopulate`, since `_debugR` logs there (`:2156-2159`);
   - the sub-branch draws;
   - the builder invoked and its `pos` kind (vector, station or planet);
   - every `launchShipWithRole(role)` call (queued, in order);
   - every `addShips` and `addGroup` (role, count, position), with the planet repositioning outputs;
   - the cap checks (`countShipsWithPrimaryRole(role)` → value).
3. Host additions:
   - `station.launchShipWithRole(role)` returning a Ship stub and recording;
   - `station.launchShuttle()` (cut, recorded);
   - `station.subEntities` with `isDock` and `launchingQueueLength` for `_launchReady`;
   - `system.stations = [mainStation]` (Wegolite's world model, as Phase 22 recorded with Wegolite's catalogue);
   - `system.sun.isGoingNova = false`;
   - `planet.radius`;
   - `Vector3D.cross`, `direction`, `rotationTo` and `randomDirection` with tagged `randf` draws (`tag: "randf"` kept apart from `Math.random`);
   - `ship.vectorForward` and `maxSpeed`;
   - `system.locationFromCode` for the thargoid gates (cut: their `addShips` roles answer `[]` and are recorded as cut).
   - The host's world must count queued ships as **not** present, as Oolite does.
4. **Replay tests** (new `tests/sim/world/population/repop.oracle.test.ts`):
   - (a) rates equal;
   - (b) fed the recorded gate and sub-branch draws through the same `PopulationDraws`-shaped interface, the evaluator fires the same gates in the same order with the same cap outcomes, the same builders and the same place kinds, for every kept gate;
   - (c) the kit of the launched groups equals the recorded writes for the compared tags;
   - (d) the planet positions and orientations equal the recorded ones within a float tolerance. The engine positions use doubles, and `rotationTo` belongs to the host, so it is "faithful by construction".
   - A self-test (`repop.self.test.ts`) checks the fixtures against themselves (draw accounting, digest, the cut gates never build).
5. The recorder is dev-only and needs `OOLITE_SRC` (the pinned `git archive 7437f22 src Resources`). Fixtures are committed and replay without the checkout. `check:dist` keeps the harness out of `dist`.

## 3. Planet launch (`_repositionForLaunch`) `[VERIFIED: oolite-populator.js:2416-2452, 2359-2414]`

- `_addShips` and `_addGroup` with `pos.isPlanet` call `system.addShips` or `system.addGroup(role, num, planet, spread)` and then `_repositionForLaunch(planet, ships)`.
- For the main planet the base `launchvector` depends on the geometry:
  - if `(sun - planet) · (station - planet) < 0` (opposite sides), `launchvector = normalize((sun - planet) × (station - planet))`;
  - otherwise `launchvector = -normalize( normalize(sun - planet) + normalize(station - planet) )`.
- Then `launchpos = planet + launchvector * (radius + 125)`. For `i` from last to first:
  - `cross = launchvector × randomDirection() * 15000`
  - `launchvector = normalize(launchpos + cross)`. Note: this is the **position** plus cross, normalised as a direction from the origin. That is the script's literal code; port it as written and record it.
  - `launchpos = planet + launchvector * (radius + 250)`
  - `ship.position = launchpos`
  - `ship.orientation = launchvector.rotationTo([0,0,1])`
  - `ship.velocity = vectorForward * maxSpeed`. The setter is `setTotalVelocity:`, so drift = vel − thrustVector (`OOJSShip.m:1738-1742`, `ShipEntity.m:11168-11171`). Populated ships spawn at speed 0 in Wegolite (`spawn.ts:572`, `:819`), so the drift equals `forward * maxSpeed`, braked by Wegolite's drift rule (`drift.ts`, 5 × thrust, as in Oolite).
- Inputs from `SystemLayout` `[VERIFIED: layout.ts:43-60]`: `planet.position`, `planet.radius`, `sun.position`, `station.position` (Wegolite axes). Port with the Z negation in mind. Cross products flip handedness under one negated axis: compute in Oolite axes (negate Z in, negate Z out) to stay literal, and test both geometric branches.
- Builder quirks to keep:
  - On `pos.isPlanet`, `_addIndependentPirate` sets only the bounty: no weapons, skill, cargo or missiles (`:1708-1731`).
  - `_addPiratePack` skips `setCargoType("PIRATE_GOODS")` (`:1861-1864`).
  - Assistants are each added with their own `_addShips(..., pos, 4E3)`, so each is repositioned separately with fresh random crosses (`:1737-1745`).
- Entering the AI: these ships are spawned in flight (not launched from a dock), so they take the populator's spawn path with their priority AI (`createSystemPopulate` with the AI map; `spawn.ts` `PopulateOptions.ai`), exactly like witchpoint arrivals. No launch pause.

## 4. Station patrol replacement `[VERIFIED: oolite-stationAI.js:30-72; oolite-priorityai.js:3851-3878; StationEntity.m:1664-1712]`

- The station's priority list (`oolite-stationAI.js:42-71`) runs in order: fight (5 s), distress (20 s), the salvager entry (60 s; cut in Wegolite, E-374), then `{ notcondition: ai.conditionScannerContainsPatrol, behaviour: behaviourStationLaunchPatrol, reconsider: 60 }`. `conditionScannerContainsPatrol` is defined nowhere, so the entry always runs (as `station-responder.ts:334-337` already records).
- `behaviourStationLaunchPatrol`:
  - lowers the alert if above 1;
  - returns if any ship of `this.ship.group` has `primaryRole == "police-station-patrol"` ("only one in flight at once");
  - otherwise calls `communicate("oolite_launchPatrol")`, which sends nothing: no comms text exists in Oolite's configs, `rg` this session found no match;
  - then calls `launchPatrol`.
- `launchPatrol`:
  - only if `defenders_launched < max_police` (8);
  - role `(Ranrot() & 7) + 6 <= techlevel ? "interceptor" : "police"`;
  - `defenders_launched++`;
  - `primaryRole = "police-station-patrol"`, bounty 0, group = station group, AI `oolite-policeAI.js`;
  - `addShipToLaunchQueue:withPriority:NO` (back).
- Wegolite pieces:
  - `thinkStation` calm branch (`station-responder.ts:341-362`) is where the check goes;
  - `world.station.launched` is the shared counter;
  - the role draw pattern exists in `queueDefender` (`station-launch.ts:140-157`: same `(draw & 7) + 6 <= techlevel`);
  - `STATION_MAX_POLICE = 8` (`station-responder.ts:73-74`);
  - `buildStationLaunchShip` (`spawn.ts:777-830`) builds police and defence launches with the defence-ship tree. The patrol needs the **police** AI tree with the patrol flag (`oolite-policeAI.js:43`), as the initial `stationPatrol` builder already does (`table.ts:164-170`, `police.ts`). Reuse that builder's AI choice, not `STATION_LAUNCH_TREE`.
- D-01: the patrol launch runs under the same ceiling. Skip the queueing (the station tries again 60 s later) when `live + queued + 1 > REPOPULATION_ENTITY_LIMIT`. This is a divergence in the same FIDELITY row as the arrivals.
- To flip:
  - `tests/oracles/ai/fixtures/manifest.json:702-714` (`launchPatrol` status `cut`, fidelity E-375, owner Phase 26) and `:2181-2200` (`behaviourStationLaunchPatrol`) go to `port`;
  - remove `"launchPatrol"` from `CUT_CALLS` in `tests/sim/world/station-responder.test.ts:1028`. The station fixtures already record `launchPatrol` calls, for example `[61, "launchPatrol"]` in `tests/oracles/ai/new-fixtures.self.test.ts:849`, `:1114-1123`, so the replay starts comparing them;
  - close FIDELITY E-375 (`FIDELITY.md:355`, excerpt `:5732`);
  - confirm E-328 (`FIDELITY.md:248`): `patrolReportIn` stays a cut with no effect, because only the engine's non-JS patrol launch reads it (`StationEntity.m:825-827`, `:849-852`). The reachability guard's D-18 rule keeps `patrolReportIn` with producer `none` (`ai-reachability.test.ts:35-37`, `:1068-1075`); only its "owner: Phase 26" label text changes;
  - retire `tests/guards/station-patrol-tripwire.test.ts` and move the todo to `.planning/todos/completed/`. The guard's first case fails while the todo is pending and the patrol rule fires, so both go in the same commit;
  - Key Decisions row "The main station's patrol replacement waits for Phase 26" (`PROJECT.md:437`) is marked resolved.

## 5. Ceiling, entity cap and the soak (D-01, C12, M5)

**Current bounds** `[VERIFIED: limits.ts:334-399, ids.ts:64-68, debris.ts:265-289]`:
- `MAX_ENTITIES = 256`.
- `POPULATION_DEBRIS_RESERVE = 104`.
- `POPULATION_ENTITY_LIMIT = 152` ("the most live entities the initial populator takes a world to").
- `MAX_WORLD_GROUPS = 256`.
- `MAX_STATION_PENDING = 8`.
- `DEBRIS_ENTITY_LIMIT = 0.95 * MAX_ENTITIES` (a piece spawns while at most 243 are live).
- `WRECKAGE_ENTITY_LIMIT = 0.5 * MAX_ENTITIES` (a wreck spawns while at most 127 are live).

**Measured so far** `[VERIFIED: PROJECT.md:420, :428]`: the populated AI fight soak (g0-s166 epoch 2, 60 simulated minutes) peaked at 149 live, p99 `stepSim` 1.83 to 1.86 ms (Phase 23.1). With scooping and dumping (Phase 24) it peaked at 167, p99 2.17 to 2.18 ms. The raise rule is ≥ 200 live in a reading run, or p99 > 8.3 ms. The row says "apply the same rule again to any later soak that changes the populated fight (more spawns, ...)", so repopulation re-triggers it.

**Recommended ceiling design:**
- `REPOPULATION_ENTITY_LIMIT` in `limits.ts`. The check is `liveEntityCount(world) + queuedTraffic + groupSize <= REPOPULATION_ENTITY_LIMIT`, made once per rolled group, after the per-role cap and before any spawn.
- Starting value written in the soak's frozen header **before** the run: `= POPULATION_ENTITY_LIMIT` (152), the same headroom reasoning (104 kept for debris).
- The soak reports whether that value starves traffic. Pre-committed outcome rules:
  - (i) peak live ≥ 200, or p99 > 8.3 ms, applies the existing raise rule;
  - (ii) any window of more than 120 game seconds in which every fired gate was skipped by the ceiling, or more than 50 % of fired non-cut gates skipped over the run, stops the plan for the owner (D-01's "return to the owner");
  - (iii) otherwise 152 is committed with its data.
- Note the interplay to measure: with a population held near 152, the wreck gate (`< 128` live) suppresses wrecks in busy systems (already true at the 134-ship census peak). Count suppressed wrecks too; it is a reading, not a verdict.

**What the soak measures** (`tests/measure/repop-soak.measure.ts`, run with `vitest.measure.config.ts` on the remote, outside every gate, modelled on `soak.measure.ts:1-120`):
- World: Onisqu g0-s219 epoch 13 (government 0; corrected in 26-01 after review round 1, A3: g0-s166 is government 2, the census peak, and stays only as a labelled worst-load reading), AI, fire and repopulation on, collisions as in ordinary play. 60 simulated minutes (432,000 steps). Two reading runs plus one listener run, as in the frozen soak.
- "Repeated kills": rely on the natural fights, and add a pre-declared kill injector (for example the harness kills the lowest-id pirate leader every 120 game seconds through the production `killShip` path) so debris accumulates as in a kill-heavy session.
- Per run:
  - live-count time series, peak, and peak split by kind (ships, pods, plates, wrecks);
  - fired gates per key and created, cap-skipped and ceiling-skipped counts;
  - the longest ceiling-starvation window (game seconds);
  - queued traffic peak;
  - p99, mean and max `stepSim` overall and on the repopulation-fire ticks alone (M5: a burst tick builds and trial-spawns several groups);
  - wrecks suppressed by the 128 gate;
  - correctness checks copied from the frozen soak: no `aiFaulted`, `aiDropped` ≤ 0, repairs 0, finite state, pending wake with the two sanctioned exemptions (landing, launching);
  - equal final hashes across the two reading runs.
- Where the ceiling check sits: in `repopulate.ts` at each rolled group (witchpoint and planet: before `spawnPlannedGroups`; station: before queueing), and in the patrol check. One constant, one predicate function (`hasRoomFor(world, n)`), with a fast-check property.

## 6. Traffic acceptance scenario (QUAL-12, AI-13) and determinism

**The frozen harness** `[VERIFIED: tests/acceptance/*, vitest.acceptance*.config.ts]`:
- `npc-flight.acceptance.ts` calls `registerAcceptanceRun(it, ACCEPTED_HULL_CROSSINGS)`. That is 20 epoch cases plus `run minimums`, which is why the frozen run counts "21 of 21".
- `detectors.ts` (1,310 lines, `SeedObserver`, `setUpSeed`, `sampleSeed`, `seedBreaches`, `checkRunMinimums`).
- `thresholds.ts`: one commit plus one owner-approved commit, `HORIZON_TICKS = 18_000` (`:200`), `FROZEN_HARNESS_FILES` (`:484-490`): `detectors.ts`, `detectors.test.ts`, `npc-flight.acceptance.ts`, `src/sim/ai/pilots/flight-script.ts`, `src/sim/ai/test-spawn.ts`.
- The collisions variant has its own config (include `tests/acceptance/**/*.variant.ts`), its own thresholds file re-exporting the frozen values plus two firm values, and reuses `setUpSeed` etc. read-only.

**The new scenario (recommended shape):**
- `vitest.acceptance-traffic.config.ts` (include `tests/acceptance/**/*.traffic.ts`), `npm run test:acceptance:traffic`. In no gate; run by hand on the remote and recorded in the SUMMARY, like the other two.
- `tests/acceptance/thresholds-traffic.ts`, committed in the first plan, alone, before any run. Contents:
  - Systems and seeds (decided in 26-01, see Q3; this recommendation is superseded): 10 seeds of the anarchy Onisqu g0-s219 (epochs 1 to 10) and 10 of the government-7 system Teanrebi g0-s18 (epochs 1 to 10). g0-s166, the census peak, is government 2 and not an anarchy.
  - `TRAFFIC_HORIZON_TICKS`: for example 36,000, that is 5 simulated minutes, at least 14 repopulation ticks. The cost estimate from the soak's ~1.3 ms per step is about 47 s per seed and about 16 min for 20.
  - Player placement rule (parked far, as in the soak's reading runs, or the listener rule).
  - Per-seed pass rules:
    - zero `aiFaulted` of every site (`think`, `event`, `idleFallback`; `AiFaultSite`, `src/sim/events.ts:47`);
    - `aiDropped == 0`;
    - repairs 0;
    - finite state;
    - every live priority AI has a pending wake (the soak's rule, with its two exemptions);
    - no ship in an unrouted or idle behaviour for more than `IDLE_WINDOW_S` while it has a target or a group leader (this is IN-05's tally, on production AI ships);
    - live ≤ `MAX_ENTITIES`;
    - no repopulated group created while `live + size > REPOPULATION_ENTITY_LIMIT`;
    - a second run of the same seed ends with an equal `hashWorld`.
  - Run floors (non-vacuity):
    - at least one witchpoint arrival;
    - one station traffic launch;
    - one planet launch (anarchy);
    - one patrol replacement (force one by killing the patrol in one seed);
    - one `shipDestroyed`;
    - each ported tree id (trader, escort, pirate freighter, fighter, interceptor, police, light hunter, defence ship) thinks at least once over the run.
  - Recorded, not judged: per-class counts over time, gate firings.
- The runner (`tests/acceptance/traffic-run.ts`) imports the frozen detectors only as read-only helpers, or none at all. It needs no new export from a frozen file. It does **not** edit `detectors.ts`, so no trailer is needed.
- **IN-05 disposition (recommended text):** IN-05 is closed for every priority-AI ship in ordinary play by the traffic scenario's `idleFallback == 0`, pending-wake and idle-window rules. The frozen flight-script flyers keep their blind spot: they are test pilots frozen since Phase 14, never in ordinary play, so it is accepted and needs no trailer. The boundary-test item stays pending.

**AI-13 reachability:**
- `tests/guards/ai-reachability.test.ts` holds the manifest statuses (`port`, `cut`, `unreached`) to the port tables.
- Phase 26 adds no new tree: the Aegis raiders use the ported pirate interceptor tree, and returning packs use the freighter tree.
- Its only change is the `launchPatrol` and `behaviourStationLaunchPatrol` flip (§4).
- AI-13 is complete when that guard and the acceptance runs' zero-fault rules are green.

**30/60/144 Hz with full traffic and combat:**
- Template: `tests/sim/ai/scenarios/fight-twin.scenario.test.ts:148-175`. It calls `runAtCadence(60)` twice, then 30 and 144. Samples and events must be equal, and there is a non-vacuity case.
- Also `tests/sim/world/population/cadence.test.ts` (the fixed-step frame runner, `clampFrameDelta`, `DT`, `MAX_STEPS_PER_FRAME`).
- New: `tests/sim/world/population/repop-cadence.test.ts`. An anarchy twin with AI, fire and repopulation, stepped at least 7,500 ticks: arming within 20 s plus two fires. Assert that at least two repopulation fires happened and at least one group was created on every cadence. Use its own `TIMEOUT_MS` (the unit `testTimeout` is 15 s, `vitest.config.ts:97-100`).
- Non-vacuity: the same run with repopulation facts absent hashes differently after the first fire tick.

## 7. QUAL-13 acceptance stories and the browser journey

**Vitest scenarios** (`tests/sim/ai/scenarios/milestone.scenario.test.ts`) on the AI world twin (`tests/helpers/ai-world.ts`: `aiWorldTwin`, `placePlayerNear`, `parkPlayer`, `spawnAttacker`, `runTwin`, `removePirateShips`, `debrisCount`). Give `AiWorldTwinOptions` a `repop: true` option, so the stories run in the full-traffic world:
1. *Pirates attack unprompted* (anarchy, fixed seed). The player, carrying pirate-victim cargo (the soak's `LISTENER_CARGO` rule), is placed `LISTENER_METRES` from a pirate pack leader and never fires. Assert that within N s a pirate takes the player as target and a `shipHit` on `PLAYER_ID` occurs. Add a statistical check over 20 seeds with a pre-committed fraction (M8). The Oolite side gives no player-attack rate (docked commander), so this threshold is in-Wegolite.
2. *Bounty and scoop.* The player destroys a pirate through the production laser and kill path, or a test-only forced ledger hit that ends in `killShip`. The player's credits rise by the pirate's bounty (Oolite pays at the kill, `PlayerEntity.m:6040-6091`; LAW-03). Pods are released, and the player with a fuel scoop flies through one, so the hold gains its commodity (CBT-11). Reuse the Phase 24 helpers (`tests/app/session/hold-pods.test.ts`).
3. *Offender and police.* The player fires on a clean trader inside the station aegis or near a patrol. The legal status becomes Offender (LAW-01/02 bit-flag score), and a police ship (patrol or station launch) targets the player and fires within N s.
- Each story gets a negative control: no fire means no offence; no kill means no bounty.

**Opt-in browser journey** (`tests/e2e/milestone-journey.spec.ts`):
- URL `/?test=1&traffic=1&ai=1&repop=1&clock=manual`. The pattern is `law-journey.spec.ts:49` (`"/?test=1&traffic=1&ai=1&clock=manual"`), with a docked anarchy save (`dockedSaveAt`) and probe and DOM evidence only (no pixels, D-08). **Superseded in 26-17 after cross-AI review round 1 (A16):** two legs in Onisqu g0-s219, each from an in-flight save (`inFlightSaveAt`), leg A at the witchpoint (attack, kill, bounty, scoop) and leg B near the main station (Offender, the station's police), because pirates break off within 51.2 km of a hostile station and a government-0 system has no police packs.
- **Recommend a `repop=1` flag:** under `?test=1` every feature is exactly its flag (`test-flags.ts:52-60`). Repopulation can then never reach the existing `traffic=1`/`ai=1` specs or their Node twins (PITFALLS m7(d): no spec meets an unrequested pirate). Production (no hook) has repopulation on wherever AI is on.
- Plays: launch, then advance ticks until a pirate attacks (the probe shows a hostile ship targeting the player), then kill it (the test hook places the player or a pod if flying is impractical; the planner checks the hooks in `src/app/` for `spawnTestPods`, `advanceTicks` and placement), then the bounty on the HUD or F5, then scoop, then fire on a clean trader, then Offender on F5, then police launched (probe `station.pending` or launched count).
- **60 % rule** (`2026-11-16-ci-e2e-timeout-margins.md`): every wait bounded by a named `SLOW` constant, `test.setTimeout` = the sum of the named budgets (the `law-journey.spec.ts:51-66` style). After the first CI run, record the share of the timeout used, and raise the timeout in the same change if any spec exceeds 60 %. Its shard placement adds to the slowest shard (shard 2 holds the longest tests), so check the shard time too.

## 8. Comparison with headless Oolite (criterion 4, D-02)

**What the container can do today** `[VERIFIED: tools/oolite-reference/README.md:194-333, 865-1029]`:
- Start in any system through a scenario save (the census route, `galaxy_id`/`system_id`). One sample is about 40 s with a cached image. The player is docked.
- A probe OXP outside the repo logs with two-argument `log(...)` and is fetched back. End with a `waitlog` sentinel.
- The AppImage's `oolite-populator.js` hash equals the checkout's (`96a734a6…`, README `:206-213`; recomputed on the checkout this session).
- The universe keeps updating while docked (`GameController.m:336-348`), so **the repopulator runs while the player is docked**. A docked session therefore samples repopulation without any flight input.

**What it cannot do:**
- No seed (time-seeded generators).
- No time acceleration: `setTimeAccelerationFactor:` is a no-op unless `OO_DEBUG_MONITOR_ENABLED` (`Universe.m:6679-6700`). The deployment build is assumed to lack it `[ASSUMED]`, so game time is about wall time, with a 0.25 s frame cap (`GameController.m:344`).
- No flying player, so no player-attack rate.
- The repopulator's own log class is off by default: `universe.populate = no` (`logcontrol.plist:475`), and `_debugR` inherits it.

**Probe design (outside the repo, `/home/opencode/oolite-probes/repop-compare/`):**
1. **First check:** `sha256sum` inside the image for `oolite-populator.js`, `oolite-priorityai.js` and `Resources/AIs/*.js`, against the checkout (`fc3fe2a7…` priorityai, `4868185c…` stationAI, `96a734a6…` populator, computed this session). Record the result, and the AppImage's own if they differ.
2. In `startUp`:
   - replace `worldScripts["oolite-populator"]._debugR` with a function that logs `REPOP <clock.seconds> <msg>`; this captures every executed branch with the game clock;
   - log `REPOP-RATES` with both `$repopulatorFrequency*` tables (exact numbers per key). **Corrected after cross-AI review round 2 (B2):** `startUp` runs before `systemWillPopulate` builds the tables (`oolite-populator.js:97`, `:232-626`), so 26-04 writes them at the first `systemWillRepopulate` call instead, and its builder wrappers log only inside that call at the outermost depth (B3);
   - `CENSUS` at load (t0), with per ship: `primaryRole`, `group.leader.primaryRole` (or the escort-group leader), `group.count`, `isStation`/`isCargo`/`isThargoid`, `bounty`, and a position class (within 30 km of the witchpoint, station, planet or none);
   - then a timer census every 60 game seconds up to `T_END` (300 s), each line stamped with `clock.seconds`, then the sentinel.
   - Log launches via `shipSpawned` if it fires for station launches; otherwise diff the census. `[ASSUMED]`: verify in a spike run.
3. Exclusions:
   - the player, `asteroid`, `buoy*`, stations;
   - thargoids, scavengers, shuttles, miners, assassins;
   - medium and heavy hunter leaders **and every ship whose group leader's primary role is `hunter-medium` or `hunter-heavy`** (their `hunter` wingmen);
   - rock hermits.
   - Count light hunters by the group leader role `hunter`.
4. Systems and samples: at least 20 runs per system, at least 2 systems: Qudira g0-s116 (anarchy, has the census probe save) and Teanrebi g0-s18 (government 7). Lave g0-s7 is optional. At `T_END = 300` s a run is about 6 min, so about 2 h per system unattended. One run at a time (README).
5. Wegolite side: a Node runner (a measure file) over epochs 1 to 20 of the same systems. Launch world with repopulation on, player parked far, the same classification at the same game times (ticks / 120). Wegolite has no docked world, which is recorded as an existing divergence.

**Thresholds (`tests/measure/oolite-comparison-thresholds.ts` or a section of `thresholds-traffic.ts`, committed in plan 01):**
- T1 rates: every kept `$repopulatorFrequency*` key logged by the probe equals `repopulatorRates` for that system within `1e-12` relative. Deterministic: any miss is a port bug under D-02.
- T2 initial composition per class (trader leaders, pirates, light hunters by leader, police incl. interceptors and patrols, escorts): `|mean_W − mean_O| ≤ 2·sqrt(s_W²/n_W + s_O²/n_O) + 1` ship.
- T3 repopulation firings per kept gate key over the session: the two-sample Poisson comparison of Oolite observed versus Wegolite observed at 99 %, plus each side against `rate × ticks` (sanity).
- T4 composition at `T_END`: the same rule as T2.
- T5 behaviour (recorded, judged loosely): the fraction of census snapshots in which a pirate has a hostile target that is a trader; the fraction of samples with at least one police ship engaged. `|Δ| ≤ 0.25`.
- Each breach is classified under D-02: a port bug (fix with a test) or another difference (report plus pending todo). Thresholds are never loosened after a run.
- Record (report in the phase dir; derived numbers only, no Oolite log committed): sample counts, game-clock durations, the excluded counts, every breach and its classification.

## 9. Folded todos

- **Safe course** (`2026-12-07-...`). Root cause `[VERIFIED: view-impl.ts:322-336 vs Universe.m:5400-5470 and OOHPVector.h:265-291]`:
  - Wegolite's `courseDirection` and `unitOr` test the *components* for zero and then divide by `Math.sqrt(x*x+y*y+z*z)`. For a vector with tiny non-zero components whose squares underflow to 0 (for example `y = 5e-324`), the length is 0 and a division gives `±Infinity` or `NaN`.
  - Oolite tests the components too (`if (outward.x || outward.y || outward.z)`), but then calls `HPvector_normal`, which returns the **zero vector** when `magnitude2 == 0.0` (`OOHPVector.h:265-271`, `:288-291`).
  - Faithful fix: after the component test, `if (mag2 === 0) return {0,0,0}` (`HPvector_normal`'s fallback), in both helpers.
  - Pin `{ seed: -348603399 }` as an example case and keep the property unseeded.
  - `view-impl.ts` is under `src/sim/world/**`, so the frozen rerun is needed after this plan.
- **Security 3** `[VERIFIED: save-controller.ts:320-361]`:
  - The overwrite path checks `ctx.runtime.testTainted` before asking (`:327-331`).
  - `writeManualSave` (`:346-361`) checks only `gameOver` and is also reached directly from `start-session.ts`.
  - Reproduce in a session-level Vitest test (open the dialog untainted, taint through a test hook, confirm, then expect `saveSkipReason === "tainted"`), then add the latch beside the `gameOver` one.
  - Browser-facing persistence code, so `verify-full` at the gate.
- **Security 5**: a guard `tests/guards/frozen-harness.test.ts`:
  - pins the SHA-256 of the comment-preserving bytes of `detectors.ts`, `detectors.test.ts`, `npc-flight.acceptance.ts`, `flight-script.ts`, `thresholds.ts` and `thresholds-collisions.ts`;
  - for `src/sim/ai/test-spawn.ts`, pins the hash of the `spawnTestFlyers` function text only (the file changed four times for unrelated hooks; moving them out would itself edit a frozen file and need a trailer);
  - the failure message names `DETECTOR_CHANGE_TRAILER` (`thresholds.ts:476-477`);
  - add `thresholds-traffic.ts` once committed;
  - a content hash works in shallow CI clones, where trailers are invisible.
- **Security 7**: one command, for example `npm run test:oolite-src` (or a compose service), that **fails** without `OOLITE_SRC` instead of skipping. It runs every file reading `OOLITE_SRC`: `tests/contract/fidelity.test.ts` (verbatim excerpts), `tests/oracles/population/population.self.test.ts`, `tests/sim/world/hash.test.ts`, `tools/ai-harness/{spike,ai-reach,ai-record,populator-record}.test.ts` and the new repopulation recorder test. Example: `docker compose run --rm -v /tmp/oolite-7437f22:/oolite -e OOLITE_SRC=/oolite test npm run test:oolite-src` (archive: `git -C /home/opencode/git/oolite archive 7437f22 src Resources | tar -x -C /tmp/oolite-7437f22`). Name it in the phase-close and milestone-close checklists.
- **Security 8**: extend `tests/guards/departure-path.test.ts` with a `store.kill(` scan.
  - Today's callers `[VERIFIED: rg this session]`: `src/sim/world/step.ts:622` (pod captured), `world.ts:1236` (`killEntity`), `debris.ts:996`, `retire.ts:56`, `kill.ts:196`, `population/spawn.ts:713` (rollback of a refused group), `combat/scoop.ts:352`.
  - Put them on an allow-list. A repopulation rollback that reuses `spawnPlannedGroups` adds none.
- **IN-02** `[VERIFIED: rg this session]`: `tests/sim/world/snapshot-codec.test.ts:4275` steps with `1 / 60`, so asserting `dt === DT` breaks a test. Take the docblock option: "`dt` must be `DT`; the tracking-curve and AI clocks count ticks of `1/TICKS_PER_SECOND`".
- **IN-05**: §6.

## 10. Milestone close-out inventory

1. **FIDELITY.md** (342 rows today; the last excerpt is `### E-384`, `FIDELITY.md:5901`). New rows:
   - the repopulator port (faithful);
   - per-roll and per-gate forked streams (divergence: statistically equal);
   - the D-01 ceiling skip (divergence, required by D-01);
   - the traffic launch queue bound 16;
   - hermit-less `_tradeStation` and `_pirateLaunch` (only the main station: faithful under Wegolite's station set, a comparison difference);
   - the shuttle and generic-traffic cut (WORLD-08b);
   - the cut gates (thargoids, medium and heavy hunters, assassins);
   - the Aegis raiders (port);
   - the g7-s162 `Infinity` smuggler gate (faithful quirk);
   - the repopulation timer (faithful: reset, not accumulate);
   - repopulation only in flight (links the existing no-world-while-docked row);
   - the witchpoint wormhole arrival effect not modelled (check whether a Phase 22 row covers it; extend or add);
   - escorts queued behind their mother at a station launch (`launchIndependentShip`), and the sunskim hull swap.
   - Close E-375 and confirm E-328.
   - Run the verbatim excerpt check through the security-7 command.
2. **Key Decisions rows** (PROJECT.md):
   - "Repopulation port (WORLD-19, Phase 26)";
   - "Repopulation ceiling (D-01)" with the soak data;
   - "Traffic acceptance scenario and thresholds";
   - "Oolite comparison result (QUAL-13)";
   - "`repop=1` test flag";
   - amend "Entity cap after the AI fight soak" and "Pods never expire" with the repopulation soak reading;
   - resolve "The main station's patrol replacement waits for Phase 26".
   - ROADMAP's "Recorded decisions this milestone changes" (`ROADMAP.md:156-163`) lists amendments for Phases 21 to 25 only. The close-out *verifies* each landed (the milestone audit checks this) and adds none for Phase 26.
3. **CHANGELOG `Unreleased`**:
   - Added: the system is repopulated every 20 s (arrivals at the witchpoint, launches from the station, pirates from the planet);
   - Added: the main station replaces a lost patrol;
   - Fixed: the rare non-finite course (internal; optional).
   - The version bump belongs to `/gsd-complete-milestone` (`package.json` is `0.9.0`).
4. **NOTICE and ASSETS**: no new asset is expected. Confirm that no Oolite output or probe is committed (the comparison report holds derived numbers only).
5. **e2e timeout margins** for the new spec (§7).
6. **Milestone audit** (`/gsd-audit-milestone`, PITFALLS m7(b)). Re-run the verifier on phases whose VERIFICATION files this phase made stale (m7(a)): Phases 22 (populator files), 25 (station responder) and 23 (departure and launch).
7. **Release gate**: `verify-full` exits 0 on the remote. The frozen 20-seed run is 21 of 21 after the last plan touching `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json`. The collisions variant is not required unless a plan touches `src/sim/combat/**` or the collision files (none planned).

## 11. Suggested plan breakdown

Legend: **[RERUN]** = touches `src/sim/world/**`, `src/sim/npc/**` or `ships-npc.json`, so the frozen 20-seed rerun goes by hand on the remote and into the SUMMARY.

| Wave | Plan | Content | Gate | RERUN |
|---|---|---|---|---|
| 1 | 26-01 Thresholds | `thresholds-traffic.ts` (traffic scenario), the comparison thresholds file, `repop-soak.measure.ts` frozen header with the ceiling rule (§5), the frozen-harness pin guard (security 5). Committed before any run (ROADMAP "First plan"). | test, lint, typecheck | no |
| 1 | 26-02 Repopulator recorder and fixtures | `populator-host.ts` and `populator-record.ts` `--repopulate`, codec and schema, recorded fixtures, self-test (§2). Tools and tests only. | test, lint, typecheck | no |
| 1 | 26-03 Folded small fixes | safe-course fix (§9), IN-02 docblock, security 8 guard | test, lint, typecheck | **yes** (view-impl.ts) |
| 1 | 26-04 Tainted manual save | security 3 reproduce and fix | verify-full (persistence) | no |
| 2 | 26-05 Rates and gate table | `repopulatorRates`, `REPOPULATOR_GATES`, `repop-streams.ts`, rates oracle replay, properties | test, lint, typecheck | **yes** |
| 3 | 26-06 Clock and incoming arrivals | `repopulate.ts`: arming, firing, gates, caps, ceiling (`REPOPULATION_ENTITY_LIMIT` = 152 provisional), wormhole placement, incoming builders incl. returning packs; gate replay against fixtures; narrow the patrol tripwire's writer rule | test, lint, typecheck | **yes** |
| 4 | 26-07 Station traffic launches | widen `pending` (snapshot v5 amendment: codec, sanitizer, hash, rejection rows), back insertion, release rebuild from (roll, gate, member), station branches of the trade builders, light hunters, police, interceptors, escorts at launch | test, lint, typecheck | **yes** |
| 5 | 26-08 Planet launches | `_repositionForLaunch`, independent pirates and packs local/outbound, Aegis raiders, planet-branch quirks | test, lint, typecheck | **yes** |
| 6 | 26-09 Patrol replacement | calm-step `launchPatrol`, patrol queue kind, manifest flip, `CUT_CALLS`, E-375/E-328, retire tripwire, close todo | test, lint, typecheck | **yes** |
| 7 | 26-10 App wiring | repopulation facts in `StepOptions` (traffic && ai), `repop=1` flag, Node twin option, audit of the existing `ai=1` specs and twins (standing re-pin approval for twin hashes if any moved), CHANGELOG | verify | no (`src/app` only) |
| 8 | 26-11 Soak and ceiling | run `repop-soak.measure.ts` on the remote, apply the pre-committed rule, commit `REPOPULATION_ENTITY_LIMIT` with data or stop for the owner (D-01), Key Decisions row, FIDELITY row | test, lint, typecheck | **yes** if the constant changes |
| 8 | 26-12 Determinism and stories | `repop-cadence.test.ts` (30/60/144), `milestone.scenario.test.ts` (three stories plus the statistical attack check) | test, lint, typecheck | no (tests only) |
| 9 | 26-13 Traffic acceptance run | `traffic-run.ts`, config and script, 20 seeds on the remote, IN-05 disposition | test, lint, typecheck | no |
| 9 | 26-14 Oolite comparison | probe (outside the repo), README section, hash check, runs, Wegolite-side runner, report, D-02 fixes or todos (a fix plan is **[RERUN]**) | — | if fixes |
| 9 | 26-15 Browser journey | `milestone-journey.spec.ts`, timeout budgets, 60 % check | verify (then CI) | no |
| 10 | 26-16 Close-out | `test:oolite-src` command (security 7), FIDELITY and excerpts, Key Decisions, CHANGELOG, NOTICE/ASSETS, final frozen run 21/21, `verify-full` remote, milestone audit | verify-full | final rerun |

Waves 3 to 6 are strictly sequential: they share `repopulate.ts`, `station-launch.ts` and the snapshot amendment. 26-03 and 26-04 touch disjoint files and can run beside 26-01 and 26-02.

## Common Pitfalls

### Pitfall 1: Outgoing pack rates and returning rates read before the remote loop
**What goes wrong:** the outgoing `pirateLight/Medium/HeavyPacks` and the incoming `*Return` rates are taken from `entryRates`, which already added the remote raids.
**Why:** the script assigns `$repopulatorFrequencyOutgoing.pirateLightPacks = pflight` at `:382` and the returns at `:405-409`, both before the loop that adds `rlight/3` (`:413-463`). JS copies numbers.
**How to avoid:** compute both snapshots explicitly in `repopulatorRates`; the rate fixtures catch it.
**Warning signs:** a fixture mismatch only in systems with a lower-government neighbour within 3.5 LY.

### Pitfall 2: Incoming courier rate with the bottleneck quirk
`$repopulatorFrequencyIncoming.traderCouriers += rate` (`:315`) never sees `couriers *= 1.5` (`:311-314`). Do not reuse `couriers`.

### Pitfall 3: Zeroing `Infinity`
plan.ts's totality rule zeroes non-finite *counts*. The repopulation gate must compare the raw double (g7-s162).

### Pitfall 4: The Z negation in the cross products
`_repositionForLaunch` uses cross products and `_wormholePos` tests `v.z < 0`. Wegolite negates Z (`layout.ts:100-103`). Port in Oolite axes and convert once; test the opposite-sides and same-side branches.

### Pitfall 5: The repopulation spills into existing specs and twins
With `traffic=1&ai=1` today, the first repopulation fires within 20 s (2,400 ticks). Gate it on `repop=1` under the hook. Under the standing approval (memory: twin hash re-pin), any production twin that moves is re-pinned once with its cause measured.

### Pitfall 6: Queue order and the shared counter
Police at the front, traffic and patrol at the back. Traffic does not raise `station.launched`; the patrol does (`defenders_launched++`, `StationEntity.m:1700`).

### Pitfall 7: The tripwire fires on the first writer (by design)
Plan 26-06 must update `tests/guards/station-patrol-tripwire.test.ts` in the same commit as the first `populator.*` write.

### Pitfall 8: The ceiling and the wreck gate (C12)
Holding the population near 152 keeps wrecks below their 128 gate in busy systems. Measure the suppressed wrecks; do not change the gate (owner decision "243 and 128").

### Pitfall 9: Headless Oolite misleads (PITFALLS:479-493)
- No seed.
- Game time is not wall time (0.25 s cap).
- Pirate hermits launch pirates in anarchies (Wegolite has none).
- Docked repopulation (Wegolite has none).
- Medium and heavy hunter wingmen carry the `hunter` role.
- The repopulator's log class is off by default.

Compare by class and rate, with thresholds first.

### Pitfall 10: Frozen files
The new scenario must not edit `FROZEN_HARNESS_FILES` or `thresholds.ts`. Plan 26-01's pin guard makes a slip fail loudly.

## Code Examples

### Arming and firing the clock (skeleton; the names `wakeTickAfter`, `forkSeed`, `PopulatorClock` are verified, the rest are proposals)
```typescript
// Source: src/sim/ai/time.ts:77 (wakeTickAfter), src/sim/rng.ts:200 (forkSeed), src/sim/world/world.ts:427 (PopulatorClock)
const REPOPULATION_INTERVAL_S = 20; // Universe.h:167 SYSTEM_REPOPULATION_INTERVAL
export function repopulate(world: World, tick: number, facts: RepopFacts | undefined): void {
  if (facts === undefined) return;                        // repopulation off: the clock stays pristine
  const clock = world.populator;
  if (clock.nextTick === 0 && clock.rolls === 0) {        // arm (Universe.m:1293/1679: randf() * 20)
    clock.nextTick = wakeTickAfter(tick, REPOPULATION_INTERVAL_S * armDraw(world.worldSeed));
    return;
  }
  if (tick < clock.nextTick) return;                      // Universe.m:6428 `next_repopulation < 0`
  const roll = clock.rolls;
  clock.rolls = Math.min(clock.rolls + 1, MAX_UINT32);
  clock.nextTick = wakeTickAfter(tick, REPOPULATION_INTERVAL_S); // Universe.m:6418 reset, not +=
  for (const gate of REPOPULATOR_GATES) evaluateGate(world, tick, facts, roll, gate);
}
```
(`world.worldSeed` stands in for however the world exposes its seed; check `World` before use `[ASSUMED]`.)

### The planet launch vector (script literal, Oolite axes)
```typescript
// Source: Resources/Scripts/oolite-populator.js:2418-2452 (pin 7437f22)
const toSun = sub(sun, planet), toStation = sub(station, planet);
let lv = dot(toSun, toStation) < 0
  ? normalize(cross(toSun, toStation))
  : scale(normalize(add(normalize(toSun), normalize(toStation))), -1);
let pos = add(planet, scale(lv, radius + 125));
for (let i = ships.length - 1; i >= 0; i -= 1) {
  const c = scale(cross(lv, randomDirection(draws)), 15000);
  lv = normalize(add(pos, c));            // position + cross, as written
  pos = add(planet, scale(lv, radius + 250));
  // position = pos; orientation = rotationTo(lv -> +Z); drift = forward * maxSpeed (setTotalVelocity, speed 0)
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Initial population only; "no repopulation" (inert table) | `systemWillRepopulate` port on the `repop` stream | Phase 26 | The system turns over; the ceiling is needed (C12) |
| Patrol launch cut (E-375) | Ported calm-step `launchPatrol` | Phase 26 | A killed patrol is replaced every 60 s while calm |
| Acceptance limited to the frozen flight-script flyers | Plus a production-AI traffic scenario with zero-fault and idle rules | Phase 26 | Closes IN-05 for the production AI |

**Deprecated/outdated:** the "Owner: Phase 26" labels in the manifest, FIDELITY E-328/E-375 and the patrol tripwire are retired in this phase.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | The deployment AppImage lacks `OO_DEBUG_MONITOR_ENABLED`, so `timeAccelerationFactor` is a no-op and game time is about wall time | §8 | If acceleration works, runs could be 16× shorter; no harm otherwise |
| A2 | `shipSpawned` (world event) fires for station-launched ships in Oolite | §8 | If not, the probe diffs censuses instead (spike run first) |
| A3 | A probe can replace `worldScripts["oolite-populator"]._debugR` at `startUp` (world scripts are mutable JS objects) | §8 | If not, ship an OXP `logcontrol.plist` enabling `universe.populate.repopulate`, which loses the game-clock stamp |
| A4 | (Corrected after review round 1, A1.) Escorts of a station-launched freighter are queued behind the mother as their own launch entries (`StationEntity.m:1283-1291`, `ShipEntity.m:1751-1752`); they are not created in flight | §1.5 | 26-09 rebuilds each entry at its release from the per-gate streams; the per-role cap census does not see queued ships in either game |
| A5 | The proposed thresholds (Welch 2-SE + 1 ship, Poisson 99 %, `|Δ| ≤ 0.25`, a 120 s starvation window, 50 % skipped gates) are reasonable | §5, §8 | They are proposals for plan 26-01; disputes go to the model consensus |
| A6 | `World` exposes the world seed for the arming fork (the name in the skeleton is illustrative) | Code Examples | A compile error only; read `world.ts` before writing |
| A7 | 5 simulated minutes per seed of traffic acceptance costs about 47 s (from the soak's ~1.3 ms per step) | §6 | Longer runs; set the horizon in plan 26-01 |

## Open Questions (RESOLVED)

1. **Placement of the repopulation call inside `stepWorld`** (before the length snapshot, as in Oolite, or after the commit). Both are deterministic. Recommendation: before, with a header note; the model consensus decides if disputed.
   - **RESOLVED (26-06):** before the length snapshot, after `repairWorldFields`, as in Oolite (`Universe.m:6427-6433`), with an exception sentence in the `stepWorld` header and a faithful FIDELITY row.
2. **Escort placement for a station-launched mother.** Read `ShipEntity.m:1532-1760` (the in-flight `setUpEscorts` path) in plan 26-07 and port as written.
   - **RESOLVED (26-09; the plan was renumbered when the station work split into the snapshot amendment, 26-07, and the queue, 26-09), corrected after cross-AI review round 1 (A1):** the populator's station launch is `launchIndependentShip:` (`StationEntity.m:1225-1295`), where the mother is docked with the station as her owner while `setUpEscorts` runs, so every escort is queued behind her (`:1283-1288`, `ShipEntity.m:1751-1752`) and counts as a traffic entry; the earlier answer (escorts set up in flight) read the engine's `launchShipWithRole:` and was wrong.
3. **Traffic scenario systems.** One anarchy (all 20 seeds) or anarchy plus safe. Recommendation: 20 seeds of g0-s166 (it exercises caps, the ceiling and planet launches), with the safe system covered by the comparison.
   - **RESOLVED (26-01), deviating from the recommendation, corrected after cross-AI review round 1 (A3):** g0-s166 (Dizaoner) is government 2, tech level 8, not an anarchy. 10 seeds of Onisqu g0-s219 (government 0, tech level 5, epochs 1 to 10; the only galaxy-0 system in the census golden's anarchy tail, and its tech level lets the Aegis raiders fire) and 10 of g0-s18 Teanrebi (epochs 1 to 10). The traffic run judges AI faults and idle fallback per ship (AI-13), and an anarchy has almost no police traffic, so police packs, interceptors and the station's patrol would barely think in an anarchy-only run; Teanrebi (government 7) exercises them, while the anarchy half keeps the caps, the ceiling and the planet launches. The comparison covers both systems statistically, which does not replace a fault check.
4. **Repopulation in production with AI off.** Production has AI on since 23.1, so repopulation follows `traffic && ai`. A repopulated inert ship is impossible anyway: `launchFromStation` refuses non-priority AI (`departure.ts:1169-1172`).
   - **RESOLVED (26-06, 26-12):** `buildStepOptions` sets the repopulation facts only when repop, traffic and the AI are all on (26-06); in ordinary play the `repop` flag follows `traffic && ai`, and only `repop=1` under `?test=1` sets it explicitly (26-12).

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Docker (local) | All tests | ✓ | 29.9.3 | — |
| `test` compose service with `tsx` | Scratch and recorder | ✓ (ran a scratch script this session) | tsx 4.23.15 | — |
| Oolite checkout `/home/opencode/git/oolite` | Recorder, excerpts | ✓ | 7437f22 (2026-11-01) | — |
| Remote test machine 192.168.178.51 | verify-full, acceptance runs, soak, Oolite reference | not probed this session | — | none; the runs wait for it |
| Oolite reference image | Comparison | not probed | 1.93.1-255 | `--no-build` after the first build |
| Remote GPU Playwright MCP | Optional UAT | not probed | — | the e2e spec in the container |

**Missing dependencies with no fallback:** none known. The remote availability is checked by the executor.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 5.1.1 (+ fast-check 4.11.0), Playwright (baked image) |
| Config file | `vitest.config.ts` (projects `unit`, `guards`, `lint-probes`), `vitest.acceptance.config.ts`, `vitest.acceptance-collisions.config.ts`, `vitest.measure.config.ts`; new `vitest.acceptance-traffic.config.ts` |
| Quick run command | `docker compose run --rm test npx vitest run <file>` |
| Full suite command | `docker compose run --rm test` (remote via wrapper), `docker compose run --rm verify` / `verify-full` (remote) |
| Manual runs (remote) | `npm run test:acceptance`, new `npm run test:acceptance:traffic`, `npx vitest run --config vitest.measure.config.ts tests/measure/repop-soak.measure.ts`, new `npm run test:oolite-src` with `OOLITE_SRC` |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| WORLD-19 | Rates equal Oolite's for every fixture system (incl. g7-s162) | oracle replay | `docker compose run --rm test npx vitest run tests/sim/world/population/repop.oracle.test.ts` | ❌ Wave 0 (26-02/26-05) |
| WORLD-19 | Gates, caps, sub-branches and builders replay the recorded draws exactly | oracle replay | same file | ❌ |
| WORLD-19 | Clock arms from the world seed, fires every 2,401 ticks, re-arms on a new world; pristine without facts | unit + property | `... tests/sim/world/population/repopulate.test.ts` | ❌ |
| WORLD-19 | Ceiling skips whole groups, never queues; per-role caps | unit + property | same | ❌ |
| WORLD-19 | Planet launch geometry (both branches) | unit | `... tests/sim/world/population/launch.test.ts` | ❌ |
| WORLD-19 | Traffic queue widen-only amendment (codec, sanitizer, hash, rejection rows) | unit | `... tests/sim/world/snapshot-codec.test.ts`, `sanitize.test.ts` | ✅ (extend) |
| WORLD-19 | Patrol replaced while calm, one at a time, counter shared, ceiling respected | unit + oracle | `... tests/sim/world/station-responder.test.ts` | ✅ (extend; `CUT_CALLS`) |
| WORLD-19 | Soak: ceiling rule and cost | measure (manual, remote) | `vitest.measure.config.ts tests/measure/repop-soak.measure.ts` | ❌ |
| AI-13 | Reachability manifest statuses held to the port | guard | `docker compose run --rm test npx vitest run tests/guards/ai-reachability.test.ts` | ✅ |
| AI-13 | Zero `aiFaulted` (incl. `idleFallback`), pending wake, idle window, tree coverage over 20 seeds | acceptance (manual) | `npm run test:acceptance:traffic` | ❌ |
| QUAL-12 | Equal hashes at 30, 60 and 144 Hz with traffic, combat and repopulation | scenario | `... tests/sim/world/population/repop-cadence.test.ts` | ❌ |
| QUAL-12 | Frozen run 21/21 | acceptance (manual) | `npm run test:acceptance` (remote) | ✅ |
| QUAL-12 | Frozen files unchanged | guard | `... tests/guards/frozen-harness.test.ts` | ❌ |
| QUAL-13 | Pirates attack, bounty and scoop, offender and police | scenario | `... tests/sim/ai/scenarios/milestone.scenario.test.ts` | ❌ |
| QUAL-13 | Whole story in the browser | e2e | `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/milestone-journey.spec.ts"` | ❌ |
| QUAL-13 | Comparison against headless Oolite | manual measurement | `tools/oolite-reference/run-remote.sh --steps ... --addons <probe>` + Wegolite runner | ❌ |
| folded | safe-course seed case | unit | `... tests/sim/world/view-facts.property.test.ts` | ✅ (extend) |
| folded | tainted manual save refused | unit (session) | `... tests/app/session/<save-controller test>` | ❌/extend |
| folded | `store.kill(` allow-list | guard | `... tests/guards/departure-path.test.ts` | ✅ (extend) |

### Sampling Rate
- **Per task commit:** the targeted file(s) above, plus `docker compose run --rm lint` and `typecheck`.
- **Per wave merge:** the full Vitest suite on the remote. The frozen 20-seed run after each [RERUN] plan.
- **Phase gate:** `verify-full` on the remote exits 0; frozen run 21/21; traffic run green; `test:oolite-src` green.

### Wave 0 Gaps
- [ ] `tests/acceptance/thresholds-traffic.ts`, `vitest.acceptance-traffic.config.ts`, comparison thresholds, `tests/measure/repop-soak.measure.ts` header (plan 26-01, before any run)
- [ ] `tests/guards/frozen-harness.test.ts` (security 5)
- [ ] `tests/oracles/population/repop/` fixtures + codec + self-test (plan 26-02)
- [ ] `repop.oracle.test.ts`, `repopulate.test.ts`, `launch.test.ts`, `repop-cadence.test.ts`, `milestone.scenario.test.ts`, `milestone-journey.spec.ts`

## Security Domain

`security_enforcement` is on (`.planning/config.json:50`, `"security_enforcement": true`).

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | static client, no accounts |
| V3 Session Management | no | — |
| V4 Access Control | partly | Test hooks only under `?test=1`; tainted sessions never save (security 3) |
| V5 Input Validation | yes | The snapshot codec's strict parser and sanitizer for the widened `pending` record (widen-only, rejection rows); totality properties for every new sim function |
| V6 Cryptography | no | SHA-256 for pinning only (Node `crypto` in tests and tools) |
| V10 Malicious code / supply chain | yes | `node:vm` runs only the digest-pinned Oolite script (`PopulatorPinError`); harness isolation guard; `check:dist` keeps the harness out of `dist`; no new packages |
| V14 Configuration | yes | Remote containers `--network none` (oolite-reference); Oolite output never committed (licence) |

### Known Threat Patterns

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| A crafted snapshot with a huge or malformed traffic queue | Tampering / DoS | Format bound in `limits.ts`, strict parser, sanitizer keeps the lowest N, hash covers it |
| Unbounded spawning from a bad rate (NaN, Infinity) | DoS | Gate fires at most once per gate per tick; per-role caps; global ceiling; group sizes clamped by builders |
| A tampered Oolite checkout producing fixtures | Tampering | SHA-256 digest pin before `runInContext`; positive `timeout` on every vm entry |
| A test-hook change saved into a real save | Tampering | `testTainted` latch in `writeManualSave` (security 3) |
| Frozen acceptance harness silently edited | Repudiation | Content-hash guard (security 5) |

## Sources

### Primary (HIGH confidence, read this session)
- `/home/opencode/git/oolite` @ 7437f22:
  - `Resources/Scripts/oolite-populator.js` :225-627 (rates), :1027-1307 (repopulator), :1383-1979 (builders), :2144-2159 (`_debugR`), :2348-2452 (wormhole, `_addShips`/`_addGroup`, `_repositionForLaunch`), :2639-2737 (launch pickers);
  - `src/Core/Universe.m` :1293, :1679, :6410-6433, :5379-5470, :6679-6700;
  - `Universe.h` :156-167;
  - `GameController.m` :336-348;
  - `StationEntity.m` :1255-1292, :1664-1733;
  - `ShipEntity.m` :1365-1378, :11168-11171;
  - `OOJSShip.m` :1738-1742;
  - `OOVector.m` :76-87;
  - `OOHPVector.h` :265-291;
  - `oolite-priorityai.js` :3851-3878;
  - `Resources/AIs/oolite-stationAI.js` :30-72;
  - `logcontrol.plist` :475-477;
  - `autoAImap.plist` :24-40.
- Wegolite:
  - `src/sim/world/population/{plan,table,streams,spawn,traders,pirates,kit}.ts`;
  - `src/sim/world/{world,step,departure,station-launch,station-responder,limits,ids,debris,view-impl,layout}.ts`;
  - `src/sim/{rng,step}.ts`, `src/sim/ai/time.ts`, `src/sim/events.ts`;
  - `src/app/session/{traffic,save-controller}.ts`;
  - `tests/acceptance/*`, `tests/measure/soak.measure.ts`, `tests/guards/{station-patrol-tripwire,ai-reachability,departure-path}.test.ts`;
  - `tests/sim/ai/scenarios/fight-twin.scenario.test.ts`, `tests/sim/world/population/cadence.test.ts`;
  - `tools/ai-harness/{populator-record,populator-host}.ts`, `tools/oolite-reference/README.md`;
  - `.planning/{PROJECT,ROADMAP,REQUIREMENTS,STATE}.md`, `.planning/research/PITFALLS.md`, the todos named in CONTEXT.
- Scratch measurement: isolated systems over 2,048 (`/tmp/claude-1027/s/234518162634/scratchpad/p26-research/locals.ts`, run in the `test` container).

### Secondary (MEDIUM confidence)
- PITFALLS.md "How comparing against headless Oolite can mislead" (project research, 2026-11-25).

### Tertiary (LOW confidence)
- Assumptions A1 to A7 above.

## Metadata

**Confidence breakdown:**
- Repopulator port (flow, rates, caps, timer, placement): HIGH. Every line was read from the pinned checkout, and the in-repo hooks were read.
- Architecture (streams, queue widening, ceiling site): HIGH for the existing seams; MEDIUM for the new queue design (a proposal).
- Acceptance and comparison design: MEDIUM. The thresholds are proposals, and the probe behaviour is unverified (A1 to A3).
- Pitfalls: HIGH (each traced to script lines).

**Research date:** 2026-12-10
**Valid until:** 2027-01-09 (stable: pinned Oolite and an in-repo codebase)

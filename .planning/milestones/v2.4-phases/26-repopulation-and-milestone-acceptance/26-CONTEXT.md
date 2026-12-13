# Phase 26: Repopulation and Milestone Acceptance - Context

**Gathered:** 2026-12-10
**Status:** Ready for planning

<domain>
## Phase Boundary

This phase keeps the system alive and bounded for as long as the player flies. It ports Oolite's repopulator,
`systemWillRepopulate` (`oolite-populator.js:1027`): every 20 s it adds witchpoint arrivals, station launches and
the pirates that launch from the planet, at Oolite's rates and under Oolite's per-role caps. The draws come from
the world's forked `repop` stream.

It also proves the milestone's acceptance end to end:
- in an anarchy, pirates attack the player unprompted;
- a destroyed pirate pays its bounty and leaves cargo to scoop;
- firing on a clean trader makes the player an Offender and brings the police;
- determinism holds at 30, 60 and 144 Hz with full traffic;
- a new 20-seed traffic acceptance scenario runs against thresholds committed first;
- traffic composition and behaviour rates are compared with headless Oolite;
- `verify-full` exits 0 on the remote machine, and every divergence of the milestone has its FIDELITY row.

Requirements: WORLD-19, AI-13, QUAL-12, QUAL-13. The milestone close-out work is folded in (ROADMAP "Implied work").

New capabilities stay out. Missiles, asteroids, scavengers, the faithful docking queue (WORLD-13) and the flown
docking computer belong to later milestones.

</domain>

<decisions>
## Implementation Decisions

"D-NN" is a decision of this phase. "D1" to "D13" are the owner's milestone decisions of 2026-11-25 (ROADMAP.md,
REQUIREMENTS.md "Scope decisions").

### Inherited (binding, not re-decided)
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

### Behaviour when the system is full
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

### Differences found by the comparison with headless Oolite
- **D-02: Clear port bugs are fixed in this phase. Every other difference is recorded and becomes a todo** (owner,
  2026-12-10).
  - The comparison's thresholds are committed before the first run (ROADMAP "First plan").
  - A difference beyond the thresholds that traces to a clear error in the port is fixed here, with a test. Examples:
    a wrong rate, a missing role, a misread cap.
  - Any other difference goes into the comparison report and a pending todo, and the phase is not widened for it.
    Examples: sampling noise, a cut ship class, a Wegolite stand-in.
  - The thresholds are not loosened after a run to make it pass.

### The isolated system's outgoing smugglers
- **D-03: The outgoing smuggler rate is 0 in a system with no systems in range, a recorded divergence for an upstream
  bug** (owner asked for a model vote, 2026-12-10; Claude Opus B high, Sonnet B medium, Haiku A medium with B
  "reasonable"; vote in `.review-diagnostics/20261210-smuggler-vote/`).
  - Oolite computes `$repopulatorFrequencyOutgoing.traderSmugglers = (20/(10+techlevel*5)) / locals.length`
    (`oolite-populator.js:326-327`) with no guard. In the one isolated system of the eight galaxies, g7-s162,
    `locals.length` is 0 and the rate is `+Infinity`, so `Math.random() < Infinity` launches a smuggler on every
    20 s tick. Each one's destination falls back to its own system (`_nearbySystem`, `:2488-2491`).
  - The division spreads a per-destination rate (comment at `:322-323`). Every other trader flow in that system is
    a sum over `locals` and is 0, and the thargoid rate guards the same divisor (`:606`). So the Infinity is an
    oversight, not a design.
  - Wegolite uses rate 0 when `locals.length` is 0. Every other rate, including any other non-finite value, is
    compared as Oolite computes it (research Pitfall 3). The rate fixtures and replays pin both the g7-s162 rate
    (0 in Wegolite, `+Infinity` recorded from Oolite) and the FIDELITY row that names the difference.
  - Smugglers launch through `_tradeStation(false)` (`:2656-2680`): a random launch-ready station with NPC traffic
    and a neutral, GalCop or chaotic allegiance, falling back to the main station. In Wegolite only the main station
    exists.

### Folded Todos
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

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase scope and requirements
- `.planning/ROADMAP.md` § "Phase 26: Repopulation and Milestone Acceptance": goal, criteria, scope note, implied work,
  pitfalls, decisions to settle.
- `.planning/REQUIREMENTS.md`: WORLD-19, AI-13, QUAL-12, QUAL-13, and the "Scope decisions" D1 to D13.
- `.planning/PROJECT.md` Key Decisions: "Initial population port (WORLD-08, Phase 22)"; "World group bound 256 and
  group pruning (D-11)"; "Entity cap after the AI fight soak"; "NPCs fire in ordinary play through the priority AI
  (Phase 23.1)"; "The main station's patrol replacement waits for Phase 26 (D-02, Phase 25)".
- `.planning/research/PITFALLS.md` § "How comparing against headless Oolite can mislead" (line 479), plus C12, M5, M8,
  M10 and m7.
- `FIDELITY.md`: every divergence row of v2.4, and the rows this phase opens or closes.

### Oolite (checkout `/home/opencode/git/oolite`, pin 7437f22; never fetched over the network)
- `Resources/Scripts/oolite-populator.js`:
  - `systemWillRepopulate` (`:1027` onward), with the per-role caps;
  - `_pirateLaunch` (`:2683`), `_hunterLaunch` (`:2702`), `_addShips` and `_addGroup` (`:2359-2414`);
  - `_repositionForLaunch` (`:2416-2452`);
  - the `$repopulatorFrequency*` set-up in the planning half.
- `Resources/AIs/oolite-stationAI.js` and `Resources/Scripts/oolite-priorityai.js`:
  `behaviourStationLaunchPatrol` (`:3851-3878`).
- `src/Core/Entities/StationEntity.m`: `launchPatrol` (`:1664-1712`).

### Wegolite code and tooling
- `src/sim/world/population/` (`plan.ts`, `spawn.ts`, `streams.ts`, `table.ts`, `pirates.ts`, `kit.ts`): the initial
  populator to extend.
- `src/sim/world/world.ts`: `PopulatorClock`. `src/sim/rng.ts`: the `repop` stream (code 8).
- `src/sim/world/limits.ts`: `POPULATION_ENTITY_LIMIT` (152) and its debris reserve. `src/sim/world/ids.ts`:
  `MAX_ENTITIES`.
- `src/sim/world/departure.ts`: `launchFromStation`.
- `tests/acceptance/`: the frozen run, its thresholds and detectors, and the collisions-on variant. The new traffic
  scenario goes in its own file beside them.
- `tests/guards/station-patrol-tripwire.test.ts`, `tests/guards/ai-reachability.test.ts`.
- `tools/oolite-reference/` (README, `run-remote.sh`): the headless Oolite container on the remote machine.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **Initial populator** (`src/sim/world/population/*`). It already builds every kept role's group from forked streams
  and notes the repopulator's outbound and return branches as Phase 26 work (`pirates.ts:365`, `kit.ts:296`).
- **`PopulatorClock`** (`nextTick`, `rolls`). It is hashed, snapshotted and restored, but has no writer yet. The patrol
  tripwire fails on the first writer outside the sanitiser, codec and creation code, so the plan that adds the writer
  updates or retires that guard.
- **`launchFromStation`** and the station launch counter from Phase 25 (D-01), for the outgoing station traffic and
  the patrol.
- **The acceptance harness.** Its 20-seed runner and detectors are the pattern for the new traffic scenario, which
  keeps its own thresholds file.

### Established Patterns
- Thresholds and fixtures are committed before the run they judge, and re-pins go to model consensus.
- Entity budget: `POPULATION_ENTITY_LIMIT = MAX_ENTITIES - POPULATION_DEBRIS_RESERVE` (152), and the Phase 22 census
  showed that no committed system reaches it. The D-01 ceiling is the repopulation counterpart, set from the soak.

### Integration Points
- The world step calls the repopulator on the 20 s game-clock tick, only in flight.
- A Continue or arrival re-arms the clock from the world seed (scope note).
- The F7 threat-level todo reads the same population rates later; it is not in scope.

</code_context>

<specifics>
## Specific Ideas

- The owner wants nothing to vanish from the player's space to make room (D-01). A full system shows fewer new
  arrivals, never ships or pods disappearing.

</specifics>

<deferred>
## Deferred Ideas

### Reviewed todos, not folded (bucket: can wait)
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

</deferred>

---

*Phase: 26-repopulation-and-milestone-acceptance*
*Context gathered: 2026-12-10*

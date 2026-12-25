# Phase 34: Snapshot v7, Save v8 and Content - Context

**Gathered:** 2026-12-23
**Status:** Ready for planning

<domain>
## Phase Boundary

Phase 34 creates the data shape of milestone v2.6 once, and changes nothing in play:

- one world snapshot bump (v6 to v7) with every new hashed field of the milestone, omitted from the hash while pristine;
- one save bump (format 7 to 8) with at most four typed pylons, and a refund per missile;
- the two missile models, their textures and the exhaust texture, vendored and compiled, and three new facts (`has_ecm`, the missile launch position, `exhaust`) on the NPC records that author them;
- tests for the three gaps of the v2.5 audit.

A world that uses none of the new fields hashes exactly as before. No NPC holds a missile, the F3 list is unchanged, and nothing launches a missile.

Requirements: FOUND-23, DATA-19, QUAL-20.

</domain>

<decisions>
## Implementation Decisions

### Re-pin authority
- **D-01:** The standing re-pin approval of v2.5 extends to all of milestone v2.6, Phases 34 to 42 (owner, 2026-12-23). It covers the pins of the PROJECT.md rows "Standing re-pin approval for v2.5" and "Phase 30 extends the standing re-pin approval":
  - the tick-parity twin hash and its browser twin in `tests/e2e/combat.spec.ts`, the matching kill-twin assertions, and the combat and debris goldens;
  - `POPULATED_AI_HASH` and `REPOP_HASH` with their browser copies, `PLAIN_HASH`, and the four `worldHash` values of `tests/app/session/flight-start-parity.test.ts`.

  Two conditions: the cause is measured and is an intended effect of the plan, and Node and the browser give the same new value. A pin without a browser copy needs the stricter form instead: the complete input of `hashWorld` is compared before and after, and every changed field is accounted for. Each re-pin is recorded in the plan SUMMARY as owner-sanctioned, with a comment in the file naming the plan. Still the owner's: frozen thresholds and detectors, the inert-world epoch 1-20 pin, and any move with an unexplained cause.
- **D-02:** In Phase 34 itself no golden, flight pin or twin hash may move. A move is a defect to fix; D-01 gives no licence here (success criterion 2).

### Frozen acceptance files: the one batched approval
- **D-03:** The owner approved three edits to the acceptance checks in one request (2026-12-23). A commit that changes a pinned text carries `Detector-change-approved-by-owner: 2026-12-23 <reason>` and updates the pin in `tests/guards/frozen-harness.test.ts`:
  1. a destruction class of its own for a ship killed by a missile blast, with its evidence rule, in the long runs (`tests/measure/soak.measure.ts` and its copy in `tests/measure/repop-soak.measure.ts`, plus `tests/measure/repop-soak-rules.ts` if the rule has to live there). Without it such kills land in class 5, "unattributed", which must be 0;
  2. a floor on missiles launched in the traffic run (`tests/acceptance/thresholds-traffic.ts`, `traffic-run.ts` and `traffic.traffic.ts`, as far as needed), so that the run cannot pass without a missile;
  3. new rules for the companion ejection run (`tests/measure/ejection-soak-rules.ts`: the docked floor, the worlds, the number of placed capsules), and pins for its rules file and its two run files.
- **D-04:** Limits of D-03. The numbers are fixed and committed before the first run with missiles, and are never changed because a run failed. The approval covers these three edits only; anything else in a pinned text goes to the owner separately. No existing threshold is loosened, except that the companion's docked floor is redesigned as its todo describes.
- **D-05:** Phase 34 records the approval and names the plan that owes each edit. The edits land with their consumers, before the NPC switch-on of Phase 38. The companion rules come in a commit of their own (QUAL-19).

### Repopulation ceiling
- **D-06:** A live missile counts toward `REPOPULATION_ENTITY_LIMIT` (152) like every other live entity (owner, 2026-12-23). `hasRoomFor` (`src/sim/world/population/repop-room.ts`) stays as it is, and so does R7 of the traffic run, whose pinned `occupiedRoom` counts every live entity. The known cost: a big fight in the busiest systems may refuse a few more arrivals. Phase 38 measures the refused groups before and after the switch-on and reports to the owner if they rise noticeably.

### Acceptance reruns
- **D-07:** Carried forward from Phase 27 (D-03 there): the 20-seed, collisions and traffic runs go on the remote twice, once after the snapshot bump and once after the catalogue change, so that a move points at its cause. The companion ejection run goes once, at the end; it is expected to miss `placedDocked` and nothing else, with final hashes `869269d6` (Dizaoner) and `68b4c193` (Lave).
- **D-08:** The final v2.5 runs at `11668ea3` may serve as the baseline: `src/`, `tests/acceptance/` and `tests/helpers/` have not changed since. The condition is that their saved outputs hold per-seed results that can be compared, not only "passed". Otherwise the first plan runs all three at the starting commit.

### Settled by the roadmap, the research and earlier decisions (do not reopen)
- **D-09:** The field set of v7 is `.planning/research/ARCHITECTURE.md` section 7.1 plus the player's state named in success criterion 1. Every new field is in the codec (entity and world fields), the sanitizer, the limits and the hash. New segments go after the existing ones. No entity id, lock, target memory or missile in flight is ever saved.
- **D-10:** The rack is a compact ordered list of at most four typed entries, not four slots with gaps: `fireMissile` closes the gap in flight (`PlayerEntity.m:5264, 10399`). This settles the difference between ARCHITECTURE 6.2 (slots) and FEATURES in favour of SUMMARY.md, "Disagreements". An NPC's load is an ordered typed list too, never a count.
- **D-11:** A missile is kind `"missile"` with `CLASS_MISSILE` and has a catalogue of its own (`ships-missiles.json`); it does not join `NPC_SHIP_KEYS`, which stays at 31 records.
- **D-12:** A save of version 7 is refused through the existing path: `parseSave` returns `corrupt`, boot backs it up once, and the title shows "Your saved game was made by an older version of Wegolite or is damaged, so it can't be continued." No migration and no new text.
- **D-13:** `EQ_HARDENED_MISSILE` is valid in a saved rack from this phase on, but goes on sale at F3 only in Phase 37.
- **D-14:** The missile models and the exhaust texture never enter the first-load path. They follow the background prefetch while docked (Phase 27 D-05). Phase 34 compiles them and asserts in `budget.spec.ts` that a cold start requests none of them; the prefetch itself is built with its first consumer.

### Process steps and multi-rule decisions
- **D-15 [informational]:** Standing in every phase: the by-hand acceptance reruns go into the plan SUMMARY (todo `2026-11-16-phase-14-review-followups`), and new browser specs follow the 60 % rule (todo `2026-11-16-ci-e2e-timeout-margins`). `verify-full` on the remote at the phase gate, `npm run test:oolite-src` at the close, and a draft pull request open from this phase on.
- **D-16 [informational]:** No separate phase research: the roadmap marks this phase "none; standard patterns, skip research-phase", and the milestone research covers it.

### Claude's Discretion
- **The populator oracle.** Recommended: the missile and E.C.M. awards take append-only tags of their own in `src/sim/world/population/streams.ts` (next code 14), so no other ship of a system moves, and the recorded population fixtures are not re-recorded in this phase. The fixture schema already has a `missiles` draw site and records the cut writes (`tests/oracles/population/schema.ts`). The planner checks whether those records are enough for the comparison that Phase 38 owes. The recorder's stub gives every ship plain `EQ_MISSILE` at the start (`tools/ai-harness/populator-host.ts:435`), so the choice between the two types (`ShipEntity.m:3433-3487`) is not in them. This is a test decision: open points go to the model consensus, not to the owner.
- The bounds of every new field, in `src/sim/world/limits.ts` only, including the lower bound of the player's fuel accumulator for the injectors.
- The names and codes of the reserved random purposes: append-only, stateless, never the `combat` stream of a ship.
- The compiled form of `has_ecm` (a probability rolled once per ship), the launch position and `exhaust`, behind the strict schema. `missile_role` and `missile_load_time` are refused if a record authors them.
- The plan split, inside the roadmap's suggested first plan.
- The form of the two tables for Phase 35 (every site that compares `kind`; every consumer of the blast) and of the v2.6 seams guard.

### Folded Todos
- `2026-12-22-v2.5-test-gaps.md` (QUAL-20): three behaviours that no test would catch if they broke: an eject with a rescued crew aboard, the way from a real abandonment to the pay, and the destination of a relaunched capsule. `TIMEOUT_MS` of `tests/sim/world/ai-cadence.test.ts` goes from 120 s to 240 s first. The smaller optional items of the todo stay optional.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Scope and requirements
- `.planning/ROADMAP.md` § v2.6 (owner decisions in force, ordering rules) and § Phase 34 (success criteria, scope note, gate, pitfalls).
- `.planning/REQUIREMENTS.md`: FOUND-23, DATA-19, QUAL-20; "Scope decisions" S1-S7; "Todo triage".
- `.planning/PROJECT.md` Key Decisions: "World snapshot version 6", "Standing re-pin approval for v2.5", "Phase 30 extends the standing re-pin approval", "Pre-release format rule", "Repopulation ceiling (D-01, Phase 26)". Phase 34 adds the rows for v7, format 8 and D-01, D-03 and D-06 above.
- `AGENTS.md`: Docker-only gates, acceptance reruns, frozen thresholds, licensing.

### Research
- `.planning/research/SUMMARY.md`: "Disagreements Between the Research Files" (what is settled) and Phase 34.
- `.planning/research/ARCHITECTURE.md` §2.6 (the `kind` sites), §3.2 (the blast's consumers), §6 (player state), §7 (snapshot v7, save v8), §8.1 (NPC loads), §8.2 (the tripwire, condition by condition).
- `.planning/research/STACK.md`: assets to vendor, missile records, files to change in the content build, NPC keys not compiled yet, exhaust values.
- `.planning/research/PITFALLS.md`: pitfalls 1, 2, 3, 5, 9, 10, 11 and 13.

### Precedent
- `.planning/milestones/v2.5-phases/27-snapshot-v6-and-content/27-CONTEXT.md` and its plans: the single-bump pattern and the two acceptance rounds.
- `.planning/milestones/v2.5-phases/33-milestone-acceptance/33-RUNS.md` § Final runs: the baseline candidate and the companion run's known miss.
- `.planning/todos/pending/2026-12-22-v2.5-test-gaps.md` and `.planning/todos/pending/2026-12-22-companion-run-docked-floor.md`.
- `docs/PERFORMANCE.md` § first load: the 9,437,184-byte ceiling and the capsule's lazy loading.
- `FIDELITY.md`: E-17 and E-18 (missile removal and cap), E-194 (NPC missile load), E-341 (supplies).

### Oolite reference (behaviour from the checkout, data from the vendored copy)
- `/home/opencode/git/oolite/Resources/Config/shipdata.plist`: 2053-2084 (hardened missile), 2680-2721 (standard missile), and `has_ecm`, `missile_launch_position` and `exhaust` per ship.
- `/home/opencode/git/oolite/Resources/Models/oolite_missile.dat`, `oolite_missile_hardhead.dat`; `/home/opencode/git/oolite/Resources/Textures/oolite_missile_diffuse.png`, `oolite_missile_hardhead_diffuse.png`, `oolite-exhaust-blur.png`. Not the legacy `missile.dat` and `missile.png`.
- `/home/opencode/git/oolite/src/Core/Entities/ShipEntity.m:3433-3492` (the choice of a missile type) and `/home/opencode/git/oolite/Resources/Scripts/oolite-populator.js:2301-2319` (`_setMissiles`).
- `scripts/vendor-oolite.sh`, `third_party/oolite/CHECKSUMS.sha256`, `ASSETS.md`, `NOTICE`.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/sim/world/snapshot.ts:178` (`WORLD_SNAPSHOT_VERSION = 6`), `serialize.ts` (pristine-omit segments), `sanitize.ts`, `limits.ts`: the places every new field goes through.
- `src/sim/world/pod-fit.ts`: the stateless one-roll-per-ship pattern for `has_ecm`.
- `src/sim/world/population/streams.ts`: append-only tags; the last code is 13 (`sunskim`).
- `tests/guards/v25-seams-tripwire.test.ts`: the model for a v2.6 seams guard that names the owing phase.
- `src/ui/title.ts` and `index.html` (`#title-incompatible`): the refusal notice, already there.

### Established Patterns
- The player's fuel accumulator is printed as `facc:` only while not 0 (`src/sim/combat/state.ts:631`). New player combat segments go after the last one.
- `parseSave` (`src/persistence/save.ts`) refuses older versions as `corrupt`; `RETIRED_COUNT_KEYS` (`:332`) keeps count items out of `equipment`; `MAX_SAVE_CHARS` is sized from the schema maxima and has to be measured again.
- An item is on F3 only in the phase that gives it an effect (`src/sim/player/outfitting.ts`).

### Integration Points
- Consumers of the missile count: `src/sim/player/outfitting.ts` (purchase, removal refund `missiles * missilePrice`), `src/app/session/station-controller.ts` (`missilePrice` in `fitContext`), `src/ui/station-model.ts`, `src/app/probe.ts`, `src/sim/sim.ts:724`, `src/persistence/autosave.ts`, `src/persistence/save.ts`.
- `tests/guards/npc-missiles-tripwire.test.ts`: conditions (b) and (f) are amended here, and (a) if the snapshot or hash code reads `missiles` by name. `D29_MISSILE_TERM` stays until Phase 38.
- `aiWorldTwin` (`tests/helpers/ai-world.ts`) is pinned and passes a fixed list of inputs, so missile facts must arrive through `AiStepContent` (`src/app/session/step-options.ts`).
- Content build: `tools/oolite-ingest/convert/{dat,glb,textures,npc-ships}.ts`, `tools/oolite-ingest/generate.ts`, `src/content/schemas/ship-npc.ts`, `src/app/npc-models.ts`.

</code_context>

<specifics>
## Specific Ideas

- The owner took the recommended option on all three questions. None of them asks for a change the player sees in this phase.

</specifics>

<deferred>
## Deferred Ideas

None: the discussion stayed within the phase.

### Reviewed Todos (not folded)
All 70 pending todos were triaged for the milestone on 2026-12-23, one line each with its reason, in `.planning/REQUIREMENTS.md` § "Todo triage". That triage holds for this phase; the entries that touch it:

- **Must include:** `2026-12-22-v2.5-test-gaps` (folded above). As process: `2026-11-16-phase-14-review-followups` and `2026-11-16-ci-e2e-timeout-margins`; both stay pending.
- **Worth including:** none beyond the milestone's own list.
- **Can wait, placed in a later phase of v2.6:** `2026-11-26-npc-variant-family-instancing` (35, re-measure only), `2026-12-22-new-ship-destination-default` (35, check only), `2026-12-07-target-lost-on-destroyed-or-vanished-lock` and `2026-12-17-lt-bar-colours` (36), `2026-11-25-missiles-and-ecm` and `2026-12-22-companion-run-docked-floor` (38; D-03 gives the approval), `2026-12-01-ship-exhaust-plumes` (41; Phase 34 only vendors the texture and compiles `exhaust`), `2026-12-16-repop-soak-contact-class` (before a rerun of the repopulation soak).
- **Can wait, outside v2.6:** every other pending todo, for the reason given in that list. The energy unit, the Integrated Targeting System and the cascade mine (`2026-12-23-*`) are deferred by the owner's decisions S1, S2 and S6.

</deferred>

---

*Phase: 34-snapshot-v7-save-v8-and-content*
*Context gathered: 2026-12-23*

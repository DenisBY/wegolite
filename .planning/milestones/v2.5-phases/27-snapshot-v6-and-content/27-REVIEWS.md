---
phase: 27
reviewers: [fable, opus, subq, deepseek, step5, muse, nemotron]
reviewed_at: 2026-12-13T17:40:00Z
plans_reviewed: [27-01-PLAN.md, 27-02-PLAN.md, 27-03-PLAN.md, 27-04-PLAN.md, 27-05-PLAN.md, 27-06-PLAN.md, 27-07-PLAN.md, 27-08-PLAN.md, 27-09-PLAN.md, 27-10-PLAN.md]
models:
  fable: "claude-fable-5-2 (Agent subagent)"
  opus: "claude-opus-5-5 (Agent subagent)"
  subq: "opencode-go/subq-savant-1.4-free"
  deepseek: "opencode-go/deepseek-v4.1-flash"
  step5: "nvidia/stepfun-ai/step-5-preview (reasoning=high)"
  muse: "opencode-go/muse-ember-1.1-free"
  nemotron: "nvidia/nvidia/nemotron-3-ultra-550b-a55b (reasoning=high)"
model_sources:
  fable: "orchestrator"
  opus: "orchestrator"
  subq: "orchestrator"
  deepseek: "orchestrator"
  step5: "orchestrator"
  muse: "orchestrator"
  nemotron: "orchestrator"
---

# Phase 27 — Cross-AI plan review, round 1 (plans at c24152b0)

<!-- gsd:plan-revision-conflicts:begin -->
## Plan-Revision Conflicts
<!-- gsd:plan-revision-conflicts:end -->

Reviewers: fable, opus, subq-savant-1.4, deepseek-v4.1-flash, step-5-preview (#high), muse-ember-1.1,
nemotron-3-ultra (#high). Nemotron printed a full report but failed the runner's end-marker check (`### FINDINGS: 10`).
Raw reports: `.review-diagnostics/20261213-round1/` (untracked). Brief: the same neutral brief for every reviewer,
reading the plans at c24152b0 against the source and the Oolite checkout.

Verdicts: fable BLOCKING (1 HIGH), subq BLOCKING (2 HIGH, both in 27-05), step-5 NON-BLOCKING with one HIGH it asks to settle before 27-02, nemotron
BLOCKING (rejected below), opus, deepseek and muse NON-BLOCKING.

**Orchestrator verdict: BLOCKING.** The orchestrator read the cited source for every item below before triage;
an item marked "unconfirmed" was not traced to the end. No reviewer found a step that moves a behaviour hash,
golden, flight pin or twin hash: the pristine-omit design, the D-07 accumulator move, the `inj:` text and the
Oolite constants were confirmed independently by fable, opus, step-5, deepseek and muse.

## Actionable findings (incorporate each, or record a disposition in the plan)

### HIGH

1. **The v6 field set has no per-ship NPC heat insulation, and AI-16 needs one (27-02 / 27-05, FOUND-21)** —
   step-5; supporting evidence from deepseek (MEDIUM: `AiShipKind` carries no insulation, `src/sim/npc/stats.ts`).
   Oolite keeps `heat_insulation` per ship and writes it at run time from three sources besides shipdata:
   the populator sets 6 on sun-skimming traders and their escorts (`oolite-populator.js:1467-1473`), escorts
   inherit the mother's value when it is higher (`ShipEntity.m:1759-1760`), and station defenders inherit the
   station's (`StationEntity.m:1355-1356`). Wegolite's initial populator cuts the `heatInsulation` write today
   because "no entity field" exists (`.planning/PROJECT.md:384`, the WORLD-08 row). AI-16 (owner decision S7)
   brings NPC sun-skimming and NPC heat into Phase 30, where a sun-skimming trader without insulation 6 would
   burn at the sun. The insulation therefore becomes behaviour-bearing entity state in Phase 30, which is exactly
   the second bump FOUND-21 forbids (`.planning/ROADMAP.md:153`: a field found missing later is an owner
   amendment). Confirmed by the orchestrator in the Oolite source and PROJECT.md.
   Fix: add an entity `heatInsulation` (pristine = the record's compiled `heatInsulation`, omitted from the hash
   while equal to it; bound in `limits.ts`; sanitiser; codec) to 27-02 or 27-03, or record in a Key Decisions
   row why it can be derived without state (it cannot be re-derived for an escort whose mother is gone) and
   which FIDELITY row covers the cut. The compiled record value lands in 27-07, so the pristine reference must
   tolerate the field arriving before the compile (default 1.0, as `ShipEntity.m:697` for a ship without a heat
   shield).
2. **Five tests pin the 29-record NPC catalogue and none is in 27-08's `files_modified`** — fable; opus found the
   same class of defect in a sixth file. Confirmed:
   - `tests/sim/ai/test-spawn.test.ts:874-875` (length 29);
   - `tests/sim/npc/step-integration.test.ts:291` (the exact key list of the 29 kinds);
   - `tests/sim/world/debris.test.ts:920-963` (per-key `N_ALLOYS` table, length 29);
   - `tests/sim/world/population/debris-reserve.test.ts:141-142` (29);
   - `tests/e2e/anarchy.spec.ts:233,237,312` (29; outside the fast gate, so it first fails in 27-10's
     `verify-full`, a plan that forbids edits under `tests/`);
   - opus: `tools/oolite-ingest/convert/ships.test.ts:244-252` checks `VENDORED_MODEL_FILES`
     (`tools/oolite-ingest/convert/ships.ts:60`) against `MODEL_SOURCE_FILES` and pins length 38; adding
     `oolite_escape_capsule.dat` makes it 39. Neither file is in 27-08.
   27-08 cannot meet its own criterion "the remote full test run exits 0" as written.
   Fix: add the six files to 27-08 Task 1 with the expected changes (`N_ALLOYS` rows from the two masses, 31
   records, 39 model files), run the anarchy spec on the remote in 27-08 beside the budget and traffic specs, and
   record that the debris-reserve worst case is unchanged (fable, unconfirmed: if it moved,
   `POPULATION_DEBRIS_RESERVE` would have to move, which D-02 forbids).
3. **27-05 breaks typecheck and the full suite in files it does not list** — subq (both HIGH); fable (the second,
   MEDIUM). Confirmed:
   - Widening `PlayerDeathCause.damage` to `DamageKind` fails typecheck: `src/app/probe.ts:560` declares
     `cause: { damage: "laser" | "scrape"; culprit?: string }` and `src/app/session/probe-publisher.ts:503-511`
     assigns `deathCause.damage` into it. Task 2 runs `typecheck` (`27-05-PLAN.md:169,177`).
   - `tests/app/session/step-options.test.ts` builds a profile from a local six-key `F3_KEYS` (`:75-83`) and
     expects its damageable items to equal the whole `DAMAGEABLE_EQUIPMENT_KEYS` (`:258-270`); with seven keys it
     fails. Precedent a4606c37 touched this file.
   Fix: add the three files to 27-05 (widen the probe type to `DamageKind`; give the test the new keys or derive
   its key list), and check `tests/ui/station-outfitting.test.ts:473-488` (fable, unconfirmed).

### MEDIUM

4. **27-07 Task 1 runs the vendor script before the ASSETS.md rows exist** — fable, opus, deepseek, muse.
   `scripts/vendor-oolite.sh:505-535` writes CHECKSUMS, then exits 1 with "no ASSETS.md row for …" before it fills
   the hash cells; its header (`:36-43`) forbids a typed provenance hash, yet step 4 (`27-07-PLAN.md:114`) copies
   "the sha256 from CHECKSUMS" by hand. Fix: add the four ASSETS rows (and the NOTICE paragraph) first with a
   placeholder hash cell, then run the script, which fills the cells, then prettier (precedent 78ba476d).
5. **`src/content/generated/manifest.json` is missing from 27-07 and 27-09** — fable. The manifest records size
   and sha256 of `ships-npc.json`, `ships-client.json` and `explosions.json` (`manifest.json:1015,1030,1045`).
   27-07 (`:159`, `:202`) and 27-09 (`:113`) allow only the named generated files to change and stop otherwise:
   a certain false stop. (27-08 does list it.) Fix: add `manifest.json` to both plans' files and allowed diffs.
6. **The capsule authors `explosion_type`, and two tests and the renderer assume it is null everywhere (27-08)** —
   fable. `shipdata.plist:2096` (`oolite-builtin-slowcloud`, `fastspark`, `flash`); `explosionTypeExtra`
   compiles it; `tools/oolite-ingest/convert/npc-ships.test.ts:1362-1366` and
   `tests/content/ships-npc.test.ts:304` assert null for every record; `src/render/bodies/explosions.ts:11` and
   `src/content/schemas/explosion.ts:8` document the invariant. Fix: state the capsule's compiled
   `explosionType` in 27-08's behaviour list, update the two tests, and either add a FIDELITY row plus a tripwire
   on the first consumer of a non-null `explosionType`, or record it as a named Phase 32 hand-off.
7. **Retitling PROJECT.md row 381 breaks four FIDELITY quotes, not two (27-07)** — fable, muse. Rows
   `FIDELITY.md:238,239,240,353` quote "NPCs carry no missiles and no escape pod in v2.4", and the contract test
   requires every quoted title to exist in PROJECT.md (`tests/contract/fidelity.test.ts:405-409`). The new title
   also reads as if missiles arrive in Phase 32 (they are out of v2.5). Fix: keep row 381's title and add a new
   Key Decisions row for the compile that E-195 and E-196 quote, or list all four FIDELITY rows in the task.
8. **The doppelganger's GLB is undecided or mis-justified (27-08)** — fable (LOW, unconfirmed), deepseek, step-5.
   `EMITTED_ENTRIES` already maps `"cobra3.glb": ["cobra3-player"]` (`tools/oolite-ingest/convert/glb.ts:141-147`);
   the plan's reason for a second GLB ("one GLB per record", `27-08-PLAN.md:145`) misstates the rule (one owner
   per GLB row). A second Cobra GLB duplicates a model and material set in the prefetch, may double the texture
   references (`textures.ts:278`, `textures.test.ts:235-242`), and the atlas path (`atlas.ts`, `atlas.test.ts`) is
   not in the plan. Fix: decide whether `cobra3-player` reuses `cobra3.glb` or gets its own file, with the reason,
   and list the atlas and texture-test effects.
9. **27-04's sanitiser behaviour and hash-path claims are wrong** — opus, muse, deepseek. `repaired()`
   (`src/sim/combat/state.ts:265-277`) clamps a finite out-of-range value to the bound and uses the fallback only
   for a non-finite one; `27-04-PLAN.md:116,123` say an above-bound value becomes 0. And `hashWorld` calls
   `serializeFlight` before any flight repair (`src/sim/world/serialize.ts:473`); `sanitizeFlightState` runs only
   in `stepFlight` (`src/sim/flight/step.ts:213`), so "repaired before stepping or hashing" (`27-04-PLAN.md:31,210`)
   is false for the flight line (deepseek notes the same for entity fields, an existing design). Fix: correct the
   behaviour list and threat text; make the tests assert clamping.
10. **No tripwire for the first consumer of the two new damageable keys (27-05)** — fable, step-5. The in-use guard
    pins only `EQ_GAL_DRIVE` and the ANA (`tests/guards/damaged-equipment-in-use.test.ts:63-66`); Oolite's damaged
    heat shield stops protecting (`oolite-equipment-control.js:236-239`). Fix: add a rule to 27-05's seams
    tripwire: a non-comment `EQ_HEAT_SHIELD` or `EQ_ESCAPE_POD` read outside `outfitting.ts`, `world/ids.ts` and
    `world/view-impl.ts` names the damaged-item clause.
11. **27-10's expected set of changed content goldens comes from the executors' SUMMARYs** — fable, deepseek.
    `27-10-PLAN.md:95`. Fix: pin the expected set in the plan (`ships-npc.json`, `ships.json`, `ships-hulls.json`,
    `ship-bounds.json`, `explosions.json`) and compare with `comm`.
12. **The traffic-off capsule assertion in 27-09 cannot fail on its own** — deepseek, step-5, muse. The existing
    check already forbids every NPC asset path, built from every record (`tests/e2e/budget.spec.ts:127-147,463-486`).
    Fix: keep it as a named, documented case of the existing check, or drop it; do not present it as the D-05
    guard.
13. **The escape-pod mode tripwire omits the simulation step (27-04)** — deepseek, step-5 (LOW). `stepSim` calls
    `stepFlight` for every mode except `"dead"` (`src/sim/sim.ts:151`). Fix: name `stepSim`/`stepFlight` and
    `tests/guards/dead-mode-gates.test.ts` in the tripwire message.
14. **Crew `legalStatus` bounded by `MAX_BOUNTY` (27-02)** — step-5. `src/sim/world/limits.ts:205-213` documents
    `MAX_BOUNTY` as the `Entity.bounty` bound. Fix: name a crew legal-status bound (or state why the bounty bound
    applies) in `limits.ts`.

15. **Player-side fields get no codec, while ROADMAP success criterion 1 says the snapshot carries them "in its
    codec, sanitiser and hash"** — subq. `27-02-PLAN.md:89` versus `.planning/ROADMAP.md:210`. The plans' reading is
    sensible (no in-flight player state is serialised; saves refuse every mode but docked,
    `src/persistence/autosave.ts:96-103`), but the verifier will check the criterion as written. Fix: record the
    interpretation in a Key Decisions row or amend the criterion's wording, so the phase verifier does not fail it.

### LOW

16. **The starting-tree guards trip on Phase 28 commits** — fable, opus, muse, step-5, deepseek.
    `27-01-PLAN.md:107-108` stops on any change under `src tests tools public scripts third_party`; 27-06
    (`:88`) diffs from `c91d835f` over `public` and others. Phase 28 runs beside this phase. Fix: scope both to the
    sim, content and ingest paths, or diff the Phase 27 commit range only.
17. **`src/sim/cadence.test.ts` carries no pinned literal** — fable, opus. `27-01-PLAN.md:110-111` says the
    inventory covers it. Fix: say the cadence test is checked by running it.
18. **Baseline gaps (27-01)** — fable: the oracle fixtures (`tests/oracles/**/fixtures`,
    `tests/fixtures/oolite-reference/*.json`) are not checksummed although 27-03 forbids editing them; deepseek:
    the literal inventory sees only quoted lower-case 8-hex literals in `.ts` under `tests` and `src`.
    Fix: add a third checksum file for the fixtures; widen or document the inventory's reach.
19. **No full Vitest run of the merged wave-3 tree before round 1 (27-06)** — fable. Fix: make step 0 a remote
    `docker compose run --rm test` on the merged HEAD.
20. **`heat_insulation` inventory in 27-07 `read_first` is wrong** — fable, opus, step-5, muse. It is also authored
    by alloy 0.2 (`shipdata.plist:181`), barrel 0.3 (`:611`) and the cinders 10000 (`:1175-1197`); "boulder (3) and
    asteroid (5)" are those insulation values, and no `has_escape_pod` above 1 exists (the CONTEXT's "counts 3
    and 5" should be corrected too). Also decide whether `positiveExtra` rounds to float32 like `fuzzyExtra`
    (Oolite reads a GLfloat, `ShipEntity.m:697`) — opus, step-5.
21. **`doppelgangerId` outlives the world (27-04)** — opus. It lives in `FlightState` across hyperspace; nothing
    clears it at a world boundary and `tests/guards/entity-id-scope.test.ts` does not name it. Fix: a sentence or
    tripwire line for Phase 31.
22. **Player accumulator lower bound** — opus. Oolite can leave the player's `fuel_accumulator` below 0 at fuel 0
    (`PlayerEntity.m:2775-2778,2801-2808`). Fix: note it on the bound for CBT-21.
23. **27-02 states 27-03 does not touch `limits.ts`** — fable. 27-03 adds `NPC_START_FUEL_ACCUMULATOR` there
    (`27-03-PLAN.md:8,145`). Fix: declare it in 27-02 or drop the sentence.
24. **27-05 tripwire rule (c) must match the `forkSeed(..., "<purpose>")` call shape** — fable. `"crew"` becomes an
    ordinary key literal after 27-02 (as `"eject"` is both a purpose and an input action).
25. **`PlayerDeathCause` and the game-over text** — opus, deepseek, muse. `src/ui/game-over.ts:110-123` maps every
    non-laser cause to "Collided with"; collapsing planet and sun into `"stellar"` means Phase 29 must branch on
    the culprit to name planet or sun (DEATH-03). Fix: name `causeLine` in the seams tripwire.
26. **Hand-offs to state in the plans** — deepseek: `cobra3-player` compiles `has_escape_pod` 0.95 from
    `oolite_template_cobra3` (`shipdata.plist:1306`), so Phase 32's abandonment must not eject from the player's
    abandoned hull; the capsule's `oolite-shuttleAI.js` without a ported tree is a traffic R1 trigger until Phase
    32; `hulk` in Oolite also drops the crew, switches to `nullAI`, sets `CLASS_CARGO` and leaves the group
    (`ShipEntity.m:10839`). Muse: `selfDestructTick` is absolute at 120 ticks/s. Step-5: the pod-copy sites that
    would drop a crew (`src/sim/world/npc-hold.ts:87`, `src/sim/combat/internal-damage.ts:190`).
27. **Document fixes** — opus: CONTEXT says ships-client/ships-hulls hold `cobra3-player` (they hold
    `oolite_template_cobra3-player` with aliases); ROADMAP line 166 says `oolite-comparison-thresholds.ts` is
    revised, while CONTEXT and the plans correctly leave it unchanged (`EXCLUDED_ROLES` already excludes the
    capsule, `:164-182`). Muse/deepseek: acceptance criteria hard-code `c91d835f` and `07c3e97b` positions
    (row 381 only; row 382 is equally load-bearing).

28. **Minor test and reference fixes (subq)** — the temperature property at `27-02-PLAN.md:153` needs
    `noNaN: true` (as `tests/sim/world/v5-hash.test.ts:481-483`); several `read_first` line numbers in 27-03 are stale
    (`requireFiniteEntity` is `snapshot.ts:528`, `snapshotEntity` 672, `parseEntity` 2066); 27-03 calls the injector
    roll "the existing inj fork", but the populator rolls the `injector` tag of the population stream
    (`src/sim/world/population/streams.ts:50`); the mode tripwire should also name `stepSim`'s world-step gate
    (`src/sim/sim.ts:213`), or the world freezes during the escape sequence; 27-06 step 5 should blame the whole
    wave 3, not "the bump".

## Rejected (read in the source by the orchestrator)

- **Nemotron, "27-07 build fails on boulder/asteroid `has_escape_pod` counts 3 and 5" (HIGH).** Those are
  `heat_insulation` values; stock `has_escape_pod` is only yes, no, 0.25, 0.75, 0.85 and 0.95 (fable, opus,
  step-5 confirm), all inside `fuzzyExtra`'s 0..1.
- **Nemotron, "`MAX_FUEL_ACCUMULATOR` rename misses `sanitize.ts`" (HIGH).** `sanitize.ts` is in 27-03's file list
  and the action updates every importer; a task split is not a compile failure.
- **Nemotron, "`equipmentAllowLists` forward-compatibility hole" (HIGH).** The plan itself identifies and handles
  the save allow-list; Nemotron's own text says so.
- **Muse, "no escape-sequence timer field" (MEDIUM).** Oolite ends the ride on `shot_time`, zeroed at launch
  (`PlayerEntity.m:2678`); Wegolite's hashed combat `shotTicks` saturates at 100 s, so a 10 s ride needs no new
  field (fable and opus traced it). Phase 31 must zero it at ejection; that is a Phase 31 step, not a field.
- **Step-5, "the injector oracle harness is not in 27-03" (MEDIUM).** `tests/oracles/npc/injector/` validates
  fixture JSON only and maps nothing onto an `Entity`; the populator `injector` hits are draft booleans
  (`population/kit.ts:635`, `traders.ts:436`, `pirates.ts:301,390`), not the entity field.
- **Deepseek, "the one-ulp case proves the wrong thing" (MEDIUM).** The case exists to prove the omission is an
  exact compare (segment present at 60 + 1 ulp); it does not claim numeric resolution. Kept as a note for Phase 30.

## Consensus Summary

### Agreed Strengths
- Every reviewer that traced it found the bump hash-safe: new segments append after `lights`
  (`src/sim/world/serialize.ts:273-276`), `inj:` prints exactly when injectors exist, the combat and flight lines
  stay pristine-omitted, and the snapshot version never enters the hash (`serialize.ts:467-505`).
- Oolite facts confirmed by several reviewers: `ship_temperature = SHIP_MIN_CABIN_TEMP` (`ShipEntity.m:209`),
  NPC accumulator 1.0 (`:557`) and player 0.0 (`PlayerEntity.m:1885`), the 65-pod cap and `setHulk`
  (`ShipEntity.m:10821-10838`), the `heat_insulation` default (`:697`), `kMesosphere` and the 500 m shell.
- The wave order and the two acceptance rounds (after the bump, after the catalogue) isolate causes; RNG codes
  16-19 are free; the new records cannot move a weighted role pick.

### Agreed Concerns
- 27-07's vendor-script order (five reviewers).
- Unlisted files that break the gates: 27-05's `step-options.test.ts` (fable, subq) and the probe type (subq).
- Unlisted tests and generated files in the catalogue plans: the 29-record pins, `ships.test.ts` 38,
  `manifest.json` (fable, subq), the null `explosionType` invariant (fable, opus, subq; one pattern: downstream
  consumers missed).
- The doppelganger GLB decision (fable, deepseek, step-5).
- The redundant budget assertion (deepseek, step-5, muse); the SUMMARY-defined golden set in 27-10 (fable,
  deepseek); the Phase 28 path guards (five reviewers); the wrong `heat_insulation` inventory (four reviewers).

### Divergent Views
- Severity of the catalogue-pin defect: fable HIGH (27-08 cannot pass its own gate), opus and muse MEDIUM.
  The orchestrator keeps HIGH: as written, the plan stops or deviates.
- Per-ship heat insulation: only step-5 raised it as HIGH; deepseek saw the record side (`AiShipKind`) only. The
  orchestrator confirmed it in Oolite and PROJECT.md:384 and keeps it HIGH, because AI-16 (S7) makes it
  behaviour-bearing state in Phase 30.
- The escape timer: muse MEDIUM, fable and opus "sufficient"; rejected above.

## Round 2 — narrow re-review of the replan (c66f7845..a81aba44)

Reviewers: fable, opus, subq, deepseek, step-5 (#high), muse, nemotron (#high). Raw reports:
`.review-diagnostics/20261213-round2/` (untracked). Verdicts: all seven NON-BLOCKING except nemotron's one HIGH
(R2-3, downgraded below). Every reviewer confirmed that items 1-28 are fixed or soundly dispositioned, that the
`Entity.heatInsulation` design (constant pristine 1) moves nothing in Phase 27 and lets Phase 30 write the
populator's 6 and the escort and station inheritance without another field. The orchestrator read the cited
source for every item below.

**Orchestrator verdict: NON-BLOCKING; fix R2-1 to R2-4 before execution.**

### MEDIUM

- **R2-1. More catalogue pins that 27-08 does not name (residue of item 2)** — fable, opus, deepseek, subq, step-5.
  Confirmed: `tools/oolite-ingest/convert/ship-mass.test.ts:183-186` ("the 32 vendored meshes", meshes must equal
  `HULL_MASSES`, which has no capsule row; also `:246-254`, `:195-198`); `tools/oolite-ingest/convert/texture-encode.test.ts:340-343`
  (41 normal / 32 specular become 42 / 33); `tests/content/ships-npc.test.ts:806-807` (weaponFacings-15 count 14 becomes
  16: `cobra3-player` from `oolite_template_cobra3`, the capsule by `DEFAULT_WEAPON_FACINGS`); `tests/sim/ai/test-spawn.test.ts:953`
  (`.slice(0, 29)` silently skips the two new ring ships); `tools/oolite-ingest/convert/ships.test.ts:167-180` (explicit
  sorted list of usable vendored entries); stale "29" text in `tests/sim/world/debris.test.ts:920,962`,
  `src/sim/ai/test-spawn.ts:380`, `src/sim/world/limits.ts:391`, `src/app/npc-models.ts:37`. Task 1's own verify fails
  on the first three. Fix: name each with its new value (the capsule's hull mass derived independently, never from
  the test's output), and give Task 1 the same permission-and-stop clause as Task 2.
- **R2-2. "Owner-approved" is claimed for the FOUND-21 amendment but no owner approval exists** — fable, opus.
  The owner gave no ruling on the heat-insulation field. None is needed: `ROADMAP.md:153` governs fields found missing
  after Phase 27, and the owner's standing alpha rule (2026-12-06) needs no owner checkpoint on snapshot and save field
  lists. The field was added by the orchestrator's ruling on REVIEWS round 1 item 1. Fix: remove "owner-approved" from
  every plan, the ROADMAP plan list and the PROJECT.md amendment text; record the ruling as a CONTEXT decision (D-14,
  "orchestrator ruling under the owner's standing alpha rule, REVIEWS round 1 item 1, 2026-12-13").
- **R2-3. 27-08's Task 1 commit leaves the full suite red until Task 2** — nemotron (HIGH), opus and step-5 (LOW);
  fable judged it acceptable inside one plan. Downgraded to MEDIUM: one executor runs both commits in a wave of its own,
  but a red commit breaks bisect and an interruption between the tasks leaves `main` red. Fix: the catalogue compile
  and every pin update land in one commit (D-12 allows extra files in the compile commit), or Task 1 does not commit
  and Task 2 commits both.
- **R2-4. `ship-bounds.json` cannot change, yet 27-08 tells the executor to update it and 27-10 pins it as changed** —
  deepseek. Confirmed: the golden holds only `cobra3` and `coriolis` (read by `glb.test.ts:112`, `dock-port.test.ts:259`).
  Fix: drop it from 27-08's update instruction and from 27-10's expected-changed set (pin it as expected unchanged).

### LOW

- **R2-5.** `mkdir -p /tmp/oolite-7437f22 /tmp/wegolite-27-facts` before the 27-08 export and recorder runs (fable,
  deepseek, subq).
- **R2-6.** 27-07 Task 2: name the four refusal guards revised in the compile commit (`tests/content/ships-npc.test.ts:206`,
  `:720-721`, `tools/oolite-ingest/convert/npc-ships.test.ts:1882`), with what each becomes (fable).
- **R2-7.** PROJECT.md row 382 and FIDELITY E-196 stay stale from 27-02 to 27-07: move the entity half of the
  amendment into 27-02 Task 3, or state why the row stays true until 27-07 (fable).
- **R2-8.** `heatInsulation` doc: debris and cargo keep the pristine 1; the wreck's Oolite 1e7 (`Universe.m:5515`) stays the
  constant in `src/sim/world/debris.ts:337-339` unless Phase 30 decides otherwise (fable, opus).
- **R2-9.** 27-02 Task 3 also amends `ROADMAP.md:159` (the AI-16 field list) and rewords or hands off
  `src/sim/ai/priority/conditions-route.ts:230-231` ("no NPC heat insulation") (opus).
- **R2-10.** 27-03 and 27-06 checks key on commit-subject scopes that the history does not use consistently; use a
  recorded HEAD and `git diff --quiet`, or the catalogue markers (opus).
- **R2-11.** 27-02 says "no spawn path passes a value in Phase 27", but 27-08's capsule-records test passes the record's 1:
  say "no production spawn path" (subq).
- **R2-12.** 27-08 Task 2: `cobra3-player` becomes an alias of the existing Cobra hull, not a new hull entry (step-5 N2);
  cross-reference `DEFAULT_HEAT_INSULATION` and `PLAYER_HEAT_INSULATION` (`src/sim/combat/constants.ts:184`) in the docs
  (step-5 N4).

### Rejected

- **Nemotron: 27-08 and 27-09 both edit `src/content/schemas/explosion.ts`.** The plans run in sequential waves (6, 7);
  27-09 edits the post-27-08 file by construction.
- **Nemotron: 27-03 may not see `NPC_START_FUEL_ACCUMULATOR`.** 27-02 completes (wave 2) before wave 3 starts.

## Round 3 — narrow re-review of the round-2 revision (5a11fe9c..dbab92e3)

Reviewers: fable, opus, subq, deepseek, step-5 (#high), muse, nemotron (#high; it reached a verdict, "no blocking
defects", but printed no end marker). Raw reports: `.review-diagnostics/20261213-round3/` (untracked). All seven
NON-BLOCKING; every reviewer confirmed R2-1 to R2-12 fixed (opus: R2-3 undermined by R3-1). The orchestrator read the
cited source for every item below.

**Orchestrator verdict: NON-BLOCKING; the round converges. Fix R3-1 and R3-2 before execution; the rest are LOW.**

### MEDIUM

- **R3-1. 27-08 Tasks 1 and 2 carry `tdd="true"`, so the executor makes RED and GREEN commits** — opus. Confirmed:
  `27-08-PLAN.md:162,295`; `~/.claude/gsd-core/workflows/execute-plan.md:240` commits a TDD task, and
  `~/.claude/gsd-core/references/tdd.md` makes the RED commit a failing test. That breaks "no commit of this plan leaves
  the full suite red" (R2-3), and the file-list check cannot see an earlier commit. Fix: drop `tdd="true"` from both
  tasks (or keep RED evidence uncommitted), record the start HEAD, and assert that only the combined commit touches the
  catalogue paths since it.
- **R3-2. The stale-count truth is wider than its gate** — subq (MEDIUM), fable, step-5, opus (LOW). The truth "every
  comment or test name that counts the catalogue as 29 now counts 31" (`27-08-PLAN.md:73`) also covers sites the plan
  keeps on purpose (`tests/e2e/budget.spec.ts:462`, 27-09's; history notes at `src/sim/world/populate.ts:205`,
  `tests/app/asset-cache-npc.test.ts:90`), while the gate (`:287`) misses live sites: `tests/app/session/traffic.test.ts:80,188`
  (test names), `:602-603` (doc), `tests/sim/ai/test-spawn.test.ts:871`, `tools/oolite-ingest/convert/ship-hulls.test.ts:128`,
  `tools/oolite-ingest/convert/npc-ships.test.ts:253`, `tools/oolite-ingest/convert/ships.test.ts:251`,
  `tools/oolite-ingest/convert/ship-mass.test.ts:96-97`, `tests/e2e/anarchy.spec.ts:12,226`. Fix: scope the truth to the
  sites this plan edits, name budget.spec.ts as 27-09's and the history notes as kept, name the missed sites with their
  new values (20 hulls, 32 keys, 31 records, 33 meshes), and add their patterns to the gate.

### LOW

- **R3-3.** 27-06's truth (`:27`) gives the client capsule to 27-08; it is 27-09's (opus, subq, deepseek, muse, step-5).
- **R3-4.** 27-03's acceptance reads the start hash from `/tmp/wegolite-27-03.start`; read it from the 27-03 SUMMARY so a
  later verifier can run it (fable, opus, deepseek, muse).
- **R3-5.** CONTEXT D-14 cites the owner's standing alpha rule, which no repository file records. Record it in the same
  commit as a Key Decisions row: owner, 2026-11-16 (pre-release, no players; old saves, snapshot and golden formats may
  break when the work needs it; Oolite fidelity still decides behaviour) and owner, 2026-12-06 ("change the save format as
  needed": the fields, bounds and layout of a save or snapshot bump are technical decisions and need no owner checkpoint;
  owner questions stay for player-visible behaviour and fidelity) (fable, deepseek).
- **R3-6.** 27-08 Task 1's `cobra3.glb` byte-identity check (`:239`) keys on the last commit touching `ships-npc.json`, which
  is 27-07's while Task 1 makes no commit: move it to Task 2 (opus, subq).
- **R3-7.** 27-08: a failure found by the remote full run after the combined commit is fixed by amending that unpushed
  commit and rerunning, so the "no red commit" truth holds (opus).
- **R3-8.** 27-02: cite `PLAYER_HEAT_INSULATION` by name and file, not `constants.ts:184-185`, because Task 3 moves the
  line (opus).
- **R3-9.** 27-08 Task 1 step 5a: say that the capsule's `WORKED_EXAMPLES` octree counts and radius come from the same `/tmp`
  scratch script (`buildOctree`), and that the independent check is the float64 sum plus the hand-checked radius
  (about 5.85338); the 1e-6 tolerance on a depth-4 mesh is unconfirmed until run (fable).
- **R3-10.** 27-08: a stale `.slice(0, 29)` skips the last two ring ships (`viper-interceptor`, `viper-pursuit`), not the new
  ones (deepseek).
- **R3-11.** 27-08: gate the alpha count 33, the texture closure 129 and the usable-list insertion, not only
  `toHaveLength(42)` (step-5).
- **R3-12.** 27-08 Task 3 records the new anarchy-spike counts in its SUMMARY, and 27-09 Task 2 adds a dated
  `docs/PERFORMANCE.md` row for them, as for the first-load numbers (step-5).

### Rejected

- **Muse: the R2-2 ledger row still contains the quoted term "owner-approved".** The ledger quotes the concern it closes;
  no normative text carries the term.

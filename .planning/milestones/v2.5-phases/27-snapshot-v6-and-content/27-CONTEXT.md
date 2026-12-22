# Phase 27: Snapshot v6 and Content - Context

**Gathered:** 2026-12-13
**Status:** Ready for planning

<domain>
## Phase Boundary

Phase 27 adds, in one world snapshot bump from v5 to v6, every new hashed field that milestone v2.5 needs. The fields are the NPC cabin temperature, the hulk state of an abandoned ship, the escape-pod counts, the capsule crew, the player's fuel-skim accumulator and cabin heat inputs, and `FlightMode "escapePod"`. Each field is in the codec, the sanitiser and the hash, and is omitted from the hash while pristine.

The phase also compiles the content the milestone needs:

- the escape capsule's model and three textures, vendored from the local Oolite checkout;
- the capsule record in the client and NPC catalogues;
- `has_escape_pod` and `heat_insulation` on every NPC record;
- a spawnable player Cobra Mk III record (the doppelganger of Phase 31);
- `oolite-wreckage-explosion` for Phase 29.

It builds the shared seams with pin tests and no ordinary-play consumer:

- the widened `HitRecord.kind` (`"stellar"`, `"heat"`), `PlayerDeathCause` and `docked.via`;
- the reserved stateless RNG purposes;
- `ATMOSPHERE_DEPTH` moved into a sim module that the renderer imports;
- `EQ_HEAT_SHIELD` and `EQ_ESCAPE_POD` in the single-instance, damageable and save sets.

Nothing plays differently. A world that uses none of the new fields hashes exactly as before, at 30, 60 and 144 Hz. Every golden, flight pin and twin hash is unchanged. The 20-seed, collisions and traffic acceptance runs give the same results. No NPC ejects, no cabin heats, and the F3 sale list is unchanged.

Requirements: FOUND-21, DATA-10. Phase 28 (render-only) may run beside this phase.

</domain>

<decisions>
## Implementation Decisions

### Hash re-pin authority (asked once for the milestone, as the roadmap requires)
- **D-01:** The standing re-pin approval of v2.4 (Phase 21 D-04) extends to all of milestone v2.5, Phases 27 to 33. An executor may re-pin, without a checkpoint, the tick-parity twin hash (`tests/app/session/tick-parity.test.ts`), its browser twin (`tests/e2e/combat.spec.ts`), the matching kill-twin assertions, and the combat and debris goldens. Two conditions apply:
  1. The cause is measured and is an intended effect of the plan.
  2. Node and the browser produce the same new value.

  Each re-pin is recorded in the plan SUMMARY as owner-sanctioned, with a comment in each file naming the plan. Three things still need the owner: the frozen acceptance thresholds and detectors (the `Detector-change-approved-by-owner` trailer), the inert-world epoch 1-20 pin, and any hash move with an unexplained cause. Later phases need not ask again.
- **D-02:** In Phase 27 itself, any golden, pin or twin-hash move fails success criterion 2. The bump and the catalogue change must move nothing, so D-01 gives no licence to re-pin in this phase. A move here is a defect to find and fix, not to re-pin.

### Acceptance reruns
- **D-03:** All three acceptance runs (20-seed `npm run test:acceptance`, collisions `npm run test:acceptance:collisions`, traffic `npm run test:acceptance:traffic`) run on the remote twice, as the roadmap says: once after the v6 bump lands and once after the catalogue change lands. Each run must give the same results as the baseline. Two rounds were chosen so that a move points straight at its cause (about 1.5 h of remote time in total).
- **D-04:** The baseline comes from the phase's first plan (the roadmap's "measure and pin before any change"). `git diff c1fe4d92 HEAD -- src/sim src/content` is empty, and `tests/acceptance` differs only by the R1 fault-site text (0b540529). So the 26.1-16 runs at `c1fe4d92` may serve as the baseline if that SUMMARY records per-seed results that can be compared, not only "passed". Otherwise the first plan runs all three at the starting commit and records the per-seed results.

### Escape capsule model loading
- **D-05:** The capsule model and its three textures (about 3.7 MB) never enter the first-load path. The first-load headroom is about 0.5 MB under the 9,437,184-byte ceiling (`docs/PERFORMANCE.md`).
  - With traffic on, the capsule joins the background NPC prefetch from the first docked frame, as every catalogue hull does (Phase 21 D-07).
  - With traffic off, the capsule is prefetched in the background while docked only when the player owns `EQ_ESCAPE_POD`. A player without the pod never downloads it. This follows the lazy Dodecahedron and Icosahedron pattern (plan 22.1-11).

  The simulation never waits on or reads model loading. Phase 27 compiles the capsule and keeps both first-load ceilings green. The traffic-off "owns a pod" trigger has no consumer until Phase 31 and is built there, but `budget.spec.ts` must assert in Phase 27 that no capsule asset is requested in a traffic-off cold start.

### Settled by the roadmap and research (recorded so nobody reopens them)
- **D-06:** One `WORLD_SNAPSHOT_VERSION` bump, 5 to 6 (`src/sim/world/snapshot.ts:155`), with pristine-omit segments in the entity hash line, following the Phase 15 v4 and Phase 21 v5 pattern. Later v2.5 phases add no field. No save format bump, because saves stay docked-only (format 7).
- **D-07:** The NPC fuel accumulator leaves `InjectorState` and becomes one accumulator per ship, as Oolite keeps it. It starts at 1.0 for an NPC (`ShipEntity.m:557`) and at 0.0 for the player (`PlayerEntity.m:1885`). The player field is named so that a later player-injector port (CBT-21) shares it. A ship that prints `inj:` today must print the same text after the move, and a ship without injectors and at its pristine value prints nothing new.
- **D-08:** An NPC escape capsule is an entity of kind `"ship"` with role `escape-capsule`, scan class `CLASS_CARGO`, pod commodity `slaves` and amount 1. No new `EntityKind` is added.
- **D-09:** The doppelganger uses its own compiled record of the player's Cobra Mk III (Oolite's `cobra3-player`), not `cobra3-trader`. It is spawnable through `spawnEntity` and is never drawn by the populator. It is compiled by the content build, never hand-edited.
- **D-10:** `EQ_HEAT_SHIELD` and `EQ_ESCAPE_POD` join the single-instance, damageable and save sets in Oolite's `equipment.plist` order. They are not yet in `VISIBLE_EQUIPMENT_KEYS`: the F3 sale comes in Phases 30 and 31.
- **D-11:** `ATMOSPHERE_DEPTH` (500 m, the shell) moves from `src/render/bodies/atmosphere.ts` into a sim module that the renderer imports. The friction height is Oolite's 5,000 m (`kMesosphere = 10 × ATMOSPHERE_DEPTH`), not the 500 m shell.
- **D-12:** The guards that forbid the capsule, and FIDELITY E-195 (`has_escape_pod` not compiled) and E-196 (NPC cabin temperature and `heat_insulation` not compiled), are revised by a recorded decision in the same commit as the compile. They are rewritten to "compiled, no ordinary-play consumer until Phase 30 or 32" rather than silently deleted.

### Claude's Discretion
- The exact bounds of every new field, in `src/sim/world/limits.ts` only (a roadmap "decision to settle").
- How `has_escape_pod` is compiled. Oolite reads it twice: as a fuzzy boolean at setup (`ShipEntity.m:340`) and as an unsigned pod count at launch (`:10821`). `shipdata.plist` authors `yes`/`no` and the probabilities 0.25, 0.75, 0.85 and 0.95; no value above 1 exists (the 3 and 5 an earlier reading took for pod counts are the `heat_insulation` values of the boulder and the asteroid; corrected after REVIEWS item 20). The compiled form must keep both readings. The fitting roll follows the stateless `npcHasScoop` pattern, so the pristine pod state is the roll and prints nothing. Phase 32 verifies the integer reading.
- How `heat_insulation` is compiled (Oolite's default and the authored values), behind the strict schema and the golden.
- The plan split, inside the roadmap's fixed first plan (the baseline of D-04) and the two acceptance rounds of D-03.
- The names and codes of the reserved RNG purposes (for example the abandon roll, the rescue time, the doppelganger roll, the crew generation), as stateless keyed forks only, with no new draw on `Entity.rng.combat` or `.ai`.
- The new FIDELITY rows for any divergence the seams introduce, and the Key Decisions row for the v6 bump.

### Process steps and multi-rule decisions
- **D-13 [informational]:** Standing todos in every phase: `2026-11-16-phase-14-review-followups.md` (the by-hand acceptance reruns, recorded in the plan SUMMARY) and `2026-11-16-ci-e2e-timeout-margins.md` (the 60 % rule for any new spec). `verify-full` runs on the remote at the phase gate, and `npm run test:oolite-src` runs at the phase close.

### Field-set amendment (after the round-1 plan review)
- **D-14:** `Entity.heatInsulation` joins the v6 field set by the orchestrator's ruling on REVIEWS round 1 item 1 (2026-12-13), under the owner's standing pre-release format rule (owner, 2026-11-16 and 2026-12-06; plan 27-02 records it as the PROJECT.md Key Decisions row "Pre-release format rule: old save, snapshot and golden formats may break when the work needs it; save and snapshot layouts need no owner checkpoint (owner, 2026-11-16 and 2026-12-06)", REVIEWS R3-5) that snapshot and save field lists need no owner checkpoint; ROADMAP.md "a field found missing later is an amendment the owner approves" governs fields found after Phase 27. Plan 27-02 Task 3 implements it.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Scope and requirements
- `.planning/ROADMAP.md` § Phase 27: the goal, the four success criteria, the scope note (the seams), the gate, the pitfalls and the decisions to settle.
- `.planning/REQUIREMENTS.md`: FOUND-21 and DATA-10; the S1-S10 owner scope notes (line 81).
- `.planning/PROJECT.md`: Key Decisions (the Phase 15 v4 and Phase 21 v5 snapshot bumps; the fidelity rule).
- `AGENTS.md`: the Docker-only gates, the acceptance-run rules and the frozen thresholds.

### Research
- `.planning/research/ARCHITECTURE.md`: §1 rows 5-9 (escape-pod mode, the doppelganger, the capsule entity, the snapshot bump); §5 "Hash, snapshot and save impacts" (lines 232-242); risks R2 and R3 (stateless forks, entity id churn); the Phase 27 build list (line 292).
- `.planning/research/PITFALLS.md`: Pitfalls 7 (cadence and hash breakage), 8 (the NPC accumulator inside `InjectorState`), 17 (the doppelganger record), 21 (the capsule as a plain pod or a plain ship) and 24 (the damageable, save and repair sets).
- `.planning/research/SUMMARY.md`, `FEATURES.md` and `STACK.md`: the background for the milestone.

### Precedent
- `.planning/milestones/v2.4-phases/21-roster-state-shape-and-seams/21-CONTEXT.md`: D-04 (the re-pin rule this phase extends) and D-07 (background model prefetch).
- `.planning/milestones/v2.4-phases/26.1-post-audit-fixes/26.1-16-SUMMARY.md`: the last acceptance results at `c1fe4d92` (the D-04 baseline candidate).
- `docs/PERFORMANCE.md` § first load: the ceiling, the current headroom and the lazy-station pattern.
- `FIDELITY.md`: rows E-195, E-196, E-320 and E-368.

### Oolite reference (read behaviour from the checkout, data from the vendored copy)
- `/home/opencode/git/oolite/Resources/Config/shipdata.plist`: `oolite_template_escape-capsule` and `escape-capsule`; `has_escape_pod` and `heat_insulation` values; `cobra3-player`.
- `/home/opencode/git/oolite/Resources/Models/oolite_escape_capsule.dat`; `/home/opencode/git/oolite/Resources/Textures/oolite_escape_capsule_{diffuse,normal,specular}.png` (the emission map is the diffuse alpha channel).
- `/home/opencode/git/oolite/src/Core/Entities/ShipEntity.m`: 340-341 (pod fitting), 557 (NPC accumulator 1.0), 10808-10850 (capsule launch, pod count), 11432-11440 (NPC hit heat).
- `/home/opencode/git/oolite/src/Core/Entities/PlayerEntity.m`: 1885 (player accumulator 0.0), 2627-2676 (cabin heat and fuel skim).
- `scripts/vendor-oolite.sh`, `third_party/oolite/CHECKSUMS.sha256`, `ASSETS.md`, `NOTICE`: the vendoring and provenance path.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/sim/world/serialize.ts` (around 205-232): the pristine-omit segment pattern (`bty:`, `pod:`, `fuel:`, `inj:` and others, each printed only when not pristine). The new `;tmp:`, `;hulk:`, `;pods:` and `;crew:` segments follow it.
- `src/sim/world/sanitize.ts`: the per-field repair pattern (for example a bad injector accumulator becomes 1).
- `src/sim/npc/stats.ts` `npcHasScoop` and `src/sim/rng.ts` purposes ("scoop", code 7): the stateless fuzzy-roll pattern for `has_escape_pod`.
- `tools/oolite-ingest/convert/npc-ships.ts` `fuzzyExtra` (line 933) and the cut note at line 386; `src/content/schemas/ship-npc.ts` (lines 273-276): where the two keys are refused today.
- `src/content/generated/ships-client.json` and `ships-hulls.json` already hold the player's own ship as `oolite_template_cobra3-player` (in ships-hulls.json with the aliases `cobra3-alternate`, `cobra3-pirate` and `cobra3-trader`), not as `cobra3-player` (corrected after REVIEWS item 27). The doppelganger needs it in the NPC catalogue as a spawnable record.
- `tools/oolite-ingest/convert/explosions.ts`: the explosion compile that takes `oolite-wreckage-explosion`.

### Established Patterns
- Phase 15 and 21 single-bump pattern: the bump, the codec, the sanitiser, the hash and the limits all land together, and a v5 world that sets none of the fields hashes byte-identically.
- Flight hash: `serializeFlight` prints a new line only while not pristine, and existing lines are never edited. `tests/golden/world/flight-hash-pins.json` must stay green untouched.
- Cadence: `src/sim/cadence.test.ts` (30, 60 and 144 Hz).
- Guards that compare against the compiled catalogue: `tests/guards/damageable-equipment.test.ts` and `tests/guards/ai-reachability.test.ts`.
- `Math.fround` at each of Oolite's float casts (`burnInjectorFuel`, `src/sim/npc/flight.ts:186-201`).

### Integration Points
- `src/sim/world/snapshot.ts:155` (`WORLD_SNAPSHOT_VERSION = 5`).
- `src/sim/flight/state.ts:23` (`FlightMode`).
- `src/sim/combat/ledger.ts:132` (`HitRecord.kind: "laser" | "scrape"`).
- `src/sim/events.ts:111` (`docked.via`) and `PlayerDeathCause` in `src/sim/events.ts`.
- `src/sim/player/outfitting.ts:84-128` (the visible, single-instance and damageable sets) and the save allow-list.
- `src/render/bodies/atmosphere.ts:36` and `src/render/bodies/sun-glare.ts:38` (the `ATMOSPHERE_DEPTH` importers).
- `tests/e2e/budget.spec.ts` and `tests/e2e/traffic.spec.ts` (first load, traffic on and off).
- `tests/measure/oolite-comparison-thresholds.ts:180` excludes `escape-capsule` from the frozen comparison. That file is frozen and must not need a change.

</code_context>

<specifics>
## Specific Ideas

- The owner wants the capsule download to cost nothing for a player who has no escape pod (D-05).
- Two acceptance rounds rather than one, so that a move points straight at its cause (D-03).

</specifics>

<deferred>
## Deferred Ideas

- The traffic-off capsule prefetch trigger (the player owns `EQ_ESCAPE_POD`) is built in Phase 31, its first consumer (D-05).
  - Obsolete (2026-12-18, Phase 31 D-02): no traffic-off capsule prefetch is built; a traffic-off session has no abandoned ship to draw.

### Reviewed Todos (not folded)
All 61 pending todos were sorted against this phase (owner rule 2026-12-01):
- **Must include (standing):** `2026-11-16-phase-14-review-followups.md` (the by-hand acceptance reruns) and `2026-11-16-ci-e2e-timeout-margins.md` (the 60 % rule for new specs). Both apply here as process (D-13) and stay pending.
- **Worth including:** none. No other todo touches the snapshot codec, the NPC catalogue compile or the outfitting sets in a cheap, shared way.
- **Can wait, placed in later v2.5 phases:** `2026-11-30-sun-close-range-corona-geometry` (28); `2026-11-10-add-planet-and-sun-collision`, `2026-11-20-torus-nearest-surface-live-buoys` and `2026-12-02-burnt-out-wreck-visible-explosion` (29; Phase 27 only compiles the wreckage explosion content); `2026-11-18-wire-the-hud-altitude-bar` (30); `2026-12-13-unused-save-controller-economy-probe-dep` (31).
- **Can wait, out of v2.5 scope:** the rest, including `2026-12-11-wrecks-never-spawn-in-busy-systems` (the entity cap and debris reserve; capsule budgeting is Phase 32's Pitfall 22), `2026-12-09-station-salvager-with-scavengers` (AI-14, Future), `2026-12-13-world-13-faithful-station-queue` (WORLD-13, deferred by the owner), `2026-12-13-hud-fuel-scoop-status-indicator` and `2026-12-13-atmosphere-sky-tint-and-fog` (deferred by owner S9), and `2026-12-13-heat-and-damage-sparks` (deferred).

</deferred>

---

*Phase: 27-snapshot-v6-and-content*
*Context gathered: 2026-12-13*

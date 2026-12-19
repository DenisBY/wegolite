# Phase 32: NPC Escape Capsules and Rescue - Research

**Researched:** 2026-12-19
**Domain:** Deterministic simulation port (Oolite abandonment, escape capsule, crew characters, shuttle priority AI, rescue settlement) plus a small render and UI slice
**Confidence:** HIGH for the Oolite behaviour (every load-bearing rule read in the pinned checkout); MEDIUM for the Wegolite insertion points (read, not yet exercised); LOW only where marked `[ASSUMED]`

## User Constraints

**Update 2026-12-19 (top-up):** `32-CONTEXT.md` now exists and its decisions D-01 to D-16 are locked; it governs over anything in this
file. The planner reads it in full (its Decisions, Claude's Discretion, Folded Todos and Deferred sections), and the section "Top-up
research" below lists where a finding bears on a decision (T2 needs an owner answer on D-06/D-07).

*Original text (first pass, before the discussion):* **No CONTEXT.md exists yet.** The owner's order is research, then discuss, then a
top-up research, then plan. Nothing below is a locked decision of this phase. The constraints that already bind it come from the
roadmap, the requirements and the project rules:

- Scope (ROADMAP Phase 32, `.planning/ROADMAP.md:420-475`): an NPC that loses a fight may eject a capsule; the abandoned ship becomes a
  hulk that leaves the priority set; the capsule flies the shuttle AI and docks or lands; the player can scoop it and is paid insurance
  or bounty at the dock; police and station defenders handle the hulk 10 s later (SC1 wording; see Finding F6, which corrects it).
- The capsule is an entity of kind `"ship"` with role `escape-capsule`, never a new `EntityKind` (roadmap scope note).
- Crew pods only. Passenger capsules are out of scope (REQUIREMENTS Out of Scope: "has_escape_pod is a probability in stock data... to
  be confirmed in the capsule phase"). Finding F3 confirms it.
- The capsule docks through the existing stand-in dock; WORLD-13 (faithful station queue) stays deferred (owner scope S10). Capsules fly
  the shuttle AI (owner scope S8).
- Possible split (roadmap): 32a content, crew, hulk, scoop, payout (LAW-05); 32b shuttle AI and the police and defender response (AI-17,
  AI-10). "If split, ejection stays off in ordinary play until the shuttle tree lands."
- Gate (roadmap): sim plans run `test`, `lint`, `typecheck`; the capsule model, the flash and the rescue lines need `verify`; remote
  `verify-full` at the phase gate; `npm run test:oolite-src` at close. Pitfalls 18-23 of `.planning/research/PITFALLS.md` apply.
- Phase 33 later compares abandonment with headless Oolite, thresholds first. This phase does not need the reference container.
- Fidelity rule: Oolite's behaviour, data and text by default; every divergence gets a FIDELITY row and reviewer agreement.
- Alpha: old saves may break; no owner checkpoint on save field lists. Snapshot v6 already carries every field this phase needs (F12).

### Claude's Discretion
Not yet set (no CONTEXT.md). The open owner decisions are listed under "Open Owner Decisions" below with a recommendation each.

### Deferred Ideas (OUT OF SCOPE)
Passenger capsules; WORLD-13 faithful station queue; station salvager and scavengers; NPC missiles and ECM; OXP-defined pod roles
(`escape_pod_role`, `escape_pod_model`).

<phase_requirements>
## Phase Requirements

| ID | Description (REQUIREMENTS.md:35-37) | Research Support |
|----|-------------|------------------|
| AI-10 | Police and station defenders respond to an abandoned ship (self-destruct timer) | F6: in Oolite only the abandoned police or CLASS_POLICE defence ship blows itself up 10 s after its own ejection; other hulks persist. E-320 closes; SC1 wording needs an owner clarification |
| AI-17 | Escape capsules fly Oolite's shuttle AI to a station or planet | F5: the shuttle tree is 11 lines on top of existing ports; one new configuration (`configurationSelectShuttleDestination`) |
| LAW-05 | Scooping a capsule pays insurance or bounty at the dock | F7, F8, F9: settlement before `unloadHold`, the scoop widening, the hold crew carry, the kill-reward fix for hulks |
</phase_requirements>

## Project Constraints (from CLAUDE.md / AGENTS.md)

- Everything runs in Docker; a green host run is not evidence. Sim plans: `docker compose run --rm test` (targeted locally, full suite on
  the remote via the wrapper), `lint`, `typecheck`. Browser-facing plans: `verify`. Phase gate: remote `verify-full`.
- `src/sim/` imports no Three.js and touches no DOM; fixed-step, deterministic, unit-testable. Text and names stay out of the sim.
- Content is compiled from Oolite configs at build time; never hand-edit generated data. New descriptions keys go through
  `tools/oolite-ingest` and the drift check.
- No database; saves in IndexedDB. No OXP support.
- Licensing: any new vendored Oolite file needs `NOTICE`, `ASSETS.md`, `CHECKSUMS.sha256` rows. ~~This phase needs none if the explosion
  look is "flash only" (F10)~~ (superseded: the owner chose Oolite's bursts, D-06/D-07; T2 lists three textures,
  `oolite-particle-blur.png`, `-fragments.png`, `-fragments2.png`); the capsule model and textures are already vendored and compiled
  (`public/models/escape-capsule.glb`, `ASSETS.md:73, 143-145, 253`).
- Surgical changes; English documentation; CHANGELOG `[Unreleased]` entries in the same commit as a user-visible change.
- Acceptance runs (20-seed, collisions, traffic) are in no gate but must be rerun by hand after changes under `src/sim/npc/**`,
  `src/sim/world/**`, `src/sim/combat/**`; thresholds and detectors are frozen (owner trailer needed to change them).
- `npm run test:oolite-src` with the pinned tree at phase close.
- Forced skills for code writers and judges: `typescript-best-practices`, `principle-type-system-discipline`,
  `principle-boundary-discipline`, `principle-test-behavior-not-implementation`; `render-skills-pointer` for render plans. Planner names
  `vitest` / `javascript-testing-expert` for property tests, `playwright-best-practices` for browser specs, the `threejs-performance`
  skill for the explosion task.
- Render contracts (`render-skills-pointer`): `exposure.ts` owns tone mapping, `asset-cache.ts` owns loaded resources, D-08 forbids
  screenshot or pixel evidence, the frame loop stays rAF.
- Oolite behaviour is read from `/home/opencode/git/oolite` (pin 7437f22); data is consumed from `third_party/oolite/`.

## Summary

Every Oolite rule the phase rests on was read in the pinned checkout. Abandonment is one line at the end of `takeEnergyDamage`
(`ShipEntity.m:11569`): a ship with energy below 1/8 of its maximum (or below 64 and below twice the hit), that still has an escape pod,
abandons on a 1-in-4 roll. The ejection launches one crew capsule (no passengers in stock data), turns the ship into a crewless
`CLASS_CARGO` hulk with a null AI, and fires `shipLaunchedEscapePod` to the priority AI **before** the AI is nulled. The capsule is an
`escape-capsule` ship flying `oolite-shuttleAI.js`, carrying `slaves` x1 and the crew character. At the dock,
`processEscapePods` (`PlayerEntityContracts.m:61-140`) pays insurance, bounty, a bribe split, or adds a slave tonne, **before**
`unloadCargoPods` and the import check.

Wegolite already has most of the plumbing: Phase 27 added `Entity.hulk`, `selfDestructTick`, `escapePodsLaunched`, the `CrewRecord`
shape, `HoldPod.crew`, the RNG purposes `podfit` 16, `abandon` 17, `crew` 18, `rescue` 19, the capsule ship record and its compiled
model; Phase 31 added the one docked entry and the escape-capsule radius. What is missing: the abandonment step in the damage ledger,
the capsule launch (a crew branch of `ejectPod`), the crew character port (Oolite's `basicSetUp`/`castInRole` and the name generator),
the scoop widening and tractor AI suspension, the dock settlement, the shuttle tree, the police self-destruct timer, and a sweep of the
"nothing ejects" stand-ins (eight places listed in F13).

Two findings change the roadmap's picture. First (F6), Oolite's police and defenders do **not** destroy other ships' hulks: the
`selfDestructAbandonedShip` flag makes an abandoned **police or police-class defence ship** explode its own hull 10 s after ejecting;
ordinary hulks drift until something kills them. SC1 and AI-10 should be reworded with the owner. Second (F5, todo triage), the shuttle
tree is the first tree with `allowPlanetaryLanding` true, so the todo `2026-12-16-approaching-planet-surface-event` fires: in Oolite the
handler never runs (event name mismatch), in Wegolite it would.

**Primary recommendation:** Port abandonment inside `postHitReaction` (ledger order, per qualifying hit, inline AI delivery), build the
capsule through a crew branch of `ejectPod`, port the crew character exactly from the seed, settle at dock as a pure sim function before
`unloadHold`, draw the capsule's explosion as one flash (FIDELITY row beside E-173), and keep one phase of about 9 plans with a single
"ejection on" switch flipped in the last plan; split along the roadmap's 32a/32b line only if planning grows past about 11 plans.

**Top-up update (2026-12-19):** the flash-only look and the 9-plan count are superseded. The owner chose Oolite's bursts (D-06), which
need `oolite-particle-blur.png` and the burst particle model (T2, owner question); the wreck gate goes to the debris gate (T1, measured,
faithful); the jettison restores a fresh shuttle AI with no new state (T3); the crew port must replay the name's draws (T4). About 11
plans, one phase.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Abandonment roll, hulk hand-off, capsule launch | Sim (`src/sim/combat/`, `src/sim/world/`) | — | Deterministic world state, ledger-ordered |
| Crew character (seed, origin, legal, insurance) | Sim (`src/sim/world/crew.ts`) | Content (galaxy data) | Money depends on it; must hash and save |
| Crew name and short description text | UI (`src/ui/`) | Content (descriptions keys) | Text never enters the sim; derived from the stored seed |
| Shuttle tree, destination choice, landing | Sim (`src/sim/ai/priority/`) | — | Priority AI port, oracle-checked |
| Police self-destruct timer | Sim (`selfDestructTick`, kill path) | — | World tick, hashed field exists |
| Scoop, tractor, hold crew carry | Sim (`src/sim/combat/scoop.ts`, hold copies) | UI (scoop message) | Hold is sim state |
| Dock settlement (credits, slaves, offender) | Sim (pure function called from the docked arm) | App (`event-router.ts` docked arm), UI (report lines) | Credits and manifest are state; text is UI |
| Capsule model and explosion look | Render (`src/render/bodies/explosions.ts`) | App (`shipDestroyed` arm) | Visual only |

## Top-up research (post-discuss, 2026-12-19)

Answers the questions `32-CONTEXT.md` D-14 opened. Tags: `[VERIFIED: path:lines]` read this session, `[MEASURED: how]` from a
scratch harness run this session (deleted afterwards, nothing committed), `[CITED: file]` from a planning file, `[ASSUMED]` otherwise.
Each finding ends with its **CONTEXT impact**.

### T1. The wreck gate in busy systems (D-04, D-05): drop the separate gate

**Measurement.** A scratch Vitest harness under `/tmp/p32-topup` (mounted into the `test` container) built `aiWorldTwin({ systemId,
epoch, repop: true })`, parked the player at the 26-13 far point, killed the lowest-id pirate group leader every 120 s through
`killShip` with the step's debris context (the 26-13 injector, `tests/measure/repop-soak.measure.ts:828-856`
`[VERIFIED: read this session]`), and swapped the body of `wreckAdmitted` (`src/sim/world/debris.ts:475-479`) through a Vite transform
for a hook. 20 simulated minutes per run (144,000 steps); three runs in parallel in local Docker, 15 to 19 min wall each, so the
timings are comparative only (no remote wrapper, other load on the host) `[MEASURED]`.

| Reading | Dizaoner, gate 128 (today) | Dizaoner, option (a) | Onisqu, option (a) |
|---|---|---|---|
| Live at start / min / peak | 134 / 124 / 168 | 134 / 129 / 170 | 119 / 110 / 120 |
| Wreck attempts / admitted | 15 / **0** | 14 / 14 | 11 / 11 |
| Wreck attempts at the debris cap | 0 | 0 | 0 |
| Live wrecks: peak / mean over all ticks | 0 / 0 | **4 / 0.0036** | 3 / 0.0033 |
| Ticks at `DEBRIS_ENTITY_LIMIT` / at `MAX_ENTITIES` | 0 / 0 | 0 / 0 | 0 / 0 |
| `shipDestroyed` events (10 injected) | 16 | 15 | 16 |
| Repop gates: created / cut / ceiling-skipped | 11 / 9 / 4 | 10 / 9 / 5 | 3 / 5 / 0 (3 cap-skipped) |
| `twin.step` ms: mean / p50 / p99 | 7.89 / 7.65 / 14.85 | 7.82 / 7.61 / 14.99 | 6.16 / 5.80 / 11.98 |

The gate-128 run reproduces the todo (all wrecks refused in Dizaoner) `[MEASURED]`. Under option (a) every wreck spawned, the entity
peak moved by 2 (170 against 168, inside the run-to-run divergence that starts at the first admitted wreck), no tick reached the debris
cap or the store cap, and the step cost did not move.

**Why wrecks never accumulate.** A wreck's energy is its lifetime, `lifetime / 2 = 375 u + 125 i + 50`, so 50 to 675
(`src/sim/world/debris.ts:63-64, 300-310`), and it loses `dt x (1000 - 10 x age)` per step while hotter than 256
(`wreckHeatDrain`, `debris.ts:332-378`; `stepDebris`, `src/sim/world/step.ts:516-530`) `[VERIFIED: read this session]`, so it burns out
in about `energy / 1000` s: 0.05 to 0.7 s. Oolite is the same: `takeHeatDamage:delta_t * ship_temperature` while above
`SHIP_MAX_CABIN_TEMP` (`ShipEntity.m:2270-2272`), `energy -= amount` and `getDestroyedBy:nil` at 0 (`ShipEntity.m:11678-11697`), lifetime
`750.0 * randf() + 250.0 * i + 100.0` passed as `lifetime / 2` (`ShipEntity.m:8063-8064`) `[VERIFIED: read this session]`. The measured
mean of 0.0036 live wrecks over 1,200 s for 14 wrecks is about 0.31 s per wreck.

**Option (b) is moot.** A separate limit on live wrecks never binds above 3 (one explosion throws at most `MAX_WRECKS = 3`,
`debris.ts:301`, and they are gone in under a second; the measured peak of 4 needs two explosions inside the same second, presumably a natural kill beside an injected one `[ASSUMED]`); a limit below 3
would cut Oolite's own per-explosion count. It would be dead code or a new divergence.

**Recommendation: option (a).** `wreckAdmitted` becomes the debris gate (`liveEntityCount(world) < DEBRIS_ENTITY_LIMIT`), still tested
per piece; delete `WRECKAGE_ENTITY_LIMIT` or keep it equal to `DEBRIS_ENTITY_LIMIT` with the reason. Observable Oolite behaviour: a
stock system never reaches 1,024 entities, so Oolite throws wrecks whenever its debris gate admits debris
`[CITED: .planning/todos/pending/2026-12-11-wrecks-never-spawn-in-busy-systems.md, "Oolite behaviour"; not re-measured in Oolite here]`.
Option (a) gives exactly that: wrecks whenever the debris cap allows. It **does not** diverge from Oolite's observable behaviour; it
stops scaling one of Oolite's two constants. E-74 is rewritten in the same commit: "Oolite's `0.50 * UNIVERSE_MAX_ENTITIES` (1,024) is not
scaled to the 256 cap: no stock Oolite system reaches it, and scaled to 128 it refused every wreck in a busy system (Dizaoner, 15 of 15 in
20 simulated minutes, 57 of 57 in the 26-13 hour); a wreck is admitted while the debris gate admits a piece, tested per piece". The
PROJECT.md row quoted by E-74 ("wreckage below 0.50 x 256") is amended with it.

**Debris reserve (A1).** `POPULATION_DEBRIS_RESERVE = roundup8(13 + POPULATION_RESERVE_KILLS x W)` with `POPULATION_RESERVE_KILLS = 4`
and `W = 21` (`src/sim/world/limits.ts:383-410`) `[VERIFIED: read this session]`. The measurement test kills each record in an otherwise
empty world, where the 128 gate never bound, so option (a) leaves W at 21. Counting the capsule of an abandoned ship as one more entity
per kill gives W = 22: `13 + 88 = 101`, rounded up to 104, unchanged; only W of 23 or more (105 and up) would move it to 112
`[VERIFIED: arithmetic on limits.ts:384-410]`. Rerun `tests/sim/world/population/debris-reserve.test.ts` in the plan that changes the
gate, as D-05 asks; expect 21 and 104.

**Capsules and hulks in the budget (A2, A6, Open Question 1).** The harness also replayed every NPC `shipHit` against the target's
energy before the step and counted Oolite's abandonment condition on pod-fitted hulls (podfit drawn from the record's `hasEscapePod`,
1-in-4 roll, the doppelganger excluded): **0 qualifying hits in 60 simulated minutes over the three runs**; 0 or 1 pod-carrying ship
died per run outside the injector `[MEASURED]`. NPC-on-NPC fights in these worlds rarely bring a pod carrier (traders, pirate
freighters, Vipers) to 1/8 energy: pirates rob traders more than they kill them, and the injector kills outright. Abandonment will
come mostly from the player's own fights, one capsule and one hulk at a time. Bound: even if every natural kill of a run (5 or 6 per
20 minutes) were an abandonment instead, the peak would rise by at most 12 (capsule plus surviving hulk), 182 against the debris gate
at 243 `[MEASURED + arithmetic]`. The traffic run's R6/R7 after the switch-on stays the real check (A2 stays open until then).

**CONTEXT impact:** none for D-04/D-05: option (a) matches Oolite's observable behaviour, so D-05's re-ask is not triggered. The
planner records it with E-74 and the PROJECT.md row; it is a `src/sim/world/**` change, so the 20-seed, collisions and traffic runs are
rerun by hand after it (AGENTS.md).

### T2. The fragment explosions (D-06, D-07, D-08): the capsule needs a different texture

**What the capsule's three builtins draw.** `becomeExplosion` maps the three builtin names to entity classes, not to
`explosions.plist` settings (`ShipEntity.m:7966-7980`) `[VERIFIED: read this session]`:

```objc
if ([explosionKey isEqualToString:@"oolite-builtin-flash"]) {
    [UNIVERSE addEntity:[OOFlashEffectEntity explosionFlashFromEntity:self]];
} else if ([explosionKey isEqualToString:@"oolite-builtin-slowcloud"]) {
    [UNIVERSE addEntity:[OOBigFragmentBurstEntity fragmentBurstFromEntity:self]];
} else if ([explosionKey isEqualToString:@"oolite-builtin-fastspark"]) {
    [UNIVERSE addEntity:[OOSmallFragmentBurstEntity fragmentBurstFromEntity:self]];
} else {
    explosion = [UNIVERSE explosionSetting:explosionKey];
    [UNIVERSE addEntity:[OOExplosionCloudEntity explosionCloudFromEntity:self withSettings:explosion]];
}
```

Both burst classes are `OOParticleSystem`s whose texture is `[OOLightParticleEntity defaultParticleTexture]`
(`OOParticleSystem.m:230-233`), which is `oolite-particle-blur.png` (`OOLightParticleEntity.m:287-304`) `[VERIFIED: read this session]`.
**Neither uses `oolite-particle-fragments.png` or `-fragments2.png`.** Their model, from `OOParticleSystem.m:48-85, 244-353`
`[VERIFIED]`:

| | Small burst (`fastspark`) | Big burst (`slowcloud`) |
|---|---|---|
| Count | `(unsigned)(0.4 r) \| 12`, at most 64 | `(unsigned)(0.2 r) \| 3`, at most 16 |
| Speed | 100 to 400, `min + 0.5 (u + u)(max - min)` | `1 + r/2` to 4 times that |
| Colour | hue `0.12 + 0.08 u`, s 1, v 1; per particle `base x 0.1 (9.5 + u)` per channel, then `vector_normal` (unit length) | base `{1, 1, 0.5}`, same jitter and normalisation |
| Size | `32 x 100 / speed`, fixed | `(1 + t) x 2r` |
| Alpha | per particle `1 - t / (0.5 + (32 - i) / 32)` | per particle `1 - t / (duration (0.5 + i / (count - 1)))` |
| Life, drift | 1.5 s, 1x the ship's velocity | 1.0 s, 0.85x |
| Blend | `GL_SRC_ALPHA, GL_ONE`, blur texture | same |

For the capsule (`radius` 5.8928, compiled `ships-npc.json`) that is 14 small particles (`2 | 12`) and 3 big ones (`1 | 3`), plus one
flash `[VERIFIED: ships-npc.json, arithmetic]`. Wegolite's layer already has `kind: "small" | "big"` with these speed ranges, lives and
sizes, but with the cloud's count (at most `EXPLOSION_MAX_PARTICLES = 10` per slot), the cloud's colours and whole-cloud fade, and the
cloud texture (`src/render/bodies/explosions.ts:140-145, 170-276`) `[VERIFIED]`; FIDELITY row "The player's explosion ..."
(`FIDELITY.md:215`) lists exactly these four remaining differences (the "particle form": per-particle fade, colours, counts, blur
texture) `[VERIFIED: read this session]`. A faithful capsule explosion is therefore: vendor `oolite-particle-blur.png` (512 x 512 8-bit
greyscale, 19,914 bytes in the pinned tree) and port the burst model above as a new add kind of the layer.

**What the fragment textures are for.** `oolite-fragment-explosion` and `-b` (`explosions.plist:24-43`) are ordinary
`OOExplosionCloudEntity` settings with another texture (`ShipEntity.m:7976-7978`), the model the layer already draws. They are used by the
wreck models (`shipdata.plist:4232, 4564-4583`), by the wreckage chunks and by the hull sparks (`explosions.plist:57-98`), never by
the capsule `[VERIFIED: read this session]`. So D-07's two textures deliver D-08 (and later the heat-and-damage sparks todo), not D-06.

**The compiled schema already carries what the fragment settings need.** `ExplosionRecordSchema` has `alpha` (0..1), `spread`,
`count` (1..25), `texture` matching `/^oolite-particle-[a-z0-9-]+\.png$/` (`src/content/schemas/explosion.ts:55-69`)
`[VERIFIED]`. What is missing is only the whitelist: `EXPLOSION_KEYS = ["oolite-default-ship-explosion", "oolite-wreckage-explosion"]`
(`tools/oolite-ingest/convert/explosions.ts:48-51`) and `PARTICLE_TEXTURES = ["oolite-particle-cloud2.png",
"oolite-particle-flash.png"]` (`tools/oolite-ingest/convert/textures.ts:434-437`) `[VERIFIED]`, plus `scripts/vendor-oolite.sh`'s file
list (`:144-145` name the two vendored particle textures). The wreck models' `explosion_type` is not compiled anywhere
(`src/content/generated/ships-debris.json` has `glb, key, mass, maxFlightPitch, maxFlightRoll, model, radius, role` only), and the
render-only `wreckExploded` event carries `position, radius, velocity` and no model key (`src/sim/events.ts:430-434`) `[VERIFIED]`. D-08
needs both: an `explosionType` list on the debris wreck records and a `specKey` on `wreckExploded` (an event, not hashed).

**Texture formats (pitfall).** `oolite-particle-fragments.png` is 8-bit **RGB**, `-fragments2.png` 8-bit **RGBA**, `-blur.png` and
`-cloud2.png` greyscale `[VERIFIED: file(1) on the pinned tree]`. Oolite's `kOOTextureAlphaMask` has "No effect for multi-channel
textures." (`src/Core/Materials/OOTexture.h:60`), so with fixed-function `GL_MODULATE` the fragment sprites add `colour x texRGB x alpha` (x texA for
fragments2). The layer's material is `MeshBasicMaterial` with `AdditiveBlending`, which three 0.187 maps to `blendFuncSeparate(SRC_ALPHA,
ONE, ONE, ONE)` for non-premultiplied alpha (`node_modules/three/src/renderers/webgl/WebGLState.js:678-680`) `[VERIFIED: read in the
container]`, the instance colour carries `c x alpha`, and the map multiplies RGB and supplies alpha: the same product for all three
formats. Keep `colorSpace = NoColorSpace` (raw texel values, as Oolite's non-sRGB load); the "greyscale mask" wording of the layer's header
must be widened to colour sprites.

**Multi-texture cost.** The layer is two `InstancedMesh`es over one quad: the cloud (`EXPLOSION_POOL x EXPLOSION_MAX_PARTICLES = 160`
instances) and the flash, so two draw calls while anything is live (`explosions.ts:4-25, 455-510`) `[VERIFIED]`. Recommended: one
cloud `InstancedMesh` per particle texture (cloud2, blur, fragments, fragments2), created on the first add that names the texture, with
`count = 0` and `visible = false` while unused, the instance buffers filled per texture in `update`. Worst case 4 + 1 = 5 calls when all
four textures are live at once, typically 1 to 3; no per-frame allocation (the threejs-performance skill: one call per visible
InstancedMesh, instancing keeps repeats at one call). The anarchy scene measured 42 calls after a kill against `DRAW_CALL_BUDGET = 80`
(`tests/e2e/helpers/budgets.ts:16-25`) `[VERIFIED]`, so +3 fits. An atlas or a `DataArrayTexture` would make it one call but needs a
custom shader and a generated atlas asset; not worth it for at most three extra calls. The small burst needs up to 64 particles per slot
(the capsule 14), so the per-slot capacity of the new burst kind is its own constant, not `EXPLOSION_MAX_PARTICLES`. Textures load on
the first add, never at cold start, so the 9 MiB first-load ceiling is untouched. Measure with `window.__wegolite.calls` in the browser
spec (`tests/e2e/combat.spec.ts:316-321` reads it) `[VERIFIED]`.

**Per-model mapping for D-08** (`shipdata.plist:4232, 4564, 4570, 4576, 4582`) `[VERIFIED]`: `wreckage-component` `[wreckage-explosion,
fragment-explosion]`, `more-wreckage2` `[wreckage-explosion, fragment-explosion-b]`, `more-wreckage3` `[wreckage-explosion]`,
`more-wreckage4` `[fragment-explosion]`, `more-wreckage5` `[fragment-explosion-b]`; none flashes. FIDELITY E-150's divergence clause
(`FIDELITY.md:126`) goes; E-84's "no fragment sprites" is narrowed.

**Licensing rows.** Three files, not two: `oolite-particle-blur.png`, `-fragments.png`, `-fragments2.png`. Each needs a
`third_party/oolite/Textures/` copy through `scripts/vendor-oolite.sh`, a `CHECKSUMS.sha256` line, two `ASSETS.md` rows (vendored input
and the byte-identical `public/textures/` copy, as `ASSETS.md:102-103, 313-314` do for cloud2 and flash) and the `NOTICE` sentence
(`NOTICE:73-74`) extended `[VERIFIED: read this session]`.

**Plan size.** Two plans, not one: (E1) content and assets: vendor the three textures, the licence rows, compile the two fragment
settings, compile the wreck records' `explosionType`, add `specKey` to `wreckExploded`; (E2) render: one mesh per texture, the burst
model, the capsule wiring (`shipDestroyed` with `specKey` `escape-capsule` reads the compiled `explosionType` and adds big, small and
flash with no default cloud), the five wreck models, the tripwire (D-09), the FIDELITY rows, a browser spec on the probe's draw calls.
D-08's own share is small (two settings, one event field, one lookup: well under one plan); the growth comes from D-06's blur texture
and burst model.

**CONTEXT impact (owner question needed):**
1. **D-06/D-07 rest on a wrong premise.** The capsule's Oolite look needs `oolite-particle-blur.png` and the burst particle model, not
   the fragment sprites. Faithful D-06 means vendoring a third Oolite texture. That texture is the one the pending todo
   `2026-12-09-light-mask-oolite-particle-blur` is about (the owner wanted the flasher mask chosen by look); vendoring it for explosions
   does not decide the flashers. Ask: vendor `oolite-particle-blur.png` for the capsule's bursts (recommended, faithful), or draw the
   capsule's bursts with the cloud texture (a FIDELITY row, as the player's explosion does today)?
2. **The player's own explosion** uses the same two burst kinds with the cloud stand-in (owner decision 2026-11-22, FIDELITY row 215).
   Once the faithful burst exists, switching the player's explosion to it is a few lines and closes most of that row, but it changes a
   look the owner approved. Recommended: not in this phase (scope minimum); a todo. Ask only if the owner wants it now.
3. **D-08 escalation clause:** D-08's own cost is under one plan, but D-06 + D-07 + D-08 together are two plans (E1, E2).

### T3. Jettisoning a scooped capsule and the tow's AI (D-10, Open Question 3)

**Oolite restores a fresh shuttle AI, not a suspended one.** `getTractoredBy:` calls `[self setAITo:@"nullAI.plist"]`
(`ShipEntity.m:11211-11233`); `setAITo:` with a plist pushes the current state machine and **replaces the JS AI script** with a new
`oolite-nullAI.js` instance (`ShipEntityAI.m:245-282`: `setStateMachine:aiString withJSScript:@"oolite-nullAI.js"` then
`setAIScript:`). Escaping the tow (`behaviour_tractored:`, `ShipEntity.m:3783-3793`) and `dumpItem:` for previously scooped cargo
(`ShipEntity.m:10977-10983`: `if ([jettoAI hasSuspendedStateMachines]) { [jetto setThrust:[jetto maxThrust]]; [jetto setOwner:jetto];
[jettoAI exitStateMachineWithMessage:nil]; }`) both call `exitStateMachineWithMessage:` → `restorePreviousStateMachine`, which ends with
`[[self owner] setAIScript:[preservedMachine jsScript]]` (`AI.m:237-262`), and `setAIScript:` builds a **new** script object from the
file name with `aiScriptWakeTime = 0; haveStartedJSAI = NO` (`ShipEntityAI.m:265-282`) `[VERIFIED: read this session]`. So the
shuttle AI comes back from scratch (its `oolite_selectedStation`/`Planet` parameters are gone and it re-chooses a destination); only the
ship's own fields survive.

**Consequence for Wegolite: no stored AI slot, no snapshot change.** The AI to restore is always the shuttle tree (the capsule's role is
`escape-capsule`), so: on tow start set `ai = null` and `nav.behaviour = "TRACTORED"`; on tow escape and on relaunch from a hold create
a fresh `createPriorityAi(<shuttle tree>, dueTick)` (`src/sim/ai/priority.ts:98-112`) `[VERIFIED]`. `ai` is already a hashed, saved
field; v6 does not bump `[VERIFIED: F12 and snapshot.ts holdScooped/crew below]`.

**What exists today.**
- The tow handles `kind: "cargo"` only: `stepDebris` skips every other kind before `towPod` (`src/sim/world/step.ts:516-524`), and
  `releaseTow` just sets `IDLE` and clears the target (`src/sim/combat/scoop.ts:237-240`) `[VERIFIED]`. A ship-kind TRACTORED is not
  ported: the NPC dispatcher runs the idle fallback for it ("moves TRACTORED ships by its own rule (2505-2507); this fallback reproduces
  neither", `src/sim/npc/dispatch.ts:46-51`) `[VERIFIED]`. Plan 4 must move a capsule in tow with `tractorStep` (the pod rule is the same
  code in Oolite) and keep its AI from thinking, and must restore the AI in `releaseTow` for a capsule.
- The player's jettison takes `combat.hold[0]` and calls `ejectPod` with the `{ kind: "player" }` dumper, then `combat.hold.shift()`
  (`src/sim/combat/jettison.ts:98-127`) `[VERIFIED]`. `ejectPod` always spawns cargo with a tumble from the `eject` stream and broadcasts
  the dump (`src/sim/world/eject.ts:197-245`) `[VERIFIED]`. A pod with `crew` takes the crew branch: `kind: "ship"`, `escape-capsule`,
  `slaves` x1 with the crew record, a fresh shuttle AI, `quaternion_rotation_between(v_eject_normal, kBasisZVector)` with no tumble draws,
  eject speed 100 (the 20 m/s case is only a pod whose crew **is the player**, `ShipEntity.m:10920`). Unlike the NPC ejection, the
  player's jettison goes through `dumpCargoItem:`, which **does** broadcast `CARGO_DUMPED` and `cargoDumpedNearby` for the capsule
  (`ShipEntity.m:10891-10900`) `[VERIFIED]`, so the broadcast stays for the jettison and is skipped only for `launchPodWithCrew`.
- The holds: the player's `combat.hold` is `HoldPod[]` with optional `crew` (`src/sim/economy/cargo.ts:101-111`); `stowCaptures` writes
  `{ commodity, amount }` only (`scoop.ts:384-401`); `npcHoldScoop` copies `{ commodity: pod.commodity, amount: pod.amount }` and drops
  the crew (`src/sim/world/npc-hold.ts:86-90`); the NPC hold's hash and snapshot already carry `crew` (`src/sim/world/serialize.ts:266-275`,
  `src/sim/world/snapshot.ts:812-824`); internal damage splices the stored hold itself, so a destroyed capsule pod takes its crew with
  it, as Oolite's `removeObjectAtIndex` does (`src/sim/combat/ledger.ts:440-455`); the probe copy drops `crew` and needs none
  (`src/app/session/probe-publisher.ts:182-185`) `[VERIFIED: read this session]`. Fix: `stowCaptures` and `npcHoldScoop` carry `crew`; the
  scoop capture record (`scoopUp`, `scoop.ts:363-376`) carries the capsule's crew; NPC dumps (`dumpOneNpcPod` → `ejectPod`) take the same
  crew branch, so a pirate that salvaged a capsule and dumps it relaunches it as Oolite does.

**CONTEXT impact:** none; D-10 is confirmed and cheaper than feared (no AI slot). Plan 4 grows by the ship-kind tow; the jettison and
dump crew branch is about half a plan of its own.

### T4. The rescue lines and the crew-name text inputs (D-11, D-12)

**Where the list goes.** The docked arm sets the message line (`ctx.station.stationMessage`, the viewport line `docked-message` of
`index.html:2186-2191`) for the docking computer and Phase 31's rescue line (`src/app/session/event-router.ts:551-598`), and a docked
first-use hint overwrites it (`src/app/session/render-driver.ts:1063-1066`) `[VERIFIED]`. A list does not fit there. Home already has a
multi-line block for exactly Oolite's docking report: `ctx.core.dockReport` (a `FineReport { lines, status }`), set by `payFine` and
cleared at launch and on load (`event-router.ts:377-410, 492-509`; `save-controller.ts:694`), drawn by `docked.ts:78-150` into the
`home-report` card above the dashboard (`index.html:1797-1810`, header "GalCop Fine", a legal-status tag, `home-report-lines`)
`[VERIFIED]`. Oolite puts the rescue lines and the fine into one report, rescue lines first (`PlayerEntity.m:6333-6369`:
`processEscapePods` → `addMessageToReport`, then `unloadCargoPods`, the import check, then `getFined`) `[VERIFIED]`. Recommended:
widen `dockReport` to a docking report `{ rescue: string[]; fine: FineReport | null }`, show the card when either part is present, a
neutral header ("Docking Report") with the legal-status tag only when a fine was paid. Phase 31's line stays on the message row: it
never meets a rescue list (the player's ejection loses the hold, `ejectLostHoldCargo`).

**The docked arm order.** `unloadHold()` is the first statement of `case "docked"`, then `checkManifest("import")`, then `payFine()`
(`event-router.ts:551-558`) `[VERIFIED]`: the settlement goes before `unloadHold()`, and its slave tonnes must reach the manifest that
`checkManifest("import")` reads. `legality_import = 0` for slaves (D-12) is CONTEXT's citation; not re-read here.

**Text inputs to compile** (`descriptions.plist`, pinned checkout) `[VERIFIED: read this session]`: `nom` (`:935-939`) and every key it
reaches (`nom1`, `nom11`, `nom2`, `enom2`, `nomvowelie`, `nomvowelar`, `nomvowelur`, `nomvoweliy`, `:940-1069`); `character-generic-description`
`"a [species] from [planet]"` (`:2122`); `rescue-reward-for-@@-@-credits`, `capture-reward-for-@@-@-credits` and their two `-@-alt` arrays
(`:2126-2135`); `scoop-captured-character`, `scoop-rescued-character` (`[characterName]`), `scoop-got-slave` (`:541-543`). The comms
converter compiles a root list plus the closure of bracketed keys and records every other bracketed name and percent code as a runtime
variable (`tools/oolite-ingest/convert/comms.ts:1-33, 55-69`) `[VERIFIED]`, so adding the roots to `COMMS_ROOT_KEYS` is the ingest path;
`[species]`, `[planet]` and `[characterName]` become variables (no plist key of those names exists `[VERIFIED: rg]`). The digram table is
already compiled (`comms.json` `digrams`, 88 characters, `A’` at offset 54, reachable since `& 0x3e` reads offsets 0..62).

**Two facts that change F4** (crew character port) `[VERIFIED: OOCharacter.m:150-216, OOStringExpander.m:43, 158-200, 535, 717,
1075-1083, 1134-1150]`:
1. **Legal status and insurance depend on the name's draws.** `basicSetUp` seeds `gen_rnd_number` (`seed_RNG_only_for_planet_description`),
   expands the first name (`%R`) and the surname (`[nom]`) from that same global stream, then draws `legalIndex` and the insurance from
   it. The expander never reseeds (`OOExpandDescriptionString` only saves the state for `kOOExpandReseedRNG`); every array choice draws
   once, even a one-element array (`OO_EXPANDER_RANDOM % [value count]` when `count > 0`, `:717`); `%R` is replaced once per expansion,
   at the end (`OldRandomDigrams`: `gen_rnd_number() & 3`, then `len + 1` draws of `& 0x3e`). So the sim cannot compute the legal status
   from the seed alone: it must replay the name expansion's draws, which needs the `nom*` tables' shape (array sizes and nested keys) in
   the sim's inputs. The order of the two `stringWithFormat` arguments does not matter for the count, only for which part gets which
   draws (UI). Recommended: one pure walker in the sim (`src/sim/world/crew.ts` or beside it) that advances the state over the compiled
   tables and returns the string; the sim discards the string, the UI calls the same function. Content reaches the sim only through the
   step options (`tests/guards/content-boundary.test.ts`: "src/sim must not import the ship catalogue") `[VERIFIED]`, as the debris content
   does.
2. **The origin system's government** (`criminalTendency = government ^ 7`) is needed for every origin 0..255 of the galaxy, but the sim
   receives only the current system's government (`src/sim/sim.ts:301, 515-519`) `[VERIFIED]`. The crew content fact must carry the 256
   governments of the current galaxy.
3. **`%H` is the current system's name at expansion time** (`GetSystemName`: `[UNIVERSE getSystemName:[PLAYER systemID]]`,
   `OOStringExpander.m:1075-1083`), and `nom1` has a `"%H[nom2]"` choice. Oolite fixes the name at creation; Wegolite expands it in the UI,
   so a name with `%H` changes if the player jumps with the capsule in the hold. Draw counts are unaffected (`%H` draws nothing). FIDELITY
   row; no state for it.

**CONTEXT impact:** D-11 is satisfied by the existing report card (planner's choice of header text; no owner question). Plan order
changes: the content plan (names, texts, governments) must land before the crew port.

### T5. The first-use hint (D-13)

The mechanism is `src/app/hints.ts`: `createHintController({ seen, onSeen })`, `maybeShow(context: HintContext)` once per frame from
`showHint` in `render-driver.ts:1035-1067`, one hint at a time on the message line (or the station message while docked); "fact" hints
are marked seen as soon as they are shown (`aegis`, the gauge hints, `hints.ts:280-300`) `[VERIFIED]`. The ids are the `HintId` union and
`HINT_IDS` in `src/settings/schema.ts:39-75`; seen ids persist in the `localStorage` settings blob `wegolite.settings`
(`src/settings/store.ts:5-8`) under `hintsSeen`, at most `MAX_HINTS_SEEN = 16` (12 used), and an unknown id in an old blob is dropped while
a new id is simply not seen yet (`schema.ts:53-61`) `[VERIFIED]`. So the hint is one new `HintId` (for example `"escapeCapsule"`), one
`hintText` case, one `HintContext` field and one "fact" branch that marks it seen when shown.

**Trigger.** A read-only sim helper in the style of `towedToPlayer` (`scoop.ts:160-178`: reads `world.store.live`, keeps ids inside the
sim) `[VERIFIED]`: true when a live, non-dead `kind: "ship"` entity of the capsule kind (not a hulk) is within `SCANNER_RANGE` (25,600 m,
`src/sim/ai/priority/helpers.ts:83`) of the player. `showHint` passes it in `HintContext`. The helper is the first `src` reader of the
capsule key, so it ships in or after the commit that updates `tests/guards/capsule-explosion-tripwire.test.ts` (D-09). Settings is not a
save; adding an id needs no migration.

**CONTEXT impact:** none.

### T6. Assumptions A1-A6 and Open Questions 1-3

- **A1** resolved: the reserve stays 104 (T1, arithmetic and the empty-world measurement).
- **A2** partly resolved: NPC-only abandonment is rare (T1, 0 qualifying hits in 60 simulated minutes); the traffic run after the
  switch-on remains the check.
- **A3** unchanged (names only).
- **A4** refuted: station launches and escorts get their crew through `setSingleCrewWithRole:`, whose origin is `[self homeSystem]`
  (`ShipEntity.m:6870-6877`), and `home_system` defaults to the current system at setup (`ShipEntity.m:714`); escorts use pilot role
  `police` for a police mother, else `bounty ? pirate : hunter` (`ShipEntity.m:1692-1697, 1716-1718`). Only ships added by
  `addShips`-style population (`Universe.m:1991-1995, 2557-2560, 2642-2646`) use `Ranrot() & 255` `[VERIFIED: read this session]`.
  Wegolite's entity has `homeSystem` (`src/sim/world/entity.ts:231`); use it for station launches and escorts.
- **A5** still `[ASSUMED]`: GNUstep's `capitalizedString` is believed to upper-case the first character after whitespace and lower-case
  the rest, treating `’` as part of the word ("A’Er" → "A’er"). The GNUstep source is not available here. Mitigation: one name vector
  with the `A’` digram from the reference container (`tools/oolite-reference/run-remote.sh`) in the name plan, or a FIDELITY note.
- **A6** see A2.
- **Open Question 1** answered as far as NPC-only traffic goes (T1); the player's fights are the main source.
- **Open Question 2** answered (`OOCharacter.m:218-283`) `[VERIFIED]`: `pirate*` legal `(0x08 | (a & b)) & 0x7f`, insurance kept from
  `basicSetUp`, no draw; `trader*` legal 0, insurance `[0, 125, 250, 500][gen_rnd_number() & 3]`; `hunter*` legal 0, insurance 500 only
  when `gen_rnd_number() & 3 == 3`, **otherwise the `basicSetUp` insurance is kept**; `police*` legal 0, insurance 125; `miner` (exact
  match) legal 0, insurance 25; `passenger` legal 0, `[25, 125, 250, 500][draw & 3]`; `slave` 0 and 0; `thargoid` legal 100; any other
  role (for example `escort`, `wingman`) keeps `basicSetUp`'s values. The draws after `basicSetUp` come from the restored global stream
  (Wegolite: the `crew` stream).
- **Open Question 3** answered (T3): no seam; `ai = null` while towed and a fresh shuttle AI on release, no new field.

### T7. Plan estimate after the folds

See "Plan Estimate and Split" below: **11 plans**, one phase (at, not past, CONTEXT's split threshold of about 11).

## Findings on the research flags

### F1. Where abandonment happens and in what order (Pitfall 19)

Oolite, `takeEnergyDamage` (`ShipEntity.m:11418-11574`) `[VERIFIED: /home/opencode/git/oolite/src/Core/Entities/ShipEntity.m:11418-11574]`:
dead return; `energy -= amount`; heat; hunter and cloak bookkeeping; `setPrimaryAggressor`/`FoundTarget`; `broadcastHitByLaserFrom`; if
`energy > 0` `respondToAttackFrom` (which delivers `shipBeingAttacked` synchronously); `noteTakingDamage`; then

```objc
if ((energy < maxEnergy * 0.125 || (energy < 64 && energy < amount * 2)) && [self hasEscapePod] && (ranrot_rand() & 3) == 0) // 25% chance he gets to an escape pod
    [self abandonShip];
```

(line 11569, verbatim), inside the `else` of `if (energy <= 0)`, after the `energy < maxEnergy * 0.25` energy-low message. Only
`takeEnergyDamage` calls `abandonShip` in the engine (`rg` finds only `ShipEntity.m:11571` and the JS `ship.abandonShip()`); collisions
(`takeScrapeDamage`) and heat do not. In Wegolite every applied laser hit already passes through `postHitReaction`
(`src/sim/combat/step.ts:1000-1200`), which reads `HitReaction {victim, aggressor, kind: "laser", lethal, energyRemaining}`
(`src/sim/combat/ledger.ts`), broadcasts the offence inline and queues `shipAttacked`.

**Recommendation.** Abandon inside `postHitReaction`, after the offence broadcast and the victim's own attack response, for a non-lethal
hit, in ledger order. Test: `energyRemaining < 0.125 * maxEnergy || (energyRemaining < 64 && energyRemaining < 2 * damage)`, pod
present (F3), roll `(draw & 3) === 0` from the `abandon` stream keyed by victim id and tick plus the hit's ordinal in the ledger (two
hits on one victim in one tick get two rolls, as in Oolite). The victim's `shipAttacked` for that hit must be **delivered inline**
(`deliverAiEventNow`) before the abandonment, then `shipLaunchedEscapePod` inline, then the AI is nulled; a queued event would be
dropped once `ai` is null. Later records of the same tick see the hulk: no offence broadcast (CLASS_CARGO broadcasts nothing,
`src/sim/world/offence.ts`), no reaction, and the full bounty if a later record kills it (F9).

### F2. The hulk hand-off

`abandonShip` (`ShipEntity.m:11576-11638`) `[VERIFIED: ShipEntity.m:11590-11632]`, verbatim core:

```objc
[self setAITo:@"nullAI.plist"];
behaviour = BEHAVIOUR_IDLE;
frustration = 0.0;
[self setScanClass:CLASS_CARGO]; // we're unmanned now!
thrust = thrust * 0.5;
if (thrust > 5)
    thrust = 5; // 5 is the thrust of an escape-capsule
desired_speed = 0.0;
if ([self group])
    [self setGroup:nil]; // remove self from group.
if (![self isSubEntity] && [self owner])
    [self setOwner:nil]; // unset owner, but not if we are a subent
```

then every escort leaves the group and owns itself, and the escort group is released. It runs only `if ([self launchEscapeCapsule] !=
NO_TARGET)`: a capsule that cannot spawn means no abandonment. The Wegolite entity doc (`src/sim/world/entity.ts:340-400`) already lists
these hand-offs against existing fields (`hulk`, `escapePodsLaunched`, `ai = null`, `scanClass`, `groupId`, `ownerId`; thrust derived
from `hulk`). `nullAI.plist` only pauses (`UPDATE = ("pauseAI: 3600")`, `Resources/AIs/nullAI.plist`) `[VERIFIED: nullAI.plist]`.

**Pitfall found (acceptance R5).** `abandonShip` does not clear the primary target. The traffic run's frozen R5 rule counts a ship that
is IDLE with a target or a leader for more than 180 s as a violation (`tests/acceptance/traffic-run.ts:662-669`, `idlesWithCause`:
`if (ship.behaviour !== "IDLE") return false; ... return [ship.targetId, ship.leaderId].some((other) => other !== NO_ENTITY && other
!== id);`) `[VERIFIED: tests/acceptance/traffic-run.ts:662-669]`. A hulk that keeps `nav.targetId` would fail the seed once it lives
180 s. Clear `nav.targetId` at abandonment. In Oolite nothing reads a null-AI hulk's target, so clearing it has no observable effect;
record it in the hulk FIDELITY row anyway. The harness itself is frozen and must not be touched.

### F3. The pod fitting and the capsule launch

- Fitting: `oo_fuzzyBooleanForKey:@"has_escape_pod"` at setup (`ShipEntity.m:320-341`), a `randf() < p` draw; Wegolite's stateless
  `podfit` purpose (code 16) replaces the global draw. Count at launch: `n_pods = [shipinfoDictionary
  oo_unsignedIntForKey:@"has_escape_pod"]` (`ShipEntity.m:10822`) `[VERIFIED: ShipEntity.m:10808-10853]`; `0.95` and `yes` read as 0,
  `1` as 1. Every compiled stock value is in 0..1 (`tools/oolite-ingest/convert/npc-ships.test.ts:1960-2056` pins "the count is 0 or 1,
  so no passengers"). Passenger pods never launch from stock data: the Out of Scope entry is confirmed.
- Pod probabilities (compiled `src/content/generated/ships-npc.json`): anaconda 0.95, anaconda-pirate 0.95, boa 0.75, boa-mk2 1,
  boa-mk2-pirate 1, boa-pirate 0.75, cobra3-alternate 0.95, cobra3-pirate 0.85, cobra3-player 0.95, cobra3-trader 0.95, ferdelance 0.25,
  python 0.75, python-blackdog 0.75, python-trader 1, viper 1, viper-interceptor 1, viper-pursuit 1; every other hull 0.
- `cobra3-player` (the player's abandoned doppelganger) must never eject (Phase 27-08 note): exclude it by the doppelganger test.
- Crew transfer, verbatim (`ShipEntity.m:10830-10839`): `[ch setLegalStatus:[self legalStatus] | [ch legalStatus]];` then
  `mainPod = [self launchPodWithCrew:crew]; if (mainPod) { result = mainPod; [self setCrew:nil]; [self setHulk:YES]; }`, then
  `if (mainPod) [self doScriptEvent:OOJSID("shipLaunchedEscapePod") withArgument:mainPod andArgument:passengers];`. The legal OR uses
  the **ship's** bounty.
- `launchPodWithCrew` (`ShipEntity.m:2047-2069`) `[VERIFIED]`: role `escape-capsule` (default), `setOwner:self`, temperature
  `randomEjectaTemperatureWithMaxFactor:0.9`, `setCommodity:@"slaves" andAmount:1`, `setCrew:`, `switchAITo:@"oolite-shuttleAI.js"`,
  `dumpItem:`.
- `dumpItem` (`ShipEntity.m:10903-10988`): eject speed 100 for an NPC crew pod, recoil, `aft_eject_position`, box push, three
  `(randf() - randf()) / eject_speed` jitters, velocity = forward * flightSpeed + ejection normal * speed; a crew pod's orientation is
  `quaternion_rotation_between(v_eject_normal, kBasisZVector)` with no tumble; no `cargoDumpedNearby` (that is `dumpCargoItem`).
  Wegolite's `ejectPod` (`src/sim/world/eject.ts`) does all of this for cargo plus a tumble, a `kind: "cargo"` spawn and a
  `broadcastDump`. The capsule needs a crew branch: `kind: "ship"`, `specKey` `escape-capsule`, no tumble draws, no broadcast, jitter
  drawn from the `abandon` (or `crew`) stream, not `eject`, so a same-tick cargo dump by the same ship cannot share draws
  (`eject` is keyed per dumper and tick: "A ship dumps at most one pod per tick", `src/sim/rng.ts:101`).
- The spawn is refused at the debris cap (`debrisAdmitted`, `DEBRIS_ENTITY_LIMIT = 0.95 * MAX_ENTITIES`, `src/sim/world/debris.ts:282`
  `[VERIFIED]`); a refused capsule means the ship is not abandoned.

### F4. The crew character

Oolite creates a character for every piloted ship at spawn (`Universe.m:1991-1995, 2557-2560, 2643-2646`:
`randomCharacterWithRole:role andOriginalSystem:Ranrot() & 255`; escorts `setSingleCrewWithRole:pilotRole`, where `pilotRole` is
`police` for a police mother, else `bounty ? @"pirate" : @"hunter"`, `ShipEntity.m:1690-1717` `[VERIFIED]`; station launches pass their
own roles). `randomCharacterWithRole` draws the six seed bytes `seed.a..f = Ranrot() & 0xff` (`OOCharacter.m:94-110`) `[VERIFIED]`.

`basicSetUp` (`OOCharacter.m`, read this session) `[VERIFIED: /home/opencode/git/oolite/src/Core/OOCharacter.m basicSetUp, castInRole,
species]`, deterministic from the seed and the galaxy data:

```objc
seed_for_planet_description(genSeed);
NSDictionary* originInfo = [UNIVERSE generateSystemData:[self planetIDOfOrigin]];
...
int criminalTendency = government ^ 0x07;
...
seed_RNG_only_for_planet_description(genSeed);
if ([species hasPrefix:@"human"]) {
    genName = [NSString stringWithFormat:@"%@ %@", OOExpandWithSeed(genSeed, @"%R"), OOExpandKeyWithSeed(genSeed, @"nom")];
} else { ... OOExpandWithSeed(genSeed, @"%R"), OOExpandWithSeed(genSeed, @"%R") ... }
[self setShortDescription:OOExpandKeyWithSeed(genSeed, @"character-generic-description", species, planet)];
[self setLegalStatus:0]; // clean
int legalIndex = gen_rnd_number() & gen_rnd_number() & 0x03;
while (((gen_rnd_number() & 0xf) < criminalTendency) && (legalIndex < 3)) { legalIndex++; }
if (legalIndex == 3) {
    [self setLegalStatus:criminalTendency + criminalTendency * (gen_rnd_number() & 0x03) + (gen_rnd_number() & gen_rnd_number() & 0x7f)];
}
...
if (legalIndex == 0) { int insuranceIndex = gen_rnd_number() & gen_rnd_number() & 0x03; /* 1 -> 125, 2 -> 250, 3 -> 500 */ }
setRandomSeed(savedRNGSeed); RANROTSetFullSeed(savedRANROTSeed);
```

`species`: `int species = [self genSeed].f & 0x03;` 3 → inhabitants of system `genSeed.e`, else of the origin system, lowercased and
trimmed. `castInRole` runs after the seeds are restored: `pirate*` → legal `(0x08 | (genSeed.a & genSeed.b)) & 0x7f`, insurance kept;
`trader*` → legal 0, insurance by `gen_rnd_number() & 0x03` (0, 125, 250, 500) from the **global** stream; `hunter*`, `police*`,
`miner`, `passenger`, `slave` have their own fixed or drawn values (read lines 219 onward). `gen_rnd_number` (`legacy_random.c:201-217`)
`[VERIFIED]`:

```c
x = (rnd_seed.a * 2) & 0xFF;  a = x + rnd_seed.c;  if (rnd_seed.a > 127) a++;
rnd_seed.a = a & 0xFF;  rnd_seed.c = x;
a = a / 256;  x = rnd_seed.b;  a = (a + x + rnd_seed.d) & 0xFF;
rnd_seed.b = a;  rnd_seed.d = x;  return a;
```

`seed_RNG_only_for_planet_description` sets `rnd_seed = {a: s.c, b: s.d, c: s.e, d: s.f}` (`legacy_random.c:177-183`).

**Name generation** is a UI port: `%R` is expanded in a second pass (`ExpandPercentR`), once per expansion context, by
`OldRandomDigrams`: `len = gen_rnd_number() & 3`, then `len + 1` digrams at `gen_rnd_number() & 0x3e`, `capitalizedString`
(`OOStringExpander.m:1134-1150`) `[VERIFIED]`; array choices use `gen_rnd_number() % count` (`OO_EXPANDER_RANDOM`, line 43, no good-RNG
option here). So inside `[nom]` the array choices draw first and the context's single `%R` last. The digram table already ships in
`src/content/generated/comms.json` (`"digrams": "ABOUSEITILETSTONLONUTHNOALLEXEGEZA..."`); the `nom`, `nom1`, ... surname tables
(`descriptions.plist:934-`) and `character-generic-description` (`"a [species] from [planet]"`, line 2122) are not compiled yet.
`src/ui/comms-text.ts` expands `%R` with the UI random, which is fine for comms but wrong for a name that must be stable: write a
separate deterministic expander.

**Correction (top-up T4, T6).** The `...` elided above hides a dependency: the name expansions (`%R` and `[nom]`) draw from the same
`gen_rnd_number` stream **before** `legalIndex` and the insurance, so the legal status and insurance are not a function of the seed
alone; the sim must replay the name's draws over the compiled `nom*` tables (one shared walker for sim and UI) and needs the
governments of all 256 systems of the galaxy for `criminalTendency`. Escorts and station launches take their origin from
`homeSystem`, not from a draw (A4 refuted). `castInRole` is read in full in T6. `%H` in a surname is the system at expansion time
(FIDELITY row).

**Recommendation.** Create the crew lazily at abandonment (not at spawn, so no population stream or fixture moves): seed bytes from the
`crew` stream keyed by the ship, origin `draw & 255` (escorts: the home system, as Oolite), role from the ship's spawn role (escort rule
above), `basicSetUp` legal and insurance exactly from the seed, `castInRole` draws from the `crew` stream, then the legal OR with the
ship's bounty. Store only the existing `CrewRecord {seed, originSystem, legalStatus, insuranceCredits}` (`src/sim/world/crew.ts`); the
name and description are derived in the UI. One FIDELITY row: keyed streams replace Oolite's global Ranrot and gen_rnd_number draws,
and the character is drawn at abandonment rather than at spawn (unobservable, since nothing reads it earlier).

### F5. The shuttle tree (AI-17)

`oolite-shuttleAI.js:31-95` `[VERIFIED]`: flags `sendsDistressCalls`, `allowPlanetaryLanding`; comms role `"escapepod"` for an
`escape-capsule` (line 39); friendly roles `["oolite-pirate-victim"]`; priorities: InCombat → FleeCombat; HostileStationNearby →
SetDestinationToNearestStation + LeaveVicinityOfDestination (reconsider 20); HasSelectedStation → {SelectedStationNearby →
SetSelectedStationForDocking + DockWithStation (30); SetDestinationToSelectedStation + ApproachDestination (30)}; HasSelectedPlanet →
{preconfiguration SetDestinationToSelectedPlanet; NearDestination → LandOnPlanet; ApproachDestination (30)}; InInterstellarSpace →
witchspace template; SelectShuttleDestination + ApproachDestination (reconsider 1).

Every piece exists in Wegolite's priority port except `configurationSelectShuttleDestination` (`oolite-priorityai.js:4269-4316`)
`[VERIFIED]`: possibles = planets + stations, distance > `collisionRadius + 10000`, a planet or a friendly station with `maxSpeed <
ship.maxSpeed / 5`, the near list (≤ `5 * mainPlanet.radius`) preferred, `Math.floor(Math.random() * n)` (Wegolite: the AI stream), and
for a station `communicate("oolite_selectedStation", destination, 4)`. The interstellar branch is unreachable in Wegolite (no
interstellar space) but must be ported as an always-false condition so the tree matches.

- Comms: the priority comms table (`oolite-priorityai.js:6681-6717`) `[VERIFIED]` has no `escapepod` role; a capsule falls back to the
  `generic` templates (`oolite_thanksForHelp`, `oolite_surrender`). `oolite_eject` and `oolite_selectedStation` have no template, so
  nothing is sent. `sendsDistressCalls` is already ported (`src/sim/ai/priority/responses.ts:250, 462, 496`), so "capsules send
  distress calls" is a free consequence to test, not new code.
- Oracle: the AI fixtures (`tests/oracles/ai/fixtures/{core,defence,escort,group,hunter,pirate,police,station,trader}`) have no shuttle
  role. Record shuttle scenarios with `tools/ai-harness/ai-record.ts` (pinned tree, `OOLITE_SRC`); add the role file to
  `AI_ROLE_FILES` and update the reachability manifest (`tests/oracles/ai/fixtures/manifest.json`, `tools/ai-harness/ai-reach.ts`):
  `shipLaunchedEscapePod` gets its producer, which is exactly what `tests/guards/ai-reachability.test.ts` (D-18) demands.
- **Todo `2026-12-16-approaching-planet-surface-event` (MUST).** The shuttle tree is the first with `allowPlanetaryLanding` true
  (`CUT_FLAGS = ["allowPlanetaryLanding"]`, `responses.ts:1106-1118`). Oolite's engine sends `shipApproachingPlanetSurface` while the AI
  registers `approachingPlanetSurface` (`oolite-priorityai.js:4890`), so in Oolite the handler never runs; Wegolite's `stepLandings`
  posts it and `standardApproachingPlanetSurface` (`responses.ts:708-725`) would switch a capsule passing the surface into
  `LAND_ON_PLANET`. Port Oolite's effective behaviour (the handler never fires), with a test, and close the todo.

### F6. The police and defender self-destruct (AI-10) - correction

`oolite-priorityai.js:5579-5589` `[VERIFIED]`: `shipLaunchedEscapePod` communicates `oolite_eject` (priority 1) and, if the flag
`selfDestructAbandonedShip` is set, starts `Timer(this.ship.script, function(){ this.ship.explode() }, 10)`. The flag is set only by
`oolite-policeAI.js:37` and `oolite-defenseShipAI.js:38` (the latter only for CLASS_POLICE defence ships). The timer lives on the
**ship script**, so it survives the switch to the null AI. `ship.explode()` (`OOJSShip.m`, RemoveOrExplodeShip) sets energy 1 and takes
5e8 damage from nil: a normal explosion with debris and no kill credit.

So **only the abandoned police or police-class defender hull destroys itself**, 10 s after its own ejection. Other hulks are not
attacked: the police predicates exclude CLASS_CARGO (`oolite-priorityai.js:2196-2220`), `conditionScannerContainsEscapePods` needs a
scoop (police hulls have none, `src/sim/ai/priority/conditions-law.ts:62-67`: "No police hull can scoop either, so Oolite's answer for
one is false before its scan"). SC1's "police and station defenders destroy it 10 s later" reads as if they shoot other hulks; it should
be reworded with the owner (Open Owner Decision 1).

Implementation: at abandonment, when the tree flag `selfDestructAbandonedShip` is set, write `selfDestructTick = tick + 1200` (the field
exists, E-320 anchors "Phase 32 writes the abandonment tick plus 1,200"); at that tick, `killShip` with `NO_ENTITY` as killer and the
debris context; remove `selfDestructAbandonedShip` from `SET_BUT_CUT_FLAGS` (`responses.ts:1115-1116`, `selfDestructAbandonedShip:
"E-320"`) and close E-320.

### F7. The dock settlement (LAW-05)

`processEscapePods` (`PlayerEntityContracts.m:61-140`) `[VERIFIED]`, called at `PlayerEntity.m:6333` before `[self unloadCargoPods]` and
the import check ("escape pods must be cleared before this happens"):

- `government` of the current system (interstellar → 1).
- Pods with crew leave the cargo; per rescuee:
  - insurance and legal: `reward = (5.0 + government) * legalStatus`, `insurance = 10 * insuranceCredits`;
    `if (government > (Ranrot() & 7) || reward >= insurance)` → capture-alt text, `credits += reward`; else rescue-alt text,
    `credits += insurance - reward`.
  - insurance only: `credits += 10 * insuranceCredits`, rescue text.
  - legal only: `credits += (5 + government) * legalStatus`, capture text.
  - neither: `[shipCommodityData addQuantity:1 forGood:@"slaves"]`, no line.
- Credits are decicredits (Wegolite's unit too). The `-alt` texts are arrays; `chooseStringForKey` picks `Ranrot() % count`
  (`Universe.m:9695-9703`) `[VERIFIED]`, a second draw that changes only the wording.
- Texts (`descriptions.plist:2126-2135`) `[VERIFIED]`: `"For rescuing %@, %@, their insurance pays %@ ₢.\n"`, `"For capturing %@, %@,
  you’re paid a bounty of %@ ₢.\n"`, and two variants of each `-alt` key.

**Recommendation.** A pure sim function `settleRescuees(hold, government, draw)` returning credits, the slave tonnes and one record per
rescuee (branch, amounts, crew), called first in the docked arm (`src/app/session/event-router.ts:555`, before `unloadHold()`, then
`checkManifest("import")` at 557 and `payFine()` at 558) `[VERIFIED: event-router.ts:545-560]`. The `Ranrot() & 7` draw needs a stateless
stream: add purpose code 20 (for example `"settle"`) keyed by the docking tick and the rescuee index; `rescue` (19) is the player's
ejection and must not be reused. The text variant is picked by the UI (no state). The slave tonne lands in the manifest before the import
check, so an unclean slave import may mark the player as Oolite does. The docking report needs more than the single station message line
(the UI shows one line today).

### F8. Scooping a capsule

- Oolite `scoopUpProcess` (`ShipEntity.m:11249-11376`): hold-full check, then for a pod with crew the message `scoop-captured-character`
  ("You captured [characterName].") when legal, `scoop-rescued-character` when insured, else `scoop-got-slave` ("You captured a
  slave."), 4.5 s (`descriptions.plist:540-543`) `[VERIFIED]`.
- `getTractoredBy` (`ShipEntity.m:3720-3800`) switches the towed ship to `nullAI.plist` and `BEHAVIOUR_TRACTORED`; escaping the tow
  restores the AI. Wegolite's `releaseTow` returns a pod to IDLE: a capsule needs its AI suspended and restored. (Top-up T3: the
  "restore" builds a **fresh** shuttle script from its file name, so Wegolite sets `ai = null` in tow and creates a new shuttle AI on
  release or relaunch; no stored AI slot. The tow itself is cargo-only today and must be extended to the ship-kind capsule.)
- Wegolite `canScoop` (`src/sim/combat/scoop.ts:139-155`) `[VERIFIED]` refuses it today: `if (pod.kind !== "cargo" || pod.scanClass !==
  "CLASS_CARGO") return false; if (pod.podCommodity === "" || pod.podAmount <= 0) return false;`. Widen to `kind: "ship"` with role
  `escape-capsule`, CLASS_CARGO, `podCommodity` `slaves`, `podAmount` 1. A hulk stays unscoopable (no commodity), as in Oolite.
- `stowCaptures` (`scoop.ts`) writes `{ commodity, amount }` only: the crew must ride into `HoldPod.crew`, and through the three hold
  copies STATE.md names (`npc-hold.ts:87`, `internal-damage.ts:190`, `probe-publisher.ts:182`). The `cargoScooped` event needs the crew's
  legal and insurance (or the record) for the message.
- NPC side: the salvage condition counts CLASS_CARGO with a commodity (`oolite-priorityai.js:2331-2336`), so pirates, hunters and the
  station AI will see capsules: "pirates salvage capsules" is a free consequence to test. `behaviourCollectTarget`
  (`src/sim/npc/behaviours/collect.ts`) already accepts any CLASS_CARGO body with a commodity.

### F9. Kill rewards

Oolite `collectBountyFor` (`PlayerEntity.m:6042-6094`): `killIsCargo = CLASS_CARGO && commodityAmount > 0 && !isHulk` → bounty/10 and
no kill. A hulk pays its full bounty and counts; a capsule (bounty 0, slaves x1) pays 0 and does not count. Wegolite's `killReward`
(`src/sim/law/bounty.ts:40-54`) `[VERIFIED]` pays every CLASS_CARGO `score / 10` uncounted (`case "CLASS_CARGO": case "CLASS_BUOY": case
"CLASS_ROCK": return { decicredits: Math.trunc(score / 10), counted: false };`): `killVictimOf` must pass the hulk flag and the hulk branch
must pay the full score, counted. Shooting a capsule is no offence (CLASS_CARGO victims broadcast nothing,
`ShipEntity.m:12261-12290`).

### F10. The capsule's explosion

Oolite `becomeExplosion` (`ShipEntity.m:7905-8110`): an authored `explosion_type` replaces the default cloud. The capsule's record
(`ships-npc.json`) has `explosionType` `[slowcloud, fastspark, flash]`: a big fragment burst, a small fragment burst and a flash, no
default cloud. Debris: `n_alloys = sqrtf(sqrtf(mass / 6000))` ≈ 0.567 for 618.88 kg → 0 to 2 wrecks (when fewer than 128 live,
`WRECKAGE_ENTITY_LIMIT = 0.5 * MAX_ENTITIES`, `debris.ts:289`), no plates, no cargo pods.

Wegolite draws the default cloud and flash for every hull (`event-router.ts:1160-1173`, the `shipDestroyed` arm). The burst kinds
`"small" | "big"` exist (`src/render/bodies/explosions.ts:243`) for the player's explosion, but fragment sprites are not vendored (todo
`2026-12-16-explosion-fragment-sprites`). ~~**Recommendation (Open Owner Decision 2):** flash only for the capsule, FIDELITY row beside
E-173, no new asset~~ (superseded: the owner chose Oolite's bursts, CONTEXT D-06). **Correction (top-up T2):** the capsule's
`slowcloud`/`fastspark` are `OOBigFragmentBurstEntity`/`OOSmallFragmentBurstEntity`, drawn with `oolite-particle-blur.png`, not with the
fragment sprites the todo names; the fragment sprites are the wreck models' (D-08). Update `tests/guards/capsule-explosion-tripwire.test.ts`
and close todo `2026-12-13-capsule-explosion-type` in the same commit (D-09). The debris note above changes with T1: under the recommended
gate the capsule's 0 to 2 wrecks spawn whenever the debris gate admits a piece.

### F11. Entity budget

Each abandonment adds one entity (the capsule); the hulk is the existing ship. `POPULATION_DEBRIS_RESERVE = 104`
(`src/sim/world/limits.ts:410`) is `roundup8(13 + 4 * W)` with `W = 21` measured by
`tests/sim/world/population/debris-reserve.test.ts`. The worst kill now has one capsule more (a hulk killed after its capsule launched):
W = 22 → 101 → still 104 after rounding ~~`[ASSUMED until the measurement test is rerun]`~~ (top-up T1: verified by the formula, and W
itself stays 21 under the recommended wreck gate because the measurement kills in an empty world). Hulks persist until killed (except
police self-destruct) and capsules leave by docking or landing; the traffic run's R6/R7 rules watch the total. T1 measured 0 qualifying
abandonment hits in 60 simulated minutes of NPC-only traffic. Rerun the measurement test and the three acceptance runs after the
switch-on.

### F12. Save and hash

`WORLD_SNAPSHOT_VERSION = 6` (`src/sim/world/snapshot.ts:177`) `[VERIFIED]`; the snapshot already has `crew`, `hulk`,
`selfDestructTick`, `escapePodsLaunched`, and `HoldPodSnapshot.crew`. No version bump. Pristine-omit hashing means a world that never
abandons hashes as today, so existing goldens hold until the switch-on.

### F13. The "nothing ejects" stand-ins to remove (stale checklist)

| Place | Today | Phase 32 |
|-------|-------|----------|
| `src/sim/world/view-impl.ts:1122-1125` | `case "EQ_ESCAPE_POD": case "EQ_ECM": case "EQ_MISSILE": return false;` | `EQ_ESCAPE_POD` true while the `podfit` roll passed, `escapePodsLaunched === 0`, not a hulk |
| `src/sim/ai/priority/helpers.ts:799-801` | `isDerelict` = `kind === "wreckage"` | also a hulk (`OOJSShip.m:994` isDerelict = isHulk) |
| `src/sim/ai/priority/conditions-law.ts:62-67` | always false (E-368) | keep false with a reason rewrite: no police hull scoops; port the real predicate if cheap |
| `responses.ts:742-750` | comment "no NPC launches an escape capsule" | port the timer (F6) |
| `responses.ts:1115-1116` | `selfDestructAbandonedShip: "E-320"` | remove |
| FIDELITY E-195 (line 239), E-320 (240), E-368 (348) | "no NPC ejects until Phase 32" | close or reword |
| `tests/guards/ai-reachability.test.ts` manifest | `shipLaunchedEscapePod` producer `none` | real producer |
| `tests/guards/capsule-explosion-tripwire.test.ts` | fails on the first `"escape-capsule"` literal in `src` | update with the explosion decision |
| `src/sim/npc/proximity.ts` `SHIPS_ARE_CREWED = true` | every ship crewed | a hulk is crewless (`setProximityAlert` returns for no crew, `ShipEntity.m:6116`): hulks get no proximity alert |
| PROJECT.md "NPCs carry no missiles and no escape pod in v2.4" | Key Decision | amend for pods |
| `tests/guards/v25-seams-tripwire.test.ts`, `tests/sim/world/capsule-records.test.ts` | seams | check which fire |

## Standard Stack

No new libraries. The phase uses the existing TypeScript sim, Three.js render, Vitest, fast-check (property tests) and Playwright.

## Package Legitimacy Audit

No external package is installed by this phase. **Packages removed due to [SLOP]:** none. **Flagged [SUS]:** none.

## Architecture Patterns

### System flow

```
laser shot ─▶ applyLedger (energy, records) ─▶ postCombatReactions
                                                   │ per non-lethal hit, ledger order
                                                   ▼
                     offence broadcast ─▶ victim shipAttacked (inline when it abandons)
                                                   │
                     abandon test (energy, pod, "abandon" draw & 3 == 0)
                                                   │ yes, capsule admitted
                                                   ▼
        crew = makeCrew(seed from "crew", origin, role) │ legal |= ship bounty
        capsule = ejectPod crew branch (kind "ship", escape-capsule, slaves x1, shuttle tree)
        shipLaunchedEscapePod delivered inline (police/defender: selfDestructTick = tick + 1200)
        hulk hand-off (ai null, IDLE, CLASS_CARGO, speed 0, target cleared, group/owner/escorts released)
                                                   │
                     ┌─────────────────────────────┼───────────────────────────────┐
                     ▼                             ▼                               ▼
     capsule flies shuttle tree        player scoops capsule               hulk drifts; killed later
     (dock stand-in / land)            (AI suspended in tow; HoldPod.crew)  pays full bounty, counted;
     retireShip("docked"/"landed")     scoop message                        police hull: self-destruct tick
                                                   │
                                     docked: settleRescuees (purpose 20 draw)
                                     ─▶ credits, slave tonnes, report lines ─▶ unloadHold ─▶ import check ─▶ fine
```

### Recommended module layout

```
src/sim/world/crew.ts          # existing record + new makeCrew (basicSetUp/castInRole port, legacy gen_rnd_number)
src/sim/world/abandon.ts       # NEW: abandonment test and hulk hand-off (called from postHitReaction)
src/sim/world/eject.ts         # crew branch for the capsule
src/sim/law/rescue.ts          # NEW: settleRescuees (pure)
src/sim/ai/priority/trees.ts   # shuttle tree; configurations-*.ts: configurationSelectShuttleDestination
src/ui/crew-name.ts            # NEW: deterministic name and short description from the seed
tools/oolite-ingest/convert/   # compile nom*, character-generic-description, rescue and scoop texts
```

(File names marked NEW are suggestions `[ASSUMED]`.)

### Patterns to follow

- **Inline AI delivery for a ship whose AI is about to change.** Use `deliverAiEventNow` for the victim's `shipAttacked` and for
  `shipLaunchedEscapePod`; `postAiEvent` would be dropped with the null AI.
- **Stateless keyed draws.** Every new draw forks `forkSeed(worldSeed, id, purpose)` mixed with the tick; codes are a one-way contract
  (`src/sim/rng.ts:60-200`).
- **One docked entry.** Settlement goes through the docked arm reached from `enterDocked` (`src/sim/dock/enter.ts`, guard
  `tests/guards/docked-entry.test.ts`).
- **Text out of the sim.** The sim stores the seed and amounts; the UI expands names and picks the wording variant.

### Anti-patterns to avoid

- Queueing the abandonment as an AI event or doing it after the kill pass: Oolite's order is per hit, inside the damage.
- Drawing the capsule jitter from `eject`: collides with a same-tick cargo dump.
- Creating crews at spawn: moves every population stream and fixture for no observable gain.
- Reusing `comms-text.ts`'s `%R` (UI random) for crew names.
- Making the capsule a new `EntityKind` (roadmap forbids it).

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Capsule spawn and kinematics | a new spawner | `ejectPod` crew branch, `spawnEntity` | box push, recoil, cap gate already right |
| Destroying the self-destructing hull | a custom removal | `killShip(world, id, NO_ENTITY, events)` with debris | explosion, debris, `shipDestroyed`, no credit |
| Capsule docking and landing | new dock code | `captureDockingShips` / `stepLandings` → `retireShip` | stand-in dock owns it (S10) |
| Shuttle behaviours | new behaviours | existing priority ports (FleeCombat, DockWithStation, LandOnPlanet, ApproachDestination) | oracle-checked |
| Distress calls | new broadcast | `broadcastDistressMessage` via `sendsDistressCalls` | already ported |
| Oracle data | hand-written expectations | `tools/ai-harness/ai-record.ts` on the pinned tree | real Oolite JS |
| Snapshot fields | new fields | v6 `crew`, `hulk`, `selfDestructTick`, `escapePodsLaunched` | Phase 27 put them in |

## Common Pitfalls

### Pitfall 18-23 (from `.planning/research/PITFALLS.md:521-690`)
Applied above: abandonment order (19, F1), the hulk leaving the priority set and its AI (F2), crew determinism (F4), the settlement order
before `unloadHold` (F7), the scoop and tow AI (F8), the explosion type tripwire (F10).

### Pitfall A: the frozen R5 idle rule
**What goes wrong:** a hulk keeps its target and is IDLE for more than 180 s, so the traffic run fails a seed. **Avoid:** clear
`nav.targetId` at abandonment; test a hulk's sample against `idlesWithCause`'s logic.

### Pitfall B: the approaching-planet-surface handler
**What goes wrong:** capsules flying past the planet switch to landing, which Oolite never does. **Avoid:** resolve the todo with the
shuttle tree (F5).

### Pitfall C: stream collisions
**What goes wrong:** the capsule jitter, the crew seed and the abandon roll share draws with the same tick's dumps or rolls. **Avoid:**
separate purposes (`abandon` for the roll and jitter, `crew` for the character) and a hit ordinal in the abandon key.

### Pitfall D: the doppelganger
**What goes wrong:** the player's abandoned `cobra3-player` (pod 0.95) ejects. **Avoid:** exclude it explicitly; a test with a
doppelganger shot to low energy.

### Pitfall E: kill credit for a hulk
**What goes wrong:** a hulk pays bounty/10 because it is CLASS_CARGO. **Avoid:** pass the hulk flag through `killVictimOf`; test both.

### Pitfall F: tractor without AI suspension
**What goes wrong:** a towed capsule keeps steering, or loses its AI when the tow breaks. **Avoid:** suspend on tow, restore on escape,
as `getTractoredBy` and `behaviour_tractored` do.

### Pitfall G: the docking report
**What goes wrong:** several rescue lines collapse into the single station message. **Avoid:** a multi-line report (browser spec).

## Code Examples

```typescript
// Abandonment test, inside postHitReaction (sketch; names except ctx fields are [ASSUMED])
const kind = shipKindOf(victim);
if (
  !reaction.lethal &&
  !victim.hulk &&
  hasEscapePod(world, victim, kind) && // podfit roll && escapePodsLaunched === 0 && not the doppelganger
  (reaction.energyRemaining < 0.125 * kind.maxEnergy ||
    (reaction.energyRemaining < 64 && reaction.energyRemaining < 2 * reaction.damage)) &&
  (abandonDraw(world.worldSeed, victim.id, tick, hitOrdinal) & 3) === 0
) {
  deliverAiEventNow(world, victim.id, shipAttackedEvent);
  const capsule = launchCapsule(world, victim, tick); // ejectPod crew branch; null when refused
  if (capsule !== null) abandonShip(world, victim, capsule, tick); // shipLaunchedEscapePod inline, then null AI
}
```

```typescript
// Oolite's gen_rnd_number on a 4-byte state (legacy_random.c:201-217), for the crew and the UI name
export function genRndNumber(s: { a: number; b: number; c: number; d: number }): number {
  let x = (s.a * 2) & 0xff;
  let a = x + s.c;
  if (s.a > 127) a += 1;
  s.a = a & 0xff;
  s.c = x;
  a = a >> 8;
  x = s.b;
  a = (a + x + s.d) & 0xff;
  s.b = a;
  s.d = x;
  return a;
}
```

## State of the Art

| Old (HEAD) | Phase 32 | Impact |
|------------|----------|--------|
| No NPC ejects (E-195) | Oolite's 1-in-4 abandonment under 1/8 energy | hulks and capsules appear in fights |
| `selfDestructAbandonedShip` set but cut (E-320) | 10 s self-destruct of abandoned police hulls | police hulks explode |
| Capsule record compiled, unused | flies the shuttle tree | new tree, oracle fixtures |
| CLASS_CARGO kill pays /10 | hulk pays full, counted | rating can rise from hulks |

## Todo Triage

| Todo | Bucket | Reason |
|------|--------|--------|
| `2026-12-13-capsule-explosion-type` | Must include | the tripwire fails on the first `"escape-capsule"` literal in `src`; resolves_phase 32 |
| `2026-12-16-approaching-planet-surface-event` | Must include | "Take it with the next plan that edits `stepLandings` or the priority AI's planet behaviours"; the shuttle tree is the first tree with `allowPlanetaryLanding` |
| `2026-12-16-explosion-fragment-sprites` | Worth including (ask owner) → **folded (CONTEXT D-07)** | only if the owner wants Oolite's fragment bursts for the capsule; it vendors two textures and changes the explosion layer. Top-up T2: the sprites serve the wreck models (D-08); the capsule's bursts need the blur texture |
| `2026-12-11-wrecks-never-spawn-in-busy-systems` | Worth including (ask owner) → **folded (CONTEXT D-04)** | a capsule's death wrecks share the 128-live gate; top-up T1 measured it and recommends dropping the separate gate |
| `2026-12-09-light-mask-oolite-particle-blur` | Can wait (top-up note) | vendoring the blur texture for the capsule's bursts (T2) does not decide the flashers' mask, which the owner wants chosen by look |
| `2026-12-16-comms-from-a-ship-that-dies-this-tick` | Can wait | abandonment is not a death; `oolite_eject` has no template |
| `2026-12-13-world-13-faithful-station-queue` | Can wait | capsules dock through the stand-in (S10) |
| `2026-12-09-station-salvager-with-scavengers` | Can wait | the station salvage condition sees capsules; test only |
| `2026-12-07-target-lost-on-destroyed-or-vanished-lock` | Can wait | unless a scooped or self-destructed lock is touched; then the existing silent-drop rule applies |
| `2026-11-11-cargo-purchase-cost-basis-tracking` | Can wait | a scooped capsule's slave tonne is scooped, not bought; note only |
| other pending todos | Can wait | unrelated |

## Plan Estimate and Split

**Updated after the discussion and the top-up (2026-12-19): about 11 plans, one phase.** CONTEXT's threshold is "split along the roadmap
line only if planning grows past about 11 plans"; this estimate sits at it, not past it. Order changed so content lands before the crew
port (T4), and the explosion work is two plans (T2):

1. **Content (names, texts, explosions, assets):** vendor `oolite-particle-blur.png`, `-fragments.png`, `-fragments2.png` with the licence
   rows (subject to the owner's answer on T2); compile `nom*`, `character-generic-description`, the rescue, capture and scoop texts (and
   `-alt` arrays) through `COMMS_ROOT_KEYS`; compile `oolite-fragment-explosion` and `-b`; compile `explosionType` on the wreck records;
   the galaxy's 256 governments and the `nom*` table shape as a crew content fact for the step options.
2. **Crew character port (sim):** `gen_rnd_number`, `basicSetUp` with the shared name walker replaying the name's draws, `castInRole`
   (T6 branches), `makeCrew` from the `crew` stream, origin `homeSystem` for escorts and station launches; vectors computed from the
   Oolite source; `%H` FIDELITY row. Name and short-description strings for the UI from the same walker.
3. **Wreck gate (sim, small):** `wreckAdmitted` on the debris gate, E-74 rewrite, PROJECT.md row, debris-reserve rerun (expect W 21,
   reserve 104). Can fold into plan 4 if the planner prefers; listed alone because it is a `src/sim/world/**` change with its own reruns.
4. **Abandonment and hulk (sim):** as before (F1, F5, F6, F13 rows 1-2 and 9, kill-reward fix). Ejection gated off by one switch.
5. **Scoop, tow and hold crew (sim):** `canScoop` widening, ship-kind TRACTORED with `tractorStep`, `ai = null` in tow and a fresh shuttle
   AI on escape (T3), `HoldPod.crew` through `scoopUp`, `stowCaptures` and `npcHoldScoop`.
6. **Jettison and NPC dump of a crew pod (sim):** the crew branch of `ejectPod` (capsule entity, crew, fresh shuttle AI, eject speed 100,
   crew orientation, no tumble draws; broadcast kept for the player's jettison, D-10).
7. **Settlement and docking report (sim + app):** `settleRescuees`, purpose code 20, before `unloadHold()`, the widened `dockReport` with
   the rescue list (T4), scoop HUD messages from the compiled texts; the first-use hint (T5); browser spec.
8. **Explosion render layer (render):** one mesh per particle texture, the burst model, capsule wiring (no default cloud), the five wreck
   models, `specKey` on `wreckExploded`, tripwire update and todo close (D-09), FIDELITY rows (E-150, E-84, the capsule), draw-call spec.
   (The content half of the explosion work sits in plan 1.)
9. **Shuttle tree:** unchanged (approaching-planet-surface todo, oracle fixtures, reachability).
10. **Police self-destruct:** unchanged.
11. **Switch-on and closure:** unchanged (FIDELITY sweep, acceptance reruns, CHANGELOG).

Dependencies: 1 → 2 → 4 → 5 → 6, 7; 1 → 8; 3 independent of 2; 9 and 10 after 4; 11 last. If the owner answers T2 with "cloud texture
for the bursts", plan 8 shrinks by the burst model and plan 1 by one texture; the count stays 11. If the planner folds 3 into 4, the count
is 10.

*Original estimate (first pass, before the discussion), kept for the record:* About **9 plans** in one phase:

1. Crew character port (sim): `gen_rnd_number`, `basicSetUp`, `castInRole`, `makeCrew` from the `crew` stream; vectors hand-computed
   from the Oolite source; FIDELITY row.
2. Content and UI names: compile `nom*`, `character-generic-description`, the rescue, capture and scoop texts; deterministic name and
   short description expander.
3. Abandonment and hulk (sim): the test in `postHitReaction`, the capsule crew branch, inline events, hulk hand-off, the stand-in sweep
   (F13 rows 1-2, 9), the kill-reward fix, the debris-reserve remeasure. Ejection gated off by one switch.
4. Scoop and tow: `canScoop` widening, AI suspension, `HoldPod.crew` through the three copies, the scoop messages.
5. Settlement: `settleRescuees`, purpose code 20, the docked arm order, the multi-line report, browser spec.
6. Capsule render and explosion (decision 2), tripwire update, todo close.
7. Shuttle tree: `configurationSelectShuttleDestination`, the always-false interstellar condition, comms role, oracle fixtures,
   reachability manifest, the approaching-planet-surface resolution.
8. Police self-destruct: `selfDestructTick`, the timed kill, `SET_BUT_CUT_FLAGS` and E-320 closure.
9. Switch-on and closure: ejection on in ordinary play, FIDELITY sweep (E-195, E-368 rewrite, PROJECT.md amendment), acceptance reruns
   (20-seed, collisions, traffic), CHANGELOG.

Roadmap split if wanted: 32a = plans 1-6 (ejection off in play, scripted capsules in tests), 32b = plans 7-9.

## Open Owner Decisions

**Update 2026-12-19:** items 1-5 below were answered in the discussion (CONTEXT D-01, D-06/D-07, the one-phase choice, D-10, D-04/D-05).
One new question from the top-up (T2): the capsule's bursts need `oolite-particle-blur.png`, not the fragment sprites D-07 names; vendor
it (recommended) or draw the bursts with the cloud texture? And leave the player's own explosion as it is (recommended)?

*First-pass list:*

1. **SC1/AI-10 wording.** Oolite: an abandoned police or police-class defender blows up its own hull after 10 s; other hulks stay.
   Recommendation: reword SC1 to that, port it as is.
2. **Capsule explosion look.** Recommendation: one flash (no fragment sprites, no new asset), FIDELITY row. Alternative: vendor the
   fragment sprites (todo 2026-12-16) and draw Oolite's bursts.
3. **One phase or 32a/32b.** Recommendation: one phase, one switch flipped in the last plan.
4. **Jettisoning a scooped capsule.** Oolite re-launches it with its AI and crew (`dumpItem` restores the suspended AI). Recommendation:
   port it (the crew branch exists anyway); alternative: forbid jettison of crew pods with a FIDELITY row.
5. **Wreck-gate todo.** Recommendation: leave pending.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | ~~W rises to 22 and the reserve stays 104~~ **Resolved (T1):** W stays 21 under the recommended gate; even W = 22 keeps 104 | F11 | — |
| A2 | Hulks do not accumulate enough in 300 s to breach R6/R7. **Partly resolved (T1):** 0 qualifying hits in 60 simulated NPC-only minutes; bound +12 entities | F11 | acceptance failure; measured at switch-on |
| A3 | New module names (`abandon.ts`, `rescue.ts`, `crew-name.ts`, `"settle"`) | Architecture | naming only |
| A4 | ~~Station-launched ships' crew origin can use the same `draw & 255` rule~~ **Refuted (T6):** escorts and station launches use `homeSystem` | F4 | — |
| A5 | GNUstep `capitalizedString` on digrams with the apostrophe matches a simple first-letter capitalisation (still unverified; one reference-container vector suggested, T6) | F4 | a few names differ in case; test vectors |
| A6 | Abandonment frequency in play is plausible. **Partly resolved (T1):** rare in NPC-only traffic; the player's fights are the main source | F1 | Phase 33 measures it against headless Oolite |
| A7 | (top-up) A stock Oolite system never reaches 1,024 entities, so Oolite's wreck gate never binds there (cited from the todo, not re-measured) | T1 | if wrong, option (a) gives wrecks where Oolite would not; Phase 33's reference runs can read `n_entities` |
| A8 | (top-up) GNUstep evaluates nothing in `capitalizedString` that changes draw counts (true by construction: it runs after the draws) | T4 | none for legal/insurance; name case only (A5) |

## Open Questions

1. ~~How often will ships abandon in the traffic run? Unmeasured; read after the switch-on, compared in Phase 33.~~ Top-up T1: rare in
   NPC-only traffic (0 qualifying hits in 60 simulated minutes); the traffic run after the switch-on and Phase 33 still read it.
2. ~~The `hunter*`, `police*`, `miner` branches of `castInRole`~~ Answered in T6 (hunter keeps the `basicSetUp` insurance unless the draw
   is 3).
3. ~~Does the existing tow code have a seam for an AI suspend and restore?~~ Answered in T3: no seam and none needed; `ai = null` in tow,
   a fresh shuttle AI on release, as Oolite's restore builds a fresh script.
4. (top-up, owner) D-06/D-07: vendor `oolite-particle-blur.png` for the capsule's bursts (faithful) or draw them with the cloud texture
   (FIDELITY row)? And keep the player's explosion as it is (recommended) or move it to the faithful bursts too? (T2)

## Environment Availability

| Dependency | Required By | Available | Fallback |
|------------|------------|-----------|----------|
| Docker Compose services (`test`, `lint`, `typecheck`, `verify`) | all plans | yes (project standard) | — |
| Remote test machine and wrapper | full suite, `verify-full`, acceptance runs | yes (per project memory) | — |
| Pinned Oolite tree (7437f22) for `ai-record.ts` and `test:oolite-src` | plan 7, phase close | checkout at `/home/opencode/git/oolite` | — |
| Oolite reference container | optional: one name vector with the `A’` digram (A5) | `tools/oolite-reference/run-remote.sh` (remote) | FIDELITY note instead |

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest (+ fast-check), Playwright |
| Config file | `vitest.config.ts`, `playwright.config.ts` |
| Quick run command | `docker compose run --rm test npx vitest run <file>` |
| Full suite command | `docker compose run --rm test` (remote), `docker compose run --rm verify` |

### Requirements and success criteria → tests
| Req / SC | Behaviour | Type | Command | Exists? |
|----------|-----------|------|---------|---------|
| AI-10 | an abandoned police hull explodes 1,200 ticks after its ejection, no credit; a trader hulk persists | unit | `npx vitest run tests/sim/world/abandon.test.ts` | ❌ Wave 0 |
| AI-10 | abandonment order: offence broadcast, shipAttacked, roll, capsule, hulk; later same-tick hits see a hulk | unit | same | ❌ |
| AI-10 | energy thresholds and the 1-in-4 roll (property over draws) | property | same | ❌ |
| AI-17 | shuttle tree matches Oolite fixtures | oracle | `npx vitest run tests/oracles/ai` | ❌ fixtures |
| AI-17 | capsule docks via the stand-in or lands; no approaching-surface landing | integration | `npx vitest run tests/sim/ai/priority/shuttle.test.ts` | ❌ |
| AI-17 | reachability: `shipLaunchedEscapePod` produced | guard | `npx vitest run tests/guards/ai-reachability.test.ts` | ✅ (update) |
| LAW-05 | settlement branches, government draw, slave tonne before import check | unit | `npx vitest run tests/sim/law/rescue.test.ts` | ❌ |
| LAW-05 | scoop widening, crew carried through hold copies | unit | `npx vitest run tests/sim/combat/scoop.test.ts` | ✅ (extend) |
| LAW-05 | hulk kill pays full bounty, counted; capsule pays 0 | unit | `npx vitest run tests/sim/law/bounty.test.ts` | ✅ (extend) |
| crew | `basicSetUp` vectors from the Oolite source | unit | `npx vitest run tests/sim/world/crew.test.ts` | ✅ (extend) |
| names | name and description from seed are stable | unit | `npx vitest run tests/ui/crew-name.test.ts` | ❌ |
| render | capsule drawn; its explosion is the big and small bursts plus the flash, no default cloud; draw calls of the layer at most 5 (probe `calls`) | browser | `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test <spec>"` | ❌ |
| render | burst model (counts `0.4r\|12`, `0.2r\|3`, per-particle fade, colours) and one mesh per texture | unit | `npx vitest run tests/render/explosion-layer.test.ts` | ✅ (extend) |
| render | the five wreck models draw their own setting list (T2 table) | unit | same | ✅ (extend) |
| content | the two fragment settings and the wreck records' `explosionType` compile; three particle textures copied byte-identical | unit | `npx vitest run tools/oolite-ingest/convert/explosions.test.ts tools/oolite-ingest/convert/textures.test.ts`, `docker compose run --rm assets npm run assets:check` | ✅ (extend) |
| docking report | several rescue lines shown in the report card, before the fine | browser | same | ❌ |
| jettison | a jettisoned crew pod relaunches as a capsule with its crew and a fresh shuttle AI; the tow nulls and restores the AI | unit | `npx vitest run tests/sim/combat/jettison.test.ts tests/sim/combat/scoop.test.ts` | ✅ (extend) |
| crew | legal status and insurance follow the name's draws (vectors computed from the Oolite source with the `nom*` tables) | unit | `npx vitest run tests/sim/world/crew.test.ts` | ✅ (extend) |
| hint | the capsule hint shows once when a capsule enters scanner range and is marked seen | unit | `npx vitest run tests/app/hints.test.ts` | ✅ (extend) |
| wreck gate | a wreck spawns above 128 live entities while the debris gate admits it (E-74 rewritten) | unit | `npx vitest run tests/sim/world/debris.test.ts` | ✅ (extend) |
| budget | debris reserve W remeasured (expect 21, reserve 104) | unit | `npx vitest run tests/sim/world/population/debris-reserve.test.ts` | ✅ |
| guards | capsule-explosion tripwire updated; docked entry; v25 seams | guard | `npx vitest run tests/guards` | ✅ (update) |
| acceptance | 20-seed, collisions, traffic after switch-on | acceptance | `npm run test:acceptance`, `:collisions`, `:traffic` (remote) | ✅ |

### Sampling Rate
- Per task commit: the targeted file(s) above, `lint`, `typecheck`.
- Per wave merge: the full suite on the remote; `verify` for render, UI and app plans.
- Phase gate: remote `verify-full`, the three acceptance runs, `npm run test:oolite-src`.

### Wave 0 Gaps
- `tests/sim/world/abandon.test.ts`, `tests/sim/law/rescue.test.ts`, `tests/sim/ai/priority/shuttle.test.ts`,
  `tests/ui/crew-name.test.ts`, shuttle oracle fixtures, two browser specs.

## Security Domain

No authentication, network or storage surface changes. ASVS V5 (input validation) applies to saves: crew records in loaded snapshots
already pass `isCrewRecord` (`src/sim/world/crew.ts`); new hold crew fields must go through the same validation. Determinism and the
network guard are unaffected (no new fetches). Threat: a tampered save with an out-of-range crew legal or insurance value could pay
arbitrary credits at the dock; mitigate by validating `legalStatus` (0..255) and `insuranceCredits` (0, 25, 125, 250, 500) on load.

## Sources

### Primary (HIGH)
- Oolite checkout pin 7437f22: `ShipEntity.m` (takeEnergyDamage, abandonShip, launchEscapeCapsule, launchPodWithCrew, dumpItem,
  scoopUpProcess, getTractoredBy, becomeExplosion, escort crew), `OOCharacter.m`, `legacy_random.c`, `OOStringExpander.m`,
  `PlayerEntityContracts.m`, `PlayerEntity.m`, `Universe.m`, `oolite-priorityai.js`, `oolite-shuttleAI.js`, `oolite-policeAI.js`,
  `oolite-defenseShipAI.js`, `nullAI.plist`, `descriptions.plist`.
- Wegolite source and planning files cited inline.

- Top-up (2026-12-19): `OOParticleSystem.m`, `OOLightParticleEntity.m`, `OOTexture.h`, `AI.m`, `ShipEntityAI.m`, `explosions.plist`,
  `shipdata.plist` (explosion types), `PlayerEntity.m` dock order; three 0.187 `WebGLState.js` blend factors (read in the `test`
  container); the scratch wreck-gate harness (three 20-minute runs, deleted).

### Secondary / Tertiary
- None (no web sources needed).

## Metadata

**Confidence:** Oolite behaviour HIGH; Wegolite insertion points MEDIUM; budget MEDIUM after the top-up measurement (20 simulated
minutes per world, local timings comparative only); abandonment frequency in play LOW (player fights unmeasured).
**Research date:** 2026-12-19. **Valid until:** the next change to the combat ledger or the priority AI (about 30 days otherwise).
**Skills read:** codebase-memory, context7-mcp, threejs-performance, render-skills-pointer (first pass and top-up).

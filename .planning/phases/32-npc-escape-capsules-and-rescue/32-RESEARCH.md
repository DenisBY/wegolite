# Phase 32: NPC Escape Capsules and Rescue - Research

**Researched:** 2026-12-19
**Domain:** Deterministic simulation port (Oolite abandonment, escape capsule, crew characters, shuttle priority AI, rescue settlement) plus a small render and UI slice
**Confidence:** HIGH for the Oolite behaviour (every load-bearing rule read in the pinned checkout); MEDIUM for the Wegolite insertion points (read, not yet exercised); LOW only where marked `[ASSUMED]`

## User Constraints

**No CONTEXT.md exists yet.** The owner's order is research, then discuss, then a top-up research, then plan. Nothing below is a locked
decision of this phase. The constraints that already bind it come from the roadmap, the requirements and the project rules:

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
- Licensing: any new vendored Oolite file needs `NOTICE`, `ASSETS.md`, `CHECKSUMS.sha256` rows. This phase needs none if the explosion
  look is "flash only" (F10); the capsule model and textures are already vendored and compiled (`public/models/escape-capsule.glb`,
  `ASSETS.md:73, 143-145, 253`).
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
  restores the AI. Wegolite's `releaseTow` returns a pod to IDLE: a capsule needs its AI suspended and restored.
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
`2026-12-16-explosion-fragment-sprites`). **Recommendation (Open Owner Decision 2):** flash only for the capsule, FIDELITY row beside
E-173, no new asset; update `tests/guards/capsule-explosion-tripwire.test.ts` and close todo `2026-12-13-capsule-explosion-type` in the
same commit. The alternative (the player's small and big bursts as stand-ins) is cheap but draws the default cloud texture Oolite does not
draw for a capsule.

### F11. Entity budget

Each abandonment adds one entity (the capsule); the hulk is the existing ship. `POPULATION_DEBRIS_RESERVE = 104`
(`src/sim/world/limits.ts:410`) is `roundup8(13 + 4 * W)` with `W = 21` measured by
`tests/sim/world/population/debris-reserve.test.ts`. The worst kill now has one capsule more (a hulk killed after its capsule launched):
W = 22 → 101 → still 104 after rounding `[ASSUMED until the measurement test is rerun]`. Hulks persist until killed (except police
self-destruct) and capsules leave by docking or landing; the traffic run's R6/R7 rules watch the total. Rerun the measurement test and the
three acceptance runs after the switch-on.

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
| `2026-12-16-explosion-fragment-sprites` | Worth including (ask owner) | only if the owner wants Oolite's fragment bursts for the capsule; it vendors two textures and changes the explosion layer |
| `2026-12-11-wrecks-never-spawn-in-busy-systems` | Worth including (ask owner) | a capsule's death wrecks share the 128-live gate; the fix needs its own choice and measurement, so it can also wait |
| `2026-12-16-comms-from-a-ship-that-dies-this-tick` | Can wait | abandonment is not a death; `oolite_eject` has no template |
| `2026-12-13-world-13-faithful-station-queue` | Can wait | capsules dock through the stand-in (S10) |
| `2026-12-09-station-salvager-with-scavengers` | Can wait | the station salvage condition sees capsules; test only |
| `2026-12-07-target-lost-on-destroyed-or-vanished-lock` | Can wait | unless a scooped or self-destructed lock is touched; then the existing silent-drop rule applies |
| `2026-11-11-cargo-purchase-cost-basis-tracking` | Can wait | a scooped capsule's slave tonne is scooped, not bought; note only |
| other pending todos | Can wait | unrelated |

## Plan Estimate and Split

About **9 plans** in one phase:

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
| A1 | W rises to 22 and the reserve stays 104 | F11 | the reserve constant and the limit change; one test rerun shows it |
| A2 | Hulks do not accumulate enough in 300 s to breach R6/R7 | F11 | acceptance failure; measured at switch-on |
| A3 | New module names (`abandon.ts`, `rescue.ts`, `crew-name.ts`, `"settle"`) | Architecture | naming only |
| A4 | Station-launched ships' crew origin can use the same `draw & 255` rule | F4 | a hidden difference in names and legal for station traffic; FIDELITY note |
| A5 | GNUstep `capitalizedString` on digrams with the apostrophe matches a simple first-letter capitalisation | F4 | a few names differ in case; test vectors |
| A6 | Abandonment frequency in play is plausible (no measurement) | F1 | Phase 33 measures it against headless Oolite |

## Open Questions

1. How often will ships abandon in the traffic run? Unmeasured; read after the switch-on, compared in Phase 33.
2. The `hunter*`, `police*`, `miner` branches of `castInRole` beyond the lines quoted: read in full when writing plan 1.
3. Does the existing tow code have a seam for an AI suspend and restore, or does it need a stored AI slot? Read `scoop.ts` tow code in
   plan 4.

## Environment Availability

| Dependency | Required By | Available | Fallback |
|------------|------------|-----------|----------|
| Docker Compose services (`test`, `lint`, `typecheck`, `verify`) | all plans | yes (project standard) | — |
| Remote test machine and wrapper | full suite, `verify-full`, acceptance runs | yes (per project memory) | — |
| Pinned Oolite tree (7437f22) for `ai-record.ts` and `test:oolite-src` | plan 7, phase close | checkout at `/home/opencode/git/oolite` | — |
| Oolite reference container | not needed | — | Phase 33 |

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
| render | capsule drawn, its explosion is a flash | browser | `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test <spec>"` | ❌ |
| docking report | several rescue lines shown | browser | same | ❌ |
| budget | debris reserve W remeasured | unit | `npx vitest run tests/sim/world/population/debris-reserve.test.ts` | ✅ |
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

### Secondary / Tertiary
- None (no web sources needed).

## Metadata

**Confidence:** Oolite behaviour HIGH; Wegolite insertion points MEDIUM; budget and frequency LOW until measured.
**Research date:** 2026-12-19. **Valid until:** the next change to the combat ledger or the priority AI (about 30 days otherwise).
**Skills read:** codebase-memory, context7-mcp, threejs-performance, render-skills-pointer.

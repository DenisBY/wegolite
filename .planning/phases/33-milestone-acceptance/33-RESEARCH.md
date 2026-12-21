# Phase 33: Milestone Acceptance - Research

**Researched:** 2026-12-21, at HEAD `d2f3c6c8`
**Domain:** acceptance of milestone v2.5 (cadence tests, browser stories, a statistical comparison with headless Oolite, the release gate, close-out records)
**Confidence:** HIGH for what exists and what is missing; MEDIUM for the comparison design (no probe has been run); MEDIUM for the CI projections (measured ratio, no v2.5 run on CI)

There is no CONTEXT.md on purpose (research, then discuss, then plan). Nothing below is an owner decision unless it is quoted from an artifact. Decisions that belong to the owner are in "Questions for the owner" at the end.

Provenance: `[VERIFIED: ...]` was read in the code, the source or a tool's output in this session; `[CITED: ...]` comes from a planning artifact or a run's record; `[ASSUMED]` is neither. Items marked **UNVERIFIED** need a check during the phase.

## Summary

Most of the milestone's acceptance already exists. Two tests are missing: no cadence scenario holds a live NPC escape capsule (criterion 1), and no browser test kills the player at the planet (criterion 2). Both are small and extend existing files. The headless-Oolite comparison of abandonment and capsules (criterion 3) does not exist at all and is the main work: Phase 32 compared only crew characters with a running Oolite.

Natural abandonment is too rare to compare on its own. The 40 Oolite runs kept from Phase 26 (300 game seconds each) hold 2 escape capsules, both in Teanrebi. Wegolite's last traffic run has 3 in 10 Teanrebi runs of the same length and none in Onisqu. So the comparison has to stage the event: Oolite's JavaScript can set a ship's energy, hit it with a known damage and read every result, which gives hundreds of rolls in one session.

The simulation has not changed since `be4ada68`, where the 20-seed run, the traffic run, `verify-full` and `test:oolite-src` were green. `e2e-cross` has not run in v2.5. The close-out audit found a short list of stale records (all named below) and one release risk: none of the 624 local commits has been on CI, and by the measured CI-to-remote ratio `capsule-collapse.spec.ts` would exceed its timeout and Chromium shard 1 would pass the 35 to 40 minute sharding rule.

**Primary recommendation:** write and pin the comparison thresholds first, add the two missing tests and the CI margins, run the staged Oolite comparison, fix only clear port errors, close the records, and make every long run once, last, after the final `src/sim` change.

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| QUAL-16 | "Determinism holds with the new hazards: the world hash is equal at 30, 60 and 144 Hz in scenarios with stellar contact, sun heat, skimming, an ejection and an NPC capsule; the 20-seed, collisions and traffic acceptance runs are rerun on the remote after the phases that change NPC or world code; the browser stories pass (die at the planet, overheat at the sun, skim to a full tank, eject and be rescued, scoop a capsule for a fee); abandonment and capsule behaviour are compared with headless Oolite with thresholds written first." `[VERIFIED: .planning/REQUIREMENTS.md:48]` | Criterion 1 to 4 sections, the comparison design, "Order, cost and plan split" |

The other 18 v2.5 requirements are checked in REQUIREMENTS.md, each named in the `requirements-completed` frontmatter of at least one SUMMARY and in its phase's VERIFICATION.md `[VERIFIED: rg over .planning/phases/27..32]`. That is the 3-source table the milestone audit needs.
</phase_requirements>

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Cadence determinism with a capsule | Simulation (`src/sim`, tested in Node) | none | `hashWorld` covers the sim state; the frame rate enters only through the fixed-step accumulator |
| "Die at the planet" story | Browser / client (`src/app`, `src/ui`) | Simulation | The contact is already proven in Node; the gap is the page a player sees |
| Oolite reference runs | External reference (container on the remote) | Probe OXP outside the repository | Oolite's output is not ours to commit; only derived numbers are |
| Comparison thresholds and verdicts | Test tooling (`tests/measure`) | Guard (`tests/guards/frozen-harness.test.ts`) | Pure functions, run by hand, never a gate |
| CI timeouts and shards | CI (`.github/workflows`, `tests/e2e`) | none | Test-only and workflow-only changes |
| Close-out records | Documentation | none | No code tier |

## Criterion 1: equal world hash at 30, 60 and 144 Hz

| Hazard | Existing test | What it asserts | Verdict |
|--------|---------------|-----------------|---------|
| Stellar contact | `tests/sim/world/stellar-cadence.test.ts` | A Viper and the player hit the planet at 350 m/s; deaths pinned at step 140 (`viper`) and 205 (`"stellar/planet"`), hashes equal to 60 Hz `[VERIFIED: tests/sim/world/stellar-cadence.test.ts:48-68, 162-171]` | meets it (planet; the sun uses the same contact code, no extra case needed) |
| Sun heat | `tests/sim/world/npc-heat-cadence.test.ts` | A Cobra burns at the sun at step 648 with no killer, another ship heats | meets it |
| Skimming | `tests/sim/heat-cadence.test.ts` (player to a full tank of 70), `npc-heat-cadence.test.ts` (an Adder) | tenths on pinned steps, hashes equal | meets it |
| Ejection | `tests/sim/escape-pod-cadence.test.ts` | eject at tick 20, explosion at E+1200, rescue at E+1380 | meets it |
| **NPC capsule** | none | `v6-cadence.test.ts` only sets the static hulk and crew fields on drifting ships with `ai: null` `[VERIFIED: tests/sim/world/v6-cadence.test.ts:68-82, 117]`; `ejection-switch.test.ts` launches a real capsule but never at 30 or 144 Hz | **GAP** |

No file under `tests/sim` or `tests/app` that mentions the capsule also mentions 144 Hz, apart from those above `[VERIFIED: rg]`.

**Minimum to close it:** one case in `tests/sim/world/ai-cadence.test.ts` (its generic `runAtCadence(hz, build)` already takes any scenario, `:476`), with the staging of `tests/sim/world/ejection-switch.test.ts`:

- `aiWorldTwin()` at Lave, epoch 1; the fight staged so that the hit lands on tick 8, whose roll passes (`const ABANDON_TICK = 8;`, `const STEPS_TO_HIT = 3;` `[VERIFIED: tests/sim/world/ejection-switch.test.ts:66-70]`). Move `stageFightForHitAt` to a shared helper instead of copying it.
- Run about 1,500 steps after the launch, sampling `hashWorld` every 60 steps and logging event kinds per tick, as the other scenarios do.
- Non-vacuity: exactly one live capsule that flies `SHUTTLE_TREE_ID`, it has selected a destination, and the victim is a hulk.
- Do not run to docking: a docking takes 34,000 to 99,000 ticks `[CITED: 32-14-SUMMARY.md, todo 2026-12-21-stand-in-dock-approach-from-behind.md]`, and the 600-step and companion runs already cover the end of the flight.
- Optional, only if cheap: a police victim, so that its self-destruct (1,200 ticks) also falls inside the window. `selfDestructTick` is a hashed field and the timer is tick-based, so this adds little.

## Criterion 2: the five browser stories

| Story | Spec | Asserts | Verdict |
|-------|------|---------|---------|
| Die at the planet | none | `rg 'stellar\|Crashed into' tests/e2e` finds nothing. Phase 29 checked it once by hand `[CITED: 29-DEEP-VERIFY.md:18-19]` | **GAP** |
| Overheat at the sun | `cabin-heat.spec.ts:260` | warning at half the gauge, red status, death `{ damage: "heat", culprit: "sun" }`, "Burned up near the sun" `[VERIFIED: tests/e2e/cabin-heat.spec.ts:260-322]` | meets it |
| Skim to a full tank | `cabin-heat.spec.ts:324` | fuel 60 to exactly 70 tenths, scoop `active` then `ready`, the text `[VERIFIED: :324-361]` | meets it |
| Eject and be rescued | `escape-pod.spec.ts:220` (also `:380`, `:409`) | buys the pod at F3, double Escape, the ride, docked with the "Rescued after ..." line, exactly one write | meets it |
| Scoop a capsule for a fee | `capsule-rescue.spec.ts:176` | three capsules dock into a rescue (insurance), a capture (bounty) and a slave on the Docking Report | meets it |

**Minimum to close it:** one more case in `tests/e2e/cabin-heat.spec.ts`, whose helpers (`poseAt`, `startFlight`, `advance`, `read`, `expectClean`) fit exactly. Start 600 m outside contact on the side away from the station, nose at the planet, 350 m/s. That is the pose of the Node cadence test (death at step 205). I replayed the dive in Node with cabin heat on: from 600, 700 and 900 m of altitude at 350 m/s, and from 900 m at 175 m/s, the cause is `stellar` / `planet` (steps 180, 215, 283 and 567); from 2,000 and 5,200 m at 350 m/s the ship burns first (`heat` / `planet`, steps 440 and 1,167), which is a different story `[VERIFIED: scratch run in the test container, 2026-12-21]`. The cabin does pass 256 on the way, so the overheating warning may show before the crash; do not assert that it is absent. Assert the death cause `{ damage: "stellar", culprit: "planet" }` and the line `"Crashed into the planet"` `[VERIFIED: src/ui/game-over.ts:92, 134-136]`, then the clean-run guards. It adds about 3 to 5 s on the remote.

No combined journey is needed: every story runs in the browser-test bundle on its own.

## Criterion 3: the comparison with headless Oolite

### What Phase 26 gives us

- **Order.** Thresholds committed first (plan 26-01), Oolite sampled second (26-04), Wegolite measured last (26-16), so no result can shape a threshold `[CITED: 26-COMPARISON.md, tools/oolite-reference/README.md:1400-1410]`.
- **Reusable functions** in `tests/measure/oolite-comparison-thresholds.ts`: `proportionsAgree` (pooled z, 2.5758), `poissonCountsAgree` (alpha 0.01), `poissonInterval`, `summarise`, `compositionWithinBound`, `COMPARISON_ALPHA = 0.01` `[VERIFIED: :131, :297-427]`. Import them.
- **Frozen, do not edit:** that file, `oolite-repop-samples.ts` and `repop-soak-rules.ts` are pinned by `tests/guards/frozen-harness.test.ts:180-196`; so are the acceptance harness, its thresholds, `aiWorldTwin`, `placePlayerNear` and `treeOf`. A change needs the owner's `Detector-change-approved-by-owner` trailer. The frozen thresholds exclude the role `"escape-capsule"` `[VERIFIED: :180]`, so this phase needs its **own** thresholds file, pinned in the guard in the commit that creates it. Adding a pin is allowed.
- **Result classes** (Phase 26 D-02): a clear port error is fixed with a test that failed first; anything else is a recorded divergence or a measured difference with a todo; no threshold is loosened after a run.
- **Probe route.** A throwaway world-script OXP outside the repository, a `.steps` file inside it, `run-remote.sh`. The Phase 26 probe is kept at `/home/opencode/oolite-probes/repop-probe-src/script.js` and shows the census, stable ids and the `Timer` pattern `[VERIFIED: read]`.

### Reference state, checked today

- The remote (`192.168.178.51`) is reachable and idle and has the image `wegolite-oolite-reference:1.93.1-255`, ID `6429198e1979`. It is **not** the image Phase 26 hashed (`f59a379015e8`).
- I hashed the new image against the checkout: 56 of 57 files are equal, including `oolite-populator.js`, `oolite-priorityai.js`, all files in `AIs/`, `shipdata.plist` and `equipment.plist`. Only `Config/descriptions.plist` differs (display texts) `[VERIFIED: sha256sum in the image and in /home/opencode/git/oolite]`. The phase must still repeat and record this check with its runs.
- The container draws about 6 frames per second, a frame's time step is capped at `MINIMUM_GAME_TICK 0.25` `[VERIFIED: GameController.h:36]`, and there is no time acceleration, so game time costs real time `[CITED: README.md:1553]`.

### What Oolite does, and what is already settled

Source at pin `7437f22`, read in this session.

| Quantity | Oolite source | Already settled by | Compare with a running Oolite? |
|----------|---------------|--------------------|--------------------------------|
| Who carries a pod: `randf() < p` at set-up | `ShipEntity.m:340-341`; compiled chances 0, 0.25, 0.75, 0.85, 0.95 or 1 per hull | unit tests, E-195 | yes, cheap (C0) |
| When it abandons: after a survived hit, `energy < maxEnergy * 0.125`, or `energy < 64 && energy < amount * 2`; has a pod; `(ranrot_rand() & 3) == 0` | `ShipEntity.m:11569` | `abandon.test.ts`, `abandon.property.test.ts` | yes, the core of the criterion (C1) |
| One crew capsule per ship; the crew takes over the legal status | `:10808-10853` | crew: 394 of 394 characters equal (Phase 32) | count only; crew is settled |
| Launch: from the aft eject position, 100 m/s along it, jitter `(randf() - randf()) / eject_speed` per axis, plus the ship's forward speed; recoil by mass; nose along the launch direction | `:10907-10990` | `eject-capsule.test.ts` | yes, a formula check (C2) |
| The capsule's own flight: `max_flight_speed = 50`, `thrust = 5`, `max_energy = 25` | `shipdata.plist`, `oolite_template_escape-capsule` | `shuttle.test.ts` | yes (C3) |
| Destination: one random pick among planets and friendly slow stations farther than radius + 10 km, those within 5 planet radii first | `oolite-priorityai.js:4269-4316` | oracles in `tools/ai-harness/ai-record.ts` (8 `shuttle/*`) | yes (C4) |
| End: docks, or lands at a quarter of its speed | `oolite-shuttleAI.js:48-99`, `oolite-priorityai.js:3388-3395`, `ShipEntity.m:12219-12234` | companion run: 1 docked, 1 landed | yes (C5): the weakest evidence today |
| The hulk: no crew, `CLASS_CARGO`, null AI, idle, out of its group, escorts released, thrust at most 5 | `:11589-11624` | `abandon.test.ts`, `hulk-motion.test.ts` | yes, state check (C6) |
| Police hulk explodes after a 10 s timer | `oolite-priorityai.js:5579-5589` | `self-destruct.test.ts`, companion run at exactly T + 1,200 ticks | yes (C6) |
| Scooping, messages, insurance, bounty | `ShipEntity.m:11321-11328`, `PlayerEntityContracts.m:61-135` | settlement tests on the real crew characters, browser story | no |

### What an OXP script can stage

`[VERIFIED: src/Core/Scripting/OOJSShip.m property and method tables]`

- `ship.energy` is writable. `ship.awardEquipment` / `removeEquipment("EQ_ESCAPE_POD")` add or remove the pod, and `hasEquipmentProviding` reads it.
- `ship.dealEnergyDamage(damage, range)` from a helper ship calls the real `takeEnergyDamage:` on every entity in range, with the full base damage inside `range` (`ShipEntity.m:7599-7646`). So one call gives one real roll per nearby victim. This is the efficient way to C1.
- `ship.abandonShip()` runs the real hand-off without the roll. Use it for C2 to C6.
- Readable: `crew`, `isDerelict` (= hulk), `isPiloted`, `scanClass`, `group`, `escorts`, `thrust`, `speed`, `velocity`, `destination`, `AIState`. The capsule's chosen body is a parameter of its AI object, `pod.AIScript.oolite_priorityai` (`oolite-priorityai.js:53`).
- Events: `shipLaunchedEscapePod(pod, passengers)`, `shipWasDumped`, `shipDockedWithStation`, `shipLandedOnPlanet`, `shipWasScooped`, `shipDied`, `entityDestroyed`.

**Setting the energy and dealing the damage must happen in the same script call.** Otherwise the ship recharges between frames.

### Proposed scenarios

All at Lave, the player docked (the simulation still runs, as in Phase 26). Two session types: **type A** (C0 to C4 and C6) and **type B** (C5). Every line logs `clock.absoluteSeconds` and the frame's time step.

| # | Staging | Sample | Threshold, written first |
|---|---------|--------|--------------------------|
| C0 pod fit | `system.addShips("[key]", ...)` for cobra3-trader (0.95), cobra3-pirate (0.85), python (0.75), ferdelance (0.25), viper (1), adder (0); read the pod, remove the ships | 100 per hull and run | `proportionsAgree` per hull; the hulls with chance 0 or 1 exact |
| C1a low energy | cobra3-trader with its pod and a null AI; energy just above an eighth, damage 1 | at least 480 rolls per run | the pooled share inside the exact 99 % binomial interval of 1/4, on both sides, and `proportionsAgree` between them |
| C1b second branch | energy 80, damage 30 on a 256-energy hull: ends at 50, which is above an eighth (32), below 64 and below 2 x 30 | at least 160 rolls per run | as C1a |
| C1c controls | just above both limits; and below them without a pod | 100 each per run | exactly 0 abandonments (chance alone gives 3e-13 if the rule were 1/4) |
| C2 launch | `abandonShip()` on moving hulls of three sizes; read the capsule in `shipWasDumped` or `shipLaunchedEscapePod` | 20 per hull and run | every launch within the source's own bound: each velocity axis within 1 m/s of the formula; the recoil equals `100 x pod mass / ship mass` along the opposite direction with the same bound |
| C3 early flight | the capsules of C2; distance from the hulk and speed at 5, 10, 20 and 30 s | as C2 | difference of the means at most 2 % plus `speed x largest logged frame step` |
| C4 destination | capsules at two points: one 30 km from the station on the planet's side (both bodies "near"), one at the witchpoint (both "far"); read the choice after the first think | 100 per point, pooled | `proportionsAgree` of the station share per point; every capsule chose a body |
| C5 outcome | per run one capsule 3 km from the station on the dock's side and three capsules 3 km above separate points of the planet, each released after it chose that body; follow for 600 s | 10 runs | docked share of the station capsules and landed share of the planet capsules by `proportionsAgree`; scooped capsules counted apart; times are readings |
| C6 hulk | one police ship and one trader abandoned per batch, followed 60 s | 20 of each, pooled | police: every one explodes at 10 s, at most one logged frame step late; trader: every one alive at 60 s; the state fields equal on both sides |
| C7 natural rate | none: the 40 kept Oolite runs against Wegolite's traffic run | see below | a reading, not judged |

Reasons:

- **Counts.** At 480 rolls the exact 99 % interval of a 1/4 chance is 96 to 145 (20 % to 30 %), and three runs (1,440 rolls) narrow it to about 22 % to 28 %. That separates 1/4 from 1/3 or 1/5. With 100 capsules a side, C4 detects a difference of about 18 points. With 10 against 10, C5 flags 5 of 10 against 10 of 10, so it finds a broken journey, not a small bias.
- **Runs.** Three type A sessions and ten type B sessions satisfy "several runs per scenario".
- **No pilot number is needed.** The two tolerances that depend on Oolite's slow frames (C3, C6) are written as rules over the logged frame step, not as guesses. A smoke run that only checks that the lines are printed may follow the thresholds commit; its numbers are discarded.
- **C7 is a reading** because it has almost no power and because I have already looked at the Oolite side.

**C7 today.** `[VERIFIED: rg escape-capsule over /home/opencode/oolite-probes/runs-26-04; tests/acceptance/thresholds-traffic.ts:111-129; 32-14-SUMMARY.md]` Oolite: 2 capsules in 20 Teanrebi runs of 300 s, 0 in 20 Qudira runs, sampled every 20 s. Wegolite: 3 in 10 Teanrebi runs of 300 s, 0 in 10 Onisqu runs. For Teanrebi the two-sided Poisson p-value is 0.42, so they do not differ. Oolite's packs also fire missiles, which Wegolite does not have.

**Expected differences, to be written down before the run:**

- Docking (C5). Wegolite's capsules use the stand-in dock (S10, FIDELITY E-265 and E-343): no queue, no holding lanes. That is why C5 places one capsule per run and on the dock's side. A start from behind the station crashes into it in Wegolite (todo `2026-12-21-stand-in-dock-approach-from-behind.md`). Do not stage that in the judged sample.
- NPC scooping. In the companion run 6 of 9 capsules were scooped by other ships. Count it on both sides, or stage with traffic removed.
- In a kept Oolite run a capsule near the witchpoint held one destination 390 m from the buoy for 120 s. I did not establish why. Log the capsule's alert condition and target, so that C4 and C5 can explain such a case.

**Wegolite side.** A new `tests/measure/*.measure.ts`, run by hand on the remote. C0, C1 and C4 call `npcHasEscapePod`, `shouldAbandon` and the shuttle tree over many ids, ticks and epochs. C2, C3, C5 and C6 use `aiWorldTwin` with a staged `abandonShip`. The staging module `tests/measure/ejection-staging.ts` and its rules are not pinned by the guard but call themselves frozen from their first run `[VERIFIED: ejection-soak-rules.ts:9-11]`: import, never edit. Repeat one run and require identical output.

**Records.** `33-COMPARISON.md` in the phase directory (method, hashes, table, difference classes), a README section with the probe's description and numbers, a derived-numbers file under `tests/fixtures/oolite-reference/`, which NOTICE section 3 already covers as measurements of a running Oolite `[VERIFIED: NOTICE:227-229]` (a file under `tests/measure/` would need its own line), and a Key Decisions row like "Oolite comparison result (QUAL-13, Phase 26)".

## Criterion 4: the release gate

### Last runs and what changed since

`git diff be4ada68 HEAD -- src/sim src/content/generated tests/acceptance tests/measure tests/helpers` is empty `[VERIFIED]`. From `08517b37` to HEAD seven files under `src/sim` changed by 24 lines; the only one that is not a comment is a group-leader check in `control-impl.ts` `[VERIFIED: git diff]`.

| Run | Last at | Result | Duration | Needed again |
|-----|---------|--------|----------|--------------|
| 20-seed | `be4ada68` | exit 0, 21 passed | about 93 s | once at the end (roadmap) |
| Collisions | `08517b37` | exit 0 | 96 to 99 s | once at the end; no `src/sim/combat` or collision change since |
| Traffic | `be4ada68` | exit 0, 21 passed, 0 violations in 20 seeds | 1,953 to 2,007 s | once at the end |
| Companion ejection run | `08517b37` | exit 0 (9 abandonments, 1 docked, 1 landed) | about 471 s | only if this phase changes the files AGENTS.md names |
| `verify-full` | `be4ada68` | exit 0, 234 Chromium tests, seams and production smoke 2 each | 2,934 s | yes; `6c2f14ef` (Docking Report colour) had only `verify` and two specs |
| `test:oolite-src` | `be4ada68` | exit 0, 1,629 tests | about 62 s | yes |
| `e2e-cross` | `c1fe4d92` (v2.4) | 18 passed | 96 s | **yes, never run in v2.5** |

`[CITED: 32-*-SUMMARY.md, 32-VERIFICATION.md, 26.1 SUMMARYs; the verify-full log of be4ada68 read here]`

`test:oolite-src` needs the pinned tree. It ran locally with `/tmp/oolite-7437f22` mounted, because the remote has no pinned tree. That directory still exists today, but `/tmp` can be cleared; the recipe is under Code Examples.

### Known failure classes, so nobody rediscovers them

- Planet and sun deaths and shifted entity ids are expected movements, not detector failures (ROADMAP ordering rules).
- Station-mouth deaths on docking stage 8 or 9 are accepted (E-343). The populated soak also has a known kill outside that shape (`docs/PERFORMANCE.md:346`).
- `repop-soak.measure.ts` files a planet or sun death as "unattributed" (todo `2026-12-16-repop-soak-contact-class.md`). This phase does not need that soak.
- The companion run counts a capsule that was towed once and later disappears as "scooped" (EX-07, report only), and its `docked` floor rests on one capsule.

### Close-out audit

| Recorded decision this milestone changes | State |
|---|---|
| World snapshot v5 to v6 | done: PROJECT.md:463 |
| FIDELITY E-195, E-196 and the "not compiled" rows | done: both rows describe Phases 30 and 32; PROJECT.md:381-382 carry amendments and keep their v2.4 titles on purpose |
| FIDELITY E-230, sun-proximity tripwire | done: row rewritten, no such guard file left, recorded in PROJECT.md:467 |
| `PLAYER_HEAT_INSULATION` replaced at every reader; CT hint corrected | done: the constant is now only the base value and default (`outfitting.ts:201`), the driver passes `heatInsulationFor` (`sim-driver.ts:407`); the hint names the sun, fast flight and hits (`hints.ts:195-197`) |
| "Continue on insurance" reworded | done: PROJECT.md:93 |
| "Nothing ejects" rows closed; debris reserve recomputed | done: `POPULATION_DEBRIS_RESERVE = 104` (`limits.ts:410`), covered by a test with one capsule more per kill |

All `[VERIFIED: file read or searched in this session]`. FIDELITY.md has 414 row ids up to E-457 with an excerpt for each; the phases added E-411 to E-457 without a gap at the end.

**Open or stale, to fix in the close-out plan:**

1. **WORLD-13 "in milestone v2.5".** The owner deferred it again on 2026-12-13 (S10), but PROJECT.md:427, FIDELITY E-343 (line 332), `tests/guards/station-approach-queue-tripwire.test.ts:19, 55, 139`, `docs/PERFORMANCE.md:346` and the todo `2026-12-05-station-queue-congestion-deaths.md` still say v2.5. PROJECT.md:41 and REQUIREMENTS.md:60 do record the deferral, but S10 has no Key Decisions row; amend row 427.
2. **PROJECT.md:94** lists QUAL-16 among the things "all shipped in Phase 30". It completes here.
3. **PROJECT.md:93-94** move to Validated at the milestone close.
4. **New Key Decisions row** for the comparison result; the milestone's acceptance evidence.
5. **Stale line cites** in comments: `tests/guards/dead-mode-gates.test.ts:106` and `tests/helpers/tick-script.ts:32-44` cite `sim-driver.ts` lines that have moved `[CITED: 32 artifacts]`. Comments only.
6. **CHANGELOG** `Unreleased` covers every user-visible item I could match to Phases 27 to 32. I compared it with the phase goals and the new FIDELITY rows, not with every commit: **UNVERIFIED** line by line.
7. **NOTICE and ASSETS** cover the seven new vendored files (capsule model, three capsule textures, three particle textures), the derived files and, since `d2f3c6c8`, the Oolite-derived test data by directory `[VERIFIED: git diff v0.10.0..HEAD]`. A new comparison fixture must live in one of those directories or get a line.
8. **Phase records:** every phase 27 to 32 has VERIFICATION passed, `threats_open: 0`, Nyquist compliant and no open review finding `[VERIFIED: frontmatter]`. EX-07 is deferred on purpose.
9. **Milestone audit:** `/gsd-audit-milestone`, in the form of `.planning/milestones/v2.4-MILESTONE-AUDIT.md` (requirements by three sources, integration, flows, tech debt). Carry over its standing warning that ordinary browser specs do not use the production bundle; the production smoke has narrowed it since.

### CI timeout margins

**No v2.5 spec has ever run on CI.** `origin/main` is `6814a20d` (v0.10.0) and 624 local commits are unpushed `[VERIFIED: git rev-list, gh run list]`. Two Dependabot runs of today on that base give a fresh baseline: run 50790893124 is green, run 50791045547 fails only on a new lint rule from its own dependency bump.

I compared that green run with the remote `verify-full` at `be4ada68`, over the 68 tests longer than 15 s: CI is **2.5 times slower at the median, 4.1 at the 90th percentile, 5.5 at worst** `[VERIFIED: both logs]`.

| New or changed spec | Budget | Remote | At 2.5x | At 4.1x | Action |
|---|---|---|---|---|---|
| `capsule-collapse` | 600 s | 258 s | 653 s (109 %) | 1,066 s | **raise to 1,800 s** (59 % at 4.1x), or draw fewer single-tick frames |
| `capsule-rescue` | 480 s | 78 s | 197 s (41 %) | 322 s (67 %) | raise to 600 s (54 %) |
| `cabin-heat` longest case | 240 s | 26.7 s | 28 % | 46 % | none |
| `escape-pod` case 1 | 1,020 s | 96 s | 24 % | 39 % | none |
| `anarchy` | 480 s | 60 s | 32 % | 52 % | none |
| `milestone-journey` leg A | 1,544 s | 324 s | measured 498 s (32 %) | | none |
| `capsule-hint`, `star-glare`, `law-docking`, `hud`, `repopulation`, `traffic` | | | under 30 % | under 50 % | none |

**Shard time.** On that run shard 1 of 4 took 33.7 minutes. Playwright now puts `cabin-heat` and the three capsule specs into the same shard. My estimate is about 38 minutes of tests plus the build at the median ratio, past the todo's 35 to 40 minute rule, and near the job's 60-minute limit at a bad ratio. With `--shard=N/6` the longest shard is about 24 minutes `[VERIFIED: playwright --list for 4, 5, 6 and 8 shards; times are estimates]`. Recommendation: six shards, in the same change (`.github/workflows/verify.yml`: matrix, job name, command and comment).

Record the projection in the todo and keep it open: the 60 % rule is about CI, and only the release push can measure it.

## Standard Stack

No new library. Everything exists in the repository.

| Tool | Version | Purpose |
|------|---------|---------|
| Vitest, fast-check | as in `package.json` | cadence case, thresholds unit tests, `*.measure.ts` by `vitest.measure.config.ts` |
| Playwright | as in the image | the planet story |
| `tools/oolite-reference/run-remote.sh` | Oolite 1.93.1-255 | the reference sessions |
| `/home/opencode/.claude/scripts/wegolite-remote-run.sh` | local wrapper | every long run on the remote |

**Alternatives considered:** a natural-traffic comparison like Phase 26's T1 to T6 (rejected: 2 events in 40 runs); a new end-to-end journey (rejected: every story already has or gets its own spec).

## Package Legitimacy Audit

This phase installs no external package. **Packages removed:** none. **Packages flagged:** none.

## Architecture Patterns

### System Architecture Diagram

```
thresholds file + pins (committed first)
        |
        +--> script hashes: image vs checkout --(differ)--> stop, explain
        |            | equal
        |            v
        |    probe OXP --> run-remote.sh --> Oolite container --> Latest.log
        |    (outside repo)                 (3 type A, 10 type B)     |
        |                                                             v
        |                                              derived numbers (committed)
        |                                                             |
        +--> Wegolite measure (Node twin, staged) --------------------+
                                                                      v
                                                       threshold functions --> verdict
                                                                      |
                              agree --> 33-COMPARISON.md <-- differs, classed
                                                                      |
                                                       clear port error --> failing test --> fix in src/sim
                                                                                                |
cadence case, planet story, CI margins --> records --> final runs (all after the last src/sim change) --> audit
```

### Pattern: thresholds as code, frozen at creation

Pure functions and constants with a header that states each rule and its source line, a unit test for the functions, and a `sha256` pin in `frozen-harness.test.ts` in the same commit. The commit exists before any probe output does.

### Pattern: stage through real state, observe through real events

Set energy, position or equipment, then let the engine's own code do the rest. Never call the function whose result is being compared, except for `abandonShip()` where the roll is not the subject.

### Anti-patterns

- **Editing a frozen file** to admit capsules. Make a new file.
- **A threshold with a number from the first run.** Use rules over logged quantities.
- **Several capsules at the station at once.** It measures the missing queue, not the capsule.
- **Long runs before the last `src/sim` change.** They are void afterwards.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead |
|---------|-------------|-------------|
| Proportion and count tests | new statistics | `proportionsAgree`, `poissonCountsAgree`, `poissonInterval` |
| Cadence replay | another accumulator loop | `runAtCadence` in `ai-cadence.test.ts` |
| A staged abandonment | a new fight setup | `stageFightForHitAt` (extract), `ejection-staging.ts` (import) |
| Browser flight start | a new save fixture | `flightStartAt` and the helpers of `cabin-heat.spec.ts` |
| Oolite session handling | a new container script | `run-remote.sh` and a `.steps` file |

## Common Pitfalls

1. **Menu rows in the reference container.** A held key moves the selection two rows; Phase 26 lost at least seven runs to the wrong scenario. Check the system name in the log first. A probe that needs only Lave can use Normal Start, as the crew measurement did.
2. **Reading an energy after a frame.** Oolite recharges and Wegolite steps at 120 Hz, Oolite at about 6 Hz here. Stage and hit in one call.
3. **The probe's logging.** Use `log(name, text)` with two arguments and no `manifest.plist`, as the README says.
4. **Burning instead of crashing.** A high, fast dive dies of heat. Start 600 m out.
5. **Moved AI streams.** `shuttle.test.ts` pins epochs for the destination draw; a `src/sim` fix can move them. Tests name their constants for this.
6. **Remote contention.** One session at a time under the shared lock; parallel runs cause timeouts that are only load.
7. **Uncommitted edits.** The remote wrapper snapshots committed HEAD. Commit first and quote the snapshot id.

## Code Examples

The abandonment test the comparison measures:

```objc
// Source: /home/opencode/git/oolite/src/Core/Entities/ShipEntity.m:11569
if ((energy < maxEnergy * 0.125 || (energy < 64 && energy < amount * 2)) && [self hasEscapePod] && (ranrot_rand() & 3) == 0) // 25% chance he gets to an escape pod
```

A probe sketch for C1 (JavaScript inside Oolite, not run yet, `[ASSUMED]` in its details):

```js
// One real roll per victim that still has its pod.
for (i = 0; i < victims.length; i++) victims[i].energy = START_ENERGY;
var before = countWithPod(victims);
bomb.dealEnergyDamage(DAMAGE, RANGE);            // takeEnergyDamage: on each
log("wegolite-abandon", "C1 rolls=" + before + " launched=" + (before - countWithPod(victims)));
```

The planet story, with the helpers of `cabin-heat.spec.ts`:

```ts
const CRASH = poseAt(
  add(layout.planet.position, scale(DIVE_RADIAL, layout.planet.radius + 700)),
  scale(DIVE_RADIAL, -1),
  350,
);
// startFlight(page, CRASH), advance, then:
expect(reading.death).toEqual({ damage: "stellar", culprit: "planet" });
```

(700 m of altitude is about 600 m plus the player's collision radius, `PLAYER_COLLISION_RADIUS_M = 72.69734954833984` `[VERIFIED: src/sim/npc/stats.ts:602]`; contact comes at step 215.)

`test:oolite-src` as it last ran:

```sh
docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npm run test:oolite-src
```

## Todo triage (proposal)

64 files in `.planning/todos/pending/`. Buckets follow AGENTS.md. "Worth including" needs the owner's yes.

**Must include (1)**

- `2026-11-16-ci-e2e-timeout-margins`: named by the roadmap; two budgets and the shard count need a change (see above). Stays open until a CI run.

**Worth including (3)**

- `2026-11-14-measure-oolite-reference-in-docker`: only the explosion and debris screenshots are open. Recommendation: close it without the captures (question 1).
- `2026-12-05-station-queue-congestion-deaths`: correct "milestone v2.5" in its text only; the work itself waits for WORLD-13.
- `2026-12-13-world-13-faithful-station-queue`: add the C5 result to it when the comparison is done; no code.

**Can wait (60)**

| Todos | Reason |
|---|---|
| `2026-12-21-stand-in-dock-approach-from-behind` | real, but the fix belongs to the docking queue; see question 2 |
| `2026-12-21-cargo-pod-owner-during-and-after-a-tow` | older gap for cargo pods, not capsules; changes `src/sim/combat` for a small effect |
| `2026-12-19-population-shuttles-shuttle-tree` | new traffic, new acceptance movement |
| `2026-12-16-repop-soak-contact-class` | comes first when that soak is run again; this phase does not run it |
| `2026-11-16-phase-14-review-followups` | its open parts touch the frozen harness |
| `2026-12-11-repop-comparison-courier-destinations`, `-smuggler-behaviour`, `-teanrebi-pirates`, `-station-freighter-draws` | the comparison was rerun after Phase 30 (30-10); since then the trader and pirate priority lists did not change. Phase 32 added the shuttle tree, the police's capsule scan and self-destruct, and the handling of hulks |
| `2026-12-12-repopulation-robustness-followups`, `2026-12-13-phase-26.1-review-followups`, `2026-11-17-phase-16-review-info-items`, `2026-12-16-steps-after-failed-arrival`, `2026-12-16-comms-from-a-ship-that-dies-this-tick`, `2026-12-16-paused-frame-draws-the-previous-tick` | rare or unreachable; each waits for the next edit of its own code |
| `2026-12-19-explosion-designs-for-later`, `2026-12-19-oolite-bloom`, `2026-12-19-player-explosion-burst-model`, `2026-12-01-hdr-canvas-backbuffer`, `2026-12-01-hyperspace-break-pattern-and-jump-rings`, `2026-12-01-oolite-sky-star-sprites`, `2026-12-01-planet-sunlit-relief-normal-map`, `2026-12-01-scene-colour-capture-placement`, `2026-12-01-ship-exhaust-plumes`, `2026-11-29-entity-shadows`, `2026-11-30-title-screen-ship-visible`, `2026-12-09-light-mask-oolite-particle-blur`, `2026-12-13-atmosphere-sky-tint-and-fog`, `2026-12-13-heat-and-damage-sparks`, `2026-12-18-low-altitude-speed-cue` | render work, outside an acceptance phase |
| `2026-12-17-lt-bar-colours`, `2026-11-17-ui-flight-hud-differences-from-oolite`, `2026-11-24-credits-glyph-legibility`, `2026-11-27-hud-message-texts-and-localisation`, `2026-12-01-comm-log-window`, `2026-11-11-terminal-color-palette-setting`, `2026-11-22-home-screen-damaged-equipment-and-repair`, `2026-12-04-system-threat-level-on-data-screen`, `2026-12-08-market-row-without-stock-is-not-selectable`, `2026-12-07-target-lost-on-destroyed-or-vanished-lock` | user interface, unrelated to the criteria |
| `2026-11-11-cargo-purchase-cost-basis-tracking`, `2026-11-18-outfitting-bargain-tech-days`, `2026-11-21-hull-wear-renovation-and-fuel-price`, `2026-11-21-damaged-equipment-in-use`, `2026-11-25-missiles-and-ecm`, `2026-12-04-asteroids-mining-and-rock-hermits`, `2026-12-09-station-salvager-with-scavengers`, `2026-12-10-flown-docking-computer` | features of later milestones |
| `2026-11-20-divergence-e126-compass-cycle`, `2026-11-20-divergence-e138-player-drift-edges`, `2026-12-05-side-laser-aim-term`, `2026-12-06-npc-player-alert-read-point` | older recorded divergences, not from v2.5 |
| `2026-11-26-npc-atlas-texture-memory`, `2026-11-26-npc-variant-family-instancing`, `2026-12-02-speed-up-the-unit-suite-long-pole`, `2026-11-27-lint-type-assertions-and-source-text-tests`, `2026-11-21-planet-noise-polar-cap-one-off-ci-failure`, `2026-11-25-move-to-node-26-lts`, `2026-12-13-move-to-typescript-7`, `2026-11-25-osv-scanner-with-container-releases` | performance and tooling with their own triggers |

## Order, cost and plan split

Dependencies: thresholds before any probe; the comparison before the final runs, because it can lead to a fix under `src/sim`; the audit last.

| Plan | Content | Depends on | Machine time |
|------|---------|------------|--------------|
| 33-01 | Thresholds file, its unit test, pins; expected differences written down | none | minutes |
| 33-02 | Capsule cadence case; planet story; two timeouts; six shards; todo status | none (beside 33-01) | targeted runs, one `verify` (about 16 min) |
| 33-03 | Hash check, probe, `.steps`, 3 type A and 10 type B sessions, derived numbers, README | 33-01 | about 2 to 2.5 h (type A a few minutes each, type B about 11 min each; estimate) |
| 33-04 | Wegolite measure, verdicts, `33-COMPARISON.md`; a port fix with a failing test if needed | 33-03 | under an hour (estimate) |
| 33-05 | Close-out records (list above), todo moves | 33-04 | minutes |
| 33-06 | Final runs once, at one commit; then the milestone audit | all | about 85 to 90 min of runs, in sequence |

The final runs come to roughly 49 min (`verify-full`), 33 min (traffic) and under 6 min for the other four. If 33-04 changes `src/sim`, add the companion run (8 min). Plan 33-06 must not commit code; a fix found there restarts the runs it invalidates by the AGENTS.md rule.

Skills to name in the plans: `vitest` and `javascript-testing-expert` for 33-01, 33-02 and 33-04; `playwright-best-practices` for 33-02; `github-actions-hardening` for the workflow edit. No rendering work.

## Project Constraints (from CLAUDE.md / AGENTS.md)

- Tests and builds count only in Docker; `verify`, `verify-full`, browser suites and acceptance runs go to the remote through the wrapper.
- `src/sim` stays pure, deterministic, without DOM or Three.js.
- Acceptance thresholds and detectors are frozen; a change needs the owner's trailer.
- Oolite sources come from `/home/opencode/git/oolite`; no download, no clone. No Oolite output or asset without provenance in NOTICE or ASSETS.md.
- Every divergence has a FIDELITY.md row; significant decisions go to PROJECT.md; user-visible changes to CHANGELOG `Unreleased`.
- Changes stay surgical; files are in English; mechanical bookkeeping goes to the cheapest model with a self-contained brief.
- No waiting loops that search the process list; no scratch files in the repository.
- Re-pins of twin hashes are allowed in v2.5 with a measured cause and Node equal to the browser (PROJECT.md:464). Test and golden questions go to model consensus, not to the owner.

## Runtime State Inventory

Not a rename or migration phase; omitted.

## Environment Availability

| Dependency | Required by | Available | Version | Fallback |
|------------|-------------|-----------|---------|----------|
| Remote test machine | every long run | yes, idle, 820 GB free | 16 cores | none |
| Oolite reference image | criterion 3 | yes | 1.93.1-255, `6429198e1979` | rebuild from the Dockerfile |
| Oolite checkout | hashes, source | yes, clean | `7437f22` | none |
| Pinned tree for `test:oolite-src` | gate | yes, local `/tmp/oolite-7437f22` | `7437f22` | export again from the checkout |
| Local Docker, `gh` | targeted tests, CI logs | yes | | none |
| Kept Phase 26 logs and probe | C7, probe template | yes, local `/home/opencode/oolite-probes` | | README numbers |
| Playwright MCP (remote browser) | optional look | no, connection refused in this session | | not needed |

Nothing blocks the phase.

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | Vitest with fast-check; Playwright |
| Config files | `vitest.config.ts`, `vitest.measure.config.ts`, `playwright.config.ts` |
| Quick run | `docker compose run --rm test npx vitest run <file>` |
| Full suite | `docker compose run --rm test` on the remote; `verify-full` at the gate |

### Phase Requirements to Test Map

| Req | Behavior | Type | Command | Exists |
|-----|----------|------|---------|--------|
| QUAL-16 | capsule scenario hashes equal at 30, 60, 144 Hz | unit | `... npx vitest run tests/sim/world/ai-cadence.test.ts` | no, 33-02 |
| QUAL-16 | the four other hazards | unit | `... npx vitest run tests/sim/world/stellar-cadence.test.ts tests/sim/heat-cadence.test.ts tests/sim/world/npc-heat-cadence.test.ts tests/sim/escape-pod-cadence.test.ts` | yes |
| QUAL-16 | die at the planet | browser | `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test cabin-heat"` (remote) | no, 33-02 |
| QUAL-16 | the four other stories | browser | same, `cabin-heat escape-pod capsule-rescue` | yes |
| QUAL-16 | threshold functions; pins | unit | the new thresholds test; `tests/guards/frozen-harness.test.ts` | no, 33-01 |
| QUAL-16 | comparison verdict | by hand | `npx vitest run --config vitest.measure.config.ts <new measure>` (remote) | no, 33-04 |
| QUAL-16 | acceptance runs | by hand | `npm run test:acceptance`, `:collisions`, `:traffic` (remote) | yes |

### Sampling Rate

- Per task: the targeted file, plus `lint` and `typecheck`.
- Per wave: full unit suite on the remote; `verify` after 33-02.
- Phase gate: `verify-full`, `test:oolite-src`, `e2e-cross` and the three acceptance runs, once each at one commit.

### Wave 0 Gaps

- [ ] thresholds file, its test and pins (33-01)
- [ ] shared staging helper extracted from `ejection-switch.test.ts` (33-02)
- [ ] no framework install needed

Manual only: the Oolite sessions and the reading of their logs, because the reference must not enter a gate.

## Security Domain

The phase adds tests, records and one CI matrix change. No production input path changes unless the comparison finds a port error.

| ASVS category | Applies | Control |
|---------------|---------|---------|
| V2, V3, V4 | no | static client, no accounts |
| V5 Input validation | only for a `src/sim` fix | total functions, existing schemas and property tests |
| V6 Cryptography | no | hashes here are integrity checks only |

| Threat | STRIDE | Mitigation |
|--------|--------|------------|
| Thresholds adjusted after a result | Tampering | separate first commit, `sha256` pin, trailer rule |
| Reference scripts differ from the source we ported | Spoofing | hash check in the image before the runs, recorded |
| Oolite output committed without provenance | Information, licence | derived numbers only, directory entry in NOTICE |
| Workflow edit widens permissions | Elevation | change the matrix only; keep `permissions` and pinned actions |

## State of the Art

Not applicable: the phase uses the project's own established method. The only change of approach is staged events with exact expectations instead of Phase 26's natural-traffic sampling, because the event is rare.

## Assumptions Log

| # | Claim | Section | Risk if wrong |
|---|-------|---------|---------------|
| A1 | `dealEnergyDamage` does not hit the helper ship itself, and victims with a null AI still abandon normally | Scenarios C1 | the probe needs a small change; the smoke run shows it |
| A2 | The chosen body is readable through `pod.AIScript.oolite_priorityai.getParameter(...)` from another script | C4 | fall back to classifying `pod.destination`, as Phase 26 did |
| A3 | `velocity` read in the launch event is the value the source sets, before any thrust | C2 | read it in `shipWasDumped`, or widen by one frame step as a rule |
| A4 | A capsule 3 km from the station docks within 600 s in Oolite (Wegolite's took about 340 s) | C5 | lengthen the window before the judged runs; more machine time |
| A5 | CI is 2.5 to 4.1 times slower for the new specs, as for the old ones | CI margins | a spec may still time out on the first push; the todo stays open |
| A6 | Session times for type A and B, and the Wegolite measure's time | Order and cost | schedule only |

## Open Questions

Answered here, not for the owner:

1. **Rerun Phase 26's repopulation comparison?** No. It was rerun after Phase 30, and the trader and pirate lists have not changed since (Phase 32 changed what ships do around a hulk, which is rare). It costs 35 minutes and answers nothing in the criteria.
2. **Is the natural capsule rate judged?** No, it is a reading.
3. **Pin the companion run's rules now?** No. They call themselves frozen and this phase does not touch them.
4. **Change `ejection-soak` for EX-07?** No. The new comparison classifies outcomes by events and does not inherit the weakness.

### Questions for the owner

1. **The explosion screenshots.** An old task still asks for pictures of a normal ship explosion and its debris from real Oolite beside ours. Everything else in that task is done, and since then you chose the capsule's explosion yourself and approved the new wreck explosions. The player's and ships' explosion look has its own task for later. *Recommendation: close the old task without the pictures.*
2. **Capsules that come to the station from behind.** In our game an escape capsule that starts on the far side of the station flies straight into it and is lost with its crew; in Oolite the station guides ships around. It is rare today, because capsules start where fights happen, and it disappears when the real docking queue is built, which you moved to a later milestone. *Recommendation: do not fix it now; record it as a known difference and keep it with the docking queue.*
3. **If the comparison finds a difference that is not a clear mistake of ours.** In v2.4 such differences were written down with a task and did not hold up the milestone; clear mistakes were fixed at once. *Recommendation: the same rule here, and you are asked only when a difference changes what a player sees.*

## Sources

**Primary (read in this session):** Oolite at `7437f22`: `ShipEntity.m` (340-341, 2047-2069, 7599-7658, 10808-10990, 11560-11638, 12219-12234), `OOJSShip.m`, `oolite-shuttleAI.js`, `oolite-priorityai.js`, `shipdata.plist`. Wegolite: the tests and sources cited inline, `FIDELITY.md`, `PROJECT.md`, `CHANGELOG.md`, `NOTICE`, `ASSETS.md`, all pending todos (problem and triage parts). Logs: `verify-full` at `be4ada68`, CI run 50790893124, the kept Phase 26 Oolite logs.

**Secondary (cited):** `26-COMPARISON.md`, the SUMMARY, VERIFICATION, SECURITY and disposition files of Phases 26 to 32, `tools/oolite-reference/README.md`, `v2.4-MILESTONE-AUDIT.md`.

**Tertiary:** none. No web source was used.

## Metadata

**Confidence breakdown:** criteria 1, 2 and 4 HIGH (code and records read); criterion 3 MEDIUM (source read, probe not run); CI MEDIUM (one baseline run).

**Not done in this research:** no test suite, acceptance run or Oolite session was started (one scratch script ran in the test container, for the crash pose); the CHANGELOG was not compared commit by commit; the numbers marked "estimate" were not measured.

**Research date:** 2026-12-21
**Valid until:** the next change under `src/sim`, or 30 days

# Phase 29: Planet and Sun Contact - Research

**Researched:** 2026-12-15
**Domain:** lethal sphere contact in a deterministic fixed-step simulation, ported from Oolite (pin 7437f22a5)
**Confidence:** HIGH on the landing rule, the contact rule and the code seams; MEDIUM on how often real traffic meets the rule

There is no CONTEXT.md yet: this research runs before the owner discussion, so there are no user constraints to copy. The questions for the owner are the last section.

**How claims are marked.** *measured* = seen in a run made for this document; *read* = read in source, with file:line; *assumed* = neither. The provenance tags `[VERIFIED: ...]` and `[ASSUMED]` follow the same split: a measured or read claim is VERIFIED, everything else is ASSUMED. `oolite:` paths are under `/home/opencode/git/oolite/src/Core/` unless they start with `Resources/`.

<phase_requirements>
## Phase Requirements

| ID | Description | Research support |
|----|-------------|------------------|
| DEATH-03 | Contact with the planet or the sun destroys the player's ship and NPC ships as in Oolite (sphere contact, no bounce, no shield step, nobody credited, no legal change); a ship landing on the planet is exempt by the rule measured in headless Oolite; the game-over screen names the cause | Sections 1 to 4 and 6; patterns 1 to 3 |
| QUAL-14 | A burnt-out wreck that explodes shows Oolite's wreckage explosion on screen, with no kill credit | Section 5a; pattern 4 |
| WORLD-30 | The torus drive's nearest surface reads the live buoys | Section 5b; pattern 5 |
| QUAL-16 (standing gate) | The 20-seed, collisions and traffic runs are rerun on the remote after the phase | Section 3, "What changes in the frozen runs" |
</phase_requirements>

## Summary

**The landing rule (measured).** In real Oolite a ship that is landing on the planet usually survives, but not everywhere. The planet only spares a lander when the planet is the body that gets asked, and that depends on a sorted list ordered by `position.z - collision_radius`. On a small cap of the planet that faces the witchpoint, the lander is asked instead of the planet, and it is destroyed with "hit a planet". The prediction was written before the runs. In two runs 354 of 354 landers ended as predicted: 96 destroyed inside the cap, 258 landed outside it. All 13 ships that were not landing died on contact, on every side. The statement in `.planning/research/ARCHITECTURE.md` section 3.1 that the planet is always asked first is wrong for that cap.

**The cap is small but badly placed.** It is 0.06 to 0.21 % of the surface, yet it faces exactly the side from which ships on the witchpoint-planet lane arrive. Over all 2,048 systems, a straight flight home from a random place on that lane ends inside the cap for 24 % (a small pirate) to 48 % (an Anaconda) of the places (measured on our placement code). Ships from the station almost never do: 1 system of 2,048 for a shuttle. So the choice between "as in Oolite" and "every landing ship lands" is a real one, and it goes to the owner.

**A pirate that is not landing can crash too.** In 45 minutes of our own traffic one pirate, whose leader had just landed, dipped into the planet and flew out again. Once contact is lethal it dies, under either landing option (section 1.4).

**The rest is small.** Our code already holds the exact pair order (`compareZOrder`), the damage kind `"stellar"`, one death path and the compiled wreckage explosion. The phase adds one contact pass, one ledger branch, two game-over lines, one render-only event and one changed parameter. No package is added.

**Primary recommendation:** add a pure `stellarContacts` pass that queues `"stellar"` records right after the collision stage, give that kind its own shield-free lethal branch in the ledger, and exempt every ship in `LAND_ON_PLANET` from the planet (a recorded divergence from Oolite's cap), unless the owner chooses Oolite's exact behaviour, which costs one extra comparison.

## 1. The landing rule

### 1.1 What the source says (read)

| Step | Fact | Source |
|------|------|--------|
| Contact | a pair touches when `dist2 < (r1 + r2)^2`; then only `e1` is asked: `[e1 checkCloseCollisionWith:e2]` | `oolite:CollisionRegion.m:284-343` |
| Which lists | `filterSortedLists` walks z, y, x, y, z upwards; only the last z walk links the chains the region reads | `oolite:Universe.m:7045-7085` |
| List key | `position.z - collision_radius`, the **lower edge**, not the position | `oolite:Entities/Entity.m:247`, `:462-469` |
| `e1` | the body earlier in the z list | `oolite:CollisionRegion.m:284-287` |
| The planet's answer | NO for a ship in `BEHAVIOUR_LAND_ON_PLANET`, YES for anything else | `oolite:Entities/OOPlanetEntity.m:700-712` |
| A ship's answer | YES for anything that is not a ship | `oolite:Entities/ShipEntity.m:1994-1997` |
| Consequence | `getDestroyedBy:` at once, type "hit a sun" or "hit a planet" | `oolite:Entities/ShipEntity.m:11005-11007` |
| Landed | removed when `distance + r < R` | `oolite:Entities/ShipEntity.m:4981-4985` |

Oolite's planet sits on the +z axis seen from the witchpoint (`oolite:Universe.m:1314`), so the planet's **-z pole faces the witchpoint**. (Wegolite negates z: in our coordinates the same pole is at +z from the planet's centre.)

### 1.2 The prediction (written before any run)

Take the planet's centre as origin, planet radius R, ship radius r, ship at height z. The planet's key is `-R`, the ship's is `z - r`.

- `z - r >= -R`: the planet is `e1`, it answers NO, **the lander survives**.
- `z - r < -R`: the lander is `e1`, it answers YES, **the lander is destroyed** ("hit a planet").

At first contact the distance is `R + r`, so the deadly set is a cap round the -z pole with `cos(theta) > (R - r)/(R + r)`. Its half-angle is about `2 sqrt(r/R)` and its share of all directions is `r/(R + r)`. At Lave (R = 41,160 m):

| Hull | r (m) | Half-angle | Share of all directions |
|------|-------|-----------|--------------------------|
| Shuttle | 22.75 | 2.69 deg | 0.055 % |
| Python | 74.65 | 4.88 deg | 0.181 % |
| Anaconda | 86.34 | 5.24 deg | 0.209 % |

Rival readings the run had to separate: key = position (a whole half of the planet kills), nobody dies, everybody dies.

**Pass reading, fixed before the run:** every ship in the groups `pole`, `in0.3`, `in0.6`, `in0.8` (fractions of the half-angle) is destroyed with "hit a planet" **and** every ship in `ring1.2`, `ring1.6`, `minus15`, `minus45`, `+x`, `-x`, `+y`, `-y`, `plus45`, `+z` is logged as landed, for all three hulls. One ship on the wrong side is a fail. A ship unresolved at the time limit is no observation. Controls: ships that are *not* landing and drift in must die on every side, and at the sun with "hit a sun".

### 1.3 The measurement

Evidence directory: `/home/opencode/oolite-probes/phase-29-landing/` (`PREDICTION.txt`, `landing.steps`, `addons/wegolite-landing.oxp`, `runs/`, `analyse.py`). The reference runner takes a step file and an add-on from outside the repository, so the checkout was not touched. Image `wegolite-oolite-reference:1.93.1-255`, Lave.

```bash
cd /home/opencode/oolite-probes/phase-29-landing
/home/opencode/git/wegolite/tools/oolite-reference/run-remote.sh --no-build \
  --steps "$PWD/landing.steps" --addons "$PWD/addons" --out "$PWD/runs/run1" --timeout 560
```

Each hull wave placed 59 ships 40 m above contact, nose out, and called `performLandOnPlanet` on them.

| Group (angle from the pole, as a share of the half-angle) | Predicted | Run 1: python / anaconda / shuttle | Run 2 |
|---|---|---|---|
| pole (0) | destroyed | 1/1, 1/1, 1/1 destroyed | 1/1, 1/1, 1/1 destroyed |
| in0.3 | destroyed | 4/4, 4/4, 4/4 destroyed | 4/4, 4/4, 4/4 destroyed |
| in0.6 | destroyed | 5/5, 5/5, 5/5 destroyed | 5/5, 5/5, 5/5 destroyed |
| in0.8 | destroyed | 6/6, 6/6, 6/6 destroyed | 6/6, 6/6, 6/6 destroyed |
| ring1.2 | landed | 6/6, 6/6, 6/6 landed | 6/6, 6/6, 6/6 landed |
| ring1.6 | landed | 5/5, 5/5, 5/5 landed | 5/5, 5/5, 5/5 landed |
| 15, 45 and 135 degrees from the pole; +x, -x, +y, -y, +z (4 each) | landed | 32/32, 32/32, 32/32 landed | 32/32, 32/32, 32/32 landed |
| **Total** | | **48 destroyed, 129 landed, 0 against the prediction** | **48 destroyed, 129 landed, 0 against** |

Key log lines (run 1):

```text
[wegolite-landing]: PLANET position=(0, 0, 452760) radius=41160 collisionRadius=41160 sunRadius=84449.09375 planets=1
[wegolite-landing]: RESULT wave=land hull=python group=in0.8 n=15 theta=3.902 thetaC=4.877 r=74.648 outcome=DESTROYED why="hit a planet" by=planet t=2.65 gap=-5.57 edgeKey=-48.16 firstContactEdgeKey=-48.16 noseOut=1.000
[wegolite-landing]: RESULT wave=land hull=python group=ring1.2 n=20 theta=5.853 thetaC=4.877 r=74.648 outcome=LANDED why="-" by=planet t=5.59 gap=-154.72 edgeKey=219.62 firstContactEdgeKey=71.19 noseOut=1.000
```

**Verdict: PASS.** The prediction holds (measured). `edgeKey` is `(z - r) - (-R)`; its sign alone decided every ship. The rivals are excluded: the landers at 15 and 45 degrees on the witchpoint side all lived.

**Controls.** In run 2 all 13 idle Pythons pushed into a body at 30 m/s died: 10 of 10 at the planet with "hit a planet", on every side, and 3 of 3 at the sun with "hit a sun". In run 1 the same 13 gave no observation: an idle ship brakes its own drift, and they stopped 132.5 m up. The add-on was corrected to renew the push every frame, and nothing else changed between the runs (`script-0.0.3.js`). An earlier start, `runs/run0-probe-error`, failed on a script error before any ship was placed.

The first run took 312 s and the second 277 s (exit 0, container exit 0). Frames were long in both (mean 0.17 s, at most 0.25 s), so a ship could be a few metres deep when first tested; the key's sign did not change in that distance for any ship. The nearest angles tested are 0.8 and 1.2 of the half-angle, so the edge itself is located to within 20 %.

**What the run does not show.** Two exploratory waves let the shuttle AI fly a Python in from 3 km, nose towards the planet. None of the 22 ships landed or died within 110 s in either run: 42 of the 44 were backing away 730 to 1,040 m up at 41 to 54 m/s, and 2 flew off to 24 km. They had gone over to landing with the nose still at the planet. This is the Oolite quirk that FIDELITY E-273 already records and that Wegolite does not copy (owner decision, 2026-12-06). It means that in Oolite many natural approaches never reach the ground at all, so the cap's real share among Oolite's landers was **not** measured; see 1.4.

### 1.4 How often real traffic meets the cap

**Who lands.**

- Oolite (read): shuttles, which set the landing permission (`Resources/AIs/oolite-shuttleAI.js:35`), escape capsules, which fly the same AI, and pirates with no friendly station, through `templateReturnToBaseOrPlanet` (`Resources/Scripts/oolite-priorityai.js:6344-6386`). Traders never land.
- Wegolite (read): pirates only (`src/sim/ai/priority/trees.ts:638,750,762,774,783,908,912`). Shuttles are not ported. Capsules arrive in Phase 32.

**Where they come from.** They fly straight at the planet's centre (`configurationSetDestinationToSelectedPlanet`, `oolite-priorityai.js:4624-4633`), so the place they leave from decides the landing point. Computed over all 2,048 systems with our own `deriveSystemLayout` and `locationByCode` in the project's container (measured; `wegolite-geometry/run.log`):

| Start | Share of starts inside the cap |
|-------|-------------------------------|
| Witchpoint-planet lane, r = 39.26 m (Cobra Mk I) | 24.5 % on average; Lave 17.5 %, Onisqu 37.9 %, Teanrebi 39.1 % |
| Witchpoint-planet lane, r = 86.34 m (Anaconda) | 48.0 % on average; Lave 38.2 %, Onisqu 65.6 %, Teanrebi 65.9 % |
| Any of the three lanes by length, r = 50.2 m (Krait) | 8.2 % on average |
| Planet-sun lane, r = 50.2 m | 0.01 % |
| The main station | in the cap in 1 system of 2,048 for a shuttle, in 5 for an Anaconda |

Assumed: a pirate goes home from a place distributed like its spawn place. In truth it goes home after a fight or a patrol leg.

**Our traffic, measured.** Read-only observers ran on today's code in the project's container (logs in `wegolite-traffic`, `wegolite-soak`, `wegolite-follower`).

| Run | Contacts with the planet | With the sun |
|-----|--------------------------|--------------|
| The 20 traffic seeds, 300 s each (100 minutes of game time) | one drifting cargo pod; no ship, no landing | none |
| System g0-s166, epoch 2, 45 minutes of game time | one landing (Cobra pirate, 28.8 degrees from the pole, cap 3.9: lands in both games); one pirate that was **not** landing; one drifting pod | none |

So landings are rare, about one in 45 minutes in this sample, and one landing says nothing about the share that ends in the cap. An older 60-minute soak counted 4 (`docs/PERFORMANCE.md:327`).

**The pirate that was not landing** matters more than the cap for the planner. A trace explains it (measured): a Krait followed its leader down to a few hundred metres above the surface. The leader landed and was removed; 3.4 s later the Krait, 400 m up, got a new destination far out in space, accelerated from 79 to 300 m/s before it had turned away, dipped about 70 m past the contact distance for 1 to 2 s, and flew out again. Today nothing happens to it. After this phase it dies, with either landing option. The rule that kills it is Oolite's (a ship that is not landing is not spared), and the scripts it follows are ports of Oolite's. Whether Oolite's own followers dip like this was not measured.

### 1.5 The decision this leaves

| Option | Rule | Consequence |
|--------|------|-------------|
| A (recommended) | a ship in `LAND_ON_PLANET` is never destroyed by the planet | every landing ship lands; a FIDELITY divergence row |
| B | exempt only when the planet comes first: `compareZOrder(planet, ship) < 0` | Oolite's result, the cap included; a "faithful" row |

Why A: Oolite's authors wrote the exemption on purpose (`OOPlanetEntity.m:706`), and it fails on the cap only because of the order of a list, which is an upstream bug under the project's fidelity rule. The owner already removed the other quirk that kept ships from landing (E-273), so with B our lane pirates would die on the cap *more* often than Oolite's, whose ships often never reach it. In both options the exemption is for the planet alone: the sun's answer is always YES (`oolite:Entities/OOSunEntity.m:221-235`), and a ship that touches the planet in any other behaviour is destroyed.

## 2. What our port does today

| Point | Today (read) | Gap |
|-------|--------------|-----|
| Contact with a body | none: the planet and sun are chain bodies for proximity only (`src/sim/npc/proximity.ts:25,43-44`), and nothing is destroyed | the new pass |
| Chain port | `src/sim/npc/collision-chain.ts` ports the filters but answers only "are these two chained", with no order | do not extend it |
| Pair order | **already exact** elsewhere: `compareZOrder(a, b)` (`src/sim/world/sorted-lists.ts:61-63`), lower edge on Oolite's z, ties by ascending id; used by the collision stage (`src/sim/combat/collide.ts:905`) | reuse if option B is chosen |
| Landing behaviour | `behaviourLandOnPlanet`, `hasLanded` (`src/sim/npc/behaviours/land.ts:111-179`) | none |
| Removal | `stepLandings` retires a ship in `LAND_ON_PLANET` that is wholly inside as `"landed"` (`src/sim/world/departure.ts:714-745`), inside `stepWorld`, before the shots and collisions resolve | none: a landed ship is gone before the new pass runs |

The order inside a chain needs no chain: two bodies that touch always overlap on all three axes, so they are always in one chain, and the pair order is the z key alone. A direct distance test against two spheres gives the same pairs as Oolite's region.

**An edge to pin.** Oolite's planet looks at the ship's *current* behaviour. A lander that has switched to `AVOID_COLLISION` (with the landing saved to resume) is not exempt and dies on contact. Our `nav.behaviour` holds the same value, so reading it alone is faithful. Do not read the saved behaviour.

## 3. Every path into contact distance

| Path | Distance from the surface | Oolite destroys it? | Effect here |
|------|---------------------------|---------------------|-------------|
| Repopulated pirates launch from the planet | 250 m (`LAUNCH_HEIGHT = 250`, base `125`, `src/sim/world/population/repop-places.ts:44-47`) | no: the largest catalogue hull is 86.34 m (Anaconda) | none. Smallest gap between hull and surface in 20 seeds: 177.0 m (measured); the Anaconda would have 163.7 m |
| Oolite's own `launchShuttle` | 125 m, random side, nose out (`OOPlanetEntity.m:729-767`) | no: a shuttle is 22.75 m | not ported; 125 m would also clear every hull |
| Escorts of a planet-launched leader | at the planet's centre | yes, 16 of 16 (measured 2026-12-11, `tools/oolite-reference/README.md:1631-1653`) | we give such leaders no escorts (E-401): same outcome, keep; only the row's "to be revisited" text changes |
| Initial population | lanes keep 3 radii from the planet and the sun; the station shell keeps 1.22 planet radii (`oolite:Universe.m:1783-1815`, `src/sim/world/placement.ts:184-245`) | never inside | none |
| Witchspace exits, NPC and player | near the witchpoint; the planet is 255 to 1,030 km away in all systems (measured), the sun at least 6 sun radii (`src/sim/world/layout.ts`, `deriveSystemLayout`) | never inside | none |
| Station launches | the station is 2 planet radii from the centre | never inside | none |
| Ships flying normally | any | yes | destroyed, nobody credited. Seen once in 45 minutes: a pirate whose leader had just landed (section 1.4) |
| Cargo pods and plates | drift | yes: they can collide (`ShipEntity.m:1858-1876`) | destroyed with their existing blast |
| A pod on a tow line | | no: being scooped, it cannot collide | skipped by `canCollide` (`src/sim/world/entity.ts`) |
| Wrecks | drift | **no**: `isWreckage` cannot collide, so a wreck falls through the planet | unchanged. The ledger also skips wrecks (`ledger.ts`: "a wreck is never a target") |
| Buoys | only after a ram | yes in principle | leave out and say so in the row: the nearest buoy is tens of kilometres from a surface |
| Missiles | | yes, once 0.25 s old | no missiles in the game yet |

**Use `canCollide(entity)` as the one filter.** It already means Oolite's `canCollide`: not dead, not a wreck, not a pod in tow.

### What changes in the frozen acceptance runs

| Run | Prediction | Basis |
|-----|-----------|-------|
| 20-seed and its collisions variant | no change | the flyers start within 16.2 km of the station and the planet's surface is 41.1 km from it (`tests/acceptance/thresholds.ts:514`); landing is not reachable in that run (`:423-429`); horizon 150 s. Assumed for the result itself: the runs were not made |
| Traffic, 20 seeds of 300 s | one cargo pod more is destroyed in one seed (Onisqu epoch 6, tick 21,521); no ship touches a body and none lands, so every rule and floor should hold | measured with a read-only observer on the same 20 seeds and 36,000 steps each; it watches today's code, so anything the new pass would set off afterwards is not in it |

## 4. The player's side

**One death path, and it fits.** The contact pass only queues a ledger record. The ledger sets `outcome.playerDeath`, and `resolveShots` calls `killPlayer` once (`src/sim/combat/step.ts`, "The one death call"). `tests/guards/player-death-producer.test.ts` stays green without an edit; if it turns red, the plan has built a second path.

**Four traps in the ledger** (read, `src/sim/combat/ledger.ts`):

1. A record that is not `"scrape"` goes through `routeDamage`, that is, through the shields. Oolite's contact never touches them (`PlayerEntity.m:6187-6221`). `"stellar"` needs its own branch *before* that line: energy to 0, no shield step, no internal damage roll (the player is dead).
2. A record whose amount is not finite is skipped (`!Number.isFinite(record.amount)`), so `Infinity` would silently kill nobody. Make the branch lethal by kind and ignore the amount.
3. The ledger applies a player's record even with no world, or on a tick that did not step it (the jump step). The player's half of the pass must therefore not sit behind the `world !== undefined && worldStepped` test that guards the collision stage.
4. It must not sit behind `options.combat.collisions` or the hull table either. The planet is solid even when ship collisions are off.

**Credit is already safe.** With the planet's or sun's id as the source, `creditedKiller` (ledger) and `creditOf` (`src/sim/world/kill.ts`) both return `NO_ENTITY`, because neither is a ship in the store; `settleKill` then has nobody to pay. So no tally, bounty or legal change. Values: `export const NO_ENTITY = 0;`, `export const PLANET_ID = 1;`, `export const SUN_ID = 2;` [VERIFIED: src/sim/world/ids.ts:37-39].

**A conflict to settle in the plan.** The ROADMAP scope note and `PITFALLS.md` (pitfall 4, :134) say the source is `NO_ENTITY`; `ARCHITECTURE.md` says the body's id; `src/sim/events.ts:61-63` says "with the culprit naming the body". Recommendation: the source is the body's id, as Oolite passes the body to `getDestroyedBy:`, and `playerDeathCause` turns it into the culprit key `"planet"` or `"sun"`. `NO_ENTITY` would leave the game-over line with no way to tell them apart. Correct the scope note in the same commit.

**Speed against the step.**

| Case | Travel per 1/120 s step | Result |
|------|------------------------|--------|
| Normal flight, 350 m/s | 2.9 m | - |
| Injectors, 7 times | about 20 m | a graze shallower than about 1 mm could be missed |
| Torus drive near a body, factor 32, 11,200 m/s | 93 m | a graze shallower than about 3 cm could be missed |

- Flying *through* a body between two steps is impossible: the smallest planet has a radius of 28,170 m (measured over all systems).
- The torus drive cannot even reach a body. It is cut at least 25 km above any surface (`massLocked`, `src/sim/flight/torus.ts:98-135`, as `PlayerEntity.m:3019-3024`), and the ship then brakes at 3 x 32 x 160 m/s2, which takes it from 11,200 to 350 m/s in about 4.1 km; switched off by hand, 12.3 km (derived from `src/sim/flight/speed.ts:36-54` and `src/sim/flight/config.ts`).
- Oolite uses the same kind of test, once per drawn frame, so at 60 fps its steps are twice as long as ours. **No swept test is needed**, and adding one would be a divergence for nothing.

**Saving and reloading.** A save exists only in a station: every producer refuses a snapshot while the ship is not docked, and refuses "dead" (`src/app/session/save-controller.ts:12-14,224-237`). So no reload can start next to or inside a body, and there is no death loop to guard against.

**After the death.** The dead ship coasts on into the body, as in Oolite (`[self moveForward:100.0]`, then 160 m/s; camera pass-through is recorded as faithful, E-181). Nobody has looked at the game-over screen from inside our planet or sun. This needs one look in a real browser, and the lines must stay readable there.

## 5. The two small fixes

### 5a. The burnt-out wreck's explosion (QUAL-14)

**What Oolite draws (read).** Not the normal ship explosion. The default cloud plus flash is for a ship with no `explosion_type` (`ShipEntity.m:7956-7964`); every wreck has one, and it has no flash (`Resources/Config/shipdata.plist:4232`, comment "no flash"). The todo's text ("the explosion cloud and flash") is wrong on this.

| Wreck model | `explosion_type` (`shipdata.plist:4232, 4564-4582`) | What we can draw today |
|---|---|---|
| `wreckage-component` | `"oolite-wreckage-explosion","oolite-fragment-explosion"` | the cloud |
| `more-wreckage2` | `"oolite-wreckage-explosion","oolite-fragment-explosion-b"` | the cloud |
| `more-wreckage3` | `"oolite-wreckage-explosion"` | all of it |
| `more-wreckage4` | `"oolite-fragment-explosion"` | nothing (E-84: no fragment sprites) |
| `more-wreckage5` | `"oolite-fragment-explosion-b"` | nothing |

The five models are drawn with equal chance (`src/sim/world/debris.ts`, `models[Math.floor(rngNext(stream) * models.length)]`), so a strictly faithful port without fragments leaves two wrecks of five exploding unseen. The requirement says the explosion shows, so: **draw the wreckage cloud for all five**, record it in a FIDELITY row (models 4 and 5 show a cloud where Oolite shows fragments). This needs the reviewer models' agreement; it is also owner question 3.

**The setting is already compiled** [VERIFIED: src/content/generated/explosions.json]: `"key": "oolite-wreckage-explosion"`, `"count": 10`, `"duration": 4.5`, `"growthRate": 0.6000000238418579`, `"size": 2.5`, `"texture": "oolite-particle-cloud2.png"`. The default explosion uses the **same texture file**, so the layer's limit of one cloud texture does not matter and no new asset loads.

**Smallest change.**

| File | Change |
|------|--------|
| `src/sim/events.ts` | one new event, `wreckExploded` with `position`, `radius`, `velocity`; no id, no killer |
| `src/sim/world/kill.ts` | emit it in the non-ship branch when `kind === "wreckage"`; the comment and the one in `debris.ts` that say it "draws nothing" |
| `src/app/session/traffic.ts` | find the wreckage setting beside the default one |
| `src/app/session/event-router.ts` | the kind in `ROUTED_EVENT_KINDS` and `EVENT_KIND_SUBSCRIBER`; a handler that adds the cloud with `flash: false` |
| `FIDELITY.md` | E-150 ("draws nothing"), the new models-4-and-5 note |

Do not reuse `shipDestroyed`: the traffic run counts it as a ship destroyed (`tests/acceptance/traffic-run.ts`), and it drives kill messages. Events are not hashed, so no pin moves. Do not write the token `explosionType` in `src/`: `tests/guards/capsule-explosion-tripwire.test.ts` fails on it.

### 5b. The torus drive's live buoys (WORLD-30)

`nearestSurfaceDistance(position, layout)` reads `layout.navBuoy` and `layout.witchpoint` (`src/sim/flight/torus.ts:53-72`). The live state is already at hand: `engageTorus` and `stepTorus` both receive `ships?: ShipField`, whose `buoy(key)` gives `alive` and `offset` (`src/sim/world/ship-field.ts:127,212-218`), and the jump blockage already reads it that way (`src/sim/flight/step.ts:590-618`).

| File | Change |
|------|--------|
| `src/sim/flight/torus.ts` | a third, optional parameter `ships`; skip a dead buoy, add `offset` to a live one; pass it at the two call sites (:160, :252) |
| `src/app/session/render-driver.ts:696` | the dust effect calls the same function: pass the live buoys here too, or the streaks and the real speed disagree |
| `FIDELITY.md:52` | "reads the layout buoys" becomes faithful |

Without a world the layout positions stay, as today. With untouched buoys the result is bit-identical, so no pin moves.

## 6. The game-over line

**Oolite (read).** Its screen shows three lines and **no cause**: `gameoverscreen-game-over`, the score, `gameoverscreen-press-space` (`PlayerEntity.m:3630-3647`). "hit a planet" and "hit a sun" exist (`Tables/OOShipDamageType.tbl`), but only as names handed to scripts and the log; a player never sees them. The cause line is therefore already ours, recorded in the game-over row (E-175).

**Ours (read).** `causeLine` in `src/ui/game-over.ts:110-123`: a laser gives "Destroyed by %@" or "Destroyed"; **everything else** gives "Collided with %@" or "Destroyed in a collision". Names come from compiled content through `resolveCulpritName`, which knows no planet or sun, so today's code would print "Destroyed in a collision".

| | Planet | Sun |
|---|---|---|
| Option 1 (recommended) | Crashed into the planet | Flew into the sun |
| Option 2 | Collided with the planet | Collided with the sun |

Option 1 says plainly what happened. Option 2 matches the existing "Collided with ..." lines. Keep "burned up" and "overheated" free for the heat death of Phase 30, which can happen at the same place and must read differently. Extend the existing FIDELITY row; make `causeLine` switch on every `DamageKind` with no default, so Phase 30 gets a compile error until it adds its text.

## 7. Todo triage (every file in `.planning/todos/pending/`)

**Must include**

| Todo | Reason |
|------|--------|
| 2026-11-10-add-planet-and-sun-collision | is DEATH-03; the buoy half is already done (Phase 18) |
| 2026-12-02-burnt-out-wreck-visible-explosion | is QUAL-14; correct its "cloud and flash" when closing |
| 2026-11-20-torus-nearest-surface-live-buoys | is WORLD-30 |

**Worth including (propose to the owner)**

| Todo | Reason |
|------|--------|
| 2026-11-28-game-over-station-name-traffic-off | its own "when to act" is a change to the game-over texts; same function; one small task. Players do not see the fault today |
| 2026-12-13-debris-universe-m-line-citations | comment-only; says to fold it into the next plan that edits `debris.ts`, and 5a edits a comment there |
| 2026-11-17-phase-16-review-info-items (item IN-02 only) | rewording a header in `explosions.ts`, whose "holds the one default setting" is now untrue; the other items wait |

**Standing rules, apply but do not close**

| Todo | Reason |
|------|--------|
| 2026-11-16-phase-14-review-followups | can wait; its by-hand rerun rule is this phase's acceptance step |
| 2026-11-16-ci-e2e-timeout-margins | can wait; its 60 % rule applies to any new browser test |

**Can wait**

| Todo | Reason |
|------|--------|
| 2026-11-11-cargo-purchase-cost-basis-tracking | trade screens, save format |
| 2026-11-11-terminal-color-palette-setting | settings UI |
| 2026-11-14-measure-oolite-reference-in-docker | ship masses; not needed for contact |
| 2026-11-17-ui-flight-hud-differences-from-oolite | flight HUD |
| 2026-11-18-outfitting-bargain-tech-days | equipment shop |
| 2026-11-18-wire-the-hud-altitude-bar | the rest is the first-use hint, QUAL-15, Phase 30 |
| 2026-11-20-divergence-e126-compass-cycle | compass; owner undecided |
| 2026-11-20-divergence-e138-player-drift-edges | braking after the torus drive; own decision, not touched by 5b |
| 2026-11-21-damaged-equipment-in-use | waits for its first consumer |
| 2026-11-21-hull-wear-renovation-and-fuel-price | own save change |
| 2026-11-21-planet-noise-polar-cap-one-off-ci-failure | one-off in planet drawing |
| 2026-11-22-home-screen-damaged-equipment-and-repair | station UI |
| 2026-11-24-credits-glyph-legibility | shows on the game-over score line too, but needs a font decision |
| 2026-11-25-missiles-and-ecm | own milestone; missiles must then join the contact pass |
| 2026-11-25-move-to-node-26-lts | tooling |
| 2026-11-25-osv-scanner-with-container-releases | tooling |
| 2026-11-26-npc-atlas-texture-memory | GPU memory, needs a measurement |
| 2026-11-26-npc-variant-family-instancing | waits for its draw-call trigger |
| 2026-11-27-hud-message-texts-and-localisation | a text review of its own; the new lines follow the same naming style |
| 2026-11-27-lint-type-assertions-and-source-text-tests | lint policy |
| 2026-11-29-entity-shadows | lighting |
| 2026-11-30-title-screen-ship-visible | title screen |
| 2026-12-01-comm-log-window | HUD |
| 2026-12-01-hdr-canvas-backbuffer | GPU memory |
| 2026-12-01-hyperspace-break-pattern-and-jump-rings | jump effects |
| 2026-12-01-oolite-sky-star-sprites | sky |
| 2026-12-01-planet-sunlit-relief-normal-map | planet drawing |
| 2026-12-01-scene-colour-capture-placement | test captures |
| 2026-12-01-ship-exhaust-plumes | ship effects |
| 2026-12-02-speed-up-the-unit-suite-long-pole | test time |
| 2026-12-04-asteroids-mining-and-rock-hermits | own milestone |
| 2026-12-04-system-threat-level-on-data-screen | data screen |
| 2026-12-05-side-laser-aim-term | nothing reaches it |
| 2026-12-05-station-queue-congestion-deaths | closed by WORLD-13 |
| 2026-12-06-npc-player-alert-read-point | update order of alerts |
| 2026-12-07-target-lost-on-destroyed-or-vanished-lock | a locked ship that hits the planet prints "Target lost." like any other kill; no new case |
| 2026-12-08-market-row-without-stock-is-not-selectable | market screen |
| 2026-12-09-light-mask-oolite-particle-blur | light texture |
| 2026-12-09-station-salvager-with-scavengers | needs a new ship type |
| 2026-12-10-flown-docking-computer | own feature |
| 2026-12-11-repop-comparison-courier-destinations | population comparison |
| 2026-12-11-repop-comparison-smuggler-behaviour | population comparison |
| 2026-12-11-repop-comparison-station-freighter-draws | population comparison |
| 2026-12-11-repop-comparison-teanrebi-pirates | population comparison |
| 2026-12-11-wrecks-never-spawn-in-busy-systems | limits where 5a is seen, but needs its own measurement |
| 2026-12-12-repopulation-robustness-followups | unreachable cases |
| 2026-12-13-atmosphere-sky-tint-and-fog | deferred by the owner (S9) |
| 2026-12-13-capsule-explosion-type | Phase 32; its guard limits the wording of 5a |
| 2026-12-13-heat-and-damage-sparks | deferred by the owner (S9) |
| 2026-12-13-hud-fuel-scoop-status-indicator | deferred by the owner (S9) |
| 2026-12-13-move-to-typescript-7 | tooling |
| 2026-12-13-phase-26.1-review-followups | tabs and save texts |
| 2026-12-13-unused-save-controller-economy-probe-dep | FOUND-22, Phase 31 |
| 2026-12-13-world-13-faithful-station-queue | deferred by the owner (S10) |
| 2026-12-14-player-heat-fuel-persistence | Phase 30's first writer |
| 2026-12-16-paused-frame-draws-the-previous-tick | waits for a change to the frame loop or the pause screen; 5b changes one argument in `render-driver.ts`, not the timing |

## Project Constraints (from CLAUDE.md / AGENTS.md)

- Tests and builds run in Docker only; a host run is no evidence. The full suite, `verify`, `verify-full` and browser specs run on the remote test machine.
- `src/sim/` imports no Three.js and no DOM, and stays deterministic on the fixed step. Bounds live in `src/sim/world/limits.ts` only. Every new sim function is total on malformed input and has a property test.
- Oolite's behaviour, data and text are the default; every divergence gets a FIDELITY.md row with reviewer agreement. Never diverge silently.
- Generated content is never edited by hand. No OXP support, no database, no new asset without provenance.
- Gates: sim plans `test`, `lint`, `typecheck`; the game-over text and the wreck signal `verify`; `verify-full` on the remote at the phase gate; `npm run test:oolite-src` at the close; all three acceptance runs by hand on the remote.
- The acceptance thresholds and detectors are frozen. Changing one needs the owner's trailer.
- CHANGELOG entries under `Unreleased` in the same commit: the planet and sun are lethal (Added), the wreck explosion (Added), the torus drive and buoys (Fixed).
- Surgical changes; all documents in English; a task that writes property tests, browser specs or rendering code names its skill (`vitest`, `javascript-testing-expert`, `playwright-best-practices`, the three.js skills through `render-skills-pointer`).

## Architectural Responsibility Map

The whole game runs in the browser, so the tiers here are the project's own layers.

| Capability | Primary tier | Secondary tier | Rationale |
|------------|-------------|----------------|-----------|
| Contact test, landing exemption | Simulation (`src/sim/combat`) | - | deterministic, hashed |
| Lethality, no shields, no credit | Simulation, the damage ledger | - | the one place damage is applied |
| Player death | Simulation, `killPlayer` | App, the death flow | one death path |
| Cause text | UI (`src/ui/game-over.ts`) | - | the sim carries keys, never text |
| Wreck explosion signal | Simulation emits, App routes | Render draws | render-only, not hashed |
| Torus factor with live buoys | Simulation (`src/sim/flight`) | App (dust effect reads it) | one function, two readers |

## Standard Stack

No new library. TypeScript, Vite, Three.js and Vitest as pinned in the repository [VERIFIED: the observer runs printed `RUN v5.1.2` for Vitest].

| Instead of | Could use | Why not |
|------------|-----------|---------|
| two sphere tests per entity | the collision stage's octrees | the bodies are spheres in Oolite too, and the stage is off when collisions are off |
| a discrete test | a swept sphere | not Oolite's rule; gains centimetres at a rim (section 4) |

**Installation:** none.

## Package Legitimacy Audit

This phase installs no external package. Packages removed: none. Packages flagged: none.

## Architecture Patterns

### Data flow

```text
 flight step ──> world step ──────────────────────> resolveShots (one tick)
 (player moves)  (NPCs move; landed ships retired;   │
                  burnt-out wreck dies)              ├─ lasers        ─┐
                        │                            ├─ collisions    ─┤ (gated: collisions on)
                        │ wreckExploded              ├─ STELLAR PASS  ─┤ (never gated)
                        │ (not hashed)               ├─ station scrape─┤
                        │                            v                 v
                        │                     one list of HitRecords ─> ledger
                        │                                               │
                        │                       kind "stellar": energy 0, no shields
                        │                          │ player                │ NPC ship, pod, plate
                        │                          v                       v
                        │                    outcome.playerDeath      killShip, killer NO_ENTITY
                        │                          │                       │ shipDestroyed, debris
                        v                          v                       v
                  event router <─────────── killPlayer (once) ──────> event router
                        │                          │
              wreckage cloud, no flash     game-over lines, cause "planet" / "sun"
```

### Component responsibilities

| File | Role in this phase |
|------|--------------------|
| `src/sim/combat/stellar.ts` (new) | the contact pass: pure, returns records |
| `src/sim/combat/step.ts` | one call, after `resolveCollisions`, before the station scrapes |
| `src/sim/combat/ledger.ts` | the `"stellar"` branch for the player and for entities |
| `src/sim/combat/death.ts` | culprit keys `"planet"`, `"sun"` |
| `src/ui/game-over.ts` | the two lines |
| `src/sim/events.ts`, `src/sim/world/kill.ts`, `src/app/session/traffic.ts`, `src/app/session/event-router.ts` | the wreck signal |
| `src/sim/flight/torus.ts`, `src/app/session/render-driver.ts` | the live buoys |
| `tests/guards/v25-seams-tripwire.test.ts` | its "stellar" half retires, its "heat" half stays |

### Pattern 1: the contact pass

One pure function over the player and the live entities, in ascending id, that returns `HitRecord`s. It moves nothing and kills nothing.

### Pattern 2: lethal by kind

The ledger branch for `"stellar"` sets the energy to 0 whatever the amount. It comes before `routeDamage` for the player and before the energy arithmetic for entities.

### Pattern 3: the body is the source, its key is the culprit

`source: PLANET_ID` or `SUN_ID`. `playerDeathCause` maps them to `"planet"` and `"sun"`; the UI maps those to text.

### Pattern 4: a render-only event

`wreckExploded` carries a position, a radius and a velocity copy, as `shipDestroyed` does. It has no id and no killer, so nothing can credit it.

### Pattern 5: one reader for the live buoys

Pass `ShipField` down, as the jump blockage does. Do not read `world.buoys` in the flight code.

### Anti-patterns

- **Adding the planet and sun to the octree collision stage.** They would bounce the ship, cost scrape damage and vanish when collisions are off.
- **Calling `killPlayer` or `killShip` from the contact pass.** A second death path; the guard fails.
- **Taking the radius from the drawing.** The atmosphere shell and the corona are larger than the body. Use `layout.planet.radius` and `layout.sun.radius`.
- **Exempting by the saved behaviour** (section 2).

## Don't Hand-Roll

| Problem | Don't build | Use instead | Why |
|---------|-------------|-------------|-----|
| Oolite's pair order | a new z comparison | `compareZOrder` (`src/sim/world/sorted-lists.ts`) | it has the negated z, the lower edge and the tie rule |
| Which entities can touch | a list of kinds | `canCollide(entity)` | wrecks and towed pods are already handled |
| Nobody credited | a new "no credit" flag | the body's id as source | both credit functions already return nobody for it |
| Live buoy state | a second reader | `ShipField.buoy(key)` | used by the jump blockage |
| The wreck's look | new particle code | the compiled `oolite-wreckage-explosion` with `flash: false` | same texture, no new asset |

## Common Pitfalls

1. **The shields absorb the planet.** `"stellar"` falls into `routeDamage` today. Sign: a ship with full shields survives. Test with full shields and full energy.
2. **`Infinity` as the amount kills nobody.** The ledger skips it. Test that a contact record is applied.
3. **The player is safe on some ticks.** The pass sits inside the world gate. Test with `world` undefined and with an unstepped world.
4. **Landing ships die.** The exemption is missing, or reads the wrong field. Test a lander through the whole descent to `"landed"`, not one tick: it overlaps the surface for several seconds.
5. **Followers of a landing leader.** They are not landing, so they die if they touch. That is Oolite's rule too, and it happened once in 45 minutes of our traffic (section 1.4). Do not widen the exemption to hide it; expect an occasional crash after a landing.
6. **Pods released by a ship that dies at the surface** start beside it and may touch the planet on the next tick, each with its own blast. Faithful, but the tests must expect more than one removal.
7. **The dust effect keeps the old distance** (5b): change both callers.
8. **The tripwire is deleted rather than narrowed.** Only the "stellar" half is done in this phase.
9. **An acceptance run goes red.** The contact pass then has a bug, or the prediction in section 3 is wrong. Find the cause; never touch a threshold.
10. **The death screen inside the sun.** White text on white. Look at it in a browser.

## Code Examples

Sketches in the repository's style; names that do not exist yet are marked new. The values used are quoted in sections 1 to 5.

```typescript
// src/sim/combat/stellar.ts (new). Contact: CollisionRegion.m:296-325,
// consequence: ShipEntity.m:11005-11007, no shields.
export function stellarContacts(
  world: World | undefined,
  worldStepped: boolean,
  player: FlightState,
  layout: SystemLayout,
): HitRecord[] {
  const records: HitRecord[] = [];
  const bodies = [
    { id: PLANET_ID, position: layout.planet.position, radius: layout.planet.radius },
    { id: SUN_ID, position: layout.sun.position, radius: layout.sun.radius },
  ];
  for (const body of bodies) {
    // The player needs no world; NPC ships and pods do.
    if (
      player.mode === "inFlight" &&
      touches(player.position, PLAYER_COLLISION_RADIUS_M, body)
    ) {
      records.push(stellarRecord(PLAYER_ID, body));
    }
    if (world === undefined || !worldStepped) continue;
    for (const entity of world.store.live) {
      if (!canCollide(entity)) continue;
      // OOPlanetEntity.m:706: the planet spares a landing ship; the sun never does.
      if (body.id === PLANET_ID && entity.nav.behaviour === "LAND_ON_PLANET") continue;
      // Option B instead: && compareZOrder(body, entity) < 0
      if (touches(entity.position, entity.radius, body)) {
        records.push(stellarRecord(entity.id, body));
      }
    }
  }
  return records;
}
```

```typescript
// src/sim/flight/torus.ts: the two buoys, live when the field is passed.
for (const key of ["navBuoy", "witchpoint"] as const) {
  const buoy = ships?.buoy(key);
  if (buoy !== undefined && !buoy.alive) continue;
  const base = layout[key];
  const centre = buoy === undefined ? base.position : add(base.position, buoy.offset);
  nearest = Math.min(nearest, Math.max(0, length(sub(position, centre)) - base.radius));
}
```

## State of the Art

| Earlier belief | Now | Source |
|----------------|-----|--------|
| "the planet is always asked first, so the exemption always applies" (`ARCHITECTURE.md` section 3.1) | false on the cap that faces the witchpoint | measured, section 1 |
| a wreck explodes with "the explosion cloud and flash" (the todo) | its own slower cloud, no flash; two models of five show only fragments | read, section 5a |
| the wreck's cloud may need a second texture | it uses the same file | read, section 5a |

## Assumptions Log

| # | Claim | Section | Risk if wrong |
|---|-------|---------|---------------|
| A1 | Pirates go home from places distributed like their spawn places | 1.4 | the 24 to 48 % moves; the cap itself does not |
| A2 | The 20-seed and collisions runs do not change | 3 | a run goes red and needs a cause before the phase closes |
| A3 | Leaving buoys out of the contact pass is never visible | 3 | a rammed buoy could pass through the planet after a very long drift |
| A4 | The game-over lines are readable from inside the planet and the sun | 4 | a styling fix |
| A5 | The reviewer models accept the cloud for wreck models 4 and 5 | 5a | fragment sprites must be ported, or two wrecks of five stay silent |
| A6 | Oolite's followers also clip the planet after their leader lands | 1.4 | ours would crash more often than Oolite's; the fix would then be in the follower's flying, not in the contact rule |

## Open Questions (for the planner, not the owner)

1. **`NO_ENTITY` or the body's id as source?** Recommendation in section 4: the body's id, with the scope note corrected.
2. **Does a contact emit `shipHit`?** Every ledger branch does. Recommendation: no event for `"stellar"`, because nothing was hit by a shot and the death event follows on the same tick. No file under `src/app`, `src/ui` or `src/render` reads `shipHit` (searched), so nothing there depends on it.
3. **How often do Oolite's own pirates reach the surface?** Not measured: the natural-approach waves hovered. Option A makes the answer irrelevant; option B would need it only for a comparison.
4. **Do Oolite's followers crash after a landing?** Not measured (A6). Recommendation: accept the rule now; if the acceptance runs or the soak show a cluster of such deaths, measure it in the reference container before changing anything.

## Environment Availability

| Dependency | Required by | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Docker here | targeted tests, lint, typecheck | yes | 29.9.3 | - |
| Remote test machine | full suite, `verify`, acceptance runs | yes | - | - |
| Reference container | only to repeat the measurement | yes | 1.93.1-255 | - |
| Oolite checkout | `test:oolite-src` | yes | 7437f22a5 | - |
| Playwright MCP browser | the look at the death screen | **not connected in this session** (ECONNREFUSED) | - | bring it up before the browser check |

Nothing blocks the phase.

## Validation Architecture

### Test framework

| Property | Value |
|----------|-------|
| Framework | Vitest 5.1.2; Playwright for browser specs |
| Config file | `vitest.config.ts` |
| Quick run command | `docker compose run --rm test npx vitest run <file>` |
| Full suite command | `docker compose run --rm test` (on the remote) |

### Requirement to test map

| Requirement | Behaviour | Type | Where | Exists? |
|-------------|-----------|------|-------|---------|
| DEATH-03 | strictly inside `(r1 + r2)^2` kills; exactly at it does not; planet and sun | unit | `tests/sim/combat/stellar.test.ts` | Wave 0 |
| DEATH-03 | full shields and full energy still die on that tick; one `playerDestroyed`; position and speed show no bounce | unit | same | Wave 0 |
| DEATH-03 | dies with no world, and with collisions off | unit | same | Wave 0 |
| DEATH-03 | NPC ship and pod destroyed, `killer` is `NO_ENTITY`; player's tally, bounty and legal status unchanged | unit | same, beside `tests/sim/combat/kill-credit.test.ts` | Wave 0 |
| DEATH-03 | a lander descends from 40 m to `"landed"`, on the pole, the far side and the equator; a lander in `AVOID_COLLISION` dies; a lander at the sun dies | unit | same | Wave 0 |
| DEATH-03 | a wreck and a pod in tow pass | unit | same | Wave 0 |
| DEATH-03 | every catalogue hull clears the 250 m launch | content | extend the repopulation places test | extend |
| DEATH-03 | total on malformed input; order-independent result | property | `tests/sim/combat/stellar.property.test.ts` | Wave 0 |
| DEATH-03 | the hash is equal at 30, 60 and 144 Hz with a contact death | cadence | extend the existing cadence test | extend |
| DEATH-03 | both lines, and no default branch | unit | `tests/ui/game-over.test.ts`, `tests/app/session/death-flow.test.ts` | extend |
| DEATH-03 | one death producer | guard | `tests/guards/player-death-producer.test.ts` | unchanged |
| QUAL-14 | a burnt-out wreck emits one `wreckExploded` and no `shipDestroyed`; a pod emits neither | unit | `tests/sim/world/kill.test.ts` | extend |
| QUAL-14 | the router adds the wreckage setting without a flash; nothing with traffic off | unit | a router test beside `tests/app/session/event-router-*.test.ts` | Wave 0 |
| WORLD-30 | a dead buoy is skipped, a moved one counts where it is, an untouched one gives the same number as before | unit | `tests/sim/torus.test.ts` | extend |
| WORLD-30 | the dust effect reads the live buoys | unit | `tests/app/session/render-driver.test.ts` | extend |
| QUAL-16 | three acceptance runs | by hand, remote | `npm run test:acceptance`, `:collisions`, `:traffic` | exists |

If option B is chosen, pin the boundary with the measured cases: a Python at 3.902 degrees dies, at 5.853 degrees lands.

### Sampling rate

- Per task commit: the targeted files, `lint`, `typecheck`.
- Per wave merge: the full suite on the remote.
- Phase gate: `verify-full` and the three acceptance runs on the remote, `test:oolite-src`, one look at both death screens in a real browser.

### Wave 0 gaps

- `tests/sim/combat/stellar.test.ts`, `tests/sim/combat/stellar.property.test.ts`, one router test for `wreckExploded`.
- No framework to install.

## Security Domain

| ASVS category | Applies | Control |
|---------------|---------|---------|
| V2 Authentication, V3 Session, V4 Access | no | a static single-player client |
| V5 Input validation | yes | the pass is total: a non-finite position or radius is no contact and never throws; saves are docked-only, so no body state is read from a file |
| V6 Cryptography | no | - |

| Threat | STRIDE | Mitigation |
|--------|--------|------------|
| A crafted state with a NaN position makes a ship immortal or throws in the loop | Denial of service | finite checks, a property test |
| A name printed on the game-over screen as markup | Tampering | the two texts are constants, and the overlay writes `textContent` (`src/ui/game-over.ts:222`) |
| A kill credited through a stellar death | Tampering with the tally | the "nobody credited" test |

## Sources

**Primary (HIGH):** the Oolite checkout at 7437f22a5 (files and lines above); this repository at `65150162` (the commits since then, up to `51494b0f`, change only Phase 28's star and sun drawing, tests and documents); the runs in `/home/opencode/oolite-probes/phase-29-landing/`: `runs/run1`, `runs/run2`, `wegolite-traffic`, `wegolite-geometry`, `wegolite-soak`, `wegolite-follower`.

**Secondary:** `tools/oolite-reference/README.md:1631-1653` (the escort measurement of 2026-12-11); `docs/PERFORMANCE.md` (the soak of 2026-12-06).

**Not used:** no web source and no library documentation, because no library question came up.

## Metadata

- Landing rule: HIGH. Predicted from source, then measured with no exception.
- Contact, ledger and explosion seams: HIGH. Read in both sources.
- Share of real traffic: MEDIUM. The geometry is measured; the pirates' real starting places are an assumption.
- Acceptance runs: MEDIUM. None was rerun. The traffic seeds were observed on the code as it is; the other two are predicted.

**Research date:** 2026-12-15. **Valid until:** the Oolite pin or the ledger changes; otherwise 30 days.

## Questions for the owner

**1. Some pirates go home by landing on the planet. Should all of them land safely, or should some explode, as in Oolite?**
In Oolite the planet is meant to spare a landing ship. Because of a flaw, it fails on one small spot, the one facing the point where ships arrive in the system. That is where many pirates come down: from a random place on that route, about one in four small ships and one in two large ones would hit it and explode. The player would only notice when close to the planet: now and then a ship that is landing blows up for no visible reason. (Either way, a ship that is *not* landing and touches the planet is destroyed, so a careless pirate may still crash.)
- A: every landing ship lands.
- B: exactly as Oolite, explosions included.
- *Recommendation: A.* It is what Oolite's authors intended, and you already chose that ships should land properly (6 December). We would record the difference.

**2. What should the game-over screen say after hitting the planet or the sun?**
Oolite shows no reason at all; our screen already does.
- A: "Crashed into the planet" and "Flew into the sun".
- B: "Collided with the planet" and "Collided with the sun", in the style of our other lines.
- *Recommendation: A.* It is clearer to a new player and leaves room for a different line when the ship overheats (next phase).

**3. When a burning wreck finally explodes, should every wreck show a cloud?**
Oolite has five wreck shapes. Three show a slow cloud. Two show only flying splinters, which our game does not draw.
- A: all five show the cloud.
- B: draw the splinters as well, which is extra work.
- C: two of five vanish without any effect.
- *Recommendation: A.* The player sees every wreck explode, and the difference is hard to notice.

**4. May we take in one small extra fix on the same screen?**
In one test setup the game-over line does not name two of the three station types. Players do not see this today.
- *Recommendation: yes.* We are changing that line anyway, and it is one small task. Saying no costs nothing now.

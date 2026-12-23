# Pitfalls Research

**Domain:** Wegolite milestone v2.6 Missiles and ECM: player and NPC missiles (ordinary and hardened), E.C.M., player fuel injectors, three targeting items, exhaust plumes and the folded-in todos, added to a deterministic fixed-step simulation (120 ticks/s) with one damage ledger, one kill path, frozen acceptance runs and docked-only saves.
**Researched:** 2026-12-23
**Confidence:** HIGH for what the sources say (Oolite pin `7437f22`, Wegolite at `609dc18a`). MEDIUM for consequences derived from them. Nothing was built, run or measured for this file.

**Evidence marks.** [R] read in the source. [I] inferred from code that was read. [M] must be measured in headless Oolite (`tools/oolite-reference/`) or in a Wegolite run before a plan relies on it. Unprefixed `ShipEntity.m`, `PlayerEntity.m`, `StationEntity.m`, `OOECMBlastEntity.m` are Oolite files under `src/Core/Entities/`; `oolite-*.js` are under `Resources/`. Paths starting with `src/sim`, `src/app`, `src/render`, `tests/` are Wegolite's.

**Phase names are roles**, because the v2.6 roadmap does not exist yet (v2.5 ended at Phase 33):

| Role | Content |
|---|---|
| **P-A** Fields | Entity and combat fields, snapshot, hash, sanitizer, save format, content compile, random purposes. No behaviour. |
| **P-B** Player gear | Injectors, player ECM, the three targeting items, damage and shop rules, `identLost`, LT bar |
| **P-C** Missile | Missile entity and AI, blast, player launch and HUD |
| **P-D** NPC use | NPC loads, launch, ECM, station handlers, behind one switch that the phase's last plan turns on |
| **P-E** Plumes | Exhaust plumes and other render work |
| **P-F** Acceptance | Frozen runs, soaks, comparison with headless Oolite |

## Critical Pitfalls

The first five are ranked. The others are in no strict order.

### Pitfall 1: The acceptance runs pass without ever seeing a missile, or go red for a reason nobody planned

**What goes wrong:**
Two opposite failures.
- *Vacuous green.* `aiWorldTwin` (`tests/helpers/ai-world.ts:284-390`) is SHA-pinned and calls `buildStepOptions` with a fixed list of inputs. If missile facts arrive through a **new** `StepOptionsInput` field, the twin never passes it. The game has missiles; the traffic run, the soaks and the companion run do not, and they stay green. [I]
- *Unplanned red.* Once NPCs launch, every pinned traffic hash and reading moves, and rules written for a world without missiles can fire:

| Run | What reacts to missiles |
|---|---|
| Traffic run (`tests/acceptance/thresholds-traffic.ts`, `traffic-run.ts`) | R1 forbids `aiFaulted`, including `noBehaviour` and `idleFallback`: a missile tree that ends in `explode()` performs no behaviour (`ShipEntity.m:3787-3789`). R2 forbids repairs and dropped AIs: the sanitizer must know every missile value. R7 counts **every** live entity against 152. R4 and R5 sample only `entity.kind === "ship"`, so the choice of kind decides whether a missile is judged at all. |
| Soak (`tests/measure/soak.measure.ts:188-270, 1513-1575`) | `killer` resolves only for a ship or the player. A blast whose source is the missile gives `NO_ENTITY`; the kill lands in class 3, or in **class 5, which must be 0**. |
| Repopulation soak | Same classes, and it has no class 6 (todo `2026-12-16-repop-soak-contact-class`). Missiles also use up its entity room. |
| Companion ejection run | **Exits 1 today**: its docked floor rests on one capsule (todo `2026-12-22-companion-run-docked-floor`). A blast destroys a capsule, so missiles move it again. |
| 20-seed flyer run and its collisions-on variant | Scripted pilots without missiles. They should **not** move; if they do, a random stream or the step order leaked. |

**Why it happens:**
The harness is frozen on purpose (`tests/guards/frozen-harness.test.ts`), so its author could not foresee a new input, and nobody reads a green run as evidence of absence.

**How to avoid:**
1. Bring missile facts in through inputs the twin already passes: `AiStepContent` (`src/app/session/step-options.ts:61-96`; Phase 32 added `crew` there), `content.flight`, `content.populationRecords`, `content.masses`, `fullHullTable()`. The builders `aiStepContent` and `committedAiTrafficContent` are not among the pinned functions.
2. Add a **non-vacuity floor** beside the frozen runs: missiles launched, ECM fired and missiles destroyed by ECM each reach a stated minimum over several independent samples.
3. Redesign the companion floor in a commit of its own, on epochs outside 1 to 12, **before** NPC missiles go live. Pin its rules file then; the todo notes that it is unpinned.
4. Declare a missile death class and its evidence rule before the first run with missiles. Do not widen class 5 after seeing it.
5. Any edit to a pinned file needs the trailer `Detector-change-approved-by-owner: <date> <reason>`. Collect all of them into one request to the owner in P-A. Never change a rule on the result that failed.
6. Run the 20-seed run after P-A and P-C as the unmoved control.

**Warning signs:** the traffic hash is unchanged after the switch-on; `missileLaunched` count 0 in a run; a new field on `StepOptionsInput`; class 5 above 0; a proposal to "just re-pin" a harness file.

**Phase to address:** P-A (route, classes, trailer request), before the P-D switch-on (companion floor), P-F (runs).

---

### Pitfall 2: A blast has two identities and the ledger has one

**What goes wrong:**
In Oolite a hit carries `from:` the missile and `becauseOf:` its owner (`ShipEntity.m:7636-7640`). The player's shield facing comes from the missile's position, and the offence and the credit from the owner (`PlayerEntity.m:5599-5700`). Wegolite's `HitRecord` has one `source`:
- source = missile: `creditedKiller` (`src/sim/combat/ledger.ts:583-589`) and `creditOf` (`src/sim/world/kill.ts:128-137`) accept only the player or an entity of kind `"ship"`. No credit, no bounty, no offence.
- source = owner: the wrong shield can take the damage, and the death screen names the owner's hull instead of a missile (`src/sim/combat/death.ts:59-81`). [I]

**Why it happens:**
Until now the source of a hit was also the responsible party. Several consumers are tied to `kind === "laser"`: NPC hit heat (`ledger.ts:548`), `byOwner` (`:568`), reactions and offence, and with them NPC abandonment (`postCombatReactions`, `src/sim/combat/step.ts:1083`). A new `"blast"` kind silently gets none of them.

**How to avoid:**
Add a `"blast"` damage kind with two fields: the source body and the responsible party. Copy the owner's id at launch, because the missile outlives its shooter. Then write a consumer table with one test per row:

| Consumer | Uses |
|---|---|
| Player shield facing | missile position |
| Player death cause and killer line | missile, with the owner named |
| Kill credit, bounty, rating | owner |
| Offence and station anger | owner |
| AI aggressor and reactions | owner |
| NPC hit heat | applies (`ShipEntity.m:11418-11574` heats for any energy damage) |
| NPC abandonment roll | applies (same function) |
| `byOwner` | owner equals the victim's owner |
| Player in the pod, or dead | skipped (`PlayerEntity.m:5607`) |

Cover these separately: owner already dead, owner gone by jump or docking, owner is a police ship, owner is the victim.

**Warning signs:** `source: ownerId` written into a blast record; a kill by missile with `killer` 0; a ship hit by a missile that never turns hostile; no capsule ever launched after a missile hit.

**Phase to address:** P-A (record shape), P-C (every consumer).

---

### Pitfall 3: Kind `"missile"` falls through gates written for ships

**What goes wrong:**
`ENTITY_KINDS` already lists `"missile"` (`src/sim/world/ids.ts:155`), so spawning one type-checks. But `src/sim` compares `kind` with `"ship"`, `"cargo"`, `"wreckage"` or `"missile"` on about 74 lines, and 27 files test for ship or cargo (text count, comments included). A missile then does not drift, is not hit by lasers, cannot be locked, does not collide, and leaves no trace when it dies, each without an error.

| Gate | Effect on kind `"missile"` |
|---|---|
| `src/sim/world/drift.ts:230` | launch velocity never applied |
| `src/sim/combat/step.ts:878` | cannot be shot down |
| `src/sim/combat/ident.ts:110` | T and ident cannot lock it |
| `src/sim/combat/collide.ts:521, 720-724` | no contact |
| `src/sim/combat/ledger.ts:390, 544` | no planet or sun death (a comment at `:388-389` names missiles), no damage at all |
| `src/sim/combat/step.ts:600, 657`, `src/sim/combat/heat.ts:594` | no recharge (harmless, its rate is 0), no heat |
| `src/sim/world/contacts.ts:71, 150` | no proximity or contact events |
| `src/sim/world/kill.ts:204` | no `shipDestroyed`, no explosion |
| `src/sim/world/retire.ts:53` | cannot be retired |
| `src/sim/world/control-impl.ts:300, 471, 518, 550` | some AI calls do nothing |

Making it kind `"ship"` fails the other way: escorts, docking, repopulation counts, loot, abandonment, the traffic run's samples and the ship census would include missiles.

**Why it happens:** the code already mixes two tests: `alert.ts:193` and `view-impl.ts:802` ask for kind **or** scan class, `avoid.ts:76` and `enter.ts:228` only for the scan class.

**How to avoid:**
Use kind `"missile"` with `CLASS_MISSILE`. In P-A, list every gate with a verdict (include, exclude, not applicable) and the Oolite line behind it. Replace the gates that matter with named predicates such as `takesDamage(entity)`, over an exhaustive `switch` on the kind, so the next kind fails the typecheck. Add a guard that forbids new raw comparisons outside those predicates.

**Warning signs:** a missile that hangs where it was spawned; a laser that passes through one; tests that build the missile by hand and never step a full world.

**Phase to address:** P-A (audit and predicates), P-C (one full-world test per included gate).

---

### Pitfall 4: Missiles are lethal to nearly everything, and the area blast reaches bystanders, capsules and the station

**What goes wrong:**
The authored warhead is damage 180, range 32.5 m, shaping 0.1 (`Resources/Config/shipdata.plist:2680-2735`). `dealEnergyDamage` (`ShipEntity.m:7599-7657`) adds up to 100 for closing speed and hits every ship within `32.5 * sqrt(180)` = 436 m **of its hull** (`Universe.m:5759-5768`, collision radius added).

| Victim | Consequence [I from the formula] |
|---|---|
| NPC | One direct hit deals 180 to 280. The largest NPC `maxEnergy` in the catalogue is 250 (`src/sim/world/limits.ts:68-73`), so one missile kills most of them. |
| New player | 128 shield plus 256 energy (`src/sim/combat/constants.ts:145, 159`) and no ECM at the start (`src/sim/player/profile.ts:90`). Two good hits on one side can kill. |
| Capsule, energy 25 | dies within about 87 m |
| Other missile, energy 5 | dies within about 195 m |
| Pod or plate, energy 1 | dies anywhere within 436 m |
| Main station | Any blast that reaches its hull (about 1,215 m from its centre) and was not caused by a group member marks the **owner** an offender: 64, or 96 if already at 64 or more, and launches police (`StationEntity.m:1116-1143`) |
| Clean bystander | the owner commits an offence through the ordinary hit broadcast (`ShipEntity.m:12279-12304`) |

Launches are also bunched. `considerFiringMissile` (`ShipEntity.m:10521-10532`) uses `16 * (energy/maxEnergy)^4`: never at full energy, with one missile only below 50 % energy, almost at once near death. Fights will end in a volley.

**Why it happens:** the numbers are Oolite's. The danger is a port that is lethal for a wrong reason (missing ECM, missing evasion, wrong load times) and is then "balanced" by hand.

**How to avoid:**
- Port the **authored** 180 / 32.5 / 0.1, not the script fallback 170 / 32.5 / 0.25 (`oolite-priorityai.js:5751-5768`).
- Land the counters before the threat: NPC ECM, flee-the-missile, station ECM and player ECM must work before the launch switch is turned on.
- Keep NPC launches behind one switch until the last plan of P-D, as v2.4 did for pirate fire.
- Measure before and after the switch-on: deaths per class and role, traders reaching the station, police losses, capsules lost, station-mouth deaths, and how long a parked and a fighting new player live. Compare the first set with headless Oolite. [M]
- Fix the pass bands before the comparison runs. A gap that no port error explains is an owner decision, not a tuning knob.

**Warning signs:** traders vanish near the witchpoint; the police launch count climbs; more station-mouth deaths (E-343 allowance, todo `2026-12-05-station-queue-congestion-deaths`); a constant that no plist line explains.

**Phase to address:** P-C (blast), P-D (counters, switch, before-and-after table), P-F (comparison).

---

### Pitfall 5: Frame-step rules and script timers lose their meaning, or their state is missing from the hash

**What goes wrong:**
The simulation must give the same world at 30, 60 and 144 Hz display rate and in the Node replay. Several missile rules read `delta_t`, live in JavaScript closures or depend on entity order:

| Oolite rule | Trap | Port |
|---|---|---|
| Launch roll `rhs = int(3.2 / delta_t)` (`ShipEntity.m:10521-10532`) | Rate per second is right only at **one call per physics tick with that tick's dt**. At think cadence it is far too low. | One roll per tick inside the behaviours that call it, `rhs` 384 |
| Load time: `missile_launch_time = now + load`; 2 s for accuracy of 0 or more, else 0 (`:331-332, 1126-1143`) | A hurt pilot with accuracy below 0 can launch every frame, so the volley depends on the frame rate | Absolute launch tick. Measure the volley in Oolite, then choose and record the interval. [M] |
| `noticeECM` delays the next launch only when `missile_list[0]` is an ordinary missile (`:10714-10721`) | Needs the ordered typed load | Typed list, not a count |
| ECM blast: 4 pulses, 0.5 s apart, growing to 25.6 km, at most one per update (`OOECMBlastEntity.m`) | A wall-clock timer, or a pulse centre that follows the ship | A world record with launch position and next pulse tick |
| NPC ECM delay `(12 - accuracy) / 4` s in a JS `Timer` (`oolite-priorityai.js:416-433`) | A closure is not in the snapshot | Stored due tick |
| `pitching_over` in `missileTrackPrimaryTarget` (`ShipEntity.m:9356-9450`) | Persistent state that looks like a local; damping is `0.5 * dt` | Hashed field |
| `_ecmProofMissileResponse`: two draws, the second only if the first passes (`oolite-missileAI.js`) | Draw count differs per path | Stateless fork by missile id and pulse number |
| Pulses and blasts reach ships in distance order from the player (`sortedEntities`) | Not reproducible in id order | Id order; record the divergence |

**Why it happens:** a literal port keeps the code shape, and the hidden inputs (frame rate, closure, order) are not visible in the lines being copied.

**How to avoid:**
- Design **all** fields once in P-A: typed load, launch tick, ECM due tick, ECM blasts, missile owner, target, `pitching_over`, odometer or range, player pylons and locks, target memory, player injector state. Bump `WORLD_SNAPSHOT_VERSION` (6, `src/sim/world/snapshot.ts:178`) once.
- For each field, close the same six places in one commit: type, spawn default, hash segment (omitted when pristine, so existing goldens hold), snapshot, sanitizer, limits.
- Take new append-only codes in `src/sim/rng.ts` (next free is 21) for launch, ECM reaction and fitting. **Never** draw the launch roll from the ship's `combat` stream: that shifts its laser rolls and moves every world with a fight.
- Test equal hashes at 30, 60 and 144 Hz and Node against browser, with a missile in flight, a pulse running and a launch pending at the sampled ticks. Add snapshot-and-restore at the same ticks.

**Warning signs:** a golden moves in P-A, which has no behaviour; a hash differs only when a snapshot is taken mid-flight; `setTimeout`, a closure or a `Map` in missile state; the 20-seed run moves.

**Phase to address:** P-A (fields, purposes), P-C and P-D (twin tests).

---

### Pitfall 6: One tick resolves a salvo differently from Oolite

**What goes wrong:** Oolite applies blast damage inside the entity loop, so the first missile of a salvo destroys its neighbours (energy 5, within about 195 m) before they detonate. Wegolite collects hits and applies one `applyLedger` per tick (`src/sim/combat/step.ts:1509-1688`), so all of them would detonate together and multiply the damage. [I]

**How to avoid:** resolve detonations one by one in ascending id. A missile killed earlier in the pass does not detonate. Name the place of the blast in the documented order (laser, collisions, stellar, scrapes, heat, ledger). Record that id order replaces Oolite's order.

**Warning signs:** two missiles from one ship deal exactly twice the damage; a missile appears both in the kill list and as a blast source in one tick.

**Phase to address:** P-C.

---

### Pitfall 7: Missiles that touch before they trigger, or hit their own launcher

**What goes wrong:**
- The fuse is 25 m between **hulls**: `rangeToSecondaryTarget` subtracts both radii (`ShipEntity.m:9723-9733`). At 120 Hz the gap closes 9.2 m per tick at 1,100 m/s, but about 26.7 m against a target on injectors (3,200 m/s). Then contact can come first, and `collideWithShip` (`:11020-11156`) deals only mass-based scrape damage, which kills the missile without a blast. [I] At 60 frames a second Oolite's step is twice as large, so its dud rate depends on the frame rate. [M]
- Oolite gives a missile no collisions for its first 0.25 s (`:1870`). Wegolite's `canCollide` has no such clause (`src/sim/world/entity.ts:400-413`), so a missile launched from inside its owner's hull collides at once.
- The range test runs **before** that frame's tracking (`:3817-3828`). Reversing them shifts the detonation by a tick.

**How to avoid:** port the fuse to `canCollide` as 30 ticks from spawn; it also controls laser hits, locks and proximity, as in Oolite. Keep the order test, then track. Test head-on, stern chase, target on injectors and a target inside 25 m at launch. Count duds as a reading.

**Warning signs:** a missile dies in the tick after launch; ships shake but take little damage; hit rate falls when the target runs.

**Phase to address:** P-C.

---

### Pitfall 8: ECM semantics simplified

**What goes wrong:** the tempting model is "pressing E destroys all enemy missiles". In Oolite:
- a pulse hits **every** missile in range, the launcher's own included;
- the centre is the launch position and never moves, and the burst stops if the launcher dies;
- the player pays 20 energy a second for 2.5 s, 50 in total, with no check at the start. Energy can dip below 0, but the drain never kills (`PlayerEntity.m:2540-2552, 5386-5400`);
- holding the key fires again when the burst ends (`PlayerEntityControls.m:1424-1433`), and it needs weapons online;
- a hardened missile is affected in 10 % of pulses; half of those detonate, so ECM close to the hull can still hurt.

**How to avoid:** port each line with its own test. Route the drain outside the damage ledger so that it cannot reach the death path or raise an offence. Check the energy bound in `sanitizeCombat` before a value below 0 is repaired.

**Warning signs:** a death with cause ECM; a player missile that survives the player's own ECM; `repairs` above 0 after ECM at low energy.

**Phase to address:** P-B (player), P-C (missile response), P-D (NPC and station).

---

### Pitfall 9: A missile load stored as a count

**What goes wrong:** Oolite picks from a typed list (`ShipEntity.m:10563-10691`) and mixes ordinary and hardened missiles per ship (`selectMissile`, `:3433-3492`; populator `_setMissiles`, `oolite-populator.js:2301-2319`). Wegolite has only counts, for NPC hulls and for the player (`src/persistence/save.ts:264, 309, 689`). With a count, the hardened missile, `noticeECM`, the pylon display and the refund are all wrong.

Two linked traps:
- `ROLE_PATTERN` allows lower-case letters only (`src/sim/world/limits.ts:230`), so the roles `EQ_MISSILE` and `EQ_HARDENED_MISSILE` are refused or repaired.
- The populator already takes the draws that guard `_setMissiles` (`traders.ts:128`, `pirates.ts:241, 582`, `police.ts:121, 169, 196` in `src/sim/world/population/`) but not the per-missile draws inside. Adding them to the same stream shifts every later ship of the system.

**How to avoid:** ordered typed arrays from P-A on, bounded by `MAX_MISSILES` and a hull limit. Keep the missile type in a field of its own, not in the role. Decide in P-A whether the populator oracle is re-recorded with the cut lifted (`src/sim/world/population/table.ts:214-220`, 66 fixtures) or the inner draws use a separate stateless purpose; the oracle decides which one is faithful.

**Warning signs:** population goldens move in ships other than those with missiles; a hardened missile that becomes ordinary after a snapshot.

**Phase to address:** P-A, P-D.

---

### Pitfall 10: Tripwires bypassed by naming, or retired one at a time

**What goes wrong:** `tests/guards/npc-missiles-tripwire.test.ts` is a token scan. A field called `ordnance` passes it, and so do the bugs it guards. The most expensive one: `D29_MISSILE_TERM = 0` (`src/sim/world/view-impl.ts:247`) says that no NPC is "low on supplies". Once NPCs hold a load, Oolite adds 1 for a hull with capacity and an empty load (`OOJSShip.m:3779-3782`). If the term is ported while loads are still zero, every hull with a missile capacity counts as out of supplies and the interceptors turn for home (`src/sim/world/view.ts:334-343`).

| Guard | What it demands from v2.6 |
|---|---|
| `npc-missiles-tripwire` (a)-(e) | Reads, entity members and AI actions named after missiles or ECM appear only with the real port; `equipment()` stops answering `false` (`view-impl.ts:1158-1160`) |
| same, (f) | Load field, the ported supplies term and FIDELITY E-341 in **one** change; E-194 is rewritten |
| `priority-ai-unspawned` | Each new `createPriorityAi` caller listed with its switch |
| `ai-reachability` | Oracle statuses `cut` become `port`; missile AI files recorded |
| `departure-path` | A detonating or self-destructing missile dies on a listed path |
| `kill-credit-consumers`, `ship-hit-consumers`, `player-death-producer` | New readers listed; still exactly one `killPlayer` call |
| `odometer-readers` | The missile's out-of-fuel test reads the odometer (`src/sim/ai/priority/odometer.ts:13-14`) |
| `entity-id-scope` | No entity id outside `src/sim`: the HUD gets pylon and lock facts, not ids |
| `dead-mode-gates`, `on-event-handlers`, `leader-role` | Re-pin mode comparisons; at most two `onEvent`; a missile is never a group leader |
| `capsule-explosion-tripwire`, `emissive-writers` | Missiles author `explosion_type` too; plumes add an emissive writer |
| `damageable-equipment` | The array equals the compiled `damageProbability` above 0 |
| **`damaged-equipment-in-use`** | **Does not fire** for ECM, injectors or the targeting items. Extend it by hand (Pitfall 11). |
| `frozen-harness` | The owner's trailer |

**How to avoid:** keep the words `missile` and `ECM` in the names. Give each guard condition an owning plan, and retire it in the commit that satisfies it, with the FIDELITY row.

**Warning signs:** a guard edited in a commit without the behaviour; a synonym for "missile" in a type name; interceptors fly home soon after they spawn.

**Phase to address:** P-A (list), P-C and P-D (retire).

---

### Pitfall 11: Shop, damage and save rules that miss the new items

**What goes wrong:**
- *Sold without effect.* The project rule is that an item reaches F3 only in the phase that gives it an effect (documented in `src/sim/player/outfitting.ts`).
- *Works while damaged.* ECM, injectors and the three targeting items need the "fitted and not damaged" test that `providesCargoScoop` shows. A key in both lists counts as damaged. No guard checks these items.
- *Free money or lost money.* `EQ_MISSILE_REMOVAL` refunds `profile.missiles * ctx.missilePrice` (`outfitting.ts:672-681`). A hardened missile costs 3,500 decicredits against 300, so a mixed rack is refunded wrongly.
- *Save format.* Pylon types need save format 8. There is no migration, so every format-7 save becomes unreadable (`src/persistence/save.ts:435, 488`). That is accepted before release, but must happen **once**. A forged save can hold five pylons, unknown types, duplicate or damaged-but-not-fitted keys.

**How to avoid:** one table of item, visible key, single instance, damageable, damaged behaviour, phase. Compute the refund from the typed rack. Bump the save once, in P-A. Add refusal tests for each forged shape and re-measure `MAX_SAVE_CHARS`. Locks, target memory and missiles in flight are **not** saved, because saves are docked only.

**Warning signs:** two save bumps in the roadmap; a buy-and-remove loop that changes the balance by more than the fee; ECM that works after "ECM damaged".

**Phase to address:** P-A (save), P-B (items).

---

### Pitfall 12: Locks, memory and missiles that outlive their world

**What goes wrong:** entity ids are unique only within one world. Four pylon locks and 16 remembered targets are new holders of ids. After a jump or a docking, an old id can point at another ship. Missiles in flight, ECM bursts and pending launches have the same problem.

| Situation | Required behaviour |
|---|---|
| Jump, docking, new game, load | Clear locks, memory, bursts and pending launches; missiles go with the old world |
| Player dies | The world freezes with missiles in place (`src/sim/combat/step.ts:1527`); no detonation after death, no second death |
| Player ejects | The pod cannot be hit, but the player's missile flies on and can hit a clean ship. Oolite handles legal status in this state (`PlayerEntity.m:2681-2683`, quoted at `src/sim/sim.ts:266`). |
| Rescue docking | Pylons and equipment belong to the new ship; no lock survives |
| Target docks, jumps, dies, is scooped or taken in tow | The missile loses its target and self-destructs, or takes the next branch of its script |
| Hulk or capsule as target | A hulk is `CLASS_CARGO`; a capsule in tow cannot collide (`canCollide`). Test a missile against both. |
| Tow ship destroyed by a blast that also reaches the capsule | One ledger pass, two victims; the release path runs on a dead capsule (todo `2026-12-21-cargo-pod-owner-during-and-after-a-tow`) |
| Planet or sun contact | The missile is destroyed without a blast (`ShipEntity.m:11003-11010`); credits nobody |
| Pause, or loss of the tab | No tick runs, so no missile time passes. Held keys (injectors, ECM) must be released. |

**How to avoid:** one `clearTargeting(state)` called at every world boundary, and a property test that no id held by the player state is absent from the world after a boundary. Extend the invariant to the missile's owner and target.

**Warning signs:** "Target acquired" in a new system without input; a missile that turns toward an unrelated ship; an owner id that resolves to a different hull.

**Phase to address:** P-B (memory), P-C (missiles), P-D (tows, capsules).

---

### Pitfall 13: Player injectors break the fuel bound and share a burn path that is not theirs

**What goes wrong:** Oolite's player burns 0.25 fuel units a second at 7 times the speed while the key is held (`PlayerEntity.m:2761-2781`, `ShipEntity.h:47`), and `fuel_accumulator` may stay **below 0** when the tank empties. `MAX_FUEL_ACCUMULATOR` documents a lower bound of 0 that this port must revisit (`src/sim/world/limits.ts:286-298`). Otherwise `sanitizeCombat` repairs the value and the run reports a repair. Injectors also meet the torus drive, the hyperspace countdown, docking, mass lock and sun skimming, which fills the same tank.

**How to avoid:** set the new bound in P-A with the other limits. Test injector with torus, with countdown, at 0.1 fuel, while skimming, and with the item damaged during a burn. Reuse the NPC constants, not the NPC code path, unless the rules are shown to be equal.

**Warning signs:** `repairs` above 0 at an empty tank; speed that stays high after the key is released; enough fuel to jump although the burn took it.

**Phase to address:** P-A (bound), P-B.

---

### Pitfall 14: Upstream quirks copied blindly or "fixed" silently

| Upstream behaviour | Evidence | Recommendation |
|---|---|---|
| `fireMissile` leaves `launchingMissile` set when nothing is locked, and `selectNextMissile` then passes the target on | `PlayerEntity.m:5046-5092, 5230-5287` [R], effect [I] | Do not port; measure first, record a FIDELITY row |
| A missile shot down counts as a kill with bounty 0, so the rating rises | `PlayerEntity.m:6042-6100`, `ShipEntity.m:1527-1530` | Keep; owner question |
| A missile lost to ECM or self-destruct credits nobody | same | Keep |
| The player's own blast records an offence against the player | `PlayerEntity.m:5599-5700` [I] | Measure, then decide |
| The spread flag for salvos is commented out in the missile script | `Resources/AIs/oolite-missileAI.js` | Do not invent a spread |
| `CLASS_MISSILE` in range mass-locks the player | `PlayerEntity.m:3051-3066` | Keep; test with the player's own missile |
| "Target lost." is not printed for destroyed or vanished targets | todo `2026-12-07-target-lost-on-destroyed-or-vanished-lock` | Measure the listed cases, then port the silent drop. Missile locks have a check of their own (`PlayerEntity.m:3719-3730`). |

**How to avoid:** one FIDELITY row per line, written in the plan that touches it. A divergence needs a reason, model agreement and the row.

**Phase to address:** P-B, P-C.

---

### Pitfall 15: The milestone grows past its measured size

**What goes wrong:** v2.4 inserted four phases and had phases of 24 to 38 plans because AI and rendering were sized by requirement count. v2.6 combines both. The suite has about 20,000 unit tests, and long simulation tests already time out under load: `ai-cadence.test.ts` allows 120 s and took 124 s in one full run (todo `2026-12-22-v2.5-test-gaps`).

**How to avoid (lessons from `.planning/RETROSPECTIVE.md`, v2.4 and v2.5):**
- Size P-C and P-D from a measured slice: one NPC, one missile, one ECM answer, end to end.
- Record the Oolite oracles before porting; record all launch, tracking and ECM probes in one batch.
- Open a draft pull request from the first phase, so CI runs on the milestone's code throughout.
- Freeze a commit only after its CI has ended.
- Give long tests a time budget from the slowest full run. Raise `TIMEOUT_MS` of `ai-cadence.test.ts` first, as the todo asks.
- In browser specs, wait for simulation events, not for a number of frames.
- Run zone reviews before the audit.
- Batch the acceptance runs. Any change under `src/sim/npc/**` or `src/sim/world/**` calls for the 20-seed run and the traffic run (AGENTS.md).

**Phase to address:** all; the roadmap sets the sizes.

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Missile as kind `"ship"` | Every gate works at once | Missiles in census, docking, loot, escorts and acceptance samples | Never |
| Blast as repeated `"laser"` records | Reactions and heat for free | Wrong shield, wrong death cause; the ledger can no longer tell them apart | Never |
| Load as a count, types later | Smaller P-A | Second snapshot and save bump, second oracle recording | Never |
| Player missiles before NPC missiles, sharing one entity | Early playable result | None, if owner and launch code are generic | Recommended order |
| Straight-line test pilot instead of the missile AI in P-C's first plan | Blast can be tested early | Must not ship | Inside P-C only |
| Blast without the cascade mine's chain reaction | Matches the scope | Small, if the blast function takes damage, range and shaping as inputs | Yes; the seam is enough |
| Skipping `EQ_INTEGRATED_TARGETING_SYSTEM` | Matches the scope | It bundles the targeting functions, so test functions and not item keys | Yes |

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| Headless Oolite reference | Assuming a fixed frame rate for launch bursts, duds and ECM pulses | Log the frame step with each sample. Take several sessions. Fix pass bands before the first session. |
| Oolite scripts | Reading the fallback warhead as the real one | Compile the authored `shipdata.plist` values |
| `has_ecm` in `shipdata.plist` | Treating it as a boolean | It is a chance from 0.01 to 0.95 or yes/no; roll it once per ship from a stateless purpose, like `podfit` |
| Settings | New default keys never reach players with stored bindings, or collide with their own | Follow the rule of `migrateLegacyBindings` (`src/settings/schema.ts:318-362`): a taken key leaves the new action unbound and visible. No version bump. |
| Vendored art | Adding the missile models or `oolite-exhaust-blur.png` without provenance | `NOTICE`, `ASSETS.md`, `CHECKSUMS.sha256`, CC BY-NC-SA 3.0 |
| Reserved events | Inventing new kinds | `missileLaunched`, `missileDetonated`, `ecmFired` already exist without a producer (`src/sim/events.ts:279-284, 453-481`) |

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Missiles use the repopulator's room | Fewer arrivals in busy systems | Decide in P-A whether missiles count toward `REPOPULATION_ENTITY_LIMIT` (152, `src/sim/world/limits.ts:433`); print the skipped arrivals | The census peak is already 134 ships |
| Hard entity cap | A launch or debris release is refused | Refuse a launch **without** using up the missile; test at the cap | 256 live entities (`MAX_ENTITIES`) |
| Debris reserve sized for four kills | Wrecks vanish when a blast kills several ships | Test one blast with several victims against `POPULATION_DEBRIS_RESERVE` | More than 4 kills close together |
| Pairwise blast and ECM scans | p99 step time rises in fights | One pass per blast or pulse over live entities; no per-tick scan while none is active | p99 `stepSim` above 8.3 ms |
| One mesh per plume | Draw calls climb with traffic | One batched or instanced draw for all plumes, one for missiles | Budget 80 calls (`tests/e2e/helpers/budgets.ts`); 42 measured in a full anarchy after a kill |
| Plume history in the simulation | World hash and snapshot grow | Keep the trail and the flicker in the render layer, with render-only randomness | Immediately, in the twin tests |
| New textures and models in the first load | First-load budget fails | Atlas or lazy load; re-measure | Ceiling 9 MiB, last recorded 8.93 million bytes |

## Security Mistakes

The game is a static client without a server. The relevant risk is a forged save, setting or snapshot.

| Mistake | Risk | Prevention |
|---------|------|------------|
| Accepting any string as a pylon type | Prototype keys, broken shop maths | Closed list of types; at most four pylons |
| Repairing an impossible rack silently | Free hardened missiles | Refuse the save, as for other item keys |
| Trusting a restored missile's owner, target or ticks | Endless missiles, wrong credit | Sanitize ids and bound ticks; an unknown owner becomes nobody |
| Unbounded ECM bursts or target memory in a snapshot | Slow steps | Fixed caps in `limits.ts`; memory at most 16 |
| Test hooks for launches reachable in production | Cheating, untested paths | Behind `?test=1`; add them to the production-bundle smoke |

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| The HUD draws a **fixed** "three loaded" rack (`src/render/hud/draw.ts:1296-1298`) and never reads the profile | The display is wrong after the first launch | Replace it in the plan that adds the launch, with type, selection and lock state |
| Safety, arm, lock and launch are four steps | New players press M and nothing happens | Keep Oolite's sequence; give a clear message for each refused step |
| No warning before the first missile hits | Death without a visible cause | `INCOMING_MISSILE` message, red alert, scanner blip; the death screen names a missile and its owner |
| A missile near the station makes the player an offender | Looks like a bug | Keep the rule and show a message that says why |
| Key clashes | E, I, M, T are free in the default flight bindings; **Y** is confirm in station and save screens, **R** and **D** already have Shift variants (`src/input/actions.ts:196-290`) | Y is safe only if contexts stay apart. `T` and `Shift+T` need the shift-required rule. Test chords while pitch or roll is held. |
| Injector key held through pause, view or focus change | Fuel runs out | Release on every context change (`releaseAll`, `src/input/keyboard.ts:253`) |
| Plumes hide the target or the player's rear view | Harder aiming | Check whether Oolite draws the player's own plumes in the aft view; owner screenshot in the todo |

## "Looks Done But Isn't" Checklist

- [ ] **Missile entity:** survives snapshot and restore in mid-flight with the same hash; `pitching_over`, owner, target and launch tick included.
- [ ] **Blast:** hits capsules, pods, other missiles, hulks, the station and the launcher; the credit goes to the owner after the owner has died.
- [ ] **Detonation:** self-destruct, ECM kill and planet contact make **no** blast and give no credit.
- [ ] **ECM:** destroys the player's own missiles; does not kill the player at 0 energy; stops when the launcher dies.
- [ ] **Hardened missile:** type survives save, snapshot, refund, HUD and NPC load.
- [ ] **Supplies term:** `D29_MISSILE_TERM` is gone, E-341 and E-194 are rewritten, trader behaviour is measured.
- [ ] **NPC ECM delay:** a stored tick; the ship can die before it fires.
- [ ] **Damaged items:** each of the five new items stops working when damaged and works again after repair.
- [ ] **Player states:** launch, ECM and injectors are refused while docked, docking, dead, in the pod and in hyperspace.
- [ ] **Escape pod:** a missile fired before the eject still has a legal consequence, or a FIDELITY row says why not.
- [ ] **World boundary:** no lock or memory entry survives jump, dock, death or load.
- [ ] **Station:** ECM answer, police launch and offence work with a stray blast and with a real attack.
- [ ] **Traffic run:** missiles were launched in it, by count.
- [ ] **20-seed run:** unchanged hashes.
- [ ] **HUD:** the rack placeholder is removed, not drawn under the new one.
- [ ] **Comms:** a ship that launches and dies in the same tick still sends its line, or the open todo `2026-12-16-comms-from-a-ship-that-dies-this-tick` is cited.

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| A hashed field was forgotten | MEDIUM | Add it omitted-when-pristine, so only worlds with missiles move; re-pin those with a measured cause |
| The launch roll used the `combat` stream | HIGH | Move it to its own purpose, re-pin every fight golden, repeat the acceptance runs |
| The run was vacuous | MEDIUM | Reroute the facts through `AiStepContent`, repeat all runs; void earlier evidence |
| NPC missiles too deadly after the switch-on | LOW while the switch exists | Turn the switch off, compare launch, ECM and evasion rates with Oolite one by one, fix the port |
| A frozen rule fails | MEDIUM | Record the miss and its cause, show the owner, do not edit the rule on that result |
| Second save format in one milestone | LOW before release | Accept the broken saves and note it in the changelog |
| Too many draw calls from plumes | MEDIUM | Merge into one batch; limit the distance only with a FIDELITY row |

## Pitfall-to-Phase Mapping

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| 1 Vacuous or red acceptance | P-A, before the P-D switch-on, P-F | Missile counts above the floor; class 5 is 0; companion run exits 0 |
| 2 Two identities of a blast | P-A, P-C | Consumer table, one test per row, dead owner included |
| 3 Kind gates | P-A, P-C | Exhaustive predicates; guard on raw comparisons |
| 4 Lethality and bystanders | P-C, P-D, P-F | Deaths per class before and after the switch; comparison with Oolite |
| 5 Frame step and hidden state | P-A, P-C, P-D | Equal hashes at 30/60/144 Hz and after a mid-flight restore |
| 6 Salvo order | P-C | Three-missile test: one blast, two missiles destroyed |
| 7 Fuse and contact | P-C | Geometry table; dud count |
| 8 ECM semantics | P-B, P-C, P-D | One test per rule; no ledger record from the drain |
| 9 Typed loads | P-A, P-D | Population oracle; snapshot of a mixed rack |
| 10 Tripwires | P-A, P-C, P-D | Every guard condition mapped to a plan |
| 11 Shop, damage, save | P-A, P-B | Item table; forged-save refusals; refund test |
| 12 World boundaries | P-B, P-C, P-D | Property test: no stale id |
| 13 Injectors | P-A, P-B | 0 repairs at an empty tank |
| 14 Upstream quirks | P-B, P-C | One FIDELITY row each |
| 15 Size and CI | Roadmap, all | Slice measured before P-C and P-D are planned; draft pull request open |

**Order that follows from this:** P-A, then P-B and P-C, then the companion floor, then P-D with the switch last, then P-F. P-E depends on nothing in the simulation and can run in parallel. The v2.5 test gaps belong to the first phase that touches `src/sim/world/`, as their todo says.

## Needs Measurement Before Planning Relies On It

| Question | Where | Why |
|---|---|---|
| Interval between launches of a hurt ship with accuracy below 0 | headless Oolite, frame step logged | Decides the volley (Pitfall 5) |
| Share of missiles that die on contact without a blast | headless Oolite | Decides whether a dud is faithful (Pitfall 7) |
| Hits, ECM kills and self-destructs per launched missile | both games | First sign of a wrong port (Pitfall 4) |
| `launchingMissile` after an unlocked launch | headless Oolite | Confirms the upstream bug (Pitfall 14) |
| Three cases of "Target lost." | headless Oolite, as the todo lists | Closes the todo |
| Live missiles at once and lost arrivals | traffic run with the switch on | Entity room |

## Sources

- Oolite `7437f22`: `ShipEntity.m`, `PlayerEntity.m`, `PlayerEntityControls.m`, `StationEntity.m`, `OOECMBlastEntity.m`, `Universe.m`, `OOJSShip.m`, `oolite-missileAI.js`, `oolite-priorityai.js`, `oolite-populator.js`, `shipdata.plist`, `equipment.plist`, `keyconfig.plist` (read in the local checkout).
- Wegolite `609dc18a`: `src/sim/**`, `src/app/session/**`, `src/persistence/save.ts`, `src/settings/schema.ts`, `src/input/**`, `src/render/hud/draw.ts`, `tests/guards/**`, `tests/acceptance/**`, `tests/measure/**`, `tests/helpers/ai-world.ts`.
- `.planning/RETROSPECTIVE.md` (v2.4, v2.5), `FIDELITY.md` (E-194, E-341, E-343), `docs/PERFORMANCE.md`, `AGENTS.md`.
- Todos: `2026-11-25-missiles-and-ecm`, `2026-12-01-ship-exhaust-plumes`, `2026-12-05-station-queue-congestion-deaths`, `2026-12-07-target-lost-on-destroyed-or-vanished-lock`, `2026-12-16-comms-from-a-ship-that-dies-this-tick`, `2026-12-16-repop-soak-contact-class`, `2026-12-21-cargo-pod-owner-during-and-after-a-tow`, `2026-12-22-companion-run-docked-floor`, `2026-12-22-v2.5-test-gaps`.

---
*Pitfalls research for: Wegolite v2.6 Missiles and ECM*
*Researched: 2026-12-23*

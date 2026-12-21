// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The thresholds of the comparison of NPC abandonment and escape capsules with
 * headless Oolite (ROADMAP Phase 33, criterion 3; QUAL-16, D-07, D-08; plan
 * 33-01): the staging contract, the samples, their rules and the reading of a
 * miss.
 *
 * FROZEN. Its SHA-256 is pinned in `tests/guards/frozen-harness.test.ts`
 * (`PHASE_33_PINS`). File and pin were committed together before any probe of
 * this comparison existed (D-07), so no result could shape its own threshold.
 * No threshold, count, epoch or reading rule changes after the first Oolite
 * session of the phase has printed a line. The file changes only with the
 * owner's trailer `Detector-change-approved-by-owner`; a cell of the staging
 * contract only by the correction route below, and only until the freeze of
 * plan 33-06. It imports nothing from `src/`.
 *
 * Line numbers of Oolite are those of the pinned source, 7437f22.
 *
 * ## The source of each rule
 *
 * - C0, who carries a pod: `ShipEntity.m:340-341`.
 * - C1, when a ship is abandoned: `ShipEntity.m:11569`; the hit is
 *   `dealEnergyDamage` (`OOJSShip.m:2228-2264`, `ShipEntity.m:7599-7646`).
 * - The hand-off of C2 to C6: `abandonShip` (`OOJSShip.m:2395-2402`,
 *   `ShipEntity.m:11576-11638`), which launches one capsule with the crew
 *   (`ShipEntity.m:10808-10853`).
 * - C2, the launch: `ShipEntity.m:10907-10990`.
 * - C4, the destination: `oolite-priorityai.js:4269-4316`.
 * - C6, the hulk: `ShipEntity.m:11576-11638`; the police timer:
 *   `oolite-priorityai.js:5579-5589`.
 *
 * ## Part 1: the staging contract
 *
 * Type A session = C0 to C4 and C6; 3 judged sessions. Type B session = C5; 10
 * judged sessions. All at Lave (`g0-s7`): planet radius 41,160 m, station to
 * planet centre 82,273 m, witchpoint to planet centre 452,760 m. "O" is the
 * probe in Oolite, "W" the Wegolite staging.
 *
 * **Rules for every case**
 *
 * - *Ships.* O adds a hull by its data key in brackets (`[cobra3-trader]`).
 *   The registry gives every hull this role with weight 1, and no other hull
 *   has it (`OOShipRegistry.m:1113-1134`), so the hull is exact. The ship's
 *   primary role is then `[cobra3-trader]`: the auto-AI map has no entry for
 *   it, so the AI comes from the hull's own `ai_type`, and none of the role
 *   rules for bounty or scan class applies (`Universe.m:3632-3658`). W spawns
 *   the kind with the same key. The parent's role, crew and bounty enter no
 *   judged value: every capsule is made from the role `escape-capsule` and
 *   reads its own role and bounty (`ShipEntity.m:2047-2075`). "Null AI" is
 *   `setAI("nullAI.plist")` in the call that adds the ship; in W the ship has
 *   no AI.
 * - *Pod.* No pod is awarded. Outside C0 a case takes only ships that carry
 *   one when it starts: O `equipmentStatus("EQ_ESCAPE_POD")` is
 *   `EQUIPMENT_OK`, W `npcHasEscapePod`. The others are removed and not
 *   counted, and rounds go on until the case has its number; the first n in
 *   log order count. Reason: Oolite refuses `abandonShip()` without a pod
 *   (`OOJSShip.m:2402`), Wegolite's `abandonShip` does not ask.
 * - *Hand-off.* O `ship.abandonShip()`, W `abandonShip` with an
 *   `ImmediateDelivery` built as `src/sim/combat/step.ts` builds it. Each call
 *   must launch exactly one capsule.
 * - *Places.* F lies 40,000 m beyond the station on the line from the planet
 *   through the station. N lies 25,000 m from the station toward the planet. P
 *   lies 160,000 m beyond the station on the same line as F. W0 lies 20,000 m
 *   beyond the witchpoint on the line from the planet through it. J lies
 *   40,000 m from the station along the world's y axis made perpendicular to
 *   the station-planet line: 91,482 m from the planet, out of the station's
 *   scanner range of 25,600 m. All ships are added at F and get their position
 *   and attitude in the same call, because `addShips` scatters both and treats
 *   a ship near the witchpoint as an arrival (`Universe.m:2607-2690`). A group
 *   stands on a square grid centred on its place, in the plane at right angles
 *   to the line from the station to that place, so no capsule bound for either
 *   body flies along a row of hulks. Its rows run along the part of the ships'
 *   top direction that lies in that plane or, where the top is the plane's
 *   normal, along the nose; its columns stand at right angles to the rows. At
 *   J the nose is the plane's normal, so rows are never built from the nose
 *   there.
 * - *Attitude.* One for every ship at every place: its top along the direction
 *   from the station to the planet, its nose along the world's y axis made
 *   perpendicular to that. At F the top so points at the station, the attitude
 *   that Part 3 computes. Both hold in Wegolite's mirrored frame without a
 *   cross product.
 * - *Events in O.* Oolite sends a ship's events only to that ship's own
 *   `script` object and its AI script (`ShipEntity.m:12837-12842`); of them,
 *   only `shipSpawned` reaches a world script, relayed through the player
 *   (`:2341-2343`). Every ship has its own `script` object, created when the
 *   ship is set up (`:712`, `:6928-6937`, `OOJSScript.m:104-109`). So the
 *   probe's world script installs functions on the `script` objects of its
 *   ships and reads nothing from its own event handlers except `shipSpawned`:
 *   on every ship it adds, in the call that adds it,
 *   `shipLaunchedEscapePod(pod)`, `shipDied(whom, why)` and `shipRemoved`; on
 *   every capsule, inside the parent's `shipLaunchedEscapePod` handler,
 *   `shipDockedWithStation`, `shipLandedOnPlanet`, `shipDied` and
 *   `shipRemoved`. That handler runs inside the `abandonShip()` call
 *   (`:10850`, after `launchPodWithCrew:` has made the capsule and its script,
 *   `:2047-2068`), so the capsule's functions are in place before its first
 *   update. The functions are closures of the world script and write the game
 *   clock and the event into its journal, which the frame callback reads. If a
 *   `script` object already has a function of that name, the new one calls it
 *   first. The probe installs nothing on an AI script.
 * - *Register.* O keeps the ids of its ships: a ship enters in the call that
 *   adds it, a capsule in its parent's `shipLaunchedEscapePod` function,
 *   before the capsule's first update sends `shipSpawned`
 *   (`ShipEntity.m:2334-2346`). The `shipSpawned` handler removes every ship
 *   that is not registered. A planned removal takes the id off first and then
 *   calls `remove(true)`. That sends `shipRemoved` to the ship's script and AI
 *   script and then takes the ship script away, so the probe's own functions
 *   on it record nothing more; the AI script still hears `shipRemoved` and the
 *   `shipDied` of the removal that follows (`OOJSShip.m:2281-2306`,
 *   `:3087-3126`, `ShipEntity.m:7757`).
 * - *Round end.* Both sides remove the round's ships, hulks and capsules
 *   before the next round. W checks that the live count is back at its start
 *   value, and throws when a spawn or a launch is refused.
 * - *Staging fault.* A registered ship that dies, is gone or leaves outside
 *   its case; a hand-off without exactly one capsule; a placed ship more than
 *   1 m from its place. O logs `FAULT`, which voids the session; W throws.
 *
 * **Per case**
 *
 * | Case | Ships and AI | Place and speed | Read | Also a fault |
 * |---|---|---|---|---|
 * | C0 | the six hulls, null AI | F, at rest | the pod test above, one second after the ships were added | - |
 * | C1 | `cobra3-trader`, null AI, with a pod. `c1c-no-pod` picks its ships the same way and then takes the pod away before the hit: O `removeEquipment("EQ_ESCAPE_POD")`, W the hit's step gets ship kinds in which the hull's pod chance is 0. O also one `adder`, null AI, as emitter | 40 ships per round around the emitter, which stands at F, on the 48 other places of a 7 x 7 grid with 1,000 m spacing: the farthest is 4,243 m away, inside the 5,000 m of the hit (with 1,500 m only 36 places are inside); at rest | in one script call one second after the ships were added: energy set, hit dealt, then energy and launch read. O `dealEnergyDamage(damage, 5000)`, `energy`, `isDerelict`; W a real hit per ship through `resolveShots`, the energy, `hulk` | an energy more than 0.001 from the case's value |
 * | C2 | `viper`, `cobra3-trader`, `python`, null AI, with a pod | F, two batches of 10 per hull, 1,500 m spacing. O: `desiredSpeed` 100, and the null AI flies the ship up to it; the hand-off waits until every speed is within 0.01 of 100 and every drift below 0.01 m/s, and the hand-off call first puts each ship back on its place, position only. W: a ship without AI is not steered and its speed field is not integrated (`src/sim/world/step.ts:250-257`), so it is spawned on its place with flight speed 100 and no drift and handed off in its first tick. On both sides the ship is then on its place, in the contract's attitude, at 100 m/s without drift | in the hand-off call: the ship's velocity, forward vector and speed before, both velocities after, both masses, the ejection direction | a speed or drift off those bounds at the hand-off |
 * | C3 | the hulks and capsules of C2 | as C2 left them | each capsule: the time from launch to its first choice; distance to its hulk and total speed on the first frame (W: exact tick) at 5, 10, 20 and 30 s | a capsule or hulk that is missing at one of the times |
 * | C4 | parents `cobra3-trader`, null AI, with a pod | 34 at N, 34 at W0, 10 at P, 1,500 m spacing, at rest | at 40 s after the launch: O the AI parameters `oolite_selectedStation` and `oolite_selectedPlanet`, W the slots `stn` and `pln`; one, the other or none is set | the bodies that count at a capsule's place (farther than radius + 10,000 m; "near" within five planet radii, 205,800 m; `oolite-priorityai.js:4269-4305`) are not: N two near, W0 two far, P the station near and the planet far |
 * | C5 | capsules from `cobra3-trader`, null AI, with a pod, at rest at J in batches of 12 with 1,500 m spacing. At J both bodies are candidates (station 40,000 m and planet 91,482 m away: each beyond its radius + 10,000 m and within 205,800 m, `oolite-priorityai.js:4269-4305`), and no capsule is near enough to the station to ask for docking | at the first frame at or after 40 s from a batch's launch, take in launch order the first capsule bound for the station and the first three bound for the planet whose state at that frame is: no waypoint (O `oolite_waypoints` null, W `wp` null), no docking instructions (O `dockingInstructions` null, W no docking instruction held), a speed within 0.5 of 50 m/s and a drift below 0.01 m/s. All four come from one batch: a batch that does not yield them is removed whole (parents, hulks, capsules) and the next one is launched on the same places. In the call that takes them, remove everything else and move the four: the station capsule to 3,000 m from the station's centre on the dock's axis (D-01: the dock's side, never behind the station); the planet capsules to 3,000 m above the points of the planet's surface at 60, 120 and 180 degrees from the direction planet to station, turned toward the world's y axis in the plane that holds both; each nose at its body. The state read at the take is the state at the move, and `START` logs it | nothing but position and attitude is written: speed, drift, destination and AI stay as the game left them, since writing `velocity` in Oolite leaves the flight speed and adds an opposite drift (`ShipEntity.m:11158-11171`). The clock starts at the move. Every 30 s: distance, chosen body, waypoint, alert condition, target. Outcome: docked, landed, destroyed with its killer, or flying at 1,200 s. O from the capsule's own functions (Events in O): `shipDockedWithStation`, `shipLandedOnPlanet`, `shipDied`; a capsule whose `isInSpace` is no longer true and that reported none of them is "gone" (`isValid` stays true for a capsule in a ship's hold, `OOJSEntity.m:228-234`, `ShipEntity.m:11344`). W by the reason that a forwarding wrapper around `retireShip` records, and `shipDestroyed`; a capsule taken by a scoop (gone while tractored) is "gone"; any other capsule that vanishes without a reason throws | see "Scooped" in Part 2 |
 * | C6 | 7 `viper` with their own police AI (O `AIScript.name` "Oolite Police AI", W the tree `police`), 7 `cobra3-trader` with their own trader AI, all with a pod | F, 2,000 m spacing; hand-off 5 s after the ships were added, so the police AI has set its self-destruct flag (`oolite-policeAI.js:37`) | the fields of `HULK_STATE` right after the hand-off; the time from the hand-off to the explosion, or alive at 60 s | - |
 *
 * `HULK_STATE`, field by field, since `ship.AI` reads `nullAI.plist` for every
 * script-driven ship too (`ShipEntityAI.m:245-259`):
 *
 * | Field | O | W |
 * |---|---|---|
 * | no crew | `crew` null | `crew` null |
 * | hulk | `isDerelict` true | `hulk` true |
 * | scan class | `scanClass` `CLASS_CARGO` | `scanClass` `CLASS_CARGO` |
 * | no AI | `AIScript.name` "Null AI" and no `AIScript.oolite_priorityai` | `ai` null |
 * | no group | `group` null | `groupId` none |
 * | desired speed | `desiredSpeed` 0 | `nav.desiredSpeed` 0 |
 * | thrust | `thrust` 5 | `hulkThrust` 5 |
 * | no pod | `equipmentStatus` not `EQUIPMENT_OK` | `npcHasEscapePod` false |
 *
 * ## Part 2: the samples and their rules
 *
 * "Quarter interval" and "half interval" are the central 99 % intervals of
 * Binomial(n, 1/4) and Binomial(n, 1/2).
 *
 * | # | Sample | Rule |
 * |---|---|---|
 * | C0 | 100 per hull and session, 300 pooled | `cobra3-trader` 0.95, `cobra3-pirate` 0.85, `python` 0.75, `ferdelance` 0.25: `proportionsAgree` per hull. `viper` 1 and `adder` 0: exactly 300 and exactly 0 on both sides |
 * | C1a | energy 32.5 of 256, one hit of 1, left with 31.5 (below 32, an eighth); 480 rolls per session, 1,440 pooled | launches in 318 to 403 on each side, and `proportionsAgree` |
 * | C1b | energy 80, one hit of 30, left with 50 (above 32, below 64, below 60); 160 per session, 480 pooled | launches in 96 to 145 on each side, and `proportionsAgree` |
 * | C1c | controls: 34 hit by 1 (33: above the eighth, not below twice the hit); 105 hit by 40 (65: above 64); 32.5 hit by 1 without a pod; 100 each per session, 300 pooled | exactly 0 launches in each, both sides |
 * | C2 | 20 per hull and session, 60 pooled | every launch: each axis of the capsule's velocity within 1.001 m/s of `shipForward x shipSpeed + 100 x ejectDirection`; each axis of the ship's velocity change within `1.001 x m` + 0.001 m/s of `-100 x m x ejectDirection`, with `m` = capsule mass / ship mass |
 * | C3 | as C2 | per hull and time. Distance: difference of the two means at most `2 % of the Oolite mean + 50 m/s x (3 x s + D)`. Speed: difference of the two means at most 2 % of the Oolite mean. `s` = Oolite's mean frame step while the C3 capsules flew (game seconds over frames); `d` = Oolite's mean delay from launch to first choice minus Wegolite's, over the same 60 capsules; `D` = its size, at most `0.2 s + 1.5 x s`. A reading per hull, no verdict: "first choice differs" when `d` is more than 0.2 s from `1.5 x s`, its value for a faithful port |
 * | C4 | N and W0: 34 per session, 102 pooled. P: 10 per session, 30 pooled | every capsule chose a body. N and W0: the station's count in 38 to 64 on each side, and `proportionsAgree`. P: exactly 30 of 30 chose the station on both sides, because the near list holds nothing else |
 * | C5 | 10 sessions, 10 epochs: 10 station and 30 planet capsules | `proportionsAgree` of docked station capsules and of landed planet capsules; every other outcome counts as not docked or not landed. No Oolite docking or no landing: "not measured" |
 * | C6 | 7 of each kind per session, 21 pooled | police: explodes between 10 s and 10 s + S after the hand-off, S = largest frame step while C6 ran (W: exactly 1,200 ticks); trader: alive at 60 s; the state equals `HULK_STATE` on both sides |
 * | C7 | none: 2 capsules in 20 Teanrebi runs of 300 s in the kept Phase 26 logs, 3 in 10 in Wegolite's last traffic run | a reading (`poissonCountsAgree`), never a verdict |
 *
 * *Scooped.* A C5 capsule that is "gone", any of the four, on either side,
 * means that a foreign ship or an unknown cause took it, so the run is void
 * with the reason "gone" and replaced: in Oolite by a new session, in Wegolite
 * by the next of `JOURNEY_EXTRA_EPOCHS`. Oolite sends no event to a scooped
 * capsule, only to its scooper (`ShipEntity.m:11263-11274`, `:11351`), so
 * there "gone" is the only sign. Each side has two such replacements; when
 * they are used up, C5 is "not measured", with a todo, and the ledger records
 * the end of the allowance in place of the missing runs.
 *
 * ## Part 3: where the numbers come from
 *
 * - **Intervals** (exact binomial tails, the ends defined as `poissonInterval`
 *   defines them): n = 160 at 1/4: 26 to 55; 480: 96 to 145; 1,440: 318 to
 *   403; n = 102 at 1/2: 38 to 64.
 * - **Real sizes of the tests** (exact enumeration of both binomials): the
 *   pooled z test misses with 0.90 % to 1.00 % for C0, C1 and C4, and with up
 *   to 1.28 % (10 against 10) and 1.35 % (30 against 30) for C5; one interval
 *   misses with 0.88 % (n = 1,440), 0.83 % (480) and 0.72 % (102).
 * - **Family.** 18 random tests: C0 four, C1a three, C1b three, C4 three at N
 *   and three at W0, C5 two. A perfect port misses at least one with about
 *   14.1 %: an estimate that enumerates the tests of one sample together (C1a
 *   2.33 %, C1b 2.24 %, N and W0 2.01 % each), treats the samples as
 *   independent, and takes C5's two tests at their largest sizes, though its
 *   station and planet capsules share sessions. The plain sum of the 18 is
 *   16.7 %, a bound that needs no independence. 16 of them can be confirmed;
 *   one of those misses with 11.8 %, and the same test misses twice with 0.13
 *   % in all (sum of the squared sizes 0.125 %).
 * - **What the tests can see.** 1,440 against 1,440 at 1/4: 62 launches (4.3
 *   points); 480: 37 (7.7 points); 102 against 102 at one half: 19 capsules
 *   (18.6 points); C5 flags 5 of 10 against 10 of 10 and 24 of 30 against 30
 *   of 30, and accepts 6 of 10 and 25 of 30. C5 finds a broken journey, not a
 *   small bias.
 * - **C3 has no chance error worth counting.** Computed at plan time from
 *   Oolite's equations of motion (`applyThrust`, `applySticks`,
 *   `trackDestination`, the think at a frame's end), not from either game: the
 *   three hulls, first thinks spread evenly over 0 to 1 s, launch jitter up to
 *   1 m/s per axis (standard deviation 0.41), 60 capsules a side. The delay
 *   matters most (standard deviation 14 m per capsule) and `D` takes it out:
 *   the largest difference of two means was 0.58 of the tolerance without its
 *   step term at Lave's geometry and 0.76 over 24 random directions, and none
 *   of 540,000 drawn pairs missed. The jitter is braked at 25 m/s2 within 0.1
 *   s and does not show. The same computation puts the faithful `d` at 1.5
 *   frame steps (one frame to the first update, half a frame to the wake
 *   check) within 0.04 s, with a standard deviation of 0.055 s at most; over
 *   the eight frame models of the next point it lay more than 0.2 s from `1.5
 *   x s` in at most 0.1 % of draws per hull.
 * - **C3's step term.** The same computation with Oolite at 4 to 10 frames a
 *   second against 120 Hz shows a bias of up to 9 m from the coarse steps
 *   alone (late thinks, late samples, braking and turning in jumps). It needs
 *   up to 1.13 frame steps x 50 m/s at Lave's geometry with steady frames; one
 *   step, as an earlier draft had it, would have called a faithful port
 *   different. Over random directions it needs up to 2.24 steps (frames of up
 *   to 1/6 s) and 4.73 (1/4 s), which is why the contract fixes the attitude.
 *   Oolite's frames vary, so the computation was run again at Lave's geometry
 *   with eight models of the frame length, each at mean steps of 0.10 to 0.25
 *   s and clamped at 0.25 s: steady, uniform within 20 % and within 50 % of
 *   the mean, one frame in ten 3.5 times as long as the others, lognormal with
 *   a spread of 0.6, a slow wave of plus or minus 50 %, short and long frames
 *   at random (0.3 and 1.7 times the mean), and 3 % of frames stalled at the
 *   clamp. Measured against the mean step each run actually had, the worst
 *   case needed 1.25 steps (4.3 million draws, the cap on `D` included). Three
 *   steps leave room for what the computation leaves out. 50 m/s is the
 *   capsule's top speed, the most by which a delay can shift the distance once
 *   the hulk stands (after 4 s). Every capsule flies at 50 m/s by the 5 s
 *   sample at any frame rate, so the speed needs no step term.
 * - **Unknown about Oolite before the runs:** its frame time in this container
 *   (at most 0.25 s, `GameController.h:36`), the delay to a capsule's first
 *   think, and how long a docking takes. The first two enter as logged values;
 *   the third has a fixed cap, the same on both sides (Wegolite needs about
 *   340 s).
 *
 * ## The reading rules (`readRandomTest`)
 *
 * Of the 18 random tests a perfect port misses at least one with about 14.1 %,
 * an estimate that treats the samples as independent (without that, at most
 * 16.7 %; Part 3, "Family"). A miss of a C0, C1a, C1b, N or W0 test is
 * therefore answered by one confirmation: the full type A sample again on both
 * sides, three new Oolite sessions of type A and Wegolite's confirmation
 * epochs; only the tests that missed are read from it, each against itself.
 * "differs" needs both misses, which chance alone gives with 0.13 % over the
 * 16 tests. A first miss that does not repeat is recorded as "not confirmed"
 * with both numbers; that says the difference was not shown, not that it was
 * noise. A miss of C2, C3, C6, P or an exact C0 or C1c rule needs no
 * confirmation (for C3 the computation above shows why). A C5 miss is not
 * repeated: its journey log is read and the difference classed. No second
 * confirmation exists. When code that these runs exercise changes later, the
 * judged epochs, and the confirmation epochs if they were used, run again on
 * the new code against the same Oolite samples; no new Oolite sample is taken,
 * and both results are reported. Classes (D-08): a clear port error (a
 * Wegolite line that contradicts a cited Oolite line) is fixed, and its test
 * is seen to fail without the fix; anything else is a recorded difference with
 * a todo.
 *
 * ## The session rules
 *
 * A judged session counts only when the instrument hashes were checked right
 * before it, the container exits 0, `tool_tree` is `clean`, the image ID is
 * the hashed one, the probe's end line is present, no script error names the
 * probe and no staging fault is printed; every started session is listed with
 * its reason if it does not count; a session that does not count is replaced
 * whole; n is fixed per case, and when a session produces more rolls than its
 * n the first n in log order are used. A largest frame step at the clamp of
 * 0.25 s is noted in the row and voids nothing: the game then runs slower than
 * the wall clock, and every time here is game time.
 *
 * ## The instrument rule
 *
 * The instruments are eight files: the two probe scripts, the two `.steps`
 * files, `derive.mjs`, the reader, the Wegolite staging and the measure (a
 * probe has no `manifest.plist`; with one Oolite would not load it,
 * `tools/oolite-reference/README.md:211-214`). Before they are frozen, one
 * full-size rehearsal of each session type and of the measure runs on
 * discarded epochs. What may be looked at in a rehearsal: exit code, end line,
 * faults with their case and kind, whether removals happened (present or none,
 * never how many), whether each case has all its records and trials (complete
 * or not), whether a session ended within its timeout (never its length, which
 * for type B says when the capsules ended), frame steps, and that each verdict
 * function returned. What must not be read: fits, launches, choices, outcomes,
 * residuals, distances, speeds, explosion times, verdicts, lengths and numbers
 * of removals; the tools do not print them in that mode. A fault in a
 * rehearsal is found and corrected on smoke data, never by reading the
 * rehearsal's lines. A rehearsal's journey that loses a capsule takes the next
 * of `REHEARSAL_JOURNEY_EXTRA_EPOCHS`, and a type B rehearsal session void as
 * `gone` is run again unchanged, at most twice; neither is a defect. A third
 * loss on one side is: its cause is found on smoke data before the freeze. The
 * instruments are then frozen by hash and stay so until the report is
 * finished. If a defect in one is found after that:
 * - It counts as a defect only when it is shown without the verdict: the
 *   instrument contradicts this file, its counterpart on the other side or a
 *   cited source line, and a check fails before the correction and passes
 *   after it. The check may use smoke data, a new rehearsal, or a judged
 *   session's status (exit code, end line, number of records, length). A
 *   number that looks wrong is not evidence. A defect found while the verdicts
 *   agree is treated the same.
 * - The model consensus decides whether it is one (D-09), from a brief that
 *   gives the evidence and not the verdicts.
 * - Every judged run that the instrument feeds is void and repeated, not only
 *   the scenario in question. A probe or `.steps` file: all sessions of its
 *   type, then the derivation, the fixture and both judged Wegolite runs.
 *   `derive.mjs` or the reader: the derivation from the kept logs, the fixture
 *   and both judged Wegolite runs. The staging or the measure: both judged
 *   Wegolite runs, all scenarios. A confirmation sample that exists already is
 *   treated alike. Sessions, epochs, counts and thresholds stay the same.
 * - Approval of a changed pin: a corrected fixture carries its new pin and the
 *   consensus decision in the commit message and needs no trailer, as the
 *   guard's header has it for the Phase 26 texts. This file changes only with
 *   the owner's trailer.
 * - The report gives both results, before and after, with the old and the new
 *   hash.
 * - One correction cycle; a second defect stops the comparison and goes back
 *   to the orchestrator.
 *
 * ## The correction route for the staging contract
 *
 * Until the freeze of plan 33-06, a cell of Part 1 may be corrected when a
 * smoke session or a cited source line shows, on evidence that holds no judged
 * quantity, that one side cannot carry it out as written. The task that meets
 * it stops and hands back to the orchestrator. The correction changes how the
 * cell is carried out: a property read, an event, how a place is built, a
 * state checked. Of the numbers it may change only the grid spacings, the
 * waits before a hit, a hand-off or the reading of a choice, and the bounds of
 * a state check, each to the same value on both sides; every other number of
 * this file, every rule and every epoch is fixed. The model consensus (D-09)
 * decides it from a brief with the evidence. It is committed alone with the
 * file's new pin, the old and the new cell in the commit message and the
 * owner's trailer, which the orchestrator asks for in plain terms; this
 * comment is then the contract, not the plan. After the freeze no cell
 * changes: one that then proves wrong stops the comparison and goes back to
 * the orchestrator.
 *
 * ## Expected differences, written down before the first run
 *
 * The stand-in dock has no queue and no holding lanes (E-265, E-343, D-01),
 * which is why C5 flies one station capsule at a time from the dock's side;
 * Oolite steps at about 6 frames a second and Wegolite at 120 Hz; Oolite has
 * rock hermits and missiles, which the probe removes or does not use; in one
 * kept Oolite run a capsule near the witchpoint held a destination 390 m from
 * the buoy for 120 s for a reason not established, so C4 and C5 log alert
 * condition and target.
 */

import {
  COMPARISON_ALPHA,
  proportionsAgree,
} from "./oolite-comparison-thresholds.js";
import type { Proportion } from "./oolite-comparison-thresholds.js";

// The sessions and the system

/** The judged sessions of type A (C0 to C4 and C6). */
export const TYPE_A_SESSIONS = 3;

/** The judged sessions of type B (C5). */
export const TYPE_B_SESSIONS = 10;

/** The replacements each side has for a C5 run that is void as "gone". */
export const TYPE_B_MAX_EXTRA = 2;

/** Lave. */
export const COMPARISON_SYSTEM = "g0-s7";

/** The largest frame step Oolite takes (`GameController.h:36`), in seconds. */
export const MAX_FRAME_STEP_SECONDS = 0.25;

// Lave as Wegolite's layout gives it, for the geometry check of the staging

/** The planet's radius. */
export const LAVE_PLANET_RADIUS_METRES = 41_160;

/** From the station to the planet's centre. */
export const LAVE_STATION_PLANET_METRES = 82_273.48;

/** From the witchpoint to the planet's centre. */
export const LAVE_WITCHPOINT_PLANET_METRES = 452_760;

/** A body within five planet radii is "near" (`oolite-priorityai.js:4269-4305`). */
export const NEAR_BODY_METRES = 205_800;

/** A body counts only farther away than its radius plus this. */
export const BODY_EXCLUSION_METRES = 10_000;

/** The station's scanner range. */
export const SCANNER_RANGE_METRES = 25_600;

/** A placed ship farther than this from its place is a staging fault. */
export const PLACE_TOLERANCE_METRES = 1;

// The places

/** F: beyond the station on the line from the planet through the station. */
export const SITE_BEYOND_STATION_METRES = 40_000;

/**
 * N: from the station toward the planet. At 30,000 the planet would be 1.1 km
 * above Oolite's exclusion of radius + 10 km and a ship's place in the grid
 * would decide.
 */
export const CHOICE_NEAR_METRES = 25_000;

/** W0: beyond the witchpoint on the line from the planet through it. */
export const CHOICE_FAR_OFFSET_METRES = 20_000;

/** P: beyond the station on the line of F; the planet is 242,273 m away there. */
export const CHOICE_STATION_ONLY_METRES = 160_000;

/** J: from the station, at right angles to the station-planet line. */
export const JOURNEY_LAUNCH_METRES = 40_000;

/** J: from the planet's centre. */
export const JOURNEY_LAUNCH_PLANET_METRES = 91_482;

/** The grid of C2, C4 and C5. */
export const GRID_SPACING_METRES = 1_500;

/** The grid of C1. */
export const HIT_GRID_SPACING_METRES = 1_000;

/** The places along one side of C1's grid; the emitter stands on the middle one. */
export const HIT_GRID_SIDE = 7;

/** The grid of C6. */
export const HULK_SPACING_METRES = 2_000;

// C0: who carries a pod

/** One hull of C0 and the chance that it carries a pod. */
export interface PodFitHull {
  readonly key: string;
  readonly chance: number;
}

/** The hulls of C0 (`ShipEntity.m:340-341` draws each ship's pod). */
export const POD_FIT_HULLS: readonly PodFitHull[] = Object.freeze([
  Object.freeze({ key: "cobra3-trader", chance: 0.95 }),
  Object.freeze({ key: "cobra3-pirate", chance: 0.85 }),
  Object.freeze({ key: "python", chance: 0.75 }),
  Object.freeze({ key: "ferdelance", chance: 0.25 }),
  Object.freeze({ key: "viper", chance: 1 }),
  Object.freeze({ key: "adder", chance: 0 }),
]);

/** Ships per hull and session. */
export const POD_FIT_PER_HULL = 100;

/** From adding the ships to the pod test. */
export const POD_FIT_WAIT_SECONDS = 1;

// C1: when a ship is abandoned

/** The hull that is hit. */
export const HIT_HULL = "cobra3-trader";

/** Its full energy. */
export const HIT_HULL_MAX_ENERGY = 256;

/** The hull that deals Oolite's hit. */
export const HIT_EMITTER_HULL = "adder";

/** Ships around the emitter in one round. */
export const HIT_SHIPS_PER_ROUND = 40;

/** The range of the hit, inside which it does its full damage. */
export const HIT_RANGE_METRES = 5_000;

/** From adding the ships to the hit. */
export const HIT_WAIT_SECONDS = 1;

/** An energy after the hit farther than this from the case's value is a fault. */
export const HIT_ENERGY_TOLERANCE = 0.001;

/** The chance of `(ranrot_rand() & 3) == 0` (`ShipEntity.m:11569`). */
export const ABANDON_CHANCE = 0.25;

/** One case of C1: the energy set, the hit dealt and what it may cause. */
export interface HitCase {
  readonly id: "c1a" | "c1b" | "c1c-eighth" | "c1c-sixty-four" | "c1c-no-pod";
  readonly energy: number;
  readonly damage: number;
  readonly energyLeft: number;
  /** Whether the ship still has its pod when it is hit. */
  readonly pod: boolean;
  readonly rollsPerSession: number;
  /** "quarter": launches with `ABANDON_CHANCE`; "never": exactly none. */
  readonly expectation: "quarter" | "never";
}

/** The cases of C1. */
export const HIT_CASES: readonly HitCase[] = Object.freeze([
  // Below 32, an eighth of the full energy.
  Object.freeze({
    id: "c1a",
    energy: 32.5,
    damage: 1,
    energyLeft: 31.5,
    pod: true,
    rollsPerSession: 480,
    expectation: "quarter",
  }),
  // Above 32, below 64 and below twice the hit (60).
  Object.freeze({
    id: "c1b",
    energy: 80,
    damage: 30,
    energyLeft: 50,
    pod: true,
    rollsPerSession: 160,
    expectation: "quarter",
  }),
  // Above the eighth and not below twice the hit.
  Object.freeze({
    id: "c1c-eighth",
    energy: 34,
    damage: 1,
    energyLeft: 33,
    pod: true,
    rollsPerSession: 100,
    expectation: "never",
  }),
  // Above 64.
  Object.freeze({
    id: "c1c-sixty-four",
    energy: 105,
    damage: 40,
    energyLeft: 65,
    pod: true,
    rollsPerSession: 100,
    expectation: "never",
  }),
  // As c1a, without a pod.
  Object.freeze({
    id: "c1c-no-pod",
    energy: 32.5,
    damage: 1,
    energyLeft: 31.5,
    pod: false,
    rollsPerSession: 100,
    expectation: "never",
  }),
] satisfies readonly HitCase[]);

// C2 and C3: the launch and the first 30 seconds

/** The hulls that are abandoned. */
export const LAUNCH_HULLS: readonly string[] = Object.freeze([
  "viper",
  "cobra3-trader",
  "python",
]);

/** Launches per hull and session. */
export const LAUNCHES_PER_HULL = 20;

/** Launches per hull in one of the two batches. */
export const LAUNCH_BATCH_PER_HULL = 10;

/** The ship's speed at the hand-off, in m/s. */
export const LAUNCH_SHIP_SPEED = 100;

/** How far the ship's speed may be from `LAUNCH_SHIP_SPEED` at the hand-off. */
export const SHIP_SPEED_TOLERANCE = 0.01;

/** The ship's largest drift at the hand-off, in m/s. */
export const SHIP_DRIFT_TOLERANCE = 0.01;

/** The capsule's speed along the ejection direction, in m/s. */
export const EJECT_SPEED = 100;

/** The bound of each axis of the capsule's velocity, in m/s. */
export const LAUNCH_AXIS_TOLERANCE = 1.001;

/** What the recoil's bound adds to `LAUNCH_AXIS_TOLERANCE` x the mass ratio. */
export const RECOIL_AXIS_SLACK = 0.001;

/** The times after the launch at which C3 reads a capsule. */
export const FLIGHT_SAMPLE_SECONDS: readonly number[] = Object.freeze([
  5, 10, 20, 30,
]);

/** The share of Oolite's mean that both quantities of C3 may differ by. */
export const FLIGHT_RELATIVE_TOLERANCE = 0.02;

/** A capsule's top speed, in m/s. */
export const CAPSULE_TOP_SPEED = 50;

/** The mean frame steps of flight that the distance may differ by. */
export const FLIGHT_STEP_ALLOWANCE = 3;

/** The fixed part of the cap on the delay `D`. */
export const FLIGHT_DELAY_CAP_SECONDS = 0.2;

/**
 * The part of the cap on `D` in mean frame steps, which is also the delay `d` of
 * a faithful port.
 */
export const FLIGHT_DELAY_CAP_STEPS = 1.5;

/** How far `d` may be from a faithful port's before it is read as different. */
export const DELAY_READING_SECONDS = 0.2;

// C4: the first choice

/** Capsules per session at N and at W0. */
export const CHOICES_PER_POINT = 34;

/** Capsules per session at P. */
export const CHOICES_STATION_ONLY = 10;

/** From the launch to the reading of the choice. */
export const CHOICE_READ_SECONDS = 40;

/** The station's share where the station and the planet are both candidates. */
export const STATION_CHOICE_CHANCE = 0.5;

// C5: the journey to its end

/** Capsules launched together at J. */
export const JOURNEY_BATCH = 12;

/** From a batch's launch to the reading of its capsules. */
export const JOURNEY_READ_SECONDS = 40;

/** Capsules per run that are bound for the station. */
export const JOURNEY_STATION_CAPSULES = 1;

/** Capsules per run that are bound for the planet. */
export const JOURNEY_PLANET_CAPSULES = 3;

/** From the station's centre on the dock's axis, and above the planet's surface. */
export const JOURNEY_START_METRES = 3_000;

/** The planet capsules' points, from the direction planet to station. */
export const JOURNEY_PLANET_ANGLES_DEGREES: readonly number[] = Object.freeze([
  60, 120, 180,
]);

/** How far a taken capsule's speed may be from `CAPSULE_TOP_SPEED`, in m/s. */
export const JOURNEY_SPEED_TOLERANCE = 0.5;

/** A taken capsule's largest drift, in m/s. */
export const JOURNEY_DRIFT_TOLERANCE = 0.01;

/** The interval of the trace after the move. */
export const JOURNEY_TRACE_SECONDS = 30;

/** A capsule still flying at this time after the move is judged as "flying". */
export const JOURNEY_CAP_SECONDS = 1_200;

// C6: the hulk

/** The hulls of C6, with their own police and trader AI. */
export const HULK_HULLS: readonly string[] = Object.freeze([
  "viper",
  "cobra3-trader",
]);

/** Ships of each kind per session. */
export const HULK_PER_KIND = 7;

/** From adding the ships to the hand-off. */
export const HULK_HAND_OFF_SECONDS = 5;

/** A police hulk's timer (`oolite-priorityai.js:5579-5589`). */
export const SELF_DESTRUCT_SECONDS = 10;

/** The same timer in Wegolite's ticks. */
export const SELF_DESTRUCT_TICKS = 1_200;

/** How long a trader's hulk must stay alive. */
export const HULK_WATCH_SECONDS = 60;

/**
 * The state of every hulk right after the hand-off, on both sides. How each side
 * reads a field stands in the table `HULK_STATE` of the staging contract.
 */
export const HULK_STATE = Object.freeze({
  /** No crew. */
  crew: null,
  /** A hulk. */
  hulk: true,
  scanClass: "CLASS_CARGO",
  /** No AI: Oolite's "Null AI", Wegolite's `ai` null. */
  ai: null,
  /** No group. */
  group: null,
  desiredSpeed: 0,
  thrust: 5,
  /** No pod. */
  escapePod: false,
});

// C7: the natural rate, a reading

/** Capsules seen in Teanrebi runs of 300 s with nothing staged. */
export const NATURAL_CAPSULES = Object.freeze({
  /** The kept Phase 26 logs. */
  oolite: Object.freeze({ capsules: 2, runs: 20 }),
  /** The last traffic run. */
  wegolite: Object.freeze({ capsules: 3, runs: 10 }),
  runSeconds: 300,
});

// Wegolite's samples

/** The judged epochs, one per type A session. */
export const JUDGED_EPOCHS: readonly number[] = Object.freeze([101, 102, 103]);

/** The epochs of the one confirmation. */
export const CONFIRMATION_EPOCHS: readonly number[] = Object.freeze([
  104, 105, 106,
]);

/** The judged epochs of C5, one per type B session. */
export const JOURNEY_EPOCHS: readonly number[] = Object.freeze([
  111, 112, 113, 114, 115, 116, 117, 118, 119, 120,
]);

/** The replacements of a journey epoch that is void as "gone". */
export const JOURNEY_EXTRA_EPOCHS: readonly number[] = Object.freeze([
  121, 122,
]);

/** Never judged: the epoch the staging is developed with. */
export const SMOKE_EPOCH = 901;

/** Never judged: the rehearsal's epochs. */
export const REHEARSAL_EPOCHS: readonly number[] = Object.freeze([
  902, 903, 904,
]);

/** Never judged: the rehearsal's journey epochs. */
export const REHEARSAL_JOURNEY_EPOCHS: readonly number[] = Object.freeze([
  911, 912, 913, 914, 915, 916, 917, 918, 919, 920,
]);

/** Never judged: the replacements of a rehearsal's journey epoch. */
export const REHEARSAL_JOURNEY_EXTRA_EPOCHS: readonly number[] = Object.freeze([
  921, 922,
]);

// The rules

/** A central 99 % binomial interval as the rules state it, ends included. */
export interface StatedInterval {
  readonly trials: number;
  readonly chance: number;
  readonly low: number;
  readonly high: number;
}

/** The intervals of Parts 2 and 3; `binomialInterval` computes the same ends. */
export const STATED_INTERVALS: readonly StatedInterval[] = Object.freeze([
  Object.freeze({ trials: 160, chance: 0.25, low: 26, high: 55 }),
  Object.freeze({ trials: 480, chance: 0.25, low: 96, high: 145 }),
  Object.freeze({ trials: 1_440, chance: 0.25, low: 318, high: 403 }),
  Object.freeze({ trials: 102, chance: 0.5, low: 38, high: 64 }),
]);

/**
 * The central interval of a Binomial(trials, p) count at 1 - `COMPARISON_ALPHA`
 * confidence, its ends defined as `poissonInterval` defines them: the smallest k
 * whose cumulative probability reaches alpha / 2, and the smallest k whose
 * cumulative probability reaches 1 - alpha / 2. The probabilities are computed in
 * log space.
 */
export function binomialInterval(
  trials: number,
  p: number,
): readonly [number, number] {
  if (p <= 0) return [0, 0];
  if (p >= 1) return [trials, trials];
  const lowerTail = COMPARISON_ALPHA / 2;
  const upperTail = 1 - COMPARISON_ALPHA / 2;
  const logP = Math.log(p);
  const logQ = Math.log1p(-p);
  let logChoose = 0;
  let cumulative = 0;
  let low: number | undefined;
  for (let k = 0; k < trials; k += 1) {
    if (k > 0) logChoose += Math.log((trials - k + 1) / k);
    cumulative += Math.exp(logChoose + k * logP + (trials - k) * logQ);
    if (low === undefined && cumulative >= lowerTail) low = k;
    if (cumulative >= upperTail) return [low ?? k, k];
  }
  // At k = trials the cumulative probability is 1, whatever rounding left.
  return [low ?? trials, trials];
}

/** Whether a count lies inside `binomialInterval` of its trials, ends included. */
export function insideInterval(proportion: Proportion, p: number): boolean {
  const [low, high] = binomialInterval(proportion.trials, p);
  return proportion.successes >= low && proportion.successes <= high;
}

/**
 * C0, one hull: ships with a pod out of ships. A chance of 1 or 0 is exact on
 * both sides, any other is a random test (`proportionsAgree`). A side without
 * ships agrees with nothing.
 */
export function podFitAgrees(
  chance: number,
  wegolite: Proportion,
  oolite: Proportion,
): boolean {
  if (chance === 1) return isEvery(wegolite) && isEvery(oolite);
  if (chance === 0) return isNone(wegolite) && isNone(oolite);
  return proportionsAgree(wegolite, oolite);
}

/** A verdict with two answers. */
export type Agreement = "agrees" | "differs";

/**
 * C1, one case: launches out of rolls. "quarter": each side inside the interval
 * of `ABANDON_CHANCE`, and `proportionsAgree`. "never": exactly 0 launches on
 * each side. A side without rolls differs.
 */
export function hitCaseVerdict(
  hitCase: HitCase,
  wegolite: Proportion,
  oolite: Proportion,
): Agreement {
  if (hitCase.expectation === "never") {
    return agreement(isNone(wegolite) && isNone(oolite));
  }
  return agreement(sharesAgree(wegolite, oolite, ABANDON_CHANCE));
}

/** The three axes of a vector in world coordinates. */
export type Axes = readonly [number, number, number];

/** What C2 reads of one launch, in the hand-off call. */
export interface LaunchReading {
  /** The ship's forward unit vector before the hand-off. */
  readonly shipForward: Axes;
  /** The ship's speed along it before the hand-off, in m/s. */
  readonly shipSpeed: number;
  /** The unit vector of the ejection. */
  readonly ejectDirection: Axes;
  /** `m`: the capsule's mass over the ship's. */
  readonly massRatio: number;
  /** The capsule's velocity after the hand-off, in m/s. */
  readonly capsuleVelocity: Axes;
  /** The ship's velocity after the hand-off minus before, in m/s. */
  readonly shipVelocityChange: Axes;
}

/**
 * C2, one launch (`ShipEntity.m:10907-10990`): each axis of the capsule's velocity
 * within `LAUNCH_AXIS_TOLERANCE` of
 * `shipForward x shipSpeed + EJECT_SPEED x ejectDirection`, and each axis of the
 * ship's velocity change within `LAUNCH_AXIS_TOLERANCE x m + RECOIL_AXIS_SLACK` of
 * `-EJECT_SPEED x m x ejectDirection`.
 */
export function launchWithinSource(launch: LaunchReading): boolean {
  const { shipForward, shipSpeed, ejectDirection, massRatio } = launch;
  const recoilTolerance = LAUNCH_AXIS_TOLERANCE * massRatio + RECOIL_AXIS_SLACK;
  return ([0, 1, 2] as const).every((axis) => {
    const eject = EJECT_SPEED * ejectDirection[axis];
    const capsule = shipForward[axis] * shipSpeed + eject;
    const recoil = -massRatio * eject;
    return (
      Math.abs(launch.capsuleVelocity[axis] - capsule) <=
        LAUNCH_AXIS_TOLERANCE &&
      Math.abs(launch.shipVelocityChange[axis] - recoil) <= recoilTolerance
    );
  });
}

/**
 * C3: the largest difference of the two means, in metres or in m/s. Distance:
 * 2 % of the Oolite mean + 50 m/s x (3 x s + D), with `s` = `meanStep`, Oolite's
 * mean frame step while the C3 capsules flew, and `D` the size of
 * `delayDifference`, at most 0.2 s + 1.5 x s. Speed: 2 % of the Oolite mean.
 */
export function flightTolerance(
  quantity: "distance" | "speed",
  ooliteMean: number,
  meanStep: number,
  delayDifference: number,
): number {
  const relative = FLIGHT_RELATIVE_TOLERANCE * ooliteMean;
  if (quantity === "speed") return relative;
  const delay = Math.min(
    Math.abs(delayDifference),
    FLIGHT_DELAY_CAP_SECONDS + FLIGHT_DELAY_CAP_STEPS * meanStep,
  );
  return (
    relative + CAPSULE_TOP_SPEED * (FLIGHT_STEP_ALLOWANCE * meanStep + delay)
  );
}

/**
 * C3, a reading per hull and no verdict: whether `d` (`delayDifference`), Oolite's
 * mean delay from launch to first choice minus Wegolite's, signed, lies within
 * `DELAY_READING_SECONDS` of `1.5 x s`, its value for a faithful port.
 */
export function delayReading(
  delayDifference: number,
  meanStep: number,
): "within" | "first choice differs" {
  const faithful = FLIGHT_DELAY_CAP_STEPS * meanStep;
  return Math.abs(delayDifference - faithful) <= DELAY_READING_SECONDS
    ? "within"
    : "first choice differs";
}

/** The points of C4. */
export type ChoicePoint = "N" | "W0" | "P";

/** What the capsules of one side chose at a point of C4. */
export interface ChoiceCounts {
  readonly station: number;
  readonly planet: number;
  /** Capsules that chose no body. */
  readonly none: number;
}

/**
 * C4, one point: every capsule chose a body, whatever the shares are. N and W0:
 * the station's count inside the interval of `STATION_CHOICE_CHANCE` on each side,
 * and `proportionsAgree`; these three are the point's random tests. P: every
 * capsule chose the station, on both sides. A side without capsules differs.
 */
export function choiceVerdict(
  point: ChoicePoint,
  wegolite: ChoiceCounts,
  oolite: ChoiceCounts,
): Agreement {
  if (wegolite.none > 0 || oolite.none > 0) return "differs";
  const stationW = stationShare(wegolite);
  const stationO = stationShare(oolite);
  return agreement(
    point === "P"
      ? isEvery(stationW) && isEvery(stationO)
      : sharesAgree(stationW, stationO, STATION_CHOICE_CHANCE),
  );
}

/**
 * C6, a police hulk: it explodes from `SELF_DESTRUCT_SECONDS` after the hand-off to
 * one largest frame step (`S`) later.
 */
export function explodedOnTime(
  seconds: number,
  largestFrameStep: number,
): boolean {
  return (
    seconds >= SELF_DESTRUCT_SECONDS &&
    seconds <= SELF_DESTRUCT_SECONDS + largestFrameStep
  );
}

/**
 * C5, one of its two tests: docked station capsules out of station capsules, or
 * landed planet capsules out of planet capsules (`proportionsAgree`). Not measured
 * when a side has fewer than `TYPE_B_SESSIONS` valid runs, or when no Oolite
 * capsule docked or landed.
 */
export function journeyVerdict(
  body: "station" | "planet",
  wegolite: Proportion,
  oolite: Proportion,
): Agreement | "not measured" {
  const capsulesPerRun =
    body === "station" ? JOURNEY_STATION_CAPSULES : JOURNEY_PLANET_CAPSULES;
  const needed = TYPE_B_SESSIONS * capsulesPerRun;
  if (wegolite.trials < needed || oolite.trials < needed) return "not measured";
  if (oolite.successes === 0) return "not measured";
  return agreement(proportionsAgree(wegolite, oolite));
}

/**
 * The reading of a random test of C0, C1a, C1b or C4 at N or W0: whether it agreed
 * on the judged sample and, after a miss, on the one confirmation sample. A miss
 * asks for the confirmation; "differs" needs both misses; "not confirmed" says that
 * the difference was not shown, not that it was noise.
 */
export function readRandomTest(
  first: boolean,
  confirmation?: boolean,
): "agrees" | "confirm" | "not confirmed" | "differs" {
  if (first) return "agrees";
  if (confirmation === undefined) return "confirm";
  return confirmation ? "not confirmed" : "differs";
}

/** The word for a verdict with two answers. */
function agreement(agrees: boolean): Agreement {
  return agrees ? "agrees" : "differs";
}

/** Each side inside the interval of `p`, and the two sides agree. */
function sharesAgree(
  wegolite: Proportion,
  oolite: Proportion,
  p: number,
): boolean {
  return (
    insideInterval(wegolite, p) &&
    insideInterval(oolite, p) &&
    proportionsAgree(wegolite, oolite)
  );
}

/** The capsules that chose the station, out of those that chose a body. */
function stationShare(counts: ChoiceCounts): Proportion {
  return {
    successes: counts.station,
    trials: counts.station + counts.planet,
  };
}

/** Every trial of at least one succeeded. */
function isEvery(proportion: Proportion): boolean {
  return proportion.trials > 0 && proportion.successes === proportion.trials;
}

/** No trial of at least one succeeded. */
function isNone(proportion: Proportion): boolean {
  return proportion.trials > 0 && proportion.successes === 0;
}

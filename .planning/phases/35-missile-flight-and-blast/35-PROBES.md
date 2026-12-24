# Phase 35: headless Oolite probes (plan 35-01)

Runs in headless Oolite 1.93.1-255 on the test-machine, through the runner of the phase's probe directory on the
dev-host (`oolite-probes/phase-35/`, outside the repository, because the logs and scripts are Oolite output). Source
lines are read at the pin `7437f22`: SE = `ShipEntity.m`, PE = `PlayerEntity.m`, pAI = `oolite-priorityai.js`.

## Predictions

Written from the source before any run of `m3` or `m4`.

Batch `m3`, the five ends that rest on source reading:

- **Target docks while homed on: blast (D-01).** `enterDock` removes the ship from the universe (SE:11706-11719), the
  missile's target reference is then empty, `rangeToPrimaryTarget` answers 0 (SE:9718-9733), 0 is below the trigger of
  25 m, and the "desired range" event comes before the loss is noticed (SE:3817-3826).
- **Target jumps out while homed on: blast (D-01).** The ship gets the status "entering witchspace", which
  `isValidTarget` refuses (SE:8638-8656), so the range is again 0.
- **Target beyond 32,000 m: no blast (D-02).** The ship is still valid, so the range is its true distance; then
  `canStillTrackPrimaryTarget` fails (SE:8696-8716), the missile goes idle, and the next think destroys it plainly.
- **Planet: no blast (D-02).** Contact with a stellar body destroys the missile directly (SE:11004-11012).
- **Sun: no blast (D-02).** Same path. The heat of 15 s at the sun's surface is far too small to kill first
  (SE:2230-2272).

Batch `m4`, input for Phases 36 and 38:

- **Launch rate.** `considerFiringMissile` (SE:10521-10533) runs each frame of a fight and fires when
  `missiles > c * hurt`, with `c` drawn evenly from 1 to `N = int(3.2 / dt)` and `hurt = 16 * (energy / maximum)^4`.
  Expected share of frames with a launch, for `m` missiles left:

  | Energy | hurt | Share of frames | Mean wait at any frame rate |
  |---|---|---|---|
  | 75 % | 5.06 | 0 for m up to 5 | never with 2 to 4 missiles |
  | 50 % | 1.00 | (m - 1) / N | 3.2 s / (m - 1): 1.07 s at 4, 1.6 s at 3, 3.2 s at 2; the last missile is never fired |
  | 25 % | 0.0625 | (16 m - 1) / N | 0.05 s at 4, 0.21 s at 1; the whole load leaves |

  The load time holds launches back: 0 by default, but 2 s for a pilot whose accuracy is good enough (SE:1140-1142).
- **Lock loss.** With an armed missile, "Target lost" is printed only where the player's own copy of the target is
  checked with a still valid reference (PE:2835-2840, 3719-3730): expected for the ship moved beyond 25,600 m; a
  destroyed, removed, docked or jumped ship is dropped without a message.
- **Friendly fire.** With a hunter role the police ship forgives one hit on a bystander and the bounty stays 0; without
  a role from its friendly list it does not, and the bounty becomes 7 (pAI:988-1027, 5123-5178).

## Results

Counted run for the first five rows: `m3` (20 cases with the two controls, no fault, no timeout, mean frame time 4.2 ms). A case counts only
with an `INTERCEPT` line, written by a wrapper around the missile's own `behaviourMissileInterceptTarget`, at an earlier
frame than the loss or the contact, and with steering in between. "Homing" gives, for each run, the frame of that `INTERCEPT` line, the frame of the loss or the
contact, and in brackets the frames between them with a roll or pitch rate other than 0. "Bystander" is the ship at rest
that was nearest to the missile's last position, read on the last frame before the end and the first frame after it; it
was alive on both in every run. Counted for the last three rows: `m4b`, and for `volley` also `m4a` and `m4`.

| Probe | Setup | Valid runs | Result | Decides |
|---|---|---|---|---|
| dock | Main station (Coriolis). An Adder with docking clearance flies into the port at 100 m/s; the missile is fired 4,300 m behind it and 1.7 s before it docks; 14 ships at rest, 150 m beside the path, one each 200 m | 4 of 4 | **4 blasts.** Homing: dock0: 662 / 895 (232/233), bystander at 193 m, energy 256.0 before and 242.5 after; dock1: 1790 / 2038 (247/248), bystander at 190 m, energy 256.0 before and 241.8 after; dock2: 2915 / 3181 (265/266), bystander at 186 m, energy 256.0 before and 240.5 after; dock3: 3935 / 4329 (393/394), bystander at 151 m, energy 256.0 before and 223.0 after | D-01: a target that docks |
| jump | Open space. A trader crosses at 100 m/s, 4,500 m ahead, and calls `exitSystem` 2.5 s after the launch; 18 ships at rest beside the path as above | 4 of 4 | **4 blasts.** Homing: jump0: 4846 / 5256 (409/410), bystander at 206 m, energy 256.0 before and 245.4 after; jump1: 5738 / 6167 (428/429), bystander at 218 m, energy 256.0 before and 247.3 after; jump2: 6706 / 7125 (418/419), bystander at 239 m, energy 256.0 before and 249.4 after; jump3: 7553 / 8087 (533/534), bystander at 227 m, energy 256.0 before and 248.4 after | D-01: a target that jumps |
| far | As `jump`, but the target is moved in one step to 33,000 m from the missile, still valid | 4 of 4 | **0 blasts.** The missile loses the target on the same frame, coasts, and is destroyed plainly at its next think 0.84, 0.74, 1.10, 0.74 s later. Homing: far0: 8567 / 9048 (480/481), bystander at 239 m, energy 256.0 before and 256.0 after; far1: 9752 / 10211 (458/459), bystander at 250 m, energy 256.0 before and 256.0 after; far2: 10929 / 11348 (418/419), bystander at 214 m, energy 256.0 before and 256.0 after; far3: 12038 / 12572 (533/534), bystander at 245 m, energy 256.0 before and 256.0 after | D-02: a target beyond 32,000 m |
| planet | Lave (radius 41,160 m). Launcher and target stand 16 km apart, 432 m above the ground, so the line between them passes through the planet; 9 bystanders placed 150 m outside the expected point of contact and along the path | 3 of 3 | **0 blasts.** End type `hit a planet`, missile's centre 10.3 to 10.4 m above the surface (its radius is 10.5 m). Homing: planet0: 13313 / 13955 (641/642), bystander at 166 m, energy 256.0 before and 256.0 after; planet1: 14426 / 15210 (783/784), bystander at 178 m, energy 256.0 before and 256.0 after; planet2: 15742 / 16452 (709/710), bystander at 167 m, energy 256.0 before and 256.0 after. Every nearest bystander alive before and after | D-02: contact with the planet |
| sun | Lave's sun (radius 84,449 m), the same scene at 209 m | 3 of 3 | **0 blasts.** End type `hit a sun`, 10.4 to 10.5 m above the surface. Homing: sun0: 16968 / 17666 (697/698), bystander at 169 m, energy 256.0 before and 256.0 after; sun1: 18218 / 18862 (643/644), bystander at 166 m, energy 256.0 before and 256.0 after; sun2: 19324 / 20114 (789/790), bystander at 180 m, energy 256.0 before and 256.0 after. Every nearest bystander alive before and after; its temperature rose from 0.23 to 0.27 of the limit, so neither place nor energy had to be changed | D-02: contact with the sun |
| volley | 36 pirates (Cobra Mk III) in fights 60 km apart, each against a healed Anaconda at 6 km that stays at rest; energy held every frame at 75, 50 or 25 % of the maximum; 2, 3 or 4 missiles carried, 4 ships each; 75 s of fight, lasers firing | 3 of 3 runs, 108 ships | **At 75 %: 0 launches** (36 ships, 75 s each). **At 50 %: 72 launches**; every ship fired all its missiles but one (1 of 2, 2 of 3, 3 of 4) and kept the last. **At 25 %: 108 launches**; every ship emptied its rack. Same counts in each run (0, 24, 36). Mean wait before a shot without a load time, by missiles left before it: at 50 %, 1.41 s with 4, 1.87 s with 3, 4.07 s with 2 (longest 12.7 s); at 25 %, 0.03 to 0.14 s (longest 0.48 s). Pilots with accuracy 0 or more had a load time of 2 s: their next shots came 2.0 to 2.7 s apart at 25 % | Phase 38: launch rate and volley |
| lock | The player at rest locks a ship, once with an armed missile and once with the ident system; then the ship is lost. Two cases for each way and each system | 28 of 28 cases | With an armed missile: **destroyed**, target gone two frames later, no message; **removed**, the same; **jumped**, gone on the next frame, no message; **docked**, no "Target lost.", and on the next frame the seeker locked what stood in the sights ("Missile locked onto Coriolis Station.", or the navigation buoy when the player had turned away); **moved beyond 25,600 m**, "Target lost." on that frame, target gone on the next. No missile was lost from the rack | Phase 36: lock loss and its message |
| friendly | The player's missile hits an outlaw (bounty 50) with a clean trader 180 m from it, inside the blast; fresh police ship (Viper) at 2.9 to 3.0 km; player 1,180 m from the detonation, bounty 0 | 6 of 6, and 2 with two traders | **Hunter role in all eight slots: `FORGIVE yes`, bounty 0 before and 0 after** (3 of 3), police parameter from null to true. **Role `player-unknown`: `FORGIVE no`, bounty 0 before and 7 after** (3 of 3, reason "seen by police"), parameter null on both sides. **Two clean traders in one blast, hunter role: `yes` for the first, `no` for the second, bounty 0 to 7** (2 of 2). The trader lost 6.8 energy | Phase 38: friendly fire of a blast |

Notes on these runs:

- **What the missile was told when the target docked or jumped.** On the frame of the loss, or the frame after it, the
  range event fired first (`INRANGE`, with no target left), the blast and the end followed in the same frame, and
  `shipTargetLost` came last, with an empty argument, on a missile that was already destroyed. There was no next think.
- **What it was told when the target passed 32,000 m.** `shipTargetLost` with the ship as argument, no range event, then
  the self-destruct behaviour at the next think.
- **Control for planet and sun.** The same two scenes with a blast forced by script at 85 m and 45 m above the surface:
  the nearest living bystander lost 2.6 energy at 394 m and 4.4 energy at 319 m. So the scene does show a blast when
  there is one.
- Those of the nine bystanders whose place fell inside the body died before the launch; none of them is counted.
- **Lost before homing starts (D-02), seen by chance** in the trial run `m3a`: six targets jumped before the missile's
  first think (the wormhole of an earlier case took them). All six missiles destroyed themselves without a range event.
- Not counted: `m3a` (about 6 frames per second, and one shared place whose old wormhole took later targets) and `m3b`
  (in `sun0` the nearest bystander was 562 m away, out of reach). Every end in them agrees with the table.

Notes on the last three rows:

- **All three match the predictions**, the waits within the scatter of so few shots (1.07, 1.6 and 3.2 s were expected at
  50 %).
- **One hit forgiven, not one blast (Phase 38).** The police ship judges every clean ship in a blast on its own. In `m4a`
  and `m4` escorts of the trader stood near the outlaw too: with the hunter role the first clean victim was forgiven,
  the second was not, and the bounty was 7 in all 10 cases. Those two runs do not count for `friendly`; in `m4b` a
  script removed the escorts before the launch. The outlaw itself was never reported.
- **A ship that crosses 25,600 m on its own engine (Phase 36), seen in the same run:** with an armed missile "Target
  lost." on that frame; with the ident system alone the target is dropped without a message. When the player flies away
  from the ship, both print it. Two of two cases each, and the same in `m4a` and `m4`. This is what the source reading
  in the lock-loss todo expects for the ident system.
- **With the ident system** the five ways of the `lock` row gave the same answers as with the armed missile.
- The player's ship script got `shipTargetLost` only with a "Target lost." message, never for a destroyed, removed,
  docked or jumped ship.
- In `m4a` and `m4` the lock cases with a vanished ship ran to their time limit of 40 s because of a slip in the probe
  script; no message came in that time either.

Evidence, relative to the probe directory: script `probes/m3/`, log `out/m3/logs/Latest.log`, events `out/m3.ev`, one line
per case `out/m3-ends.txt` (made by `out/m3-ends.py`). Runner: `P35_ARGS="-detailLevel 0" tool/run.sh m3 probes/m3
steps/done.steps 900`.
For the last three rows: script `probes/m4/`, steps `steps/m4.steps`, logs `out/m4b/logs/Latest.log`,
`out/m4/logs/Latest.log` and `out/m4a/logs/Latest.log`, events `out/m4b.ev`, `out/m4.ev` and `out/m4a.ev`, one line per
case `out/m4b-sum.txt` (made by `out/m4-sum.py`). `m4a` and `m4` ran an earlier state of the same script, without the
removal of the escorts and without the player turning away.

## Verdicts

Verdict dock: confirmed
Verdict jump: confirmed
Verdict far: confirmed
Verdict planet: confirmed
Verdict sun: confirmed

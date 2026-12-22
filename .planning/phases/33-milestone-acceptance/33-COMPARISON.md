# Phase 33: NPC abandonment and escape capsules compared with headless Oolite

Plan 33-07, 2026-12-22. ROADMAP Phase 33 criterion 3; QUAL-16; decisions D-07 and D-08 (`33-CONTEXT.md`).

**Verdict.** On the first judged run every scenario agrees except C3: 30 s after the launch the capsules of
`cobra3-trader` and `python` are 63.0 m and 74.1 m farther from their hulk than Oolite's, over tolerances of
60.6 m and 70.2 m. All 18 random tests agree. The miss traces to one clear port error, a new capsule's initial
destination, fixed in `74933ee8`; the judged measure on that commit agrees in every scenario. The times of the journeys of C5, which no rule judges, differ far beyond chance; both causes are
recorded divergences and Oolite's coarse frames.

## Method

- **Thresholds.** `tests/measure/abandonment-thresholds.ts`, committed in `e65857f9` (plan 33-01) before any
  probe existed, pinned in `tests/guards/frozen-harness.test.ts` (`779a9250…`). It has no other commit: the
  correction route was not used. Every verdict below comes from its functions.
- **Instruments.** Eight files, frozen at `551c380e` (33-RUNS.md, "Instruments", with their hashes). The hash
  check printed OK for all eight before each judged session and run, and again before the verdicts were
  written. No defect was found in one, so the instrument rule was not used.
- **Oolite side.** 1.93.1-255 in the reference container, image `sha256:6429198e1979`, source at the pin
  `7437f22`. Three sessions of type A (`a1` to `a3`: C0 to C4, C6) and ten of type B (`b01` to `b10`: C5), all
  valid at the first attempt, none void. Fixture `tests/fixtures/oolite-reference/abandonment.json`
  (`0c437867`, plan 33-05), committed and pinned before any judged Wegolite run.
- **Wegolite side.** `tests/measure/abandonment.measure.ts` at commit `5e29c36b` on the remote test machine:
  epochs 101 to 103 for C0 to C4 and C6, 111 to 120 for C5, no replacement epoch used. Two runs, all 222
  output lines identical. The tables show this run. After the fix the whole measure ran once more, at `74933ee8`
  ("After the fix").
- **Windows.** C1 one second, C3 30 s, C4 40 s, C5 up to 1,200 s, C6 60 s.
- **Confirmation.** None: no random test missed.
- **Diagnosis.** After the verdicts, one more Oolite session with a probe of its own (a trace per frame) and
  scratch runs of Wegolite's code. They are no sample and changed no number of the tables. The session is `diag-trace-1`, beside the judged ones.

## Results

| Case | What | Oolite | Wegolite | Rule | Verdict |
|---|---|---|---|---|---|
| C0 | `cobra3-trader` carries a pod (0.95) | 288 of 300 | 284 of 300 | equal shares | agrees |
| C0 | `cobra3-pirate` (0.85) | 266 of 300 | 263 of 300 | equal shares | agrees |
| C0 | `python` (0.75) | 216 of 300 | 226 of 300 | equal shares | agrees |
| C0 | `ferdelance` (0.25) | 71 of 300 | 82 of 300 | equal shares | agrees |
| C0 | `viper` (1) | 300 of 300 | 300 of 300 | exactly 300 | agrees |
| C0 | `adder` (0) | 0 of 300 | 0 of 300 | exactly 0 | agrees |
| C1a | launches below an eighth of the energy | 368 of 1,440 | 359 of 1,440 | each in 318 to 403, equal shares | agrees |
| C1b | launches below 64 and twice the hit | 114 of 480 | 130 of 480 | each in 96 to 145, equal shares | agrees |
| C1c | control: above the eighth | 0 of 300 | 0 of 300 | exactly 0 | agrees |
| C1c | control: above 64 | 0 of 300 | 0 of 300 | exactly 0 | agrees |
| C1c | control: no pod | 0 of 300 | 0 of 300 | exactly 0 | agrees |
| C2 | launch of `viper`, worst capsule and recoil error | 0 of 60 outside, 0.928 and 0.0169 m/s | 0 of 60 outside, 0.928 and 0.0169 m/s | none outside | agrees |
| C2 | `cobra3-trader` | 0 of 60 outside, 0.961 and 0.0028 m/s | 0 of 60 outside, 0.962 and 0.0028 m/s | none outside | agrees |
| C2 | `python` | 0 of 60 outside, 0.952 and 0.0022 m/s | 0 of 60 outside, 0.887 and 0.0021 m/s | none outside | agrees |
| C3 | the first 30 seconds of flight | see the next table | see the next table | difference of means | **differs** (2 of 24 rows) |
| C4 | N: station, planet, none | 53, 49, 0 | 53, 49, 0 | station in 38 to 64, equal shares, none 0 | agrees |
| C4 | W0: station, planet, none | 48, 54, 0 | 55, 47, 0 | the same | agrees |
| C4 | P: station, planet, none | 30, 0, 0 | 30, 0, 0 | exactly 30 station | agrees |
| C5 | station capsules docked | 10 of 10 | 10 of 10 | equal shares | agrees |
| C5 | planet capsules landed | 30 of 30 | 30 of 30 | equal shares | agrees |
| C6 | `viper` hulks: state, explosion | 21 of 21 as `HULK_STATE`, at 10.09 to 10.14 s | 21 of 21, at 10.000 s | state equal, 10 s to 10 s and one frame | agrees |
| C6 | `cobra3-trader` hulks | 21 of 21 as `HULK_STATE`, alive at 60 s | 21 of 21, alive at 60 s | state equal, alive | agrees |
| C7 | capsules in natural traffic of 300 s | 2 in 20 runs | 3 in 10 runs | none | reading (the rates agree) |

### C3: distance from the hulk

Means of 60 capsules a side. The difference is Wegolite's mean minus Oolite's.

| Case | Row | Oolite | Wegolite | Difference / tolerance | Verdict |
|---|---|---|---|---|---|
| C3 | `viper` at 5 s | 345.5 m | 364.3 m | 18.9 / 48.4 m | agrees |
| C3 | `viper` at 10 s | 527.6 m | 535.0 m | 7.4 / 52.0 m | agrees |
| C3 | `viper` at 20 s | 942.3 m | 976.3 m | 34.0 / 60.3 m | agrees |
| C3 | `viper` at 30 s | 1,417.1 m | 1,456.1 m | 39.0 / 69.8 m | agrees |
| C3 | `cobra3-trader` at 5 s | 352.3 m | 353.6 m | 1.2 / 41.8 m | agrees |
| C3 | `cobra3-trader` at 10 s | 471.2 m | 470.5 m | -0.7 / 44.2 m | agrees |
| C3 | `cobra3-trader` at 20 s | 830.0 m | 881.3 m | 51.3 / 51.4 m | agrees |
| C3 | `cobra3-trader` at 30 s | 1,290.4 m | 1,353.4 m | 63.0 / 60.6 m | **differs** |
| C3 | `python` at 5 s | 387.4 m | 394.5 m | 7.1 / 50.9 m | agrees |
| C3 | `python` at 10 s | 542.1 m | 533.6 m | -8.4 / 54.0 m | agrees |
| C3 | `python` at 20 s | 896.2 m | 951.8 m | 55.7 / 61.1 m | agrees |
| C3 | `python` at 30 s | 1,349.7 m | 1,423.9 m | 74.1 / 70.2 m | **differs** |

The other twelve rows are the speeds: 50.000 m/s on both sides in each, tolerance 1.000 m/s, agrees.

`delayReading`, the delay from launch to the first choice (a reading, no verdict; `s` = 0.1779 s):

| Hull | Oolite | Wegolite | `d` | Value of a faithful port (1.5 x `s`) | Reading |
|---|---|---|---|---|---|
| `viper` | 0.775 s | 0.479 s | 0.296 s | 0.267 s | within |
| `cobra3-trader` | 0.715 s | 0.553 s | 0.162 s | 0.267 s | within |
| `python` | 0.816 s | 0.486 s | 0.330 s | 0.267 s | within |

### The random tests as a family

There are 18: C0 four, C1a three, C1b three, N three, W0 three, C5 two. A perfect port misses at least one
with about 14.1 % if the samples are independent, and with at most 16.7 % if they are not. None missed, so
there was nothing to confirm.

## The C3 miss

**The first number that differs** is the capsule's destination in its first update: the witchpoint, 0,0,0, in
Oolite, and the point where it was launched in Wegolite.

- Oolite: `launchPodWithCrew:` makes a new ship and hands it to `dumpItem:` (`ShipEntity.m:2047-2072`,
  `:10903-10990`). Neither sets `_destination` (`ShipEntity.h:192`), nor does `initWithKey:definition:`
  (`ShipEntity.m:190`), so it is the zero vector of a new object. In the trace all 30 capsules read
  `destination` 0,0,0 after the launch, and 27 kept it until their second think; the other three were dodging
  their hulk by then, which writes a point of its own.
- Wegolite: `spawnEntity` sets `nav.destination` to the spawn position (`src/sim/world/world.ts:1206-1210`),
  and `spawnCapsule` left it so until `74933ee8`.

**Why it matters.** When the shuttle AI chooses a body, that entry only stores the choice, flies to the
destination the ship already has, and thinks again a second later (`oolite-shuttleAI.js`, last entry,
`reconsider: 1`; `oolite-priorityai.js:4269-4316`, `:2727`). So for one second Oolite's capsule rolls toward
the witchpoint and Wegolite's toward its launch point, behind it. Wegolite's capsule happens to roll the right way for
the turn that follows and is on course 1 to 2 s sooner. The mean cosine between the nose and the direction to the
station shows it:

| Hull | Time | Oolite (trace, 10 capsules) | Wegolite | Wegolite with destination 0,0,0 |
|---|---|---|---|---|
| `cobra3-trader` | 3 s | -0.43 | -0.11 | -0.38 |
| `cobra3-trader` | 5 s | 0.07 | 0.77 | 0.19 |
| `cobra3-trader` | 6 s | 0.50 | 0.95 | 0.59 |
| `python` | 5 s | -0.17 | 0.76 | -0.07 |
| `python` | 6 s | 0.24 | 0.94 | 0.39 |

The two games are level again at 8 to 10 s, but the capsule that turned sooner is farther along its course, and the
distance to the hulk shows that only once it flies away from it.

**Proof.** A scratch copy of the staging gave the same numbers as the judged run (1,353.382 m and
1,423.856 m). With only the capsules' initial destination set to 0,0,0 it gave, Wegolite minus Oolite:

| Hull | 5 s | 10 s | 20 s | 30 s |
|---|---|---|---|---|
| `viper` | 22.8 m | 19.4 m | 24.1 m | 21.2 m |
| `cobra3-trader` | 15.9 m | 11.6 m | 14.1 m | 10.7 m |
| `python` | 20.3 m | 15.7 m | 22.9 m | 20.9 m |

The gap no longer grows. What is left is a constant 11 to 24 m, which the thresholds file expects: the later
first choice at 50 m/s (8 to 17 m, `d` above) and up to 9 m from the coarse steps.

**Ruled out** by the trace and the source: the launch attitude (the forward and up vectors are equal), the
braking, the roll and pitch limits and their ramps, `trackDestination`, and the frame step beyond the constant
above.

**Class (D-08): a clear port error.** The entry conditions of Task 3 hold:

1. The miss is deterministic: C3 is an exact rule, and both runs gave the same numbers.
2. The cause is one Wegolite block, the destination that a new capsule starts with, and it contradicts Oolite's
   `ShipEntity.h:192` with `ShipEntity.m:2047-2072`.
3. The fix stays in `src/sim/world/capsule.ts`, the one spawn primitive of every capsule, and needs no new
   state field: `nav.destination` exists. (Narrowed the same day, `a81d9e29`: the write moved to `abandonShip`,
   `src/sim/world/abandon.ts`, because a capsule relaunched from a hold must not get it, 33-REVIEW.md, WR-01.)

The same default holds for every other ship of Wegolite. Only escape capsules fly the shuttle AI, so the fix is
limited to them; the rest is the todo
[new ship destination default](../../todos/pending/2026-12-22-new-ship-destination-default.md).

## After the fix

`74933ee8` gives a new escape capsule the witchpoint as its destination. The whole judged measure ran again on that
commit: the same epochs, the same Oolite samples, all eight hashes OK before and after (33-RUNS.md, run "judged 3"), and once more on `a81d9e29`, which narrowed the fix
to newly launched capsules, with the same 222 lines ("judged 4").
Of the 222 output lines, only the twelve distances of C3 changed; every scenario agrees.

| Row of C3 | Oolite | Wegolite before | Difference before | Wegolite after | Difference after | Tolerance | Verdict after |
|---|---|---|---|---|---|---|---|
| `viper` at 5 s | 345.5 m | 364.3 m | 18.9 m | 368.2 m | 22.8 m | 48.4 m | agrees |
| `viper` at 10 s | 527.6 m | 535.0 m | 7.4 m | 547.0 m | 19.4 m | 52.0 m | agrees |
| `viper` at 20 s | 942.3 m | 976.3 m | 34.0 m | 966.4 m | 24.1 m | 60.3 m | agrees |
| `viper` at 30 s | 1,417.1 m | 1,456.1 m | 39.0 m | 1,438.3 m | 21.2 m | 69.8 m | agrees |
| `cobra3-trader` at 5 s | 352.3 m | 353.6 m | 1.2 m | 368.2 m | 15.9 m | 41.8 m | agrees |
| `cobra3-trader` at 10 s | 471.2 m | 470.5 m | -0.7 m | 482.8 m | 11.6 m | 44.2 m | agrees |
| `cobra3-trader` at 20 s | 830.0 m | 881.3 m | 51.3 m | 844.1 m | 14.1 m | 51.4 m | agrees |
| `cobra3-trader` at 30 s | 1,290.4 m | 1,353.4 m | 63.0 m | 1,301.1 m | 10.7 m | 60.6 m | agrees |
| `python` at 5 s | 387.4 m | 394.5 m | 7.1 m | 407.7 m | 20.3 m | 50.9 m | agrees |
| `python` at 10 s | 542.1 m | 533.6 m | -8.4 m | 557.8 m | 15.7 m | 54.0 m | agrees |
| `python` at 20 s | 896.2 m | 951.8 m | 55.7 m | 919.1 m | 22.9 m | 61.1 m | agrees |
| `python` at 30 s | 1,349.7 m | 1,423.9 m | 74.1 m | 1,370.6 m | 20.9 m | 70.2 m | agrees |

The differences at 5 s and 10 s grew a little. Before the fix two effects partly cancelled there: Wegolite's turn was
too early, and Oolite's first choice comes later in its coarse frames.

## The journey times of C5 (a reading, judged by no rule)

C5 asks whether a capsule arrives, and all 80 did. The times from the move, in seconds:

| Case | Oolite | Wegolite | Class |
|---|---|---|---|
| C5, planet capsules landed | 184.5 to 193.8, mean 188.7 | 81.8 to 82.7, mean 82.3 | recorded divergence E-273 and Oolite's coarse frames |
| C5, station capsules docked | 259.3 to 333.8, mean 276.1 | 99.6 to 103.5, mean 102.0 | recorded divergence E-265 (D-01) |

**The landing time.** Both capsules fly alike to a stop 100 m above the surface, after about 67 s.

- Oolite reads "turned away from the planet" from the squared cosine (`ShipEntity.m:9581-9582`, `:4987-4995`).
  A capsule nosed at the planet passes that test too. So it cuts its thrust and backs away from the planet, at
  11.4 m/s in the trace, up to 41,864 m from the centre (about 700 m above the surface). When its half turn is
  over it pushes itself the other way and comes down.
- Wegolite backs a ship in only when its nose also points away from the planet (`land.ts`, `nosePointsAway`).
  That is the owner's decision of 2026-12-06, FIDELITY E-273.
- The half turn itself is slower in Oolite's container. On the axis the pitch rate is limited to
  `0.008 / delta_t` (`ShipEntity.m:9516-9518`, `:9556-9557`): 0.045 rad/s at a step of 0.178 s, as the trace
  shows, against 0.0625 rad/s at 1/120 s. Wegolite has the same lines.

Wegolite's own landing code, run alone from the stop:

| Condition of E-273 | Step | Down after | Highest point |
|---|---|---|---|
| as it is | 1/120 s | 14.8 s | 41,260 m |
| removed | 1/120 s | 88.8 s | 41,573 m |
| removed | 0.1779 s | 121.0 s | 41,876 m |

The 67.4 s to the stop and 121.0 s make 188.4 s, Oolite's mean. So about 74 s of the 106 s are E-273 and about
32 s are the frame step. Neither is a port error. Todo:
[capsule landing time](../../todos/pending/2026-12-22-capsule-landing-time-differs-from-oolite.md).

**The docking time.** Oolite sends every ship first to a holding lane beside the axis and then along the off-axis
stages (`DockEntity.m:405-416`, corridor stages i = 8 to 6): its capsule flies out from 3,000 m to about 4,340 m
with `APPROACH_COORDINATES` and then comes in. Wegolite's stand-in dock has no queue and starts on the axis at
i = 5 (`src/sim/world/departure.ts:490`). That is D-01, known before the run and recorded as E-265 (E-343 for the
missing queue). Todo:
[faithful station queue](../../todos/pending/2026-12-13-world-13-faithful-station-queue.md).

## Differences known before the run

- No docking queue and no holding lanes: D-01, E-265, E-343. The contract therefore puts the station capsule on the
  dock's side (D-02). A capsule that comes from behind the station can hit it in Wegolite, which C5 does not
  test: todo [approach from behind](../../todos/pending/2026-12-21-stand-in-dock-approach-from-behind.md).
- Oolite ran at 0.178 s a frame on average, at most 0.25 s; Wegolite steps at 1/120 s. C3 and C6 allow for it.

## What the comparison cannot see

- 1,440 rolls against 1,440 at one quarter show a difference from 62 launches on (4.3 points), 480 from 37 on
  (7.7 points), 102 capsules against 102 at one half from 19 on (18.6 points).
- C5 flags 5 of 10 against 10 of 10 and 24 of 30 against 30 of 30, and accepts 6 of 10 and 25 of 30. It finds a
  broken journey, not a slow one: the times above passed it.
- C7 rests on five capsules in all.
- Everything was staged at Lave, in one attitude, without traffic.

## Established divergences

Every "differs" that no fix has removed, with its source lines, numbers and todo. This is the one current list;
a later run of the judged measure updates it in the commit that adds its results.

None on the current code.

- Removed by `74933ee8` (plan 33-07, Task 3): C3, distance at 30 s for `cobra3-trader` (Oolite 1,290.4 m, Wegolite
  1,353.4 m, tolerance 60.6 m) and `python` (1,349.7 m, 1,423.9 m, tolerance 70.2 m); `ShipEntity.h:192` and
  `ShipEntity.m:2047-2072` against `src/sim/world/world.ts:1206-1210`. Now 1,301.1 m and 1,370.6 m, which agrees.

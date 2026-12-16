# Phase 29: the soak's four class-5 kills

**Date:** 2026-12-16. **Question:** `29-RESEARCH.md` open question 4 and assumption A6: do Oolite's followers also fly into the planet after their leader has landed?
**Evidence (outside the repository):** `/home/opencode/oolite-probes/phase-29-followers/` (`PREDICTION.txt` with its dated addenda, `runs/run3` to `run5`, `wegolite-groups/`, `wegolite-soak/`, `analyse.py`). The orchestrator ran `analyse.py` again over the same logs and got the numbers below.

## Answer

Yes, at the same overall rate. The same scenario ran in unmodified headless Oolite and in Wegolite: a Cobra pirate with a Krait, a Mamba and a Sidewinder on the pirate AI, sent home to the planet of `g0-s166`. Reading rule and prediction were written before the runs.

| Followers destroyed by the planet | Oolite, unmodified | Wegolite, as shipped | Fisher p |
|---|---|---|---|
| Start 12 km up | 45/144 = 0.31 | 92/282 = 0.33 | 0.83 |
| Start 30 km up | 50/135 = 0.37 | 51/135 = 0.38 | 1.00 |
| Both | 95/279 = 0.34 | 143/417 = 0.34 | 1.00 |

Control: all 36 ships sent into the planet in Oolite died with "hit a planet". The totals exclude an overall difference above about 7 percentage points, not a smaller one. One split made after the data were seen differs: of the followers still there once the leader is gone, 51/273 die in ours and 24/202 in Oolite; the likely reason is that our lander is gone about 36 s sooner (E-273), which a further run supported and did not prove.

## The four kills

Both soak worlds were reproduced with their hashes. All four ships were followers in `FLY_TO_DESTINATION` whose leader had landed and been removed. The follow point lies ten seconds of flight ahead of the leader's nose, so with a nose-down leader near the ground it is at or below the surface; a follower reconsiders only about every 15 s.

| World | Ship | Leader removed | Died | What it did |
|---|---|---|---|---|
| `07a5056e` | 209 krait | 263,272 | 263,946 | sent to a point far above, sped up to 300 m/s before its nose had come up |
| `07a5056e` | 205 sidewinder | 363,833 | 364,100 | new leader 206, follow point 749 m below the surface |
| `e233cb53` | 204 mamba | 360,825 | 361,079 | new leader 206, sank from 80 m to 44 m at 208 m/s |
| `e233cb53` | 205 sidewinder | 360,825 | 363,481 | stood at 134 m, then got a follow point 478 m below the surface |

## Two other differences from Oolite, found on the way

1. **`approachingPlanetSurface`.** Wegolite posts this AI event and its priority AI answers it. In Oolite the engine sends `shipApproachingPlanetSurface` (`ShipEntity.m:6685`) while the script registers `approachingPlanetSurface` (`oolite-priorityai.js:4890`), so the handler never runs: 250 engine events, 0 calls measured. It does not cause the kills (157/417 without the event against 143/417 with it, p = 0.35). E-273 describes the event as Oolite's. Todo `2026-12-16-approaching-planet-surface-event`.
2. **A lander that has to dodge another ship.** In the scenario 29 of our 139 leaders hit the planet in `AVOID_COLLISION` with the landing only saved, and a 30th in the tick its dodge began (the log shows its behaviour of the tick before); in Oolite none of 139 did (93 in the unmodified arm), because a lander there keeps its thrust at 0 for good (`ShipEntity.m:4991`). The soak shows none (13 of 13 landers landed); the scenario is denser than real traffic. D-01 says that such a ship "dies on contact, as in Oolite": the rule is Oolite's, the outcome is not. The owner decided on 2026-12-16 that the planet spares such a ship (D-01a).

## Traffic seed `g0-s219` epoch 6

Explained: one drifting cargo barrel (entity 206) touches the planet at tick 21,521. With the contact skipped for that barrel alone the run gives Phase 27's values again (peak 117, hash `80b74081`).

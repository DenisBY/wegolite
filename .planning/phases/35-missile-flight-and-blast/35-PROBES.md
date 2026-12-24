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

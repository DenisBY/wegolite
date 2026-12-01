# Phase 23: Priority AI, Traders and Pirates - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-12-01
**Phase:** 23-priority-ai-traders-and-pirates
**Areas discussed:** Departures and launches, Debris and the entity cap, HUD messages, Phase boundaries

The discussion was held in Russian; options and answers are translated here.

---

## Departures and launches

| Option | Description | Selected |
|--------|-------------|----------|
| Flies into the slot | Aligns on the slot axis, matches the station's roll, flies in, removed when 90 % inside (Oolite's `pullInShipIfPermitted`) | ✓ |
| Vanishes at the dock mouth | Flies to a point in front of the slot and disappears; simplest, research's suggestion; a FIDELITY row | |

| Option | Description | Selected |
|--------|-------------|----------|
| Jump where the AI decides | As Oolite: leaves the station vicinity, waits for escorts, jumps where not mass-locked; WORLD-09 and criterion 2 drop "at the witchpoint" | ✓ |
| Only at the witchpoint | As the requirement reads now; diverges from Oolite's trees and breaks trace matching | |

| Option | Description | Selected |
|--------|-------------|----------|
| Land as Oolite | Turns tail, backs into the planet, removed when wholly inside the sphere; no planet collision needed | ✓ |
| Vanish at an altitude | Simpler, a divergence with a FIDELITY row | |

| Option | Description | Selected |
|--------|-------------|----------|
| Launch from inside the slot | Appears inside, flies out along the axis with the station's roll; waits while the slot is occupied | ✓ |
| Launch in front of the dock mouth | Appears outside, already moving; a FIDELITY row | |

**User's choice:** all four recommended options.

---

## Debris and the entity cap

| Option | Description | Selected |
|--------|-------------|----------|
| Measure first | Pods never expire (Oolite); a long anarchy soak with fights before goldens; raise to 512 without asking if the peak reaches about 200 of 256 and the per-tick budget holds | ✓ |
| 512 now | Raise now for Phases 25/26 headroom; costs collision checks, bounds and snapshot review | |
| Old pods expire | Lifetime or oldest-first removal; diverges from Oolite, and Phase 24 collects these pods | |

| Option | Description | Selected |
|--------|-------------|----------|
| Port E-150 | A burnt-out wreck explodes with momentum, no kill credit, before fight goldens | ✓ |
| Keep E-150 divergence | The wreck just disappears | |

| Option | Description | Selected |
|--------|-------------|----------|
| Keep E-147 divergence | The launch is scripted (E-113); a push could drive the player into the slot walls; reviewer models check the reason | ✓ |
| Port E-147 | Push the launching player; rework the scripted launch | |

| Option | Description | Selected |
|--------|-------------|----------|
| New fields inside v5 as an amendment | Pristine-omit, parser widens only, Key Decisions row; the save bump stays in Phase 24 | ✓ |
| Ask the owner first | Any new snapshot field stops the plan | |

**User's choice:** all four recommended options.

---

## HUD messages

| Option | Description | Selected |
|--------|-------------|----------|
| As Oolite, then measure | Port the `communicate` throttle, scanner range and 4.5 s display; count messages per minute in the largest anarchy; return with numbers only on a real flood | ✓ |
| Own cap now | Extra limit on HUD messages; a divergence | |

| Option | Description | Selected |
|--------|-------------|----------|
| Comm log later | New UI, not needed by the AI; todo and FIDELITY row | ✓ |
| Comm log in this phase | Port it with comms; the phase grows | |

**User's choice:** both recommended options.
**Notes:** Checking the code showed the roadmap's "single 4 s FIFO" (M9) is out of date: the message area already has Oolite's ten rows.

---

## Phase boundaries

| Option | Description | Selected |
|--------|-------------|----------|
| Move exhaust plumes out | Off Phase 23's implied work; the todo stays | ✓ |
| Keep plumes in Phase 23 | A separate plan at the end with a draw-call measurement | |

| Option | Description | Selected |
|--------|-------------|----------|
| NPC jump rings later, with the tunnel | Stays in its todo; this phase emits the sim event; a FIDELITY row meanwhile | ✓ |
| NPC rings in Phase 23 | A small render plan; the player's tunnel later | |

| Option | Description | Selected |
|--------|-------------|----------|
| Narrow `shipTargetLost` as Oolite | Killer told only if the victim was its primary target, others one update later; owner approves editing Phase 15 criterion 1 | ✓ |
| Keep as is | Every handler must tolerate a duplicate; a FIDELITY row | |

| Option | Description | Selected |
|--------|-------------|----------|
| Planner decides the split | After research sizes it; a 23.1 split updates the roadmap in the same change | ✓ |
| Split now | 23: engine, traders, escorts, stand-in; 23.1: pirates, ordinary-play fire, aft lasers, injectors | |
| One phase | Never split | |

**User's choice:** all four recommended options.

---

## Claude's Discretion

- Stand-in distances, slot-axis approach geometry and roll matching.
- Which requested behaviours become recorded cuts (default: port everything the trees reach; cut only what needs a
  system outside v2.4).
- The plan split inside the fixed first plan; the "traffic on, AI off" flag; per-tick cost measurement; escort release.
- Test, golden and re-pin questions go to the three-model consensus.

## Deferred Ideas

- The player following an NPC's wormhole.
- Oolite's comm log window.
- Engine exhaust plumes; NPC jump rings and flash (existing todos).

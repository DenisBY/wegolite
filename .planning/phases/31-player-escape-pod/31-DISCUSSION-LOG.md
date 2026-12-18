# Phase 31: Player Escape Pod - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-12-18
**Phase:** 31-player-escape-pod
**Areas discussed:** The abandoned ship, The 10 s ride, Rescue and the station, The key and the purchase

The questions were asked in Russian and are translated here.

---

## The abandoned ship

Fact checked before asking: in Oolite the doppelganger explodes in the frame of `enterDock:`, and `breakPatternHide` (`Universe.m:3514-3518`) hides the scene while docking, so the explosion is never seen. Wegolite has no docking tunnel.

| Option | Description | Selected |
|--------|-------------|----------|
| Vanishes with the system (recommended) | Station screen at 10 s, as an ordinary docking; the player sees what Oolite shows | |
| Visible explosion, then the station | The ship explodes ahead at 10 s, the explosion is shown, then the station; divergence | ✓ |

| Option | Description | Selected |
|--------|-------------|----------|
| Eject without a copy (recommended) | Traffic off: everything works without the drifting ship, as Oolite's nil-safe branch | ✓ |
| Always load the model | Prefetch the ship model for the traffic-off bundle too | |

| Option | Description | Selected |
|--------|-------------|----------|
| ~1.5 s (recommended) | Flash and the start of the cloud | |
| Until the explosion fades | Length from the explosion effect (about 2-3 s, top-up research gives the number) | ✓ |

**User's choice:** visible explosion, shown until it fades; eject without a doppelganger when traffic is off.

---

## The 10 s ride

| Option | Description | Selected |
|--------|-------------|----------|
| Allow pause (recommended) | A browser tab can be left at any time; the ride waits; FIDELITY row | ✓ |
| No pause, as in Oolite | P does nothing in the pod | |

| Option | Description | Selected |
|--------|-------------|----------|
| As in Oolite (recommended) | HUD hidden, messages shown, forward view | ✓ |
| Keep the HUD | Gauges visible; divergence | |

| Option | Description | Selected |
|--------|-------------|----------|
| Beam passes through (recommended) | The pod is not a shot target; FIDELITY row | ✓ |
| Beam stops without harm | Exactly Oolite; needs the capsule's shape for hits | |

**User's choice:** all three recommendations.

---

## Rescue and the station

Fact checked before asking: Oolite applies the clock adjustment gradually (`PlayerEntity.m:3110-3134`), 32 h per second above one day and 2 h per second below, so most of it lands during the ride.

| Option | Description | Selected |
|--------|-------------|----------|
| At once on docking (recommended) | Whole jump on the rescue tick; docking-computer precedent | ✓ |
| Gradually, as in Oolite | Needs a new "remaining adjustment" state | |

| Option | Description | Selected |
|--------|-------------|----------|
| One newcomer line (recommended) | E.g. "Rescued after N days. Cargo and escape pod lost."; FIDELITY row | ✓ |
| Nothing, as in Oolite | Only "Escape sequence active." at the eject | |

| Option | Description | Selected |
|--------|-------------|----------|
| Keep, as in Oolite (recommended) | Only the hold's cargo pods are lost | ✓ |
| Lose everything | Simpler to explain; divergence | |

**User's choice:** all three recommendations.

---

## The key and the purchase

| Option | Description | Selected |
|--------|-------------|----------|
| Silent, as in Oolite (recommended) | The key does nothing without a pod | |
| A "No escape pod" line | Tells a newcomer why nothing happened; divergence | ✓ |

| Option | Description | Selected |
|--------|-------------|----------|
| As in Oolite (recommended) | Double press within 0.2 s, flight views only, not paused | ✓ |
| Confirmation | Ask "eject?" after the double press; divergence | |

| Option | Description | Selected |
|--------|-------------|----------|
| On the double press, two texts (recommended) | "No escape pod fitted." / "Escape pod damaged." | ✓ |
| On the double press, one text | "No working escape pod." | |
| On any press | Even a single Escape prints the line | |

**User's choice:** a refusal line on the double press, two texts; the double press itself as in Oolite.

---

## Claude's Discretion

- F3 position (after Fuel Scoops), refusal while launching, the leave prompt during the ride, the pod's body radius, "Fuel scoop active." in the pod, the rescue timing without a doppelganger, file names and the plan split.

## Deferred Ideas

None.

## Todo triage

64 pending todos read. Folded: `2026-12-13-unused-save-controller-economy-probe-dep.md` (FOUND-22), `2026-12-16-laser-shot-survives-docking.md` (its condition fires on the docked-arm change). All others can wait (reasons in CONTEXT.md, Reviewed Todos).

# Phase 24: Loot, Scooping and Jettison - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-12-06
**Phase:** 24-loot-scooping-and-jettison
**Areas discussed:** Hold in flight, Jettison keys, Pods and the jump (D-08), What the player sees of the hold

The discussion was held in Russian; the options are translated here.

---

## Hold in flight

| Option | Description | Selected |
|--------|-------------|----------|
| As in Oolite (recommended) | At launch the whole manifest becomes pods (1 t; kg/g goods in 1000-unit pods with a safe of up to 499); a scooped pod goes first in the eject queue; any cargo can be jettisoned; capacity counts pods; docking merges; the in-flight save keeps the full pod list | ✓ |
| Pods only for scooped cargo | Bought cargo stays an ordinary hold, only scooped pods are a separate list; simpler but a divergence, and it leaves unclear what is dumped for a pirate | |
| Merge into the hold at scoop time | Research option D7(b), already rejected by the owner in D7 | |

**User's choice:** As in Oolite.
**Notes:** Pod order, the safe, the hyperspace jump and the save follow Oolite (stated, accepted).

## Jettison keys

| Option | Description | Selected |
|--------|-------------|----------|
| Shift+D and Shift+R (recommended) | As in Oolite: jettison and rotate the next commodity; rebindable; no clash with R (ident) | ✓ |
| Shift+D only | Minimum; the commodity cannot be chosen; divergence row | |
| Another jettison key | For example J, but J is the torus | |

| Option | Description | Selected |
|--------|-------------|----------|
| As in Oolite, no protection (recommended) | Shift is hard to press by accident; in a fight an extra press gets in the way | |
| Confirm the first jettison | The first press only asks, the second jettisons; divergence row | ✓ |

| Option | Description | Selected |
|--------|-------------|----------|
| Oolite texts as they are (recommended) | Checked for newcomer clarity at planning; any change gets a FIDELITY row | ✓ |
| Rewrite more clearly | For example "Jettisoned: Food (1 t)" | |

| Option | Description | Selected |
|--------|-------------|----------|
| After a pause (recommended) | Once confirmed, jettison works at once while jettisons are at most 10 s apart; after a longer pause, confirm again | ✓ |
| Once per flight | Only the first jettison after launch | |
| Every pod | Every jettison confirmed; 10 presses for 5 pods | |

**User's choice:** Shift+D and Shift+R; a confirmation that re-arms after a 10 s pause; Oolite texts.
**Notes:** Oolite facts stated and accepted: a held key dumps one pod per 0.5 s, the torus refuses jettison.

## Pods and the jump (D-08)

| Option | Description | Selected |
|--------|-------------|----------|
| As in Oolite (recommended) | Pods (~10 m) and plates (~5 m) block a completing jump by the mass rule; E-22 and the todo close | ✓ |
| Keep as is | Pods and plates never block; the divergence stays with a reason | |

**User's choice:** As in Oolite.

## What the player sees of the hold

| Option | Description | Selected |
|--------|-------------|----------|
| HUD messages only (recommended) | Scoop, rotate and hold-full messages; full list after docking; in-flight F5 deferred | |
| Add the F5 screen in flight | Read-only cargo list with all pods, as in Oolite; a new flight screen | ✓ |

| Option | Description | Selected |
|--------|-------------|----------|
| The same F5, world running (recommended) | Both pages; Condition shows the live alert; manifest merges pods; not paused, as in Oolite and the in-flight F6 | ✓ |
| Cargo list only | One page; divergence | |
| F5 pauses the game | Divergence row | |

**User's choice:** The same two-page F5 in flight, with the world running.

## Purchase price on F5 (raised by the owner mid-discussion)

| Option | Description | Selected |
|--------|-------------|----------|
| Separate task after Phase 24 (recommended) | Recorded in the cost-basis todo; a later save bump is acceptable in the alpha | ✓ |
| Include in Phase 24 | Field in v6, pods marked bought or scooped, F5 shows the average price paid | |
| Field in v6 only, display later | Tracked from Phase 24, shown later | |

**User's choice:** Separate task after Phase 24.

## Claude's Discretion

The tractor constants and scoop geometry, the eject physics and its RNG stream, the NPC hold model once NPCs dump and
scoop (Phase 23 D-15 tripwire), where the confirmation state lives, the met-demand break-off, scanner pods, F3 listing,
the draw-call re-measure, docking merge edge cases and the determinism scenario: research first, model consensus where
disputed.

## Deferred Ideas

- The purchase price per commodity on F5, counting only bought cargo: after Phase 24
  (`2026-11-11-cargo-purchase-cost-basis-tracking.md`).

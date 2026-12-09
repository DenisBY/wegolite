# Quick Task 261209-mow: Port Oolite's escort release at docking - Context

**Gathered:** 2026-12-09
**Status:** Ready for planning

<domain>
## Task Boundary

Port Oolite's escort release at docking: a docking mother releases its escorts (`dockEscorts`) when it receives
`APPROACH_COORDINATES` with `docking_stage >= 2` (`oolite-priorityai.js:2993-3003`, `ShipEntity.m:12104-12136`),
restoring the FIDELITY E-265 "escort release on clearance" cut, so escorts dock on their own instead of waiting at
the station mouth. Read 261209-mow-RESEARCH.md for the source facts.

</domain>

<decisions>
## Implementation Decisions

### Port now (owner, 2026-12-09)
- The owner chose to port the release now, before Phase 25 closes, instead of waiting for the faithful station
  queue (WORLD-13, milestone v2.5). Reason given to the owner: a Phase 25 soak death (escort 124, g0-s166) came from
  escorts waiting at the station mouth after their mother docked; the release removes that cause and one divergence.

### Trigger
- The literal Oolite condition: the mother's docking behaviour receives `APPROACH_COORDINATES` with
  `docking_stage >= 2`. In the stand-in that is its first on-axis answer (stages 4..9), so the release comes earlier
  (about 5-10 km out) than Oolite's stage-1 holding point (about 3 km). Record that timing as a clause of E-265, not a
  new row: the stand-in causes it.

### Delivery
- `escortDock` is posted once per escort at once, with the delay value as its argument, as Oolite's JS branch does
  (the `i * 3 + 1.5` delay only matters for plist AIs; the JS handler ignores it). No timed queue, no new saved or
  hashed field, no snapshot change.

### Engine side
- One engine call `dockEscorts` on the ship control, implemented through a world function: copy the escort list
  first; clear group membership only through `group-members.ts` (the one group writer); clear an `ownerId` that
  still names the mother.

### Claude's Discretion
- Test shape (the replay of the recorded `escort/escort-dock` fixture, a scenario with release distance and "no
  escort in formation within 2 km of the dock after the capture"), manifest and guard updates, re-pins with the
  measured cause.
- The leftover difference for a mother whose escort group is apart from her own group (a police leader: Oolite keeps
  the released escort in her group; Wegolite's single group id removes it): record it in E-265 or E-301, whichever
  fits.
- Station-mouth deaths may rise now that escorts fly the corridor next to their mother (no queue, E-343): measure and
  record; thresholds and detectors stay frozen.

</decisions>

<specifics>
## Specific Ideas

- The populated soak (`tests/measure/soak.measure.ts`, g0-s166 reading 1) should no longer show escort 124's death;
  a remote soak reading after the change is part of the evidence, run alone on the machine.

</specifics>

<canonical_refs>
## Canonical References

- 261209-mow-RESEARCH.md (this directory)
- FIDELITY.md E-265, E-343, E-301; PROJECT.md "NPC docking stand-in (Phase 23, D-01)" and D-28 rows
- .planning/phases/25-police-legal-status-bounty-and-rating/25-15-SUMMARY.md "Open: the soak"

</canonical_refs>

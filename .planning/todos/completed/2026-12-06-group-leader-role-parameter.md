---
created: 2026-12-06T10:40:00.000Z
title: Port the oolite_leaderRole term of configurationAppointGroupLeader with the police scripts
source: Phase 23.1 plan 23.1-11 (orchestrator follow-up)
area: sim/ai
severity: minor
resolves_phase: 25
files:
  - src/sim/ai/priority/configurations-pirate.ts (`configurationAppointGroupLeader`)
  - src/sim/ai/priority/trees.ts (`TREE_IDS`)
  - tests/guards/leader-role-tripwire.test.ts (the first consumer's guard)
---

## Problem

Oolite's `configurationAppointGroupLeader` (`oolite-priorityai.js:4747-4767`, pin 7437f22) picks the group's
leader, then reads `getParameter("oolite_leaderRole")` and, when it is set, gives the new leader that primary
role (`:4761-4765`). Plan 23.1-11 ported the leader choice and left out the role term. Only
`oolite-policeAI.js` sets the parameter (`:41`, `:47` and `:54`: `police-station-patrol`,
`police-witchpoint-patrol` and `police`), and no police tree exists yet, so no Wegolite ship can carry one.
Today the cut changes nothing.

When the police scripts arrive (Phase 25), the gap matters. A police group whose leader dies would appoint a
new leader that keeps its old role, not the patrol role, and every role-keyed reader would see the wrong role:
the populator's counts, the role categories and the player-role assessment.

## Solution

When the first tree whose script sets `oolite_leaderRole` is added:

- add the parameter, reusing the AI's parameter store or a new `PRIORITY_PARAM_KEYS` slot (the list is
  capped; check the cap test);
- port the `primaryRole` write through a closed `ShipControl` write, as the other group writes do;
- add a replay case with a police group whose leader is lost.

Then remove the tripwire's frozen tree list, or extend it with the new tree once its role term is ported.

## Tripwire

`tests/guards/leader-role-tripwire.test.ts` fails, naming this todo, in either case:

- `TREE_IDS` gains a tree outside the trader, escort and pirate set frozen at 23.1;
- the literal `oolite_leaderRole` appears in code under `src/sim` (comments stripped).

## Closed

Closed by plan 25-10 (Phase 25, 2026-12-09), with the police trees. The parameter is a constant of the tree: `leaderRole`
in `TREE_CONSTANTS` (`src/sim/ai/priority/flags.ts`), set for the three police trees and null for every other, so
`PRIORITY_PARAM_KEYS` took no new key. `configurationAppointGroupLeader` writes the role through
`ShipControl.setPrimaryRole`. `police/lost-leader` and `police/lost-escort-leader` replay whole, and a mutation without
the role fails both. `tests/guards/leader-role-tripwire.test.ts` no longer holds a frozen list of trees: it reads the
parameter from the recorded fixtures and fails when a tree's `leaderRole` is not the one its script sets.

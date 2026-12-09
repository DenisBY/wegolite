---
created: 2026-12-09T06:00:00.000Z
title: A patrol's wingman is in two groups in Oolite, so the odds count it twice
source: Phase 25 plan 25-10, found while porting the escort offer of the police list
area: sim/world
severity: major
resolves_phase: 25
files:
  - src/sim/world/requests.ts (offerEscort, hasSeparateEscortGroup)
  - src/sim/ai/priority/helpers.ts (hasSeparateEscortGroup, oddsAssessment)
  - FIDELITY.md (row E-301, point 3)
  - tests/guards/patrol-wingmen-tripwire.test.ts
---

## Problem

In Oolite a patrol is added as one group, and its leader's escort group is another one, made on
first use (`ShipEntity.m:5991-5999`, pin 7437f22). When a patrol ship offers itself to the leader,
`acceptAsEscort:` moves it to the escort group (`setGroup:`) and then adds it to the leader's group
again (`:11959-11963`; `addShip:` only appends a member, `OOShipGroup.m:247-266`). The wingman is a
member of both groups, and its own `group` is the escort group.

Wegolite has one `groupId` per ship and takes the escorts from `ownerId`. A ship that founded its
group has "no separate escort group", which was true while every mother got its escorts from
`setUpEscorts`. It is not true for a patrol leader. What differs, from the source:

- `oddsAssessment` (`oolite-priorityai.js:1094-1131`) adds the ships of the group, of the leader's
  group and of the separate escort group, without removing doubles. A leader with three wingmen of
  equal threat T has 7 T in Oolite (own, 3 from the group, 3 from the escort group) and 4 T here. A
  wingman has a similar double. The target's side (`:1141-1166`) doubles too, so a pirate sees a
  patrol as stronger in Oolite. Our police flee and refuse a fight earlier than Oolite's.
- `groupAttackTarget` (`ShipEntityAI.m:332-346`) reaches a wingman twice when the leader asks, once per group.

Nothing in the game shows it yet: no populated ship flies a police tree before plan 25-15.

## Solution

Decide before plan 25-15 gives the populated police their trees:

1. Port it: let the world say that a founder's escort group is apart from its group (for example a
   mark on the group record, set for a group that was added as one), and let both
   `hasSeparateEscortGroup` functions read it. This touches the snapshot and the world hash.
2. Keep one group and record the divergence in FIDELITY with a Key Decisions row.

Recommendation: 1, because the odds decide when the police flee.

`tests/guards/patrol-wingmen-tripwire.test.ts` fails as soon as a populated police ship flies a
tree. Remove it with this todo.

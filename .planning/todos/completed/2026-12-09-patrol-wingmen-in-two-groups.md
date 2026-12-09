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

## Resolution (2026-12-09, plan 25-12)

Option 1, ported (Key Decisions row "Patrol wingmen in two groups (Phase 25, plan 25-12)"; FIDELITY
E-301 point 3 closed for the patrols).

- Measured first in the real Oolite 1.93.1 (pin 7437f22, the reference container): four interceptors
  added with `system.addGroup`, after the three wingmen joined, the leader's `group` and `escortGroup`
  hold 4 ships each and are two objects; each wingman's `group` is the leader's `escortGroup`.
- `GroupRecord.addedAsGroup?: true` marks a group added as one; the populator writes it for the
  record of a leaderless group (`addGroupShips`), never for group 3, `setUpEscorts`, a pirate pack or
  an adopted escort group. Hashed (`,added`) and snapshotted, pristine-omit, no version bump.
- One shared rule in `src/sim/world/view.ts` (`escortGroupIsApart`, `wingmanOwner`, `shipGroupOf`,
  `shipGroupShips`, `shipGroupLeader`), read by `oddsAssessment`, `cruiseSpeed`, both
  `hasSeparateEscortGroup` functions and `postHelpRequest`. A leader or a wingman of four equal ships
  counts 7 T, a wingman as a target 4 T, a trader's crew 4 T (`tests/sim/ai/priority/patrol-odds.test.ts`).
- A patrol ship that joins its leader moves to the end of the patrol's order (`rejoinGroupAtEnd`), and
  an apart escort group reads its escorts by slot (join order).
- A pirate pack stays E-206's recorded merge. `joinFight` and `conditionAllEscortsInFlight` still read
  a wingman's group as the whole patrol (E-301 point 3, residual).
- The tripwire `tests/guards/patrol-wingmen-tripwire.test.ts` is removed with this todo.

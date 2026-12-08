---
created: 2026-11-18T09:00:00.000Z
title: Settle the asymmetric same-tick mutual-kill credit when kill credit gets its first consumer
area: sim
severity: minor
resolves_phase: 25
files:
  - src/sim/world/kill.ts
  - src/sim/combat/ledger.ts
  - src/sim/combat/step.ts
  - tests/guards/kill-credit-consumers.test.ts
  - .planning/phases/17-npc-fire-and-hits-on-the-player/17-CONTEXT.md
audit_acknowledged:
  milestone: v2.3
  at: 2026-11-24
---

## Problem

When two ships kill each other in the same tick, the damage ledger credits the lower-id victim to the other
ship and leaves the higher-id victim with no killer. The result depends on entity ids, not on who fired first.
Oolite decides this by update order: the ship updated first applies its damage first, so the credit follows the
frame's update sequence. The difference is a recorded divergence (Phase 17, D-10), accepted because nothing reads
the credit yet: `shipDestroyed.killer` and the kill notifications `shipTargetDestroyed` and `shipKilledOther`
feed no score, bounty, rating or message today.

Since Phase 18 rams are a second producer (plan 18-11, CBT-18): the collision stage queues each side's ram
damage as a scrape record into the same ledger, so a ram that is lethal both ways is a same-tick mutual kill,
routine wherever two ships collide fast enough. The credit outcome follows the same ledger rule and is pinned
by 18-11's both-lethal case, "two Kraits that kill each other in one ram" in
`tests/sim/combat/collision-stage.test.ts`: the lower-id Krait is credited to the other, and the higher-id one
carries no killer (`NO_ENTITY`). The trigger and the guard below are unchanged.

## When to act

The first time anything consumes kill credit: a bounty or credit reward, the kill tally and combat rating, legal
status for killing a clean ship, a "you destroyed X" or "X destroyed Y" message, or an AI that reacts to
`shipTargetDestroyed` or `shipKilledOther`. That plan must first decide one of:

- keep the asymmetry and say why it is harmless for that consumer,
- make the credit symmetric (both victims credited to the other ship), or
- order the credit by Oolite's update sequence, which needs the world's per-tick ship update order to be
  specified and tested.

Add the decision to that plan's `read_first` and acceptance criteria, with a test of a same-tick mutual kill.

## Guard

`tests/guards/kill-credit-consumers.test.ts` (D-13.1) fails as soon as a `src` file outside the kill path
(`src/sim/world/kill.ts`, `src/sim/combat/ledger.ts`, `src/sim/combat/step.ts`, `src/sim/events.ts`,
`src/sim/ai/types.ts`) names `shipTargetDestroyed` or `shipKilledOther`, or reads the credit (`.killer`,
`?.killer`, `["killer"]`, or `killer` as a key in an object destructuring pattern). Its failure message names this
file. The commit that adds the consumer updates the guard's allowlist and records the decision above.

## Phase 20 check (2026-11-23)

Checked in Phase 20 (D-09, plan 20-10): the player-versus-NPC mutual kill adds no consumer of kill
credit. The cause line names the culprit from the lethal ledger record's source (D-04) and the
score reads no kill tally (D-05), so `tests/guards/kill-credit-consumers.test.ts` stays as it is
and this todo stays open for LAW-*.

## Phase 23 check (D-17, 2026-12-02)

Checked in Phase 23 (D-17, plan 23-22): the priority AI's `standard_shipKilledOther`
(`src/sim/ai/priority/responses.ts`, `oolite-priorityai.js:5544-5576`) handles the kill notification with
comms only and reads no credit. It is not a consumer of the asymmetry:

- dead killers get no events: every kill of a tick is resolved before the one drain that delivers the
  notifications, and a dead entity is skipped, so in a same-tick mutual kill neither killer is told
  (`tests/sim/world/mutual-kill-ai.test.ts`, a laser and a ram kill in both id orders); a surviving killer
  is told once per kill;
- no `oolite_killed*` template exists in `$commsSettings` or the compiled comms table, so no kill message
  reaches the player; `tests/guards/comms-killed-template.test.ts` fails on the first one.

`tests/guards/kill-credit-consumers.test.ts` now allows the event name `shipKilledOther` in
`src/sim/ai/priority/responses.ts` only; `shipTargetDestroyed` and reads of `killer` stay banned there, and
every other file stays banned for the name. This todo stays open for Phase 25 (D11, LAW-*). Oolite tells
the killer that dies second in a frame (it is still alive when the first victim dies); Wegolite tells none.
Plan 23-33 records that FIDELITY row with the other event-delivery rows.

## Closed

Closed by plan 25-01 (D11, LAW-04, LAW-08) with the option "make the credit symmetric". `shipDestroyed.killer` is the
source of the damage record that emptied the victim, also when that ship died earlier in the same tick, so two ships
that kill each other are credited to each other whatever their ids. The player is paid only when it survives the tick.
The notice stays as it was: a killer that is dead at the kill is told nothing (FIDELITY E-302).

The credit has two consumers: `settleKill` (`src/sim/combat/kill-credit.ts`) reads it, and the `killRewarded` arm of
`src/app/session/event-router.ts` pays the settled reward. The guard names both with the tests that cover them and
refuses every other file. `tests/guards/comms-killed-template.test.ts` stays as it is for the notice.

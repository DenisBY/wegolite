---
created: 2026-12-12T10:30:00.000Z
title: NPC AI core zone review findings (Fable whole-code review, after the v2.4 audit)
source: Fable review of the AI core at 9ae88f1d, 2026-12-12 (owner-approved whole-code reviews of critical zones)
area: ai
severity: medium
files:
  - src/sim/ai/priority/engine.ts
  - src/sim/ai/priority/conditions-combat.ts
  - src/sim/ai/priority/behaviours.ts
  - src/sim/world/departure.ts
  - FIDELITY.md
---

## Problem

The port of `oolite-priorityai.js`, the station responder and the launch queue matched Oolite wherever compared.
Three findings:

1. **F1 (MEDIUM) — a dead "last fled" ship reads as distance 0, so a ship keeps "losing" its fight.**
   `engine.ts:245-247` `distance()` returns 0 when the remembered entity is no longer a body; `conditionLosingCombat`
   (`conditions-combat.ts:118-124`) then stays true while `lastFleeing` names a dead or docked ship. Oolite's
   `distance(entity)` (`oolite-priorityai.js:780-791`) returns 0 only for a falsy entity; a remembered dead ship is a
   truthy object, so it goes to `distanceTo` (`OOJSVector.m:456-462`). The reviewer reads that as the distance to
   the system origin (a nil entity's zero position), so Oolite treats it as far away except near the witchpoint —
   NOT confirmed in a running Oolite: a stale entity may also fail the vector conversion and throw. Play scenario:
   a trader that fled pirate A keeps fleeing (or idles and re-thinks every fraction of a second via
   `shipTargetLost`) after A dies, instead of joining its escorts against pirate B. Proven on the Wegolite side by
   a scratch test on the `escort/mother-attacked` fixture. No FIDELITY row; the oracle harness's mock `positionOf`
   (`tools/ai-harness/host.ts:144-162`) cannot model a deallocated entity.
2. **F2 (LOW) — a fleeing ship dives into any group mate's wormhole, not only its departed leader's.**
   `behaviours.ts:607-619` `departedLeaderWormhole` checks only `held.ref === ctx.self`, while the held wormhole is
   written for every group member of any ship that jumps (`departure.ts:1458-1461`, `:1531`). Oolite's chase
   (`oolite-priorityai.js:3261-3281`) requires the ship's group leader to be entering witchspace. Scenario: one
   pirate follower's witchspace-flee timer fires; the whole losing pack, leader included, follows it out of the
   system instead of fleeing in-system. Not recorded in the D-02 witchspace exit row (FIDELITY.md:332).
3. **F3 (LOW, latent) — a think that selects no behaviour is silent.** `engine.ts:391-399`, `:470-477`: an unknown
   tree id or a list whose priorities all fail sets `nextThinkTick = MAX_AI_TICK` with no `aiFaulted`; Oolite logs
   "had all priorities fail" (`oolite-priorityai.js:212-216`). Not reachable from a fresh world (every list ends
   unconditionally); needs a restored snapshot with a stale tree string.

Observations (not findings): `dockEscortsFor` tests the mother's group where Oolite tests the escort group
(`requests.ts:475`, `ShipEntity.m:12119`), negligible; `standardShipBeingAttacked` returns for a gone attacker
before Oolite's `random() > 0.1` draw (one-draw difference in a same-tick-death corner); a faulted station
evaluates again only when an event re-arms it.

Not reached by the review: `trees.ts` from line 700 on, the pirate, route and supplies conditions, the law and
pirate configurations, pirate behaviours, waypoints, the `state.ts` codec, the docking corridor stand-in.

## Solution

1. First confirm Oolite's result for `distance(deadEntity)` with the reference container
   (`tools/oolite-reference/run-remote.sh`). Then either make `distance()` tell "no entity" from "remembered entity
   that is gone" (faithful), or forget an invalid `lastFleeing` at the top of `conditionLosingCombat` with a
   FIDELITY row. Correct the comment at `engine.ts:239-244`; add a test with a dead `lastFleeing`.
2. Chase only a wormhole opened by the ship's group leader (store a `fromLeader` flag with the held wormhole in
   `suggestWormhole`, or read the group record's raw leader id), or record the divergence.
3. Treat a null walk on a started component as a fault (throw inside `think` so `invoke` contains it, or a new
   `aiFaulted` site); pairs with quick task 261212-dnv.

Gate: `src/sim/ai/**` and `src/sim/world/**` changes need the 20-seed, traffic and collisions acceptance reruns on
the remote.

## Closed by Phase 26.1

- F1 (a dead "last fled" ship reads as distance 0): plan 26.1-02 (AI-F1; confirmed on the Oolite reference container, FIDELITY row added).
- F2 (a fleeing ship follows any group mate's wormhole): plan 26.1-02 (AI-F2, only the leader's wormhole).
- F3 (a think that selects no behaviour is silent): plan 26.1-02 (AI-F3, the `noBehaviour` fault site).

The observations (`dockEscortsFor`, the `standardShipBeingAttacked` one-draw corner, a faulted station) and the parts the review did not reach were out of scope for the phase (CONTEXT.md) and are not tracked further here.

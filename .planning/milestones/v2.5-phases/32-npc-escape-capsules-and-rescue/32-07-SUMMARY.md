---
phase: 32-npc-escape-capsules-and-rescue
plan: 07
subsystem: simulation
tags: [abandon-ship, escape-capsule, crew, combat-ledger, keyed-rng, escorts, priority-ai, fidelity]

requires:
  - phase: 32-02
    provides: src/sim/world/crew-character.ts (makeCrew, the crew purpose code, CrewContent)
  - phase: 32-04
    provides: src/sim/world/capsule.ts (spawnCapsule, isEscapeCapsule, CapsuleModel) and the capsule model in the debris content
  - phase: 32-06
    provides: createShuttleAi(dueTick) and its spawn-site guard; the shuttle tree the capsule flies
provides:
  - src/sim/world/abandon.ts (EjectionFacts, CrewRule, shouldAbandon, crewRuleOf, abandonShip; npcHasEscapePod re-exported)
  - src/sim/world/pod-fit.ts (npcHasEscapePod, a leaf module for plan 32-10's view-impl.ts)
  - launchCapsule(world, dumper, source, crew, model, tick, stream, ai, owner) in src/sim/world/eject.ts, the crew branch of the eject path (shared with plan 32-11)
  - CombatOptions.ejection (optional; nothing sets it yet, plan 32-14 switches it on)
  - HitReaction.amount; AiShipKind.hasEscapePod and AiShipKind.roles
  - the abandon and podfit purpose codes in the v2.5 seams tripwire; abandon.ts on the createShuttleAi allow list
  - shipLaunchedEscapePod has a producer in the reach manifest (src/sim/world/abandon.ts)
  - escortsOf and refreshEscorts skip an escape capsule
  - FIDELITY E-447 to E-450; E-353's scope names the capsule
affects: [32-08, 32-09, 32-10, 32-11, 32-14, combat-step, escort-lists]

actuals:
  tokens: 240804 # chars/4 over the whole realized diff; 31933 without FIDELITY.md, whose table rows are about 6,500 characters each
  tasks: 3
  commits: 4

plan_head_before: e1aca2599ef4c7418c349b0fe24bd6397d018973
plan_head_after: 71cef4885d7b58ab6f3bace05aa8eff69b2d084d

tech-stack:
  added: []
  patterns:
    - "A per-hit decision draws from a stateless fork keyed by ship, tick and the hit's ordinal, so no stored stream moves and a refused launch leaves the world as it was"
    - "A ship's creation is read back from what creation left on it (the AI record's tree and escort capacity, the hull's roles) instead of a new hashed field"
    - "A function the AI view needs from a world module that imports the step lives in a leaf module, re-exported by its home"

key-files:
  created:
    - src/sim/world/abandon.ts
    - src/sim/world/pod-fit.ts
    - tests/sim/world/abandon.test.ts
    - tests/sim/world/abandon.property.test.ts
    - tests/sim/world/eject-capsule.test.ts
    - tests/sim/world/escort-capsule.test.ts
  modified:
    - src/sim/combat/ledger.ts
    - src/sim/combat/step.ts
    - src/sim/npc/stats.ts
    - src/sim/npc/escort.ts
    - src/sim/world/eject.ts
    - src/sim/world/escort-order.ts
    - tools/ai-harness/ai-reach.ts
    - tests/oracles/ai/fixtures/manifest.json
    - tests/oracles/ai/ai.self.test.ts
    - tests/sim/combat/hit-reaction.test.ts
    - tests/guards/v25-seams-tripwire.test.ts
    - tests/guards/priority-ai-unspawned.test.ts
    - FIDELITY.md

key-decisions:
  - "The populator's police ships are cast by the tree their AI record was created with (police lane patrol, police-station-patrol, police-witchpoint-patrol) and the hull's roles, whatever their current role: in Wegolite the role wingman is taken only by such a ship through the police script, never by a set-up escort, so the plan's rule that every wingman is a police pilot from home would have miscast them"
  - "The plan's wingman rule (police, home system) stays for a wingman on none of the patrol trees, which stock play never produces"
  - "A rule that asks for the home system falls back to a drawn origin when the ship has no valid home system, so makeCrew is never asked for a system outside the galaxy"
  - "Independent traffic the station launches has no creation marker without a new hashed field (buildTrafficLaunchShip builds it as the populator's ships), so its crew takes a drawn origin; FIDELITY E-450"
  - "No CHANGELOG entry: nothing sets CombatOptions.ejection yet, so no play changes (plan 32-14 switches it on)"

patterns-established:
  - "Test helper populated(ships) / launched(spawn) / convoy(): crew-rule cases build each kind of ship through the real populator and station-launch builders"

requirements-completed: [AI-10, AI-17]

coverage:
  - id: D1
    description: "A ship that survives a laser hit abandons by Oolite's rule: energy below an eighth of its maximum, or below 64 and below twice the hit, a pod fitted, a one-in-four roll; the bounds are exact"
    requirement: "AI-10"
    verification:
      - kind: unit
        ref: "tests/sim/world/abandon.test.ts#shouldAbandon"
        status: pass
      - kind: unit
        ref: "tests/sim/world/abandon.property.test.ts#resolveShots with the ejection facts"
        status: pass
    human_judgment: false
  - id: D2
    description: "A pod is fitted by a stateless draw against the hull's chance; a hulk, a ship that launched its pod, a dead ship, the doppelganger and a capsule have none"
    requirement: "AI-10"
    verification:
      - kind: unit
        ref: "tests/sim/world/abandon.test.ts#npcHasEscapePod"
        status: pass
      - kind: unit
        ref: "tests/sim/world/abandon.property.test.ts#npcHasEscapePod"
        status: pass
    human_judgment: false
  - id: D3
    description: "The capsule leaves through the crew branch of the eject path: nose along the eject direction, Oolite's speed and jitter, the shuttle AI, the ship as owner, the dumper's recoil, no pod event"
    requirement: "AI-17"
    verification:
      - kind: unit
        ref: "tests/sim/world/eject-capsule.test.ts#launchCapsule"
        status: pass
    human_judgment: false
  - id: D4
    description: "The abandonment runs inside the hit's reaction in Oolite's order: the ship's events of the tick first, the capsule, shipLaunchedEscapePod to a hulk that still has its AI, then the hulk hand-off (no AI, idle, cargo class, no target, out of group and owner, escorts released); a refused launch changes nothing; the player and the station never abandon"
    requirement: "AI-10"
    verification:
      - kind: integration
        ref: "tests/sim/world/abandon.test.ts#resolveShots with the ejection facts"
        status: pass
    human_judgment: false
  - id: D5
    description: "The capsule's crew is cast by how its ship was created: role and origin for populated ships, the three police patrol kinds (also after the script changed their role), police, defence and patrol launches, and convoy escorts"
    requirement: "AI-10"
    verification:
      - kind: unit
        ref: "tests/sim/world/abandon.test.ts#crewRuleOf"
        status: pass
    human_judgment: false
  - id: D6
    description: "An escape capsule is never one of its ship's escorts, in the world's lists, the AI view and the escort refresh"
    requirement: "AI-17"
    verification:
      - kind: unit
        ref: "tests/sim/world/escort-capsule.test.ts"
        status: pass
    human_judgment: false
  - id: D7
    description: "The new purpose codes, the shuttle-AI spawn site and the event's producer are held by their guards"
    verification:
      - kind: unit
        ref: "tests/guards/v25-seams-tripwire.test.ts; tests/guards/priority-ai-unspawned.test.ts; tests/guards/ai-reachability.test.ts; tests/guards/import-cycles.test.ts"
        status: pass
    human_judgment: false
  - id: D8
    description: "The four new FIDELITY rows and their excerpts match the pinned Oolite tree"
    verification:
      - kind: unit
        ref: "tests/contract/fidelity.test.ts (with OOLITE_SRC)"
        status: pass
    human_judgment: false
  - id: D9
    description: "The full suite and the three by-hand acceptance runs pass on the remote at the last task commit"
    verification:
      - kind: other
        ref: "wegolite-remote-run.sh run --rm test; npm run test:acceptance; test:acceptance:collisions; test:acceptance:traffic (snapshot 71cef488)"
        status: pass
    human_judgment: false

duration: 132min
completed: 2026-12-20
status: complete
---

# Phase 32 Plan 07: A losing NPC abandons ship Summary

**Oolite's abandonment rule ported into the combat step behind an optional `combat.ejection`: a ship that survives a laser hit with its energy low rolls one in four, launches an escape capsule with a crew cast by how the ship was created, and stays behind as a hulk; nothing switches it on yet.**

## Performance

- **Duration:** 132 min (about an hour of it the remote suite and the three acceptance runs)
- **Started:** 2026-12-20T16:52:23Z
- **Completed:** 2026-12-20T19:04:25Z
- **Tasks:** 3
- **Files modified:** 19 (6 created, 13 modified)

## Accomplishments

- **The rule.** `shouldAbandon` (`ShipEntity.m:11569`): energy after the hit below 0.125 x max energy, or below 64 and below twice the hit's damage; a pod fitted; `(draw & 3) == 0` on the first byte of a stateless `abandon` fork keyed by ship, tick and the hit's ordinal. The stream is opened only when the energy test and the pod pass, as Oolite's `&&` draws only then. It also checks the capsule model and `debrisAdmitted`, so a launch that would be refused is decided before the inline path.
- **The pod.** `npcHasEscapePod` (`src/sim/world/pod-fit.ts`): the first draw of the `podfit` fork against the hull's `has_escape_pod` chance (`AiShipKind.hasEscapePod`, absent read as 0), false for a hulk, a ship that launched one, a dead ship, the doppelganger and a capsule. A leaf module: `view-impl.ts` can import it without closing the cycle through `abandon.ts` and the step (checked with the import-cycle guard).
- **The capsule.** `launchCapsule` in `eject.ts`: Oolite's `dumpItem:` crew branch. The nose points along the unjittered eject direction, the jitter is `(randf() - randf()) / 100` per axis, the dumper is pushed back, the capsule has the shuttle AI due on the next tick and the ship as owner, and no `podEjected` or `cargoDumpedNearby` is posted.
- **The step.** `postHitReaction` runs the abandonment in ledger order, after the owner filter's branch. The ship's queued events of the tick are delivered first, `shipAttacked` reaches a ship that still has its AI, and `shipLaunchedEscapePod` is delivered at once. `HitReaction.amount` carries the hit's damage.
- **The hulk.** `abandonShip` makes Oolite's writes (`:11597-11632`): no crew, hulk, pod count 1, no AI, idle, frustration 0, `CLASS_CARGO`, desired speed 0, out of its group, no owner, escorts released from the noted group and from the ship as owner. The primary target is cleared (FIDELITY E-448).
- **The crew.** `crewRuleOf` reads role and origin off the ship at the abandonment and `makeCrew` builds the character with the ship's bounty ORed in.
- **Escorts.** `escortsOf` and `refreshEscorts` skip an escape capsule, so a capsule its ship owns is never ordered, counted or docked as an escort.

## Task Commits

1. **Task 1 (tracer): the rule, the capsule, the inline events, the hulk, the guards and the manifest** - `c2b6bc5b` (feat). Tracer gate: the task's verify re-run after the commit with the pinned tree, 109 files and 3,014 tests passed, lint and typecheck exit 0. Tracer verified end-to-end, then expanded.
2. **Task 2 RED: the crew's role and origin per kind of ship, capsules out of the escort lists, the rule's bounds** - `b28db4d4` (test). On the Task 1 code 19 crew cases and all 5 escort-capsule cases failed; the bound cases and the properties passed, since they pin Task 1 behaviour.
3. **Task 2 GREEN: `crewRuleOf` by creation, the capsule out of the escort lists** - `b6bb3a7a` (feat)
4. **Task 3: FIDELITY E-447 to E-450, E-353's scope** - `71cef488` (docs)

## What `crewRuleOf` does

| Ship | Read from | Role | Origin |
|------|-----------|------|--------|
| Police launch, defence launch (`defense-ship` tree) | tree; role `police` or `CLASS_POLICE` | `police`, else `hunter` | home system |
| Patrol the station launched (`police-station-patrol` tree, escort capacity 0) | tree and `maxEscorts` | `police` | home system |
| Populator's station patrol (same tree, capacity 16) | tree and the hull's roles | `police` or `interceptor` | drawn |
| Witchpoint wing (`police-witchpoint-patrol` tree or role) | tree or role | `interceptor` | drawn |
| Lane patrol (`police` tree) | tree and the hull's roles | `police` or `interceptor` | drawn |
| `wingman` on none of these trees | role | `police` | home system |
| Set-up escort (role `escort`) | the mother's bounty while she lives, else its own | `pirate` or `hunter` | home system |
| Every other ship | role | its own role | drawn |

A rule that names the home system takes a drawn origin when the ship has none in `0..255`.

## Measured facts

- **Properties:** at most one capsule per ship per run, and only when an independent oracle says a hit qualifies; in 300 runs 10 to 18 launch a capsule (the property asserts more than 0). A run without a launch has the same `nextId` and `hashWorld` as its twin without ejection facts.
- **Pod fitting:** of 200 Cobras at chance 0.25, between 30 and 70 are fitted (asserted bounds).
- **The combat step recharges NPC energy before the hits apply** (`rechargeShips`), so the property scenes spawn ships with `energyRechargeRate: 0`; the first draft's oracle was wrong by the recharge.
- **`world.store.get` returns live entities only,** so a destroyed mother is simply absent: the escort rule needs no `dead` test (a mutation that removed one survived, so the test was removed).
- **Hashes:** no pinned hash or golden moved in any task (`tests/golden` in the local runs, the remote full suite). No re-pin was made. Nothing sets `combat.ejection`, so no existing run changes.

## Guard mutations run

Each was built against a bind-mounted copy; the worktree was not touched.

| Mutation | Result |
|----------|--------|
| `shipAttacked` queued instead of delivered before the launch | 3 cases fail, the event-order case among them |
| the tick's queued events not delivered first | the fail-then-pass case fails |
| capsule model and debris checks moved out of `shouldAbandon` | both refusal cases fail |
| abandonment after the owner filter's return | the owner-hit case fails |
| escort ids read after the launch | 3 cases fail, the capsule-owner case among them |
| `forkSeed(..., "podfit")` planted in `abandon.ts` | the seams tripwire fails |
| `view-impl.ts` importing `npcHasEscapePod` from `./abandon.js` | the import-cycle guard fails (from `./pod-fit.js` it passes) |
| a second `createShuttleAi(` in `launchCapsule` | the shuttle-AI guard fails |
| doppelganger or capsule exclusion removed from the pod fit | the matching case fails |
| `<` to `<=` on the eighth | the case at exactly an eighth (25 of 200) fails |
| defence launch always `police` | the hunter-hull case fails |
| every station patrol read as launched | both populated station-patrol cases fail |
| launched-patrol marker never matching | both launched-patrol cases fail |
| lane-tree rule disabled; witchpoint rule disabled; witchpoint by role only | 3, 2 and 1 cases fail |
| home fallback removed | the no-home case fails |
| escort origin drawn | 3 escort cases fail |
| `abandonShip` ignoring `crewRuleOf` | the crew-rule capsule case fails |
| capsule skip removed from `escortsOf`; from `refreshEscorts` | 4 cases fail; the refresh case fails |

## Verification

- Task verifies (local, pinned tree mounted at `/oolite`): Task 1 109 files, 3,014 tests (the tracer re-run); a wider Task 1 run over `tests/sim/world`, `tests/sim/npc` and `tests/content/ships-npc.test.ts` 148 files, 6,456 passed, 2 skipped. Task 2 over `tests/sim/world`, `tests/sim/npc`, `tests/sim/combat`, `tests/sim/ai`, `tests/guards`, `tests/contract` and `tests/golden`: 305 files, 10,111 passed, 1 skipped; the three new files, `eject-capsule`, `hit-reaction` and `tests/contract` again on the final tree, 15 files, 209 tests. Task 3 `tests/contract tests/guards`: 58 files, 787 tests. Lint and typecheck exit 0 for each.
- Remote, snapshot `71cef488`: `run --rm test` exit 0 on the first run (582 files passed, 1 skipped; 19,392 tests passed, 184 skipped; the sun-close replay 348 passed; 710 s).
- `npm run test:acceptance`: exit 0, 21 tests, 102 s.
- `npm run test:acceptance:collisions`: exit 0, 21 tests, 107 s.
- `npm run test:acceptance:traffic`: exit 0, 21 tests, 20 seeds, 2,119 s; violations R1 to R8 and `player` all 0 in every seed.
- Preservation gate: no change under `package.json`, `package-lock.json`, `tests/golden`, `tests/acceptance`, `src/app`, `src/sim/world/snapshot.ts`, `src/sim/world/serialize.ts` since `e1aca259`.
- Plan acceptance greps: FIDELITY.md holds "drawn at abandonment", "podfit", "castInRole" and "pilot role"; `abandon.ts` holds none of the literals `"eject"`, `"combat"`, `"ai"`; one `createShuttleAi(` call in `abandon.ts`, none in `eject.ts`.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] The plan's police rules rest on a premise the code disproves**
- **Found during:** Task 2
- **Issue:** The plan casts every ship with the role `wingman` as a police pilot from its home system (review R1-26, "`spawn.ts:231-233`") and the role `police-witchpoint-patrol` as `interceptor`. In Wegolite a set-up escort always has the primary role `escort` (`population/escorts.ts`; `escortDefaultRole` only picks the AI table), so no set-up escort is ever a `wingman`. The role is taken only through the police script (`configurationEscortGroupLeader`, `src/sim/ai/priority/configurations-law.ts`) by a ship the populator crewed, and a witchpoint wing's members then no longer have the witchpoint role. As written, the rule would give a populated patrol ship a home-system police pilot where Oolite's has a drawn origin and, for the wing, the role `interceptor`.
- **Fix:** The police rules go by the tree the AI record was created with: the witchpoint tree or role gives `interceptor` with a drawn origin; the lane tree `police` gives the role the ship was added as, read from the hull (`interceptor` when the hull lists `interceptor` and not `police`), with a drawn origin, whatever the current role. This also covers a lane patrol added as `interceptor`, whose entity role is `police` (`kit.ts`, as `Universe.m:3652-3655`). The plan's rule is kept for a `wingman` on none of these trees.
- **Files modified:** `src/sim/world/abandon.ts`, `tests/sim/world/abandon.test.ts`
- **Commit:** `b28db4d4` (cases), `b6bb3a7a`; recorded in FIDELITY E-449

**2. [Rule 2 - Missing] A home-system rule on a ship with no home system**
- **Found during:** Task 2
- **Issue:** `makeCrew` looks the origin system up; a hand-made or future ship with `homeSystem` unset would ask for a system outside `0..255`.
- **Fix:** `homeOrigin` falls back to a drawn origin unless the home system is an integer in `0..MAX_SYSTEM_INDEX`.
- **Commit:** `b6bb3a7a`

**3. [Rule 1 - Bug] FIDELITY line references moved with the code**
- **Found during:** Tasks 1 and 2
- **Issue:** `combat/step.ts`, `eject.ts`, `npc/stats.ts`, `ledger.ts`, `escort-order.ts` and `npc/escort.ts` gained lines above lines FIDELITY rows point at; the contract checks only that a line exists.
- **Fix:** every reference into a changed file was mapped from the base to the new line with a scratch script over `git diff` hunks: 21 references in Task 1, 3 in Task 2.
- **Commit:** `c2b6bc5b`, `b6bb3a7a`

**4. [Rule 1 - Bug] Test-side fixes before the RED commit**
- The property oracle ignored the step's energy recharge (counterexample max energy 1, start 0.01, hit 0.01): scenes now spawn with `energyRechargeRate: 0`.
- `await fc.assert(...)` on a synchronous property fails `@typescript-eslint/await-thenable` with fast-check 4: un-awaited, as the repository's other property tests.
- **Commit:** `b28db4d4`

### Plan details that differed

- `launchCapsule` takes its source as `Pick<EjectSource, "position" | "box" | "mass">`: the capsule needs no hold fields. A ship with no hull record in the step's content, which the app's catalogue never leaves out, launches from behind its collision sphere and is not pushed back without a usable mass.
- The capsule's temperature is 0; the ejecta temperatures of `ShipEntity.m:2063` and `:10974` are not drawn. E-353's scope sentence and fidelity cell now say so for the capsule.
- "The roll draws once" is covered by the pinned tick lists and by the case where a failing roll equals the run without ejection facts in what the ships heard and in the world hash; no test counts draws.
- Row 4 of Task 3 was written: the one-time check found no existing field that marks a traffic launch (`buildTrafficLaunchShip` goes through `plannedShipInit` with the tree and role a populated ship gets, and the launch end in the AI timers is cleared when the launch ends).
- Row 3 of Task 3 describes what the code does (deviation 1) and names the cases outside the stock data: a hull listing both `police` and `interceptor` reads as `police`; the set-up escort of a `CLASS_POLICE` mother has the role `escort` here and is cast by bounty where Oolite gives `police` (no stock police hull has `escort_roles`).
- Row 2 says the halved thrust is not stored and that a hulk drifts as any ship without an AI until plan 32-09.
- The `ESCAPE_PODS` cut reason in `tools/ai-harness/ai-reach.ts` is unchanged: plan 32-09 ports the response and removes the cut.
- The pinned tree was unpacked to `/tmp/oolite-7437f22` for the local runs and removed at the end.

## Observations for later plans (nothing changed)

- Two readers take a ship's own `ownerId` as its leader without going through the escort lists: `rawLeaderOf` (`src/sim/ai/priority/behaviours.ts:605-615`, used by `departedLeaderWormhole`) and `behaviourFormationFormUp` (`src/sim/npc/behaviours/formation.ts:51`). A capsule is owned by its ship and flies the shuttle tree, which reaches neither today; plan 32-08 (tow and release) should keep that in mind.
- The header comment of `tests/guards/ai-reachability.test.ts` still speaks of two events without a producer; one is left (`patrolReportIn`). The file is outside this plan.
- In the escort release, an escort that has already left the mother's noted group keeps its own group; only its owner link is cut. This follows `ShipEntity.m:11609-11632`.

## Deferred Issues

None.

## Known Stubs

None. `CombatOptions.ejection` is optional and unset by design until plan 32-14.

## Requirements

AI-10 and AI-17 are listed in `requirements-completed` as the plan's frontmatter has them. Neither is marked complete in REQUIREMENTS.md: `requirements.ready-ids` reports both blocked by sibling plans of the phase, and the behaviour is not switched on before plan 32-14.

## Skills read

- `.claude/skills/typescript-best-practices/SKILL.md`
- `.claude/skills/principle-type-system-discipline/SKILL.md`
- `.claude/skills/principle-boundary-discipline/SKILL.md`
- `.claude/skills/principle-test-behavior-not-implementation/SKILL.md`
- `.claude/skills/render-skills-pointer/SKILL.md`
- the `vitest` and `javascript-testing-expert` skills (Skill tool)
- GSD references: `execute-plan.md`, `summary.compact.md`, `checkpoints.md`, `worktree-path-safety.md`, `executor-examples.md`, `tdd.md`

## Self-Check: PASSED

The six created files exist; commits `c2b6bc5b`, `b28db4d4`, `b6bb3a7a` and `71cef488` are ancestors of HEAD (4 commits since `e1aca259`, measured); STATE.md and ROADMAP.md are unchanged since the base.

---
phase: quick-261212-dnv
plan: 01
subsystem: app/session (event router, probe)
status: complete
tags: [diagnostics, npc-ai, event-router, probe, v2.4-audit]
requirements: [v2.4-AUDIT-W-2]
requires:
  - src/sim/world/step.ts aiFaulted emission (unchanged)
provides:
  - createAiFaultLog (src/app/session/ai-fault-log.ts), routed as aiFaultLog
  - probe.sim.aiFaults
affects:
  - tests/e2e console guards (a real AI fault now fails a guarded spec)
tech-stack:
  added: []
  patterns:
    - router-built default subscriber (worldLifecycle / deathFlow precedent)
    - per-World WeakMap id holder (admitted by a Key Decisions row)
key-files:
  created:
    - src/app/session/ai-fault-log.ts
    - tests/app/session/event-router-ai-fault.test.ts
  modified:
    - src/app/session/event-router.ts
    - src/app/session/context.ts
    - src/app/probe.ts
    - src/app/session/probe-publisher.ts
    - src/sim/events.ts (comment only)
    - tests/app/session-order.test.ts
    - tests/app/session/probe-publisher.test.ts
    - tests/app/session/tick-parity.test.ts
    - tests/fixtures/probe-shape.json
    - .planning/PROJECT.md
    - CHANGELOG.md
decisions:
  - "aiFaulted is routed to the router-built aiFaultLog subscriber (eighth and last in the dispatch order); one Wegolite: console warning per faulted entity per world, ids held in a WeakMap keyed by the World object (Key Decisions row, quick 261212-dnv)"
  - "probe.sim.aiFaults counts printed warnings only (never repeats), summed over the page session"
  - "CHANGELOG entry added under Unreleased/Added: the change affects contributors (guarded browser specs now fail on an AI fault) and the released bundle (a new console warning)"
metrics:
  duration: ~35 min
  completed: 2026-12-12
estimate:
  tokens: 45000
  tasks: 3
actuals:
  tokens: 9400
  tasks: 3
  commits: 3
plan_head_before: 41d44ccc2c17dedd3ec92a2b98304650ce02c9c3
plan_head_after: 2125e4aac55057ee88fdaaf69db689bad04adb14
---

# Quick 261212-dnv Plan 01: Surface a faulted NPC AI in ordinary play Summary

The app router now routes `aiFaulted` to a default `aiFaultLog` subscriber. It prints one `Wegolite:` console warning per faulted entity per world, naming the id, role and ship, site and world epoch, and the probe counts these warnings as `probe.sim.aiFaults`. No sim code or hash changed.

## What was built

- **Task 1 (tracer), `afbbc62b`:** `src/app/session/ai-fault-log.ts` exports `createAiFaultLog(ctx, deps?)` and `AiFaultLogDeps` (an optional `warn`, which defaults to `console.warn`). `createEventRouter` installs it as `aiFaultLog` when the caller supplies none, so `src/app/game-session.ts` gets it with no facade change. `EVENT_SUBSCRIBER_ORDER` gains `aiFaultLog` as its eighth and last entry. `aiFaulted` is the 33rd routed kind, `aiFaulted: ["aiFaultLog"]`. `GameplaySubscriberName` excludes `aiFaultLog`. The pins in `tests/app/session-order.test.ts` are updated.
- **Task 2, `0407190d`:** the no-flooding rule. Reported ids are held in a closure `WeakMap<World, Set<number>>`. A repeat in the same world prints nothing, at any site. Each new world starts empty: launch, arrival, and an in-flight Continue or Load, including a same-epoch `resume`. With no live world the line prints and nothing is held. PROJECT.md has a new last Key Decisions row admitting this id holder.
- **Task 3, `2125e4aa`:** `SessionRuntime.aiFaults` goes up only for a printed warning. `WegoliteSimProbe.aiFaults` is published from it in `probe.sim`. The tick-parity `probe.sim` pins and the mutation literal carry the field. All six `sim` blocks of `tests/fixtures/probe-shape.json` gained `"aiFaults": "number"` as their first key. This was a hand edit; the write mode was not run. There is a CHANGELOG entry.

## The line template, as shipped

```
Wegolite: NPC AI fault "<site>" on entity <id> (<subject>) in world epoch <epoch>
```

`<subject>` is one of three things:
- `role <role|none>, ship <specKey>` for a live entity;
- the static kind (for example `station`) for a static;
- otherwise `not in the live world`.

Example: `Wegolite: NPC AI fault "think" on entity 101 (role police, ship viper) in world epoch 1`.

## The corrected src/sim/events.ts comment (comment only)

Before: "The app router does not route it (an unrouted kind is ignored)."
After: "The app router routes it to the console warning subscriber `aiFaultLog` (quick 261212-dnv), which prints one warning per faulted entity per world." The following sentence was re-wrapped and its wording is unchanged. The plan's guard confirms that `git diff bd928525 -- src/sim` lists only `src/sim/events.ts`, and only comment lines.

## CHANGELOG decision

There is one entry at the end of `## [Unreleased]` / `### Added`. AGENTS.md lets an internal-only change go unlisted only if it does not affect contributors or released behaviour, and this change affects both:
- The production bundle gains a console warning.
- The browser console guard (`tests/e2e/helpers/guards.ts`) never allowlists a `Wegolite` warning, so an AI fault now fails a guarded browser spec.

The Unreleased sections already list contributor-facing entries. The player sees nothing in play.

## Verification

- Local Docker, all pass:
  - `docker compose run --rm -T test npx vitest run` on six files (238 tests): `tests/app/session/probe-publisher.test.ts`, `tests/app/session/tick-parity.test.ts`, `tests/app/probe-shape-compare.test.ts`, `tests/app/session/event-router-ai-fault.test.ts`, `tests/app/session-order.test.ts` and `tests/guards/entity-id-scope.test.ts`.
  - `typecheck` and `lint` (eslint and prettier --check) are clean.
- RED was observed before each GREEN:
  - Task 1: the tracer test failed with zero warnings.
  - Task 2: the repeat case failed with 3 warnings instead of 1.
  - Task 3: the 2 new probe tests and the 2 tick-parity pins failed.
- Fixture check: 6 of 6 sim blocks carry `aiFaults`.
- The id-scope guard is unchanged and passes.
- Remote `verify`: see below.

**Remote verify:** `~/.claude/scripts/wegolite-remote-run.sh run --rm verify`, run from the worktree root on HEAD `2125e4aa` (snapshot=2125e4aa): **PASS**, `exit=0`, 774 s.
- Unit: 507 test files passed, 1 skipped.
- The e2e smoke subset passed (28 passed, including all 6 `tests/e2e/probe-shape.spec.ts` shapes, which check the hand-edited fixture).
- No browser spec printed an AI-fault warning.

**Note:** one expected stderr line appears in the unit run. In `tests/app/session-order.test.ts`, the test "does nothing without a lifecycle and for every other routed kind" dispatches every `EVENTS` entry through a harness router that has the default `aiFaultLog`. The new `aiFaulted` entry therefore prints `Wegolite: NPC AI fault "think" on entity 101 (not in the live world) in world epoch 0` once. The test passes. The line is the subscriber's correct no-world output, so it is cosmetic. I left it unchanged so as not to widen scope after the gate. A follow-up could pass a quiet `aiFaultLog` in that harness.

## Deviations from Plan

None in substance. Minor points:
- The `createEventRouter` doc comment now also names `aiFaultLog` among the subscribers it installs by default (accuracy only).
- `createAiFaultLog` takes the type-only `World` import in Task 1 rather than Task 2 (the type of its `subjectOf` helper).

## Known Stubs

None.

## Threat Flags

None. The new console and probe surface is the one the plan's threat model covers (T-dnv-01..06).

## Self-Check: PASSED

- FOUND: src/app/session/ai-fault-log.ts, tests/app/session/event-router-ai-fault.test.ts
- FOUND commits: afbbc62b, 0407190d, 2125e4aa (3 commits measured from 41d44ccc)

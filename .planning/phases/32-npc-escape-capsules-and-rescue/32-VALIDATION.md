---
phase: "32"
slug: "npc-escape-capsules-and-rescue"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-12-19"
---

# Phase 32 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.
> Seeded from `32-RESEARCH.md` § Validation Architecture before the discuss step; reconciled with the amended `32-CONTEXT.md` (D-05, D-06 to D-08) on 2026-12-19; the planner fills the per-task map.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest (+ fast-check), Playwright |
| **Config file** | `vitest.config.ts`, `playwright.config.ts` |
| **Quick run command** | `docker compose run --rm test npx vitest run <file>` |
| **Full suite command** | `docker compose run --rm test` (on the remote), `docker compose run --rm verify` for browser-facing plans |
| **Estimated runtime** | ~60 seconds targeted; the full suite on the remote |

---

## Sampling Rate

- **After every task commit:** the targeted test files of the task, `docker compose run --rm lint`, `docker compose run --rm typecheck`
- **After every plan wave:** the full unit suite on the remote; `verify` for render, UI and app plans
- **Before `/gsd-verify-work`:** remote `verify-full`, the three acceptance runs (20-seed, collisions, traffic) and `npm run test:oolite-src`
- **Max feedback latency:** 120 seconds for targeted runs

---

## Requirement → Test Map (from research)

| Req / SC | Behaviour | Type | Command | Exists? |
|----------|-----------|------|---------|---------|
| AI-10 | an abandoned police hull explodes 1,200 ticks after its ejection, no credit; a trader hulk persists | unit | `docker compose run --rm test npx vitest run tests/sim/world/abandon.test.ts` | ❌ W0 |
| AI-10 | abandonment order: offence broadcast, shipAttacked, roll, capsule, hulk; later same-tick hits see a hulk | unit | same | ❌ W0 |
| AI-10 | energy thresholds and the 1-in-4 roll (property over draws) | property | same | ❌ W0 |
| AI-17 | shuttle tree matches Oolite fixtures | oracle | `docker compose run --rm test npx vitest run tests/oracles/ai` | ❌ fixtures |
| AI-17 | capsule docks via the stand-in or lands; no approaching-surface landing | integration | `docker compose run --rm test npx vitest run tests/sim/ai/priority/shuttle.test.ts` | ❌ W0 |
| AI-17 | reachability: `shipLaunchedEscapePod` produced | guard | `docker compose run --rm test npx vitest run tests/guards/ai-reachability.test.ts` | ✅ (update) |
| LAW-05 | settlement branches, government draw, slave tonne before the import check | unit | `docker compose run --rm test npx vitest run tests/sim/law/rescue.test.ts` | ❌ W0 |
| LAW-05 | scoop widening, crew carried through the hold copies | unit | `docker compose run --rm test npx vitest run tests/sim/combat/scoop.test.ts` | ✅ (extend) |
| LAW-05 | hulk kill pays full bounty and is counted; capsule pays 0 | unit | `docker compose run --rm test npx vitest run tests/sim/law/bounty.test.ts` | ✅ (extend) |
| crew | `basicSetUp` vectors from the Oolite source | unit | `docker compose run --rm test npx vitest run tests/sim/world/crew.test.ts` | ✅ (extend) |
| names | name and description from seed are stable | unit | `docker compose run --rm test npx vitest run tests/ui/crew-name.test.ts` | ❌ W0 |
| render | capsule drawn; its explosion draws the approved "Collapse" look (D-06, `32-EXPLOSION-MOCKUP.md`); draw calls within `DRAW_CALL_BUDGET` | browser | `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test <spec>"` | ❌ W0 |
| render | the five Phase 29 wreck models draw their Oolite fragment bursts (D-08); one cloud mesh per texture, created on first use | unit + browser | `docker compose run --rm test npx vitest run tests/render/explosion-layer.test.ts` | ✅ (extend) |
| content | blur and fragment textures vendored with licence rows; `oolite-fragment-explosion` and `-b` compiled; wreck records carry `explosionType` | content | `docker compose run --rm assets npm run assets:check` | ✅ |
| docking report | several rescue lines shown | browser | same | ❌ W0 |
| budget | wreck gate dropped (D-05 option a); debris reserve remeasured with capsules and hulks (expected to stay 104, W 21) | unit | `docker compose run --rm test npx vitest run tests/sim/world/population/debris-reserve.test.ts` | ✅ |
| guards | capsule-explosion tripwire updated; docked entry; v2.5 seams | guard | `docker compose run --rm test npx vitest run tests/guards` | ✅ (update) |
| acceptance | 20-seed, collisions, traffic after the switch-on | acceptance | `npm run test:acceptance`, `test:acceptance:collisions`, `test:acceptance:traffic` (remote) | ✅ |

---

## Per-Task Verification Map

Filled by the planner on 2026-12-19: one row per task of the 14 plans. Every plan also carries `T-32-SC` (no package installs). "Secure Behavior" is the task's `<done>` line. "❌ W0" means the task creates the test file it runs (tests first in the same task, so no separate Wave 0 plan is needed). Remote-only runs (the full suite, `verify`, browser specs, the acceptance runs) are each plan's `<verification>` steps.

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 32-01-T1 | 32-01 | 1 | AI-17, LAW-05 | T-32-01, T-32-02, T-32-03 | The crew surname tables, the description and the rescue, capture and scoop texts are compiled verbatim from the vendored plist, pinned by a contract test, and the content drift check is clean. | tracer | `docker compose run --rm test npx vitest run tools/oolite-ingest/convert/comms.test.ts tests/contract/crew-texts.test.ts tests/guards && docker compose run --rm assets npm run assets:check && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-01-T2 | 32-01 | 1 | AI-17, LAW-05 | T-32-01, T-32-02, T-32-03 | The three textures are vendored from the pinned blobs with every licence row, their public copies are byte-identical, and the two fragment settings are compiled; the drift check is clean. | unit | `docker compose run --rm test npx vitest run tools/oolite-ingest/convert/textures.test.ts tools/oolite-ingest/convert/explosions.test.ts tests/guards tests/contract && docker compose run --rm assets npm run assets:check && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ⬜ |
| 32-01-T3 | 32-01 | 1 | AI-17, LAW-05 | T-32-01, T-32-02, T-32-03 | The debris records carry Oolite's explosion types, a burnt-out wreck's event names its model, no hash moved, and the tripwire allows exactly the two schemas. | unit | `docker compose run --rm test npx vitest run tools/oolite-ingest/convert/debris.test.ts tests/sim/world/kill.test.ts tests/app/session/event-router-wreck.test.ts tests/guards/capsule-explosion-tripwire.test.ts tests/sim tests/golden && docker compose run --rm assets npm run assets:check && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ⬜ |
| 32-02-T1 | 32-02 | 2 | LAW-05, AI-10 | T-32-04, T-32-05, T-32-06 | `makeCrew` returns a valid crew record from the keyed `crew` stream through the ported basicSetUp and castInRole, and the UI names it with the walker the sim used. | tracer | `docker compose run --rm test npx vitest run tests/sim/world/crew-character.test.ts tests/ui/crew-name.test.ts tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-02-T2 | 32-02 | 2 | LAW-05, AI-10 | T-32-04, T-32-05, T-32-06 | Oolite's own generated descriptions reproduce from the shared code, and the sim and the UI walk equal draws for every seed. | unit | `docker compose run --rm test npx vitest run tests/sim/world/crew-description-oracle.test.ts tests/sim/world/crew-character.property.test.ts tests/sim/world/crew-character.test.ts && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-02-T3 | 32-02 | 2 | LAW-05, AI-10 | T-32-04, T-32-05, T-32-06 | All castInRole roles, both origin rules and the species branch match Oolite; the UI describes the crew; a tampered insurance value cannot load. | unit | `docker compose run --rm test npx vitest run tests/sim/world/crew-character.test.ts tests/sim/world/crew.test.ts tests/ui/crew-name.test.ts tests/sim/world/crew-character.property.test.ts tests/sim/world tests/sim/combat tests/golden && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-03-T1 | 32-03 | 1 | AI-10 | T-32-07 | A busy world throws wrecks under the debris gate only, and worlds below 128 live are unchanged. | tracer | `docker compose run --rm test npx vitest run tests/sim/world/debris-cap.test.ts tests/sim/world tests/sim/combat tests/golden && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ⬜ |
| 32-03-T2 | 32-03 | 1 | AI-10 | T-32-07 | E-74, the PROJECT.md row and the CHANGELOG say the new gate; the reserve stays 104; the todo is closed. | unit | `docker compose run --rm test npx vitest run tests/sim/world/population/debris-reserve.test.ts tests/contract && docker compose run --rm lint` | ✅ | ⬜ |
| 32-04-T1 | 32-04 | 2 | AI-17 | T-32-08, T-32-09, T-32-10, T-32-11 | A capsule's `shipDestroyed` draws the collapse through one instanced shader mesh, every other explosion is unchanged, the capsule key has one spelling in src, and the todo is closed in the same commit. | tracer | `docker compose run --rm test npx vitest run tests/render/collapse.test.ts tests/render/explosion-layer.test.ts tests/app/session/event-router-capsule.test.ts tests/app/session/event-router-wreck.test.ts tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-04-T2 | 32-04 | 2 | AI-17 | T-32-08, T-32-09, T-32-10, T-32-11 | A capsule can be spawned from content facts, the test hook places deterministic capsules, and a browser spec proves the collapse's draw-call cost and lazy texture load. | unit | `docker compose run --rm test npx vitest run tests/sim/world/capsule.test.ts tests/contract/capsule-model.test.ts tests/sim tests/app tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-04-T3 | 32-04 | 2 | AI-17 | T-32-08, T-32-09, T-32-10, T-32-11 | The collapse looks like the approved mockup after the game's tone map, the divergence is recorded for reviewer agreement, and SC4 promises what is built. | unit | `docker compose run --rm test npx vitest run tests/render/collapse-tone.test.ts tests/render/collapse.test.ts tests/contract && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-05-T1 | 32-05 | 3 | AI-17 | T-32-12, T-32-13 | A wreck shows its model's Oolite clouds, each texture in its own lazily created mesh. | tracer | `docker compose run --rm test npx vitest run tests/render/explosion-layer.test.ts tests/render/collapse.test.ts tests/app/session/event-router-wreck.test.ts tests/app/session/event-router-capsule.test.ts tests/app/session/traffic.test.ts tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-05-T2 | 32-05 | 3 | AI-17 | T-32-12, T-32-13 | All five wreck models are covered, the layer's mesh count is bounded at 5, and nothing allocates per frame. | unit | `docker compose run --rm test npx vitest run tests/contract/wreck-explosions.test.ts tests/render/explosion-layer.test.ts tests/app/session/event-router-wreck.test.ts && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-05-T3 | 32-05 | 3 | AI-17 | T-32-12, T-32-13 | The documentation says what the wrecks now draw, and the todo is closed. | unit | `docker compose run --rm test npx vitest run tests/contract && docker compose run --rm lint` | ✅ | ⬜ |
| 32-06-T1 | 32-06 | 4 | AI-17 | T-32-14, T-32-15 | A capsule with the shuttle AI finds the station, flies there and docks out of the world. | tracer | `docker compose run --rm test npx vitest run tests/sim/ai/priority/shuttle.test.ts tests/sim/ai/priority tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-06-T2 | 32-06 | 4 | AI-17 | T-32-14, T-32-15 | The shuttle tree matches Oolite's recorded decisions; the old fixtures changed only in their headers; the manifest is current. | unit | `docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npx vitest run tests/sim/ai/priority/shuttle.replay.test.ts tests/sim/ai/priority tests/oracles/ai tools/ai-harness tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-06-T3 | 32-06 | 4 | AI-17 | T-32-14, T-32-15 | The world no longer delivers the event Oolite never delivers, the shuttle tree can set its landing flag, E-273 is correct, and the populator's shuttles are recorded as out of scope. | unit | `docker compose run --rm test npx vitest run tests/sim/npc/land.test.ts tests/sim/ai/priority/handlers.test.ts tests/sim/ai/priority/responses.property.test.ts tests/sim/ai/priority/shuttle.test.ts tests/sim tests/golden tests/contract tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-07-T1 | 32-07 | 5 | AI-10, AI-17 | T-32-16, T-32-17, T-32-18 | With the ejection facts present, a losing NPC ship launches a crewed capsule with the shuttle AI and becomes a hulk in Oolite's order; without them nothing moves. | tracer | `docker compose run --rm test npx vitest run tests/sim/world/abandon.test.ts tests/sim/world/eject-capsule.test.ts tests/sim/combat tests/golden tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-07-T2 | 32-07 | 5 | AI-10, AI-17 | T-32-16, T-32-17, T-32-18 | The rule, its edges and the crew's role and origin match Oolite, with properties over the inputs. | unit | `docker compose run --rm test npx vitest run tests/sim/world/abandon.test.ts tests/sim/world/abandon.property.test.ts tests/sim/combat/hit-reaction.test.ts tests/sim/world tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-07-T3 | 32-07 | 5 | AI-10, AI-17 | T-32-16, T-32-17, T-32-18 | The manifest knows who launches the escape pod, and both divergences are recorded for review. | unit | `docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npx vitest run tools/ai-harness tests/guards tests/contract && docker compose run --rm lint` | ✅ | ⬜ |
| 32-08-T1 | 32-08 | 5 | LAW-05, AI-17 | T-32-19, T-32-20, T-32-21 | The player's scoop tows and scoops a capsule, and the hold entry and the event carry its crew. | tracer | `docker compose run --rm test npx vitest run tests/sim/combat/scoop-capsule.test.ts tests/sim/combat tests/sim/world tests/golden tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-08-T2 | 32-08 | 5 | LAW-05, AI-17 | T-32-19, T-32-20, T-32-21 | Scooping a capsule tells the player whom they captured or rescued, by name, as Oolite does. | unit | `docker compose run --rm test npx vitest run tests/app/session/event-router-scoop-crew.test.ts tests/app/session/crew-content.test.ts tests/app/session tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-08-T3 | 32-08 | 5 | LAW-05, AI-17 | T-32-19, T-32-20, T-32-21 | A capsule let go flies again with a fresh shuttle AI, and NPC salvagers keep its crew. | unit | `docker compose run --rm test npx vitest run tests/sim/world/tow-capsule.test.ts tests/sim/world/npc-salvage-capsule.test.ts tests/sim/world tests/sim/ai tests/sim/combat tests/persistence tests/golden tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-09-T1 | 32-09 | 6 | AI-10 | T-32-22, T-32-23, T-32-24 | An abandoned police or defender hull destroys itself 10 s after ejecting, no other hulk is attacked, and SC1, AI-10 and E-320 say so. | tracer | `docker compose run --rm test npx vitest run tests/sim/world/self-destruct.test.ts tests/sim/ai/priority/responses.property.test.ts tests/sim/ai tests/sim/world tests/contract tests/golden tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-09-T2 | 32-09 | 6 | AI-10 | T-32-22, T-32-23, T-32-24 | A hulk coasts on and stops at Oolite's reduced thrust instead of freezing. | unit | `docker compose run --rm test npx vitest run tests/sim/world/hulk-motion.test.ts tests/sim/world tests/sim/npc tests/golden tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-09-T3 | 32-09 | 6 | AI-10 | T-32-22, T-32-23, T-32-24 | The self-destruct timer is an absolute tick that survives a save and a load, and the step says how hulks move and explode. | unit | `docker compose run --rm test npx vitest run tests/sim/world/self-destruct.test.ts tests/sim/world/snapshot-codec.test.ts tests/sim/world/sanitize.test.ts && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-10-T1 | 32-10 | 7 | AI-10 | T-32-25, T-32-26 | Destroying a hulk pays its full bounty and counts; a capsule pays nothing. | tracer | `docker compose run --rm test npx vitest run tests/sim/combat/kill-credit-hulk.test.ts tests/sim/law/bounty.test.ts tests/sim/combat tests/sim/law && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-10-T2 | 32-10 | 7 | AI-10 | T-32-25, T-32-26 | The AI sees hulks as derelicts, knows which ships still carry a pod, and the police capsule scan is Oolite's predicate. | unit | `docker compose run --rm test npx vitest run tests/sim/world/view-hulk.test.ts tests/sim/ai/priority/law.replay.test.ts tests/sim/ai tests/sim/world/view.test.ts tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-10-T3 | 32-10 | 7 | AI-10 | T-32-25, T-32-26 | Hulks get no proximity alert, and the crew and police-scan rows say what is true now. | unit | `docker compose run --rm test npx vitest run tests/sim/npc/proximity-hulk.test.ts tests/sim/npc tests/contract && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-11-T1 | 32-11 | 6 | AI-17, LAW-05 | T-32-27, T-32-28 | A scooped capsule jettisoned by the player flies again with its crew and a fresh shuttle AI. | tracer | `docker compose run --rm test npx vitest run tests/sim/combat/jettison-capsule.test.ts tests/sim/combat/jettison.test.ts tests/sim/combat/jettison-broadcast.test.ts tests/sim/world/eject-capsule.test.ts tests/sim/world/abandon.test.ts tests/golden && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-11-T2 | 32-11 | 6 | AI-17, LAW-05 | T-32-27, T-32-28 | An NPC that salvaged a capsule relaunches it as Oolite does. | unit | `docker compose run --rm test npx vitest run tests/sim/world/npc-dump-capsule.test.ts tests/sim/world tests/sim/ai tests/golden && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-12-T1 | 32-12 | 6 | LAW-05 | T-32-29, T-32-30, T-32-31, T-32-32 | Docking with an insured crew pays the insurance and shows Oolite's rescue line before the fine. | tracer | `docker compose run --rm test npx vitest run tests/sim/law/rescue.test.ts tests/sim/rng.test.ts tests/ui/rescue-report.test.ts tests/app/session/event-router-rescue.test.ts tests/app/session tests/sim/law tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-12-T2 | 32-12 | 6 | LAW-05 | T-32-29, T-32-30, T-32-31, T-32-32 | The station home shows one docking report: the rescues first, then the fine, with the tag only for a fine. | unit | `docker compose run --rm test npx vitest run tests/ui/docked-report.test.ts tests/ui tests/app/session tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-12-T3 | 32-12 | 6 | LAW-05 | T-32-29, T-32-30, T-32-31, T-32-32 | Every branch of the settlement is proven, and a browser journey scoops, docks and is paid. | unit | `docker compose run --rm test npx vitest run tests/sim/law/rescue.test.ts tests/sim/law/rescue.property.test.ts tests/sim/law && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-13-T1 | 32-13 | 8 | LAW-05, AI-17 | T-32-33, T-32-34 | The first capsule in scanner range teaches the player what it is for, once. | tracer | `docker compose run --rm test npx vitest run tests/app/hints.test.ts tests/sim/world/capsule-near.test.ts tests/settings tests/app tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-13-T2 | 32-13 | 8 | LAW-05, AI-17 | T-32-33, T-32-34 | A browser spec proves the hint shows once and stays seen. | unit | `docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ⬜ |
| 32-13-T3 | 32-13 | 8 | LAW-05, AI-17 | T-32-33, T-32-34 | The hint and the crew-name differences are recorded for the reviewers. | unit | `docker compose run --rm test npx vitest run tests/contract && docker compose run --rm lint` | ✅ | ⬜ |
| 32-14-T1 | 32-14 | 9 | AI-10, AI-17, LAW-05 | T-32-35, T-32-36, T-32-37 | In an AI-on session an NPC losing a fight can abandon ship, as in Oolite, and the twin sees the same. | tracer | `docker compose run --rm test npx vitest run tests/app/session/step-options.test.ts tests/app/session/sim-driver.test.ts tests/sim/world/ejection-switch.test.ts tests/golden tests/guards tests/sim/world && docker compose run --rm lint && docker compose run --rm typecheck` | ❌ W0 (created by the task) | ⬜ |
| 32-14-T2 | 32-14 | 9 | AI-10, AI-17, LAW-05 | T-32-35, T-32-36, T-32-37 | The budget is proven with the capsule counted, and the stale records say what the game now does. | unit | `docker compose run --rm test npx vitest run tests/sim/world/population/debris-reserve.test.ts tests/contract && docker compose run --rm lint` | ✅ | ⬜ |
| 32-14-T3 | 32-14 | 9 | AI-10, AI-17, LAW-05 | T-32-35, T-32-36, T-32-37 | The three acceptance runs and the Oolite-source run pass with ejection on, and the SUMMARY records them. | acceptance | `/home/opencode/.claude/scripts/wegolite-remote-run.sh run --rm test npm run test:acceptance && /home/opencode/.claude/scripts/wegolite-remote-run.sh run --rm test npm run test:acceptance:collisions && docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npm run test:oolite-src` | ✅ | ⬜ |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

Each test file below is created first by the task that needs it (tests before code, in the same task), so no plan waits on a separate Wave 0.

- [ ] `tests/sim/world/crew-character.test.ts`, `crew-character.property.test.ts`, `crew-description-oracle.test.ts`, `tests/ui/crew-name.test.ts` — LAW-05, AI-10 crew (plan 32-02)
- [ ] `tests/sim/world/capsule.test.ts`, `tests/contract/capsule-model.test.ts`, `tests/render/collapse.test.ts`, `tests/render/collapse-tone.test.ts`, `tests/e2e/capsule-collapse.spec.ts` — AI-17 capsule and its collapse (plan 32-04)
- [ ] `tests/contract/wreck-explosions.test.ts` — the wreck fragments (plan 32-05)
- [ ] `tests/sim/ai/priority/shuttle.test.ts`, `shuttle.replay.test.ts` and the shuttle oracle fixtures recorded with `tools/ai-harness` — AI-17 (plan 32-06)
- [ ] `tests/sim/world/abandon.test.ts`, `abandon.property.test.ts`, `tests/sim/world/eject-capsule.test.ts`, `tests/sim/combat/hit-reaction.test.ts` — AI-10 (plan 32-07)
- [ ] `tests/sim/combat/scoop-capsule.test.ts`, `tests/sim/world/tow-capsule.test.ts`, `tests/sim/world/npc-salvage-capsule.test.ts`, `tests/app/session/crew-content.test.ts` — LAW-05 scoop (plan 32-08)
- [ ] `tests/sim/world/self-destruct.test.ts`, `tests/sim/world/hulk-motion.test.ts` — AI-10 police self-destruct and hulk coast (plan 32-09)
- [ ] `tests/sim/combat/kill-credit-hulk.test.ts`, `tests/sim/world/view-hulk.test.ts`, `tests/sim/npc/proximity-hulk.test.ts` — AI-10 hulk consequences (plan 32-10)
- [ ] `tests/sim/combat/jettison-capsule.test.ts`, `tests/sim/world/npc-dump-capsule.test.ts` — D-10 (plan 32-11)
- [ ] `tests/sim/law/rescue.test.ts`, `rescue.property.test.ts`, `tests/ui/rescue-report.test.ts`, `tests/ui/docked-report.test.ts`, `tests/e2e/capsule-rescue.spec.ts` — LAW-05 settlement and docking report (plan 32-12)
- [ ] `tests/sim/world/capsule-near.test.ts`, `tests/e2e/capsule-hint.spec.ts` — D-13 hint (plan 32-13)
- [ ] `tests/sim/world/ejection-switch.test.ts` — the switch-on (plan 32-14)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| abandonment rate against headless Oolite | AI-10 | needs the reference container on the remote; compared in Phase 33 | `tools/oolite-reference/run-remote.sh` per its README |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 120s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending

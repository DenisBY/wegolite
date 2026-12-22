---
phase: "32"
slug: "npc-escape-capsules-and-rescue"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: validated
nyquist_compliant: true
wave_0_complete: true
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
| AI-10 | an abandoned police hull explodes 1,200 ticks after its ejection, no credit; a trader hulk persists | unit | `docker compose run --rm test npx vitest run tests/sim/world/abandon.test.ts` | ✅ |
| AI-10 | abandonment order: offence broadcast, shipAttacked, roll, capsule, hulk; later same-tick hits see a hulk | unit | same | ✅ |
| AI-10 | energy thresholds and the 1-in-4 roll (property over draws) | property | same | ✅ |
| AI-17 | shuttle tree matches Oolite fixtures | oracle | `docker compose run --rm test npx vitest run tests/oracles/ai` | ✅ |
| AI-17 | capsule docks via the stand-in or lands; no approaching-surface landing | integration | `docker compose run --rm test npx vitest run tests/sim/ai/priority/shuttle.test.ts` | ✅ |
| AI-17 | reachability: `shipLaunchedEscapePod` produced | guard | `docker compose run --rm test npx vitest run tests/guards/ai-reachability.test.ts` | ✅ |
| LAW-05 | settlement branches, government draw, slave tonne before the import check | unit | `docker compose run --rm test npx vitest run tests/sim/law/rescue.test.ts` | ✅ |
| LAW-05 | scoop widening, crew carried through the hold copies | unit | `docker compose run --rm test npx vitest run tests/sim/combat/scoop.test.ts` | ✅ |
| LAW-05 | hulk kill pays full bounty and is counted; capsule pays 0 | unit | `docker compose run --rm test npx vitest run tests/sim/law/bounty.test.ts` | ✅ |
| crew | `basicSetUp` vectors from the Oolite source | unit | `docker compose run --rm test npx vitest run tests/sim/world/crew.test.ts` | ✅ |
| names | name and description from seed are stable | unit | `docker compose run --rm test npx vitest run tests/ui/crew-name.test.ts` | ✅ |
| render | capsule drawn; its explosion draws the approved "Collapse" look (D-06, `32-EXPLOSION-MOCKUP.md`); draw calls within `DRAW_CALL_BUDGET` | browser | `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test <spec>"` | ✅ |
| render | the five Phase 29 wreck models draw their Oolite fragment bursts (D-08); one cloud mesh per texture, created on first use | unit + browser | `docker compose run --rm test npx vitest run tests/render/explosion-layer.test.ts` | ✅ |
| content | blur and fragment textures vendored with licence rows; `oolite-fragment-explosion` and `-b` compiled; wreck records carry `explosionType` | content | `docker compose run --rm assets npm run assets:check` | ✅ |
| docking report | several rescue lines shown | browser | same | ✅ |
| budget | wreck gate dropped (D-05 option a); debris reserve remeasured with capsules and hulks (expected to stay 104, W 21) | unit | `docker compose run --rm test npx vitest run tests/sim/world/population/debris-reserve.test.ts` | ✅ |
| guards | capsule-explosion tripwire updated; docked entry; v2.5 seams | guard | `docker compose run --rm test npx vitest run tests/guards` | ✅ |
| acceptance | 20-seed, collisions, traffic after the switch-on | acceptance | `npm run test:acceptance`, `test:acceptance:collisions`, `test:acceptance:traffic` (remote) | ✅ |

---

## Per-Task Verification Map

Filled by the planner on 2026-12-19: one row per task of the 14 plans. Revised on 2026-12-20 after the round-1 plan review (REVIEWS.md at ec726f0a). Revised again after rounds 2 to 6 (REVIEWS.md at 177223f9, 9f48d9b8, 69e725d2, 2299ed40, e990fdfc). Every plan also carries `T-32-SC` (no package installs). "Secure Behavior" is the task's `<done>` line. "❌ W0" means the task creates the test file it runs (tests first in the same task, so no separate Wave 0 plan is needed). Remote-only runs (the full suite, `verify`, browser specs, the acceptance runs) are each plan's `<verification>` steps.

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 32-01-T1 | 32-01 | 1 | AI-17, LAW-05 | T-32-01, T-32-02, T-32-03 | The crew surname tables, the description and the rescue, capture and scoop texts are compiled verbatim from the vendored plist under a schema that accepts them, pinned by a contract test, with the comms golden, the exact variables list and the ASSETS.md digest current; the content drift check is clean. | tracer | `docker compose run --rm test npx vitest run tools/oolite-ingest/convert/comms.test.ts tests/contract/crew-texts.test.ts tests/content tests/ui/comms-text.test.ts tests/compliance-assets.test.ts tests/guards && docker compose run --rm assets npm run assets:check && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-01-T2 | 32-01 | 1 | AI-17, LAW-05 | T-32-01, T-32-02, T-32-03 | The three textures are vendored from the pinned blobs with every licence row, their public copies are byte-identical, and the two fragment settings are compiled; the drift check is clean. | unit | `docker compose run --rm test npx vitest run tools/oolite-ingest/convert/textures.test.ts tools/oolite-ingest/convert/explosions.test.ts tests/content tests/compliance-assets.test.ts tests/guards tests/contract && docker compose run --rm assets npm run assets:check && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-01-T3 | 32-01 | 1 | AI-17, LAW-05 | T-32-01, T-32-02, T-32-03 | The debris records carry Oolite's explosion types (the wreck lists and the barrel's and alloy's builtin list), the debris golden and exact case follow, a burnt-out wreck's event names its model, no sim hash moved, and the tripwire allows exactly the two schemas. | unit | `docker compose run --rm test npx vitest run tools/oolite-ingest/convert/debris.test.ts tests/sim/world/kill.test.ts tests/app/session/event-router-wreck.test.ts tests/guards/capsule-explosion-tripwire.test.ts tests/content tests/compliance-assets.test.ts tests/sim tests/golden && docker compose run --rm assets npm run assets:check && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-02-T1 | 32-02 | 2 | LAW-05, AI-10 | T-32-04, T-32-05, T-32-06 | `makeCrew` returns a valid crew record from the keyed `crew` stream through the ported basicSetUp and castInRole, and the UI names it with the walker the sim used. | tracer | `docker compose run --rm test npx vitest run tests/sim/world/crew-character.test.ts tests/ui/crew-name.test.ts tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-02-T2 | 32-02 | 2 | LAW-05, AI-10 | T-32-04, T-32-05, T-32-06 | At least 240 of Oolite's 256 galaxy-0 descriptions reproduce from the shared code, every other one is pinned with its reason, and the sim and the UI walk equal draws for every seed. | unit | `docker compose run --rm test npx vitest run tests/sim/world/crew-description-oracle.test.ts tests/sim/world/crew-character.property.test.ts tests/sim/world/crew-character.test.ts && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-02-T3 | 32-02 | 2 | LAW-05, AI-10 | T-32-04, T-32-05, T-32-06 | All castInRole roles, both origin rules and the species branch match Oolite; the UI describes the crew from the one content object; a tampered insurance value cannot load through `isCrewRecord`, the snapshot codec or the hold pod path. | unit | `docker compose run --rm test npx vitest run tests/sim/world/crew-character.test.ts tests/sim/world/crew.test.ts tests/sim/world/capsule-records.test.ts tests/sim/world/snapshot-codec.test.ts tests/ui/crew-name.test.ts tests/sim/world/crew-character.property.test.ts tests/sim/world tests/sim/combat tests/golden && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-02-T4 | 32-02 | 2 | LAW-05, AI-10 | T-32-45 | Oolite's own crew characters, measured in the reference container, are reproduced by the port with the measured name order, `+` order and capitalisation, and the SUMMARY records those outcomes for plan 32-13 (or records that the measurement could not be made and why). | oracle | `docker compose run --rm test npx vitest run tests/sim/world/crew-character.oolite.test.ts tests/sim/world/crew-character.test.ts tests/sim/world/crew-description-oracle.test.ts tests/ui/crew-name.test.ts tests/compliance-assets.test.ts tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-03-T1 | 32-03 | 1 | AI-10 | T-32-07 | A busy world throws wrecks under the debris gate only (243 admitted, 244 refused), worlds below 128 live are unchanged, and E-74, the PROJECT.md row, the CHANGELOG line and the todo move are in the code's commit. | tracer | `docker compose run --rm test npx vitest run tests/sim/world/debris-cap.test.ts tests/sim/world tests/sim/combat tests/golden tests/contract && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-03-T2 | 32-03 | 1 | AI-10 | T-32-07 | The reserve stays 104 with W 21, recorded for the SUMMARY. | unit | `docker compose run --rm test npx vitest run tests/sim/world/population/debris-reserve.test.ts` | ✅ | ✅ green |
| 32-04-T1 | 32-04 | 2 | AI-17 | T-32-08, T-32-09, T-32-10, T-32-11 | A capsule's `shipDestroyed` draws the collapse through one instanced shader mesh, every other explosion is unchanged, the capsule key has one spelling in src, and the todo is closed in the same commit. | tracer | `docker compose run --rm test npx vitest run tests/render/collapse.test.ts tests/render/explosion-layer.test.ts tests/app/session/event-router-capsule.test.ts tests/app/session/event-router-wreck.test.ts tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-04-T2 | 32-04 | 2 | AI-17 | T-32-08, T-32-09, T-32-10, T-32-11 | A capsule can be spawned from content facts, the test hook places deterministic capsules, and a browser spec proves the collapse is drawn (one call more after the kill than after it ends) within the draw-call budget, in a scene pinned by world seed and capsule id (the id by a fixed spawn sequence with AI and repopulation off) whose kill leaves no debris (the live-entity count, read after every tick once a frame has published it, as a consistency check, is constant over the interval except for the kill's drop by exactly one, and no debris model is requested), and that its texture loads lazily. | unit | `docker compose run --rm test npx vitest run tests/sim/world/capsule.test.ts tests/contract/capsule-model.test.ts tests/sim tests/app tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-04-T3 | 32-04 | 2 | AI-17 | T-32-08, T-32-09, T-32-10, T-32-11 | The collapse looks like the approved mockup after the game's tone map, the divergence is recorded for reviewer agreement, and SC4 promises what is built. | unit | `docker compose run --rm test npx vitest run tests/render/collapse-tone.test.ts tests/render/collapse.test.ts tests/contract && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-05-T1 | 32-05 | 3 | AI-17 | T-32-12, T-32-13 | A wreck shows its model's Oolite clouds, each texture in its own lazily created mesh. | tracer | `docker compose run --rm test npx vitest run tests/render/explosion-layer.test.ts tests/render/collapse.test.ts tests/app/session/event-router-wreck.test.ts tests/app/session/event-router-capsule.test.ts tests/app/session/traffic.test.ts tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-05-T2 | 32-05 | 3 | AI-17 | T-32-12, T-32-13 | All five wreck models are covered, the layer's mesh count is bounded at 5, and nothing allocates per frame. | unit | `docker compose run --rm test npx vitest run tests/contract/wreck-explosions.test.ts tests/render/explosion-layer.test.ts tests/app/session/event-router-wreck.test.ts && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-05-T3 | 32-05 | 3 | AI-17 | T-32-12, T-32-13 | The documentation says what the wrecks now draw, and the todo is closed. | unit | `docker compose run --rm test npx vitest run tests/contract && docker compose run --rm lint` | ✅ | ✅ green |
| 32-06-T1 | 32-06 | 4 | AI-17 | T-32-14, T-32-15, T-32-46 | A capsule with the shuttle AI finds the station, flies there and docks out of the world; the AI zone knows a capsule by the view's fact; the shuttle tree's constants are in `TREE_CONSTANTS`, its landing flag is no longer cut, and the shuttle factory is behind the guard; the shuttle script is pinned and the reach manifest and its totals are current in the same commit, with the select-station fixture witnessing the new draw site and the family named, so the commit is green. | tracer | `docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npx vitest run tests/sim/ai/priority/shuttle.test.ts tests/sim/ai/priority tests/sim/world/view.test.ts tests/guards tests/oracles/ai tools/ai-harness && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-06-T2 | 32-06 | 4 | AI-17 | T-32-14, T-32-15 | The shuttle tree matches Oolite's recorded decisions, including a near-edge choice the `4 *` mutation would change; the shuttle family is replayed and named; the manifest is current. | unit | `docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npx vitest run tests/sim/ai/priority/shuttle.replay.test.ts tests/sim/ai/priority tests/oracles/ai tools/ai-harness tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-06-T3 | 32-06 | 4 | AI-17 | T-32-14, T-32-15 | The world no longer delivers the event Oolite never delivers, a capsule bound for the planet lands and leaves, E-273 is correct, and the populator's shuttles are recorded as out of scope. | unit | `docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npx vitest run tests/sim/npc/land.test.ts tests/sim/ai/priority/handlers.test.ts tests/sim/ai/priority/responses.property.test.ts tests/sim/ai/priority/shuttle.test.ts tests/sim tests/golden tests/contract tests/guards tests/oracles/ai tools/ai-harness && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-07-T1 | 32-07 | 5 | AI-10, AI-17 | T-32-16, T-32-17, T-32-18, T-32-47 | With the ejection facts present, a losing NPC ship launches a crewed capsule with the shuttle AI and becomes a hulk in Oolite's order, its earlier reactions heard first and a refusal leaving the old path exact; the producer, the guard and the hit test move with the code; without the facts nothing moves. | tracer | `docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npx vitest run tests/sim/world/abandon.test.ts tests/sim/world/eject-capsule.test.ts tests/sim/combat tests/golden tests/guards tests/oracles/ai tools/ai-harness && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-07-T2 | 32-07 | 5 | AI-10, AI-17 | T-32-16, T-32-17, T-32-18 | The rule, its edges, the hulk's later hits and the crew's role and origin for every launch, patrol and escort kind match Oolite, the populated and the launched station patrol told apart by their creation marker; a capsule is never an escort; properties hold over the inputs. | unit | `docker compose run --rm test npx vitest run tests/sim/world/abandon.test.ts tests/sim/world/abandon.property.test.ts tests/sim/world/escort-capsule.test.ts tests/sim/combat/hit-reaction.test.ts tests/sim/world tests/sim/npc tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-07-T3 | 32-07 | 5 | AI-10, AI-17 | T-32-16, T-32-17, T-32-18 | The keyed crew streams with each mapping, the cleared target and the escort pilot role's timing are recorded for review. | unit | `docker compose run --rm test npx vitest run tests/contract tests/guards && docker compose run --rm lint` | ✅ | ✅ green |
| 32-08-T1 | 32-08 | 6 | LAW-05, AI-17 | T-32-19, T-32-20, T-32-21 | The player's scoop tows and scoops a capsule, and the hold entry and the event carry its crew. | tracer | `docker compose run --rm test npx vitest run tests/sim/combat/scoop-capsule.test.ts tests/sim/combat tests/sim/world tests/golden tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-08-T2 | 32-08 | 6 | LAW-05, AI-17 | T-32-19, T-32-20, T-32-21 | Scooping a capsule tells the player whom they captured or rescued, by name, as Oolite does. | unit | `docker compose run --rm test npx vitest run tests/app/session/event-router-scoop-crew.test.ts tests/app/session/crew-content.test.ts tests/app/session tests/app tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-08-T3 | 32-08 | 6 | LAW-05, AI-17 | T-32-19, T-32-20, T-32-21 | A capsule let go flies again with a fresh shuttle AI, and NPC salvagers keep its crew. | unit | `docker compose run --rm test npx vitest run tests/sim/world/tow-capsule.test.ts tests/sim/world/npc-salvage-capsule.test.ts tests/sim/world tests/sim/ai tests/sim/combat tests/persistence tests/golden tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-09-T1 | 32-09 | 7 | AI-10 | T-32-22, T-32-23, T-32-24 | An abandoned police or defender hull (the `police` tree and the CLASS_POLICE `defense-ship` tree) destroys itself 10 s after ejecting, one that abandons before its handlers are set does not, no other hulk is attacked, and SC1, AI-10 and E-320 say so. | tracer | `docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npx vitest run tests/sim/world/self-destruct.test.ts tests/sim/ai/priority/responses.property.test.ts tests/sim/ai tests/sim/world tools/ai-harness tests/oracles/ai tests/contract tests/golden tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-09-T2 | 32-09 | 7 | AI-10 | T-32-22, T-32-23, T-32-24 | A hulk coasts on and stops at Oolite's reduced thrust instead of freezing, and never directs a ship that still names it as owner. | unit | `docker compose run --rm test npx vitest run tests/sim/world/hulk-motion.test.ts tests/sim/world tests/sim/npc tests/golden tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-09-T3 | 32-09 | 7 | AI-10 | T-32-22, T-32-23, T-32-24 | The self-destruct timer is an absolute tick that survives a save and a load, and the step says how hulks move and explode. | unit | `docker compose run --rm test npx vitest run tests/sim/world/self-destruct.test.ts tests/sim/world/snapshot-codec.test.ts tests/sim/world/sanitize.test.ts && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-10-T1 | 32-10 | 8 | AI-10 | T-32-25, T-32-26 | The scanner shows a hulk and a capsule as cargo; destroying a hulk pays its full bounty and counts; a capsule pays nothing; the capsule browser specs read the capsule as a cargo blip. | tracer | `docker compose run --rm test npx vitest run tests/sim/combat/kill-credit-hulk.test.ts tests/sim/law/bounty.test.ts tests/sim/world/contacts.test.ts tests/ui/hud-model.test.ts tests/sim/combat tests/sim/law tests/app tests/ui && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-10-T2 | 32-10 | 8 | AI-10 | T-32-25, T-32-26 | The AI sees hulks as derelicts, knows which ships still carry a pod, the police capsule scan is Oolite's predicate on the view's capsule fact, and the reach manifest and E-368 say it is ported. | unit | `docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npx vitest run tests/sim/world/view-hulk.test.ts tests/sim/ai/priority/law.replay.test.ts tests/sim/ai tests/sim/world/view.test.ts tools/ai-harness tests/oracles/ai tests/contract tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-10-T3 | 32-10 | 8 | AI-10 | T-32-25, T-32-26 | Hulks get no proximity alert, and the crew row says what is true now. | unit | `docker compose run --rm test npx vitest run tests/sim/npc/proximity-hulk.test.ts tests/sim/npc/proximity.test.ts tests/sim/npc tests/contract && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-11-T1 | 32-11 | 7 | AI-17, LAW-05 | T-32-27, T-32-28 | A scooped capsule jettisoned by the player flies again with its crew and a fresh shuttle AI. | tracer | `docker compose run --rm test npx vitest run tests/sim/combat/jettison-capsule.test.ts tests/sim/combat/jettison.test.ts tests/sim/combat/jettison-broadcast.test.ts tests/sim/world/eject-capsule.test.ts tests/sim/world/abandon.test.ts tests/guards tests/golden && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-11-T2 | 32-11 | 7 | AI-17, LAW-05 | T-32-27, T-32-28 | An NPC that salvaged a capsule relaunches it as Oolite does, and its death releases the capsule as a capsule. | unit | `docker compose run --rm test npx vitest run tests/sim/world/npc-dump-capsule.test.ts tests/sim/world/salvager-death-capsule.test.ts tests/sim/world tests/sim/combat tests/sim/ai tests/guards tests/golden && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-12-T1 | 32-12 | 7 | LAW-05 | T-32-29, T-32-30, T-32-31, T-32-32 | Docking with an insured crew pays the insurance and shows Oolite's rescue line, with one currency sign and no tag, before the fine; a refused credit total keeps the crew in the hold. | tracer | `docker compose run --rm test npx vitest run tests/sim/law/rescue.test.ts tests/sim/rng.test.ts tests/ui/rescue-report.test.ts tests/app/session/event-router-rescue.test.ts tests/app/session/dock-fine.test.ts tests/app/session tests/ui tests/sim/law tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-12-T2 | 32-12 | 7 | LAW-05 | T-32-29, T-32-30, T-32-31, T-32-32 | The station home shows one docking report: the rescues first, then the fine, with the tag only for a fine, and the CHANGELOG says so. | unit | `docker compose run --rm test npx vitest run tests/ui/docked-report.test.ts tests/ui tests/app/session tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-12-T3 | 32-12 | 7 | LAW-05 | T-32-29, T-32-30, T-32-31, T-32-32 | Every branch of the settlement is proven, and a browser journey scoops, docks and is paid. | unit | `docker compose run --rm test npx vitest run tests/sim/law/rescue.test.ts tests/sim/law/rescue.property.test.ts tests/sim/law && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-13-T1 | 32-13 | 9 | LAW-05, AI-17 | T-32-33, T-32-34 | The first capsule in scanner range teaches the player what it is for, once. | tracer | `docker compose run --rm test npx vitest run tests/app/hints.test.ts tests/sim/world/capsule-near.test.ts tests/settings tests/app tests/guards && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-13-T2 | 32-13 | 9 | LAW-05, AI-17 | T-32-33, T-32-34 | A browser spec proves the hint shows once and stays seen. | unit | `docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-13-T3 | 32-13 | 9 | LAW-05, AI-17 | T-32-33, T-32-34 | The hint, the crew-name facts, the settlement draw and the relaunch speed are recorded for the reviewers, and the fine report's row names the "Docking Report" card. | unit | `docker compose run --rm test npx vitest run tests/contract && docker compose run --rm lint` | ✅ | ✅ green |
| 32-14-T1 | 32-14 | 10 | AI-10, AI-17, LAW-05 | T-32-35, T-32-36, T-32-37 | In an AI-on session an NPC losing a fight can abandon ship, as in Oolite, and the twin sees the same. | tracer | `docker compose run --rm test npx vitest run tests/app/session/step-options.test.ts tests/app/session/sim-driver.test.ts tests/sim/world/ejection-switch.test.ts tests/golden tests/guards tests/sim/world && docker compose run --rm lint && docker compose run --rm typecheck` | ✅ | ✅ green |
| 32-14-T2 | 32-14 | 10 | AI-10, AI-17, LAW-05 | T-32-35, T-32-36, T-32-37 | The budget is proven with the capsule counted, and the stale records say what the game now does. | unit | `docker compose run --rm test npx vitest run tests/sim/world/population/debris-reserve.test.ts tests/contract && docker compose run --rm lint` | ✅ | ✅ green |
| 32-14-T3 | 32-14 | 10 | AI-10, AI-17, LAW-05 | T-32-35, T-32-36, T-32-37 | After a non-skippable positive control shows that the recording wrapper sees a known laser hit, each staging primitive is proven on the soak's own world (`trafficTwin`) before the rules file is committed (a staged attacker, paired with the first victim of its class in id order that has one, keeps attacking its victim without fleeing at each of its reconsiderations up to its real hit, which reaches `shouldAbandon`; the defender, engaged once its launch ended, and its aggressor hold each other), and the companion run shows hit-triggered abandonments in every proven class in two populated worlds (fights engaged through the AI's own control between ships that are not allied, pirate attackers that fight near the station, the defender staged through the station's own launch rule, each skipped class printed with its reason, an unproven class kept as a reading whose rules plans 32-07 and 32-09 carry), capsules that chose their body docking and landing with the matching retirement reason, the survival cohort fully observed and the self-destruct cohort too when a police or defender proof passed, handlerless hulks apart, the debris-gate refusals counted where the gate decides, and every traffic rule clean; AGENTS.md lists it among the hand runs. | measure | `docker compose run --rm lint && docker compose run --rm typecheck && /home/opencode/.claude/scripts/wegolite-remote-run.sh run --rm test npx vitest run --config vitest.measure.config.ts tests/measure/ejection-staging.measure.ts tests/measure/ejection-soak.measure.ts` | ✅ | ✅ green |
| 32-14-T4 | 32-14 | 10 | AI-10, AI-17, LAW-05 | T-32-35, T-32-36, T-32-37 | The three acceptance runs and the Oolite-source run pass with ejection on, and the SUMMARY records them with the shuttle count per traffic seed. | acceptance | `/home/opencode/.claude/scripts/wegolite-remote-run.sh run --rm test npm run test:acceptance && /home/opencode/.claude/scripts/wegolite-remote-run.sh run --rm test npm run test:acceptance:collisions && docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npm run test:oolite-src` | ✅ | ✅ green |

Green evidence: the 74 vitest files cited in this map re-run locally in the container on 2026-12-21 (74 files, 3,428 tests, all passed, with `OOLITE_SRC` mounted). Remote at be4ada68, all exit 0: `verify`, `verify-full` (including the three browser specs `capsule-collapse`, `capsule-rescue`, `capsule-hint`), lint, the 20-seed acceptance run and the traffic run; collisions and the companion ejection run (`tests/measure/ejection-*`) at 08517b37; `test:oolite-src` 1,629/1,629. See 32-VERIFICATION.md (5/5 success criteria).

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

Each test file below is created first by the task that needs it (tests before code, in the same task), so no plan waits on a separate Wave 0.

- [x] `tests/contract/crew-texts.test.ts` — the crew and rescue texts contract (plan 32-01)
- [x] `tests/sim/world/crew-character.test.ts`, `crew-character.property.test.ts`, `crew-description-oracle.test.ts`, `crew-character.oolite.test.ts` (with its fixture `tests/fixtures/oolite-reference/crew-characters.json`), `tests/ui/crew-name.test.ts` — LAW-05, AI-10 crew (plan 32-02)
- [x] `tests/sim/world/capsule.test.ts`, `tests/contract/capsule-model.test.ts`, `tests/render/collapse.test.ts`, `tests/render/collapse-tone.test.ts`, `tests/app/session/event-router-capsule.test.ts`, `tests/e2e/capsule-collapse.spec.ts` — AI-17 capsule and its collapse (plan 32-04)
- [x] `tests/contract/wreck-explosions.test.ts` — the wreck fragments (plan 32-05)
- [x] `tests/sim/ai/priority/shuttle.test.ts`, `shuttle.replay.test.ts` and the shuttle oracle fixtures recorded with `tools/ai-harness` — AI-17 (plan 32-06)
- [x] `tests/sim/world/abandon.test.ts`, `abandon.property.test.ts`, `tests/sim/world/escort-capsule.test.ts`, `tests/sim/world/eject-capsule.test.ts`, `tests/sim/combat/hit-reaction.test.ts` — AI-10 (plan 32-07)
- [x] `tests/sim/combat/scoop-capsule.test.ts`, `tests/sim/world/tow-capsule.test.ts`, `tests/sim/world/npc-salvage-capsule.test.ts`, `tests/app/session/event-router-scoop-crew.test.ts`, `tests/app/session/crew-content.test.ts` — LAW-05 scoop (plan 32-08)
- [x] `tests/sim/world/self-destruct.test.ts`, `tests/sim/world/hulk-motion.test.ts` — AI-10 police self-destruct and hulk coast (plan 32-09)
- [x] `tests/sim/combat/kill-credit-hulk.test.ts`, `tests/sim/world/view-hulk.test.ts`, `tests/sim/npc/proximity-hulk.test.ts` — AI-10 hulk consequences (plan 32-10)
- [x] `tests/sim/combat/jettison-capsule.test.ts`, `tests/sim/world/npc-dump-capsule.test.ts`, `tests/sim/world/salvager-death-capsule.test.ts` — D-10 (plan 32-11)
- [x] `tests/sim/law/rescue.test.ts`, `rescue.property.test.ts`, `tests/ui/rescue-report.test.ts`, `tests/ui/docked-report.test.ts`, `tests/app/session/event-router-rescue.test.ts`, `tests/e2e/capsule-rescue.spec.ts` — LAW-05 settlement and docking report (plan 32-12)
- [x] `tests/sim/world/capsule-near.test.ts`, `tests/e2e/capsule-hint.spec.ts` — D-13 hint (plan 32-13)
- [x] `tests/sim/world/ejection-switch.test.ts`, `tests/measure/ejection-soak-rules.ts`, `tests/measure/ejection-soak.measure.ts`, `tests/measure/ejection-staging.ts`, `tests/measure/ejection-staging.measure.ts` — the switch-on, the staging proofs and the companion ejection run (plan 32-14)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| abandonment rate against headless Oolite | AI-10 | needs the reference container on the remote; compared in Phase 33 | `tools/oolite-reference/run-remote.sh` per its README |
| Capsule hint wording | AI-17, LAW-05 | the text is a judgement of clarity for newcomers; the hint's timing and once-only behaviour are automated | Fly near a capsule in a fresh profile and read the hint |
| Docking Report card frame | LAW-05 | visual layout of the card; its content and order are automated (`tests/ui/docked-report.test.ts`) | Dock with a rescued crew and a fine; check the card frame |
| Collapse explosion look | AI-17 | visual match to the approved mockup (`32-EXPLOSION-MOCKUP.md`); tone and draw-call budget are automated | Owner UAT: shoot a capsule in the remote GPU browser |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 120s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** validated 2026-12-21 (validate-phase, state A: 0 gaps)

## Validation Audit 2026-12-21

| Metric | Count |
|---|---|
| Gaps found | 0 |
| Resolved | 0 |
| Escalated | 0 |

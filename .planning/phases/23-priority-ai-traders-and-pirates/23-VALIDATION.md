---
phase: "23"
slug: "priority-ai-traders-and-pirates"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
status: validated
nyquist_compliant: true
wave_0_complete: true
created: "2026-12-01"
validated: "2026-12-02"
validated_by: "plan 23-26 (phase gate)"
---

# Phase 23 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Source: `23-RESEARCH.md` § Validation Architecture. Validated at the phase gate by plan 23-26: every success criterion as narrowed by plan 23-01 (D-19) maps to named passing tests below.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 5.1.1 + fast-check 4.11.0; Playwright 1.65.1 for the browser suite |
| **Config file** | `vitest.config.ts`; `vitest.acceptance.config.ts`; `vitest.measure.config.ts` (plan 23-30, outside every gate) |
| **Quick run command** | `docker compose run --rm test npx vitest run tests/oracles/ai tests/sim/ai` |
| **Full suite command** | `~/.claude/scripts/wegolite-remote-run.sh run --rm test` (local fallback: `docker compose run --rm test`) |
| **Phase gate** | `~/.claude/scripts/wegolite-remote-run.sh run --rm verify-full` and `~/.claude/scripts/wegolite-remote-run.sh run --rm test npm run test:acceptance` |
| **Estimated runtime** | ~60 s quick; full suite ~6 min and `verify-full` ~35 min on the remote machine |

---

## Sampling Rate

- **After every task commit:** targeted Vitest file(s) + `docker compose run --rm lint` + `docker compose run --rm typecheck`
- **After every plan:** full `test` on the remote; `verify` on the remote for browser-facing plans; the frozen 20-seed run by hand for plans touching `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json` (QUAL-12)
- **Before `/gsd-verify-work`:** `verify-full` on the remote must be green (done at the gate, below)
- **Max feedback latency:** ~120 s for the targeted run

---

## Phase Gate (plan 23-26)

Phase HEAD: `00828f6f`, which is `5046276c` (all 37 other plans merged) with main merged in for the suite timeout fix (`f16cd328`, `431b59b1`, `a496aa26`, `34b14382`: `vitest.config.ts` splits the run into the `unit`, `guards` and `lint-probes` projects, the five ESLint-probe guards last and one file at a time). Nothing under `src/`, `tests/` or `tools/` changed between the two, so the runs at `5046276c` below test the same code. The gate plan changes records only.

| Gate | Command | Result |
|------|---------|--------|
| Release gate | `~/.claude/scripts/wegolite-remote-run.sh run --rm verify-full` | ✅ `exit=0 elapsed=2651s snapshot=00828f6f`: unit stage 421 files passed, 1 skipped (13,633 tests passed, 83 skipped, 555 s); Chromium e2e 182 passed with 2 workers (32.2 min, `tests/e2e/combat.spec.ts` 2 of 2 among them); the last e2e stage 2 passed |
| Release gate, before the timeout fix | same | ❌ `exit=1 elapsed=619s snapshot=5046276c`: unit stage, 7 failed of 422 files, every one a timeout (`damaged-equipment-in-use`, `entity-shadows-tripwire`, `tools-determinism`, `tick-flyers`, `tick-parity` populated case and `glb.test.ts` at their 5 s or 30 s limits; `sim-purity` on the guard probe lock); the e2e stage was not reached |
| Release gate, its rerun before the fix | same | ❌ `exit=1 elapsed=525s snapshot=5046276c`: unit stage, 1 failed of 13,716 tests (13,632 passed, 83 skipped; 420 files passed): `tests/guards/ai-zone.test.ts` "depth 1: a value import from the flight step module" timed out at 120 s (the file took 155 s); remote load 0.94 at the start, no other container; the e2e stage was not reached |
| The timed-out files alone (diagnosis) | `~/.claude/scripts/wegolite-remote-run.sh run --rm -T test npx vitest run <the 8 files>` | ✅ `exit=0 elapsed=28s snapshot=5046276c`: 8 files, 299 passed in 25 s; the `ai-zone` probe that hit 120 s in the suite took 15 s |
| Frozen 20-seed run (QUAL-12) | `~/.claude/scripts/wegolite-remote-run.sh run --rm test npm run test:acceptance` | ✅ `exit=0 elapsed=118s snapshot=5046276c`: **21 of 21** passed (epochs 1 to 20 and the file) |
| Criterion 5, Node twins | `docker compose run --rm test npx vitest run tests/oracles/npc tests/app/session/tick-parity.test.ts tests/sim/world/flight-hash-pins.test.ts` | ✅ exit 0: 8 files, 555 passed in 6.5 s |
| Criterion 5, browser twin | `~/.claude/scripts/wegolite-remote-run.sh run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/combat.spec.ts"` | ✅ `exit=0 elapsed=55s snapshot=5046276c`: 2 passed |

**Gate verdict: green.** `verify-full` exits 0 on the remote at the phase HEAD `00828f6f`, run automatically with no owner checkpoint. The two runs at `5046276c` failed in the unit stage on timeouts only, a different set each time; the eight files passed alone (diagnosis row), and the suite timeout fix on main (`f16cd328`, `431b59b1`, `a496aa26`, `34b14382`, test configuration only) removed the contention. The frozen run is 21 of 21 and criterion 5's Node and browser twins pass on the same code.

### Re-pins of the phase (criterion 5, round-2 R2-M10)

Every SUMMARY of the phase was read for re-pins. **No world was re-pinned in Phase 23**: no twin hash, flight-hash pin, v5 hash, debris golden or oracle fixture moved, so none of criterion 5's named moves was needed as a re-pin:

| Named move | Plan | Outcome |
|------------|------|---------|
| D-13 kill-time notification | 23-05 | No twin hash, flight-hash pin, v5 hash or oracle moved; only behavioural assertions of `tests/sim/world/kill.test.ts` changed, each with its measured cause (a third-party holder learns one update later; the killer's target is cleared in the kill tick) |
| Ident lock in `targetTargetsSelf` | 23-21 | No re-pin: the Node tick-parity twin and the browser combat twin pass unchanged (no pinned world has a heated attacker under the player's lock) |
| Wreck heat drain (E-80, conditional) | 23-02 | Verdict SAME against real Oolite: no code change, no re-pin |
| NPC corridor side effects (D-01, D-04, conditional) | 23-28 | No hash, snapshot, golden or twin moved; no re-pin |
| Burnt-out wreck's blast (E-150, D-06, conditional) | 23-29 | No debris golden or twin moved (the debris twin releases no wreck at its kill, so the zero push writes nothing) |

What the SUMMARYs call a "re-pin" otherwise is a source-scan guard count, not a pinned world: `tests/guards/dead-mode-gates.test.ts` gained a reviewed entry for each new flight-mode comparison (plan 23-04, `src/sim/world/view-impl.ts: 0`; plan 23-18, `src/sim/world/departure.ts: 1`; plan 23-29, `src/sim/world/step.ts: 0`), as the guard asks of the plan that adds a gate. Four files outside criterion 5's worlds changed on purpose, each with its cause in its SUMMARY: the content goldens `tests/golden/content/comms.json` (plan 23-13: the digrams table compiled when a string uses `%R`) and `tests/golden/content/ships-npc.json` (plan 23-37: `weapon_facings` and the turret count compiled, frozen run 21 of 21), and the HUD text expectations of `tests/e2e/hud.spec.ts` and `tests/e2e/hyperspace.spec.ts` (plans 23-31 and 23-32: Oolite's word wrap and witch-blocked string). The owner-approved follow-up after 23-18 (`fix(23-18): weigh wrecks in the launch occupancy test as Oolite does`) moved no pin either: the criterion-5 replays and `verify-full` above ran on a tree that contains it.

---

## Per-Criterion Verification Map

Criteria as narrowed by plan 23-01 (D-19). Every file named here exists at the phase HEAD (checked with `test -f` by plan 23-26). Status is from the phase gate's full suite (`verify-full`) unless noted.

| Criterion | Clause | Req | Test Type | Evidence (test files) | Status |
|-----------|--------|-----|-----------|-----------------------|--------|
| 1 | The traces of all six roles (trader, escort, pirate, pirate fighter, pirate freighter, pirate interceptor) are recorded from the pinned JS and committed; the recorder reruns them byte for byte | AI-02 | oracle self-test + integration | `tests/oracles/ai/ai.self.test.ts`, `tools/ai-harness/ai-record.test.ts` (byte-for-byte case with `OOLITE_SRC` at the pinned tree), fixtures under `tests/oracles/ai/fixtures/{core,trader,escort,group,pirate}` | ✅ green |
| 1 | The engine core: initialisation think, list walk, caches, `reconsiderNow`/`reconsiderIn`, the strict-greater wake | AI-02 | replay + property | `tests/sim/ai/priority/core.replay.test.ts`, `tests/sim/ai/priority/engine.property.test.ts`, `tests/sim/ai/priority/wake.property.test.ts` | ✅ green |
| 1 | Conditions, configurations, behaviours, helpers, responses and comms match the traces | AI-02 | replay | `tests/sim/ai/priority/helpers.replay.test.ts`, `tests/sim/ai/priority/conditions-combat.replay.test.ts`, `tests/sim/ai/priority/conditions-route.replay.test.ts`, `tests/sim/ai/priority/configurations.replay.test.ts`, `tests/sim/ai/priority/behaviours.replay.test.ts`, `tests/sim/ai/priority/responses.replay.test.ts`, `tests/sim/ai/priority/comms.replay.test.ts` | ✅ green |
| 1 | Event handlers as data, delivery after each think within one budget (D-16), inline self-delivery (D-21) | AI-02 | unit + property | `tests/sim/ai/priority/handlers.test.ts`, `tests/sim/world/ai-drain.property.test.ts`, `tests/sim/world/self-delivery.test.ts` | ✅ green |
| 1 | Trader half: every core and trader trace (26) replayed whole, think by think (plan 23-23) | AI-02, AI-03 | replay | `tests/sim/ai/priority/trees.replay.test.ts` | ✅ green |
| 1 | Escort half: the escort tree, the startup pair in both id orders, every escort and group trace (19) (plan 23-33) | AI-02, AI-03 | replay | `tests/sim/ai/priority/escort.replay.test.ts` | ✅ green |
| 1 | The D-16 same-tick pair, D-21 self-delivery and D-22 stand-down and distraction replays (plan 23-33) | AI-02 | replay | `tests/sim/ai/priority/d16.replay.test.ts` | ✅ green |
| 1 | The AI state is plain data that survives a snapshot round trip (unit, and mid-fight on a populated AI-on world) | AI-02 | property + determinism | `tests/sim/ai/priority-state.property.test.ts`, `tests/sim/world/ai-cadence.test.ts` (30, 60 and 144 Hz alike; the mid-fight snapshot round-trips to the same hash) | ✅ green |
| 1 | The pirate replay | AI-04 | — | Moved to Phase 23.1 (D-19); the pirate traces are recorded here | ➡ 23.1 |
| 2 | Traders fly their route, flee when losing on their injectors and call for help | AI-03 | scenario | `tests/sim/ai/scenarios/trader.scenario.test.ts` | ✅ green |
| 2 | Escorts keep formation and defend their mother; escort release and the mutual kill | AI-03 | scenario + unit | `tests/sim/ai/scenarios/escort.scenario.test.ts`, `tests/sim/world/mutual-kill-ai.test.ts`, `tests/sim/world/requests.test.ts` (help, distress and escort offers) | ✅ green |
| 2 | Docking at the station: the D-01 stand-in's pre-queue answers, on-axis stages, docking steering and the 90 % capture | WORLD-09 | unit + scenario | `tests/sim/world/departure.test.ts`, `tests/sim/npc/docking-steer.test.ts`, `tests/sim/ai/priority/behaviours.replay.test.ts` (dock from 5 km and retire as docked), `tests/sim/ai/scenarios/trader.scenario.test.ts` (route to the station and dock) | ✅ green |
| 2 | The corridor side effects for NPC ships, pods and plates in the lane (D-01, D-04) | WORLD-09 | unit | `tests/sim/world/corridor-side-effects.test.ts` | ✅ green |
| 2 | Jumping out where the AI decides (D-02), escorts following through the wormhole | WORLD-09 | unit + scenario | `tests/sim/world/jump-out.test.ts`, `tests/sim/ai/scenarios/trader.scenario.test.ts` (jump when the cargo is not profitable) | ✅ green |
| 2 | Landing on the planet (D-03) | WORLD-09 | unit + scenario | `tests/sim/npc/land.test.ts`, `tests/sim/ai/scenarios/departures.scenario.test.ts` | ✅ green |
| 2 | The launch scenario: from the slot with the occupancy wait and the AI started at the launch end (D-04, D-08); flies clear unharmed | WORLD-09 | unit + scenario | `tests/sim/world/launch.test.ts`, `tests/sim/world/station-launch-record.test.ts`, `tests/sim/ai/scenarios/departures.scenario.test.ts` | ✅ green |
| 2 | No death on departure: docking, jumping and landing remove a ship with no `shipDestroyed`, debris or credit | WORLD-09 | scenario + unit | `tests/sim/world/departure.test.ts` (retire with no kill, debris or AI event), `tests/sim/ai/scenarios/trader.scenario.test.ts`, `tests/sim/ai/scenarios/departures.scenario.test.ts` | ✅ green |
| 2 | One seam with its FIDELITY row: departure paths stay apart; the stand-in's rows quote pinned Oolite | WORLD-09 | guard + contract | `tests/guards/departure-path.test.ts`, `tests/contract/fidelity.test.ts` (24 of 24 with `OOLITE_SRC` at the pinned tree, plan 23-26) | ✅ green |
| 3 | Ships with fuel injectors use them for speed and burn fuel as Oolite's AIs do: the flight model and the behaviour sites, fixtures first | CBT-20 | fixture + replay | `tests/oracles/npc/injector/injector.self.test.ts`, `tests/oracles/npc/injector/sites.self.test.ts`, `tests/sim/npc/injector.test.ts`; the target-weapon-range cut held by `tests/guards/target-weapon-range-tripwire.test.ts` | ✅ green |
| 4 | Every behaviour the trader, escort and pirate trees request exists natively or is a recorded cut; pirate entries "deferred to 23.1"; the manifest regenerates byte for byte | AI-13 (staged) | guard | `tests/guards/ai-reachability.test.ts`, `tools/ai-harness/ai-reach.test.ts` | ✅ green |
| 4 | No ported ship falls back to idle silently | AI-13 (staged) | unit | `tests/sim/npc/idle-fallback.test.ts` | ✅ green |
| 4 | A guard fails if an NPC with missiles reaches an AI | AI-13 (staged) | guard | `tests/guards/npc-missiles-tripwire.test.ts` | ✅ green |
| 5 | The frozen 20-seed run stays 21 of 21 after every touching plan, and at the phase HEAD | QUAL-12 | acceptance (manual, remote) | `npm run test:acceptance` (`tests/acceptance/`); per-plan lines in the SUMMARYs; phase HEAD in the gate table above | ✅ green |
| 5 | The Phase 14 and 17 flight-script and test-pilot worlds replay byte-identically (Node twins) | — | replay | `tests/oracles/npc` (oracle replays), `tests/app/session/tick-parity.test.ts`, `tests/sim/world/flight-hash-pins.test.ts` | ✅ green |
| 5 | The browser twin | — | e2e (remote) | `tests/e2e/combat.spec.ts` (in `verify-full`'s Chromium suite) | ✅ green |
| 5 | The named moves: the D-13 narrowing and the ident lock | — | unit | `tests/sim/world/kill.test.ts`, `tests/guards/on-event-handlers.test.ts` (D-13); `tests/sim/npc/attack.test.ts` (ident lock); no re-pin (above) | ✅ green |
| 5 | The conditional moves: E-80, the corridor side effects, E-150 | — | reference + unit | `tests/sim/world/wreck-lifetime.oolite.test.ts` (E-80, verdict SAME), `tests/sim/world/corridor-side-effects.test.ts`, `tests/sim/world/heat-death-blast.test.ts` (E-150 ported, E-147 kept); no re-pin (above) | ✅ green |
| Default | Traffic on, AI off: the flag, AI at spawn by role behind it, and ordinary play unchanged with the flag off | AI-03 (D-19) | unit | `tests/app/session/test-flags.test.ts`, `tests/app/session/traffic.test.ts`, `tests/sim/world/population/spawn-ai.test.ts` | ✅ green |

### Rows moved out of Phase 23

| Req | Behavior | Where |
|-----|----------|-------|
| CBT-19 | NPC fore and aft fire through the gate, running defense, the switch-on of AI and fire in ordinary play | Phase 23.1 (D-19); unchecked and Pending in REQUIREMENTS.md |
| AI-04 (staged) | Victim by odds, rob demand, attack, break off when losing | Phase 23.1 (D-19; mapped to Phase 25 in REQUIREMENTS.md); the pirate traces are recorded here |
| AI-02 (pirate half) | Populated fight hashes equal at 30, 60 and 144 Hz | Phase 23.1 (D-19); Phase 23 pins no fight hash. The AI-on cadence of `tests/sim/world/ai-cadence.test.ts` asserts equality between rates without pinning a hash |
| AI-13 | The reachability guard's pirate entries flip from "deferred to 23.1"; acceptance asserts no faulted AI | Phase 23.1 and Phase 26 (staged; mapped to Phase 26) |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky · ➡ moved*

---

## Wave 0 Requirements

- [x] `tests/oracles/ai/schema.ts`, `ai.self.test.ts`, `fixtures/manifest.json` — AI-02, AI-13 (no codec: the traces are plain JSON that `schema.ts` parses, plan 23-03)
- [x] `tools/ai-harness/ai-host.ts`, `ai-record.ts`, `ai-record.test.ts` — AI-02
- [x] `vitest.measure.config.ts` + `tests/measure/ai-cost.measure.ts` — the early per-tick cost (A5, plan 23-30); the D-05 soak and D-09 flood measurement moved to Phase 23.1
- [x] `tests/guards/ai-reachability.test.ts` — AI-13
- [x] `tests/sim/world/departure.test.ts` — WORLD-09

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Result |
|----------|-------------|------------|--------|
| Frozen 20-seed acceptance stays 21/21 | QUAL-12 | Out of every gate by decision D12 | 21 of 21 after every touching plan (each SUMMARY) and at the phase HEAD (gate table) |
| Wreck lifetime and slow-bump jam against real Oolite | E-80, slow-bump todo | Needs the headless Oolite reference container | Plan 23-02: wreck lifetime verdict SAME (no change); the slow-bump numbers recorded in the todo, the port-or-keep owner question carried to Phase 23.1 |
| Per-tick cost | A5 (D-19) | Measurement on the remote machine, not a pass/fail test | Plan 23-30: recorded in its SUMMARY and `docs/PERFORMANCE.md`; the fight cost, the D-05 entity-cap soak and the D-09 comms rate are Phase 23.1's |

---

## End State (plan 23-26, Task 3)

Phase 23 ends where D-19 says.

- **AI off in ordinary play.** `src/app/session/test-flags.ts:30` reads `export const AI_DEFAULT = false;`: a session takes the AI only from the `?test=1&ai=1` hook, so ordinary play spawns every populated ship inert. The flip is Phase 23.1's single switch-on (CBT-19).
- **No fight world hash pinned.** No SUMMARY of the phase records a pinned fight hash or any world re-pin (see "Re-pins of the phase"); the AI-on cadence test `tests/sim/world/ai-cadence.test.ts` compares rates and a snapshot round trip with each other and pins no hash literal. The populated-fight hash at 30, 60 and 144 Hz is Phase 23.1's criterion 1.
- **Carried to Phase 23.1** (ROADMAP Phase 23.1 entry, "Carried over from Phase 23" and "Todos", checked at the phase HEAD): D-05 (the anarchy soak with fights and the conditional `MAX_ENTITIES` 512; pods and plates never expire); D-09's flood measurement (comms per minute in the largest anarchy); D-12's sim event at the stand-in's jump-out; the slow-bump owner question, which plan 23-02 raised with its numbers (todo `2026-11-28-slow-bump-jam-against-rotated-ship.md`, "Owner question for Phase 23.1"); the fight cost re-measure (A5); the player's fleeing status; `oolite_cargoDropped`; and WR-05 of `2026-11-19-guard-scanner-hardening.md`, which closes with the commit that retires `tests/guards/fire-decision-source.test.ts`.
- **Also for Phase 23.1, recorded outside its ROADMAP entry:** the `setWeapons` facing gate (todo `2026-12-02-set-weapons-weapon-facings.md`, `resolves_phase: 23.1`, FIDELITY E-333); the escorts of a pirate mother staying inert until the pirate trees land (plan 23-24; Key Decisions row "Escorts of a mother with no tree stay inert until Phase 23.1", added by plan 23-26); FIDELITY E-204's divergence cell, which still says Wegolite has no NPC AI, while with the AI flag on an opportunist flies the plain trader tree (plan 23-24's open question: reword the row or port `oolite-traderOpportunistAI.js` when pirates get their AI).

### The eleven folded todos

| Todo | State | Where it stands |
|------|-------|-----------------|
| `2026-11-18-narrow-kill-time-ship-target-lost.md` | completed | D-13, plan 23-05 |
| `2026-11-17-skip-shiphit-for-a-doomed-target.md` | completed | plan 23-21 |
| `2026-11-19-player-ident-lock-in-target-targets-self.md` | completed | plan 23-21 |
| `2026-11-20-hud-message-word-wrap-like-oolite.md` | completed | plans 23-13, 23-31 and 23-32 (closed by 23-32, with the real blocker's name in the witch-blocked line) |
| `2026-11-20-divergence-e147-blast-launching-player.md` | completed | E-147 kept (D-07), plan 23-29 |
| `2026-11-20-divergence-e150-burnt-out-wreck-blast.md` | completed | E-150 ported (D-06), plan 23-29; the visible explosion continues in todo `2026-12-02-burnt-out-wreck-visible-explosion.md` (Phase 26) |
| `2026-11-28-npc-docking-corridor-side-effects.md` | completed | plan 23-28 (its tripwire retired with it); the pod and plate cube box is FIDELITY E-221 and the Key Decisions row "Pods and plates take a cube docking-corridor box" |
| `2026-11-25-missiles-and-ecm.md` | pending | Missiles and ECM stay v2.5 (D16); the guard `tests/guards/npc-missiles-tripwire.test.ts` landed with the AI (plans 23-24 and 23-37), noted in the todo |
| `2026-11-19-guard-scanner-hardening.md` | pending | WR-03 done in plan 23-01; WR-05 in Phase 23.1, noted in the todo and the 23.1 entry |
| `2026-11-14-measure-oolite-reference-in-docker.md` | pending | The wreck lifetime is done (plan 23-02, verdict SAME); the explosion-look captures stay in Phase 26, noted in the todo |
| `2026-11-28-slow-bump-jam-against-rotated-ship.md` | pending | Measured in plan 23-02 on both sides; the port-or-keep owner question goes to Phase 23.1 before the fight goldens, noted in the todo and the 23.1 entry |

### Todos the phase created

| Todo | Plan | Continues in |
|------|------|--------------|
| `2026-12-01-comm-log-window.md` | 23-13 (D-10) | Later HUD work; FIDELITY records the absence |
| `2026-12-01-player-fleeing-status-for-the-ai.md` | 23-34 | Phase 23.1 (`resolves_phase: 23.1`); tripwire in `tests/sim/world/view.test.ts` |
| `2026-12-02-player-launch-and-dock-block-npc-launches.md` | 23-18 | Phase 25; tripwire in `tests/sim/world/launch.test.ts` ("the player launch-and-dock tripwire") |
| `2026-12-02-set-weapons-weapon-facings.md` | 23-37 | Phase 23.1; guard `tests/guards/aft-weapon-tripwire.test.ts` |
| `2026-12-02-station-threat-assessment.md` | 23-38 | Phase 25; pin in `tests/sim/world/view.test.ts` |
| `2026-12-02-target-weapon-range-for-injector-sites.md` | 23-09 | Revisit when Phase 23.1 switches fights on; tripwire `tests/guards/target-weapon-range-tripwire.test.ts` |
| `2026-12-02-ai-ship-status-launching-and-exiting.md` | 23-12 | Phase 25; tripwires in `tests/sim/ai/priority/conditions-combat.replay.test.ts` and `behaviours.replay.test.ts` |
| `2026-12-02-burnt-out-wreck-visible-explosion.md` | 23-29 (open question) | Phase 26 |
| `2026-12-02-comms-entity-params-in-the-hud.md` | 23-15 | completed in the phase |
| `2026-12-02-speed-up-the-unit-suite-long-pole.md` | the phase gate (23-26's timeouts, fixed on main) | After Phase 23 (owner) |

### Requirements

- AI-02, AI-03, CBT-20 and WORLD-09 are declared by this gate plan and close with it.
- AI-13 (staged, mapped to Phase 26) and CBT-19 (moved to Phase 23.1) stay unchecked and Pending in REQUIREMENTS.md: `- [ ] **AI-13**` and `| AI-13 | Phase 26 | Pending |`; `- [ ] **CBT-19**` and `| CBT-19 | Phase 23.1 | Pending |`. No Phase 23 plan declares either. AI-04 stays Pending, mapped to Phase 25.

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 120s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** validated at the phase gate by plan 23-26 (2026-12-02)

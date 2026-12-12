---
phase: "26"
slug: "repopulation-and-milestone-acceptance"
status: verified
# threats_open = count of OPEN threats at or above workflow.security_block_on severity (the blocking gate)
threats_open: 0
asvs_level: 1
created: "2026-12-12"
---

# Phase 26 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.
> Register taken from the `<threat_model>` blocks of plans 26-01 to 26-18 (47 rows, 30 unique IDs; T-26-SC appears in every plan and counts once). The SUMMARY threat flags of 26-05 to 26-08, 26-11, 26-12 and 26-14 to 26-17 map to registered IDs or say "None"; no unregistered flag. Evidence read at e1c5270c, after the code review fixes (8517d6e0, 85e15ba9); the auditor recomputed all 17 guard pins and re-hashed the 25 Oolite scripts at 7437f22. T-26-25 was closed by 9653779f.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| measurement -> verdict (plans 01, 13, 16) | thresholds, budgets or a ceiling picked or loosened after the data | thresholds files, the soak's rules, `REPOPULATION_ENTITY_LIMIT`; SHA-256 pins |
| frozen harness -> acceptance result (01, 15) | a silent edit to the runner or thresholds would change "21 of 21" | pinned files, functions and an npm-script line; the owner's trailer |
| OOLITE_SRC -> node:vm (02) | a modified Oolite script would give a false oracle | `oolite-populator.js` bytes checked by digest; vm entries with a 2 s timeout |
| fixture files -> replay tests (02, 18) | a hand edit that keeps a fixture valid | repop fixtures with `scriptSha256`; `test:oolite-src` re-records them |
| AppImage scripts -> comparison (04) | a different script than the one ported | 25 script digests, image against checkout at 7437f22 |
| Oolite output -> repository (04, 18) | CC BY-NC-SA material in a GPL tree | only derived numbers; raw logs and the probe stay outside the repository |
| test hooks -> save store (03, 12, 17) | test-made state becoming durable | `testTainted`; the save holds no entity state |
| URL -> session flags (12) | a URL parameter changing ordinary play | `repop`, read only under exactly `test=1` |
| AI view -> steering (03, 10) | a non-finite course or launch vector | vectors normalised with the zero-length rule |
| system data and seed -> rates and draws (05, 08) | a non-finite rate; coupled streams | rates (D-03); purpose code 8 with tag `gate + 1` |
| snapshot -> repopulation clock and station queue (06, 07, 09) | forged clock or queue entries | uint32 `nextTick`/`rolls`; queue entries (roll, gate, member, group), bounded and repaired |
| repopulator and station AI -> entity store and queue (08, 09, 11) | unbounded spawning, queueing or patrols | ships admitted whole or not at all under 152; queue bounds 16 and 8; one patrol at a time |
| scenario and journey -> verdict (14, 17) | hand-set state making a story pass | save fixtures, keyboard segments, named tick and ms budgets |

---

## Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|-----------|----------|-----------|----------|-------------|------------|--------|
| T-26-01 | Tampering | Phase 26 thresholds files | high | mitigate | pinned in `tests/guards/frozen-harness.test.ts` (`PHASE_26_PINS`) from their creating commits; the one later change (779f092c) was a consensus correction before any run, pin moved in the same commit | closed |
| T-26-02 | Repudiation | `FROZEN_HARNESS_FILES` | high | mitigate | guard failure names `DETECTOR_CHANGE_TRAILER`; `spawnTestFlyers` pinned by its text; no Phase 14 pinned file changed | closed |
| T-26-03 | Tampering | `tools/ai-harness/populator-record.ts` | high | mitigate | digest of `oolite-populator.js` checked before `runInContext`; fixtures carry `scriptSha256`, compared by `repop.self.test.ts` | closed |
| T-26-04 | Denial of service | `runInContext` entries | low | mitigate | `ENTRY_TIMEOUT_MS = 2000` (`tools/ai-harness/load.ts:44`) on all three vm entries | closed |
| T-26-05 | Tampering | `save-controller.ts` `writeManualSave` | medium | mitigate | tainted refusal before the write (`:356-360`), notice added by IN-02 in 8517d6e0; reproduced first in a77319a3 | closed |
| T-26-06 | Denial of service | `view-impl.ts` `courseDirection`, `unitOr` | medium | mitigate | fallback on exact zero, zero vector on underflow (`:326-345`); seed -348603399 pinned with two counterexamples | closed |
| T-26-07 | Repudiation | direct `store.kill(` | low | mitigate | `tests/guards/departure-path.test.ts` allow-list of 7 files, vacuity floor, planted samples; `rg` finds exactly those 7 | closed |
| T-26-08 | Information disclosure | Oolite logs, saves, probe | medium | mitigate | probe and outputs outside the repository; `git ls-files` lists none | closed |
| T-26-09 | Tampering | AppImage scripts | high | mitigate | 25 digests in `tools/oolite-reference/README.md`, hashed (b979e794) before the sample commit (efa38e62); checkout re-hash 25 of 25 equal | closed |
| T-26-10 | Denial of service | repopulator rates | medium | mitigate | rate 0 with no system in range (`plan.ts:676-677`); `!(draw < rate)` never throws (`repop-table.ts:495`); g7-s162 pinned | closed |
| T-26-11 | Tampering | `forkSeed` purpose | medium | mitigate | `repop: 8` (`rng.ts:157`); property tests by world, roll, gate, slot and against `pop` streams | closed |
| T-26-12 | Denial of service | `repopulate.ts`, `repop-room.ts` | high | mitigate | `hasRoomFor` counts live and queued ships against 152 before spawn and queue; rollback of a partial group (`spawn.ts:826-830`); boundary tests and a property | closed |
| T-26-13 | Tampering | `world.populator` from a snapshot | medium | mitigate | uint32 clock in codec and sanitizer; `nextTick = min(tick + 2401, MAX_UINT32)`; the edge at `MAX_UINT32` is tracked (audit note 2) | closed |
| T-26-14 | Tampering | determinism of draws | medium | mitigate | `repopulated.stream` replaces `populationStream` (`spawn.ts:593-595`); fed from `repopStream` | closed |
| T-26-15 | Tampering | `parseStationPending`, `sanitize.ts` | high | mitigate | bounds 16 and 8, kind vocabulary, strict keys, roll/gate/member/group ranges; sanitizer repair and ungrouping; codec and sanitizer tests | closed |
| T-26-16 | Denial of service | `station-launch.ts` `queueTraffic` | medium | mitigate | whole-group admission under 16; queue counted by `hasRoomFor`; released members rebuilt from `planForGate` and `repopStream` only | closed |
| T-26-17 | Denial of service | `repop-places.ts` `repositionForLaunch` | medium | mitigate | z-axis fallback on zero length; property of 500 runs, layouts to ±1e9 m | closed |
| T-26-18 | Denial of service | `station-launch.ts` `queuePatrol` | medium | mitigate | patrol check in the responder and again in `queuePatrol`; bound 8, `STATION_MAX_POLICE`, `hasRoomFor` | closed |
| T-26-19 | Tampering | `test-flags.ts` `repop` | medium | mitigate | `repop` read only under the hook, otherwise traffic && AI; crafted-URL tests. The register's clause "?test=1 taints the session" is inexact: taint is set per hook mutation, and a bare `?test=1` session may save player state only (the save holds no entity state), as for the `traffic` and `ai` flags (T-23-48) | closed |
| T-26-20 | Denial of service | production switch | medium | mitigate | switched on (9800fa44, 071e7758) after plans 26-06 to 26-11; soak before phase close | closed |
| T-26-21 | Denial of service | per-tick cost at the ceiling | high | mitigate | pinned budgets measured: `stepSim` p99 at most 3.308 ms; GPU paced p95 16.8 ms breached 16.7, went to the owner, who kept 152 (override in 26-VERIFICATION.md) | closed |
| T-26-22 | Repudiation | `REPOPULATION_ENTITY_LIMIT` | medium | mitigate | value, commit, numbers and outcome in `limits.ts`, PROJECT.md, PERFORMANCE.md and the FIDELITY row | closed |
| T-26-23 | Tampering | `milestone.scenario.test.ts` | medium | mitigate | stories from in-flight saves flown by the keyboard pilot with production flags; budgets never raised; four rule changes after runs each by 2-of-2 vote, disclosed in the header | closed |
| T-26-24 | Tampering | traffic harness | high | mitigate | runner, spec, config, npm script and thresholds pinned at d6af0666 before the first run; `ai-world.ts` exports pinned in 8517d6e0; unexported helpers unpinned and disclosed (WR-01) | closed |
| T-26-25 | Repudiation | 26-COMPARISON.md verdicts | medium | mitigate | thresholds pinned; every test reported with evidence per difference; the Oolite samples file, unchanged since efa38e62 (before the first run), pinned in 9653779f after the audit found it unpinned | closed |
| T-26-26 | Denial of service | journey CI time | low | mitigate | named budgets in `milestone-journey.spec.ts`; three remote repeats 9 of 9; shares in the CI-margins todo | closed |
| T-26-27 | Repudiation | `OOLITE_SRC`-gated checks | medium | mitigate | `tools/oolite-src-run.ts` exits 78 without `OOLITE_SRC`; manifest of 8 files enforced by a guard; phase-close run 1620 tests, exit 0 | closed |
| T-26-28 | Information disclosure | NOTICE, ASSETS.md, tracked files | medium | mitigate | NOTICE and ASSETS.md unchanged; no Oolite output in the tree; derived data carries provenance | closed |
| T-26-29 | Tampering | `StepOptionsInput.repop` default | low | mitigate | repopulation added only when `repop === true` with the AI and population content (`step-options.ts:509-511`); tests | closed |
| T-26-SC | Tampering | npm installs | low | accept | no package installed: `package-lock.json` untouched, `package.json` gained two script lines only (AR-26-01) | closed |

*Status: open · closed · open — below high threshold (non-blocking)*
*Severity: critical > high > medium > low — only open threats at or above workflow.security_block_on count toward threats_open*
*Disposition: mitigate (implementation required) · accept (documented risk) · transfer (third-party)*

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| AR-26-01 | T-26-SC | No package was installed in Phase 26: `git diff 62af8637 HEAD -- package.json package-lock.json` shows two `scripts` lines (`test:acceptance:traffic`, `test:oolite-src`) and no dependency change | plan disposition (all 18 plans), confirmed by the security audit | 2026-12-12 |

*Accepted risks do not resurface in future audit runs.*

---

## Audit Notes

1. T-26-13: at `MAX_UINT32` the clamp stops moving `nextTick`, so every tick fires; it needs about 414 days in one session or crafted in-process data. Tracked as item 2 of `.planning/todos/pending/2026-12-12-repopulation-robustness-followups.md`.
2. T-26-24: the unexported helpers of `tests/helpers/ai-world.ts` that shape the frozen run are unpinned, because the guard extracts exported functions only; disclosed in the guard header and in 26-REVIEW-DISPOSITION.md (WR-01).
3. IN-03 (deferred): the guard's one-character-change cases cannot fail; the real control is the hash comparison, so T-26-01 and T-26-02 stand.
4. T-26-25: the executor named comparison difference 3 (Qudira smugglers) as a candidate for a model-consensus vote; none is recorded, and no reviewer disputed its class.

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-12-12 | 30 | 30 | 0 | gsd-security-auditor (opus), T-26-25 closed by the orchestrator in 9653779f |

---

## Sign-Off

- [x] All threats have a disposition (mitigate / accept / transfer)
- [x] Accepted risks documented in Accepted Risks Log
- [x] `threats_open: 0` confirmed

---
phase: "33"
slug: "milestone-acceptance"
status: verified
# threats_open = count of OPEN threats at or above workflow.security_block_on severity (the blocking gate)
threats_open: 0
asvs_level: 1
block_on: "high"
register_authored_at_plan_time: true
created: "2026-12-22"
---

# Phase 33 — Security

> Threat register, accepted risks and audit trail. The register has 26 threats: T-33-01 to T-33-25, plus T-33-SC, which all ten plans repeat. The gsd-security-auditor (Opus) audited it at ASVS L1, block_on: high, on `main` at be8c87e3. The phase range is 06c17758..HEAD; after the frozen commit 11668ea3 only files under `.planning/` changed. Verdict: SECURED, 0 open threats.

"The kept runs" are the session and run outputs that the phase keeps outside the repository.

## Threat register

| Threat ID | Plan(s) | Category | Component | Severity | Disposition | Mitigation | Status |
|---|---|---|---|---|---|---|---|
| T-33-01 | 01 | Tampering | tests/measure/abandonment-thresholds.ts | high | mitigate | Commit e65857f9 holds exactly the file, its test and its pin. It is the file's only commit, and it predates the first probe file (23:49 against 00:15 the next day). The SHA-256 on disk equals the pin (tests/guards/frozen-harness.test.ts:207-211; checks at :245 and :259). No commit of the phase carries the owner's trailer, and none was needed. The correction route (:315) was not used | closed |
| T-33-02 | 01 | Repudiation | the reading of a marginal miss | medium | mitigate | The rules stand in the pinned text of abandonment-thresholds.ts: family-wise figure from the real test sizes :181-190, reading and confirmation rules :234, session rules :256, instrument rule with the rehearsal's limits :268, correction route :315 | closed |
| T-33-03 | 02 | Repudiation | CapsuleScenario | medium | mitigate | tests/sim/world/ai-cadence.test.ts:240-265 asserts on each of the three cadences exactly one capsule, its shuttle tree, a chosen body, and a victim that is a hulk and not dead. `step()` throws if the clock stops (:557). The auditor ran it: passed | closed |
| T-33-04 | 02 | Tampering | tests/helpers/ai-world.ts (pinned) | medium | mitigate | The staging is a new file, tests/helpers/staged-abandonment.ts. ai-world.ts is the same blob at 06c17758 and HEAD, and its three functions are pinned (frozen-harness.test.ts:152, :160, :168). Guard run by the auditor: 48 passed | closed |
| T-33-05 | 03 | Elevation of Privilege | .github/workflows/verify.yml | high | mitigate | The phase's diff touches only comments, the job name, the matrix and the shard command. Unchanged: `contents: read` (:38-39), actions pinned by SHA (:47, :65, :72), `persist-credentials: false` (:52, :67). No workflow uses a secret | closed |
| T-33-06 | 03, 08 | Denial of Service | CI job limits | low | mitigate | The plan's six shards became nine (verify.yml:63, :69; contract test tests/contract/container-contract.test.ts:455-464), because one of six took 37.2 min on a slow runner. Read from GitHub: the longest shard of the last run took 23.7 of 60 min | closed |
| T-33-07 | 04 | Spoofing | reference scripts in the image | high | mitigate | Two lists of 73 hashes (3 scripts, 8 tables, 62 AI files), taken before the first session, are identical. The auditor recomputed the checkout side at 7437f22: 73 of 73 match. All 13 session records carry the hashed image ID, and `derive.mjs` voids any other image (:236). The image side rests on the kept list, because no remote run was allowed | closed |
| T-33-08 | 04 | Tampering | derived JSON | medium | mitigate | Strict schema with `kind`, probe and derive hashes and `hashCheck.equal: true` (tests/measure/abandonment-reference.ts:235-247); completeness rule :222. `derive.mjs` checks directory names (:42, :599), session status (:236, :239) and judged counts (:259). The auditor derived the fixture again from the kept logs: the same JSON; only line breaks differ from the committed file | closed |
| T-33-09 | 04 | Information Disclosure | probe output | low | mitigate | No probe, log or derive script is tracked, and no commit of the phase added one. The fixture holds counts, means, times, hashes and session ids | closed |
| T-33-10 | 05 | Repudiation | session selection | high | mitigate | One ledger commit per session (f3f77c2d to f4cd0102). Each session's recorded tool commit is the ledger commit of the session before it, for all 13. Each next session started 1 to 2 s after that commit, and a session takes at least 325 s, so no unlisted session fits between them. The run script checks the eight hashes before each start and stops at a failure. All eight hashes are still OK. No session was void | closed |
| T-33-11 | 05 | Tampering | tests/fixtures/oolite-reference/abandonment.json | medium | mitigate | Commit 0c437867 creates the file and its pin together (frozen-harness.test.ts:212-218). It is the file's only commit, and the hash matches | closed |
| T-33-12 | 05 | Information Disclosure | README section, fixture | low | mitigate | The fixture holds no path, address or host name. The new section of tools/oolite-reference/README.md names no host and uses placeholders for directories | closed |
| T-33-13 | 04, 06 | Tampering | abandonment-stage.ts and the other instruments | high | mitigate | Last instrument change 551c380e. The hashes were committed in a2a7f174 at 01:50:50 UTC, and the first judged session started at 01:51:55 UTC. `sha256sum --check --strict`: 8 of 8 OK. The judged mode refuses any reference but the committed fixture (abandonment.measure.ts:207-216). Geometry, place, attitude and distance checks: abandonment-stage.ts:1337, :1489, :1513, :1523. The cell-by-cell table is in 33-06-SUMMARY.md | closed |
| T-33-25 | 06 | Information Disclosure | the rehearsal's output | medium | mitigate | Rehearsals use their own epochs. The mode prints only "complete" per scenario (abandonment.measure.ts:187, :271), and a failure names its kind without a number (:283-298). The kept rehearsal output shows exactly seven such lines. What may be looked at is pinned text (abandonment-thresholds.ts:268-290). No count or threshold changed afterwards | closed |
| T-33-14 | 07 | Repudiation | the judged run | medium | mitigate | Two runs at 5e29c36b: their 222 result lines are byte-identical (compared by the auditor). Commit and hash check are in the ledger (33-RUNS.md:64-67), and the saved outputs end with the same commit ids | closed |
| T-33-15 | 07 | Repudiation | 33-COMPARISON.md | medium | mitigate | The auditor recomputed the Oolite counts of C0, C1, C2, C4, C5 and C6 from the fixture: all equal the report. The two C3 misses of the first run are reported with their numbers. The report states that no session was void and that no confirmation was due; the saved outputs agree | closed |
| T-33-16 | 07, 08 | Tampering | src/sim (conditional fix) | medium | mitigate | The three entry conditions are in 33-COMPARISON.md, "The C3 miss". The fix is one line, src/sim/world/abandon.ts:413, the phase's only change under `src/`. Test tests/sim/world/abandon.test.ts:681: the auditor removed the line in a scratch copy and the test failed; with the line it passes. The whole measure ran again at 74933ee8 and at a81d9e29: only the twelve C3 distances changed, and nothing differs | closed |
| T-33-17 | 08 | Information Disclosure | git push of origin/main..HEAD | high | mitigate | Five scans, one per push, over contiguous ranges from 6814a20d to 11668ea3, all with no hit (33-RUNS.md:79-83). The branch's push history has exactly these five commits. The auditor ran the script again over the whole range (715 commits, 2,446 blobs, 1,028 paths): no hit. On the planted repository it finds all six plants and exits 1 | closed |
| T-33-18 | 08 | Tampering | origin/main, the Pages site | high | mitigate | On GitHub, `main` is still 6814a20d. The branch ci/v2.5-draft is at 11668ea3, and pull request 13 is an open draft. pages.yml:25-28 publishes only for a push run on `main` or by hand. The last Pages run was on 2026-12-13, before the phase | closed |
| T-33-19 | 08 | Information Disclosure | pull request text | medium | mitigate | Read on GitHub: the purpose, "not to be merged", three lines on the content and the tool's attribution line. No private detail, no comments, no reviewer requested | closed |
| T-33-20 | 08 | Elevation of Privilege | CI on a pull request | low | accept | AR-33-01 below. The plan's reasons hold: `contents: read`, pinned actions, no secrets, our own branch | closed (accepted) |
| T-33-21 | 09 | Repudiation | FIDELITY.md, PROJECT.md | medium | mitigate | `test:oolite-src` at 11668ea3: 1,629 passed. tests/contract/fidelity.test.ts passed in `verify-full` and again for the auditor. The checked numbers of the Key Decisions row (.planning/PROJECT.md:484) equal the fixture and 33-COMPARISON.md. Neither file changed after 11668ea3 | closed |
| T-33-22 | 09 | Tampering | licence provenance of new files | medium | mitigate | The auditor listed every file added since v2.4. Each of the 16 under `public/` and `third_party/` has its ASSETS.md row, enforced by tests/compliance-assets.test.ts:111, :124, :225, :236, :249. The three reference fixtures are covered by NOTICE:221 and :227, the nine AI oracle fixtures by the directory line at NOTICE:224-227. The new TypeScript files and the one shell script carry an SPDX header | closed |
| T-33-23 | 10 | Repudiation | the final runs | high | mitigate | All seven saved outputs end with `snapshot=11668ea3`, and seven ledger rows agree with them (33-RUNS.md:93-99). The rows of the earlier frozen commit are kept apart (:111-117). CI run 51008084970 is green on the same commit. The table of what a later change repeats is in 33-10-PLAN.md. The failed companion run is recorded as exit 1, not hidden | closed |
| T-33-24 | 10 | Tampering | acceptance thresholds | medium | mitigate | The frozen-harness guard passed (48 tests) inside `verify-full` at 11668ea3. No commit of the phase touches `tests/acceptance/`, the detectors, the acceptance configs or the ejection run's rules | closed |
| T-33-SC | 01-10 | Tampering | npm/pip/cargo installs | high | accept | AR-33-02 below. No commit of the phase changes package.json, package-lock.json, a Dockerfile or .npmrc. compose.yaml changes in one comment | closed (accepted) |

## The missed floor of the companion run (T-33-23, T-33-24)

No threshold, floor or detector was changed to hide it.

- `placedDocked: 1` is still in tests/measure/ejection-soak-rules.ts:245. That file's last commit is 49f590b2, from Phase 32. The two run files are the same blobs as before the phase.
- Both runs, at 5fef093d and 11668ea3, are recorded with exit 1 and the same final hashes.
- The expected second result was committed in 11668ea3, before that run started.
- 33-10-SUMMARY.md says openly that the plan's first must-have ("all seven passed") is not met. That is a question for the phase verification, not an open threat.

## Accepted risks

- **AR-33-01 (T-33-20):** CI runs repository code on a pull request; this is accepted because the job token can only read the repository, every action is pinned by commit, no workflow uses a secret, and the branch is the project's own.
- **AR-33-02 (T-33-SC):** The supply-chain risk of package installs is accepted without a control of its own because the phase installs, adds and upgrades no package; the manifest, the lockfile and the Dockerfiles are unchanged.

## Observations (none blocking)

1. **The ejection run's rules are not pinned.** The frozen-harness guard does not cover ejection-soak-rules.ts or the run's two files. Only git history shows that they did not change. The todo `2026-12-22-companion-run-docked-floor` is a good moment to add pins.
2. **The comparison's instruments are frozen by a hash list only.** The guard pins the thresholds and the fixture, but not the five instrument files in the repository. A later edit fails no test.
3. **The scan looks for credentials, not for infrastructure details.** The pushed range contains 12 more planning files that name a private network address. 48 files on `main` already had it, so nothing new became public.
4. **One of the two destination tests no longer guards the fix.** Since a81d9e29 the case at tests/sim/ai/priority/shuttle.test.ts:302 sets the destination itself, so it passes without the line in abandon.ts. The case at abandon.test.ts:681 does guard it.
5. **The provenance table of 33-09 left out nine files.** Its search did not include `tests/oracles/`. NOTICE covers them by directory, so nothing is missing.
6. **The checks job is now the longest CI job.** It took up to 43.2 of its 60 minutes, against 23.7 for the longest shard of the last run.

Orchestrator's note on observation 1: pinning the ejection run's rules is added to the todo `2026-12-22-companion-run-docked-floor`.

## Security Audit 2026-12-22

| Metric | Count |
|---|---|
| Threats found | 26 |
| Closed | 26 |
| Open | 0 |

What the audit ran:

- **In Docker, targeted only:**
- nine test files, 213 passed;
- three more runs of guard and contract files, 87 passed and 1 skipped (the frozen-harness guard is in both counts);
- the re-derivation of the fixture;
- the test of the fix with and without its line.
- **Read-only on GitHub:** refs, pull request 13, CI and Pages runs.
- **Not run:** full suites, remote runs, Oolite sessions, the judged measure.
- **Read in part:** the threat model of all ten plans, but only plans 08 and 10 more fully.
- **Tools:** the code-graph tools were not available to the auditor, so it searched with `rg` and git.
- No tracked file was changed, and the auditor's scratch folder was removed.

Skills read: .claude/skills/principle-boundary-discipline/SKILL.md

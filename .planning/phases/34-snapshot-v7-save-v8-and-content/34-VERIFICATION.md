---
phase: 34-snapshot-v7-save-v8-and-content
verified: 2026-12-23T23:49:04Z
status: passed
score: 78/78 must-haves verified
covered_files: [".planning/phases/34-snapshot-v7-save-v8-and-content/34-01-PLAN.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-01-SUMMARY.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-02-PLAN.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-02-SUMMARY.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-03-PLAN.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-03-SUMMARY.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-04-PLAN.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-04-SUMMARY.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-05-PLAN.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-05-SUMMARY.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-06-PLAN.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-06-SUMMARY.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-07-PLAN.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-07-SUMMARY.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-08-PLAN.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-08-SUMMARY.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-09-PLAN.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-09-SUMMARY.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-10-PLAN.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-10-SUMMARY.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-11-PLAN.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-11-SUMMARY.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-12-PLAN.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-12-SUMMARY.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-13-PLAN.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-13-SUMMARY.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-14-PLAN.md", ".planning/phases/34-snapshot-v7-save-v8-and-content/34-14-SUMMARY.md", "ASSETS.md", "CHANGELOG.md", "FIDELITY.md", "NOTICE", "docs/PERFORMANCE.md", "public/models/ecm-proof-missile.glb", "public/models/missile.glb", "public/textures/oolite-exhaust-blur.png", "public/textures/oolite_missile_diffuse.webp", "public/textures/oolite_missile_diffuse_emissive.png", "public/textures/oolite_missile_hardhead_diffuse.webp", "public/textures/oolite_missile_hardhead_diffuse_emissive.png", "scripts/vendor-oolite.sh", "src/app/game-session.ts", "src/app/probe.ts", "src/app/session/probe-publisher.ts", "src/app/session/station-controller.ts", "src/content/generated/manifest.json", "src/content/generated/ships-missile-hulls.json", "src/content/generated/ships-missiles.json", "src/content/generated/ships-npc.json", "src/content/generated/ships.json", "src/content/generated/texture-encodings.json", "src/content/schemas/exhaust.ts", "src/content/schemas/ship-missile.ts", "src/content/schemas/ship-npc.ts", "src/content/ships-missiles.ts", "src/content/types.ts", "src/main.ts", "src/persistence/autosave.ts", "src/persistence/save.ts", "src/sim/ai/priority/state.ts", "src/sim/ai/priority/trees.ts", "src/sim/ai/types.ts", "src/sim/combat/death.ts", "src/sim/combat/state.ts", "src/sim/combat/step.ts", "src/sim/player/outfitting.ts", "src/sim/player/profile.ts", "src/sim/rng.ts", "src/sim/world/entity.ts", "src/sim/world/limits.ts", "src/sim/world/population/streams.ts", "src/sim/world/sanitize.ts", "src/sim/world/serialize.ts", "src/sim/world/snapshot.ts", "src/sim/world/step.ts", "src/sim/world/world.ts", "src/ui/station-model.ts", "tests/app/session/death-twin.test.ts", "tests/app/session/escape-pod-flow.test.ts", "tests/app/session/event-router-rescue.test.ts", "tests/app/session/flight-start-parity.test.ts", "tests/app/session/heat-shield.scenario.test.ts", "tests/app/session/save-controller.test.ts", "tests/app/session/station-controller.test.ts", "tests/app/session/world-lifecycle.test.ts", "tests/content/ships-missiles.test.ts", "tests/content/ships-npc.test.ts", "tests/e2e/budget.spec.ts", "tests/e2e/helpers/missile-assets.ts", "tests/e2e/helpers/save-fixtures.ts", "tests/e2e/hyperspace.spec.ts", "tests/e2e/save-load.spec.ts", "tests/e2e/traffic.spec.ts", "tests/golden/content/ships-missile-hulls.json", "tests/golden/content/ships-missiles.json", "tests/golden/content/ships-npc.json", "tests/golden/content/ships.json", "tests/golden/save/v7-docked.json", "tests/guards/capsule-explosion-tripwire.test.ts", "tests/guards/npc-missiles-tripwire.test.ts", "tests/guards/source-scan.test.ts", "tests/guards/source-scan.ts", "tests/guards/v26-seams-tripwire.test.ts", "tests/guards/world-record-repair.test.ts", "tests/helpers/missile-rack.ts", "tests/helpers/save-builders.ts", "tests/persistence/autosave.test.ts", "tests/persistence/save-v2.test.ts", "tests/persistence/save-v3.test.ts", "tests/persistence/save-v8.test.ts", "tests/persistence/save.test.ts", "tests/sim/ai/priority-params.test.ts", "tests/sim/ai/priority-state.property.test.ts", "tests/sim/combat/death.test.ts", "tests/sim/combat/dock-reset.test.ts", "tests/sim/combat/v6-player-fields.test.ts", "tests/sim/combat/v7-player-fields.test.ts", "tests/sim/player-profile.test.ts", "tests/sim/player/damage.property.test.ts", "tests/sim/player/damage.test.ts", "tests/sim/player/outfitting.test.ts", "tests/sim/rng.test.ts", "tests/sim/world/ai-cadence.test.ts", "tests/sim/world/npc-dump-capsule.test.ts", "tests/sim/world/population/plan.oracle.test.ts", "tests/sim/world/salvager-death-capsule.test.ts", "tests/sim/world/sanitize.test.ts", "tests/sim/world/snapshot-codec.test.ts", "tests/sim/world/spawn-refusal.test.ts", "tests/sim/world/station-law-record.test.ts", "tests/sim/world/v7-cadence.test.ts", "tests/sim/world/v7-hash.test.ts", "tests/sim/world/v7-world-records.test.ts", "tests/ui/station-outfitting.test.ts", "tests/ui/station-status.test.ts", "third_party/oolite/CHECKSUMS.sha256", "third_party/oolite/Models/oolite_missile.dat", "third_party/oolite/Models/oolite_missile_hardhead.dat", "third_party/oolite/Textures/oolite-exhaust-blur.png", "third_party/oolite/Textures/oolite_missile_diffuse.png", "third_party/oolite/Textures/oolite_missile_hardhead_diffuse.png", "tools/oolite-ingest/convert/dat.ts", "tools/oolite-ingest/convert/exhaust.ts", "tools/oolite-ingest/convert/glb.test.ts", "tools/oolite-ingest/convert/glb.ts", "tools/oolite-ingest/convert/missiles.test.ts", "tools/oolite-ingest/convert/missiles.ts", "tools/oolite-ingest/convert/npc-ships.test.ts", "tools/oolite-ingest/convert/npc-ships.ts", "tools/oolite-ingest/convert/ship-hulls.test.ts", "tools/oolite-ingest/convert/ship-hulls.ts", "tools/oolite-ingest/convert/ship-mass.test.ts", "tools/oolite-ingest/convert/ships.test.ts", "tools/oolite-ingest/convert/textures.test.ts", "tools/oolite-ingest/convert/textures.ts", "tools/oolite-ingest/generate.ts"]
covered_digest: "v4:sha256:5d702d6af762b7af6b0979fe0b17262b526e55895823111b13a95812b429eefe"
behavior_unverified: 0
overrides_applied: 0
decision_coverage:
  honored: 14
  total: 14
  not_honored: []
pending: []
human_verification: []
---

# Phase 34: Snapshot v7, Save v8 and Content Verification Report

**Phase Goal:** Every new hashed field, the typed missile rack and every content record the milestone needs exist once, so no later phase reopens the data shape, while nothing plays differently: a world that uses none of the new fields hashes exactly as before.
**Verified:** 2026-12-23T23:49:04Z
**Status:** passed
**Re-verification:** No, initial verification

"Run here" marks a command of this verification. "Gate" marks a committed record or saved log of the phase gate, which was not repeated: its tree `21ad9c8e` is identical to HEAD outside `.planning/` (`git diff --quiet`, run here).

## Goal Achievement

### Success criteria (the roadmap contract)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Snapshot 7 with every field the criterion lists in sanitizer, limits and hash, entity and world fields in the codec, each omitted while pristine | VERIFIED | `src/sim/world/snapshot.ts` (`WORLD_SNAPSHOT_VERSION = 7`). Entity `missiles`, `nextMissileTick`, `hasEcm`; world `ecmBlasts`; station `ecmDueTick`; AI key `msl`; six player members in `src/sim/combat/state.ts`. Each was followed through spawn, `clean*`, serialiser, `snapshotEntity`, parser and `restoreWorld`. A missile's owner, target and flight state use existing fields (`tests/sim/world/v7-hash.test.ts:513`). Three broken copies (load not hashed, E.C.M. not hashed, load not restored) fail the tests (run here) |
| 2 | Goldens, pins and twin hashes unchanged; the three runs equal; no NPC holds a missile; F3 the same | VERIFIED | Run here: 21 goldens and 334 fixtures match the baseline checksums, which match the files at the start commit `f6162a5c`; the 157 hash-literal lines are identical; the three `.lines` files of both rounds equal the baseline (traffic with 20 `finalHash`). Gate: 21 of 21 in each run. `VISIBLE_EQUIPMENT_KEYS` is not in the diff. Both tripwires pass on the tree, and a load filled in `spawn.ts` fails the missiles guard (run here) |
| 3 | Save 8 with at most four typed pylons; mixed rack round trip; format 7 refused with a notice; forged racks refused; refund per missile | VERIFIED | `src/persistence/save.ts`: `z.array(z.enum(MISSILE_KEYS)).max(4)`. `tests/persistence/save-v8.test.ts` passes (172, run here) and fails with a cap of 5. A refund that prices every missile as plain fails three cases of `outfitting.test.ts`. Gate: both browser cases passed (a real format-7 save shows the notice and is backed up; hardened, plain, hardened, hardened survives Continue and Save) |
| 4 | Models, textures, provenance, authored warhead, NPC fields, strict schema, drift gate, first load under the ceiling | VERIFIED | Run here: the five vendored files are byte-identical to Oolite `7437f22`; `CHECKSUMS.sha256` verifies; each has its `ASSETS.md` row and `NOTICE` text. An independent parse of `shipdata.plist` (own script, `like_ship` resolved) agrees with all 31 NPC records on `has_ecm`, the launch position and `exhaust`, and with both missiles (180, 32.5, 0.1). Gate: drift test and `assets:check` passed; first load 9,018,019 and 9,051,858 bytes against an unchanged 9,437,184 |
| 5 | Each of the three v2.5 test gaps has a test that fails when its behaviour breaks | VERIFIED | Run here, one broken copy each: keeping crewed pods at the eject fails `escape-pod-flow.test.ts`; changing the scooped crew's insurance fails `event-router-rescue.test.ts`; the witchpoint moved into `spawnCapsule` fails `npc-dump-capsule.test.ts` and `salvager-death-capsule.test.ts` |

### Plan must-haves

| Plan | Truths | Status | Evidence beyond the table above |
|------|--------|--------|---------------------------------|
| 34-01 | 4/4 | VERIFIED | Baseline checksums re-computed from `f6162a5c`: no mismatch; content goldens kept in a file of their own |
| 34-02 | 5/5 | VERIFIED | `TIMEOUT_MS = 240_000` in the plan's first commit `1d6d917b`; no `src/` file in its four commits. The backstop truth on scope is below |
| 34-03 | 9/9 | VERIFIED | Bounds 32/33, order, idempotence, 30/60/144 Hz and the interrupted run in the `v7-*`, `snapshot-codec` and `sanitize` tests; decision rows in PROJECT.md lines 502 to 505; `frozen-harness.test.ts` unchanged and green |
| 34-04 | 5/5 | VERIFIED | 256/257 blasts, owners, pulses, mid-blast restore; without `sanitizeEcmBlasts` in the step the guard `world-record-repair` fails |
| 34-05 | 6/6 | VERIFIED | Fixed order and bounds; without the clear on arrival or at death a named test fails |
| 34-06 | 7/7 | VERIFIED | 31 AI keys; purposes 21 to 24 and tags 14, 15 appended; the v2.6 guard passes (33 cases); the tables cover all 135 kind sites and 28 consumer files |
| 34-07 | 3/3 | VERIFIED | `round1/*.lines` equal to the baseline |
| 34-08 | 6/6 | VERIFIED | One ordered list, counts derived; the interim format-7 bridge was read at its own commit `48f86e85` |
| 34-09 | 7/7 | VERIFIED | Bump in `2068aa72`, apart from the snapshot's; the fixture `v7-docked.json` was captured earlier, by the format-7 writer (`be296585`); no migration, no new title text |
| 34-10 | 3/3 | VERIFIED | Legacy `missile.dat` and `missile.png` absent |
| 34-11 | 5/5 | VERIFIED | Refusals by key in `missiles.test.ts` (37 pass); `NPC_SHIP_KEYS` keeps 31; `ships.json` golden gains exactly two lines |
| 34-12 | 5/5 | VERIFIED | 31 records with 50 fields; the FIDELITY loop prints `cells 67 stale 0` (run here) |
| 34-13 | 2/2 | VERIFIED | Both cold-start checks fail when a missile model is requested (`34-13-mutation.log`) and passed at the gate |
| 34-14 | 6/6 | VERIFIED | Companion run misses `placedDocked` only, final hashes `869269d6` and `68b4c193`; `verify-full` and `test:oolite-src` logs end with exit 0. CI on the draft pull request passed (D-15, below) |

**Score:** 78/78 (5 criteria and 73 plan truths); 0 failed, 0 behaviour-unverified, 0 pending.

**CI (D-15), checked after the rest of this report with read-only `gh` and `git` calls.** Pull request 14 is an open draft without a requested reviewer, at `5dc3b803`, which is identical to `0d62e345` outside `.planning/`. Run 51460845560 completed with success on that commit: the nine Chromium shards, the checks job and the aggregate `verify` job; the job times are those of `round2/GATE.md`. The `npm audit` check passed too. `main` on GitHub is still at `bf06ea64`. The test counts that GATE.md gives for CI, and its scan before the push, were not re-read or repeated.

**The backstop truth of 34-02** (the three gaps are the todo's three numbered items; its smaller items stay optional): settled by explicit text, not by judgement. Success criterion 5 names the same three, 34-CONTEXT.md ("Folded Todos") keeps the smaller items optional, and each gap was shown to fail above.

### Required Artifacts

`verify.artifacts` passes for all 14 plans (43 of 43). All are substantive. The loaders in `src/content/ships-missiles.ts` have no importer by design (D-14); rule (k) of the v2.6 guard names Phase 35 as the owner of the first one.

### Key Link Verification

The tool could match only 7 of 31 links, because it searches for the literal target path and the code uses relative `.js` imports. The rest were checked in the source or by the comparisons above; all are WIRED. The main ones:

| From | To | Status | Details |
|------|----|--------|---------|
| `world/step.ts` `repairWorldFields` | `sanitizeEcmBlasts` | WIRED | Removal fails the guard |
| `serialize.ts` `hashWorld` | `sanitizeEcmBlasts` | WIRED | Repairs before it prints |
| `world.ts`, `sanitize.ts`, `combat/state.ts`, `save.ts` | `limits.ts` | WIRED | Every bound is imported |
| `combat/step.ts` `arriveInSystem` | `clearMissileState` | WIRED | Called from `stepPlayerCombat` |
| `station-model.ts`, `station-controller.ts` | `missilePriceMap` | WIRED | Rows and purchase use one map |
| `autosave.ts` | `save.ts` | WIRED | The list is copied both ways |
| `generate.ts` | `convert/missiles.ts` | WIRED | Output is under the drift gate |
| rounds 1 and 2 | baseline | WIRED | `diff` prints nothing |

### Prohibitions

All hold. No golden, pin, threshold or harness file changed (`tests/acceptance`, `tests/measure`, `tests/oracles` and `frozen-harness.test.ts` have no diff); no producer or reader of a new field; no hardened missile at F3; no migration; no legacy asset; the first-load ceiling is not raised.

### Behavioral Spot-Checks

| Behavior | Command (in Docker) | Result | Status |
|----------|---------------------|--------|--------|
| Phase unit tests | `test npx vitest run --project unit <24 files>` | 2601 passed | PASS |
| All guards | `test npx vitest run --project guards` | 45 files, 556 passed | PASS |
| Broken copies | one source file mounted per run, 12 runs | each failed a named test | PASS |
| Types and style | `typecheck`, `lint` | exit 0, exit 0 | PASS |

Probe scripts: none declared by this phase.

### Requirements Coverage

| Requirement | Source plans | Status | Evidence |
|-------------|--------------|--------|----------|
| FOUND-23 | 01, 03 to 09, 14 | SATISFIED | Criteria 1, 2 and 3 |
| DATA-19 | 10 to 14 | SATISFIED | Criterion 4 |
| QUAL-20 | 02, 14 | SATISFIED | Criterion 5 |

No orphaned requirement: REQUIREMENTS.md maps only these three to Phase 34.

### Test Quality Audit

| Tests | Requirement | Skipped | Circular | Verdict |
|-------|-------------|---------|----------|---------|
| `v7-*`, `snapshot-codec`, `sanitize`, `save-v8`, `outfitting` | FOUND-23 | 0 | No: the pristine text is the pin of the version-6 test | Value and behaviour level |
| `missiles`, `npc-ships`, `ships-npc`, `ships-missiles` | DATA-19 | 0 | The content goldens come from the build itself, so the values were checked against `shipdata.plist` by an independent parse | Value level |
| the four gap tests | QUAL-20 | 0 | No | Behaviour level, each proven to fail |

### Anti-Patterns Found

No debt marker, stub or disabled test from this phase. The two `FIXME` words in `tools/oolite-ingest/convert/dat.ts` (lines 35 and 633) quote Oolite's own source and are older.

### Decision Coverage

All 14 trackable decisions of 34-CONTEXT.md are honoured (`check.decision-coverage-verify`).

### Notes for later phases (not gaps)

1. **A station's `has_ecm` is not a typed field.** `34-PHASE35-TABLES.md` line 177 leaves it to Phase 38. `.planning/research/STACK.md:147` had recommended exposing it. DATA-19 and criterion 4 ask for NPC records only, and the raw value is already in `ships-client.json`, so Phase 38 needs a typed read and no snapshot change.
2. **The player's `last_ecm_time` has no field in snapshot 7** (line 178, left to Phase 37). Oolite calls the scanner blur it feeds "entirely cosmetic" (`PlayerEntity.m:5370`), so it can stay display state outside the hash. If Phase 37 wants it hashed, that is the owner-approved amendment of FOUND-23. PROJECT.md does not mention this.
3. **Three line numbers of `34-PHASE35-TABLES.md` moved** with the review fixes (row at line 74: `sanitize.ts` 121 to 122 and 1158 to 1164, `snapshot.ts` 2473 to 2475). The document is pinned to `d208efdd` and tells Phase 35 to search again.

## Human Verification

N/A: an infrastructure phase with no new user-facing element. The one visible effect, the notice for an old save, is covered by a browser test.

### Gaps Summary

No gaps. The data shape exists once, it is guarded against early use, and the comparisons show that play has not moved. CI passed on the draft pull request, so nothing is open.

---

_Verified: 2026-12-23T23:49:04Z_
_Verifier: Claude (gsd-verifier)_

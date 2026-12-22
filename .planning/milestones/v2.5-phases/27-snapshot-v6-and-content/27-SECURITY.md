---
phase: "27"
slug: "snapshot-v6-and-content"
status: verified
# threats_open = count of OPEN threats at or above workflow.security_block_on severity (the blocking gate)
threats_open: 0
asvs_level: 1
block_on: "high"
register_authored_at_plan_time: true
created: "2026-12-14"
---

# Phase 27 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.
> Register of 34 threats (T-27-01 to T-27-34) audited by gsd-security-auditor (opus) at ASVS L1, block_on: high. Phase-start code commit 0b540529; final code commit e6169313. Verdict: SECURED, 0 open.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| save file -> snapshot parser (03, 05, 06, 07, 12) | a hand-edited or crafted snapshot carrying unknown keys, a foreign version or out-of-range v6 fields | world snapshot v6 entity, scooped and crew records; save equipment lists |
| snapshot -> spawn and repair (04, 06, 07, 09, 29) | non-finite or out-of-range values reaching the world store | fuel accumulator, self-destruct tick, escape pods, heat insulation, combat flight state |
| Oolite pinned tree -> vendored input (18, 19, 28) | a modified or substituted Oolite source or vendored capsule file | vendored capsule files, pinned commit 7437f22, licence attribution |
| repository -> generated content (20, 21, 22, 24, 25) | compiled content or assets that drift from their sources | generated ships and explosions JSON, GLB models, first-load bytes |
| determinism contract -> hashes and RNG (08, 11, 14) | a change to hashed serialisation, RNG purpose codes or pinned test expectations | v5 hash literals, `RNG_PURPOSE_CODES`, `isPristineCombat` |
| ordinary play -> new content (10, 13, 23, 32) | escape-pod or capsule content changing play before its phase | snapshotForSave modes, F3 sale list, populator role tables, first consumers of new equipment |

---

## Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|-----------|----------|-----------|----------|-------------|------------|--------|
| T-27-01 | Repudiation | baseline/*.lines, COMMANDS.md | medium | mitigate | .planning/phases/27-snapshot-v6-and-content/baseline/COMMANDS.md (last code commit 0b540529, HEAD f4c76b66, verbatim capture/normalisation/comparison commands, remote snapshot 60bd9ef7 per run); committed in 60bd9ef7, 1b94163b | closed |
| T-27-02 | Information disclosure | /tmp/wegolite-27 logs | low | accept | Rationale (27-01-PLAN): acceptance logs hold simulation output only, no secrets; raw logs stay outside the repository. Checked: no *.log tracked under the phase dir; COMMANDS.md writes logs to /tmp/wegolite-27. | closed |
| T-27-03 | Tampering | parseEntity, parseScooped (temperature, crew) | high | mitigate | src/sim/world/snapshot.ts:2180-2227 (asObject exact key list; unknown key -> fail, :1024-1042); :2379-2383 temperature limitedNumber(MAX_SHIP_TEMPERATURE); :2398-2400 crew required, null or parseCrew; :2125-2160 parseCrew exact 4 keys, seed length 6, bytes <= MAX_CREW_SEED_BYTE, MAX_SYSTEM_INDEX, MAX_CREW_LEGAL_STATUS, MAX_CREW_INSURANCE; :2094 parseScooped pod exact keys + :2112 crew parseCrew; bounds in src/sim/world/limits.ts:270,494,535,541,552 | closed |
| T-27-04 | Denial of service | serializeEntity, serializeCombat | medium | mitigate | Spawn refuses non-finite: src/sim/world/world.ts:1032-1080; parse refuses: snapshot.ts:1049-1059 finiteNumber; repair: src/sim/world/sanitize.ts:906-968 cleanV6Fields via sanitizeEntity :1135, called at src/sim/world/step.ts:350; hashWorld runs sanitizeCombat before serializeCombat: src/sim/world/serialize.ts:539-542; repairHold: src/sim/combat/state.ts:459,507-525 | closed |
| T-27-05 | Tampering | parseWorldSnapshot version check | medium | mitigate | src/sim/world/snapshot.ts:177 (WORLD_SNAPSHOT_VERSION = 6), :2494-2496 (exact version check); test tests/sim/world/snapshot-codec.test.ts:343 ("version 5" -> "version" refusal) | closed |
| T-27-06 | Tampering | fuelAccumulator, hasInjectors in parseEntity and spawnEntity | high | mitigate | Parse: snapshot.ts:2211-2212 (exact keys), :2326 flag(hasInjectors), :2327-2331 limitedNumber(MAX_FUEL_ACCUMULATOR); spawn: world.ts:897-899 (boolean), :1032-1039 (finite, 0..MAX_FUEL_ACCUMULATOR); repair: sanitize.ts:853-861 (cleanFlag, cleanRange) at step.ts:350; limits.ts:298 | closed |
| T-27-07 | Tampering | selfDestructTick, escapePodsLaunched | medium | mitigate | Parse: snapshot.ts:2403-2420 (uint32 tick, refused without hulk, boundedInteger MAX_ESCAPE_PODS); spawn: world.ts:1072-1086 (isIntegerIn 0..MAX_ESCAPE_PODS; isUint32 tick and hulk === true); repair: sanitize.ts:946-967; limits.ts:38 (MAX_UINT32), :529 (MAX_ESCAPE_PODS) | closed |
| T-27-08 | Tampering (determinism contract) | serializeEntity inj: text, burnInjectorFuel | high | mitigate | v5 inj: expectations unchanged: tests/sim/world/v5-hash.test.ts:226,235 ("inj:1.000000", "inj:0.000000"; commit 16d03187 changed only the setup); fast-check equivalence vs old arithmetic: tests/sim/npc/injector.test.ts:194-208 (burnAsBefore :376-388); serializer src/sim/world/serialize.ts:228-230; round1/goldens.check 21/21 OK, round1/hash-literals.txt identical to baseline | closed |
| T-27-09 | Tampering | sanitizeCombat, sanitizeFlightState | medium | mitigate | src/sim/combat/state.ts:437-457 (fuelAccumulator/airResistanceFactor clamp, MAX_FUEL_ACCUMULATOR, MAX_AIR_RESISTANCE_FACTOR); run in hashWorld serialize.ts:541 and per step src/sim/combat/step.ts:271; src/sim/flight/sanitize.ts:110-120 (doppelgangerId 0..MAX_UINT32 else NO_ENTITY) called at src/sim/flight/step.ts:213; idempotence property tests/sim/combat/v6-player-fields.test.ts:220-230 | closed |
| T-27-10 | Elevation of privilege | snapshotForSave with mode escapePod | high | mitigate | src/persistence/autosave.ts:101-103 (every mode but docked throws); tripwire tests/guards/escape-pod-mode-tripwire.test.ts (fails on a quoted "escapePod" outside src/sim/flight/state.ts and src/sim/events.ts; message names snapshotForSave and the save-controller skips) | closed |
| T-27-11 | Tampering (determinism contract) | isPristineCombat | high | mitigate | src/sim/combat/state.ts:224-254 (:241-242 fuelAccumulator !== 0, airResistanceFactor !== 0); tests/app/session/tick-parity.test.ts and tests/sim/world/flight-hash-pins.test.ts in the Vitest suite; GATE.md verify-full exit 0 at 778fbe89 | closed |
| T-27-12 | Tampering | equipmentAllowLists, parseSave | low | accept | Rationale (27-05-PLAN): widen-only; only a hand-edited save can hold EQ_ESCAPE_POD/EQ_HEAT_SHIELD before Phases 30 and 31; duplicates stay refused by the existing seen-key check; a repaired heat shield or pod does nothing until its phase. Checked: src/persistence/save.ts:362-382 (allow lists), :539-542 and :550-556 (seen-key duplicate refusal). | closed |
| T-27-13 | Elevation of privilege | F3 sale list | medium | mitigate | VISIBLE_EQUIPMENT_KEYS (src/sim/player/outfitting.ts:84) not edited in the phase (diff 0b540529..HEAD touches only SINGLE_INSTANCE_KEYS and DAMAGEABLE_EQUIPMENT_KEYS); tests/sim/player/outfitting.test.ts unchanged since 0b540529 (EQ_ESCAPE_POD refusal cases at :142, :1061) | closed |
| T-27-14 | Tampering (determinism contract) | RNG_PURPOSE_CODES | high | mitigate | src/sim/rng.ts:166-187 (codes 1-15 unchanged, 16-19 appended, frozen); exact table test tests/sim/rng.test.ts:194-218; distinct-fork per new purpose tests/sim/rng.test.ts:295-319 (it.each podfit/abandon/crew/rescue vs all 18 others) | closed |
| T-27-15 | Tampering | HitRecord routing for stellar and heat | medium | mitigate | tests/guards/v25-seams-tripwire.test.ts rule (a) (STELLAR_HEAT_RULE names src/sim/combat/ledger.ts routing, causeLine in src/ui/game-over.ts and the culprit branch) | closed |
| T-27-16 | Repudiation | round1/* evidence | medium | mitigate | .planning/phases/27-snapshot-v6-and-content/round1/* (7 files, commits 36cecbcd, 4bc47efa, af5aeecb); commands and remote snapshot id per run (d6dddb99, 36cecbcd, 4bc47efa) in 27-06-SUMMARY.md; all checks equal the baseline | closed |
| T-27-17 | Tampering | goldens, pins, thresholds | high | mitigate | 27-06 commits touch only .planning/ (git show --name-only); tests/guards/frozen-harness.test.ts and tests/acceptance untouched since 0b540529; round1 goldens 21/21, content 14/14, fixtures 322/322 OK, hash literals identical | closed |
| T-27-18 | Tampering | vendored capsule files | high | mitigate | scripts/vendor-oolite.sh:47-50 (pin 7437f22a543c...), :115,185-187 (FILES), :337-339 (local mode needs OOLITE_LOCAL and OOLITE_PINNED_SHA256); third_party/oolite/CHECKSUMS.sha256:60,152-154; checksum test tests/compliance-assets.test.ts:155; the auditor re-hashed all 4 files and they match git show 7437f22:Resources/<path> in the Oolite checkout | closed |
| T-27-19 | Repudiation (licence attribution) | ASSETS.md, NOTICE | medium | mitigate | ASSETS.md:73,143-145 (vendored-input rows: pinned raw URL @7437f22, Oolite contributors, CC BY-NC-SA 3.0, sha256); NOTICE:93-110; tests/compliance-assets.test.ts:111,124 | closed |
| T-27-20 | Tampering | compiled hasEscapePod, heatInsulation | medium | mitigate | tools/oolite-ingest/convert/npc-ships.ts:535-549 fuzzyExtra (0..1 else fail), :566-584 positiveExtra (0.125..1e7 else fail), used at :1050-1060; src/content/schemas/ship-npc.ts:65-66,291,297-300; bound pin tests/content/ships-npc.test.ts:667-668; build-failure tests npc-ships.test.ts:2046-2078; byte-for-byte regeneration npc-ships.test.ts:411 | closed |
| T-27-21 | Tampering | generated GLBs and JSON | medium | mitigate | assets:check (package.json:16 -> tools/oolite-ingest/cli.ts:217 checkAssets) in the compose.yaml verify chains (:125, :145, :170); tools/oolite-ingest/convert/npc-ships.test.ts:411 regenerates ships-npc.json byte for byte | closed |
| T-27-22 | Repudiation (licence attribution) | public/models/escape-capsule.glb, cobra3-player.glb, capsule textures | medium | mitigate | ASSETS.md:246,253,296,375-377 (generated-asset rows; the auditor checked each sha256 against the file on disk); NOTICE:99-110; tests/compliance-assets.test.ts:225,236,249 | closed |
| T-27-23 | Elevation of privilege (ordinary play changes) | populator, role tables | high | mitigate | tests/sim/world/capsule-records.test.ts:195-250 (populateSystemWorld over Lave seeds 1-20 and the first system of all 8 galaxies spawns neither escape-capsule nor cobra3-player; non-vacuity checks); tests/golden/world/population-census.json unchanged; population fixtures unchanged except ship-facts.json; round2 acceptance/collisions/traffic lines identical to baseline | closed |
| T-27-24 | Denial of service (first-load bytes) | ships-client.json, the boot chunks | medium | mitigate | tests/e2e/helpers/budgets.ts:44 (FIRST_LOAD_BYTES_CEILING = 9 MiB = 9,437,184); tests/e2e/budget.spec.ts:471,595 and tests/e2e/traffic.spec.ts:727,768; named capsule case budget.spec.ts:510-537; GATE.md: traffic off 9,000,260 B, traffic on 9,032,818 B | closed |
| T-27-25 | Tampering | explosions.json, ships-client.json | low | mitigate | assets:check in verify (compose.yaml:125); content goldens tests/golden/content/explosions.json and ships.json (tests/content/explosions.test.ts); tests/content/ships-client.test.ts (emitClientShips); round2 content-golden change set equals the pinned set (GATE.md) | closed |
| T-27-26 | Repudiation | round2/* and GATE.md | medium | mitigate | .planning/phases/27-snapshot-v6-and-content/round2/GATE.md (verbatim commands, commit and remote snapshot per check: efa259ac, 276b1ece, 778fbe89; final code commit e6169313) and round2/* beside baseline/ and round1/ | closed |
| T-27-27 | Tampering | goldens, pins, thresholds | high | mitigate | 27-10 commits touch only .planning/; GATE.md compares the content-golden change set with the pinned 4-file set (comm prints nothing); round2/fixtures.check has exactly one FAILED (ship-facts.json); hash literals identical; frozen-harness untouched; GATE.md "Re-pins" row: no re-pin | closed |
| T-27-28 | Tampering | the pinned Oolite tree | low | accept | Rationale (27-10-PLAN): the archive is taken from the local checkout at full commit 7437f22a543c442830774dea0f2cad4e59c04cbb and mounted read-only; no network fetch. Checked: GATE.md test:oolite-src row (git archive of the full hash, -v ...:/oolite:ro). | closed |
| T-27-29 | Tampering | heatInsulation in parseEntity, spawnEntity, cleanV6Fields | medium | mitigate | src/sim/world/limits.ts:507,515,522 (DEFAULT 1, MIN 0.125, MAX 1e7); parse snapshot.ts:2222 (key), :2384-2397; spawn world.ts:1056-1065; repair sanitize.ts:921-932 (to DEFAULT_HEAT_INSULATION) | closed |
| T-27-30 | Repudiation | the FOUND-21 amendment (REQUIREMENTS.md, ROADMAP.md, PROJECT.md, FIDELITY.md, table.ts) | low | mitigate | commit a7f70a9d (message "REVIEWS round 1 item 1"; touches .planning/REQUIREMENTS.md, ROADMAP.md, PROJECT.md, FIDELITY.md, src/sim/world/population/table.ts with the field); cut kept src/sim/world/population/table.ts:223-227; tests/contract/fidelity.test.ts (verbatim quote check passed under test:oolite-src, GATE.md) | closed |
| T-27-31 | Information disclosure (stale reference) | FlightState.doppelgangerId across a world boundary | low | mitigate | No producer: rg finds doppelgangerId only in src/sim/flight/state.ts and sanitize.ts; field doc src/sim/flight/state.ts:104-118 (Phase 31 clears at jump/docking/death); tripwire message tests/guards/escape-pod-mode-tripwire.test.ts (names doppelgangerId and tests/guards/entity-id-scope.test.ts) | closed |
| T-27-32 | Elevation of privilege (a damaged item still working) | the first consumer of EQ_HEAT_SHIELD or EQ_ESCAPE_POD | medium | mitigate | tests/guards/v25-seams-tripwire.test.ts rule (d): EQUIPMENT_TOKEN outside outfitting.ts, world/ids.ts, world/view-impl.ts fails with EQUIPMENT_RULE (damaged-item rule, in-use rule, extend tests/guards/damaged-equipment-in-use.test.ts) | closed |
| T-27-33 | Tampering | tests/oracles/population/fixtures/ship-facts.json | medium | mitigate | tools/ai-harness/populator-record.ts:145-152 (PopulatorPinError on a non-pinned populator script); round2/fixtures.check: 321 OK, only ship-facts.json FAILED; GATE.md test:oolite-src exit 0 incl. populator-record.test.ts reproducing every fixture byte for byte | closed |
| T-27-34 | Tampering (silent fidelity loss) | the capsule's compiled explosionType | low | mitigate | tests/guards/capsule-explosion-tripwire.test.ts (rule a: "escape-capsule" literal in src; rule b: explosionType outside src/content/schemas/ship-npc.ts; names todo .planning/todos/pending/2026-12-13-capsule-explosion-type.md, which exists) | closed |

*Status: open · closed · open — below high threshold (non-blocking)*
*Severity: critical > high > medium > low — only open threats at or above workflow.security_block_on count toward threats_open*
*Disposition: mitigate (implementation required) · accept (documented risk) · transfer (third-party)*

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| AR-27-01 | T-27-02 | Acceptance logs hold simulation output only, no secrets; raw logs stay outside the repository (no *.log tracked under the phase dir; COMMANDS.md writes logs to /tmp/wegolite-27) | plan disposition (27-01-PLAN), confirmed by the security audit | 2026-12-14 |
| AR-27-02 | T-27-12 | Widen-only allow lists; only a hand-edited save can hold EQ_ESCAPE_POD/EQ_HEAT_SHIELD before Phases 30 and 31; duplicates stay refused by the seen-key check; a repaired heat shield or pod does nothing until its phase | plan disposition (27-05-PLAN), confirmed by the security audit | 2026-12-14 |
| AR-27-03 | T-27-28 | The Oolite archive is taken from the local checkout at full commit 7437f22a543c442830774dea0f2cad4e59c04cbb and mounted read-only; no network fetch | plan disposition (27-10-PLAN), confirmed by the security audit | 2026-12-14 |

*Accepted risks do not resurface in future audit runs.*

---

## Audit Notes

1. Non-blocking observation: only the parser refuses unknown keys; spawnEntity checks type and range of every v6 field but ignores unknown init keys, consistent with the plans' wording ("spawn and parse refuse bad values"). This is not a gap.
2. Threat flags: no unregistered flags. SUMMARYs 27-04, 27-05 and 27-07 have no "## Threat Flags" section; their code surface is covered by T-27-09..11, T-27-31, T-27-12..15, T-27-32, T-27-18..20.

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-12-14 | 34 | 34 | 0 | gsd-security-auditor (opus); verdict SECURED (31 mitigated, 3 accepted) |

*Non-blocking observation (2026-12-14): only the parser refuses unknown keys; spawnEntity checks type and range of every v6 field but ignores unknown init keys, consistent with the plans' wording.*

---

## Sign-Off

- [x] All threats have a disposition (mitigate / accept / transfer)
- [x] Accepted risks documented in Accepted Risks Log
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-12-14

---
phase: "28"
slug: "close-range-sun"
status: verified
# threats_open = count of OPEN threats at or above workflow.security_block_on severity (the blocking gate)
threats_open: 0
asvs_level: 1
block_on: "high"
register_authored_at_plan_time: true
created: "2026-12-15"
---

# Phase 28 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.
> Register of 47 threats (T-28-01 to T-28-47 without the unused T-28-34, and T-28-SC, which all eight plans repeat) audited by gsd-security-auditor (opus) at ASVS L1, block_on: high. Phase-start commit 39907fbf; audited tree: main at c7bebb8f97376654c3ab2e6c829ce061049cc5db, equal outside `.planning/` to 3a895df1, the commit the release gate ran on. Verdict: SECURED, 0 open.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| Oolite reference run -> repository (01, 15, 22) | screenshots, videos and logs of a CC BY-NC-SA program become committed numbers | PNG shots, MP4 footage, Latest.log, the probe OXP; only `sun-close.json` enters the repository |
| remote test machine -> this checkout (03, 16, 21) | remote run output is copied back under /tmp, and each shot is assigned to a pose | wrapper.txt, session.txt, screenshots, logs |
| capture -> comparison rule -> verdict (02, 05, 27, 29, 30, 32, 33, 36 to 46) | a rule, fixture or guard changed after a prediction would let a wrong port pass | `SUN_CLOSE_RULE`, the fixture's rule block, `rule-guard.sh`, backgrounds, member seeds |
| camera distance -> GPU data (04, 06, 09, 11, 13) | any distance the player reaches becomes vertex data, a bounding sphere or a full-screen blend | corona arrays, billboard basis, star-glare alpha |
| render generator -> sim state (12, 20, 28) | a render RNG must not touch hashed sim state; a content string becomes a seed | RANROT generator, `random_seed` |
| guard set -> repository (07, 08) | the retired tripwire and the tone-map guard decide what may merge | `KNOWN_SHADER_MATERIALS`, the deleted sun-proximity tripwire |
| port -> FIDELITY record and owner decision (17, 19, 23, 25, 26) | a divergence written as faithful, or a choice framed or shipped without agreement | FIDELITY E-230, E-406 to E-410, the PROJECT.md decision row |
| test URL -> render code (14, 18) | a query parameter selected render code during the phase | the temporary `shimmer` flag, removed by 28-07 |
| replay -> default test suite (24, 47) | a heavy replay runs in `test` and `verify-full` | 13 band poses, 16 members, two sessions each |
| render state -> window probe (10) | a new public probe field | `world.starGlare` |
| Debian archive -> reference image (SC) | a new system package | ffmpeg |

---

## Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|-----------|----------|-----------|----------|-------------|------------|--------|
| T-28-01 | Information disclosure (licence) | sun-close shots, probe OXP, logs | high | mitigate | `git log -m --diff-filter=AM 39907fbf..HEAD` over eleven case-insensitive media extensions and `*.log` prints nothing; no media, .js, .log, .plist or .oxp is tracked under tools/oolite-reference or tests/fixtures/oolite-reference. The only text in tests/fixtures/oolite-reference/sun-close.json is names, ids, hashes and two audit notes. The probes lie in /home/opencode/oolite-probes. tools/oolite-reference/run-remote.sh refuses an output directory inside the repository | closed |
| T-28-02 | Tampering | SUN_CLOSE_RULE and the fixture rule block | high | mitigate | tools/oolite-reference/sun-close/reading.ts:330 (frozen rule); tests/render/sun-close.oolite.test.ts:511-528 (deep equality with the fixture, key set, consensus values). The auditor ran rule-guard.sh from RULE_BASE 1cbe46ec: exit 0. Exactly one commit has the pin subject. Two recorded changes since: cf6a3427 (licence header) and dfaeafab (doc comment only, no constant), both `fix(28-01)`, listed in 28-01-SUMMARY.md and voted in 28-REVIEWS.md | closed |
| T-28-03 | Denial of service | the remote reference runs | low | mitigate | tools/oolite-reference/README.md:915-935 (each run under flock); run-remote.sh:119 (timeout -k 15 around the run). The seven session.txt files under /tmp/oolite-sun-close-* read `timeout_s=1500 exit=0`, and their start and end times do not overlap | closed |
| T-28-04 | Denial of service | writeCoronaArrays at d near 0 and billboardBasis near the axis | high | mitigate | src/render/bodies/sun-corona.ts:378 (1 m floor), :508-523 (scaled hypot, +Z fallback), :559-564; tests/render/sun-corona.test.ts:361, :380-427 (property over 0 to 50 R with 0, R/2 and R examples), :632-690 (near-axis, smallest and largest inputs). Planted fault: without the floor three tests fail | closed |
| T-28-05 | Tampering | the T1 tolerance | medium | mitigate | tests/render/sun-close.oolite.test.ts:794-823 takes the tolerance from the fixture; the guard run of T-28-02 covers 28-02's range | closed |
| T-28-06 | Denial of service | sun.update at d near 0 or inside the sun | high | mitigate | the floor of T-28-04; src/render/bodies/sun.ts:457 and sun-corona.ts:476-486 (analytic bounding sphere); tests/render/sun.test.ts:665-684 (0, 0.5, 1 and 50 R stay finite), :629 (every vertex inside the bound). Planted fault: without the floor the 0 R case fails | closed |
| T-28-07 | Tampering | the tripwire retirement | medium | mitigate | a7af1051 deletes tests/guards/sun-proximity-tripwire.test.ts whole and changes src/render/bodies/sun.ts in the same commit; it is the only commit of the range that deletes the file; `rg sun-proximity` outside .planning finds nothing | closed |
| T-28-08 | Tampering | the band material escaping rule P | medium | mitigate | tests/guards/tone-map-coverage.test.ts:148-149 (sun.ts and sun-glare.ts listed), run green; tests/render/sun.test.ts:378 (colour, tone map, colour space order), :406 (drawn attributes equal writeCoronaArrays) | closed |
| T-28-09 | Denial of service | starGlareAlpha at d less than R or non-finite input | high | mitigate | src/render/bodies/star-glare.ts:49 (0 for a negative or non-finite altitude); src/render/bodies/sun-glare.ts:393-398 (the setter hides the overlay on a non-finite or non-positive alpha); fed on every frame from src/app/session/render-driver.ts:606-620; tests/render/star-glare.test.ts:80, :86, :99, :233. Planted fault: without the altitude check four tests fail | closed |
| T-28-10 | Information disclosure | world.starGlare | low | accept | Rationale (28-08-PLAN): a render alpha like world.sunGlare on the existing probe contract; no save or personal data. Checked: src/app/probe.ts:76-82 (a number), src/app/session/probe-publisher.ts:672-673 (the overlay's alpha), tests/fixtures/probe-shape.json | closed |
| T-28-11 | Tampering | overlay draw order | medium | mitigate | star-glare.ts:27 (MAX_SAFE_INTEGER), sun-glare.ts (SUN_GLARE_RENDER_ORDER, one less); tests/render/sun-glare.test.ts:335-369 compares both with every object of a built Lave scene | closed |
| T-28-12 | Tampering | sim determinism | high | mitigate | src/render/bodies/sun.ts:384-388 makes a fresh createRanrot seeded by coronaRanrotSeed; src/sim/economy/ranrot.ts:43 keeps its state in the closure; sun-corona.ts imports only types from src/sim (economy/ranrot.js, math.js). No commit of the range touches src/sim; the twin suites ran in verify-full at 3a895df1, exit 0 | closed |
| T-28-13 | Denial of service | per-frame uploads after a long hitch | medium | mitigate | sun-corona.ts:308-311 (tick clamped to 0 to 0.25 s), :289-291 (speed at most 3 per s), :315 (wrap loop); sun.ts:449 (no upload without a change); tests/render/sun-corona.test.ts:579, :608 and tests/render/sun.test.ts:686-740. Planted fault: with the clamp removed the test run did not finish and was stopped after more than 3 minutes | closed |
| T-28-14 | Tampering | the shimmer test flag in a deployed build | medium | mitigate | closed by removal (11c4013a): no CoronaShimmerVariant, selectCoronaShimmerVariant or createCandidateShimmer in src, tests or tools; no `shimmer` in src/app/session/test-flags.ts or start-session.ts; `git diff ab1fa60f HEAD -- src tests` is empty. While it existed it needed exactly `test=1&shimmer=candidate` (fe20300d, test-flags.ts) | closed |
| T-28-15 | Information disclosure (licence) | Oolite and Wegolite footage | high | mitigate | the media check of T-28-01 covers every commit and merge parent of the phase; the four videos lie in /home/opencode/oolite-probes/sun-close-video; run-remote.sh refuses an output directory inside the repository | closed |
| T-28-16 | Denial of service | remote browser, the served browser-test bundle and reference runs | low | mitigate | run-remote.sh:119 (timeout, then removal of the named container); README.md:1214-1218 (both footage runs under flock); `docker ps -a` on this machine lists no bundle container of the phase. The remote machine was not checked by this audit (28-06-SUMMARY.md records the removal) | closed |
| T-28-17 | Repudiation | the owner's choice | low | mitigate | 28-06-SUMMARY.md "Decision (Task 3, D-03)" (choice, video paths, cost rows); PROJECT.md:467 names the choice and its date; the code matches it (T-28-18) | closed |
| T-28-18 | Tampering | the temporary shimmer selector and flag | medium | mitigate | closed by removal, with the checks of T-28-14; src/render/bodies/sun.ts:384 is the one shimmer construction in src | closed |
| T-28-19 | Repudiation | FIDELITY divergences | medium | mitigate | FIDELITY.md:300 and :398-402 (E-230, E-406, E-408 and E-410 are divergences, E-407 and E-409 faithful); tests/contract/fidelity.test.ts, run by the auditor with the pinned tree 7437f22: 24 passed, including "names a PROJECT.md Key Decisions row for every divergence" and "reproduces every excerpt verbatim". The candidate was not chosen, so no agreement was due | closed |
| T-28-20 | Tampering | sim determinism over the whole phase | high | mitigate | `git log -m` over src/sim, tests/golden and tests/app/session/tick-parity.test.ts, and over `HASH... = "` literals in tests, prints nothing for 39907fbf..HEAD; the raw verify-full log at 3a895df1 ends `exit=0 elapsed=2839s` | closed |
| T-28-21 | Tampering | shot-to-pose attribution | medium | mitigate | the three capture steps files hold 13, 3 and 2 POSE waits, each closed by `waitlog 90 POSE-END` of the same serial, in order, and end on one (checked by script); tools/oolite-reference/sun-close/read-captures.ts:439 (no POSE-END), :457 (game rate), :465-475 (shots outside the hold dropped and counted, fewer than 12 fail); entrypoint.sh:280-282 (UTC time per shot) | closed |
| T-28-22 | Tampering | the shared entrypoint used by every reference run | low | mitigate | the shot line gains ` at=<time>` only (entrypoint.sh:282); `bash -n` passes; README.md:136-138 documents it; every fixture session records its imageId (sha256:f8233836...). The later `record` verb is outside this row: see "Unregistered Surface" | closed |
| T-28-23 | Repudiation | the billboard's mirrored azimuth | low | mitigate | FIDELITY.md:398 (E-406, a divergence that states the mirror and the moved seam); PROJECT.md:467 divergence (4); reviewer agreement in 28-REVIEWS.md:1334, :1497, :1580 | closed |
| T-28-24 | Denial of service | the T2 and T3 replay in the default suite | medium | mitigate | tests/render/sun-close.oolite.test.ts:256-261 (hook 900 s, case 500 s, trace 120 s); tests/helpers/sun-close.ts:876-1000 keeps per-bin means and spreads only; package.json:20 and tests/contract/container-contract.test.ts:315-332, :361 pin the stage. Remote readings from raw logs: 41.5 s alone (956cd926) and 41.0 s in verify-full (3a895df1), against 100 s and 180 s | closed |
| T-28-25 | Tampering | the checkpoint's framing | medium | mitigate | 28-06-SUMMARY.md "The checkpoint as put to the owner" states Oolite's cross-fade, its capture rate, the same-rate videos and what the checks do not cover; the equal-cost criterion is in 28-06-PLAN.md since 9abeb86e (2026-12-14), before the measurement commit 91ec2082; docs/PERFORMANCE.md:220 | closed |
| T-28-26 | Elevation of privilege | a divergence shipped on the owner's pick alone | medium | mitigate | not triggered: the owner chose `oolite`, and the candidate is not in the tree (T-28-14) | closed |
| T-28-27 | Tampering | phase invariants polluted by parallel work, or passed by a mis-tagged phase commit | low | mitigate | every commit of 39907fbf..HEAD without a phase-28 subject is a merge, and only c1b196ce touches a guarded path (package.json, 28-05's approved change); the guard copies at RULE_BASE and at cf6a3427 both exit 0 | closed |
| T-28-28 | Tampering | coronaRanrotSeed on a malformed seed string | low | mitigate | sun-corona.ts:208-227 (throws unless six bytes from 0 to 255); tests/render/sun-corona.test.ts:435-463 (every system of eight galaxies, eight malformed strings). Planted fault: without the byte check five cases fail | closed |
| T-28-29 | Tampering | T2's ensemble spread s_W and the replay's frame times | medium | mitigate | tests/helpers/sun-close.ts:533-549 (equal ticks of at most REPLAY_TICK_SECONDS); tests/render/sun-close.oolite.test.ts:1199-1222; T7 cases :1443-1460, with Oolite's shimmer gated (`reportOnly: false`, :1884) | closed |
| T-28-30 | Tampering | the replay's own time stepping | medium | mitigate | the helper primes a fresh shimmer (sun-close.ts:541); sun-close.oolite.test.ts:1199-1213 checks the stage fraction and the wrap count; member draws :1336-1356 | closed |
| T-28-31 | Tampering | the candidate's T2 ensemble | medium | mitigate | closed by removal: no candidate and no candidate ensemble remains (T-28-14). Before the pin the rule already named the warm-up of a shimmer that never wraps (reading.ts, rule T2) | closed |
| T-28-32 | Tampering | T2's ensemble member seeds | medium | mitigate | reading.ts:1811-1820 (MurmurHash3 finaliser); tools/oolite-reference/sun-close/reading.test.ts:1169-1225 (known value, distinct seeds, spread, no progression); sun-close.oolite.test.ts:1336-1356 (the replay's own draws) | closed |
| T-28-33 | Tampering | the replay's cell median under Oolite's channel-mixing tone map | high | mitigate | rule E8 in reading.ts:207-215 (median over the rays' own levels, exact second pass); reading.ts:1643 fitScale with reading.test.ts:984 (two basins) and :994 (minimum between grid points) | closed |
| T-28-35 | Tampering | the footage and cost rows' camera pose | medium | mitigate | 28-06-SUMMARY.md "Footage" (measured deviations, at most 7.5e-6 degrees against limits of 0.5 % and 0.5 degree). The auditor viewed frames of both videos: the disc edge lies at the same pane column in all three panes, and none shows the title screen | closed |
| T-28-36 | Tampering | rule-guard.sh, the guard itself | medium | mitigate | rule-guard.sh:12 lists itself; the auditor ran the copies at HEAD, RULE_BASE and cf6a3427 against RULE_BASE: all exit 0. In a throwaway repository it failed an unlisted edit, a listed commit with another subject and a merge that edits the rule, and passed a listed `fix(28-01)` | closed |
| T-28-37 | Tampering | the level model of T2 and T4 | medium | mitigate | reading.ts:1887-1903 (B less DITHER_MEAN_LEVELS above the black branch), :1687-1706 (the quantisation term in the floor); reading.test.ts:1039, :1373-1395; sun-close.oolite.test.ts:976-978 | closed |
| T-28-38 | Tampering | the background model at the tone map's dead zone (backgroundHdr) | high | mitigate | reading.ts:1887-1903; reading.test.ts:1366-1371 (0.49, 0.5, 0.51 and 1 all give HDR 0); sun-close.oolite.test.ts:900-919 (every background channel clear of B = 1) | closed |
| T-28-39 | Tampering | Oolite's star glare under a band pose | high | mitigate | reading.ts:1496-1524 starGlareCheck; reading.test.ts:684-727 (stop at 2.0 R and 1.96 R, lit at 1.95 R, no band pose of the table stops); sun-close.oolite.test.ts:762, :893 (no captured pose stops) | closed |
| T-28-40 | Tampering | Oolite's sky nebula blobs under a band region | high | mitigate | the probe's Config/planetinfo.plist sets nebula_count_multiplier 0 for the three systems and its script.js:69-70 logs ERROR on any other value; read-captures.ts:148 (text `0` only), :343-344 (any ERROR line refused), :609-621 (one geometry per pose); sun-close.oolite.test.ts:537 | closed |
| T-28-41 | Tampering | SUN_CLOSE_RULE and the fixture, 28-03's side of T-28-02 | high | mitigate | the guard run of T-28-02 covers 28-03's range | closed |
| T-28-42 | Tampering | T4's level model | medium | mitigate | sun-close.oolite.test.ts:974-1045 (captured levels within the fixed tolerance, synthetic backgrounds, one prediction for B from 0.45 to 1) | closed |
| T-28-43 | Tampering | the replay's cell median, 28-05's side of T-28-33 | high | mitigate | tests/helpers/sun-close.ts:625-686; sun-close.oolite.test.ts:1124-1139 (147.27 within 0.01), :1141-1175 (property within 1e-9), :1226-1260 (synthetic background); the dropped-bin count equals the fixture's in every pose | closed |
| T-28-44 | Tampering | SUN_CLOSE_RULE and the fixture, 28-05's side of T-28-02 | high | mitigate | the guard run of T-28-02 covers 28-05's range; the coverage change is the recorded dfaeafab | closed |
| T-28-45 | Tampering | SUN_CLOSE_RULE and the fixture, 28-06's side of T-28-02 | high | mitigate | the guard run of T-28-02 covers 28-06's range | closed |
| T-28-46 | Tampering | the replay's per-frame precomputed trace form | medium | mitigate | sun-close.oolite.test.ts:1049-1109, run by the auditor: 1 282 662 rays, the same triangles, largest difference 2.84e-14 against 1e-12; tests/helpers/sun-close.ts:912, :915 use the fast form in both passes; plainTraceCoronaRay is not in tests/helpers | closed |
| T-28-47 | Denial of service | the replay file with both shimmer variants in the default suite | medium | mitigate | closed by removal: one variant's hooks remain (sun-close.oolite.test.ts:1319-1334); the raw verify-full log shows three `replay-hook oolite` lines and no other | closed |
| T-28-SC | Tampering | npm, pip, cargo and system package installs (plans 28-01 to 28-08) | low; medium in 28-06 | mitigate | no commit of the range touches package-lock.json; package.json changes in `scripts.test` alone (28-05, commit 917efe04, recorded vote "Replay Coverage Vote" in 28-REVIEWS.md). 28-06's ffmpeg comes from Debian's signed archive through the existing apt line (tools/oolite-reference/Dockerfile:43) on the digest-pinned base (:36). No npm, pip or cargo install | closed |

*Status: open · closed · open — below high threshold (non-blocking)*
*Severity: critical > high > medium > low — only open threats at or above workflow.security_block_on count toward threats_open*
*Disposition: mitigate (implementation required) · accept (documented risk) · transfer (third-party)*

---

## Unregistered Surface

Changes that no register row covers. None is blocking.

| Item | Introduced by | Assessment |
|------|---------------|------------|
| The `record NAME SECONDS` verb of tools/oolite-reference/entrypoint.sh (:72-75, :288-315) | 28-06 | Low. NAME must match `[A-Za-z0-9_-]+` and SECONDS 1 to 120, checked before Oolite starts. NAME reaches ffmpeg only inside a quoted absolute path and the window geometry only as digits, so neither can add an option or leave `/out/videos`. A recording that does not fit the deadline fails. ffmpeg has no timeout of its own; run-remote.sh:119 bounds the run |
| ffmpeg at run time in the reference image | 28-06 | Low. The install is T-28-SC; the running program is not registered. It reads only the container's own X display, never a media file from outside. The container runs with `--network none`, and the image is never published and is in no gate. The Dockerfile does not pin the package version, as for its other packages; README.md:1224 records 7:5.1.9-0+deb12u1 |

`world.starGlare`, the probe's new field, is registered: it is T-28-10, accepted.

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| AR-28-01 | T-28-10 | `world.starGlare` is a render alpha like `world.sunGlare`, exposed by the existing probe contract; it holds no save or personal data | plan disposition (28-08-PLAN), confirmed by the security audit | 2026-12-15 |

*Accepted risks do not resurface in future audit runs.*

---

## Audit Notes

1. Tests run by the auditor in Docker at c7bebb8f: 15 files of the phase's surface, the capture replay included, 1081 passed and 1 skipped (the verbatim FIDELITY case, which then passed in a second run with the pinned Oolite tree). The replay hooks took 98.9 s on this slower machine; the 100 s budget applies to the remote machine only.
2. Planted faults were made in mounted copies, never in the tree: no 1 m floor, no seed byte check and no altitude check gave 12 failing tests together; no tick clamp gave a run that did not finish.
3. Threat flags: 28-01, 28-02 and 28-07 state none; 28-03, 28-04, 28-05, 28-06 and 28-08 have no "## Threat Flags" section. 28-06 therefore did not flag the two unregistered items above.
4. Non-blocking observation: `writeCoronaArrays` floors a small distance but passes a NaN distance through (`Math.max(NaN, 1)` is NaN). The register names d near 0 only, so T-28-04 and T-28-06 are closed as declared. The flight state is repaired on every step (T-27-09), and this audit did not trace the camera position further.
5. Non-blocking observation, older than the phase: tools/oolite-reference/README.md:22 names the base image digest 734a72b3..., while the Dockerfile pins e67eeead.... The build uses the Dockerfile's.
6. Evidence that exists only as a record: the footage pose deviations (T-28-35), the removal of the bundle container (T-28-16) and the replay's memory reading (T-28-24). The scripts and the remote state behind them are gone or were out of this audit's reach.

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-12-15 | 47 | 47 | 0 | gsd-security-auditor (opus); verdict SECURED (46 mitigated, 1 accepted; 2 unregistered items, both low) |

---

## Sign-Off

- [x] All threats have a disposition (mitigate / accept / transfer)
- [x] Accepted risks documented in Accepted Risks Log
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-12-15

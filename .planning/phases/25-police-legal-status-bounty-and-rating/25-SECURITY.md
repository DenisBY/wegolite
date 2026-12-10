---
phase: "25"
slug: "police-legal-status-bounty-and-rating"
status: verified
# threats_open = count of OPEN threats at or above workflow.security_block_on severity (the blocking gate)
threats_open: 0
asvs_level: 1
created: "2026-12-10"
---

# Phase 25 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.
> Register taken from the `<threat_model>` blocks of plans 25-01 to 25-18 (69 rows, 52 unique IDs; T-25-SC appears in every plan and counts once). The SUMMARY threat flags of 25-12, 25-14, 25-16, 25-17 and 25-18 map to registered IDs; 25-13 and 25-15 say "None"; 25-11 reports no new surface. No unregistered flag. Evidence read at c1941c6e, after the code review fixes (cfd48d8a, 7c0da442, ba12b5b3, d09b7161, 0fece0eb). UAT gap plans 25-19 and 25-20 add T-25-52 to T-25-56 (and T-25-SC again); their SUMMARY threat flags say "None" or map to those IDs; evidence read at 3f885acd.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| sim event -> profile (plan 01) | `killRewarded` changes the saved credits | decicredits from `killReward`; refused unless the sum is a safe, non-negative integer |
| compiled text -> HUD and DOM (plans 01, 08, 18) | plist strings with tokens are expanded and drawn; content strings are shown on Home | the bounty lines, the fine report, the launch warning; written only as `textContent` |
| reference tool output -> repository (plan 02) | the probe OXP's third-party output must not be committed | Oolite reference logs and pictures; an output directory inside the repository is refused |
| Oolite scripts in `node:vm` -> repository (plans 04, 06) | third-party code runs only in the dev harness | recorded fixtures and the manifest; SHA-256 pin and byte-for-byte reruns |
| AI module -> the player's standing and other ships (plans 03, 07, 09, 10) | NPC scripts write the legal status, the fines mark, the lights and a leader's role | `markOffender`, `reduceOffence`, `markTargetForFines`, `setLights`, `setPrimaryRole` on `ShipControl` |
| IndexedDB save -> combat state, F5, fine, contraband penalty (plans 03, 05, 08, 18) | a Load restores a standing, credits and cargo that a player may have edited | legal status 0..65535, kills, credits, cargo quantities, through the `parseSave` schema |
| world snapshot -> world (plans 07, 12, 14) | in-process only; a restored snapshot carries the new optional fields | `lightsActive`; the station's `target`, `distress`, `wakeAt`, `pending` and `launched`; static group 3; `addedAsGroup` |
| AI events -> AI handlers (plans 09, 11, 13) | an event names an attacker and a victim that may be gone; handlers run inside the hit reactions, before the kills | entity ids; the shared per-tick event budget; a handler's fire requests are discarded |
| ship AIs and the player -> station record (plan 13) | events, distress calls and hits write one shared record | target, defence targets (at most 24), the distress trio, the wake tick |
| player's shots -> entity creation (plan 14) | hits on the station make the world launch ships | the launch queue (at most 8) and the launch counter |
| population -> frame budget (plan 15) | every police ship and light hunter thinks, shoots and docks | the cost of AI thinking and firing |
| player command -> docking state (plan 16) | the command carries no facts; the sim derives them | `dockingComputer`; `DockLawFacts` from `stepSim` |
| compiled GLB extras -> render layer (plan 17) | a light list read at run time | flasher lights per hull (at most 32); 256 × 8 instances |

---

## Threat Register

"Scratch run" is a Vitest file outside the repository, mounted into the `test` container, that drove the real `resolveShots` path (3 of 3 passed; deleted afterwards).

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|-----------|----------|-----------|----------|-------------|------------|--------|
| T-25-01 | Tampering | `grantCredits` on `killRewarded` | medium | mitigate | `src/sim/player/profile.ts:264-270` refuses a non-integer or negative amount; through `setCredits` (`:252-258`, `isSafeCredits` `:169-171`) also an unsafe sum. The amount is `killReward`'s integer (`src/sim/law/bounty.ts:42-52`). `src/app/session/event-router.ts:1235-1242` prints only when `commitProfile` returns true. Tests: `tests/sim/player-profile.test.ts:251`; `tests/app/session/event-router-bounty.test.ts:113` | closed |
| T-25-02 | Tampering | determinism of the credit | high | mitigate | `src/sim/combat/kill-credit.ts:65-98` settles from the ledger's credit alone; victims read before any kill (`src/sim/combat/step.ts:1329`). `tests/guards/kill-credit-consumers.test.ts` bans every other consumer. Tests: `tests/sim/combat/kill-credit.test.ts:127`, `:58`. Remote full suite, both acceptance runs and verify at `cce1f5b1` (25-01-SUMMARY) | closed |
| T-25-03 | Information disclosure | unexpanded tokens on the HUD | low | mitigate | `tests/app/session/event-router-bounty.test.ts:57` asserts the rows literally; `:105` thousands grouping | closed |
| T-25-04 | Information disclosure | Oolite output in the repository (licence) | medium | mitigate | `tools/oolite-reference/run-remote.sh:59-72` refuses (exit 64) an output directory inside the git top level or a non-empty one. The phase diff under `tools/oolite-reference/` holds only `README.md` and `steps/law-probe.steps` | closed |
| T-25-05 | Tampering | a rule concluded from a failed run | medium | mitigate | `tools/oolite-reference/README.md:955-960` quotes the four logged `LAW-STATION` lines; the K1 conclusion follows at `:962` | closed |
| T-25-06 | Elevation of privilege | law writes on `ShipControl` | high | mitigate | `src/sim/world/control.ts:302-337`: no status setter. `src/sim/world/control-impl.ts:607-626` requires the live actor, a closed `OFFENCE_BITS` list (`:110-114`, `Object.hasOwn`), the path's target rule and a live target; `:627-654` the same checks. Tests: `tests/sim/world/control.test.ts:2495`, `:2514`, `:2862` | closed |
| T-25-07 | Tampering | hash of worlds without law | high | mitigate | `src/sim/combat/state.ts:143` `markedForFines?: true`; `:535` printed only when true. Test: `tests/sim/combat/state.test.ts:808` | closed |
| T-25-08 | Tampering | a corrupt mark in the combat state | low | mitigate | `src/sim/combat/state.ts:397-401` deletes any value other than `true` and counts one repair. Test: `tests/sim/combat/state.test.ts:444` | closed |
| T-25-09 | Tampering | recorded evidence | high | mitigate | `tools/ai-harness/load.ts:179-201` checks every script's SHA-256 (`AiPinError`). `tests/oracles/ai/ai.self.test.ts:383,994` require an empty `inventory.missing`. `tools/ai-harness/ai-record.test.ts:1144-1160` reruns every scenario byte for byte. Rerun for this audit against the pinned tree at c1941c6e: 228 of 228, none skipped (note 5) | closed |
| T-25-10 | Elevation of privilege | harness code reaching the shipped bundle | medium | mitigate | `tests/guards/harness-isolation.test.ts:129-221` (with non-vacuity cases); `rg ai-harness src` finds two comments only. Passed in this audit | closed |
| T-25-11 | Repudiation | a deferred function forgotten | medium | mitigate | `tests/oracles/ai/schema.ts:749-753` statuses port, cut, unreached; `tests/guards/ai-reachability.test.ts:774-794` fails on a deferral to Phase 25; `deferred-25` occurs 0 times in the manifest | closed |
| T-25-12 | Tampering | label lookup by index | low | mitigate | `src/sim/law/rating.ts:10-16` (0..8); `src/sim/law/legal-status.ts:114-117` (three words); `src/content/schemas/labels.ts:21-22` (3 and 9 labels); fallbacks `src/ui/station-model.ts:634`, `:731`; `src/ui/status-panel.ts:55-57` `textContent`. Tests: `tests/sim/law/rating.test.ts:27,32` | closed |
| T-25-13 | Denial of service | repeated HUD lines in a fight | low | mitigate | `src/sim/sim.ts:128`, `:293-299` one `legalStatusChanged` per tick on a word change; `src/app/session/event-router.ts:901-914`. Tests: `tests/app/session/legal-status-line.test.ts:120`, `:140`, `:238` | closed |
| T-25-14 | Repudiation | the line hides a change after a Load | low | accept | AR-25-01; `src/app/session/save-controller.ts:572-573` | closed |
| T-25-15 | Tampering | recorded evidence of other families | medium | mitigate | `tests/oracles/ai/schema.ts:386` makes `script` optional; after `ai-record.ts --all` no committed fixture of another family changed (25-06-SUMMARY). Byte-for-byte reruns as in T-25-09 | closed |
| T-25-16 | Repudiation | a host rule invented instead of read | medium | mitigate | `tools/ai-harness/ai-host.ts` cites the Oolite source of each station rule (`:68`, `:614`, `:796`, `:1482`, `:1494`, `:1509`, `:1552`, `:1564`); any other member is a `miss` (`:1594-1595`) | closed |
| T-25-17 | Tampering | `lightsActive` in a snapshot | medium | mitigate | `src/sim/world/snapshot.ts:1983` strict keys; `:2126-2128` boolean check; written only when true (`:752`, `:2344`); `src/sim/world/sanitize.ts:867-872`. Tests: `tests/sim/world/snapshot-codec.test.ts:809-811`, `:1725-1767`; `tests/sim/world/sanitize.test.ts:1400-1416` | closed |
| T-25-18 | Elevation of privilege | `setPrimaryRole` | medium | mitigate | `src/sim/world/control-impl.ts:662-671`: live actor; role "" or `isRole` (`:134-140`); target only the actor or its group leader. Test: `tests/sim/world/control.test.ts:2627` | closed |
| T-25-19 | Denial of service | a fault in a law function | low | mitigate | `src/sim/world/step.ts:836-889` (`invoke`): a throw sets `ai = null` and pushes one `aiFaulted`. Replays: `tests/sim/ai/priority/law.replay.test.ts`, `trees.replay.test.ts` | closed |
| T-25-20 | Tampering | the report text | medium | mitigate | `src/ui/docked.ts:134-139` one `<p>` per line through `textContent`; `src/app/session/event-router.ts:284-312` expands compiled `comms` and formats amounts | closed |
| T-25-21 | Tampering | credits and status out of step | medium | mitigate | `src/app/session/event-router.ts:385-397` writes status, clock and report only after `commitProfile(setCredits(...))` is accepted; `payFine()` (`:454`) before `autosave()` (`:497`) | closed |
| T-25-22 | Denial of service | overflow in the part payment | low | mitigate | `src/sim/law/fine.ts:25-38`; status capped at `MAX_BOUNTY` 65535 (`src/sim/world/limits.ts:213`, `src/sim/law/legal-status.ts:65-67`, `src/persistence/save.ts:372`). Property: `tests/sim/law/fine.test.ts:73` | closed |
| T-25-23 | Tampering | a handler reading a missing ship | medium | mitigate | `src/sim/ai/priority/responses.ts:598`, `:635`, `:671`. Property: `tests/sim/ai/priority/responses.property.test.ts:178` | closed |
| T-25-24 | Elevation of privilege | marks from a script that may not mark | medium | mitigate | `responses.ts:235-240`, `:596-611`, `:675`, `:370-377`; `markOffenders` only on the police trees (`src/sim/ai/priority/flags.ts:122-127`, `:252-256`). Property: `responses.property.test.ts:153`. See note 3 | closed |
| T-25-25 | Denial of service | a tree that never rests or faults each think | medium | mitigate | `tests/sim/ai/scenarios/law-patrol.scenario.test.ts:104,229,257`; fixtures replay whole; faults contained at `step.ts:836-889` | closed |
| T-25-26 | Tampering | a tree reaching production early | medium | mitigate | The police and hunter arms of `treeOfAiFile` (`src/sim/world/population/spawn.ts:251-254`) arrived only in a01f20ba (25-15); `tests/guards/priority-ai-unspawned.test.ts` unchanged and passing | closed |
| T-25-27 | Denial of service | many hits times many officers in one tick | medium | mitigate | `src/sim/world/step.ts:1054-1058` spends one unit of `world.aiTickBudget` per immediate delivery, else `countAiDropped`. Test: `tests/sim/world/step.test.ts:1219`. Scratch run: at budget 0 the hit's delivery is dropped and `aiDropped` rises (note 1) | closed |
| T-25-28 | Tampering | a handler that changes the kill order | medium | mitigate | `src/sim/combat/step.ts:1272` (`applyLedger` before `postCombatReactions` `:1310`; victims `:1329`); `src/sim/world/step.ts:1059,1073-1077`. Tests: `tests/sim/combat/offence-broadcast.test.ts:312`, `:332`. Scratch run: a fire request inside a hit reaction is discarded (note 1) | closed |
| T-25-29 | Denial of service | a throwing handler | low | mitigate | `invoke` containment (`src/sim/world/step.ts:836-889`). Test: `tests/sim/combat/offence-broadcast.test.ts:413` | closed |
| T-25-30 | Tampering | crafted station record in a snapshot | high | mitigate | `src/sim/world/snapshot.ts:1594-1715` (strict keys, ranges, distress trio, `pending` at most 8 with known kind and role); `src/sim/world/sanitize.ts:1254-1334`, `:1358-1371`. Tests: `tests/sim/world/station-law-record.test.ts:174`, `:223`, `:242-304` | closed |
| T-25-31 | Denial of service | an unbounded launch queue | medium | mitigate | `MAX_STATION_PENDING` 8 (`src/sim/world/limits.ts:339`) in codec (`snapshot.ts:1691`), sanitiser (`sanitize.ts:1361`) and writer (`src/sim/world/station-launch.ts:287`). Tests: `station-law-record.test.ts:174`, `:273` | closed |
| T-25-32 | Tampering | a static id as a member or leader of other groups | medium | mitigate | `snapshot.ts:1778-1780`, `:1805-1817`, `parseMemberOrder` (`:1824`), `:1886-1895`; `sanitize.ts:241-246`, `:1468-1469`. Tests: `tests/sim/world/snapshot-codec.test.ts:3895-3940`, `:4068`, `:4181`; `tests/sim/world/sanitize.test.ts:2240-2262` | closed |
| T-25-33 | Denial of service | a fault in the responder | medium | mitigate | `src/sim/world/step.ts:423-435` (`runStation`): a throw clears target and wake and pushes one `aiFaulted`; all station entries go through it (`step.ts:267`, `:1088`; `src/sim/combat/step.ts:990`). Test: `tests/sim/world/station-responder.test.ts:510` | closed |
| T-25-34 | Tampering | a target or distress id that has left the world | medium | mitigate | `src/sim/world/station-responder.ts:747-755` (`forgetStaleIds`) at every entry (`:261`, `:286`, `:348`) and in `addDefenseTarget` (`:729`); distress `:596-602`. Test: `station-law-record.test.ts:317` | closed |
| T-25-35 | Denial of service | unbounded defence targets | low | mitigate | `station-responder.ts:77` (`MAX_DEFENSE_TARGETS` 24), `:723-735` the only writer; format bound 32 (`limits.ts:332`). Tests: `station-responder.test.ts:711`, `:929` | closed |
| T-25-36 | Repudiation | a cut nobody remembers | low | mitigate | `tests/guards/ai-reachability.test.ts:774-794`; `tests/guards/station-patrol-tripwire.test.ts:36,50-106` names `.planning/todos/pending/2026-12-08-station-patrol-replacement.md` | closed |
| T-25-37 | Denial of service | ships created by repeated hits on the station | high | mitigate | `src/sim/world/station-launch.ts:124` (8 out), `:157` (3 out, shared counter), `:287` (queue 8); one release per world step (`src/sim/world/step.ts:306`); 6 s block (`src/sim/world/departure.ts:1214`, `:804-807`); 2 s retry at the entity cap (`departure.ts:887`, `:930-933`); `spawnEntity`'s cap (`departure.ts:1202`). After 7c0da442 a dropped entry that never launched is uncounted (`station-launch.ts:297-300`). Tests: `tests/sim/world/station-launch.test.ts:78`, `:148`, `:225`, `:241`, `:462`, `:499`, `:527`, `:550`, `:738`. See note 2 | closed |
| T-25-38 | Tampering | a counter or queue from a crafted snapshot | medium | mitigate | The codec and sanitiser bounds of T-25-30 and T-25-31; the rules compare `world.station.launched` with the caps (`station-launch.ts:124,157`) | closed |
| T-25-39 | Tampering | determinism of the launch draws | medium | mitigate | `station-launch.ts:323-357` stateless draws from `forkSeed(worldSeed, MAIN_STATION_ID, "station")` mixed with tick, salt and position. After cfd48d8a the police draw is keyed by queue length before the call plus the iteration (`:121`, `:127`). Tests: `station-launch.test.ts:572` (snapshot replay, same hash), `:355` | closed |
| T-25-40 | Denial of service | the cost of more thinking ships | medium | mitigate | Soak at a3cfb840 (`tests/measure/soak.measure.ts` unchanged): peaks 163-167 (rule at 200); p99 2.707-3.098 ms of 8.3; Arazaes rerun at 7afc8ab6 p99 3.568 ms (`docs/PERFORMANCE.md:250-266`). See note 4 | closed |
| T-25-41 | Tampering | a switch-on that also changes AI-off play | medium | mitigate | a3cfb840 re-pins only `POPULATED_AI_HASH` (`tests/app/session/tick-parity.test.ts:764`, ddf9b300 to d12b7c97) and its browser row; no AI-off hash moved (25-15-SUMMARY) | closed |
| T-25-42 | Denial of service | an endless fight at the station | low | accept | AR-25-02 | closed |
| T-25-43 | Elevation of privilege | a command or a caller that forges its law facts | medium | mitigate | `src/sim/commands.ts:27` `{ kind: "dockingComputer" }` carries no field; `src/sim/sim.ts:158-162`, `:353-364` derive the facts; consumed at `src/sim/flight/step.ts:256-263` | closed |
| T-25-44 | Tampering | saving before the docking until the roll is kind | low | accept | AR-25-03 | closed |
| T-25-45 | Denial of service | the player locked out of every station | medium | mitigate | The law gates only the `dockingComputer` command (`flight/step.ts:256-263`). Test: `tests/sim/dock-computer.test.ts:424` | closed |
| T-25-46 | Denial of service | an oversized or malformed light list | low | mitigate | `src/render/bodies/flashers.ts:172-191` (at most 32, `src/content/flasher-limit.ts:15`); `src/render/bodies/npc-flashers.ts:155-166` logs once and draws the hull without lights. Tests: `tests/render/flashers.test.ts:110-166`; `tests/render/npc-flashers.test.ts:392` | closed |
| T-25-47 | Denial of service | instance buffers growing with traffic | low | mitigate | `npc-flashers.ts:62-70` capacity 256 × 8, allocated once (`:105-113`), stop at capacity (`:216`). Tests: `npc-flashers.test.ts:262`, `:279` | closed |
| T-25-48 | Tampering | huge or negative quantities in an edited save | low | mitigate | `src/persistence/save.ts:243` (1..36,000,000 per entry), `:354` (17 entries), `:713-717` (hold capacity); `src/sim/law/contraband.ts:43-53`; `markOffender` clamps to 65535. Worst case 1.44e8, below 2^31 | closed |
| T-25-49 | Tampering | markup in the warning block | low | mitigate | Names from the compiled catalogue (`contraband.ts:56-74`); `src/ui/docked.ts:149` `textContent` | closed |
| T-25-50 | Denial of service | a question that can never be answered | medium | mitigate | `src/app/launch-guard.ts:14-16` no clock. Tests: `tests/app/session/launch-guard-flow.test.ts:251`, `:262` | closed |
| T-25-51 | Tampering | a crafted mark on a group record (plan 25-12) | low | mitigate | `snapshot.ts:1805-1812` only `true`, never on group 3; strict keys (`:1766-1771`); `sanitize.ts:1419`. Tests: `snapshot-codec.test.ts:4319-4380`; `sanitize.test.ts:2370-2430` | closed |
| T-25-52 | Tampering | `communicate` and `noteCommsHeard` comms-clock writes (gap plan 25-19) | medium | mitigate | `src/sim/ai/priority/comms.ts` stores through `setLastCommSent`/`setLastCommHeard` → `writeEntry` (`state.ts:688`), which refuses a value outside the entry's domain (`validEntry`, `state.ts:665-669`); no clamp. Tests: `tests/sim/world/comms.test.ts` (1 199/1 200-tick holds) | closed |
| T-25-53 | Denial of service | `broadcastComms` fan-out at a world's start (gap plan 25-19) | medium | mitigate | Existing bounds unchanged (player comms queue cap, per-tick AI event budget). D-09 soak listener re-measured at 68076186: 1 message in the hour, at most 1 in any 4.5 s window (`docs/PERFORMANCE.md`, 25-19-SUMMARY) | closed |
| T-25-54 | Repudiation | re-pinned hashes, goldens and pinned ticks (gap plan 25-19) | high | mitigate | No re-pin happened: `POPULATED_AI_HASH` `d12b7c97` unchanged (Node tick-parity 32/32, browser twin passed on the remote); `git diff --exit-code a7066e29 -- tests/oracles` exits 0 at 3f885acd | closed |
| T-25-55 | Tampering | `setHome` report lines and tag (gap plan 25-20) | medium | mitigate | `src/ui/docked.ts:140-144` writes the tag with `textContent` and `data-legal-status` from the closed `LegalStatus` union; lines through `textContent`; no `innerHTML` in the file | closed |
| T-25-56 | Spoofing | the tag's legal status on docked Home (gap plan 25-20) | low | mitigate | One report value written once by `payFine` (`src/app/session/event-router.ts:401`, reset at `:408`); tag and D-06 sentence come from it. Tests: `tests/app/session/dock-fine.test.ts:220` (clean after a full payment), `:255`, `:264`; browser `tests/e2e/law-docking.spec.ts:257-258` | closed |
| T-25-SC | Tampering | npm/pip/cargo installs (all 20 plans) | high | accept | AR-25-04 | closed |

*Status: open · closed · open — below high threshold (non-blocking)*

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| AR-25-01 | T-25-14 | A Load sets the announced word silently, by D-03: the player knows the status of its own save, and F5 always shows the live status (`src/app/session/save-controller.ts:572-573`) | plan 25-05 threat model | 2026-12-10 |
| AR-25-02 | T-25-42 | Launches are capped per world (25-14: 8 police, 3 defence ships, a queue of 8, 6 s spacing, the entity cap). The soak with police shows the peak, 163-167 of 200 (`docs/PERFORMANCE.md:254-262`) | plan 25-15 threat model | 2026-12-10 |
| AR-25-03 | T-25-44 | Single-player. The fine draw follows the tick (`dockFineDraw`, `src/sim/law/dock-check.ts:92-97`), as Oolite's follows its stream | plan 25-16 threat model | 2026-12-10 |
| AR-25-04 | T-25-SC | No package added, removed or changed: `package.json`, `package-lock.json`, `Dockerfile`, `compose.yaml` and `.github` are identical at 2e359e5b (before the phase) and c1941c6e | plans 25-01 to 25-20 (unchanged again at 3f885acd) | 2026-12-10 |

*Accepted risks do not resurface in future audit runs.*

**Notes (not gaps):**

1. T-25-27 and T-25-28: no committed test drives the hit-reaction path `deliverAiEventNow` (`src/sim/world/step.ts:1049-1078`) with its budget used up, or checks that it discards a handler's fire request; the drain path and the throwing handler are covered. The scratch run confirmed all three behaviours. Recorded as item 9 of `.planning/todos/pending/2026-12-08-security-audit-test-gaps.md`.
2. T-25-37 after the review fixes: the counter now also falls when a queued entry is dropped without launching (7c0da442), and docked patrol police lower it as in Oolite (E-384). The bound on created ships still holds: a dropped entry creates no ship, the queue is capped at 8, releases are one per tick and 6 s apart, and the entity cap is the hard bound.
3. T-25-24: the plan says every mark sits behind both the tree flag and the police scan class; the code follows Oolite's script (the offence handler checks only `markOffenders`, `reduceOffence` only the police class, distress and `attackedPolice` both). Only the police trees carry `markOffenders`, and the property test shows a non-police ship with a non-marking tree writes nothing.
4. T-25-40: the soak ran at a3cfb840, before plans 25-16 to 25-18 and the review fixes, and was not repeated. Its class-4 station death outside the D-28 shape is a correctness question tracked in `.planning/todos/pending/2026-12-05-station-queue-congestion-deaths.md`; cost and entity peak are within budget and cap.
5. T-25-09 and T-25-15: the byte-for-byte harness reruns skip without `OOLITE_SRC`, so the gates skip them. Quick task 261209-mow changed the manifest and the `ai-reach.ts` seed inside the phase window, so the audit reran them against the pinned checkout: 228 of 228, every fixture regenerated byte for byte.

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-12-10 | 52 | 52 | 0 | gsd-security-auditor (opus, read evidence for every threat; ASVS 1, block_on high) |

---

## Sign-Off

- [x] All threats have a disposition (mitigate / accept / transfer)
- [x] Accepted risks documented in Accepted Risks Log
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-12-10

## Security Audit 2026-12-10

| Metric | Count |
|---|---|
| Threats found | 5 |
| Closed | 5 |
| Open | 0 |

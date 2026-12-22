---
phase: "32"
slug: "npc-escape-capsules-and-rescue"
status: verified
# threats_open = count of OPEN threats at or above workflow.security_block_on severity (the blocking gate)
threats_open: 0
asvs_level: 1
block_on: "high"
register_authored_at_plan_time: true
created: "2026-12-21"
---

# Phase 32 — Security

> Threat register, accepted risks and audit trail. The register has 41 threats: T-32-01 to T-32-37, T-32-45 to T-32-47, plus T-32-SC, which all fourteen plans repeat (54 plan rows). The gsd-security-auditor (Opus) audited it at ASVS L1, block_on: high. Phase start is acf56101 (parent da82438c). The audited tree is main at e4260af0: 160 commits, 16 merges split, including the code-review fixes 51e09a3f..be4ada68 (27 commits). e4260af0 changes only `.planning/` and FIDELITY.md. Verdict: SECURED, 0 open. By severity: 7 high, 18 medium, 16 low.

## Threat register

| Threat ID | Plan(s) | Category | Component | Severity | Disposition | Mitigation | Status |
|---|---|---|---|---|---|---|---|
| T-32-01 | 01 | Tampering | the three vendored textures (blur, fragments, fragments2) | medium | mitigate | Local mode checks every byte against `pinned.sha256` and refuses a changed committed digest (scripts/vendor-oolite.sh:340-430, :422, :506). The auditor recomputed the SHA-256 of the three blobs at Oolite 7437f22: each equals the vendored copy, the public copy and its CHECKSUMS.sha256 line (:86, :89, :90). tools/oolite-ingest/convert/textures.test.ts:317 holds the public copies byte-identical | closed |
| T-32-02 | 01 | Repudiation | licence provenance of the new assets | high | mitigate | One commit (03f2a47b) adds the six PNGs, six ASSETS.md rows (:102, :105, :106, :316, :319, :320; CC BY-NC-SA 3.0, Oolite 7437f22), three CHECKSUMS lines and the NOTICE sentence (:72-80). tests/compliance-assets.test.ts:111, :124, :155, :225, :236, :249 fail on an unrecorded file, a wrong digest or a missing licence | closed |
| T-32-03 | 01 | Tampering | compiled comms strings shown later in the DOM | low | accept | AR-32-01. The schema bounds hold (src/content/schemas/comms.ts:85-118). The strings reach the page only through canvas `fillText` (src/render/hud/draw.ts:1527) and `textContent` (src/ui/docked.ts:158) | closed |
| T-32-04 | 02 | Tampering | crew insurance in a loaded record pays credits at the dock | high | mitigate | `CREW_INSURANCE_VALUES` {0, 25, 125, 250, 500} (src/sim/world/limits.ts:548-550) is checked in four places: `isCrewRecord` (src/sim/world/crew.ts:97-118), the snapshot's `parseCrew` and `crewInsurance` (snapshot.ts:2143-2190), the hold pod check (src/sim/combat/state.ts:483-517) and the spawn domain (world.ts:1073-1078). A value of 1000 is refused on each path: crew.test.ts:77, snapshot-codec.test.ts:112 with :5032, combat/state.test.ts:847 | closed |
| T-32-05 | 02 | Denial of service | a cyclic or very deep `[key]` reference | medium | mitigate | `RECURSION_LIMIT` 100 and the 0xffff size budget (src/sim/world/crew-character.ts:92, :98, :278); the UI expander has the same limit (src/ui/comms-text.ts:54). Tests: crew-character.test.ts:153 (a cyclic table stops), comms-text.test.ts:198, :218 | closed |
| T-32-06 | 02 | Tampering | the sim and the UI walk different draws | medium | mitigate | One exported walker, `crewNameWalk` (crew-character.ts:649), used by the sim (:736) and the UI (src/ui/crew-name.ts:31). Fast-check property: crew-character.property.test.ts:54. Oracles: crew-description-oracle.test.ts, and crew-character.oolite.test.ts (397 cases from Oolite's own characters) | closed |
| T-32-07 | 03 | Denial of service | wrecks filling the entity store | medium | mitigate | `wreckAdmitted` uses the debris gate `liveEntityCount < 243.2` (src/sim/world/debris.ts:296, :489-491, :558). debris-cap.test.ts:249: at 243 live one wreck is admitted, at 244 none, and no draw moves; :223 covers a busy world. Reserve stays 104 (limits.ts:410; debris-reserve.test.ts:150, W = 21). Traffic run R6/R7: 0 violations on 20 seeds at 08517b37 and be4ada68 | closed |
| T-32-08 | 04 | Denial of service | collapse sprites per frame | medium | mitigate | A pool of 8 collapses of 18 sprites each, in one instanced mesh (src/render/bodies/collapse.ts:79, :85, :162); the oldest is replaced (`takeSlot`, :648-657). collapse.test.ts:216, :228, :240, :287 (same arrays over 600 updates); tests/e2e/capsule-collapse.spec.ts:262, :295 check `DRAW_CALL_BUDGET` | closed |
| T-32-09 | 04 | Elevation of privilege | `spawnTestCapsules` reachable in a normal session | medium | mitigate | Bound only when `testHookEnabled` (start-session.ts:1005). The hook refuses outside flight, then calls `markHookMutation()`, which taints the session before any change (probe-publisher.ts:395-406), then checks its arguments (:407-408; src/sim/ai/test-spawn.ts:612-616: count 1 to `MAX_TEST_PODS`, debris check for the whole batch). Tests: capsule.test.ts:186-262. IN-02 narrowed "all or none" to the debris gate (Observations 2) | closed |
| T-32-10 | 04 | Tampering | a second spelling of the capsule key | low | mitigate | tests/guards/capsule-explosion-tripwire.test.ts: exactly one allowed line (:101), with synthetic failing inputs (:124, :140, :155, :167) | closed |
| T-32-11 | 04 | Information disclosure | an entity id reaches the render through the collapse seed | low | mitigate | The seed is an FNV-1a hash of the event position (collapse.ts:301, :684). collapse.test.ts:273, :279; tests/guards/entity-id-scope.test.ts passes | closed |
| T-32-12 | 05 | Denial of service | draw calls and fill rate when several textures are live | medium | mitigate | One instanced mesh per particle texture, created on first use (src/render/bodies/explosions.ts:575-603). The build compiles five particle textures (tools/oolite-ingest/convert/textures.ts:439). explosion-layer.test.ts:1431 (exactly 5 meshes), :1461 (no buffer reallocation over 600 updates); the browser specs check `DRAW_CALL_BUDGET` and ran in verify-full at be4ada68 | closed |
| T-32-13 | 05 | Denial of service | a texture that fails to load stalls the layer | low | accept | AR-32-02, with the mechanism corrected | closed |
| T-32-14 | 06 | Tampering | hand-edited oracle fixtures or manifest | medium | mitigate | tools/ai-harness/ai-record.test.ts:1151 reruns every committed fixture byte for byte, including the eight `shuttle/*` scenarios (ai-record.ts:1440-1511). ai-reach.test.ts:403 regenerates the manifest byte for byte. Both files are in tests/oolite-src-manifest.json. `npm run test:oolite-src` refuses to run without the Oolite source (exit 78, tools/oolite-src-run.ts) and passed at be4ada68 (8 files, 1,629 tests) | closed |
| T-32-15 | 06 | Denial of service | a shuttle tree fault inside the fixed step | low | mitigate | The AI think runs inside try/catch: a throw sets the AI to null and emits `aiFaulted` (src/sim/world/step.ts:1060-1067). shuttle.replay.test.ts:79, :128 (no destination); shuttle.test.ts:301, :358 run the tree through `stepSim` until it docks and lands | closed |
| T-32-16 | 07 | Tampering | determinism: a draw from a shared stream moves other ships' futures | high | mitigate | Only stateless forks: "abandon" keyed by ship, tick and ordinal (src/sim/world/abandon.ts:155-161), "crew" by ship and tick (crew-character.ts:832), "podfit" by ship (pod-fit.ts:56). Purpose codes pinned (rng.ts:198-202; rng.test.ts:195-216). abandon.property.test.ts:104: with no capsule, `nextId` and the world hash equal the run without the facts. No golden, twin hash or pin moved in 32-07, 32-14 or either fix pass | closed |
| T-32-17 | 07 | Denial of service | abandonments fill the entity store | medium | mitigate | `shouldAbandon` asks `debrisAdmitted` as its last check (abandon.ts:162); `launchCapsule` and `spawnCapsule` ask again (eject.ts:400; capsule.ts:123). A refusal returns before the hand-off (abandon.ts:407). One pod per ship: `escapePodsLaunched` is set at :411 and read at pod-fit.ts:52. Tests: abandon.test.ts:756, abandon.property.test.ts:160 | closed |
| T-32-18 | 07 | Elevation of privilege | a hulk keeps acting through its AI or its group | medium | mitigate | The hand-off sets the AI to null after the inline events, sets IDLE and CLASS_CARGO, leaves the group, clears the owner and the escorts, and releases queued escorts (abandon.ts:409-435). A live leader that is no longer in its group reads as no leader (view-impl.ts:1002-1030) and cannot be recast (control-impl.ts:669-684). Tests: abandon.test.ts:681, :850, :872, :906; view.test.ts:1707; control.test.ts:2702; repop-station.test.ts:536, :560 | closed |
| T-32-19 | 08 | Tampering | a crew record shared between the capsule, the capture and the hold | medium | mitigate | `copyCrew` at every hand-over (src/sim/combat/scoop.ts:436, :460, :468; npc-hold.ts:94; world.ts:1268; snapshot.ts:2673, :2681). Distinct objects asserted: scoop-capsule.test.ts:147-149, npc-salvage-capsule.test.ts:111, :147, crew.test.ts:143 | closed |
| T-32-20 | 08 | Spoofing / XSS | a crew name in the HUD message | medium | mitigate | The line is queued as text (event-router.ts:1168-1172) and drawn with canvas `fillText` (src/render/hud/draw.ts:1527). `src/` contains no `innerHTML`, `outerHTML`, `insertAdjacentHTML` or `document.write` sink (rg at HEAD finds only a comment, src/ui/docked.ts:13). event-router-scoop-crew.test.ts:93 covers an apostrophe | closed |
| T-32-21 | 08 | Denial of service | a capsule stuck in tow forever with no AI | low | mitigate | `releaseTow` gives a capsule a fresh shuttle AI and no owner (scoop.ts:280-286). Every let-go path calls it (step.ts:690, :717, :726, :747, :752, :756). Tests: tow-capsule.test.ts:79 (full hold), :95 (out of range), :104 (hauler gone) | closed |
| T-32-22 | 09 | Tampering | a tampered save gives a non-hulk a `selfDestructTick` | medium | mitigate | The sanitiser unsets a tick on a non-hulk or a value that is not a uint32 (sanitize.ts:946-955); the spawn domain refuses one (world.ts:1088-1091); the pass skips dead and non-ship entities (step.ts:575-590); the timer is set only on a hulk and is capped at `MAX_UINT32` (control-impl.ts:692-700, EX-06). Tests: self-destruct.test.ts:236, :268, :283; control.test.ts:2628 | closed |
| T-32-23 | 09 | Repudiation | a self-destruct pays a bounty or counts a kill | low | mitigate | `killShip(world, entity.id, NO_ENTITY, events, debris)` (step.ts:588). self-destruct.test.ts:80: the killer is `NO_ENTITY`, there is no `killRewarded` event and the tally is unchanged | closed |
| T-32-24 | 09 | Denial of service | many hulks steered each tick | low | accept | AR-32-03 | closed |
| T-32-25 | 10 | Tampering | reward farming: abandoned hulks paid as full kills | low | accept | AR-32-04 | closed |
| T-32-26 | 10 | Repudiation | a hulk shot by the player counted as an offence | low | mitigate | `broadcastOffence` returns early for a scan class outside `BROADCASTING_CLASSES` (src/sim/world/offence.ts:108), and a hulk is CLASS_CARGO (abandon.ts:423). kill-credit-hulk.test.ts:121: a hit on a hulk or a capsule tells the police nothing and the legal status stays 0. Also abandon.test.ts:969 | closed |
| T-32-27 | 11 | Tampering | a tampered save's hold crew relaunched as a ship | low | mitigate | `cleanHoldDeltas` strips an invalid crew and filters with `isHeldPod` (sanitize.ts:975-1000); `sanitizeCombat` does the same for the player's hold (combat/state.ts:512-540). The spawn domain checks the crew again (world.ts:1073-1078) and stores a copy (:1268). Tests: jettison-capsule.test.ts:68, npc-dump-capsule.test.ts | closed |
| T-32-28 | 11 | Denial of service | jettison spam fills the store with capsules | low | mitigate | 0.5 s spacing between jettisons (src/sim/combat/jettison.ts:114); a crewed entry needs the capsule model (:119); a refusal keeps the entry in the hold (:134-137). `ejectPod` and `launchCapsule` ask the gate (eject.ts:252, :400). The release on a salvager's death goes through `spawnCapsule` (eject.ts:444-461; capsule.ts:123). Tests: jettison-capsule.test.ts:165, :169 | closed |
| T-32-29 | 12 | Tampering | a tampered save's crew pays out unbounded credits | high | mitigate | Every crew record is bounded as in T-32-04 (legal status at most 65,535, limits.ts:561). `settleOne` pays only `(5 + gov) x legal` or `10 x insurance` terms (src/sim/law/rescue.ts:130-157). A credit total that is not a safe integer is refused before commit (event-router.ts:578-579). Tests: rescue.property.test.ts:109; crew-character.property.test.ts:85 | closed |
| T-32-30 | 12 | Spoofing / XSS | a crew name or report line injected as HTML | medium | mitigate | Each report line is a paragraph set with `textContent` (src/ui/docked.ts:158), and `src/` has no HTML sink. docked-report.test.ts:125 covers the ’ and ₢ characters; its element double throws on `innerHTML` (:170) | closed |
| T-32-31 | 12 | Tampering | the settlement draw reused from another purpose, moving the player's rescue clock | medium | mitigate | New purpose "settle", code 20 (rng.ts:202). It is the only fork in src/sim/law/rescue.ts (:120); rg at HEAD finds no "rescue" fork there. rng.test.ts:195-216 pins all twenty codes | closed |
| T-32-32 | 12 | Repudiation | a settlement run twice for one docking | low | mitigate | `settleRescuees` returns the hold without the crewed entries (rescue.ts:164-187), and the same arm commits it (event-router.ts:592). Tests: event-router-rescue.test.ts:98; rescue.property.test.ts:54 | closed |
| T-32-33 | 13 | Tampering | a tampered `wegolite.settings` blob with unknown or too many hint ids | low | mitigate | The reader refuses more than `MAX_HINTS_SEEN` (16) ids or any unknown id (src/settings/schema.ts:37, :206-223), and the store then falls back to defaults (src/settings/store.ts:12-13). The 13 ids fit under the cap. Tests: schema.test.ts:181, :238, :252 | closed |
| T-32-34 | 13 | Information disclosure | an entity id leaves the sim through the hint trigger | low | mitigate | `capsuleNearPlayer` returns a boolean (src/sim/world/capsule.ts:159-162), read at render-driver.ts:1053 into `capsuleNearby: boolean` (src/app/hints.ts:143). The entity-id-scope guard passes; capsule-near.test.ts | closed |
| T-32-35 | 14 | Tampering | determinism: the app and the Node twin hand the sim different crew tables | high | mitigate | Both build the tables with `crewContentFrom` from the committed comms and galaxy 0 (src/app/session/crew-content.ts:59; tests/helpers/ai-world.ts:154). ejection-switch.test.ts:84 checks the twin's tables deep-equal the app's `crewContentOf`; the switch-on test steps the options `buildStepOptions` builds (:291) | closed |
| T-32-36 | 14 | Tampering | a red acceptance or companion run answered by loosening a threshold, a detector or a floor | high | mitigate | Over the whole range (`git log -m`), no commit touches tests/acceptance/ or tests/guards/frozen-harness.test.ts, and the guard passes. The companion rules file got one more commit (49f590b2), which changes only `STAGING_COMMIT`; floors, schedule and rotation are unchanged. The staging module changed once after the rules commit (298be87e, the station-centre fix). Both changes were authorised by model vote 20261221-vote-3214 Q1 and recorded in 32-14-SUMMARY.md:274-277. At HEAD the staging, proofs and rules files are byte-identical to their versions at 298be87e, 0a16104a and 49f590b2 | closed |
| T-32-37 | 14 | Denial of service | ejections fill the entity store in busy systems | medium | mitigate | The gate of T-32-17. debris-reserve.test.ts:160: W + 1 still gives a reserve of 104. The companion run counts debris-gate refusals through a recording mock of `shouldAbandon` (ejection-soak.measure.ts:235). Rerun at 08517b37: exit 0, no R1-R8 breach, 0 gate refusals. Peak live entities 154 in Dizaoner, at 49f590b2 (32-14-SUMMARY.md:214) | closed |
| T-32-45 | 02 | Repudiation | provenance of the committed crew fixture (Oolite output from CC BY-NC-SA 3.0 tables) | medium | mitigate | tests/fixtures/oolite-reference/crew-characters.json carries the `source` header (Oolite build, AppImage digest, wrapper commit, date, route, licence note), and the strict schema of crew-character.oolite.test.ts:47 requires it. The probe and the logs are not tracked (`git ls-files`). No provenance guard asks for an ASSETS.md row (Observations 5) | closed |
| T-32-46 | 06 | Elevation of privilege | `createShuttleAi` as a second spawn path past the priority-ai guard | low | mitigate | tests/guards/priority-ai-unspawned.test.ts:87-92 allows priority.ts and three caller files. The calls in `src` are exactly abandon.ts:404, eject.ts:270, :459 and scoop.ts:285. Synthetic cases: :217, :235 | closed |
| T-32-47 | 07 | Tampering | the inline path reorders or loses a victim's queued events | medium | mitigate | The inline path runs only when `shouldAbandon` returned a stream and a capsule model exists (src/sim/combat/step.ts:1210-1219). It first delivers the victim's queued events, in order (`deliverQueuedTo`, :1220). Tests: abandon.test.ts:731 (an earlier hit is heard first; a failing roll then a passing one), :756 and :787 (a refusal leaves exactly the old queue), :946 | closed |
| T-32-SC | 01-14 | Tampering | npm, pip and cargo installs | high | mitigate | `git log -m da82438c..e4260af0` touches no package.json, package-lock.json, Dockerfile, compose file, .npmrc or .github/ file. scripts/vendor-oolite.sh gains three FILES lines only. The reference container image is unchanged: tools/oolite-reference/ gains one README section and one steps file | closed |

## Trust boundaries

- **Upstream Oolite into the repository.** This covers the vendored texture bytes and their provenance, and the converter that turns the vendored plist into shipped JSON (32-01).
- **Loaded records into the sim.** This covers crew records in a world snapshot or a hold, and the compiled text tables the name walker recurses through (32-02, 32-11, 32-12).
- **A kill into the shared entity store,** which is capped (32-03, 32-07, 32-14).
- **The `?test=1` URL flag into the session, and sim events into the render** (32-04, 32-05).
- **Pinned Oolite scripts into committed fixtures, and AI modules into the fixed step** (32-06).
- **The combat ledger into the world, and keyed streams into the hashed state** (32-07).
- **Sim events into the HUD, and the hold into the saved state** (32-08).
- **AI responses into world timers, and a loaded `selfDestructTick` into a kill** (32-09).
- **Kill settlement and dock settlement into the player's credits, and generated text into the DOM** (32-10, 32-12).
- **localStorage settings into the app** (32-13).
- **Loaded comms content into the sim through the step options, and the acceptance harness against the owner's frozen thresholds** (32-14).

## Accepted risks

- **AR-32-01 (T-32-03): compiled comms strings shown in the page.**
  - *What the plan said:* the strings are Oolite's text from the pinned plist, rendered through `textContent` only, and bounded by the schema.
  - *What the audit checked:* the schema allows an empty alternative only inside a list of 1 to 64. A single string stays non-empty. Every text is at most 512 characters, with at most 64 entries (src/content/schemas/comms.ts:85-118). A malformed generated file is refused at load.
  - *Where the strings appear:* only as canvas `fillText` in the HUD (src/render/hud/draw.ts:1527) or as `textContent` on the station page (src/ui/docked.ts:158). `src/` has no HTML sink.
  - *Why the risk stays low and accepted:* the text is static, committed content, and it is never parsed as markup.
- **AR-32-02 (T-32-13): a particle texture that fails to load.** The plan's reason does not match how the code works.
  - *What the plan said:* the layer draws nothing for a slot whose texture is not loaded, and a failed load leaves the mesh hidden.
  - *What is actually true:* the layer never checks whether a texture has loaded. `defaultLoader` calls `TextureLoader.load` with no error callback (src/render/bodies/explosions.ts:420-423). A mesh is shown whenever it has live particles (`cloudFor`, :575-603), whatever happened to its texture.
  - *Why the risk still holds low:* the load is asynchronous and a failure neither throws nor blocks a frame. A texture with no image is never uploaded, so under additive blending the mesh adds no visible colour. It costs at most the one draw call already counted among the five (T-32-12). Nothing tests a failed load.
- **AR-32-03 (T-32-24): many hulks steered each tick.**
  - *Abandonment makes no new ship:* it sets the AI to null and the behaviour to IDLE (src/sim/world/abandon.ts:420-421), so a hulk never thinks.
  - *A hulk's motion is cheap:* it is a drift step at the reduced `hulkThrust`, with no random draws (src/sim/world/drift.ts:249-250, :267).
  - *The count is bounded:* a hulk is the same entity it was, and its capsule passes the debris gate. The reserve holds with the capsule counted (debris-reserve.test.ts:160).
- **AR-32-04 (T-32-25): an abandoned hulk is paid as a full kill.**
  - *This is Oolite's rule:* at 7437f22, PlayerEntity.m:6071 excludes hulks from `killIsCargo`, so a hulk pays its full bounty and counts as a kill. Wegolite follows it in src/sim/law/bounty.ts:48-57; tests: kill-credit-hulk.test.ts:58, :71.
  - *The reward cannot be farmed:* a ship abandons at most once (pod-fit.ts:52; abandon.ts:411), and a hulk dies once, so each bounty is paid once.

## Unregistered flags

None.
- Only the 32-11 SUMMARY has a Threat Flags section, and it says "None". The other thirteen SUMMARYs have no such section.
- The phase's new surface all maps to registered threats:
  - the `spawnTestCapsules` hook to T-32-09;
  - the `escapeCapsule` hint id to T-32-33;
  - `capsuleNearby` to T-32-34;
  - the "Docking Report" card to T-32-30;
  - crew records to T-32-04, -27 and -29;
  - the textures to T-32-01 and -02;
  - the crew fixture to T-32-45.
- The phase changes nothing under `src/persistence/`. The only settings change is the new hint id.

## Effects of the code-review fixes (51e09a3f..be4ada68)

- **T-32-18 (stronger):**
  - EX-01 (7f1f59db): a live leader that is no longer in its group reads as no leader (view-impl.ts:1002-1030).
  - EX-05 (5b444367): `releaseQueuedEscorts` (abandon.ts:349-358) gives queued escorts the nil group. To allow this, the validators of a queued traffic entry's `group` were widened to accept `NO_ENTITY` and no other new value (sanitize.ts; snapshot.ts).
  - be4ada68: `setPrimaryRole` accepts only a leader that is still a member of the group (control-impl.ts:669-684), so a member cannot recast an abandoned hulk.
  - Tests: abandon.test.ts:872, view.test.ts:1707, control.test.ts:2702, repop-station.test.ts:536, :560.
- **T-32-22 (stronger):** EX-06 (9bddf7c7) caps the deadline at `MAX_UINT32` (control-impl.ts:699). Before the fix, a deadline set near the top of the clock wrapped to a tick already past. Test: control.test.ts:2628.
- **T-32-21 and T-32-19 (tow):**
  - EX-10 (91ab8c0f) makes the hauler the owner of a capsule in tow (scoop.ts:219-222). `releaseTow` still clears the owner (:283-286).
  - EX-03 (6bcf0acc) stops the docking lane from taking in a capsule in tow (departure.ts:717); before, a towed capsule and its crew could vanish there.
  - EX-02 (4a05714b) changes only the tractor's velocity term (a fidelity fix).
  - The three let-go cases still pass.
- **T-32-17 and T-32-47:** IN-01 (b86f9e67) corrects the comments. `spawnEntity` can still refuse after the debris gate passed; the ship's events have then already been delivered inline, in order, and the ship is left unchanged (abandon.ts:407). No event is lost.
- **T-32-09:** IN-02 (db9e198e, ca560609) narrows the hook's "all or none" to the debris gate. A capsule refused later keeps the capsules spawned before it, in a session that is already tainted.
- **T-32-36 and T-32-37:** EX-07 was reported, not fixed. The companion soak classifies a once-towed capsule that later disappears for any reason as "scooped" (tests/measure/ejection-soak.measure.ts:742-756). This is an existing weakness, not a loosening. The frozen-harness guard does not pin that file.
- **T-32-27:** EX-04 is recorded as a divergence only (FIDELITY E-456): a relaunched capsule starts at full energy. It has no security effect.
- **T-32-16 and T-32-SC:** neither fix pass re-pinned anything, and neither touched a manifest.

## Observations (none blocking)

1. **The "tampered save" route of T-32-04, -22, -27 and -29 cannot be reached from IndexedDB.**
   - A format-7 save holds a docked state only: no pods, no entity, no crew (src/persistence/save.ts:31-44). `combatFromSave` keeps no hold.
   - The world snapshot codec has no production caller.
   - So the crew and timer checks guard the snapshot codec (used by tests and the twin) and the sanitiser that runs every step (step.ts:389). They are defence in depth, and all of them are present.
2. **T-32-09:**
   - *No unit test for the taint:* probe-publisher.test.ts has no case checking that the capsule hook taints the session. The pods hook has one (:1623). The call itself is present (:406), and the e2e specs drive the hook.
   - *The hook ships in the production bundle:* as AR-31-01 found, `?test=1` is a URL flag that every bundle reads, so the hook exists in a production bundle opened with that flag. It taints the session first, and a tainted profile is never saved.
3. **T-32-20, T-32-30 and T-32-31: the plans' grep gates were checks run once at execution time, not committed tests.**
   - The audit reran them at HEAD, and they pass.
   - The committed HTML-write guard (tests/guards/economy-purity.test.ts:306) covers only station.ts, status-panel.ts and flight-status.ts.
   - The HUD message path draws with canvas `fillText`, not `textContent` as the plan says. That is equally safe, since canvas text is never parsed as HTML.
4. **T-32-36:** the plan's one-commit and never-changes gates were broken twice, with authorisation:
   - the rules file has two commits;
   - the staging module changed after the rules commit (298be87e).
   - Both are recorded in 32-14-SUMMARY.md:274-277. The review-fix pass also edited staging-module comments (0e95c095) and then restored them byte for byte (5b444367).
5. **T-32-45:** none of the seven files in tests/fixtures/oolite-reference/ has an ASSETS.md row.
   - This includes crew-characters.json, which is Oolite output generated from CC BY-NC-SA 3.0 tables. None of these fixtures has ever had a row, and no guard asks for one.
   - The fixture's own `source.note` records the licence. Its `wrapperToolTree` is "dirty"; the steps file was committed in the same commit (4753012a).
   - The owner may want a stated policy for fixtures that contain Oolite output.
6. **T-32-33:** the reader is stricter than the plan says. On an unknown id or more than 16 ids it rejects the whole blob: the store copies it to `wegolite.settings.corrupt` and uses defaults. It does not keep the known ids.
7. **T-32-35:** the twin builds the system mapping itself (tests/helpers/ai-world.ts:151-165) instead of calling `crewContentOf`. ejection-switch.test.ts:84 pins the result equal to the app's.
8. **The EX-10 residual is outside this register.** A cargo pod keeps its owner through a tow and its release (pre-existing since Phase 24). The todo is .planning/todos/pending/2026-12-21-cargo-pod-owner-during-and-after-a-tow.md.
9. **The phase-start command in the audit brief gives the wrong commit.** `git log --oneline --grep='(32' | tail -1` returns 74d86a8f, a phase 22.3 commit whose message body contains "(32". The first phase-32 commit is acf56101.

## What the audit ran

- **Targeted tests in local Docker:** `docker compose run --rm -T test npx vitest run` over 49 files: 3,046 passed and 166 skipped (cases that need `OOLITE_SRC`), in 40.5 s. The files cover every threat above, plus the frozen-harness, entity-id-scope, priority-ai-unspawned, capsule-explosion and economy-purity guards, compliance-assets, the texture converter, and ai-reach and ai-record without the Oolite source.
- **Byte checks:** the SHA-256 of the three textures at Oolite 7437f22, from the local checkout, equals the vendored copy, the public copy and the CHECKSUMS.sha256 line for each.
- **Git checks over da82438c..e4260af0, with merges split (`-m`):**
  - files outside `src/`, `tests/` and `.planning/` (no manifest changed);
  - the history and file contents of the four companion files;
  - the validator changes in the review-fix diff;
  - which files hold the crew fixture's probe (none tracked).
- **Source greps:** HTML sinks, random-stream purposes, `createShuttleAi` callers, `debrisAdmitted` callers.
- **Oolite source:** PlayerEntity.m:6071 at 7437f22, for AR-32-04.
- **Planted faults:** none.
- **Clean-up:** no tracked file changed, no container left behind, no scratch files.

## What the audit did not check

- **The slow suites:** the full suite, `verify`, `verify-full`, the browser specs, the production smoke, the three acceptance runs, the companion run and `npm run test:oolite-src`. The orchestrator ran them, and the auditor did not:
  - full suite, `verify` and acceptance runs on the remote at 3432b228 and 08517b37, and the companion run at 08517b37 (32-REVIEW-FIX.md);
  - `verify`, lint and acceptance runs on the remote at be4ada68;
  - `verify-full` on the remote at be4ada68, and `test:oolite-src` in local Docker at be4ada68: 8 files, 1,629 tests (32-VERIFICATION.md:74).
- **Planted faults:** none were run in this audit. Phase 31's audit ran 12.
- **The codebase-memory tools** were not available to the auditor, who used `rg`, `git` and file reads instead.

## Security Audit 2026-12-21

| Metric | Count |
|---|---|
| Threats found | 41 |
| Closed | 41 |
| Open | 0 |

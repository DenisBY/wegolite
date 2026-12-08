---
phase: "24"
slug: "loot-scooping-and-jettison"
status: verified
# threats_open = count of OPEN threats at or above workflow.security_block_on severity (the blocking gate)
threats_open: 0
asvs_level: 1
created: "2026-12-08"
---

# Phase 24 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.
> Register taken from the `<threat_model>` blocks of plans 24-01 to 24-18 (54 rows, 37 unique IDs; T-24-SC appears in every plan and counts once). The SUMMARY threat flags (24-01 to 24-04) are all "None". Evidence read at 1ac9a122; nothing outside `.planning/` changed after c99aa6b7, where `verify-full` was green. Browser specs were read, not run, for this audit.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| IndexedDB save blob -> `parseSave` | the phase's only untrusted file input (plans 01, 04, 05, 18) | legal status, kills, held pods, in-flight manifest, equipment lists; size cap, strict schema, then semantic checks |
| world snapshot -> entity store | in-process only, no production caller restores one (plans 06, 12) | `holdScooped`, `holdDumped`, `dumpDue`, `lastDumpTick` |
| keyboard -> input frame and commands -> sim | the app guard filters the jettison press; the sim checks every precondition itself (plans 08, 10, 11) | the `jettison` boolean, the `rotateCargo` command |
| keyboard and page buttons -> flight-status overlay | read-only overlay (plan 09) | page, close, chart and view actions |
| page script (`?test=1` hook) -> live world | taints the session before it spawns (plans 17, 18) | `spawnTestPods(count)`, an untrusted value limited to an integer from 1 to 10 |
| sim state -> page-visible probe | copies, never an alias (plan 04) | the hold and the merged manifest |

---

## Threat Register

"save-v6" is `tests/persistence/save-v6.test.ts`; "codec" is `tests/sim/world/snapshot-codec.test.ts`. "Scratch run" is a Vitest file outside the repository that sent hostile blobs through the real `parseSave` and `isEncodedSaveValid` in Docker (12 of 12 passed; deleted afterwards).

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|-----------|----------|-----------|----------|-------------|------------|--------|
| T-24-01 | Tampering | `parseSave` pods field | high | mitigate | `src/persistence/save.ts:232-239` strict pod object with key regex and amount bound; `:374` at most 35 pods; `:649-653` and `:747-751` per-unit amount and allow-list. `COMMODITY_KEY_PATTERN` at `src/sim/world/limits.ts:238` refuses `__proto__`. Both load paths use it: `src/main.ts:216`, `src/app/session/save-controller.ts:440`; the writer gate is `src/persistence/autosave.ts:219`. **After F1** the allow-list is every catalogue good (`save.ts:511-518`, `main.ts:212`), Alien Items included. It is still a closed `Map`, so unknown keys stay corrupt. Tests: save-v6:276-399, `tests/app/session/hold-pods.test.ts:425` (all 17 goods). Scratch run: 36 pods, a `__proto__` key (even when allow-listed), an extra pod key, missing pods, fractional and negative amounts and a 65-character key are all `corrupt` in reader and writer | closed |
| T-24-02 | Denial of service | oversized blob | medium | mitigate | `save.ts:125` `MAX_SAVE_CHARS` 73,728, checked at `:573` before `JSON.parse` at `:583`; writer `:842`. Tests: save-v6:917 (v6 maxima and headroom), :1322 (exact limit and one over) | closed |
| T-24-03 | Elevation of privilege | in-flight hold over capacity | medium | mitigate | `save.ts:746` docked save holds no pods; `:753-755` manifest pods plus held pods at most `capacityPodsFor`. Tests: save-v6:329, :335 (20 read, 21 corrupt), :369 | closed |
| T-24-04 | Tampering | `sanitizeCombat` on a restored hold | low | mitigate | `src/sim/combat/state.ts:390-427` `isHeldPod`, `repairHold`; called at `src/sim/combat/step.ts:244` and `src/sim/world/serialize.ts:451`. One `MAX_POD_AMOUNT` (`limits.ts:250`) serves both sanitizers. Test: `tests/sim/combat/state.test.ts:624` | closed |
| T-24-05 | Tampering | `status-panel.ts` render | low | mitigate | `src/ui/status-panel.ts:55-57,137,155-175` write only `textContent`. The one `innerHTML` match in `src/` is a comment. `tests/guards/status-panel-single-source.test.ts` pins one renderer and two mounts. No test bans markup writes in this file (observation 1) | closed |
| T-24-06 | Denial of service | ship field over up to 256 entities | low | accept | AR-24-01 below; `src/sim/world/ship-field.ts:147-215`, `src/sim/world/store.ts:100` | closed |
| T-24-07 | Tampering | in-flight manifest in a save | medium | mitigate | `save.ts:661-665` and `:734-741`: the manifest holds only the safe (0 t, 499 kg, 499,999 g). Test: save-v6:341 | closed |
| T-24-08 | Elevation of privilege | docking merge | low | mitigate | `src/sim/economy/cargo.ts:209`, used at `src/app/session/event-router.ts:276`, which also empties the hold. Tests: `tests/sim/economy/cargo-pods.test.ts:154-186` (capacity property), `:187` (round trip) | closed |
| T-24-09 | Tampering | a save listing `EQ_FUEL_SCOOPS` twice | low | mitigate | Covered differently from the plan text: `save.ts:689` refuses any duplicate equipment key and `:704` a key both fitted and damaged. The save does not read `SINGLE_INSTANCE_KEYS` (`src/sim/player/outfitting.ts:104-106`), which limits the purchase. Test: `tests/persistence/save.test.ts:179` (with `EQ_DOCK_COMP`). Scratch run: two scoops, and fitted plus damaged scoops, are corrupt; one is read | closed |
| T-24-10 | Tampering | snapshot `holdScooped` | low | mitigate | `src/sim/world/sanitize.ts:865-890`; parser `src/sim/world/snapshot.ts:1719-1742,1922-1930`. The cap is `MAX_ENTITY_CARGO` (200) held in all, not the hull capacity the plan names. The threat is still covered: the list is bounded, keys and amounts are checked, and the hull limit applies at each scoop (`src/sim/combat/scoop.ts:145`). Tests: codec:750-794, :1654, :1679 | closed |
| T-24-11 | Denial of service | oversized delta in a snapshot | low | mitigate | Same cap. `restoreWorld` and `parseWorldSnapshot` have no caller in `src/` or `tools/` outside `snapshot.ts`, so no user file reaches them. Test: codec:752 | closed |
| T-24-12 | Tampering | hold overfill by a scoop | medium | mitigate | `scoop.ts:145` at contact; `src/sim/world/step.ts:463` at capture, counting this tick's captures; capacity from `src/app/session/step-options.ts:184`. Tests: `tests/sim/combat/scoop.test.ts:50`, `tests/sim/combat/tractor.test.ts:171,183,246`, `tests/sim/combat/collide.test.ts:384` | closed |
| T-24-13 | Denial of service | tractor math with d = 0 | low | mitigate | `scoop.ts:267` skips the inverse-square term at d² = 0. Tests: `tractor.test.ts:67,131` | closed |
| T-24-14 | Denial of service | entity store flood by repeated dumps | medium | mitigate | Spacing `src/sim/combat/jettison.ts:109`; refusal `src/sim/world/eject.ts:205` through `debrisAdmitted` (`src/sim/world/debris.ts:469`, limit `:282`). Tests: `tests/sim/combat/jettison.test.ts:191` (243 dumps), `:201` (244 refused), `:309` | closed |
| T-24-15 | Tampering | determinism of the eject jitter | medium | mitigate | `eject.ts:208-210` stateless "eject" fork per dumper and tick. Tests: `jettison.test.ts:345-355` (three dumps; 30 and 144 Hz equal 60 Hz), `:373-396` | closed |
| T-24-16 | Tampering | overlay actions changing state | low | mitigate | `src/app/session/flight-status-controller.ts:161-183`: page, close, chart or view only. Test: `tests/app/session/flight-status-controller.test.ts:367` | closed |
| T-24-17 | Tampering | determinism through the guard | medium | mitigate | `src/app/session/sim-driver.ts:399-427`, called once per drain at `:478`; it changes only the `jettison` boolean and counts sim ticks. The sim's own spacing is T-24-14. Tests: `tests/app/jettison-guard.test.ts`, `jettison.test.ts:353` | closed |
| T-24-18 | Repudiation | accidental cargo loss | low | mitigate | `src/app/jettison-guard.ts:95-130`. **After F3** the second press confirms only the commodity the prompt named (`:114-117`). `currentInput.frame()` has one caller and it goes through the guard. Tests: `jettison-guard.test.ts:23,64,168`, `tests/app/session/jettison-flow.test.ts:43,73,88,137` | closed |
| T-24-19 | Denial of service | runaway dump schedule | low | mitigate | `src/sim/world/npc-dump.ts:106` (count 1 to 64), `:113-115` (queue 256), `:137-143` (each call used once), `:64` (0.5 s spacing); `sanitize.ts:893-914`; `snapshot.ts:1745`. Tests: `tests/sim/world/npc-dump.test.ts:273,295,307,317`, codec:798,1782 | closed |
| T-24-20 | Denial of service | simultaneous pay-offs filling the store | low | mitigate | `src/sim/ai/priority/behaviours.ts:718` -> `src/sim/world/control-impl.ts:567` -> `ejectPod` (`eject.ts:205`); the pod is committed only after a spawn (`npc-dump.ts:88-89`). Tests: `tests/sim/ai/priority/pay-off.test.ts:98` (243/244), `npc-dump.test.ts:145`. Plan 24-13 re-pinned nothing, so it ran no soak; 24-16 and 24-18 did | closed |
| T-24-21 | Denial of service | ships chasing a pod another ship took | low | mitigate | `scoop.ts:163-186` (tow, the pod's scan) and `:198-214` (capture, the scooper's scan) through `src/sim/world/lost-target.ts`; exits in T-24-27. Test: `tests/sim/npc/dibs.test.ts:54-165` | closed |
| T-24-22 | Tampering | determinism of the `has_scoop` roll | low | mitigate | `src/sim/npc/stats.ts:160-168` stateless "scoop" fork per entity id. Tests: `tests/sim/npc/has-scoop.test.ts:63`, `tests/sim/npc/collect-cadence.test.ts:66,73` | closed |
| T-24-23 | Denial of service | frame time with many pods | medium | mitigate | `tests/e2e/anarchy.spec.ts:377-470` asserts the ten-pod scene within 80 calls and 250,000 triangles. Recorded reading: 42 calls, 94,735 triangles (`docs/PERFORMANCE.md:62`). Pods are instanced and the entity cap bounds their number | closed |
| T-24-24 | Denial of service | pods that never expire | medium | mitigate | Hard bound: `debris.ts:469`, `store.ts:100`. Soak at 9ab468b3: peak 167 of 200, p99 2.169 and 2.182 ms of 8.3; the rule did not fire (`24-18-SUMMARY.md:113`, `.planning/PROJECT.md:427`). `tests/measure/soak.measure.ts` is unchanged since 2ee25430. See observation 4 | closed |
| T-24-25 | Tampering | in-flight save round trip | low | mitigate | `tests/e2e/loot-loop.spec.ts:357`: no test hook, a real arrival save, reload, pods in rotated order. Also save-v6:401 (0 to 35 pods) | closed |
| T-24-26 | Denial of service | broadcast cost per dump | low | mitigate | `eject.ts:175-187` walks only the dumper's scan, capped at 32 (`src/sim/world/view-impl.ts:145,883`); a refusal returns before it (`:205,235`). Tests: `tests/sim/combat/jettison-broadcast.test.ts:83,128` | closed |
| T-24-27 | Denial of service | steering toward a gone or uncatchable pod | low | mitigate | `src/sim/npc/behaviours/collect.ts:46-49` (lost, not cargo or empty), `:72-75` (too fast), `:87-98` (frustration). Tests: `tests/sim/npc/collect.test.ts:172,184,197,212,271` | closed |
| T-24-28 | Elevation of privilege | pod placement reaching ordinary play | medium | mitigate | Hook only for exactly `test=1` (`src/app/session/test-flags.ts:55`, `start-session.ts:943`). Taint precedes the spawn (`src/app/session/probe-publisher.ts:373-375`), and nothing in `src/` clears it. Autosave and manual save refuse a tainted session (`save-controller.ts:282,325`). Count bounded at `src/sim/ai/test-spawn.ts:517-520`. Tests: `tests/app/session/probe-publisher.test.ts:1451`, `tests/guards/test-spawn-import.test.ts` | closed |
| T-24-29 | Tampering | `economy.pods` and `economy.cargo` on the probe | low | mitigate | `probe-publisher.ts:161` fresh merged object, `:181-184` pod-by-pod copy. Test: `probe-publisher.test.ts:615-635` mutates the published pods and checks the hold | closed |
| T-24-30 | Tampering | `cargoDumpedSinceShot` | low | mitigate | `state.ts:373-376` forces a non-boolean to false; `:508` prints `dsl:` only when true. Tests: `state.test.ts:410,760` | closed |
| T-24-31 | Tampering | determinism of salvage choice and collect path | low | mitigate | `src/sim/ai/priority/conditions-pirate.ts:72,534,552` through `helpers.ts:215-240`: one offset draw, none when the current target already matches. `collect.ts` has no draw. Tests: `tests/sim/ai/priority/conditions-pirate.replay.test.ts:370,494-495` (draws compared with Oolite traces), `collect-cadence.test.ts:66` | closed |
| T-24-32 | Tampering | `AiEvent.commodity` | low | mitigate | `src/sim/world/world.ts:1073-1078` check, `:1125` copy; `snapshot.ts:764` refuses a snapshot with a non-empty queue. Test: `tests/sim/npc/npc-scoop.test.ts:318-331` (`__proto__` included) | closed |
| T-24-33 | Elevation of privilege | in-flight key reaching the docked sink | low | mitigate | `src/input/keyboard.ts:278-284` queues before the sink branch at `:285`; live mode rechecked at `flight-status-controller.ts:95-101,109,144`. Spy-sink tests: `tests/input/station-actions.test.ts:315,611` | closed |
| T-24-34 | Denial of service | `World.playerDibs` queue | low | mitigate | Pushes only at `scoop.ts:180,212`; emptied at `src/sim/combat/step.ts:1218` on every stepped tick; restored empty (`snapshot.ts:2168`). Tests: `tests/sim/combat/ident.test.ts:523`, `tests/sim/world/snapshot.test.ts:231` | closed |
| T-24-35 | Elevation of privilege | `navigateByKey` in-flight branch | low | mitigate | `src/app/session/station-controller.ts:1000-1018`: after the paused, game-over and confirm refusals, only `stationStatus` with the chart open in flight. Tests: `tests/app/session/station-controller.test.ts:461,477,495` | closed |
| T-24-36 | Denial of service | `#flight-status` listeners outliving the session | low | mitigate | `src/ui/flight-status.ts:62-78` both listeners take the signal; `src/app/session/start-session.ts:765-770` passes it; dispose aborts at `:1134`, before the mount's dispose. Spec: `tests/e2e/flight-status.spec.ts:320` (1 and 1 before `pagehide`, 0 and 0 after, read through CDP) | closed |
| T-24-SC | Tampering | npm/pip/cargo installs (all 18 plans) | high | accept | AR-24-02 below; both package files are byte-identical over the phase | closed |

*Status: open · closed · open — below high threshold (non-blocking)*
*Severity: critical > high > medium > low — only open threats at or above workflow.security_block_on count toward threats_open*
*Disposition: mitigate (implementation required) · accept (documented risk) · transfer (third-party)*

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| AR-24-01 | T-24-06 | each ship-field query is one linear walk over the live entities, and the store refuses a 257th; `debrisMassOf` (`src/sim/world/debris.ts:932`) builds a small candidate list per debris entity, but the jump queries run only when a hyperspace countdown completes | plan 24-03 threat model | 2026-12-08 |
| AR-24-02 | T-24-SC | no package added, removed or changed: `package.json` and `package-lock.json` are identical at a7808c15 and 1ac9a122; Dockerfiles, `compose.yaml` and `.github` are unchanged too | plans 24-01 to 24-18 | 2026-12-08 |

*Accepted risks do not resurface in future audit runs.*

**Notes (not gaps):**

- The guard test that bans HTML writes reads only `src/ui/station.ts`, while plan 24-02 moved the F5 renderer to `src/ui/status-panel.ts`. The code writes only `textContent`. Some save refusals (a `__proto__` pod key, an extra pod key, 36 pods, duplicate Fuel Scoops) are confirmed by the scratch run but have no committed test. Both are in the todo `2026-12-08-security-audit-test-gaps.md`.
- Older than the phase and only under `?test=1`: `writeManualSave` does not recheck the test taint after the overwrite question. Found by reading, not reproduced. Same todo. It does not reopen T-24-28: `spawnTestPods` works only in flight, the question belongs to the docked screen.
- T-24-24: the soak ran at 9ab468b3, before the review fixes F1 to F7, and was not repeated. The entity cap that bounds the threat does not depend on it.

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-12-08 | 37 | 37 | 0 | gsd-security-auditor (opus, read evidence for every threat; ASVS 1, block_on high) |

---

## Sign-Off

- [x] All threats have a disposition (mitigate / accept / transfer)
- [x] Accepted risks documented in Accepted Risks Log
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-12-08

## Method

Read the primary slice at review commit f0cfb197 using `git show` for all changed files in `src/sim/combat/`, `src/sim/world/eject.ts`, `src/sim/economy/`, `src/sim/player/`, `src/sim/sim.ts`, `src/input/`, `src/app/`, `src/ui/`, `src/render/`, `src/main.ts`. Cross-referenced Oolite 1.93.1-255 (pin 7437f22) at `/home/opencode/git/oolite` for `ShipEntity.m`, `OOJSShip.m`, `Universe.m`, `DockEntity.m`. Verified FIDELITY.md entries E-136, E-218, E-221, E-354, E-356 against both codebases. Checked save schema v6 bounds in `src/persistence/save.ts` and `tests/persistence/save-v6.test.ts` (WORST_CASE_ENCODED = 50,274 chars).

## Findings

### HIGH — NPC dump timing uses game clock, not real time; recorded as E-356 but the FIDELITY row claims the divergence is "clearly better" for determinism without acknowledging a player-visible difference

**Evidence:**  
- Wegolite: `src/sim/world/npc-dump.ts:97` — `scheduleNpcDump` stores `tick + NPC_DUMP_INTERVAL_TICKS * (i + 1)` (90 ticks = 0.75 s at 120 Hz). `stepNpcDumps` fires when `due <= tick`.  
- Oolite: `src/Core/Scripting/OOJSShip.m:2187` — `[thisEnt performSelector:@selector(dumpCargo) withObject:nil afterDelay:0.75 * i]`, which uses real-time `NSTimer`, so pausing the game, changing time scale, or save/load changes the interval.

**Failure scenario:**  
Player watches an NPC pirate dump 3 canisters to pay off a demand. In Oolite, the dumps are 0.75 s apart in real time regardless of game speed; at 4× time acceleration they still take 2.25 s of wall time. In Wegolite they are 90 ticks apart; at 4× time acceleration (dt = 4/120) they complete in 0.56 s of wall time. A player timing the dumps sees a clear difference.

**Fix:**  
The FIDELITY row must be corrected: the divergence is NOT "clearly better" for the player; it is a trade-off (determinism vs. fidelity). Either accept the player-visible difference and document it honestly, or implement a real-time timer for NPC dumps that still survives snapshots (e.g., store `nextDumpWallTime` and advance it only when the game is not paused).

---

### HIGH — MAX_SAVE_CHARS = 73,728: a legal game state CAN produce a save exceeding this limit; the schema-maxima calculation in the comment is wrong because it assumes worst-case JSON escaping on fields that the semantic validator restricts to safe alphabets

**Evidence:**  
- `src/persistence/save.ts:54-70` comment claims v6 schema maxima = 50,274 chars with "worst-case JSON escaping" (control characters → `\u00XX` = 6 chars).  
- `tests/persistence/save-v6.test.ts:862-920` `WORST_CASE_INPUTS` uses `worstKey(index, 64)` which generates keys like `"\u0000\u0001..."` — but the semantic validator `validateSaveSemantics` (save.ts:435) checks `allow.equipment.has(key)` and `allow.commodities.has(key)`, which only contain printable ASCII keys from the catalogue. The commodity pattern `COMMODITY_KEY_PATTERN` (limits.ts) is `[a-z0-9_]+` — no escaping needed. Equipment keys are catalogue IDs like `EQ_CARGO_BAY` — no escaping.  
- The real worst case for a **valid** save uses printable keys: 64 equipment × 24 chars + 16 damaged × 24 chars + 16 cargo × (24+10) + 17 market × (24+20) + 35 pods × (24+10) ≈ **18,000 chars**, far below 73,728.

**However**, the limit is checked BEFORE `JSON.parse` (save.ts:278). If a corrupted or manually edited blob exceeds 73,728 chars but is otherwise valid JSON with version ≤ 6, it is classified as `unreadable` (save.ts:285) and **never backed up or cleared**. The player sees "Save file unreadable" and cannot start a new game until they manually delete the IndexedDB entry — a save lockout.

**Fix:**  
Either (a) raise the limit to a clearly safe ceiling (e.g., 200 KiB) since the pre-parse check is only a DoS guard, or (b) make the oversize path back up and clear the blob like `corrupt` does, so the player can always start a new game. The current "unreadable = inert forever" is a UX trap.

---

### MEDIUM — NPC with full hold releases a pod it is towing; Oolite keeps it in tow and scoops it once room frees (FIDELITY E-136 records this correctly as a divergence, but the code has a secondary bug: the hold-full check runs only at capture, not during the tow)

**Evidence:**  
- Wegolite `src/sim/world/step.ts:488-504` `towPodToNpc`: `facts.held >= facts.capacityPods` is checked only when `tractorStep` returns `"inReach"`. During the tow (when `tractorStep` returns `"pulled"`), no hold check occurs.  
- Oolite `src/Core/Entities/ShipEntity.m:3768-3778` `behaviour_tractored`: for the **player** it checks `SCOOP_STATUS_FULL_HOLD` every tick and releases the pod; for **NPCs** it does NOT check the hold during towing — it only checks in `scoopUpProcess` at capture time (line 11258). So for NPCs the Wegolite behavior matches Oolite at capture, but diverges if the NPC's hold fills **during** the tow (e.g., it scoops another pod first).

**Failure scenario:**  
NPC Anaconda (capacity 200 in Wegolite, 250 in Oolite) tows pod A. Before pod A reaches capture range, the NPC scoops pod B (filling its hold to capacity). In Wegolite, pod A continues to be towed and is captured (exceeding capacity by 1). In Oolite, the NPC would not start towing pod A if its hold were already full at the start (`canScoop:` returns NO), but if the hold fills during the tow, Oolite NPCs don't release it either — they capture it and exceed capacity. The difference is marginal, but the Wegolite code lacks the player's per-tick hold-full release for NPCs.

**Fix:**  
Either add the per-tick hold-full check for NPCs (matching the player's behavior in Oolite) or confirm the current behavior is intentional and update FIDELITY E-136 to note that NPCs also don't check during tow in Oolite.

---

### MEDIUM — Pod jettisoned just outside station port disappears from scanner: it enters the docking corridor and is docked via `dockDebrisPiece`; the cube corridor box (E-221) causes earlier capture than Oolite's model box

**Evidence:**  
- `src/sim/combat/collide.ts:785-789` calls `dockDebrisPiece` for any `kind === "cargo"` entity in the corridor lane/band with `capture: true`.  
- `src/sim/dock/corridor.ts:304-308` `captureWeight` = `0.9 * max.z + 0.1 * min.z`; capture when `< 0`.  
- `src/sim/world/debris.ts:955-965` `debrisCorridorBoxOf` returns a cube `{min: -r, max: r}` with `r = pod.radius` (5.8 m).  
- Oolite `DockEntity.m:628` uses `[ship boundingBox]` (the model's actual box, longer along z for a barrel).  
- FIDELITY E-221: "a piece on the axis reaches the 90 % plane a little earlier" in Wegolite.

**Failure scenario:**  
Player launches from Coriolis, faces away from station (aft toward station), presses Shift+D to jettison a pod. Pod travels at 100 m/s toward station, enters corridor lane at z ≈ -260 m (port at -250 m), reaches 90% capture plane at pod center z = -255.2 m (Wegolite cube) vs. z = -259 m (Oolite model box). Pod is docked (removed) in ~0.05 s in Wegolite vs. ~0.09 s in Oolite. Player sees pod vanish from scanner almost instantly.

**Fix:**  
This is a known fidelity divergence (E-221). If the earlier capture is undesirable, replace the cube box with the model's compiled bounding box when the content pipeline provides it (the TODO in E-221). Otherwise, document that jettisoned pods near the station are docked faster than in Oolite.

---

### MEDIUM — `MAX_ENTITY_CARGO = 200` caps Anaconda at 200 pods; Oolite allows 250 (FIDELITY E-136 records this correctly)

**Evidence:**  
- Wegolite `src/sim/world/limits.ts:142` `MAX_ENTITY_CARGO = 200`; `src/sim/combat/scoop.ts:83` `capacityPods: Math.min(kind.maxCargo, MAX_ENTITY_CARGO)`.  
- Oolite `Resources/Config/shipdata.plist:137` `max_cargo = 250` for `oolite_template_anaconda`.  
- Compiled `src/content/generated/ships-npc.json:163` `"maxCargo": 250` for anaconda.

**Failure scenario:**  
Anaconda scoops 200 pods in Wegolite (full). In Oolite it would scoop 50 more. Any additional pod the Anaconda touches is refused and rammed (E-136: "A pod `canScoop` refuses is rammed"). Player sees Anaconda stop scooping earlier.

**Fix:**  
Recorded divergence. Raise `MAX_ENTITY_CARGO` to 256 (the entity cap) if the 200 limit was arbitrary, or keep it and accept the Anaconda difference.

---

### LOW — `debrisAdmitted` gate at 243 live entities (0.95 × 256) can refuse a player jettison, leaving the pod in the hold with no feedback except `jettisonRefused: "cap"`; Oolite removes the pod from the hold first, then refuses the spawn (pod vanishes, pirates still count it)

**Evidence:**  
- Wegolite `src/sim/world/eject.ts:205` `if (!debrisAdmitted(world)) return undefined;` — hold unchanged, no broadcast, no dump time.  
- Oolite `src/Core/Universe.m:5004-5011` `addEntity:` refuses at `UNIVERSE_MAX_ENTITIES - 1`, but `dumpItem:` already removed the pod from `cargo` and set `cargo_dump_time` (line 10987).  
- FIDELITY E-354 records this correctly.

**Failure scenario:**  
World has 243 live entities. Player jettisons a pod. In Wegolite: pod stays in hold, `jettisonRefused` event, no pirate payment credit. In Oolite: pod vanishes from hold, pirate counts it as dumped.

**Fix:**  
Recorded divergence. The Wegolite behavior (pod never vanishes from hold) is arguably better for the player. No code change needed.

---

### LOW — NPC dump queue unbounded in Oolite (64 max per call, no total cap); Wegolite caps at `MAX_NPC_DUMP_QUEUE = 256` (`src/sim/world/limits.ts`). FIDELITY E-356 notes "Oolite has no bound".

**Evidence:**  
- Wegolite `src/sim/world/npc-dump.ts:124` `.slice(0, MAX_NPC_DUMP_QUEUE)`.  
- Oolite `OOJSShip.m:2178-2182` caps a single `dumpCargo(n)` at 64, but multiple calls can queue indefinitely.

**Failure scenario:**  
Script calls `dumpCargo(64)` repeatedly on many NPCs. In Wegolite, queues truncate at 256 total pending dumps per ship; in Oolite they accumulate. Unlikely to be hit in normal play.

**Fix:**  
Recorded divergence. The bound is a safety net; no action needed.

---

## Points

**P1. E-356: NPC dump timing by game clock vs. real time**  
- **Verdict:** The FIDELITY record is **accurate on the code difference** but **incorrect in claiming the divergence is "clearly better"**. The player sees a visible timing difference (dumps complete faster at high time acceleration). This is a fidelity trade-off, not an improvement.  
- **Evidence:** Wegolite `npc-dump.ts:97` uses ticks; Oolite `OOJSShip.m:2187` uses `performSelector:afterDelay:`.

**P2. E-136: NPC full hold behavior and 200-pod cap**  
- **Verdict:** The record **matches both code and Oolite**. Two divergences correctly documented: (1) pod reaching full hold is released in Wegolite, kept in tow in Oolite; (2) Anaconda capped at 200 vs. 250.  
- **Evidence:** Wegolite `scoop.ts:83` caps at `MAX_ENTITY_CARGO`; Oolite `shipdata.plist:137` gives Anaconda 250. `step.ts:492` checks hold only at capture.

**P3. MAX_SAVE_CHARS = 73,728**  
- **Verdict:** A **legal game state cannot exceed this limit** (real max ~18 KiB), but a **corrupted/manual blob can**, and it becomes permanently `unreadable` with no recovery — a save lockout bug. The schema-maxima comment overstates the worst case by assuming escaping on printable keys.  
- **Evidence:** `save.ts:54-70` comment vs. `validateSaveSemantics` allow-lists; `save.ts:285` returns `unreadable` without backup.

**P4. Pod jettisoned near station port disappears (E-218, E-221)**  
- **Verdict:** The pod enters the docking corridor and is **docked via `dockDebrisPiece`**. The cube corridor box (E-221) causes capture ~0.04 s earlier than Oolite's model box. The station collision (E-218) could also destroy it if it hits the hull. This is a known fidelity divergence, not a code bug.  
- **Evidence:** `collide.ts:787` docks cargo in corridor; `debris.ts:955` cube box; FIDELITY E-221 "reaches 90% plane earlier".

---

## Questions

1. **NPC tow hold check:** Should NPCs release a towed pod when their hold fills during the tow (matching the player's per-tick check in Oolite), or is the current capture-time-only check intentional?

2. **Save oversize recovery:** Should an oversized but otherwise valid blob be backed up and cleared like `corrupt`, so the player can always start a new game, or is the "inert forever" behavior intentional for security?

3. **Anaconda cargo cap:** Is the 200-pod cap (`MAX_ENTITY_CARGO`) a deliberate design choice (e.g., to limit memory/processing) or an arbitrary value that should be raised to 256?

---

## Verdict

**BLOCKING — 2 HIGH, 2 MEDIUM, 2 LOW**

- HIGH: E-356 mischaracterization (player-visible fidelity loss), MAX_SAVE_CHARS save lockout
- MEDIUM: NPC tow hold check gap, station corridor early capture
- LOW: E-354 full-world jettison refusal, NPC dump queue bound

FINDINGS: 6
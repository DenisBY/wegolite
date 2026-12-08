Now I have a thorough understanding of all the changes. Let me write the review report.
## Method

Reviewed the fix commits `d816cb4d..88ddd41c` via `git diff` and `git log`, the triage at `.planning/phases/24-loot-scooping-and-jettison/.review-diagnostics/20261208-code-review/triage.md` (`git show d816cb4d:<path>`), the fixer's report `24-REVIEW-FIX.md` (`git show f4db5f16:<path>`), and the Oolite reference at `/home/opencode/git/oolite` (commit `7437f22`). Checked every changed source file at `88ddd41c` and the new tests against the stated fixes and Oolite behaviour.

## Findings

### MEDIUM — F1/Home screen: Alien Items highlighted as "HIGH DEMAND" with 0 t stock
**File:** `src/ui/station-model.ts:1507-1546` (function `buildHomeModel`, `scoredHighlights` loop)  
**Oolite reference:** No equivalent screen; Oolite's F8 market never highlights a good with 0 stock (`PlayerEntity.m:9654-9698` shows all goods but the player must select one to see demand).

The home screen's "market highlights" picks up to four goods by price ratio. For `ratio >= 0.08` it emits a "HIGH DEMAND" badge **without checking `quote.stock > 0`** (the stock check exists only for the "EXPORT SURPLUS" branch). Alien Items has `quantityAverage = quantityEconomic = quantityRandom = 0`, so no market ever generates stock, but its `priceAverage` is 522 decicredits. On first-generation markets this yields `ratio >= 0.08` in ~80 of 256 galaxy-0 systems, so the docked home screen shows "Alien Items — HIGH DEMAND — 0 t". The player cannot buy it (no stock) and learns of the "demand" only by holding some — a misleading hint. F8 correctly makes the row selectable only when held (`isMarketRowSelectable` at `station-model.ts:334`). The highlight should apply the same rule: `quote.stock > 0 || held > 0`.

**Fix:** Gate the "HIGH DEMAND" branch with `quote.stock > 0 || profile.cargo[commodity.key] > 0` (or reuse `isMarketRowSelectable`).

---

### MEDIUM — F5/E-356: Record omits destruction-near-entity-limit case where Oolite still dumps queued pods
**File:** `FIDELITY.md` (E-356 entry), `.planning/PROJECT.md` (Key Decisions row), `tests/sim/world/npc-dump.test.ts:378-390`  
**Oolite reference:** `ShipEntity.m:7939-7989`, `8322`, `OOJSShip.m:2186-2188`

In Oolite, a ship's break-up has two paths:
- **Normal (`add_debris` true):** `releaseCargoPodsDebris` empties the hold and spawns pods; later `dumpCargo` calls find empty cargo.
- **Entity limit (`add_debris` false):** the main break-up **skips** `releaseCargoPodsDebris` (line 7989 is inside `if (add_debris)`). The hold stays full. The delayed `performSelector:afterDelay:` calls retain the ship entity, so when they fire they still see the cargo and dump pods at the ship's last position (`dumpItem:` at `ShipEntity.m:10890`).

Wegolite's `stepNpcDumps` walks live ships only. The fix's test (`npc-dump.test.ts`) retires the ship as `docked|jumped|landed` and asserts no further dumps — correct for those reasons. But it **does not test** destruction with a full hold when the entity limit would have suppressed debris in Oolite. The E-356 text and PROJECT.md row say "the calls still queued when a ship docks, lands or jumps out are dropped with it" and omit destruction. This is an **incomplete record**: a destroyed ship near the entity limit would in Oolite still emit its queued pods, but Wegolite drops them silently. The triage (F5) explicitly flagged this case; the fix narrowed it without recording the divergence.

**Fix:** Either (a) update E-356 and PROJECT.md to name the destruction-near-limit case as a recorded divergence, or (b) make `stepNpcDumps` process the dump queue of a destroyed ship that had `add_debris == false` (i.e. whose hold was not emptied). Option (a) follows the project's "record divergences" rule; option (b) follows Oolite fidelity. The triage asked the reviewer to decide (J2).

---

### LOW — F2: `canCollide` not applied to NPC scoop competition (`canScoop` in `scoop.ts`)
**File:** `src/sim/combat/scoop.ts:158-172` (`canScoop`)  
**Oolite reference:** `ShipEntity.m:11183-11209` (`canScoop:`) does not call `canCollide`; it checks `STATUS_BEING_SCOOPED` implicitly via `canScoop:`'s own logic (the hauler must not be cargo, the pod must be cargo with contents, and geometric tests). However, the triage accepted F2 on the basis that **every Wegolite counterpart of Oolite's `canCollide` uses** must ask the predicate. Oolite's `canCollide` is asked by the laser (`Universe.m:5578`), new ident locks (`:5691`), and the collision-chain prefilter (`:6729`). Wegolite now asks it in all three. The NPC scoop competition (`canScoop`) is **not** a counterpart of those three; it is a separate scoop-eligibility test that Oolite implements without `canCollide`. The fix is correct to **not** add `canCollide` here.

**No defect.** The fix correctly scopes `canCollide` to the three Oolite call sites that have Wegolite counterparts.

---

### LOW — F3: Jettison guard's 10 s confirmed window still throws out whatever is next
**File:** `src/app/jettison-guard.ts:95-97`  
**Oolite reference:** `PlayerEntityControls.m:1466-1468` — Oolite dumps on **every** Shift+D press once cargo exists; no confirmation at all. Wegolite's design (FIDELITY E-355) adds a confirmation only for the first press, then a 10 s window where further presses need no confirmation. The fix correctly stores the commodity with the arming press and re-prompts if it changes (scooped pod or Shift+R). Once confirmed, the 10 s window behaves as Oolite: every press dumps the current next pod. This is the recorded design, not a bug.

**No defect.** The behaviour matches the recorded FIDELITY decision.

---

### LOW — F4: `towPodToNpc` releases tow when `npcScoopFacts` is undefined
**File:** `src/sim/world/step.ts:495`  
**Test:** `tests/sim/npc/npc-scoop.test.ts:262-272`  
The fix calls `releaseTow(pod)` when the hauler has no scoop facts (AI off, or a ship kind not in the committed traffic content). In ordinary play every NPC that can tow has scoop facts, so this path is only hit in restore-with-AI-off or a modded ship. The test passes and the change is safe.

**No defect.**

---

### LOW — F6: `cargoSpace.available` capped at 200, `capacity` unchanged — consistent with `npcScoopFacts`
**File:** `src/sim/world/view-impl.ts:1014-1022`, `src/sim/combat/scoop.ts:120`  
**Test:** `tests/sim/world/npc-hold.test.ts:207-228`  
The Anaconda's `max_cargo` is 250, but `MAX_ENTITY_CARGO` is 200. `cargoSpace` now returns `available = max(0, min(capacity, 200) - used)`; `capacity` stays 250 (pirates' demand reads it). `npcScoopFacts.capacityPods` is also `min(maxCargo, 200)`. The test verifies both agree at 199/200. Correct and consistent.

**No defect.**

---

## Points

### J1. Trader pays pirates, docks/jumps before last pod — should Wegolite keep dropping pods or follow Oolite?
**Verdict: Keep Wegolite's behaviour (drop the remaining pods), but record it explicitly in E-356 and PROJECT.md.**

Oolite's delayed `performSelector:afterDelay:` retains the ship entity, so queued `dumpCargo` calls fire even after the ship docks/jumps, spawning pods at the departure point — "pods out of empty space". Wegolite stores the dump schedule in the ship's `dumpDue` array and only processes it while the ship is live; when the ship retires (dock/land/jump) the array is discarded. The triage (P1, F5) called this "clearly better" because the Oolite behaviour is a side effect of the timer mechanism, not intentional design. The fixer's report agrees. The project rule allows divergence when it is "clearly better" and recorded. **The fix is correct, but E-356/PROJECT.md must name docking/landing/jumping as the reasons that drop the queue** (they already do) and **should not imply destruction is the only omission** (see J2).

### J2. Destroyed ship near entity limit keeps its hold in Oolite — does E-356 need to say so?
**Verdict: Yes. E-356 and its PROJECT.md row must record the destruction-near-limit case as a divergence.**

In Oolite, when `add_debris` is false (universe at ≥95 % entity capacity), the main break-up **does not call** `releaseCargoPodsDebris` (`ShipEntity.m:7989` is inside `if (add_debris)`). The hold remains full. The delayed `dumpCargo` calls, retained by the timer, still fire and dump the remaining pods at the ship's last position. Wegolite's `stepNpcDumps` only iterates live ships, so a destroyed ship's `dumpDue` is never processed — the pods vanish. The fixer's report acknowledges this ("narrower than the triage... the record and the commit message do not mention that case") but the record was not updated. The project's fidelity rule requires recording every divergence from Oolite. **E-356 must be amended to state that destruction near the entity limit is another case where Oolite emits pods but Wegolite does not, and the PROJECT.md row must reflect it.**

### J3. Docked home screen shows Alien Items as "HIGH DEMAND" with 0 t stock — right for the player?
**Verdict: No. The highlight should be gated by `stock > 0 || held > 0`, matching F8's `isMarketRowSelectable`.**

The home screen's `scoredHighlights` (station-model.ts:1507-1546) emits "HIGH DEMAND" for any good with `ratio >= 0.08`, **without checking stock**. Alien Items has zero generated stock everywhere but a high `priceAverage` (522), so it appears as "HIGH DEMAND — 0 t" in ~80/256 galaxy-0 systems. The player cannot buy it (no stock) and only discovers the "demand" by scooping one — a misleading hint. F8 correctly makes the row selectable only when `stock > 0 || held > 0` (`isMarketRowSelectable` at line 334). The home screen should apply the same rule. This is a defect introduced by the F1 fix (which removed the `tradeable` filter but did not add a stock/held gate for the highlight).

---

## Verdict

**BLOCKING** — 3 findings (1 MEDIUM F1/home-screen, 1 MEDIUM F5/record-gap, 1 MEDIUM J3/home-screen). The F5 record gap (J2) and the home-screen highlight (J3/F1) are actionable blocking issues. The F2/F3/F4/F6 fixes are correct.

FINDINGS: 3

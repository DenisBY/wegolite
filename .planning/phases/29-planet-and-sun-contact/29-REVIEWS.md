---
phase: 29
reviewers: [claude-opus, claude-fable, codex, opencode-subq, opencode-deepseek]
reviewed_at: 2026-12-16T10:30:00Z
plans_reviewed: [29-01-PLAN.md, 29-02-PLAN.md, 29-03-PLAN.md]
reviewed_commit: dd82020a
round: 1
models:
  claude-opus: "claude-opus-5-5"
  claude-fable: "claude-fable-5-2"
  codex: "gpt-6.2-sol (reasoning=high)"
  opencode-subq: "opencode-go/subq-savant-1.4-free"
  opencode-deepseek: "opencode-go/deepseek-v4.1-flash"
pending_reviewers:
  opencode-step5: "nvidia/stepfun-ai/step-5-preview (reasoning=high): no report within its first 90 minutes, continued"
failed_reviewers:
  opencode-muse: "opencode-go/muse-ember-1.1-free is no longer offered"
trial_reviewers:
  opencode-beam: "opencode-go/beam-contributor (reasoning=high)"
  opencode-iceman: "opencode-go/iceman-contributor-free"
verdicts:
  claude-opus: NON-BLOCKING
  claude-fable: NON-BLOCKING
  codex: BLOCKING
  opencode-subq: NON-BLOCKING
  opencode-deepseek: NON-BLOCKING
  opencode-beam: NON-BLOCKING
  opencode-iceman: "BLOCKING (its one HIGH is refuted below)"
---

# Phase 29 plan review

## Round 1 (plans at `dd82020a`)

The orchestrator checked every finding against the source before it changed a plan. Line numbers are those of `dd82020a`.

### Confirmed and fixed

| # | Severity | Finding | Raised by | Fix |
|---|----------|---------|-----------|-----|
| 1 | HIGH | On the tick that completes a hyperspace jump the player is still at the departure pose, so the pass could kill it there; the app then installs the new system and shows the death in it (`src/sim/flight/step.ts:481-497`, `src/app/session/hyperspace-controller.ts:322`, `src/sim/hyperspace/arrival.ts:124`). Opus and Fable held that the arrival pose is already in place; it is not, and the plan and the doc of `stepSim` said the same | Codex | D-17: the jump wins, the pass does not run on that tick (29-01 steps 2 and 7, 29-02 sweep) |
| 2 | HIGH | The pass ran after `resolveCollisions`, whose response moves ships at once, so a push could erase a shallow contact; Oolite finds all pairs first (`CollisionRegion.m:324-349`) | Codex | D-18: `stepSim` reads the contacts before `resolveShots` and hands the records over (29-01 step 2) |
| 3 | MEDIUM | The fight runner's rules "only a wreck is removed" and the mutual-kill check become false once a planet can kill, and a new field in the shared arbitrary changes what the fixed seeds generate; the plan told the executor that any failure is a code defect | Opus (reproduced), SubQ, Codex | 29-02 Task 2 step 2: a property of its own, the two rules relaxed only within the planet's reach |
| 4 | MEDIUM | The landing case "at a right angle" never lands on +x, on unmodified sources too, because of an exact-pose steering singularity | Opus (reproduced) | 29-02 Task 1 step 4: +y, with the reason |
| 5 | MEDIUM | The AVOID_COLLISION and follower cases could not catch an exemption that reads the saved behaviour or the leader | Codex | 29-02 Task 1 step 3 |
| 6 | MEDIUM | E-401 would call a lasting difference (the leader's escort capacity) faithful | Codex | 29-02 Task 1 step 5: a divergence that quotes the contact row |
| 7 | MEDIUM | Nothing runs a real lander under the new pass, so the rate of landers that die in AVOID_COLLISION is unknown | Fable | 29-03 Task 4 step 4: one unchanged soak run, a reading |
| 8 | MEDIUM | Two PROJECT.md rows and one FIDELITY row would be untrue after the buoy fix | Fable | 29-03 Task 2 |
| 9 | MEDIUM / LOW | The drive and the dust read the buoys at different moments of a tick | Codex, Fable | 29-03 Task 2: stated as intended, tested on the destroying tick and the next |
| 10 | LOW | The citation check rejects the right line 5516 | Codex, Opus, Fable | 29-03 Task 3: checks per citation |
| 11 | LOW | Heat's text is not the one a heat cause gives today | Fable, DeepSeek | D-03 reworded; E-175 and the SUMMARY say it |
| 12 | LOW | Two more ledger comments become untrue | DeepSeek | 29-01 step 3 |
| 13 | LOW | The documents of 29-01 were wider than its behaviour; the row's line goes stale in 29-02; `canCollide` is not the ledger's filter | Fable | 29-01 steps 3 and 8, 29-02 step 5 |
| 14 | LOW | New excerpts are checked verbatim only at the phase close | Fable | `test:oolite-src` in the verification of 29-01 and 29-02 |
| 15 | LOW | The NPC half of the cadence test was not described | SubQ | 29-02 Task 2 step 4 |
| 16 | LOW | `heat-death-blast.test.ts` would still say "draws nothing" | SubQ | 29-03 Task 1 step 6 |
| 17 | LOW | "No draw call is added" is true of the peak only | Codex | T-29-09 |
| 18 | LOW | The validation asked for a screenshot; pitfall 4 still said `NO_ENTITY` | Codex | `29-VALIDATION.md`, `PITFALLS.md` |

### Rejected

- **Iceman, HIGH: the sun also spares a landing ship, because `OOSunEntity` inherits the planet's answer.** It does not. `OOSunEntity` is an `Entity <OOStellarBody>` (`OOSunEntity.h`), and `Entity`'s `checkCloseCollisionWith:` answers YES for anything (`Entity.m:883`). The exemption is only in `OOPlanetEntity.m:700-712`.
- **Iceman, MEDIUM: `DamageKind`'s comment is not corrected.** Step 4 of 29-01 Task 1 names it.
- **Iceman, LOW: an unknown stellar culprit should keep the collision wording.** A contact with a body is no ship collision; "Destroyed" is right, and no producer can reach it.
- **Beam, two MEDIUM:** the order of the two bodies is stated ("the planet and then the sun", at most one record), and the router arm already reads the setting through the optional traffic content.

### Divergences

D-01, D-03 and D-05: AGREE from all seven reports. D-11: AGREE from six, OBJECT from Iceman ("a scope choice, not parity"); the row records it as a divergence with the measured clearance of 18 km.

### Trial of two reviewers

Both read the same brief and were told not to open other reports. Beam answered in under 4 minutes with remarks of little weight and missed every confirmed finding. Iceman took 37 minutes, missed every confirmed HIGH and MEDIUM, and its one HIGH is false.

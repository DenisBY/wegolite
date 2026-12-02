# Phase 23 gate — test decisions by model consensus

Date: 2026-12-02. Voters: sonnet, opus, fable (Claude, `gsd-advisor-researcher`), nemotron-3-ultra-550b and step-5-preview (opencode, nvidia). Brief: four open questions from the 23-23, 23-24, 23-30 and 23-33 SUMMARYs, plus E-339 from the gate review fix F3. Q5 went to the two nvidia voters only (it arose after the Claude votes); the gate review fix itself was reviewed separately.

| Q | Question | Votes | Decision | Where it landed |
|---|---|---|---|---|
| Q1 | Should the replay drop the leaving ship's own `shipWillEnterWormhole` (D-02 does not post it)? | (a) keep: sonnet, opus, fable, step-5; (b) drop as residual: nemotron | Keep delivering it in the replay; say plainly that only the replay does | `tests/sim/ai/priority/residuals.ts` wording; FIDELITY "NPC witchspace exit (D-02)" row names the unposted event |
| Q2 | May the replay view keep a jumped leader visible after the world retired it? | (a) keep with comment: sonnet, nemotron, step-5; (b) mirror the world: opus, fable (both measured 133/133 green with the leader hidden) | Keep it visible; comment names D-02 | `GONE_STATUSES` doc in `tests/sim/ai/priority/replay.ts` |
| Q3 | Enough long-run coverage of an AI-on populated world? | (c) defer to 23.1 with a todo and a tripwire: all five | Defer; soak with correctness checks before the switch-on | todo `2026-12-02-ai-on-populated-soak.md`; tripwire message on `AI_DEFAULT` in `tests/app/session/test-flags.test.ts` |
| Q4 | Pin the escorts' defensive entry with a new test? | (c) already pinned: sonnet, opus, fable, step-5; (b) 23.1: nemotron | No new test (mutation fails 5 tests); fable's narrower gap goes to 23.1 | todo `2026-12-02-escort-defensive-entry-fixture.md` |
| Q5 | E-339: skip Oolite's thrown `exitSystem(-1)` instead of reproducing the exception? | (a) acceptable as recorded: nemotron, step-5; step-5 again in the review of the fixes (verified the throw unwinds nothing observable) | Keep E-339 as recorded | FIDELITY E-339 |

Finding outside the questions: fable's 60-minute soak (pre-F1 code) saw 3 priority-AI traders destroyed by the main station at the dock mouth with no fight; carried in the Q3 todo, re-checked on the post-fix code (see the 23-26/verification record).

The review fixes themselves (F1-F9, `9f2b44b5..0dbf2b16`) were re-reviewed by step-5-preview against the pinned Oolite lines: all correct, no regression or determinism hazard; one cosmetic comment wrap fixed afterwards. Kimi could not run (nvidia HTTP 429; the opencode-go fallback hit its monthly limit).

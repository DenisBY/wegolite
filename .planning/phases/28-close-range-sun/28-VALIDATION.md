---
phase: "28"
slug: "close-range-sun"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-12-14"
---

# Phase 28 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.
> Source: `28-RESEARCH.md` § Validation Architecture.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 5.1.2 + fast-check 4.11.0; Playwright 1.65.2 (all in Docker) |
| **Config file** | existing `vitest.config.*`, `playwright.config.ts` |
| **Quick run command** | `docker compose run --rm test npx vitest run tests/render/sun-corona.test.ts tests/render/sun.test.ts tests/render/star-glare.test.ts` |
| **Full suite command** | `docker compose run --rm verify` (per plan); `verify-full` on the remote at the phase gate; `npm run test:oolite-src` at the close |
| **Estimated runtime** | ~60 seconds (targeted); verify several minutes |

---

## Sampling Rate

- **After every task commit:** the targeted Vitest files of the task, plus `docker compose run --rm typecheck` and `docker compose run --rm lint`
- **After every plan wave:** `docker compose run --rm verify` (render plans)
- **Before `/gsd-verify-work`:** `verify-full` on the remote test machine green, then `npm run test:oolite-src`
- **Max feedback latency:** ~120 seconds for the targeted run

---

## Per-Task Verification Map

Filled by the planner per task; the requirement-level map is:

| Req / SC | Behaviour | Test Type | Automated Command | File Exists | Status |
|----------|-----------|-----------|-------------------|-------------|--------|
| WORLD-29 SC1 | Index layout (1080 fan + 8640 band indices, disjoint groups, Oolite triangle order) | unit | `docker compose run --rm test npx vitest run tests/render/sun-corona.test.ts` | ❌ W0 | ⬜ pending |
| SC1 | Ring radii, `rm`, `z = r²rm²/d`, colours, alphas, per-vertex green clamp, seam quirk at i = 358/359 | unit | same | ❌ W0 | ⬜ pending |
| SC1 | At mean noise the arrays reproduce `coronaProfile` radii and colours | unit | same | ❌ W0 | ⬜ pending |
| SC1 | Fan edge and band profile match `sun-close.json` within pre-written tolerances | replay | `docker compose run --rm test npx vitest run tests/render/sun-close.oolite.test.ts` | ❌ W0 (capture plan first) | ⬜ pending |
| SC1 | Oresri 1.5 R ring 4 behind the eye: finite vertices, bound contains them | unit + replay | same | ❌ W0 | ⬜ pending |
| SC2 | `starGlareAlpha` formula, 0 above the altitude, 0 at alt < 0 | unit | `docker compose run --rm test npx vitest run tests/render/star-glare.test.ts` | ❌ W0 | ⬜ pending |
| SC2 | Lave 1.1–1.3 R levels match the capture | replay | `sun-close.oolite.test.ts` | ❌ W0 | ⬜ pending |
| SC2 | Star glare after direct glare after every other object | unit | `docker compose run --rm test npx vitest run tests/render/sun-glare.test.ts` | ✅ extend | ⬜ pending |
| SC2 | Browser: star glare > 0 at 1.1 R, 0 at 3 R and docked | e2e | `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/star-glare.spec.ts"` | ❌ W0 | ⬜ pending |
| SC3 | 7 R gated fit passes unchanged | unit | `docker compose run --rm test npx vitest run tests/render/sun.test.ts` | ✅ | ⬜ pending |
| SC3 | Billboard det +1, faces the eye, continuous over the pole sweep | unit | same | ❌ replace | ⬜ pending |
| SC3 | Draw calls with the sun in view; census and ceiling updated with a measured cause | e2e census | existing census spec | ✅ re-pin | ⬜ pending |
| SC4 | Tripwire deleted in the geometry commit, no other reference | guard | `docker compose run --rm test npx vitest run tests/guards` | ✅ | ⬜ pending |
| D-05 | Finite arrays and alpha for d ∈ [0, 50 R], every stage and seed | property | `sun-corona.test.ts` (fast-check) | ❌ W0 | ⬜ pending |
| D-08 | `sun.update` sees the position `placeRelative` set this frame | unit | `docker compose run --rm test npx vitest run tests/render/sync.test.ts` | ❌ add | ⬜ pending |
| D-01/02 | Generator pinned: draw order, 16-bit values, wrap shift, dt clamp, pause | unit | `sun-corona.test.ts` | ❌ W0 | ⬜ pending |
| Rule P | New ShaderMaterials carry both tone-map chunks | guard | `docker compose run --rm test npx vitest run tests/guards/tone-map-coverage.test.ts` | ✅ extend | ⬜ pending |
| E-230 | FIDELITY excerpts match the pinned tree | contract | `npm run test:oolite-src` (with `OOLITE_SRC`) | ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `tests/render/sun-corona.test.ts` — arrays, indices, generator, fast-check finiteness
- [ ] `tests/render/star-glare.test.ts`
- [ ] `tests/fixtures/oolite-reference/sun-close.json` and `tests/render/sun-close.oolite.test.ts` (capture plan first)
- [ ] `tests/e2e/star-glare.spec.ts` (60 % timeout rule)
- [ ] Shared test helper for the ring-radius-by-angle reader and the close pose (moved out of `sun.test.ts`)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| D-03 shimmer pick (baseline vs candidate) | WORLD-29 | Owner judges by eye from side-by-side video | Remote GPU browser, Lave and one more system at ~2 R, next to headless-Oolite footage of the same pose; `checkpoint:decision` |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 120s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending

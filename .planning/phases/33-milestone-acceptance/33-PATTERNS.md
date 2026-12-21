# Phase 33: Milestone Acceptance - Pattern Map

**Mapped:** 2026-12-21
**Files analyzed:** 14 new or modified
**Analogs found:** 14 / 14 (all tracked; the probe source is outside the repository by design)

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `tests/measure/oolite-capsule-thresholds.ts` (new; name is the planner's) | config (frozen pure functions) | transform | `tests/measure/oolite-comparison-thresholds.ts` | exact |
| unit test of that file | test | transform | `tests/acceptance/thresholds-traffic.test.ts` (covers the 26 thresholds files; no per-file test exists) | role-match |
| `tests/guards/frozen-harness.test.ts` (add pins) | test (guard) | file-I/O | its own `PHASE_26_PINS` | exact |
| `tests/measure/oolite-capsule-comparison.measure.ts` (new) | test (hand-run measure) | batch | `tests/measure/oolite-comparison.measure.ts`, `ejection-soak.measure.ts` | exact |
| `tests/fixtures/oolite-reference/<capsule>.json` (new) | fixture | file-I/O | `tests/fixtures/oolite-reference/crew-characters.json` + `tests/sim/world/crew-character.oolite.test.ts` | exact |
| `tests/sim/world/ai-cadence.test.ts` (add capsule case) | test | event-driven | `FightScenario` + `runAtCadence` in the same file | exact |
| shared staging helper (extract from `ejection-switch.test.ts`) | utility (test helper) | event-driven | `stageFightForHitAt` in `tests/sim/world/ejection-switch.test.ts:220-259` | exact |
| `tests/e2e/cabin-heat.spec.ts` (planet-death case) | test (browser) | request-response | the sun-death case, same file `:260-322` | exact |
| `tests/e2e/capsule-collapse.spec.ts`, `capsule-rescue.spec.ts` (timeouts) | config | n/a | their own `test.setTimeout` lines | exact |
| `.github/workflows/verify.yml` (six shards) | config (CI) | batch | its own `e2e` job | exact |
| probe `script.js` (outside repo) | probe (Oolite world script) | event-driven | `/home/opencode/oolite-probes/repop-probe-src/script.js` | exact |
| `tools/oolite-reference/steps/<capsule>.steps` (new) | config | request-response | `steps/crew-characters.steps` (Normal Start) | exact |
| `tools/oolite-reference/README.md` (new section) | doc | n/a | "Crew character measurement (Phase 32)", `:1654-1727`; "Repopulation comparison (Phase 26)", `:1400` | exact |
| `.planning/phases/33-milestone-acceptance/33-COMPARISON.md` (new) | doc | n/a | `.planning/milestones/v2.4-phases/26-repopulation-and-milestone-acceptance/26-COMPARISON.md` | exact |

## Pattern Assignments

### Thresholds file (config, transform)

**Analog:** `tests/measure/oolite-comparison-thresholds.ts` (450 lines). Do not edit it; import its functions.

**Header and freeze statement** (lines 4-16): states the plan, "FROZEN. Its SHA-256 is pinned in `tests/guards/frozen-harness.test.ts`", "never loosened after a run", and "It imports nothing from `src/`". Then one bullet per test (T1..T6) with its source line. Copy this form: one bullet per scenario C0..C6 with its Oolite `file:line` and threshold rule.

**Constants, SPDX header, frozen arrays** (lines 1-2, 110-131):
```ts
// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors
export const COMPARISON_SYSTEMS: readonly ComparisonSystem[] = Object.freeze([
  Object.freeze({ systemId: "g0-s116", name: "Qudira", government: 0 }), ...
]);
/** T3 and T6: the two-sided significance level (a 99 % test). */
export const COMPARISON_ALPHA = 0.01;
```

**Reusable functions to import, not copy** (`:297-427`): `summarise`, `compositionWithinBound`, `poissonCountsAgree`, `poissonInterval`, `proportionsAgree(wegolite: Proportion, oolite: Proportion)` (pooled z against `Z_TWO_SIDED_99 = 2.5758293035489`; equal proportions always agree), `Proportion { successes, trials }`. `binomialPmf` (`:~430`) is private: an exact binomial interval for C1 (1/4) needs a new function in the new file.

### Thresholds unit test

**Analog:** `tests/acceptance/thresholds-traffic.test.ts:1-30` (header: "hold their committed values, every statistical test judges fixed examples whose expected verdicts were worked out by hand"):
```ts
import { describe, expect, it } from "vitest";
import { galaxy0 } from "../helpers/ai-world.js";
import { behaviourFractionsAgree, COMPARISON_SYSTEMS, ... } from "../measure/oolite-comparison-thresholds.js";
```
Place the new test beside the new thresholds file (`tests/measure/*.test.ts`, as `oolite-repop-samples.test.ts` is; the unit project includes it). Style: Arrange/Act/Assert comments, `it.each`.

### `tests/guards/frozen-harness.test.ts` (guard, file-I/O)

**Analog:** `PHASE_26_PINS` (lines 175-196) and the checks at `:213-240`.
```ts
const PHASE_26_PINS: readonly Pin[] = Object.freeze([
  ...TRAFFIC_HARNESS_FILES,
  {
    target: { kind: "file", path: "tests/measure/oolite-comparison-thresholds.ts" },
    sha256: "62a4b6c5...b8124",
  },
```
Add a `PHASE_33_PINS` array (or append) of `{ target: { kind: "file", path }, sha256 }` and spread it into `ALL_PINS` (`:199-203`). Compute the hash over the UTF-8 file text, nothing normalised. Labels must be unique (`should pin each text once`). The pin goes in the same commit that creates the file. Update the header paragraph (`:8-12`) to name the new set. Adding a pin needs no owner trailer.

### Wegolite measure (test, batch)

**Analogs:** `tests/measure/oolite-comparison.measure.ts` (935 lines), `ejection-soak.measure.ts` (1011 lines), staging in `tests/measure/ejection-staging.ts` (import, never edit; "frozen from its first run", `ejection-soak-rules.ts:9-11`).

**Header form** (`oolite-comparison.measure.ts:4-50`): the command (`npx vitest run --config vitest.measure.config.ts tests/measure/<file>`), "run by hand on the remote test machine. A measurement outside every gate: it prints every verdict and fails only when a run is missing or not a reading, never on a verdict", then what the file adds beyond the frozen module, "written before the first run".

**Imports** (`oolite-comparison.measure.ts:52-60`; `ejection-soak.measure.ts:41-112`):
```ts
import { describe, expect, it } from "vitest";
import { npcHasEscapePod } from "../../src/sim/world/pod-fit.js";
import { shouldAbandon } from "../../src/sim/world/abandon.js";
import { isEscapeCapsule } from "../../src/sim/world/capsule.js";
import { hashWorld } from "../../src/sim/world/serialize.js";
import { treeOf } from "../helpers/ai-world.js";
import type { AiWorldTwin } from "../helpers/ai-world.js";
import type { FightClass, ShipClass } from "./ejection-staging.js";
```
**Config** (`vitest.measure.config.ts:17-30`): file must be named `*.measure.ts` under `tests/measure/`; `testTimeout: 1_800_000`; the wall clock may be read only here. Repeat one run and require identical output (26-COMPARISON "Determinism").

### Derived-numbers fixture (file-I/O)

**Analog:** `tests/fixtures/oolite-reference/crew-characters.json`: top-level keys `source` and `records`. `source` holds `oolite` ("1.93.1-255"), `appimageSha256`, `wrapperGitSha`, `wrapperToolTree`, `measured`, `probe` (name, "outside the repository"), `route`, `currentSystem`, `note` (provenance: Oolite output from CC BY-NC-SA data). Add the image ID (`6429198e1979`) and the script-hash check result.

**Reader with schema** (`tests/sim/world/crew-character.oolite.test.ts:70-80`):
```ts
const fixture = FixtureSchema.parse(
  JSON.parse(readFileSync("tests/fixtures/oolite-reference/crew-characters.json", "utf8")),
);
```
Plus a non-vacuity test first (`:~85`: "should hold enough characters that the result is not vacuous"). NOTICE section 3 already covers this directory (research `NOTICE:227-229`).

### `tests/sim/world/ai-cadence.test.ts` capsule case (test, event-driven)

**Analog:** `FightScenario` (`:322-365`) with `describe`/`it` at `:168-190`, and `runAtCadence` (`:~460-496`).

**Describe case** (`:168-190`):
```ts
describe("a populated fight ... across frame cadences (CBT-19, plan 23.1-20)", () => {
  it("should ... and hash and log the same at 30, 60 and 144 Hz", () => {
      const at30 = runAtCadence(30, () => new FightScenario());
      const at60 = runAtCadence(60, () => new FightScenario());
      const at144 = runAtCadence(144, () => new FightScenario());
      expect(at60.samples.size).toBe(FIGHT_STEPS / SAMPLE_EVERY);
      expect([...at30.samples]).toEqual([...at60.samples]);
      expect([...at144.samples]).toEqual([...at60.samples]);
      expect([...at30.events]).toEqual([...at60.events]);
      expect([...at144.events]).toEqual([...at60.events]);
    }, TIMEOUT_MS);
```
**Scenario class shape** (`:322-365`): `readonly twin = aiWorldTwin({ epoch })`, `readonly log`, `stepIndex`, `get done()`, `step()`; inside `step()` call `this.twin.step(...)`, log `events.set(tick, events.map(e => e.kind).join(","))`, sample `hashWorld(this.twin.state, this.twin.world, this.twin.combat)` when `stepIndex % SAMPLE_EVERY === 0 || done`. `Steppable<Log>` (`:~440`) is the interface. Non-vacuity asserts go on all three logs, as `pirateShots > 0` does here. Do not run to docking.

**Staging** (see next entry): the capsule case calls the extracted `stageFightForHitAt` at construction, with `ABANDON_TICK = 8`, `STEPS_TO_HIT = 3` (`ejection-switch.test.ts:66-70`). The staging uses `world.store`, which the cadence test already reaches via `this.twin.world`.

### Shared staging helper (utility)

**Source to move:** `tests/sim/world/ejection-switch.test.ts:220-259` (`stageFightForHitAt`) with `capsulesOf` (`:337-341`), `hitsOn` (`:327-332`), the constants `ATTACK_RANGE`, `ABANDON_ENERGY_SHARE`, `STEPS_TO_HIT`. Core excerpt (`:220-259`):
```ts
function stageFightForHitAt(twin: AiWorldTwin, hitTick: number): Fight {
  while (twin.state.tick < hitTick - STEPS_TO_HIT) twin.step();
  ... victim = ships.find(s => fliesOneOf(s, TRADER_TREE_IDS) && npcHasEscapePod(world, s, shipKinds));
  attacker = ships.find(s => fliesOneOf(s, PIRATE_TREE_IDS));
  const astern = rotate(victim.orientation, vec(0, 0, 1));
  attacker.position = add(victim.position, scale(astern, ATTACK_RANGE));
  ...
  const control = createShipControl(world, attacker.id, twin.state.tick, view);
  control.setTarget(attacker.id, victim.id);
  control.perform(attacker.id, "ATTACK_TARGET");
  control.scheduleWake(attacker.id, 1);
  victim.energy = victim.maxEnergy * ABANDON_ENERGY_SHARE + 1;
```
Put the helper in `tests/helpers/` (existing siblings: `ai-world.ts`, `dock-pose.ts`, `hull-table.ts`); `ai-world.ts` itself is frozen (pinned `treeOf`, `aiWorldTwin`, `placePlayerNear`), so add a new file. The tick whose roll passes is keyed by ship, tick and hit ordinal (header `:12-17`): stay on `ABANDON_TICK = 8` at epoch 1.

### `tests/e2e/cabin-heat.spec.ts` planet case (test, request-response)

**Analog:** the sun-death test (`:260-322`), helpers at `:63-217`.

**Helpers to reuse:** `poseAt(position, nose, speed)` (`:~100`), `layout.planet`/`layout.station` from `laveFixture()`, `DIVE_RADIAL` (`:~122`), `startFlight(page, pose)` (`:181-189`), `advance(page, n)` (`:150-156`), `read(page)`, `expectClean(network, consoleProblems)`, `SECOND = 120`, `SLOW = 30_000`.

**Test frame** (`:260-268, 313-321`):
```ts
test("a ship ...", async ({ page, context, baseURL }) => {
  const network = watchNetwork(context, baseURL ?? "");
  const consoleProblems = watchConsole(page);
  await startFlight(page, SUN_REST);
  let reading = await read(page);
  ...
  for (let step = 0; step < 30 && reading.mode !== "dead"; step += 1) {
    await advance(page, 2 * SECOND);
    reading = await read(page);
  }
  expect(reading.mode).toBe("dead");
  expect(reading.death).toEqual({ damage: "heat", culprit: "sun" });
  await expect(page.locator('#game-over [data-game-over-line="cause"]'))
    .toHaveText("Burned up near the sun", { timeout: SLOW });
  expectClean(network, consoleProblems);
});
```
Planet case: pose from the research (`add(layout.planet.position, scale(DIVE_RADIAL, layout.planet.radius + 700))`, nose `scale(DIVE_RADIAL, -1)`, speed 350), expect `{ damage: "stellar", culprit: "planet" }` and the text `"Crashed into the planet"`. Per-file `test.setTimeout(240_000)` (`:49`) already covers it. Do not assert the overheat warning is absent. Name `playwright-best-practices` in the task action.

### Timeouts (config)

- `tests/e2e/capsule-collapse.spec.ts:98-108`: a comment block giving the measured time and reasoning, then `test.setTimeout(600_000);`. Edit both the value (research: 1,800,000) and the comment's numbers, in the style of the existing comment (remote time, CI ratio).
- `tests/e2e/capsule-rescue.spec.ts:73`: `test.setTimeout(480_000);` (research: 600,000). `capsule-hint.spec.ts:32` is 300,000 and stays.

### `.github/workflows/verify.yml` (CI)

**Analog:** the `e2e` job (`:~56-76`):
```yaml
  e2e:
    name: chromium shard ${{ matrix.shard }}/4
    timeout-minutes: 60
    strategy:
      fail-fast: false
      matrix:
        shard: [1, 2, 3, 4]
    steps:
      ... run: docker compose run --rm e2e sh -lc "npm run build:e2e && npm run test:e2e -- --shard=${{ matrix.shard }}/4"
```
Change four places for six shards: `name:` `/4`, `shard: [1..6]`, the command `--shard=.../4`, and the header comment lines 4-17 that say "four shards" and `--shard=n/4`. Keep `permissions`, pinned `uses:` SHAs and `persist-credentials: false` untouched. The `verify` aggregate job needs no change. Check `rg -n "shard" AGENTS.md README.md docs` for other "four shard" text (AGENTS.md "Docker workflow" names `--shard=N/4`; it is the owner-editable agent file).

### Probe `script.js` (Oolite world script, event-driven; outside the repository)

**Analog:** `/home/opencode/oolite-probes/repop-probe-src/script.js` (343 lines; not a git path, so the plan names the copy, not a tracked file). Patterns to copy:
```js
"use strict";
this.name = "repop-probe"; this.author = "wegolite"; this.version = "26.4.1";
function out(msg) { log("repop-probe", msg); }          // two args, no manifest.plist
this.startUp = function () { out("REPOP-STARTUP system=" + system.name + " clock=" + clock.seconds);
  var self = this; this.$fallback = new Timer(this, function () { self.$begin("fallback-timer"); }, 25); };
this.missionScreenOpportunity = function () { this.$begin("missionScreenOpportunity"); };
this.timer = new Timer(owner, function () { self.tick(); }, 0.25, 0.25);   // :242 repeating timer
out("REPOP-BEGIN ... system=" + system.name + " docked=" + player.ship.docked + " clock=" + ... + " abs=" + clock.absoluteSeconds + " wall=" + wall());
```
Every line logs `clock.absoluteSeconds` (the research asks for this plus the frame step). `$begin` is guarded by a `probe !== null` check so it runs once. The census, stable ids and `Runner.prototype.tick` (`:246-262`) are the loop pattern. Read the system name in the log first (Pitfall 1).

### `.steps` file (config)

**Analog:** `tools/oolite-reference/steps/crew-characters.steps` (Normal Start, no scenario rows):
```
# Phase 32 plan 02: <what> ... Needs the throwaway probe OXP (outside the repository, never committed) at
# /tmp/oolite-probes/<name>/<name>.oxp/Config/script.js:
#   tools/oolite-reference/run-remote.sh --steps tools/oolite-reference/steps/<name>.steps \
#     --addons /tmp/oolite-probes/<name> --out /tmp/oolite-<name> --timeout 300
# The probe is a world script (wegolite-<name> 0.0.1). Normal Start docks the player at Lave ...
window 120
sleep 10
key Return
sleep 3
key Return
waitlog 240 CREW-DONE
sleep 3
```
Commands used: `window`, `sleep`, `key`, `waitlog <seconds> <MARKER>`. Header comment states the route, the probe name and the flock'd command (`flock /tmp/wegolite-remote-run.lock tools/oolite-reference/run-remote.sh ...`, as `repop-anarchy.steps:2-4`). For the C5 sessions (about 11 minutes each) use a longer `waitlog` bound and `--timeout`. Menu-row presses (`key Down`) are only for scenario rows, which Lave-only probes avoid.

### README section (doc)

**Analogs:** `tools/oolite-reference/README.md` `## Crew character measurement (Phase 32)` (`:1654-1727`) and `## Repopulation comparison (Phase 26)` (`:1400-1653`). Heading skeleton to copy:
`## <Title> (Phase 33)` then `**What and why.**`, `**The route.**` (source `file:line` of the Oolite calls), `### Mandatory first check: the scripts (measured <date>)` (sha256 of the scripts inside the image against `git show 7437f22:<path>`; the research found 56 of 57 equal, `Config/descriptions.plist` differing; the image ID `6429198e1979`), `### The probe (not committed)` (path, name, version, what each log line is), a fenced `run-remote.sh` command with duration ("A run takes about 40 s with a cached image"), `### Result (Oolite 1.93.1-255, measured <date>)` as a table. The README says the thresholds were committed first and where the derived numbers live (`:1400-1410`). Section order in the file is by phase; append before `## Headless notes and troubleshooting` (`:1728`).

### `33-COMPARISON.md` (doc)

**Analog:** `26-COMPARISON.md`. Section order: title line, `**Verdict.**` paragraph, `## Method` (Thresholds, Oolite side, Wegolite side, Systems, Runs, Window, Player, Exclusions, Determinism with the commit id of the repeat), `## Results` (table: Test / What / sides / Verdict; then notes below it), `### ... (a reading, not a test)` subsections, `## Differences and their D-02 class` (table: # / Where / Numbers (Wegolite against Oolite) / D-02 class / Todo, then an `Evidence:` bullet list per row), `## Port bugs` (states whether any code changed and whether a test failed first). Use the research's "Expected differences" list (stand-in dock, NPC scooping, the 390 m buoy case) as pre-written rows in Method. D-08 of 33-CONTEXT mirrors D-02 of Phase 26.

## Shared Patterns

### Frozen thresholds first, result last
**Source:** `oolite-comparison-thresholds.ts:4-16`, `frozen-harness.test.ts:175-196`, README `:1400-1410`. **Apply to:** thresholds file, pins, probe, measure. Order: thresholds+test+pin commit, then Oolite sessions, then the Wegolite measure; no threshold is loosened after a run.

### Hand-run measure outside every gate
**Source:** `vitest.measure.config.ts`, `oolite-comparison.measure.ts:4-8`. **Apply to:** the new measure. Files named `*.measure.ts`, run on the remote through the wrapper `/home/opencode/.claude/scripts/wegolite-remote-run.sh`, commit first (the wrapper snapshots committed HEAD).

### Oolite provenance
**Source:** `crew-characters.json` `source` block. **Apply to:** the fixture. Derived numbers only, never raw Oolite logs; keep the fixture under `tests/fixtures/oolite-reference/` so NOTICE section 3 covers it.

### Test style
**Source:** `ejection-switch.test.ts:1-20,92-110`. **Apply to:** all new unit tests. SPDX header, a header comment citing plan and requirement, Arrange/Act/Assert comments, `should ...` names, relative imports with `.js` suffix, named constants for staged ticks. Load the `vitest` and `javascript-testing-expert` skills in the task action.

## No Analog Found

| File | Role | Reason |
|---|---|---|
| exact binomial interval function (in the new thresholds file) | utility | `binomialPmf` exists in the frozen file but is private; the interval itself is new (write it in the new file, tested by hand-worked values as `thresholds-traffic.test.ts` does) |
| the staged C1 to C6 probe logic (`dealEnergyDamage`, `abandonShip`, `shipLaunchedEscapePod`) | probe | no earlier probe stages ships; take the loop, Timer and logging pattern from `repop-probe-src/script.js` and the API from research (OOJSShip.m) |
| a per-file test for the frozen Phase 26 thresholds | test | none exists apart from `thresholds-traffic.test.ts`; follow that file |

## Metadata

**Analog search scope:** `tests/measure`, `tests/guards`, `tests/sim/world`, `tests/e2e`, `tests/fixtures/oolite-reference`, `tools/oolite-reference`, `.github/workflows`, `/home/opencode/oolite-probes/repop-probe-src`, the Phase 26 planning directory.
**Files read:** 14 (partial reads for large files). Tracked check: all repository analogs are tracked source (none under a gitignored mirror); `tests/measure/ejection-staging.ts` and `steps/repop-anarchy.steps` confirmed with `git ls-files`.
**Pattern extraction date:** 2026-12-21

// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The AI-on populated soak with fights (Phase 23.1, plan 23.1-18; the folded
 * todo `2026-12-02-ai-on-populated-soak.md`, Phase 23 D-05, D-09 and D-28,
 * assumption A5): `npx vitest run --config vitest.measure.config.ts
 * tests/measure/soak.measure.ts`, run by hand on the remote test machine. A
 * measurement outside every gate.
 *
 * FROZEN HEADER. Everything in this comment and in the named constants below
 * it (the world, the run modes, the far point, the floors, the raise rule, the
 * budget, the destruction classes, their pass rules and the expected D-28
 * outcome) was committed before the first run and does not change after a
 * result (plan 23.1-18, R2-L4). `git log -p` of this file shows every later
 * edit. Five header edits are sanctioned, each in a header-only commit that
 * records its evidence in its message. The bias rule's: a biased reading run
 * raises `FAR_POINT_SCANNER_RANGES` by one, the commit recording the biased
 * run's numbers. The landing-wake rule's (quick task 261206-ft3, test-decision
 * consensus 3:0, 2026-12-06; PROJECT.md Key Decisions "Soak wake check and
 * landing ships (quick task 261206-ft3)"): the pending-wake check below exempts
 * a ship landing with its wake cancelled, as Oolite cancels it, and judges that
 * ship at the end of the run instead. The launch-wake rule's (quick task
 * 261209-ode, test-decision consensus 3:0, 2026-12-09; PROJECT.md Key Decisions
 * "Soak wake check and station launches (quick task 261209-ode)"): the
 * pending-wake check below exempts a ship the main station launched while it is
 * still in its launch pause, as Oolite runs no AI for a launching ship, and
 * judges it by the ordinary rule from its launch end on. The contact-class
 * rule's (Phase 29, test-decision consensus 3:0, 2026-12-16; PROJECT.md Key
 * Decisions "Soak class for contact with the planet or the sun (Phase 29)"):
 * the destruction classes below gain class 6, a ship that the contact with the
 * planet or the sun destroyed, as Oolite destroys it, and a ship destroyed by
 * the planet while it lands there fails the run. The dodging-lander rule's
 * (Phase 29 D-01a, test-decision consensus 3:0, 2026-12-16; the same PROJECT.md
 * row): that failure also covers a ship that only broke off its landing to dodge
 * another body, as the planet now spares it too.
 *
 * The world. The largest anarchy: galaxy-0 system 166 at lifecycle epoch 2
 * (`g0-s166`, government 0, the census peak of 134 ships), the Node twin of a
 * `?test=1&ai=1` session (`tests/helpers/ai-world.ts`) with traffic and the
 * fire stand-in (`aiWorldTwin({ fire: true })`: the priority `fire` param on
 * every priority ship, armed or not, the A3 rule, at the build and after every
 * step). Every run flies `SOAK_STEPS` steps (60 simulated minutes) with its
 * own loop, not `runTwin` (which throws on a dead player). The 30/60/144 Hz
 * cadence check of the todo is not here: it lives in the short gated fight
 * twin, `tests/sim/ai/scenarios/fight-twin.scenario.test.ts` (R1-L6); the
 * soak steps at one cadence.
 *
 * Run modes (R2-M4, R3-M6).
 *
 * (a) Two reading runs. Right after the twin is built, before the first step,
 *     the player is put at rest at `FAR_POINT` with `placePlayerNear(twin,
 *     FAR_POINT, 0)` (a test-harness write), with no parking and no
 *     `twin.combat` restore. `FAR_POINT` is computed from the system's
 *     geometry: with positions relative to the witchpoint (the origin), it is
 *     `FAR_POINT_SCANNER_RANGES` (4) x `SCANNER_RANGE` (25,600 m,
 *     src/sim/ai/priority/helpers.ts:76; 102,400 m) along the unit normal of
 *     the plane through the witchpoint, the planet and the sun (the
 *     normalised cross product of the planet and sun positions; +y when they
 *     are collinear with the origin), so it lies off every lane in that plane.
 *     Before the first step the soak computes seven distances and throws
 *     unless each exceeds `FAR_POINT_MIN_SCANNER_RANGES` (3) x `SCANNER_RANGE`
 *     (76,800 m): to the witchpoint, the main station, the planet and the sun
 *     (centre distance less the radius for the planet and the sun), and to the
 *     witchpoint-planet, witchpoint-sun and planet-sun segments. Oolite's
 *     patrols fly to the planet, the witchpoint and the sun
 *     (oolite-priorityai.js:6489-6522) and its pirates lurk on the three lanes
 *     (LANE_WP, LANE_PS, LANE_WS, :4589-4597). The seven distances are
 *     printed. A player at rest 100 km off the plane never reaches the nav
 *     buoy (Pitfall 8 needs a moving idle player), so the readings start at
 *     tick 0. These two runs give the live-entity peak (D-05), the mean and
 *     p99 `stepSim` cost (A5, against the 23-30 baseline of 0.938 mean and
 *     1.610 p99 ms) and the correctness checks, and their final world hashes
 *     must be equal. A reading run fails as BIASED if any ship ever has the
 *     player as its target or one of its defense targets, or any `shipHit`
 *     targets `PLAYER_ID`; a biased run is not a reading (see the sanctioned
 *     header edit above).
 *
 * (b) One listener run. The player carries `LISTENER_CARGO` (a pirate victim,
 *     oolite-priorityai.js:2295-2304), parks (`parkPlayer`), and right after
 *     the parking manoeuvre (a fixed tick) is placed `LISTENER_METRES` from
 *     the lowest-id live ship that leads a group and has a pirate role
 *     (inside scanner range). Before every step its energy and both shields
 *     are restored to full through `twin.combat` (R1-M2), so it stays
 *     targetable and alive except for a blow lethal within one step. A
 *     `playerDestroyed` ends the run at its tick; the run then counts over the
 *     ticks flown and records the death's attacker chain. It gives the comms
 *     to the player (`commsMessage` events) per simulated minute and the most
 *     within any 4.5 s window (`FLOOD_WINDOW_TICKS`, D-09), who sent them, and
 *     the comms floor: at least `COMMS_FLOOR` (1) message to the listener,
 *     zero fails the run as vacuous. Its peak and cost are recorded but never
 *     judged (the undying listener holds a pirate pack). More than
 *     `FLOOD_MESSAGES` (10) messages within one 4.5 s window is a flood: the
 *     10-row message area cannot show them, and the plan stops at its Task 4
 *     owner checkpoint (D-09 allows no cap of Wegolite's own without the
 *     owner).
 *
 * Every run, reading or listener, runs the correctness checks and the
 * destruction classes, and needs at least `DESTRUCTION_FLOOR` (1)
 * `shipDestroyed` (zero fails the run as vacuous, R2-L6).
 *
 * The correctness checks (the todo's Solution; RESEARCH Q5), each a pass rule:
 * - no `aiFaulted` of any site;
 * - `World.aiDropped` at most `AI_DROPPED_BOUND` (0) at the end, recorded;
 * - repairs 0: the sum of `entity.repairs` over the live entities stays 0;
 * - the player alive at the end, or (listener run only) the run ended at a
 *   recorded `playerDestroyed`; a reading run with a dead player is biased;
 * - no non-finite position, drift velocity or speed on any live entity after
 *   any step;
 * - every live AI has a pending wake after every step: its next think tick,
 *   or its reconsider wake when set and earlier, lies in `tick..MAX_AI_TICK`
 *   exclusive of `MAX_AI_TICK` (a priority AI sets `nextThinkTick` to
 *   `MAX_AI_TICK` after each think and lives on its `wakeTick`; one with no
 *   wake is asleep forever). The first exemption (the sanctioned landing-wake
 *   edit above): a landing ship, in the native `LAND_ON_PLANET` behaviour or
 *   in `AVOID_COLLISION` with `LAND_ON_PLANET` as its saved behaviour (a
 *   lander's collision avoidance, which `resumePostProximityAlert` returns to
 *   the landing; src/sim/npc/behaviours/land.ts, src/sim/npc/avoid.ts), whose
 *   wake is cancelled (`wakeTick` 0 and `nextThinkTick` `MAX_AI_TICK`) is not
 *   asleep while it stays so, because Oolite's `behaviourLandOnPlanet`
 *   cancels the wake for good (oolite-priorityai.js:3388-3395; ported in
 *   src/sim/ai/priority/behaviours-pirate.ts and responses.ts) and the
 *   landing ends in a retire. Every exempted ship is recorded, uncapped,
 *   with its spec key, its first and last exempted tick and its tick count,
 *   and reported as a reading (the durations and the count). At the end of
 *   the run each one must have left through `retireShip(..., "landed")` or
 *   a recorded `shipDestroyed`; one still live is a violation of this
 *   check, except a landing still in progress when the listener run ended
 *   early at a `playerDestroyed`. A ship that leaves `LAND_ON_PLANET` with
 *   no wake is an ordinary violation. No time bound applies to a landing.
 *   Known blind spots, so a later failure is not misread: a landing that
 *   starts in the last ~1300 ticks of a full run is still live at its end
 *   and is reported (the vote's recorded dissent); a ship that starts its
 *   landing near the sun backs towards the main planet, as in Oolite, and
 *   can still be live at the end; and the listener run's death excuse can
 *   hide a stuck lander there, which the reading runs still catch. Read the
 *   landing record before calling such a report a defect. The second exemption
 *   (the sanctioned launch-wake edit above): a ship the main station launched
 *   that is still in its launch pause, its AI's launch end (`launchEndTick`,
 *   src/sim/ai/priority/state.ts; the port of Oolite's `STATUS_LAUNCHING` and
 *   `launch_delay`, DockEntity.m:844-849) set and later than the step's tick,
 *   and its wake cancelled (`wakeTick` 0 and `nextThinkTick` `MAX_AI_TICK`, as
 *   `pausedAi` in src/sim/world/departure.ts leaves it), is not asleep while it
 *   stays so, because Oolite runs no AI for a launching ship: it withholds
 *   `aiStarted` while the ship launches (ShipEntity.m:2347-2350), and the
 *   launching branch of the update returns (:2355-2389) before the
 *   `aiScriptWakeTime` check (:2479-2482). Every exempted ship is recorded,
 *   uncapped, with its spec key, its launch tick (`spawnTick`), its launch end,
 *   its first and last exempted tick and its tick count, and reported as a
 *   reading. The exemption ends with the pause: on the step its launch end is
 *   reached, `endLaunches` (src/sim/world/departure.ts) clears the launch end,
 *   runs the start think and posts `shipLaunchedFromStation`, as Oolite's
 *   launch end sets the ship in flight, fires `aiStarted`, then
 *   `shipLaunchedFromStation` (ShipEntity.m:2356-2363); on that step the ship
 *   must hold a pending wake in `tick..MAX_AI_TICK`, else it is an ordinary
 *   violation, and so is a ship whose launch end is reached but not cleared. A
 *   ship that leaves the world in its pause is judged by the removal accounting
 *   and the destruction classes as usual. No independent numeric bound applies:
 *   the launch end the launch recorded is the bound (376 ticks for the defence
 *   Viper 287 in the Arazaes reading, `g0-s92` at epoch 5,
 *   docs/PERFORMANCE.md). Known blind spots, so a later report is not misread:
 *   a ship launched in the last few hundred ticks of a run is still in its
 *   pause at the end, its launch end beyond the last step, and is reported, not
 *   judged; the listener run's early `playerDestroyed` excuses a ship still in
 *   its pause, as it excuses a lander; a ship in its pause answers no AI event,
 *   as in Oolite (no handler set before its start, `priorityOnEvent` in
 *   src/sim/ai/priority/engine.ts), so an attack on it draws no answer until
 *   its launch end; and a no-fight station kill of a ship in its pause is a
 *   class-4 kill outside 23.1-03's shape (it holds no docking stage) and goes
 *   to its own diagnosis. Read the launch record before calling such a report a
 *   defect;
 * - every AI ship that leaves the world is accounted for: its `entityRemoved`
 *   comes with its `shipDestroyed` in that step or with a `retireShip` call
 *   that removed it in that step (its reason recorded through a wrapper of
 *   `src/sim/world/retire.ts`), and every ship retired as `jumped` has its
 *   `shipJumpedOut` event in that step;
 * - at least one `shipDestroyed` in the run, each in exactly one class below,
 *   with its class's pass rule holding.
 *
 * Destruction classes (D-28; R1-M3, R1-M4; RESEARCH Q5: with pirates firing in
 * an anarchy, unstaged kills are correct, so the todo's "no `shipDestroyed`
 * without a staged fight" becomes this attacker-chain check). The attacker is
 * read from the `killer` field of each `shipDestroyed`, which `killShip` keeps
 * (`creditOf`, src/sim/world/kill.ts) for the player or a ship that was live
 * when the tick's kills began, else `NO_ENTITY`. When `killer` is `NO_ENTITY`
 * the chain continues through the victim's lethal `shipHit`: the last
 * `shipHit` whose `target` is the victim before its `shipDestroyed` in that
 * step's events (`applyLedger` skips every record on an already doomed target,
 * src/sim/combat/ledger.ts:333, so that hit is the lethal record, and its
 * `source` is the record's own, never normalised). The station is no store
 * ship, so `creditedKiller` credits nobody for its band scrape or contact
 * (src/sim/combat/collide.ts:720-724): a station kill carries `killer`
 * `NO_ENTITY` and a lethal source `MAIN_STATION_ID`. Ids are never reused
 * within a world, so the soak records each id's store kind once, when it
 * first appears live, and a source that died or left in the kill's tick still
 * resolves. Per ship it also keeps the tick and source of its latest
 * `shipHit` from a ship or the player; the latest tick at which each other
 * ship was its target or one of its defense targets (sampled every tick from
 * `nav.targetId` and the priority `def` param; a map per ship whose entries
 * older than `EVIDENCE_TICKS` are pruned once per simulated second and whose
 * map is dropped when the ship leaves, so memory is O(ships x recent
 * targets)); the tick of its latest `laserFired` as shooter; and its energy
 * once per simulated second over the last 30 s (a ring of `ENERGY_SAMPLES`).
 * Each `shipDestroyed` lands in exactly one class, tested in this order:
 * - 1  credited attacker: `killer` is the player or a ship, split by
 *      hostility evidence (the victim was the killer's target or one of its
 *      defense targets at some tick within the last `EVIDENCE_TICKS`, 3600
 *      ticks = 30 s, or the killer fired a shot within them):
 *      1a with that evidence; 1b without it (for example a ram between
 *      non-hostile ships), its own class;
 * - 2  attacker whose credit was lost: `killer` is `NO_ENTITY` and the lethal
 *      source is a ship no longer live when the damage was applied (departed
 *      in that tick); a killer destroyed in the same pass keeps its credit
 *      since plan 25-01 (D11) and is class 1;
 * - 3  contact in a fight: the lethal source is a body that credits nobody
 *      (the main station, a buoy, a pod or a plate) and the victim took a
 *      `shipHit` from a ship or the player within its last 3600 ticks, the
 *      attacker being the latest such source;
 * - 4  the D-28 class: the lethal source is `MAIN_STATION_ID` and the victim
 *      took no such hit in those 3600 ticks (a station-caused kill with no
 *      fight);
 * - 6  contact with the planet or the sun (the sanctioned contact-class edit
 *      above; tested after 4 and before 5): `killer` is `NO_ENTITY`, no
 *      `shipHit` of that step was lethal, and the contact pass
 *      (`stellarContacts`, src/sim/combat/stellar.ts) returned a record for
 *      the victim in that step. The ledger destroys such a ship with no
 *      `shipHit` and no credit. The record is the pass's own, read through a
 *      wrapper, never a distance: without one the kill is class 5, also right
 *      beside the planet. A `shipHit` of that step from another ship or the
 *      player that left `killer` at `NO_ENTITY` and is not class 2 was not
 *      lethal (a lethal one is credited), so it does not stand in the way. A
 *      ship that an earlier lethal hit of the step killed keeps its class, as
 *      the ledger gives the earlier record the kill. Known blind spot, so a
 *      later report is not misread: a hit by a body that credits nobody (the
 *      main station, a buoy, a pod or a plate) in the step of the contact
 *      counts as the lethal one, so that kill stays in class 3, 4 or 5;
 * - 5  unattributed: every other kill (a no-fight contact with a buoy, a pod
 *      or a plate, a kill with no lethal record, a self-sourced record).
 * Pass rules:
 * - 1a passes.
 * - 1b is listed per kill (killer and victim spec keys, the lethal source
 *   kind, the relative speed, both behaviours, the 30 s target and fire
 *   history) and passes only when each listed kill is a faithful Oolite
 *   mechanism named in its SUMMARY line (for example a ship-to-ship collision,
 *   which Oolite's collideWithShip credits); any other 1b kill goes to the
 *   standing test-decision consensus with that evidence, as class 5 does.
 * - 2 and 3 pass (the attacker chain holds); their attackers' spec keys are
 *   reported.
 * - 4 is judged by 23.1-03's recorded outcome, `D28_OUTCOME`: "D-28 outcome:
 *   owner keep-divergence (2026-12-05); WORLD-13 placed in v2.5"
 *   (23.1-03-SUMMARY.md). Each class-4 kill is counted as explained by that
 *   outcome when it matches 23.1-03's baseline shape (the victim held docking
 *   stage 8 or 9, `D28_STAGES`, at the kill) and is recorded with its distance
 *   from the station centre, its speed and its behaviour beside 23.1-03's
 *   numbers (515.8-583.7 m, 96-299 m/s, AVOID_COLLISION or
 *   FLY_TO_DESTINATION, 3 in 31 final approaches over 45.2 minutes). A
 *   class-4 kill outside that shape is not explained by the outcome and goes,
 *   with its record, to its own diagnosis (the consensus, as class 5).
 * - 5 is 0 in every run. A non-zero class 5 does not pass by itself and is
 *   never reclassified: each class-5 kill is recorded with its lethal source
 *   kind, the victim's pose (position, speed, behaviour, distance to the
 *   station centre) and its energy history over the last 30 s, and goes to
 *   the standing test-decision consensus for "faithful" or "bug"; "faithful"
 *   kills are listed with the vote in the SUMMARY and the run passes; any
 *   "bug" stops the plan for a fix.
 * - 6 is counted and listed and is not held to 0: Oolite destroys a ship that
 *   touches a body at once (ShipEntity.m:11003-11010), a follower of a ship
 *   that has just landed among them (Phase 29 D-02; measured in both games,
 *   29-SOAK-DIAGNOSIS.md). Each kill is recorded with the body, the victim's
 *   pose and energy history as for class 5, its behaviour at the contact, and
 *   the saved behaviour when that is AVOID_COLLISION. A ship whose behaviour at
 *   the contact is LAND_ON_PLANET, or AVOID_COLLISION with LAND_ON_PLANET
 *   saved, and which the planet destroyed is a failure: 0 in every run (D-01,
 *   D-01a). The sun may destroy a lander.
 * The soak reports the count of every class (1a, 1b, 2, 3, 4, 5, 6) and, for
 * classes 1 to 3, each attacker's spec key. Its own assertions cover what it
 * can judge alone (the checks, the floors, the bias, the equal hashes, class
 * 5 at 0, no lander destroyed by the planet and class 4 inside the D-28
 * shape); the 1b judgement and any
 * consensus vote are recorded in the SUMMARY.
 *
 * Readings for 23.1-19 (R1-M5), stated here before the run:
 * - the D-05 raise rule, `RAISE_PEAK_ENTITIES = 200`: a peak of 200 or more
 *   live entities (`world.store.live.length`) in either reading run sends
 *   23.1-19 to measure at 512;
 * - the per-tick budget, `STEP_P99_BUDGET_MS = 8.3`: the p99 `stepSim` of the
 *   reading runs on the remote, two steps within one 16.7 ms frame at 60 Hz.
 *   8.3 is half the frame (1000 / 60 / 2 = 8.33 ms, or 16.7 / 2 = 8.35 ms)
 *   rounded down to one decimal: a floor, never looser than half a frame.
 * `stepSim` is timed through a wrapper of `src/sim/sim.js` (no behaviour
 * change), so the soak's own bookkeeping is outside the reading.
 */

import { assert, describe, expect, it, vi } from "vitest";

import { SCANNER_RANGE } from "../../src/sim/ai/priority/helpers.js";
import {
  defenseTargets,
  dockInstruction,
  launchEndTick,
} from "../../src/sim/ai/priority/state.js";
import { MAX_AI_TICK, TICKS_PER_SECOND } from "../../src/sim/ai/time.js";
import {
  BASELINE_SHIELD_LEVEL,
  COBRA_MAX_ENERGY,
} from "../../src/sim/combat/constants.js";
import type { Cargo } from "../../src/sim/economy/cargo.js";
import type { SimEvent } from "../../src/sim/events.js";
import {
  add,
  cross,
  dot,
  length,
  scale,
  sub,
  vec,
} from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";
import { shipVelocity } from "../../src/sim/world/drift.js";
import type { Entity } from "../../src/sim/world/entity.js";
import {
  FIRST_DYNAMIC_ID,
  MAIN_STATION_ID,
  NO_ENTITY,
  PLANET_ID,
  PLAYER_ID,
  SUN_ID,
} from "../../src/sim/world/ids.js";
import type { EntityId } from "../../src/sim/world/ids.js";
import type { SystemLayout } from "../../src/sim/world/layout.js";
import { hashWorld } from "../../src/sim/world/serialize.js";
import type { World } from "../../src/sim/world/world.js";
import {
  aiWorldTwin,
  parkPlayer,
  placePlayerNear,
} from "../helpers/ai-world.js";
import type { AiWorldTwin } from "../helpers/ai-world.js";

// The frozen constants (see the header).

/** The largest anarchy: galaxy-0 system 166 at lifecycle epoch 2. */
const SYSTEM_ID = "g0-s166";
const EPOCH = 2;

/** Steps per run: 60 simulated minutes. */
const SOAK_STEPS = 60 * 60 * TICKS_PER_SECOND;

/** `FAR_POINT` lies this many scanner ranges off the witchpoint-planet-sun plane. */
const FAR_POINT_SCANNER_RANGES = 4;

/** Each of the seven `FAR_POINT` distances must exceed this many scanner ranges. */
const FAR_POINT_MIN_SCANNER_RANGES = 3;

/** The listener's hold: a pirate victim. */
const LISTENER_CARGO: Cargo = { food: 20 };

/** The listener rests this far from the lowest-id pirate leader, inside scanner range. */
const LISTENER_METRES = 8_000;

/** The hostility-evidence and fight-contact window: 30 simulated seconds. */
const EVIDENCE_TICKS = 30 * TICKS_PER_SECOND;

/** Energy samples per ship: one per simulated second over the last 30 s. */
const ENERGY_SAMPLES = 30;

/** The D-09 display window: 4.5 simulated seconds. */
const FLOOD_WINDOW_TICKS = 4.5 * TICKS_PER_SECOND;

/** More messages than this within one display window is a flood (the 10-row area). */
const FLOOD_MESSAGES = 10;

/** The listener run's comms floor. */
const COMMS_FLOOR = 1;

/** Every run's destruction floor. */
const DESTRUCTION_FLOOR = 1;

/** The most AI events a run may drop. */
const AI_DROPPED_BOUND = 0;

/** D-05: a peak at or above this in either reading run sends 23.1-19 to measure at 512. */
const RAISE_PEAK_ENTITIES = 200;

/** A5: the p99 `stepSim` budget of the reading runs on the remote, in ms. */
const STEP_P99_BUDGET_MS = 8.3;

/** 23.1-03's recorded D-28 outcome. */
const D28_OUTCOME = "keep-divergence";

/** The docking stages 23.1-03's class-4 baseline victims held. */
const D28_STAGES: ReadonlySet<number> = new Set([8, 9]);

// The wrappers: `stepSim` timed, `retireShip` and `stellarContacts` recorded.
// No behaviour change.

const timing = vi.hoisted(() => ({ lastMs: 0 }));

const retirements = vi.hoisted(
  () => [] as { readonly id: number; readonly reason: string }[],
);

/** The contact pass's records on the store's entities, since the last step observed. */
const contacts = vi.hoisted(() => [] as StellarContact[]);

vi.mock("../../src/sim/sim.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/sim/sim.js")>();
  return {
    ...actual,
    stepSim: (...args: Parameters<typeof actual.stepSim>) => {
      const start = performance.now();
      try {
        return actual.stepSim(...args);
      } finally {
        timing.lastMs = performance.now() - start;
      }
    },
  };
});

vi.mock("../../src/sim/world/retire.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/sim/world/retire.js")>();
  return {
    ...actual,
    retireShip: (...args: Parameters<typeof actual.retireShip>) => {
      const removed = actual.retireShip(...args);
      if (removed) retirements.push({ id: args[1], reason: args[2] });
      return removed;
    },
  };
});

vi.mock("../../src/sim/combat/stellar.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/sim/combat/stellar.js")>();
  return {
    ...actual,
    stellarContacts: (...args: Parameters<typeof actual.stellarContacts>) => {
      const records = actual.stellarContacts(...args);
      for (const { target, source } of records) {
        const entity = args[0]?.store.get(target);
        // The player is no entity of the store and no `shipDestroyed`.
        if (entity === undefined) continue;
        contacts.push({
          target,
          source,
          behaviour: entity.nav.behaviour,
          savedBehaviour: entity.steer.saved?.behaviour ?? null,
        });
      }
      return records;
    },
  };
});

// The runs.

/** The reading runs' final hashes, compared by the second. */
const readingHashes: string[] = [];

describe("the AI-on populated soak with fights (D-05, D-09, D-28, A5)", () => {
  it("reading run 1: out of the player's reach", () => {
    const report = readingRun(1);
    readingHashes.push(report.finalHash);
    assertRun(report);
    assertReading(report);
  });

  it("reading run 2: the same world again, equal final hash", () => {
    const report = readingRun(2);
    readingHashes.push(report.finalHash);
    assertRun(report);
    assertReading(report);
    expect(readingHashes).toHaveLength(2);
    expect(readingHashes[1]).toBe(readingHashes[0]);
  });

  it("listener run: the undying listener near the lowest-id pirate leader", () => {
    const report = listenerRun();
    assertRun(report);
    const comms = report.comms;
    if (comms === undefined) throw new Error("the listener run has no comms");
    expect(comms.total).toBeGreaterThanOrEqual(COMMS_FLOOR);
    // A flood is a recorded owner question (Task 4), never a soak failure.
    console.log(
      `SOAK-FLOOD ${comms.maxInWindow > FLOOD_MESSAGES ? "FLOOD" : "no flood"}: at most ${String(comms.maxInWindow)} messages within ${String(FLOOD_WINDOW_TICKS)} ticks (threshold more than ${String(FLOOD_MESSAGES)})`,
    );
  });
});

// The pending-wake check against the header's rule, on the ticks the 25-15
// Arazaes measurement recorded for the defence Viper 287 (docs/PERFORMANCE.md).
describe("the pending-wake check (header): its two exemptions", () => {
  /** The station launched ship 287 at this tick. */
  const LAUNCH_TICK = 196_815;
  /** Ship 287's launch end. */
  const LAUNCH_END = 197_191;
  /** The wake ship 287's start think set on its launch-end step. */
  const START_WAKE = 197_205;

  it("should exempt a ship in its launch pause with its wake cancelled", () => {
    // Arrange: launched, the launch end ahead, the wake cancelled
    const paused: WakeFacts = {
      wakeTick: 0,
      nextThinkTick: MAX_AI_TICK,
      launchEnd: LAUNCH_END,
      landing: false,
    };

    // Act
    const atLaunch = wakeVerdict(paused, LAUNCH_TICK);
    const lastPausedStep = wakeVerdict(paused, LAUNCH_END - 1);

    // Assert
    expect(atLaunch).toBe("launchPause");
    expect(lastPausedStep).toBe("launchPause");
  });

  it("should pass a ship whose start think set a wake on its launch-end step", () => {
    // Arrange: the launch end cleared, the start think's wake set
    const started: WakeFacts = {
      wakeTick: START_WAKE,
      nextThinkTick: MAX_AI_TICK,
      launchEnd: 0,
      landing: false,
    };

    // Act
    const verdict = wakeVerdict(started, LAUNCH_END);

    // Assert
    expect(verdict).toBe("pending");
  });

  it("should report asleep a ship with no wake or an uncleared launch end on its launch-end step", () => {
    // Arrange: cleared with no wake; reached but not cleared
    const noWake: WakeFacts = {
      wakeTick: 0,
      nextThinkTick: MAX_AI_TICK,
      launchEnd: 0,
      landing: false,
    };
    const notCleared: WakeFacts = { ...noWake, launchEnd: LAUNCH_END };

    // Act
    const noWakeVerdict = wakeVerdict(noWake, LAUNCH_END);
    const notClearedVerdict = wakeVerdict(notCleared, LAUNCH_END);

    // Assert
    expect(noWakeVerdict).toBe("asleep");
    expect(notClearedVerdict).toBe("asleep");
  });

  it("should not let a launch end ahead excuse a stale think", () => {
    // Arrange: the launch end ahead, no wake, a next think already past
    const stale: WakeFacts = {
      wakeTick: 0,
      nextThinkTick: 196_000,
      launchEnd: LAUNCH_END,
      landing: false,
    };

    // Act
    const verdict = wakeVerdict(stale, LAUNCH_TICK);

    // Assert
    expect(verdict).toBe("asleep");
  });

  it("should keep the landing exemption as before", () => {
    // Arrange: a cancelled wake and no launch end, landing or not
    const lander: WakeFacts = {
      wakeTick: 0,
      nextThinkTick: MAX_AI_TICK,
      launchEnd: 0,
      landing: true,
    };
    const notLanding: WakeFacts = { ...lander, landing: false };

    // Act
    const landerVerdict = wakeVerdict(lander, LAUNCH_TICK);
    const notLandingVerdict = wakeVerdict(notLanding, LAUNCH_TICK);

    // Assert
    expect(landerVerdict).toBe("landing");
    expect(notLandingVerdict).toBe("asleep");
  });

  it("should keep a pending wake in the launch pause and test the landing first", () => {
    // Arrange: a pending wake while the launch end is ahead; a lander whose
    // launch end is also ahead
    const waking: WakeFacts = {
      wakeTick: 197_000,
      nextThinkTick: MAX_AI_TICK,
      launchEnd: LAUNCH_END,
      landing: false,
    };
    const landingInPause: WakeFacts = {
      wakeTick: 0,
      nextThinkTick: MAX_AI_TICK,
      launchEnd: LAUNCH_END,
      landing: true,
    };

    // Act
    const wakingVerdict = wakeVerdict(waking, LAUNCH_TICK);
    const landingVerdict = wakeVerdict(landingInPause, LAUNCH_TICK);

    // Assert
    expect(wakingVerdict).toBe("pending");
    expect(landingVerdict).toBe("landing");
  });
});

// The destruction classes against the header's contact-class rule. The first two
// cases drive the real contact pass; the others hand the monitor a step's
// events and contact records, for kills the pass and the ledger cannot be made
// to give on demand.
describe("the destruction classes (header): contact with the planet or the sun", () => {
  it("should put a follower the planet destroyed in class 6 and pass the run", () => {
    // Arrange
    const { twin, monitor, victim } = contactScene();
    touch(victim, twin.layout.planet);
    victim.nav.behaviour = "FLY_TO_DESTINATION";

    // Act
    monitor.step();
    const report = monitor.finish();

    // Assert
    expect(report.classes).toEqual({ ...NO_KILLS, "6": 1 });
    expect(report.kills).toEqual([
      expect.objectContaining({
        victim: victim.id,
        cls: "6",
        lethalSource: PLANET_ID,
        lethalSourceKind: "planet",
      }),
    ]);
    expect(report.kills[0]?.detail).toMatchObject({
      victimPose: { position: victim.position },
      contact: { behaviour: "FLY_TO_DESTINATION", savedBehaviour: null },
    });
    expect(() => {
      assertRun(report);
    }).not.toThrow();
  });

  it("should put a lander the sun destroyed in class 6 and pass the run", () => {
    // Arrange
    const { twin, monitor, victim } = contactScene();
    touch(victim, twin.layout.sun);
    victim.nav.behaviour = "LAND_ON_PLANET";

    // Act
    monitor.step();
    const report = monitor.finish();

    // Assert
    expect(report.classes).toEqual({ ...NO_KILLS, "6": 1 });
    expect(report.kills[0]).toMatchObject({
      lethalSourceKind: "sun",
      detail: { contact: { behaviour: "LAND_ON_PLANET" } },
    });
    expect(() => {
      assertRun(report);
    }).not.toThrow();
  });

  it("should fail the run when the planet destroyed a ship landing on it", () => {
    // Arrange
    const { monitor, victim } = contactScene();
    monitor.step();

    // Act
    contacts.push(contactOf(victim, { behaviour: "LAND_ON_PLANET" }));
    monitor.absorbUnmonitored([destroyed(victim)]);
    const report = monitor.finish();

    // Assert
    expect(report.classes).toEqual({ ...NO_KILLS, "6": 1 });
    expect(report.landersHitPlanet).toHaveLength(1);
    expect(() => {
      assertRun(report);
    }).toThrow();
  });

  it.each<[verdict: string, source: EntityId, hitPlanet: number]>([
    ["fail the run at the planet", PLANET_ID, 1],
    ["pass the run at the sun", SUN_ID, 0],
  ])(
    "should show the saved landing of a ship destroyed while avoiding a collision, and %s",
    (_verdict, source, hitPlanet) => {
      // Arrange
      const { monitor, victim } = contactScene();
      monitor.step();

      // Act
      contacts.push(
        contactOf(victim, {
          source,
          behaviour: "AVOID_COLLISION",
          savedBehaviour: "LAND_ON_PLANET",
        }),
      );
      monitor.absorbUnmonitored([destroyed(victim)]);
      const report = monitor.finish();

      // Assert
      expect(report.kills[0]).toMatchObject({
        cls: "6",
        detail: {
          contact: {
            behaviour: "AVOID_COLLISION",
            savedBehaviour: "LAND_ON_PLANET",
          },
        },
      });
      expect(report.landersHitPlanet).toHaveLength(hitPlanet);
      const judge = expect(() => {
        assertRun(report);
      });
      if (hitPlanet > 0) judge.toThrow();
      else judge.not.toThrow();
    },
  );

  it("should keep a kill with no contact record in class 5 right beside the planet, and fail the run", () => {
    // Arrange
    const { twin, monitor, victim } = contactScene();
    monitor.step();
    touch(victim, twin.layout.planet);

    // Act: another ship's record does not count for this one
    contacts.push(contactOf(victim, { target: victim.id + 1 }));
    monitor.absorbUnmonitored([destroyed(victim)]);
    const report = monitor.finish();

    // Assert
    expect(report.classes).toEqual({ ...NO_KILLS, "5": 1 });
    expect(() => {
      assertRun(report);
    }).toThrow();
  });

  it("should not carry a contact record into a later step", () => {
    // Arrange
    const { monitor, victim } = contactScene();
    contacts.push(contactOf(victim));
    monitor.absorbUnmonitored([]);

    // Act
    monitor.absorbUnmonitored([destroyed(victim)]);
    const report = monitor.finish();

    // Assert
    expect(report.classes).toEqual({ ...NO_KILLS, "5": 1 });
  });

  it("should keep the class of an earlier lethal hit in the step of the contact", () => {
    // Arrange: credited to a ship; the station's lethal hit, which credits nobody
    const credited = contactScene();
    const byStation = contactScene();

    // Act
    contacts.push(contactOf(credited.victim));
    credited.monitor.absorbUnmonitored([
      hit(credited.victim, credited.other.id),
      destroyed(credited.victim, credited.other.id),
    ]);
    const creditedReport = credited.monitor.finish();
    contacts.push(contactOf(byStation.victim));
    byStation.monitor.absorbUnmonitored([
      hit(byStation.victim, MAIN_STATION_ID),
      destroyed(byStation.victim),
    ]);
    const stationReport = byStation.monitor.finish();

    // Assert
    expect(creditedReport.classes).toEqual({ ...NO_KILLS, "1b": 1 });
    expect(stationReport.classes).toEqual({ ...NO_KILLS, "4": 1 });
  });

  it("should put a ship in class 6 when a live ship's hit of that step was not lethal", () => {
    // Arrange
    const { monitor, victim, other } = contactScene();

    // Act: the ledger credits a lethal hit of a live ship, and here it did not
    contacts.push(contactOf(victim));
    monitor.absorbUnmonitored([hit(victim, other.id), destroyed(victim)]);
    const report = monitor.finish();

    // Assert
    expect(report.classes).toEqual({ ...NO_KILLS, "6": 1 });
    expect(report.kills[0]?.lethalSourceKind).toBe("planet");
  });
});

/** The class counts of a run with no kill. */
const NO_KILLS: RunReport["classes"] = {
  "1a": 0,
  "1b": 0,
  "2": 0,
  "3": 0,
  "4": 0,
  "5": 0,
  "6": 0,
};

/** A monitor over a fresh populated world, and two of its live AI ships. */
function contactScene(): {
  readonly twin: AiWorldTwin;
  readonly monitor: SoakMonitor;
  readonly victim: Entity;
  readonly other: Entity;
} {
  const twin = aiWorldTwin();
  const [victim, other] = twin.world.store.live.filter(
    (entity) => entity.kind === "ship" && entity.ai !== null,
  );
  assert(victim !== undefined && other !== undefined, "two live AI ships");
  return {
    twin,
    monitor: new SoakMonitor(twin, "class self-test", false),
    victim,
    other,
  };
}

/** Put a ship on a body's surface, its centre just outside: a contact. */
function touch(ship: Entity, body: SystemLayout["planet"]): void {
  ship.position = add(body.position, vec(0, body.radius + ship.radius / 2, 0));
}

/** A contact record of the planet on `ship`, unless `facts` say otherwise. */
function contactOf(
  ship: Entity,
  facts: Partial<StellarContact> = {},
): StellarContact {
  return {
    target: ship.id,
    source: PLANET_ID,
    behaviour: "FLY_TO_DESTINATION",
    savedBehaviour: null,
    ...facts,
  };
}

function destroyed(ship: Entity, killer: EntityId = NO_ENTITY): SimEvent {
  return {
    kind: "shipDestroyed",
    id: ship.id,
    position: ship.position,
    radius: ship.radius,
    specKey: ship.specKey,
    killer,
    velocity: shipVelocity(ship),
  };
}

function hit(ship: Entity, source: EntityId): SimEvent {
  return { kind: "shipHit", target: ship.id, source, amount: 1, shield: false };
}

// Since plan 23.1-20 the header's fire stand-in is native: `createPriorityAi`
// writes the priority `fire` param on every priority ship at its creation (the
// same A3 rule), so the twin needs no `fire` option.

/** A reading run: the player at rest at `FAR_POINT` before the first step. */
function readingRun(index: number): RunReport {
  const twin = aiWorldTwin({ systemId: SYSTEM_ID, epoch: EPOCH });
  const far = farPoint(twin.layout);
  console.log(
    `SOAK-FAR-POINT run ${String(index)}: ${JSON.stringify(far.point)} distances ${JSON.stringify(far.distances)}`,
  );
  placePlayerNear(twin, far.point, 0);
  const monitor = new SoakMonitor(twin, `reading ${String(index)}`, false);
  for (let i = 0; i < SOAK_STEPS; i += 1) {
    monitor.step();
    if (twin.state.mode === "dead") break;
  }
  return monitor.finish();
}

/** The listener run: parked, then placed near the lowest-id pirate leader, undying. */
function listenerRun(): RunReport {
  const twin = aiWorldTwin({
    systemId: SYSTEM_ID,
    epoch: EPOCH,
    playerCargo: LISTENER_CARGO,
  });
  const monitor = new SoakMonitor(twin, "listener", true);
  // The parking manoeuvre runs through the monitor too (restore included), so
  // its kills and comms count.
  const parked = parkPlayer(twin);
  monitor.absorbUnmonitored(parked);
  const leader = lowestPirateLeader(twin.world);
  placePlayerNear(twin, leader.position, LISTENER_METRES);
  console.log(
    `SOAK-LISTENER placed at tick ${String(twin.state.tick)} near ${String(leader.id)} (${leader.specKey}, ${leader.role ?? ""}), ${String(LISTENER_METRES)} m`,
  );
  for (let i = 0; i < SOAK_STEPS; i += 1) {
    monitor.step();
    if (twin.state.mode === "dead") break;
  }
  return monitor.finish();
}

// The far point.

interface FarPoint {
  readonly point: Vec3;
  readonly distances: Readonly<Record<string, number>>;
}

/**
 * `FAR_POINT`: `FAR_POINT_SCANNER_RANGES` x `SCANNER_RANGE` from the
 * witchpoint along the unit normal of the witchpoint-planet-sun plane; throws
 * unless each of the seven distances exceeds `FAR_POINT_MIN_SCANNER_RANGES` x
 * `SCANNER_RANGE`.
 */
function farPoint(layout: SystemLayout): FarPoint {
  const origin = layout.witchpoint.position;
  const planet = sub(layout.planet.position, origin);
  const sun = sub(layout.sun.position, origin);
  const normal = cross(planet, sun);
  const n = length(normal);
  const unit = n > 0 ? scale(normal, 1 / n) : vec(0, 1, 0);
  const point = add(
    origin,
    scale(unit, FAR_POINT_SCANNER_RANGES * SCANNER_RANGE),
  );
  const distances = {
    witchpoint: length(sub(point, origin)),
    station: length(sub(point, layout.station.position)),
    planet: length(sub(point, layout.planet.position)) - layout.planet.radius,
    sun: length(sub(point, layout.sun.position)) - layout.sun.radius,
    laneWitchpointPlanet: segmentDistance(
      point,
      origin,
      layout.planet.position,
    ),
    laneWitchpointSun: segmentDistance(point, origin, layout.sun.position),
    lanePlanetSun: segmentDistance(
      point,
      layout.planet.position,
      layout.sun.position,
    ),
  };
  const floor = FAR_POINT_MIN_SCANNER_RANGES * SCANNER_RANGE;
  for (const [name, distance] of Object.entries(distances)) {
    if (!(distance > floor)) {
      throw new Error(
        `FAR_POINT is ${String(distance)} m from ${name}, not more than ${String(floor)} m`,
      );
    }
  }
  return { point, distances };
}

/** The distance from `p` to the segment `a`-`b`. */
function segmentDistance(p: Vec3, a: Vec3, b: Vec3): number {
  const ab = sub(b, a);
  const span = dot(ab, ab);
  const t = span > 0 ? Math.min(1, Math.max(0, dot(sub(p, a), ab) / span)) : 0;
  return length(sub(p, add(a, scale(ab, t))));
}

/** The lowest-id live ship that leads a group and has a pirate role. */
function lowestPirateLeader(world: World): Entity {
  const leaders = world.groups
    .map((group) => world.store.get(group.leader))
    .filter(
      (ship): ship is Entity =>
        ship !== undefined &&
        !ship.dead &&
        ship.kind === "ship" &&
        (ship.role ?? "").startsWith("pirate"),
    )
    .sort((a, b) => a.id - b.id);
  const leader = leaders[0];
  if (leader === undefined) throw new Error("the world holds no pirate leader");
  return leader;
}

// The monitor.

/** What the soak records of an id when it first appears live. */
interface Seen {
  readonly kind: Entity["kind"];
  readonly specKey: string;
  readonly role: string;
  readonly hadAi: boolean;
}

type DestructionClass = "1a" | "1b" | "2" | "3" | "4" | "5" | "6";

type Behaviour = Entity["nav"]["behaviour"];

/** One record of the contact pass, with the victim's behaviour as the pass saw it. */
interface StellarContact {
  readonly target: EntityId;
  /** The body: `PLANET_ID` or `SUN_ID`. */
  readonly source: EntityId;
  readonly behaviour: Behaviour;
  readonly savedBehaviour: Behaviour | null;
}

/** One kill's record, printed for the classes that need a judgement. */
interface KillRecord {
  readonly tick: number;
  readonly victim: EntityId;
  readonly victimSpec: string;
  readonly victimRole: string;
  readonly cls: DestructionClass;
  readonly killer: EntityId;
  readonly killerSpec: string;
  readonly lethalSource: EntityId | null;
  readonly lethalSourceKind: string;
  /** For classes 1 to 3: the attacker's spec key. */
  readonly attackerSpec: string | null;
  readonly detail: Readonly<Record<string, unknown>>;
}

interface CommsReport {
  readonly total: number;
  readonly perMinute: number;
  readonly maxInWindow: number;
  readonly maxWindowStartTick: number;
  readonly bySender: Readonly<Record<string, number>>;
  readonly byKey: Readonly<Record<string, number>>;
}

interface RunReport {
  readonly label: string;
  readonly listener: boolean;
  readonly ticksFlown: number;
  readonly finalHash: string;
  readonly peakLive: number;
  readonly stepMeanMs: number;
  readonly stepP99Ms: number;
  readonly aiFaulted: number;
  readonly aiDropped: number;
  readonly repairsMax: number;
  readonly playerAlive: boolean;
  readonly playerDestroyed: {
    readonly tick: number;
    readonly cause: unknown;
    readonly chain: unknown;
  } | null;
  readonly nonFinite: readonly string[];
  readonly asleep: readonly string[];
  /** Every ship the landing-wake exemption covered (uncapped), a reading. */
  readonly landing: readonly LandingRecord[];
  /** Every ship the launch-wake exemption covered (uncapped), a reading. */
  readonly launches: readonly LaunchRecord[];
  readonly unaccounted: readonly string[];
  readonly retireReasons: Readonly<Record<string, number>>;
  readonly jumpedOut: number;
  readonly biasTargetTicks: number;
  readonly biasFirst: string | null;
  readonly playerHits: number;
  readonly destroyed: number;
  readonly classes: Readonly<Record<DestructionClass, number>>;
  readonly attackers: Readonly<Record<string, number>>;
  readonly kills: readonly KillRecord[];
  readonly d28OutsideShape: number;
  /** Every ship the planet destroyed while it was landing there (D-01, D-01a). */
  readonly landersHitPlanet: readonly string[];
  readonly comms: CommsReport | undefined;
}

/**
 * A ship the landing-wake exemption covered: in `LAND_ON_PLANET` with its wake
 * cancelled. `outcome` is how it left the world, or `null` while live.
 */
interface LandingRecord {
  readonly id: EntityId;
  readonly specKey: string;
  readonly first: number;
  last: number;
  ticks: number;
  outcome: "landed" | "destroyed" | null;
}

/**
 * A ship the launch-wake exemption covered: in its launch pause with its wake
 * cancelled. `outcome` is how its pause ended (the ordinary rule took it back,
 * or it left the world in its pause), or `null` while in its pause.
 */
interface LaunchRecord {
  readonly id: EntityId;
  readonly specKey: string;
  /** The launch tick (`entity.spawnTick`). */
  readonly launchTick: number;
  /** The AI's launch end when first exempted. */
  readonly launchEnd: number;
  readonly first: number;
  last: number;
  ticks: number;
  outcome:
    | {
        readonly kind: "released";
        readonly tick: number;
        readonly wakeTick: number;
        readonly nextThinkTick: number;
      }
    | { readonly kind: "left"; readonly tick: number }
    | null;
}

/**
 * What the pending-wake check (header, the pending-wake bullet) reads of one
 * live AI ship after a step.
 */
interface WakeFacts {
  readonly wakeTick: number;
  readonly nextThinkTick: number;
  /** The AI's launch end (`launchEndTick`), 0 for none. */
  readonly launchEnd: number;
  /** In `LAND_ON_PLANET`, or in `AVOID_COLLISION` saved from it. */
  readonly landing: boolean;
}

/**
 * The pending-wake check's verdict (header, the pending-wake bullet): a
 * pending wake, one of its two exemptions (the landing-wake and the
 * launch-wake rules), or asleep.
 */
type WakeVerdict = "pending" | "landing" | "launchPause" | "asleep";

/**
 * The pending-wake check of one ship at `tick` (header, the pending-wake
 * bullet): a cancelled wake (`wakeTick` 0 and `nextThinkTick` `MAX_AI_TICK`)
 * is exempt while the ship lands, and while its launch end lies after `tick`
 * (its launch pause); otherwise its next think tick, or its reconsider wake
 * when set and earlier, must lie in `tick..MAX_AI_TICK` exclusive of
 * `MAX_AI_TICK`.
 */
function wakeVerdict(facts: WakeFacts, tick: number): WakeVerdict {
  const cancelled = facts.wakeTick === 0 && facts.nextThinkTick === MAX_AI_TICK;
  if (cancelled && facts.landing) return "landing";
  if (cancelled && facts.launchEnd !== 0 && facts.launchEnd > tick) {
    return "launchPause";
  }
  const pending =
    facts.wakeTick > 0
      ? Math.min(facts.wakeTick, facts.nextThinkTick)
      : facts.nextThinkTick;
  return pending >= tick && pending < MAX_AI_TICK ? "pending" : "asleep";
}

/** A ring of the last `ENERGY_SAMPLES` energy samples. */
interface EnergyRing {
  readonly values: number[];
  next: number;
}

/** Keep the first few entries of a violation list. */
const KEEP = 20;

class SoakMonitor {
  private readonly seen = new Map<EntityId, Seen>();
  private readonly refs = new Map<EntityId, Entity>();
  private readonly hostileTicks = new Map<EntityId, Map<EntityId, number>>();
  private readonly lastShot = new Map<EntityId, number>();
  private readonly lastAttack = new Map<
    EntityId,
    { readonly tick: number; readonly source: EntityId }
  >();
  private readonly energy = new Map<EntityId, EnergyRing>();
  private readonly costs = new Float64Array(SOAK_STEPS);
  private steps = 0;
  private peakLive = 0;
  private aiFaulted = 0;
  private repairsMax = 0;
  private readonly nonFinite: string[] = [];
  private readonly asleep: string[] = [];
  private readonly landing = new Map<EntityId, LandingRecord>();
  private readonly launches = new Map<EntityId, LaunchRecord>();
  private readonly unaccounted: string[] = [];
  private readonly retireReasons: Record<string, number> = {};
  private jumpedOut = 0;
  private biasTargetTicks = 0;
  private biasFirst: string | null = null;
  private playerHits = 0;
  private readonly kills: KillRecord[] = [];
  private readonly classes: Record<DestructionClass, number> = {
    "1a": 0,
    "1b": 0,
    "2": 0,
    "3": 0,
    "4": 0,
    "5": 0,
    "6": 0,
  };
  private readonly attackers: Record<string, number> = {};
  private d28OutsideShape = 0;
  private readonly landersHitPlanet: string[] = [];
  private playerDestroyed: RunReport["playerDestroyed"] = null;
  private readonly commsTicks: number[] = [];
  private readonly commsBySender: Record<string, number> = {};
  private readonly commsByKey: Record<string, number> = {};
  private readonly startTick: number;

  constructor(
    private readonly twin: AiWorldTwin,
    private readonly label: string,
    private readonly listener: boolean,
  ) {
    this.startTick = twin.state.tick;
    retirements.length = 0;
    contacts.length = 0;
    this.note();
  }

  /**
   * Account for steps the monitor did not drive (the listener's parking): the
   * events are classified and counted, the costs are not recorded.
   */
  absorbUnmonitored(events: readonly SimEvent[]): void {
    this.note();
    this.observe(events, this.twin.state.tick);
  }

  /** One monitored step. */
  step(): void {
    const twin = this.twin;
    if (this.listener) {
      twin.combat.energy = COBRA_MAX_ENERGY;
      twin.combat.fwdShield = BASELINE_SHIELD_LEVEL;
      twin.combat.aftShield = BASELINE_SHIELD_LEVEL;
    }
    this.note();
    const events = twin.step();
    if (this.steps < this.costs.length) this.costs[this.steps] = timing.lastMs;
    this.steps += 1;
    this.observe(events, twin.state.tick);
  }

  /** Record every live id once and keep its object (its fields outlive the kill). */
  private note(): void {
    for (const entity of this.twin.world.store.live) {
      if (entity.dead || this.seen.has(entity.id)) continue;
      this.seen.set(entity.id, {
        kind: entity.kind,
        specKey: entity.specKey,
        role: entity.role ?? "",
        hadAi: entity.ai !== null,
      });
      this.refs.set(entity.id, entity);
    }
  }

  /** The events of one step and the state after it. */
  private observe(events: readonly SimEvent[], tick: number): void {
    const world = this.twin.world;
    const lastHitInStep = new Map<EntityId, EntityId>();
    const destroyedNow = new Set<EntityId>();
    const jumpedNow = new Set<EntityId>();
    const removedNow: EntityId[] = [];
    const contactsNow = new Map(
      contacts.splice(0).map((contact) => [contact.target, contact]),
    );
    for (const event of events) {
      switch (event.kind) {
        case "laserFired":
          this.lastShot.set(event.shooter, tick);
          break;
        case "shipHit": {
          lastHitInStep.set(event.target, event.source);
          if (event.target === PLAYER_ID) this.playerHits += 1;
          if (
            event.source === PLAYER_ID ||
            this.seen.get(event.source)?.kind === "ship"
          ) {
            this.lastAttack.set(event.target, { tick, source: event.source });
          }
          break;
        }
        case "shipDestroyed": {
          destroyedNow.add(event.id);
          const landing = this.landing.get(event.id);
          if (landing !== undefined && landing.outcome === null) {
            landing.outcome = "destroyed";
          }
          this.classify(
            event,
            lastHitInStep.get(event.id),
            contactsNow.get(event.id),
            tick,
          );
          break;
        }
        case "shipJumpedOut":
          jumpedNow.add(event.id);
          this.jumpedOut += 1;
          break;
        case "entityRemoved":
          removedNow.push(event.id);
          break;
        case "aiFaulted":
          this.aiFaulted += 1;
          break;
        case "commsMessage":
          this.commsTicks.push(tick);
          this.commsBySender[this.describe(event.from)] =
            (this.commsBySender[this.describe(event.from)] ?? 0) + 1;
          this.commsByKey[event.key] = (this.commsByKey[event.key] ?? 0) + 1;
          break;
        case "playerDestroyed": {
          const attack = this.lastAttack.get(PLAYER_ID);
          this.playerDestroyed = {
            tick,
            cause: event.cause,
            chain: {
              lethalSource: lastHitInStep.get(PLAYER_ID) ?? null,
              lethalSourceKind: this.sourceKind(
                lastHitInStep.get(PLAYER_ID) ?? NO_ENTITY,
              ),
              latestAttack: attack ?? null,
              latestAttacker:
                attack === undefined ? null : this.describe(attack.source),
            },
          };
          break;
        }
        default:
          break;
      }
    }

    // Departures: every AI ship that left is accounted for.
    const retired = retirements.splice(0);
    const retiredNow = new Map<EntityId, string>();
    for (const r of retired) {
      retiredNow.set(r.id, r.reason);
      this.retireReasons[r.reason] = (this.retireReasons[r.reason] ?? 0) + 1;
      const landing = this.landing.get(r.id);
      if (
        landing !== undefined &&
        landing.outcome === null &&
        r.reason === "landed"
      ) {
        landing.outcome = "landed";
      }
      if (r.reason === "jumped" && !jumpedNow.has(r.id)) {
        this.violation(
          this.unaccounted,
          `tick ${String(tick)}: ${String(r.id)} retired as jumped without shipJumpedOut`,
        );
      }
    }
    for (const id of removedNow) {
      const seen = this.seen.get(id);
      if (
        seen?.kind === "ship" &&
        seen.hadAi &&
        !destroyedNow.has(id) &&
        !retiredNow.has(id)
      ) {
        this.violation(
          this.unaccounted,
          `tick ${String(tick)}: AI ship ${String(id)} (${seen.specKey}) left with no kill and no retire reason`,
        );
      }
      const launch = this.launches.get(id);
      if (launch !== undefined && launch.outcome === null) {
        launch.outcome = { kind: "left", tick };
      }
      this.forget(id);
    }

    // The state after the step.
    const live = world.store.live;
    this.peakLive = Math.max(this.peakLive, live.length);
    const isLive = (id: EntityId): boolean =>
      id === PLAYER_ID || world.store.get(id)?.dead === false;
    let repairs = 0;
    const second = (tick - this.startTick) % TICKS_PER_SECOND === 0;
    for (const entity of live) {
      if (entity.dead) continue;
      repairs += entity.repairs;
      if (
        !finite(entity.position) ||
        !finite(entity.velocity) ||
        !Number.isFinite(entity.speed)
      ) {
        this.violation(
          this.nonFinite,
          `tick ${String(tick)}: ${String(entity.id)} (${entity.specKey})`,
        );
      }
      if (entity.kind !== "ship") continue;
      const ai = entity.ai;
      if (ai !== null) {
        const landing =
          entity.nav.behaviour === "LAND_ON_PLANET" ||
          (entity.nav.behaviour === "AVOID_COLLISION" &&
            entity.steer.saved?.behaviour === "LAND_ON_PLANET");
        const launchEnd = launchEndTick(ai);
        const verdict = wakeVerdict(
          {
            wakeTick: ai.wakeTick,
            nextThinkTick: ai.nextThinkTick,
            launchEnd,
            landing,
          },
          tick,
        );
        const launch = this.launches.get(entity.id);
        if (verdict === "launchPause") {
          // The launch-wake exemption (header): Oolite runs no AI for a
          // launching ship; the ordinary rule judges it from its launch end.
          if (launch === undefined) {
            this.launches.set(entity.id, {
              id: entity.id,
              specKey: entity.specKey,
              launchTick: entity.spawnTick,
              launchEnd,
              first: tick,
              last: tick,
              ticks: 1,
              outcome: null,
            });
          } else {
            launch.last = tick;
            launch.ticks += 1;
          }
        } else if (launch !== undefined && launch.outcome === null) {
          // The pause is over: this step's ordinary verdict decides.
          launch.outcome = {
            kind: "released",
            tick,
            wakeTick: ai.wakeTick,
            nextThinkTick: ai.nextThinkTick,
          };
        }
        if (verdict === "landing") {
          // The landing-wake exemption (header): Oolite's landing cancels
          // the wake; the end of the run judges the ship. A lander's
          // collision avoidance returns it to the landing.
          const record = this.landing.get(entity.id);
          if (record === undefined) {
            this.landing.set(entity.id, {
              id: entity.id,
              specKey: entity.specKey,
              first: tick,
              last: tick,
              ticks: 1,
              outcome: null,
            });
          } else {
            record.last = tick;
            record.ticks += 1;
          }
        } else if (verdict === "asleep") {
          this.violation(
            this.asleep,
            `tick ${String(tick)}: ${String(entity.id)} (${entity.specKey}) next ${String(ai.nextThinkTick)} wake ${String(ai.wakeTick)}${launchEnd !== 0 ? ` launch end ${String(launchEnd)}` : ""}`,
          );
        }
      }
      const target = entity.nav.targetId;
      const defense = ai === null ? [] : defenseTargets(ai, isLive);
      if (target === PLAYER_ID || defense.includes(PLAYER_ID)) {
        this.biasTargetTicks += 1;
        this.biasFirst ??= `tick ${String(tick)}: ${String(entity.id)} (${entity.specKey}, ${entity.role ?? ""}) ${target === PLAYER_ID ? "targets" : "defends against"} the player`;
      }
      if (target !== NO_ENTITY || defense.length > 0) {
        let map = this.hostileTicks.get(entity.id);
        if (map === undefined) {
          map = new Map();
          this.hostileTicks.set(entity.id, map);
        }
        if (target !== NO_ENTITY) map.set(target, tick);
        for (const other of defense) map.set(other, tick);
      }
      if (second) {
        let ring = this.energy.get(entity.id);
        if (ring === undefined) {
          ring = { values: [], next: 0 };
          this.energy.set(entity.id, ring);
        }
        if (ring.values.length < ENERGY_SAMPLES)
          ring.values.push(entity.energy);
        else ring.values[ring.next] = entity.energy;
        ring.next = (ring.next + 1) % ENERGY_SAMPLES;
      }
    }
    this.repairsMax = Math.max(this.repairsMax, repairs);
    if (second) this.prune(tick);
  }

  /** Drop the hostility entries older than the evidence window. */
  private prune(tick: number): void {
    for (const map of this.hostileTicks.values()) {
      for (const [other, at] of map) {
        if (tick - at > EVIDENCE_TICKS) map.delete(other);
      }
    }
  }

  /** Forget a ship that left (its seen kind stays: ids are never reused). */
  private forget(id: EntityId): void {
    this.hostileTicks.delete(id);
    this.energy.delete(id);
    this.refs.delete(id);
  }

  /** Put one `shipDestroyed` in its class. */
  private classify(
    event: Extract<SimEvent, { kind: "shipDestroyed" }>,
    lethalSource: EntityId | undefined,
    contact: StellarContact | undefined,
    tick: number,
  ): void {
    const victimSeen = this.seen.get(event.id);
    const victim = this.refs.get(event.id);
    const killer = event.killer;
    const source = lethalSource ?? null;
    const sourceKind = source === null ? "none" : this.sourceKind(source);
    const attack = this.lastAttack.get(event.id);
    const fightHit =
      attack !== undefined && tick - attack.tick <= EVIDENCE_TICKS
        ? attack
        : undefined;
    let cls: DestructionClass;
    let attacker: EntityId | null = null;
    if (killer !== NO_ENTITY) {
      attacker = killer;
      cls = this.hostile(killer, event.id, tick) ? "1a" : "1b";
    } else if (
      source !== null &&
      source !== event.id &&
      this.seen.get(source)?.kind === "ship" &&
      this.world().store.get(source)?.dead !== false
    ) {
      cls = "2";
      attacker = source;
    } else if (
      source !== null &&
      source !== event.id &&
      sourceKind !== "ship" &&
      sourceKind !== "player" &&
      sourceKind !== "none" &&
      fightHit !== undefined
    ) {
      cls = "3";
      attacker = fightHit.source;
    } else if (source === MAIN_STATION_ID && fightHit === undefined) {
      cls = "4";
    } else if (
      contact !== undefined &&
      // A hit of another ship or the player that got no credit was not lethal.
      (source === null ||
        (source !== event.id &&
          (sourceKind === "ship" || sourceKind === "player")))
    ) {
      cls = "6";
    } else {
      cls = "5";
    }
    this.classes[cls] += 1;
    const attackerSpec = attacker === null ? null : this.describeSpec(attacker);
    if (attackerSpec !== null) {
      this.attackers[attackerSpec] = (this.attackers[attackerSpec] ?? 0) + 1;
    }
    const detail: Record<string, unknown> = {};
    if (cls === "1b" || cls === "4" || cls === "5" || cls === "6") {
      const station = this.twin.layout.station.position;
      detail["victimPose"] =
        victim === undefined
          ? null
          : {
              position: victim.position,
              speed: victim.speed,
              behaviour: victim.nav.behaviour,
              stationDistance: length(sub(victim.position, station)),
              dockStage:
                victim.ai === null
                  ? null
                  : (dockInstruction(victim.ai)?.stage ?? null),
            };
      const ring = this.energy.get(event.id);
      detail["energy30s"] =
        ring === undefined
          ? []
          : [
              ...ring.values.slice(ring.next),
              ...ring.values.slice(0, ring.next),
            ];
    }
    if (cls === "1b") {
      const killerShip = this.world().store.get(killer);
      const victimVelocity = event.velocity;
      detail["relativeSpeed"] =
        killerShip === undefined
          ? null
          : length(sub(shipVelocity(killerShip), victimVelocity));
      detail["killerBehaviour"] = killerShip?.nav.behaviour ?? null;
      detail["killerTargets30s"] = [
        ...(this.hostileTicks.get(killer)?.entries() ?? []),
      ];
      detail["victimTargets30s"] = [
        ...(this.hostileTicks.get(event.id)?.entries() ?? []),
      ];
      detail["killerLastShot"] = this.lastShot.get(killer) ?? null;
      detail["victimLastShot"] = this.lastShot.get(event.id) ?? null;
    }
    if (cls === "4") {
      const stage =
        victim?.ai == null ? null : dockInstruction(victim.ai)?.stage;
      const inShape =
        stage !== undefined && stage !== null && D28_STAGES.has(stage);
      detail["d28"] = { outcome: D28_OUTCOME, inShape };
      if (!inShape) this.d28OutsideShape += 1;
    }
    const struck = cls === "6" ? contact : undefined;
    if (struck !== undefined) {
      detail["contact"] = {
        behaviour: struck.behaviour,
        savedBehaviour:
          struck.behaviour === "AVOID_COLLISION" ? struck.savedBehaviour : null,
      };
      if (
        struck.source === PLANET_ID &&
        (struck.behaviour === "LAND_ON_PLANET" ||
          (struck.behaviour === "AVOID_COLLISION" &&
            struck.savedBehaviour === "LAND_ON_PLANET"))
      ) {
        this.landersHitPlanet.push(
          `tick ${String(tick)}: ${String(event.id)} (${event.specKey})`,
        );
      }
    }
    this.kills.push({
      tick,
      victim: event.id,
      victimSpec: event.specKey,
      victimRole: victimSeen?.role ?? "",
      cls,
      killer,
      killerSpec: killer === NO_ENTITY ? "" : this.describeSpec(killer),
      lethalSource: struck?.source ?? source,
      lethalSourceKind:
        struck === undefined ? sourceKind : this.sourceKind(struck.source),
      attackerSpec,
      detail,
    });
  }

  /** Hostility evidence: the victim was a target or defense target, or the killer fired, within the window. */
  private hostile(killer: EntityId, victim: EntityId, tick: number): boolean {
    const at = this.hostileTicks.get(killer)?.get(victim);
    if (at !== undefined && tick - at <= EVIDENCE_TICKS) return true;
    const shot = this.lastShot.get(killer);
    return shot !== undefined && tick - shot <= EVIDENCE_TICKS;
  }

  /** The kind of a lethal source: player, planet, sun, station, buoy, ship, cargo, wreckage or unknown. */
  private sourceKind(id: EntityId): string {
    if (id === NO_ENTITY) return "none";
    if (id === PLAYER_ID) return "player";
    if (id === PLANET_ID) return "planet";
    if (id === SUN_ID) return "sun";
    if (id === MAIN_STATION_ID) return "station";
    if (id < FIRST_DYNAMIC_ID) return "buoy";
    return this.seen.get(id)?.kind ?? "unknown";
  }

  private describeSpec(id: EntityId): string {
    if (id === PLAYER_ID) return "player";
    return this.seen.get(id)?.specKey ?? this.sourceKind(id);
  }

  private describe(id: EntityId): string {
    const seen = this.seen.get(id);
    return seen === undefined
      ? this.sourceKind(id)
      : `${seen.specKey}/${seen.role}`;
  }

  private world(): World {
    return this.twin.world;
  }

  private violation(list: string[], line: string): void {
    if (list.length < KEEP) list.push(line);
    else if (list.length === KEEP) list.push("...");
  }

  /**
   * The landing-wake rule's end check (header): every exempted ship left
   * through a `landed` retire or a recorded kill. One still live is asleep,
   * except a landing in progress when the listener run ended early at a
   * `playerDestroyed`.
   */
  private judgeLandings(): void {
    const fullLength = this.steps >= SOAK_STEPS;
    const endedEarlyByDeath = !fullLength && this.playerDestroyed !== null;
    for (const landing of this.landing.values()) {
      if (landing.outcome !== null) continue;
      const entity = this.twin.world.store.get(landing.id);
      const live = entity?.dead === false;
      if (live && endedEarlyByDeath) continue;
      this.violation(
        this.asleep,
        `end: ${String(landing.id)} (${landing.specKey}) ${live ? `still live in ${entity.nav.behaviour}` : "left without a landed retire or a kill"} after its exempted ticks ${String(landing.first)}-${String(landing.last)}`,
      );
    }
  }

  /** The run's report, printed as one line. */
  finish(): RunReport {
    const twin = this.twin;
    const costs = this.costs.subarray(0, Math.min(this.steps, SOAK_STEPS));
    const ticksFlown = twin.state.tick - this.startTick;
    this.judgeLandings();
    const landing = [...this.landing.values()];
    const launches = [...this.launches.values()];
    const report: RunReport = {
      label: this.label,
      listener: this.listener,
      ticksFlown,
      finalHash: hashWorld(twin.state, twin.world, twin.combat),
      peakLive: this.peakLive,
      stepMeanMs: mean(costs),
      stepP99Ms: p99(costs),
      aiFaulted: this.aiFaulted,
      aiDropped: twin.world.aiDropped,
      repairsMax: this.repairsMax,
      playerAlive: twin.state.mode !== "dead",
      playerDestroyed: this.playerDestroyed,
      nonFinite: this.nonFinite,
      asleep: this.asleep,
      landing,
      launches,
      unaccounted: this.unaccounted,
      retireReasons: this.retireReasons,
      jumpedOut: this.jumpedOut,
      biasTargetTicks: this.biasTargetTicks,
      biasFirst: this.biasFirst,
      playerHits: this.playerHits,
      destroyed: this.kills.length,
      classes: this.classes,
      attackers: this.attackers,
      kills: this.kills,
      d28OutsideShape: this.d28OutsideShape,
      landersHitPlanet: this.landersHitPlanet,
      comms: this.listener ? this.commsReport(ticksFlown) : undefined,
    };
    console.log(`SOAK-REPORT ${JSON.stringify(report)}`);
    console.log(
      `SOAK-LANDING ${this.label}: ${String(landing.length)} exempted, ${landing.map((l) => `${String(l.id)} (${l.specKey}) ${String(l.first)}-${String(l.last)} ${String(l.ticks)} ticks ${l.outcome ?? "still landing"}`).join("; ")}`,
    );
    console.log(
      `SOAK-LAUNCH ${this.label}: ${String(launches.length)} exempted, ${launches.map((l) => `${String(l.id)} (${l.specKey}) launched ${String(l.launchTick)} end ${String(l.launchEnd)} exempt ${String(l.first)}-${String(l.last)} ${String(l.ticks)} ticks ${launchOutcome(l.outcome)}`).join("; ")}`,
    );
    console.log(
      `SOAK-SUMMARY ${this.label}: ticks ${String(ticksFlown)}, peak ${String(report.peakLive)} live (raise rule >= ${String(RAISE_PEAK_ENTITIES)}), stepSim mean ${report.stepMeanMs.toFixed(3)} ms p99 ${report.stepP99Ms.toFixed(3)} ms (budget ${String(STEP_P99_BUDGET_MS)}), destroyed ${String(report.destroyed)} ${JSON.stringify(report.classes)}, hash ${report.finalHash}`,
    );
    return report;
  }

  private commsReport(ticksFlown: number): CommsReport {
    const ticks = this.commsTicks;
    let maxInWindow = 0;
    let maxWindowStartTick = -1;
    let from = 0;
    for (let i = 0; i < ticks.length; i += 1) {
      const at = ticks[i] ?? 0;
      while ((ticks[from] ?? at) <= at - FLOOD_WINDOW_TICKS) from += 1;
      const count = i - from + 1;
      if (count > maxInWindow) {
        maxInWindow = count;
        maxWindowStartTick = ticks[from] ?? at;
      }
    }
    const minutes = ticksFlown / (60 * TICKS_PER_SECOND);
    return {
      total: ticks.length,
      perMinute: minutes > 0 ? ticks.length / minutes : 0,
      maxInWindow,
      maxWindowStartTick,
      bySender: this.commsBySender,
      byKey: this.commsByKey,
    };
  }
}

// The pass rules every run shares.

function assertRun(report: RunReport): void {
  expect(report.ticksFlown).toBeGreaterThan(0);
  expect(report.aiFaulted).toBe(0);
  expect(report.aiDropped).toBeLessThanOrEqual(AI_DROPPED_BOUND);
  expect(report.repairsMax).toBe(0);
  expect(report.nonFinite).toEqual([]);
  expect(report.asleep).toEqual([]);
  expect(report.unaccounted).toEqual([]);
  expect(report.destroyed).toBeGreaterThanOrEqual(DESTRUCTION_FLOOR);
  expect(report.classes["5"]).toBe(0);
  expect(report.d28OutsideShape).toBe(0);
  expect(report.landersHitPlanet).toEqual([]);
  if (report.listener) {
    expect(report.playerAlive || report.playerDestroyed !== null).toBe(true);
  } else {
    expect(report.playerAlive).toBe(true);
  }
}

/** A reading run is out of the player's reach (not biased) and flew the whole soak. */
function assertReading(report: RunReport): void {
  expect(report.biasFirst).toBeNull();
  expect(report.biasTargetTicks).toBe(0);
  expect(report.playerHits).toBe(0);
  expect(report.ticksFlown).toBe(SOAK_STEPS);
}

// Helpers

/** How a launch pause ended, for the SOAK-LAUNCH reading (no judgement). */
function launchOutcome(outcome: LaunchRecord["outcome"]): string {
  if (outcome === null) {
    return "still in its launch pause at the end (reported, not judged)";
  }
  switch (outcome.kind) {
    case "released":
      return `released ${String(outcome.tick)} wake ${String(outcome.wakeTick)} next ${String(outcome.nextThinkTick)}`;
    case "left":
      return `left the world at ${String(outcome.tick)}`;
    default: {
      const _exhaustive: never = outcome;
      return _exhaustive;
    }
  }
}

function finite(v: Vec3): boolean {
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

function mean(values: Float64Array): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (const value of values) sum += value;
  return sum / values.length;
}

function p99(values: Float64Array): number {
  const sorted = Float64Array.from(values).sort();
  return (
    sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))] ?? 0
  );
}

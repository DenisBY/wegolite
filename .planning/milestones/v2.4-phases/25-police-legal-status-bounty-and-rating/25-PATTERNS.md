# Phase 25: Police, Legal Status, Bounty and Rating - Pattern Map

**Mapped:** 2026-12-08
**Files analyzed:** 43 rows (a row may group files that share one pattern)
**Analogs found:** 38 / 43 (the other 5 have partial analogs only, see "No Analog Found")

Line numbers are those of the tree at commit 640435d2. Names of new files follow 25-RESEARCH.md; the planner may rename them. Where CONTEXT and RESEARCH disagree on a fact, RESEARCH corrections K1-K8 apply; owner decisions stay.

## File Classification

### New files

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `src/sim/law/*` (marks, halving, fine, contraband, rating) | utility (pure sim) | transform | `src/sim/combat/internal-damage.ts` | role-match |
| `src/sim/world/station-responder.ts` | service (sim) | event-driven | `src/sim/ai/priority/responses.ts`, `deliverAiEvent` in `src/sim/world/step.ts` | partial |
| `src/sim/world/station-launch.ts` | service (sim) | batch (queue) | `launchFromStation` in `src/sim/world/departure.ts`; dump schedule fields in `serialize.ts:264-271` | partial |
| `src/sim/ai/priority/conditions-law.ts` | utility (AI table) | transform | `src/sim/ai/priority/conditions-pirate.ts` | exact |
| `src/sim/ai/priority/behaviours-law.ts` | service (AI table) | event-driven | `src/sim/ai/priority/behaviours-pirate.ts` | exact |
| law configurations (own file or existing one) | service (AI table) | event-driven | `src/sim/ai/priority/configurations-pirate.ts` | exact |
| `src/app/launch-guard.ts` | utility (pure app) | request-response | `src/app/jettison-guard.ts` | exact |
| `src/render/bodies/npc-flashers.ts` | component (render) | streaming (per frame) | `src/render/bodies/flashers.ts` + `src/render/bodies/npc-ships.ts` | exact (combination) |
| `tests/oracles/ai/fixtures/{police,hunter,defence,station}/` | test fixture | file-I/O | `tests/oracles/ai/fixtures/pirate/` | exact; the station actor has none |
| `tests/sim/law/*.test.ts` | test | transform | `tests/sim/economy/cargo-pods.test.ts`, `tests/sim/dock-computer.test.ts` | role-match |
| `tests/sim/combat/{kill-credit,offence-broadcast}.test.ts`, `tests/sim/world/station-responder.test.ts` | test | event-driven | `tests/sim/npc/salvage.test.ts`, `tests/sim/world/launch.test.ts` | role-match |
| `tests/app/launch-guard.test.ts` and a launch flow test | test | request-response | `tests/app/jettison-guard.test.ts`, `tests/app/session/jettison-flow.test.ts` | exact |

### Modified files

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `src/sim/combat/state.ts` (marked for fines) | model | CRUD | `cargoDumpedSinceShot` in the same file | exact |
| `src/sim/combat/step.ts`, `collide.ts`, `jettison.ts` | service | event-driven | `postHitReaction`, `playerCaptures` accumulator | role-match |
| `src/sim/combat/ledger.ts`, `src/sim/world/kill.ts` | service | event-driven | `creditedKiller`, `normaliseKiller` | exact |
| `src/sim/combat/alert.ts` | utility | transform | `hostilesNearPlayer` | exact |
| `src/sim/world/{world,serialize,sanitize,snapshot}.ts` | model | CRUD | `StationRecord.launchBlockedUntil` | exact |
| `src/sim/world/entity.ts`, `contacts.ts` (`lightsActive`) | model | CRUD | `Entity.markedForFines` (but optional) | role-match |
| `src/sim/world/{control,control-impl}.ts` | service | request-response | `appointGroupLeader`, `joinGroup` | exact |
| `src/sim/world/{view,view-impl}.ts` | service | request-response | `playerStanding` | exact |
| `src/sim/world/step.ts` (station branch) | service | event-driven | `deliverAiEvent` | role-match |
| `src/sim/world/requests.ts` | service | event-driven | `postDistress`, `acceptance` | exact |
| `src/sim/world/departure.ts`, `group-members.ts` | service | batch | `launchFromStation`, `addGroupMember` | exact |
| `src/sim/world/threat.ts` | utility | transform | `shipThreatAssessment` | exact |
| `src/sim/world/population/{spawn,police}.ts` | service | batch | `treeOfAiFile` pirate arm | exact |
| `src/sim/dock/computer.ts`, `src/sim/flight/step.ts` | service | request-response | the `notInstalled` denial | exact |
| `src/sim/sim.ts`, `src/sim/rng.ts` | service, utility | event-driven, transform | `captures` in `stepSim`; purpose `"damage"` | exact |
| `src/sim/events.ts` | model | event-driven | `cargoScooped` (left the reserved list in Phase 24) | exact |
| `src/sim/ai/priority/{trees,flags,responses,waypoints,configurations-pirate,helpers}.ts` | config, service | event-driven | the pirate rows in the same files | exact |
| `src/app/session/event-router.ts` | controller | event-driven | `createDamageFlow`, the `cargoScooped` arm | exact |
| `src/app/session/{sim-driver,context,save-controller}.ts` | controller | request-response | the jettison guard wiring | exact |
| `src/app/session/{step-options,hyperspace-controller}.ts` | controller | transform | `scoop` option; the "Arrived at" message | exact |
| `src/app/session/station-controller.ts`, `src/app/game-session.ts` (persistent fine block) | controller | request-response | `stationMessage`/`stationNotice` | partial |
| `src/ui/{station-model,docked,game-over,flight-status}.ts` | component | transform | `buildStatusModel`, `setHome` optional fields | role-match |
| `src/render/system-scene.ts`, `src/app/session/render-driver.ts` | provider | streaming | the NPC ship layer wiring | exact |
| `tools/ai-harness/ai-host.ts` (police/hunter members) | utility | transform | pirate members of the same host | exact |
| `tools/ai-harness/ai-host.ts` (station as scripted actor) | utility | event-driven | `stationRead` (passive only) | partial |
| `tools/ai-harness/{ai-record,ai-reach}.ts`, `tests/oracles/ai/schema.ts` | utility, test | file-I/O | the pirate/interceptor scenarios and labels | exact |
| `tools/oolite-ingest/convert/comms.ts` | utility (build) | transform | `COMMS_ROOT_KEYS` | exact |
| `tools/oolite-ingest/convert/glb.ts` | utility (build) | transform | `buildStationGlb` flasher extras | exact |
| tripwire guards under `tests/guards/` | test | batch | see "Tripwires" | exact |
| immediate offence delivery (in `combat/step.ts` or a helper) | service | event-driven | `drainAiEventsNow` | partial |
| `FIDELITY.md`, `CHANGELOG.md`, `.planning/PROJECT.md` | docs | file-I/O | E-355 and commit 963f273a | exact |

## Pattern Assignments

### `conditions-law.ts`, `behaviours-law.ts`, law configurations (AI tables)

**Analogs:** `src/sim/ai/priority/conditions-pirate.ts`, `behaviours-pirate.ts`, `configurations-pirate.ts`

**Contract** (`conditions-pirate.ts:4-20`): read through `ctx.view`; draw at the same site as the JS; write existing slots only; hold no decoded state across a `ctx.ctl` call. `PRIORITY_PARAM_KEYS` (`state.ts:118`) already has the 30 keys its test allows, so add none.

**Imports:** `./engine.js`, `./flags.js` (`treeFlag`), `./helpers.js` (`SCANNER_RANGE`, `bountyOf`, `checkScannerWithPredicate`, `groupShips`, `isStation`, `leaderOf`, `oddsAssessment`, `scanClassOf`, `shipInRoleCategory`, `targetOf`), `./state.js` (`:22-64`).

**Condition** (`conditions-pirate.ts:81-84`):
```ts
/** `conditionCombatOddsGood` (`:1448-1451`): odds of 1.2 or better. */
export function conditionCombatOddsGood(ctx: AiContext): boolean {
  return oddsAssessment(ctx) >= 1.2;
}
```

**Behaviour** (`behaviours-pirate.ts:54-57`):
```ts
export function behaviourCollectSalvage(ctx: AiContext): void {
  applyHandlers(ctx, "collectSalvage");
  ctx.ctl.perform(ctx.self, "COLLECT_TARGET");
}
```
`behaviourFollowGroupLeader` (`:69-89`) shows re-reading the view after a control call. `behaviourRobTarget` (`:250-252`) ends in `applyHandlers(ctx, "standard")`, `perform ATTACK_TARGET` and the group help request.

**Configuration:** `configurationSetDestinationToWaypoint` (`configurations-pirate.ts:278-285`); `configurationAppointGroupLeader` (`:310-324`), to be extended with the leader role.

**Registration.** Each file ends in a frozen table keyed by the Oolite name, whose keys the reachability guard reads (`behaviours-pirate.ts:260-266`): `Object.freeze({...} satisfies Record<string, Behaviour>)`. The table is imported by name in `src/sim/ai/priority/trees.ts` and in `tests/guards/ai-reachability.test.ts`, not added to `PRIORITY_TABLES` (corrected 2026-12-08, plan review round 1, finding 5).

### `trees.ts`, `flags.ts`, `waypoints.ts`, `handlers.ts`, `responses.ts`

- **Ids and lists:** `trees.ts:178-245` (`TREE_IDS` spreads the family lists), frozen list model `traderList` (`:312-384`), `TREES` (`:917-936`), `TREE_STARTS` (`:1083-1121`).
- **Start:** `pirateInterceptorStart` (`:1066-1080`) is the nearest to police and hunters: it is `pirateStart` plus `setWaypointGenerator(ctx, ...)` before the communications role. `pirateStart` (`:992-999`):
```ts
return (ctx) => {
  playerRoleAssessment(ctx);
  setPlayerRoleKnown(ctx.ai, false);
  setCommunicationsRole(ctx, "pirate", personalityMatchesLeaderOf(tree));
  setPriorities(ctx, tree);
};
```
- **Per-tree constants:** `flags.ts` `TREE_FLAG_NAMES` (`:31-48`) already holds `markOffenders`, `listenForDistressCall`, `patrolStation`. Leader and escort roles are new fields of `TreeConstants` (`:53-64`), filled in `TREE_CONSTANTS` (`:119-166`) and read through an accessor (`:169-183`). They are not AI memory.
- **Waypoints:** `waypointsSpacelanePatrol` (`waypoints.ts:105-152`) and `waypointsStationPatrol` (`:164-198`, with `mirrored()` for the z mirror); closed table `WAYPOINT_GENERATORS` (`:205-208`), whose doc says witchpointPatrol is absent. Update that doc.
- **Responses to fill in:** `responses.ts` `standardShipBeingAttacked` (`:208`, gap at `:236`), `standardShipAttackerDistracted` (`:355-369`, the 4/5 reduction, rounded to nearest: 7 to 6), `standardDistressMessageReceived` (`:581-595`, `|8`), `standardOffenceCommittedNearby` (`:614-621`). Register ids in `handlers.ts` `RESPONSE_IDS` (`:55`) and `HANDLER_SETS` (`:238`), functions in `RESPONSES` (`:1013-1051`). Remove the matching rows of `RESPONSE_CUTS` (`:979-990`) and `CUT_FLAGS` (`:998-1003`) in the same commit; `responses.property.test.ts:113-132` checks `CUT_FLAGS`.

### `control.ts`, `control-impl.ts` (law writes)

**Analog:** `joinGroup`, `appointGroupLeader`. The interface doc states when the write applies and that everything else is refused (`control.ts:143,158`). The implementation re-validates against the live world (`control-impl.ts:497-511`):
```ts
joinGroup(id: EntityId, groupId: EntityId): void {
  const self = actor(id);
  if (self === undefined || !isUint32(groupId) || groupId === NO_ENTITY) {
    return;
  }
  const target = world.store.get(self.nav.targetId);
  if (target === undefined || target.kind !== "ship") return;
  if (target.groupId !== groupId) return;
  if (!world.groups.some((group) => group.id === groupId)) return;
  addGroupMember(world, groupId, id);
},
```
Use it for mark offender, reduce offence, mark target for fines, set lights, set primary role. Cite the JS line for each. A write whose target is the player reaches `PlayerCombatState.standing`, which the control layer does not hold today; see "Player writes out of the world step".

### `population/spawn.ts` (switch-on) and `requests.ts`

- `treeOfAiFile` (`spawn.ts:190-216`) switches on the AI file with `default: return null`, which is why police and hunters are inert. Add arms there, and escorts in `priorityTreeOf` (`:238-263`). The builder call (`:515-518`) needs no change: `tree === null ? null : createPriorityAi(tree, tick, ship.maxEscortCount ?? 0)`.
- Escort acceptance: `requests.ts:201-224`; the comment at `:219-221` marks the place of the police and hunter rule.
- Distress to the station: `postDistress` (`:142-171`); its loop (`:161`) posts to `kind === "ship"` only.

### Trace harness: a new scenario and a new actor

**Analogs:** `tools/ai-harness/ai-record.ts`, `ai-host.ts`, `ai-reach.ts`, `tests/oracles/ai/schema.ts`

1. **Schema.** Add roles to `AI_ROLES` (`schema.ts:52-59`), files to `AI_ROLE_FILES` (`:63-70`), hashes to `AI_SCRIPT_SHA256` (`:73-88`). The header pins `scripts` to `AI_SCRIPT_FILES.length` (`:564`), so every fixture must be re-recorded with `--all`. Do it in one commit and prove that the old fixtures' diff is header-only.
2. **Actors.** Copy the local builders freighter/fighter/interceptor (`ai-record.ts:1319-1364`), which wrap `pirate()` (`:209-232`). World facts come from `world()` (`:244-284`), the record from `scenario()` (`:296-328`).
3. **Scenarios.** One grouped function per family, as `pirateScenarios` (`:1046`) and `freighterAndInterceptorScenarios` (`:1294`), spread into `AI_SCENARIOS` (`:761`).
4. **Host members.** Ship methods `ai-host.ts:1295-1358`; reads `shipRead` (`:1361`); writes through the proxy `set` (`:1712-1760`), where `bounty`, `lightsActive` and `primaryRole` go. Anything unmodelled calls `miss("...")`; keep that, never return a silent default.
5. **Labels.** `ai-reach.ts` `FUNCTION_CUTS` (`:509-530`), `NOW_PORTED` (`:540-543`), `ENGINE_CALL_SEEDS` (`:546`, `patrolReportIn`), `EVENT_SEEDS` (`:585`, `offenceCommittedNearby` has producer "none" at `:601-605`). A rerun keeps committed labels, so a port must change its label explicitly.
6. **Commands:** 25-RESEARCH.md lines 495-502 (archive of the pin, `ai-record.ts --all`, then `ai-reach.ts`), in Docker.

**Replay tests.** `tests/sim/ai/priority/trees.replay.test.ts`: add families to `REPLAYED_FAMILIES` (`:101`) or name them in `ELSEWHERE` (`:104`). `RESIDUALS` (`:131`) and `EXCLUSIONS` (`:164-173`) need a `why` per entry. Keep a mutation case (`:322-342`). Per-function tests copy `conditions-pirate.replay.test.ts` with `./eval-replay.js` (`evalsOf`, `loadFixtures`); siblings exist for behaviours, configurations, waypoints and responses. Expected values come from the recording, never from the port.

### `world.ts`, `serialize.ts`, `sanitize.ts`, `snapshot.ts` (widen-only fields in v5)

**Analog:** `StationRecord.launchBlockedUntil`. Touch all of these in one commit:

| Step | Place |
|---|---|
| optional type, "Absent is its default" | `world.ts:317-341` |
| create and pristine test | `world.ts:366`, `:371-378` (`&& station.launchBlockedUntil === undefined`) |
| hash, appended only when present | `serialize.ts:346-352` |
| repair back to absent, count + 1, update the count doc | `sanitize.ts:1222`, `:1231-1279` |
| snapshot type, finite check, conditional-spread write | `snapshot.ts:321-332`, `:790-795`, `:849-855` |
| parse: key allowlist, then range check | `snapshot.ts:1556-1588` (`parseStation`) |
| restore | `snapshot.ts:2187-2196` |

```ts
const block = station.launchBlockedUntil === undefined ? "" : `,${int(station.launchBlockedUntil)}`;
return `station:${int(station.alert)},${int(station.launched)},${station.marks.map(int).join("/")}${block}`;
```
With more than one optional station field, this positional suffix becomes ambiguous: give each new field its own tag.

**A reserved station group** also passes `cleanGroupId` (`sanitize.ts:237-242`) and `parseGroupId` (`snapshot.ts:1706-1713`).

**Entity flag** (`lightsActive`): follow `markedForFines` (`entity.ts:266`, init `:389`; spawn checks `world.ts:745,1044`; hash `serialize.ts:251` `if (entity.markedForFines) segments.push("fine:1")`; `sanitize.ts:847`; `snapshot.ts:268,699,1795,1904,1974,2149`). Difference: `markedForFines` is a required v5 key; `lightsActive` must be omitted when pristine and accepted when absent. Newest hash segments go last (`serialize.ts:264-271`).

**Tests:** copy `tests/sim/world/station-launch-record.test.ts`: absent is pristine, the old hash text is unchanged, the round trip keeps the hash, an old record parses, out of domain throws `SnapshotError` (property), the sanitiser repairs to absent. Also `v5-hash.test.ts`, `snapshot-codec.test.ts`, `tests/helpers/v5-fields.ts`.

### `src/sim/combat/state.ts` (player standing)

**Analog:** `cargoDumpedSinceShot` for the player's marked-for-fines flag: field (`:70-143`), create (`:154`), pristine (`:181-209`), boolean repair (`:373-376`), hash (`:508`):
```ts
if (state.cargoDumpedSinceShot) parts.push("dsl:true");
```
`PlayerStanding` (`:63-68`) says it has no production writer; update it. `repairStandingLeaf` is at `:449`. The flag is cleared at the jump only (K correction in RESEARCH).

### `src/sim/law/*` and keyed draws

**Analog:** `src/sim/combat/internal-damage.ts`: plain values in, plain values out, the Oolite line in each doc, integer arithmetic written out, non-finite input handled (`:154-165`).

**Draws** (`:150-152`), for the docking fine roll and station draws:
```ts
export function internalDamageSeed(worldSeed: number, tick: number): number {
  return mix32(forkSeed(worldSeed, PLAYER_ID, "damage"), tick >>> 0);
}
```
Add the purpose to the list in `src/sim/rng.ts:71-105`. A new purpose that is not an entity purpose moves no stored stream.

### Kill credit: `ledger.ts`, `kill.ts`

`creditedKiller` (`ledger.ts:420-426`) and `lethal.set` (`:412`) record who killed; `normaliseKiller` (`kill.ts:118-129`) asks the store again, hence the asymmetry for a killer that died the same tick. `notifyKill` is `kill.ts:137-151`, `killShip` `:179-220`, `destroyBuoy` `:239-262`. The layering reason in the header (`:7-9`) is stale; fix it here. Kills resolve in ascending victim order (`ledger.ts:414-416`), then `killPlayer` (`combat/step.ts:1196-1209`); keep that order for rewards.

### Offences: `combat/step.ts`, `world/step.ts`

- `postHitReaction` (`combat/step.ts:907-931`): player branch `:909-918`, owner filter `:920-922`, energy test `:924`. The offence goes before the energy test.
- Containment of AI calls: `deliverAiEvent` (`world/step.ts:902-929`) runs handlers through `invoke`. It drops events whose `store.get(event.to)` is undefined, so the main station needs its own `MAIN_STATION_ID` branch.
- `drainAiEventsNow` (`:860-899`) runs after the kill loop (`combat/step.ts:1213`).

### Player writes out of the world step, and the required standing

**Analog:** `playerCaptures` (`world/step.ts:127,142,215`). The caller passes an accumulator and applies it once (`src/sim/sim.ts:213-230`):
```ts
const captures: PlayerCapture[] = [];
events.push(
  ...stepWorld(world, player, layout, dt, AI_REGISTRY, facts, heatDeathPush, captures),
);
```
An accumulator applied after the step is too late when a later AI in the same tick must see the new status. Where RESEARCH requires that, pass the live `standing` object instead.

**View:** `createWorldView(..., standing?: PlayerStanding, facts?)` (`view-impl.ts:430-437`) reads live on every call but no production caller passes it (doc `:421-423`). Make it required and thread all five: `world/step.ts:176`, `world/step.ts:877-884`, `combat/step.ts:361-368`, `combat/collide.ts:944`, `combat/jettison.ts:119`. A required parameter makes a missed caller a compile error, the reason given for `stationMass` in `step-options.ts`. `NpcStepFacts` is in `src/sim/npc/stats.ts:413`.

### Station launches: `departure.ts`, `station-launch.ts`

`launchFromStation(world, port, player, init, tick): LaunchResult` (`departure.ts:1096-1151`) answers `refused`, `wait` with `retryTick`, or `launched` with an id, and counts `launched` at release (`:1145-1148`). It refuses a non-priority AI, so the law trees must land first. The launch block is `blockLaunches` (`:867-869`). The pending queue is new state: store it with the widen-only pattern above.

### Alert: `combat/alert.ts`

`hostilesNearPlayer` (`:188-205`) walks store entities only, and the station is not one. Add the station case there so that the HUD, the fleeing machine and `playerAlertCondition` (`sim.ts:328`) agree.

### `dock/computer.ts` (docking refusals)

**Analog:** the existing denial in `dockWithComputer(state, layout, hasComputer): SimEvent[]` (`:42-86`): `return [{ kind: "dockDenied", reason: "notInstalled" }];`. Pass the legal facts as plain values from the call at `flight/step.ts:231`. Test: `tests/sim/dock-computer.test.ts`. The HUD arm for `dockDenied` (`event-router.ts:594-603`) is a two-way ternary; replace it with an exhaustive mapping per reason.

### `events.ts`, `event-router.ts` (sim event to HUD text and profile)

1. Union member in `src/sim/events.ts`: facts only, no wording.
2. `ROUTED_EVENT_KINDS` (`event-router.ts:101-139`) and `EVENT_KIND_SUBSCRIBER` (`:148-181`).
3. A `case` in one subscriber.

When `legalStatusChanged` becomes routed, take it out of `RESERVED_EVENT_KINDS` (`events.ts:323-337`) as `cargoScooped` did, or skip it explicitly as `commsMessage` is. Either way update the pins in `tests/sim/world/step.test.ts:1062-1075` and `tests/app/session-order.test.ts:1261-1342`.

**Profile change plus message** (`event-router.ts:1000-1016`): commit first, print only when the commit happened.
```ts
if (!commitProfile(applyEquipmentDamaged(ctx.core.profile, event.key))) {
  return;
}
...
messages.clearPrevious();
messages.enqueue(formatDamageMessage(EQUIPMENT_DAMAGED_TEMPLATE, name), 4.5);
```
The sim posts the bounty fact; the app adds the credits.

**Insertion points:**

| What | Where |
|---|---|
| contraband penalty | `launched` case `:282-306`, before `loadHold()` (`:304`) |
| import check and fine | `docked` case `:322-369`, directly after `unloadHold()` (`:325`), before `autosave()` (`:367`) |
| arrival line (D-03) | `hyperspace-controller.ts:354-357`, after "Arrived at", before the autosave (`:365`) |
| rating at death | `event-router.ts:1173` (`rating[0]`) and `src/ui/game-over.ts:144` (`formatRating(ratingLabel, 0)`) |

The sim detects arrival with `hasEvent(flightEvents, "hyperspaceJumped")`, as `combat/ident.ts:228` does. `stepSim` does not step the world on that tick (`sim.ts:177-181`).

**Tests:** `tests/app/session/event-router-scoop.test.ts`, `event-router-damage.test.ts`, `event-router-comms.test.ts`, `death-flow.test.ts`; `tests/guards/hud-message-length.test.ts` limits message length.

### `src/app/launch-guard.ts` (D-07)

**Analog:** `src/app/jettison-guard.ts:95-130`, a pure step function whose armed state records what the prompt named:
```ts
if (state.armed?.commodity === commodity && within(state.armed.at, tick, CONFIRM_TICKS)) {
  return { state: { held, armed: undefined, confirmedAt: tick }, forward: true, refused: false };
}
return { state: { ...next, armed: { at: tick, commodity } }, forward: false, refused: false,
  prompt: `Press ${keyLabel} again to jettison ${commodity}.` };
```
**Differences for launch:** no timeout; bind to the resulting status and the cargo named, and ask again when either changes; show the prompt on the docked screen, not the HUD.

**Wiring:** field `context.ts:203`, init `:478`; resets `event-router.ts:283` (launched), `:326` (docked), `save-controller.ts:567` (Load). Hook in `drain()` (`sim-driver.ts:436-468`): the L key and the Home button both pass there. Remove a refused launch command before the block that chooses `startPreRoll()` or `autosave()` (`:450-468`). `stepFixed` (`:365-391`) injects LAUNCH after the pre-roll; that one must not ask again.

**Tests:**
- unit: `tests/app/jettison-guard.test.ts` (asks, confirms, asks again when the named thing changed, fast-check property; stateful helper `:210-238`);
- flow: `tests/app/session/jettison-flow.test.ts` (real keyboard, driver, sim, router, queue on a manual clock);
- reset: `tests/app/session-order.test.ts:718-726`;
- browser: `tests/e2e/jettison.spec.ts`.

Commits 68a6093a and 963f273a show the full footprint.

### `ui/station-model.ts`, `docked.ts`, `game-over.ts`

- `formatRating` (`station-model.ts:612-615`); `buildStatusModel` (`:656`) hard-wires Legal Status (`:687`) and Rating (`:691`). Pass them in through `StatusFlightFacts` (`:622`).
- Home: `BuildHomeModelInput` (`:1374`), `buildHomeModel` (`:1398`). `docked.ts` looks elements up with `optionalField` (`:65`) and writes only `textContent` in `setHome` (`:123-228`); keep that, it is the injection boundary.
- `legalityTitle` (`:134-147`) says there is no penalty yet; change the text with the contraband plan.
- Tests: `tests/ui/station-status.test.ts`, `station-market.test.ts`, `game-over.test.ts`.

### Flashers: `glb.ts`, `npc-flashers.ts`

**Build.** `flasherLights(entry)` (`glb.ts:585-651`) applies defaults, fails by name and negates z. Station use (`:1519-1529`):
```ts
const flashers = flasherLights(root.entry);
if (flashers.length === 0) return writeGlb({ nodes, materials });
return writeGlb({ nodes, materials, extras: { oolite: { flashers: { [root.entry.key]: flashers } } } });
```
Ships go through `emitSingleMeshGlbs` (`:1828-1891`), which has two branches: the merged one calls `writeGlb` with no extras, the other calls `buildShipGlb(..., extras?)` (`:1434`) with `refusalExtras`. Both need the flashers, merged with any refusal extras. Add a presence check like `emitModels` (`:1937-1945`). Test: `glb.test.ts`.

**Render.** Geometry, material and shaders from `createFlasherBatch` (`flashers.ts:319-419`): one mesh over `InstancedBufferGeometry` with `aOffset`, `aSize`, `aTint`; additive, no depth write; tint is colour times `flasherBrightness` times the distance fade. The reader validates GLB extras as a boundary (`:21-23`). Per-frame placement from `npc-ships.ts`: fixed capacity 256 (`:43`), `frustumCulled = false` (`:105`), `update(contacts, cameraWorld, models)` (`:116`), float64 subtraction before the float32 write (`:129-134`), dispose frees only its own buffers (`:155-165`).

**Wiring:** `system-scene.ts:45,235`; `render-driver.ts:706`. The light state reaches render through `NpcContact` (`contacts.ts:33-68`), without an entity id.

**Tests:** `tests/render/flashers.test.ts`, `tests/render/npc-ships.test.ts`.

### Compiled texts: `convert/comms.ts`

Add keys to `COMMS_ROOT_KEYS` (`:53-64`); the compiler follows `[name]` and digit references (`compileComms` `:108`, `emitComms` `:223`). Regenerate with `docker compose run --rm assets` and check with `assets:check`; never edit `src/content/generated/comms.json`. `expandComms` (`src/ui/comms-text.ts:178-192`) leaves `%@` and `%d` literal (`:131-136`), so fill printf placeholders separately, as `formatDamageMessage` does (`event-router.ts:969-971`). The fines, offence, distress and thanks keys are already compiled, as are the `legalStatus` and `rating` labels (`convert/labels.ts`).

## Shared Patterns

### Tripwires
**Apply to:** every plan that lands a first consumer. Change the guard in the same commit as the consumer.

- **Narrow:** `tests/guards/kill-credit-consumers.test.ts` already has one precedent: one named file on an allowlist, the reason in the header (`:24-36`), a positive test (`:199-214`), a "still bans" test (`:216-224`), a vacuity floor (`:123-131`). `priority-ai-unspawned.test.ts` does the same with `BUILDER_FILES` (`:51-54`, `:111-125`).
- **Retire:** delete the guard when its subject is done. Commit a21e59ee deleted the salvage tripwire, closed its todo, updated FIDELITY, CHANGELOG and labels, and added a behaviour test.
- **Replace:** commit ea7774ca swapped a tripwire for the permanent `broadside-unreachable.test.ts`.

| Guard | Trips on |
|---|---|
| `kill-credit-consumers`, `comms-killed-template` | kill rewards and credit |
| `leader-role-tripwire` (`:35-54`) | any new tree id, `oolite_leaderRole` |
| `npc-flashers-tripwire` (`:50-54`, `:74-79`) | NPC flashers; also asserts its todo file exists (`:252-257`) |
| `tests/sim/world/launch.test.ts:815-910`, `conditions-combat.replay.test.ts:379-389` | first caller of `launchFromStation` |
| `ai-reachability.test.ts:898-975` | a producer behind a "none" label |
| `group-membership`, `ship-hit-consumers`, `on-event-handlers`, `entity-id-scope`, `departure-path` | new writers or readers of those seams |
| `damaged-equipment-in-use` | the token `autopilot` in `src` code |
| `tests/sim/world/view.test.ts` | the station threat pin |

Scanner helpers: `tests/guards/source-scan.ts` (`lineOf`, `listSrcFiles`, `withoutComments`).

### FIDELITY, PROJECT and CHANGELOG
**Apply to:** every plan that ports or diverges. `tests/contract/fidelity.test.ts` checks the structure.

- Row: `| Mechanic | \`src/path.ts:line\` | \`src/Core/...m:lines\` | faithful or divergence: ... Reason: ... PROJECT.md: "<row title>" ... | E-NNN |` (model E-355, line 133). New rows start at E-357.
- Excerpt: `### E-NNN <path>:<from>-<to>` plus a fence, before `## Constants ledger`; verbatim from `git show 7437f22:<path>`, at most 20 lines, exactly the cited range. Fence `objc` for `src/Core`, `js` for `Resources/Scripts`, `glsl` for shaders. No other `Resources/` path is admitted, so a `descriptions.plist` text cannot be an excerpt.
- A divergence must quote an existing PROJECT.md Key Decisions row.
- The contract only checks that a cited `src` line exists. Re-point citations by hand when code moves (precedents 2756047a, f4dea1fd).
- Rows to revisit: E-190, E-209, E-225, E-264, E-302, E-331.
- CHANGELOG: plain player language under `## [Unreleased]`, in the commit of the change.

### Skills to name in tasks
`vitest` and `javascript-testing-expert` for property tests, `playwright-best-practices` for browser specs, `threejs-shaders` and `threejs-performance` for the flashers.

## No Analog Found

None of these is without any precedent, but no existing code has the same shape. Use RESEARCH for the design and the named parts for style.

| File | Role | Data Flow | Reason | Nearest parts |
|---|---|---|---|---|
| `src/sim/world/station-responder.ts` | service | event-driven | No code makes decisions for a static body; AI runs on store entities only | `responses.ts`, `deliverAiEvent`, `StationRecord` writes in `departure.ts` |
| `src/sim/world/station-launch.ts` (pending queue) | service | batch | No station-side queue exists | `LaunchResult.wait.retryTick`; `src/sim/world/npc-dump.ts` (found by role, not read) |
| immediate offence delivery | service | event-driven | Combat reactions are queued, then drained | `drainAiEventsNow`, `invoke` |
| station as scripted actor in `ai-host.ts` | utility | event-driven | `stationRead` (`:1495-1547`) models a passive station; `station.checkScanner` is a `miss` (`:790`) | the ship proxy and its `set` trap |
| persistent docked fine block | controller, component | request-response | `stationMessage` and `stationNotice` (`context.ts:250-251`) clear on navigation | `setHome` optional fields; needs its own field that lives until launch |

## Metadata

**Analog search scope:** `src/sim`, `src/app`, `src/ui`, `src/render`, `tools/ai-harness`, `tools/oolite-ingest`, `tests`, git history of the retired guards
**Files scanned:** about 70
**Not checked:** no test or build was run; `npc-dump.ts` was not read
**Pattern extraction date:** 2026-12-08

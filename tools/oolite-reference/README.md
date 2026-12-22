# Headless Oolite reference

A real Oolite to measure Wegolite against, for the todo
`.planning/todos/completed/2026-11-14-measure-oolite-reference-in-docker.md` (closed). It
runs one scripted Oolite session under Xvfb with Mesa llvmpipe on the remote
test machine and fetches screenshots and `Latest.log` back.

It is not a gate, not part of `compose.yaml` and not part of CI. OXP support
stays out of Wegolite's scope: an OXP is used here only as a throwaway
measurement probe kept outside the repository.

## Provenance and licence

- Oolite 1.93.1-255, deployment AppImage, x86_64, a GitHub pre-release.
- URL:
  `https://github.com/OoliteProject/oolite/releases/download/1.93.1-255/Oolite-1.93.1-255-deployment-x86_64.AppImage`
- Size: 278,534,648 bytes.
- SHA256: `4ec9ab5fc6743538c95b97b590674f5d386dd07c16565aa1389dc40f15bd66a8`,
  equal to the digest GitHub publishes for the asset. The image build checks it
  with `sha256sum -c`; a mismatch fails the build.
- Base image: `debian:bookworm-slim` at index digest
  `sha256:734a72b3d6142a71993b4bc580ca01d8ca687f77a2c422d96a961d3376b179bc`
  (from `docker buildx imagetools inspect debian:bookworm-slim`).
- The binary is GPL-2.0-or-later and the assets are CC BY-NC-SA 3.0. They are
  never committed, and the image is built only on the test machine under a local
  tag and never published. Screenshots and logs are Oolite output too, so they
  stay outside the repository; the wrapper refuses an output directory inside
  it.
- Version skew: `FIDELITY.md` pins Oolite 1.93.1-241 at `7437f22`. This build
  is 14 commits later. Those commits touch joystick and key mapping,
  load/save, a HUD distance-unit string and `descriptions.plist` text. None
  touches `ShipEntity`, `Octree`, `OOMesh` or `Universe`.

## Requirements

Passwordless ssh to the test machine and Docker there. Name the machine as
`user@host` in `OOREF_HOST` or in the untracked file
`tools/oolite-reference/.host`; `user@test-machine` below stands for it.
Nothing is installed on either host: every tool is inside the image.

## Usage

```sh
tools/oolite-reference/run-remote.sh [--out DIR] [--steps FILE] [--timeout SECONDS] [--addons DIR] [--no-build]
```

- `--out DIR`: where the results go. Default `$CLAUDE_JOB_DIR/tmp/oolite-reference/<UTC stamp>`, or
  `/tmp/oolite-reference/<UTC stamp>` when that variable is unset. It must be
  empty or missing, and must not be inside the repository (exit 64).
- `--steps FILE`: the steps file. Default `steps/title.steps`.
- `--timeout SECONDS`: overall session deadline. Default 300. An integer from 1
  to 99999 with no leading zero; `0`, `08` or a longer number is refused (exit
  64).
- `--addons DIR`: a directory whose children are `*.oxp` folders. It is copied
  to the remote, mounted read-only at `/addons` and passed to Oolite through
  `OO_ADDITIONALADDONSDIRS`.
- `--no-build`: reuse the existing remote image.

The wrapper syncs the working-tree copy of this directory (no commit needed),
builds the image `wegolite-oolite-reference:<OOLITE_VERSION>` (the tag is read
from the Dockerfile's `ARG OOLITE_VERSION`), runs the container with
`--network none` as a non-root user whose uid and gid match the remote user, and
fetches the outputs whatever the exit code. After any non-zero run exit
(deadline, backstop, a dropped ssh, Ctrl-C) it removes the named container with
`docker rm -f`; if the container cannot be confirmed gone, the remote session
directory is kept and its path printed.

Output layout:

- `screenshots/NN-name.png`: one per `shot`, numbered in order.
- `videos/NN-name.mp4`: one per `record`, numbered in order on their own.
- `logs/Latest.log`: Oolite's own log, written straight into the mount.
- `oolite-stdout.log`: stdout and stderr of the launcher and Oolite.
- `session.txt`: version, AppImage SHA256, UTC times, every step with its status
  and the exit code.
- `snapshots/`: Oolite's own snapshot directory (`OO_SNAPSHOTSDIR`), usually
  empty.
- `wrapper.txt`: local git short SHA and whether the tool tree was dirty, host,
  remote image ID, add-on folder names, container exit code, `fetch=ok` or
  `fetch=failed`, container name, elapsed seconds.
- `xvfb.log`, `import.log`, `ffmpeg.log` (the last recording's warnings), and
  `xwininfo.txt` when no window appeared.

Run one session at a time (one run at a time): concurrent runs share
`~/oolite-reference` and its `.tmp` sync directory on the remote, and can break
each other's sync or build.

Exit codes:

- `0`: ok, including when a last `sleep` is cut short by the deadline.
- `1`: a step failed or Oolite died. This includes a `window` or `waitlog` that
  runs out of the overall deadline (the step is capped to the remaining time and
  fails as a step) and a key xdotool could not send. The outputs are still
  fetched.
- `2`: a bad steps file or OOREF_TIMEOUT, refused before Oolite starts.
- `64`: a usage error, a bad `--timeout` or a refused output directory, before
  any ssh.
- `70`: a sync, build, session-setup or fetch failure. A failed fetch overrides
  the container's code, keeps the remote session directory and prints
  `fetch failed; remote outputs kept at HOST:PATH`; the last line still shows
  `container_exit=`.
- `124`: the runner found the overall deadline expired between steps, or the
  wrapper's outer backstop (`--timeout` + 120 s, then SIGKILL 15 s later) fired.
  In the backstop case `session.txt` may be missing.
- `125`: `docker run` itself failed (daemon error, or no image with
  `--no-build`).
- `255`: ssh failed during the run.
- `137`: the run's ssh was killed (for example by the backstop's SIGKILL).

The last stdout line is `exit=N container_exit=M elapsed=Ss out=DIR`.

## Steps file grammar

One verb per line. Blank lines and `#` comments are allowed. The whole file is
validated before anything starts.

- `window [TIMEOUT]`: wait (default 120 s) for the Oolite window and focus it.
  Must come before the first `key` or window `shot`. TIMEOUT is an integer from
  1 to 99999 with no leading zero.
- `sleep SECONDS`: an integer from 1 to 99999 with no leading zero.
- `key KEYSYM...`: xdotool keysyms matching `[A-Za-z0-9_+]+`, such as `Return`
  or `F5`. Each key is held for half a second, then released. The validator
  checks only the character set, so an unknown keysym or a failed xdotool call
  fails the session with exit 1 (xdotool prints `No such key name` for an
  unknown keysym).
- `waitlog TIMEOUT TEXT...`: wait up to TIMEOUT seconds (an integer from 1 to
  99999 with no leading zero) for a line containing the fixed string TEXT. Each
  `waitlog` searches only the lines after the line the previous successful
  `waitlog` matched; the first one searches from the top of `Latest.log`. A
  match consumes everything up to and including the matched line, so a line that
  satisfied one `waitlog` never satisfies a later one, and a marker logged twice
  satisfies two. A line flushed before the step started still counts if no
  earlier `waitlog` consumed it, because Oolite flushes its log only every 2 s.
  If Oolite exits during the wait, the runner checks the log once more before it
  fails the step. A miss fails the session with exit 1. `session.txt` records
  the matched line number.
- `shot NAME`: capture the window to `screenshots/NN-NAME.png`. NAME matches
  `[A-Za-z0-9_-]+`. `session.txt` records the capture time with the step
  (`step <n>: shot <name> ok <bytes> bytes at=<hh:mm:ss.mmm>`): UTC, the clock
  of the Oolite log in the container, stamped just before the grab, so every
  shot's time carries the same small offset of one grab's duration, which
  leaves the spacing between shots unchanged.
- `record NAME SECONDS`: record the window to `videos/NN-NAME.mp4` for SECONDS
  of real time, an integer from 1 to 120 with no leading zero, and wait for it
  to end. NAME as for `shot`. ffmpeg (x11grab) reads the window's area of the
  display 30 times a second and writes H.264 (yuv420p), so the file repeats a
  frame whenever Oolite draws more slowly than that. `session.txt` records
  the start (`step <n>: record <name> ok <bytes> bytes <seconds>s <width>x<height> at=<hh:mm:ss.mmm>`,
  the clock of `shot`). A recording that fails, during which Oolite exits, that has
  no `window` step before it or does not fit the time left before the deadline
  fails the session with exit 1.

Shipped files:

- `steps/title.steps`: wait for the window, sleep 10 s, capture the title screen.
- `steps/docked.steps`: capture the title screen, press Return (scenario
  screen), capture, press Return again (Normal Start at Lave station), sleep
  10 s and capture the docked status screen. On llvmpipe at 1280x1024 the
  window is up within a few seconds, and 10 s after the start is enough; the
  full smoke run takes about 40 s with a cached image.
- `steps/census-anarchy.steps`, `steps/census-quiet.steps`: the population
  census spike (see the section on the population census spike below). They
  need a probe OXP that is not in the repository.
- `steps/stations-lave.steps`, `steps/stations-zaonce.steps`,
  `steps/stations-biarge.steps`: the Phase 22.1 station measurement (see the
  station section below). They need a probe OXP that is not in the repository.
- `steps/station-faceplate.steps`, `steps/station-bump.steps`: the Phase 22.2
  station collision measurement (see "Station collision measurement (Phase
  22.2)" below). They need a probe OXP that is not in the repository.
- `steps/scene-colour-lave-card.steps`, `steps/scene-colour-lave-scene.steps`,
  `steps/scene-colour-oresri.steps`, `steps/scene-colour-isence.steps`,
  `steps/scene-colour-biramabi-card.steps`, `steps/scene-colour-biramabi-scene.steps`:
  the Phase 22.3 scene colour measurement (see "Scene colour measurement (Phase
  22.3)" below). They need a probe OXP that is not in the repository.
- `steps/wreck-lifetime.steps`: the Phase 23 wreck lifetime measurement (see
  "Wreck lifetime measurement (Phase 23)" below). It needs a probe OXP that is
  not in the repository.
- `steps/bump-rotated.steps`: the Phase 23 slow-bump jam against a turned
  Python (see "Slow-bump jam against a turned ship (Phase 23)" below). It needs
  a probe OXP that is not in the repository.
- `steps/law-probe.steps`: the Phase 25 law measurement (see "Law measurement
  (Phase 25)" below). It needs a probe OXP that is not in the repository.
- `steps/sun-close-lave.steps`, `steps/sun-close-oresri.steps`,
  `steps/sun-close-isence.steps`: the Phase 28 close-range sun measurement (see
  "Close-range sun measurement (Phase 28)" below). They need a probe OXP that is
  not in the repository.
- `steps/sun-close-video-lave.steps`, `steps/sun-close-video-oresri.steps`: the
  Phase 28 footage of the corona's shimmer (see "Close-range sun footage (Phase
  28)" below). They need a probe OXP that is not in the repository.
- `steps/abandonment-staged.steps`, `steps/capsule-journey.steps`: the Phase 33
  abandonment and capsule measurement (see "Abandonment and capsules (Phase
  33)" below). They need a probe OXP that is not in the repository.

## Writing a measurement OXP

Keep it outside the repository, as `<name>.oxp/Config/script.js`, and pass its
parent with `--addons`. It is a world script (`Config/script.js` is read when
there is no `world-scripts.plist`, `OOScript.m:54-66`). Set `this.name`,
`this.author` and `this.version`, and do the work in `this.startUp`.

Log with the two-argument form, `log(this.name, "text")`. The one-argument form
logs under `script.debug.message`, which inherits `$scriptDebugOn = no` in
`logcontrol.plist`, so it never reaches `Latest.log` (`OOJSGlobal.m:230-260`).
The two-argument form uses the first argument as the log class, and unknown
classes are on by default.

Oolite flushes its log asynchronously every 2.0 s and has no signal handler, so
end a steps file with `waitlog` on the line you need. The runner also waits 3 s
before it terminates Oolite.

At startup `Latest.log` records the `Resource paths` (the `/addons/<name>.oxp`
entry) and the loaded world scripts, which is the quickest check that the OXP
was found.

Do not add a `manifest.plist`. With one the folder is treated as an OXZ, a
missing `required_oolite_version` is logged (`oxp.noManifest`), and the OXP is
then absent from the `Resource paths`, so neither its scripts nor its
`Config/scenarios.plist` load. Without a manifest it loads as a classic OXP.

## Population census spike (Phase 22, D-07)

**The question.** Can headless Oolite in this container start in a chosen
system through a scenario save and dump a census of the ships the populator
placed, so that Phase 26 (QUAL-13) can compare Wegolite's initial population
with the real one? The roadmap rated this LOW; a "no" would have been a valid
answer.

**The answer: yes.** One run takes 37 to 43 s on the remote machine with a
cached image, ends with exit 0, and `Latest.log` holds one `CENSUS-SHIP` line
per ship. Six runs were made (three per system, galaxy 0).

### Mandatory first check (assumption A6)

`Resources/Scripts/oolite-populator.js` inside the AppImage has the same
SHA256 as the checkout's copy, `96a734a6cfc1ee39a7db7798716101640887e58d5fe947e56e2fcc4946e04df4`
(read with `docker run --rm --entrypoint sh wegolite-oolite-reference:1.93.1-255 -c "find /opt/oolite -name oolite-populator.js -exec sha256sum {} +"`;
the file is at `/opt/oolite/share/oolite/Resources/Scripts/`). The 14 commits
of version skew did not touch the populator, so a census comparison is a
comparison with the script Wegolite ported.

### Route

1. A throwaway OXP, `census-probe.oxp`, outside the repository (below), adds two
   scenarios through `Config/scenarios.plist`; they appear after the four
   built-ins. Each scenario is a copy of `oolite-standard.oolite-save` with the
   keys `galaxy_id` and `system_id` added (the current save format: the
   system is addressed by id, so no chart-coordinates-to-seed mapping is
   needed) plus `current_system_name`, `galaxy_coordinates` and
   `target_system_name`/`target_coordinates` rewritten to match.
2. The steps select the scenario on the "Start New Commander" screen and press
   Return. `loadPlayerFromFile` then calls `populateNormalSpace` during the
   load, so the system is populated while the player is docked
   (`PlayerEntityLoadSave.m:640-643`).
3. The probe's world script logs from `missionScreenOpportunity`, which fires
   right after the load, one `CENSUS-SHIP` line per entry of `system.allShips`
   and then `CENSUS-DONE`; the steps `waitlog` on the sentinel.

**Menu arithmetic (the one real obstacle).** The runner holds every key for
0.5 s, Oolite repeats a held arrow key, and one press therefore moves the
selection TWO rows. The seven selectable rows (Return to Menu, the four
built-ins, the two probe scenarios) wrap and start on the first built-in, so
two Down presses select the anarchy scenario and one Up press (which wraps to
the last row) selects the quiet one. Four Down presses landed on the second
row in two runs; 4 s pauses between presses did not change that. The probe logs
the system name and id, so a wrong landing shows in `Latest.log`.

### The probe (not committed)

`/home/opencode/oolite-probes/population-census/census-probe.oxp/` holds:

- `Config/script.js`: a world script (`this.name = "population-census"`).
  `this.missionScreenOpportunity` runs the census once (a 25 s `Timer` from
  `startUp` is the fallback). It logs, with the two-argument `log(this.name, ...)`:
  `CENSUS-BEGIN` (system name, id, galaxy, government, tech level, number of
  entries, docked), then per entry `CENSUS-SHIP` with `dataKey`, `primaryRole`,
  `roles`, `isStation`, `isCargo`, `isPolice`, `isPirate`, `isTrader`,
  `isThargoid`, `isDerelict`, `bounty`, `group.count` and `escortGroup.count`,
  then `CENSUS-NEIGHBOURHOOD` (`system.info.systemsInRange().length`,
  `systemsInRange(3.5).length`, and
  `worldScripts["oolite-populator"]._systemIsBottleneck(locals, seconds)`, with
  `seconds` rebuilt the way the populator builds it), then `CENSUS-DONE`.
- `Config/scenarios.plist`: two entries, "Census anarchy (Qudira)" and "Census
  quiet (Teanrebi)", each with `file`, `name`, `description` and
  `model = "cobra3-player"`.
- `Scenarios/census-anarchy.oolite-save` (galaxy 0, system id 116, Qudira,
  government 0) and `Scenarios/census-quiet.oolite-save` (galaxy 0, system id
  18, Teanrebi, government 7).

Any other system is a new copy of the save with another `system_id` (and
`galaxy_id`) and a new `scenarios.plist` row, plus the matching number of key
presses in a steps file. No file of the probe, no scenario save and no Oolite
output is committed.

### Repeat the run

```sh
tools/oolite-reference/run-remote.sh \
  --steps tools/oolite-reference/steps/census-anarchy.steps \
  --addons /home/opencode/oolite-probes/population-census \
  --out /tmp/oolite-census-anarchy-N --timeout 300
# the quiet system: --steps tools/oolite-reference/steps/census-quiet.steps
grep -c CENSUS-SHIP /tmp/oolite-census-anarchy-N/logs/Latest.log
```

The census differs from run to run (three runs of Qudira gave 64, 85 and 99
NPC ships), so each run is one sample; run it as often as the comparison
needs. Add `--no-build` after the first run. Exclude from the counts the
player, `asteroid`, `buoy`, `buoy-witchpoint` and every entry with
`station=true`.

### Result (three samples per system, NPC ships)

NPC ships exclude the player, the asteroids (34 in Qudira, 44 in Teanrebi), the
two buoys and the stations (the coriolis, a rock hermit and, in Qudira, a pirate
hermit). "Port" is Wegolite's `populateSystemWorld` for the same system, the
mean over census epochs 1 to 20 (`tests/helpers/population-census.ts`), with
epoch 1 (the docked-launch epoch) in brackets. The port has no assassins and
no medium or heavy hunters (WORLD-08b cuts, `FIDELITY.md`), so "hunter" is the
light `hunter` role only. Counts are a distribution: there is no pass
threshold here; QUAL-13 writes thresholds first in Phase 26.

| System                  | Source               | NPC ships | trader    | pirate    | hunter (light) | police    | escort    | assassin |
| ----------------------- | -------------------- | --------- | --------- | --------- | -------------- | --------- | --------- | -------- |
| Qudira (anarchy)        | Oolite run 1         | 99        | 8         | 57        | 8              | 1         | 17        | 6        |
| Qudira                  | Oolite run 2         | 85        | 6         | 58        | 4              | 1         | 16        | 0        |
| Qudira                  | Oolite run 3         | 64        | 9         | 32        | 16             | 1         | 0         | 4        |
| Qudira                  | Port, mean (epoch 1) | 77.2 (96) | 6.4 (7)   | 53.9 (68) | 2.7 (3)        | 1 (1)     | 13.3 (17) | 0 (cut)  |
| Teanrebi (government 7) | Oolite run 1         | 80        | 16        | 13        | 20             | 24        | 2         | 1        |
| Teanrebi                | Oolite run 2         | 83        | 11        | 16        | 29             | 22        | 0         | 0        |
| Teanrebi                | Oolite run 3         | 84        | 16        | 14        | 20             | 28        | 0         | 0        |
| Teanrebi                | Port, mean (epoch 1) | 67.0 (28) | 16.5 (11) | 12.4 (4)  | 8.7 (0)        | 28.9 (13) | 0.7 (0)   | 0 (cut)  |

The medium and heavy hunters the port cuts account for 0 to 6 more NPC ships per
Oolite run (Qudira 2, 0, 2; Teanrebi 4, 5, 6); they are in the NPC total but not
in the "hunter (light)" column.

Native neighbourhood facts (`system.info.systemsInRange()`, the 3.5 LY range
and `_systemIsBottleneck`) equal the port's `buildNeighbourhood` for both
systems: Qudira 8 / 3 / false and Teanrebi 8 / 3 / false in all six runs and in
the port.

What the numbers say, without a threshold: the totals, the pirates, the
traders, the police and the escorts sit inside the spread of the real samples
(NPC ships 64 to 99 against the port's 41 to 110 in Qudira, 80 to 84 against
28 to 86 in Teanrebi). The light hunters do not: 20, 29 and 20 in Teanrebi
against a port range of 0 to 15 (mean 8.7), and 8, 4 and 16 in Qudira against
0 to 6 (mean 2.7). Three samples are too few to call that a port bug, but it is
the first place QUAL-13 should look.

### What it means for Phase 26

Use the real-Oolite census; it does not have to fall back to the oracle only.
It costs about 40 s per sample per system and can address any system of any
galaxy by `galaxy_id` and `system_id`. A distribution needs many samples: the
anarchy's NPC count alone spread from 64 to 99 in three runs, so QUAL-13 should
plan on at least 20 runs per system (about 15 minutes) and compare
distributions, not single runs. The probe must be rebuilt outside the
repository, as described above.

## Station measurement (Phase 22.1)

**What and why.** Phase 22.1 (WORLD-20) gives each system the main station Oolite
builds from `planetinfo.plist`'s `station` key (`Universe.m:1550`): Coriolis,
Dodecahedron or Icosahedron. Plan 22.1-01 measured the three stations in this
container before any station code changed, so the content build is pinned to
Oolite's own numbers. The numbers are committed as
`tests/fixtures/oolite-reference/stations.json` (numbers only, every one the string
`String(value)` exactly as the probe logged it), and
`tests/content/stations-oracle.test.ts` compares them with the compiled records.

**Mismatch rule MS-2** (quick task 261117-jji): EQUAL is the same float32
string, ROUNDING a relative difference of at most 1e-6, anything else DIFFERS. A
DIFFERS stops the work and is investigated (decision O1); it is never committed
as a pass.

### The probe (not committed)

`/home/opencode/oolite-probes/station-measure/station-measure.oxp/` holds:

- `Config/script.js`: a world script (`wegolite-station-measure` 0.0.1). In Run A
  (Normal Start at Lave) it spawns each station 100 km or more from the player
  with `system.addShips("[<key>]", 1, position)` and logs, with the two-argument
  `log(this.name, ...)`, one `STATION` line (`name`, `mass`, `collisionRadius`,
  `boundingBox` and `station_roll` read from `Ship.shipDataForKey(key)`, not the
  live `ship.roll`), one `SUB` line per solid subentity (`dataKey`, `isDock`,
  `mass`, `collisionRadius`, `position`, `boundingBox`; the dock's bounding box is
  the port, `DockEntity.m:1044-1045`) and one `TUNNEL` line. It then launches the
  player and runs two blockage trials per station as quick task 261117-lka ran
  them: the station frozen with `oolite-nullAI.js`, the player 1 m inside and 1 m
  outside r = sqrt(0.1 x mass), `beginHyperspaceCountdown(5)`, and the
  `playerJumpFailed` reason logged as `BLOCK`. Last it holds the player on each
  station's dock axis 3 collision radii in front of the dock for 15 s and logs
  `POSE`, the cue for the exterior picture. `STATIONS-DONE` ends the session. In
  Run B (any other system) it logs `MAIN` for `system.mainStation` and
  `STATIONS-DONE`.
- `Config/scenarios.plist`: two scenarios, "Station measure (Zaonce)" and
  "Station measure (Biarge)", appended after the four built-ins.
- `Scenarios/station-zaonce.oolite-save` (galaxy 0, system id 129, an Icosahedron
  system) and `Scenarios/station-biarge.oolite-save` (system id 3, a Dodecahedron
  system): copies of the population census save with `system_id`,
  `current_system_name`, `galaxy_coordinates` and the `target_*` keys rewritten.
- `reference/`: the reference pictures (below).

No file of the probe, no scenario save, no log and no picture is committed. The
floats are copied from `Latest.log` by a scratch script, never retyped.

### Repeat the runs

```sh
tools/oolite-reference/run-remote.sh --steps tools/oolite-reference/steps/stations-lave.steps \
  --addons /home/opencode/oolite-probes/station-measure --out /tmp/oolite-stations-lave --timeout 300
tools/oolite-reference/run-remote.sh --steps tools/oolite-reference/steps/stations-zaonce.steps \
  --addons /home/opencode/oolite-probes/station-measure --out /tmp/oolite-stations-zaonce --timeout 300
tools/oolite-reference/run-remote.sh --steps tools/oolite-reference/steps/stations-biarge.steps \
  --addons /home/opencode/oolite-probes/station-measure --out /tmp/oolite-stations-biarge --timeout 300
```

Run A takes about two minutes, each Run B about 40 s. Add `--no-build` after the
first run. The Run B menu arithmetic is the census one (one key press moves the
selection two rows; the seven selectable rows start on Normal, so two Down
presses select Zaonce and one Up wraps to Biarge), and the logged system name
proves the landing: `MAIN system=Zaonce` and `MAIN system=Biarge`.

### Result (Oolite 1.93.1-255, measured 2026-11-27)

| Station                | Mass        | Collision radius  | Dock port (x, y, z, m)      | Blockage radius (m) | Verdict                                                                 |
| ---------------------- | ----------- | ----------------- | --------------------------- | ------------------- | ----------------------------------------------------------------------- |
| `coriolis-station`     | 515,483,904 | 779.3702392578125 | 103.412 x 241.888 x 250     | 7,179.72            | EQUAL to the compiled record (port ROUNDING)                            |
| `dodecahedron-station` | 912,357,312 | 832.2093505859375 | 210.362 x 81.0268 x 250     | 9,551.74            | EQUAL to the research preview (dock numbers ROUNDING); not compiled yet |
| `icosahedron-station`  | 826,313,024 | 940.7927856445312 | 82.1076 x 238.546 x 273.278 | 9,090.18            | EQUAL to the research preview (dock numbers ROUNDING); not compiled yet |

Every station blocked a jump 1 m inside its radius and not 1 m outside. The main
stations Oolite builds in Zaonce (g0-s129, `icosahedron`) and Biarge (g0-s3,
`dodecahedron`) have the spawned stations' name, mass, collision radius and
bounding box: the planetinfo key selects the same shipdata entry. Oolite builds
both from one template, so the run cannot reveal a separate "built" mass.

`tunnel_corners`, `tunnel_start_angle` and `tunnel_aspect_ratio` are recorded as
Oolite's defaults (4, 45, 2.67, `Universe.m:2897-2899`) because none of the three
stations authors them. They only shape the docking break pattern, which Wegolite
does not draw (D17); the dock port is the dock subentity's bounding box.

### Reference pictures

`/home/opencode/oolite-probes/station-measure/reference/` holds five pictures,
outside the repository and never committed (CC BY-NC-SA Oolite output), for plan
22.1-13's manual look:

- `exterior-coriolis.png`, `exterior-dodecahedron.png`,
  `exterior-icosahedron.png`: the player 3 collision radii in front of each
  station's dock, facing it (the pose of Run A).
- `launch-zaonce.png`, `launch-biarge.png`: the first moment of a launch from the
  main station of Zaonce (Icosahedron) and Biarge (Dodecahedron), looking out of
  the dock slot. The picture shows Oolite's launch tunnel, the break pattern that
  Wegolite does not draw (D17); the shot has to come right after the `F1` key
  (one 1.5 s later is a black tunnel, one 3 s later already shows the planet).

If the directory is gone, run the three commands above and copy the shots again
from the `screenshots/` of each `--out` directory (`exterior-*` from Run A,
`launch-*` from the two Run B directories). A shot under 100 KB is a probable
black frame and is retaken. If the reference container cannot run, plan 22.1-13
records its manual look as made without reference pictures.

## Station collision measurement (Phase 22.2)

**What and why.** Phase 22.2 makes the main station a collider for NPC ships
(E-135) and ports the player's contact with the Coriolis. Two numbers were
measured in this container before anything was ported. D-06a: the player's
rebound against the station and the split of the damage between the shields and
the energy bank, by flying the Cobra into the faceplate at 3 and 5 m/s. D-03a:
how long Oolite keeps a player jammed against a movable ship, and whether the
other body's own `collideWithShip` call (the E-131 push) takes part, by bumping
an inert Python at 3 and 10 m/s. The numbers are committed as
`tests/fixtures/oolite-reference/station-collision.json` (numbers only, every
one the string `String(value)` exactly as the probe logged it, the bump counts
and seconds computed from the logged frames by a scratch script), and
`tests/sim/combat/station-collision.oolite.test.ts` replays every faceplate
contact through the kernel.

### The probe (not committed)

`/tmp/oolite-probes/station-collision/<session>/station-collision.oxp/Config/script.js`
is a world script (`wegolite-station-collision` 0.0.1) generated from one
template, with one `CONFIG` object at its top per session (`session`,
`approachSpeed`, and `lateral` and `alongF` for a faceplate session or
`startFactor` for a bump session). The session directories are `faceplate-3`,
`faceplate-5`, `bump-3` and `bump-10`. No file of the probe, no log and no
screenshot is committed (CC BY-NC-SA Oolite output).

- Normal Start docks the player at Lave; the script launches after 3 s, waits
  for the engine speed to be 0 (`player.ship.maxSpeed = 0` from then on) and
  removes every other ship within 30 km (every 0.5 s in a faceplate session).
- Faceplate: it puts the player 300 m beside the Coriolis dock axis (outside the
  1.5 x corridor footprint) and 600 m out along the station's forward axis, nose
  to the faceplate, holds the pose for 1 s with full shields and energy, then
  asserts the player's velocity (the approach speed toward the faceplate) in the
  frame callback of every frame until the first `shipCollided`. Oolite brakes the
  drift at `thrust` 32 m/s^2 (`PlayerEntity.m:3387-3388`), so an unasserted 3 m/s
  would die inside one frame.
- Bump: it spawns one Python 300 km from the origin (the cross product of the
  planet and sun directions, as the quick task 261117-lka blockage runs did),
  freezes it with `oolite-nullAI.js`, puts the player 1.5 times the sum of the two
  collision radii from its centre (not the 3 times the plan named: at 3 m/s that
  would not reach contact inside the 300 s session limit), nose to it, and asserts
  the approach velocity the same way.
- Frame callbacks run after `[UNIVERSE update:]`, so the sample of callback n is
  the state the collision pass of frame n tested, and the `shipCollided` it
  produces fires in update n + 1 (the 18-20 method). The log has one `F` line per
  frame (frame time, engine speed, positions, velocities, the player's forward
  vector, shields and energy, and for a bump the Python's position, velocity and
  energy), one `CONTACT` line per player `shipCollided` (the contacted entity,
  `isSubEntity`, mass), one `SETUP` line, and `COLLISION-DONE` (3 s after the first
  contact) or `BUMP-DONE` (10 s after it). A session that never logs `CONTACT` is a
  set-up error, never a pass.
- Only the player's `shipCollided` is observed (a world script receives the
  player's events). The other body's own call is read from the frames instead:
  see `pushFrames` below.

### Repeat the runs

```sh
tools/oolite-reference/run-remote.sh --steps tools/oolite-reference/steps/station-faceplate.steps \
  --addons /tmp/oolite-probes/station-collision/faceplate-3 --out /tmp/oolite-station-faceplate-3 --timeout 300
tools/oolite-reference/run-remote.sh --steps tools/oolite-reference/steps/station-faceplate.steps \
  --addons /tmp/oolite-probes/station-collision/faceplate-5 --out /tmp/oolite-station-faceplate-5 --timeout 300
tools/oolite-reference/run-remote.sh --steps tools/oolite-reference/steps/station-bump.steps \
  --addons /tmp/oolite-probes/station-collision/bump-3 --out /tmp/oolite-station-bump-3 --timeout 300
tools/oolite-reference/run-remote.sh --steps tools/oolite-reference/steps/station-bump.steps \
  --addons /tmp/oolite-probes/station-collision/bump-10 --out /tmp/oolite-station-bump-10 --timeout 300
```

A faceplate run takes 1 to 2 minutes and a bump run 1 to 2 minutes. Add
`--no-build` after the first run. The frame time depends on the remote machine's
load (0.15 to 0.25 s here); the replay takes it from the log, never from a
constant.

### The replay rule

For each faceplate contact the test feeds the frame before the contact (`pre`:
position, velocity, forward vector, shields, energy) to `collideWithShip` with the
station as the other side (its logged mass, position and velocity, never
destroyable), adds `dv1`, applies the player's drift braking for the contact
frame's time (`brakePlayerDrift`, thrust 32) and compares the result with the
velocity of the frame after (`post`) within 0.001 m/s per component. It routes
`dam1` through `routeScrapeDamage` (the offset from the player to the station,
the player's forward), then recharges for the frame (`rechargeEnergyAndShields`:
the player's update recharges after `manageCollisions`, `PlayerEntity.m:2401-2402`),
and compares both shields and the energy with `post` within 0.001 points, as plan
18-20 did. The position is not compared: the C's nudge is `10 x getTimeDelta`
(`ShipEntity.m:11138`), so it depends on the machine's frame time, and the
kernel's nudge is the fixed tick. A comparison outside the tolerance is a DIFFERS,
never committed as a pass.

The bump records are numbers for the owner's E-131 decision, not a replay. A bump
record holds `firstContactFrame` and `lastContactFrame` (update numbers: the
callback number in the `CONTACT` line plus one), `jamFrames` (first to last
inclusive), `jamSeconds` (the sum of the frame times of those updates, listed in
`frameDts`), `contactFrames` (updates with a `CONTACT`), `pushFrames` and
`otherCallPushFrames`. A push frame is an update in the jam in which the player's
displacement, divided by the frame time, differs from its velocity at the frame
start by 1 m/s (plus or minus 0.05) along the line of centres, away from the
Python, while the pair was not closing. The plan defined it on the player's
velocity after the frame, but the drift braking (32 m/s^2 times a 0.19 s frame)
removes a 1 m/s push inside the same update, so the velocity sample never shows
it and the displacement does. `otherCallPushFrames` counts the push frames in
which the pair was separating faster than 1 m/s at the frame start (so the
player's own call returned early, `ShipEntity.m:11080`) and only the Python's call
can have pushed: that is the E-131 case.

### Result (Oolite 1.93.1-255, measured 2026-11-28)

| Session       | Speed (m/s) | What                                                                                                                                   | Outcome                                                                                                                                              | Verdict |
| ------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| `faceplate-3` | 3           | closing speed on the line of centres 2.629 m/s (the nose is not on that line), frame 0.25 s                                            | contact with the station itself (mass 515,483,904); rebound 49.0 x = 128.82 m/s; forward shield 128 to 57.23 (dam1 71.27 less one frame of recharge) | SAME    |
| `faceplate-5` | 5           | closing speed on the line of centres 4.381 m/s, frame 0.242 s                                                                          | rebound 49.0 x = 214.65 m/s; dam1 197.88: forward shield 128 to 0.48 and energy 256 to 186.61                                                        | SAME    |
| `bump-3`      | 3           | Cobra against an inert Python (mass 266,518.47, radius 74.648), centres 49.24 m apart on the frame the contact was found, frame 0.19 s | jam 7 frames, 1.344 s; push in 6 frames, all the player's own call; none from the Python's call                                                      | numbers |
| `bump-10`     | 10          | the same, centres 77.46 m apart on that frame, frame 0.18 s                                                                            | jam 19 frames, 3.549 s; push in 18 frames, all the player's own call; none from the Python's call                                                    | numbers |

Findings beyond the plan's expectations:

- In every faceplate contact `collideWithShip` ran with the whole station as the
  other side: with the station as the prime of `doOctreesCollide` the contacted
  entity is the player, so the faceplate subentity (mass 58,255,096) never
  answers. The rebound is the station's mass ratio, 49.0 x, along the line from the
  player to the station's centre, not along the nose (the research's 257.7 for 5
  m/s assumed the nose on the line of centres).
- The C's nudge puts the player inside the station: it moves `self` by
  `t x v1a` toward the other (`ShipEntity.m:11140-11141`), 10 frame times of the
  rebound speed, 320 m at 0.25 s frames and 129 m/s. The player then sits inside
  the hull and every later frame is another contact. At Wegolite's fixed 1/120 s
  the same rule moves it 10.7 m.
- The jam of a bump is a frame-time effect. After the first contact the player's
  drift is braked to 0 inside the frame and both bodies sit at rest, so the pair
  has zero relative speed and the 1 m/s solution of the player's own call
  (`ShipEntity.m:11096-11099`) pushes the pair apart by 1 m/s times one frame, 0.19
  m, per frame. The Python's call is removed from its list by the player's call
  (`:11150`) and never runs. Wegolite's own jam, for the owner's comparison
  (a scratch Vitest under `/tmp/wegolite-22.2-bump/`, never committed: the real
  `stepSim` with collisions on, `fullHullTable()`, an inert Python, the player's
  engine at rest with its drift asserted at the approach speed until the first
  contact tick and nothing after, 11 lateral offsets of 0 to 40 m and the Python's
  yaw 0 and 1 rad; the jam is counted from the first contact tick to the last
  tick with an octree overlap, run stopped at 1,500 ticks after the first
  contact): with the Python's nose aligned, 2 to 3 ticks (0.017 to 0.025 s) in all
  18 contacts at 3 and at 10 m/s; with the Python turned 1 rad, every one of the 18
  contacts was still overlapped when the run was stopped (1,502 ticks, 12.5 s or
  more); a lateral offset of 40 m on y or on both axes missed the Python. The
  jam is pose-dependent in both engines, and Oolite's jam length measured here is
  not a property of the push: in all 24 push frames of the two bumps the push
  came from the player's own call, none from the Python's (`otherCallPushFrames`
  0), so the E-131 timing did not take part.

## Scene colour measurement (Phase 22.3)

**What and why.** Phase 22.3 changes Wegolite's output contract (tone mapping, WORLD-22), lights
the scene with the sun's colour and Oolite's ambient (WORLD-23, WORLD-24), ports the sun, corona,
stars and dust colours (WORLD-25, WORLD-27) and adds the station flashers. Plan 22.3-01 measured the
bytes real Oolite draws for all of that in this container, once, before any render code changed. The
numbers are committed as `tests/fixtures/oolite-reference/scene-colour.json` (numbers only, every one
a string: `String(value)` as the probe logged it, or a reader mean rounded to 4 decimals and printed
the same way), and `tests/render/scene-colour.oolite.test.ts` checks its shape and its physical
consistency.

The instrument is a **calibration card** the probe adds: a flat box of 240 m x 120 m x 4 m whose
front face carries a 256 x 128 texture of eight uniform tiles (grey 30, 87, 150, 220; (200, 60, 60),
(60, 200, 60), (60, 60, 200), white). Its material has `specular_color = (0, 0, 0)` and no normal
map, so Oolite's `SynthSpecular` returns before it sets `uGloss`
(`OOMaterialConvenienceCreators.m:510-515`) and the shader falls back to gloss 0.5
(`OOShaderMaterial.m:246-248`): the card is drawn with Oren-Nayar at gloss 0.5, which the first
capture confirmed (the gloss self-check below). A real hull face is not decision-grade: its texel
mean under the diffuse, normal and specular maps is unknown, whereas every card tile's albedo is
known. The Coriolis faces, the planet, the sun and the rest are real-scene points for the later
plans.

### The probe (not committed)

One probe directory per session, `/home/opencode/oolite-probes/scene-colour-<session>/scene-colour.oxp/`
for `lave-card`, `lave-scene`, `oresri`, `isence`, `biramabi-card` and `biramabi-scene`, each a copy of
one OXP generated by a scratch script:

- `Config/script.js`: a world script (`wegolite-scene-colour` 0.0.2) whose first line is the session's
  `CONFIG` (session name, expected system and `sun_color`, pose list, hold times). It logs `SETUP`
  (session, system, `sun_color`, `ambient_level`, `oolite.gameSettings.detailLevel` and
  `sdr-tone-mapper`, the field of view) and stops on a wrong system or `sun_color`, launches after
  3 s, hides the HUD (`player.ship.hudHidden`), removes every NPC ship within 60 km once a second, and
  runs each pose on a frame callback that re-sets the held positions, orientations and velocities on
  every frame. Each pose logs one `POSE` line with a serial, the pass, the logged geometry (the eye,
  the player's basis and view offset, the sun and planet) and, for the card, one `TILE` line per tile
  (its world centre and NdotV).
- `Config/shipdata.plist`: `wegolite-card` (black specular) and `wegolite-card-spec` (white specular,
  gloss 0.5: Fresnel 1, so no diffuse term), both `oolite-nullAI.js`.
- `Models/wegolite-card.dat` (every face with its own vertices, so no normal smoothing) and
  `Textures/wegolite-card.png`.
- For Oresri (g0-s43), Isence (g0-s35) and Biramabi (g0-s228): `Scenarios/scene-<system>.oolite-save`,
  a copy of the 22.1 Run B save with `system_id`, `current_system_name`, `galaxy_coordinates` and the
  `target_*` keys rewritten, and a `Config/scenarios.plist` that lists it eight times (below).

No file of the probe, no card texture, no scenario save, no log and no screenshot is committed (CC
BY-NC-SA Oolite output, PROJECT.md D-08).

**Menu.** One 0.5 s key press moves the scenario-screen selection one to three rows (Oolite repeats a
held arrow key every 0.2 s, `KEY_REPEAT_INTERVAL`, `PlayerEntity.h:311`, and the count depends on the
frame timing): two Down presses landed once on Normal + 2 rows and once on Strict Mode. A scenario
session therefore lists its one scenario eight times, which fills the first page (12 rows, no "more"
row), and presses Up three times from Normal: 3 to 9 rows through Return to Menu and round the wrap
always end on a copy. `SETUP` names the system, so a wrong landing shows in `Latest.log`.

### Repeat the runs

```sh
# Lave (Normal Start): the card session and the scene session
flock /tmp/wegolite-remote-run.lock tools/oolite-reference/run-remote.sh \
  --steps tools/oolite-reference/steps/scene-colour-lave-card.steps \
  --addons /home/opencode/oolite-probes/scene-colour-lave-card \
  --out /tmp/oolite-scene-lave-card-try<k> --timeout 600 --no-build
flock /tmp/wegolite-remote-run.lock tools/oolite-reference/run-remote.sh \
  --steps tools/oolite-reference/steps/scene-colour-lave-scene.steps \
  --addons /home/opencode/oolite-probes/scene-colour-lave-scene \
  --out /tmp/oolite-scene-lave-scene-try<k> --timeout 900 --no-build
# Oresri and Isence (scenario saves): card poses and scene poses in one session each
flock /tmp/wegolite-remote-run.lock tools/oolite-reference/run-remote.sh \
  --steps tools/oolite-reference/steps/scene-colour-oresri.steps \
  --addons /home/opencode/oolite-probes/scene-colour-oresri \
  --out /tmp/oolite-scene-oresri-try<k> --timeout 600 --no-build
flock /tmp/wegolite-remote-run.lock tools/oolite-reference/run-remote.sh \
  --steps tools/oolite-reference/steps/scene-colour-isence.steps \
  --addons /home/opencode/oolite-probes/scene-colour-isence \
  --out /tmp/oolite-scene-isence-try<k> --timeout 600 --no-build
# Biramabi (scenario save): the card session (with the specular card) and the scene session
flock /tmp/wegolite-remote-run.lock tools/oolite-reference/run-remote.sh \
  --steps tools/oolite-reference/steps/scene-colour-biramabi-card.steps \
  --addons /home/opencode/oolite-probes/scene-colour-biramabi-card \
  --out /tmp/oolite-scene-biramabi-card-try<k> --timeout 600 --no-build
flock /tmp/wegolite-remote-run.lock tools/oolite-reference/run-remote.sh \
  --steps tools/oolite-reference/steps/scene-colour-biramabi-scene.steps \
  --addons /home/opencode/oolite-probes/scene-colour-biramabi-scene \
  --out /tmp/oolite-scene-biramabi-scene-try<k> --timeout 600 --no-build
```

The sessions took 164 s (Lave card), 520 s (Lave scene), 324 s (Oresri), 323 s (Isence), 295 s
(Biramabi card) and 342 s (Biramabi scene) on the remote machine. The nebula direction of the Lave
scene session, (0, -1, 0) in the system frame, was chosen by one scouting run before it: fourteen shots
along the six axes and the eight cube corners, the brightest smooth 25 x 25 sky patch away from the sun
and the planet.

`run-remote.sh` refuses a non-empty `--out`, so every attempt writes into a fresh
`/tmp/oolite-scene-<session>-try<k>`; the run the fixture is read from is renamed
`/tmp/oolite-scene-<session>-accepted`. Each run holds the remote lock the browser wrapper uses. Add
`--no-build` after the first image build.

### Settings recorded with the numbers

| Setting                | Value                                                                                      | Source                                      |
| ---------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------- |
| Oolite build           | 1.93.1-255 (AppImage SHA256 as above)                                                      | `session.txt`                               |
| Detail level           | `DETAIL_LEVEL_EXTRAS` in every session                                                     | `oolite.gameSettings.detailLevel` (`SETUP`) |
| SDR tone mapper        | `OOSDR_TONEMAPPER_ACES`                                                                    | `oolite.gameSettings["sdr-tone-mapper"]`    |
| Renderer               | llvmpipe (LLVM 15.0.6, 256 bits), OpenGL 4.5 compatibility                                 | `Latest.log`                                |
| Window                 | 1280 x 720 (Xvfb screen 1280 x 1024)                                                       | the PNG size                                |
| Device pixel ratio     | 1 (a constant: the script API exposes none)                                                | `entrypoint.sh:147`                         |
| Field of view          | `fovValue` 57.2 (horizontal)                                                               | `oolite.gameSettings.fovValue`              |
| Saturation             | 1 (the default; no key changes it)                                                         | `MyOpenGLView.m:249`                        |
| Gamma-correct textures | on (no `no-gamma-correct` preference is set)                                               | `OOShaderMaterial.m:251-254`                |
| Bloom                  | on as launched (pass 1), off after one F9 (pass 2), checked per session                    | `Universe.m:471`, F9                        |
| Dither                 | `random() / 255`, mean 0.5 level, not removed                                              | `oolite-final.fragment:851`                 |
| Direct-vision glare    | on at 40 sun radii; `sunGlareFilter` 1 for the `sun-close` pose only (0.97 read, restored) | `OOSunEntity.m:550-579`                     |

**Bloom check.** In every session the bloom-on pass must read at least 3 levels above the bloom-off pass on
some channel of a patch beside a bright emitter. The card sessions read a 9 x 9 patch of the
(60, 60, 200) tile 6 px from its border with the white tile, and, where that moves by less than 3
levels, the same patch 1 px from the border. The scene sessions read the `sun-surround` patch (3 sun
radii out at 40 radii), which stays at the dither floor in both passes, so they read the centre of the
40-radii sun disc instead, a dark area inside the saturated ring. Every session passed.

### Projection, timing and the reader

- **Projection.** Oolite's in-flight frustum has a half-width tangent of `tan(fovValue / 2)`
  (`Universe.m:4440-4449`): `fovValue` 57.2 is the horizontal field of view, so f = 640 / tan(28.6 deg)
  = 1173.9 px in the 1280 x 720 window, the pixels square and the principal point the window's
  centre. The eye is the ship's position plus the Cobra Mk III's forward view offset (0, 7.25, 31) m
  (`shipdata.plist:1345`): the card, placed 300 m from the ship's centre, is 269 m from the eye and
  sits 32 px below the centre. The probe logs the player's basis and view offset in every `POSE`
  line, and the reader computes every tile's NdotV and every lobe's angles from the eye; the projected
  card outline lands within 2 px of its measured edges.
- **Timing.** Each pose is held 12 s (the flasher poses 20 s, the dust poses 45 s); a shot is taken
  3 s after its `waitlog` match, because Oolite flushes `Latest.log` every 2 s; `sleep` takes integers
  only. In the Phase 22.3 runs `session.txt` recorded no time per step and the screenshots carry no
  timestamp chunk, so the spacing of their back-to-back shots is not recorded (since Phase 28 the shot
  line carries `at=`, see "Steps file grammar"); a flasher row names its shot (`shot-0` to `shot-7`).
- **Rectangle rule (card).** Inside each tile's projected outline (shrunk by 6 px) the reader takes
  the largest 4-connected region within 6 levels of the outline's median on every channel and the
  25 x 25 rectangle at its centroid; a rectangle with a channel's standard deviation above 3 levels,
  or holding a pixel unchanged between the lit and the shaded shot, would be rejected (none was). The
  same rectangle serves every pose of the session (the camera holds the same place relative to the
  card).
- **Dither.** Oolite's final pass adds `random() / 255` (`oolite-final.fragment:851`), a mean of half a
  level; the fixture keeps the raw means, and the model in plan 22.3-05 removes the offset.
- **On-axis corona fields (decision D3, 2026-11-30).** For the `sun-close` shot the reader converted
  between pixels and sun radii with the ON-AXIS projection `f rho d / (d^2 - rho^2)` about the sun's
  projected centre: `coronaProfile[].radiusSun` (the ring radii it aimed at) and `radiusPx`,
  `scene[sun-corona].geometry.radiusSun`, `sunClose.limbPxPredicted` and `sunClose.bandSpanPx`. The
  shot's sun is 200 px (9.67 deg) right of the window centre, and Oolite draws the disc and rings on a
  billboard facing the eye (`OOMatrixForBillboard`, `OOSunEntity.m:243`), which perspective stretches
  on the outward side, where all five patches lie: each patch's true ring radius is 4 to 5 % smaller
  than its `radiusSun` (Lave's "ring2" lies at 1.025, not 1.076). The fields stay unchanged as the
  record of what the reader computed; do not use them as ring radii. A replay takes, per pixel, the
  angle between the rays through the pixel and through the sun's centre (`ringRadiusAt` in
  `tests/render/sun.test.ts`, debug session `sun-corona-dimmer-than-oolite`).

### Result

Bloom-off means (pass 2), raw (dither included):

| System   | Card `card-1.00`, grey 87 | Card `card-shade`, grey 87 | Coriolis lit face  | Coriolis shaded face | Sun disc centre, 40 radii | Sun disc centre, 7 radii |
| -------- | ------------------------- | -------------------------- | ------------------ | -------------------- | ------------------------- | ------------------------ |
| Lave     | (185.1, 185.1, 185.1)     | (7.4, 7.4, 7.4)            | (65.5, 88.6, 77.4) | (1.0, 2.1, 1.5)      | (8.6, 9.9, 6.6)           | (255, 255, 255)          |
| Oresri   | (180.0, 175.6, 165.8)     | (6.5, 5.8, 4.0)            | (61.8, 80.8, 63.5) | (0.9, 1.4, 0.7)      | (9.1, 7.9, 4.6)           | (255, 255, 255)          |
| Isence   | (180.2, 176.7, 166.3)     | (6.6, 6.0, 4.1)            | (61.9, 81.7, 63.9) | (0.8, 1.4, 0.7)      | (8.6, 7.4, 4.5)           | (255, 255, 255)          |
| Biramabi | (166.6, 179.2, 180.6)     | (4.1, 6.4, 6.7)            | (53.2, 83.4, 73.8) | (0.6, 1.6, 1.2)      | (22.1, 25.0, 23.9)        | (254.6, 254.6, 254.6)    |

- **Gloss self-check.** Lave's grey 87 at NdotL 1.0, bloom off, less the dither's half level, reads
  184.58 against Oren-Nayar at gloss 0.5, 184.620, and Lambert, 198.525: the card is Oren-Nayar at gloss
  0.5. NdotL 0.7, 0.4, 0.15 and the shade read 161.12, 121.35, 64.39 and 6.93 against the hand levels
  161.149, 121.405, 64.459 and 6.942.
- **Sun disc at 40 radii.** Oolite draws the disc there as a bright ring with a dark centre (the
  bloom-off centre reads 9 levels); at 7 radii it is a solid saturated disc. The `sun-disc` point keeps
  the 40-radii reading the plan names; `sun-disc-close` adds the 7-radii centre.
- **Corona.** At 7 radii the saturated disc ends 181 px right of the sun's projected centre against the
  on-axis limb of 171.2 px. Plan 22.3-01 read the difference as a saturated inner corona; the debug
  session `sun-corona-dimmer-than-oolite` (2026-11-30) found it is perspective: Oolite's disc is a flat
  fan out to ring 0 on the eye-facing billboard, which at the shot's 9.67 deg off axis projects to
  180.6 px on the outward side and 171.9 px on the inward side, as the screenshot reads (181 and 172.5).
- **Specular card (Biramabi).** At 40 degrees incidence the lobe saturates at 0 and 20 degrees from the
  mirror direction and reads unsaturated at 40, 60 and 80 degrees.

## Wreck lifetime measurement (Phase 23)

**What and why.** Wegolite burns a wreck down with Oolite's heat damage
(`wreckHeatDrain`, FIDELITY E-80): the temperature falls from 1000 by 10 per
second and drains `dt x temperature` of energy while above 256
(`ShipEntity.m:2254-2272`). Plan 23-02 watched wrecks burn out in this
container before any fight golden was pinned. The numbers are committed as
`tests/fixtures/oolite-reference/wreck-lifetime.json` (numbers only, every one
the string `String(value)` exactly as the probe logged it), and
`tests/sim/world/wreck-lifetime.oolite.test.ts` replays every frame through
`wreckHeatDrain`.

**The frame-time gate.** Oolite makes wreckage, pods and rocks only while the
frame time is below 0.125 s (`ShipEntity.m:7939`, "FPS > 8"). On llvmpipe every
in-flight frame takes about 0.15 to 0.17 s, so an exploded ship never leaves a
wreck here: the first probe version exploded seven Pythons and logged seven
`NO-WRECK` lines. The probe therefore builds each wreck itself with the state
`-[Universe addWreckageFrom:withRole:at:scale:lifetime:]` gives one
(`Universe.m:5503-5517`): a `wreckage-component`, temperature 1000 (the JS
`temperature` is the ratio to `SHIP_MAX_CABIN_TEMP` 256), heat insulation 1e7,
energy the half-lifetime, at rest. Only `isWreckage` stays unset, which the
burn-down does not read. Any later measurement of debris made by an explosion
in this container meets the same gate.

### The probe (not committed)

`/tmp/oolite-probes/wreck-lifetime/wreck-lifetime.oxp/Config/script.js` is a
world script (`wegolite-wreck-lifetime` 0.0.2). After the launch it stops the
player 300 km from the origin along unit(planet x sun), facing outward, with the
HUD hidden, builds six wrecks of energy 50, 150, 300, 450, 600 and 675 (Oolite's
half-lifetime range) 100 km ahead, 4 km apart, and logs one `F` line per frame,
one `WRECK-NEW` per wreck (energy, temperature, insulation), one `WRECK` line
per live wreck per frame, `WRECK-GONE` when a wreck is no longer valid, and
`WRECK-DONE`. Wrecks are found with `hasRole("wreckage")`: the pinned
`OOJSShip.m` exposes no `isWreck`.

```sh
tools/oolite-reference/run-remote.sh --steps tools/oolite-reference/steps/wreck-lifetime.steps \
  --addons /tmp/oolite-probes/wreck-lifetime --out /tmp/oolite-wreck-lifetime --timeout 300
```

A run takes about 40 s with a cached image.

### Result (Oolite 1.93.1-255, measured 2026-12-02)

| Energy | Frames | Lifetime (s) | `(1000 - sqrt(1e6 - 20 E)) / 10` (s) |
| ------ | ------ | ------------ | ------------------------------------ |
| 50     | 1      | 0.25         | 0.050                                |
| 150    | 1      | 0.25         | 0.150                                |
| 300    | 2      | 0.401        | 0.300                                |
| 450    | 3      | 0.548        | 0.451                                |
| 600    | 4      | 0.694        | 0.602                                |
| 675    | 4      | 0.694        | 0.677                                |

The frames took 0.25 s (the 0.25 s cap of `MINIMUM_GAME_TICK`, the hitch of
the six spawns), then 0.151, 0.147 and 0.146 s. Oolite notices a death only at
the end of a frame, so a lifetime is the continuous one rounded up to a frame.
Fed these frame times, `wreckHeatDrain` gives every logged energy within 0.01
(for example 50 - 0.25 x 997.5 = -199.375, logged as `-199.375`) and the same
dying frame: SAME, no code changed.

## Close-range sun measurement (Phase 28)

**What and why.** Phase 28 draws the sun the way Oolite does from inside seven sun radii, where the
corona fills the window and the sun's billboard reaches the eye plane (WORLD-29). Plan 28-01
captured what real Oolite draws there, in this container, before any Wegolite prediction existed:
three systems (Lave, Oresri, Isence), eighteen poses, two sessions per system, each a fresh Oolite
start. The numbers are committed as `tests/fixtures/oolite-reference/sun-close.json` (numbers only),
read from the shots by `tools/oolite-reference/sun-close/read-captures.ts` with the estimator of
`tools/oolite-reference/sun-close/reading.ts`, and `tests/render/sun-close.oolite.test.ts` checks
the fixture's shape and the reader against Oolite alone: every measured disc edge lies within 2 px
of Oolite's analytic angle.

A pose holds the camera still for 60 s of game time while the steps file takes 16 shots, about 2.5 s
apart, so the corona's shimmer is sampled over the hold. Three kinds of pose, told apart by name:

- **Band poses** (thirteen: `lave-2R-off25a`, `lave-2R-off25b`, `lave-3R-axis`, `lave-3R-off20a`,
  `lave-3R-off25b`, `lave-4R-axis`, `lave-4R-off20a`, `lave-4R-off25b`, `oresri-1p5R-side80`,
  `oresri-2p1R-off40a`, `oresri-3R-off20a`, `isence-2R-off25a`, `isence-3R-off20a`): the name gives
  the eye distance in sun radii (`2p1R` is 2.1), the angle between the view axis and the sun-centre
  ray, and its direction ("a": the sun displaced toward the window's +x; "b": toward the upper left,
  135 degrees from +x). `oresri-1p5R-side80` looks 80 degrees past the sun from 1.5 radii, where
  the outer rings lie behind the eye.
- **Star-glare poses** (`lave-glare-110` to `lave-glare-140`, the eye 1.1 to 1.4 radii out): the
  view turned 150 degrees away from the sun, so the window holds only Oolite's full-screen star
  glare.
- **The glare background** (`lave-away-200`): the same eye ray, forward and up at 2.0 radii, outside
  the glare altitude.

### The probe (not committed)

`wegolite-sun-close` 0.1.0 lives under
`/home/opencode/oolite-probes/sun-close-<session>/sun-close.oxp/`, one directory per session
(`lave-1`, `lave-2`, `oresri-1`, `oresri-2`, `isence-1`, `isence-2`), each with its own `CONFIG`
line in `Config/script.js` (the session name, the expected system and the pose list as name, eye
distance, off-axis angle and displacement azimuth) and the same `Config/planetinfo.plist`. The
Oresri and Isence directories also carry the scenario save and `Config/scenarios.plist` of the Phase
22.3 scene-colour probes. Its output is CC BY-NC-SA Oolite output and stays outside the repository,
with the run directories, the shots and the logs.

- At start it logs `SETUP` (session, system, detail level, tone mapper, `fovValue`, the system's
  `corona_flare`, `corona_shimmer`, `corona_hues` and `sun_color`, the sun's radius, bloom at start,
  `nebula_count_multiplier`) and stops with an `ERROR` line on a wrong system, a nebula multiplier
  other than `0` or bloom not on at start.
- It launches after 3 s, stops the ship, waits 2 s and logs `BLOOM-CHECK`: 25 s on the sun's axis at
  40 radii, where the steps file takes one shot, presses F9 and takes a second (the script API
  exposes no bloom state; see "Settings recorded with the numbers").
- Then every pose: the eye is placed on the line from the sun's centre toward the planet, the pose's
  eye distance out, and the ship is turned to the pose's off-axis angle and azimuth. For 60 s of
  game time a frame callback puts the ship back at that position and orientation with zero velocity,
  keeps the cabin temperature at 0 and the energy full (the ship would burn up otherwise), keeps
  `sunGlareFilter` at 1 and the HUD hidden. Ships within 60 km other than the player and the main
  station are removed.
- Per pose it logs `POSE` (serial, name, eye distance, the game clock, the frame count, and in
  Oolite world axes the eye, the ship, the sun, the ship's right, up and forward vectors, the view
  offset, the planet's and the main station's position and radius), `ORIENT` (the requested angles
  and the fit of the quaternion it set, 2 when forward and up both match) and, when the hold ends,
  `POSE-END` (the game seconds held, the clock, the frame count and the largest frame delta); the
  last line is `SUN-CLOSE-DONE`.

### Repeat the runs

```sh
flock /tmp/wegolite-remote-run.lock tools/oolite-reference/run-remote.sh \
  --steps tools/oolite-reference/steps/sun-close-lave.steps \
  --addons /home/opencode/oolite-probes/sun-close-lave-1 \
  --out /tmp/oolite-sun-close-lave-1-try<k> --timeout 1500 --no-build
flock /tmp/wegolite-remote-run.lock tools/oolite-reference/run-remote.sh \
  --steps tools/oolite-reference/steps/sun-close-lave.steps \
  --addons /home/opencode/oolite-probes/sun-close-lave-2 \
  --out /tmp/oolite-sun-close-lave-2-try<k> --timeout 1500 --no-build
flock /tmp/wegolite-remote-run.lock tools/oolite-reference/run-remote.sh \
  --steps tools/oolite-reference/steps/sun-close-oresri.steps \
  --addons /home/opencode/oolite-probes/sun-close-oresri-1 \
  --out /tmp/oolite-sun-close-oresri-1-try<k> --timeout 1500 --no-build
flock /tmp/wegolite-remote-run.lock tools/oolite-reference/run-remote.sh \
  --steps tools/oolite-reference/steps/sun-close-oresri.steps \
  --addons /home/opencode/oolite-probes/sun-close-oresri-2 \
  --out /tmp/oolite-sun-close-oresri-2-try<k> --timeout 1500 --no-build
flock /tmp/wegolite-remote-run.lock tools/oolite-reference/run-remote.sh \
  --steps tools/oolite-reference/steps/sun-close-isence.steps \
  --addons /home/opencode/oolite-probes/sun-close-isence-1 \
  --out /tmp/oolite-sun-close-isence-1-try<k> --timeout 1500 --no-build
flock /tmp/wegolite-remote-run.lock tools/oolite-reference/run-remote.sh \
  --steps tools/oolite-reference/steps/sun-close-isence.steps \
  --addons /home/opencode/oolite-probes/sun-close-isence-2 \
  --out /tmp/oolite-sun-close-isence-2-try<k> --timeout 1500 --no-build
```

Each run starts Oolite afresh and takes about 14 minutes for Lave (837 s both times), about 4
minutes for Oresri (253 s) and about 3 minutes for Isence (192 s and 193 s). The first run after the
Phase 28 change to `entrypoint.sh` (the `at=` field of the shot line) omits `--no-build` once, so
the image is rebuilt.

Then read all six run directories into the fixture. Mount each run directory at its own path, so
the fixture records the directory names:

```sh
D=/tmp/oolite-sun-close
docker compose run --rm -T \
  -v $D-lave-1-try<k>:$D-lave-1-try<k>:ro -v $D-lave-2-try<k>:$D-lave-2-try<k>:ro \
  -v $D-oresri-1-try<k>:$D-oresri-1-try<k>:ro -v $D-oresri-2-try<k>:$D-oresri-2-try<k>:ro \
  -v $D-isence-1-try<k>:$D-isence-1-try<k>:ro -v $D-isence-2-try<k>:$D-isence-2-try<k>:ro \
  test npx tsx tools/oolite-reference/sun-close/read-captures.ts \
  $D-lave-1-try<k>,$D-lave-2-try<k>,$D-oresri-1-try<k>,$D-oresri-2-try<k>,$D-isence-1-try<k>,$D-isence-2-try<k> \
  > tests/fixtures/oolite-reference/sun-close.json
docker compose run --rm -T lint npx prettier --write tests/fixtures/oolite-reference/sun-close.json
```

The reader refuses a session rather than letting a test fail later: a log that crosses 00:00 UTC, a
`SETUP` line whose nebula multiplier is not the text `0`, an `ERROR` line, a bloom check that does
not show bloom going off, a pose without its `POSE-END` line or with fewer than 12 counted frames, a
hold whose game clock ran below 0.98 or above 1.02 of the wall clock (rerun that session), and two
sessions of one pose whose geometry differs: each session's eye must lie its `eyeRadii` from the sun
within 1e-6, and its eye in sun radii and its forward and up vectors must equal the other session's
within 1e-6 per component.

### Settings recorded with the numbers

- **Oolite.** 1.93.1-255 on llvmpipe, a 1280 x 720 window, `fovValue` 57.2, detail level
  `DETAIL_LEVEL_EXTRAS`, the ACES tone mapper, the HUD hidden. The fixture's `source` block records
  them with each session's run directory, image id and the wrapper's `git_sha` and `tool_tree`.
- **Bloom off, checked.** Bloom is on at start at this detail level (`Universe.m:471`) and the
  script API cannot read or set it, so the steps file presses F9 once during `BLOOM-CHECK` and the
  reader compares a 9 x 9 patch at the centre of the disc before and after: the sun's disc at 40
  radii reads lave-1 (93, 93.2, 92.6) with bloom and (4.2, 5.6, 3.1) without; lave-2 (93.3, 93.5,
  92.9) with bloom and (5.1, 6.6, 3.7) without; oresri-1 (61.1, 56.5, 46.5) with bloom and (6, 4.5,
  1.2) without; oresri-2 (61.5, 56.7, 46.6) with bloom and (7, 5.7, 1.4) without; isence-1 (80.5,
  75.3, 61.9) with bloom and (6, 3.5, 1.6) without; isence-2 (80.4, 75.3, 61.9) with bloom and (6,
  3.4, 1.5) without. The reader fails a session whose drop is below 3 levels on every channel.
- **Nebulae off.** The probe's `Config/planetinfo.plist` sets `nebula_count_multiplier = 0` for "0
  7", "0 43" and "0 35" (Lave, Oresri, Isence). Oolite's sky draws nebula blobs as additive quads
  (`SkyEntity.m:96-106`, `OOSkyDrawable.m:330-400`); Phase 22.3 measured a Lave patch at levels
  (24.32, 48.86, 42.95). A patch under one band and not under the background beyond ring 4 would
  bias the band comparison by far more than its 1.5-level floor, and a faint one would read as black
  sky, so neither the background estimate nor its checks could see it. With the override the sky
  holds only stars and dust specks, which the cell medians reject. The override changes no sun draw:
  `Universe.m` reseeds its generator before the sun is built (`:1444`, before `:1522`). The
  guarantee is the logged value: the probe and the reader both stop unless `SETUP` says
  `nebulaMultiplier=0`.
- **Oresri's near band pose is at 2.1 radii, not 2.** Oolite's star glare (`OOSunEntity.m:584-605`,
  `:669-675`) is a full-screen overlay of alpha x disc colour, alpha = 0.005 x (1 - altitude /
  corona)^2 while the eye's altitude above the surface is below corona = 16 x `corona_flare` radii.
  Oresri's glare reaches 1.0795 radii above the surface, so at 2 radii it would add an HDR of about
  (0.0022, 0.0020, 0.0014) under every band pixel: below the tone map's dead zone, it reads as
  black, and the background model would lose it. At 2.1 radii the alpha is exactly 0. Ring 4 is
  then 57.8 degrees from the sun's centre, so the pose looks 40 degrees off the sun to bring the
  background beyond it into the window. `starGlareCheck` in `reading.ts` repeats this check for
  every band pose, on the pose table and on the captured `POSE` lines.
- **Lit background at 1.5 radii.** `oresri-1p5R-side80` lies inside the glare altitude on purpose:
  its glare is lit on every channel (undithered levels (66.09, 61.16, 50.42) from Oolite's formula;
  the captured background reads (66.991, 62, 51)), so the measured background carries it.
- **The glare poses look away at azimuth 90.** The four `lave-glare-*` poses and `lave-away-200`
  share one eye ray, one forward and one up vector. Their view axis makes 150 degrees with the
  eye-to-sun line, so the window starts about 118 degrees from the sun's centre, beyond ring 4
  (about 102 degrees at 1.1 radii). The eye lies on the sun-to-planet line, so the planet is 30
  degrees off the view axis; the displacement azimuth 90 puts it below the window (half-height 17
  degrees), outside every shot.

### Projection and the reader

- **Projection (E1).** As in Phase 22.3: `fovValue` is the horizontal field of view, so f = 640 /
  tan(28.6 deg) = 1173.8 px, the principal point the window's centre, pixel centres at +0.5. The eye
  is the `POSE` line's `eye=` (the ship's position plus the forward view offset (0, 7.25, 31) m in
  the ship's basis); the reader uses it directly. For every pixel theta is the angle between its ray
  and the sun-centre ray and phi the azimuth about that ray from the camera's up vector. Pixels
  within the planet's angular radius plus 0.5 degrees, or within 1 degree of the station, are
  dropped.
- **Cells, bins and statistics (E2 to E4).** Bins of 0.25 degrees in theta and 24 sectors of 15
  degrees in phi. A cell's frame value is the per-channel median of its pixels (it rejects star
  specks) and counts with at least 20 pixels; a bin's frame value is the mean over its counted
  sectors, and a bin needs 2 of them. Per session the reader keeps the mean, the standard deviation
  and the lag-1 autocorrelation of the frame values, and the standard error they give; the two
  sessions combine by frame count. The fixture keeps every counted cell (bin, sector, mean, standard
  error, within-session spread) and every bin with its per-session numbers.
- **Background (E5).** Per channel the median of the bin means beyond the analytic ring-4 angle plus
  1 degree; the glare poses take the window median of `lave-away-200`.
- **Disc edge (E6).** Per sector, along its centre line, the first crossing of the midpoint between
  the disc level and the level outside, near Oolite's analytic ring-0 angle atan(R d / (d^2 - R^2));
  the pose's edge is the mean over its sectors.
- **Glare (E7).** The window's per-channel median beyond ring 4 plus 1 degree.
- **Wegolite's sample set (E8)** and the tolerances are in "The comparison rule" below.
- **Shot times.** Since Phase 28 the shot line of `session.txt` carries `at=HH:MM:SS.mmm`, stamped
  just before the grab. A shot counts for a pose when its time lies more than 2 s after the `POSE`
  line's log time and before the `POSE-END` line's; the others are counted as rejected. The game
  time of a counted frame is its wall time since the pose's first counted frame times the hold's
  measured game rate (the game clock ran at 0.99999 to 1.00004 of the wall clock in every hold).
  Oolite clamps a frame's delta at 0.25 s (`GameController.m:336-354`); the largest delta a hold
  logged was 0.175 s.
- **Coverage.** `poseCoverage` in `reading.ts` computes, from the projection alone, the counted
  sectors of every band (ring j to ring j + 1, from the analytic mean ring radii 1, (1 + w/15)(1 +
  0.02 b), (1 + w/3)(1 + 0.01 b), (1 + w/1.5)(1 + 0.02 b/3), 1 + w with w = 8 x `corona_flare` and
  b = `corona_hues`) and of the background. `reading.test.ts` runs it on the pose table before a
  capture, and the shape test on every captured `POSE` line with the masks: each band pose holds at
  least 2 sectors in every band and in the background. No pose had to be renamed.

### Result

Oolite 1.93.1-255, measured 2026-12-15; two sessions per pose, 14 to 16 counted frames per session
(572 frames in all), 4 rejected shots: `oresri-1p5R-side80` in oresri-1 (2), `oresri-1p5R-side80` in
oresri-2 (2). The shots of `oresri-1p5R-side80` came 4.2 s apart (2.5 to 3.1 s at the other poses;
its glare-lit window makes a PNG of about 530 kB against 180 to 350 kB), so the last two of its
sixteen fell after the 60 s hold ended and the shot-time check dropped them.

Band poses (angles in degrees from the sun's centre; frames per session as session 1 + session 2):

| Pose                 | Frames (rejected shots) | Disc edge, analytic | Disc edge, measured | Difference / 2 px tolerance | Sectors | Background B          | Counted cells, bins |
| -------------------- | ----------------------- | ------------------- | ------------------- | --------------------------- | ------- | --------------------- | ------------------- |
| `lave-2R-off25a`     | 16 (0) + 16 (0)         | 33.6901             | 33.6897             | -0.0004 / 0.0932            | 4       | (0.543, 0.543, 0.547) | 1974, 218           |
| `lave-2R-off25b`     | 16 (0) + 16 (0)         | 33.6901             | 33.6954             | +0.0054 / 0.0902            | 5       | (0.523, 0.514, 0.516) | 1637, 216           |
| `lave-3R-axis`       | 16 (0) + 16 (0)         | 20.5560             | 20.5641             | +0.0081 / 0.0856            | 12      | (0.53, 0.509, 0.52)   | 2376, 125           |
| `lave-3R-off20a`     | 16 (0) + 16 (0)         | 20.5560             | 20.5612             | +0.0052 / 0.0949            | 6       | (0.576, 0.568, 0.572) | 2160, 199           |
| `lave-3R-off25b`     | 16 (0) + 16 (0)         | 20.5560             | 20.5679             | +0.0118 / 0.0859            | 8       | (0.553, 0.545, 0.554) | 1637, 216           |
| `lave-4R-axis`       | 16 (0) + 16 (0)         | 14.9314             | 14.9306             | -0.0008 / 0.0911            | 24      | (0.553, 0.546, 0.549) | 2376, 125           |
| `lave-4R-off20a`     | 16 (0) + 16 (0)         | 14.9314             | 14.9454             | +0.0140 / 0.0786            | 16      | (0.62, 0.608, 0.614)  | 2160, 199           |
| `lave-4R-off25b`     | 16 (0) + 16 (0)         | 14.9314             | 14.9469             | +0.0155 / 0.0842            | 9       | (0.531, 0.519, 0.525) | 1637, 216           |
| `oresri-1p5R-side80` | 14 (2) + 14 (2)         | off screen          | none                | none                        | none    | (66.991, 62, 51)      | 906, 230            |
| `oresri-2p1R-off40a` | 16 (0) + 16 (0)         | 31.6262             | 31.6295             | +0.0033 / 0.0935            | 4       | (0.537, 0.531, 0.535) | 1150, 233           |
| `oresri-3R-off20a`   | 16 (0) + 16 (0)         | 20.5560             | 20.5548             | -0.0013 / 0.0949            | 6       | (0.531, 0.516, 0.516) | 2160, 199           |
| `isence-2R-off25a`   | 16 (0) + 16 (0)         | 33.6901             | 33.7073             | +0.0172 / 0.0932            | 4       | (0.527, 0.523, 0.531) | 1974, 218           |
| `isence-3R-off20a`   | 16 (0) + 16 (0)         | 20.5560             | 20.5573             | +0.0012 / 0.0949            | 6       | (0.531, 0.52, 0.526)  | 2160, 199           |

- **Disc edge.** Every measured edge lies within its 2 px tolerance angle of atan(R d / (d^2 -
  R^2)); the largest difference is 0.37 px. `oresri-1p5R-side80` has no edge on screen (the disc's
  rim is 50.2 degrees from the sun's centre and the window begins 51.25 degrees from it): its
  `discEdge` is `null`.
- **Background.** A black sky reads 0 or 1 after Oolite's dither, so B of a black channel lies
  between 0 and 1; `oresri-1p5R-side80` reads the star glare.

Star-glare poses and their background (Lave, the view 150 degrees from the sun):

| Pose             | Eye distance | Frames (rejected shots) | Window median M      | SE                    |
| ---------------- | ------------ | ----------------------- | -------------------- | --------------------- |
| `lave-glare-110` | 1.1          | 16 (0) + 16 (0)         | (112, 112, 112)      | (0, 0, 0)             |
| `lave-glare-120` | 1.2          | 16 (0) + 16 (0)         | (72, 72, 72)         | (0, 0, 0)             |
| `lave-glare-130` | 1.3          | 16 (0) + 16 (0)         | (35, 35, 35)         | (0, 0, 0)             |
| `lave-glare-140` | 1.4          | 16 (0) + 16 (0)         | (8, 8, 8)            | (0, 0, 0)             |
| `lave-away-200`  | 2            | 16 (0) + 16 (0)         | (0.781, 0.688, 0.75) | (0.075, 0.089, 0.083) |

The glare is grey because Lave's disc colour is white; the frames of a hold agree to the level, so
the standard error is 0. `lave-away-200` is black: its window median flips between 0 and 1 from
frame to frame with the dither.

### The comparison rule

How close Wegolite must come to these numbers was fixed in plan 28-01, before any Wegolite
prediction existed, and nothing in it may be tuned after one is seen. The constants are
`SUN_CLOSE_RULE` in `reading.ts`, the fixture's `rule` block repeats them, and the shape test fails
when the two differ. A later change needs model consensus and a recorded `fix(28-01): ` commit:
`tools/oolite-reference/sun-close/rule-guard.sh <base>` fails on any other change to `reading.ts`,
the fixture or the guard itself.

- **Wegolite's sample set (E8).** For every counted Oolite cell the prediction casts a fixed
  sub-grid of rays, 2 across the bin and one per 1.5 degrees across the sector (20 rays per cell,
  the floors of the cost check below), drops the rays that fall off the window or inside a mask, and
  takes the per-channel median of the rays' own levels, as the reader takes the median of the cell's
  pixels. A counted cell left with no ray drops its bin on both sides. `e8CellRays` and
  `e8DroppedBins` implement this once.
- **T1, disc edge.** Wegolite's ring 0 lies within the pose's 2 px tolerance angle of the measured
  edge.
- **T2, band.** The prediction casts those rays against the corona's band and fan triangles on the
  CPU, in the per-frame precomputed form: after every array rewrite each triangle's ray-independent
  terms are computed once for the frame, because every ray starts at the eye. Falling back to the
  plain per-ray form is a rule change. It is an ensemble of 16 members. A member replays each of the
  pose's sessions: its own hue offset (drawn by Oolite's rule), its own warm-up of the system's
  shimmer, and the session's frames at their recorded game times, in game-time ticks of 0.25 s at
  most. A sample's HDR is the background's plus k times the band's; the background model
  `backgroundHdr` is exactly 0 for a channel whose B is at most 1 level (a black sky reads 0 or 1
  after the dither) and the tone map's inverse of B less the dither's half level above that. One
  scale k per system is fitted in displayed levels over [0.8, 1.2] (`fitScale`: a scan in steps of
  0.01, then a golden-section refinement of every local minimum); it must lie in [0.85, 1.15], and
  the scale fitted over all three systems in [0.93, 1.07], the bounds of the accepted 7-radii fit.
  The replay runs twice: the first pass evaluates every cell at k = 0.8, 1.0 and 1.2 and only steers
  the fit; the second pass is exact at the fitted k, and every verdict reads it. From the disc edge
  plus 0.5 degrees to ring 4 plus 1 degree, each bin and channel must lie within max(1.5 levels,
  sqrt(3^2 (SE_O^2 + s_W^2) + (1 px x slope)^2)) of Oolite's mean: SE_O is the fixture's standard
  error, s_W the members' spread, the slope term one pixel of position. Per system at most 1 % of
  these tests (at least one) may exceed the bound, none by more than twice, and every pose's RMS
  difference is at most 4 levels.
- **T3, behind the eye.** `oresri-1p5R-side80` takes T2 over every bin to the window edge, through
  90 degrees and beyond.
- **T4, star glare.** At the four glare poses Wegolite's level, the background of `lave-away-200`
  under alpha x disc colour, lies within 1.5 levels of the measured window median on every channel.
- **T5, saturation.** A bin-channel at or above level 254 in Oolite leaves the fit; one at or above
  254 on either side leaves the tests.
- **T6.** A failed test is a contradiction between Wegolite and Oolite: it is reported with its
  numbers, and no tolerance is widened.
- **T7, shimmer amplitude.** Per pose and channel the frame-to-frame spread of the band, pooled
  within sessions, is compared as the ratio Q of Wegolite's to Oolite's. Only pose-channels whose
  Oolite spread S_O is at least 1 level are gated by the ratio, which must stay within a factor of
  2; the list was fixed from the Oolite numbers alone and is the fixture's `amplitudeGate`:
  `isence-2R-off25a` red (S_O 1.177 levels over 58 bins); `isence-2R-off25a` green (S_O 1.211 levels
  over 58 bins). Every other pose-channel fails only when Wegolite's own spread reaches 2 levels.
- **Artefact audit (D-04).** `artefactCandidates` flags a second difference of the cell means above
  10 levels and 5 standard errors, along theta within a sector (away from the analytic ring angles)
  or across sectors within a bin; every candidate is looked at in its shots. Result: 13 band poses
  audited, 1 with candidates, 0 confirmed artefacts. `oresri-2p1R-off40a`: 6 candidates, verdict
  `none`. Every candidate is azimuthal and lies in bin 126 (31.50 to 31.75 degrees), the bin the
  disc edge crosses (analytic 31.63 degrees): a cell there reads the disc (255) or the level just
  outside it (about 147) by the share of its pixels on each side, so neighbouring sectors differ by
  design of the cell median. Shots 01, 08 and 16 of both sessions (oresri-2p1R-off40a) looked at,
  whole and enlarged about the candidates' sectors: a smooth disc edge (its column runs 821, 818,
  816, 814, 813, 813, 813, 813, 815, 816, 818, 821 over rows 250 to 470, the same in all six shots;
  the level just outside it stays at about (146, 138, 119)), with no torn triangle, wedge or
  brightness jump.
- **Bins E8 drops.** A counted cell clipped by the window to a sliver can keep no ray; its bin then
  leaves T2 and T7. At the pinned sample set that is 32 bins over the 13 band poses (7 at the
  benchmark's first sample set of 60 rays per cell): `lave-2R-off25a` 3, `lave-2R-off25b` 3,
  `lave-3R-axis` 1, `lave-3R-off20a` 3, `lave-3R-off25b` 3, `lave-4R-axis` 1, `lave-4R-off20a` 3,
  `lave-4R-off25b` 3, `oresri-1p5R-side80` 1, `oresri-2p1R-off40a` 2, `oresri-3R-off20a` 3,
  `isence-2R-off25a` 3, `isence-3R-off20a` 3 (the fixture's `e8DroppedBinCount`).

**Replay cost, measured before pinning.** A scratch benchmark timed the replay's full product on
the remote test machine with a stand-in corona (no Wegolite prediction): the E8 rays of all 24307
counted cells of the 13 band poses against 9 triangles each, for every member, session and frame,
in both passes, with the medians at the three scales, the three per-system fits and the pooled fit.
The budget was then 60 s, and three levers lowered the sample set in the order the plan fixed.
Times in seconds, read with tsx at the committed snapshot (the tracked copy of these readings is
28-REVIEWS.md, "Benchmark record"):

| Snapshot                                                    | Radial samples / azimuth step / members | Rays    | Pass-1 trace | Node medians | Pass-2 trace | Pass-2 median | Total  |
| ----------------------------------------------------------- | --------------------------------------- | ------- | ------------ | ------------ | ------------ | ------------- | ------ |
| `8c90b39b`                                                  | 4 / 1 / 32                              | 1292704 | 124.92       | 161.00       | 121.20       | 58.57         | 466.43 |
| `62084cc0`                                                  | 2 / 1 / 32                              | 646326  | 61.39        | 85.33        | 60.07        | 31.46         | 238.78 |
| `387a8219`                                                  | 2 / 1.5 / 32                            | 430989  | 40.42        | 57.98        | 40.08        | 21.58         | 160.53 |
| `76e83147`                                                  | 2 / 1.5 / 16                            | 430989  | 20.77        | 29.65        | 19.94        | 10.82         | 81.47  |
| `76e83147`, precomputed trace form (informational, one run) | 2 / 1.5 / 16                            | 430989  | 7.65         | 29.02        | 7.58         | 10.95         | 55.49  |

Ray set-up, E4 and the fits took under 0.3 s together. The replay's retained arrays were the same
at every snapshot: 301728 bytes for Lave, 184800 for Oresri and 143760 for Isence, against a
tripwire of 268435456 (256 MB) per system.

At the floors the plain trace was still over 60 s, so the plan stopped before pinning and the
question went to model consensus (28-REVIEWS.md, "Budget Consensus (2026-12-15, 28-01 Task 3
pre-pin stop)"). Its decision is part of the rule:

- the replay traces in the per-frame precomputed form, and a test in plan 28-05 pins that form
  against the plain per-ray form (the same hit set, values within 1e-12);
- the floors are pinned (2 radial samples, an azimuth step of 1.5 degrees, 16 members) and no lever
  is relaxed;
- one shimmer variant's replay may take 100 s alone on the remote test machine
  (`REPLAY_BUDGET_SECONDS`) and 180 s within the remote full `test` run
  (`REPLAY_BUDGET_LOADED_SECONDS`). Both are read from the test file under Vitest without coverage,
  as the second stage of `npm test` runs it after the covered suite has ended, and recorded; neither
  is asserted in a test, and an overrun stops for model consensus with the numbers. The tsx times
  above only size the first timeouts;
- the replay stays in the default suite, and its hooks and cases set timeouts as hang detectors: at
  least 5 times their remote loaded reading and at least `REPLAY_BUDGET_SECONDS`.

**Backgrounds.** Per pose and channel, B and its standard error are the fixture's `background` and
`backgroundSe`. Black on every channel (B at most 1 level, modelled as HDR 0): 17 of 18 poses, the
largest B 0.781. Lit on every channel: `oresri-1p5R-side80`, B (66.9911, 62, 51), the star glare. No
channel lies near the model's one discontinuity at B = 1 (the shape test asserts it with each pose's
star-glare verdict).

## Close-range sun footage (Phase 28)

Plan 28-06 puts Oolite's corona shimmer beside two Wegolite variants on video for the owner's choice
(D-03). The footage is for looking at, not a measurement: the comparison rule above reads the stills.
Run on 2026-12-15:

```sh
flock /tmp/wegolite-remote-run.lock tools/oolite-reference/run-remote.sh \
  --steps tools/oolite-reference/steps/sun-close-video-lave.steps \
  --addons /home/opencode/oolite-probes/sun-close-video-lave \
  --out /tmp/oolite-sun-close-video-lave-try<k> --timeout 900
flock /tmp/wegolite-remote-run.lock tools/oolite-reference/run-remote.sh \
  --steps tools/oolite-reference/steps/sun-close-video-oresri.steps \
  --addons /home/opencode/oolite-probes/sun-close-video-oresri \
  --out /tmp/oolite-sun-close-video-oresri-try<k> --timeout 900 --no-build
```

**Image.** `record` needs `ffmpeg` (Debian's package, 7:5.1.9-0+deb12u1), which the Dockerfile's
runtime stage now installs. The rebuilt image is
`sha256:71d9a267680801af6f8f5f636ddef79e6c0167f2f73b476464803eb9c3dc7d5d` (both runs' `wrapper.txt`).
The tag did not change, so the sessions of the measurement above keep the image id the fixture
records for each of them.

**Probe.** A copy of the measurement's probe with one pose per system (`lave-2R-off25a`,
`oresri-2p1R-off40a`), held 70 s of game time, that logs a `RATE` line once per second of real time:
the frames drawn so far and the game seconds held. The other settings are the measurement's, so the
recorded sky has no nebula blobs and no direct-vision glare (`sunGlareFilter` 1), bloom is off and
the HUD is hidden.

**Measured rates**, from the first to the last `RATE` line inside the 40 s recording:

| System | Frames per second | Game seconds per real second |
| ------ | ----------------- | ---------------------------- |
| Lave   | 22.16             | 1.000                        |
| Oresri | 22.26             | 1.000                        |

Oolite draws on llvmpipe here, so the rate is this machine's, not the game's on a GPU. The game ran at
full pace, so the footage needs no retiming. The videos stay outside the repository (CC BY-NC-SA),
in `/home/opencode/oolite-probes/sun-close-video/`.

## Slow-bump jam against a turned ship (Phase 23)

**What and why.** Plan 23-02 measured how long the player's Cobra stays
octree-overlapped with an inert Python it noses into (todo
`.planning/todos/pending/2026-11-28-slow-bump-jam-against-rotated-ship.md`, which
holds both tables and the owner question). Wegolite's worst pose was the Python
turned 1 rad about its up axis, 20 m to the player's right, with the player's
engine held at 3 m/s: still overlapped 12.5 s after the first contact. This run
puts real Oolite in the same pose. Nothing is committed but the steps file: the
result is numbers in the todo.

`/tmp/oolite-probes/bump-rotated/bump-rotated.oxp/Config/script.js` is a world
script (`wegolite-bump-rotated` 0.0.1). After the launch it stops the player
300 km from the origin along unit(planet x sun), spawns the Python (frozen with
`oolite-nullAI.js`) with the pose written in the player's own (right, up,
forward) frame, which Wegolite's import keeps, at Wegolite's first-contact
distance plus 1 m, caps the player's speed at 3 m/s and logs `BUMP-READY`. The
steps press `w` (`key_increase_speed`); the probe holds the player in place
until it reaches 3 m/s, releases it, and logs one `F` line per frame (relative
position and both velocities in the player's frame), one `CONTACT` line per
player `shipCollided` and `BUMP-DONE` 15 s after the first contact.

```sh
tools/oolite-reference/run-remote.sh --steps tools/oolite-reference/steps/bump-rotated.steps \
  --addons /tmp/oolite-probes/bump-rotated --out /tmp/oolite-bump-rotated --timeout 300
```

Result (Oolite 1.93.1-255, measured 2026-12-02): every frame ran at the 0.25 s
cap (about 0.45 s of wall clock, the Python close to the camera), the contact
lasted 60 consecutive updates (15.0 s) and went on after the probe stopped, and
the player kept 3 m/s and went straight into the Python (centre 95.78 m to
50.44 m ahead along its nose); the Python never moved. At that frame time the
drift brake (`thrust` 32 m/s^2) removes 8 m/s per update, more than the bounce,
so this is not what Oolite does at 60 frames per second.

## Law measurement (Phase 25)

**What and why.** Oolite lowers the legal status of a ship that helped the police
with `whom.setBounty(whom.bounty*4/5,"assisting police")`
(`oolite-priorityai.js:5321`), and 7 x 4 / 5 is 5.6. `setBounty` and the `bounty`
setter both convert with `JS_ValueToInt32` (`OOJSShip.m:1340-1347`,
`:2809-2832`). Whether that function rounds or truncates could not be read in the
checkout, because the JavaScript engine's source is not there (assumption A1 of
`25-RESEARCH.md`). Plan 25-02 measured it before any code depended on it.

The same session answers a second question. By the source, the first hit on a
calm main station launches no police, because `launchPolice` reads the primary
target, which the station does not have yet (`StationEntity.m:1115-1160`,
`:1311-1364`; K1 and assumption A7 of `25-RESEARCH.md`). The probe hits the
station three times and counts.

### The probe (not committed)

`/tmp/oolite-probes/law/law.oxp/Config/script.js` is a world script
(`wegolite-law` 0.0.3). Two seconds after the launch at Lave it spawns one trader
300 km from the origin along unit(planet x sun), freezes it with
`oolite-nullAI.js`, and for each value below calls `setBounty(value, "probe")`
from a bounty of 0, reads `bounty` back, and does the same with
`ship.bounty = value`. It then runs Oolite's own expression from a bounty of 7
and of 64, and repeats all of it on the player's ship. It logs one `LAW-BOUNTY`
line per value and `LAW-BOUNTY-DONE`, all inside one script call, so no ship
reacts to a probe value.

For the station part it sets the player's bounty to 0 and holds the player at
rest 6 km from the main station's centre, on the side away from the dock. After
2 s it logs every ship within 30 km of the station and then calls
`player.ship.dealEnergyDamage(1, 6000)` on three consecutive frames. That damage
names the player as the attacker, because the player's ship has no owner
(`ShipEntity.m:7599-7650`), and it reaches only the station (the buoy is 16 km
away). The three hits take 0.37 s, less than the 0.6 to 1.6 s until the station's
own evaluation. One `LAW-STATION` line follows each hit and each later change,
for 180 s. `queued` is the fall of `station.dockedPolice`, which is `max_police`
minus `defenders_launched` (`StationEntity.m:250-253`), so it counts a ship when
it enters the launch queue. `launched` counts `stationLaunchedShip` on the
station's own script, with one `LAW-LAUNCH` line per ship. The probe refills the
player's energy and shields every frame so that the police do not end the run.

```sh
tools/oolite-reference/run-remote.sh --steps tools/oolite-reference/steps/law-probe.steps \
  --addons /tmp/oolite-probes/law --out /tmp/oolite-law-probe --timeout 600
```

### Result: fractional bounties (Oolite 1.93.1-255, measured 2026-12-08)

The trader and the player gave the same number, and so did `setBounty` and the
setter.

| In  | Stored |
| --- | ------ |
| 0.8 | 1      |
| 1.6 | 2      |
| 2.4 | 2      |
| 4.5 | 5      |
| 5.4 | 5      |
| 5.5 | 6      |
| 5.6 | 6      |
| 12  | 12     |

| `setBounty(bounty * 4 / 5)` from | Passed | Stored |
| -------------------------------- | ------ | ------ |
| 7                                | 5.6    | 6      |
| 64                               | 51.2   | 51     |

The line that decides it:

```text
[wegolite-law]: LAW-BOUNTY who=player via=x4/5 from=7 in=5.6 out=6
```

Outcome: NEAREST. The conversion is `Math.floor(x + 0.5)`: 7 becomes 6. 4.5 and
5.5 both went up, so a half rounds up and not to the even number (measured for
positive values only).

### Result: three hits on a calm main station (Oolite 1.93.1-255, measured 2026-12-08)

Lave's Coriolis, tech level 4, energy 25000. Besides the buoy no ship was within
30 km of the station, so there was no police witness.

| After hit | Expected                                     | Alert | Target | Bounty | Queued in all | By this hit |
| --------- | -------------------------------------------- | ----- | ------ | ------ | ------------- | ----------- |
| none      | alert 1, no target, bounty 0                 | 1     | none   | 0      | 0             | -           |
| 1         | alert 3, bounty 64, no police                | 3     | player | 64     | 0             | 0           |
| 2         | bounty 96, up to 4 police                    | 3     | player | 96     | 4             | 4           |
| 3         | bounty 96, up to 8 in all with defence ships | 3     | player | 96     | 8             | 4           |

```text
LAW-STATION hit=0 frame=12 t=0 alert=1 target=none bounty=0 dockedPolice=8 dockedDefenders=3 queued=0 launched=0 out=0/0
LAW-STATION hit=1 frame=12 t=0.000 alert=3 target=player bounty=64 dockedPolice=8 dockedDefenders=3 queued=0 launched=0 out=0/0 stationEnergy=24999
LAW-STATION hit=2 frame=13 t=0.169 alert=3 target=player bounty=96 dockedPolice=4 dockedDefenders=0 queued=4 launched=0 out=0/0 stationEnergy=24999
LAW-STATION hit=3 frame=14 t=0.369 alert=3 target=player bounty=96 dockedPolice=0 dockedDefenders=0 queued=8 launched=0 out=0/0 stationEnergy=24999
```

**K1 is confirmed:** the first hit queues nothing through `launchPolice`, the
second and the third queue 4 each. An earlier session of the same probe (0.0.2,
70 s) gave the same alert, target, bounty and queue after each hit.

What happened next:

- All eight launched ships had the primary role `police`, the hull `viper`, the
  script `Oolite Defense Ship AI` and the player as target. No defence ship
  (`defense_ship`) came in 180 s: the eight police had already used up the
  counter that both kinds share.
- The launches came 6.29, 16.62, 26.97, 37.20, 45.36, 55.79, 64.76 and 74.88 s
  after the first hit, so six were out of the dock after 60 s and not all eight.
  The gap was 8 to 10 s in this session and 10 to 17 s in the earlier one (five
  launches in 70 s), not 6 s: 6 s is only the minimum, and the dock also waits,
  in steps of 2 s, until no ship is in a cone within 2 km of the port
  (`DockEntity.m:906-970`). The times are those of the frame before the launch,
  up to 0.25 s early.
- Two of the eight died of scrape damage against the station (at 20.83 s and
  56.55 s). The player stood behind the station, so the police had to fly round
  it. The counter did not fall when they died.

## Repopulation comparison (Phase 26)

**The question.** QUAL-13 and ROADMAP Phase 26 criterion 4 compare Wegolite's
traffic with the real one: the repopulator's rates (T1), the composition by
class at 300 game seconds (T2), the gate firings (T3), the ships the
repopulator adds (T4), the behaviour buckets (T5) and the attacks on a clean
arrival at an anarchy's witchpoint (T6). The thresholds were committed first,
in `tests/measure/oolite-comparison-thresholds.ts` (plan 26-01); plan 26-04
takes the Oolite side before any Wegolite repopulation run exists, so no
Wegolite result can shape how Oolite is sampled. The derived numbers are in
`tests/measure/oolite-repop-samples.ts`.

### Mandatory first check: the scripts (measured 2026-12-11)

Every script the comparison reads was hashed inside the image and compared
with the Oolite checkout at the pin `7437f22a543c442830774dea0f2cad4e59c04cbb`
(the checkout's working tree for these paths was clean at that commit, so its
files equal `git show 7437f22:<path>`). All 25 pairs are equal, so the
comparison measures the scripts Wegolite ported:

```sh
ssh user@test-machine 'docker run --rm --entrypoint sh wegolite-oolite-reference:1.93.1-255 -c \
  "cd /opt/oolite/share/oolite/Resources && sha256sum Scripts/oolite-populator.js Scripts/oolite-priorityai.js AIs/*.js"'
# against: cd /home/opencode/git/oolite/Resources && sha256sum Scripts/oolite-populator.js Scripts/oolite-priorityai.js AIs/*.js
```

| Script (under `Resources/`)          | SHA-256, image = checkout                                          |
| ------------------------------------ | ------------------------------------------------------------------ |
| `Scripts/oolite-populator.js`        | `96a734a6cfc1ee39a7db7798716101640887e58d5fe947e56e2fcc4946e04df4` |
| `Scripts/oolite-priorityai.js`       | `fc3fe2a7b30f2133a8e5cfd345b55f3ccb4587e3b7bc431ee7b081864a83dcfd` |
| `AIs/oolite-stationAI.js`            | `4868185c10e352b759e23d807934f313c4da16de9d8c8a74622a9c5abc277327` |
| `AIs/oolite-traderAI.js`             | `7479e46ca7399975c16c3cefd2c121eab6f8d4c05ca7db82db24e003e933c3aa` |
| `AIs/oolite-escortAI.js`             | `dc24382d3aa2d17a7cc85d596b7123cf9013580445700bb51698456c2acddda6` |
| `AIs/oolite-pirateAI.js`             | `b81a1d21ac610a71dfeae364f2484cefebf043378a322198efd98b032f5283a8` |
| `AIs/oolite-pirateFreighterAI.js`    | `e084b776eb26f9c1284ffb6947cbaff9ba4d4b807d0c502624a1ab3e6b26c77b` |
| `AIs/oolite-pirateFighterAI.js`      | `0b050a326e7443f81ad844317c0b2834172c3b68d396e6627f25fec1f18c85a3` |
| `AIs/oolite-pirateInterceptorAI.js`  | `a5293941ae183c502b870d4e99234d6d28a18bec18057c62a42def89c421958d` |
| `AIs/oolite-policeAI.js`             | `a6456e97db8a0be99040892befbaa6a951e7609c10c1bbb5cfa4b5ace506679e` |
| `AIs/oolite-bountyHunterAI.js`       | `92f503569d8a24f65d368dfd96ddcf279a69ce8ea7b988020b53b8ea7230be49` |
| `AIs/oolite-bountyHunterLeaderAI.js` | `5a6f65fd1bac3e3dc7573341430a05a9be7b9873cc7c7e9a72ae1f0110425210` |
| `AIs/oolite-defenseShipAI.js`        | `ff2406d9db5b022abcd9c4559641fe158ff17ce143b2301f04480afd759c5c9b` |
| `AIs/oolite-assassinAI.js`           | `f1c0279ba23dc5b4f3b3751cf044152a6e794dfcdd04ba5ef7016761715b1260` |
| `AIs/oolite-constrictorAI.js`        | `444c0bc24b18dfe4cdb53c43079c1f1ce218e8a241d10a9e0f3c5cd3064049ef` |
| `AIs/oolite-missileAI.js`            | `7f730fc17b6d5c9aa2c105e9385267fa8f5e0c78548a1a36a3f045e95f77a41c` |
| `AIs/oolite-nullAI.js`               | `8c344cdb3b87e3ac6a0ab61d7d02f4762251c2268b301ce7b23693eec37bca39` |
| `AIs/oolite-qbombAI.js`              | `47b4892dfa2930c60ec8eaa183d779f608c1e53761675e291f4b1d08d3adb15f` |
| `AIs/oolite-rockHermitAI.js`         | `00ca8e24a3a52b69626b27f55ca125088fc850a92a1ac6cd08a098ebdf879280` |
| `AIs/oolite-scavengerAI.js`          | `b3ffe435ef662785136462cb5cfa16ced86c10d092b42779608c7ad415d915a9` |
| `AIs/oolite-shuttleAI.js`            | `5879c17ef854e2ee0c68224c36b33a065461c04ae5f1da91ce656521bbb86000` |
| `AIs/oolite-thargletAI.js`           | `bfd2b2a9ee468d258cd2ea05448d2398d61a862739f650344f85fb6afec9e3a9` |
| `AIs/oolite-thargoidAI.js`           | `2e642911faecd66f852c4425ee9fe7e182d2ee89900a07edfb50419aef5469a7` |
| `AIs/oolite-traderOpportunistAI.js`  | `915e2bf6c63d3ee0aab437d9bc866a6b1bb2b4102c95b6c5d84083ee8f96c9ba` |
| `AIs/oolite-tutorialFighterAI.js`    | `2e091377d296151d8292e42166edc512a31036ed3c904e83064d407b16d60b47` |

The image is `wegolite-oolite-reference:1.93.1-255` (image ID `f59a379015e8`),
built from the AppImage whose SHA-256 is given under "Provenance and licence".

### Route

1. The same scenario route as the census spike above: a throwaway OXP adds two
   scenarios (Qudira g0-s116 and Teanrebi g0-s18) after the four built-ins, and
   the steps select one. The player stays docked; Oolite's universe keeps
   updating while docked, and `repopulateSystem` runs every 20 game seconds in
   every status but the start screen (`Universe.m:6410-6430`), so the
   repopulator's output is the one an undocked player would see. A docked
   player cannot be attacked; T6 has its own arrival runs.
2. The probe's world script wraps, at `startUp`, the populator's
   `systemWillRepopulate` and every builder it calls directly
   (`oolite-populator.js:1027-1307`). Oolite looks the handler up by name on
   the populator's script object at each dispatch
   (`doWorldScriptEvent`, `Universe.m:6416`), and the populator calls its
   builders through `this`, so the wrappers see every call.
3. Every time is game time (`clock.seconds`). A run starts at the load
   (`missionScreenOpportunity`) and ends at 300 game seconds.

### The probe (not committed)

`/home/opencode/oolite-probes/repopulation/repop-probe.oxp/` (the census probe's
copy with `Config/script.js` replaced; source kept at
`/home/opencode/oolite-probes/repop-probe-src/script.js`, world script
`repop-probe` 26.4.1). It logs with `log("repop-probe", ...)`:

- `REPOP-TICK <clock.seconds>` at each call of the populator's
  `systemWillRepopulate`; the wrapper sets an in-repopulation flag, calls the
  original and clears the flag in a `finally` block.
- `REPOP-RATES <incoming|outgoing> <key> <value>` for every key of
  `$repopulatorFrequencyIncoming` and `$repopulatorFrequencyOutgoing`, once, at
  the first call, before the original runs. The tables are built (and divided
  by 180) inside `systemWillPopulate`, which runs after the world scripts'
  `startUp` (`oolite-populator.js:97`, `:232-233`, `:265-626`), so a start-up
  dump would see none. The values are JavaScript's shortest round-trip
  decimal form.
- `REPOP-BUILD <clock.seconds> <builder> <place>` for each of the 30 builders
  `systemWillRepopulate` calls directly (the cut ones too, so the derivation
  can drop them), logged only under the flag and when the one depth counter
  all builder wrappers share is 0: the initial population
  (`oolite-populator.js:666-941`, the same builders) and nested calls log
  nothing. The place is read from the argument before the call: `station`
  (`isStation`), `planet` (`isPlanet`, or no argument: `_addAegisRaiders`
  uses `system.mainPlanet`, `:1962`), `triangle` for the two Thargoid
  builders, otherwise `wormhole` (the vector `_wormholePos` returned).
- `REPOP-PLANET-LEAD <clock.seconds> <id> <builder> <role>` when one of the
  twelve pirate pack builders at the planet returns `_addPiratePack`'s leader
  (`:1875-1950`). `_addIndependentPirate` (`:1696-1734`) and
  `_addAegisRaiders` (`:1954-1978`) return nothing, so their groups are read
  from the census alone.
- `REPOP-CENSUS <t> <id> <primary role> <group leader's primary role or -> <live escorts> <bucket> kind=<player|station|ship> dataKey=<key>`
  for every entry of `system.allShips` at 0, 20, ..., 300 game seconds from
  the start (checked every 0.25 s by a `Timer`, so a census lies at most 0.25 s
  after its mark). The id is the probe's own: an entity's JS object is created
  once and cached (`EntityOOJavaScriptExtensions.m:49-79`), so `===`
  identifies a ship across censuses. The live escort count is
  `ship.escorts.length`, the escort group without its leader
  (`OOJSShip.m:724-725`). The bucket follows T5: `attacking` with
  `hasHostileTarget`; else `boundForStation`, `boundForWitchpoint` (the
  origin) or `boundForPlanet` (the main planet's centre) when `destination`
  lies within 10 km of it, in that order; else `other`. Ship lines also carry
  the destination's distances (`dS`, `dW`, `dP`).
- `REPOP-DONE` after the census at 300.

### Spike (Task 1, Qudira, three runs, 2026-12-11)

```sh
flock /tmp/wegolite-remote-run.lock tools/oolite-reference/run-remote.sh \
  --steps tools/oolite-reference/steps/repop-anarchy.steps \
  --addons /home/opencode/oolite-probes/repopulation \
  --out /tmp/oolite-repop-anarchy-1 --timeout 600
rg -n "REPOP-TICK|REPOP-RATES|REPOP-BUILD|REPOP-DONE" /tmp/oolite-repop-anarchy-1/logs/Latest.log
```

Every `run-remote.sh` call holds `/tmp/wegolite-remote-run.lock`, the lock the
Wegolite remote gate wrapper takes, so no Oolite run overlaps another remote
job. Runs 1 to 3 (`/tmp/oolite-repop-anarchy-1` to `-3`) each exited 0 in
338 to 342 s and showed:

- `REPOP-WRAPPED builders=30/30`, and `REPOP-BEGIN` naming Qudira, id 116,
  galaxy 0, government 0, docked.
- 15 `REPOP-TICK` lines per run, 20.0 to 20.1 game seconds apart, the first 14
  to 17 s after the load (`next_repopulation = randf() * 20`,
  `Universe.m:1679`).
- The 29 `REPOP-RATES` lines (15 incoming, 14 outgoing), every one a number,
  all after the first `REPOP-TICK`.
- No `REPOP-BUILD` before the first `REPOP-TICK` (the initial populations of
  106 to 140 entries logged nothing), every builder named is a direct one, and no
  (builder, place) pair twice between two ticks.
- Places seen: `planet` (`_addIndependentPirate`, run 1), `wormhole`
  (`_addFreighter` and `_addSmuggler`, runs 1 and 3) and `station`
  (`_addFreighter`, runs 2 and 3).
- 16 censuses (0 to 300) and `REPOP-DONE`.

**A1, the game clock against the wall clock.** Oolite's own log timestamps put
the census at 0 at 04:00:51.951 and the census at 300 at 04:05:52.058 in
run 1: 300.07 game seconds in 300.11 wall seconds, a ratio of 1.000. There is
no time acceleration; a run costs its 300 game seconds in real time, about
5.7 minutes with start-up.

### Runs (Task 2, 2026-12-11)

Each run goes to its own output directory, one at a time, under the lock:

```sh
# Qudira (anarchy), 20 runs; Teanrebi (quiet): repop-quiet.steps, oolite-repop-quiet-N
flock /tmp/wegolite-remote-run.lock tools/oolite-reference/run-remote.sh \
  --steps tools/oolite-reference/steps/repop-anarchy.steps \
  --addons /home/opencode/oolite-probes/repopulation \
  --out /tmp/oolite-repop-anarchy-N --timeout 600 --no-build
# T6, the clean arrivals at the Qudira witchpoint, 20 runs
flock /tmp/wegolite-remote-run.lock tools/oolite-reference/run-remote.sh \
  --steps tools/oolite-reference/steps/repop-arrival.steps \
  --addons /home/opencode/oolite-probes/repopulation-arrival \
  --out /tmp/oolite-repop-arrival-N --timeout 600 --no-build
```

The arrival add-on is the same script with its mode line set to `arrival`:
3 s after the load it calls `player.ship.launch()`; on the launch it moves the
player to a witchpoint exit point as `PlayerEntity leaveWitchspace` picks one
(`PlayerEntity.m:6913-6927`: a random direction, up to half the scanner range,
here at least 1 km out), facing the planet, with bounty 0. The player keeps its
launch speed and does nothing; its energy is refilled every 0.25 s so that it
does not die in the window. `REPOP-ATTACK <t> <id> <role>` is logged when a ship with
`isPirate` first has the player as its target with `hasHostileTarget`, and
`REPOP-ARRIVAL-END` 120 game seconds after the move. Launching advances the
ship clock by about 600 s, so the arrival run's censuses bunch up at the
launch; only its attack line is used.

Eight runs failed and were rerun under a new number: seven landed on the
wrong menu row (the scenario-selected screenshot shows "Strict Mode"
selected, so the key repeat moved one row fewer), and arrival 1 stopped on a
probe bug fixed before arrival 2. 40 composition runs and 20 arrival runs
succeeded; every one passed the spike's checks.

The derivation (outside the repository) read each run's `Latest.log`; the
per-run numbers are the frozen module `tests/measure/oolite-repop-samples.ts`,
whose header states the provenance and the meaning of each field. In short,
means over 20 runs, with the sample standard deviation in brackets:

| Class (counted role)  | Qudira at 0 | Qudira at 300 | Teanrebi at 0 | Teanrebi at 300 |
| --------------------- | ----------- | ------------- | ------------- | --------------- |
| trader                | 5.8 (1.7)   | 5.4 (1.9)     | 17.0 (3.6)    | 17.1 (3.7)      |
| pirate                | 27.3 (6.5)  | 29.9 (6.8)    | 4.8 (2.5)     | 5.3 (2.9)       |
| pirate-light-fighter  | 12.5 (2.9)  | 12.9 (2.9)    | 2.8 (1.8)     | 3.0 (2.1)       |
| pirate-medium-fighter | 7.1 (3.0)   | 7.3 (2.9)     | 1.5 (1.2)     | 1.6 (1.6)       |
| escort                | 11.8 (6.0)  | 12.6 (6.0)    | 0.9 (1.0)     | 1.1 (1.3)       |
| hunter (by leader)    | 1.9 (1.8)   | 1.8 (1.6)     | 6.7 (2.8)     | 6.7 (2.8)       |
| police                | 0           | 0             | 27.9 (5.2)    | 10.3 (2.1)      |
| wingman               | 0           | 0             | 0             | 18.4 (3.3)      |
| police-station-patrol | 1.0         | 1.0           | 1.0           | 1.0             |

Notes for the comparison (26-16):

- **T6:** 3 of 20 clean arrivals at Qudira were taken as a hostile target
  within 120 s (at 31.1, 32.2 and 56.7 s, by two `pirate` ships and one
  `pirate-medium-freighter`).
- **The police in Teanrebi** start as `police` and 18 of them carry the
  primary role `wingman` at 300 s: Oolite's police AI sets the escort role
  (`oolite-policeAI.js:58`) and the escort configuration writes it into
  `ship.primaryRole` (`oolite-priorityai.js:4779-4783`). The frozen
  thresholds do not say whether `police` and `wingman` are one class or two;
  26-16 has to decide that, and this plan does not.
- The counted classes include entities that are not ships: `cargopod`,
  `EQ_MISSILE`, `EQ_HARDENED_MISSILE`, `escape-capsule` and
  `oolite-wreckage-chunk` (they appear after fights); the thresholds
  module's exclusions do not name them.
- The gates fire rarely: in both systems the freighter rates are the
  highest, about 0.051 per `systemWillRepopulate` call each way. Over 20
  runs of 300 s per system (299 calls in the window each), Qudira fired
  `_addFreighter` 28 times, `_addIndependentPirate` 14, the light pirate
  gate 5 and every other gate at most 3; Teanrebi fired `_addFreighter` 37
  times, `_addPolicePatrol` 8, `_addIndependentPirate` 6, the cut medium
  hunter gates 12 and every other gate at most 3.

### Planet-placed packs: the planet destroys the engine escorts

Over the 40 runs the repopulator placed four pirate pack leaders at the
planet (all `_addLightPirateLocal`), and none had a live escort at its first
census; but their hulls also had none at the return, so the census alone does
not test the engine's rule. A diagnostic run did
(`/home/opencode/oolite-probes/repopulation-escort`, not committed; it calls
the populator's own `_add{Light,Medium,Heavy}Pirate{Local,Outbound}` with
`system.mainPlanet`, as `_pirateLaunch` does). Two runs, ten leaders: the
leader is repositioned 250 m above the surface (56,370 m from the centre of a
56,120 m planet), its engine escorts stay 320 to 1,137 m from the planet's
centre, and every one of the 16 escorts (2 or 4 on seven of the eight medium
and heavy leaders) was gone at the first reading, 0.57 s later. No leader died in 60 s. This is
the outcome 26-10 ports: the escorts set up at the planet's centre are
destroyed (`OOPlanetEntity.m:700-712`, `ShipEntity.m:11005-11007`). The
packs' own group fighters thinned out over the same 60 s (a group of 13 to
10, one of 7 to 6), which this run did not explain.

**The census at 0 is taken before any AI has run.** Every ship's
`destination` is still the origin there, so every ship reads
`boundForWitchpoint`. The behaviour buckets are therefore read from the
censuses at 20 to 300 only (and at 300 on its own).

## Crew character measurement (Phase 32)

**What and why.** Wegolite ports Oolite's crew character (`basicSetUp`,
`OOCharacter.m:149-216`) for the escape capsules of Phase 32: the name, the
legal status and the insurance all come from one legacy random stream seeded
from the character's six seed bytes. Three things the source leaves open
decide those values, and plan 32-02 measured them in this container: the
order in which the two name parts of `[NSString stringWithFormat:@"%@ %@",
first, surname]` are evaluated (C leaves argument order unspecified, and the
name walk moves the stream), the operand order of the criminal legal status
`ct + ct * (r & 3) + (r & r & 0x7f)` (`OOCharacter.m:192`, the same), and
whether GNUstep's `capitalizedString` starts a new word after the `’` of the
`A’` digram. The records are committed as
`tests/fixtures/oolite-reference/crew-characters.json`, and
`tests/sim/world/crew-character.oolite.test.ts` replays every one through the
port.

**The route.** `ship.setCrew({ origin, random_seed })` (`OOJSShip.m:2866-2898`;
it refuses an explicitly unpiloted ship) builds an `OOCharacter` through
`setCharacterFromDictionary` (`OOCharacter.m:397-441`), which runs
`basicSetUp` and calls `castInRole` only when the dictionary has a `role`. The
probe passes no role: `castInRole`'s draws come from the restored global
stream, which a fixed seed cannot reproduce. `random_seed` must be a string of
six decimal integers separated by spaces (`RandomSeedFromString`,
`OOStringParsing.m:217-237`); an array or a short string gives no seed. The
character is read back through `ship.crew[0]` (`OOJSShip.m:720-721`,
`OOCharacter.m:327-337`). The container runs 1.93.1-255, 14 commits past the
pin 7437f22, none touching `OOCharacter.m`, `OOStringExpander.m`,
`legacy_random.c` or `OOJSShip.m`.

### The probe (not committed)

`/tmp/oolite-probes/crew-characters/crew-characters.oxp/Config/script.js` is a
world script (`wegolite-crew-characters` 0.0.1). Two seconds after the launch
at Lave it adds one trader 300 km from the origin along unit(planet x sun),
freezes it with `oolite-nullAI.js`, logs `CREW-HEADER` (the current system,
the `%H` of a surname such as `nom1`'s `"%H[nom2]"`), then for each listed
character calls `setCrew` and logs one `CREW-CHAR` line as JSON (origin, seed,
name, description, species, legal status, insurance, home system), and
`CREW-DONE`, all inside one script call.

The 394 characters were chosen before the run by a scratch script that runs
the port under `/tmp`, with a fixed generator: 40 seeds per government 0 to 7
from galaxy-0 origins whose inhabitants are human, with `f & 3` not 3 so the
species is the origin's; 50 seeds whose species is not human (25 through
system `e` with `f & 3 = 3`, 25 from a non-human origin); then 12 human seeds
whose two `+` orders give different legal statuses under both name orders,
and 12 whose names differ under the two capitalisations under both name
orders. So 344 records are human (320 by government plus the 24 witnesses).

```sh
tools/oolite-reference/run-remote.sh --steps tools/oolite-reference/steps/crew-characters.steps \
  --addons /tmp/oolite-probes/crew-characters --out /tmp/oolite-crew-characters --timeout 300
```

A run takes about 40 s with a cached image.

### Result (Oolite 1.93.1-255, measured 2026-12-20)

| Port variant                                 | Full matches (name, legal status, insurance) |
| -------------------------------------------- | -------------------------------------------- |
| first name first, left to right, no new word | 394 of 394 (344 of 344 human)                |
| surname first (either `+` order)             | 0 of 344 human                               |
| first name first, right to left              | 336 of 394                                   |
| first name first, a new word after the `’`   | 352 of 394                                   |

Witnesses among the 344 human records, where the two candidates give a
different result: 157 for the name order (legal status or insurance), 55 for
the `+` order (criminal records) and 39 for the capitalisation. So all three
are measured: the first name is expanded first, the `+` operands are drawn left
to right, and `capitalizedString` keeps the letter after `’` lower case
(`Bea’re`, not `Bea’Re`). The port already had all three: no code changed. The
descriptions ("a human colonial from Bibe") and species match on every record.

## Abandonment and capsules (Phase 33)

**What and why.** Does Wegolite abandon ships, launch escape capsules and fly
them home as Oolite does? The rules came first:
`tests/measure/abandonment-thresholds.ts` (commit `e65857f9`, pinned by
`tests/guards/frozen-harness.test.ts`) states the staging of each case on both
sides, the sample sizes and the verdict rules, and was committed before any
probe ran. This section holds Oolite's numbers only. The verdicts are in
`.planning/milestones/v2.5-phases/33-milestone-acceptance/33-COMPARISON.md`.

### The hash check

The container runs 1.93.1-255, 14 commits past the pin 7437f22. Before the
first session 73 files were hashed in the image and in the checkout: 3 scripts,
8 configuration tables and the 62 files of `AIs/`. All 73 pairs are equal. For
the populator, the priority AI and `AIs/` the values are those of the table in
"Repopulation comparison (Phase 26)"; the others are:

| File                                    | SHA-256, image = checkout                                          |
| --------------------------------------- | ------------------------------------------------------------------ |
| `Scripts/oolite-default-ship-script.js` | `3bf7dc179542ac7abd1e4a487f639a117e3e7c049ed6ae617f16494a261826bd` |
| `Config/shipdata.plist`                 | `f4910d79b88cc803f7bd785fd2fa7d34597c0c891925659c23748313052ac166` |
| `Config/shipdata-overrides.plist`       | `8d0baba2360ebe1e47deae4b751ad4aadab58e4451cfca8130e69cafe7b84673` |
| `Config/autoAImap.plist`                | `b03109ab761b8ad59733999bd6da17eefc33fe75954c72a5a740b2b8c78d598b` |
| `Config/role-categories.plist`          | `3e128fd355a601d30e99c3c508637028ef9b5789d81b789cbe4fc0dde92c83fb` |
| `Config/pirate-victim-roles.plist`      | `c7bc47bf389ed518b06e85423988fffd66e8c8a3c4075c48082037152d87cb1a` |
| `Config/equipment.plist`                | `486a3776a8c37ed95801d3dd17db49f3781f7935587d1f71e474947c8207d67a` |
| `Config/shipyard.plist`                 | `944d7ab51943eda3d403b81430fbb3f8ef4f107db8ade61561e6b2bbf0b1643d` |
| `Config/planetinfo.plist`               | `f525367d0f0f164a9dd5607c686ea3965b52018afd5c7087f230d80c4320bdf6` |

### The route

Both probes run at Lave with the player docked. A frame callback works through
the cases and logs one line per trial on the channel `wegolite-abandonment`. The
probe switches the system's repopulation off and removes every ship that is not
its own, the station's traffic and the debris of explosions included; the main
station and the two buoys stay.

- **Type A** stages who carries a pod (C0), when a hit makes a ship abandon
  (C1), the launch and the first 30 seconds of a capsule (C2, C3), its first
  choice of a destination (C4) and the state of the hulk (C6).
- **Type B** launches capsules, takes one bound for the station and three bound
  for the planet, moves them near their destination and watches them for up to
  1,200 s (C5).

| Place | Where                                                | Why there                                                                   |
| ----- | ---------------------------------------------------- | --------------------------------------------------------------------------- |
| F     | 40,000 m beyond the station, seen from the planet    | far from every body, for C0 to C3 and C6                                    |
| N     | 25,000 m from the station toward the planet          | both bodies count as near                                                   |
| W0    | 20,000 m beyond the witchpoint, seen from the planet | both bodies count as far                                                    |
| P     | 160,000 m beyond the station, seen from the planet   | only the station is near                                                    |
| J     | 40,000 m beside the station                          | both bodies can be chosen, and no capsule is near enough to ask for docking |

The station capsule of C5 starts on the dock's side of the station. The probes
are not in the repository; the contract in the thresholds file is enough to
write them again.

```sh
flock /tmp/wegolite-remote-run.lock tools/oolite-reference/run-remote.sh --no-build \
  --steps tools/oolite-reference/steps/abandonment-staged.steps \
  --addons <directory of the type A probe> --out <new directory> --timeout 1200
flock /tmp/wegolite-remote-run.lock tools/oolite-reference/run-remote.sh --no-build \
  --steps tools/oolite-reference/steps/capsule-journey.steps \
  --addons <directory of the type B probe> --out <new directory> --timeout 1800
```

### The sessions (2026-12-22)

| Sessions       | Type | Valid    | Length of one |
| -------------- | ---- | -------- | ------------- |
| `a1` to `a3`   | A    | 3 of 3   | 349 to 350 s  |
| `b01` to `b10` | B    | 10 of 10 | 325 to 409 s  |

Each is a new start of Oolite; none was replaced. The ledger with the start,
the tool commit and the largest frame step of each is
`.planning/milestones/v2.5-phases/33-milestone-acceptance/33-RUNS.md`. The game ran at about
six frames a second (0.18 s a frame on average while the capsules of C3 flew).

### Result (Oolite 1.93.1-255)

Pooled over the sessions; the counts and means of each session are in
`tests/fixtures/oolite-reference/abandonment.json`.

| Case                                         | Oolite                                                                                          |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| C0, ships with a pod of 300                  | `cobra3-trader` 288, `cobra3-pirate` 266, `python` 216, `ferdelance` 71, `viper` 300, `adder` 0 |
| C1a, abandoned below an eighth of the energy | 368 of 1,440                                                                                    |
| C1b, abandoned below 64 and twice the hit    | 114 of 480                                                                                      |
| C1c, the three controls                      | 0 of 300 each                                                                                   |
| C2, launches outside the source's bounds     | 0 of 60 for each of three hulls                                                                 |
| C4 at N, station and planet                  | 53 and 49                                                                                       |
| C4 at W0, station and planet                 | 48 and 54                                                                                       |
| C4 at P, station and planet                  | 30 and 0                                                                                        |
| C5, station capsules                         | 10 of 10 docked, after 259 to 333 s                                                             |
| C5, planet capsules                          | 30 of 30 landed, after 184 to 193 s                                                             |
| C6, `viper` hulks                            | 21 of 21 as expected, exploded 10.09 to 10.14 s after the hand-off                              |
| C6, `cobra3-trader` hulks                    | 21 of 21 as expected, all alive after 60 s                                                      |

C3, means over 60 capsules per hull; every capsule flew at 50.0 m/s at each
time:

| Hull            | First choice | Distance to the hulk at 5, 10, 20 and 30 s |
| --------------- | ------------ | ------------------------------------------ |
| `viper`         | 0.77 s       | 345.5, 527.6, 942.3 and 1,417.1 m          |
| `cobra3-trader` | 0.71 s       | 352.3, 471.2, 830.0 and 1,290.4 m          |
| `python`        | 0.82 s       | 387.4, 542.1, 896.2 and 1,349.7 m          |

## Headless notes and troubleshooting

- `LIBGL_ALWAYS_SOFTWARE=1`, `GALLIUM_DRIVER=llvmpipe`: software GL. The
  AppImage does not bundle Mesa (`DEPLOY_OPENGL=0`), so the image installs it.
  `Latest.log` reports the renderer as `llvmpipe` (OpenGL 4.5 compatibility).
- `SDL_AUDIODRIVER=dummy`, `SDL_AUDIO_DRIVER=dummy`, `ALSOFT_DRIVERS=null`:
  silence, for SDL2 and SDL3 names and for OpenAL. `-nosound` is the fallback if
  OpenAL blocks.
- `SDL_VIDEO_DRIVER=x11` on Xvfb, not SDL's offscreen driver, because xdotool
  needs a real X window. Oolite 1.93 uses SDL3.
- `-nosplash`: the spelling Oolite accepts (upstream's `--no-splash` is not
  recognised).
- The AppImage launcher only sets up its GNUstep configuration when it believes
  it runs inside an AppImage, so the runner sets `APPDIR`, `APPIMAGE` and
  `OO_DIRTYPE=xdg`. Game data then lives under `$HOME/.local/share/Oolite`,
  saves go to `$HOME/oolite-saves` (`OO_SAVEDIR`), and logs and snapshots go to
  `/out`. Everything outside `/out` is discarded with the container.
- Windows are found with `xdotool search --class oolite`. `--name` does not
  match, because the title is `_NET_WM_NAME`. There is no window manager, so the
  runner uses `windowfocus`, not `windowactivate`, and sends keys through XTEST
  (no `--window`, which would send synthetic events SDL may ignore).
- Keys are held for 0.5 s because Oolite polls key state once per frame and a
  press-and-release inside one frame is lost under llvmpipe. Menu selection is
  also debounced, so keep pauses between presses.
- The runner's TERM reaches only the launcher shell; the oolite process ends at
  container teardown, which relies on `docker run --init`. `run-remote.sh`
  always passes it, so a manual `docker run` of the entrypoint should pass it
  too.
- Upstream treats a snapshot PNG under 100 KB as a probable black frame.
- To debug inside the image, on the remote:
  `docker run --rm -it --entrypoint bash wegolite-oolite-reference:1.93.1-255`,
  then `Xvfb :99 &` and run `glxinfo -B`, with `LIBGL_DEBUG=verbose`, or `ldd`
  on `/opt/oolite/bin/oolite`.
- Building Oolite from source is not a fallback. It needs an owner decision.
- The remote clock may differ from the local one; the wrapper extracts with
  `tar -m` so that does not warn.

## Remote directories

- `~/oolite-reference`: the synced copy of this tool.
- `~/oolite-reference-runs/`: one directory per session. It is deleted after a
  successful fetch and kept, with its path printed, when the fetch fails. An
  interrupted run can also leave one behind, to remove by hand.

Both are separate from `~/wegolite-remote`, which the gate wrapper wipes on
every run. To remove the image:
`ssh user@test-machine docker rmi wegolite-oolite-reference:1.93.1-255`.

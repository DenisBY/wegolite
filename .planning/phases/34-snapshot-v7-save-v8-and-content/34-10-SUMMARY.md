---
phase: 34-snapshot-v7-save-v8-and-content
plan: 10
subsystem: content
tags: [vendoring, provenance, licensing, missile-model, exhaust-texture, oolite]

requires:
  - phase: 34 plan 07
    provides: acceptance round 1, so that a later move points at the catalogue and not at the snapshot bump
provides:
  - "The two missile models, their two diffuse textures and the exhaust blur texture in third_party/oolite, byte-identical to Oolite commit 7437f22"
  - "Their CHECKSUMS lines, ASSETS.md rows and NOTICE paragraph"
affects: [34-11, 34-14, phase-41]

estimate:
  tokens: 30000
  tasks: 1
actuals:
  tokens: 26989
  tasks: 1
  commits: 1
plan_head_before: 8961e36bb5e90fadf7cef3148da1c79566ae2f3d
plan_head_after: 06b6f857908c4615f7625a67561da0cfab471df5

tech-stack:
  added: []
  patterns: []

key-files:
  created:
    - third_party/oolite/Models/oolite_missile.dat
    - third_party/oolite/Models/oolite_missile_hardhead.dat
    - third_party/oolite/Textures/oolite_missile_diffuse.png
    - third_party/oolite/Textures/oolite_missile_hardhead_diffuse.png
    - third_party/oolite/Textures/oolite-exhaust-blur.png
  modified:
    - scripts/vendor-oolite.sh
    - third_party/oolite/CHECKSUMS.sha256
    - ASSETS.md
    - NOTICE

key-decisions:
  - "The author cell of the five rows is 'Oolite contributors': the Oolite tree names no author for these files"

requirements-completed: [DATA-19]

coverage:
  - id: D1
    description: "The five Oolite files are vendored byte-identical to the pinned commit, each with a CHECKSUMS line and an ASSETS.md row"
    requirement: DATA-19
    verification:
      - kind: unit
        ref: "tests/compliance-assets.test.ts, tests/compliance.test.ts"
        status: pass
      - kind: other
        ref: "sha256 of each vendored file against git cat-file blob 7437f22:Resources/<path>"
        status: pass
    human_judgment: false
  - id: D2
    description: "No committed digest, generated file, golden, fixture or hash literal moved"
    requirement: DATA-19
    verification:
      - kind: other
        ref: "npm run assets:check; sha256sum -c of the three baseline files; diff of the hash-literal inventory"
        status: pass
      - kind: unit
        ref: "full Vitest suite on test-machine at 06b6f857"
        status: pass
    human_judgment: false

duration: 16min
completed: 2026-12-23
status: complete
---

# Phase 34 Plan 10: Vendored Missile and Exhaust Files Summary

**The two missile meshes, their diffuse textures and the exhaust blur texture are in the audited copy, taken from Oolite's pinned commit 7437f22 with checksums, provenance rows and a CC BY-NC-SA 3.0 notice; nothing generated changed.**

## Performance

- **Duration:** 16 min, of which the remote suite took 12 min
- **Started:** 2026-12-23T16:45Z
- **Completed:** 2026-12-23T17:01Z
- **Tasks:** 1
- **Files:** 5 created, 4 modified
- **Start commit (`$START`):** `8961e36bb5e90fadf7cef3148da1c79566ae2f3d`

## What the Oolite tree says

- `shipdata.plist`: `missile` and `ecm-proof-missile` only say `like_ship`. Their templates use `oolite_missile.dat` with `oolite_missile_diffuse.png`, and `oolite_missile_hardhead.dat` with `oolite_missile_hardhead_diffuse.png`. Neither names a normal or specular map; gloss, specular colour and shininess are plain values, and the emission map is the alpha channel of the same diffuse texture. `shipdata-overrides.plist` does not mention missiles.
- `OOExhaustPlumeEntity.m:650` loads `oolite-exhaust-blur.png` for the plume.
- **Author:** no file in the tree names an author for these five files. The `.dat` headers credit only the conversion script (Giles Williams and Jens Ayton) and the source file names (`missile_reducedpoly.obj`, `Hard.obj`). Their git history at the pin is a single directory move. The changelog credits Griff and CaptSolo with the core ship models as a group, without naming missiles. The rows therefore say "Oolite contributors", like the other vendored Oolite files.
- **Licence:** `LICENSE.md` puts all artwork (3D models, images, sounds) under CC BY-NC-SA 3.0 as well as the GPL. Wegolite takes it under CC BY-NC-SA 3.0, like the rest of the vendored copy.

## The vendored files

| File | SHA-256 |
|------|---------|
| `Models/oolite_missile.dat` | `7fc15d62e4f7fc2e90eb78e46768d9fffe8bb1c7e020732123ed8066061644c0` |
| `Models/oolite_missile_hardhead.dat` | `e0a492a6ed37143d573963bc3cb3ba4ce7ec92e7e8d39bb2f4ea3abe340f953e` |
| `Textures/oolite_missile_diffuse.png` | `7af4425374192e193bebebe9e66af9721c831c9d096e59923349497cc7e1ee8b` |
| `Textures/oolite_missile_hardhead_diffuse.png` | `717c00a7dc7565ec80f45b4cfb7f13973dcc1c2329e3b1b8de9091df9207ac02` |
| `Textures/oolite-exhaust-blur.png` | `4cf6edd5d8d69b98a0889c939d3527c69f3b84a55836a3d39eb79bafb0162774` |

## Verification

| Check | Result |
|-------|--------|
| CHECKSUMS lines for the five files | 5; the file has 225 lines (220 before), no line changed |
| `FILES` entries in `scripts/vendor-oolite.sh` | 5 |
| Legacy `missile.dat`, `missile.png` in CHECKSUMS | none |
| Vendored sha256 against the blob at the pinned commit | equal for all five |
| `tests/compliance-assets.test.ts`, `tests/compliance.test.ts` | 2 files, 30 tests passed |
| `assets:check` | no differences |
| Baseline `content-goldens`, `goldens`, `fixtures` checksums | all verify |
| Hash-literal inventory against the baseline | identical |
| `docker compose run --rm lint` | exit 0 |
| Full Vitest suite on test-machine | snapshot `06b6f857`, exit 0, 718 s: 610 files passed and 1 skipped, 20079 tests passed and 184 skipped; `sun-close-replay` 1 file, 348 tests passed |

`typecheck` was not run: no TypeScript file changed.

## Task Commits

1. **Task 1: Vendor the five files with checksums, provenance rows and licence notice** - `06b6f857` (chore)

## Decisions Made

None beyond the plan.

## Deviations from Plan

None in the work. `third_party/oolite/pin.json` is in the plan's file list but did not change: the script derives it from the release identity, not from the file list. In ASSETS.md one existing row changed besides the five new ones, the digest of `CHECKSUMS.sha256` itself, as the script intends.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Plan 34-11 can convert the two models. The export stays at `/tmp/wegolite-34/oolite-pin`.
- The NOTICE paragraph names no derived file. Plan 34-11 adds those names in the commit that makes them.
- Both missiles take their emission from the alpha channel of the diffuse texture, tinted by `emission_modulate_color`: (1.0, 0.1, 0.0) for the standard one, (0.2, 0.8, 1.0) for the hardened one.
- DATA-19 is only half done here; plan 34-11 and the later content plans carry the rest.

---
*Phase: 34-snapshot-v7-save-v8-and-content*
*Completed: 2026-12-23*

## Self-Check: PASSED

- FOUND: the five vendored files
- FOUND: commit 06b6f857

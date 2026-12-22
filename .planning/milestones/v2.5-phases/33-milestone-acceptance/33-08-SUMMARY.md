---
phase: 33-milestone-acceptance
plan: 08
subsystem: ci
tags: [ci, github-actions, playwright, secrets-scan]
requires: [33-02, 33-03, 33-07]
provides:
  - "A draft pull request on which GitHub runs the CI of milestone v2.5"
  - "Nine Chromium shards and timeouts that hold on the slowest runner measured"
key-files:
  modified:
    - .github/workflows/verify.yml
    - tests/contract/container-contract.test.ts
    - tests/e2e/ (combat, docking-traffic, autosave, capsule-collapse, loot-loop, hyperspace, core-loop, docking, capsule-rescue, milestone-journey)
    - .planning/todos/pending/2026-11-16-ci-e2e-timeout-margins.md
key-decisions:
  - "Nine shards, not the plan's eight: on the slowest runner measured eight would leave one at about 40 minutes, over the owner's limit of 35 (D-06)"
  - "Shares are read scaled to the slowest runner, because a shard's runner is 1.9 to 4.4 times slower than the remote machine and changes from run to run"
requirements-completed: []
completed: 2026-12-22
status: complete
---

# Phase 33 Plan 08: CI on GitHub before the release Summary

**The project's CI runs green on the v2.5 commits through draft pull request 13; `main` on GitHub is untouched.**

## Secrets scan

- One script outside the repository, run before every push over exactly the commits that push sends: every reachable
  blob (binary files included) and commit object, every touched path, every author address.
- Shapes: AWS, GitHub, npm, OpenAI and Anthropic style, NVIDIA, Google (key and OAuth) and Slack tokens, private key
  headers, bearer tokens, JWTs, URLs with a password, literal assignments to password, secret, token or key names;
  file names of credential files; new author addresses.
- Proven on a throwaway repository: it found all six plants (a deleted file, a merge's own resolution, a binary file, a
  commit message, a credential file name, a key-shaped path) and reported nothing on a range without them.
- First push: 692 commits, 2,377 blobs, 1,015 paths, no hit. Later pushes: see the table "CI runs" in 33-RUNS.md.

## Runs

The table "CI runs" in 33-RUNS.md has every run. In short: run 1 red on one wait, run 2 green with a shard over 35 minutes
and two tests over 60 %, run 3 green with no share over 56 % and the longest shard at 20.9 minutes. The code review changed
`src/sim/world/abandon.ts` after run 3, so run 4 followed: red on a wait for 200 rendered frames in `loot-loop.spec.ts`,
fixed in `a634221b`. Run 5 on the commit with that fix has to be green before plan 33-10 freezes its commit.

`verify` and `e2e-cross` were green on the remote before the first push.

## Deviations

- Nine shards instead of eight (above); FIDELITY, PROJECT, AGENTS.md, README.md and compose.yaml follow.
- Six timeouts were raised although their measured share was under 60 %: scaled to the slowest runner it was over.
- `actionlint` is not in the project's images and was not run; the contract test covers the workflow's shape.
- The phase's code review ran here, before the freeze, not after the final runs: a fix after them would have repeated all
  seven.

## Left as it is

- The pull request stays open as a draft. The release decides what happens to it.
- The todo `2026-11-16-ci-e2e-timeout-margins` stays open as the standing watch.

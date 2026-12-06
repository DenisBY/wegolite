---
created: 2026-11-19T10:00:00.000Z
title: Harden the shared guard source scanner and slim the fire-decision-source guard
area: tests
severity: minor
files:
  - tests/guards/source-scan.ts
  - tests/guards/fire-decision-source.test.ts
  - .planning/phases/17-npc-fire-and-hits-on-the-player/17-REVIEW.md
audit_acknowledged:
  milestone: v2.3
  at: 2026-11-24
---

## Problem

Phase 17 Sonnet deep review, deferred items:

- WR-03: `withoutComments` in `tests/guards/source-scan.ts` is hand-rolled and treats a regex literal as a
  string; a future `/'/` literal would blind every guard for the rest of that file. Replace with
  `ts.createSourceFile` (typescript is already a devDependency), or at least add a stray-quote regression case.
- WR-05: `tests/guards/fire-decision-source.test.ts` (~387 lines) carries weak rules (the `aiKey:` literal rule,
  the import-specifier parser). Narrowest form: builder-name scan plus "`sim/ai/test-spawn` is imported only by
  probe-publisher.ts", about 120 lines.

Both are test-infrastructure quality only; no production effect.

## Status

- WR-03: done in plan 23-01 (2026-12-02). `withoutComments` now finds comments with the TypeScript scanner
  (`ts.createScanner`), re-scans a slash as a regex literal where an expression can start and template spans
  after a substitution's closing brace, and blanks comments to spaces so offsets and lines stay exact. Regression
  cases in `tests/guards/source-scan.test.ts` (a quote of each kind in a regex, `/*` in a regex class, comments
  inside and outside template substitutions, division, line numbers). Every guard passes with the same verdict;
  the old and new output differ in no `src/` or `tools/` file, only in test helpers where the old lexer had
  desynchronised.
- WR-05: still pending, for Phase 23.1. It closes with the commit that retires
  `tests/guards/fire-decision-source.test.ts` (CBT-19 switch-on, its Key Decisions row superseded); slimming
  the guard before then is wasted work. Move this todo to `completed/` in that commit.

## Resolution

WR-05 closed on 2026-12-06 by plan 23.1-20, in the switch-on commit that retired `tests/guards/fire-decision-source.test.ts` (its CBT-15 Key Decisions row superseded). The narrowest form is `tests/guards/test-spawn-import.test.ts`: the builder-name scan and "`src/sim/ai/test-spawn` is value-imported only by `src/app/session/probe-publisher.ts`", with mutation cases for each rule. The `aiKey` literal rule retired (OQ4); `tests/guards/priority-ai-unspawned.test.ts` keeps the `"priority"` record literal fenced. WR-03 was done in plan 23-01.

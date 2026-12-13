---
created: 2026-12-13T10:00:00.000Z
title: Move from TypeScript 6 to TypeScript 7 once typescript-eslint supports it
area: tooling
severity: minor
files:
  - package.json
  - package-lock.json
  - tsconfig.json
  - eslint.config.js
---

## Problem

Dependabot PR #7 (2026-11-30) bumped `typescript` from 6.0.2 to 7.0.2 alone. Every CI job failed at `npm ci` in the
image build: `typescript-eslint@8.74.0` declares the peer `typescript@">=4.8.4 <6.1.0"`, so npm refuses to resolve
(ERESOLVE). No code was compiled or tested on 7. The PR was closed on 2026-12-13 at the v0.10.0 release.

TypeScript 7 is the native (Go) compiler: a major version, so it may also change `tsc` flags, `tsconfig` options and
the type-checker API that `typescript-eslint` uses.

## Solution

When a `typescript-eslint` release accepts TypeScript 7 as a peer, bump `typescript` and `typescript-eslint` together
in one change, then run `docker compose build --no-cache`, `docker compose down --volumes`, `typecheck`, `lint` and the
full gate on the remote. Record any new type errors as part of that change. No hurry: TypeScript 6 keeps working.

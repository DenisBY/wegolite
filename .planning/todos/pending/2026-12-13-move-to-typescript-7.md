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
audit_acknowledged:
  milestone: v2.5
  at: 2026-12-22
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

## Update 2026-12-14

- TypeScript 7.1 RC came out on 2026-12-04, with the stable release expected about two weeks later. Microsoft's
  benchmarks, run with `--noEmit` and four checker threads, compare it with 7.0:
  - type-checking is 1.2x to 2.2x faster;
  - it uses 27-49 % less memory.
- 7.0 itself is about 10x faster than 6.x by Microsoft's numbers.
- 7.1 brings back the compiler API that 7.0 lacked. `typescript-eslint` depends on that API, so its support for 7.x
  probably arrives with 7.1, not 7.0. Unconfirmed: check its peer range at the time.
- Only the `typecheck` service (and the typecheck step of `verify`) gains from this, because Vite builds without `tsc`.
  Check `tsconfig.sim.json` as well.
- Target 7.1 stable rather than 7.0 when the peer range allows it.
- Sources: https://daily.dev/posts/announcing-typescript-7-1-rc-r165pk5z0,
  https://github.com/microsoft/typescript-go/blob/main/README.md

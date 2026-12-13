---
created: 2026-12-01T10:30:00.000Z
title: Drop the canvas's unused antialiased backbuffer on the HDR route, and publish the scene target's depth bits
source: Phase 22.3 code review IN-01 and IN-04 (deferred by the owner on 2026-12-01; a memory decision that needs GPU measurements)
area: render
severity: minor
files:
  - src/app/boot.ts
  - src/main.ts
  - src/app/probe.ts
  - tests/e2e/precision.spec.ts
  - docs/PERFORMANCE.md
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

**IN-01.** Three r187 passes the same `antialias` and `depth` options to `getContext`
(`WebGLRenderer.js:390-399`) and to `WebGLOutput` (`:569`). On the HDR output route
(`OUTPUT_ARCHITECTURE = "hdr-buffer"`) the canvas therefore keeps a 4-sample RGBA8 colour buffer, a
4-sample depth buffer and a resolve buffer, although the only thing drawn into it is the output
pass's full-screen triangle with depth testing off (`WebGLOutput.js:117-118`). That is roughly
36 B per drawing-buffer pixel, about 300 MB at 2560 x 1440 CSS pixels and the 1.5 pixel-ratio cap,
on top of the 56 B/px scene target `docs/PERFORMANCE.md` sizes. `docs/PERFORMANCE.md` mentions the
canvas framebuffer but does not size it.

**IN-04.** `probe.depthBits` reads `gl.getParameter(gl.DEPTH_BITS)` (`src/main.ts:130`), which
describes the canvas backbuffer, not the `WebGLOutput` scene target the scene is depth-tested in (a
24-bit renderbuffer). `tests/e2e/precision.spec.ts:50` therefore checks the wrong buffer, and it
would read 0 once IN-01 creates the canvas without depth.

The owner kept `antialias: true` for the scene target on 2026-11-30 (PROJECT.md "HDR route scope
(Phase 22.3)"); this todo is about the canvas's own buffers, which the HDR route never samples.

## Solution

1. Measure first, on the remote RTX 4060: GPU memory and frame time with and without the canvas
   buffers (a context created by hand with `{ antialias: false, depth: false, stencil: false }`
   and passed to the renderer as `context`, keeping `antialias: true` and `depth: true` in the
   renderer options, which size the scene target).
2. If it pays, apply it, and publish the scene target's depth bits on the HDR route (IN-04) so
   `precision.spec.ts` keeps checking the buffer the scene uses.
3. Either way, record the canvas framebuffer's size next to the scene-target table in
   `docs/PERFORMANCE.md`.

## Tripwire

None yet: the first consumer is a change that passes its own `context` to the renderer in
`src/app/boot.ts`, and that change is this todo. Whoever does it must fix IN-04 in the same change,
or `precision.spec.ts` reads 0.

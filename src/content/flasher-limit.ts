// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

// The one cap on a flasher list (code review IN-07), shared by the content
// build, which fails above it (`flasherLights` in
// `tools/oolite-ingest/convert/glb.ts`), and the runtime reader, which refuses
// a longer list (`readFlasherList` in `src/render/bodies/flashers.ts`). It
// lives here, with no import on purpose, so the converter can share it
// without pulling in Three through the render module.

/**
 * The most lights one list may carry. Every stock list holds at most 14 (the
 * main stations); the cap bounds what a corrupted asset can allocate.
 */
export const MAX_FLASHERS = 32;

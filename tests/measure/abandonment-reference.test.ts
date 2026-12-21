// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  parseAbandonmentReference,
  readAbandonmentReference,
  REFERENCE_VARIABLE,
  stagedSessions,
} from "./abandonment-reference.js";

describe("parseAbandonmentReference", () => {
  it("should return the counts of a valid session and the reason of a void one", () => {
    // Arrange
    const content = reference([stagedSession(), voidSession()]);

    // Act
    const parsed = parseAbandonmentReference(content);

    // Assert
    expect(parsed.kind).toBe("smoke");
    expect(parsed.sessions).toEqual([stagedSession(), voidSession()]);
  });

  it("should refuse a key it does not know", () => {
    // Arrange
    const content = reference([{ ...stagedSession(), verdict: "agrees" }]);

    // Act and assert
    expect(() => parseAbandonmentReference(content)).toThrow(/verdict/u);
  });

  it("should refuse a session without a status", () => {
    // Arrange
    const session = Object.fromEntries(
      Object.entries(stagedSession()).filter(([key]) => key !== "status"),
    );

    // Act and assert
    expect(() => parseAbandonmentReference(reference([session]))).toThrow(
      /status/u,
    );
  });

  it("should refuse a count above its trials", () => {
    // Arrange
    const session = { ...stagedSession(), hits: { c1a: hits(11, 10) } };

    // Act and assert
    expect(() => parseAbandonmentReference(reference([session]))).toThrow(
      /more launches than rolls/u,
    );
  });

  it("should refuse a void session that still carries counts", () => {
    // Arrange
    const session = { ...voidSession(), hits: { c1a: hits(1, 10) } };

    // Act and assert
    expect(() => parseAbandonmentReference(reference([session]))).toThrow(
      /hits/u,
    );
  });

  it("should refuse a reference whose hash check failed", () => {
    // Arrange
    const content = reference([stagedSession()]);
    const source = {
      ...content.source,
      hashCheck: { files: 73, equal: false },
    };

    // Act and assert
    expect(() => parseAbandonmentReference({ ...content, source })).toThrow(
      /hashCheck/u,
    );
  });
});

describe("readAbandonmentReference", () => {
  const directories: string[] = [];

  afterEach(() => {
    vi.unstubAllEnvs();
    for (const directory of directories.splice(0)) {
      rmSync(directory, { recursive: true });
    }
  });

  /** A reference file of the given kind in its own directory. */
  function fileOfKind(kind: string): string {
    const directory = mkdtempSync(join(tmpdir(), "abandonment-reference-"));
    directories.push(directory);
    const path = join(directory, "reference.json");
    writeFileSync(
      path,
      JSON.stringify({ ...reference([stagedSession()]), kind }),
    );
    return path;
  }

  it("should read the file the environment variable names", () => {
    // Arrange
    vi.stubEnv(REFERENCE_VARIABLE, fileOfKind("rehearsal"));

    // Act and assert
    expect(readAbandonmentReference().kind).toBe("rehearsal");
  });

  it("should prefer the path it is given", () => {
    // Arrange
    vi.stubEnv(REFERENCE_VARIABLE, fileOfKind("rehearsal"));

    // Act and assert
    expect(readAbandonmentReference(fileOfKind("smoke")).kind).toBe("smoke");
  });
});

describe("stagedSessions", () => {
  it("should leave out the sessions that do not count", () => {
    // Arrange
    const parsed = parseAbandonmentReference(
      reference([voidSession(), stagedSession()]),
    );

    // Act and assert
    expect(stagedSessions(parsed).map(({ id }) => id)).toEqual(["smoke-1"]);
  });
});

// Helpers

const HASH = "0123456789abcdef".repeat(4);

function reference(sessions: readonly object[]) {
  return {
    kind: "smoke",
    source: {
      oolite: "1.93.1-255",
      appimageSha256: HASH,
      imageId: `sha256:${HASH}`,
      probeSha256: { A: HASH },
      deriveSha256: HASH,
      hashCheck: { files: 73, equal: true },
      date: "2026-12-22",
    },
    sessions,
  };
}

function hits(launches: number, rolls: number) {
  return { launches, rolls };
}

function stagedSession() {
  return {
    id: "smoke-1",
    type: "A",
    status: "valid",
    lengthSeconds: 40,
    frames: { c1a: { frames: 20, seconds: 4, largest: 0.25 } },
    hits: { c1a: hits(3, 10) },
  };
}

function voidSession() {
  return {
    id: "smoke-2",
    type: "A",
    status: "void",
    reason: "staging fault",
    detail: "c1a energy",
  };
}

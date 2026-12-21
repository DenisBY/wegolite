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
import { FLIGHT_SAMPLE_SECONDS } from "./abandonment-thresholds.js";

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
    const session = without(stagedSession(), "status");

    // Act and assert
    expect(() => parseAbandonmentReference(reference([session]))).toThrow(
      /status/u,
    );
  });

  it.each([
    [
      "C0",
      /more fitted ships than ships/u,
      { fits: { ...fits(), viper: { fitted: 6, ships: 5 } } },
    ],
    [
      "C1",
      /more launches than rolls/u,
      { hits: { ...hits(), c1a: { launches: 11, rolls: 10 } } },
    ],
    [
      "C2",
      /more violations than launches/u,
      {
        launches: {
          ...launches(),
          python: { ...launches().python, violations: 6 },
        },
      },
    ],
    [
      "C6",
      /more hulks counted than ships/u,
      {
        hulks: {
          ...hulks(),
          viper: { ships: 1, stateMismatches: 0, explosions: [10.1, 10.2] },
        },
      },
    ],
  ])("should refuse a count of %s above its trials", (_case, reason, wrong) => {
    // Arrange
    const session = { ...stagedSession(), ...wrong };

    // Act and assert
    expect(() => parseAbandonmentReference(reference([session]))).toThrow(
      reason,
    );
  });

  it("should refuse a session without the frame steps of C3", () => {
    // Arrange
    const session = stagedSession();
    const frames = without(session.frames, "c3");

    // Act and assert
    expect(() =>
      parseAbandonmentReference(reference([{ ...session, frames }])),
    ).toThrow(/c3/u);
  });

  it("should refuse a session without a hull's delay to the first choice", () => {
    // Arrange
    const session = stagedSession();
    const viper = without(session.flights.viper, "firstChoice");
    const flights = { ...session.flights, viper };

    // Act and assert
    expect(() =>
      parseAbandonmentReference(reference([{ ...session, flights }])),
    ).toThrow(/firstChoice/u);
  });

  it("should refuse a flight that was not sampled at every time", () => {
    // Arrange
    const session = stagedSession();
    const { viper } = session.flights;
    const flights = {
      ...session.flights,
      viper: { ...viper, samples: viper.samples.slice(1) },
    };

    // Act and assert
    expect(() =>
      parseAbandonmentReference(reference([{ ...session, flights }])),
    ).toThrow(/one sample per time/u);
  });

  it("should refuse a void session that still carries counts", () => {
    // Arrange
    const session = { ...voidSession(), hits: hits() };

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

/** A copy of `record` without `key`. */
function without(record: object, key: string): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(record).filter(([name]) => name !== key),
  );
}

function fits() {
  return {
    "cobra3-trader": { fitted: 5, ships: 5 },
    "cobra3-pirate": { fitted: 4, ships: 5 },
    python: { fitted: 4, ships: 5 },
    ferdelance: { fitted: 1, ships: 5 },
    viper: { fitted: 5, ships: 5 },
    adder: { fitted: 0, ships: 5 },
  };
}

function hits() {
  return {
    c1a: { launches: 10, rolls: 40 },
    c1b: { launches: 9, rolls: 40 },
    "c1c-eighth": { launches: 0, rolls: 40 },
    "c1c-sixty-four": { launches: 0, rolls: 40 },
    "c1c-no-pod": { launches: 0, rolls: 40 },
  };
}

function launches() {
  const hull = {
    launches: 5,
    violations: 0,
    worstCapsule: 0.9,
    worstRecoil: 0.01,
  };
  return { viper: hull, "cobra3-trader": hull, python: hull };
}

function flights() {
  const hull = {
    firstChoice: { capsules: 5, meanSeconds: 0.7 },
    samples: FLIGHT_SAMPLE_SECONDS.map((seconds) => ({
      seconds,
      capsules: 5,
      meanDistance: 60 * seconds,
      meanSpeed: 50,
    })),
  };
  return { viper: hull, "cobra3-trader": hull, python: hull };
}

function hulks() {
  return {
    viper: { ships: 2, stateMismatches: 0, explosions: [10.1, 10.1] },
    "cobra3-trader": { ships: 2, stateMismatches: 0, explosions: [] },
  };
}

function stagedSession() {
  const steps = { frames: 20, seconds: 4, largest: 0.25 };
  const chosen = { station: 2, planet: 3, none: 0 };
  return {
    id: "smoke-1",
    type: "A",
    status: "valid",
    lengthSeconds: 265,
    frames: {
      c0: steps,
      c1a: steps,
      c1b: steps,
      "c1c-eighth": steps,
      "c1c-sixty-four": steps,
      "c1c-no-pod": steps,
      c2: steps,
      c3: steps,
      c4: steps,
      c6: steps,
    },
    fits: fits(),
    hits: hits(),
    launches: launches(),
    flights: flights(),
    choices: { N: chosen, W0: chosen, P: chosen },
    hulks: hulks(),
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

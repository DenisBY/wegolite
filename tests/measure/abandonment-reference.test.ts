// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  journeySessions,
  parseAbandonmentReference,
  readAbandonmentReference,
  REFERENCE_VARIABLE,
  stagedSessions,
} from "./abandonment-reference.js";
import {
  CHOICES_PER_POINT,
  CHOICES_STATION_ONLY,
  FLIGHT_SAMPLE_SECONDS,
  HIT_CASES,
  HULK_PER_KIND,
  JOURNEY_PLANET_CAPSULES,
  JOURNEY_STATION_CAPSULES,
  LAUNCHES_PER_HULL,
  POD_FIT_PER_HULL,
  TYPE_A_SESSIONS,
  TYPE_B_SESSIONS,
} from "./abandonment-thresholds.js";

/** The Oolite numbers that the judged run reads; pinned by the frozen-harness guard. */
const FIXTURE = "tests/fixtures/oolite-reference/abandonment.json";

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

  it("should leave out the journeys", () => {
    // Arrange
    const parsed = parseAbandonmentReference(
      reference([journeySession("smoke-3"), stagedSession()]),
    );

    // Act and assert
    expect(stagedSessions(parsed).map(({ id }) => id)).toEqual(["smoke-1"]);
  });
});

describe("the committed fixture", () => {
  it("should hold the judged sessions, and no other kind", () => {
    // Act
    const fixture = readAbandonmentReference(FIXTURE);
    const journeys = journeySessions(fixture);

    // Assert
    expect(fixture.kind).toBe("judged");
    expect(stagedSessions(fixture)).toHaveLength(TYPE_A_SESSIONS);
    // Fewer journeys only when the allowance for lost capsules was used up.
    if (journeys !== "not measured") {
      expect(journeys).toHaveLength(TYPE_B_SESSIONS);
    }
  });

  it("should hold the judged number of trials in every case of type A", () => {
    // Act
    const sessions = stagedSessions(readAbandonmentReference(FIXTURE));

    // Assert
    for (const {
      id,
      fits,
      hits,
      launches,
      flights,
      choices,
      hulks,
    } of sessions) {
      const trials = {
        fits: Object.values(fits).map(({ ships }) => ships),
        hits: HIT_CASES.map((hitCase) => hits[hitCase.id].rolls),
        launches: Object.values(launches).map((hull) => hull.launches),
        flights: Object.values(flights).flatMap(({ firstChoice, samples }) => [
          firstChoice.capsules,
          ...samples.map(({ capsules }) => capsules),
        ]),
        choices: [choices.N, choices.W0, choices.P].map(
          ({ station, planet, none }) => station + planet + none,
        ),
        hulks: Object.values(hulks).map(({ ships }) => ships),
      };
      expect(trials, id).toEqual({
        fits: Array(6).fill(POD_FIT_PER_HULL),
        hits: HIT_CASES.map(({ rollsPerSession }) => rollsPerSession),
        launches: Array(3).fill(LAUNCHES_PER_HULL),
        flights: Array(3 * (1 + FLIGHT_SAMPLE_SECONDS.length)).fill(
          LAUNCHES_PER_HULL,
        ),
        choices: [CHOICES_PER_POINT, CHOICES_PER_POINT, CHOICES_STATION_ONLY],
        hulks: Array(2).fill(HULK_PER_KIND),
      });
    }
  });

  it("should hold the capsules of every journey session", () => {
    // Act
    const journeys = journeySessions(readAbandonmentReference(FIXTURE));

    // Assert
    const sessions = journeys === "not measured" ? [] : journeys;
    for (const session of sessions) {
      const bound = (body: string): number =>
        session.journeys.filter((journey) => journey.body === body).length;
      expect(bound("station"), session.id).toBe(JOURNEY_STATION_CAPSULES);
      expect(bound("planet"), session.id).toBe(JOURNEY_PLANET_CAPSULES);
    }
  });
});

describe("journeySessions", () => {
  it("should return the ten valid sessions of a judged file", () => {
    // Arrange
    const parsed = parseAbandonmentReference(judged(10, 2));

    // Act
    const sessions = journeySessions(parsed);

    // Assert
    expect(sessions).toHaveLength(10);
  });

  it("should call a judged file not measured when three sessions are gone", () => {
    // Arrange
    const parsed = parseAbandonmentReference(judged(9, 3));

    // Act and assert
    expect(journeySessions(parsed)).toBe("not measured");
  });

  it.each([
    ["nine valid sessions with two gone", 9, 2],
    ["ten valid sessions with three gone", 10, 3],
    ["eleven valid sessions", 11, 0],
  ])("should refuse a judged file of %s", (_what, valid, gone) => {
    // Act and assert
    expect(() => parseAbandonmentReference(judged(valid, gone))).toThrow(
      /type B session/u,
    );
  });

  it("should refuse a session without its four capsules", () => {
    // Arrange
    const session = journeySession("smoke-3");
    const journeys = session.journeys.slice(1);

    // Act and assert
    expect(() =>
      parseAbandonmentReference(reference([{ ...session, journeys }])),
    ).toThrow(/four capsules/u);
  });

  it("should refuse a capsule that is gone in a valid session", () => {
    // Arrange
    const session = journeySession("smoke-3");
    const journeys = session.journeys.map((journey) => ({
      ...journey,
      outcome: "gone",
    }));

    // Act and assert
    expect(() =>
      parseAbandonmentReference(reference([{ ...session, journeys }])),
    ).toThrow(/outcome/u);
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
      probeSha256: { A: HASH, B: HASH },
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

// Every number below is invented; none comes from a session.

function fits() {
  const hull = { fitted: 1, ships: 2 };
  return {
    "cobra3-trader": hull,
    "cobra3-pirate": hull,
    python: hull,
    ferdelance: hull,
    viper: hull,
    adder: hull,
  };
}

function hits() {
  const hit = { launches: 1, rolls: 3 };
  return {
    c1a: hit,
    c1b: hit,
    "c1c-eighth": hit,
    "c1c-sixty-four": hit,
    "c1c-no-pod": hit,
  };
}

function launches() {
  const hull = {
    launches: 2,
    violations: 0,
    worstCapsule: 0.5,
    worstRecoil: 0.25,
  };
  return { viper: hull, "cobra3-trader": hull, python: hull };
}

function flights() {
  const hull = {
    firstChoice: { capsules: 2, meanSeconds: 0.5 },
    samples: FLIGHT_SAMPLE_SECONDS.map((seconds) => ({
      seconds,
      capsules: 2,
      meanDistance: 100 * seconds,
      meanSpeed: 50,
    })),
  };
  return { viper: hull, "cobra3-trader": hull, python: hull };
}

function hulks() {
  return {
    viper: { ships: 2, stateMismatches: 0, explosions: [11, 12] },
    "cobra3-trader": { ships: 2, stateMismatches: 0, explosions: [] },
  };
}

function stagedSession() {
  const steps = { frames: 20, seconds: 4, largest: 0.25 };
  const chosen = { station: 1, planet: 1, none: 1 };
  return {
    id: "smoke-1",
    type: "A",
    status: "valid",
    lengthSeconds: 100,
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

/** A judged file with so many valid type B sessions and so many lost ones. */
function judged(valid: number, gone: number) {
  const ids = Array.from(
    { length: valid + gone },
    (_, index) => `b${String(index + 1).padStart(2, "0")}`,
  );
  const sessions = ids.map((id, index) =>
    index < valid
      ? journeySession(id)
      : { ...voidSession(), id, type: "B", reason: "gone" },
  );
  return { ...reference(sessions), kind: "judged" };
}

function journeySession(id: string) {
  const start = { distance: 44_160, speed: 50, drift: 0 };
  const landed = { body: "planet", start, outcome: "landed", seconds: 200 };
  const docked = {
    body: "station",
    start: { ...start, distance: 3_000 },
    outcome: "docked",
    seconds: 340,
  };
  return {
    id,
    type: "B",
    status: "valid",
    lengthSeconds: 500,
    frames: { c5: { frames: 2_000, seconds: 380, largest: 0.25 } },
    journeys: [docked, landed, landed, landed],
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

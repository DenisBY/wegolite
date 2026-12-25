// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Who may ask for a missile launch, and that the browser tests' launch folds
 * out of the shipped bundle (Phase 35, plan 35-08, D-10, T-35-23), with the
 * staged bursts and the counts beside it (plan 35-22, T-35-61).
 *
 * Only tests launch a missile in Phase 35. The seam
 * (`src/app/session/missile-launch-seam.ts`) is behind the build-time define
 * `__WEGOLITE_MISSILE_LAUNCH__`, false in production. Five rules over `src/**`:
 *
 * - Importers: the seam only by `probe-publisher.ts`, and
 *   `src/sim/world/missile-launch-ordinal.ts`, its simulation side, only by the
 *   seam.
 * - Callers: `requestMissileLaunch` is named only by its defining module and by
 *   `missile-launch-ordinal.ts`. Phase 36 (the player's trigger) and Phase 38
 *   (the NPCs' launches) add their callers to `REQUEST_CALLERS` by name.
 * - The queue: `World.missileLaunches` may be touched only as `QUEUE_USES`
 *   says, by file, function and operation, because a direct write asks for a
 *   launch as well as the request function does. Reading the property as a
 *   value (an alias, an argument, a destructuring) is a violation in itself, so
 *   the rule needs no data flow.
 * - The seam's functions: each of `SEAM_MEMBERS` is named only by the seam and
 *   by `probe-publisher.ts`, which calls it once, for its hook member.
 * - The define: every use of a function and of a hook member of `SEAM_MEMBERS`
 *   sits where the define is known to be true: in the then-branch of an `if`,
 *   in the first branch of a conditional expression or to the right of an
 *   `&&`, whose condition is the define or an `&&` chain with the define as a
 *   conjunct. Type declarations do not count: they are
 *   not in any bundle.
 *
 * The rules are pure functions over (path, source) pairs, driven over the tree
 * and over synthetic files. It is a tripwire, not a proof: it cannot see a name
 * that is put together at run time. What the shipped files hold is checked on
 * the built bundle (`tests/e2e-prod/production-smoke.spec.ts`).
 */

import { readFileSync } from "node:fs";
import { join, posix } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

import { listSrcFiles, withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

const SEAM = "src/app/session/missile-launch-seam.ts";
const SEAM_IMPORTER = "src/app/session/probe-publisher.ts";
const ORDINALS = "src/sim/world/missile-launch-ordinal.ts";
const LAUNCH_HOME = "src/sim/world/missile-launch.ts";
const HOOK = "src/app/probe.ts";

/** The files that may name `requestMissileLaunch`, its own module excepted. */
const REQUEST_CALLERS: readonly string[] = [ORDINALS];

const DEFINE = "__WEGOLITE_MISSILE_LAUNCH__";
/** Each function of the seam with the hook member it answers. */
const SEAM_MEMBERS = [
  { fn: "launchMissileForTest", member: "launchTestMissile" },
  { fn: "stageBurstsForTest", member: "stageTestBursts" },
  { fn: "countMissilesForTest", member: "missileCounts" },
] as const;
const GATED_NAMES = SEAM_MEMBERS.flatMap(({ fn, member }) => [member, fn]);
const QUEUE = "missileLaunches";

const OWNERS =
  "only tests launch a missile in Phase 35 (D-10); Phase 36 adds the player's launch and Phase 38 the NPCs', and each widens the list of producers in tests/guards/missile-launch-seam.test.ts by name";

const SEAM_IMPORT_RULE = `imports the missile launch seam, which only ${SEAM_IMPORTER} may; ${OWNERS}`;
const ORDINAL_IMPORT_RULE = `imports the launch by ordinals, which only ${SEAM} may; ${OWNERS}`;
const REQUEST_RULE = `names requestMissileLaunch outside ${REQUEST_CALLERS.join(", ")}; ${OWNERS}`;
const SEAM_CALL_RULE = `names a function of the missile launch seam, which only ${SEAM_IMPORTER} may`;
const QUEUE_RULE = `touches World.${QUEUE} in a way QUEUE_USES does not allow; ${OWNERS}`;
const DEFINE_RULE = `is not in a branch that needs ${DEFINE}, so it would ship in the production bundle (T-35-23, T-35-61)`;

/**
 * What one access does with the queue: read its length or a copy, add an
 * entry, cut it back, start it empty, or anything else (an alias above all).
 */
type QueueOperation = "read" | "add" | "shorten" | "startEmpty" | "other";

interface QueueUse {
  readonly path: string;
  readonly fn: string;
  readonly operations: readonly QueueOperation[];
}

/** Every allowed access to the queue. Only the first row may add an entry. */
const QUEUE_USES: readonly QueueUse[] = [
  {
    path: LAUNCH_HOME,
    fn: "requestMissileLaunch",
    operations: ["read", "add"],
  },
  { path: LAUNCH_HOME, fn: "releaseMissiles", operations: ["read", "shorten"] },
  // Whether its request was queued, for the boolean of the hook.
  { path: ORDINALS, fn: "requestLaunchByOrdinal", operations: ["read"] },
  {
    path: "src/sim/world/world.ts",
    fn: "createWorld",
    operations: ["startEmpty"],
  },
  {
    path: "src/sim/world/snapshot.ts",
    fn: "restoreWorld",
    operations: ["startEmpty"],
  },
  {
    path: "src/sim/world/snapshot.ts",
    fn: "snapshotWorld",
    operations: ["read"],
  },
  { path: "src/sim/world/step.ts", fn: "stepWorld", operations: ["shorten"] },
  {
    path: "src/sim/world/step.ts",
    fn: "drainAiEventsNow",
    operations: ["read", "shorten"],
  },
  {
    path: "src/sim/world/step.ts",
    fn: "deliverAiEventNow",
    operations: ["read", "shorten"],
  },
  // Plan 35-07 empties the queue on the early return for a dead player.
  {
    path: "src/sim/combat/step.ts",
    fn: "resolveShots",
    operations: ["shorten"],
  },
];

interface SourceFile {
  readonly path: string;
  readonly source: string;
}

const parse = ({ path, source }: SourceFile): ts.SourceFile =>
  ts.createSourceFile(
    path,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );

/** Every node of `root`, `root` included, in source order. */
function nodesOf(root: ts.Node): ts.Node[] {
  const found: ts.Node[] = [];
  const visit = (node: ts.Node): void => {
    found.push(node);
    ts.forEachChild(node, visit);
  };
  visit(root);
  return found;
}

const lineAt = (node: ts.Node, sf: ts.SourceFile): number =>
  sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;

// ---------------------------------------------------------------------------
// Importers and callers
// ---------------------------------------------------------------------------

/** `import ... from "x"`, `export ... from "x"`, `import "x"`, `import("x")`. */
const SPECIFIER =
  /\bfrom\s*["']([^"']+)["']|\bimport\s*["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;

/** Whether the file imports or re-exports `target`, both repository-relative. */
function imports({ path, source }: SourceFile, target: string): boolean {
  return [...withoutComments(source).matchAll(SPECIFIER)].some((match) => {
    const specifier = match[1] ?? match[2] ?? match[3];
    if (specifier?.startsWith(".") !== true) return false;
    const resolved = posix.normalize(
      posix.join(posix.dirname(path), specifier),
    );
    return `${resolved.replace(/\.(js|ts)$/, "")}.ts` === target;
  });
}

/** The lines of a file that name the identifier `name`, comments excluded. */
function linesNaming(file: SourceFile, name: string): number[] {
  if (!file.source.includes(name)) return [];
  const sf = parse(file);
  return nodesOf(sf)
    .filter((node) => ts.isIdentifier(node) && node.text === name)
    .map((node) => lineAt(node, sf));
}

function producerViolations(file: SourceFile): string[] {
  const { path } = file;
  const found: string[] = [];
  if (path !== SEAM_IMPORTER && imports(file, SEAM)) {
    found.push(`${path}: ${SEAM_IMPORT_RULE}`);
  }
  if (path !== SEAM && imports(file, ORDINALS)) {
    found.push(`${path}: ${ORDINAL_IMPORT_RULE}`);
  }
  if (path !== LAUNCH_HOME && !REQUEST_CALLERS.includes(path)) {
    for (const line of linesNaming(file, "requestMissileLaunch")) {
      found.push(`${path}:${String(line)}: ${REQUEST_RULE}`);
    }
  }
  if (path !== SEAM && path !== SEAM_IMPORTER) {
    for (const { fn } of SEAM_MEMBERS) {
      for (const line of linesNaming(file, fn)) {
        found.push(`${path}:${String(line)}: ${fn} ${SEAM_CALL_RULE}`);
      }
    }
  }
  return found;
}

// ---------------------------------------------------------------------------
// The queue
// ---------------------------------------------------------------------------

const isNamed = (node: ts.Node | undefined, name: string): boolean =>
  node !== undefined &&
  (ts.isIdentifier(node) || ts.isStringLiteralLike(node)) &&
  node.text === name;

/** Whether `node` is `x.missileLaunches` or `x["missileLaunches"]`. */
const isQueueAccess = (node: ts.Node): node is ts.Expression =>
  (ts.isPropertyAccessExpression(node) && isNamed(node.name, QUEUE)) ||
  (ts.isElementAccessExpression(node) &&
    isNamed(node.argumentExpression, QUEUE));

/** Whether `node` is `x.missileLaunches.length`. */
const isQueueLength = (node: ts.Node): boolean =>
  ts.isPropertyAccessExpression(node) &&
  node.name.text === "length" &&
  isQueueAccess(node.expression);

const isEmptyArray = (node: ts.Expression): boolean =>
  ts.isArrayLiteralExpression(node) && node.elements.length === 0;

/** Whether `node` can only be the queue's length or less: 0, or `Math.min` with that length. */
function isShorterLength(node: ts.Expression): boolean {
  if (ts.isNumericLiteral(node)) return node.text === "0";
  return (
    ts.isCallExpression(node) &&
    node.expression.getText() === "Math.min" &&
    node.arguments.some(isQueueLength)
  );
}

const isAssignment = (node: ts.Node): node is ts.BinaryExpression =>
  ts.isBinaryExpression(node) &&
  node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
  node.operatorToken.kind <= ts.SyntaxKind.LastAssignment;

/** Whether `target` is written: assigned, counted up or down, or deleted. */
function isWritten(target: ts.Node): boolean {
  const { parent } = target;
  return (
    (isAssignment(parent) && parent.left === target) ||
    ((ts.isPrefixUnaryExpression(parent) ||
      ts.isPostfixUnaryExpression(parent)) &&
      (parent.operator === ts.SyntaxKind.PlusPlusToken ||
        parent.operator === ts.SyntaxKind.MinusMinusToken)) ||
    ts.isDeleteExpression(parent)
  );
}

/** What the queue access `queue` does. */
function accessOperation(queue: ts.Expression): QueueOperation {
  const { parent } = queue;
  if (isAssignment(parent) && parent.left === queue) {
    return parent.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      isEmptyArray(parent.right)
      ? "startEmpty"
      : "add";
  }
  if (ts.isElementAccessExpression(parent) && parent.expression === queue) {
    return isWritten(parent) ? "add" : "read";
  }
  if (!ts.isPropertyAccessExpression(parent)) return "other";
  if (parent.name.text === "length") {
    if (!isWritten(parent)) return "read";
    const write = parent.parent;
    return ts.isBinaryExpression(write) &&
      write.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      isShorterLength(write.right)
      ? "shorten"
      : "other";
  }
  const call = parent.parent;
  if (!ts.isCallExpression(call) || call.expression !== parent) return "other";
  switch (parent.name.text) {
    case "slice":
      return "read";
    case "push":
      // One request at a time, and no list of them.
      return call.arguments.length === 1 &&
        call.arguments.every((argument) => !ts.isSpreadElement(argument))
        ? "add"
        : "other";
    case "unshift":
      return "add";
    case "splice":
      return call.arguments.length > 2 ? "add" : "other";
    default:
      return "other";
  }
}

/** What `node` does with the queue; undefined for a node that is no access. */
function queueOperation(node: ts.Node): QueueOperation | undefined {
  if (isQueueAccess(node)) return accessOperation(node);
  if (ts.isPropertyAssignment(node) && isNamed(node.name, QUEUE)) {
    return isEmptyArray(node.initializer) ? "startEmpty" : "add";
  }
  if (ts.isShorthandPropertyAssignment(node) && isNamed(node.name, QUEUE)) {
    return "add";
  }
  // `const { missileLaunches: queue } = world`, also as a parameter.
  if (
    ts.isBindingElement(node) &&
    isNamed(node.propertyName ?? node.name, QUEUE)
  ) {
    return "other";
  }
  return undefined;
}

/** The name of the function declaration around `node`, or "". */
function functionAround(node: ts.Node): string {
  for (let at: ts.Node | undefined = node; at !== undefined; at = at.parent) {
    if (ts.isFunctionDeclaration(at)) return at.name?.text ?? "";
  }
  return "";
}

interface QueueAccess {
  readonly path: string;
  readonly fn: string;
  readonly line: number;
  readonly operation: QueueOperation;
}

function queueAccesses(file: SourceFile): QueueAccess[] {
  if (!file.source.includes(QUEUE)) return [];
  const sf = parse(file);
  return nodesOf(sf).flatMap((node) => {
    const operation = queueOperation(node);
    return operation === undefined
      ? []
      : [
          {
            path: file.path,
            fn: functionAround(node),
            line: lineAt(node, sf),
            operation,
          },
        ];
  });
}

const allows = (use: QueueUse, access: QueueAccess): boolean =>
  use.path === access.path &&
  use.fn === access.fn &&
  use.operations.includes(access.operation);

function queueViolations(file: SourceFile): string[] {
  return queueAccesses(file)
    .filter((access) => !QUEUE_USES.some((use) => allows(use, access)))
    .map(
      ({ path, fn, line, operation }) =>
        `${path}:${String(line)}: ${fn === "" ? "the module" : fn} (${operation}) ${QUEUE_RULE}`,
    );
}

// ---------------------------------------------------------------------------
// The define
// ---------------------------------------------------------------------------

/**
 * Whether `expr` is false whenever the define is: the define itself, or an
 * `&&` chain with the define as one of its conjuncts. A negation, a
 * disjunction or a call that merely mentions the define is not.
 */
function needsDefine(expr: ts.Expression): boolean {
  if (ts.isParenthesizedExpression(expr)) return needsDefine(expr.expression);
  if (ts.isIdentifier(expr)) return expr.text === DEFINE;
  return (
    ts.isBinaryExpression(expr) &&
    expr.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken &&
    (needsDefine(expr.left) || needsDefine(expr.right))
  );
}

/** Whether `child` of `parent` is reached only when the define is true. */
function isDefineBranch(parent: ts.Node, child: ts.Node): boolean {
  if (ts.isIfStatement(parent)) {
    return parent.thenStatement === child && needsDefine(parent.expression);
  }
  if (ts.isConditionalExpression(parent)) {
    return parent.whenTrue === child && needsDefine(parent.condition);
  }
  return (
    ts.isBinaryExpression(parent) &&
    parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken &&
    parent.right === child &&
    needsDefine(parent.left)
  );
}

function isGated(node: ts.Node): boolean {
  for (let child = node; !ts.isSourceFile(child); child = child.parent) {
    if (isDefineBranch(child.parent, child)) return true;
  }
  return false;
}

/** Whether `node` is a name in an import or a type member: no code of a bundle. */
const isDeclarationOnly = ({ parent }: ts.Node): boolean =>
  (ts.isImportSpecifier(parent) && parent.propertyName === undefined) ||
  ts.isMethodSignature(parent) ||
  ts.isPropertySignature(parent);

interface GateSite {
  readonly name: string;
  readonly line: number;
  readonly gated: boolean;
}

/** Each use of a function of the seam and of a hook member in `file`. */
function gateSites(file: SourceFile): GateSite[] {
  if (!GATED_NAMES.some((name) => file.source.includes(name))) return [];
  const sf = parse(file);
  return nodesOf(sf).flatMap((node) => {
    const name = GATED_NAMES.find((each) => isNamed(node, each));
    return name === undefined || isDeclarationOnly(node)
      ? []
      : [{ name, line: lineAt(node, sf), gated: isGated(node) }];
  });
}

function defineViolations(file: SourceFile): string[] {
  if (file.path === SEAM) return [];
  return gateSites(file)
    .filter(({ gated }) => !gated)
    .map(
      ({ name, line }) =>
        `${file.path}:${String(line)}: ${name} ${DEFINE_RULE}`,
    );
}

const violations = (files: readonly SourceFile[]): string[] =>
  files.flatMap((file) => [
    ...producerViolations(file),
    ...queueViolations(file),
    ...defineViolations(file),
  ]);

// ---------------------------------------------------------------------------

const TREE: readonly SourceFile[] = listSrcFiles().map((path) => ({
  path,
  source: readFileSync(join(REPO_ROOT, path), "utf8"),
}));

const treeFile = (path: string): SourceFile => {
  const file = TREE.find((each) => each.path === path);
  if (file === undefined) throw new Error(`${path} is not in the tree`);
  return file;
};

describe("the missile test launch in the tree (plan 35-08)", () => {
  it("should find no second producer and no use outside the define", () => {
    const found = violations(TREE);

    // A broken walk must fail rather than pass on an empty list.
    expect(TREE.length).toBeGreaterThan(100);
    expect(found, found.join("\n")).toEqual([]);
  });

  it("should see the chain from the hook to the request", () => {
    const importersOf = (target: string) =>
      TREE.filter((file) => imports(file, target)).map(({ path }) => path);

    expect(importersOf(SEAM)).toEqual([SEAM_IMPORTER]);
    expect(importersOf(ORDINALS)).toEqual([SEAM]);
    expect(
      TREE.filter(
        (file) =>
          file.path !== LAUNCH_HOME &&
          linesNaming(file, "requestMissileLaunch").length > 0,
      ).map(({ path }) => path),
    ).toEqual(REQUEST_CALLERS);
  });

  it("should see one call of each function of the seam and both registrations of its member", () => {
    const names = (path: string) =>
      gateSites(treeFile(path)).map(({ name }) => name);

    expect(names(SEAM_IMPORTER)).toEqual(GATED_NAMES);
    for (const { member } of SEAM_MEMBERS) {
      expect(names(HOOK)).toContain(member);
    }
  });

  it.each(
    QUEUE_USES.flatMap((use) =>
      use.operations.map((operation) => ({ ...use, operation })),
    ),
  )(
    "should find $fn ($operation) of $path, so no rule is empty",
    ({ path, fn, operation }) => {
      const found = queueAccesses(treeFile(path)).filter(
        (access) => access.fn === fn && access.operation === operation,
      );

      expect(found.length).toBeGreaterThan(0);
    },
  );

  it("should find one place that adds a request", () => {
    const adds = TREE.flatMap(queueAccesses).filter(
      ({ operation }) => operation === "add",
    );

    expect(adds.map(({ path, fn }) => [path, fn])).toEqual([
      [LAUNCH_HOME, "requestMissileLaunch"],
    ]);
  });
});

const OTHER = "src/sim/npc/other.ts";

/** One statement inside a function of a file that may not touch the queue. */
const inFunction = (statement: string): string =>
  `export function other(world: World): void {\n  ${statement}\n}\n`;

describe("a second producer of a launch request", () => {
  it.each<[string, SourceFile, string]>([
    [
      "a second importer of the seam",
      {
        path: "src/app/session/sim-driver.ts",
        source:
          'import { MISSILE_LAUNCH_SEAM_INVALID } from "./missile-launch-seam.js";\n',
      },
      SEAM_IMPORT_RULE,
    ],
    [
      "a dynamic import of the seam",
      {
        path: "src/main.ts",
        source:
          'const seam = await import("./app/session/missile-launch-seam.js");\n',
      },
      SEAM_IMPORT_RULE,
    ],
    [
      "a second importer of the launch by ordinals",
      {
        path: "src/app/session/probe-publisher.ts",
        source:
          'export { requestLaunchByOrdinal } from "../../sim/world/missile-launch-ordinal.js";\n',
      },
      ORDINAL_IMPORT_RULE,
    ],
    [
      "a second caller of the request function",
      {
        path: OTHER,
        source: inFunction("requestMissileLaunch(world, request);"),
      },
      REQUEST_RULE,
    ],
    [
      "a request function under another name",
      {
        path: OTHER,
        source:
          'import { requestMissileLaunch as ask } from "../world/missile-launch.js";\n',
      },
      REQUEST_RULE,
    ],
  ])("should flag %s", (_name, file, rule) => {
    const found = violations([file]);

    expect(found).toHaveLength(1);
    expect(found[0]).toContain(rule);
    expect(found[0]).toMatch(/Phase 36 .*Phase 38/);
  });

  it.each([
    ["a push", "world.missileLaunches.push(request);"],
    ["an unshift", "world.missileLaunches.unshift(request);"],
    ["a splice with an item", "world.missileLaunches.splice(0, 0, request);"],
    ["a write to an index", "world.missileLaunches[0] = request;"],
    ["an assigned list", "world.missileLaunches = [request];"],
    ["an assigned variable", "world.missileLaunches = requests;"],
    ["a quoted name", 'world["missileLaunches"].push(request);'],
    ["a renamed queue", "const queue = world.missileLaunches;"],
    ["a destructured queue", "const { missileLaunches } = world;"],
    [
      "a destructured and renamed queue",
      "const { missileLaunches: queue } = world;",
    ],
    ["a queue passed on", "enqueue(world.missileLaunches, request);"],
    ["a list in a new object", "use({ ...world, missileLaunches: requests });"],
  ])("should flag %s outside the queue's homes", (_name, statement) => {
    const found = violations([{ path: OTHER, source: inFunction(statement) }]);

    expect(found).toHaveLength(1);
    expect(found[0]).toContain(`${OTHER}:2: other (`);
    expect(found[0]).toContain(QUEUE_RULE);
  });

  it("should flag a list of requests in the function that may add one", () => {
    const source =
      "export function requestMissileLaunch(world: World): void {\n" +
      "  world.missileLaunches.push(...requests);\n" +
      "}\n";

    expect(violations([{ path: LAUNCH_HOME, source }])).toHaveLength(1);
  });

  it("should flag an operation that a home of the queue is not allowed", () => {
    const step = "src/sim/world/step.ts";
    const at = (statement: string): number =>
      violations([
        {
          path: step,
          source: `export function stepWorld(world: World): void {\n  ${statement}\n}\n`,
        },
      ]).length;

    expect(at("world.missileLaunches.length = 0;")).toBe(0);
    expect(at("world.missileLaunches.length = 3;")).toBe(1);
    expect(at("world.missileLaunches.length += 1;")).toBe(1);
    expect(at("world.missileLaunches.push(request);")).toBe(1);
  });

  it("should ignore a comment, and a type that has the queue", () => {
    const source =
      "// requestMissileLaunch(world, r); world.missileLaunches.push(r);\n" +
      "export interface W { missileLaunches: R[]; launchTestMissile?(r: R): boolean }\n";

    expect(violations([{ path: OTHER, source }])).toEqual([]);
  });
});

describe("a second caller of a function of the seam", () => {
  it.each(SEAM_MEMBERS)("should flag $fn, even behind the define", ({ fn }) => {
    const found = violations([
      {
        path: "src/app/session/render-driver.ts",
        source: `if (${DEFINE}) { seam.${fn}(world, scene); }\n`,
      },
    ]);

    expect(found).toEqual([
      `src/app/session/render-driver.ts:1: ${fn} ${SEAM_CALL_RULE}`,
    ]);
  });
});

describe.each(SEAM_MEMBERS)("the define around $member", ({ fn, member }) => {
  /** The publisher with `body` where it registers the member. */
  const publisher = (body: string): SourceFile => ({
    path: SEAM_IMPORTER,
    source: [
      `import { ${fn} } from "./missile-launch-seam.js";`,
      `declare const ${DEFINE}: boolean;`,
      "export function bind(hook: Hook, on: boolean): void {",
      `  ${body}`,
      "}",
    ].join("\n"),
  });
  const REGISTER = `hook.${member} = (r) => ${fn}(world, player, r);`;

  it.each([
    ["the define's if", `if (${DEFINE}) { ${REGISTER} }`],
    ["the define as a conjunct", `if (on && (${DEFINE})) { ${REGISTER} }`],
    [
      "the define's conditional expression",
      `use(${DEFINE} ? { ${member}: ${fn} } : {});`,
    ],
    [
      "the right side of an && with the define",
      `use(${DEFINE} && { ${member}: ${fn} });`,
    ],
  ])("should accept a registration in %s", (_name, body) => {
    expect(violations([publisher(body)])).toEqual([]);
  });

  it.each([
    ["without the define", `if (on) { ${REGISTER} }`],
    ["behind its negation", `if (!${DEFINE}) { ${REGISTER} }`],
    ["behind an || with it", `if (${DEFINE} || on) { ${REGISTER} }`],
    [
      "behind a conjunct that is an ||",
      `if (on && (${DEFINE} || on)) { ${REGISTER} }`,
    ],
    ["behind a call that takes it", `if (other(${DEFINE})) { ${REGISTER} }`],
    ["in the else branch", `if (${DEFINE}) { on; } else { ${REGISTER} }`],
    ["after the define's if", `if (${DEFINE}) { on; } ${REGISTER}`],
    [
      "in the second branch of a conditional expression",
      `use(${DEFINE} ? {} : { ${member}: ${fn} });`,
    ],
    [
      "in a conditional expression behind its negation",
      `use(!${DEFINE} ? { ${member}: ${fn} } : {});`,
    ],
  ])("should flag a registration %s", (_name, body) => {
    const found = violations([publisher(body)]);

    // The member and the seam's function, each at the registration.
    expect(found).toHaveLength(2);
    for (const message of found) {
      expect(message).toContain(`${SEAM_IMPORTER}:4: `);
      expect(message).toContain(DEFINE_RULE);
    }
  });

  it("should flag a member whose function has nothing to do with the seam", () => {
    const found = violations([
      { path: HOOK, source: `hook.${member} = () => true;\n` },
    ]);

    expect(found).toEqual([`${HOOK}:1: ${member} ${DEFINE_RULE}`]);
  });
});

// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Guard: no material in `src/` bypasses the tone-map function (Phase 22.3 plan
 * 09, WORLD-22; ROADMAP Planning constraint "one frame never mixes two
 * contracts").
 *
 * Oolite draws every layer into one HDR frame and tone-maps it once
 * (`oolite-final.fragment:756-848`). Plans 22.3-06 to 22.3-09 put every
 * Wegolite material on that contract (`src/render/exposure.ts`, rule P). This
 * guard keeps them there. It fails, by file and line, on
 *
 * - a `toneMapped` setting other than the literal `true` (`toneMapped: false`,
 *   `material.toneMapped = false`, `toneMapped: flag`). The pattern is
 *   `TONE_MAPPED_SETTING` below; a comparison (`=== true`) and a type position
 *   (`toneMapped: boolean`, `toneMapped?: boolean`) do not match;
 * - a `ShaderMaterial` or `RawShaderMaterial` whose fragment shader lacks
 *   `#include <tonemapping_fragment>` followed later by
 *   `#include <colorspace_fragment>` (both chunks, in that order: the first
 *   alone leaves tone-mapped linear values unencoded on the canvas);
 * - a `ShaderMaterial` whose fragment text it cannot resolve. It resolves an
 *   inline template or string literal, a `const` bound to one in the same
 *   file, an exported constant followed through its import to the module under
 *   `src/render` that declares it, each branch of a conditional on its own, and
 *   a call to a pure builder on `ALLOWED_BUILDERS`, which the test imports and
 *   evaluates at its documented arguments. Anything else (a concatenation, an
 *   interpolated template, a builder not on the list) fails by name, so a new
 *   shader cannot escape; adding a builder to the list is a reviewed edit of
 *   this guard;
 * - an `onBeforeCompile` anywhere under `src/` not on
 *   `ALLOWED_ON_BEFORE_COMPILE`: a patched program is invisible to a text
 *   scan, so each allow-listed hook names its reason and is evaluated here on
 *   Three's own physical fragment text, which must keep both chunks in order
 *   after the patch.
 *
 * What a green guard means, per output route (`OUTPUT_ARCHITECTURE`,
 * `src/render/oolite-output.ts`). On the `"hdr-buffer"` route Three's output
 * pass tone-maps every material whatever its flag; the guard keeps every
 * material valid for the `"per-material"` route as well, the route a change of
 * `OUTPUT_ARCHITECTURE` would select. That route is not a runtime fallback:
 * boot refuses a context that cannot render the half-float buffer
 * (`HDR_BUFFER_REASON`, `src/app/boot.ts`) instead of switching to it (code
 * review IN-09). A green guard is a claim about the tone-map function, not
 * about matching Oolite's frame pass everywhere: on the per-material route
 * the alpha-order exceptions stay
 * recorded divergences, overlapping layers (E-229, E-231, E-232), the
 * atmosphere over the planet (plan 22.3-11) and the dust over a lit surface
 * (plan 22.3-12). Nor does it see colour values: default tone-mapped
 * materials whose colours were tuned for the old output (the starfield,
 * E-242) pass it.
 *
 * Textual limits, by name. Known false positives: a ternary that reads the
 * flag (`c ? m.toneMapped : other`, the colon after the name), and string or
 * template literals, which `withoutComments` keeps (`tests/guards/source-scan.ts`),
 * so an error message quoting a `false` setting fails the guard. Known escapes:
 * a compound assignment (`??=`, `||=`, `&&=`), a bracket write
 * (`m["toneMapped"] = false`), a shorthand property (`{ toneMapped }`), a
 * spread, a typed variable with a false initialiser
 * (`const toneMapped: boolean = false`, exempted by the type alternative), and
 * a right-hand side that starts with `true` but is not the literal
 * (`true ? false : true`, `true && flag`). None exists in `src/` or is planned;
 * a material set through one of them is the reviewer's to catch.
 */

import { readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { describe, expect, it } from "vitest";

import * as THREE from "three";

import { highPlanetFragmentShader } from "../../src/render/shaders/planet.glsl.js";
import { specularTintOnBeforeCompile } from "../../src/render/specular-tint.js";
import { lineOf, listSrcFiles, withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

/**
 * A `toneMapped` setting other than the literal `true`. The whitespace before
 * the value sits inside the negative lookahead, so it cannot backtrack to zero
 * and let `toneMapped: true` match; `boolean` is the type-position alternative.
 */
const TONE_MAPPED_SETTING =
  /toneMapped\s*(?::|=(?!=))(?!\s*(?:true|boolean)\b)/;

const SHADER_MATERIAL = /new\s+(?:THREE\.)?(?:Raw)?ShaderMaterial\s*\(/g;

const BOTH_CHUNKS =
  /#include\s*<tonemapping_fragment>[\s\S]*#include\s*<colorspace_fragment>/;

/**
 * The pure builders a fragment may call, each evaluated here at its documented
 * arguments. `highPlanetFragmentShader` takes one `{ relief, cloud }` object
 * (`src/render/bodies/planet.ts`), each count an integer from 1 to 6.
 */
const ALLOWED_BUILDERS: ReadonlyMap<
  string,
  { readonly module: string; readonly evaluate: () => readonly string[] }
> = new Map([
  [
    "highPlanetFragmentShader",
    {
      module: "src/render/shaders/planet.glsl.ts",
      evaluate: (): readonly string[] => [
        highPlanetFragmentShader({ relief: 1, cloud: 1 }),
        highPlanetFragmentShader({ relief: 6, cloud: 6 }),
      ],
    },
  ],
]);

/**
 * Files allowed to set `onBeforeCompile`, each with its reason and an
 * evaluation of its hook on the program texts it patches.
 */
const ALLOWED_ON_BEFORE_COMPILE: ReadonlyMap<
  string,
  { readonly reason: string; readonly evaluate: () => readonly string[] }
> = new Map([
  [
    "src/render/specular-tint.ts",
    {
      // Phase 22.3 plan 10 (S2, FIDELITY E-234), a reviewed edit of this
      // guard: the hook rewrites only the direct-specular line of the physical
      // lights chunk, never the tone-map or colour-space chunks.
      reason:
        "the specular tint hook multiplies Three's direct specular by Oolite's sun specular / diffuse ratio",
      evaluate: (): readonly string[] => {
        const shader = {
          fragmentShader: THREE.ShaderLib.physical.fragmentShader,
          vertexShader: THREE.ShaderLib.physical.vertexShader,
          uniforms: {},
        };
        specularTintOnBeforeCompile(shader);
        return [shader.fragmentShader];
      },
    },
  ],
]);

/** The renderer's `ShaderMaterial`s at plan time, the positive control. */
const KNOWN_SHADER_MATERIALS = [
  "src/render/bodies/planet.ts",
  "src/render/bodies/atmosphere.ts",
  "src/render/bodies/nebulae.ts",
  "src/render/bodies/laser-shots.ts",
  "src/render/bodies/flashers.ts",
  "src/render/bodies/sun.ts",
  "src/render/bodies/sun-glare.ts",
] as const;

interface SourceFile {
  readonly path: string;
  readonly source: string;
}

interface ResolvedMaterial {
  readonly at: string;
  readonly texts: readonly string[];
}

interface Coverage {
  readonly violations: readonly string[];
  readonly resolved: readonly ResolvedMaterial[];
}

type Resolution =
  | { readonly kind: "texts"; readonly texts: readonly string[] }
  | { readonly kind: "unresolved"; readonly reason: string };

/** The index just past the literal opening at `start`, or -1 if none. */
function literalEnd(text: string, start: number): number {
  const quote = text[start];
  if (quote !== "`" && quote !== '"' && quote !== "'") return -1;
  let index = start + 1;
  while (index < text.length && text[index] !== quote) {
    if (text[index] === "\\") index += 1;
    index += 1;
  }
  return index < text.length ? index + 1 : -1;
}

/** The index of the bracket closing the one at `open`, skipping literals. */
function closingBracket(text: string, open: number): number {
  let depth = 0;
  let index = open;
  while (index < text.length) {
    const char = text[index] as string;
    if (char === "`" || char === '"' || char === "'") {
      const end = literalEnd(text, index);
      if (end < 0) return -1;
      index = end;
      continue;
    }
    if (char === "(" || char === "{" || char === "[") depth += 1;
    if (char === ")" || char === "}" || char === "]") {
      depth -= 1;
      if (depth === 0) return index;
    }
    index += 1;
  }
  return -1;
}

/** Split `text` at top-level occurrences of `separator` (outside brackets and literals). */
function topLevelIndex(text: string, separators: string, from = 0): number {
  let depth = 0;
  let index = from;
  while (index < text.length) {
    const char = text[index] as string;
    if (char === "`" || char === '"' || char === "'") {
      const end = literalEnd(text, index);
      if (end < 0) return -1;
      index = end;
      continue;
    }
    if (char === "(" || char === "{" || char === "[") depth += 1;
    else if (char === ")" || char === "}" || char === "]") depth -= 1;
    else if (depth === 0 && separators.includes(char)) return index;
    index += 1;
  }
  return -1;
}

/** The value of a whole-expression literal, or undefined. */
function literalValue(expression: string): string | undefined {
  const trimmed = expression.trim();
  const end = literalEnd(trimmed, 0);
  if (end !== trimmed.length) return undefined;
  const body = trimmed.slice(1, -1);
  if (trimmed.startsWith("`") && body.includes("${")) return undefined;
  return body;
}

/** The text of the `fragmentShader` option inside a constructor's arguments. */
function fragmentExpression(args: string): string | undefined {
  const match = /(?:^|[{,\s])fragmentShader\s*([:,}])/.exec(args);
  if (match === null) return undefined;
  if (match[1] !== ":") return "fragmentShader";
  const start = match.index + match[0].length;
  const end = topLevelIndex(args, ",}", start);
  return args.slice(start, end < 0 ? undefined : end).trim();
}

/** The module path a relative import specifier of `from` names. */
function importTarget(from: string, specifier: string): string {
  return posix.join(posix.dirname(from), specifier).replace(/\.js$/, ".ts");
}

/** The `const NAME = <literal>` value declared in `source`, or undefined. */
function constLiteral(
  source: string,
  name: string,
  exported: boolean,
): string | undefined {
  const escaped = name.replace(/\$/g, "\\$");
  const declaration = new RegExp(
    `${exported ? "export\\s+" : "(?:export\\s+)?"}const\\s+${escaped}\\s*(?::\\s*string\\s*)?=\\s*`,
  ).exec(source);
  if (declaration === null) return undefined;
  const start = declaration.index + declaration[0].length;
  const end = literalEnd(source, start);
  if (end < 0) return undefined;
  return literalValue(source.slice(start, end));
}

/** The module and imported name behind the local `name` of `source`, if imported. */
function importOf(
  source: string,
  name: string,
): { readonly specifier: string; readonly imported: string } | undefined {
  for (const match of source.matchAll(
    /import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g,
  )) {
    for (const part of (match[1] ?? "").split(",")) {
      const [imported, local] = part
        .trim()
        .replace(/^type\s+/, "")
        .split(/\s+as\s+/);
      if ((local ?? imported) === name && imported !== undefined) {
        return { specifier: match[2] ?? "", imported };
      }
    }
  }
  return undefined;
}

function resolveExpression(
  expression: string,
  file: string,
  sources: ReadonlyMap<string, string>,
): Resolution {
  const trimmed = expression.trim();
  const text =
    trimmed.startsWith("(") && closingBracket(trimmed, 0) === trimmed.length - 1
      ? trimmed.slice(1, -1).trim()
      : trimmed;
  const question = topLevelIndex(text, "?");
  if (question >= 0) {
    const colon = topLevelIndex(text, ":", question + 1);
    if (colon < 0) {
      return { kind: "unresolved", reason: `a conditional it cannot split` };
    }
    const branches = [text.slice(question + 1, colon), text.slice(colon + 1)];
    const texts: string[] = [];
    for (const branch of branches) {
      const resolved = resolveExpression(branch, file, sources);
      if (resolved.kind === "unresolved") return resolved;
      texts.push(...resolved.texts);
    }
    return { kind: "texts", texts };
  }

  const literal = literalValue(text);
  if (literal !== undefined) return { kind: "texts", texts: [literal] };

  const source = sources.get(file) ?? "";
  const call = /^([A-Za-z_$][\w$]*)\s*\(/.exec(text);
  if (call !== null) {
    const name = call[1] ?? "";
    const close = closingBracket(text, call[0].length - 1);
    const builder = ALLOWED_BUILDERS.get(name);
    const origin = importOf(source, name);
    if (
      close === text.length - 1 &&
      builder !== undefined &&
      origin !== undefined &&
      origin.imported === name &&
      importTarget(file, origin.specifier) === builder.module
    ) {
      return { kind: "texts", texts: builder.evaluate() };
    }
    return {
      kind: "unresolved",
      reason: `a call to \`${name}\`, which is not on the guard's builder allow-list`,
    };
  }

  if (/^[A-Za-z_$][\w$]*$/.test(text)) {
    const local = constLiteral(source, text, false);
    if (local !== undefined) return { kind: "texts", texts: [local] };
    const origin = importOf(source, text);
    if (origin !== undefined && origin.specifier.startsWith(".")) {
      const module = importTarget(file, origin.specifier);
      const declared = module.startsWith("src/render/")
        ? constLiteral(sources.get(module) ?? "", origin.imported, true)
        : undefined;
      if (declared !== undefined) return { kind: "texts", texts: [declared] };
    }
    return {
      kind: "unresolved",
      reason: `\`${text}\`, which is not a string constant in the file or an exported one under src/render`,
    };
  }

  return {
    kind: "unresolved",
    reason: `\`${text.replace(/\s+/g, " ").slice(0, 60)}\`, an expression it cannot resolve`,
  };
}

/** The coverage of `files`: the violations and the resolved shader materials. */
function toneMapCoverage(files: readonly SourceFile[]): Coverage {
  const sources = new Map(
    files.map((file) => [file.path, withoutComments(file.source)]),
  );
  const violations: string[] = [];
  const resolved: ResolvedMaterial[] = [];

  for (const [path, source] of sources) {
    const lines = source.split("\n");
    lines.forEach((line, index) => {
      const at = `${path}:${String(index + 1)}`;
      if (TONE_MAPPED_SETTING.test(line)) {
        violations.push(
          `${at}: toneMapped is set to something other than the literal true; every material stays on the tone map (ROADMAP Planning constraint)`,
        );
      }
      if (
        /\bonBeforeCompile\b/.test(line) &&
        !ALLOWED_ON_BEFORE_COMPILE.has(path)
      ) {
        violations.push(
          `${at}: onBeforeCompile patches a program this guard cannot read; add the file to ALLOWED_ON_BEFORE_COMPILE only after review`,
        );
      }
    });

    for (const match of source.matchAll(SHADER_MATERIAL)) {
      const at = `${path}:${String(lineOf(source, match.index))}`;
      const open = match.index + match[0].length - 1;
      const close = closingBracket(source, open);
      const expression =
        close < 0
          ? undefined
          : fragmentExpression(source.slice(open + 1, close));
      if (expression === undefined) {
        violations.push(
          `${at}: a shader material whose fragmentShader option the guard cannot find`,
        );
        continue;
      }
      const resolution = resolveExpression(expression, path, sources);
      if (resolution.kind === "unresolved") {
        violations.push(
          `${at}: the fragment shader is ${resolution.reason}; the guard cannot check its tone map`,
        );
        continue;
      }
      resolved.push({ at, texts: resolution.texts });
      for (const text of resolution.texts) {
        if (!BOTH_CHUNKS.test(withoutComments(text))) {
          violations.push(
            `${at}: the fragment shader lacks #include <tonemapping_fragment> followed by #include <colorspace_fragment>`,
          );
        }
      }
    }
  }
  return { violations, resolved };
}

/** Every `.ts` file under `src`, read from the working tree. */
function srcTree(): SourceFile[] {
  return listSrcFiles().map((path) => ({
    path,
    source: readFileSync(join(REPO_ROOT, path), "utf8"),
  }));
}

/** The tree with `path` replaced by (or extended with) `source`. */
function withFile(
  tree: readonly SourceFile[],
  path: string,
  source: string,
): SourceFile[] {
  return [...tree.filter((file) => file.path !== path), { path, source }];
}

const PROBE = "src/render/bodies/probe-material.ts";

/**
 * A probe module building one shader material with `fragment`; the
 * constructor call is always on line 3, and `extraImport` joins line 1.
 */
function shaderProbe(
  fragment: string,
  options: {
    readonly materialClass?: string;
    readonly extraImport?: string;
  } = {},
): string {
  return [
    `import * as THREE from "three";${options.extraImport ?? ""}`,
    "export function probe(): unknown {",
    `  return new ${options.materialClass ?? "THREE.ShaderMaterial"}({`,
    '    vertexShader: "void main() {}",',
    `    fragmentShader: ${fragment},`,
    "  });",
    "}",
    "",
  ].join("\n");
}

/** A fragment template with `lines` as its body. */
function fragmentOf(...lines: string[]): string {
  return ["`void main() {", ...lines, "}`"].join("\n");
}

const WITH_BOTH = fragmentOf(
  "  #include <tonemapping_fragment>",
  "  #include <colorspace_fragment>",
);

const MISSING_CHUNKS = `${PROBE}:3: the fragment shader lacks #include <tonemapping_fragment> followed by #include <colorspace_fragment>`;

describe("the toneMapped pattern (asserted before the tree scan)", () => {
  it.each([
    "toneMapped: true,",
    "material.toneMapped = true;",
    "toneMapped:true",
    "interface Opts { toneMapped: boolean }",
    "toneMapped?: boolean",
    "function f(toneMapped: boolean)",
    "if (material.toneMapped === true)",
  ])("does not match %s", (text) => {
    expect(TONE_MAPPED_SETTING.test(text)).toBe(false);
  });

  it.each([
    "toneMapped: false",
    "toneMapped:false",
    "material.toneMapped = false",
    "toneMapped: flag",
  ])("matches %s", (text) => {
    expect(TONE_MAPPED_SETTING.test(text)).toBe(true);
  });
});

describe("no material bypasses the tone-map function (guard)", () => {
  const tree = srcTree();

  it("passes on the current tree, and resolves every known shader material", () => {
    // Vacuity floor: a broken walk must fail rather than pass on an empty list.
    expect(tree.length).toBeGreaterThanOrEqual(100);
    const { violations, resolved } = toneMapCoverage(tree);
    expect(violations, violations.join("\n")).toEqual([]);
    expect(resolved.length).toBeGreaterThanOrEqual(
      KNOWN_SHADER_MATERIALS.length,
    );
    const files = resolved.map((material) => material.at.replace(/:\d+$/, ""));
    for (const known of KNOWN_SHADER_MATERIALS) expect(files).toContain(known);
    // The planet's conditional resolves both branches: Standard and the two
    // High builds.
    const planet = resolved.find((material) =>
      material.at.startsWith("src/render/bodies/planet.ts:"),
    );
    expect(planet?.texts).toHaveLength(3);
  });

  it.each([
    ["toneMapped: false", "export const m = { toneMapped: false };\n"],
    [
      "material.toneMapped = false",
      "export function f(material: { toneMapped: boolean }): void {\n  material.toneMapped = false;\n}\n",
    ],
    [
      "toneMapped: flag",
      "export const make = (flag: boolean): object => ({ toneMapped: flag });\n",
    ],
  ])("fails on %s", (_label, source) => {
    const { violations } = toneMapCoverage(withFile(tree, PROBE, source));
    expect(violations).toHaveLength(1);
    expect(violations[0]).toMatch(
      /^src\/render\/bodies\/probe-material\.ts:\d+: toneMapped/,
    );
  });

  it("passes a comparison with the literal true", () => {
    const { violations } = toneMapCoverage(
      withFile(
        tree,
        PROBE,
        "export function f(material: { toneMapped: boolean }): boolean {\n  if (material.toneMapped === true) return true;\n  return false;\n}\n",
      ),
    );
    expect(violations).toEqual([]);
  });

  it("fails on an onBeforeCompile that is not allow-listed", () => {
    const { violations } = toneMapCoverage(
      withFile(
        tree,
        "src/app/patched.ts",
        'import * as THREE from "three";\nconst m = new THREE.MeshBasicMaterial();\nm.onBeforeCompile = (shader): void => { void shader; };\n',
      ),
    );
    expect(violations).toEqual([
      "src/app/patched.ts:3: onBeforeCompile patches a program this guard cannot read; add the file to ALLOWED_ON_BEFORE_COMPILE only after review",
    ]);
  });

  it("passes a probe shader with both chunks in order (the probe itself is valid)", () => {
    const { violations, resolved } = toneMapCoverage(
      withFile(tree, PROBE, shaderProbe(WITH_BOTH)),
    );
    expect(violations).toEqual([]);
    expect(resolved.map((material) => material.at)).toContain(`${PROBE}:3`);
  });

  it.each([
    ["no tone-map chunk", fragmentOf("  #include <colorspace_fragment>")],
    [
      "the tone-map chunk but no colour-space chunk",
      fragmentOf("  #include <tonemapping_fragment>"),
    ],
    [
      "the two chunks in the wrong order",
      fragmentOf(
        "  #include <colorspace_fragment>",
        "  #include <tonemapping_fragment>",
      ),
    ],
    [
      "the tone-map chunk only inside a GLSL comment",
      fragmentOf(
        "  // #include <tonemapping_fragment>",
        "  #include <colorspace_fragment>",
      ),
    ],
  ])("fails on a fragment with %s", (_label, fragment) => {
    const { violations } = toneMapCoverage(
      withFile(tree, PROBE, shaderProbe(fragment)),
    );
    expect(violations).toEqual([MISSING_CHUNKS]);
  });

  it.each([
    ["a named-import ShaderMaterial", "ShaderMaterial"],
    ["a RawShaderMaterial", "THREE.RawShaderMaterial"],
  ])("sees %s without the chunks", (_label, materialClass) => {
    const { violations } = toneMapCoverage(
      withFile(tree, PROBE, shaderProbe(fragmentOf(), { materialClass })),
    );
    expect(violations).toEqual([MISSING_CHUNKS]);
  });

  it.each([
    ["a concatenation", `HEAD + ${WITH_BOTH}`],
    [
      "an interpolated template",
      "`${HEAD}\n#include <tonemapping_fragment>\n#include <colorspace_fragment>`",
    ],
    ["a builder not on the allow-list", "buildFragment({ quality: 1 })"],
    ["an identifier it cannot find", "SOMEWHERE_ELSE"],
  ])("fails by name on a fragment that is %s", (_label, fragment) => {
    const { violations } = toneMapCoverage(
      withFile(tree, PROBE, shaderProbe(fragment)),
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]).toMatch(
      /^src\/render\/bodies\/probe-material\.ts:3: the fragment shader is .*; the guard cannot check its tone map$/,
    );
  });

  it("resolves an imported constant and checks it", () => {
    const withShaders = withFile(
      tree,
      "src/render/shaders/probe.glsl.ts",
      `export const PROBE_FRAGMENT = /* glsl */ ${fragmentOf()};\n`,
    );
    const { violations } = toneMapCoverage(
      withFile(
        withShaders,
        PROBE,
        shaderProbe("PROBE_FRAGMENT", {
          extraImport:
            ' import { PROBE_FRAGMENT } from "../shaders/probe.glsl.js";',
        }),
      ),
    );
    expect(violations).toEqual([MISSING_CHUNKS]);
  });

  it("resolves a same-file constant and checks it", () => {
    const passing = toneMapCoverage(
      withFile(
        tree,
        PROBE,
        `${shaderProbe("LOCAL_FRAGMENT")}const LOCAL_FRAGMENT = ${WITH_BOTH};\n`,
      ),
    );
    expect(passing.violations).toEqual([]);
    expect(passing.resolved.map((material) => material.at)).toContain(
      `${PROBE}:3`,
    );
    const failing = toneMapCoverage(
      withFile(
        tree,
        PROBE,
        `${shaderProbe("LOCAL_FRAGMENT")}const LOCAL_FRAGMENT = ${fragmentOf()};\n`,
      ),
    );
    expect(failing.violations).toEqual([MISSING_CHUNKS]);
  });
});

describe("the allow-listed onBeforeCompile hooks", () => {
  it("each names a file that sets it and keeps both chunks in order on the text it patches", () => {
    for (const [path, hook] of ALLOWED_ON_BEFORE_COMPILE) {
      expect(hook.reason.length, path).toBeGreaterThan(0);
      expect(
        withoutComments(readFileSync(join(REPO_ROOT, path), "utf8")),
        path,
      ).toMatch(/\bonBeforeCompile\b/);
      for (const text of hook.evaluate()) {
        expect(BOTH_CHUNKS.test(withoutComments(text)), path).toBe(true);
      }
    }
  });
});

describe("the allow-listed builders", () => {
  it("each names a module that declares it and evaluates to fragments with both chunks", () => {
    for (const [name, builder] of ALLOWED_BUILDERS) {
      expect(
        readFileSync(join(REPO_ROOT, builder.module), "utf8"),
        name,
      ).toContain(`export function ${name}`);
      for (const text of builder.evaluate()) {
        expect(BOTH_CHUNKS.test(withoutComments(text)), name).toBe(true);
      }
    }
  });
});

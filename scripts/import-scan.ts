// Import-boundary scanner. Keeps the reducer (core/) and the independent oracle (sim/, tests/oracle*)
// from sharing logic: both may read the contract's types, neither may load the other's code.
//
// Rules:
//   R1  sim/** and tests/oracle* never import core/ (any form, type-only included).
//   R2  core/**, sim/** and tests/oracle* import contract/ with `import type` / `export type` only.
//       Under verbatimModuleSyntax `import { type A }` still loads the module, so it counts as a value import.
//   R3  contract/** never imports core/, sim/ or tests/.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

export type ImportRef = { readonly specifier: string; readonly typeOnly: boolean };
export type BoundaryViolation = { readonly file: string; readonly specifier: string; readonly rule: "R1" | "R2" | "R3" };

const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

export function scanImports(src: string): ImportRef[] {
  const code = stripComments(src);
  const out: ImportRef[] = [];
  for (const m of code.matchAll(/\b(import|export)\s+(type\s+)?([^;"'`]*?)\s*from\s*["']([^"']+)["']/g)) {
    out.push({ specifier: m[4]!, typeOnly: m[2] !== undefined });
  }
  for (const m of code.matchAll(/\bimport\s*["']([^"']+)["']/g)) out.push({ specifier: m[1]!, typeOnly: false });
  for (const m of code.matchAll(/\b(?:import|require)\s*\(\s*["']([^"']+)["']\s*\)/g)) out.push({ specifier: m[1]!, typeOnly: false });
  return out;
}

type Area = "core" | "contract" | "oracle" | "tests" | "other";

export function areaOf(root: string, file: string): Area {
  const rel = relative(root, file).split(sep);
  if (rel[0] === "core") return "core";
  if (rel[0] === "contract") return "contract";
  if (rel[0] === "sim") return "oracle";
  if (rel[0] === "tests" && rel[1]?.startsWith("oracle")) return "oracle";
  if (rel[0] === "tests") return "tests";
  return "other";
}

export function checkFile(root: string, file: string, src: string): BoundaryViolation[] {
  const from = areaOf(root, file);
  const out: BoundaryViolation[] = [];
  for (const imp of scanImports(src)) {
    if (!imp.specifier.startsWith(".")) continue;
    const to = areaOf(root, resolve(dirname(file), imp.specifier));
    const v = (rule: BoundaryViolation["rule"]): void => { out.push({ file: relative(root, file), specifier: imp.specifier, rule }); };
    if (from === "oracle" && to === "core") v("R1");
    if ((from === "core" || from === "oracle") && to === "contract" && !imp.typeOnly) v("R2");
    if (from === "contract" && (to === "core" || to === "oracle" || to === "tests")) v("R3");
  }
  return out;
}

const walk = (dir: string): string[] => {
  let names: string[];
  try { names = readdirSync(dir); } catch { return []; }
  return names.flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === "node_modules" ? [] : walk(p);
    return /\.(ts|mts|cts|js|mjs)$/.test(n) ? [p] : [];
  });
};

export function checkRepo(root: string): { files: number; violations: BoundaryViolation[] } {
  const files = ["contract", "core", "sim", "tests"].flatMap((d) => walk(join(root, d)));
  return { files: files.length, violations: files.flatMap((f) => checkFile(root, f, readFileSync(f, "utf8"))) };
}

import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const FORBIDDEN: [string, RegExp][] = [
  ["node: import", /\bfrom\s+["']node:|\bimport\s*\(\s*["']node:|\brequire\s*\(/],
  ["process.", /\bprocess\./],
  ["Buffer", /\bBuffer\b/],
  ["fs", /\bfs\b|["'](?:node:)?fs(?:\/promises)?["']/],
  ["path/os/crypto/child_process", /["'](?:node:)?(?:path|os|crypto|child_process|url|worker_threads)["']/],
  ["Date.now / new Date", /\bDate\.now\b|\bnew Date\b/],
  ["Math.random", /\bMath\.random\b/],
  ["performance.now", /\bperformance\.now\b/],
  ["window/document/localStorage", /\bwindow\.|\bdocument\.|\blocalStorage\b/],
];
const strip = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).replace(/(^|[^:])\/\/.*$/gm, (_m, p: string) => p);

function listTs(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listTs(join(dir, e.name)) : e.name.endsWith(".ts") ? [join(dir, e.name)] : []));
}
/** Value-import closure of a file (relative imports only; `import type` is erased and ignored). */
function closure(entry: string, seen = new Set<string>()): Set<string> {
  if (seen.has(entry) || !existsSync(entry)) return seen;
  seen.add(entry);
  const src = strip(readFileSync(entry, "utf8"));
  for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s+(?!type\b)[^;]*?from\s+["'](\.[^"']+)["']/g)) {
    const target = resolve(dirname(entry), m[1]!.replace(/\.js$/, ".ts"));
    closure(target, seen);
  }
  return seen;
}

const files = new Set<string>([...listTs(join(root, "core")), ...closure(join(root, "export", "run.ts"))]);

describe("the core and runReplay are pure (they bundle for the browser and run on the server unchanged)", () => {
  it("scans a meaningful set of files", () => {
    const names = [...files].map((f) => f.slice(root.length + 1));
    expect(names).toContain("core/kernel.ts");
    expect(names).toContain("core/guards.ts");
    expect(names).toContain("export/run.ts");
    expect(names.some((n) => n.startsWith("export/") && n !== "export/run.ts")).toBe(true); // changes.ts, schema.ts
  });
  it("export/run.ts does not reach the file-writing scripts (replay.ts, fixture.ts)", () => {
    const names = [...closure(join(root, "export", "run.ts"))].map((f) => f.slice(root.length + 1));
    expect(names).not.toContain("export/replay.ts");
    expect(names).not.toContain("export/fixture.ts");
  });
  for (const f of files) {
    it(`${f.slice(root.length + 1)} has no Node or browser API`, () => {
      const lines = strip(readFileSync(f, "utf8")).split("\n");
      const hits: string[] = [];
      lines.forEach((line, i) => { for (const [name, re] of FORBIDDEN) if (re.test(line)) hits.push(`${f.slice(root.length + 1)}:${i + 1} uses ${name}: ${line.trim()}`); });
      expect(hits).toEqual([]);
    });
  }
  it("the scanner catches a planted violation (negative control)", () => {
    const planted = ['import { readFileSync } from "node:fs";', "const t = Date.now();", "const b = Buffer.from('x');", "const v = process.env.X;", "Math.random();"];
    for (const line of planted) expect(FORBIDDEN.some(([, re]) => re.test(line)), line).toBe(true);
  });
});

// The core has no effectful dependencies and no branch that reads free text.

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Event } from "../contract/index.js";
import { stateHash, fold } from "../core/step.js";
import { scanImports } from "../scripts/import-scan.js";
import { s01Witness } from "./fixtures/s01-witness.js";

const dir = new URL("../core/", import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith(".ts")).map((f) => [f, readFileSync(new URL(f, dir), "utf8")] as const);

describe("core imports", () => {
  it("imports only core modules and `import type` from contract/, never contract/invariants.ts, never a node builtin", () => {
    expect(files.length).toBeGreaterThan(8);
    for (const [f, text] of files) {
      for (const imp of scanImports(text)) {
        if (imp.specifier.startsWith("./")) continue;
        expect(imp.specifier.startsWith("../contract/"), `${f}: ${imp.specifier}`).toBe(true);
        expect(imp.typeOnly, `${f}: ${imp.specifier} must be import type`).toBe(true);
        expect(imp.specifier, f).not.toMatch(/invariants/);
      }
    }
  });
  it("uses no clock, randomness, I/O or process state", () => {
    const banned = /\b(Date|Math\.random|performance|process|console|fetch|setTimeout|setInterval|require|crypto|fs|XMLHttpRequest|localStorage|globalThis|Intl)\b/;
    for (const [f, text] of files) {
      const code = text.split("\n").filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*") && !l.trim().startsWith("/*")).join("\n").replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/`(?:[^`\\]|\\.)*`/g, "``");
      expect(code, f).not.toMatch(banned);
    }
  });
});

/** Renames every ContentToken `tok:x` to a different token, deterministically. */
const renameTokens = <T>(x: T): T => JSON.parse(JSON.stringify(x).replace(/"tok:([^"]*)"/g, (_m, t: string) => `"tok:zz-${t.split("").reverse().join("")}"`));

describe("no decision reads a ContentToken's text", () => {
  it("renaming every token in the S01 witness gives the same state up to the same renaming", () => {
    const a = fold(s01Witness);
    const b = fold(renameTokens(s01Witness) as readonly Event[]);
    expect(stateHash(b)).toBe(stateHash(renameTokens(a)));
    expect(a.halt).toBe(b.halt);
    expect(a.log.map((e) => e.disposition.kind)).toEqual(b.log.map((e) => e.disposition.kind));
  });
});

// FV01: the import boundary between core/ and the independent oracle is machine-checked.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkFile, checkRepo, scanImports } from "../scripts/import-scan.js";
import { REASON_CLASS } from "../contract/rejection.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const at = (rel: string): string => `${root}${rel}`;

describe("import scanner", () => {
  it("classifies import forms", () => {
    expect(scanImports(`import type { State } from "../contract/state.js";`)).toEqual([{ specifier: "../contract/state.js", typeOnly: true }]);
    expect(scanImports(`import { type A, b } from "../core/step.js";`)).toEqual([{ specifier: "../core/step.js", typeOnly: false }]);
    expect(scanImports(`import {\n  type A,\n} from "../contract/x.js";`)).toEqual([{ specifier: "../contract/x.js", typeOnly: false }]);
    expect(scanImports(`export type * from "./ids.js";`)).toEqual([{ specifier: "./ids.js", typeOnly: true }]);
    expect(scanImports(`export { step } from "../core/step.js";`)).toEqual([{ specifier: "../core/step.js", typeOnly: false }]);
    expect(scanImports(`const m = await import("../core/step.js");`)).toEqual([{ specifier: "../core/step.js", typeOnly: false }]);
    expect(scanImports(`import "../core/step.js";`)).toEqual([{ specifier: "../core/step.js", typeOnly: false }]);
    expect(scanImports(`// import { step } from "../core/step.js";`)).toEqual([]);
  });

  it("R1: the oracle may not import core, even for types", () => {
    expect(checkFile(root, at("sim/driver.ts"), `import type { Step } from "../core/step.js";`).map((v) => v.rule)).toEqual(["R1"]);
    expect(checkFile(root, at("tests/oracle/model.ts"), `import { step } from "../../core/step.js";`).map((v) => v.rule)).toEqual(["R1"]);
    expect(checkFile(root, at("tests/oracle-model.ts"), `const s = await import("../core/step.js");`).map((v) => v.rule)).toEqual(["R1"]);
  });

  it("R2: core and oracle read the contract with import type only", () => {
    expect(checkFile(root, at("core/step.ts"), `import { invariantViolations } from "../contract/invariants.js";`).map((v) => v.rule)).toEqual(["R2"]);
    expect(checkFile(root, at("sim/x.ts"), `import { type State } from "../contract/index.js";`).map((v) => v.rule)).toEqual(["R2"]);
    expect(checkFile(root, at("core/step.ts"), `import type { State } from "../contract/index.js";`)).toEqual([]);
    expect(checkFile(root, at("tests/fv99.test.ts"), `import { invariantViolations } from "../contract/invariants.js";`)).toEqual([]);
  });

  it("R3: the contract depends on nothing else in the repo", () => {
    expect(checkFile(root, at("contract/x.ts"), `import type { Step } from "../core/step.js";`).map((v) => v.rule)).toEqual(["R3"]);
  });
});

describe("repository import boundaries", () => {
  it("no file under contract/, core/, sim/ or tests/ crosses a boundary", () => {
    const { files, violations } = checkRepo(root);
    expect(files).toBeGreaterThan(5);
    expect(violations).toEqual([]);
  });
});

describe("rejection reasons are produced by written preconditions (D021)", () => {
  // The FV03 oracle compares exact reasons, so a reason no precondition produces, or a precondition
  // with no reason, is a guaranteed FV02/FV03 disagreement. §7 and §8 are the precondition sections.
  const doc = readFileSync(at("docs/contract-v3.md"), "utf8");
  const preconditions = doc.slice(doc.indexOf("## 7. "), doc.indexOf("## 9. "));
  it("every reason in REASON_CLASS is named in contract v3 §7–§8", () => {
    expect(preconditions.length).toBeGreaterThan(1000);
    for (const reason of Object.keys(REASON_CLASS)) expect(preconditions, reason).toContain(`\`${reason}\``);
  });
  it("every reason named after an arrow in a §8.2 Preconditions cell is a known reason", () => {
    // Event-table rows are "| kind | By | Payload | Preconditions → rejection | On acceptance |".
    const cells = preconditions.split("\n").filter((l) => /^\| `[a-zA-Z]+`/.test(l)).map((l) => l.split(" | ")[3] ?? "");
    const named = cells.flatMap((c) => [...c.matchAll(/→ `([a-z_]+)`/g)].map((m) => m[1]!));
    expect(named.length).toBeGreaterThan(50);
    for (const r of named) expect(Object.keys(REASON_CLASS), r).toContain(r);
  });
  it("every ;-separated check in a §8.2 Preconditions cell names its reason (an arrow) or a common precondition", () => {
    const table = doc.slice(doc.indexOf("### 8.2 "), doc.indexOf("### 8.3 "));
    const rows = table.split("\n").filter((l) => /^\| `[a-zA-Z]+` \| [a-z]/.test(l) && (l.split(" | ")[3] ?? "").length > 0);
    const bare = rows.flatMap((l) => {
      const cell = (l.split(" | ")[3] ?? "").replace(/\([^()]*\)/g, (m) => (m.includes("common") ? " common " : m));
      return cell.split("; ").filter((c) => !c.includes("→") && !c.includes("common") && !c.startsWith("See the note")).map((c) => `${l.split(" | ")[0]}: ${c}`);
    });
    expect(bare).toEqual([]);
  });
});

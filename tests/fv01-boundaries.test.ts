// FV01: the import boundary between core/ and the independent oracle is machine-checked.

import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkFile, checkRepo, scanImports } from "../scripts/import-scan.js";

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

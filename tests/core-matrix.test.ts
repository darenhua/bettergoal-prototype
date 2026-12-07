// The coverage matrix generator is a lever, so it gets controls: seeded known-bad inputs must each be reported,
// and missing input must never read as a match. (`npm run core:matrix` writes evidence/FV02/transition-coverage.md.)

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ADAPTER_COMMANDS } from "../contract/events.js";
import { REASON_CLASS } from "../contract/rejection.js";
import { FIELD_MAP, STATE_FIELDS, buildReport, caseIds, parseAdapterCommands, parseParentRows, type CaseResult } from "../scripts/core-matrix.js";
import { ALL_CASES } from "./core-cases-all.js";
import { initialState } from "../core/step.js";

const spec = readFileSync(new URL("../docs/parent-spec-v0.2.md", import.meta.url), "utf8");
const ids = caseIds(ALL_CASES);
const passing: CaseResult[] = ALL_CASES.map((c, i) => ({ c, id: ids[i]!, status: "passed", writes: [] }));
const input = (over: Partial<Parameters<typeof buildReport>[0]> = {}) => ({ spec, results: passing, stateFieldsSeen: STATE_FIELDS, adapterContract: ADAPTER_COMMANDS, generated: "test", ...over });

describe("the parent rows are parsed from the spec, not typed", () => {
  it("finds nine §7.1 rows, ten §7.2 rows and the six §5.1 commands", () => {
    const rows = parseParentRows(spec);
    expect(rows.filter((r) => r.section === "7.1")).toHaveLength(9);
    expect(rows.filter((r) => r.section === "7.2")).toHaveLength(10);
    expect(rows[0]!.title).toBe("Criteria established by applicable evidence and trust");
    expect(parseAdapterCommands(spec).sort()).toEqual([...ADAPTER_COMMANDS].sort());
  });
});

describe("buildReport", () => {
  it("reports every parent row, adapter command and State field covered on the real case table", () => {
    const r = buildReport(input());
    expect(r.problems).toEqual([]);
    expect(r.ok).toBe(true);
    expect([r.coveredRows, r.parentRows, r.adapterCovered, r.adapter]).toEqual([19, 19, 6, 6]);
  });
  it("control: a parent row whose only cases are dropped is reported uncovered", () => {
    const results: CaseResult[] = passing.map((r) => ({ ...r, c: { ...r.c, rows: (r.c.rows ?? []).filter((x) => x !== "7.1#3") } }));
    const r = buildReport(input({ results }));
    expect(r.ok).toBe(false);
    expect(r.problems.join("\n")).toMatch(/parent row 7\.1#3 .* has no passing unit test/);
  });
  it("control: a failing unit test is reported, and its rows lose coverage", () => {
    const results = passing.map((r) => (r.c.rows?.includes("7.2#8") ? { ...r, status: "failed" as const } : r));
    const r = buildReport(input({ results }));
    expect(r.ok).toBe(false);
    expect(r.problems.join("\n")).toMatch(/7\.2#8 .* has no passing unit test/);
  });
  it("control: a test that never ran (missing) is not a pass", () => {
    const results = passing.map((r, i) => (i === 0 ? { ...r, status: "missing" as const } : r));
    expect(buildReport(input({ results })).ok).toBe(false);
  });
  it("control: a State field with no classification is reported as unmapped", () => {
    const r = buildReport(input({ stateFieldsSeen: [...STATE_FIELDS, "hiddenSideChannel"] }));
    expect(r.ok).toBe(false);
    expect(r.problems.join("\n")).toMatch(/State field hiddenSideChannel has no classification/);
  });
  it("control: an adapter command that is not in the contract, and a spec with no tables, are inconclusive, never a match", () => {
    expect(buildReport(input({ adapterContract: ADAPTER_COMMANDS.slice(1) })).ok).toBe(false);
    const empty = buildReport(input({ spec: "no tables here" }));
    expect(empty.ok).toBe(false);
    expect(empty.problems.join("\n")).toMatch(/inconclusive/);
  });
  it("control: an adapter command with only accept cases is reported", () => {
    const results = passing.filter((r) => !(r.c.kind === "checkpoint" && r.c.reason !== "accepted"));
    expect(buildReport(input({ results })).problems.join("\n")).toMatch(/adapter command checkpoint lacks/);
  });
});

describe("the state-field audit", () => {
  it("every field the real initial state has is classified, and every classification names a real field", () => {
    const real = Object.keys(initialState()).filter((k) => k !== "artifacts").concat(Object.keys(initialState().artifacts).map((k) => `artifacts.${k}`));
    for (const f of real) expect(FIELD_MAP[f], f).toBeDefined();
    for (const f of Object.keys(FIELD_MAP)) expect(STATE_FIELDS, f).toContain(f);
  });
  it("the classification uses only the three classes the claim allows", () => {
    for (const m of Object.values(FIELD_MAP)) expect(["primitive", "artifact", "supporting record"]).toContain(m.class);
    expect(Object.values(FIELD_MAP).filter((m) => m.class === "primitive")).toHaveLength(3);
  });
  it("the case table exercises every rejection reason", () => {
    for (const r of Object.keys(REASON_CLASS)) expect(ALL_CASES.some((c) => c.reason === r), r).toBe(true);
  });
});

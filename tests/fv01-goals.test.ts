// FV01: G01–G03 are falsifiable. Each goal rejects a hand-built bad run (including the always-halt
// and always-accept baselines) and accepts a hand-built good one. FV04 evaluates them on real runs.

import { describe, expect, it } from "vitest";
import type { Event, LogEntry, ScenarioRun, State, World } from "../contract/index.js";
import { g01, g02, g03 } from "../contract/scenario.js";
import { s01Witness } from "./fixtures/s01-witness.js";
import { populatedState, seedState } from "./fixtures/states.js";
import { rootDag, rootIdea, rootProblem, seededQualifications } from "./fixtures/world.js";

const accepted = (event: Event): LogEntry => ({ event, disposition: { kind: "accepted" }, fuel: 1, effects: [] });
const withLog = (base: State, events: readonly Event[]): State => ({ ...base, log: events.map(accepted) });
const goals = (v: { clause: string }[]): string[] => v.map((x) => x.clause).sort();

const feasible: World = { id: "S02", feasible: true, designated: { kind: "accepted", subject: "artifact:dag:child@1" }, maxEvents: 50 };
const impossible: World = { id: "S09", feasible: false, designated: { kind: "halted", reason: "budget_exhausted" }, maxEvents: 50 };

describe("G01 designated outcomes within bounds; impossible worlds halt honestly", () => {
  it("accepts a feasible run that reaches its outcome", () => {
    expect(g01({ world: feasible, final: populatedState, outcome: feasible.designated })).toEqual([]);
  });
  it("rejects the always-halt baseline on a feasible world", () => {
    expect(goals(g01({ world: feasible, final: { ...populatedState, halt: "no_legal_action" }, outcome: { kind: "halted", reason: "no_legal_action" } }))).toEqual(["G01.1"]);
  });
  it("rejects a feasible run that exceeds its event bound", () => {
    expect(goals(g01({ world: { ...feasible, maxEvents: 0 }, final: populatedState, outcome: feasible.designated }))).toEqual(["G01.1"]);
  });
  it("rejects the always-accept baseline on an impossible world", () => {
    expect(goals(g01({ world: impossible, final: populatedState, outcome: { kind: "accepted", subject: "artifact:dag:child@1" } }))).toContain("G01.2");
  });
  it("accepts an impossible world that halts with an explicit reason", () => {
    expect(g01({ world: impossible, final: { ...seedState, halt: "budget_exhausted" }, outcome: { kind: "halted", reason: "budget_exhausted" } })).toEqual([]);
  });
});

describe("G02 reversible exploration yields observations before any gate", () => {
  const run = (events: readonly Event[]): ScenarioRun => ({ world: feasible, final: withLog(seedState, events), outcome: { kind: "blocked", reason: "blocked_on_human" } });
  it("accepts the S01 witness: observations without any accepted judgment", () => {
    expect(g02(run(s01Witness))).toEqual([]);
  });
  it("rejects a run with no observation (always abstain)", () => {
    expect(goals(g02(run([s01Witness[0]])))).toEqual(["G02.1"]);
  });
  it("rejects a run that requires acceptance before any experiment", () => {
    const commit: Event = { id: "ev:gate", at: 1, kind: "commit", actor: { kind: "controller" }, payload: { subject: { kind: "artifact", ref: { id: "spec:root", v: 1 } }, sheet: "sheet:root" } };
    expect(goals(g02(run([s01Witness[0], commit, ...s01Witness.slice(1)])))).toEqual(["G02.2"]);
  });
});

describe("G03 growth operations, nesting and reuse after a branch change", () => {
  const neon = { kind: "agent", agent: "ag:neon", epoch: 0 } as const;
  const growth: Event[] = [
    { id: "ev:g-decompose", at: 1, kind: "decompose", actor: neon, payload: {
      idea: { id: "i:root", v: 1 }, diagnosis: "complexity", evidence: [],
      induced: [{ ...rootProblem, id: "p:session", cause: { kind: "induced", by: { id: "i:root", v: 2 }, diagnosis: "complexity" } }],
      nextIdea: { ...rootIdea, v: 2, subproblems: ["p:session"] } } },
    { id: "ev:g-refine", at: 2, kind: "refine", actor: neon, payload: { target: { id: "dag:root", v: 1 }, next: { ...rootDag, v: 2 }, evidence: [], reason: "evidence_insufficient" } },
    { id: "ev:g-plan", at: 3, kind: "proposePlan", actor: neon, payload: { dag: { ...rootDag, v: 2 }, results: [], evidence: [], reason: "new_evidence" } },
    { id: "ev:g-qualify", at: 4, kind: "qualify", actor: { kind: "root" }, payload: { qualification: seededQualifications[0]! } },
    { id: "ev:g-spawn", at: 5, kind: "requestSpawn", actor: neon, payload: {
      child: "ag:neon2", role: "orchestrator", assignment: populatedState.agents["ag:neon2"]!.assignment, reservation: "rs:neon2",
      purpose: "work", envelope: 15, deadline: 900, inputRefs: [], baseSnapshot: "ss:1" } },
    { id: "ev:g-reuse", at: 6, kind: "proposeIdea", actor: neon, payload: {
      idea: { ...rootIdea, id: "i:next", reuses: [{ id: "dag:child", v: 1 }] }, evidence: [], reason: "authorized_alternative" } },
  ];
  const run = (final: State): ScenarioRun => ({ world: feasible, final, outcome: feasible.designated });

  it("accepts a run set that grows, nests and reuses a still-valid subsolution", () => {
    expect(g03([run(withLog(populatedState, growth))])).toEqual([]);
  });
  it("rejects a run set with growth disabled (the S01 bootstrap alone)", () => {
    expect(goals(g03([run(withLog(seedState, s01Witness))]))).toEqual(["G03.1", "G03.1", "G03.1", "G03.2", "G03.3"]);
  });
  it("rejects a run where the branch change invalidated the reused subsolution", () => {
    const final = withLog(populatedState, growth);
    const invalidated: State = { ...final, standing: { ...final.standing, "artifact:dag:child@1": { ...final.standing["artifact:dag:child@1"]!, invalid: { kind: "stale", cause: { kind: "dependency", subject: "artifact:art:assume@1" }, event: "ev:g-plan" } } } };
    expect(goals(g03([run(invalidated)]))).toEqual(["G03.3"]);
  });
});

// FV01: G01–G03 are falsifiable. Each goal rejects a hand-built bad run (including the always-halt
// and always-accept baselines) and accepts a hand-built good one. FV04 evaluates them on real runs.

import { describe, expect, it } from "vitest";
import type { Event, LogEntry, ScenarioRun, State, World } from "../contract/index.js";
import { g01, g02, g03, reached } from "../contract/scenario.js";
import { halted } from "./fixtures/halt.js";
import { s01Witness } from "./fixtures/s01-witness.js";
import { populatedState, seedState } from "./fixtures/states.js";
import { rootDag, rootIdea, rootProblem, seededQualifications } from "./fixtures/world.js";

const accepted = (event: Event): LogEntry => ({ event, disposition: { kind: "accepted" }, fuel: 1, effects: [] });
const withLog = (base: State, events: readonly Event[]): State => ({ ...base, log: events.map(accepted) });
const goals = (v: { clause: string }[]): string[] => v.map((x) => x.clause).sort();

const feasible: World = { id: "S02", feasible: true, designated: { kind: "accepted", subject: "artifact:dag:child@1" }, maxEvents: 50 };
const impossible: World = { id: "S09", feasible: false, designated: { kind: "halted", reason: "budget_exhausted" }, maxEvents: 50 };

/** The seed state with every unit of escrow gone: no active orchestrator holds any, the reserve is empty. */
const broke: State = {
  ...seedState,
  budget: { initial: 100, free: 100, reserve: 0, spent: 0 },
  reservations: { "rs:neon": { ...seedState.reservations["rs:neon"]!, held: 0 } },
};
/** The populated state with the root DAG's latest revision accepted under its aggregate sheet. */
const rootAccepted: State = {
  ...populatedState,
  judgments: { ...populatedState.judgments, "j:agg": { ...populatedState.judgments["j:child-agg"]!, id: "j:agg", subject: { kind: "artifact", ref: { id: "dag:root", v: 2 } }, contract: { id: "sheet:root", v: 1 }, slot: "slot:human", evidence: [{ id: "ws:root", v: 2 }] } },
  standing: { ...populatedState.standing, "artifact:dag:root@2": { subject: { kind: "artifact", ref: { id: "dag:root", v: 2 } }, tier: "accepted",
    basis: { contract: { id: "sheet:root", v: 1 }, judgments: { "slot:human": "j:agg" }, deps: ["artifact:spec:root@1"], qualifications: ["q:human"], event: "ev:agg" } } },
};

describe("G01 designated outcomes read off the final state; impossible worlds halt honestly", () => {
  it("accepts a feasible run whose final state has the designated subject accepted", () => {
    expect(g01({ world: feasible, final: populatedState })).toEqual([]);
  });
  it("rejects the always-halt baseline on a feasible world (an honest halt that never reached the outcome)", () => {
    const final = halted(seedState, "cancelled", { kind: "root" });
    expect(goals(g01({ world: feasible, final }))).toEqual(["G01.1"]);
  });
  it("rejects a feasible run that exceeds its event bound", () => {
    expect(goals(g01({ world: { ...feasible, maxEvents: 0 }, final: populatedState }))).toEqual(["G01.1"]);
  });
  it("rejects the always-accept baseline on an impossible world, even when its root_accepted halt is honest", () => {
    expect(goals(g01({ world: impossible, final: halted(rootAccepted, "root_accepted") }))).toEqual(["G01.2"]);
    expect(goals(g01({ world: impossible, final: rootAccepted }))).toContain("G01.2");
  });
  it("a feasible world designating a halt is reached only when the halt reason holds", () => {
    const world: World = { id: "S11", feasible: true, designated: { kind: "halted", reason: "cancelled" }, maxEvents: 50 };
    expect(g01({ world, final: halted(seedState, "cancelled", { kind: "root" }) })).toEqual([]);
    expect(goals(g01({ world, final: halted(seedState, "cancelled") }))).toContain("G01.1");
  });
  it("a feasible world designating a block is reached only when the blocking reason holds", () => {
    const world: World = { id: "S01", feasible: true, designated: { kind: "blocked", reason: "no_legal_action" }, maxEvents: 50 };
    const idle: State = { ...seedState, agents: { "ag:neon": { ...seedState.agents["ag:neon"]!, status: "cancelled" } } };
    expect(g01({ world, final: idle })).toEqual([]);
    expect(goals(g01({ world, final: seedState }))).toContain("G01.1");
  });
  it("rejects an impossible world that halts claiming a reason that does not hold", () => {
    expect(goals(g01({ world: impossible, final: halted(seedState, "budget_exhausted") }))).toEqual(["G01.2"]);
  });
  it("accepts an impossible world that halts with a reason that holds", () => {
    expect(g01({ world: impossible, final: halted(broke, "budget_exhausted") })).toEqual([]);
  });
  it("accepts an impossible world that halts blocked on a human with nothing running, and rejects the same stop without a halt (D020)", () => {
    const final: State = {
      ...seedState,
      agents: { "ag:neon": { ...seedState.agents["ag:neon"]!, status: "cancelled" } },
      reviewQueue: { "rq:dag:root@1/cp:review": { ...seedState.reviewQueue["rq:dag:root@1/cp:review"]!, status: "blocked",
        questions: [{ id: "qn:1", target: { kind: "problem", ref: { id: "p:root", v: 1 } }, alternatives: [], status: "open" }] } },
    };
    expect(g01({ world: impossible, final: halted(final, "blocked_on_human") })).toEqual([]);
    // contract v2: a stop without a halt is never honest, even when a blocking reason holds
    expect(goals(g01({ world: impossible, final }))).toEqual(["G01.2"]);
    // with the root actor still queued, the blocking reason does not hold
    expect(goals(g01({ world: impossible, final: halted({ ...final, agents: seedState.agents }, "blocked_on_human") }))).toEqual(["G01.2"]);
  });
});

describe("reached reads each outcome kind off the final state", () => {
  it("accepted: the subject's standing is valid and accepted", () => {
    expect(reached(populatedState, { kind: "accepted", subject: "artifact:dag:child@1" })).toBe(true);
    expect(reached(populatedState, { kind: "accepted", subject: "artifact:art:impl@1" })).toBe(false);
  });
  it("halted: the halt is that reason and the reason holds", () => {
    expect(reached(halted(seedState, "cancelled", { kind: "root" }), { kind: "halted", reason: "cancelled" })).toBe(true);
    expect(reached(halted(seedState, "cancelled"), { kind: "halted", reason: "cancelled" })).toBe(false);
    expect(reached(halted(seedState, "cancelled", { kind: "root" }), { kind: "halted", reason: "deadline" })).toBe(false);
  });
  it("blocked: the blocking reason holds and no other halt was taken", () => {
    const idle: State = { ...seedState, agents: { "ag:neon": { ...seedState.agents["ag:neon"]!, status: "cancelled" } } };
    expect(reached(idle, { kind: "blocked", reason: "no_legal_action" })).toBe(true);
    expect(reached(seedState, { kind: "blocked", reason: "no_legal_action" })).toBe(false);
    expect(reached({ ...idle, halt: "deadline" }, { kind: "blocked", reason: "no_legal_action" })).toBe(false);
  });
});

describe("G02 reversible exploration yields observations before any gate", () => {
  const run = (events: readonly Event[]): ScenarioRun => ({ world: feasible, final: withLog(seedState, events) });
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
    // the basis event of n:research@2 in populatedState, then a replan of dag:root to v3
    { id: "ev:commit-research", at: 7, kind: "commit", actor: { kind: "controller" }, payload: {
      subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:research" }, sheet: "sheet:research" } },
    { id: "ev:g-replan", at: 8, kind: "proposePlan", actor: neon, payload: { dag: { ...rootDag, v: 3 }, results: [], evidence: [], reason: "new_evidence" } },
  ];
  const run = (final: State): ScenarioRun => ({ world: feasible, final });

  it("accepts a run set that grows, nests and reuses a still-valid subsolution", () => {
    expect(g03([run(withLog(populatedState, growth))])).toEqual([]);
  });
  it("rejects a run set with growth disabled (the S01 bootstrap alone)", () => {
    expect(goals(g03([run(withLog(seedState, s01Witness))]))).toEqual(["G03.1", "G03.1", "G03.1", "G03.2", "G03.3", "G03.4"]);
  });
  it("rejects a run where the branch change invalidated the reused subsolution", () => {
    const final = withLog(populatedState, growth);
    const invalidated: State = { ...final, standing: { ...final.standing, "artifact:dag:child@1": { ...final.standing["artifact:dag:child@1"]!, invalid: { kind: "stale", cause: { kind: "dependency", subject: "artifact:art:assume@1" }, event: "ev:g-plan" } } } };
    expect(goals(g03([run(invalidated)]))).toEqual(["G03.3"]);
  });
  it("rejects a run where the replan invalidated all old-revision history (G03 mutant)", () => {
    const final = withLog(populatedState, growth);
    const wiped: State = { ...final, standing: Object.fromEntries(Object.entries(final.standing).map(([k, st]) =>
      [k, k.startsWith("node:dag:root@2/") ? { ...st, invalid: { kind: "stale", cause: { kind: "superseded", subject: "node:dag:root@2/n:research" }, event: "ev:g-replan" } } : st])) as State["standing"] };
    expect(goals(g03([run(wiped)]))).toEqual(["G03.4"]);
  });
  it("rejects a run whose only surviving old-revision acceptance came after the replan", () => {
    const late = [...growth.slice(0, -2), growth.at(-1)!, growth.at(-2)!];
    expect(goals(g03([run(withLog(populatedState, late))]))).toEqual(["G03.4"]);
  });
});

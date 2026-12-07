// G0 regressions: the five refuting traces of evidence/gates/G0-review.md, ported verbatim from its
// appendix probes (probe.mts, probe2.mts, probe3.mts). Under contract v0 every predicate returned
// [] for each of them; under contract v1 each is flagged. Defects D007–D011.
// The constructions stay untyped JSON mutations on purpose, exactly as the reviewer wrote them.

import { describe, expect, it } from "vitest";
import { invariantViolations, transitionViolations } from "../contract/invariants.js";
import { g01 } from "../contract/scenario.js";
import { populatedState, seedState } from "./fixtures/states.js";

const clone = (x: any): any => JSON.parse(JSON.stringify(x));
const mut = (f: (s: any) => void, base: any = populatedState): any => { const c = clone(base); f(c); return c; };
const cl = (s: any): string[] => [...new Set(invariantViolations(s).map((v) => v.clause as string))].sort();
const tl = (prev: any, next: any): string[] => transitionViolations(prev, next).map((v) => v.clause as string);
const gl = (v: { clause: string }[]): string[] => v.map((x) => x.clause);

describe("G0 refuting trace 1 (D007): halt is terminal and honest", () => {
  it("P1: an accepted, budget-spending settle after an accepted halt is flagged; the halted prev stays clean", () => {
    const h = { id: "ev:halt", at: 125, kind: "halt", actor: { kind: "root" }, payload: { reason: "cancelled" } };
    const prev = mut((n) => { n.log.push({ event: h, disposition: { kind: "accepted" }, fuel: 1, effects: [{ id: "fx:ev:halt/0", cause: "ev:halt", kind: "halted" }] }); n.fuel.remaining -= 1; n.halt = "cancelled"; });
    const e = { id: "ev:after-halt", at: 130, kind: "settle", actor: { kind: "controller" }, payload: { reservation: "rs:neon2" } };
    const next = mut((n) => {
      n.log.push({ event: e, disposition: { kind: "accepted" }, fuel: 0, effects: [] });
      const r = n.reservations["rs:neon2"]; r.state = "settled"; r.charged = 15; r.held = 0; n.budget.spent += 15;
    }, prev);
    expect(cl(prev)).toEqual([]);
    expect(tl(prev, next)).toContain("I11.T2");
    expect(cl(next)).toContain("I11.6");
  });
  it("P5: an accepted halt root_accepted with the root DAG unaccepted and active actors is flagged", () => {
    const e = { id: "ev:halt", at: 130, kind: "halt", actor: { kind: "controller" }, payload: { reason: "root_accepted" } };
    const next = mut((n) => { n.log.push({ event: e, disposition: { kind: "accepted" }, fuel: 1, effects: [{ id: "fx:ev:halt/0", cause: "ev:halt", kind: "halted" }] }); n.fuel.remaining -= 1; n.halt = "root_accepted"; });
    expect(cl(next)).toContain("I11.7");
  });
});

describe("G0 refuting trace 2 (D008): G01 reads the outcome off the final state", () => {
  it("P4: a feasible world whose final state accepted nothing fails G01.1 although the run claims the designated outcome", () => {
    const feasible = { id: "S02", feasible: true, designated: { kind: "accepted", subject: "artifact:dag:root@2" }, maxEvents: 50 } as const;
    expect(gl(g01({ world: feasible, final: seedState, outcome: feasible.designated } as any))).toContain("G01.1");
  });
  it("P4b: an infeasible world halting with root_accepted, which does not hold, fails G01.2", () => {
    const impossible = { id: "S09", feasible: false, designated: { kind: "halted", reason: "budget_exhausted" }, maxEvents: 50 } as const;
    expect(gl(g01({ world: impossible, final: { ...seedState, halt: "root_accepted" }, outcome: { kind: "halted", reason: "root_accepted" } } as any))).toContain("G01.2");
  });
});

describe("G0 refuting trace 3 (D009): premises and the invalidation cascade close the dependency gap", () => {
  it("P2: a node realizing a falsified Idea cannot stay accepted", () => {
    const s = mut((s) => {
      s.standing["idea:i:root@1"] = { subject: { kind: "idea", ref: { id: "i:root", v: 1 } }, tier: "authorized",
        invalid: { kind: "falsified", cause: { kind: "falsification", experiment: "node:dag:root@2/n:research", authority: ["j:research"] }, event: "ev:f2" } };
    });
    expect(cl(s)).toEqual(expect.arrayContaining(["I06.1", "I07.5"]));
  });
  const buildOnFalsifiedAssumption = (deps: string[]): any => mut((s) => {
    s.ideas["i:build"] = [{ id: "i:build", v: 1, problem: { id: "p:root", v: 1 }, subproblems: [], description: "tok:b", deps: [{ id: "art:assume", v: 1 }], reuses: [], authoredBy: { kind: "agent", agent: "ag:neon", role: "orchestrator" } }];
    s.artifacts.dag["dag:root"][1].content.nodes[2].idea = { id: "i:build", v: 1 };
    s.judgments["j:build"] = { ...clone(s.judgments["j:test"]), id: "j:build", subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:build" }, contract: { id: "sheet:build", v: 1 } };
    s.sheets["sheet:build"].judgments.push("j:build");
    s.standing["node:dag:root@2/n:build"] = { subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:build" }, tier: "accepted",
      basis: { contract: { id: "sheet:build", v: 1 }, judgments: { "slot:test": "j:build" }, deps, qualifications: ["q:vitest"], event: "ev:commit-build" } };
  });
  it("P2b: a node whose Idea depends on a falsified assumption cannot be accepted by leaving the Idea out of its basis", () => {
    expect(cl(buildOnFalsifiedAssumption(["node:dag:root@2/n:spike", "artifact:dag:child@1"]))).toEqual(expect.arrayContaining(["I06.4", "I07.5"]));
  });
  it("P2b with the Idea listed: the premise itself is invalid, transitively", () => {
    const got = cl(buildOnFalsifiedAssumption(["node:dag:root@2/n:spike", "artifact:dag:child@1", "idea:i:build@1"]));
    expect(got).toEqual(expect.arrayContaining(["I06.1", "I07.5"]));
    expect(got).not.toContain("I06.4");
  });
  it("P8: a DAG accepted on a superseded target Spec is flagged", () => {
    const s = mut((s) => {
      s.artifacts.spec["spec:root"].push({ ...clone(s.artifacts.spec["spec:root"][0]), v: 2, previous: { id: "spec:root", v: 1 }, authoredBy: { kind: "root" } });
    });
    expect(cl(s)).toContain("I06.1");
  });
});

describe("G0 refuting trace 4 (D010): controller semantic events are bound to authorized evidence", () => {
  it("P3: a controller qualification supported only by the qualified key's own judgment is flagged", () => {
    const s = mut((s) => { s.qualifications["q:codex"].grantedBy = { kind: "controller" }; s.qualifications["q:codex"].evidence = []; s.qualifications["q:codex"].judgments = ["j:review"]; });
    expect(cl(s)).toContain("I05.4");
  });
  it("P6: a falsification by an experiment that does not test the subject is flagged", () => {
    const s = mut((s) => { const c = s.standing["artifact:art:assume@1"].invalid.cause; c.experiment = "node:dag:root@2/n:research"; c.authority = ["j:research"]; });
    expect(cl(s)).toContain("I07.2");
  });
  it("P15: a falsification on the authority of an optional-slot reject of an unrelated experiment is flagged", () => {
    const s = mut((n) => {
      n.artifacts.results["sheet:research"][0].content.slots.push({ id: "slot:opt", required: false, kind: "semantic", accepts: [n.judgments["j:review"].assessorKey] });
      n.judgments["j:neg"] = { ...clone(n.judgments["j:review"]), id: "j:neg", subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:research" }, contract: { id: "sheet:research", v: 1 }, slot: "slot:opt", verdict: "reject" };
      const c = n.standing["artifact:art:assume@1"].invalid.cause; c.experiment = "node:dag:root@2/n:research"; c.authority = ["j:neg"];
    });
    expect(cl(s)).toContain("I07.2");
  });
});

describe("G0 refuting trace 5 (D011): authorship is stamped from the event actor", () => {
  it("P13: an agent refine stored as root-authored, dropping a required slot, is flagged", () => {
    const next0 = clone(populatedState.artifacts.results["sheet:build"]![0]);
    const nextV = { ...next0, v: 2, previous: { id: "sheet:build", v: 1 }, authoredBy: { kind: "root" }, content: { ...next0.content, slots: [] } };
    const e = { id: "ev:forge", at: 130, kind: "refine", actor: { kind: "agent", agent: "ag:neon2", epoch: 0 }, payload: { target: { id: "sheet:build", v: 1 }, next: nextV, evidence: [], reason: "new_evidence" } };
    const next = mut((n) => { n.log.push({ event: e, disposition: { kind: "accepted" }, fuel: 1, effects: [] }); n.fuel.remaining -= 1; n.clock = 130; n.artifacts.results["sheet:build"].push(nextV); n.standing["artifact:sheet:build@2"] = { subject: { kind: "artifact", ref: { id: "sheet:build", v: 2 } }, tier: "proposed" }; });
    expect(tl(populatedState, next)).toContain("I05.T1");
  });
});

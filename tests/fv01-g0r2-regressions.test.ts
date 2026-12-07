// G0 round-2 regressions: the refuting traces of evidence/gates/G0-review-r2.md, ported from its
// appendix probe (probe-r2.mts) with the constructions unchanged. Under contract v1 every predicate
// returned [] (or "holds") for each of them; under contract v2 each is flagged. Defects D013–D022.
// The constructions stay untyped JSON mutations on purpose, exactly as the reviewer wrote them.
// R2-2a ran on the committed fixture itself; v2 fixed the fixture, so the regression strips the
// finding the fix added and checks the v1 shape is now flagged.

import { describe, expect, it } from "vitest";
import { haltReasonHolds, invariantViolations, transitionViolations } from "../contract/invariants.js";
import { g01 } from "../contract/scenario.js";
import { populatedState, seedState } from "./fixtures/states.js";
import { KEY } from "./fixtures/world.js";

const clone = (x: any): any => JSON.parse(JSON.stringify(x));
const mut = (f: (s: any) => void, base: any = populatedState): any => { const c = clone(base); f(c); return c; };
const cl = (s: any): string[] => [...new Set(invariantViolations(s).map((v) => v.clause as string))].sort();
const tl = (p: any, n: any): string[] => [...new Set(transitionViolations(p, n).map((v) => v.clause as string))].sort();
const step = (prev: any, event: any, f: (n: any) => void, fuel = 1, disposition: any = { kind: "accepted" }, effects: any[] = []): any =>
  mut((n) => { n.log.push({ event, disposition, fuel, effects }); n.fuel.remaining -= fuel; f(n); }, prev);

describe("R2-1 (B2, D014): a judgment's key is bound to its sender", () => {
  it("R2-1a: a codex agent judgment fills the deterministic test slot with the vitest key", () => {
    const s = mut((s) => {
      s.judgments["j:fake"] = { ...clone(s.judgments["j:review"]), id: "j:fake", slot: "slot:test", assessorKey: KEY.vitest, qualification: "q:vitest" };
      s.sheets["sheet:spike"].judgments.push("j:fake");
      s.standing["node:dag:root@2/n:spike"].basis.judgments["slot:test"] = "j:fake";
    });
    expect(cl(s)).toContain("I05.6");
  });
  it("R2-1b: a codex agent judgment fills the human-preference slot with the human key", () => {
    const h = mut((s) => { s.judgments["j:research"] = { ...s.judgments["j:research"], assessor: { kind: "agent", agent: "ag:codex" } }; });
    expect(cl(h)).toContain("I05.6");
  });
});

describe("R2-2 (B3, D015): a falsification cites a typed finding that the experiment contradicts the hypothesis", () => {
  it("R2-2a: art:assume falsified on j:test, an accept with no findings (the v1 fixture)", () => {
    expect(cl(mut((s) => { s.judgments["j:test"].findings = []; }))).toContain("I07.2");
    expect(cl(populatedState)).toEqual([]);
  });
  it("R2-2b: falsified on an 'uncertainty' finding about an untested subject", () => {
    const s = mut((s) => {
      s.judgments["j:review"].findings = [{ id: "f:u", target: { kind: "problem", ref: { id: "p:session", v: 1 } }, class: "uncertainty", evidence: [], diagnosis: "tok:maybe" }];
      s.standing["problem:p:session@1"] = { subject: { kind: "problem", ref: { id: "p:session", v: 1 } }, tier: "proposed",
        invalid: { kind: "falsified", cause: { kind: "falsification", experiment: "node:dag:root@2/n:spike", authority: ["j:review"] }, event: "ev:f-u" } };
    });
    expect(cl(s)).toContain("I07.2");
  });
});

describe("R2-3 (N4, D019): qualify and revoke support is authoritative", () => {
  it("controller qualifications backed by an unqualified reject judgment and by the root Problem ref", () => {
    const s = mut((s) => {
      s.judgments["j:unq"] = { ...clone(s.judgments["j:review"]), id: "j:unq", assessorKey: { assessor: "neon", version: 1, scopeTag: "x" }, qualification: undefined, verdict: "reject" };
      delete s.judgments["j:unq"].qualification;
      s.sheets["sheet:spike"].judgments.push("j:unq");
      s.qualifications["q:new"] = { id: "q:new", key: { assessor: "neon2", version: 1, scopeTag: "review" }, evidence: [], grantedBy: { kind: "controller" }, judgments: ["j:unq"] };
      s.qualifications["q:new2"] = { id: "q:new2", key: { assessor: "claude", version: 1, scopeTag: "review" }, evidence: [{ id: "p:root", v: 1 }], grantedBy: { kind: "controller" }, judgments: [] };
      s.artifacts.trust["trust:root"][0].content.qualifications.push("q:new", "q:new2");
    });
    const flagged = invariantViolations(s).filter((v) => v.clause === "I05.4").map((v) => v.at);
    expect(flagged.some((a) => a.startsWith("q:new "))).toBe(true);
    expect(flagged.some((a) => a.startsWith("q:new2 "))).toBe(true);
  });
});

describe("R2-4 (N1, D016): only commit and integrate accept", () => {
  const spikeKey = "node:dag:root@2/n:spike";
  const before = mut((s) => { delete s.standing[spikeKey]; delete s.integrations["ig:1"]; s.artifacts.workspace["ws:root"].pop(); s.attempts["at:claude"].disposition = "observation"; });
  const mk = (kind: string, actor: any, payload: any): any => step(before, { id: "ev:integrate-1", at: 130, kind, actor, payload }, (n) => {
    n.standing[spikeKey] = clone(populatedState.standing[spikeKey]);
    n.integrations["ig:1"] = clone(populatedState.integrations["ig:1"]);
    n.artifacts.workspace["ws:root"].push(clone((populatedState as any).artifacts.workspace["ws:root"][1]));
  }, 2);
  it("R2-4a (control): integrate accepts an observation attempt", () => {
    expect(tl(before, mk("integrate", { kind: "controller" }, { integration: "ig:1", workspace: "ws:root", node: { dag: { id: "dag:root", v: 2 }, node: "n:spike" }, attempt: "at:claude", sheet: "sheet:spike" }))).toContain("I06.T1");
  });
  it("R2-4b: the same acceptance minted by an accepted settle", () => {
    expect(tl(before, mk("settle", { kind: "controller" }, { reservation: "rs:neon2" }))).toContain("I06.T1");
  });
});

describe("R2-5 (N2, D017): the halting step cannot make its own reason true", () => {
  it("R2-5a: halt root_accepted in a step that also mints the root DAG acceptance", () => {
    const addRootAcceptance = (n: any): void => {
      n.judgments["j:agg"] = { ...clone(n.judgments["j:child-agg"]), id: "j:agg", subject: { kind: "artifact", ref: { id: "dag:root", v: 2 } }, contract: { id: "sheet:root", v: 1 }, slot: "slot:human", evidence: [{ id: "ws:root", v: 2 }] };
      n.sheets["sheet:root"].judgments.push("j:agg");
      n.standing["artifact:dag:root@2"] = { subject: { kind: "artifact", ref: { id: "dag:root", v: 2 } }, tier: "accepted",
        basis: { contract: { id: "sheet:root", v: 1 }, judgments: { "slot:human": "j:agg" }, deps: ["artifact:spec:root@1"], qualifications: ["q:human"], event: "ev:halt" } };
    };
    const e = { id: "ev:halt", at: 130, kind: "halt", actor: { kind: "controller" }, payload: { reason: "root_accepted" } };
    const next = step(populatedState, e, (n) => { n.clock = 130; n.halt = "root_accepted"; addRootAcceptance(n); n.pendingEffects = [{ id: "fx:ev:halt/0", cause: "ev:halt", kind: "halted", reason: "root_accepted" }]; }, 1, { kind: "accepted" }, [{ id: "fx:ev:halt/0", cause: "ev:halt", kind: "halted", reason: "root_accepted" }]);
    expect(haltReasonHolds(populatedState, "root_accepted")).toBe(false);
    expect(tl(populatedState, next)).toEqual(expect.arrayContaining(["I06.T1", "I11.T3"]));
  });
  it("R2-5b: halt deadline whose own at moves the clock to the deadline", () => {
    const e2 = { id: "ev:halt-d", at: 1000, kind: "halt", actor: { kind: "controller" }, payload: { reason: "deadline" } };
    const next2 = step(populatedState, e2, (n) => { n.clock = 1000; n.halt = "deadline"; }, 1, { kind: "accepted" }, [{ id: "fx:ev:halt-d/0", cause: "ev:halt-d", kind: "halted", reason: "deadline" }]);
    expect(haltReasonHolds(populatedState, "deadline")).toBe(false);
    expect(tl(populatedState, next2)).toContain("I11.T3");
  });
});

describe("R2-6 (N3, D018): a falsified root Idea reaches the root DAG through the Spec", () => {
  it("root Idea falsified, every root node stale, root DAG still accepted, halt root_accepted", () => {
    const s = mut((n) => {
      n.judgments["j:agg"] = { ...clone(n.judgments["j:child-agg"]), id: "j:agg", subject: { kind: "artifact", ref: { id: "dag:root", v: 2 } }, contract: { id: "sheet:root", v: 1 }, slot: "slot:human", evidence: [{ id: "ws:root", v: 2 }] };
      n.sheets["sheet:root"].judgments.push("j:agg");
      n.standing["artifact:dag:root@2"] = { subject: { kind: "artifact", ref: { id: "dag:root", v: 2 } }, tier: "accepted",
        basis: { contract: { id: "sheet:root", v: 1 }, judgments: { "slot:human": "j:agg" }, deps: ["artifact:spec:root@1"], qualifications: ["q:human"], event: "ev:agg" } };
      n.judgments["j:test"].findings = [{ id: "f:root", target: { kind: "idea", ref: { id: "i:root", v: 1 } }, class: "invalidated_assumption", evidence: [{ id: "art:obs", v: 1 }], diagnosis: "tok:wrong" }];
      n.standing["idea:i:root@1"] = { subject: { kind: "idea", ref: { id: "i:root", v: 1 } }, tier: "proposed",
        invalid: { kind: "falsified", cause: { kind: "falsification", experiment: "node:dag:root@2/n:spike", authority: ["j:test"] }, event: "ev:f-root" } };
      for (const k of ["node:dag:root@2/n:spike", "node:dag:root@2/n:research"]) n.standing[k].invalid = { kind: "stale", cause: { kind: "dependency", subject: "idea:i:root@1" }, event: "ev:f-root" };
      const h = { id: "ev:halt", at: 130, kind: "halt", actor: { kind: "controller" }, payload: { reason: "root_accepted" } };
      n.log.push({ event: h, disposition: { kind: "accepted" }, fuel: 1, effects: [{ id: "fx:ev:halt/0", cause: "ev:halt", kind: "halted", reason: "root_accepted" }] });
      n.fuel.remaining -= 1; n.halt = "root_accepted"; n.clock = 130;
    });
    expect(cl(s)).toEqual(expect.arrayContaining(["I06.1", "I07.5"]));
    const world = { id: "S02", feasible: true, designated: { kind: "accepted", subject: "artifact:dag:root@2" }, maxEvents: 50 } as const;
    expect(g01({ world, final: s }).map((v) => v.clause)).toContain("G01.1");
  });
});

describe("R2-7 (N5, D020): an impossible world must halt", () => {
  it("infeasible world, no halt, root agent cancelled, n:research executable", () => {
    const s = mut((n) => { n.agents["ag:neon"].status = "cancelled"; }, seedState);
    const impossible = { id: "S09", feasible: false, designated: { kind: "halted", reason: "budget_exhausted" }, maxEvents: 50 } as const;
    expect(g01({ world: impossible, final: s }).map((v) => v.clause)).toContain("G01.2");
  });
});

describe("R2-8 (N7, D022): basis.deps equals the validity edges", () => {
  it("n:research staled through an unrelated DAG padded into its basis", () => {
    const s = mut((n) => {
      n.standing["node:dag:root@2/n:research"].basis.deps.push("artifact:dag:child@1");
      n.standing["artifact:dag:child@1"].invalid = { kind: "rejected", cause: { kind: "required_reject", judgment: "j:rej" }, event: "ev:rej" };
      n.judgments["j:rej"] = { ...clone(n.judgments["j:child-agg"]), id: "j:rej", verdict: "reject" };
      n.sheets["sheet:child"].judgments.push("j:rej");
      n.standing["node:dag:root@2/n:research"].invalid = { kind: "stale", cause: { kind: "dependency", subject: "artifact:dag:child@1" }, event: "ev:rej" };
      n.standing["node:dag:root@2/n:spike"].invalid = { kind: "stale", cause: { kind: "dependency", subject: "node:dag:root@2/n:research" }, event: "ev:rej" };
    });
    // Staled through the padding: the cause is in the basis but is not a validity edge (I07.1).
    expect(cl(s)).toContain("I07.1");
    // The padding itself, while n:research is still valid (I06.4 equality).
    const padded = mut((n) => { n.standing["node:dag:root@2/n:research"].basis.deps.push("artifact:dag:child@1"); });
    expect(cl(padded)).toContain("I06.4");
  });
});

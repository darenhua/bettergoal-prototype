// G0 round-3 regressions: the refuting traces of evidence/gates/G0-review-r3.md, ported from its
// appendix probes (probe-r3e.mts, probe-r3.mts P1, probe-r3b.mts, probe-r3d.mts) with the
// constructions unchanged. Under contract v2 every predicate returned [] (or "holds") for each of
// them; under contract v3 each is flagged. Defects D029–D035.
// The constructions stay untyped JSON mutations on purpose, exactly as the reviewer wrote them.

import { describe, expect, it } from "vitest";
import { haltFrontier, haltReasonHolds, invariantViolations, transitionViolations } from "../contract/invariants.js";
import { populatedState } from "./fixtures/states.js";

const clone = (x: any): any => JSON.parse(JSON.stringify(x));
const mut = (f: (s: any) => void, base: any = populatedState): any => { const c = clone(base); f(c); return c; };
const cl = (s: any): string[] => [...new Set(invariantViolations(s).map((v) => v.clause as string))].sort();
const tl = (p: any, n: any): string[] => [...new Set(transitionViolations(p, n).map((v) => v.clause as string))].sort();
const step = (prev: any, event: any, f: (n: any) => void, fuel = 1): any =>
  mut((n) => { n.log.push({ event, disposition: { kind: "accepted" }, fuel, effects: [] }); n.fuel.remaining -= fuel; f(n); }, prev);
const nothing = (s: any): void => { for (const a of Object.values<any>(s.agents)) if (["queued", "running", "waiting"].includes(a.status)) a.status = "cancelled"; s.slots.holders = []; };
const q = (s: any): void => { s.reviewQueue["rq:dag:root@1/cp:review"].questions.push({ id: "qn:1", target: { kind: "problem", ref: { id: "p:root", v: 1 } }, alternatives: [], status: "open" }); };
const lib = { kind: "artifact", ref: { id: "art:lib", v: 1 } };

describe("B1 (r3, D029): an `other` artifact is judged by the sheet of the node that produced it", () => {
  it("B1-P4': a commit-ready artifact output keeps the halt frontier non-empty, so blocked_on_human does not hold", () => {
    const byX = { kind: "agent", agent: "ag:x", role: "executor" };
    const s = mut((n) => {
      for (const a of Object.values<any>(n.agents)) if (["queued", "running", "waiting"].includes(a.status)) a.status = "cancelled";
      n.slots.holders = [];
      n.reviewQueue["rq:dag:root@1/cp:review"].questions.push({ id: "qn:1", target: { kind: "problem", ref: { id: "p:root", v: 1 } }, alternatives: [], status: "open" });
      n.agents["ag:x"] = { ...clone(n.agents["ag:claude"]), id: "ag:x", reservation: "rs:x", assignment: { ...n.agents["ag:claude"].assignment, node: "n:research", contract: { id: "sheet:research", v: 1 } } };
      n.agents["ag:neon"].children.push("ag:x");
      n.reservations["rs:x"] = { ...clone(n.reservations["rs:claude"]), id: "rs:x", actor: "ag:x", envelope: 1, charged: 1, contract: { id: "sheet:research", v: 1 } };
      n.reservations["rs:neon"].held -= 1; n.budget.spent += 1;
      n.attempts["at:x"] = { ...clone(n.attempts["at:claude"]), id: "at:x", reservation: "rs:x", agent: "ag:x", node: { dag: { id: "dag:root", v: 2 }, node: "n:research" },
        contract: { id: "sheet:research", v: 1 }, outputRefs: [{ id: "art:lib", v: 1 }], observations: [], actual: 1 };
      delete n.attempts["at:x"].candidateSnapshot;
      n.sheets["sheet:research"].attempts.push("at:x");
      n.artifacts.other["art:lib"] = [{ ...clone(n.artifacts.other["art:obs"][0]), id: "art:lib", authoredBy: byX }];
      n.standing["artifact:art:lib@1"] = { subject: lib, tier: "proposed" };
      n.judgments["j:lib"] = { ...clone(n.judgments["j:research"]), id: "j:lib", subject: lib };
      n.sheets["sheet:research"].judgments.push("j:lib");
    });
    expect(cl(s)).toEqual([]);
    expect(haltFrontier(s)).toEqual(["cand:integrate:artifact:art:lib@1"]);
    expect(haltReasonHolds(s, "blocked_on_human")).toBe(false);
  });

  it("probe-r3b P4/P4c: an artifact no node produced has no sheet, so it is not committable and accepting it is flagged", () => {
    const base = mut((s) => { nothing(s); q(s); });
    const s = mut((n) => {
      n.artifacts.other["art:lib"] = [{ ...clone(n.artifacts.other["art:obs"][0]), id: "art:lib" }];
      n.standing["artifact:art:lib@1"] = { subject: lib, tier: "proposed" };
      n.judgments["j:lib-test"] = { ...clone(n.judgments["j:test"]), id: "j:lib-test", subject: lib, contract: { id: "sheet:build", v: 1 }, findings: [] };
      n.sheets["sheet:build"].judgments.push("j:lib-test");
    }, base);
    expect(cl(base)).toEqual([]);
    expect(haltReasonHolds(s, "blocked_on_human")).toBe(true);
    expect(haltFrontier(s)).toEqual([]);
    const acc = mut((n) => { n.standing["artifact:art:lib@1"] = { subject: lib, tier: "accepted", basis: { contract: { id: "sheet:build", v: 1 }, judgments: { "slot:test": "j:lib-test" }, deps: [], qualifications: ["q:vitest"], event: "ev:commit-lib" } }; }, s);
    expect(cl(acc)).toContain("I06.3");
  });
});

describe("B1 related gap (r3, D030): a node is accepted only under its own sheet", () => {
  it("P1: n:research accepted under sheet:build, another node's weaker sheet", () => {
    const RK = "node:dag:root@2/n:research";
    const research = { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:research" };
    const s = mut((n) => {
      n.judgments["j:wrongsheet"] = { ...clone(n.judgments["j:test"]), id: "j:wrongsheet", subject: research, contract: { id: "sheet:build", v: 1 }, findings: [] };
      n.sheets["sheet:build"].judgments.push("j:wrongsheet");
      n.standing[RK].basis = { contract: { id: "sheet:build", v: 1 }, judgments: { "slot:test": "j:wrongsheet" }, deps: ["idea:i:root@1"], qualifications: ["q:vitest"], event: "ev:commit-research" };
    });
    expect(cl(s)).toContain("I06.3");
  });
});

describe("B2 (r3, D031): integrate never accepts an invalid node", () => {
  it("N1: integrate of a node whose pre-state standing is rejected keeps invalid, sets accepted, advances the head", () => {
    const SK = "node:dag:root@2/n:spike";
    const before = mut((s) => {
      delete s.integrations["ig:1"]; s.artifacts.workspace["ws:root"].pop();
      delete s.standing["artifact:art:impl@1"]; s.standing["artifact:art:assume@1"] = { subject: { kind: "artifact", ref: { id: "art:assume", v: 1 } }, tier: "authorized" };
      s.judgments["j:rej"] = { ...clone(s.judgments["j:test"]), id: "j:rej", verdict: "reject", findings: [] }; delete s.judgments["j:rej"].qualification;
      s.sheets["sheet:spike"].judgments.push("j:rej");
      s.standing[SK] = { subject: s.standing[SK].subject, tier: "authorized", invalid: { kind: "rejected", cause: { kind: "required_reject", judgment: "j:rej" }, event: "ev:rej" } };
    });
    const after = mut((n) => {
      const e = { id: "ev:integrate-x", at: 130, kind: "integrate", actor: { kind: "controller" }, payload: { integration: "ig:1", workspace: "ws:root", node: { dag: { id: "dag:root", v: 2 }, node: "n:spike" }, attempt: "at:claude", sheet: "sheet:spike" } };
      n.log.push({ event: e, disposition: { kind: "accepted" }, fuel: 2, effects: [] }); n.fuel.remaining -= 2; n.clock = 130;
      const b = clone((populatedState as any).standing[SK].basis); b.event = "ev:integrate-x";
      n.standing[SK] = { ...n.standing[SK], tier: "accepted", basis: b };
      n.integrations["ig:1"] = clone((populatedState as any).integrations["ig:1"]);
      n.artifacts.workspace["ws:root"].push(clone((populatedState as any).artifacts.workspace["ws:root"][1]));
    }, before);
    expect(cl(before)).toEqual([]);
    expect(tl(before, after)).toContain("I06.T1");
  });
});

describe("N2 and N3 (r3, D032, D033): commit never accepts a workspace-writing node, and never re-commits", () => {
  const SK = "node:dag:root@2/n:spike";
  it("P2: commit (not integrate) accepts workspace-writing n:spike; no integration; head unchanged", () => {
    const before = mut((s) => { delete s.standing[SK]; delete s.integrations["ig:1"]; s.artifacts.workspace["ws:root"].pop(); delete s.standing["artifact:art:impl@1"]; s.standing["artifact:art:assume@1"] = { subject: { kind: "artifact", ref: { id: "art:assume", v: 1 } }, tier: "authorized" }; });
    const after = step(before, { id: "ev:commit-spike", at: 130, kind: "commit", actor: { kind: "controller" }, payload: { subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:spike" }, sheet: "sheet:spike" } }, (n) => {
      n.clock = 130; const b = clone((populatedState as any).standing[SK]); delete b.basis.integration; delete b.basis.base; b.basis.event = "ev:commit-spike"; n.standing[SK] = b; }, 2);
    expect(cl(before)).toEqual([]);
    expect(cl(after)).toContain("I10.5");
  });
  it("P8: an accepted re-commit of already-accepted n:research is flagged; the same event rejected invalid_lifecycle is not", () => {
    const RK = "node:dag:root@2/n:research";
    const ev = { id: "ev:recommit", at: 130, kind: "commit", actor: { kind: "controller" }, payload: { subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:research" }, sheet: "sheet:research" } };
    const re = step(populatedState, ev, (n) => { n.clock = 130; n.standing[RK].basis.event = "ev:recommit"; }, 2);
    expect(tl(populatedState, re)).toContain("I06.T1");
    const rej = mut((n) => { n.log.push({ event: ev, disposition: { kind: "rejected", rejection: { event: "ev:recommit", reason: "invalid_lifecycle", class: "precondition" } }, fuel: 2, effects: [] }); n.fuel.remaining -= 2; });
    expect({ t: tl(populatedState, rej), s: cl(rej) }).toEqual({ t: [], s: [] });
  });
});

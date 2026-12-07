// G0 round-4 regressions: the refuting traces of evidence/gates/G0-review-r4.md (B1 (r4)), ported
// from its appendix probe (probe-r4.mts: preSpike, integrateStep, N-C, N-B) with the constructions
// unchanged. Under contract v3 the `integrate` of a node whose work attempt was under an older
// contract version passed every predicate while the halt frontier was empty. Under contract v3.1 the
// `integrate` row requires the attempt's contract to be the sheet's current version, and I06.T1
// flags the step. Defect D039.
// The constructions stay untyped JSON mutations on purpose, exactly as the reviewer wrote them.

import { describe, expect, it } from "vitest";
import { haltFrontier, haltReasonHolds, invariantViolations, transitionViolations } from "../contract/invariants.js";
import { populatedState } from "./fixtures/states.js";
import { KEY } from "./fixtures/world.js";

const P = populatedState as any;
const clone = (x: any): any => JSON.parse(JSON.stringify(x));
const mut = (f: (s: any) => void, base: any = populatedState): any => { const c = clone(base); f(c); return c; };
const cl = (s: any): string[] => [...new Set(invariantViolations(s).map((v) => v.clause as string))].sort();
const tl = (p: any, n: any): string[] => [...new Set(transitionViolations(p, n).map((v) => v.clause as string))].sort();
const nothing = (s: any): void => { for (const a of Object.values<any>(s.agents)) if (["queued", "running", "waiting"].includes(a.status)) a.status = "cancelled"; s.slots.holders = []; };
const q = (s: any): void => { s.reviewQueue["rq:dag:root@1/cp:review"].questions.push({ id: "qn:9", target: { kind: "problem", ref: { id: "p:root", v: 1 } }, alternatives: [], status: "open" }); };

const SK = "node:dag:root@2/n:spike";
const preSpike = (f: (s: any) => void = () => {}): any => mut((s) => {
  delete s.integrations["ig:1"]; s.artifacts.workspace["ws:root"].pop(); delete s.standing[SK];
  delete s.standing["artifact:art:impl@1"]; s.standing["artifact:art:assume@1"] = { subject: { kind: "artifact", ref: { id: "art:assume", v: 1 } }, tier: "authorized" };
  f(s);
});
const integrateStep = (before: any, f: (n: any) => void, id = "ev:int-x"): any => mut((n) => {
  const e = { id, at: 130, kind: "integrate", actor: { kind: "controller" }, payload: { integration: "ig:7", workspace: "ws:root", node: { dag: { id: "dag:root", v: 2 }, node: "n:spike" }, attempt: "at:claude", sheet: "sheet:spike" } };
  n.log.push({ event: e, disposition: { kind: "accepted" }, fuel: 2, effects: [] }); n.fuel.remaining -= 2; n.clock = 130;
  const b = clone(P.standing[SK].basis); b.event = id; b.integration = "ig:7";
  n.standing[SK] = { ...(n.standing[SK] ?? { subject: P.standing[SK].subject }), tier: "accepted", basis: b };
  n.integrations["ig:7"] = { ...clone(P.integrations["ig:1"]), id: "ig:7" };
  n.artifacts.workspace["ws:root"].push(clone(P.artifacts.workspace["ws:root"][1]));
  f(n);
}, before);
const haltStep = (pre: any, id: string): any => mut((n) => {
  const fx = { id: `fx:${id}/0`, cause: id, kind: "halted", reason: "blocked_on_human" };
  n.log.push({ event: { id, at: 130, kind: "halt", actor: { kind: "controller" }, payload: { reason: "blocked_on_human" } }, disposition: { kind: "accepted" }, fuel: 1, effects: [fx] });
  n.fuel.remaining -= 1; n.clock = 130; n.halt = "blocked_on_human"; n.pendingEffects = [...n.pendingEffects, fx];
}, pre);

describe("B1 (r4, D039): integrate needs a work attempt under the sheet's current contract version", () => {
  it("N-C: after root refines sheet:spike to a human-only v2, integrate with the v1 attempt is flagged; the empty frontier and the halt agree", () => {
    const pre = preSpike((s) => {
      nothing(s); q(s);
      const v1 = s.artifacts.results["sheet:spike"][0];
      s.artifacts.results["sheet:spike"].push({ ...clone(v1), v: 2, previous: { id: "sheet:spike", v: 1 }, authoredBy: { kind: "root" },
        content: { ...clone(v1.content), slots: [{ id: "slot:human", required: true, kind: "human", accepts: [KEY.human] }] } });
      s.standing["artifact:sheet:spike@2"] = { subject: { kind: "artifact", ref: { id: "sheet:spike", v: 2 } }, tier: "proposed" };
      s.judgments["j:human-c"] = { ...clone(s.judgments["j:research"]), id: "j:human-c", subject: clone(P.standing[SK].subject), contract: { id: "sheet:spike", v: 2 } };
      s.sheets["sheet:spike"].judgments.push("j:human-c");
    });
    const after = integrateStep(pre, (n) => { const b = n.standing[SK].basis; b.contract = { id: "sheet:spike", v: 2 }; b.judgments = { "slot:human": "j:human-c" }; b.qualifications = ["q:human"]; }, "ev:int-c");
    expect({ s: cl(pre), f: haltFrontier(pre), h: haltReasonHolds(pre, "blocked_on_human") }).toEqual({ s: [], f: [], h: true });
    expect(tl(pre, after)).toEqual(["I06.T1"]);
    expect(tl(pre, haltStep(pre, "ev:halt-c"))).toEqual([]);
  });

  it("N-B: the same with v2 = {deterministic slot:test, human slot:human}; integrate is flagged and the blocked_on_human halt stays clean", () => {
    const pre = preSpike((s) => {
      nothing(s); q(s);
      const v1 = s.artifacts.results["sheet:spike"][0];
      const v2 = { ...clone(v1), v: 2, previous: { id: "sheet:spike", v: 1 }, authoredBy: { kind: "root" },
        content: { ...clone(v1.content), slots: [v1.content.slots[0], { id: "slot:human", required: true, kind: "human", accepts: [KEY.human] }] } };
      s.artifacts.results["sheet:spike"].push(v2);
      s.standing["artifact:sheet:spike@2"] = { subject: { kind: "artifact", ref: { id: "sheet:spike", v: 2 } }, tier: "proposed" };
      s.judgments["j:test-v2"] = { ...clone(s.judgments["j:test"]), id: "j:test-v2", contract: { id: "sheet:spike", v: 2 }, findings: [] };
      s.judgments["j:human-v2"] = { ...clone(s.judgments["j:research"]), id: "j:human-v2", subject: clone(P.standing[SK].subject), contract: { id: "sheet:spike", v: 2 } };
      s.sheets["sheet:spike"].judgments.push("j:test-v2", "j:human-v2");
    });
    const after = integrateStep(pre, (n) => { const b = n.standing[SK].basis; b.contract = { id: "sheet:spike", v: 2 }; b.judgments = { "slot:test": "j:test-v2", "slot:human": "j:human-v2" }; b.qualifications = ["q:vitest", "q:human"]; }, "ev:int-b");
    expect({ s: cl(pre), f: haltFrontier(pre), h: haltReasonHolds(pre, "blocked_on_human") }).toEqual({ s: [], f: [], h: true });
    expect(tl(pre, after)).toEqual(["I06.T1"]);
    const halted = haltStep(pre, "ev:halt-b");
    expect({ t: tl(pre, halted), s: cl(halted) }).toEqual({ t: [], s: [] });
  });
});

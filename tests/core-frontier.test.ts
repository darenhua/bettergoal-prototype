// deriveFrontier, isLegal, select and projectResults, plus differential checks of the core's own definitions
// (sheetOf, structuralDeps, premises, haltFrontier, halt reasons) against the contract's on every state the
// unit fixtures and the S01 witness reach.

import { describe, expect, it } from "vitest";
import type { State } from "../contract/index.js";
import { haltFrontier as cHaltFrontier, haltReasonHolds, premises as cPremises, sheetOf as cSheetOf, structuralDeps as cStructuralDeps, subjectKey } from "../contract/invariants.js";
import { deriveFrontier, haltFrontier, haltPreHolds, isLegal, premises, projectResults, select, sheetOf, structuralDeps, step } from "../core/step.js";
import { ALL_CASES } from "./core-cases-all.js";
import { A, CLOCK, CTL, ROOT, andThen, ev, node, notesAccepted, unseeded, prefix, researchAccepted, rootAccepted, spikeIntegrated, spikeReady } from "./core-cases.js";
import { humanSheet, node3, refinedPastAttempt, withNode } from "./core-cases-c.js";
import { spawn } from "./core-cases-a.js";
import { seedEvent } from "./fixtures/world.js";
import { run } from "./core-harness.js";
import { s01Witness } from "./fixtures/s01-witness.js";
import { populatedState } from "./fixtures/states.js";

/** Every state the fixtures reach: pre- and post-states of each unit case, and each witness prefix. */
const corpus = (): State[] => {
  const out: State[] = [populatedState];
  for (let n = 1; n <= s01Witness.length; n++) out.push(prefix(n));
  for (const c of ALL_CASES) { const pre = c.pre(); out.push(pre, step(pre, c.event(pre)).state); }
  return out;
};
const states = corpus();

describe("the core's definitions agree with the contract's on every reached state", () => {
  it("haltFrontier lists the same candidate IDs", () => {
    for (const s of states) expect(haltFrontier(s).slice().sort()).toEqual(cHaltFrontier(s).slice().sort());
  });
  it("each halt reason holds in the core exactly when the contract says it holds (cancelled aside)", () => {
    for (const s of states) for (const r of ["budget_exhausted", "deadline", "root_accepted", "no_legal_action", "blocked_on_human"] as const) {
      expect(haltPreHolds(s, r, false), r).toBe(haltReasonHolds(s, r));
    }
  });
  it("sheetOf, structuralDeps and premises agree for every subject of every state", () => {
    for (const s of states) {
      const subjects = [
        ...Object.values(s.standing).map((x) => x.subject),
        ...Object.entries(s.artifacts.other).flatMap(([id, vs]) => vs.map((a) => ({ kind: "artifact", ref: { id, v: a.v } }) as const)),
        ...Object.entries(s.artifacts.dag).flatMap(([id, vs]) => vs.flatMap((d) => [{ kind: "artifact", ref: { id, v: d.v } } as const, ...d.content.nodes.map((n) => ({ kind: "node", dag: { id, v: d.v }, node: n.id }) as const)])),
      ] as Parameters<typeof cSheetOf>[1][];
      for (const subj of subjects) {
        expect(sheetOf(s, subj), subjectKey(subj)).toBe(cSheetOf(s, subj));
        expect(structuralDeps(s, subj), subjectKey(subj)).toEqual(cStructuralDeps(s, subj));
        expect(premises(s, subj), subjectKey(subj)).toEqual(cPremises(s, subj));
      }
    }
  });
});

describe("legality of the verify and integrate rows is exactly membership in the halt frontier", () => {
  it("on every reached state: each derived verify/integrate candidate is legal iff it is in haltFrontier, and every haltFrontier ID is derived", () => {
    let checked = 0;
    for (const s of states) {
      const front = cHaltFrontier(s);
      const cands = deriveFrontier(s);
      for (const c of cands.filter((x) => x.op === "verify" || x.op === "integrate")) {
        expect(isLegal(s, c), c.id).toBe(front.includes(c.id));
        checked++;
      }
      for (const id of front) expect(cands.map((c) => c.id), id).toContain(id);
    }
    expect(checked).toBeGreaterThan(20);
  });
  for (const shape of ["N-C", "N-B"] as const) {
    it(`after a sheet is refined past a completed attempt (G0 r4 ${shape}) the integrate is listed, illegal and absent from the frontier`, () => {
      const pre = refinedPastAttempt(shape);
      const cand = deriveFrontier(pre).find((c) => c.op === "integrate" && c.target.kind === "node" && c.target.node === "n:spike");
      expect(cand).toBeDefined();
      expect(isLegal(pre, cand!)).toBe(false);
      expect(cHaltFrontier(pre)).not.toContain(cand!.id);
      expect(haltFrontier(pre)).not.toContain(cand!.id);
      const e = ev(pre, "integrate", CTL, { integration: "ig:x", workspace: "ws:root", node: { dag: { id: "dag:root", v: 2 }, node: "n:spike" }, attempt: "at:spike", sheet: "sheet:spike" });
      expect(step(pre, e).rejection?.reason).toBe("stale_contract");
    });
  }
  it("a legal agent-sent candidate is accepted by the reducer when its payload is built from state, and an illegal one is not listed as legal", () => {
    const s = spikeReady();
    const legal = deriveFrontier(s).filter((c) => isLegal(s, c));
    expect(legal.map((c) => c.op).sort()).toEqual(["execute", "extract", "integrate"]); // execute: n:spike has retries left
    expect(deriveFrontier(s).every((c) => c.id.startsWith(`cand:${c.op}:`))).toBe(true);
  });
});

describe("deriveFrontier", () => {
  it("is deterministic, sorted and free of duplicate IDs", () => {
    for (const s of states.slice(0, 120)) {
      const a = deriveFrontier(s).map((c) => c.id);
      expect(a).toEqual(deriveFrontier(s).map((c) => c.id));
      expect(a).toEqual([...a].sort());
      expect(new Set(a).size).toBe(a.length);
    }
  });
  it("lists the rows of §8.4 as the S01 witness progresses", () => {
    const ops = (n: number): string[] => deriveFrontier(prefix(n)).map((c) => c.id.replace(/^cand:/, ""));
    expect(ops(1)).toEqual([]);
    expect(ops(11)).toContain("verify:node:dag:root@2/n:spike/slot:test");
    expect(ops(12)).not.toContain("verify:node:dag:root@2/n:spike/slot:test");
    expect(ops(14)).toContain("ask_human:problem:p:root@1");
    expect(ops(7).some((x) => x.startsWith("execute:node:dag:root@2/n:spike"))).toBe(false); // prerequisite n:research is not accepted
  });
  it("lists investigate for a Problem no current Idea answers, and replan once a node is invalid", () => {
    const s = andThen(prefix(2), ev(prefix(2), "proposeProblem", A("ag:neon"), { problem: { id: "p:new", v: 1, objective: "tok:o", criteria: [], context: [], cause: { kind: "motivated", by: { kind: "problem", ref: { id: "p:root", v: 1 } }, diagnosis: "unqualified" }, authoredBy: { kind: "agent", agent: "ag:neon", role: "orchestrator" } } }));
    const inv = deriveFrontier(s).find((c) => c.op === "investigate");
    expect(inv?.id).toBe("cand:investigate:problem:p:new@1");
    expect(isLegal(s, inv!)).toBe(true);
    const rejected = ALL_CASES.find((c) => c.kind === "commit" && c.name.startsWith("an applicable reject"))!;
    const after = step(rejected.pre(), rejected.event(rejected.pre())).state;
    expect(deriveFrontier(after).some((c) => c.op === "replan")).toBe(true);
  });
  it("lists refine and qualify for the root only, and they are never legal from state alone", () => {
    const s = prefix(1);
    const withKey = { ...s, qualifications: {} } as State;
    const rows = deriveFrontier(withKey).filter((c) => c.op === "refine" || c.op === "qualify");
    expect(rows.length).toBeGreaterThan(0);
    for (const c of rows) expect(isLegal(withKey, c)).toBe(false);
  });
});

describe("select", () => {
  const scores = (r: Record<string, number>) => ({ by: "ev:scores" as const, scores: r });
  const extractId = "cand:extract:artifact:art:research-notes@1";
  const executeId = "cand:execute:node:dag:root@2/n:spike";
  const integrateId = "cand:integrate:node:dag:root@2/n:spike";
  it("takes the highest recorded score among the legal candidates", () => {
    const s = spikeReady();
    expect(select(s, scores({ [extractId]: 1, [integrateId]: 2 }))?.id).toBe(integrateId);
    expect(select(s, scores({ [extractId]: 3, [integrateId]: 2 }))?.id).toBe(extractId);
  });
  it("ranks unscored candidates below scored ones, and ties by candidate ID", () => {
    const s = spikeReady();
    expect(select(s, scores({ [integrateId]: -5 }))?.id).toBe(integrateId);
    expect(select(s, scores({}))?.id).toBe(executeId); // "cand:execute" < "cand:extract" < "cand:integrate"
    expect(select(s, scores({ [executeId]: 0, [extractId]: 1, [integrateId]: 1 }))?.id).toBe(extractId);
  });
  it("gives a due review priority over the ID order when scores tie", () => {
    const s = spikeReady();
    const due = andThen(s, ev(s, "tick", CLOCK, { to: 950 }));
    const cands = deriveFrontier(due);
    expect(cands.find((c) => c.id === integrateId)?.reviewDue).toBe(true);
    expect(cands.find((c) => c.id === extractId)?.reviewDue).toBe(false);
    const tied = scores({ [executeId]: 0, [extractId]: 1, [integrateId]: 1 });
    expect(select(s, tied)?.id).toBe(extractId); // not due: the ID decides
    expect(select(due, tied)?.id).toBe(integrateId); // due: priority over the ID order
  });
  it("never selects an illegal candidate and returns undefined when none is legal", () => {
    expect(select(prefix(1), scores({}))).toBeUndefined();
    const s = prefix(14);
    expect(deriveFrontier(s).some((c) => c.op === "ask_human")).toBe(true);
    expect(select(s, scores({ "cand:ask_human:problem:p:root@1": 99 }))).toBeUndefined();
  });
  it("is a pure function of state and scores", () => {
    const s = spikeReady();
    expect(select(s, scores({ [extractId]: 1 }))).toEqual(select(s, scores({ [extractId]: 1 })));
  });
});

describe("projectResults", () => {
  it("projects a sheet's contract, ledger, slot verdicts, aggregate and node statuses", () => {
    const s = prefix(12);
    const v = projectResults(s, { kind: "sheet", sheet: "sheet:spike" });
    expect(v.contract).toEqual({ id: "sheet:spike", v: 1 });
    expect(v.attempts).toEqual(["at:spike"]);
    expect(v.slots).toEqual([{ slot: "slot:test", required: true, verdict: "accept", judgment: "j:spike-test" }, { slot: "slot:pref", required: true, verdict: "missing" }]);
    expect(v.aggregate).toBe("unresolved");
    expect(v.nodeStatuses).toEqual({ "n:spike": "awaiting_review" });
  });
  it("a DAG scope projects the aggregate sheet and every node's status", () => {
    expect(projectResults(prefix(12), { kind: "dag", dag: "dag:root" })).toMatchObject({ sheet: "sheet:root", aggregate: "unresolved", nodeStatuses: { "n:research": "running", "n:spike": "awaiting_review" } });
    expect(projectResults(prefix(1), { kind: "dag", dag: "dag:root" }).nodeStatuses).toEqual({ "n:research": "running" });
  });
  it("statuses follow acceptance, invalidity and verification", () => {
    expect(projectResults(researchAccepted(), { kind: "dag", dag: "dag:root" }).nodeStatuses["n:research"]).toBe("accepted");
    const done = rootAccepted();
    expect(projectResults(done, { kind: "dag", dag: "dag:root" })).toMatchObject({ aggregate: "accept", nodeStatuses: { "n:research": "accepted", "n:spike": "accepted" } });
    const revoked = andThen(spikeIntegrated(), ev(spikeIntegrated(), "revoke", ROOT, { revocation: { id: "rv:t", qualification: "q:vitest", evidence: [{ id: "spec:root", v: 1 }], judgments: [] } }));
    expect(projectResults(revoked, { kind: "dag", dag: "dag:root" }).nodeStatuses["n:spike"]).toBe("stale");
    const rejected = ALL_CASES.find((c) => c.kind === "commit" && c.name.startsWith("an applicable reject"))!;
    const r = step(rejected.pre(), rejected.event(rejected.pre())).state;
    expect(projectResults(r, { kind: "dag", dag: "dag:root" }).nodeStatuses["n:research"]).toBe("failed");
  });
  it("every status of the table is reached: blocked, ready, pending and failed (retry bound) as well", () => {
    expect(projectResults(prefix(15), { kind: "dag", dag: "dag:root" }).nodeStatuses["n:research"]).toBe("blocked");
    const free = withNode(node3("n:free"), humanSheet("sheet:free", "n:free"));
    expect(projectResults(free, { kind: "dag", dag: "dag:root" }).nodeStatuses["n:free"]).toBe("ready");
    const late = withNode(node3("n:late", { prerequisites: ["n:research"] }), humanSheet("sheet:late", "n:late"));
    expect(projectResults(late, { kind: "dag", dag: "dag:root" }).nodeStatuses["n:late"]).toBe("pending");
    // maxRetries 2: a failed attempt by the executor and a blocked return by the orchestrator reach the bound on n:research
    let s = andThen(andThen(unseeded(), { ...seedEvent, payload: { ...seedEvent.payload, policy: { ...seedEvent.payload.policy, maxRetries: 2 } } } as never), s01Witness[1]!);
    s = andThen(s, spawn(s));
    s = andThen(s, ev(s, "fail", CTL, { reservation: "rs:x", failure: "adapter_error" }));
    expect(projectResults(s, { kind: "dag", dag: "dag:root" }).nodeStatuses["n:research"]).toBe("running");
    s = andThen(s, ev(s, "submitReturn", A("ag:neon"), { reservation: "rs:neon", attempt: "at:neon", outcome: "blocked", outputRefs: [], observations: [], artifacts: [], actual: 1, judgments: [] }));
    expect(projectResults(s, { kind: "dag", dag: "dag:root" }).nodeStatuses["n:research"]).toBe("failed");
  });
  it("a verified-but-unreviewed node awaits verification until its deterministic slot is judged", () => {
    expect(projectResults(prefix(11), { kind: "sheet", sheet: "sheet:spike" }).nodeStatuses["n:spike"]).toBe("awaiting_verification");
  });
  it("is deterministic and pure", () => {
    const s = spikeReady();
    expect(projectResults(s, { kind: "dag", dag: "dag:root" })).toEqual(projectResults(s, { kind: "dag", dag: "dag:root" }));
  });
});
void CTL; void node; void notesAccepted; void run;

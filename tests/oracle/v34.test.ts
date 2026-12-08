// The oracle's v3.4 rules, checked on hand-built model states (no reducer, no scripts): contract §6 "Attempt binding" and I13.4,
// §8.1 rules 7 and 8, §8.2 `integrate`, §8.4 "Covered" and the halt frontier. Each case is one sentence of the contract text.

import { describe, expect, it } from "vitest";
import type { Event } from "../../contract/index.js";
import { Oracle } from "./compare.js";
import { haltFrontier } from "./frontier.js";
import { type M, aggregate, hasIndependentAccept } from "./model.js";
import { predict } from "./rules.js";

/* eslint-disable @typescript-eslint/no-explicit-any */
type A = any;

const K_TEST = { assessor: "vitest", version: 1, scopeTag: "unit" };
const K_HUMAN = { assessor: "human:root", version: 1, scopeTag: "preference" };
const K_REVIEW = { assessor: "codex", version: 1, scopeTag: "review" };
const DAG1 = { id: "dag:root", v: 1 };
const SHEET_E = { id: "sheet:e", v: 1 };
const NODE_E = { kind: "node", dag: DAG1, node: "n:e" } as const;

const node = (id: string, results: string, writes: readonly string[], childDag?: string): A => ({
  id, idea: { id: "i:root", v: 1 }, contract: { id: results, v: 1 }, results, prerequisites: [], target: { allowedWrites: writes }, ...(childDag === undefined ? {} : { childDag }),
});
const dagArt = (id: string, v: number, nodes: A[], results = "sheet:dag", workspace = "ws:root"): A => ({ id, v, kind: "dag", dependsOn: [], content: { nodes, results, workspace, targetSpec: { id: "spec:root", v: 1 }, checkpoints: [] } });
const sheetArt = (id: string, slots: A[]): A => ({ id, v: 1, kind: "results", dependsOn: [], content: { slots, criteria: [], evidence: [] } });
const slot = (id: string, kind: string, key: A, required = true): A => ({ id, kind, required, accepts: [key] });
const put = (m: M, a: A): void => { m.art.set(a.id, [...(m.art.get(a.id) ?? []), a]); };

/** A workspace-writing node `n:e` with one required deterministic slot, `ws:root` at head `ss:0`, and qualification `q:t` for the test runner. */
function world(slots: A[] = [slot("slot:test", "deterministic", K_TEST)]): M {
  const o = new Oracle();
  const m = o.m;
  m.seeded = true;
  m.fuel = { initial: 1000, remaining: 1000 };
  m.policy = { ...m.policy, maxRetries: 3, maxDepth: 3, assessorKeys: { reviewer: [K_REVIEW], verifier: [K_TEST], human: [K_HUMAN] } };
  put(m, dagArt("dag:root", 1, [node("n:e", "sheet:e", ["f.ts"])]));
  put(m, sheetArt("sheet:e", slots));
  put(m, { id: "ws:root", v: 1, kind: "workspace", dependsOn: [], content: { head: "ss:0" } });
  m.snapshots.set("ss:0", { id: "ss:0", workspace: "ws:root", parent: null, writeSet: [], fingerprint: "f0" } as A);
  m.quals.set("q:t", { id: "q:t", key: K_TEST, evidence: [], judgments: [] } as A);
  m.quals.set("q:h", { id: "q:h", key: K_HUMAN, evidence: [], judgments: [] } as A);
  return m;
}

/** A completed work attempt of its own executor on `n:e`, with a candidate snapshot on `parent`. */
function attempt(m: M, n: string, parent: string, writeSet: string[] = ["f.ts"]): void {
  m.snapshots.set(`ss:${n}`, { id: `ss:${n}`, workspace: "ws:root", parent, writeSet, fingerprint: n } as A);
  m.agents.set(`ag:${n}`, { id: `ag:${n}`, role: "executor", children: [], assignment: { dag: DAG1, node: "n:e", contract: SHEET_E }, reservation: `rs:${n}`, epoch: 0, status: "returned", cancelRequested: false } as A);
  m.res.set(`rs:${n}`, { id: `rs:${n}`, actor: `ag:${n}`, purpose: "work", source: "parent", envelope: 10, held: 10, charged: 0, deadline: 100, state: "open" } as A);
  m.attempts.set(`at:${n}`, { id: `at:${n}`, reservation: `rs:${n}`, agent: `ag:${n}`, node: { dag: DAG1, node: "n:e" }, contract: SHEET_E, epoch: 0, outcome: "completed", outputRefs: [], candidateSnapshot: `ss:${n}`, observations: [], actual: 1, disposition: "work" } as A);
}

const judgment = (id: string, over: A = {}): A => ({
  id, subject: NODE_E, contract: SHEET_E, slot: "slot:test", assessor: { kind: "external", source: "test-runner", id: "vitest" }, assessorKey: K_TEST,
  qualification: "q:t", verdict: "accept", evidence: [], findings: [], reason: "tok:r", ...over,
});
const record = (m: M, j: A): void => { m.judgments.set(j.id, j); };
const moveHead = (m: M, head: string): void => { put(m, { id: "ws:root", v: (m.art.get("ws:root") ?? []).length + 1, kind: "workspace", dependsOn: [], content: { head } }); };

const ev = (id: string, kind: string, actor: A, payload: A): Event => ({ id, at: 0, kind, actor, payload }) as unknown as Event;
const integrateOf = (n: string): Event => ev(`ev:int-${n}`, "integrate", { kind: "controller" }, { integration: `ig:${n}`, workspace: "ws:root", node: { dag: DAG1, node: "n:e" }, attempt: `at:${n}`, sheet: "sheet:e" });
const verdictOf = (m: M, e: Event): string => { const p = predict(m, e); return p.verdict === "reject" ? `reject:${p.reason}` : p.verdict; };
const rows = (m: M): string[] => haltFrontier(m).map((r) => `${r.op} ${r.target}`);

describe("S08 timeline: a verdict about a stale candidate does not carry over to the rebased one (§6, §8.4, D094)", () => {
  it("lists verify and not integrate until the rebased candidate has a judgment that names it", () => {
    const m = world();
    attempt(m, "e1", "ss:0");
    expect(rows(m)).toEqual(["verify node:dag:root@1/n:e#slot:test"]);
    record(m, judgment("j:1", { attempt: "at:e1" }));
    expect(rows(m)).toEqual(["integrate node:dag:root@1/n:e"]);

    // another node integrates: the head moves, `at:e1` can never integrate, and the rebased `at:e2` completes
    moveHead(m, "ss:b2");
    attempt(m, "e2", "ss:b2");
    expect(rows(m)).toEqual(["verify node:dag:root@1/n:e#slot:test"]);
    expect(verdictOf(m, integrateOf("e1"))).toBe("reject:stale_base");
    expect(verdictOf(m, integrateOf("e2"))).toBe("reject:missing_required_slot");

    record(m, judgment("j:2", { attempt: "at:e2" }));
    expect(rows(m)).toEqual(["integrate node:dag:root@1/n:e"]);
    expect(verdictOf(m, integrateOf("e2"))).toBe("accept");
  });

  it("a judgment that names no attempt supports a commit and never an integrate; any verdict covers the attempt in the verify row", () => {
    const m = world();
    attempt(m, "e1", "ss:0");
    record(m, judgment("j:1"));
    expect(verdictOf(m, integrateOf("e1"))).toBe("reject:missing_required_slot");
    expect(rows(m)).toEqual(["verify node:dag:root@1/n:e#slot:test"]);
    record(m, judgment("j:2", { attempt: "at:e1", verdict: "reject" }));
    expect(rows(m)).toEqual([]); // the reject names the attempt: covered, and the aggregate is reject, which is not the `integrate` row's `accept`
  });

  it("an attempt that is not integrable never asks for verification: stale base, a write outside the target, an old epoch, no candidate", () => {
    const m = world();
    attempt(m, "e1", "ss:other");
    attempt(m, "e2", "ss:0", ["g.ts"]);
    attempt(m, "e3", "ss:0");
    m.agents.set("ag:e3", { ...m.agents.get("ag:e3")!, epoch: 1 });
    attempt(m, "e4", "ss:0");
    m.attempts.set("at:e4", { ...m.attempts.get("at:e4")!, candidateSnapshot: undefined } as A);
    expect(rows(m)).toEqual([]);
  });

  it("a node that writes nothing is covered by any judgment on the slot (commit ignores attempt)", () => {
    const m = world();
    put(m, dagArt("dag:root", 2, [node("n:r", "sheet:r", [])]));
    put(m, sheetArt("sheet:r", [slot("slot:test", "deterministic", K_TEST)]));
    const r = { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:r" } as const;
    m.agents.set("ag:r", { id: "ag:r", role: "executor", children: [], assignment: { dag: { id: "dag:root", v: 2 }, node: "n:r", contract: { id: "sheet:r", v: 1 } }, reservation: "rs:r", epoch: 0, status: "returned", cancelRequested: false } as A);
    m.res.set("rs:r", { id: "rs:r", actor: "ag:r", purpose: "work", source: "parent", envelope: 10, held: 10, charged: 0, deadline: 100, state: "open" } as A);
    m.attempts.set("at:r", { id: "at:r", reservation: "rs:r", agent: "ag:r", node: { dag: { id: "dag:root", v: 2 }, node: "n:r" }, contract: { id: "sheet:r", v: 1 }, epoch: 0, outcome: "completed", outputRefs: [], observations: [], actual: 1, disposition: "work" } as A);
    expect(rows(m)).toEqual(["verify node:dag:root@2/n:r#slot:test"]);
    record(m, judgment("j:r", { subject: r, contract: { id: "sheet:r", v: 1 }, attempt: undefined }));
    expect(rows(m)).toEqual(["integrate node:dag:root@2/n:r"]);
  });
});

describe("§8.2 integrate: every required slot has an applicable accept that names the attempt", () => {
  const slots = [slot("slot:test", "deterministic", K_TEST), slot("slot:human", "human", K_HUMAN)];
  const human = (id: string, over: A = {}): A => judgment(id, { slot: "slot:human", assessor: { kind: "external", source: "human", id: "root" }, assessorKey: K_HUMAN, qualification: "q:h", ...over });

  it("is missing_required_slot when one slot names another attempt; the aggregate reasons keep their order and come first", () => {
    const m = world(slots);
    attempt(m, "e1", "ss:0");
    record(m, judgment("j:1", { attempt: "at:e1" }));
    expect(verdictOf(m, integrateOf("e1"))).toBe("reject:missing_required_slot"); // aggregate: slot:human missing
    record(m, human("j:2", { attempt: "at:other" }));
    expect(verdictOf(m, integrateOf("e1"))).toBe("reject:missing_required_slot"); // aggregate accept, binding fails
    record(m, human("j:3", { verdict: "uncertain", attempt: "at:e1" }));
    expect(verdictOf(m, integrateOf("e1"))).toBe("reject:required_uncertain"); // the aggregate's own reason, not the binding
  });

  it("a reject names an attempt but vetoes them all: the step is accepted and records the rejection, no binding check (D049)", () => {
    const m = world(slots);
    attempt(m, "e1", "ss:0");
    record(m, judgment("j:1", { attempt: "at:e1" }));
    record(m, human("j:2", { attempt: "at:e1" }));
    record(m, human("j:3", { verdict: "reject", attempt: "at:elsewhere-but-recorded" }));
    expect(verdictOf(m, integrateOf("e1"))).toBe("accept");
  });

  it("the basis cites, per required slot, the smallest-ID applicable accept that names the attempt", () => {
    const m = world(slots);
    attempt(m, "e1", "ss:0");
    record(m, judgment("j:b", { attempt: "at:e1" }));
    record(m, judgment("j:a", { attempt: "at:e1" }));
    record(m, judgment("j:0", { attempt: "at:stale" })); // smaller ID, wrong attempt: not cited
    record(m, human("j:z", { attempt: "at:e1" }));
    record(m, human("j:y", { attempt: "at:e1", qualification: "q:t" })); // not applicable (qualification of another key): not cited
    const o = new Oracle();
    Object.assign(o.m, m);
    const e = integrateOf("e1");
    const p = o.feed(e);
    expect(p.verdict).toBe("accept");
    expect(o.m.standing.get("node:dag:root@1/n:e")?.basis?.judgments).toEqual({ "slot:test": "j:a", "slot:human": "j:z" });
    expect(o.m.standing.get("node:dag:root@1/n:e")?.basis?.qualifications).toEqual(["q:t", "q:h"]);
  });
});

describe("§8.1 rule 8: a judgment's attempt must exist in the pre-state, in every event that carries a judgment", () => {
  const rj = (attempt: unknown): Event => ev("ev:rj", "recordJudgment", { kind: "verifier", id: "vitest", key: K_TEST }, { judgment: judgment("j:new", { attempt }) });
  it("recordJudgment: unknown_ref for a missing attempt, malformed_payload for a value that is not an `at:` ID, accepted for an existing one", () => {
    const m = world();
    attempt(m, "e1", "ss:0");
    expect(verdictOf(m, rj("at:nope"))).toBe("reject:unknown_ref");
    expect(verdictOf(m, rj("e1"))).toBe("reject:malformed_payload");
    expect(verdictOf(m, rj(7))).toBe("reject:malformed_payload");
    expect(verdictOf(m, rj("at:e1"))).toBe("accept");
    expect(verdictOf(m, rj(undefined))).toBe("accept");
  });

  it("a reviewer's submitReturn: the attempt the same event creates does not exist yet", () => {
    const m = world();
    attempt(m, "e1", "ss:0");
    const target = NODE_E;
    m.agents.set("ag:r", { id: "ag:r", role: "reviewer", parent: "ag:p", children: [], assignment: { dag: DAG1, node: "n:e", contract: SHEET_E }, reviews: { target, key: K_REVIEW }, reservation: "rs:r", epoch: 0, status: "running", cancelRequested: false } as A);
    m.res.set("rs:r", { id: "rs:r", actor: "ag:r", purpose: "review", source: "reserve", envelope: 10, held: 10, charged: 0, deadline: 100, state: "open" } as A);
    const rev = (attemptNamed: string): Event => ev("ev:sr", "submitReturn", { kind: "agent", agent: "ag:r", epoch: 0 }, {
      reservation: "rs:r", attempt: "at:r", outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: 1,
      judgments: [judgment("j:rev", { slot: "slot:test", assessor: { kind: "agent", agent: "ag:r" }, assessorKey: K_REVIEW, qualification: undefined, attempt: attemptNamed })],
    });
    expect(verdictOf(m, rev("at:r"))).toBe("reject:unknown_ref");
    expect(verdictOf(m, rev("at:e1"))).toBe("accept");
  });

  it("a human's submitFeedback answer", () => {
    const m = world();
    attempt(m, "e1", "ss:0");
    m.items.set("rq:1", { id: "rq:1", status: "blocked", due: 1, evidence: [], questions: [{ id: "qn:1", status: "open" }] } as A);
    const fb = (attemptNamed: string): Event => ev("ev:fb", "submitFeedback", { kind: "root" }, {
      review: "rq:1", answers: [{ question: "qn:1", judgment: judgment("j:h", { slot: "slot:human", assessor: { kind: "external", source: "human", id: "root" }, assessorKey: K_HUMAN, attempt: attemptNamed }) }],
    });
    expect(verdictOf(m, fb("at:nope"))).toBe("reject:unknown_ref");
    expect(verdictOf(m, fb("at:e1"))).toBe("accept");
  });
});

describe("§8.1 rule 7, `yield` and `ackSteering` (D095)", () => {
  const sender = (m: M, status: string): void => {
    m.agents.set("ag:x", { id: "ag:x", role: "executor", parent: "ag:p", children: [], assignment: { dag: DAG1, node: "n:e", contract: SHEET_E }, reservation: "rs:x", epoch: 0, status, cancelRequested: false } as A);
    m.mail.set("ag:x", [{ id: "m:s", to: "ag:x", from: "ag:p", kind: "steer", refs: [], event: "ev:0", delivered: false } as A]);
  };
  const as = (kind: string, payload: A): Event => ev("ev:x", kind, { kind: "agent", agent: "ag:x", epoch: 0 }, payload);
  it("a queued or waiting sender is agent_not_active in every agent-authored kind, a running one acts", () => {
    for (const status of ["queued", "waiting"]) {
      const m = world();
      sender(m, status);
      expect(verdictOf(m, as("ackSteering", { message: "m:s" })), status).toBe("reject:agent_not_active");
      expect(verdictOf(m, as("yield", { awaiting: "messages" })), status).toBe("reject:agent_not_active");
      expect(verdictOf(m, as("reportDivergence", { finding: {} })), status).toBe("reject:agent_not_active");
    }
    const m = world();
    sender(m, "running");
    expect(verdictOf(m, as("ackSteering", { message: "m:s" }))).toBe("accept");
    expect(verdictOf(m, as("yield", { awaiting: "messages" }))).toBe("accept"); // an undelivered message
  });
  it("a running sender with nothing to wait for is refused by `yield` itself", () => {
    const m = world();
    sender(m, "running");
    m.mail.set("ag:x", []);
    expect(verdictOf(m, as("yield", { awaiting: "children" }))).toBe("reject:invalid_lifecycle");
  });
});

describe("I13.4 (§6, D096): a produced workspace version of the plan, delegated DAGs followed transitively, any revision of one", () => {
  /** dag:root@1 and @2 (@2 delegates to dag:kid); dag:kid@1 delegates to dag:grand, dag:kid@2 does not; dag:other is not delegated. */
  function plan(): M {
    const m = world();
    // D100: the oracle now asks whether a DAG's target Spec is current, so the hand-built world holds the Spec every real state has
    put(m, { id: "spec:root", v: 1, kind: "spec", dependsOn: [], content: { selected: {}, assumptions: [] } });
    put(m, dagArt("dag:root", 2, [node("n:e", "sheet:e", ["f.ts"]), node("n:p", "sheet:p", [], "dag:kid")]));
    put(m, dagArt("dag:kid", 1, [node("n:q", "sheet:q", ["f.ts"], "dag:grand")], "sheet:kid", "ws:kid"));
    put(m, dagArt("dag:kid", 2, [node("n:q2", "sheet:q", ["f.ts"])], "sheet:kid", "ws:kid"));
    put(m, dagArt("dag:grand", 1, [node("n:g", "sheet:g", ["f.ts"])], "sheet:grand", "ws:grand"));
    put(m, dagArt("dag:other", 1, [node("n:o", "sheet:o", ["f.ts"])], "sheet:other", "ws:other"));
    put(m, sheetArt("sheet:dag", [slot("slot:human", "human", K_HUMAN)]));
    for (const ws of ["ws:kid", "ws:grand", "ws:other"]) put(m, { id: ws, v: 1, kind: "workspace", dependsOn: [], content: { head: "ss:0" } });
    return m;
  }
  const integrated = (m: M, id: string, dag: A, nodeId: string, ws: string, k: number): void => {
    m.integrations.set(id, { id, workspace: ws, node: { dag, node: nodeId }, attempt: "at:x", base: "ss:0", candidate: "ss:1", resultVersion: k } as A);
  };
  const D2 = { kind: "artifact", ref: { id: "dag:root", v: 2 } } as const;
  const verdictWith = (m: M, evidence: A[]): boolean => {
    for (const j of [...m.judgments.keys()]) m.judgments.delete(j);
    record(m, judgment("j:dag", { subject: D2, contract: { id: "sheet:dag", v: 1 }, slot: "slot:human", assessor: { kind: "external", source: "human", id: "root" }, assessorKey: K_HUMAN, qualification: "q:h", evidence }));
    return hasIndependentAccept(m, D2, aggregate(m, D2, "sheet:dag"));
  };

  it("counts an integration of a node of the accepted revision, and nothing the seed head or another revision of the same DAG made", () => {
    const m = plan();
    integrated(m, "ig:old", { id: "dag:root", v: 1 }, "n:e", "ws:root", 2);
    integrated(m, "ig:now", { id: "dag:root", v: 2 }, "n:e", "ws:root", 3);
    expect(verdictWith(m, [{ id: "ws:root", v: 1 }])).toBe(false);
    expect(verdictWith(m, [{ id: "ws:root", v: 2 }])).toBe(false); // d@1's integration is not d@2's
    expect(verdictWith(m, [{ id: "ws:root", v: 3 }])).toBe(true);
    expect(verdictWith(m, [{ id: "art:x", v: 1 }])).toBe(false);
    expect(verdictWith(m, [{ id: "ws:root", v: 2 }, { id: "ws:root", v: 3 }])).toBe(true);
  });

  it("follows childDag transitively and counts any revision of a delegated DAG, even one the latest revision no longer delegates through", () => {
    const m = plan();
    integrated(m, "ig:kid1", { id: "dag:kid", v: 1 }, "n:q", "ws:kid", 2);
    integrated(m, "ig:grand", { id: "dag:grand", v: 1 }, "n:g", "ws:grand", 2);
    integrated(m, "ig:other", { id: "dag:other", v: 1 }, "n:o", "ws:other", 2);
    expect(verdictWith(m, [{ id: "ws:kid", v: 2 }])).toBe(true);
    expect(verdictWith(m, [{ id: "ws:grand", v: 2 }])).toBe(true); // reached through dag:kid@1, an older revision
    expect(verdictWith(m, [{ id: "ws:other", v: 2 }])).toBe(false); // nothing delegates to it
    expect(verdictWith(m, [{ id: "ws:kid", v: 1 }])).toBe(false); // version 1 is the seed head
  });

  it("a DAG's basis pins an accept with produced evidence even when it is not the smallest-ID accept of its slot", () => {
    const m = plan();
    integrated(m, "ig:now", { id: "dag:root", v: 2 }, "n:e", "ws:root", 3);
    const human = (id: string, evidence: A[]): A => judgment(id, { subject: D2, contract: { id: "sheet:dag", v: 1 }, slot: "slot:human", assessor: { kind: "external", source: "human", id: "root" }, assessorKey: K_HUMAN, qualification: "q:h", evidence });
    record(m, human("j:a", [{ id: "ws:root", v: 1 }]));
    record(m, human("j:b", [{ id: "ws:root", v: 3 }]));
    const o = new Oracle();
    Object.assign(o.m, m);
    const p = o.feed(ev("ev:commit", "commit", { kind: "controller" }, { subject: D2, sheet: "sheet:dag" }));
    expect(p.verdict).toBe("accept");
    expect(o.m.standing.get("artifact:dag:root@2")?.basis?.judgments).toEqual({ "slot:human": "j:b" });
  });

  it("the halt frontier lists the DAG's integrate row only with produced evidence", () => {
    const m = plan();
    integrated(m, "ig:now", { id: "dag:root", v: 2 }, "n:e", "ws:root", 3);
    verdictWith(m, [{ id: "ws:root", v: 1 }]);
    expect(rows(m)).toEqual([]);
    verdictWith(m, [{ id: "ws:root", v: 3 }]);
    expect(rows(m)).toEqual(["integrate artifact:dag:root@2"]);
  });
});

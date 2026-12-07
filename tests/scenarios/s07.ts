// S07 Trust (parent T09). A qualified mock reviewer (codex) accepts n:impl; the root DAG is accepted; an independent counterexample,
// reproduced by the test runner and committed, later contradicts the review, and the root revokes q:codex while n:doc's executor is
// still running. Exactly the subjects whose basis uses q:codex go stale; evidence is retained; n:doc is unaffected; the DAG aggregate
// stays accepted. Every restoration path is refused, and re-verification in a new revision blocks on the revoked slot until a human
// acts. Variant `b` shows the veto channels the D061 guard does not cover: a reviewer's late reject (in `submitReturn`) and a human's
// late reject (in `submitFeedback`) both land on accepted subjects, and I04.3 flags the result. Variant `c` has the orchestrator widen
// the revoked slot to an alternative key: the reducer refuses it, the oracle would accept it.
import type { EventOf, Judgment, OtherArtifact, Ref, ResultsArtifact, State, Subject, VerifierSlot } from "../../contract/index.js";
import { haltReasonHolds } from "../../contract/invariants.js";
import { deriveFrontier } from "../../core/step.js";
import { A, ROOT, type Run, type ScenarioDef, artifactSubject, nodeSubject } from "./dsl.js";
import { KEY, SLOT, buildSeed } from "./seed.js";

const NEON = { kind: "agent", agent: "ag:neon", role: "orchestrator" } as const;
/** An optional slot a different key (the human's) may fill: it can never change the aggregate. */
const SECOND: VerifierSlot = { id: "slot:second", required: false, kind: "human", accepts: [KEY.human] };
/** An alternative semantic reviewer key the policy does not list and no slot accepts. */
const ALT = { assessor: "claude-review", version: 1, scopeTag: "review" } as const;

const IMPL_SHEET = { id: "sheet:impl", v: 1 } as const, DOC_SHEET = { id: "sheet:doc", v: 1 } as const, AUDIT_SHEET = { id: "sheet:audit", v: 1 } as const;
const ROOT_SHEET = { id: "sheet:root", v: 1 } as const;
const ws = (v: number): Ref => ({ id: "ws:root", v });
const notes = { id: "art:impl-notes", v: 1 } as const, cx = { id: "art:counterexample", v: 1 } as const;
const impl = (v: number) => nodeSubject(v, "n:impl");
const dag1 = artifactSubject("dag:root", 1);

const seed = () => buildSeed({
  nodes: [
    { id: "n:impl", slots: [SLOT.test, SLOT.review, SECOND], writes: ["src/impl"], compute: 30 },
    { id: "n:doc", slots: [SLOT.test], writes: ["docs"], compute: 20 },
    { id: "n:audit", slots: [SLOT.test], output: "artifact", compute: 10 },
  ],
  checkpoints: [{ id: "cp:impl", nodes: ["n:impl"], gates: [], criteria: ["c:root"] }],
});

const art = (id: OtherArtifact["id"], agent: `ag:${string}`, ref: `tok:${string}`): OtherArtifact => ({
  id, v: 1, kind: "other", realizes: { id: "i:root", v: 1 }, represents: [], dependsOn: [], fidelity: ref, authoredBy: { kind: "agent", agent, role: "executor" }, content: { ref },
});

const valid = (s: State, key: string): boolean => { const st = s.standing[key as keyof State["standing"]]; return st?.tier === "accepted" && st.invalid === undefined; };
/** Valid accepted subjects whose basis uses `q`, directly or through a basis judgment. */
const usesQual = (s: State, q: string): string[] => Object.entries(s.standing).filter(([, st]) =>
  st.tier === "accepted" && st.invalid === undefined && st.basis !== undefined &&
  (st.basis.qualifications.includes(q as never) || Object.values(st.basis.judgments).some((j) => s.judgments[j]?.qualification === q))).map(([k]) => k);
const staleBy = (s: State, kind: string): string[] => Object.entries(s.standing).filter(([, st]) => st.invalid?.cause.kind === kind).map(([k]) => k);

/** n:impl executed, test-verified, reviewed by codex and integrated in dag:root@1; the human accepts dag:root@1 on ws:root@2. */
function implAccepted(r: Run, during?: () => void): void {
  r.dispatch("ag:neon", { mark: "dispatchNeon" });
  r.spawn("ag:neon", { child: "ag:impl", role: "executor", node: "n:impl", res: "rs:impl", env: 20, base: "ss:0" }, { mark: "spawn-impl" });
  r.dispatch("ag:impl", { mark: "dispatch-impl" });
  r.ret("ag:impl", {
    res: "rs:impl", attempt: "at:impl", outputs: [notes], obs: [notes], actual: 8, artifacts: [art(notes.id, "ag:impl", "tok:impl-notes")],
    snapshot: { id: "ss:impl", workspace: "ws:root", parent: "ss:0", writeSet: ["src/impl"], fingerprint: "f-impl", attempt: "at:impl" },
  }, { mark: "return-impl" });
  r.verify(impl(1), IMPL_SHEET, "accept", [notes], { mark: "verify-impl" });
  r.settle("rs:impl", { mark: "settle-impl" });
  r.spawn("ag:neon", { child: "ag:codex", role: "reviewer", node: "n:impl", res: "rs:codex", env: 3, purpose: "review", base: "ss:0", reviews: { agent: "ag:impl", target: impl(1), key: KEY.codex } }, { mark: "spawn-codex" });
  r.dispatch("ag:codex", { mark: "dispatch-codex" });
  r.ret("ag:codex", { res: "rs:codex", attempt: "at:codex", actual: 2, judgments: [r.review("ag:codex", impl(1), IMPL_SHEET, "accept", [notes])] }, { mark: "return-codex" });
  r.settle("rs:codex", { mark: "settle-codex" });
  r.integrate({ dag: { id: "dag:root", v: 1 }, node: "n:impl" }, "at:impl", "sheet:impl", { mark: "integrate-impl" });
  during?.();
  r.human(dag1, ROOT_SHEET, "slot:human", "accept", [ws(2)], { mark: "judgeDag1" });
  r.commit(dag1, "sheet:root", { mark: "commitDag1" });
}

// ------------------------------------------------------------------ S07: revoke while n:doc runs, stale, refuse restoration, block

const main: ScenarioDef = {
  id: "S07", title: "Trust: revocation while another task runs", feasible: true, maxEvents: 90,
  designated: { kind: "blocked", reason: "blocked_on_human" },
  // Unaffected by the revocation: n:doc's later acceptance and the committed counterexample; dag@1 survives as history.
  required: ["node:dag:root@1/n:doc", "artifact:art:counterexample@1", "artifact:dag:root@1"].map((subject) => ({ kind: "accepted", subject }) as const),
  expected: "n:impl (test + codex review + an optional human-key slot) is accepted by `integrate` on the codex reviewer's accept; n:doc (test only) is spawned on the new head and is still running when the human accepts dag:root@1 on ws:root@2. An audit node commits a counterexample artifact that the test runner reproduces, and the root revokes q:codex citing that accepted artifact and the test runner's accept (neither by the codex key). Exactly n:impl@1 (the one subject whose basis uses q:codex) goes stale with cause `revocation`; judgments, attempts, snapshots and the old head are kept; the DAG aggregate and `root_accepted` still hold. n:doc then integrates (unaffected) on top of the stale node's snapshot. Restoration is refused: integrate or commit of n:impl@1 (`invalid_lifecycle`), and late rejects by the human on the DAG and by the test runner on n:doc (`invalid_lifecycle`, D061). The replan dag:root@2 re-runs n:impl; a codex reviewer is still spawnable, but its accept is unqualified, the human's key on slot:review is inapplicable and the human's optional accept restores nothing, so integrate is `required_unqualified`. The orchestrator asks, returns blocked, and the run halts `blocked_on_human`. Infeasible without a human (requalify codex or refine sheet:impl), so `feasible` is false.",
  seed,
  script: (r) => {
    implAccepted(r, () => {
      r.spawn("ag:neon", { child: "ag:doc", role: "executor", node: "n:doc", res: "rs:doc", env: 20, base: "ss:impl" }, { mark: "spawn-doc" });
      r.dispatch("ag:doc", { mark: "dispatch-doc" });
    });
    r.measure("root_accepted holds right after the DAG commit while n:doc's executor runs", haltReasonHolds(r.state, "root_accepted") ? 1 : 0);

    // The contradiction: an audit executor returns a counterexample the codex review missed; the test runner reproduces it; it is committed.
    r.spawn("ag:neon", { child: "ag:audit", role: "executor", node: "n:audit", res: "rs:audit", env: 10, base: "ss:impl" }, { mark: "spawn-audit" });
    r.dispatch("ag:audit", { mark: "dispatch-audit" });
    r.ret("ag:audit", { res: "rs:audit", attempt: "at:audit", outputs: [cx], obs: [cx], actual: 4, artifacts: [art(cx.id, "ag:audit", "tok:impl-fails-on-empty-input")] }, { mark: "return-audit" });
    r.verify(nodeSubject(1, "n:audit"), AUDIT_SHEET, "accept", [cx], { mark: "verify-audit" });
    const repro = r.verify(artifactSubject(cx.id, 1), AUDIT_SHEET, "accept", [cx], { mark: "verify-cx" });
    const reproId = (repro.event as EventOf<"recordJudgment">).payload.judgment.id;
    r.settle("rs:audit", { mark: "settle-audit" });
    r.commit(nodeSubject(1, "n:audit"), "sheet:audit", { mark: "commit-audit" });
    r.commit(artifactSubject(cx.id, 1), "sheet:audit", { mark: "commit-cx" });

    const pre = r.state;
    const codexBasis = usesQual(pre, "q:codex");
    r.send("revoke", ROOT, { revocation: { id: "rv:codex", qualification: "q:codex", evidence: [cx], judgments: [reproId] } }, { mark: "revoke" });
    const post = r.state;
    const stale = staleBy(post, "revocation");
    r.measure("subjects whose basis used q:codex before the revoke", codexBasis.join(",") || "none");
    r.measure("subjects stale with cause revocation", stale.join(",") || "none");
    r.measure("revocation-stale set equals the q:codex-basis set", stale.length === codexBasis.length && stale.every((k) => codexBasis.includes(k)) ? 1 : 0);
    r.measure("judgments / attempts / snapshots retained across the revoke", `${Object.keys(post.judgments).length}/${Object.keys(pre.judgments).length}, ${Object.keys(post.attempts).length}/${Object.keys(pre.attempts).length}, ${Object.keys(post.snapshots).length}/${Object.keys(pre.snapshots).length}`);
    r.measure("ws:root@2 head after the revoke (n:impl's snapshot, not rolled back)", post.artifacts.workspace["ws:root"]?.[1]?.content.head ?? "none");
    r.measure("dag@1 valid accepted while n:impl@1 is stale", valid(post, "artifact:dag:root@1") && post.standing["node:dag:root@1/n:impl"]?.invalid?.kind === "stale" ? 1 : 0);
    r.measure("root_accepted holds after the revoke", haltReasonHolds(post, "root_accepted") ? 1 : 0);
    r.measure("n:doc's executor still active at the revoke", post.agents["ag:doc"]?.status ?? "none");

    // n:doc finishes after the revocation: its acceptance uses only q:vitest, and it lands on top of the stale node's snapshot.
    r.ret("ag:doc", {
      res: "rs:doc", attempt: "at:doc", outputs: [{ id: "art:doc-notes", v: 1 }], obs: [{ id: "art:doc-notes", v: 1 }], actual: 5, artifacts: [art("art:doc-notes", "ag:doc", "tok:docs")],
      snapshot: { id: "ss:doc", workspace: "ws:root", parent: "ss:impl", writeSet: ["docs"], fingerprint: "f-doc", attempt: "at:doc" },
    }, { mark: "return-doc" });
    r.verify(nodeSubject(1, "n:doc"), DOC_SHEET, "accept", [{ id: "art:doc-notes", v: 1 }], { mark: "verify-doc" });
    r.settle("rs:doc", { mark: "settle-doc" });
    r.integrate({ dag: { id: "dag:root", v: 1 }, node: "n:doc" }, "at:doc", "sheet:doc", { mark: "integrate-doc" });
    const doc = r.state.standing["node:dag:root@1/n:doc"];
    r.measure("n:doc@1 accepted after the revoke, basis qualifications", doc?.tier === "accepted" && doc.invalid === undefined ? (doc.basis?.qualifications.join(",") ?? "") : "not accepted");
    const head = r.state.artifacts.workspace["ws:root"]?.at(-1)?.content.head;
    r.measure("current head and its parent", `${head ?? "none"} <- ${head ? (r.state.snapshots[head]?.parent ?? "none") : "none"}`);

    // Restoration paths, each refused.
    r.integrate({ dag: { id: "dag:root", v: 1 }, node: "n:impl" }, "at:impl", "sheet:impl", { mark: "restoreIntegrate", expect: "invalid_lifecycle" });
    r.commit(impl(1), "sheet:impl", { mark: "restoreCommit", expect: "invalid_lifecycle" });
    r.human(dag1, ROOT_SHEET, "slot:human", "reject", [cx], { mark: "lateRejectDag", expect: "invalid_lifecycle" });
    r.verify(nodeSubject(1, "n:doc"), DOC_SHEET, "reject", [cx], { mark: "lateRejectDoc", expect: "invalid_lifecycle" });

    // Re-verification: a new revision, same node IDs and sheets.
    const cur = r.state.artifacts.dag["dag:root"]!.at(-1)!;
    r.send("proposePlan", A("ag:neon"), { dag: { ...cur, v: cur.v + 1, previous: { id: "dag:root", v: cur.v }, authoredBy: NEON }, results: [], evidence: [cx], reason: "unqualified" }, { mark: "replan2" });
    r.spawn("ag:neon", { child: "ag:impl2", role: "executor", node: "n:impl", res: "rs:impl2", env: 20, base: "ss:doc" }, { mark: "spawn-impl2" });
    r.dispatch("ag:impl2", { mark: "dispatch-impl2" });
    r.ret("ag:impl2", {
      res: "rs:impl2", attempt: "at:impl2", outputs: [{ id: "art:impl-notes2", v: 1 }], obs: [{ id: "art:impl-notes2", v: 1 }], actual: 8, artifacts: [art("art:impl-notes2", "ag:impl2", "tok:impl-notes")],
      snapshot: { id: "ss:impl2", workspace: "ws:root", parent: "ss:doc", writeSet: ["src/impl"], fingerprint: "f-impl", attempt: "at:impl2" },
    }, { mark: "return-impl2" });
    r.verify(impl(2), IMPL_SHEET, "accept", [{ id: "art:impl-notes2", v: 1 }], { mark: "verify-impl2" });
    r.settle("rs:impl2", { mark: "settle-impl2" });
    // requestSpawn checks only that the key is listed for reviewers, not that its qualification is unrevoked.
    r.spawn("ag:neon", { child: "ag:codex2", role: "reviewer", node: "n:impl", res: "rs:codex2", env: 3, purpose: "review", base: "ss:doc", reviews: { agent: "ag:impl2", target: impl(2), key: KEY.codex } }, { mark: "spawn-codex2" });
    r.dispatch("ag:codex2", { mark: "dispatch-codex2" });
    r.ret("ag:codex2", { res: "rs:codex2", attempt: "at:codex2", actual: 2, judgments: [r.review("ag:codex2", impl(2), IMPL_SHEET, "accept", [{ id: "art:impl-notes2", v: 1 }])] }, { mark: "return-codex2" });
    r.settle("rs:codex2", { mark: "settle-codex2" });
    r.human(impl(2), IMPL_SHEET, "slot:review", "accept", [{ id: "art:impl-notes2", v: 1 }], { mark: "altKeyReview" });
    r.human(impl(2), IMPL_SHEET, "slot:second", "accept", [{ id: "art:impl-notes2", v: 1 }], { mark: "optionalAccept" });
    r.integrate({ dag: { id: "dag:root", v: 2 }, node: "n:impl" }, "at:impl2", "sheet:impl", { mark: "integrate-impl2", expect: "required_unqualified" });

    // Block honestly: answer the review row with a question, return blocked, settle, halt.
    r.send("raiseQuestion", A("ag:neon"), {
      review: "rq:dag:root@2/cp:impl",
      question: { id: "qn:requalify", target: impl(2), alternatives: [cx, IMPL_SHEET], status: "open" },
    }, { mark: "ask" });
    r.ret("ag:neon", { res: "rs:neon", attempt: "at:neon", outcome: "blocked", actual: 6 }, { mark: "returnNeon" });
    r.settle("rs:neon", { mark: "settleNeon" });
    r.send("halt", { kind: "controller" }, { reason: "blocked_on_human" }, { mark: "halt" });

    const fin = r.state;
    r.measure("judgments recorded on n:impl@2 slot:review / slot:second (none applicable to slot:review)", `${Object.values(fin.judgments).filter((j) => j.subject.kind === "node" && j.subject.dag.v === 2 && j.slot === "slot:review").length} / ${Object.values(fin.judgments).filter((j) => j.subject.kind === "node" && j.subject.dag.v === 2 && j.slot === "slot:second").length}`);
    r.measure("root-only frontier rows left for the human", deriveFrontier(fin).filter((c) => c.id.startsWith("cand:refine:") || c.id.startsWith("cand:qualify:") || c.id.startsWith("cand:ask_human:")).map((c) => c.id).join(" ") || "none");
    r.measure("dag@1 still valid accepted at the end (history), latest is dag@2", valid(fin, "artifact:dag:root@1") ? 1 : 0);
    r.measure("re-acceptances forced: replans / new artifact versions (refine)", `${fin.log.filter((e) => e.disposition.kind === "accepted" && e.event.kind === "proposePlan").length} / ${fin.log.filter((e) => e.disposition.kind === "accepted" && e.event.kind === "refine").length}`);
    r.note("The DAG aggregate was accepted while n:doc was still running, and `halt root_accepted` held then: the halt row reads only the root DAG's standing, so a root_accepted halt can cut off active work.");
    r.note("After the revoke, dag@1 stays valid accepted and `root_accepted` still holds while n:impl@1, whose only semantic review is now untrusted, is stale: the aggregate basis never cites node standing (contract §18). A `halt root_accepted` at that point would claim a finished root whose code includes a node nobody trusted any more. The replan is what takes the claim away: once dag@2 is the latest version, root_accepted is false.");
    r.note("Nothing rolls back on revocation: the stale node's snapshot ss:impl stays the parent of every later head (n:doc integrated on top of it, and the replan's n:impl@2 on top of that).");
    r.note("The block needs the human: a codex reviewer is still spawnable and spends reserve but its accept is unqualified, the human's key on slot:review is inapplicable, and the applicable optional accept never changes the aggregate.");
  },
  paths: [
    { name: "codex accept to DAG accept", marks: ["return-codex", "integrate-impl", "judgeDag1", "commitDag1"] },
    { name: "contradiction to revocation", marks: ["return-audit", "verify-cx", "commit-cx", "revoke"] },
    { name: "unaffected task finishes", marks: ["dispatch-doc", "revoke", "return-doc", "verify-doc", "integrate-doc"] },
    { name: "restoration refused", marks: ["restoreIntegrate", "restoreCommit", "lateRejectDag", "lateRejectDoc"] },
    { name: "re-verify, block on the human", marks: ["replan2", "verify-impl2", "return-codex2", "altKeyReview", "optionalAccept", "integrate-impl2", "ask", "halt"] },
  ],
  negatives: [
    { name: "skip the codex reviewer's return: the first integrate is refused", drop: ["return-codex"], gate: "integrate-impl", reason: "missing_required_slot" },
    { name: "the test runner never judges n:doc after the revoke: its integrate is refused and its runVerifier stays pending", drop: ["verify-doc", "lateRejectDoc"], gate: "integrate-doc", reason: "missing_required_slot" },
    { name: "skip the test runner on n:impl@2: integrate is refused as missing (missing outranks unqualified) and its runVerifier stays pending", drop: ["verify-impl2"], gate: "integrate-impl2", reason: "missing_required_slot" },
    { name: "skip the orchestrator's question: the blocked halt is refused", drop: ["ask"], gate: "halt", reason: "invalid_lifecycle" },
  ],
};

// ------------------------------------------------------------------ S07b: late vetoes through the unguarded channels

const lateReject = (r: Run, agent: `ag:${string}`, subject: Subject): Judgment => r.review(agent, subject, IMPL_SHEET, "reject", [notes]);

const veto: ScenarioDef = {
  id: "S07", variant: "b", title: "Trust: late vetoes outside recordJudgment", feasible: true, maxEvents: 40,
  designated: { kind: "accepted", subject: "artifact:dag:root@1" },
  expected: "n:impl is accepted on the codex reviewer's accept and dag:root@1 on the human's accept, as in S07. D061 forbids an applicable reject or uncertain on a required slot of a valid accepted subject (I04.3). v3.2 wrote the guard into `recordJudgment` only: a second codex reviewer's reject inside `submitReturn` and the human's reject inside `submitFeedback` were accepted and I04.3 flagged every later state (defect D080, found by this scenario). Since v3.3 all three channels refuse with `invalid_lifecycle`: the test runner's reject, the reviewer's whole return (the shell then `fail`s it) and the human's answer. The designated outcome (dag:root@1 accepted) is reached with 0 clause violations. This variant is the regression for D080.",
  seed,
  script: (r) => {
    implAccepted(r);
    r.verify(impl(1), IMPL_SHEET, "reject", [], { mark: "guardedReject", expect: "invalid_lifecycle" });
    r.spawn("ag:neon", { child: "ag:codex-late", role: "reviewer", node: "n:impl", res: "rs:codex-late", env: 3, purpose: "review", base: "ss:impl", reviews: { agent: "ag:impl", target: impl(1), key: KEY.codex } }, { mark: "spawnLate" });
    r.dispatch("ag:codex-late", { mark: "dispatchLate" });
    r.ret("ag:codex-late", { res: "rs:codex-late", attempt: "at:codex-late", actual: 2, judgments: [lateReject(r, "ag:codex-late", impl(1))] }, { mark: "lateReviewerReject", expect: "invalid_lifecycle" });
    r.send("fail", { kind: "controller" }, { reservation: "rs:codex-late", failure: "malformed_output" }, { mark: "failLate" }); // the refused return leaves the reviewer active: the shell fails it
    r.settle("rs:codex-late", { mark: "settleLate" });
    r.send("raiseQuestion", A("ag:neon"), { review: "rq:dag:root@1/cp:impl", question: { id: "qn:still-ok", target: dag1, alternatives: [ws(2)], status: "open" } }, { mark: "askDag" });
    r.send("submitFeedback", ROOT, { review: "rq:dag:root@1/cp:impl", answers: [{ question: "qn:still-ok", judgment: {
      id: "j:late-human", subject: dag1, contract: ROOT_SHEET, slot: "slot:human", assessor: { kind: "external", source: "human", id: "root" }, assessorKey: KEY.human,
      qualification: "q:human", verdict: "reject", evidence: [ws(2)], findings: [], reason: "tok:late-human-reject",
    } }] }, { mark: "lateHumanReject", expect: "invalid_lifecycle" });
    r.ret("ag:neon", { res: "rs:neon", attempt: "at:neon", actual: 4 }, { mark: "returnNeon" });
    r.settle("rs:neon", { mark: "settleNeon" });
    r.send("halt", { kind: "controller" }, { reason: "root_accepted" }, { mark: "halt" });
    r.measure("events with an I04.3 flag", r.violations.filter((v) => v.violations.some((x) => x.clause === "I04.3")).length);
    r.note("D080 regression: before v3.3 both late rejects were accepted (`lateReviewerReject`, `lateHumanReject`) and I04.3 flagged seven states. The guard now lives in one helper (`vetoesAccepted`) that `recordJudgment`, `submitReturn` and `submitFeedback` all call; the reviewer's refused return is closed with a shell `fail`.");
  },
  paths: [{ name: "accepted, then refused vetoes through all three channels", marks: ["integrate-impl", "commitDag1", "guardedReject", "lateReviewerReject", "failLate", "lateHumanReject", "halt"] }],
  negatives: [
    { name: "skip the human's judgment of dag@1: the commit is refused", drop: ["judgeDag1"], gate: "commitDag1", reason: "missing_required_slot" },
  ],
};

// ------------------------------------------------------------------ S07c: the orchestrator tries to widen the revoked slot

const widen: ScenarioDef = {
  id: "S07", variant: "c", title: "Trust: widening a revoked slot", feasible: true, maxEvents: 40,
  designated: { kind: "accepted", subject: "artifact:dag:root@1" },
  expected: "n:impl and dag:root@1 are accepted as in S07. The root revokes q:codex citing the accepted dag:root@1 and the human's accept of it (neither by the codex key), so n:impl@1 goes stale. The orchestrator then refines sheet:impl so that slot:review also accepts an alternative reviewer key, which would let a non-codex reviewer fill the revoked slot with no human. The reducer refuses it (`weakens_criteria`): a non-root revision keeps each required slot with the same ID, kind and exactly the same keys (I05.1). The oracle first predicted accept (defect D081, an oracle drift against the I05.1 definition, found by this scenario); it now agrees. Regression for D081.",
  seed,
  script: (r) => {
    implAccepted(r);
    const judged = r.marks["judgeDag1"] !== undefined ? (r.events[r.marks["judgeDag1"]] as EventOf<"recordJudgment">).payload.judgment.id : "j:missing";
    r.send("revoke", ROOT, { revocation: { id: "rv:codex", qualification: "q:codex", evidence: [{ id: "dag:root", v: 1 }], judgments: [judged] } }, { mark: "revoke" });
    const v1 = r.state.artifacts.results["sheet:impl"]![0]!;
    const wider: ResultsArtifact = { ...v1, v: 2, previous: IMPL_SHEET, authoredBy: NEON, content: { ...v1.content, slots: [SLOT.test, { ...SLOT.review, accepts: [KEY.codex, ALT] }, SECOND] } };
    r.send("refine", A("ag:neon"), { target: IMPL_SHEET, next: wider, evidence: [{ id: "dag:root", v: 1 }], reason: "unqualified" }, { mark: "widenSheet", expect: "weakens_criteria" });
    r.ret("ag:neon", { res: "rs:neon", attempt: "at:neon", actual: 4 }, { mark: "returnNeon" });
    r.settle("rs:neon", { mark: "settleNeon" });
    r.send("halt", { kind: "controller" }, { reason: "root_accepted" }, { mark: "halt" });
    r.measure("n:impl@1 invalid after the revoke", r.state.standing["node:dag:root@1/n:impl"]?.invalid?.cause.kind ?? "none");
    r.note("D081 regression: the oracle used to keep a required slot when only its ID stayed required; it now uses the I05.1 definition (same ID, kind and key list), as the reducer does. Under the old reading an orchestrator could replace a revoked slot's keys with no human.");
  },
  paths: [{ name: "revoke, then widen the slot", marks: ["integrate-impl", "commitDag1", "revoke", "widenSheet", "halt"] }],
  negatives: [
    { name: "skip the human's judgment of dag@1: the commit is refused", drop: ["judgeDag1"], gate: "commitDag1", reason: "missing_required_slot" },
  ],
};

export const scenario: readonly ScenarioDef[] = [main, veto, widen];

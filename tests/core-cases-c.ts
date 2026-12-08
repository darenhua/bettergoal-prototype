// Unit fixtures, part C: verification and trust (recordJudgment, commit, integrate, falsify, qualify, revoke) and halt.

import type { Event, State } from "../contract/index.js";
import { KEY, policy, seedEvent } from "./fixtures/world.js";
import { populatedState } from "./fixtures/states.js";
import { s01Witness } from "./fixtures/s01-witness.js";
import {
  A, CTL, CLOCK, ROOT, VER, andThen, ev, hjudge, judgment, node, notesAccepted, prefix, researchAccepted, rootAccepted, rows, spikeIntegrated, spikeReady, unseeded, type Case,
} from "./core-cases.js";
import { dagWithNodes, finding, sheetV2, spawn, altPlan } from "./core-cases-a.js";
import type { SeedEvent } from "../contract/index.js";

const neon = A("ag:neon");
const realizes = { id: "i:root", v: 1 } as const;
const F = { verify: "Verify / aggregate", integ: "Return / integrate", fal: "Falsify / invalidate", qual: "Qualify / revoke", halt: "Terminal", reuse: "Extract / reuse" };
const spikeNode = node(2, "n:spike");
const researchNode = node(2, "n:research");
const dagSubject = { kind: "artifact", ref: { id: "dag:root", v: 2 } } as const;
const seedWith = (over: Partial<SeedEvent["payload"]>): SeedEvent => ({ ...seedEvent, payload: { ...seedEvent.payload, ...over } });

/** The witness' first 13 events, with event `idx` (0-based) rewritten, then the research and notes commits. */
const ladder = (mut?: { idx: number; f: (e: Event) => Event }, accepted = true): State => {
  let s = unseeded();
  s01Witness.slice(0, 13).forEach((e, i) => { s = andThen(s, mut && mut.idx === i ? mut.f(e) : e); });
  if (!accepted) return s;
  const r = hjudge(s, researchNode, "sheet:research", "slot:human", "j:res-h"); s = andThen(s, r);
  s = andThen(s, ev(s, "commit", CTL, { subject: researchNode, sheet: "sheet:research" }));
  const notes = { kind: "artifact", ref: { id: "art:research-notes", v: 1 } } as const;
  s = andThen(s, hjudge(s, notes, "sheet:research", "slot:human", "j:notes-h"));
  return andThen(s, ev(s, "commit", CTL, { subject: notes, sheet: "sheet:research" }));
};
const withPref = (s: State, over: object = {}, verdict: "accept" | "reject" | "uncertain" = "accept"): State => andThen(s, hjudge(s, spikeNode, "sheet:spike", "slot:pref", "j:pref", { verdict, attempt: "at:spike", ...over }));
const integrateEv = (s: State, over: Record<string, unknown> = {}): Event =>
  ev(s, "integrate", CTL, { integration: "ig:t", workspace: "ws:root", node: { dag: { id: "dag:root", v: 2 }, node: "n:spike" }, attempt: "at:spike", sheet: "sheet:spike", ...over });
const commitEv = (s: State, subject: object, sheet: string): Event => ev(s, "commit", CTL, { subject, sheet });

const emptySheet = {
  id: "sheet:empty", v: 1, kind: "results", realizes, represents: [], dependsOn: [], fidelity: "tok:s", authoredBy: { kind: "agent", agent: "ag:neon", role: "orchestrator" },
  content: { scope: { dag: "dag:root", node: "n:empty" }, criteria: [], slots: [], evidence: [] },
} as const;
export const humanSheet = (id: string, n: string) => ({
  id, v: 1, kind: "results", realizes, represents: [], dependsOn: [], fidelity: "tok:s", authoredBy: { kind: "agent", agent: "ag:neon", role: "orchestrator" },
  content: { scope: { dag: "dag:root", node: n }, criteria: [], slots: [{ id: "slot:human", required: true, kind: "human", accepts: [KEY.human] }], evidence: [] },
});
/** dag:root@3: the v2 nodes plus extra nodes (with their new sheets); neon's own node is canonically identical, so it keeps running. */
const planV3 = (s: State, extra: object[], sheets: object[]): Event => {
  const v2 = (s.artifacts.dag["dag:root"] as unknown as readonly { content: { nodes: object[]; checkpoints: object[] } }[])[1]!;
  const dag = { ...(s.artifacts.dag["dag:root"]![1] as object), v: 3, previous: { id: "dag:root", v: 2 }, authoredBy: { kind: "agent", agent: "ag:neon", role: "orchestrator" }, content: { ...(s.artifacts.dag["dag:root"]![1]!.content as object), nodes: [...v2.content.nodes, ...extra] } };
  return ev(s, "proposePlan", neon, { dag, results: sheets, evidence: [], reason: "new_evidence" });
};
export const node3 = (id: string, over: object = {}) => ({ id, idea: realizes, target: { output: "artifact", allowedWrites: [] }, prerequisites: [], results: `sheet:${id.slice(2)}`, contract: { id: `sheet:${id.slice(2)}`, v: 1 }, budget: { compute: 5, deadline: 900 }, ...over });
export const withNode = (extraNode: object, sheet: object): State => { const s = prefix(13); return andThen(s, planV3(s, [extraNode], [sheet])); };

/** Two writers on one base: n:w2 returns a candidate based on ss:0 after n:spike moved the head. */
const staleBase = (): State => {
  let s = spikeIntegrated();
  s = andThen(s, planV3(s, [node3("n:w2", { target: { output: "workspace", allowedWrites: ["w2/x"] } })], [humanSheet("sheet:w2", "n:w2")]));
  s = andThen(s, spawn(s, { child: "ag:w2", reservation: "rs:w2", assignment: { dag: { id: "dag:root", v: 3 }, node: "n:w2", problem: { id: "p:root", v: 1 }, idea: realizes, contract: { id: "sheet:w2", v: 1 } }, baseSnapshot: "ss:0" }));
  s = andThen(s, ev(s, "dispatch", CTL, { agent: "ag:w2" }));
  s = andThen(s, ev(s, "submitReturn", A("ag:w2"), { reservation: "rs:w2", attempt: "at:w2", outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: 1, judgments: [],
    candidateSnapshot: { id: "ss:w2", workspace: "ws:root", parent: "ss:0", writeSet: ["w2/x"], fingerprint: "w2", attempt: "at:w2" } }));
  return andThen(s, hjudge(s, node(3, "n:w2"), "sheet:w2", "slot:human", "j:w2-h", { attempt: "at:w2" }));
};

/** G0 r4 N-C: the root refines sheet:spike to one human slot and judges under v2; the completed attempt stays under v1. */
export const refinedPastAttempt = (shape: "N-C" | "N-B"): State => {
  const s0 = spikeReady();
  const slots = shape === "N-C"
    ? [{ id: "slot:pref", required: true, kind: "human" as const, accepts: [KEY.human] }]
    : [{ id: "slot:test", required: true, kind: "deterministic" as const, accepts: [KEY.vitest] }, { id: "slot:human", required: true, kind: "human" as const, accepts: [KEY.human] }];
  const v2 = { ...sheetV2("sheet:spike", "root"), content: { scope: { dag: "dag:root", node: "n:spike" }, criteria: [], slots, evidence: [] } };
  let s = andThen(s0, ev(s0, "refine", ROOT, { target: { id: "sheet:spike", v: 1 }, next: v2, evidence: [], reason: "evidence_insufficient" }));
  const c2 = { id: "sheet:spike", v: 2 } as const;
  if (shape === "N-B") s = andThen(s, ev(s, "recordJudgment", VER, { judgment: judgment({ id: "j:test-v2", subject: spikeNode, contract: c2, slot: "slot:test", assessor: { kind: "external", source: "test-runner", id: "vitest" }, assessorKey: KEY.vitest, qualification: "q:vitest", attempt: "at:spike" }) }));
  return andThen(s, hjudge(s, spikeNode, "sheet:spike", shape === "N-C" ? "slot:pref" : "slot:human", "j:human-v2", { contract: c2, attempt: "at:spike" }));
};

/** A workspace-writing node that delegates to dag:alt, with a completed attempt, a candidate on the head and a human judgment. */
const writingDelegator = (): State => {
  let s = prefix(13);
  s = andThen(s, ev(s, "proposePlan", neon, { ...(altPlan() as object), evidence: [], reason: "new_evidence" }));
  s = andThen(s, planV3(s, [node3("n:wdel", { childDag: "dag:alt", target: { output: "workspace", allowedWrites: ["wdel/x"] } })], [humanSheet("sheet:wdel", "n:wdel")]));
  s = andThen(s, spawn(s, { child: "ag:wdel", reservation: "rs:wdel", assignment: { dag: { id: "dag:root", v: 3 }, node: "n:wdel", problem: { id: "p:root", v: 1 }, idea: realizes, contract: { id: "sheet:wdel", v: 1 } }, baseSnapshot: "ss:0" }));
  s = andThen(s, ev(s, "dispatch", CTL, { agent: "ag:wdel" }));
  s = andThen(s, ev(s, "submitReturn", A("ag:wdel"), { reservation: "rs:wdel", attempt: "at:wdel", outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: 1, judgments: [],
    candidateSnapshot: { id: "ss:wdel", workspace: "ws:root", parent: "ss:0", writeSet: ["wdel/x"], fingerprint: "wd", attempt: "at:wdel" } }));
  return andThen(s, hjudge(s, node(3, "n:wdel"), "sheet:wdel", "slot:human", "j:wdel-h", { attempt: "at:wdel" }));
};

const unfalsified = (): State => ({
  ...populatedState,
  standing: {
    ...populatedState.standing,
    "artifact:art:assume@1": { subject: { kind: "artifact", ref: { id: "art:assume", v: 1 } }, tier: "authorized" },
    "artifact:art:impl@1": { subject: { kind: "artifact", ref: { id: "art:impl", v: 1 } }, tier: "proposed" },
  },
});
const falsifyEv = (s: State, over: Record<string, unknown> = {}): Event =>
  ev(s, "falsify", CTL, { subject: { kind: "artifact", ref: { id: "art:assume", v: 1 } }, experiment: spikeNode, finding: { judgment: "j:test", finding: "f:assume" }, authority: ["j:test"], ...over });
const KEY2 = { assessor: "claude-judge", version: 1, scopeTag: "review" } as const;
const qualEv = (s: State, over: Record<string, unknown> = {}): Event =>
  ev(s, "qualify", ROOT, { qualification: { id: "q:new", key: KEY2, evidence: [{ id: "spec:root", v: 1 }], grantedBy: { kind: "root" }, judgments: [], ...over } });
const revokeEv = (s: State, over: Record<string, unknown> = {}): Event =>
  ev(s, "revoke", ROOT, { revocation: { id: "rv:t", qualification: "q:vitest", evidence: [{ id: "spec:root", v: 1 }], judgments: [], ...over } });

export const casesC: Case[] = [
  // ---------------------------------------------------------------- recordJudgment
  { name: "the test runner judges the spike's deterministic slot; runVerifier is drained", kind: "recordJudgment", reason: "accepted", family: F.verify, rows: rows("7.2#5", "7.2#6"), pre: () => prefix(11), event: () => s01Witness[11]!,
    after: (t) => { if (t.result.state.pendingEffects.some((x) => x.kind === "runVerifier") || !t.result.state.sheets["sheet:spike"]!.judgments.includes("j:spike-test")) throw new Error("judgment not recorded or runVerifier pending"); } },
  { name: "an uncertain judgment is recorded and withholds acceptance", kind: "recordJudgment", reason: "accepted", family: F.verify, rows: rows("7.1#4"), pre: () => prefix(13),
    event: (s) => hjudge(s, researchNode, "sheet:research", "slot:human", "j:unc", { verdict: "uncertain" }) },
  { name: "a judgment whose subject does not exist", kind: "recordJudgment", reason: "unknown_ref", family: F.verify, pre: () => prefix(13), event: (s) => hjudge(s, node(2, "n:ghost"), "sheet:research", "slot:human", "j:x") },
  { name: "a reject on a required slot of a subject already accepted under that contract (D061)", kind: "recordJudgment", reason: "invalid_lifecycle", family: F.verify, rows: rows("7.1#4"), pre: () => researchAccepted(),
    event: (s) => hjudge(s, researchNode, "sheet:research", "slot:human", "j:late", { verdict: "reject" }) },
  { name: "a judgment under a sheet that is not the subject's own", kind: "recordJudgment", reason: "malformed_payload", family: F.verify, pre: () => prefix(13), event: (s) => hjudge(s, researchNode, "sheet:spike", "slot:pref", "j:x") },
  { name: "a judgment on a subject with no sheet", kind: "recordJudgment", reason: "malformed_payload", family: F.verify, pre: () => prefix(13), event: (s) => hjudge(s, { kind: "problem", ref: { id: "p:root", v: 1 } }, "sheet:root", "slot:human", "j:x") },

  // ---------------------------------------------------------------- commit
  { name: "a node whose only required slot has an applicable human accept is accepted with a full basis", kind: "commit", reason: "accepted", family: F.verify, rows: rows("7.1#1", "7.2#6"),
    pre: () => { const s = prefix(13); return andThen(s, hjudge(s, researchNode, "sheet:research", "slot:human", "j:res-h")); }, event: (s) => commitEv(s, researchNode, "sheet:research"),
    after: (t) => { const st = t.result.state.standing["node:dag:root@2/n:research"]!; if (st.tier !== "accepted" || st.basis?.judgments["slot:human"] !== "j:res-h" || st.basis.event !== t.event.id) throw new Error("basis"); } },
  { name: "an `other` artifact output is committable through its producing node's sheet", kind: "commit", reason: "accepted", family: F.reuse, rows: rows("7.1#1", "7.2#10"),
    pre: () => { const s = researchAccepted(); return andThen(s, hjudge(s, { kind: "artifact", ref: { id: "art:research-notes", v: 1 } }, "sheet:research", "slot:human", "j:notes-h")); },
    event: (s) => commitEv(s, { kind: "artifact", ref: { id: "art:research-notes", v: 1 } }, "sheet:research") },
  { name: "the DAG aggregate with an applicable accept citing independent evidence", kind: "commit", reason: "accepted", family: F.verify, rows: rows("7.2#7", "7.1#1"),
    pre: () => { const s = spikeIntegrated(); return andThen(s, hjudge(s, dagSubject, "sheet:root", "slot:human", "j:dag-h", { evidence: [{ id: "ws:root", v: 2 }] })); },
    event: (s) => commitEv(s, dagSubject, "sheet:root") },
  { name: "an applicable reject records the rejection: the subject version is invalid for good", kind: "commit", reason: "accepted", family: F.verify, rows: rows("7.1#2"),
    pre: () => { const s = prefix(13); return andThen(s, hjudge(s, researchNode, "sheet:research", "slot:human", "j:rej", { verdict: "reject" })); }, event: (s) => commitEv(s, researchNode, "sheet:research"),
    after: (t) => { const st = t.result.state.standing["node:dag:root@2/n:research"]!; if (st.invalid?.kind !== "rejected") throw new Error("not rejected"); } },
  { name: "committing an invalid subject", kind: "commit", reason: "invalid_lifecycle", family: F.verify, pre: () => populatedState, event: (s) => commitEv(s, { kind: "artifact", ref: { id: "art:impl", v: 1 } }, "sheet:spike") },
  { name: "re-committing a valid accepted subject", kind: "commit", reason: "invalid_lifecycle", family: F.verify, pre: () => researchAccepted(), event: (s) => commitEv(s, researchNode, "sheet:research") },
  { name: "committing a workspace-writing node (it accepts only through integrate)", kind: "commit", reason: "invalid_lifecycle", family: F.verify, pre: () => spikeReady(), event: (s) => commitEv(s, spikeNode, "sheet:spike") },
  { name: "committing a node of a superseded DAG revision", kind: "commit", reason: "stale_version", family: F.verify, pre: () => prefix(13), event: (s) => commitEv(s, node(1, "n:research"), "sheet:research") },
  { name: "a sheet that is not the subject's own", kind: "commit", reason: "malformed_payload", family: F.verify, pre: () => prefix(13), event: (s) => commitEv(s, researchNode, "sheet:spike") },
  { name: "a subject with no sheet", kind: "commit", reason: "malformed_payload", family: F.verify, pre: () => prefix(13), event: (s) => commitEv(s, { kind: "problem", ref: { id: "p:root", v: 1 } }, "sheet:root") },
  { name: "a node whose contract has no required slot", kind: "commit", reason: "empty_contract", family: F.verify, pre: () => withNode(node3("n:empty"), emptySheet), event: (s) => commitEv(s, node(3, "n:empty"), "sheet:empty") },
  { name: "a node whose prerequisite is not accepted", kind: "commit", reason: "stale_dependency", family: F.verify, pre: () => withNode(node3("n:late", { prerequisites: ["n:research"] }), humanSheet("sheet:late", "n:late")),
    event: (s) => commitEv(s, node(3, "n:late"), "sheet:late") },
  { name: "a delegating node whose child DAG aggregate is not accepted", kind: "commit", reason: "stale_dependency", family: F.verify,
    pre: () => { const s = prefix(13); const s1 = andThen(s, ev(s, "proposePlan", neon, { ...(altPlan() as object), evidence: [], reason: "new_evidence" })); return andThen(s1, planV3(s1, [node3("n:del", { childDag: "dag:alt" })], [humanSheet("sheet:del", "n:del")])); },
    event: (s) => commitEv(s, node(3, "n:del"), "sheet:del") },
  { name: "a required slot with no judgment", kind: "commit", reason: "missing_required_slot", family: F.verify, rows: rows("7.1#4"), pre: () => prefix(13), event: (s) => commitEv(s, researchNode, "sheet:research") },
  { name: "a required slot whose applicable verdict is uncertain", kind: "commit", reason: "required_uncertain", family: F.verify, rows: rows("7.1#4"),
    pre: () => { const s = prefix(13); return andThen(s, hjudge(s, researchNode, "sheet:research", "slot:human", "j:unc", { verdict: "uncertain" })); }, event: (s) => commitEv(s, researchNode, "sheet:research") },
  { name: "a required slot with only an unqualified judgment", kind: "commit", reason: "required_unqualified", family: F.verify, rows: rows("7.1#8"),
    pre: () => { const s = prefix(13); const j = hjudge(s, researchNode, "sheet:research", "slot:human", "j:uq"); const p = j.payload as { judgment: Record<string, unknown> }; delete p.judgment["qualification"]; return andThen(s, j); },
    event: (s) => commitEv(s, researchNode, "sheet:research") },
  { name: "a DAG aggregate whose evidence is only node outputs (no independent evidence)", kind: "commit", reason: "missing_required_slot", family: F.verify, rows: rows("7.2#7"),
    pre: () => { const s = spikeIntegrated(); return andThen(s, hjudge(s, dagSubject, "sheet:root", "slot:human", "j:dag-h", { evidence: [{ id: "art:research-notes", v: 1 }] })); },
    event: (s) => commitEv(s, dagSubject, "sheet:root") },
  { name: "a DAG aggregate whose only evidence is the untouched seed head ws:root@1 (v3.4 D096)", kind: "commit", reason: "missing_required_slot", family: F.verify, rows: rows("7.2#7"),
    pre: () => { const s = spikeIntegrated(); return andThen(s, hjudge(s, dagSubject, "sheet:root", "slot:human", "j:dag-h", { evidence: [{ id: "ws:root", v: 1 }] })); },
    event: (s) => commitEv(s, dagSubject, "sheet:root") },
  { name: "a DAG aggregate whose evidence is an other-artifact version no node listed (v3.4 D096: only workspace versions count)", kind: "commit", reason: "missing_required_slot", family: F.verify, rows: rows("7.2#7"),
    pre: () => { const s = spikeIntegrated(); return andThen(s, hjudge(s, dagSubject, "sheet:root", "slot:human", "j:dag-h", { evidence: [{ id: "art:spike-log", v: 1 }, { id: "art:research-notes", v: 1 }] })); },
    event: (s) => commitEv(s, dagSubject, "sheet:root") },

  // ---------------------------------------------------------------- integrate
  { name: "a verified spike attempt: node accepted with its integration, the workspace head advances atomically", kind: "integrate", reason: "accepted", family: F.integ, rows: rows("7.1#1", "7.2#3"), pre: () => spikeReady(), event: (s) => integrateEv(s),
    after: (t) => { const n = t.result.state; if (n.artifacts.workspace["ws:root"]!.length !== 2 || n.artifacts.workspace["ws:root"]![1]!.content.head !== "ss:spike-1" || !n.integrations["ig:t"] || n.standing["node:dag:root@2/n:spike"]!.basis?.integration !== "ig:t") throw new Error("integration"); } },
  { name: "an applicable reject on a workspace-writing node records the rejection and leaves the head", kind: "integrate", reason: "accepted", family: F.integ, rows: rows("7.1#2"),
    // the human accepted the spike and later rejected it, both naming the attempt: the reject outranks the accept (§6), so the integrate records the rejection
    pre: () => { const s = withPref(notesAccepted()); return andThen(s, hjudge(s, spikeNode, "sheet:spike", "slot:pref", "j:pref-no", { verdict: "reject", attempt: "at:spike" })); }, event: (s) => integrateEv(s),
    after: (t) => { const n = t.result.state; if (n.standing["node:dag:root@2/n:spike"]!.invalid?.kind !== "rejected" || n.artifacts.workspace["ws:root"]!.length !== 1) throw new Error("rejection"); } },
  { name: "an attempt that is not for this node", kind: "integrate", reason: "invalid_lifecycle", family: F.integ, pre: () => spikeReady(), event: (s) => integrateEv(s, { attempt: "at:research" }) },
  { name: "integrating a node that is already accepted", kind: "integrate", reason: "invalid_lifecycle", family: F.integ, pre: () => spikeIntegrated(), event: (s) => integrateEv(s, { integration: "ig:again" }) },
  { name: "a node of a superseded DAG revision", kind: "integrate", reason: "stale_version", family: F.integ, pre: () => prefix(13),
    event: (s) => ev(s, "integrate", CTL, { integration: "ig:t", workspace: "ws:root", node: { dag: { id: "dag:root", v: 1 }, node: "n:research" }, attempt: "at:research", sheet: "sheet:research" }) },
  { name: "an attempt whose epoch is not its actor's current epoch", kind: "integrate", reason: "stale_epoch", family: F.integ,
    pre: () => withPref(ladder({ idx: 10, f: (e) => ({ ...e, actor: { kind: "agent", agent: "ag:claude-spike", epoch: 5 } }) as Event })), event: (s) => integrateEv(s) },
  { name: "a candidate that is not based on the current head (no candidate at all)", kind: "integrate", reason: "stale_base", family: F.integ, rows: rows("7.1#2"),
    pre: () => withPref(ladder({ idx: 10, f: (e) => { const x = JSON.parse(JSON.stringify(e)) as { payload: Record<string, unknown> }; delete x.payload["candidateSnapshot"]; return x as unknown as Event; } })), event: (s) => integrateEv(s) },
  { name: "a candidate based on a head that another integration already moved", kind: "integrate", reason: "stale_base", family: F.integ, rows: rows("7.1#2"), pre: () => staleBase(),
    event: (s) => integrateEv(s, { integration: "ig:w2", node: { dag: { id: "dag:root", v: 3 }, node: "n:w2" }, attempt: "at:w2", sheet: "sheet:w2" }) },
  { name: "a candidate writing outside the node's allowed writes", kind: "integrate", reason: "write_outside_target", family: F.integ,
    pre: () => withPref(ladder({ idx: 10, f: (e) => { const x = JSON.parse(JSON.stringify(e)) as { payload: { candidateSnapshot: Record<string, unknown> } }; x.payload.candidateSnapshot["writeSet"] = ["elsewhere/file"]; return x as unknown as Event; } })), event: (s) => integrateEv(s) },
  { name: "a workspace that is not the node's DAG's", kind: "integrate", reason: "malformed_payload", family: F.integ,
    pre: () => { const s = spikeReady(); return andThen(s, ev(s, "proposePlan", neon, { ...(altPlan() as object), evidence: [], reason: "new_evidence" })); }, event: (s) => integrateEv(s, { workspace: "ws:alt" }) },
  { name: "a sheet that is not the node's own", kind: "integrate", reason: "malformed_payload", family: F.integ, pre: () => spikeReady(), event: (s) => integrateEv(s, { sheet: "sheet:root" }) },
  { name: "an attempt under an older contract than the sheet's current version (G0 r4 N-C)", kind: "integrate", reason: "stale_contract", family: F.integ, rows: rows("7.1#4"), pre: () => refinedPastAttempt("N-C"), event: (s) => integrateEv(s) },
  { name: "an attempt under an older contract, a deterministic and a human slot under v2 (G0 r4 N-B)", kind: "integrate", reason: "stale_contract", family: F.integ, rows: rows("7.1#4"), pre: () => refinedPastAttempt("N-B"), event: (s) => integrateEv(s) },
  { name: "a prerequisite that is not accepted", kind: "integrate", reason: "stale_dependency", family: F.integ, pre: () => withPref(prefix(13)), event: (s) => integrateEv(s) },
  { name: "a delegating node whose child DAG aggregate is not accepted", kind: "integrate", reason: "stale_dependency", family: F.integ, pre: () => writingDelegator(),
    event: (s) => integrateEv(s, { integration: "ig:wdel", node: { dag: { id: "dag:root", v: 3 }, node: "n:wdel" }, attempt: "at:wdel", sheet: "sheet:wdel" }) },
  { name: "a required slot with no judgment", kind: "integrate", reason: "missing_required_slot", family: F.integ, pre: () => notesAccepted(), event: (s) => integrateEv(s) },
  { name: "an accept that names another attempt supports that attempt only (v3.4 D094)", kind: "integrate", reason: "missing_required_slot", family: F.integ, pre: () => withPref(notesAccepted(), { attempt: "at:research" }), event: (s) => integrateEv(s) },
  { name: "an accept that names no attempt supports a commit, never an integrate (v3.4 D094)", kind: "integrate", reason: "missing_required_slot", family: F.integ, pre: () => withPref(notesAccepted(), { attempt: undefined }), event: (s) => integrateEv(s) },
  { name: "a judgment that names an attempt that does not exist (v3.4 D094)", kind: "recordJudgment", reason: "unknown_ref", family: F.verify, pre: () => prefix(13),
    event: (s) => hjudge(s, node(2, "n:research"), "sheet:research", "slot:human", "j:ghost", { attempt: "at:nope" }) },
  { name: "a judgment that names an existing attempt (v3.4 D094)", kind: "recordJudgment", reason: "accepted", family: F.verify, pre: () => prefix(13),
    event: (s) => hjudge(s, node(2, "n:research"), "sheet:research", "slot:human", "j:named", { attempt: "at:research" }) },
  { name: "a required slot whose applicable verdict is uncertain", kind: "integrate", reason: "required_uncertain", family: F.integ, pre: () => withPref(notesAccepted(), {}, "uncertain"), event: (s) => integrateEv(s) },
  { name: "a required slot with only an unqualified judgment", kind: "integrate", reason: "required_unqualified", family: F.integ,
    pre: () => { const s = notesAccepted(); const j = hjudge(s, spikeNode, "sheet:spike", "slot:pref", "j:uq"); delete (j.payload as { judgment: Record<string, unknown> }).judgment["qualification"]; return andThen(s, j); }, event: (s) => integrateEv(s) },

  // ---------------------------------------------------------------- falsify
  { name: "an accepted experiment's cited finding falsifies the assumption; dependents go stale", kind: "falsify", reason: "accepted", family: F.fal, rows: rows("7.1#3", "7.1#6"), pre: () => unfalsified(), event: (s) => falsifyEv(s),
    after: (t) => { const n = t.result.state; if (n.standing["artifact:art:assume@1"]!.invalid?.kind !== "falsified" || n.standing["artifact:art:impl@1"]!.invalid?.kind !== "stale" || n.standing["node:dag:root@2/n:spike"]!.invalid !== undefined) throw new Error("cascade"); } },
  { name: "falsifying a subject that is already invalid", kind: "falsify", reason: "invalid_lifecycle", family: F.fal, pre: () => populatedState, event: (s) => falsifyEv(s) },
  { name: "an experiment that is not valid accepted", kind: "falsify", reason: "stale_dependency", family: F.fal, pre: () => unfalsified(), event: (s) => falsifyEv(s, { experiment: { kind: "artifact", ref: { id: "art:obs", v: 1 } } }) },
  { name: "an empty authority", kind: "falsify", reason: "unqualified_authority", family: F.fal, pre: () => unfalsified(), event: (s) => falsifyEv(s, { authority: [] }) },
  { name: "a cited finding that is not an invalidated assumption on the subject", kind: "falsify", reason: "unqualified_authority", family: F.fal, pre: () => unfalsified(),
    event: (s) => falsifyEv(s, { subject: { kind: "artifact", ref: { id: "art:obs", v: 1 } } }) },

  // ---------------------------------------------------------------- qualify and revoke
  { name: "the root qualifies a new key on authorized evidence; the Trust Log gains a version", kind: "qualify", reason: "accepted", family: F.qual, rows: rows("7.2#8", "7.1#8"), pre: () => prefix(13), event: (s) => qualEv(s),
    after: (t) => { const n = t.result.state; if (!n.qualifications["q:new"] || n.artifacts.trust["trust:root"]!.length !== 2) throw new Error("qualification"); } },
  { name: "a qualification ID that is already used", kind: "qualify", reason: "malformed_payload", family: F.qual, pre: () => prefix(13), event: (s) => qualEv(s, { id: "q:vitest" }) },
  { name: "a qualification with no support", kind: "qualify", reason: "unqualified_authority", family: F.qual, pre: () => prefix(13), event: (s) => qualEv(s, { evidence: [] }) },
  { name: "support whose evidence is only proposed", kind: "qualify", reason: "unqualified_authority", family: F.qual, pre: () => prefix(13), event: (s) => qualEv(s, { evidence: [{ id: "art:research-notes", v: 1 }] }) },
  { name: "support by a judgment under the qualified key itself", kind: "qualify", reason: "self_judgment", family: F.qual, pre: () => prefix(13), event: (s) => qualEv(s, { key: KEY.vitest, evidence: [], judgments: ["j:spike-test"] }) },
  { name: "the root revokes a qualification: every subject using it goes stale, with cascade", kind: "revoke", reason: "accepted", family: F.qual, rows: rows("7.1#8", "7.2#9"), pre: () => spikeIntegrated(), event: (s) => revokeEv(s),
    after: (t) => { const st = t.result.state.standing["node:dag:root@2/n:spike"]!; if (st.invalid?.kind !== "stale" || st.invalid.cause.kind !== "revocation") throw new Error("revocation cascade"); } },
  { name: "revoking a qualification that is already revoked", kind: "revoke", reason: "revoked_qualification", family: F.qual, pre: () => { const s = spikeIntegrated(); return andThen(s, revokeEv(s)); }, event: (s) => revokeEv(s, { id: "rv:t2" }) },
  { name: "a revocation with no support", kind: "revoke", reason: "unqualified_authority", family: F.qual, pre: () => prefix(13), event: (s) => revokeEv(s, { evidence: [] }) },
  { name: "a revocation supported by a judgment under the revoked key", kind: "revoke", reason: "self_judgment", family: F.qual, pre: () => prefix(13), event: (s) => revokeEv(s, { evidence: [], judgments: ["j:spike-test"] }) },

  // ---------------------------------------------------------------- halt
  { name: "blocked on the human: no active actor, nothing pending, empty halt frontier, an open question (S01 event 17)", kind: "halt", reason: "accepted", family: F.halt, rows: rows("7.1#9"), pre: () => prefix(16), event: () => s01Witness[16]!,
    after: (t) => { if (t.result.state.halt !== "blocked_on_human" || t.result.effects[0]?.kind !== "halted") throw new Error("halt"); } },
  { name: "no legal action: nothing active or pending and no question", kind: "halt", reason: "accepted", family: F.halt, pre: () => noAction(), event: (s) => ev(s, "halt", CTL, { reason: "no_legal_action" }) },
  { name: "root accepted: the root DAG is valid and accepted", kind: "halt", reason: "accepted", family: F.halt, rows: rows("7.2#7"), pre: () => rootAccepted(), event: (s) => ev(s, "halt", CTL, { reason: "root_accepted" }) },
  { name: "deadline: the clock reached the root DAG's deadline", kind: "halt", reason: "accepted", family: F.halt, rows: rows("7.1#9"), pre: () => { const s = prefix(13); return andThen(s, ev(s, "tick", CLOCK, { to: 1000 })); },
    event: (s) => ev(s, "halt", CTL, { reason: "deadline" }) },
  { name: "budget exhausted: no review reserve and no active orchestrator holds escrow", kind: "halt", reason: "accepted", family: F.halt, rows: rows("7.1#9"), pre: () => budgetGone(), event: (s) => ev(s, "halt", CTL, { reason: "budget_exhausted" }) },
  { name: "the root cancels the run", kind: "halt", reason: "accepted", family: F.halt, pre: () => prefix(2), event: (s) => ev(s, "halt", ROOT, { reason: "cancelled" }) },
  { name: "a halt whose reason is fuel_exhausted (only fuel sets it)", kind: "halt", reason: "malformed_payload", family: F.halt, pre: () => prefix(2), event: (s) => ev(s, "halt", CTL, { reason: "fuel_exhausted" }) },
  { name: "a halt whose reason does not hold", kind: "halt", reason: "invalid_lifecycle", family: F.halt, pre: () => prefix(2), event: (s) => ev(s, "halt", CTL, { reason: "blocked_on_human" }) },
  { name: "the controller cannot halt `cancelled`", kind: "halt", reason: "invalid_lifecycle", family: F.halt, pre: () => prefix(2), event: (s) => ev(s, "halt", CTL, { reason: "cancelled" }) },
];

/** No active actor, no pending effect and no open question: the question is answered and the root actor returns and settles. */
function noAction(): State {
  let s = prefix(14);
  s = andThen(s, ev(s, "submitFeedback", ROOT, { review: "rq:dag:root@2/cp:spike", answers: [{ question: "qn:interpretation", judgment: { id: "j:fb", subject: spikeNode, contract: { id: "sheet:spike", v: 1 }, slot: "slot:pref", assessor: { kind: "external", source: "human", id: "root" }, assessorKey: KEY.human, qualification: "q:human", verdict: "uncertain", evidence: [], findings: [], reason: "tok:p" } }] }));
  s = andThen(s, s01Witness[14]!, s01Witness[15]!);
  return s;
}

/** Reserve spent on a reviewer and all of neon's escrow handed to an executor: `budget_exhausted` holds. */
function budgetGone(): State {
  let s = andThen(andThen(unseeded(), { ...seedEvent, payload: { ...seedEvent.payload, budget: { initial: 100, reserve: 5 } } } as SeedEvent), s01Witness[1]!);
  s = andThen(s, ev(s, "requestSpawn", neon, {
    child: "ag:rev", role: "reviewer", assignment: { dag: { id: "dag:root", v: 1 }, node: "n:research", problem: { id: "p:root", v: 1 }, idea: realizes, contract: { id: "sheet:research", v: 1 } },
    reviews: { target: node(1, "n:research"), key: KEY.codex }, reservation: "rs:rev", purpose: "review", envelope: 5, deadline: 900, inputRefs: [], baseSnapshot: "ss:0",
  }));
  return andThen(s, spawn(s, { envelope: 50 }));
}
void dagWithNodes; void finding; void policy; void VER; void seedWith; void unseeded;

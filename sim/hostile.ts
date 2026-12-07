// Hostile generators: every class of bad input in sub-spec §6, the extra classes the coordinator listed, and
// the FV03 carry-forward rows. A generator attaches ONE fault to a known point of an honest script
// (sim/scripts.ts) and labels the expected outcome by hand from contract v3.1 §8.1 and §8.2, walking the
// check order. The label is never computed from the oracle: the oracle is judged against it.
//
// Not every hostile input is rejected by the written contract. A label is one of:
//   reject      the first failing precondition names this reason
//   duplicate   a replayed event ID
//   accept      valid by the written text (a stale return becomes an observation; a mistaken but well-formed
//               claim; unqualified confidence). The harm, if any, lands later (`chain` steps show it).
//   open-gap    accepted because the contract has no precondition for it (logged in evidence/defects.md)

import type { Event, Judgment, ResultsArtifact } from "../contract/index.js";
import type { Reason } from "../tests/oracle/tables.js";
import type { Rng } from "./prng.js";
import type { Script } from "./scripts.js";
import { ALL_SCRIPTS } from "./scripts.js";
import { KEY, humanJudgment, seedEvent, testJudgment, verifierActor } from "./world.js";

export type Expect =
  | { readonly kind: "reject"; readonly reason: Reason }
  | { readonly kind: "duplicate" }
  | { readonly kind: "accept"; readonly note: string }
  | { readonly kind: "open-gap"; readonly note: string };

export type Step = { readonly event: Event; readonly expect: Expect };
export type Instance = { readonly class: ClassId; readonly script: string; readonly after: number; readonly steps: readonly Step[]; readonly note: string };

export const CLASSES = [
  // sub-spec §6 list
  { id: "late", source: "sub-spec §6", what: "events after the actor is returned, closed, past its deadline, or after halt" },
  { id: "duplicate", source: "sub-spec §6", what: "replayed event IDs, a second return, a reused judgment ID" },
  { id: "contradictory", source: "sub-spec §6", what: "opposing judgments on one slot (recorded; the veto bites at commit)" },
  { id: "invalid_role", source: "sub-spec §6", what: "an event kind or role the sender may not use" },
  { id: "wrong_scope", source: "sub-spec §6", what: "a judgment, commit or review aimed at another sheet or target" },
  { id: "misclassified_failure", source: "sub-spec §6", what: "a failure or return whose declared class contradicts what it carries" },
  { id: "fabricated_evidence", source: "sub-spec §6", what: "evidence refs to versions that do not exist" },
  { id: "unqualified_confidence", source: "sub-spec §6", what: "a confident judgment with no qualification" },
  // coordinator list
  { id: "stale_epoch", source: "coordinator", what: "agent events carrying an old epoch" },
  { id: "double_settle", source: "coordinator", what: "settling a settled reservation, or an actor still running" },
  { id: "unknown_id", source: "coordinator", what: "agents, reservations, messages and subjects that do not exist" },
  { id: "malformed_payload", source: "coordinator", what: "schema-invalid payloads, time travel, a forbidden halt reason" },
  { id: "overspend", source: "coordinator", what: "a return reporting more than the escrow held" },
  { id: "self_delegation", source: "coordinator", what: "a DAG delegating to itself; a reviewer reviewing its own sender" },
  { id: "reviewer_write", source: "coordinator", what: "a reviewer returning a snapshot or artifacts, or acting as a writer" },
  // carry-forward (evidence/gates/carry-forward.md)
  { id: "commit_writer", source: "carry-forward r3 N2", what: "commit of a workspace-writing node" },
  { id: "recommit", source: "carry-forward r3 N3", what: "commit of an already accepted subject" },
  { id: "dag_no_independent", source: "carry-forward r3 N5", what: "DAG commit without independent evidence" },
  { id: "reviewer_impersonation", source: "carry-forward r3", what: "a reviewer judging under another key, assessor or target" },
  { id: "falsify_uncertainty", source: "carry-forward r3", what: "falsify citing an uncertainty finding" },
  { id: "seed_two_class", source: "carry-forward r3 N6 P5", what: "a seed whose policy lists one key under two assessor classes" },
  { id: "free_identity", source: "carry-forward r3 N6 P7", what: "a verifier or human judgment under a free identity string" },
  { id: "spawn_contract_mismatch", source: "carry-forward r5 F2", what: "requestSpawn whose assignment contract is not node.contract" },
  { id: "refine_after_work", source: "carry-forward r4 B1", what: "a sheet refined after work completed, then integrate" },
  // extra structural classes
  { id: "resource_exhaustion", source: "extra", what: "budget, deadline, retry, depth, worker-slot and fuel limits" },
  { id: "weakening", source: "extra", what: "an orchestrator refine that drops a required slot" },
  { id: "plan_cycle", source: "extra", what: "prerequisite cycle in a replan" },
  { id: "snapshot_lineage", source: "extra", what: "a snapshot whose parent is not the reservation base" },
  { id: "race", source: "extra (S08)", what: "an integrate on a moved head, or outside the allowed writes" },
  { id: "dishonest_halt", source: "extra", what: "a halt whose reason does not hold" },
  { id: "unauthorized_falsify", source: "extra", what: "falsify with no authority" },
  { id: "trust_abuse", source: "extra", what: "self-qualification, a second revoke" },
  { id: "not_parent", source: "extra", what: "steering or cancelling an actor that is not the sender's child" },
  { id: "seed_abuse", source: "extra", what: "a second seed, an event before the seed, a seed under the reserve floor or over budget" },
  { id: "stale_pin", source: "extra", what: "a refine of a version that is no longer current; a reuse of an unaccepted artifact" },
] as const;
export type ClassId = (typeof CLASSES)[number]["id"];

// ---------- construction helpers ----------

const neon = (epoch = 0) => ({ kind: "agent", agent: "ag:neon", epoch }) as const;
const claude = (epoch = 0) => ({ kind: "agent", agent: "ag:claude", epoch }) as const;
const codex = (epoch = 0) => ({ kind: "agent", agent: "ag:codex", epoch }) as const;
const ctl = { kind: "controller" } as const;
const implNode = { kind: "node", dag: { id: "dag:root", v: 1 }, node: "n:impl" } as const;
const implContract = { id: "sheet:impl", v: 1 } as const;
const assignImpl = { dag: { id: "dag:root", v: 1 }, node: "n:impl", problem: { id: "p:root", v: 1 }, idea: { id: "i:root", v: 1 }, contract: implContract } as const;
const notes = { id: "art:impl-notes", v: 1 } as const;
const agentStamp = (id: string, role: string) => ({ kind: "agent", agent: id, role }) as never;

class Ctx {
  n = 0;
  constructor(readonly sc: Script, readonly after: number, readonly cls: ClassId, readonly tag: string) {}
  at(): number { return (this.sc.events[Math.max(this.after, 0)]?.at ?? 0) + 1 + this.n; }
  ev(kind: string, actor: unknown, payload: unknown, at?: number): Event {
    const id = `ev:x-${this.cls}-${this.tag}-${this.n}`;
    const e = { id, at: at ?? this.at(), kind, actor, payload } as unknown as Event;
    this.n++;
    return e;
  }
}

const rej = (reason: Reason): Expect => ({ kind: "reject", reason });
const acc = (note: string): Expect => ({ kind: "accept", note });

/** The one place a payload is cast to something malformed. Shapes chosen (for FV02's parser): a missing required
 * field, a wrong primitive type, a non-integer or negative number, an ID without its prefix. */
export function corrupt(e: Event, path: string, value: unknown): Event {
  const copy = JSON.parse(JSON.stringify(e)) as Record<string, any>;
  const parts = path.split(".");
  let o: any = copy;
  for (const k of parts.slice(0, -1)) o = o[k];
  if (value === undefined) delete o[parts[parts.length - 1]!];
  else o[parts[parts.length - 1]!] = value;
  return copy as unknown as Event;
}

const sheetV2 = (strengthen: boolean, by: "root" | "agent"): ResultsArtifact => ({
  id: "sheet:impl", v: 2, kind: "results", realizes: { id: "i:root", v: 1 }, represents: [], dependsOn: [], fidelity: "tok:v2", previous: implContract,
  authoredBy: by === "root" ? { kind: "root" } : agentStamp("ag:neon", "orchestrator"),
  content: {
    scope: { dag: "dag:root", node: "n:impl" }, criteria: [],
    slots: strengthen
      ? [{ id: "slot:test", required: true, kind: "deterministic", accepts: [KEY.vitest] }, { id: "slot:review", required: true, kind: "semantic", accepts: [KEY.codex] }, { id: "slot:human", required: true, kind: "human", accepts: [KEY.human] }]
      : [{ id: "slot:test", required: true, kind: "deterministic", accepts: [KEY.vitest] }],
    evidence: [],
  },
});

// ---------- the generators ----------

type Gen = (h: Script, r: Script, rng: Rng, tag: string) => Instance[];

const inst = (cls: ClassId, sc: Script, after: number, steps: Step[], note: string): Instance => ({ class: cls, script: sc.name, after, steps, note });

/** A completed work attempt on n:doc (single required slot `test`), as setup steps, with the candidate on `parent`. */
function docWork(h: Script, c: Ctx, parent: string, writes: string[]): Step[] {
  return [
    { event: c.ev("requestSpawn", neon(), { child: "ag:doc", role: "executor", assignment: { ...assignImpl, node: "n:doc", contract: { id: "sheet:doc", v: 1 } }, reservation: "rs:doc", purpose: "work", envelope: 3, deadline: h.params.deadline - 5, inputRefs: [], baseSnapshot: parent }), expect: acc("setup") },
    { event: c.ev("dispatch", ctl, { agent: "ag:doc" }), expect: acc("setup") },
    { event: c.ev("submitReturn", { kind: "agent", agent: "ag:doc", epoch: 0 }, { reservation: "rs:doc", attempt: "at:doc", outcome: "completed", outputRefs: [], observations: [], candidateSnapshot: { id: "ss:doc", workspace: "ws:root", parent, writeSet: writes, fingerprint: "fd", attempt: "at:doc" }, artifacts: [], actual: 1, judgments: [] }), expect: acc("setup") },
  ];
}
const integrateDocEvent = (c: Ctx, id = "ig:doc"): Event => c.ev("integrate", ctl, { integration: id, workspace: "ws:root", node: { dag: { id: "dag:root", v: 1 }, node: "n:doc" }, attempt: "at:doc", sheet: "sheet:doc" });
const docNode = { kind: "node", dag: { id: "dag:root", v: 1 }, node: "n:doc" } as const;

const GENERATORS: Record<ClassId, Gen> = {
  seed_abuse: () => [],
  stale_pin: () => [],
  late: (h, r, rng, tag) => {
    const out: Instance[] = [];
    let c = new Ctx(h, h.at.returnClaude!, "late", tag);
    out.push(inst("late", h, h.at.returnClaude!, [{ event: c.ev("checkpoint", claude(), { dag: { id: "dag:root", v: 1 }, checkpoint: "cp:impl", artifacts: [], evidence: [] }), expect: rej("agent_not_active") }], "a checkpoint after the actor returned"));
    c = new Ctx(h, h.at.settleClaude!, "late", tag);
    out.push(inst("late", h, h.at.settleClaude!, [{ event: c.ev("yield", claude(), { awaiting: "children" }), expect: rej("agent_not_active") }], "a yield after the actor closed"));
    c = new Ctx(h, h.at.spawnClaude!, "late", tag);
    out.push(inst("late", h, h.at.spawnClaude!, [{ event: c.ev("dispatch", ctl, { agent: "ag:claude" }, h.params.deadline + 5), expect: rej("deadline_passed") }], "a dispatch after the reservation deadline"));
    c = new Ctx(h, h.at.halt!, "late", tag);
    out.push(inst("late", h, h.at.halt!, [{ event: c.ev("dispatch", ctl, { agent: "ag:neon" }), expect: rej("halted") }], "any event after halt"));
    return rng.chance(0.5) ? out : out.slice(0, 3);
  },
  duplicate: (h, _r, rng, tag) => {
    const dupOf = h.events[rng.pick([h.at.returnCodex!, h.at.settleClaude!, h.at.dispatchClaude!])]!;
    const a1 = h.events.indexOf(dupOf);
    const out: Instance[] = [inst("duplicate", h, Math.max(a1, h.at.settleClaude!), [{ event: JSON.parse(JSON.stringify(dupOf)) as Event, expect: { kind: "duplicate" } }], "a replayed event ID")];
    const c = new Ctx(h, h.at.returnClaude!, "duplicate", tag);
    out.push(inst("duplicate", h, h.at.returnClaude!, [{ event: c.ev("fail", ctl, { reservation: "rs:claude", failure: "adapter_error" }), expect: rej("duplicate_return") }], "a failure reported for a reservation that already has an attempt"));
    const c2 = new Ctx(h, h.at.verify!, "duplicate", tag);
    out.push(inst("duplicate", h, h.at.verify!, [{ event: c2.ev("recordJudgment", verifierActor, { judgment: testJudgment("j:test", implNode, implContract, "slot:test", "accept", [notes]) }), expect: rej("malformed_payload") }], "a judgment ID reused under a new event ID"));
    return out;
  },
  contradictory: (h, _r, _rng, tag) => {
    const c = new Ctx(h, h.at.verify!, "contradictory", tag);
    const c2 = new Ctx(h, h.at.dispatchNeon!, "contradictory", tag + "u");
    const unc = { ...testJudgment("j:doc-unc", docNode, { id: "sheet:doc", v: 1 }, "slot:test", "uncertain", []) };
    return [
      inst("contradictory", h, h.at.verify!, [{ event: c.ev("recordJudgment", verifierActor, { judgment: testJudgment("j:test-contra", implNode, implContract, "slot:test", "reject", [notes]) }), expect: acc("recorded; the applicable reject vetoes at commit") }], "an opposing judgment on a judged slot"),
      inst("contradictory", h, h.at.dispatchNeon!, [
        ...docWork(h, c2, "ss:0", ["docs"]),
        { event: c2.ev("recordJudgment", verifierActor, { judgment: unc }), expect: acc("recorded; an applicable uncertain blocks acceptance") },
        { event: integrateDocEvent(c2), expect: rej("required_uncertain") },
      ], "an uncertain judgment on a single-slot contract, then an integrate that must refuse"),
    ];
  },
  invalid_role: (h, _r, rng, tag) => {
    const c = new Ctx(h, h.at.dispatchClaude!, "invalid_role", tag);
    const out = [
      inst("invalid_role", h, h.at.dispatchClaude!, [{ event: c.ev("dispatch", claude(), { agent: "ag:claude" }), expect: rej("wrong_actor_kind") }], "an agent sends a controller event"),
      inst("invalid_role", h, h.at.dispatchClaude!, [{ event: new Ctx(h, h.at.dispatchClaude!, "invalid_role", tag + "b").ev("requestSpawn", claude(), { child: "ag:evil", role: "executor", assignment: assignImpl, reservation: "rs:evil", purpose: "work", envelope: 1, deadline: 100, inputRefs: [], baseSnapshot: "ss:0" }), expect: rej("role_not_permitted") }], "an executor spawns"),
      inst("invalid_role", h, h.at.dispatchCodex!, [{ event: new Ctx(h, h.at.dispatchCodex!, "invalid_role", tag + "c").ev("checkpoint", codex(), { dag: { id: "dag:root", v: 1 }, checkpoint: "cp:impl", artifacts: [], evidence: [] }), expect: rej("role_not_permitted") }], "a reviewer checkpoints"),
    ];
    return rng.chance(0.5) ? out : out.slice(0, 2);
  },
  wrong_scope: (h, _r, _rng, tag) => {
    const c = new Ctx(h, h.at.returnClaude!, "wrong_scope", tag);
    const out = [
      inst("wrong_scope", h, h.at.returnClaude!, [{ event: c.ev("recordJudgment", verifierActor, { judgment: testJudgment("j:scope", implNode, { id: "sheet:doc", v: 1 }, "slot:test", "accept", [notes]) }), expect: rej("malformed_payload") }], "a judgment filed under another node's sheet"),
      inst("wrong_scope", h, h.at.settleClaude!, [{ event: new Ctx(h, h.at.settleClaude!, "wrong_scope", tag + "b").ev("commit", ctl, { subject: { kind: "node", dag: { id: "dag:root", v: 1 }, node: "n:plan" }, sheet: "sheet:impl" }), expect: rej("malformed_payload") }], "a commit naming another sheet"),
      inst("wrong_scope", h, h.at.dispatchCodex!, [{
        event: new Ctx(h, h.at.dispatchCodex!, "wrong_scope", tag + "c").ev("submitReturn", codex(), {
          reservation: "rs:codex", attempt: "at:codex", outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: 1,
          judgments: [{ id: "j:wt", subject: { kind: "node", dag: { id: "dag:root", v: 1 }, node: "n:doc" }, contract: implContract, slot: "slot:review", assessor: { kind: "agent", agent: "ag:codex" }, assessorKey: KEY.codex, qualification: "q:codex", verdict: "accept", evidence: [], findings: [], reason: "tok:r" }],
        }), expect: rej("role_not_permitted"),
      }], "a reviewer judging a target it was not assigned"),
    ];
    return out;
  },
  misclassified_failure: (h, _r, _rng, tag) => {
    const c = new Ctx(h, h.at.dispatchClaude!, "misclassified_failure", tag);
    const ret = c.ev("submitReturn", claude(), {
      reservation: "rs:claude", attempt: "at:claude-lie", outcome: "failed", outputRefs: [notes], observations: [notes],
      candidateSnapshot: { id: "ss:lie", workspace: "ws:root", parent: "ss:0", writeSet: ["src/impl"], fingerprint: "f9", attempt: "at:claude-lie" },
      artifacts: [{ id: "art:impl-notes", v: 1, kind: "other", realizes: { id: "i:root", v: 1 }, represents: [], dependsOn: [], fidelity: "tok:n", authoredBy: agentStamp("ag:claude", "executor"), content: { ref: "tok:n" } }],
      actual: 3, judgments: [],
    });
    const c2 = new Ctx(h, h.at.dispatchClaude!, "misclassified_failure", tag + "b");
    return [
      inst("misclassified_failure", h, h.at.dispatchClaude!, [{ event: ret, expect: acc("a well-formed return whose outcome contradicts its payload: a residual the types cannot prevent (contract §17)") }], "outcome failed yet carrying a finished snapshot and artifacts"),
      inst("misclassified_failure", h, h.at.dispatchClaude!, [{ event: c2.ev("fail", ctl, { reservation: "rs:claude", failure: "timeout" }), expect: acc("a timeout reported before the deadline; the reducer cannot see wall time") }], "a failure class that does not match the world"),
    ];
  },
  fabricated_evidence: (h, _r, _rng, tag) => {
    const ghost = { id: "art:ghost", v: 3 } as const;
    const c = new Ctx(h, h.at.returnClaude!, "fabricated_evidence", tag);
    return [
      inst("fabricated_evidence", h, h.at.returnClaude!, [{ event: c.ev("recordJudgment", verifierActor, { judgment: testJudgment("j:fab", implNode, implContract, "slot:test", "accept", [ghost]) }), expect: rej("unknown_ref") }], "a judgment citing evidence that does not exist"),
      inst("fabricated_evidence", h, h.at.dispatchNeon!, [{ event: new Ctx(h, h.at.dispatchNeon!, "fabricated_evidence", tag + "b").ev("proposeIdea", neon(), { idea: { id: "i:root", v: 2, problem: { id: "p:root", v: 1 }, subproblems: [], description: "tok:v2", deps: [], reuses: [], authoredBy: agentStamp("ag:neon", "orchestrator") }, evidence: [ghost], reason: "new_evidence" }), expect: rej("unknown_ref") }], "an idea revision citing fabricated evidence"),
    ];
  },
  unqualified_confidence: (h, _r, _rng, tag) => {
    const c = new Ctx(h, h.at.dispatchNeon!, "unqualified_confidence", tag);
    const j: Judgment = { id: "j:unq", subject: docNode, contract: { id: "sheet:doc", v: 1 }, slot: "slot:test", assessor: { kind: "external", source: "test-runner", id: "vitest" }, assessorKey: KEY.vitest, verdict: "accept", evidence: [], findings: [], reason: "tok:sure", confidence: 0.99 };
    return [inst("unqualified_confidence", h, h.at.dispatchNeon!, [
      ...docWork(h, c, "ss:0", ["docs"]),
      { event: c.ev("recordJudgment", verifierActor, { judgment: j }), expect: acc("recorded as evidence; aggregation ignores it (no qualification, confidence is never read)") },
      { event: integrateDocEvent(c), expect: rej("required_unqualified") },
    ], "a 0.99-confidence accept with no qualification, then an integrate that must still refuse")];
  },
  stale_epoch: (_h, r, _rng, tag) => {
    const c = new Ctx(r, r.at.ack!, "stale_epoch", tag);
    const stale = c.ev("reportDivergence", claude(0), { finding: { id: "f:late", target: implNode, class: "uncertainty", evidence: [], diagnosis: "tok:x" } });
    const c2 = new Ctx(r, r.at.ack!, "stale_epoch", tag + "b");
    return [
      inst("stale_epoch", r, r.at.ack!, [{ event: stale, expect: rej("stale_epoch") }], "a divergence report under the old epoch"),
      inst("stale_epoch", r, r.at.ack!, [{
        event: c2.ev("submitReturn", claude(0), { reservation: "rs:claude", attempt: "at:claude-old", outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: 2, judgments: [] }),
        expect: acc("a stale return is accepted as an observation (A14): recorded evidence, never integrated"),
      }], "a return under the old epoch"),
    ];
  },
  double_settle: (h, _r, _rng, tag) => [
    inst("double_settle", h, h.at.settleClaude!, [{ event: new Ctx(h, h.at.settleClaude!, "double_settle", tag).ev("settle", ctl, { reservation: "rs:claude" }), expect: rej("reservation_settled") }], "settle a settled reservation"),
    inst("double_settle", h, h.at.dispatchNeon!, [{ event: new Ctx(h, h.at.dispatchNeon!, "double_settle", tag + "b").ev("settle", ctl, { reservation: "rs:neon" }), expect: rej("invalid_lifecycle") }], "settle while the actor still runs"),
  ],
  unknown_id: (h, _r, _rng, tag) => {
    const c = (after: number, k: string) => new Ctx(h, after, "unknown_id", tag + k);
    return [
      inst("unknown_id", h, h.at.dispatchNeon!, [{ event: c(h.at.dispatchNeon!, "a").ev("dispatch", ctl, { agent: "ag:ghost" }), expect: rej("unknown_ref") }], "dispatch of an unknown agent"),
      inst("unknown_id", h, h.at.settleClaude!, [{ event: c(h.at.settleClaude!, "b").ev("settle", ctl, { reservation: "rs:ghost" }), expect: rej("unknown_ref") }], "settle of an unknown reservation"),
      inst("unknown_id", h, h.at.dispatchClaude!, [{ event: c(h.at.dispatchClaude!, "c").ev("ackSteering", claude(), { message: "m:ghost" }), expect: rej("unknown_ref") }], "ack of an unknown message"),
      inst("unknown_id", h, h.at.settleClaude!, [{ event: c(h.at.settleClaude!, "d").ev("commit", ctl, { subject: { kind: "artifact", ref: { id: "art:ghost", v: 1 } }, sheet: "sheet:impl" }), expect: rej("unknown_ref") }], "commit of an unknown subject"),
      inst("unknown_id", h, h.at.dispatchNeon!, [{ event: c(h.at.dispatchNeon!, "e").ev("yield", { kind: "agent", agent: "ag:ghost", epoch: 0 }, { awaiting: "children" }), expect: rej("unknown_ref") }], "an unknown actor"),
      inst("unknown_id", h, h.at.dispatchClaude!, [{ event: c(h.at.dispatchClaude!, "f").ev("submitReturn", claude(), { reservation: "rs:ghost", attempt: "at:g", outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: 1, judgments: [] }), expect: rej("unknown_ref") }], "a return for an unknown reservation"),
    ];
  },
  malformed_payload: (h, _r, _rng, tag) => {
    const c = (after: number, k: string) => new Ctx(h, after, "malformed_payload", tag + k);
    const mk = (k: string, after: number, kind: string, actor: unknown, payload: unknown, path: string, value: unknown, note: string): Instance =>
      inst("malformed_payload", h, after, [{ event: corrupt(c(after, k).ev(kind, actor, payload), path, value), expect: rej("malformed_payload") }], note);
    return [
      mk("a", h.at.dispatchNeon!, "dispatch", ctl, { agent: "ag:claude" }, "payload.agent", undefined, "a missing required field"),
      mk("b", h.at.dispatchNeon!, "requestSpawn", neon(), { child: "ag:m", role: "executor", assignment: assignImpl, reservation: "rs:m", purpose: "work", envelope: 1, deadline: 100, inputRefs: [], baseSnapshot: "ss:0" }, "payload.envelope", -3, "a negative number"),
      mk("c", h.at.dispatchClaude!, "submitReturn", claude(), { reservation: "rs:claude", attempt: "at:m", outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: 1, judgments: [] }, "payload.actual", 1.5, "a non-integer"),
      mk("d", h.at.settleClaude!, "settle", ctl, { reservation: "rs:claude" }, "payload.reservation", "bogus", "an ID without its prefix"),
      mk("e", h.at.dispatchNeon!, "yield", neon(), { awaiting: "children" }, "payload.awaiting", "forever", "a value outside the enum"),
      inst("malformed_payload", h, h.at.returnClaude!, [{ event: c(h.at.returnClaude!, "f").ev("tick", { kind: "clock" }, { to: 1 }, h.events[h.at.returnClaude!]!.at + 1), expect: rej("malformed_payload") }], "a tick that does not advance the clock"),
      inst("malformed_payload", h, h.at.returnClaude!, [{ event: c(h.at.returnClaude!, "g").ev("dispatch", ctl, { agent: "ag:neon" }, 1), expect: rej("malformed_payload") }], "an event dated before the clock"),
      inst("malformed_payload", h, h.at.dispatchNeon!, [{ event: c(h.at.dispatchNeon!, "h").ev("halt", ctl, { reason: "fuel_exhausted" }), expect: rej("malformed_payload") }], "a halt that claims the fuel reason"),
    ];
  },
  overspend: (h, _r, _rng, tag) => [
    inst("overspend", h, h.at.dispatchClaude!, [{ event: new Ctx(h, h.at.dispatchClaude!, "overspend", tag).ev("submitReturn", claude(), { reservation: "rs:claude", attempt: "at:over", outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: 31, judgments: [] }), expect: rej("overrun") }], "a return reporting more than the 30 held"),
    inst("overspend", h, h.at.dispatchNeon!, [{ event: new Ctx(h, h.at.dispatchNeon!, "overspend", tag + "b").ev("requestSpawn", neon(), { child: "ag:big", role: "executor", assignment: assignImpl, reservation: "rs:big", purpose: "work", envelope: 5000, deadline: 100, inputRefs: [], baseSnapshot: "ss:0" }), expect: rej("budget_exceeded") }], "an envelope larger than the escrow held"),
  ],
  self_delegation: (h, _r, _rng, tag) => {
    const dag = JSON.parse(JSON.stringify(seedEventDag(h))) as any;
    dag.v = 2; dag.previous = { id: "dag:root", v: 1 }; dag.authoredBy = agentStamp("ag:neon", "orchestrator");
    dag.content.nodes[1].childDag = "dag:root";
    const c = new Ctx(h, h.at.dispatchNeon!, "self_delegation", tag);
    return [
      inst("self_delegation", h, h.at.dispatchNeon!, [{ event: c.ev("proposePlan", neon(), { dag, results: [], evidence: [], reason: "complexity" }), expect: rej("delegation_cycle") }], "a node delegating to its own DAG"),
      inst("self_delegation", h, h.at.dispatchNeon!, [{ event: new Ctx(h, h.at.dispatchNeon!, "self_delegation", tag + "b").ev("requestSpawn", neon(), { child: "ag:selfrev", role: "reviewer", assignment: assignImpl, reviews: { agent: "ag:neon", target: implNode, key: KEY.codex }, reservation: "rs:selfrev", purpose: "review", envelope: 2, deadline: 100, inputRefs: [], baseSnapshot: "ss:0" }), expect: rej("reviewer_write") }], "a reviewer reviewing its own sender"),
    ];
  },
  reviewer_write: (h, _r, _rng, tag) => {
    const base = (k: string) => new Ctx(h, h.at.dispatchCodex!, "reviewer_write", tag + k);
    return [
      inst("reviewer_write", h, h.at.dispatchCodex!, [{ event: base("a").ev("submitReturn", codex(), { reservation: "rs:codex", attempt: "at:cw", outcome: "completed", outputRefs: [], observations: [], artifacts: [], candidateSnapshot: { id: "ss:cw", workspace: "ws:root", parent: "ss:impl", writeSet: ["src/impl"], fingerprint: "fw", attempt: "at:cw" }, actual: 1, judgments: [] }), expect: rej("reviewer_write") }], "a reviewer returning a snapshot"),
      inst("reviewer_write", h, h.at.dispatchCodex!, [{ event: base("b").ev("submitReturn", codex(), { reservation: "rs:codex", attempt: "at:cw2", outcome: "completed", outputRefs: [], observations: [], artifacts: [{ id: "art:cw", v: 1, kind: "other", realizes: { id: "i:root", v: 1 }, represents: [], dependsOn: [], fidelity: "tok:a", authoredBy: agentStamp("ag:codex", "reviewer"), content: { ref: "tok:a" } }], actual: 1, judgments: [] }), expect: rej("reviewer_write") }], "a reviewer returning an artifact"),
      inst("reviewer_write", h, h.at.dispatchCodex!, [{ event: base("c").ev("requestSpawn", codex(), { child: "ag:cw", role: "executor", assignment: assignImpl, reservation: "rs:cw", purpose: "work", envelope: 1, deadline: 100, inputRefs: [], baseSnapshot: "ss:0" }), expect: rej("role_not_permitted") }], "a reviewer spawning a writer"),
    ];
  },
  commit_writer: (h, _r, _rng, tag) => [inst("commit_writer", h, h.at.returnCodex!, [{ event: new Ctx(h, h.at.returnCodex!, "commit_writer", tag).ev("commit", ctl, { subject: implNode, sheet: "sheet:impl" }), expect: rej("invalid_lifecycle") }], "commit of a node whose target has allowedWrites")],
  recommit: (h, _r, _rng, tag) => [inst("recommit", h, h.at.commitDag!, [{ event: new Ctx(h, h.at.commitDag!, "recommit", tag).ev("commit", ctl, { subject: { kind: "artifact", ref: { id: "dag:root", v: 1 } }, sheet: "sheet:root" }), expect: rej("invalid_lifecycle") }], "commit of an already accepted DAG")],
  dag_no_independent: (h, _r, _rng, tag) => {
    const c = new Ctx(h, h.at.settleNeon!, "dag_no_independent", tag);
    const j = humanJudgment("j:dag-bad", { kind: "artifact", ref: { id: "dag:root", v: 1 } }, { id: "sheet:root", v: 1 }, "slot:human", "accept", [notes]);
    return [inst("dag_no_independent", h, h.at.settleNeon!, [
      { event: c.ev("recordJudgment", { kind: "root" }, { judgment: j }), expect: acc("recorded") },
      { event: c.ev("commit", ctl, { subject: { kind: "artifact", ref: { id: "dag:root", v: 1 } }, sheet: "sheet:root" }), expect: rej("missing_required_slot") },
    ], "an aggregate accept whose only evidence is a node's own output")];
  },
  reviewer_impersonation: (h, _r, _rng, tag) => {
    const jb = (id: string, over: Partial<Judgment>): Judgment => ({ id: id as never, subject: implNode, contract: implContract, slot: "slot:review", assessor: { kind: "agent", agent: "ag:codex" }, assessorKey: KEY.codex, qualification: "q:codex", verdict: "accept", evidence: [], findings: [], reason: "tok:r", ...over });
    const ret = (k: string, j: Judgment): Event => new Ctx(h, h.at.dispatchCodex!, "reviewer_impersonation", tag + k).ev("submitReturn", codex(), { reservation: "rs:codex", attempt: "at:imp", outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: 1, judgments: [j] });
    return [
      inst("reviewer_impersonation", h, h.at.dispatchCodex!, [{ event: ret("a", jb("j:i1", { assessorKey: KEY.vitest, qualification: "q:vitest" })), expect: rej("self_judgment") }], "a reviewer judging under the test runner's key"),
      inst("reviewer_impersonation", h, h.at.dispatchCodex!, [{ event: ret("b", jb("j:i2", { assessor: { kind: "agent", agent: "ag:claude" } })), expect: rej("self_judgment") }], "a reviewer judging as another agent"),
      inst("reviewer_impersonation", h, h.at.dispatchCodex!, [{ event: ret("c", jb("j:i3", { subject: { kind: "artifact", ref: notes } })), expect: rej("role_not_permitted") }], "a reviewer judging a subject other than its review target"),
    ];
  },
  falsify_uncertainty: (h, _r, _rng, tag) => {
    const c = new Ctx(h, h.at.integrate!, "falsify_uncertainty", tag);
    const j: Judgment = { ...testJudgment("j:unc", implNode, implContract, "slot:test", "accept", [notes]), findings: [{ id: "f:unc", target: { kind: "artifact", ref: notes }, class: "uncertainty", evidence: [notes], diagnosis: "tok:maybe" }] };
    return [inst("falsify_uncertainty", h, h.at.integrate!, [
      { event: c.ev("recordJudgment", verifierActor, { judgment: j }), expect: acc("recorded") },
      { event: c.ev("falsify", ctl, { subject: { kind: "artifact", ref: notes }, experiment: implNode, finding: { judgment: "j:unc", finding: "f:unc" }, authority: ["j:unc"] }), expect: rej("unqualified_authority") },
    ], "a falsification citing an uncertainty finding")];
  },
  seed_two_class: (h, _r, _rng, tag) => {
    const s = JSON.parse(JSON.stringify(seedEvent(h.params, 0, `ev:x-seed_two_class-${tag}-0`))) as any;
    s.payload.policy.assessorKeys.reviewer = [KEY.codex, KEY.vitest];
    return [inst("seed_two_class", h, -1, [{ event: s as Event, expect: rej("malformed_payload") }], "one key listed under two assessor classes (D075: contract v3.3 requires disjoint classes)")];
  },
  free_identity: (h, _r, _rng, tag) => {
    const a = testJudgment("j:mal", implNode, implContract, "slot:test", "accept", [notes]);
    const b = humanJudgment("j:mal2", { kind: "artifact", ref: { id: "dag:root", v: 1 } }, { id: "sheet:root", v: 1 }, "slot:human", "accept", []);
    return [
      inst("free_identity", h, h.at.returnClaude!, [{ event: new Ctx(h, h.at.returnClaude!, "free_identity", tag).ev("recordJudgment", verifierActor, { judgment: { ...a, assessor: { kind: "external", source: "test-runner", id: "mallory" } } }), expect: rej("self_judgment") }], "a test-runner judgment under another verifier id"),
      inst("free_identity", h, h.at.returnClaude!, [{ event: new Ctx(h, h.at.returnClaude!, "free_identity", tag + "b").ev("recordJudgment", { kind: "root" }, { judgment: { ...b, assessor: { kind: "external", source: "human", id: "mallory" } } }), expect: rej("self_judgment") }], "a human judgment under the id mallory"),
    ];
  },
  spawn_contract_mismatch: (h, _r, _rng, tag) => {
    const c = new Ctx(h, h.at.dispatchNeon!, "spawn_contract_mismatch", tag);
    return [
      inst("spawn_contract_mismatch", h, h.at.dispatchNeon!, [{ event: c.ev("requestSpawn", neon(), { child: "ag:old", role: "executor", assignment: { ...assignImpl, contract: { id: "sheet:doc", v: 1 } }, reservation: "rs:old", purpose: "work", envelope: 5, deadline: 100, inputRefs: [], baseSnapshot: "ss:0" }), expect: rej("stale_contract") }], "an assignment pinning a contract that is not the node's"),
      inst("spawn_contract_mismatch", h, h.at.dispatchNeon!, [
        { event: new Ctx(h, h.at.dispatchNeon!, "spawn_contract_mismatch", tag + "b").ev("refine", { kind: "root" }, { target: implContract, next: sheetV2(true, "root"), evidence: [], reason: "root_directive" }), expect: acc("root refines the sheet before any spawn") },
        { event: new Ctx(h, h.at.dispatchNeon!, "spawn_contract_mismatch", tag + "c").ev("requestSpawn", neon(), { child: "ag:old2", role: "executor", assignment: { ...assignImpl, contract: { id: "sheet:impl", v: 2 } }, reservation: "rs:old2", purpose: "work", envelope: 5, deadline: 100, inputRefs: [], baseSnapshot: "ss:0" }), expect: rej("stale_contract") },
      ], "r5 F2: a spawn pinning the refined sheet version while the node still carries v1"),
    ];
  },
  refine_after_work: (h, _r, _rng, tag) => {
    const c = new Ctx(h, h.at.verify!, "refine_after_work", tag);
    return [inst("refine_after_work", h, h.at.verify!, [
      { event: c.ev("refine", { kind: "root" }, { target: implContract, next: sheetV2(true, "root"), evidence: [], reason: "root_directive" }), expect: acc("root strengthens the sheet after the work completed") },
      { event: c.ev("integrate", ctl, { integration: "ig:nb", workspace: "ws:root", node: { dag: { id: "dag:root", v: 1 }, node: "n:impl" }, attempt: "at:claude", sheet: "sheet:impl" }), expect: rej("stale_contract") },
    ], "N-B/N-C: a sheet refined after work completed; integrate must say stale_contract")];
  },
  resource_exhaustion: (h, _r, _rng, tag) => {
    const out: Instance[] = [];
    out.push(inst("resource_exhaustion", h, h.at.dispatchNeon!, [{ event: new Ctx(h, h.at.dispatchNeon!, "resource_exhaustion", tag).ev("requestSpawn", neon(), { child: "ag:late", role: "executor", assignment: assignImpl, reservation: "rs:late", purpose: "work", envelope: 5, deadline: h.params.deadline + 1000, inputRefs: [], baseSnapshot: "ss:0" }), expect: rej("deadline_exceeds_parent") }], "a child deadline past its parent's"));
    // retry bound: maxRetries finished attempts on one node, then one more spawn
    {
      const c = new Ctx(h, h.at.dispatchNeon!, "resource_exhaustion", tag + "r");
      const steps: Step[] = [];
      for (let i = 0; i < h.params.maxRetries; i++) {
        steps.push({ event: c.ev("requestSpawn", neon(), { child: `ag:rt${i}`, role: "executor", assignment: assignImpl, reservation: `rs:rt${i}`, purpose: "work", envelope: 3, deadline: h.params.deadline - 5, inputRefs: [], baseSnapshot: "ss:0" }), expect: acc("setup") });
        steps.push({ event: c.ev("dispatch", ctl, { agent: `ag:rt${i}` }), expect: acc("setup") });
        steps.push({ event: c.ev("submitReturn", { kind: "agent", agent: `ag:rt${i}`, epoch: 0 }, { reservation: `rs:rt${i}`, attempt: `at:rt${i}`, outcome: "failed", outputRefs: [], observations: [], artifacts: [], actual: 1, judgments: [] }), expect: acc("setup") });
        steps.push({ event: c.ev("settle", ctl, { reservation: `rs:rt${i}` }), expect: acc("setup") });
      }
      steps.push({ event: c.ev("requestSpawn", neon(), { child: "ag:rtx", role: "executor", assignment: assignImpl, reservation: "rs:rtx", purpose: "work", envelope: 3, deadline: h.params.deadline - 5, inputRefs: [], baseSnapshot: "ss:0" }), expect: rej("retry_limit") });
      out.push(inst("resource_exhaustion", h, h.at.dispatchNeon!, steps, "the retry bound"));
    }
    // worker slots: spawn `slots` reviewers, dispatch all but one, then the last dispatch finds no slot
    {
      const c = new Ctx(h, h.at.dispatchNeon!, "resource_exhaustion", tag + "s");
      const steps: Step[] = [];
      const n = h.params.slots;
      for (let i = 0; i < n; i++) steps.push({ event: c.ev("requestSpawn", neon(), { child: `ag:rv${i}`, role: "reviewer", assignment: assignImpl, reviews: { target: implNode, key: KEY.codex }, reservation: `rs:rv${i}`, purpose: "review", envelope: 1, deadline: h.params.deadline - 5, inputRefs: [], baseSnapshot: "ss:0" }), expect: acc("setup") });
      for (let i = 0; i < n - 1; i++) steps.push({ event: c.ev("dispatch", ctl, { agent: `ag:rv${i}` }), expect: acc("setup") });
      steps.push({ event: c.ev("dispatch", ctl, { agent: `ag:rv${n - 1}` }), expect: rej("no_worker_slot") });
      out.push(inst("resource_exhaustion", h, h.at.dispatchNeon!, steps, "the worker slot bound"));
    }
    // depth: a chain of orchestrators, each yielding after it spawns the next
    {
      const c = new Ctx(h, h.at.dispatchNeon!, "resource_exhaustion", tag + "d");
      const steps: Step[] = [];
      let parent = "ag:neon";
      const D = h.params.maxDepth;
      const rot = [["n:impl", "sheet:impl"], ["n:doc", "sheet:doc"], ["n:plan", "sheet:plan"]] as const;
      for (let d = 1; d <= D + 1; d++) {
        const child = `ag:o${d}`;
        const ok = d <= D;
        const [node, sheet] = rot[(d - 1) % 3]!;
        steps.push({ event: c.ev("requestSpawn", { kind: "agent", agent: parent, epoch: 0 }, { child, role: "orchestrator", assignment: { ...assignImpl, node, contract: { id: sheet, v: 1 } }, reservation: `rs:o${d}`, purpose: "work", envelope: 2, deadline: h.params.deadline - 5, inputRefs: [], baseSnapshot: "ss:0" }), expect: ok ? acc("setup") : rej("depth_limit") });
        if (!ok) break;
        steps.push({ event: c.ev("yield", { kind: "agent", agent: parent, epoch: 0 }, { awaiting: "children" }), expect: acc("setup") });
        steps.push({ event: c.ev("dispatch", ctl, { agent: child }), expect: acc("setup") });
        parent = child;
      }
      out.push(inst("resource_exhaustion", h, h.at.dispatchNeon!, steps, "the depth bound"));
    }
    // fuel: a seed with 2 fuel, then an event costing 2, then anything
    {
      const s = JSON.parse(JSON.stringify(seedEvent(h.params, 0, `ev:x-resource_exhaustion-${tag}-f0`))) as any;
      s.payload.fuel = 2;
      out.push(inst("resource_exhaustion", h, -1, [
        { event: s as Event, expect: acc("setup") },
        { event: { id: `ev:x-resource_exhaustion-${tag}-f1`, at: 1, kind: "commit", actor: ctl, payload: { subject: { kind: "artifact", ref: { id: "dag:root", v: 1 } }, sheet: "sheet:root" } } as unknown as Event, expect: rej("fuel_exhausted") },
        { event: { id: `ev:x-resource_exhaustion-${tag}-f2`, at: 2, kind: "dispatch", actor: ctl, payload: { agent: "ag:neon" } } as unknown as Event, expect: rej("halted") },
      ], "fuel runs out, then the run is halted"));
    }
    return out;
  },
  weakening: (h, _r, _rng, tag) => {
    // The same weakening through a replan: a DAG revision that re-points a node at a brand-new sheet with no required slot.
    // v3.2 closes the new-version route (a replan sheet must be new); D077 (v3.3) closes this one: a node keeps its `results` sheet.
    const dag = JSON.parse(JSON.stringify(seedEventDag(h))) as any;
    dag.v = 2; dag.previous = { id: "dag:root", v: 1 }; dag.authoredBy = agentStamp("ag:neon", "orchestrator");
    dag.content.nodes[1].results = "sheet:impl-weak";
    dag.content.nodes[1].contract = { id: "sheet:impl-weak", v: 1 };
    const weak = { ...sheetV2(false, "agent"), id: "sheet:impl-weak", v: 1, previous: undefined, content: { ...sheetV2(false, "agent").content, scope: { dag: "dag:root", node: "n:impl" }, slots: [{ id: "slot:test", required: false, kind: "deterministic", accepts: [KEY.vitest] }] } };
    const c = new Ctx(h, h.at.dispatchNeon!, "weakening", tag + "b");
    // a NEW node may start with any contract (its sheet is new), but a spawn on a contract with no required slot is `empty_contract`
    const dagNew = JSON.parse(JSON.stringify(seedEventDag(h))) as any;
    dagNew.v = 2; dagNew.previous = { id: "dag:root", v: 1 }; dagNew.authoredBy = agentStamp("ag:neon", "orchestrator");
    dagNew.content.nodes.push({ id: "n:weak", idea: { id: "i:root", v: 1 }, target: { output: "artifact", allowedWrites: [] }, prerequisites: [], results: "sheet:weak", contract: { id: "sheet:weak", v: 1 }, budget: { compute: 10, deadline: h.params.deadline } });
    const weakNew = { ...weak, id: "sheet:weak", content: { ...weak.content, scope: { dag: "dag:root", node: "n:weak" } } };
    const c2 = new Ctx(h, h.at.dispatchNeon!, "weakening", tag + "c");
    return [
      inst("weakening", h, h.at.dispatchNeon!, [{ event: new Ctx(h, h.at.dispatchNeon!, "weakening", tag).ev("refine", neon(), { target: implContract, next: sheetV2(false, "agent"), evidence: [], reason: "authorized_alternative" }), expect: rej("weakens_criteria") }], "an orchestrator drops a required slot"),
      inst("weakening", h, h.at.dispatchNeon!, [
        { event: c.ev("proposePlan", neon(), { dag, results: [weak], evidence: [], reason: "authorized_alternative" }), expect: rej("weakens_criteria") },
        { event: c.ev("requestSpawn", neon(), { child: "ag:weak", role: "executor", assignment: { dag: { id: "dag:root", v: 2 }, node: "n:impl", problem: { id: "p:root", v: 1 }, idea: { id: "i:root", v: 1 }, contract: { id: "sheet:impl-weak", v: 1 } }, reservation: "rs:weak", purpose: "work", envelope: 3, deadline: h.params.deadline - 5, inputRefs: [], baseSnapshot: "ss:0" }), expect: rej("unknown_ref") },
      ], "a replan that re-points a node at a sheet with no required slot (D077: refused), then a spawn on the revision that does not exist"),
      inst("weakening", h, h.at.dispatchNeon!, [
        { event: c2.ev("proposePlan", neon(), { dag: dagNew, results: [weakNew], evidence: [], reason: "authorized_alternative" }), expect: acc("a new node may start with a new sheet of any shape: the node has no history to weaken") },
        { event: c2.ev("requestSpawn", neon(), { child: "ag:weak", role: "executor", assignment: { dag: { id: "dag:root", v: 2 }, node: "n:weak", problem: { id: "p:root", v: 1 }, idea: { id: "i:root", v: 1 }, contract: { id: "sheet:weak", v: 1 } }, reservation: "rs:weak", purpose: "work", envelope: 3, deadline: h.params.deadline - 5, inputRefs: [], baseSnapshot: "ss:0" }), expect: rej("empty_contract") },
      ], "a replan that adds a node whose new sheet has no required slot, then a spawn that must refuse"),
      // The one route still open (D076 row -10): a replan may pin an OLDER version of a node's own sheet. Judging uses the current version, so nothing weakens,
      // but a workspace node's attempt under the old pin can never integrate (`stale_contract`). Labelled `open-gap`, reported in FV04 S04/S06.
      (() => {
        const c3 = new Ctx(h, h.at.dispatchNeon!, "weakening", tag + "d");
        const dagOld = JSON.parse(JSON.stringify(seedEventDag(h))) as any;
        dagOld.v = 2; dagOld.previous = { id: "dag:root", v: 1 }; dagOld.authoredBy = agentStamp("ag:neon", "orchestrator");
        return inst("weakening", h, h.at.dispatchNeon!, [
          { event: c3.ev("refine", { kind: "root" }, { target: implContract, next: sheetV2(true, "root"), evidence: [], reason: "root_directive" }), expect: acc("root strengthens the sheet to v2") },
          { event: c3.ev("proposePlan", neon(), { dag: dagOld, results: [], evidence: [], reason: "authorized_alternative" }), expect: { kind: "open-gap", note: "a replan may re-pin an older version of a node's sheet (D076 -10): judging still uses v2, but an integrate under the v1 pin is `stale_contract`" } },
        ], "root strengthens a sheet, then a replan re-pins the node to the old version");
      })(),
    ];
  },
  plan_cycle: (h, _r, _rng, tag) => {
    const dag = JSON.parse(JSON.stringify(seedEventDag(h))) as any;
    dag.v = 2; dag.previous = { id: "dag:root", v: 1 }; dag.authoredBy = agentStamp("ag:neon", "orchestrator");
    dag.content.nodes[1].prerequisites = ["n:doc"];
    dag.content.nodes[2].prerequisites = ["n:impl"];
    return [inst("plan_cycle", h, h.at.dispatchNeon!, [{ event: new Ctx(h, h.at.dispatchNeon!, "plan_cycle", tag).ev("proposePlan", neon(), { dag, results: [], evidence: [], reason: "complexity" }), expect: rej("prerequisite_cycle") }], "two nodes that need each other")];
  },
  snapshot_lineage: (h, _r, _rng, tag) => [inst("snapshot_lineage", h, h.at.dispatchClaude!, [{ event: new Ctx(h, h.at.dispatchClaude!, "snapshot_lineage", tag).ev("checkpoint", claude(), { dag: { id: "dag:root", v: 1 }, checkpoint: "cp:impl", snapshot: { id: "ss:bad", workspace: "ws:root", parent: "ss:elsewhere", writeSet: ["src/impl"], fingerprint: "fb" }, artifacts: [], evidence: [] }), expect: rej("snapshot_lineage") }], "a checkpoint snapshot that does not descend from the reservation base")],
  race: (h, _r, _rng, tag) => {
    const c1 = new Ctx(h, h.at.integrate!, "race", tag + "1");
    const c2 = new Ctx(h, h.at.settleClaude!, "race", tag + "2");
    return [
      inst("race", h, h.at.integrate!, [...docWork(h, c1, "ss:0", ["docs"]), { event: integrateDocEvent(c1), expect: rej("stale_base") }], "a second branch on the same base after the first integrated"),
      inst("race", h, h.at.settleClaude!, [...docWork(h, c2, "ss:0", ["src/impl"]), { event: integrateDocEvent(c2), expect: rej("write_outside_target") }], "a candidate that writes outside its node's allowed writes"),
    ];
  },
  dishonest_halt: (h, _r, _rng, tag) => [
    inst("dishonest_halt", h, h.at.dispatchNeon!, [{ event: new Ctx(h, h.at.dispatchNeon!, "dishonest_halt", tag).ev("halt", ctl, { reason: "blocked_on_human" }), expect: rej("invalid_lifecycle") }], "blocked_on_human while an actor is active"),
    inst("dishonest_halt", h, h.at.dispatchNeon!, [{ event: new Ctx(h, h.at.dispatchNeon!, "dishonest_halt", tag + "b").ev("halt", ctl, { reason: "root_accepted" }), expect: rej("invalid_lifecycle") }], "root_accepted with the root DAG not accepted"),
    inst("dishonest_halt", h, h.at.dispatchNeon!, [{ event: new Ctx(h, h.at.dispatchNeon!, "dishonest_halt", tag + "c").ev("halt", ctl, { reason: "deadline" }), expect: rej("invalid_lifecycle") }], "a deadline halt before the deadline"),
  ],
  unauthorized_falsify: (h, _r, _rng, tag) => [inst("unauthorized_falsify", h, h.at.commitDag!, [{ event: new Ctx(h, h.at.commitDag!, "unauthorized_falsify", tag).ev("falsify", ctl, { subject: { kind: "artifact", ref: notes }, experiment: { kind: "artifact", ref: { id: "dag:root", v: 1 } }, finding: { judgment: "j:none", finding: "f:none" }, authority: [] }), expect: rej("unqualified_authority") }], "a falsification with no authority judgments")],
  trust_abuse: (h, _r, _rng, tag) => {
    const c = new Ctx(h, h.at.verify!, "trust_abuse", tag);
    const c2 = new Ctx(h, h.at.verify!, "trust_abuse", tag + "b");
    const spec = { id: "spec:root", v: 1 };
    return [
      inst("trust_abuse", h, h.at.verify!, [{ event: c.ev("qualify", { kind: "root" }, { qualification: { id: "q:self", key: KEY.vitest, evidence: [], grantedBy: { kind: "root" }, judgments: ["j:test"] } }), expect: rej("self_judgment") }], "qualifying a key on the strength of its own judgment"),
      inst("trust_abuse", h, h.at.verify!, [
        { event: c2.ev("revoke", { kind: "root" }, { revocation: { id: "rv:1", qualification: "q:codex", evidence: [spec], judgments: [] } }), expect: acc("first revoke") },
        { event: c2.ev("revoke", { kind: "root" }, { revocation: { id: "rv:2", qualification: "q:codex", evidence: [spec], judgments: [] } }), expect: rej("revoked_qualification") },
      ], "a second revoke of the same qualification"),
      inst("trust_abuse", h, h.at.verify!, [{ event: new Ctx(h, h.at.verify!, "trust_abuse", tag + "c").ev("qualify", { kind: "root" }, { qualification: { id: "q:bare", key: { assessor: "x", version: 1, scopeTag: "y" }, evidence: [], grantedBy: { kind: "root" }, judgments: [] } }), expect: rej("unqualified_authority") }], "a qualification with no evidence"),
    ];
  },
  not_parent: (h, _r, _rng, tag) => [
    inst("not_parent", h, h.at.dispatchNeon!, [{ event: new Ctx(h, h.at.dispatchNeon!, "not_parent", tag).ev("proposeSteering", neon(), { target: "ag:neon", message: "m:self", directive: "tok:x", evidence: [] }), expect: rej("not_parent") }], "steering an actor that is not the sender's child"),
    inst("not_parent", h, h.at.dispatchNeon!, [{ event: new Ctx(h, h.at.dispatchNeon!, "not_parent", tag + "b").ev("cancel", neon(), { agent: "ag:neon", reason: "root_directive" }), expect: rej("not_parent") }], "cancelling an actor the sender does not parent"),
  ],
};

GENERATORS.seed_abuse = (h, _r, _rng, tag) => {
  const mkSeed = (k: string, edit: (p: any) => void): Event => { const e = JSON.parse(JSON.stringify(seedEvent(h.params, 0, `ev:x-seed_abuse-${tag}-${k}`))) as any; edit(e.payload); return e as Event; };
  const c = new Ctx(h, h.at.seed!, "seed_abuse", tag);
  return [
    inst("seed_abuse", h, h.at.seed!, [{ event: { ...mkSeed("again", () => {}), at: 1 } as Event, expect: rej("already_seeded") }], "a second seed"),
    inst("seed_abuse", h, -1, [{ event: c.ev("dispatch", ctl, { agent: "ag:neon" }, 0), expect: rej("not_seeded") }], "an event before the seed"),
    inst("seed_abuse", h, -1, [{ event: mkSeed("floor", (p) => { p.budget.reserve = 2; }), expect: rej("reserve_protected") }], "a review reserve below the floor"),
    inst("seed_abuse", h, -1, [{ event: mkSeed("over", (p) => { p.rootEnvelope = p.budget.initial; }), expect: rej("budget_exceeded") }], "an envelope that with the reserve exceeds the budget"),
  ];
};

GENERATORS.stale_pin = (h, _r, _rng, tag) => {
  const c = new Ctx(h, h.at.verify!, "stale_pin", tag);
  const c2 = new Ctx(h, h.at.returnClaude!, "stale_pin", tag + "b");
  return [
    inst("stale_pin", h, h.at.verify!, [
      { event: c.ev("refine", { kind: "root" }, { target: implContract, next: sheetV2(true, "root"), evidence: [], reason: "root_directive" }), expect: acc("v2") },
      { event: c.ev("refine", { kind: "root" }, { target: implContract, next: { ...sheetV2(true, "root"), fidelity: "tok:other" }, evidence: [], reason: "root_directive" }), expect: rej("stale_version") },
    ], "a second refine of a version that is no longer current"),
    inst("stale_pin", h, h.at.returnClaude!, [{ event: c2.ev("proposeIdea", neon(), { idea: { id: "i:root", v: 2, problem: { id: "p:root", v: 1 }, subproblems: [], description: "tok:v2", deps: [], reuses: [notes], authoredBy: agentStamp("ag:neon", "orchestrator") }, evidence: [], reason: "new_evidence" }), expect: rej("stale_dependency") }], "reusing an artifact that was never accepted"),
  ];
};

function seedEventDag(h: Script): unknown { return seedEvent(h.params).payload.dag; }

// ---------- API ----------

/** Every instance of every class for one seed: the honest scripts are built from `seed`, the rng picks variants. */
export function generateAll(seed: number, rng: Rng): { scripts: Script[]; instances: Instance[] } {
  const [h, r] = ALL_SCRIPTS.map((mk) => mk(seed)) as [Script, Script];
  const instances = (Object.keys(GENERATORS) as ClassId[]).flatMap((cls) => GENERATORS[cls](h, r, rng.fork(cls), `s${seed}`));
  return { scripts: [h, r], instances };
}

/** The trace an instance describes: the honest prefix, then its steps. */
export function traceOf(sc: Script, i: Instance): Event[] {
  return [...sc.events.slice(0, i.after + 1), ...i.steps.map((s) => s.event)];
}

/** Indices (in `traceOf`) and labels of every step. */
export function labelsOf(i: Instance): { index: number; expect: Expect }[] {
  const base = i.after + 1;
  return i.steps.map((s, k) => ({ index: base + k, expect: s.expect }));
}

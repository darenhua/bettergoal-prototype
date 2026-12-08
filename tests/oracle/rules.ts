// Independent reference oracle: the accept/reject prediction, from contract v3.4 §6, §8.1 and §8.2.
//
// `predict(model, event)` walks the common preconditions in §8.1 order, then the kind's own list in
// §8.2 column order. Every kind lists ALL its checks in order. A check the oracle does not model is an
// explicit marker `U(reasons)`: a later modelled failure is then reported with `orEarlier` = the
// reasons those markers could raise first, and an acceptance carries them as `partial`. So the
// verdict is never wrong about order and never silent about what it did not check.

import type { Event } from "../../contract/index.js";
import {
  type Aggregate, type M, ACTIVE, acceptanceDeps, aggregate, childAggregate, contractPin, descendants, dagAt,
  acceptsNaming, applicable, hasIndependentAccept, isActive, isCurrent, isInvalid, keyListed, latestV, premises, nodeAt, refExists, sheetAt, sheetLatest, sheetOf,
  standingOf, subjectExists, validAccepted,
} from "./model.js";
import { AUTHOR_KINDS, FUEL, ROLES_FOR, type Reason, keyOf, refKey, stable } from "./tables.js";
import { haltHolds } from "./frontier.js";

/* eslint-disable @typescript-eslint/no-explicit-any */
type A = any;

export type Prediction =
  | { readonly verdict: "duplicate"; readonly fuel: number }
  | { readonly verdict: "accept"; readonly fuel: number; readonly partial: readonly Reason[] }
  | { readonly verdict: "reject"; readonly reason: Reason; readonly orEarlier: readonly Reason[]; readonly fuel: number };

type Check = ((m: M, e: Event) => Reason | undefined) | { readonly u: readonly Reason[] };
const U = (...u: Reason[]): Check => ({ u });

// ---------- shape (§8.1 step 5: "payload fails its schema") ----------

type T = "int" | "str" | "obj" | "arr" | "ref" | "tok" | `id:${string}` | `enum:${string}`;
const SHAPE: Record<string, Record<string, T>> = {
  seed: { problem: "obj", idea: "obj", spec: "obj", dag: "obj", workspace: "obj", rootSnapshot: "obj", results: "arr", trust: "obj", qualifications: "arr", policy: "obj", budget: "obj", fuel: "int", slots: "int", rootAgent: "obj", rootEnvelope: "int" },
  proposeProblem: { problem: "obj" },
  proposeIdea: { idea: "obj", evidence: "arr", reason: "enum:complexity|evidence_insufficient|falsified|unqualified|ambiguous_intent|transient|conflict|authorized_alternative|new_evidence|root_directive" },
  selectIdea: { spec: "id:spec:", next: "obj" },
  decompose: { idea: "ref", diagnosis: "enum:complexity|evidence_insufficient|falsified|unqualified|ambiguous_intent|transient|conflict", evidence: "arr", induced: "arr", nextIdea: "obj" },
  refine: { target: "ref", next: "obj", evidence: "arr", reason: "enum:complexity|evidence_insufficient|falsified|unqualified|ambiguous_intent|transient|conflict|authorized_alternative|new_evidence|root_directive" },
  proposePlan: { dag: "obj", results: "arr", evidence: "arr", reason: "enum:complexity|evidence_insufficient|falsified|unqualified|ambiguous_intent|transient|conflict|authorized_alternative|new_evidence|root_directive" },
  requestSpawn: { child: "id:ag:", role: "enum:orchestrator|executor|reviewer", assignment: "obj", reservation: "id:rs:", purpose: "enum:work|review", envelope: "int", deadline: "int", inputRefs: "arr", baseSnapshot: "id:ss:" },
  checkpoint: { dag: "ref", checkpoint: "id:cp:", artifacts: "arr", evidence: "arr" },
  reportDivergence: { finding: "obj" },
  proposeSteering: { target: "id:ag:", message: "id:m:", directive: "tok", evidence: "arr" },
  submitReturn: { reservation: "id:rs:", attempt: "id:at:", outcome: "enum:completed|partial|blocked|failed|cancelled", outputRefs: "arr", observations: "arr", artifacts: "arr", actual: "int", judgments: "arr" },
  yield: { awaiting: "enum:children|messages" },
  ackSteering: { message: "id:m:" },
  dispatch: { agent: "id:ag:" },
  recordJudgment: { judgment: "obj" },
  commit: { subject: "obj", sheet: "id:sheet:" },
  integrate: { integration: "id:ig:", workspace: "id:ws:", node: "obj", attempt: "id:at:", sheet: "id:sheet:" },
  falsify: { subject: "obj", experiment: "obj", finding: "obj", authority: "arr" },
  qualify: { qualification: "obj" },
  revoke: { revocation: "obj" },
  settle: { reservation: "id:rs:" },
  cancel: { agent: "id:ag:", reason: "enum:complexity|evidence_insufficient|falsified|unqualified|ambiguous_intent|transient|conflict|authorized_alternative|new_evidence|root_directive" },
  fail: { reservation: "id:rs:", failure: "enum:adapter_error|malformed_output|timeout" },
  tick: { to: "int" },
  raiseQuestion: { review: "id:rq:", question: "obj" },
  submitFeedback: { review: "id:rq:", answers: "arr" },
  halt: { reason: "enum:fuel_exhausted|budget_exhausted|deadline|root_accepted|no_legal_action|blocked_on_human|cancelled" },
};

const isObj = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === "object" && !Array.isArray(x);
const isInt = (x: unknown): boolean => typeof x === "number" && Number.isInteger(x) && x >= 0;
const isRef = (x: unknown): boolean => isObj(x) && typeof x.id === "string" && typeof x.v === "number" && Number.isInteger(x.v) && x.v >= 1;

function typeOk(v: unknown, t: T): boolean {
  if (t === "int") return isInt(v);
  if (t === "str") return typeof v === "string";
  if (t === "obj") return isObj(v);
  if (t === "arr") return Array.isArray(v);
  if (t === "ref") return isRef(v);
  if (t === "tok") return typeof v === "string" && v.startsWith("tok:");
  if (t.startsWith("id:")) return typeof v === "string" && v.startsWith(t.slice(3)) && v.length > t.length - 3;
  return typeof v === "string" && t.slice(5).split("|").includes(v);
}

/** True when the payload carries nested records (snapshots, artifacts, judgments, DAGs, ...) whose inner schema the oracle does not model. */
export function hasNested(e: Event): boolean {
  const p = (e as A).payload as Record<string, unknown>;
  return ["snapshot", "candidateSnapshot", "dag", "next", "problem", "idea", "nextIdea", "spec", "judgment", "qualification", "revocation", "finding", "question", "assignment", "subject", "node", "policy"].some((k) => p?.[k] !== undefined)
    || ["artifacts", "judgments", "results", "answers", "induced", "inputRefs"].some((k) => Array.isArray(p?.[k]) && (p[k] as unknown[]).length > 0);
}

export function shapeOk(e: Event): boolean {
  const x = e as unknown as Record<string, unknown>;
  if (!isObj(x) || typeof x.id !== "string" || !x.id.startsWith("ev:") || !isInt(x.at) || typeof x.kind !== "string" || !isObj(x.actor) || !isObj(x.payload)) return false;
  const spec = SHAPE[x.kind as string];
  if (spec === undefined) return false;
  for (const [k, t] of Object.entries(spec)) if (!typeOk((x.payload as Record<string, unknown>)[k], t)) return false;
  const a = x.actor as Record<string, unknown>;
  if (a.kind === "agent" && (typeof a.agent !== "string" || !isInt(a.epoch))) return false;
  if (a.kind === "verifier" && (typeof a.id !== "string" || !isObj(a.key))) return false;
  return true;
}

// ---------- stamps (§8.1 step 5, §6) ----------

function stampOf(m: M, e: any): unknown {
  switch (e.actor.kind) {
    case "root": return e.kind === "seed" ? { kind: "seed" } : { kind: "root" };
    case "controller": return { kind: "controller" };
    case "agent": { const a = m.agents.get(e.actor.agent); return a === undefined ? undefined : { kind: "agent", agent: a.id, role: a.role }; }
    default: return undefined;
  }
}

function authoredRecords(e: any): any[] {
  const p = e.payload;
  switch (e.kind) {
    case "seed": return [p.problem, p.idea, p.spec, p.dag, p.workspace, p.trust, ...p.results];
    case "proposeProblem": return [p.problem];
    case "proposeIdea": return [p.idea];
    case "selectIdea": return [p.next];
    case "decompose": return [...p.induced, p.nextIdea];
    case "refine": return [p.next];
    case "proposePlan": return [p.dag, ...p.results, ...(p.workspace ? [p.workspace] : [])];
    case "checkpoint": case "submitReturn": return p.artifacts;
    default: return [];
  }
}

function stampMismatch(m: M, e: any): boolean {
  const st = stampOf(m, e);
  if (st === undefined) return false;
  const want = stable(st);
  if (authoredRecords(e).some((r) => isObj(r) && stable(r.authoredBy) !== want)) return true;
  if (e.kind === "qualify" && stable(e.payload.qualification.grantedBy) !== want) return true;
  return false;
}

function judgmentsOf(e: any): any[] {
  if (e.kind === "recordJudgment") return [e.payload.judgment];
  if (e.kind === "submitReturn") return e.payload.judgments;
  if (e.kind === "submitFeedback") return e.payload.answers.map((a: any) => a?.judgment);
  return [];
}

/**
 * The one piece of nested-judgment schema the oracle models (§8.1 rule 5, v3.4, D094): a judgment's optional `attempt` is an
 * `at:` ID (`AttemptId`, contract/ids.ts). Every other nested key stays unmodelled (see `hasNested`).
 */
const attemptWellFormed = (j: unknown): boolean => !isObj(j) || j.attempt === undefined || (typeof j.attempt === "string" && j.attempt.startsWith("at:") && j.attempt.length > 3);

/** §8.1 rule 8 (v3.4, D094): a judgment's `attempt`, when present, names an attempt already in the pre-state, whichever event carries the judgment. */
/**
 * §8.1 rule 8 for the judgments an event carries (recordJudgment, a reviewer's submitReturn, a submitFeedback answer): the attempt it names, its
 * pinned `contract`, its `qualification` (D102), and each finding's `target` and `evidence` must exist. `subject` and `evidence` are checked beside it.
 */
const judgmentRefMissing = (m: M, e: any): boolean => judgmentsOf(e).some((j) => isObj(j) && (
  (typeof j.attempt === "string" && !m.attempts.has(j.attempt)) ||
  (isRef(j.contract) && !refExists(m, j.contract as never)) ||
  (typeof j.qualification === "string" && !m.quals.has(j.qualification)) ||
  (Array.isArray(j.findings) && j.findings.some((f: any) => isObj(f) && ((isObj(f.target) && !subjectExists(m, f.target as any)) || (Array.isArray(f.evidence) && evidenceMissing(m, f.evidence)))))));

/** §6: the assessor and key a judgment must carry, given the sender. */
function judgmentStampBad(m: M, e: any, j: any): boolean {
  if (!isObj(j) || !isObj(j.assessor) || !isObj(j.assessorKey)) return true;
  const key = j.assessorKey;
  const k = { assessor: String(key.assessor), version: Number(key.version), scopeTag: String(key.scopeTag) };
  if (e.actor.kind === "agent") {
    const ag = m.agents.get(e.actor.agent);
    if (ag === undefined) return false; // unknown sender: rule 7 decides
    if (ag.reviews === undefined) return true; // D074: a non-reviewer has no stamped key, so any judgment it sends mismatches (rule 5)
    return !(j.assessor.kind === "agent" && j.assessor.agent === ag.id && stable(k) === stable(ag.reviews.key));
  }
  if (e.actor.kind === "verifier") {
    return !(j.assessor.kind === "external" && (j.assessor.source === "test-runner" || j.assessor.source === "fixture") && j.assessor.id === e.actor.id && stable(k) === stable(e.actor.key) && keyListed(m.policy.assessorKeys.verifier, k));
  }
  if (e.actor.kind === "root") {
    return !(j.assessor.kind === "external" && j.assessor.source === "human" && j.assessor.id === "root" && keyListed(m.policy.assessorKeys.human, k));
  }
  return false;
}

/** IDs the payload introduces that must be unused (§8.1 step 5). */
function newIds(e: any): string[] {
  const p = e.payload;
  switch (e.kind) {
    case "seed": return [p.rootAgent?.id, p.rootAgent?.reservation, p.rootSnapshot?.id, ...(p.qualifications ?? []).map((q: any) => q.id)];
    case "requestSpawn": return [p.child, p.reservation];
    case "submitReturn": return [p.attempt, p.candidateSnapshot?.id, ...p.judgments.map((j: any) => j.id)];
    case "checkpoint": return [p.snapshot?.id];
    case "recordJudgment": return [p.judgment.id];
    case "submitFeedback": return p.answers.map((a: any) => a.judgment?.id);
    case "integrate": return [p.integration];
    case "raiseQuestion": return [p.question.id];
    case "qualify": return [p.qualification.id];
    case "revoke": return [p.revocation.id];
    case "proposeSteering": return [p.message];
    default: return [];
  }
}

// ---------- the common preconditions ----------

type Walk = { reason: Reason; orEarlier: Reason[] } | { partial: Reason[] };

function walk(checks: readonly Check[], m: M, e: Event): Walk {
  const pending: Reason[] = [];
  for (const c of checks) {
    if (typeof c !== "function") { pending.push(...c.u); continue; }
    const r = c(m, e);
    if (r !== undefined) return { reason: r, orEarlier: pending.filter((x) => x !== r) };
  }
  return { partial: pending };
}

const agentOf = (m: M, e: any) => (e.actor.kind === "agent" ? m.agents.get(e.actor.agent) : undefined);

const COMMON: Check[] = [
  (m, e) => (m.seeded && e.kind === "seed" ? "already_seeded" : !m.seeded && e.kind !== "seed" ? "not_seeded" : undefined),
  (m, e) => (e.at < m.clock ? "malformed_payload" : undefined),
  (m, e) => (shapeOk(e) && judgmentsOf(e).every(attemptWellFormed) ? undefined : "malformed_payload"),
  (m, e) => (newIds(e).some((id) => id !== undefined && m.usedIds.has(id)) ? "malformed_payload" : undefined),
  (m, e) => (stampMismatch(m, e) ? "malformed_payload" : undefined),
  (m, e) => (judgmentsOf(e).some((j) => judgmentStampBad(m, e, j)) ? "self_judgment" : undefined),
  (_m, e) => (AUTHOR_KINDS[e.kind].some((k) => k === e.actor.kind) ? undefined : "wrong_actor_kind"),
  (m, e) => {
    if (e.actor.kind !== "agent") return undefined;
    const a = m.agents.get(e.actor.agent);
    if (a === undefined) return "unknown_ref";
    if (a.status !== "running") return "agent_not_active"; // v3.4, D095: only a dispatched (`running`) actor authors agent events
    const roles = (ROLES_FOR as Record<string, readonly string[] | undefined>)[e.kind];
    if (roles !== undefined && !roles.includes(a.role)) return "role_not_permitted";
    if (e.actor.epoch < a.epoch && e.kind !== "submitReturn") return "stale_epoch";
    return undefined;
  },
];

// ---------- helpers for the per-kind lists ----------

/** D075: one key may not sit under two assessor classes. */
function classesOverlap(k: { reviewer: readonly any[]; verifier: readonly any[]; human: readonly any[] }): boolean {
  const seen = new Set<string>();
  for (const cls of [k.reviewer, k.verifier, k.human]) {
    const mine = new Set<string>(cls.map((x: any) => `${x.assessor}/${x.version}/${x.scopeTag}`));
    for (const key of mine) { if (seen.has(key)) return true; }
    for (const key of mine) seen.add(key);
  }
  return false;
}

const bad = (cond: boolean, r: Reason): Reason | undefined => (cond ? r : undefined);
const subj = (p: A) => p.subject;

function depth(m: M, id: string): number {
  let d = 0;
  for (let a = m.agents.get(id); a?.parent !== undefined; a = m.agents.get(a.parent)) d++;
  return d;
}
function ancestors(m: M, id: string): string[] {
  const out: string[] = [];
  for (let a = m.agents.get(id); a?.parent !== undefined; a = m.agents.get(a.parent)) out.push(a.parent);
  return out;
}

/** The logical DAGs an orchestrator may assign: its own and those delegated by nodes of its DAG. */
function scopeDags(m: M, dagId: string): Set<string> {
  const s = new Set([dagId]);
  for (const a of m.art.get(dagId) ?? []) if (a.kind === "dag") for (const n of a.content.nodes) if (n.childDag !== undefined) s.add(n.childDag);
  return s;
}

function workAttempts(m: M, dag: A, node: string, contract: A): number {
  const mine = [...m.attempts.values()].filter((t) => t.node.node === node && t.node.dag.id === dag.id && refKey(t.contract) === refKey(contract) && m.res.get(t.reservation)?.purpose === "work");
  const open = [...m.res.values()].filter((r) => {
    if (r.purpose !== "work" || r.state !== "open") return false;
    const a = m.agents.get(r.actor);
    return a !== undefined && a.assignment.node === node && a.assignment.dag.id === dag.id && refKey(a.assignment.contract) === refKey(contract) && ![...m.attempts.values()].some((t) => t.reservation === r.id);
  });
  return mine.length + open.length;
}

function prereqsReady(m: M, dag: A, node: any): boolean {
  return node.prerequisites.every((pid: string) => {
    const s: any = { kind: "node", dag, node: pid };
    return validAccepted(m, s) && isCurrent(m, s);
  });
}

function sheetChecksFor(m: M, s: A, sheet: string, kind: "commit" | "integrate"): Reason | undefined {
  void kind;
  const sh = sheetOf(m, s);
  if (sh === undefined || sh !== sheet) return "malformed_payload";
  return undefined;
}

/** Acceptance-dependency checks shared by commit and integrate (the checks marked v3 in §8.2). */
function depsFail(m: M, s: any): Reason | undefined {
  for (const d of acceptanceDeps(m, s)) if (!(validAccepted(m, d) && isCurrent(m, d))) return "stale_dependency";
  // D100: a premise (a node's Idea, a DAG's target Spec, a Spec's selections) is a dependency too: it must not be invalid, and a DAG's target Spec must also be current
  const isDag = s.kind === "artifact" && s.ref.id.startsWith("dag:");
  for (const p of premises(m, s)) if (isInvalid(m, p) || (isDag && p.kind === "artifact" && !isCurrent(m, p))) return "stale_dependency";
  const agg = childAggregate(m, s);
  if (s.kind === "node" && nodeAt(m, s.dag, s.node)?.childDag !== undefined && (agg === undefined || !validAccepted(m, agg))) return "stale_dependency";
  return undefined;
}

function aggFail(agg: Aggregate): Reason | undefined {
  if (agg.kind === "accept") return undefined;
  if (agg.kind === "reject") return undefined; // §8.2 names no reason for a reject aggregate under integrate: read as commit's (D050), the event is accepted and records the rejection
  return agg.reason;
}

function keyedHaveSupport(m: M, ids: readonly string[], evidence: readonly any[], key: any): Reason | undefined {
  if (ids.length === 0 && evidence.length === 0) return "unqualified_authority";
  if (ids.some((id) => { const j = m.judgments.get(id); return j !== undefined && stable(j.assessorKey) === stable(key); })) return "self_judgment";
  for (const id of ids) {
    const j = m.judgments.get(id);
    if (j === undefined) return "unknown_ref";
    const q = j.qualification === undefined ? undefined : m.quals.get(j.qualification);
    if (!(j.verdict === "accept" && q !== undefined && stable(q.key) === stable(j.assessorKey) && !m.revoked.has(q.id))) return "unqualified_authority";
  }
  for (const r of evidence) {
    const s2 = standingOf(m, subjectOfR(r));
    if (s2 === undefined || s2.invalid !== undefined || (s2.tier !== "authorized" && s2.tier !== "accepted")) return "unqualified_authority";
  }
  return undefined;
}

export function haltBefore(m: M, e: any): boolean {
  return haltHolds(m, e.payload.reason, e.actor);
}

/** Commit's ordered list (§8.2), also run for the `integrate` frontier row and the halt frontier. */
export const commitChecks: Check[] = [
  (m, e: A) => bad(!subjectExists(m, subj(e.payload)), "unknown_ref"),
  (m, e: A) => bad(isInvalid(m, subj(e.payload)), "invalid_lifecycle"),
  (m, e: A) => bad(validAccepted(m, subj(e.payload)), "invalid_lifecycle"),
  (m, e: A) => {
    const s = subj(e.payload);
    return bad(s.kind === "node" && (nodeAt(m, s.dag, s.node)?.target.allowedWrites.length ?? 0) > 0, "invalid_lifecycle");
  },
  (m, e: A) => bad(!isCurrent(m, subj(e.payload)), "stale_version"),
  (m, e: A) => sheetChecksFor(m, subj(e.payload), e.payload.sheet, "commit"),
  // The judged contract is the sheet's current version by construction (§6.1, D060): the check cannot fail, so it is not modelled.
  (m, e: A) => bad(aggregate(m, subj(e.payload), e.payload.sheet).kind === "empty", "empty_contract"),
  (m, e: A) => depsFail(m, subj(e.payload)),
  (m, e: A) => {
    const s = subj(e.payload);
    const agg = aggregate(m, s, e.payload.sheet);
    if (agg.kind === "accept" || agg.kind === "reject") return undefined;
    return agg.reason;
  },
  (m, e: A) => {
    const s = subj(e.payload);
    if (s.kind !== "artifact" || dagAt(m, s.ref) === undefined) return undefined;
    const agg = aggregate(m, s, e.payload.sheet);
    return bad(agg.kind === "accept" && !hasIndependentAccept(m, s, agg), "missing_required_slot");
  },
];

/** The attempt chosen for an integrate: its row's own preconditions. */
const nodeSubj = (e: A): any => ({ kind: "node", ...e.payload.node });
const attemptOf = (m: M, p: A) => m.attempts.get(p.attempt);

export const integrateChecks: Check[] = [
  (m, e: A) => bad(!refExists(m, e.payload.node.dag) || nodeAt(m, e.payload.node.dag, e.payload.node.node) === undefined || attemptOf(m, e.payload) === undefined || !m.art.has(e.payload.workspace), "unknown_ref"),
  (m, e: A) => {
    const a = attemptOf(m, e.payload);
    return bad(!(a !== undefined && a.disposition === "work" && a.outcome === "completed" && a.node.node === e.payload.node.node && refKey(a.node.dag) === refKey(e.payload.node.dag)), "invalid_lifecycle");
  },
  (m, e: A) => bad(isInvalid(m, nodeSubj(e)) || validAccepted(m, nodeSubj(e)), "invalid_lifecycle"),
  (m, e: A) => bad(!isCurrent(m, nodeSubj(e)), "stale_version"),
  (m, e: A) => {
    const a = attemptOf(m, e.payload);
    const ag = a === undefined ? undefined : m.agents.get(a.agent);
    return bad(a !== undefined && ag !== undefined && a.epoch !== ag.epoch, "stale_epoch");
  },
  (m, e: A) => {
    const a = attemptOf(m, e.payload);
    const snap = a?.candidateSnapshot === undefined ? undefined : m.snapshots.get(a.candidateSnapshot);
    const head = headOf(m, e.payload.workspace);
    return bad(snap === undefined || snap.parent !== head, "stale_base");
  },
  (m, e: A) => {
    const a = attemptOf(m, e.payload);
    const snap = a?.candidateSnapshot === undefined ? undefined : m.snapshots.get(a.candidateSnapshot);
    const allowed = nodeAt(m, e.payload.node.dag, e.payload.node.node)?.target.allowedWrites ?? [];
    return bad(snap !== undefined && snap.writeSet.some((w) => !allowed.includes(w)), "write_outside_target");
  },
  (m, e: A) => bad(dagAt(m, e.payload.node.dag)?.content.workspace !== e.payload.workspace, "malformed_payload"),
  (m, e: A) => sheetChecksFor(m, nodeSubj(e), e.payload.sheet, "integrate"),
  // (the judged-contract check is vacuous, D060; the attempt's contract being the sheet's current version is the real one, D039)
  (m, e: A) => {
    const a = attemptOf(m, e.payload);
    return bad(a !== undefined && a.contract.v !== latestV(m, a.contract.id), "stale_contract");
  },
  (m, e: A) => bad(aggregate(m, nodeSubj(e), e.payload.sheet).kind === "empty", "empty_contract"),
  (m, e: A) => depsFail(m, nodeSubj(e)),
  (m, e: A) => aggFail(aggregate(m, nodeSubj(e), e.payload.sheet)),
  // §6 "Attempt binding" and §8.2 (v3.4, D094): after the aggregate is `accept`, every required slot has an applicable `accept` that
  // names this attempt. A `reject` aggregate is not read here: the step records the rejection (D049), whatever attempt the veto names.
  (m, e: A) => {
    const agg = aggregate(m, nodeSubj(e), e.payload.sheet);
    return bad(agg.kind === "accept" && acceptsNaming(agg, e.payload.attempt) === undefined, "missing_required_slot");
  },
];

export const headOf = (m: M, ws: string): string | undefined => {
  const l = m.art.get(ws);
  const a = l?.[l.length - 1];
  return a?.kind === "workspace" ? a.content.head : undefined;
};

// ---------- per-kind lists ----------

const budgetOkForSpawn = (m: M, p: A, parentHeld: number): boolean =>
  p.purpose === "review" ? m.budget.reserve >= p.envelope || p.envelope <= parentHeld : p.envelope <= parentHeld;


// ---------- the structural checks of a DAG revision (§8.2 `proposePlan`; the DAG branch of `refine`, D051) ----------

function planOrder(_m: M, dag: A): Reason | undefined {
  const nodes = dag.content.nodes;
  const ids = new Set(nodes.map((n: A) => n.id));
  if (ids.size !== nodes.length) return "malformed_payload";
  if (nodes.some((n: A) => n.prerequisites.some((p: string) => !ids.has(p)))) return "prerequisite_cycle";
  const state = new Map<string, number>();
  const visit = (id: string): boolean => {
    if (state.get(id) === 1) return true;
    if (state.get(id) === 2) return false;
    state.set(id, 1);
    const n = nodes.find((x: A) => x.id === id);
    const cyc = n.prerequisites.some((p: string) => visit(p));
    state.set(id, 2);
    return cyc;
  };
  return bad(nodes.some((n: A) => visit(n.id)), "prerequisite_cycle");
}

function planDelegation(m: M, e: A): Reason | undefined {
  const dag = e.payload.dag ?? e.payload.next;
  const a = agentOf(m, e);
  if (dag.content.nodes.some((n: A) => n.childDag === dag.id || (a !== undefined && n.childDag === a.assignment.dag.id && dag.id !== a.assignment.dag.id))) return "delegation_cycle";
  // §8.2 "no delegation cycle" over the current revisions, and "a second delegating node for one child DAG is delegation_cycle" (v3.2 choices)
  const cur = new Map<string, string[]>();
  for (const [id, vs] of m.art) { const last = vs[vs.length - 1]; if (id.startsWith("dag:") && last?.kind === "dag" && id !== dag.id) cur.set(id, last.content.nodes.flatMap((n) => (n.childDag !== undefined ? [n.childDag as string] : []))); }
  cur.set(dag.id, dag.content.nodes.flatMap((n: A) => (n.childDag !== undefined ? [n.childDag as string] : [])));
  const delegators = new Map<string, number>();
  for (const kids of cur.values()) for (const k of kids) delegators.set(k, (delegators.get(k) ?? 0) + 1);
  if ([...delegators.values()].some((n) => n > 1)) return "delegation_cycle";
  const color = new Map<string, number>();
  const visit = (id: string): boolean => {
    if (color.get(id) === 2) return false;
    if (color.get(id) === 1) return true;
    color.set(id, 1);
    const cyc = (cur.get(id) ?? []).some(visit);
    color.set(id, 2);
    return cyc;
  };
  return bad([...cur.keys()].some(visit), "delegation_cycle");
}

/** "workspace and aggregate sheet unique to this DAG, node sheets unique" and "a proposePlan sheet must be new (v1, unused ID)", "every node sheet of a new logical DAG must be new" (v3.2). */
function planIdentity(m: M, dag: A, results: readonly A[], workspace: A): Reason | undefined {
  const ids = results.map((r) => r.id);
  if (new Set(ids).size !== ids.length) return "malformed_payload";
  if (results.some((r) => r.v !== 1 || m.art.has(r.id))) return "malformed_payload";
  const nodeSheets: string[] = dag.content.nodes.map((n: A) => n.results);
  if (new Set(nodeSheets).size !== nodeSheets.length || nodeSheets.includes(dag.content.results)) return "malformed_payload";
  const isNew = !m.art.has(dag.id);
  if (isNew) {
    if (workspace === undefined || workspace.id !== dag.content.workspace || workspace.v !== 1 || m.art.has(workspace.id)) return "malformed_payload";
    const used = [...m.art.entries()].some(([id, vs]) => id.startsWith("dag:") && vs[0]?.kind === "dag" && (vs[0].content.workspace === workspace.id || vs[0].content.results === dag.content.results));
    if (used) return "malformed_payload";
    if (!ids.includes(dag.content.results) || nodeSheets.some((x) => !ids.includes(x))) return "malformed_payload";
    if (!m.snapshots.has(workspace.content.head)) return "unknown_ref"; // D053: the head is an existing snapshot
  } else {
    if (workspace !== undefined) return "malformed_payload";
    const first = m.art.get(dag.id)![0]!;
    if (first.kind !== "dag" || dag.content.workspace !== first.content.workspace || dag.content.results !== first.content.results) return "malformed_payload";
  }
  return undefined;
}

/** D077: a node of the previous revision keeps its `results` sheet in the next one. */
function planKeepsSheets(m: M, dag: A): Reason | undefined {
  const vs = m.art.get(dag.id);
  const prev = vs?.[vs.length - 1];
  if (prev === undefined || prev.kind !== "dag") return undefined;
  return bad(dag.content.nodes.some((n: A) => prev.content.nodes.some((o) => o.id === n.id && o.results !== n.results)), "weakens_criteria");
}

function planBudget(m: M, e: A, dag: A): Reason | undefined {
  if (dag.content.nodes.reduce((sum: number, n: A) => sum + n.budget.compute, 0) > dag.content.budget.compute) return "budget_exceeded";
  const a = agentOf(m, e);
  const r = a === undefined ? undefined : m.res.get(a.reservation);
  return bad(r !== undefined && dag.content.budget.deadline > r.deadline, "deadline_exceeds_parent");
}

const KIND: Record<string, Check[]> = {
  seed: [
    (m, e: A) => bad(e.payload.rootAgent.status !== "queued" || [e.payload.problem, e.payload.idea, e.payload.spec, e.payload.dag, e.payload.workspace, e.payload.trust].some((r: A) => r.v !== 1) || e.payload.results.some((r: A) => r.v !== 1)
      || e.payload.policy.maxRetries < 1 // D065
      || e.payload.fuel < m.used + (FUEL.seed) // D044: the seed's fuel is not below what the log charged, this event included
      || classesOverlap(e.payload.policy.assessorKeys), "malformed_payload"), // D075
    // "consistent IDs" (§8.2 seed): the IDs the records use to name one another agree
    (_m, e: A) => {
      const p = e.payload;
      const sheets = new Set<string>(p.results.map((r: A) => r.id));
      const node = p.dag.content.nodes.find((n: A) => n.id === p.rootAgent.assignment.node);
      const ok = p.dag.content.workspace === p.workspace.id && p.workspace.content.head === p.rootSnapshot.id && p.rootSnapshot.workspace === p.workspace.id
        && p.dag.content.targetSpec.id === p.spec.id && sheets.has(p.dag.content.results) && p.dag.content.nodes.every((n: A) => sheets.has(n.results))
        && p.rootAgent.assignment.dag.id === p.dag.id && node !== undefined && p.idea.problem.id === p.problem.id && p.rootAgent.assignment.contract.id === node.results;
      return bad(!ok, "malformed_payload");
    },
    (_m, e: A) => bad(e.payload.budget.reserve + e.payload.rootEnvelope > e.payload.budget.initial, "budget_exceeded"),
    (_m, e: A) => bad(e.payload.budget.reserve < e.payload.policy.reviewReserveMin, "reserve_protected"),
  ],
  proposeProblem: [
    (m, e: A) => bad(e.payload.problem.cause?.kind === "motivated" && !subjectExists(m, e.payload.problem.cause.by), "unknown_ref"),
    (m, e: A) => bad(e.payload.problem.v !== latestV(m, e.payload.problem.id) + 1, "stale_version"),
    (m, e: A) => bad(latestV(m, e.payload.problem.id) === 0 && e.payload.problem.cause?.kind !== "motivated", "malformed_payload"), // D050
    (m, e: A) => {
      const old = m.problems.get(e.payload.problem.id);
      const prev = old?.[old.length - 1];
      return bad(prev !== undefined && e.actor.kind !== "root" && prev.criteria.some((c) => !e.payload.problem.criteria.some((n: A) => stable(n) === stable(c))), "weakens_criteria");
    },
    U("stale_dependency"),
  ],
  proposeIdea: [
    (m, e: A) => bad(!refExists(m, e.payload.idea.problem) || evidenceMissing(m, e.payload.evidence), "unknown_ref"),
    (m, e: A) => bad((e.payload.idea.subproblems as string[]).some((pid) => { const pb = m.problems.get(pid)?.[0]; return pb === undefined || pb.cause.kind !== "induced" || pb.cause.by.id !== e.payload.idea.id || pb.cause.by.v !== e.payload.idea.v; }), "malformed_payload"),
    (m, e: A) => bad(e.payload.idea.reuses.some((r: A) => { const s = subjectOfR(r); return !(validAccepted(m, s) && isCurrent(m, s)); }), "stale_dependency"),
    (m, e: A) => bad(e.payload.idea.v !== latestV(m, e.payload.idea.id) + 1, "stale_version"),
  ],
  selectIdea: [
    (m, e: A) => bad(!m.art.has(e.payload.spec), "unknown_ref"),
    (m, e: A) => bad(e.payload.next.v !== latestV(m, e.payload.spec) + 1, "stale_version"),
    (m, e: A) => bad(Object.entries(e.payload.next.content.selected).some(([pid, r]: [string, A]) => { const i = m.ideas.get(r.id)?.[r.v - 1]; return i !== undefined && i.problem.id !== pid; }), "malformed_payload"),
    U("stale_dependency"),
  ],
  decompose: [
    (m, e: A) => bad(!refExists(m, e.payload.idea) || evidenceMissing(m, e.payload.evidence), "unknown_ref"),
    (m, e: A) => bad(e.payload.idea.v !== latestV(m, e.payload.idea.id), "stale_version"),
    (m, e: A) => bad(e.payload.induced.some((pb: A) => m.problems.has(pb.id) || pb.cause?.kind !== "induced" || refKey(pb.cause.by) !== refKey({ id: e.payload.nextIdea.id, v: e.payload.nextIdea.v }) || !e.payload.nextIdea.subproblems.includes(pb.id)), "malformed_payload"),
    U("stale_dependency"),
  ],
  refine: [
    (m, e: A) => bad(!refExists(m, e.payload.target) || evidenceMissing(m, e.payload.evidence), "unknown_ref"),
    (m, e: A) => bad(e.payload.target.v !== latestV(m, e.payload.target.id), "stale_version"),
    (_m, e: A) => bad(e.payload.next.id !== e.payload.target.id || e.payload.next.v !== e.payload.target.v + 1, "stale_version"),
    (m, e: A) => {
      if (e.actor.kind === "root") return undefined;
      const t = e.payload.target;
      if (t.id.startsWith("sheet:")) {
        const old = sheetAt(m, t);
        const nx = e.payload.next;
        if (old === undefined || nx.kind !== "results") return undefined;
        // D081: "keeps required slots" is the I05.1 definition: the same slot ID, kind, `required` and exactly the same key list, both ways
        const sameKeys = (a: readonly A[], b: readonly A[]): boolean => a.every((k) => b.some((m) => stable(k) === stable(m))) && b.every((k) => a.some((m) => stable(k) === stable(m)));
        const lost = old.content.criteria.some((c) => !nx.content.criteria.some((n: A) => stable(n) === stable(c)))
          || old.content.slots.some((s) => s.required && !nx.content.slots.some((n: A) => n.id === s.id && n.required && n.kind === s.kind && sameKeys(n.accepts, s.accepts)));
        return bad(lost, "weakens_criteria");
      }
      if (t.id.startsWith("p:")) {
        const old = m.problems.get(t.id)?.[t.v - 1];
        return bad(old !== undefined && old.criteria.some((c) => !e.payload.next.criteria?.some((n: A) => stable(n) === stable(c))), "weakens_criteria");
      }
      return undefined;
    },
    (m, e: A) => {
      const t = e.payload.target;
      const a = agentOf(m, e);
      if (t.id.startsWith("trust:")) return bad(e.actor.kind !== "root", "role_not_permitted"); // only root refines a Trust Log
      if (t.id.startsWith("ws:")) return "role_not_permitted"; // nobody refines a Workspace: only `integrate` mints one (D051)
      if (a?.role === "executor") {
        const old = m.art.get(t.id)?.[t.v - 1];
        return bad(!(old?.kind === "other" && old.authoredBy.kind === "agent" && old.authoredBy.agent === a.id), "role_not_permitted");
      }
      return undefined;
    },
    // D051: a DAG revision made by `refine` passes proposePlan's structural checks
    (m, e: A) => (e.payload.next.kind === "dag" ? planOrder(m, e.payload.next) : undefined),
    (m, e: A) => (e.payload.next.kind === "dag" ? planDelegation(m, e) : undefined),
    (m, e: A) => (e.payload.next.kind === "dag" ? planIdentity(m, e.payload.next, [], undefined) : undefined),
    (m, e: A) => (e.payload.next.kind === "dag" ? planKeepsSheets(m, e.payload.next) : undefined),
    (m, e: A) => (e.payload.next.kind === "dag" ? planBudget(m, e, e.payload.next) : undefined),
    U("stale_dependency"),
  ],
  proposePlan: [
    (m, e: A) => bad(evidenceMissing(m, e.payload.evidence), "unknown_ref"),
    (m, e: A) => {
      const a = agentOf(m, e);
      if (a === undefined || !m.art.has(e.payload.dag.id)) return undefined; // a new logical DAG is permitted
      return bad(!scopeDags(m, a.assignment.dag.id).has(e.payload.dag.id), "role_not_permitted");
    },
    (m, e: A) => bad(e.payload.dag.v !== latestV(m, e.payload.dag.id) + 1, "stale_version"),
    (m, e: A) => planOrder(m, e.payload.dag),
    (m, e: A) => planDelegation(m, e),
    (m, e: A) => planIdentity(m, e.payload.dag, e.payload.results, e.payload.workspace),
    (m, e: A) => planKeepsSheets(m, e.payload.dag), // D077
    U("malformed_payload"), // identity details the contract writes only as "unique": node/sheet scope and pin agreement (the parser, §18)
    (m, e: A) => planBudget(m, e, e.payload.dag),
    U("stale_dependency"),
  ],
  requestSpawn: [
    // Refs are existence-checked; the assignment's node is scope-checked (D056, D069), so an unknown node is not `unknown_ref`
    (m, e: A) => {
      const p = e.payload;
      return bad(!refExists(m, p.assignment.dag) || !refExists(m, p.assignment.contract) || !refExists(m, p.assignment.problem) || !refExists(m, p.assignment.idea) || !m.snapshots.has(p.baseSnapshot) || p.inputRefs.some((r: A) => !refExists(m, r)) || (p.reviews !== undefined && p.reviews.agent !== undefined && !m.agents.has(p.reviews.agent)), "unknown_ref");
    },
    // D056: the node belongs to the current revision of a DAG in the sender's scope
    (m, e: A) => {
      const p = e.payload;
      const inScope = scopeDags(m, agentOf(m, e)!.assignment.dag.id).has(p.assignment.dag.id) && p.assignment.dag.v === latestV(m, p.assignment.dag.id) && nodeAt(m, p.assignment.dag, p.assignment.node) !== undefined;
      return bad(!inScope, "role_not_permitted");
    },
    (m, e: A) => {
      const n = nodeAt(m, e.payload.assignment.dag, e.payload.assignment.node);
      return bad(n !== undefined && refKey(n.contract) !== refKey(e.payload.assignment.contract), "stale_contract");
    },
    (m, e: A) => {
      const p = e.payload;
      if (p.role !== "reviewer") return undefined;
      if (p.reviews === undefined) return "reviewer_write";
      const me = agentOf(m, e)!.id;
      return bad(p.reviews.agent !== undefined && (p.reviews.agent === me || ancestors(m, me).includes(p.reviews.agent)), "reviewer_write");
    },
    (m, e: A) => bad(e.payload.role === "reviewer" && e.payload.reviews !== undefined && !keyListed(m.policy.assessorKeys.reviewer, e.payload.reviews.key), "unqualified_authority"),
    (m, e: A) => {
      const r = m.res.get(agentOf(m, e)!.reservation);
      return bad(r === undefined || !budgetOkForSpawn(m, e.payload, r.held), "budget_exceeded");
    },
    (m, e: A) => bad(e.payload.deadline > (m.res.get(agentOf(m, e)!.reservation)?.deadline ?? Infinity), "deadline_exceeds_parent"),
    (m, e: A) => bad(depth(m, agentOf(m, e)!.id) + 1 > m.policy.maxDepth, "depth_limit"),
    (m, e: A) => bad(e.payload.purpose === "work" && workAttempts(m, e.payload.assignment.dag, e.payload.assignment.node, e.payload.assignment.contract) >= m.policy.maxRetries, "retry_limit"),
    (m, e: A) => {
      const p = e.payload;
      const n = nodeAt(m, p.assignment.dag, p.assignment.node);
      if (n === undefined) return undefined;
      const dagSt = standingOf(m, { kind: "artifact", ref: p.assignment.dag });
      const authorized = dagSt !== undefined && dagSt.invalid === undefined && (dagSt.tier === "authorized" || dagSt.tier === "accepted");
      return bad(!(prereqsReady(m, p.assignment.dag, n) || authorized), "stale_dependency");
    },
    (m, e: A) => {
      const n = nodeAt(m, e.payload.assignment.dag, e.payload.assignment.node);
      const sh = n === undefined ? undefined : sheetAt(m, n.contract);
      return bad(sh !== undefined && !sh.content.slots.some((s) => s.required), "empty_contract");
    },
  ],
  dispatch: [
    (m, e: A) => bad(!m.agents.has(e.payload.agent), "unknown_ref"),
    (m, e: A) => { const a = m.agents.get(e.payload.agent)!; return bad(a.status !== "queued" && a.status !== "waiting", "invalid_lifecycle"); },
    (m, _e) => bad(m.slots.holders.length >= m.slots.capacity, "no_worker_slot"),
    (m, e: A) => {
      const a = m.agents.get(e.payload.agent)!;
      const r = m.res.get(a.reservation);
      return bad(r === undefined || r.state !== "open" || r.deadline < e.at, "deadline_passed");
    },
  ],
  yield: [
    // The sender is `running` by rule 7, so there is no separate sender-status test (v3.4, D095).
    (m, e: A) => {
      const a = agentOf(m, e)!;
      const kids = a.children.some((c) => { const x = m.agents.get(c); return x !== undefined && isActive(x); });
      const undelivered = (m.mail.get(a.id) ?? []).some((x) => !x.delivered);
      return bad(!(kids || undelivered), "invalid_lifecycle");
    },
  ],
  checkpoint: [
    (m, e: A) => bad(!refExists(m, e.payload.dag), "unknown_ref"),
    (m, e: A) => { const a = agentOf(m, e)!; return bad(refKey(a.assignment.dag) !== refKey(e.payload.dag) || e.payload.dag.v !== latestV(m, e.payload.dag.id), "stale_version"); },
    (m, e: A) => {
      const a = agentOf(m, e)!;
      const cp = dagAt(m, e.payload.dag)?.content.checkpoints.find((c) => c.id === e.payload.checkpoint);
      return bad(cp === undefined || !cp.nodes.includes(a.assignment.node), "malformed_payload");
    },
    (m, e: A) => {
      const s = e.payload.snapshot;
      if (s === undefined) return undefined;
      const a = agentOf(m, e)!;
      const dag = dagAt(m, e.payload.dag);
      const r = m.res.get(a.reservation);
      return bad(dag === undefined || s.workspace !== dag.content.workspace || r === undefined || s.parent !== r.baseSnapshot, "snapshot_lineage");
    },
    (m, e: A) => artifactsBad(m, e.payload.artifacts), // D052
    U("stale_dependency"),
  ],
  reportDivergence: [(m, e: A) => bad(agentOf(m, e)!.parent === undefined, "invalid_lifecycle")],
  proposeSteering: [
    (m, e: A) => bad(!m.agents.has(e.payload.target) || evidenceMissing(m, e.payload.evidence), "unknown_ref"),
    (m, e: A) => bad(!agentOf(m, e)!.children.includes(e.payload.target), "not_parent"),
    (m, e: A) => bad(!isActive(m.agents.get(e.payload.target)!), "agent_not_active"),
    (m, e: A) => {
      const c = e.payload.changes?.contract;
      if (c === undefined) return undefined;
      const t = m.agents.get(e.payload.target)!;
      return bad(c.id !== t.assignment.contract.id || c.v <= t.assignment.contract.v || c.v > latestV(m, c.id), "stale_contract");
    },
  ],
  ackSteering: [
    (m, e: A) => bad(![...m.mail.values()].flat().some((x) => x.id === e.payload.message), "unknown_ref"),
    (m, e: A) => bad(!(m.mail.get(agentOf(m, e)!.id) ?? []).some((x) => x.id === e.payload.message && x.kind === "steer" && !x.delivered), "invalid_lifecycle"),
    // v3.4, D095: the D064 rule on a waiting sender is gone; a waiting sender is refused by rule 7.
  ],
  submitReturn: [
    (m, e: A) => bad(!m.res.has(e.payload.reservation) || (e.payload.judgments as A[]).some((j) => evidenceMissing(m, j.evidence ?? [])) || judgmentRefMissing(m, e), "unknown_ref"),
    (m, e: A) => { const r = m.res.get(e.payload.reservation)!; return bad(r.actor !== e.actor.agent || r.state !== "open", "reservation_settled"); },
    (m, e: A) => bad([...m.attempts.values()].some((t) => t.reservation === e.payload.reservation), "duplicate_return"),
    (m, e: A) => bad(e.payload.actual > m.res.get(e.payload.reservation)!.held, "overrun"),
    (m, e: A) => bad(agentOf(m, e)!.role === "reviewer" && (e.payload.candidateSnapshot !== undefined || e.payload.artifacts.length > 0), "reviewer_write"),
    (m, e: A) => {
      const a = agentOf(m, e)!;
      const js = e.payload.judgments as any[];
      if (js.length === 0) return undefined;
      if (a.role !== "reviewer" || a.reviews === undefined) return "role_not_permitted";
      return bad(js.some((j) => stable(j.subject) !== stable(a.reviews!.target) || refKey(j.contract) !== refKey(a.assignment.contract)), "role_not_permitted");
    },
    (m, e: A) => bad((e.payload.judgments as any[]).some((j) => sheetOf(m, j.subject) !== j.contract.id), "malformed_payload"), // D106 (contract v3.5): every judgment channel files under sheetOf(subject)
    (m, e: A) => bad((e.payload.judgments as any[]).length > 0 && (e.payload.judgments as any[]).some((j) => vetoOnAccepted(m, j)), "invalid_lifecycle"), // D080
    (m, e: A) => {
      const a = agentOf(m, e)!;
      const js = e.payload.judgments as any[];
      return bad(js.some((j) => j.assessor.kind !== "agent" || j.assessor.agent !== a.id || (a.reviews !== undefined && stable(j.assessorKey) !== stable(a.reviews.key))), "self_judgment");
    },
    // v3.2 choices: a candidate snapshot's `attempt` is the return's attempt (`malformed_payload`) and it names the DAG's workspace and the reservation's base (`snapshot_lineage`)
    (_m, e: A) => bad(e.payload.candidateSnapshot !== undefined && e.payload.candidateSnapshot.attempt !== e.payload.attempt, "malformed_payload"),
    (m, e: A) => {
      const s = e.payload.candidateSnapshot;
      const r = m.res.get(e.payload.reservation)!;
      const ws = dagAt(m, agentOf(m, e)!.assignment.dag)?.content.workspace;
      return bad(s !== undefined && (s.parent !== r.baseSnapshot || s.workspace !== ws), "snapshot_lineage");
    },
    (m, e: A) => artifactsBad(m, e.payload.artifacts), // D052
  ],
  recordJudgment: [
    (m, e: A) => bad(!subjectExists(m, e.payload.judgment.subject) || evidenceMissing(m, e.payload.judgment.evidence) || judgmentRefMissing(m, e), "unknown_ref"),
    (m, e: A) => bad(sheetOf(m, e.payload.judgment.subject) !== e.payload.judgment.contract.id, "malformed_payload"),
    // D061: an applicable reject or uncertain on a required slot of a valid accepted subject, under its basis contract
    (m, e: A) => {
      const j = e.payload.judgment;
      if (j.verdict === "accept") return undefined;
      const st = standingOf(m, j.subject);
      if (st === undefined || st.tier !== "accepted" || st.invalid !== undefined || st.basis === undefined) return undefined;
      if (refKey(st.basis.contract) !== refKey(j.contract)) return undefined;
      const slot = sheetAt(m, j.contract)?.content.slots.find((x) => x.id === j.slot);
      return bad(slot !== undefined && slot.required && applicable(m, j, slot, j.subject), "invalid_lifecycle");
    },
  ],
  commit: commitChecks,
  integrate: integrateChecks,
  falsify: [
    (m, e: A) => bad(!subjectExists(m, e.payload.subject) || !subjectExists(m, e.payload.experiment), "unknown_ref"),
    (m, e: A) => bad(isInvalid(m, e.payload.subject), "invalid_lifecycle"), // D048: an invalidation is never overwritten
    (m, e: A) => bad(!validAccepted(m, e.payload.experiment) || keyOf(e.payload.experiment) === keyOf(e.payload.subject), "stale_dependency"),
    (m, e: A) => {
      const auth = e.payload.authority as string[];
      if (auth.length === 0) return "unqualified_authority";
      const exp = e.payload.experiment;
      return bad(auth.some((id) => {
        const j = m.judgments.get(id);
        if (j === undefined || keyOf(j.subject) !== keyOf(exp) || j.verdict !== "accept") return true;
        const sh = sheetLatest(m, j.contract.id);
        const slot = sh?.content.slots.find((s) => s.id === j.slot);
        return slot === undefined || !slot.required || sh === undefined || j.contract.v !== sh.v || !applicable(m, j, slot, exp);
      }), "unqualified_authority");
    },
    (m, e: A) => {
      const f = e.payload.finding;
      const j = m.judgments.get(f.judgment);
      const found = j?.findings.find((x) => x.id === f.finding);
      return bad(!(e.payload.authority as string[]).includes(f.judgment) || found === undefined || found.class !== "invalidated_assumption" || keyOf(found.target) !== keyOf(e.payload.subject), "unqualified_authority");
    },
  ],
  qualify: [
    (m, e: A) => keyedHaveSupport(m, e.payload.qualification.judgments, e.payload.qualification.evidence, e.payload.qualification.key),
  ],
  revoke: [
    (m, e: A) => bad(!m.quals.has(e.payload.revocation.qualification), "unknown_ref"),
    (m, e: A) => bad(m.revoked.has(e.payload.revocation.qualification), "revoked_qualification"),
    (m, e: A) => keyedHaveSupport(m, e.payload.revocation.judgments, e.payload.revocation.evidence, m.quals.get(e.payload.revocation.qualification)!.key),
  ],
  settle: [
    (m, e: A) => bad(!m.res.has(e.payload.reservation), "unknown_ref"),
    (m, e: A) => bad(m.res.get(e.payload.reservation)!.state !== "open", "reservation_settled"),
    (m, e: A) => { const a = m.agents.get(m.res.get(e.payload.reservation)!.actor); return bad(a === undefined || (a.status !== "returned" && a.status !== "cancelled"), "invalid_lifecycle"); },
    (m, e: A) => bad([...m.res.values()].some((r) => r.parent === e.payload.reservation && r.state !== "settled"), "invalid_lifecycle"),
  ],
  cancel: [
    (m, e: A) => bad(!m.agents.has(e.payload.agent), "unknown_ref"),
    (m, e: A) => bad(!isActive(m.agents.get(e.payload.agent)!), "agent_not_active"),
    (m, e: A) => bad(e.actor.kind === "agent" && m.agents.get(e.payload.agent)!.parent !== e.actor.agent, "not_parent"),
  ],
  fail: [
    (m, e: A) => bad(!m.res.has(e.payload.reservation), "unknown_ref"),
    (m, e: A) => bad(m.res.get(e.payload.reservation)!.state !== "open" || [...m.attempts.values()].some((t) => t.reservation === e.payload.reservation), "duplicate_return"),
  ],
  tick: [(m, e: A) => bad(e.payload.to <= m.clock, "malformed_payload")],
  raiseQuestion: [
    (m, e: A) => bad(!m.items.has(e.payload.review) || !subjectExists(m, e.payload.question.target), "unknown_ref"),
    (m, e: A) => bad(m.items.get(e.payload.review)!.status === "decided", "invalid_lifecycle"),
  ],
  submitFeedback: [
    (m, e: A) => bad(!m.items.has(e.payload.review) || judgmentRefMissing(m, e), "unknown_ref"),
    (m, e: A) => {
      const it = m.items.get(e.payload.review)!;
      return bad(e.payload.answers.some((a: A) => !it.questions.some((q) => q.id === a.question && q.status === "open")), "invalid_lifecycle");
    },
    (m, e: A) => bad(e.payload.answers.some((a: A) => sheetOf(m, a.judgment.subject) !== a.judgment.contract.id), "malformed_payload"), // D105 (contract v3.5)
    (m, e: A) => bad(e.payload.answers.some((a: A) => vetoOnAccepted(m, a.judgment)), "invalid_lifecycle"), // D080
  ],
  halt: [
    (_m, e: A) => bad(e.payload.reason === "fuel_exhausted", "malformed_payload"),
    (m, e) => bad(!haltBefore(m, e), "invalid_lifecycle"),
  ],
};

/** D061, D080: the judgment is an applicable reject or uncertain on a required slot of a valid accepted subject, under its basis contract (I04.3). */
function vetoOnAccepted(m: M, j: A): boolean {
  if (j.verdict === "accept") return false;
  const st = standingOf(m, j.subject);
  if (st === undefined || st.tier !== "accepted" || st.invalid !== undefined || st.basis === undefined) return false;
  if (refKey(st.basis.contract) !== refKey(j.contract)) return false;
  const slot = sheetAt(m, j.contract)?.content.slots.find((x) => x.id === j.slot);
  return slot !== undefined && slot.required && applicable(m, j, slot, j.subject);
}

/** D052 and §5: executor and orchestrator artifacts are kind `other`, each a new version (`latest + 1`, `previous` naming v − 1). */
function artifactsBad(m: M, arts: readonly A[]): Reason | undefined {
  for (const a of arts) if (a.kind !== "other") return "malformed_payload";
  for (const a of arts) if (a.v !== latestV(m, a.id) + 1 || (a.previous !== undefined && !(a.v > 1 && a.previous.id === a.id && a.previous.v === a.v - 1))) return "stale_version";
  return undefined;
}

const evidenceMissing = (m: M, refs: readonly A[]): boolean => refs.some((r) => !isRef(r) || !refExists(m, r));
function subjectOfR(r: A): any { return r.id.startsWith("p:") ? { kind: "problem", ref: r } : r.id.startsWith("i:") ? { kind: "idea", ref: r } : { kind: "artifact", ref: r }; }
/** Coverage: per kind, the reasons the oracle's modelled checks raise, and the reasons it only brackets (U markers). */
export const COVERAGE: Record<string, { modelled: readonly Reason[]; abstains: readonly Reason[] }> = {
  seed: { modelled: ["malformed_payload", "budget_exceeded", "reserve_protected"], abstains: [] },
  proposeProblem: { modelled: ["unknown_ref", "stale_version", "weakens_criteria"], abstains: ["stale_dependency"] },
  proposeIdea: { modelled: ["unknown_ref", "malformed_payload", "stale_dependency", "stale_version"], abstains: [] },
  selectIdea: { modelled: ["unknown_ref", "stale_version", "malformed_payload"], abstains: ["stale_dependency"] },
  decompose: { modelled: ["unknown_ref", "stale_version", "malformed_payload"], abstains: ["stale_dependency"] },
  refine: { modelled: ["unknown_ref", "stale_version", "weakens_criteria", "role_not_permitted"], abstains: ["stale_dependency"] },
  proposePlan: { modelled: ["role_not_permitted", "stale_version", "prerequisite_cycle", "delegation_cycle", "budget_exceeded", "deadline_exceeds_parent"], abstains: ["malformed_payload", "stale_dependency"] },
  requestSpawn: { modelled: ["unknown_ref", "role_not_permitted", "stale_contract", "reviewer_write", "unqualified_authority", "budget_exceeded", "deadline_exceeds_parent", "depth_limit", "retry_limit", "stale_dependency", "empty_contract"], abstains: [] },
  dispatch: { modelled: ["unknown_ref", "invalid_lifecycle", "no_worker_slot", "deadline_passed"], abstains: [] },
  yield: { modelled: ["invalid_lifecycle"], abstains: [] },
  checkpoint: { modelled: ["unknown_ref", "stale_version", "malformed_payload", "snapshot_lineage"], abstains: ["stale_dependency"] },
  reportDivergence: { modelled: ["invalid_lifecycle"], abstains: [] },
  proposeSteering: { modelled: ["unknown_ref", "not_parent", "agent_not_active", "stale_contract"], abstains: [] },
  ackSteering: { modelled: ["unknown_ref", "invalid_lifecycle"], abstains: [] },
  submitReturn: { modelled: ["unknown_ref", "reservation_settled", "duplicate_return", "overrun", "reviewer_write", "role_not_permitted", "self_judgment", "snapshot_lineage", "malformed_payload"], abstains: [] },
  recordJudgment: { modelled: ["unknown_ref", "malformed_payload", "self_judgment"], abstains: [] },
  commit: { modelled: ["unknown_ref", "invalid_lifecycle", "stale_version", "malformed_payload", "stale_contract", "empty_contract", "stale_dependency", "missing_required_slot", "required_uncertain", "required_unqualified"], abstains: [] },
  integrate: { modelled: ["unknown_ref", "invalid_lifecycle", "stale_version", "stale_epoch", "stale_base", "write_outside_target", "malformed_payload", "stale_contract", "empty_contract", "stale_dependency", "missing_required_slot", "required_uncertain", "required_unqualified"], abstains: [] },
  falsify: { modelled: ["unknown_ref", "invalid_lifecycle", "stale_dependency", "unqualified_authority"], abstains: [] },
  qualify: { modelled: ["unqualified_authority", "self_judgment", "unknown_ref"], abstains: [] },
  revoke: { modelled: ["unknown_ref", "revoked_qualification", "unqualified_authority", "self_judgment"], abstains: [] },
  settle: { modelled: ["unknown_ref", "reservation_settled", "invalid_lifecycle"], abstains: [] },
  cancel: { modelled: ["unknown_ref", "agent_not_active", "not_parent"], abstains: [] },
  fail: { modelled: ["unknown_ref", "duplicate_return"], abstains: [] },
  tick: { modelled: ["malformed_payload"], abstains: [] },
  raiseQuestion: { modelled: ["unknown_ref", "invalid_lifecycle"], abstains: [] },
  submitFeedback: { modelled: ["unknown_ref", "invalid_lifecycle", "self_judgment", "malformed_payload"], abstains: [] },
  halt: { modelled: ["malformed_payload", "invalid_lifecycle"], abstains: [] },
};

// ---------- predict ----------

export function predict(m: M, e: Event): Prediction {
  const cost = FUEL[e.kind] ?? 1;
  if (m.logIds.has(e.id)) return { verdict: "duplicate", fuel: m.halt !== undefined ? 0 : Math.min(cost, m.fuel.remaining) };
  if (m.halt !== undefined) return { verdict: "reject", reason: "halted", orEarlier: [], fuel: 0 };
  if (m.seeded && m.fuel.remaining < cost) return { verdict: "reject", reason: "fuel_exhausted", orEarlier: [], fuel: m.fuel.remaining };
  const w = walk(COMMON, m, e);
  if ("reason" in w) return { verdict: "reject", reason: w.reason, orEarlier: w.orEarlier, fuel: cost };
  const kindChecks = KIND[e.kind] ?? [];
  // Step 8 (refs) and step 9 (stale_dependency of appended records) live inside each kind's list.
  const k = walk(kindChecks, m, e);
  if ("reason" in k) return { verdict: "reject", reason: k.reason, orEarlier: k.orEarlier, fuel: cost };
  return { verdict: "accept", fuel: cost, partial: k.partial };
}

export { ACTIVE, descendants };

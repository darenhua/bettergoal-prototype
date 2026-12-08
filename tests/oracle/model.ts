// Independent reference oracle: the model state and the projections it recomputes from the event log.
// Written from contract v3.4 prose (§3–§8). It imports contract/ types only and never core/.
// It is a small model, not a second reducer: it tracks exactly what the five projections need
// (ownership, authority/acceptance, budget accounting, workspace head, actor tree) and what the
// halt predicate and the accept/reject prediction read. Anything else is an explicit abstention.

import type {
  Agent, AnyArtifact, AuthorityPolicy, DagArtifact, DagNode, HaltReason, Idea, Integration, Judgment, Message,
  Problem, Qualification, Ref, Reservation, ResultsArtifact, ReviewItem, Snapshot, Standing, Subject, Attempt,
  Invalidation, QualificationKey, VerifierSlot,
} from "../../contract/index.js";
import { keyOf, refKey, sameKey, subjectOfRef } from "./tables.js";

export type PE = {
  readonly id?: string; readonly cause?: string; readonly subjectObj?: Subject; readonly contractRef?: Ref;
  readonly kind: "dispatchTurn" | "deliver" | "wake" | "cancelActor" | "runVerifier" | "requestReview" | "halted";
  readonly agent?: string; readonly message?: string; readonly review?: string; readonly subject?: string;
  readonly contract?: string; readonly slot?: string; readonly reason?: string;
};
export const peKey = (e: PE): string => [e.kind, e.agent, e.message, e.review, e.subject, e.contract, e.slot, e.reason].map((x) => x ?? "").join("|");

export type M = {
  seeded: boolean; clock: number; fuel: { initial: number; remaining: number }; halt?: HaltReason;
  budget: { initial: number; free: number; reserve: number; spent: number; reserveSeed: number };
  slots: { capacity: number; holders: string[] };
  policy: AuthorityPolicy;
  logIds: Set<string>;
  usedIds: Set<string>;
  rootDag: string;
  problems: Map<string, Problem[]>; ideas: Map<string, Idea[]>;
  art: Map<string, AnyArtifact[]>;
  judgments: Map<string, Judgment>;
  standing: Map<string, Standing>;
  snapshots: Map<string, Snapshot>; integrations: Map<string, Integration>;
  quals: Map<string, Qualification>; revoked: Set<string>;
  agents: Map<string, Agent>; mail: Map<string, Message[]>; res: Map<string, Reservation>; attempts: Map<string, Attempt>;
  items: Map<string, ReviewItem>;
  pending: PE[];
  /** Effects emitted by the last applied event, in order (the toy step renders them). */
  emitted: PE[];
  revocations: Map<string, unknown>;
  /** Σ of the fuel every processed event charged so far (§7, §8.6: the seed's `remaining` is its `fuel` minus this). */
  used: number;
};

export function emptyModel(): M {
  return {
    seeded: false, clock: 0, fuel: { initial: Number.MAX_SAFE_INTEGER, remaining: Number.MAX_SAFE_INTEGER },
    budget: { initial: 0, free: 0, reserve: 0, spent: 0, reserveSeed: 0 }, slots: { capacity: 0, holders: [] },
    policy: { rules: [], maxRetries: 0, maxDepth: 0, reviewReserveMin: 0, assessorKeys: { reviewer: [], verifier: [], human: [] } },
    logIds: new Set(), usedIds: new Set(), rootDag: "",
    problems: new Map(), ideas: new Map(), art: new Map(), judgments: new Map(), standing: new Map(),
    snapshots: new Map(), integrations: new Map(), quals: new Map(), revoked: new Set(),
    agents: new Map(), mail: new Map(), res: new Map(), attempts: new Map(), items: new Map(), pending: [], emitted: [], revocations: new Map(), used: 0,
  };
}

export const ACTIVE = ["queued", "running", "waiting"];
export const isActive = (a: Agent): boolean => ACTIVE.includes(a.status);

// ---------- lookups ----------

export function versionsOf(m: M, id: string): readonly unknown[] {
  if (id.startsWith("p:")) return m.problems.get(id) ?? [];
  if (id.startsWith("i:")) return m.ideas.get(id) ?? [];
  return m.art.get(id) ?? [];
}
export const latestV = (m: M, id: string): number => versionsOf(m, id).length;
export const refExists = (m: M, r: Ref): boolean => r.v >= 1 && r.v <= latestV(m, r.id);

export function dagAt(m: M, r: Ref): DagArtifact | undefined {
  const a = m.art.get(r.id)?.[r.v - 1];
  return a !== undefined && a.kind === "dag" ? a : undefined;
}
export const nodeAt = (m: M, dag: Ref, node: string): DagNode | undefined => dagAt(m, dag)?.content.nodes.find((n) => n.id === node);
export const sheetAt = (m: M, r: Ref): ResultsArtifact | undefined => {
  const a = m.art.get(r.id)?.[r.v - 1];
  return a !== undefined && a.kind === "results" ? a : undefined;
};
export const sheetLatest = (m: M, id: string): ResultsArtifact | undefined => {
  const l = m.art.get(id);
  const a = l?.[l.length - 1];
  return a !== undefined && a.kind === "results" ? a : undefined;
};

export function subjectExists(m: M, s: Subject): boolean {
  switch (s.kind) {
    case "problem": case "idea": case "artifact": return refExists(m, s.ref);
    case "node": return nodeAt(m, s.dag, s.node) !== undefined;
    case "judgment": return m.judgments.has(s.id);
  }
}

export function isCurrent(m: M, s: Subject): boolean {
  switch (s.kind) {
    case "problem": case "idea": case "artifact": return s.ref.v === latestV(m, s.ref.id);
    case "node": return s.dag.v === latestV(m, s.dag.id);
    case "judgment": return true;
  }
}

export const standingOf = (m: M, s: Subject): Standing | undefined => m.standing.get(keyOf(s));
export const validAccepted = (m: M, s: Subject): boolean => {
  const st = standingOf(m, s);
  return st !== undefined && st.tier === "accepted" && st.invalid === undefined;
};
export const isInvalid = (m: M, s: Subject): boolean => standingOf(m, s)?.invalid !== undefined;

/** The newest ResultsSheet that must be judged for a node: its pinned sheet, current version. */
export const nodeSheetId = (n: DagNode): string => n.results;

// ---------- sheetOf (§6.1) ----------

export function sheetOf(m: M, s: Subject): string | undefined {
  if (s.kind === "node") return nodeAt(m, s.dag, s.node)?.results;
  if (s.kind !== "artifact") return undefined;
  const a = m.art.get(s.ref.id)?.[s.ref.v - 1];
  if (a === undefined) return undefined;
  if (a.kind === "dag") return a.content.results;
  if (a.kind !== "other") return undefined;
  if (a.authoredBy.kind !== "agent") return undefined;
  const author = a.authoredBy.agent;
  for (const at of m.attempts.values()) {
    if (at.agent !== author || at.disposition !== "work" || at.outcome !== "completed") continue;
    if (m.res.get(at.reservation)?.purpose !== "work") continue;
    if (!at.outputRefs.some((r) => r.id === s.ref.id)) continue;
    return nodeAt(m, at.node.dag, at.node.node)?.results;
  }
  return undefined;
}

/** The node whose sheet judges an `other` artifact (the producing attempt's node), or the subject's own node. */
export function contractPin(m: M, s: Subject): Ref | undefined {
  if (s.kind === "node") return nodeAt(m, s.dag, s.node)?.contract;
  if (s.kind === "artifact") {
    const a = m.art.get(s.ref.id)?.[s.ref.v - 1];
    if (a?.kind === "other" && a.authoredBy.kind === "agent") {
      const author = a.authoredBy.agent;
      for (const at of m.attempts.values()) {
        if (at.agent === author && at.disposition === "work" && at.outputRefs.some((r) => r.id === s.ref.id)) return nodeAt(m, at.node.dag, at.node.node)?.contract;
      }
    }
  }
  return undefined;
}

// ---------- validity edges (§5) ----------

export function acceptanceDeps(m: M, s: Subject): Subject[] {
  switch (s.kind) {
    case "idea": {
      const i = m.ideas.get(s.ref.id)?.[s.ref.v - 1];
      return i === undefined ? [] : [{ kind: "problem", ref: i.problem }, ...i.deps.map(subjectOfRef), ...i.reuses.map(subjectOfRef)];
    }
    case "artifact": {
      const a = m.art.get(s.ref.id)?.[s.ref.v - 1];
      return a === undefined ? [] : a.dependsOn.map(subjectOfRef);
    }
    case "node": {
      const n = nodeAt(m, s.dag, s.node);
      return n === undefined ? [] : n.prerequisites.map((p) => ({ kind: "node", dag: s.dag, node: p }) as Subject);
    }
    default: return [];
  }
}

export function premises(m: M, s: Subject): Subject[] {
  if (s.kind === "node") {
    const n = nodeAt(m, s.dag, s.node);
    return n === undefined ? [] : [{ kind: "idea", ref: n.idea }];
  }
  if (s.kind !== "artifact") return [];
  const a = m.art.get(s.ref.id)?.[s.ref.v - 1];
  if (a?.kind === "dag") return [{ kind: "artifact", ref: a.content.targetSpec }];
  if (a?.kind === "spec") return [...Object.values(a.content.selected).map((r) => ({ kind: "idea", ref: r }) as Subject), ...a.content.assumptions.map(subjectOfRef)];
  return [];
}

/** A delegating node's child-DAG aggregate: the latest version of its child DAG. */
export function childAggregate(m: M, s: Subject): Subject | undefined {
  if (s.kind !== "node") return undefined;
  const child = nodeAt(m, s.dag, s.node)?.childDag;
  if (child === undefined) return undefined;
  const v = latestV(m, child);
  return v === 0 ? undefined : { kind: "artifact", ref: { id: child, v } };
}

export function validityKeys(m: M, s: Subject): string[] {
  const agg = childAggregate(m, s);
  return [...acceptanceDeps(m, s), ...premises(m, s), ...(agg === undefined ? [] : [agg])].map(keyOf);
}

// ---------- aggregation (§6) ----------

export type SlotVerdict = "accept" | "reject" | "uncertain" | "missing" | "unqualified";
/**
 * One slot's result. `accept` is the cited judgment of §6 (the smallest-ID applicable accept, present only when the slot has no
 * applicable reject or uncertain). `accepts` is every applicable accept of the slot in ascending ID order: the attempt binding
 * of §6 (v3.4, D094) and the evidence test of I13.4 read it.
 */
export type SlotResult = { slot: VerifierSlot; verdict: SlotVerdict; accept?: Judgment; accepts: readonly Judgment[] };
export type Aggregate = {
  readonly kind: "empty" | "accept" | "reject" | "unresolved";
  readonly slots: readonly SlotResult[];
  readonly reason?: "missing_required_slot" | "required_uncertain" | "required_unqualified";
};

/** IDs are compared as plain strings (code units), the one total order the contract's "smallest ID" can mean. */
const byId = (a: { readonly id: string }, b: { readonly id: string }): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function authoredBySubject(m: M, s: Subject, agent: string, contract: Ref): boolean {
  if (s.kind === "artifact") {
    const a = m.art.get(s.ref.id)?.[s.ref.v - 1];
    return a?.authoredBy.kind === "agent" && a.authoredBy.agent === agent;
  }
  if (s.kind === "node") {
    return [...m.attempts.values()].some((t) => t.agent === agent && t.disposition === "work" && m.res.get(t.reservation)?.purpose === "work" && t.node.node === s.node && t.node.dag.id === s.dag.id && refKey(t.contract) === refKey(contract));
  }
  return false;
}

export function applicable(m: M, j: Judgment, slot: VerifierSlot, subject: Subject): boolean {
  if (!slot.accepts.some((k) => sameKey(k, j.assessorKey))) return false;
  if (j.qualification === undefined) return false;
  const q = m.quals.get(j.qualification);
  if (q === undefined || !sameKey(q.key, j.assessorKey) || m.revoked.has(q.id)) return false;
  if (j.assessor.kind === "agent" && authoredBySubject(m, subject, j.assessor.agent, j.contract)) return false;
  return true;
}

export function aggregate(m: M, subject: Subject, sheetId: string): Aggregate {
  const sheet = sheetLatest(m, sheetId);
  if (sheet === undefined) return { kind: "empty", slots: [] };
  const contract: Ref = { id: sheetId as Ref["id"], v: sheet.v };
  const sk = keyOf(subject);
  const slots = sheet.content.slots.map((slot) => {
    const js = [...m.judgments.values()].filter((j) => keyOf(j.subject) === sk && refKey(j.contract) === refKey(contract) && j.slot === slot.id);
    const ap = js.filter((j) => applicable(m, j, slot, subject));
    const rej = ap.find((j) => j.verdict === "reject");
    const unc = ap.find((j) => j.verdict === "uncertain");
    const accepts = ap.filter((j) => j.verdict === "accept").sort(byId);
    const acc = accepts[0];
    const verdict: SlotVerdict = rej ? "reject" : unc ? "uncertain" : acc ? "accept" : js.length > 0 ? "unqualified" : "missing";
    return { slot, verdict, accepts, ...(acc !== undefined && !rej && !unc ? { accept: acc } : {}) };
  });
  const req = slots.filter((x) => x.slot.required);
  if (req.length === 0) return { kind: "empty", slots };
  if (req.some((x) => x.verdict === "reject")) return { kind: "reject", slots };
  if (req.every((x) => x.verdict === "accept")) return { kind: "accept", slots };
  // §8.2 names the three reasons as `missing_required_slot / required_uncertain / required_unqualified`, and §8.1 says
  // alternatives apply in the order the condition names them: any missing slot first, then any uncertain, then unqualified (defect D049).
  const reason = req.some((x) => x.verdict === "missing") ? "missing_required_slot" : req.some((x) => x.verdict === "uncertain") ? "required_uncertain" : "required_unqualified";
  return { kind: "unresolved", slots, reason };
}

/**
 * The attempt binding of §6 (v3.4, D094): for each required slot of `agg`, the smallest-ID applicable accept that names `attempt`.
 * Undefined when some required slot has none (or there is no required slot). A reject or uncertain is not read here: it vetoes
 * whatever attempt it names, which `aggregate` has already decided.
 */
export function acceptsNaming(agg: Aggregate, attempt: string): Judgment[] | undefined {
  const req = agg.slots.filter((x) => x.slot.required);
  if (req.length === 0) return undefined;
  const out: Judgment[] = [];
  for (const x of req) {
    const j = x.accepts.find((a) => a.attempt === attempt);
    if (j === undefined) return undefined;
    out.push(j);
  }
  return out;
}

/**
 * The DAG IDs a plan delegates to (§6, I13.4): the `childDag` of each node of `dag` (that one revision), then, for every DAG so
 * reached, the `childDag` of the nodes of any of its revisions, transitively. `dag` itself is never reached again.
 */
export function delegatedDags(m: M, dag: DagArtifact): Set<string> {
  const seen = new Set<string>([dag.id]);
  const out = new Set<string>();
  const todo: string[] = dag.content.nodes.flatMap((n) => (n.childDag === undefined ? [] : [n.childDag as string]));
  for (let id = todo.pop(); id !== undefined; id = todo.pop()) {
    if (seen.has(id)) continue;
    seen.add(id);
    out.add(id);
    for (const rev of m.art.get(id) ?? []) if (rev.kind === "dag") for (const n of rev.content.nodes) if (n.childDag !== undefined) todo.push(n.childDag as string);
  }
  return out;
}

/**
 * The produced workspace versions of the plan `dag` (§6, I13.4, v3.4, D096), as `ws@k` keys: version k >= 2 of a Workspace whose
 * making integration (`resultVersion = k`) is of a node of `dag` itself (that revision), or of a node of any revision of a delegated DAG.
 */
export function producedWorkspaceVersions(m: M, dag: DagArtifact): Set<string> {
  const below = delegatedDags(m, dag);
  const out = new Set<string>();
  for (const g of m.integrations.values()) {
    if (g.resultVersion < 2) continue;
    if ((g.node.dag.id === dag.id && g.node.dag.v === dag.v) || below.has(g.node.dag.id)) out.add(`${g.workspace}@${g.resultVersion}`);
  }
  return out;
}

/** A judgment whose evidence includes a produced workspace version of `dag`. */
export const citesProduced = (j: Judgment, produced: ReadonlySet<string>): boolean => j.evidence.some((r) => produced.has(refKey(r)));

/** I13.4: some applicable accept on a required slot of the DAG's aggregate sheet cites a produced workspace version of the plan. */
export function hasIndependentAccept(m: M, subject: Subject, agg: Aggregate): boolean {
  const dag = subject.kind === "artifact" ? dagAt(m, subject.ref) : undefined;
  if (dag === undefined) return false;
  const produced = producedWorkspaceVersions(m, dag);
  return agg.slots.some((x) => x.slot.required && x.accepts.some((j) => citesProduced(j, produced)));
}

// ---------- invalidation and staleness cascades (§5) ----------

function setInvalid(m: M, key: string, inv: Invalidation): boolean {
  const st = m.standing.get(key);
  if (st === undefined || st.invalid !== undefined) return false;
  m.standing.set(key, { ...st, invalid: inv });
  return true;
}

function dependentsOf(m: M, key: string): string[] {
  const out: string[] = [];
  for (const [k, st] of m.standing) {
    if (st.invalid !== undefined) continue;
    const deps = st.tier === "accepted" && st.basis !== undefined ? st.basis.deps : validityKeys(m, st.subject);
    if (deps.includes(key)) out.push(k);
  }
  return out;
}

/** Mark `key` invalid, then cascade `stale` (cause dependency) to everything whose edges include an invalid subject. */
export function invalidate(m: M, key: string, inv: Invalidation, eventId: string): void {
  if (!setInvalid(m, key, inv)) return;
  for (const d of dependentsOf(m, key)) invalidate(m, d, { kind: "stale", cause: { kind: "dependency", subject: key }, event: eventId as Invalidation["event"] }, eventId);
}

/** Supersession of `oldKey` (§5): valid accepted current subjects with the old version in basis.deps go stale. */
export function supersede(m: M, oldKey: string, eventId: string): void {
  for (const [k, st] of [...m.standing]) {
    if (st.tier !== "accepted" || st.invalid !== undefined || st.basis === undefined || !st.basis.deps.includes(oldKey)) continue;
    if (!isCurrent(m, st.subject)) continue;
    invalidate(m, k, { kind: "stale", cause: { kind: "superseded", subject: oldKey }, event: eventId as Invalidation["event"] }, eventId);
  }
}

/** A new contract version marks stale every subject whose basis.contract is the old version. */
export function contractSuperseded(m: M, old: Ref, eventId: string): void {
  for (const [k, st] of [...m.standing]) {
    if (st.tier === "accepted" && st.invalid === undefined && st.basis !== undefined && refKey(st.basis.contract) === refKey(old)) {
      invalidate(m, k, { kind: "stale", cause: { kind: "contract_superseded", contract: old as Ref<`sheet:${string}`> }, event: eventId as Invalidation["event"] }, eventId);
    }
  }
}

export function tierFor(m: M, role: string | undefined, kind: string): "proposed" | "authorized" {
  return m.policy.rules.some((r) => r.role === role && r.command === kind && r.grants === "authorized") ? "authorized" : "proposed";
}

export function addStanding(m: M, s: Subject, tier: "proposed" | "authorized"): void {
  const k = keyOf(s);
  if (!m.standing.has(k)) m.standing.set(k, { subject: s, tier });
}

export function descendants(m: M, id: string): Agent[] {
  const a = m.agents.get(id);
  if (a === undefined) return [];
  return a.children.flatMap((c) => { const x = m.agents.get(c); return x === undefined ? [] : [x, ...descendants(m, c)]; });
}

export const keyListed = (list: readonly QualificationKey[], k: QualificationKey): boolean => list.some((x) => sameKey(x, k));

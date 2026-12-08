// Read-only views over `State`: version lookups, subject keys, validity edges, `sheetOf`, aggregation.
// The core's own implementations of the contract's definitions (§4–§6.1). The reducer never imports
// contract/invariants.ts, so a bug in a definition cannot hide behind a shared helper; tests compare
// these functions with the contract's on every state they reach.

import type {
  Agent, AgentId, AgentStatus, AnyArtifact, Attempt, DagArtifact, DagId, DagNode, Judgment, JudgmentId, NodeId,
  QualificationId, QualificationKey, Ref, ResultsArtifact, SheetId, SlotId, Standing, State, Subject, SubjectKey,
  VerifierSlot, 
} from "../contract/index.js";

export const has = (r: object, k: string): boolean => Object.prototype.hasOwnProperty.call(r, k);
export const entries = <K extends string, V>(r: Readonly<Record<K, V>>): [K, V][] => Object.entries(r) as [K, V][];
export const ACTIVE: ReadonlySet<AgentStatus> = new Set<AgentStatus>(["queued", "running", "waiting"]);
export const isActive = (a: Agent | undefined): a is Agent => a !== undefined && ACTIVE.has(a.status);
export const sameRef = (a: Ref, b: Ref): boolean => a.id === b.id && a.v === b.v;
export const sameKey = (a: QualificationKey, b: QualificationKey): boolean =>
  a.assessor === b.assessor && a.version === b.version && a.scopeTag === b.scopeTag;
export const listed = (ks: readonly QualificationKey[], k: QualificationKey): boolean => ks.some((x) => sameKey(x, k));

export function subjectKey(s: Subject): SubjectKey {
  switch (s.kind) {
    case "problem": case "idea": case "artifact": return `${s.kind}:${s.ref.id}@${s.ref.v}`;
    case "node": return `node:${s.dag.id}@${s.dag.v}/${s.node}`;
    case "judgment": return `judgment:${s.id}`;
  }
}

export function refKey(r: Ref): SubjectKey {
  if (r.id.startsWith("p:")) return `problem:${r.id}@${r.v}`;
  if (r.id.startsWith("i:")) return `idea:${r.id}@${r.v}`;
  return `artifact:${r.id}@${r.v}`;
}

export const nodeSubject = (dag: Ref<DagId>, node: NodeId): Subject => ({ kind: "node", dag: { id: dag.id, v: dag.v }, node });
export const artifactSubject = (ref: Ref): Subject => ({ kind: "artifact", ref: { id: ref.id, v: ref.v } });

export function versionsOf(s: State, id: string): readonly { v: number }[] | undefined {
  const pick = (r: object): readonly { v: number }[] | undefined => (has(r, id) ? (r as Record<string, readonly { v: number }[]>)[id] : undefined);
  if (id.startsWith("p:")) return pick(s.problems);
  if (id.startsWith("i:")) return pick(s.ideas);
  if (id.startsWith("spec:")) return pick(s.artifacts.spec);
  if (id.startsWith("dag:")) return pick(s.artifacts.dag);
  if (id.startsWith("ws:")) return pick(s.artifacts.workspace);
  if (id.startsWith("sheet:")) return pick(s.artifacts.results);
  if (id.startsWith("trust:")) return pick(s.artifacts.trust);
  if (id.startsWith("art:")) return pick(s.artifacts.other);
  return undefined;
}

export const latestV = (s: State, id: string): number => versionsOf(s, id)?.length ?? 0;
export const refExists = (s: State, r: Ref): boolean => {
  const vs = versionsOf(s, r.id);
  return vs !== undefined && Number.isInteger(r.v) && r.v >= 1 && r.v <= vs.length;
};
export const isLatest = (s: State, r: Ref): boolean => refExists(s, r) && r.v === latestV(s, r.id);
export const dagAt = (s: State, r: Ref<DagId>): DagArtifact | undefined => s.artifacts.dag[r.id]?.[r.v - 1];
export const latestDag = (s: State, id: DagId): DagArtifact | undefined => s.artifacts.dag[id]?.at(-1);
export const sheetAt = (s: State, r: Ref<SheetId>): ResultsArtifact | undefined => s.artifacts.results[r.id]?.[r.v - 1];
export const latestSheetRef = (s: State, id: SheetId): Ref<SheetId> => ({ id, v: latestV(s, id) });
export const currentDags = (s: State): DagArtifact[] => Object.values(s.artifacts.dag).flatMap((vs) => (vs.length > 0 ? [vs[vs.length - 1]!] : []));
export const nodeOf = (d: DagArtifact | undefined, id: NodeId): DagNode | undefined => d?.content.nodes.find((n) => n.id === id);
export const artifactAt = (s: State, r: Ref): AnyArtifact | undefined => (versionsOf(s, r.id) as readonly AnyArtifact[] | undefined)?.[r.v - 1];

export function subjectExists(s: State, subj: Subject): boolean {
  switch (subj.kind) {
    case "problem": case "idea": case "artifact": return refExists(s, subj.ref);
    case "node": return nodeOf(dagAt(s, subj.dag), subj.node) !== undefined;
    case "judgment": return has(s.judgments, subj.id);
  }
}

/** False when a versioned subject key names an older version than the latest (judgment keys are always current). */
export function keyIsCurrent(s: State, key: SubjectKey): boolean {
  const m = /^(problem|idea|artifact|node):([^@]+)@(\d+)/.exec(key);
  return m === null || Number(m[3]) === latestV(s, m[2]!);
}

/** Whether `subj` is the latest version, or a node of its DAG's current revision. */
export const subjectCurrent = (s: State, subj: Subject): boolean => subj.kind === "judgment" || keyIsCurrent(s, subjectKey(subj));

export function structuralDeps(s: State, subj: Subject): SubjectKey[] {
  switch (subj.kind) {
    case "artifact": return (artifactAt(s, subj.ref)?.dependsOn ?? []).map(refKey);
    case "idea": {
      const i = s.ideas[subj.ref.id]?.[subj.ref.v - 1];
      return i ? [i.problem, ...i.deps, ...i.reuses].map(refKey) : [];
    }
    case "node": return (nodeOf(dagAt(s, subj.dag), subj.node)?.prerequisites ?? []).map((p) => `node:${subj.dag.id}@${subj.dag.v}/${p}`);
    default: return [];
  }
}

export type Premise = { readonly key: SubjectKey; readonly current: boolean };

/** Premises: relied on without acceptance. A DAG's target Spec must also be current; Idea premises need not be. */
export function premises(s: State, subj: Subject): Premise[] {
  if (subj.kind === "node") {
    const n = nodeOf(dagAt(s, subj.dag), subj.node);
    return n ? [{ key: refKey(n.idea), current: false }] : [];
  }
  if (subj.kind === "artifact" && subj.ref.id.startsWith("dag:")) {
    const d = dagAt(s, subj.ref as Ref<DagId>);
    return d ? [{ key: refKey(d.content.targetSpec), current: true }] : [];
  }
  if (subj.kind === "artifact" && subj.ref.id.startsWith("spec:")) {
    const sp = s.artifacts.spec[subj.ref.id as `spec:${string}`]?.[subj.ref.v - 1];
    return sp ? [...Object.values(sp.content.selected), ...sp.content.assumptions].map((r) => ({ key: refKey(r), current: false })) : [];
  }
  return [];
}

export const validityEdges = (s: State, subj: Subject): SubjectKey[] => [...structuralDeps(s, subj), ...premises(s, subj).map((p) => p.key)];

export const childDagOf = (s: State, subj: Subject): DagId | undefined =>
  subj.kind === "node" ? nodeOf(dagAt(s, subj.dag), subj.node)?.childDag : undefined;

/** Parses a subject key back into its subject. */
export function subjectOfKey(key: SubjectKey): Subject | undefined {
  const n = /^node:(dag:[^@]+)@(\d+)\/(.+)$/.exec(key);
  if (n) return { kind: "node", dag: { id: n[1] as DagId, v: Number(n[2]) }, node: n[3] as NodeId };
  const v = /^(problem|idea|artifact):(.+)@(\d+)$/.exec(key);
  if (v) return { kind: v[1], ref: { id: v[2], v: Number(v[3]) } } as Subject;
  const j = /^judgment:(.+)$/.exec(key);
  return j ? { kind: "judgment", id: j[1] as JudgmentId } : undefined;
}

export const isValidAccepted = (st: Standing | undefined): boolean => st !== undefined && st.tier === "accepted" && st.invalid === undefined;

/** Invalid when its own standing is, or when a structural dependency or premise is, transitively. */
export function invalidAt(s: State, key: SubjectKey, seen: Set<string> = new Set()): boolean {
  if (s.standing[key]?.invalid !== undefined) return true;
  if (seen.has(key)) return false;
  seen.add(key);
  const subj = s.standing[key]?.subject ?? subjectOfKey(key);
  return subj !== undefined && validityEdges(s, subj).some((d) => invalidAt(s, d, seen));
}

/** One basis dependency: a premise needs validity only; anything else needs acceptance; currency is optional. */
export function depHolds(s: State, subj: Subject, d: SubjectKey, checkCurrent: boolean): boolean {
  const premise = structuralDeps(s, subj).includes(d) ? undefined : premises(s, subj).find((p) => p.key === d);
  if (premise) return !invalidAt(s, d) && (!checkCurrent || !premise.current || keyIsCurrent(s, d));
  return isValidAccepted(s.standing[d]) && (!checkCurrent || keyIsCurrent(s, d));
}

export const latestDagAccepted = (s: State, id: DagId): boolean => {
  const n = s.artifacts.dag[id]?.length ?? 0;
  return n > 0 && isValidAccepted(s.standing[`artifact:${id}@${n}`]);
};

/** The root DAG is the one the first accepted seed event installed. */
export function rootDagId(s: State): DagId | undefined {
  const e = s.log.find((x) => x.event.kind === "seed" && x.disposition.kind === "accepted")?.event;
  return e?.kind === "seed" ? e.payload.dag.id : undefined;
}

/**
 * The sheet that judges a subject (contract §6.1). A node: its `results` sheet. A DAG version: its
 * aggregate. An `other` artifact version: the sheet of the node of its author's completed work attempt
 * that lists the artifact. Anything else has no sheet.
 */
export function sheetOf(s: State, subj: Subject): SheetId | undefined {
  if (subj.kind === "node") return nodeOf(dagAt(s, subj.dag), subj.node)?.results;
  if (subj.kind !== "artifact") return undefined;
  if (subj.ref.id.startsWith("dag:")) return dagAt(s, subj.ref as Ref<DagId>)?.content.results;
  if (!subj.ref.id.startsWith("art:")) return undefined;
  const author = s.artifacts.other[subj.ref.id as `art:${string}`]?.[subj.ref.v - 1]?.authoredBy;
  if (author?.kind !== "agent") return undefined;
  const t = Object.values(s.attempts).find((x) => x.agent === author.agent);
  if (!t || t.outcome !== "completed" || t.disposition !== "work" || s.reservations[t.reservation]?.purpose !== "work") return undefined;
  if (!t.outputRefs.some((r) => r.id === subj.ref.id)) return undefined;
  return nodeOf(dagAt(s, t.node.dag), t.node.node)?.results;
}

// ---------------------------------------------------------------- aggregation (§6)

export type AggFlags = { readonly veto: boolean; readonly noSelf: boolean; readonly requiredVerifier: boolean };
export const ALL_ON: AggFlags = { veto: true, noSelf: true, requiredVerifier: true };

export type SlotVerdict = "accept" | "reject" | "uncertain" | "missing" | "unqualified";
export type SlotResult = { readonly slot: VerifierSlot; readonly verdict: SlotVerdict; readonly judgment?: JudgmentId; readonly accepts: readonly Judgment[] };

export const revokedSet = (s: State): Set<QualificationId> => new Set(Object.values(s.revocations).map((r) => r.qualification));

/** Applicable: exact key listed by the slot, the qualification exists with that key and is unrevoked. */
export function applicable(s: State, j: Judgment, slot: VerifierSlot, revoked: ReadonlySet<QualificationId>): boolean {
  if (!slot.accepts.some((k) => sameKey(k, j.assessorKey)) || j.qualification === undefined) return false;
  const q = s.qualifications[j.qualification];
  return q !== undefined && sameKey(q.key, j.assessorKey) && !revoked.has(j.qualification);
}

export const attemptNodeKey = (t: Attempt): SubjectKey => subjectKey(nodeSubject(t.node.dag, t.node.node));
export const isWorkReservation = (s: State, t: Attempt): boolean => s.reservations[t.reservation]?.purpose === "work";

/** Completed work attempts on a node key under a contract version (reservation purpose work, disposition work). */
export const completedWork = (s: State, key: SubjectKey, c: Ref<SheetId>): Attempt[] =>
  Object.values(s.attempts).filter((t) => attemptNodeKey(t) === key && sameRef(t.contract, c) && t.outcome === "completed" && t.disposition === "work" && isWorkReservation(s, t));

/** The agents whose own judgments never count for `subj` under `contract` (no-self-acceptance). */
export function authorsOf(s: State, subj: Subject, contract: Ref<SheetId>): Set<AgentId> {
  const out = new Set<AgentId>();
  if (subj.kind === "node") {
    const k = subjectKey(subj);
    for (const t of Object.values(s.attempts)) if (attemptNodeKey(t) === k && sameRef(t.contract, contract) && isWorkReservation(s, t)) out.add(t.agent);
    return out;
  }
  const a = subj.kind === "problem" ? s.problems[subj.ref.id]?.[subj.ref.v - 1]?.authoredBy
    : subj.kind === "idea" ? s.ideas[subj.ref.id]?.[subj.ref.v - 1]?.authoredBy
    : subj.kind === "artifact" ? artifactAt(s, subj.ref)?.authoredBy
    : undefined;
  if (a?.kind === "agent") out.add(a.agent);
  return out;
}

function slotResult(s: State, subj: Subject, contract: Ref<SheetId>, slot: VerifierSlot, authors: ReadonlySet<AgentId>, revoked: ReadonlySet<QualificationId>): SlotResult {
  const k = subjectKey(subj);
  const all = Object.values(s.judgments).filter((j) => subjectKey(j.subject) === k && sameRef(j.contract, contract) && j.slot === slot.id &&
    !(j.assessor.kind === "agent" && authors.has(j.assessor.agent)));
  const app = all.filter((j) => applicable(s, j, slot, revoked)).sort((a, b) => (a.id < b.id ? -1 : 1));
  const pick = (v: Judgment["verdict"]): Judgment | undefined => app.find((j) => j.verdict === v);
  const accepts = app.filter((j) => j.verdict === "accept");
  const rej = pick("reject"), unc = pick("uncertain"), acc = pick("accept");
  if (rej) return { slot, verdict: "reject", judgment: rej.id, accepts };
  if (unc) return { slot, verdict: "uncertain", judgment: unc.id, accepts };
  if (acc) return { slot, verdict: "accept", judgment: acc.id, accepts };
  return { slot, verdict: all.length > 0 ? "unqualified" : "missing", accepts };
}

/** The verdict of every slot of the contract (required or not) over applicable judgments for (subject, contract version, slot), §6. */
export function allSlotResults(s: State, subj: Subject, contract: Ref<SheetId>, f: AggFlags = ALL_ON): SlotResult[] {
  const slots = sheetAt(s, contract)?.content.slots ?? [];
  const authors = f.noSelf ? authorsOf(s, subj, contract) : new Set<AgentId>();
  const revoked = revokedSet(s);
  const base = slots.map((slot) => slotResult(s, subj, contract, slot, authors, revoked));
  if (f.veto) return base;
  // Guard `veto` disabled (SUBSTITUTIONS): a passing deterministic slot, or an accept with confidence ≥ 0.9, overrides reject/uncertain.
  const detPasses = base.some((r) => r.slot.required && r.slot.kind === "deterministic" && r.verdict === "accept");
  return base.map((r): SlotResult => {
    if (r.verdict !== "reject" && r.verdict !== "uncertain") return r;
    const confident = r.accepts.find((j) => (j.confidence ?? 0) >= 0.9);
    if (confident) return { slot: r.slot, verdict: "accept", judgment: confident.id, accepts: r.accepts };
    return detPasses ? { slot: r.slot, verdict: "accept", ...(r.judgment !== undefined ? { judgment: r.judgment } : {}), accepts: r.accepts } : r;
  });
}

/** Per required slot: the verdict over applicable judgments for (subject, contract version, slot), §6. */
export const slotResults = (s: State, subj: Subject, contract: Ref<SheetId>, f: AggFlags = ALL_ON): SlotResult[] =>
  allSlotResults(s, subj, contract, f).filter((r) => r.slot.required);

export type Aggregate = "accept" | "reject" | "unresolved";
export function aggregateOf(results: readonly SlotResult[], f: AggFlags = ALL_ON): Aggregate {
  if (results.some((r) => r.verdict === "reject")) return "reject";
  if (!f.requiredVerifier) return results.every((r) => r.verdict !== "uncertain") ? "accept" : "unresolved";
  return results.length > 0 && results.every((r) => r.verdict === "accept") ? "accept" : "unresolved";
}

export const aggregate = (s: State, subj: Subject, contract: Ref<SheetId>, f: AggFlags = ALL_ON): Aggregate =>
  aggregateOf(slotResults(s, subj, contract, f), f);

/** The rejection reason for an unresolved aggregate: missing, then uncertain, then unqualified (§8.2 `commit`). */
export function unresolvedReason(results: readonly SlotResult[]): "missing_required_slot" | "required_uncertain" | "required_unqualified" {
  if (results.some((r) => r.verdict === "missing")) return "missing_required_slot";
  if (results.some((r) => r.verdict === "uncertain")) return "required_uncertain";
  if (results.some((r) => r.verdict === "unqualified")) return "required_unqualified";
  return "missing_required_slot";
}

/** The logical DAGs `dag` delegates to: its nodes' `childDag`s, and theirs through every revision, transitively (D096). */
function delegatedTo(s: State, dag: DagArtifact): ReadonlySet<DagId> {
  const reach = (id: DagId, seen: Set<DagId>): Set<DagId> => {
    if (seen.has(id)) return seen;
    seen.add(id);
    for (const rev of s.artifacts.dag[id] ?? []) for (const n of rev.content.nodes) if (n.childDag !== undefined) reach(n.childDag, seen);
    return seen;
  };
  const seen = new Set<DagId>([dag.id]);
  for (const n of dag.content.nodes) if (n.childDag !== undefined) reach(n.childDag, seen);
  seen.delete(dag.id);
  return seen;
}

/**
 * I13.4 (v3.4, D096): some judgment cites version k >= 2 of a Workspace that an integration produced for a node of `dag` itself
 * or of a DAG it delegates to. With `narrow` false (guard `evidence-produced` disabled) the v3.3 rule: any workspace or
 * other-artifact version that no attempt on the DAG listed as an output.
 */
export function citesIndependentEvidence(s: State, dag: DagArtifact, jids: readonly JudgmentId[], narrow = true): boolean {
  const cited = (jid: JudgmentId): readonly Ref[] => s.judgments[jid]?.evidence ?? [];
  if (!narrow) {
    const listed = new Set(Object.values(s.attempts).filter((t) => t.node.dag.id === dag.id).flatMap((t) => [...t.outputRefs, ...t.observations].map((r) => `${r.id}@${r.v}`)));
    return jids.some((jid) => cited(jid).some((r) => (r.id.startsWith("ws:") || r.id.startsWith("art:")) && !listed.has(`${r.id}@${r.v}`)));
  }
  const below = delegatedTo(s, dag);
  return jids.some((jid) => cited(jid).some((r) => Object.values(s.integrations).some((g) =>
    g.workspace === r.id && g.resultVersion === r.v && (below.has(g.node.dag.id) || (g.node.dag.id === dag.id && g.node.dag.v === dag.v)))));
}

/** Completed work attempts of a node that `integrate` can still take on the attempt's own account: current epoch, based on the head, writes allowed. */
export function integrableWork(s: State, dag: DagArtifact, n: DagNode, c: Ref<SheetId>): Attempt[] {
  const ws = s.artifacts.workspace[dag.content.workspace];
  const head = ws?.[ws.length - 1]?.content.head;
  return completedWork(s, subjectKey(nodeSubject({ id: dag.id, v: dag.v }, n.id)), c).filter((t) => {
    const cand = t.candidateSnapshot ? s.snapshots[t.candidateSnapshot] : undefined;
    return cand !== undefined && cand.parent === head && s.agents[t.agent]?.epoch === t.epoch && cand.writeSet.every((w) => n.target.allowedWrites.includes(w));
  });
}

/** Every required slot has an applicable accept that names `attempt` (D094): what `integrate` of that attempt needs on top of an `accept` aggregate. */
export function acceptsNaming(results: readonly SlotResult[], attempt: string): boolean {
  return results.length > 0 && results.every((r) => r.accepts.some((j) => j.attempt === attempt));
}

/** Applicable accepts on a required slot of the DAG's aggregate sheet (for the independent-evidence rule). */
export function dagAggregateAccepts(s: State, dag: DagArtifact, f: AggFlags = ALL_ON): JudgmentId[] {
  const ref: Ref<DagId> = { id: dag.id, v: dag.v };
  const agg = latestSheetRef(s, dag.content.results);
  return slotResults(s, artifactSubject(ref), agg, f).flatMap((r) => r.accepts.map((j) => j.id));
}

export function depthOf(s: State, id: AgentId): number {
  let d = 0;
  let p = s.agents[id]?.parent;
  const seen = new Set<string>();
  while (p !== undefined && !seen.has(p)) { seen.add(p); d++; p = s.agents[p]?.parent; }
  return d;
}

/** The sender's scope: its assigned DAG plus the child DAG of each node of that DAG's current revision (D056). */
export function scopeDags(s: State, a: Agent): Set<DagId> {
  const out = new Set<DagId>([a.assignment.dag.id]);
  for (const n of latestDag(s, a.assignment.dag.id)?.content.nodes ?? []) if (n.childDag) out.add(n.childDag);
  return out;
}

export function slotById(sheet: ResultsArtifact | undefined, id: SlotId): VerifierSlot | undefined {
  return sheet?.content.slots.find((x) => x.id === id);
}

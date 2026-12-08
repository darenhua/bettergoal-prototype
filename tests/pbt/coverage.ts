// Coverage the FV05 claim is judged on: are the generated runs deep and varied, or trivial? Everything here is a plain JSON object so shards can be
// merged and written as evidence. Counts are over sequences (how many reached it) or over events (how many were it), and each table says which.

import type { CoverageTag, EventKind, NodeStatus, State } from "../../contract/index.js";
import { projectResults } from "../../core/step.js";
import { COVERAGE_TAGS, NODE_STATUSES, TAG_DEFINITIONS } from "../scenarios/coverage.js";
import type { SeqResult } from "./check.js";
import type { Run } from "./gen.js";
import { MOVE_NAMES } from "./moves.js";
import { depthOf } from "./view.js";

type Rec = Record<string, number>;
export type KindRow = { total: number; accepted: number; rejected: number; duplicate: number };

export type Cov = {
  sequences: number;
  events: number;
  maxLength: number;
  lengthBuckets: Rec;
  byKind: Record<string, KindRow>;
  /** Rejection reasons over all events, and over the honest moves and the hostile injections separately. */
  reasons: Rec; reasonsHonest: Rec; reasonsHostile: Rec;
  honest: KindRow; hostile: KindRow;
  /** Node status: events in whose post-state some node had it (events), and sequences that ever had one (sequences). */
  nodeStatusEvents: Rec; nodeStatusSeqs: Rec;
  tagSeqs: Rec;
  /** Max actor-tree depth reached, per sequence (root = 0). */
  agentDepth: Rec;
  /** Max delegation depth of DAGs (root DAG = 0), per sequence. */
  dagDepth: Rec;
  milestones: Rec;
  halts: Rec;
  moves: Rec;
  hostileClasses: Record<string, KindRow & { reasons: Rec }>;
  oracle: { events: number; agree: number; abstained: number; classOnly: number; disagree: number; projection: number; sequences: number };
  maxAgents: number; maxDagRevisions: number; maxWorkspaceVersions: number; maxAttempts: number; maxJudgments: number;
};

const kindRow = (): KindRow => ({ total: 0, accepted: 0, rejected: 0, duplicate: 0 });
const bump = (r: Rec, k: string, n = 1): void => { r[k] = (r[k] ?? 0) + n; };

export function emptyCov(): Cov {
  return {
    sequences: 0, events: 0, maxLength: 0, lengthBuckets: {}, byKind: {}, reasons: {}, reasonsHonest: {}, reasonsHostile: {}, honest: kindRow(), hostile: kindRow(),
    nodeStatusEvents: {}, nodeStatusSeqs: {}, tagSeqs: {}, agentDepth: {}, dagDepth: {}, milestones: {}, halts: {}, moves: {}, hostileClasses: {},
    oracle: { events: 0, agree: 0, abstained: 0, classOnly: 0, disagree: 0, projection: 0, sequences: 0 },
    maxAgents: 0, maxDagRevisions: 0, maxWorkspaceVersions: 0, maxAttempts: 0, maxJudgments: 0,
  };
}

const MILESTONES: Record<string, (s: State) => boolean> = {
  "seeded": (s) => s.seeded,
  "an executor ran": (s) => Object.values(s.attempts).some((t) => t.outcome === "completed"),
  "a checkpoint reached the review queue": (s) => Object.values(s.reviewQueue).some((i) => i.status !== "planned"),
  "a reviewer judged": (s) => Object.values(s.judgments).some((j) => j.assessor.kind === "agent"),
  "a verifier judged": (s) => Object.values(s.judgments).some((j) => j.assessor.kind === "external" && j.assessor.source === "test-runner"),
  "a node was accepted": (s) => Object.entries(s.standing).some(([k, st]) => k.startsWith("node:") && st.tier === "accepted"),
  "a workspace integration": (s) => Object.keys(s.integrations).length > 0,
  "two integrations": (s) => Object.keys(s.integrations).length >= 2,
  "a delegated child DAG with an orchestrator": (s) => Object.values(s.agents).some((a) => a.role === "orchestrator" && a.parent !== undefined),
  "an executor under a child orchestrator (depth 2)": (s) => Object.values(s.agents).some((a) => a.role === "executor" && a.parent !== undefined && s.agents[a.parent]?.parent !== undefined),
  "a replan (DAG v2+)": (s) => Object.values(s.artifacts.dag).some((vs) => vs.length >= 2),
  "a steering message with an epoch bump": (s) => Object.values(s.agents).some((a) => a.epoch >= 1),
  "a stale acceptance (superseded or revoked)": (s) => Object.values(s.standing).some((st) => st.invalid?.kind === "stale"),
  "a rejection recorded at commit or integrate": (s) => Object.values(s.standing).some((st) => st.invalid?.kind === "rejected"),
  "a falsification": (s) => Object.values(s.standing).some((st) => st.invalid?.kind === "falsified"),
  "a qualification added": (s) => Object.keys(s.qualifications).length > 3,
  "a revocation": (s) => Object.keys(s.revocations).length > 0,
  "a produced artifact accepted": (s) => Object.entries(s.standing).some(([k, st]) => k.startsWith("artifact:art:") && st.tier === "accepted" && st.invalid === undefined),
  "an idea that reuses an accepted artifact": (s) => Object.values(s.ideas).some((vs) => vs.some((i) => i.reuses.length > 0)),
  "a question raised and answered": (s) => Object.values(s.reviewQueue).some((i) => i.questions.some((q) => q.status === "answered")),
  "a DAG aggregate accepted": (s) => Object.entries(s.standing).some(([k, st]) => k.startsWith("artifact:dag:") && st.tier === "accepted" && st.invalid === undefined),
  "a child DAG aggregate accepted": (s) => Object.entries(s.standing).some(([k, st]) => k.startsWith("artifact:dag:") && !k.startsWith("artifact:dag:root@") && st.tier === "accepted" && st.invalid === undefined),
  "a reservation settled": (s) => Object.values(s.reservations).some((r) => r.state === "settled"),
  "a budget refund (settled with unspent escrow)": (s) => Object.values(s.reservations).some((r) => r.state === "settled" && r.charged < r.envelope),
  "an observation attempt (stale return)": (s) => Object.values(s.attempts).some((t) => t.disposition === "observation"),
  "an agent failed by the controller": (s) => Object.values(s.attempts).some((t) => t.outcome === "failed" && t.id.startsWith("at:ev:")),
  "a cancelled actor": (s) => Object.values(s.agents).some((a) => a.status === "cancelled"),
  "the clock passed a deadline with work open": (s) => Object.values(s.agents).some((a) => a.cancelRequested),
  "fuel below half": (s) => s.fuel.remaining < s.fuel.initial / 2,
};
export const MILESTONE_NAMES = Object.keys(MILESTONES);

const dagDepthOf = (s: State): number => {
  const parent = new Map<string, string>();
  for (const [id, vs] of Object.entries(s.artifacts.dag)) for (const n of vs.at(-1)!.content.nodes) if (n.childDag !== undefined) parent.set(n.childDag, id);
  let best = 0;
  for (const id of Object.keys(s.artifacts.dag)) { let d = 0; for (let p = parent.get(id); p !== undefined && d < 20; p = parent.get(p)) d++; best = Math.max(best, d); }
  return best;
};

export function record(cov: Cov, run: Run, r: SeqResult): void {
  const n = run.events.length;
  cov.sequences++;
  cov.events += n;
  cov.maxLength = Math.max(cov.maxLength, n);
  bump(cov.lengthBuckets, `${Math.floor((n - 1) / 20) * 20 + 1}-${Math.floor((n - 1) / 20) * 20 + 20}`);
  const seenStatus = new Set<NodeStatus>(), seenTag = new Set<CoverageTag>();
  let maxDepth = 0;
  for (const [i, o] of r.obs.entries()) {
    const tag = run.tags[i];
    const row = (cov.byKind[o.event.kind] ??= kindRow());
    const side = tag?.hostile !== undefined ? cov.hostile : cov.honest;
    for (const t of [row, side]) { t.total++; if (o.disposition === "accepted") t.accepted++; else if (o.disposition === "rejected") t.rejected++; else t.duplicate++; }
    if (o.reason !== undefined) { bump(cov.reasons, o.reason); bump(tag?.hostile !== undefined ? cov.reasonsHostile : cov.reasonsHonest, o.reason); }
    if (tag?.move !== undefined) bump(cov.moves, tag.move);
    if (tag?.hostile !== undefined) {
      const h = (cov.hostileClasses[tag.hostile] ??= { ...kindRow(), reasons: {} });
      h.total++;
      if (o.disposition === "accepted") h.accepted++; else if (o.disposition === "rejected") { h.rejected++; bump(h.reasons, o.reason ?? "?"); } else h.duplicate++;
    }
    const st = o.next;
    if (!st.seeded) continue;
    const here = new Set<NodeStatus>();
    for (const dagId of Object.keys(st.artifacts.dag) as `dag:${string}`[]) for (const x of Object.values(projectResults(st, { kind: "dag", dag: dagId }).nodeStatuses)) here.add(x);
    for (const x of here) { bump(cov.nodeStatusEvents, x); seenStatus.add(x); }
    for (const t of COVERAGE_TAGS) if (!seenTag.has(t) && TAG_DEFINITIONS[t].holds(st)) seenTag.add(t);
    for (const a of Object.values(st.agents)) maxDepth = Math.max(maxDepth, depthOf(st, a));
  }
  for (const x of seenStatus) bump(cov.nodeStatusSeqs, x);
  for (const t of seenTag) bump(cov.tagSeqs, t);
  bump(cov.agentDepth, String(maxDepth));
  const f = r.final;
  if (f.seeded) {
    bump(cov.dagDepth, String(dagDepthOf(f)));
    for (const [name, holds] of Object.entries(MILESTONES)) if (holds(f)) bump(cov.milestones, name);
    cov.maxAgents = Math.max(cov.maxAgents, Object.keys(f.agents).length);
    cov.maxDagRevisions = Math.max(cov.maxDagRevisions, ...Object.values(f.artifacts.dag).map((v) => v.length));
    cov.maxWorkspaceVersions = Math.max(cov.maxWorkspaceVersions, ...Object.values(f.artifacts.workspace).map((v) => v.length));
    cov.maxAttempts = Math.max(cov.maxAttempts, Object.keys(f.attempts).length);
    cov.maxJudgments = Math.max(cov.maxJudgments, Object.keys(f.judgments).length);
  }
  bump(cov.halts, f.halt ?? "none (ran out of ops)");
  if (r.oracle !== undefined) {
    const o = cov.oracle;
    o.sequences++;
    o.events += r.oracle.events;
    o.agree += r.oracle.counts.agree; o.abstained += r.oracle.counts.abstained; o.classOnly += r.oracle.counts.class_only; o.disagree += r.oracle.counts.disagree; o.projection += r.oracle.counts.projection;
  }
}

const sumRec = (a: Rec, b: Rec): void => { for (const [k, v] of Object.entries(b)) a[k] = (a[k] ?? 0) + v; };
const sumRow = (a: KindRow, b: KindRow): void => { a.total += b.total; a.accepted += b.accepted; a.rejected += b.rejected; a.duplicate += b.duplicate; };

export function merge(into: Cov, from: Cov): Cov {
  into.sequences += from.sequences; into.events += from.events; into.maxLength = Math.max(into.maxLength, from.maxLength);
  for (const k of ["lengthBuckets", "reasons", "reasonsHonest", "reasonsHostile", "nodeStatusEvents", "nodeStatusSeqs", "tagSeqs", "agentDepth", "dagDepth", "milestones", "halts", "moves"] as const) sumRec(into[k], from[k]);
  sumRow(into.honest, from.honest); sumRow(into.hostile, from.hostile);
  for (const [k, r] of Object.entries(from.byKind)) sumRow((into.byKind[k] ??= kindRow()), r);
  for (const [k, r] of Object.entries(from.hostileClasses)) { const t = (into.hostileClasses[k] ??= { ...kindRow(), reasons: {} }); sumRow(t, r); sumRec(t.reasons, r.reasons); }
  for (const k of Object.keys(into.oracle) as (keyof Cov["oracle"])[]) into.oracle[k] += from.oracle[k];
  into.maxAgents = Math.max(into.maxAgents, from.maxAgents); into.maxDagRevisions = Math.max(into.maxDagRevisions, from.maxDagRevisions);
  into.maxWorkspaceVersions = Math.max(into.maxWorkspaceVersions, from.maxWorkspaceVersions); into.maxAttempts = Math.max(into.maxAttempts, from.maxAttempts); into.maxJudgments = Math.max(into.maxJudgments, from.maxJudgments);
  return into;
}

export const ALL_KINDS: readonly EventKind[] = ["seed", "proposeProblem", "proposeIdea", "selectIdea", "decompose", "refine", "proposePlan", "requestSpawn", "checkpoint", "reportDivergence", "proposeSteering", "submitReturn", "yield", "ackSteering", "dispatch", "recordJudgment", "commit", "integrate", "falsify", "qualify", "revoke", "settle", "cancel", "fail", "tick", "raiseQuestion", "submitFeedback", "halt"];
export { NODE_STATUSES, COVERAGE_TAGS, MOVE_NAMES };

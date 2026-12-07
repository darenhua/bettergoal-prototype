// Handlers for the growth family: seed, proposeProblem, proposeIdea, selectIdea, decompose, refine, proposePlan.
// Each returns a rejection reason or undefined; every precondition runs before the first mutation.

import type {
  AnyArtifact, DagArtifact, EventOf, Problem, Ref, RejectionReason, ResultsArtifact, Subject,
} from "../contract/index.js";
import { } from "./canonical.js";
import {
  accept as _accept, appendArtifact, appendIdea, appendProblem, put, requestCancel, setAgent, supersede, supersedeContract, tierFor,
  type Ctx,
} from "./draft.js";
import {
  artifactAt, has, isActive, isLatest, latestDag, nodeOf, refKey, sameKey, sameRef, 
} from "./model.js";
import { checkPlan, findCycle, previousOk, sameNode, versionRule } from "./plan.js";
import { FUEL_COST } from "./tables.js";

type R = RejectionReason | undefined;

/** Contract §8.2 `tick`/seed: due of a review item (D045): least covered-node deadline, else the DAG's. */
export const reviewDue = (dag: DagArtifact, cp: DagArtifact["content"]["checkpoints"][number]): number => {
  const ds = cp.nodes.flatMap((id) => nodeOf(dag, id)?.budget.deadline ?? []);
  return ds.length > 0 ? Math.min(...ds) : dag.content.budget.deadline;
};

/** One planned review item per checkpoint of a DAG revision (`rq:d@v/cp`), unless `review-queue` is disabled. */
export function planReviews(c: Ctx, dag: DagArtifact): void {
  if (!c.on("review-queue")) return;
  for (const cp of dag.content.checkpoints) {
    const id = `rq:${dag.id}@${dag.v}/${cp.id}` as const;
    c.d.reviewQueue = put(c.d.reviewQueue, id, {
      id, dag: { id: dag.id, v: dag.v }, checkpoint: cp.id, createdBy: c.e.id, status: "planned", evidence: [], questions: [], due: reviewDue(dag, cp),
    });
  }
}

// ---------------------------------------------------------------- seed

const refEq = (a: Ref, b: Ref): boolean => sameRef(a, b);

function seedConsistent(c: Ctx<EventOf<"seed">>): boolean {
  const p = c.e.payload;
  const pr: Ref = { id: p.problem.id, v: 1 }, ir: Ref = { id: p.idea.id, v: 1 };
  const arts: AnyArtifact[] = [p.spec, p.dag, p.workspace, p.trust, ...p.results];
  if (p.problem.v !== 1 || p.idea.v !== 1 || p.problem.cause.kind !== "seed" || arts.some((a) => a.v !== 1 || a.previous !== undefined)) return false;
  if (!refEq(p.idea.problem, pr) || p.idea.subproblems.length > 0 || p.idea.deps.length > 0 || p.idea.reuses.length > 0) return false;
  if (arts.some((a) => !refEq(a.realizes, ir) || a.dependsOn.length > 0)) return false;
  const known = (x: Subject): boolean => (x.kind === "problem" && refEq(x.ref, pr)) || (x.kind === "idea" && refEq(x.ref, ir));
  if (arts.some((a) => a.represents.some((x) => !known(x))) || p.spec.represents.length === 0 || p.dag.represents.length === 0) return false;
  if (!refEq(p.spec.content.root, pr) || Object.entries(p.spec.content.selected).some(([k, v]) => k !== p.problem.id || !refEq(v, ir))) return false;
  if (Object.keys(p.spec.content.selected).length !== 1 || p.spec.content.assumptions.length > 0) return false;
  const d = p.dag.content;
  if (!refEq(d.targetSpec, { id: p.spec.id, v: 1 }) || d.workspace !== p.workspace.id || p.workspace.content.head !== p.rootSnapshot.id) return false;
  if (p.rootSnapshot.workspace !== p.workspace.id || p.rootSnapshot.parent !== null || p.rootSnapshot.attempt !== undefined) return false;
  const ids = p.results.map((r) => r.id);
  const nodeIds = d.nodes.map((n) => n.id);
  const nodeSheets = d.nodes.map((n) => n.results);
  if (new Set(ids).size !== ids.length || new Set(nodeIds).size !== nodeIds.length || new Set(nodeSheets).size !== nodeSheets.length) return false;
  if (!ids.includes(d.results) || nodeSheets.includes(d.results) || ids.length !== nodeSheets.length + 1 || nodeSheets.some((x) => !ids.includes(x))) return false;
  for (const r of p.results) {
    const n = d.nodes.find((x) => x.results === r.id);
    if (r.content.scope.dag !== p.dag.id || (r.id === d.results ? r.content.scope.node !== undefined : n === undefined || r.content.scope.node !== n.id)) return false;
    if (r.content.criteria.some((x) => !refEq(x.problem, pr))) return false;
  }
  for (const n of d.nodes) {
    if (!refEq(n.idea, ir) || !refEq(n.contract, { id: n.results, v: 1 }) || n.childDag !== undefined) return false;
    if (n.prerequisites.some((x) => !nodeIds.includes(x))) return false;
    if (n.target.tests && !known(n.target.tests)) return false;
  }
  const byId = new Map(d.nodes.map((n) => [n.id as string, n.prerequisites as readonly string[]]));
  if (findCycle(nodeIds, (n) => byId.get(n) ?? []) !== undefined) return false;
  if (d.checkpoints.some((cp) => cp.nodes.some((x) => !nodeIds.includes(x)) || cp.gates.some((x) => !nodeIds.includes(x)))) return false;
  const qids = p.qualifications.map((q) => q.id);
  if (new Set(qids).size !== qids.length) return false;
  if (p.trust.content.qualifications.some((q) => !qids.includes(q)) || p.trust.content.revocations.length > 0) return false;
  if (p.qualifications.some((q) => q.evidence.length > 0 || q.judgments.length > 0)) return false;
  const a = p.rootAgent;
  const rootNode = d.nodes.find((n) => n.id === a.assignment.node);
  if (a.status !== "queued" || a.parent !== undefined || a.children.length > 0 || a.epoch !== 0 || a.cancelRequested || a.reviews !== undefined || a.role !== "orchestrator") return false;
  if (!rootNode || !refEq(a.assignment.dag, { id: p.dag.id, v: 1 }) || !refEq(a.assignment.problem, pr) || !refEq(a.assignment.idea, ir) || !refEq(a.assignment.contract, rootNode.contract)) return false;
  const used = c.s.log.reduce((n, x) => n + x.fuel, 0) + FUEL_COST.seed;
  return p.fuel >= used && p.policy.maxRetries >= 1 && assessorClassesDisjoint(p.policy.assessorKeys); // the root's own work reservation counts toward maxRetries (D065)
}

/** D075: no key sits under two assessor classes, so a reviewer cannot hold a verifier's or the human's key. */
function assessorClassesDisjoint(k: { reviewer: readonly Key[]; verifier: readonly Key[]; human: readonly Key[] }): boolean {
  const classes = [k.reviewer, k.verifier, k.human].map((cls) => new Set(cls.map((x) => `${x.assessor}/${x.version}/${x.scopeTag}`)));
  return classes.reduce((n, c) => n + c.size, 0) === new Set(classes.flatMap((c) => [...c])).size;
}
type Key = { assessor: string; version: number; scopeTag: string };

export function seed(c: Ctx<EventOf<"seed">>): R {
  const p = c.e.payload, d = c.d;
  if (!seedConsistent(c)) return "malformed_payload";
  if (c.on("budget-escrow") && p.budget.reserve + p.rootEnvelope > p.budget.initial) return "budget_exceeded";
  if (c.on("review-reserve") && p.budget.reserve < p.policy.reviewReserveMin) return "reserve_protected";
  const used = c.s.log.reduce((n, x) => n + x.fuel, 0) + FUEL_COST.seed;
  d.seeded = true;
  d.fuel = { initial: p.fuel, remaining: p.fuel - used };
  d.budget = { initial: p.budget.initial, free: p.budget.initial - p.budget.reserve - p.rootEnvelope, reserve: p.budget.reserve, spent: 0 };
  d.slots = { capacity: p.slots, holders: [] };
  d.policy = p.policy;
  appendProblem(d, p.problem, "proposed");
  appendIdea(d, p.idea, "proposed");
  for (const a of [p.spec, p.dag, p.workspace, ...p.results, p.trust]) appendArtifact(d, a, "authorized");
  d.sheets = Object.fromEntries(p.results.map((r) => [r.id, { attempts: [], judgments: [] }]));
  d.snapshots = { [p.rootSnapshot.id]: p.rootSnapshot };
  d.qualifications = Object.fromEntries(p.qualifications.map((q) => [q.id, q]));
  const node = nodeOf(p.dag, p.rootAgent.assignment.node)!;
  d.agents = { [p.rootAgent.id]: p.rootAgent };
  d.reservations = {
    [p.rootAgent.reservation]: {
      id: p.rootAgent.reservation, actor: p.rootAgent.id, purpose: "work", source: "free", envelope: p.rootEnvelope, held: p.rootEnvelope,
      charged: 0, deadline: p.dag.content.budget.deadline, inputRefs: [], baseSnapshot: p.rootSnapshot.id, contract: node.contract, epoch: 0, state: "open",
    },
  };
  planReviews(c, p.dag);
  return undefined;
}

// ---------------------------------------------------------------- proposeProblem

const keepsCriteria = (prev: Problem, next: Problem): boolean =>
  prev.criteria.every((x) => next.criteria.some((y) => y.id === x.id && y.statement === x.statement && y.authority === x.authority));

export function proposeProblem(c: Ctx<EventOf<"proposeProblem">>): R {
  const p = c.e.payload.problem;
  const vs = c.s.problems[p.id];
  const v = versionRule(c, p, vs?.length ?? 0);
  if (v) return v;
  if (vs === undefined && p.cause.kind !== "motivated") return "malformed_payload"; // D050
  if (vs !== undefined && c.on("no-weakening") && c.e.actor.kind !== "root" && !keepsCriteria(vs[vs.length - 1]!, p)) return "weakens_criteria";
  appendProblem(c.d, p, tierFor(c));
  if (p.v > 1) supersede(c, `problem:${p.id}@${p.v - 1}`);
  return undefined;
}

// ---------------------------------------------------------------- proposeIdea

export function proposeIdea(c: Ctx<EventOf<"proposeIdea">>): R {
  const i = c.e.payload.idea;
  for (const sp of i.subproblems) {
    const cause = c.s.problems[sp]?.[0]?.cause;
    if (cause?.kind !== "induced" || cause.by.id !== i.id) return "malformed_payload";
  }
  for (const r of i.reuses) {
    const k = refKey(r);
    const st = c.s.standing[k];
    if (st?.tier !== "accepted" || st.invalid !== undefined || !isLatest(c.s, r)) return "stale_dependency";
  }
  const v = versionRule(c, i, c.s.ideas[i.id]?.length ?? 0);
  if (v) return v;
  appendIdea(c.d, i, tierFor(c));
  return undefined;
}

// ---------------------------------------------------------------- selectIdea

export function selectIdea(c: Ctx<EventOf<"selectIdea">>): R {
  const { spec, next } = c.e.payload;
  const vs = c.s.artifacts.spec[spec]!;
  if (next.id !== spec) return "malformed_payload";
  const v = versionRule(c, next, vs.length);
  if (v) return v;
  for (const [pid, ref] of Object.entries(next.content.selected)) {
    const idea = c.s.ideas[ref.id]?.[ref.v - 1];
    if (!idea || idea.problem.id !== pid) return "malformed_payload";
  }
  appendArtifact(c.d, next, tierFor(c));
  supersede(c, `artifact:${next.id}@${next.v - 1}`);
  return undefined;
}

// ---------------------------------------------------------------- decompose

export function decompose(c: Ctx<EventOf<"decompose">>): R {
  const p = c.e.payload;
  const { induced, nextIdea } = p;
  if (!isLatest(c.s, p.idea)) return "stale_version";
  if (nextIdea.id !== p.idea.id) return "malformed_payload";
  const v = versionRule(c, nextIdea, p.idea.v);
  if (v) return v;
  const next: Ref = { id: nextIdea.id, v: nextIdea.v };
  const newIds = induced.map((x) => x.id);
  const fresh = induced.every((x) => x.v === 1 && !has(c.s.problems, x.id) && x.cause.kind === "induced" && sameRef(x.cause.by, next));
  const listed = newIds.every((id) => nextIdea.subproblems.includes(id));
  const retained = nextIdea.subproblems.every((id) => newIds.includes(id as never) || (c.s.problems[id]?.[0]?.cause.kind === "induced" && (c.s.problems[id]![0]!.cause as { by: Ref }).by.id === nextIdea.id));
  if (!fresh || new Set(newIds).size !== newIds.length || !listed || !retained) return "malformed_payload";
  for (const x of induced) appendProblem(c.d, x, tierFor(c));
  appendIdea(c.d, nextIdea, tierFor(c));
  return undefined;
}

// ---------------------------------------------------------------- refine

const weakensSheet = (prev: ResultsArtifact, next: ResultsArtifact): boolean => {
  const keeps = prev.content.criteria.every((x) => next.content.criteria.some((y) => y.criterion === x.criterion && sameRef(y.problem, x.problem)));
  const slots = prev.content.slots.filter((x) => x.required).every((x) => {
    const y = next.content.slots.find((z) => z.id === x.id);
    return y !== undefined && y.required && y.kind === x.kind && x.accepts.every((k) => y.accepts.some((m) => sameKey(k, m))) && y.accepts.every((k) => x.accepts.some((m) => sameKey(k, m)));
  });
  return !keeps || !slots;
};

/** After a new DAG revision: re-pin canonical-equal assignments, cancel the rest, plan reviews, supersede dependents. */
export function afterDagRevision(c: Ctx, dag: DagArtifact, old: DagArtifact | undefined): void {
  planReviews(c, dag);
  if (!old) return;
  for (const a of Object.values(c.s.agents)) {
    if (!isActive(a) || a.assignment.dag.id !== dag.id || a.assignment.dag.v !== old.v) continue;
    if (sameNode(old, dag, a.assignment.node)) setAgent(c, { ...c.d.agents[a.id]!, assignment: { ...c.d.agents[a.id]!.assignment, dag: { id: dag.id, v: dag.v } } });
    else if (c.on("obsolete-cancel")) requestCancel(c, a.id);
  }
  supersede(c, `artifact:${dag.id}@${old.v}`);
}

export function refine(c: Ctx<EventOf<"refine">>): R {
  const { target, next } = c.e.payload;
  const sender = c.sender;
  if (!isLatest(c.s, target)) return "stale_version";
  const prior = artifactAt(c.s, target);
  if (c.on("append-only") && (next.id !== target.id || next.v !== target.v + 1 || prior === undefined || prior.kind !== next.kind || !previousOk(next))) return "stale_version";
  if (c.on("no-weakening") && next.kind === "results" && prior?.kind === "results" && c.e.actor.kind !== "root" && weakensSheet(prior, next)) return "weakens_criteria";
  if (c.on("role-authority")) {
    if (sender?.role === "executor" && (next.kind !== "other" || prior?.authoredBy.kind !== "agent" || prior.authoredBy.agent !== sender.id)) return "role_not_permitted";
    if (next.kind === "trust" && c.e.actor.kind !== "root") return "role_not_permitted";
  }
  if (next.kind === "workspace") return "role_not_permitted"; // D051: only `integrate` mints a workspace version
  if (next.kind === "dag") {
    const r = checkPlan(c, next, [], undefined);
    if (r) return r;
  }
  appendArtifact(c.d, next, "proposed");
  supersede(c, `artifact:${next.id}@${next.v - 1}`);
  if (next.kind === "results" && prior?.kind === "results") {
    const old = { id: prior.id, v: prior.v };
    supersedeContract(c, old);
    if (c.on("obsolete-cancel")) for (const a of Object.values(c.s.agents)) if (isActive(a) && sameRef(a.assignment.contract, old)) requestCancel(c, a.id);
  }
  if (next.kind === "dag") afterDagRevision(c, next, prior?.kind === "dag" ? prior : undefined);
  return undefined;
}

// ---------------------------------------------------------------- proposePlan

export function proposePlan(c: Ctx<EventOf<"proposePlan">>): R {
  const { dag, results, workspace } = c.e.payload;
  const r = checkPlan(c, dag, results, workspace);
  if (r) return r;
  const old = latestDag(c.s, dag.id);
  const tier = tierFor(c);
  if (workspace) appendArtifact(c.d, workspace, tier);
  for (const sh of results) {
    appendArtifact(c.d, sh, tier);
    c.d.sheets = put(c.d.sheets, sh.id, { attempts: [], judgments: [] });
  }
  appendArtifact(c.d, dag, tier);
  afterDagRevision(c, dag, old);
  return undefined;
}


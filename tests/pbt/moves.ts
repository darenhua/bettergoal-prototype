// The valid-move catalogue of the FV05 generator. Each move reads the LIVE state and proposes the events an honest controller, orchestrator,
// executor, reviewer, verifier or human could send next: the biased "valid deep prefix". A move is not a promise of acceptance (the reducer
// decides, and a rejection is counted), but it is built from the state's own IDs so most of them are accepted and the run goes deep:
// bootstrap, plan, spawn, nested delegation, checkpoint, review, steer, return, verify, integrate, falsify, replan, revoke.

import type {
  Agent, Attempt, DagArtifact, DagId, DagNode, Event, EventKind, Judgment, NodeId, Problem, Ref, ResultsArtifact, SheetId, Snapshot, State, Subject, VerifierSlot,
} from "../../contract/index.js";
import { haltReasonHolds } from "../../contract/invariants.js";
import { KEY, humanJudgment, testJudgment, verifierActor } from "../../sim/world.js";
import {
  activeChildren, agentsOf, artifactSubject, children, currentNodes, dagLatest, dagRef, depthOf, isActive, keyOfNode, nodeSubject, running, scopeDags,
  sheetIdOf, sheetLatest, sheetRef, stampOf, validAccepted, workAttempts, writes, wsHead, wsVersions, attemptsOfNode,
} from "./view.js";

export type Ctx = {
  readonly s: State;
  /** Parameter picks for the move (shrink toward 0). */
  readonly a: number;
  readonly b: number;
  readonly at: number;
  readonly fresh: (prefix: string) => string;
  /** Events sent so far, and the plan's early-structure bias (0 none, 1 nesting, 2 ideas and falsification, 3 replanning and refinement). */
  readonly n: number;
  readonly bias: number;
};

export const ctl = { kind: "controller" } as const;
export const root = { kind: "root" } as const;
export const clock = { kind: "clock" } as const;
export const asAgent = (a: Agent, epoch = a.epoch) => ({ kind: "agent", agent: a.id, epoch }) as const;

export function mk(c: Ctx, kind: EventKind, actor: unknown, payload: unknown, at = c.at): Event {
  return { id: c.fresh("ev"), at, kind, actor, payload } as unknown as Event;
}
const subjectKeyOf = (x: Subject): string => (x.kind === "node" ? keyOfNode(x.dag, x.node) : x.kind === "judgment" ? `judgment:${x.id}` : `${x.kind}:${x.ref.id}@${x.ref.v}`);
const pick = <T>(xs: readonly T[], n: number): T | undefined => (xs.length === 0 ? undefined : xs[n % xs.length]);
const realizes = (s: State): Ref<`i:${string}`> => ({ id: "i:root", v: s.ideas["i:root"]?.length ?? 1 }) as Ref<`i:${string}`>;

export const MOVE_NAMES = [
  "dispatch", "spawnExecutor", "spawnReviewer", "spawnOrchestrator", "planChild", "attachChild", "replan", "checkpoint", "return", "yield", "settle",
  "verify", "commit", "integrate", "steer", "ack", "decompose", "proposeIdea", "proposeProblem", "selectIdea", "refine", "raiseQuestion", "submitFeedback",
  "reportDivergence", "falsify", "qualify", "revoke", "cancel", "fail", "tick", "halt",
] as const;
export type MoveName = (typeof MOVE_NAMES)[number];

type Move = { readonly weight: number; readonly gen: (c: Ctx) => Event[] };

// ---------------------------------------------------------------- controller shell

const dispatch: Move = {
  weight: 100,
  gen: (c) => {
    const waking = new Set(c.s.pendingEffects.filter((x) => x.kind === "wake").map((x) => (x as { agent: string }).agent));
    if (c.s.slots.holders.length >= c.s.slots.capacity && c.b % 17 !== 0) return [];
    return agentsOf(c.s).filter((a) => (a.status === "queued" || (a.status === "waiting" && waking.has(a.id))) && (c.s.reservations[a.reservation]?.deadline ?? 0) >= c.at || c.b % 17 === 0 && a.status === "queued")
      .map((a) => mk(c, "dispatch", ctl, { agent: a.id }));
  },
};

const settle: Move = {
  weight: 60,
  gen: (c) => agentsOf(c.s).filter((a) => (a.status === "returned" || a.status === "cancelled") && c.s.reservations[a.reservation]?.state === "open" && children(c.s, a).every((k) => c.s.reservations[k.reservation]?.state === "settled"))
    .map((a) => mk(c, "settle", ctl, { reservation: a.reservation })),
};

const fail: Move = {
  weight: 3,
  gen: (c) => agentsOf(c.s).filter((a) => isActive(a) && a.id !== "ag:neon" && c.s.reservations[a.reservation]?.state === "open")
    .map((a) => mk(c, "fail", ctl, { reservation: a.reservation, failure: (["adapter_error", "malformed_output", "timeout"] as const)[(c.a + c.b) % 3] })),
};

const tick: Move = {
  weight: 6,
  gen: (c) => {
    const open = Object.values(c.s.reservations).filter((r) => r.state === "open");
    const far = open.length > 0 && c.b % 9 === 0 ? Math.min(...open.map((r) => r.deadline)) + 1 : c.s.clock + 1 + (c.a % 7);
    return [mk(c, "tick", clock, { to: Math.max(far, c.s.clock + 1) }, Math.max(c.at, far))];
  },
};

const cancel: Move = {
  weight: 3,
  gen: (c) => {
    const out: Event[] = [];
    for (const o of running(c.s, "orchestrator")) for (const k of activeChildren(c.s, o)) out.push(mk(c, "cancel", asAgent(o), { agent: k.id, reason: "root_directive" }));
    for (const a of agentsOf(c.s)) if (isActive(a) && a.id !== "ag:neon") out.push(mk(c, "cancel", c.b % 2 === 0 ? ctl : root, { agent: a.id, reason: "root_directive" }));
    return out;
  },
};

const halt: Move = {
  weight: 2,
  gen: (c) => (["no_legal_action", "blocked_on_human", "root_accepted", "deadline", "budget_exhausted"] as const).filter((r) => haltReasonHolds(c.s, r)).map((r) => mk(c, "halt", ctl, { reason: r })),
};

// ---------------------------------------------------------------- orchestrator: spawn, plan

const spawnBase = (c: Ctx, o: Agent, dag: DagArtifact, n: DagNode, role: Agent["role"], over: Record<string, unknown>): Event => {
  const res = c.s.reservations[o.reservation]!;
  return mk(c, "requestSpawn", asAgent(o), {
    child: c.fresh("ag"), role, assignment: { dag: dagRef(dag), node: n.id, problem: o.assignment.problem, idea: n.idea, contract: n.contract },
    reservation: c.fresh("rs"), purpose: "work", envelope: 3, deadline: res.deadline, inputRefs: [], baseSnapshot: wsHead(c.s, dag.content.workspace) ?? "ss:0", ...over,
  });
};

/** Work attempts plus open work reservations without an attempt for this node and contract, whatever DAG revision they were spawned on (D073). */
const retries = (s: State, dag: DagArtifact, n: DagNode): number => {
  const mine = (r: { contract: Ref<SheetId> }): boolean => r.contract.id === n.contract.id && r.contract.v === n.contract.v;
  const same = (t: { node: { dag: Ref<DagId>; node: NodeId } }): boolean => t.node.dag.id === dag.id && t.node.node === n.id;
  return (Object.values(s.attempts) as Attempt[]).filter((t) => same(t) && mine(t) && s.reservations[t.reservation]?.purpose === "work").length
    + Object.values(s.reservations).filter((r) => r.purpose === "work" && r.state === "open" && mine(r) && s.agents[r.actor]?.assignment.node === n.id && s.agents[r.actor]?.assignment.dag.id === dag.id && !Object.values(s.attempts).some((t) => t.reservation === r.id)).length;
};

/** Someone is already working on the node (an active actor on a work reservation for it). */
const worked = (s: State, dag: DagArtifact, n: DagNode): boolean =>
  agentsOf(s).some((a) => isActive(a) && a.role !== "reviewer" && a.assignment.dag.id === dag.id && a.assignment.node === n.id && s.reservations[a.reservation]?.purpose === "work");

const spawnExecutor: Move = {
  weight: 70,
  gen: (c) => {
    const out: Event[] = [];
    for (const o of running(c.s, "orchestrator")) {
      const res = c.s.reservations[o.reservation]!;
      for (const dag of scopeDags(c.s, o)) for (const n of dag.content.nodes) {
        if (n.id === o.assignment.node && dag.id === o.assignment.dag.id) continue; // an orchestrator does not execute its own node
        if (n.childDag !== undefined || retries(c.s, dag, n) >= c.s.policy.maxRetries) continue;
        // an honest orchestrator does not start a second worker on a node that has one, nor redo a node whose work stands (a rework is the 1 in 8)
        const last = workAttempts(c.s, dagRef(dag), n.id).at(-1);
        const rebase = last?.candidateSnapshot !== undefined && c.s.snapshots[last.candidateSnapshot]?.parent !== wsHead(c.s, dag.content.workspace) && !validAccepted(c.s, keyOfNode(dagRef(dag), n.id));
        if (c.b % 8 !== 0 && (worked(c.s, dag, n) || validAccepted(c.s, keyOfNode(dagRef(dag), n.id)) || (last !== undefined && !rebase))) continue;
        if (c.b % 8 !== 0 && n.prerequisites.some((q) => !validAccepted(c.s, keyOfNode(dagRef(dag), q)))) continue;
        const env = Math.min(res.held, 3 + (c.b % 12));
        if (env < 1) continue;
        out.push(spawnBase(c, o, dag, n, "executor", { envelope: env, deadline: Math.max(c.s.clock + 5, res.deadline - (c.b % 5 === 0 ? c.a % 40 : 0)) }));
      }
    }
    return out;
  },
};

const spawnReviewer: Move = {
  weight: 70,
  gen: (c) => {
    const out: Event[] = [];
    for (const o of running(c.s, "orchestrator")) for (const dag of scopeDags(c.s, o)) for (const n of dag.content.nodes) {
      const done = workAttempts(c.s, dagRef(dag), n.id).at(-1);
      if (done === undefined) continue;
      const semantic = sheetLatest(c.s, n.results)?.content.slots.some((x) => x.required && x.kind === "semantic") === true;
      const reviewed = agentsOf(c.s).some((a) => a.role === "reviewer" && a.reviews?.agent === done.agent);
      if (c.b % 8 !== 0 && (!semantic || reviewed || validAccepted(c.s, keyOfNode(dagRef(dag), n.id)))) continue;
      const art = done.outputRefs[0];
      const target: Subject = art !== undefined && c.b % 4 === 0 ? artifactSubject(art) : nodeSubject(dagRef(dag), n.id);
      out.push(spawnBase(c, o, dag, n, "reviewer", {
        purpose: "review", envelope: 2 + (c.b % 3), reviews: { agent: done.agent, target, key: KEY.codex }, baseSnapshot: done.candidateSnapshot ?? wsHead(c.s, dag.content.workspace) ?? "ss:0", inputRefs: art !== undefined ? [art] : [],
      }));
    }
    return out;
  },
};

const spawnOrchestrator: Move = {
  weight: 45,
  gen: (c) => {
    const out: Event[] = [];
    for (const o of running(c.s, "orchestrator")) {
      const res = c.s.reservations[o.reservation]!;
      const own = dagLatest(c.s, o.assignment.dag.id);
      for (const n of own?.content.nodes ?? []) {
        if (n.childDag === undefined) continue;
        const busy = activeChildren(c.s, o).some((k) => k.role === "orchestrator" && k.assignment.node === n.id && k.assignment.dag.id === own!.id);
        const env = Math.min(res.held - 4, 18 + (c.b % 25));
        if (!busy && env >= 8) out.push(spawnBase(c, o, own!, n, "orchestrator", { envelope: env }));
      }
    }
    return out;
  },
};

const orchStamp = (o: Agent) => stampOf(o);
const baseArtifact = (o: Agent, s: State) => ({ realizes: realizes(s), dependsOn: [], fidelity: "tok:g" as const, authoredBy: orchStamp(o) });

const planChild: Move = {
  weight: 8,
  gen: (c) => {
    const out: Event[] = [];
    for (const o of running(c.s, "orchestrator")) {
      const own = dagLatest(c.s, o.assignment.dag.id);
      const res = c.s.reservations[o.reservation]!;
      if (own === undefined || depthOf(c.s, o) + 2 > c.s.policy.maxDepth) continue;
      const dagCount = Object.keys(c.s.artifacts.dag).length;
      const delegated = new Set(currentNodes(c.s).flatMap((x) => (x.node.childDag !== undefined ? [x.node.childDag] : [])));
      const unattached = Object.keys(c.s.artifacts.dag).filter((id) => id !== own.id && !delegated.has(id as never) && id !== "dag:root");
      if (dagCount >= 5 || unattached.length > 0) continue;
      const k = c.fresh("c").slice(2);
      const dagId = `dag:${k}` as `dag:${string}`, ws = `ws:${k}` as `ws:${string}`;
      const mkNode = (suffix: string, writesPath: string | undefined, slots: readonly VerifierSlot[]): { node: DagNode; sheet: ResultsArtifact } => {
        const id = `n:${k}${suffix}` as NodeId, sheet = `sheet:${k}${suffix}` as SheetId;
        return {
          node: { id, idea: realizes(c.s), target: { output: writesPath ? "workspace" : "artifact", allowedWrites: writesPath ? [writesPath] : [] }, prerequisites: [], results: sheet, contract: { id: sheet, v: 1 }, budget: { compute: 8, deadline: res.deadline } },
          sheet: { ...baseArtifact(o, c.s), id: sheet, v: 1, kind: "results", represents: [], content: { scope: { dag: dagId, node: id }, criteria: [], slots, evidence: [] } },
        };
      };
      const a = mkNode("a", `src/${k}`, [{ id: "slot:test", required: true, kind: "deterministic", accepts: [KEY.vitest] }, ...(c.b % 2 === 0 ? [{ id: "slot:review", required: true, kind: "semantic", accepts: [KEY.codex] } as const] : [])]);
      const b = c.a % 3 === 0 ? mkNode("b", undefined, [{ id: "slot:test", required: true, kind: "deterministic", accepts: [KEY.vitest] }]) : undefined;
      const nodes = [a, ...(b ? [b] : [])];
      const aggSheet = `sheet:${k}-agg` as SheetId;
      const dag: DagArtifact = {
        ...baseArtifact(o, c.s), id: dagId, v: 1, kind: "dag", represents: [{ kind: "idea", ref: realizes(c.s) }],
        content: { targetSpec: own.content.targetSpec, workspace: ws, results: aggSheet, budget: { compute: 8 * nodes.length + 4, deadline: res.deadline }, nodes: nodes.map((x) => x.node), checkpoints: [{ id: `cp:${k}a` as `cp:${string}`, nodes: [a.node.id], gates: [], criteria: ["c:root"] }] },
      };
      const agg: ResultsArtifact = { ...baseArtifact(o, c.s), id: aggSheet, v: 1, kind: "results", represents: [], content: { scope: { dag: dagId }, criteria: [], slots: [{ id: "slot:human", required: true, kind: "human", accepts: [KEY.human] }], evidence: [] } };
      const wsArt = { ...baseArtifact(o, c.s), id: ws, v: 1, kind: "workspace", represents: [], content: { location: "tok:ws", head: "ss:0" } };
      out.push(mk(c, "proposePlan", asAgent(o), { dag, results: [agg, ...nodes.map((x) => x.sheet)], workspace: wsArt, evidence: [], reason: "complexity" }));
    }
    return out;
  },
};

const nextRevision = (o: Agent, dag: DagArtifact, edit: (d: DagArtifact["content"]) => DagArtifact["content"]): DagArtifact => ({
  ...dag, v: dag.v + 1, previous: dagRef(dag), authoredBy: orchStamp(o), content: edit(dag.content),
});

const attachChild: Move = {
  weight: 14,
  gen: (c) => {
    const out: Event[] = [];
    for (const o of running(c.s, "orchestrator")) {
      const own = dagLatest(c.s, o.assignment.dag.id);
      if (own === undefined) continue;
      const delegated = new Set(currentNodes(c.s).flatMap((x) => (x.node.childDag !== undefined ? [x.node.childDag] : [])));
      const free = Object.keys(c.s.artifacts.dag).filter((id) => id !== own.id && id !== "dag:root" && !delegated.has(id as never)) as `dag:${string}`[];
      const nodes = own.content.nodes.filter((n) => n.childDag === undefined && n.target.output === "artifact" && n.id !== o.assignment.node && !validAccepted(c.s, keyOfNode(dagRef(own), n.id)));
      const child = pick(free, c.a), n = pick(nodes, c.b);
      if (child === undefined || n === undefined) continue;
      out.push(mk(c, "proposePlan", asAgent(o), { dag: nextRevision(o, own, (d) => ({ ...d, nodes: d.nodes.map((x) => (x.id === n.id ? { ...x, childDag: child } : x)) })), results: [], evidence: [], reason: "complexity" }));
    }
    return out;
  },
};

const replan: Move = {
  weight: 5,
  gen: (c) => {
    const out: Event[] = [];
    for (const o of running(c.s, "orchestrator")) {
      const own = dagLatest(c.s, o.assignment.dag.id);
      const res = c.s.reservations[o.reservation]!;
      if (own === undefined) continue;
      const mode = c.a % 3;
      if (mode === 0) {
        out.push(mk(c, "proposePlan", asAgent(o), { dag: nextRevision(o, own, (d) => d), results: [], evidence: [], reason: "transient" }));
      } else if (mode === 1 && own.content.nodes.length < 9) {
        const k = c.fresh("x").slice(2);
        const id = `n:${k}` as NodeId, sheet = `sheet:${k}` as SheetId;
        const ideaId = Object.keys(c.s.ideas).filter((i) => i !== "i:root");
        const idea = ideaId.length > 0 && c.b % 2 === 0 ? ({ id: ideaId[c.b % ideaId.length]!, v: 1 } as Ref<`i:${string}`>) : realizes(c.s);
        const node: DagNode = { id, idea, target: { output: c.b % 3 === 0 ? "workspace" : "artifact", allowedWrites: c.b % 3 === 0 ? [`src/${k}`] : [] }, prerequisites: [], results: sheet, contract: { id: sheet, v: 1 }, budget: { compute: 6, deadline: res.deadline } };
        const sh: ResultsArtifact = { ...baseArtifact(o, c.s), id: sheet, v: 1, kind: "results", represents: [], content: { scope: { dag: own.id, node: id }, criteria: [], slots: [{ id: "slot:test", required: true, kind: "deterministic", accepts: [KEY.vitest] }], evidence: [] } };
        out.push(mk(c, "proposePlan", asAgent(o), { dag: nextRevision(o, own, (d) => ({ ...d, budget: { ...d.budget, compute: d.budget.compute + 6 }, nodes: [...d.nodes, node] })), results: [sh], evidence: [], reason: "new_evidence" }));
      } else if (mode === 2 && own.content.nodes.length >= 2) {
        const [x, y] = [own.content.nodes[c.b % own.content.nodes.length]!, own.content.nodes[(c.b + 1 + (c.a % 3)) % own.content.nodes.length]!];
        const idx = (n: DagNode): number => own.content.nodes.findIndex((z) => z.id === n.id);
        if (x.id !== y.id && idx(x) > idx(y) && !y.prerequisites.includes(x.id)) {
          out.push(mk(c, "proposePlan", asAgent(o), { dag: nextRevision(o, own, (d) => ({ ...d, nodes: d.nodes.map((n) => (n.id === x.id ? { ...n, prerequisites: [...n.prerequisites, y.id] } : n)) })), results: [], evidence: [], reason: "conflict" }));
        }
      }
    }
    return out;
  },
};

// ---------------------------------------------------------------- orchestrator / executor / reviewer

const checkpoint: Move = {
  weight: 22,
  gen: (c) => {
    const out: Event[] = [];
    for (const a of running(c.s)) {
      if (a.role === "reviewer") continue;
      const dag = dagLatest(c.s, a.assignment.dag.id);
      if (dag === undefined || dag.v !== a.assignment.dag.v) continue;
      const cp = dag.content.checkpoints.find((x) => x.nodes.includes(a.assignment.node));
      const node = dag.content.nodes.find((n) => n.id === a.assignment.node);
      const res = c.s.reservations[a.reservation];
      if (cp === undefined || node === undefined || res === undefined) continue;
      const snapshot: Snapshot | undefined = writes(node) ? { id: c.fresh("ss") as `ss:${string}`, workspace: dag.content.workspace, parent: res.baseSnapshot, writeSet: [node.target.allowedWrites[0]!], fingerprint: `cp${c.a}` } : undefined;
      out.push(mk(c, "checkpoint", asAgent(a), { dag: a.assignment.dag, checkpoint: cp.id, ...(snapshot ? { snapshot } : {}), artifacts: [], evidence: [] }));
    }
    return out;
  },
};

const OUTCOMES = ["completed", "completed", "completed", "completed", "completed", "completed", "completed", "completed", "completed", "completed", "partial", "blocked", "failed", "cancelled"] as const;
const FINDING_CLASSES = ["invalidated_assumption", "invalidated_assumption", "implementation_defect", "uncertainty", "missing_evidence", "verification_defect"] as const;

const ret: Move = {
  weight: 80,
  gen: (c) => {
    const out: Event[] = [];
    for (const a of running(c.s)) {
      const res = c.s.reservations[a.reservation];
      if (res === undefined || res.state !== "open") continue;
      if (a.role === "orchestrator" && (activeChildren(c.s, a).length > 0 || c.b % 4 !== 0)) continue; // an orchestrator returns late and rarely, with no active child
      const dag = dagLatest(c.s, a.assignment.dag.id);
      const node = dag?.content.nodes.find((n) => n.id === a.assignment.node);
      const outcome = (a.role === "orchestrator" && c.a % 5 !== 0) || (a.role === "reviewer" && (c.a + c.b) % 12 !== 0) ? "completed" : OUTCOMES[(c.a + c.b) % OUTCOMES.length]!;
      const attempt = c.fresh("at") as `at:${string}`;
      const withOut = outcome === "completed" || outcome === "partial";
      let artifacts: unknown[] = [], outputRefs: Ref[] = [];
      if (a.role === "executor" && withOut && c.b % 3 !== 1) {
        const id = c.fresh("art") as `art:${string}`;
        artifacts = [{ id, v: 1, kind: "other", realizes: a.assignment.idea, represents: [], dependsOn: [], fidelity: "tok:out", authoredBy: stampOf(a), content: { ref: "tok:out" } }];
        outputRefs = [{ id, v: 1 }];
      }
      const snapshot = a.role === "executor" && withOut && node !== undefined && writes(node) && dag !== undefined
        ? { id: c.fresh("ss"), workspace: dag.content.workspace, parent: res.baseSnapshot, writeSet: [node.target.allowedWrites[0]!], fingerprint: `f${c.a}`, attempt }
        : undefined;
      let judgments: Judgment[] = [];
      if (a.role === "reviewer" && a.reviews !== undefined && outcome === "completed") {
        const sheet = sheetLatest(c.s, a.assignment.contract.id);
        const slot = sheet?.content.slots.find((x) => x.required && x.kind === "semantic") ?? sheet?.content.slots[0];
        const done = Object.values(c.s.attempts).filter((t) => t.outcome === "completed" && t.disposition === "work" && c.s.reservations[t.reservation]?.purpose === "work");
        const judged = done.find((t) => t.agent === a.reviews!.agent) ?? done.filter((t) => a.reviews!.target.kind === "node" && t.node.node === (a.reviews!.target as { node: string }).node).at(-1);
        const experiment = a.reviews.target.kind === "node" && dag !== undefined && currentNodes(c.s).some((x) => x.node.id === (a.reviews!.target as { node: string }).node && x.node.target.output === "experiment");
        const verdict = experiment && (c.a + c.b) % 10 !== 0 ? "accept" : (["accept", "accept", "accept", "reject", "uncertain"] as const)[(c.a + c.b) % 5]!;
        const ideas = Object.keys(c.s.ideas).filter((i) => i !== "i:root");
        const arts = Object.entries(c.s.artifacts.other).map(([id, vs]) => ({ kind: "artifact", ref: { id, v: vs.length } }) as Subject);
        const pool: Subject[] = [...ideas.map((i) => ({ kind: "idea", ref: { id: i as `i:${string}`, v: 1 } }) as Subject), ...arts];
        const tgt: Subject = pool.length > 0 && c.b % 5 !== 0 ? pool[(c.a + c.b) % pool.length]! : { kind: "idea", ref: realizes(c.s) };
        const findings = c.a % 3 === 0 || (experiment && c.b % 4 !== 0) ? [{ id: c.fresh("f"), target: tgt, class: experiment ? "invalidated_assumption" : FINDING_CLASSES[c.b % FINDING_CLASSES.length]!, evidence: [], diagnosis: "tok:finding" }] : [];
        if (slot !== undefined) {
          judgments = [{
            id: c.fresh("j") as `j:${string}`, subject: a.reviews.target, contract: a.assignment.contract, slot: slot.id, assessor: { kind: "agent", agent: a.id }, assessorKey: a.reviews.key,
            qualification: "q:codex", verdict, evidence: [], findings: findings as never, reason: "tok:review", ...(judged !== undefined ? { attempt: judged.id } : {}), ...(c.b % 7 === 0 ? { confidence: 0.8 } : {}),
          }];
        }
      }
      out.push(mk(c, "submitReturn", asAgent(a), {
        reservation: res.id, attempt, outcome, outputRefs, observations: outputRefs, ...(snapshot ? { candidateSnapshot: snapshot } : {}), artifacts,
        actual: Math.min(res.held, 1 + (c.a % 9)), judgments,
      }));
    }
    return out;
  },
};

const yieldMove: Move = {
  weight: 40,
  gen: (c) => running(c.s).filter((a) => a.role !== "reviewer" && (activeChildren(c.s, a).length > 0 || (c.s.mailboxes[a.id] ?? []).some((m) => !m.delivered)))
    .map((a) => mk(c, "yield", asAgent(a), { awaiting: "children" })),
};

const steer: Move = {
  weight: 12,
  gen: (c) => running(c.s, "orchestrator").flatMap((o) => activeChildren(c.s, o).filter((k) => (c.s.mailboxes[k.id] ?? []).every((m) => m.kind !== "steer" || m.delivered)).map((k) =>
    mk(c, "proposeSteering", asAgent(o), { target: k.id, message: c.fresh("m"), directive: "tok:d", evidence: [], ...(c.b % 2 === 0 ? { changes: { inputs: [] } } : {}) }))),
};

const ack: Move = {
  weight: 90,
  gen: (c) => running(c.s).flatMap((a) => (c.s.mailboxes[a.id] ?? []).filter((m) => m.kind === "steer" && !m.delivered).map((m) => mk(c, "ackSteering", asAgent(a), { message: m.id }))),
};

const reportDivergence: Move = {
  weight: 3,
  gen: (c) => running(c.s).filter((a) => a.parent !== undefined).map((a) => mk(c, "reportDivergence", asAgent(a), { finding: { id: c.fresh("f"), target: nodeSubject(a.assignment.dag, a.assignment.node), class: "uncertainty", evidence: [], diagnosis: "tok:unsure" } })),
};

// ---------------------------------------------------------------- verification

const verifyVerdict = (c: Ctx): Judgment["verdict"] => (["accept", "accept", "accept", "accept", "accept", "reject", "uncertain"] as const)[(c.a + c.b) % 7]!;

const verify: Move = {
  weight: 90,
  gen: (c) => {
    const out: Event[] = [];
    const s = c.s;
    const again = c.b % 13 === 0;
    const judgedAlready = (subject: Subject, contract: Ref<SheetId>, slot: string, attempt?: string): boolean =>
      !again && Object.values(s.judgments).some((j) => subjectKeyOf(j.subject) === subjectKeyOf(subject) && j.contract.id === contract.id && j.contract.v === contract.v && j.slot === slot && (attempt === undefined || j.attempt === attempt));
    for (const { dag, node } of currentNodes(s)) {
      const sheet = sheetLatest(s, node.results);
      if (sheet === undefined) continue;
      const done = workAttempts(s, dagRef(dag), node.id).at(-1);
      const subject = nodeSubject(dagRef(dag), node.id);
      for (const slot of sheet.content.slots) {
        if (!slot.required || judgedAlready(subject, sheetRef(s, sheet.id), slot.id, slot.kind === "deterministic" ? done?.id : undefined)) continue;
        if (slot.kind === "deterministic" && done !== undefined && sheet.v === node.contract.v) {
          const j = testJudgment(c.fresh("j"), subject, sheetRef(s, sheet.id), slot.id, verifyVerdict(c), done.outputRefs.slice(0, 1), done.id);
          out.push(mk(c, "recordJudgment", verifierActor, { judgment: j }));
        }
        if (slot.kind === "human" && node.id === "n:plan" && c.b % 3 === 0) out.push(mk(c, "recordJudgment", root, { judgment: humanJudgment(c.fresh("j"), subject, sheetRef(s, sheet.id), slot.id, verifyVerdict(c)) }));
      }
    }
    // produced artifacts: judged under their producing node's sheet
    for (const [id, vs] of Object.entries(s.artifacts.other)) {
      const subject = artifactSubject({ id: id as `art:${string}`, v: vs.length });
      const sid = sheetIdOf(s, subject);
      const sheet = sid !== undefined ? sheetLatest(s, sid) : undefined;
      const slot = sheet?.content.slots.find((x) => x.required && x.kind === "deterministic");
      if (sheet === undefined || slot === undefined || judgedAlready(subject, sheetRef(s, sheet.id), slot.id)) continue;
      out.push(mk(c, "recordJudgment", verifierActor, { judgment: testJudgment(c.fresh("j"), subject, sheetRef(s, sheet.id), slot.id, verifyVerdict(c), [subject.kind === "artifact" ? subject.ref : { id: "i:root", v: 1 }]) }));
    }
    // human judgment of a DAG aggregate, citing a produced workspace version of its own
    for (const id of Object.keys(s.artifacts.dag) as `dag:${string}`[]) {
      const d = dagLatest(s, id)!;
      const v = wsVersions(s, d.content.workspace);
      const produced = (Object.values(s.integrations)).filter((g) => g.node.dag.id === d.id && g.node.dag.v === d.v).map((g) => g.resultVersion);
      if (produced.length === 0 && c.b % 5 !== 0) continue;
      const evidence = produced.length > 0 ? [{ id: d.content.workspace, v: produced[c.a % produced.length]! }] : v >= 2 ? [{ id: d.content.workspace, v: 2 + (c.a % (v - 1)) }] : [];
      if (judgedAlready(artifactSubject(dagRef(d)), sheetRef(s, d.content.results), "slot:human")) continue;
      out.push(mk(c, "recordJudgment", root, { judgment: humanJudgment(c.fresh("j"), artifactSubject(dagRef(d)), sheetRef(s, d.content.results), "slot:human", verifyVerdict(c), evidence) }));
    }
    return out;
  },
};

const commit: Move = {
  weight: 70,
  gen: (c) => {
    const out: Event[] = [];
    const s = c.s;
    const early = c.b % 6 === 0;
    const judged = (key: string, sheetId?: SheetId): boolean => {
      const mine = Object.values(s.judgments).filter((j) => subjectKeyOf(j.subject) === key);
      if (early) return mine.length > 0;
      const sheet = sheetId !== undefined ? sheetLatest(s, sheetId) : undefined;
      const dagAgg = key.startsWith("artifact:dag:");
      return sheet !== undefined && sheet.content.slots.filter((x) => x.required).every((x) => mine.some((j) => j.slot === x.id && j.verdict === "accept" && j.contract.v === sheet.v && (!dagAgg || j.evidence.some((r) => r.id.startsWith("ws:") && r.v >= 2))));
    };
    for (const { dag, node } of currentNodes(s)) {
      const key = keyOfNode(dagRef(dag), node.id);
      if (writes(node) || validAccepted(s, key) || s.standing[key]?.invalid !== undefined || !judged(key, node.results)) continue;
      if (!early && sheetLatest(s, node.results)?.content.slots.every((x) => !x.required)) continue; // a sheet with no required slot never passes
      out.push(mk(c, "commit", ctl, { subject: nodeSubject(dagRef(dag), node.id), sheet: node.results }));
    }
    for (const id of Object.keys(s.artifacts.dag) as `dag:${string}`[]) {
      const d = dagLatest(s, id)!;
      const key = `artifact:${id}@${d.v}`;
      if (!validAccepted(s, key) && s.standing[key]?.invalid === undefined && judged(key, d.content.results)) out.push(mk(c, "commit", ctl, { subject: artifactSubject(dagRef(d)), sheet: d.content.results }));
    }
    for (const [id, vs] of Object.entries(s.artifacts.other)) {
      const subject = artifactSubject({ id: id as `art:${string}`, v: vs.length });
      const sid = sheetIdOf(s, subject);
      const key = `artifact:${id}@${vs.length}`;
      if (sid !== undefined && !validAccepted(s, key) && s.standing[key]?.invalid === undefined && judged(key, sid)) out.push(mk(c, "commit", ctl, { subject, sheet: sid }));
    }
    return out;
  },
};

const integrate: Move = {
  weight: 90,
  gen: (c) => {
    const out: Event[] = [];
    for (const { dag, node } of currentNodes(c.s)) {
      if (!writes(node) || validAccepted(c.s, keyOfNode(dagRef(dag), node.id)) || c.s.standing[keyOfNode(dagRef(dag), node.id)]?.invalid !== undefined) continue;
      const done = workAttempts(c.s, dagRef(dag), node.id).filter((t) => t.candidateSnapshot !== undefined);
      const t = done.at(-1 - (c.a % Math.max(1, done.length)));
      if (t === undefined) continue;
      const sheet = sheetLatest(c.s, node.results);
      const ready = sheet !== undefined && sheet.content.slots.filter((x) => x.required).every((x) => Object.values(c.s.judgments).some((j) => j.attempt === t.id && j.slot === x.id && j.verdict === "accept" && j.contract.v === sheet.v));
      if (!ready && c.b % 6 !== 0) continue;
      out.push(mk(c, "integrate", ctl, { integration: c.fresh("ig"), workspace: dag.content.workspace, node: { dag: dagRef(dag), node: node.id }, attempt: t.id, sheet: node.results }));
    }
    return out;
  },
};

// ---------------------------------------------------------------- growth: ideas, problems, refinement

const latestIdea = (s: State, id: string) => s.ideas[id as `i:${string}`]?.at(-1);

const decompose: Move = {
  weight: 3,
  gen: (c) => running(c.s, "orchestrator").flatMap((o) => {
    const idea = latestIdea(c.s, o.assignment.idea.id);
    if (idea === undefined) return [];
    const pid = c.fresh("p") as `p:${string}`;
    const next = { ...idea, v: idea.v + 1, subproblems: [...idea.subproblems, pid], description: "tok:decomposed", authoredBy: orchStamp(o) };
    const problem: Problem = { id: pid, v: 1, objective: "tok:sub", criteria: [], context: [], cause: { kind: "induced", by: { id: idea.id, v: idea.v + 1 }, diagnosis: "complexity" }, authoredBy: orchStamp(o) };
    return [mk(c, "decompose", asAgent(o), { idea: { id: idea.id, v: idea.v }, diagnosis: "complexity", evidence: [], induced: [problem], nextIdea: next })];
  }),
};

const proposeIdea: Move = {
  weight: 10,
  gen: (c) => running(c.s, "orchestrator").flatMap((o) => {
    const accepted = Object.entries(c.s.artifacts.other).filter(([id, vs]) => validAccepted(c.s, `artifact:${id}@${vs.length}`)).map(([id, vs]) => ({ id: id as `art:${string}`, v: vs.length }));
    const reuse = accepted.length > 0 && c.b % 2 === 0 ? [accepted[c.a % accepted.length]!] : [];
    const old = Object.keys(c.s.ideas).filter((i) => i !== "i:root" && latestIdea(c.s, i)!.problem.id === o.assignment.problem.id);
    const iterate = old.length > 0 && c.a % 3 === 0 ? latestIdea(c.s, old[c.b % old.length]!)! : undefined;
    const idea = iterate !== undefined
      ? { ...iterate, v: iterate.v + 1, description: "tok:iter", reuses: reuse, authoredBy: orchStamp(o) }
      : { id: c.fresh("i") as `i:${string}`, v: 1, problem: o.assignment.problem, subproblems: [], description: "tok:alt", deps: [], reuses: reuse, authoredBy: orchStamp(o) };
    return [mk(c, "proposeIdea", asAgent(o), { idea, evidence: [], reason: reuse.length > 0 ? "falsified" : "authorized_alternative" })];
  }),
};

const proposeProblem: Move = {
  weight: 2,
  gen: (c) => running(c.s, "orchestrator").map((o) => mk(c, "proposeProblem", asAgent(o), {
    problem: { id: c.fresh("p"), v: 1, objective: "tok:motive", criteria: [], context: [], cause: { kind: "motivated", by: nodeSubject(o.assignment.dag, o.assignment.node), diagnosis: "evidence_insufficient" }, authoredBy: orchStamp(o) },
  })),
};

const selectIdea: Move = {
  weight: 2,
  gen: (c) => running(c.s, "orchestrator").flatMap((o) => {
    const spec = c.s.artifacts.spec["spec:root"]?.at(-1);
    const ideas = Object.keys(c.s.ideas).map((i) => latestIdea(c.s, i)!).filter((i) => i.id !== "i:root");
    const idea = pick(ideas, c.a);
    if (spec === undefined || idea === undefined) return [];
    const next = { ...spec, v: spec.v + 1, previous: { id: spec.id, v: spec.v }, authoredBy: orchStamp(o), content: { ...spec.content, selected: { ...spec.content.selected, [idea.problem.id]: { id: idea.id, v: idea.v } } } };
    return [mk(c, "selectIdea", asAgent(o), { spec: spec.id, next })];
  }),
};

const refine: Move = {
  weight: 4,
  gen: (c) => {
    const out: Event[] = [];
    const s = c.s;
    const nodes = currentNodes(s);
    const target = pick(nodes, c.a);
    // strengthen (or, by root, change) a node's sheet
    if (target !== undefined) {
      const sheet = sheetLatest(s, target.node.results);
      const by = c.b % 2 === 0 ? root : undefined;
      const orch = pick(running(s, "orchestrator"), c.b);
      if (sheet !== undefined && (by !== undefined || orch !== undefined)) {
        const slot: VerifierSlot = { id: `slot:h${sheet.v}` as `slot:${string}`, required: c.a % 3 === 0, kind: "human", accepts: [KEY.human] };
        const slots = c.b % 11 === 0 && by !== undefined ? sheet.content.slots.slice(0, -1) : [...sheet.content.slots, slot];
        const next = { ...sheet, v: sheet.v + 1, previous: { id: sheet.id, v: sheet.v }, authoredBy: by !== undefined ? root : orchStamp(orch!), fidelity: "tok:strong", content: { ...sheet.content, slots } };
        out.push(mk(c, "refine", by ?? asAgent(orch!), { target: { id: sheet.id, v: sheet.v }, next, evidence: [], reason: "evidence_insufficient" }));
      }
    }
    // refine an artifact: an executor its own, an orchestrator any
    for (const [id, vs] of Object.entries(s.artifacts.other)) {
      const cur = vs.at(-1)!;
      const author = cur.authoredBy.kind === "agent" ? s.agents[cur.authoredBy.agent] : undefined;
      const who = author !== undefined && author.status === "running" && c.b % 2 === 0 ? author : pick(running(s, "orchestrator"), c.a);
      if (who === undefined) continue;
      out.push(mk(c, "refine", asAgent(who), { target: { id, v: cur.v }, next: { ...cur, v: cur.v + 1, previous: { id, v: cur.v }, authoredBy: stampOf(who), fidelity: "tok:refined" }, evidence: [], reason: "new_evidence" }));
    }
    return out;
  },
};

// ---------------------------------------------------------------- review queue

const raiseQuestion: Move = {
  weight: 4,
  gen: (c) => running(c.s, "orchestrator").flatMap((o) => Object.values(c.s.reviewQueue).filter((i) => i.status !== "decided").slice(0, 3).map((item) =>
    mk(c, "raiseQuestion", asAgent(o), { review: item.id, question: { id: c.fresh("qn"), target: { kind: "problem", ref: o.assignment.problem }, alternatives: [], status: "open" } }))),
};

const submitFeedback: Move = {
  weight: 20,
  gen: (c) => Object.values(c.s.reviewQueue).flatMap((item) => {
    const q = item.questions.find((x) => x.status === "open");
    if (q === undefined) return [];
    const plan = currentNodes(c.s).find((x) => x.node.id === "n:plan");
    if (plan === undefined) return [];
    const subject = nodeSubject(dagRef(plan.dag), plan.node.id);
    const sid = plan.node.results;
    const j = humanJudgment(c.fresh("j"), subject, sheetRef(c.s, sid), "slot:plan", (["accept", "accept", "uncertain"] as const)[c.a % 3]!);
    return [mk(c, "submitFeedback", root, { review: item.id, answers: [{ question: q.id, judgment: j }] })];
  }),
};

// ---------------------------------------------------------------- trust and falsification

const falsify: Move = {
  weight: 70,
  gen: (c) => {
    const out: Event[] = [];
    for (const j of Object.values(c.s.judgments)) {
      if (j.verdict !== "accept") continue;
      const key = j.subject.kind === "node" ? keyOfNode(j.subject.dag, j.subject.node) : j.subject.kind === "artifact" ? `artifact:${j.subject.ref.id}@${j.subject.ref.v}` : undefined;
      if (key === undefined || !validAccepted(c.s, key)) continue;
      for (const f of j.findings) {
        if (f.class !== "invalidated_assumption" || f.target.kind === "judgment") continue;
        const tkey = f.target.kind === "node" ? keyOfNode(f.target.dag, f.target.node) : `${f.target.kind}:${(f.target as { ref: Ref }).ref.id}@${(f.target as { ref: Ref }).ref.v}`;
        if (tkey === key || c.s.standing[tkey]?.invalid !== undefined) continue;
        out.push(mk(c, "falsify", c.b % 2 === 0 ? ctl : root, { subject: f.target, experiment: j.subject, finding: { judgment: j.id, finding: f.id }, authority: [j.id] }));
      }
    }
    return out;
  },
};

const qualify: Move = {
  weight: 1,
  gen: (c) => {
    const ev = c.s.artifacts.spec["spec:root"]?.at(-1);
    if (ev === undefined) return [];
    const n = c.fresh("q");
    return [mk(c, "qualify", c.b % 2 === 0 ? root : ctl, { qualification: { id: n, key: { assessor: `new${n}`, version: 1, scopeTag: "unit" }, evidence: [{ id: ev.id, v: ev.v }], grantedBy: c.b % 2 === 0 ? { kind: "root" } : { kind: "controller" }, judgments: [] } })];
  },
};

const revoke: Move = {
  weight: 2,
  gen: (c) => {
    if (c.n < 30) return []; // a revocation stales everything built on the key: late, after the run went deep
    const spec = c.s.artifacts.spec["spec:root"]?.at(-1);
    const revoked = new Set(Object.values(c.s.revocations).map((r) => r.qualification));
    const qs = Object.keys(c.s.qualifications).filter((q) => !revoked.has(q as never) && (c.s.qualifications[q as `q:${string}`]!.key.assessor !== "human:root" || c.a % 3 === 0));
    const q = pick(qs, c.b);
    if (spec === undefined || q === undefined) return [];
    return [mk(c, "revoke", c.a % 2 === 0 ? root : ctl, { revocation: { id: c.fresh("rv"), qualification: q, evidence: [{ id: spec.id, v: spec.v }], judgments: [] } })];
  },
};

export const MOVES: Readonly<Record<MoveName, Move>> = {
  dispatch, spawnExecutor, spawnReviewer, spawnOrchestrator, planChild, attachChild, replan, checkpoint, return: ret, yield: yieldMove, settle, verify, commit, integrate,
  steer, ack, decompose, proposeIdea, proposeProblem, selectIdea, refine, raiseQuestion, submitFeedback, reportDivergence, falsify, qualify, revoke, cancel, fail, tick, halt,
};

/** Every enabled candidate, grouped by move, in `MOVE_NAMES` order (so index 0 of a pick is the controller's most natural next step). */
export function enabled(c: Ctx): { name: MoveName; weight: number; events: Event[] }[] {
  const out: { name: MoveName; weight: number; events: Event[] }[] = [];
  for (const name of MOVE_NAMES) {
    const events = MOVES[name].gen(c);
    if (events.length > 0) out.push({ name, weight: MOVES[name].weight, events });
  }
  return out;
}

/** Choose a move by weight from `k`, then a candidate within it from `a`. */
const BOOST: Readonly<Record<number, readonly MoveName[]>> = {
  1: ["planChild", "attachChild", "spawnOrchestrator", "spawnExecutor", "dispatch"],
  2: ["proposeIdea", "spawnReviewer", "spawnExecutor", "verify", "commit", "falsify"],
  3: ["replan", "refine", "decompose", "selectIdea", "steer", "checkpoint"],
};

/** Early in a run the plan's bias multiplies the weight of the moves that build structure, so a run reaches depth before it wanders. */
export const weightOf = (name: MoveName, c: Ctx): number => {
  const boosted = c.bias > 0 && c.n < 40 && (BOOST[c.bias] ?? []).includes(name);
  return MOVES[name].weight * (boosted ? 6 : 1);
};

export function choose(c: Ctx, k: number): { name: MoveName; event: Event } | undefined {
  const en = enabled(c).map((m) => ({ ...m, weight: weightOf(m.name, c) }));
  const total = en.reduce((n, m) => n + m.weight, 0);
  if (total === 0) return undefined;
  let r = k % total;
  for (const m of en) {
    if (r < m.weight) return { name: m.name, event: m.events[c.a % m.events.length]! };
    r -= m.weight;
  }
  return undefined;
}

export type Cand = { readonly name: MoveName; readonly event: Event };
/** Every enabled honest event, flat: the base material the hostile mutators corrupt. */
export const candidates = (c: Ctx): Cand[] => enabled(c).flatMap((m) => m.events.map((event) => ({ name: m.name, event })));

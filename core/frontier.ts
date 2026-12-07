// The frontier (§8.4): `deriveFrontier` lists one candidate per row and target from typed state;
// `isLegal` asks whether the row's event would pass every precondition for a payload built from state;
// `select` ranks the legal ones by recorded scores, review-deadline priority, unblocks and candidate ID.

import type {
  Agent, Candidate, CandidateOp, DagArtifact, Event, Idea, Ref, ProblemId, RecordedScores, State, Subject, SubjectKey, Tier,
} from "../contract/index.js";
import { step } from "./engine.js";
import { retryCount } from "./h-actors.js";
import { verifyRows } from "./halt.js";
import {
  ACTIVE, ALL_ON, aggregate, artifactAt, artifactSubject, completedWork, currentDags, dagAt, entries, has, isActive, isValidAccepted, keyIsCurrent, latestDag,
  latestSheetRef, latestV, listed, nodeOf, nodeSubject, revokedSet, sameKey, sameRef, scopeDags, sheetAt, sheetOf, subjectKey, validityEdges,
} from "./model.js";

const byId = <T extends { id: string }>(a: T, b: T): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** The Problem a subject answers, for `Candidate.motivating`. */
function problemOf(s: State, subj: Subject): Ref<ProblemId> {
  const fallback = (): Ref<ProblemId> => {
    const first = Object.entries(s.problems)[0];
    return { id: (first?.[0] ?? "p:none") as ProblemId, v: first?.[1].length ?? 1 };
  };
  const viaIdea = (r: Ref): Ref<ProblemId> => {
    const i = s.ideas[r.id as `i:${string}`]?.[r.v - 1];
    return i ? { id: i.problem.id, v: i.problem.v } : fallback();
  };
  switch (subj.kind) {
    case "problem": return { id: subj.ref.id, v: subj.ref.v };
    case "idea": return viaIdea(subj.ref);
    case "artifact": { const a = artifactAt(s, subj.ref); return a ? viaIdea(a.realizes) : fallback(); }
    case "node": { const n = nodeOf(dagAt(s, subj.dag), subj.node); return n ? viaIdea(n.idea) : fallback(); }
    case "judgment": { const j = s.judgments[subj.id]; return j ? problemOf(s, j.subject) : fallback(); }
  }
}

/** Nodes of the same revision that list `node` as a prerequisite and are not yet valid accepted: dependents released. */
const unblocksOf = (s: State, dag: DagArtifact, node: string): number =>
  dag.content.nodes.filter((n) => n.prerequisites.includes(node as never) && !isValidAccepted(s.standing[`node:${dag.id}@${dag.v}/${n.id}`])).length;

/** A node's review is due when a checkpoint covering it has an item at or past its due time and not decided. */
function reviewDueFor(s: State, dag: DagArtifact, node: string): boolean {
  return dag.content.checkpoints.some((cp) => cp.nodes.includes(node as never) && (() => {
    const item = s.reviewQueue[`rq:${dag.id}@${dag.v}/${cp.id}`];
    return item !== undefined && item.status !== "decided" && item.due <= s.clock;
  })());
}

type Row = { op: CandidateOp; target: Subject; slot?: string; tier: Tier; cost: number; slots: string[]; unblocks: number; due: boolean };

function candidate(s: State, r: Row): Candidate {
  const key = subjectKey(r.target);
  return {
    id: `cand:${r.op}:${key}${r.slot !== undefined ? `/${r.slot}` : ""}`, op: r.op, target: r.target, motivating: problemOf(s, r.target),
    requires: { slots: r.slots as never, tier: r.tier }, costBound: r.cost, deps: validityEdges(s, r.target), reviewDue: r.due, unblocks: r.unblocks,
  };
}

export function deriveFrontier(s: State): Candidate[] {
  const rows: Row[] = [];
  const add = (r: Row): void => { rows.push(r); };
  const activeAgents = Object.values(s.agents).filter(isActive);
  // investigate: a current Problem with no current Idea pinning it
  for (const [pid, vs] of entries(s.problems)) {
    const cur = vs[vs.length - 1]!;
    const answered = Object.values(s.ideas).some((iv) => { const i = iv[iv.length - 1]!; return i.problem.id === pid && i.problem.v === cur.v; });
    if (!answered) add({ op: "investigate", target: { kind: "problem", ref: { id: pid, v: cur.v } }, tier: "proposed", cost: 1, slots: [], unblocks: 0, due: false });
  }
  const revoked = revokedSet(s);
  const qualified = (k: Parameters<typeof sameKey>[0]): boolean => Object.values(s.qualifications).some((q) => sameKey(q.key, k));
  const unrevoked = (k: Parameters<typeof sameKey>[0]): boolean => Object.values(s.qualifications).some((q) => sameKey(q.key, k) && !revoked.has(q.id));
  for (const d of currentDags(s)) {
    const dagRef = { id: d.id, v: d.v };
    for (const n of d.content.nodes) {
      const subj = nodeSubject(dagRef, n.id);
      const k = subjectKey(subj);
      const st = s.standing[k];
      const sheet = latestSheetRef(s, n.results);
      const slots = sheetAt(s, n.contract)?.content.slots ?? [];
      const required = slots.filter((x) => x.required);
      const due = reviewDueFor(s, d, n.id);
      const unblocks = unblocksOf(s, d, n.id);
      // decompose: a blocked work attempt under the current contract, no child DAG
      if (n.childDag === undefined && Object.values(s.attempts).some((t) => subjectKey(nodeSubject(t.node.dag, t.node.node)) === k && sameRef(t.contract, sheet) && t.outcome === "blocked" && t.disposition === "work" && s.reservations[t.reservation]?.purpose === "work")) {
        add({ op: "decompose", target: subj, tier: "proposed", cost: 1, slots: [], unblocks, due });
      }
      // plan: a delegating node whose child DAG is not accepted and no active orchestrator holds it
      if (n.childDag !== undefined) {
        const child = s.artifacts.dag[n.childDag];
        const accepted = child !== undefined && isValidAccepted(s.standing[`artifact:${n.childDag}@${child.length}`]);
        const held = activeAgents.some((a) => a.role === "orchestrator" && a.assignment.dag.id === d.id && a.assignment.node === n.id);
        if (!accepted && !held) add({ op: "plan", target: subj, tier: "authorized", cost: n.budget.compute, slots: [], unblocks, due });
      } else {
        // execute: ready inputs, a contract with a required slot, no open work reservation, retries left
        const prereqsOk = n.prerequisites.every((q) => { const pk = `node:${d.id}@${d.v}/${q}`; return isValidAccepted(s.standing[pk]) && keyIsCurrent(s, pk); });
        const openWork = Object.values(s.reservations).some((r) => r.purpose === "work" && r.state === "open" && s.agents[r.actor]?.assignment.dag.id === d.id && s.agents[r.actor]?.assignment.node === n.id &&
          !Object.values(s.attempts).some((t) => t.reservation === r.id));
        if (!isValidAccepted(st) && prereqsOk && required.length > 0 && !openWork && retryCount(ctxOf(s), d.id, n.id, n.contract) < s.policy.maxRetries) {
          add({ op: "execute", target: subj, tier: "authorized", cost: n.budget.compute, slots: required.map((x) => x.id), unblocks, due });
        }
      }
      // review: a required semantic slot, completed work under the current contract, no applicable judgment, no active reviewer
      const done = completedWork(s, k, sheet);
      for (const slot of sheetAt(s, sheet)?.content.slots ?? []) {
        if (!slot.required || slot.kind !== "semantic" || done.length === 0) continue;
        const applicableJudged = Object.values(s.judgments).some((j) => subjectKey(j.subject) === k && sameRef(j.contract, sheet) && j.slot === slot.id && slot.accepts.some((a) => sameKey(a, j.assessorKey)) &&
          j.qualification !== undefined && s.qualifications[j.qualification] !== undefined && !revoked.has(j.qualification));
        const reviewer = activeAgents.some((a) => a.role === "reviewer" && a.reviews !== undefined && subjectKey(a.reviews.target) === k);
        if (!applicableJudged && !reviewer) add({ op: "review", target: subj, slot: slot.id, tier: "authorized", cost: n.budget.compute, slots: [slot.id], unblocks, due });
      }
      // integrate: the aggregate under the sheet's current contract is accept and the node is not valid accepted
      if (!isValidAccepted(st) && aggregate(s, subj, sheet, ALL_ON) === "accept") add({ op: "integrate", target: subj, tier: "accepted", cost: 1, slots: required.map((x) => x.id), unblocks, due });
    }
    for (const r of verifyRows(s).filter((x) => x.node.kind === "node" && x.node.dag.id === d.id)) {
      const n = nodeOf(d, (r.node as Extract<Subject, { kind: "node" }>).node)!;
      add({ op: "verify", target: r.node, slot: r.slot, tier: "authorized", cost: 1, slots: [r.slot], unblocks: unblocksOf(s, d, n.id), due: reviewDueFor(s, d, n.id) });
    }
    // replan: a node with invalid standing, or work attempts at the retry bound without acceptance
    const stuck = d.content.nodes.some((n) => {
      const k = `node:${d.id}@${d.v}/${n.id}`;
      const st = s.standing[k];
      return st?.invalid !== undefined || (!isValidAccepted(st) && retryAttempts(s, d.id, n.id, n.contract) >= s.policy.maxRetries);
    });
    if (stuck) add({ op: "replan", target: artifactSubject(dagRef), tier: "authorized", cost: d.content.budget.compute, slots: [], unblocks: 0, due: false });
    // integrate (DAG): the aggregate is accept and the version is not valid accepted
    if (!isValidAccepted(s.standing[`artifact:${d.id}@${d.v}`]) && aggregate(s, artifactSubject(dagRef), latestSheetRef(s, d.content.results), ALL_ON) === "accept") {
      add({ op: "integrate", target: artifactSubject(dagRef), tier: "accepted", cost: 1, slots: [], unblocks: 0, due: false });
    }
  }
  for (const [id, vs] of entries(s.artifacts.other)) {
    const ref = { id, v: vs.length };
    const subj = artifactSubject(ref);
    const sheet = sheetOf(s, subj);
    if (sheet !== undefined && !isValidAccepted(s.standing[subjectKey(subj)]) && aggregate(s, subj, latestSheetRef(s, sheet), ALL_ON) === "accept") {
      add({ op: "integrate", target: subj, tier: "accepted", cost: 1, slots: [], unblocks: 0, due: false });
    }
    // extract: a valid accepted current artifact no Idea reuses
    const reused = Object.values(s.ideas).some((iv) => iv.some((i) => i.reuses.some((r) => sameRef(r, ref))));
    if (isValidAccepted(s.standing[subjectKey(subj)]) && !reused) add({ op: "extract", target: subj, tier: "accepted", cost: 1, slots: [], unblocks: 0, due: false });
  }
  for (const [sid, vs] of entries(s.artifacts.results)) {
    const sheet = vs[vs.length - 1]!;
    const subj = artifactSubject({ id: sid, v: sheet.v });
    const required = sheet.content.slots.filter((x) => x.required);
    if (required.some((slot) => slot.accepts.every((k) => !unrevoked(k)))) add({ op: "refine", target: subj, tier: "proposed", cost: 1, slots: [], unblocks: 0, due: false });
    if (required.some((slot) => slot.accepts.some((k) => !qualified(k)))) add({ op: "qualify", target: subj, tier: "proposed", cost: 1, slots: [], unblocks: 0, due: false });
  }
  const asked = new Map<SubjectKey, { subj: Subject; due: boolean }>();
  for (const item of Object.values(s.reviewQueue)) for (const q of item.questions) if (q.status === "open") asked.set(subjectKey(q.target), { subj: q.target, due: item.due <= s.clock });
  for (const { subj, due } of asked.values()) add({ op: "ask_human", target: subj, tier: "proposed", cost: 1, slots: [], unblocks: 0, due });

  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const r of rows) { const cand = candidate(s, r); if (!seen.has(cand.id)) { seen.add(cand.id); out.push(cand); } }
  return out.sort(byId);
}

const retryAttempts = (s: State, dag: string, node: string, contract: Ref): number =>
  Object.values(s.attempts).filter((t) => s.reservations[t.reservation]?.purpose === "work" && t.node.dag.id === dag && t.node.node === node && sameRef(t.contract, contract)).length;

/** A `Ctx`-shaped view for `retryCount`, which only reads `.s`. */
const ctxOf = (s: State): Parameters<typeof retryCount>[0] => ({ s }) as unknown as Parameters<typeof retryCount>[0];

// ---------------------------------------------------------------- legality

/** An event ID not yet in the log, derived from the candidate ID (a numeric suffix, found by a local loop). */
function freshId(s: State, c: Candidate): `ev:${string}` {
  let id: `ev:${string}` = `ev:cand/${c.id}`;
  for (let n = 1; s.log.some((x) => x.event.id === id); n++) id = `ev:cand/${c.id}#${n}`;
  return id;
}

const stampOf = (a: Agent): { kind: "agent"; agent: Agent["id"]; role: Agent["role"] } => ({ kind: "agent", agent: a.id, role: a.role });

function spawnFor(s: State, c: Candidate, sender: Agent, role: Agent["role"]): Event | undefined {
  if (c.target.kind !== "node") return undefined;
  const dag = dagAt(s, c.target.dag);
  const n = nodeOf(dag, c.target.node);
  if (!dag || !n) return undefined;
  const senderRes = s.reservations[sender.reservation];
  const ws = s.artifacts.workspace[dag.content.workspace];
  const head = ws?.[ws.length - 1]?.content.head;
  if (!head || !senderRes) return undefined;
  const reviewed = role === "reviewer" ? completedWork(s, subjectKey(c.target), latestSheetRef(s, n.results))[0] : undefined;
  const slot = role === "reviewer" ? sheetAt(s, n.contract)?.content.slots.find((x) => x.required && x.kind === "semantic" && `/${x.id}` === c.id.slice(c.id.lastIndexOf("/"))) : undefined;
  const key = slot?.accepts.find((k) => listed(s.policy.assessorKeys.reviewer, k)) ?? slot?.accepts[0];
  if (role === "reviewer" && !key) return undefined;
  const tag = c.id.replace(/^cand:/, "");
  return {
    id: freshId(s, c), at: s.clock, kind: "requestSpawn", actor: { kind: "agent", agent: sender.id, epoch: sender.epoch },
    payload: {
      child: `ag:${tag}`, role,
      assignment: { dag: { id: dag.id, v: dag.v }, node: n.id, problem: c.motivating, idea: n.idea, contract: n.contract },
      ...(role === "reviewer" && key ? { reviews: { ...(reviewed ? { agent: reviewed.agent } : {}), target: c.target, key } } : {}),
      reservation: `rs:${tag}`, purpose: role === "reviewer" ? "review" : "work", envelope: n.budget.compute,
      deadline: Math.min(n.budget.deadline, senderRes.deadline), inputRefs: [], baseSnapshot: head,
    },
  };
}

/** The event a candidate leads to, with a payload built from state, for one candidate sender. */
function eventFor(s: State, c: Candidate, sender: Agent | undefined): Event | undefined {
  const id = freshId(s, c);
  const at = s.clock;
  const agentActor = sender ? { kind: "agent" as const, agent: sender.id, epoch: sender.epoch } : undefined;
  switch (c.op) {
    case "investigate": {
      if (!sender || !agentActor || c.target.kind !== "problem") return undefined;
      const iid = `i:inv/${c.target.ref.id}` as const;
      const idea: Idea = { id: iid, v: latestV(s, iid) + 1, problem: c.target.ref, subproblems: [], description: "tok:investigate", deps: [], reuses: [], authoredBy: stampOf(sender) };
      return { id, at, kind: "proposeIdea", actor: agentActor, payload: { idea, evidence: [], reason: "new_evidence" } };
    }
    case "decompose": {
      if (!sender || !agentActor || c.target.kind !== "node") return undefined;
      const n = nodeOf(dagAt(s, c.target.dag), c.target.node);
      const ideaRef = n?.idea;
      const idea = ideaRef ? s.ideas[ideaRef.id]?.[ideaRef.v - 1] : undefined;
      if (!ideaRef || !idea) return undefined;
      const nextIdea: Idea = { ...idea, v: latestV(s, idea.id) + 1, authoredBy: stampOf(sender) };
      return { id, at, kind: "decompose", actor: agentActor, payload: { idea: { id: ideaRef.id, v: ideaRef.v }, diagnosis: "complexity", evidence: [], induced: [], nextIdea } };
    }
    case "plan": return sender ? spawnFor(s, c, sender, "orchestrator") : undefined;
    case "execute": return sender ? spawnFor(s, c, sender, "executor") : undefined;
    case "review": return sender ? spawnFor(s, c, sender, "reviewer") : undefined;
    case "replan": {
      if (!sender || !agentActor || c.target.kind !== "artifact") return undefined;
      const d = latestDag(s, c.target.ref.id as never);
      if (!d) return undefined;
      return { id, at, kind: "proposePlan", actor: agentActor, payload: { dag: { ...d, v: d.v + 1, previous: { id: d.id, v: d.v }, authoredBy: stampOf(sender) }, results: [], evidence: [], reason: "new_evidence" } };
    }
    case "extract": {
      if (!sender || !agentActor || c.target.kind !== "artifact") return undefined;
      const ref = c.target.ref;
      const iid = `i:extract/${ref.id}` as const;
      const idea: Idea = { id: iid, v: latestV(s, iid) + 1, problem: c.motivating, subproblems: [], description: "tok:extract", deps: [], reuses: [{ id: ref.id, v: ref.v }], authoredBy: stampOf(sender) };
      return { id, at, kind: "proposeIdea", actor: agentActor, payload: { idea, evidence: [], reason: "new_evidence" } };
    }
    case "integrate": {
      if (c.target.kind === "node") {
        const n = nodeOf(dagAt(s, c.target.dag), c.target.node);
        const dag = dagAt(s, c.target.dag);
        if (!n || !dag) return undefined;
        if (n.target.allowedWrites.length === 0) return { id, at, kind: "commit", actor: { kind: "controller" }, payload: { subject: c.target, sheet: n.results } };
        const attempts = completedWork(s, subjectKey(c.target), latestSheetRef(s, n.results));
        const ws = s.artifacts.workspace[dag.content.workspace];
        const head = ws?.[ws.length - 1]?.content.head;
        const fresh = attempts.find((t) => { const cand = t.candidateSnapshot ? s.snapshots[t.candidateSnapshot] : undefined; return cand?.parent === head && s.agents[t.agent]?.epoch === t.epoch; }) ?? attempts[0];
        if (!fresh) return undefined;
        return { id, at, kind: "integrate", actor: { kind: "controller" }, payload: { integration: `ig:${c.id.replace(/^cand:/, "")}`, workspace: dag.content.workspace, node: { dag: c.target.dag, node: c.target.node }, attempt: fresh.id, sheet: n.results } };
      }
      const sheet = sheetOf(s, c.target);
      return sheet ? { id, at, kind: "commit", actor: { kind: "controller" }, payload: { subject: c.target, sheet } } : undefined;
    }
    default: return undefined;
  }
}

/** Active orchestrators in scope of the candidate's DAG, in ID order: the senders of the agent-sent rows. */
function senders(s: State, c: Candidate): Agent[] {
  const dagId = c.target.kind === "node" ? c.target.dag.id : c.target.kind === "artifact" && c.target.ref.id.startsWith("dag:") ? c.target.ref.id : undefined;
  return Object.values(s.agents).filter((a) => ACTIVE.has(a.status) && a.role === "orchestrator" && (dagId === undefined || scopeDags(s, a).has(dagId as never))).sort(byId);
}

/**
 * Legality (§8.4): the row's sender exists and its event passes every precondition in `s` for a payload built from
 * state. `verify` is its row condition (recordJudgment needs nothing else from state). Root-sent rows (`refine`,
 * `qualify`, `ask_human`) need a payload only the human can choose, so they are never legal from state alone.
 */
export function isLegal(s: State, c: Candidate): boolean {
  switch (c.op) {
    case "refine": case "qualify": case "ask_human": return false;
    case "verify": return verifyRows(s).some((r) => r.id === c.id);
    case "integrate": {
      const e = eventFor(s, c, undefined);
      return e !== undefined && step(s, e).rejection === undefined;
    }
    default:
      return senders(s, c).some((a) => { const e = eventFor(s, c, a); return e !== undefined && step(s, e).rejection === undefined; });
  }
}

/** Highest recorded score first; unscored legal candidates rank below scored ones; then review-due, then unblocks, then ID. */
export function select(s: State, scores: RecordedScores): Candidate | undefined {
  const legal = deriveFrontier(s).filter((c) => isLegal(s, c));
  const score = (c: Candidate): number => (has(scores.scores, c.id) ? scores.scores[c.id]! : Number.NEGATIVE_INFINITY);
  return [...legal].sort((a, b) =>
    score(b) - score(a) || (a.reviewDue === b.reviewDue ? 0 : a.reviewDue ? -1 : 1) || b.unblocks - a.unblocks || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[0];
}


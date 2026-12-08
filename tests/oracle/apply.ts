// Independent reference oracle: the state change of an accepted event, from contract v3.4 §8.2 "On
// acceptance", §7 (budget, fuel) and §10 (effects and draining). Only the projections the oracle models
// are updated; nothing here calls into core/ or the contract's runtime.

import type { Event, Judgment } from "../../contract/index.js";
import {
  type M, type PE, addStanding, aggregate, citesProduced, contractPin, contractSuperseded, descendants, invalidate, isActive,
  latestV, nodeAt, producedWorkspaceVersions, sheetAt, sheetLatest, sheetOf, standingOf, subjectExists, supersede, tierFor,
  validityKeys, dagAt,
} from "./model.js";
import { type Prediction, headOf } from "./rules.js";
import { FUEL, keyOf, refKey, stable, subjectOfRef } from "./tables.js";

/* eslint-disable @typescript-eslint/no-explicit-any */
type A = any;

const sub = (e: A) => e.actor.kind === "agent";
const roleOf = (m: M, e: A): string | undefined => (sub(e) ? m.agents.get(e.actor.agent)?.role : undefined);

function pushMsg(m: M, to: string, e: A, n: number, kind: string, from: string, refs: any[] = []): void {
  const l = m.mail.get(to) ?? [];
  l.push({ id: `m:${e.id}/${n}`, to, from, kind, refs, event: e.id, delivered: false } as A);
  m.mail.set(to, l);
  m.usedIds.add(`m:${e.id}/${n}`);
}

function drain(m: M, pred: (p: PE) => boolean): void {
  m.pending = m.pending.filter((p) => !pred(p));
}

function cancelAgent(m: M, id: string, out: PE[]): void {
  const a = m.agents.get(id);
  // contract §3 choices: an actor is flagged and its `cancelActor` emitted once (D099: every emitter, not only `cancel`)
  if (a === undefined || !isActive(a) || a.cancelRequested) return;
  m.agents.set(id, { ...a, cancelRequested: true });
  out.push({ kind: "cancelActor", agent: id });
}

function appendArtifact(m: M, rec: A, role: string | undefined, kind: string, tier?: "proposed" | "authorized"): void {
  const l = m.art.get(rec.id) ?? [];
  m.art.set(rec.id, [...l, rec]);
  addStanding(m, subjectOfRef({ id: rec.id, v: rec.v }), tier ?? tierFor(m, role, kind));
}

function appendTrustVersion(m: M, e: A): void {
  const id = [...m.art.keys()].find((k) => k.startsWith("trust:"));
  if (id === undefined) return;
  const l = m.art.get(id)!;
  const prev = l[l.length - 1]!;
  const authoredBy = e.actor.kind === "controller" ? { kind: "controller" } : { kind: "root" };
  m.art.set(id, [...l, { ...prev, v: prev.v + 1, previous: { id: prev.id, v: prev.v }, authoredBy } as A]);
  addStanding(m, { kind: "artifact", ref: { id: id as `trust:${string}`, v: prev.v + 1 } }, "proposed");
}

function rejectNode(m: M, s: A, sheet: string, e: A): void {
  const agg = aggregate(m, s, sheet);
  const rej = agg.slots.find((x) => x.slot.required && x.verdict === "reject");
  const jid = [...m.judgments.values()].find((j) => keyOf(j.subject) === keyOf(s) && j.slot === rej?.slot.id && j.verdict === "reject")?.id ?? "j:unknown";
  if (standingOf(m, s) === undefined) addStanding(m, s, "proposed");
  invalidate(m, keyOf(s), { kind: "rejected", cause: { kind: "required_reject", judgment: jid as A }, event: e.id }, e.id);
}

function reviewKey(dag: A, cp: string): string { return `rq:${dag.id}@${dag.v}/${cp}`; }

/** §8.6: the least `budget.deadline` among the checkpoint's covered nodes in that revision; the DAG's own deadline when it covers none. */
function dueOf(dag: A, cp: A): number {
  const ds: number[] = [];
  for (const id of cp.nodes) { const n = dag.content.nodes.find((x: A) => x.id === id); if (n !== undefined) ds.push(n.budget.deadline); }
  return ds.length > 0 ? Math.min(...ds) : dag.content.budget.deadline;
}

function addReviewItems(m: M, dag: A, e: A): void {
  for (const cp of dag.content.checkpoints) {
    const id = reviewKey(dag, cp.id);
    m.items.set(id, { id, dag: { id: dag.id, v: dag.v }, checkpoint: cp.id, createdBy: e.id, status: "planned", evidence: [], questions: [], due: dueOf(dag, cp) } as A);
  }
}

/** A new DAG revision (proposePlan or a refine of a DAG): plan its reviews; re-pin canonical-equal actors, cancel the rest. */
function afterDagRevision(m: M, dag: A, e: A, out: PE[]): void {
  addReviewItems(m, dag, e);
  const prevV = dag.v - 1;
  if (prevV < 1) return;
  for (const a of [...m.agents.values()]) {
    if (!isActive(a) || a.assignment.dag.id !== dag.id || a.assignment.dag.v >= dag.v) continue;
    const old = nodeAt(m, a.assignment.dag, a.assignment.node);
    const nw = dag.content.nodes.find((n: A) => n.id === a.assignment.node);
    if (old !== undefined && nw !== undefined && stable(old) === stable(nw)) m.agents.set(a.id, { ...a, assignment: { ...a.assignment, dag: { id: dag.id, v: dag.v } } });
    else cancelAgent(m, a.id, out);
  }
}

/**
 * Record the acceptance of `subject`: standing `accepted` with its basis. Per required slot the basis cites the smallest-ID applicable
 * `accept` (§6, §8.6), or, for an `integrate` of attempt `attempt`, the smallest-ID applicable `accept` that names it (§6 "Attempt
 * binding", v3.4, D094). A slot with no such judgment is left out rather than assumed: the fold also runs on a disposition adopted
 * from another step. A DAG's basis pins an accept with independent evidence (§8.2 `commit`, I13.4): when the per-slot citations hold none,
 * the first required slot (sheet order) that has one cites its smallest-ID evidence-bearing accept instead.
 */
function acceptWith(m: M, subject: A, sheet: string, e: A, extra: A = {}, attempt?: string): void {
  const agg = aggregate(m, subject, sheet);
  const cited: { slot: string; j: Judgment }[] = [];
  for (const x of agg.slots) {
    if (!x.slot.required) continue;
    const j = attempt === undefined ? x.accept : x.accepts.find((a) => a.attempt === attempt);
    if (j !== undefined) cited.push({ slot: x.slot.id, j });
  }
  const dag = attempt === undefined && subject.kind === "artifact" ? dagAt(m, subject.ref) : undefined;
  if (dag !== undefined) {
    const produced = producedWorkspaceVersions(m, dag);
    if (!cited.some((c) => citesProduced(c.j, produced))) {
      for (const x of agg.slots) {
        const j = x.slot.required ? x.accepts.find((a) => citesProduced(a, produced)) : undefined;
        if (j === undefined) continue;
        const at = cited.findIndex((c) => c.slot === x.slot.id);
        if (at >= 0) cited[at] = { slot: x.slot.id, j }; else cited.push({ slot: x.slot.id, j });
        break;
      }
    }
  }
  const judgments: Record<string, string> = {};
  const quals: string[] = [];
  for (const { slot, j } of cited) {
    judgments[slot] = j.id;
    if (j.qualification !== undefined && !quals.includes(j.qualification)) quals.push(j.qualification);
  }
  const sh = sheetLatest(m, sheet)!;
  const key = keyOf(subject);
  m.standing.set(key, { subject, tier: "accepted", basis: { contract: { id: sheet as A, v: sh.v }, judgments, deps: validityKeys(m, subject), qualifications: quals, event: e.id, ...extra } as A });
}

function runVerifiers(m: M, agent: A, res: A, out: PE[]): void {
  const sh = sheetAt(m, res.contract);
  if (sh === undefined) return;
  const subject = { kind: "node", dag: agent.assignment.dag, node: agent.assignment.node } as const;
  for (const s of sh.content.slots) if (s.required && s.kind === "deterministic") out.push({ kind: "runVerifier", subject: keyOf(subject), subjectObj: subject, contractRef: res.contract, contract: refKey(res.contract), slot: s.id });
}

function releaseSlot(m: M, id: string): void {
  m.slots.holders = m.slots.holders.filter((h) => h !== id);
}

/** Apply one event's disposition. `pred` is the oracle's own prediction, or the adopted disposition when it abstained. */
export function apply(m: M, e: Event, accepted: boolean, pred: Prediction): void {
  const ev = e as A;
  m.logIds.add(ev.id);
  m.emitted = [];
  const wasSeeded = m.seeded;
  m.used += pred.fuel;
  if (accepted) applyAccepted(m, ev);
  // fuel (§7, §8.6): the unseeded placeholder is charged like any fuel; the seed replaces it with `fuel − Σ charged`.
  if (!(m.seeded && !wasSeeded)) m.fuel.remaining -= pred.fuel;
  if (m.seeded && m.fuel.remaining === 0 && m.halt === undefined) {
    m.halt = "fuel_exhausted";
    const fx: PE = { id: `fx:${ev.id}/${m.emitted.length}`, cause: ev.id, kind: "halted", reason: "fuel_exhausted" };
    m.emitted.push(fx);
    // §10 and I08.T2: a rejected or duplicate event leaves `pendingEffects` as it was (D068), so only an accepted step pends it.
    if (accepted) m.pending.push(fx);
  }
  // §10 (D-FV03-06, D082): an effect addressed to an actor that is no longer active can never be answered, so it is drained at once
  if (m.seeded) drain(m, (p) => p.agent !== undefined && !(m.agents.get(p.agent) !== undefined && isActive(m.agents.get(p.agent)!)));
}

function applyAccepted(m: M, e: A): void {
  const p = e.payload;
  const out: PE[] = [];
  const pre = m.clock;
  switch (e.kind) {
    case "seed": {
      m.seeded = true;
      m.problems.set(p.problem.id, [p.problem]);
      m.ideas.set(p.idea.id, [p.idea]);
      for (const a of [p.spec, p.dag, p.workspace, p.trust, ...p.results]) m.art.set(a.id, [a]);
      addStanding(m, { kind: "problem", ref: { id: p.problem.id, v: 1 } }, "proposed");
      addStanding(m, { kind: "idea", ref: { id: p.idea.id, v: 1 } }, "proposed");
      for (const a of [p.spec, p.dag, p.workspace, p.trust, ...p.results]) addStanding(m, { kind: "artifact", ref: { id: a.id, v: 1 } }, "authorized");
      m.snapshots.set(p.rootSnapshot.id, p.rootSnapshot);
      for (const q of p.qualifications) m.quals.set(q.id, q);
      m.policy = p.policy;
      m.budget = { initial: p.budget.initial, reserve: p.budget.reserve, free: p.budget.initial - p.budget.reserve - p.rootEnvelope, spent: 0, reserveSeed: p.budget.reserve };
      m.fuel = { initial: p.fuel, remaining: p.fuel - m.used };
      m.slots = { capacity: p.slots, holders: [] };
      m.agents.set(p.rootAgent.id, p.rootAgent);
      m.res.set(p.rootAgent.reservation, { id: p.rootAgent.reservation, actor: p.rootAgent.id, purpose: "work", source: "free", envelope: p.rootEnvelope, held: p.rootEnvelope, charged: 0, deadline: p.dag.content.budget.deadline, inputRefs: [], baseSnapshot: p.workspace.content.head, contract: p.rootAgent.assignment.contract, epoch: 0, state: "open" } as A);
      m.rootDag = p.dag.id;
      addReviewItems(m, p.dag, e);
      for (const id of [p.rootAgent.id, p.rootAgent.reservation, p.rootSnapshot.id, ...p.qualifications.map((q: A) => q.id)]) m.usedIds.add(id);
      break;
    }
    case "proposeProblem": {
      m.problems.set(p.problem.id, [...(m.problems.get(p.problem.id) ?? []), p.problem]);
      addStanding(m, { kind: "problem", ref: { id: p.problem.id, v: p.problem.v } }, tierFor(m, roleOf(m, e), e.kind));
      break;
    }
    case "proposeIdea": {
      m.ideas.set(p.idea.id, [...(m.ideas.get(p.idea.id) ?? []), p.idea]);
      addStanding(m, { kind: "idea", ref: { id: p.idea.id, v: p.idea.v } }, tierFor(m, roleOf(m, e), e.kind));
      break;
    }
    case "selectIdea": {
      const old = { id: p.spec, v: p.next.v - 1 };
      appendArtifact(m, p.next, roleOf(m, e), e.kind);
      supersede(m, keyOf({ kind: "artifact", ref: old }), e.id);
      break;
    }
    case "decompose": {
      for (const pb of p.induced) { m.problems.set(pb.id, [pb]); addStanding(m, { kind: "problem", ref: { id: pb.id, v: pb.v } }, tierFor(m, "orchestrator", e.kind)); }
      m.ideas.set(p.nextIdea.id, [...(m.ideas.get(p.nextIdea.id) ?? []), p.nextIdea]);
      addStanding(m, { kind: "idea", ref: { id: p.nextIdea.id, v: p.nextIdea.v } }, tierFor(m, "orchestrator", e.kind));
      break;
    }
    case "refine": {
      const t = p.target;
      if (t.id.startsWith("p:")) {
        m.problems.set(t.id, [...(m.problems.get(t.id) ?? []), p.next]);
        addStanding(m, { kind: "problem", ref: { id: t.id, v: t.v + 1 } }, tierFor(m, roleOf(m, e), e.kind));
      } else appendArtifact(m, p.next, roleOf(m, e), e.kind);
      supersede(m, keyOf(subjectOfRef(t)), e.id);
      if (p.next.kind === "dag") afterDagRevision(m, p.next, e, out);
      if (t.id.startsWith("sheet:")) {
        contractSuperseded(m, t, e.id);
        for (const a of m.agents.values()) if (isActive(a) && refKey(a.assignment.contract) === refKey(t)) cancelAgent(m, a.id, out);
      }
      break;
    }
    case "proposePlan": {
      const dag = p.dag;
      const prevV = dag.v - 1;
      appendArtifact(m, dag, "orchestrator", e.kind);
      for (const s of p.results) { m.art.set(s.id, [...(m.art.get(s.id) ?? []), s]); addStanding(m, { kind: "artifact", ref: { id: s.id, v: s.v } }, tierFor(m, "orchestrator", e.kind)); }
      if (p.workspace !== undefined) { m.art.set(p.workspace.id, [p.workspace]); addStanding(m, { kind: "artifact", ref: { id: p.workspace.id, v: 1 } }, tierFor(m, "orchestrator", e.kind)); }
      if (prevV >= 1) supersede(m, keyOf({ kind: "artifact", ref: { id: dag.id, v: prevV } }), e.id);
      afterDagRevision(m, dag, e, out);
      break;
    }
    case "requestSpawn": {
      const sender = m.agents.get(e.actor.agent)!;
      const parentRes = m.res.get(sender.reservation)!;
      let source: "parent" | "reserve" = "parent";
      if (p.purpose === "review" && m.budget.reserve >= p.envelope) source = "reserve";
      if (source === "reserve") m.budget.reserve -= p.envelope;
      else m.res.set(parentRes.id, { ...parentRes, held: parentRes.held - p.envelope });
      m.res.set(p.reservation, { id: p.reservation, actor: p.child, ...(source === "parent" ? { parent: parentRes.id } : {}), purpose: p.purpose, source, envelope: p.envelope, held: p.envelope, charged: 0, deadline: p.deadline, inputRefs: p.inputRefs, baseSnapshot: p.baseSnapshot, contract: p.assignment.contract, epoch: 0, state: "open" } as A);
      m.agents.set(p.child, { id: p.child, role: p.role, parent: sender.id, children: [], assignment: p.assignment, ...(p.reviews !== undefined ? { reviews: p.reviews } : {}), reservation: p.reservation, epoch: 0, status: "queued", cancelRequested: false } as A);
      m.agents.set(sender.id, { ...sender, children: [...sender.children, p.child] });
      m.usedIds.add(p.child); m.usedIds.add(p.reservation);
      break;
    }
    case "dispatch": {
      const a = m.agents.get(p.agent)!;
      m.agents.set(a.id, { ...a, status: "running" });
      m.slots.holders = [...m.slots.holders, a.id];
      m.mail.set(a.id, (m.mail.get(a.id) ?? []).map((x) => (x.kind === "steer" ? x : { ...x, delivered: true })));
      drain(m, (x) => x.kind === "wake" && x.agent === a.id);
      out.push({ kind: "dispatchTurn", agent: a.id });
      break;
    }
    case "yield": {
      const a = m.agents.get(e.actor.agent)!;
      m.agents.set(a.id, { ...a, status: "waiting" });
      releaseSlot(m, a.id);
      drain(m, (x) => x.kind === "dispatchTurn" && x.agent === a.id);
      break;
    }
    case "checkpoint": {
      const a = m.agents.get(e.actor.agent)!;
      if (p.snapshot !== undefined) { m.snapshots.set(p.snapshot.id, p.snapshot); m.usedIds.add(p.snapshot.id); }
      for (const art of p.artifacts) appendArtifact(m, art, undefined, e.kind, "proposed");
      const dag = dagAt(m, p.dag)!;
      const id = reviewKey(dag, p.checkpoint);
      const it = m.items.get(id);
      m.items.set(id, { ...(it ?? { id, dag: p.dag, checkpoint: p.checkpoint, createdBy: e.id, questions: [], due: 0 }), status: "collecting", evidence: p.evidence } as A);
      if (a.parent !== undefined) { pushMsg(m, a.parent, e, 0, "checkpoint", a.id); out.push({ kind: "wake", agent: a.parent, reason: "checkpoint" }); }
      out.push({ kind: "requestReview", review: id });
      break;
    }
    case "reportDivergence": {
      const a = m.agents.get(e.actor.agent)!;
      pushMsg(m, a.parent!, e, 0, "divergence", a.id);
      out.push({ kind: "wake", agent: a.parent!, reason: "divergence" });
      break;
    }
    case "proposeSteering": {
      const t = m.agents.get(p.target)!;
      const l = m.mail.get(t.id) ?? [];
      l.push({ id: p.message, to: t.id, from: e.actor.agent, kind: "steer", refs: p.evidence, event: e.id, delivered: false } as A);
      m.mail.set(t.id, l);
      m.usedIds.add(p.message);
      if (p.changes !== undefined) m.agents.set(t.id, { ...t, epoch: t.epoch + 1 });
      out.push({ kind: "deliver", agent: t.id, message: p.message });
      break;
    }
    case "ackSteering": {
      const a = m.agents.get(e.actor.agent)!;
      m.mail.set(a.id, (m.mail.get(a.id) ?? []).map((x) => (x.id === p.message ? { ...x, delivered: true } : x)));
      drain(m, (x) => x.kind === "deliver" && x.message === p.message);
      break;
    }
    case "submitReturn": {
      const a = m.agents.get(e.actor.agent)!;
      const res = m.res.get(p.reservation)!;
      const disposition = e.actor.epoch < a.epoch ? "observation" : "work";
      if (p.candidateSnapshot !== undefined) { m.snapshots.set(p.candidateSnapshot.id, p.candidateSnapshot); m.usedIds.add(p.candidateSnapshot.id); }
      for (const art of p.artifacts) appendArtifact(m, art, a.role, e.kind);
      for (const j of p.judgments) { m.judgments.set(j.id, j); m.usedIds.add(j.id); }
      m.attempts.set(p.attempt, { id: p.attempt, reservation: p.reservation, agent: a.id, node: { dag: a.assignment.dag, node: a.assignment.node }, contract: res.contract, epoch: e.actor.epoch, outcome: p.outcome, outputRefs: p.outputRefs, ...(p.candidateSnapshot !== undefined ? { candidateSnapshot: p.candidateSnapshot.id } : {}), observations: p.observations, actual: p.actual, disposition } as A);
      m.usedIds.add(p.attempt);
      m.agents.set(a.id, { ...a, status: a.cancelRequested && p.outcome === "cancelled" ? "cancelled" : "returned" });
      releaseSlot(m, a.id);
      if (a.parent !== undefined) { pushMsg(m, a.parent, e, 0, "return", a.id); out.push({ kind: "wake", agent: a.parent, reason: "return" }); }
      drain(m, (x) => (x.kind === "dispatchTurn" || x.kind === "cancelActor") && x.agent === a.id);
      if (disposition === "work" && p.outcome === "completed" && res.purpose === "work") runVerifiers(m, a, res, out);
      break;
    }
    case "recordJudgment": {
      const j = p.judgment;
      m.judgments.set(j.id, j);
      m.usedIds.add(j.id);
      // §10: by (subject, contract, slot) only. The effect names no attempt, so the judgment's `attempt` is not read (v3.4, D094).
      drain(m, (x) => x.kind === "runVerifier" && x.subject === keyOf(j.subject) && x.contract === refKey(j.contract) && x.slot === j.slot);
      break;
    }
    case "commit": {
      const s = p.subject;
      const agg = aggregate(m, s, p.sheet);
      if (agg.kind === "accept") acceptWith(m, s, p.sheet, e);
      else rejectNode(m, s, p.sheet, e);
      break;
    }
    case "integrate": {
      const att = m.attempts.get(p.attempt)!;
      const node = { kind: "node", ...p.node } as const;
      const base = headOf(m, p.workspace)!;
      if (aggregate(m, node, p.sheet).kind === "reject") { rejectNode(m, node, p.sheet, e); break; }
      acceptWith(m, node, p.sheet, e, { integration: p.integration, epoch: att.epoch, base }, p.attempt);
      const wl = m.art.get(p.workspace)!;
      const prev = wl[wl.length - 1]!;
      m.art.set(p.workspace, [...wl, { ...prev, v: prev.v + 1, previous: { id: prev.id, v: prev.v }, authoredBy: { kind: "controller" }, content: { ...(prev as A).content, head: att.candidateSnapshot } } as A]);
      addStanding(m, { kind: "artifact", ref: { id: p.workspace, v: prev.v + 1 } }, "proposed");
      m.integrations.set(p.integration, { id: p.integration, workspace: p.workspace, node: p.node, attempt: p.attempt, base, candidate: att.candidateSnapshot, resultVersion: prev.v + 1 } as A);
      m.usedIds.add(p.integration);
      break;
    }
    case "falsify": {
      const s = p.subject;
      if (standingOf(m, s) === undefined) addStanding(m, s, "proposed");
      invalidate(m, keyOf(s), { kind: "falsified", cause: { kind: "falsification", experiment: keyOf(p.experiment), authority: p.authority, finding: p.finding }, event: e.id }, e.id);
      // D103: an actor reads the subject when it is in its reservation's inputs or is what its assignment names (contract v3.5, §8.2 `falsify`)
      for (const a of m.agents.values()) {
        if (!isActive(a)) continue;
        const inputs = (m.res.get(a.reservation)?.inputRefs ?? []).some((r) => s.kind !== "node" && s.kind !== "judgment" && refKey(r) === refKey(s.ref));
        const named = s.kind === "problem" ? refKey(a.assignment.problem) === refKey(s.ref)
          : s.kind === "idea" ? refKey(a.assignment.idea) === refKey(s.ref)
          : s.kind === "artifact" ? refKey(a.assignment.dag) === refKey(s.ref)
          : s.kind === "node" ? refKey(a.assignment.dag) === refKey(s.dag) && a.assignment.node === s.node : false;
        if (inputs || named) cancelAgent(m, a.id, out);
      }
      break;
    }
    case "qualify": {
      m.quals.set(p.qualification.id, p.qualification);
      m.usedIds.add(p.qualification.id);
      appendTrustVersion(m, e);
      break;
    }
    case "revoke": {
      const q = p.revocation.qualification;
      m.revoked.add(q);
      m.usedIds.add(p.revocation.id);
      m.revocations.set(p.revocation.id, p.revocation);
      appendTrustVersion(m, e);
      for (const [k, st] of [...m.standing]) {
        if (st.tier === "accepted" && st.invalid === undefined && st.basis?.qualifications.includes(q)) invalidate(m, k, { kind: "stale", cause: { kind: "revocation", revocation: p.revocation.id }, event: e.id }, e.id);
      }
      break;
    }
    case "settle": {
      const r = m.res.get(p.reservation)!;
      const att = [...m.attempts.values()].find((t) => t.reservation === r.id);
      const actual = att?.actual ?? 0;
      const refund = r.held - actual;
      if (r.source === "parent" && r.parent !== undefined) { const pr = m.res.get(r.parent)!; m.res.set(pr.id, { ...pr, held: pr.held + refund }); }
      else if (r.source === "reserve") m.budget.reserve += refund;
      else m.budget.free += refund;
      m.budget.spent += actual;
      m.res.set(r.id, { ...r, held: 0, charged: actual, state: "settled" });
      const a = m.agents.get(r.actor);
      if (a !== undefined && a.status === "returned") m.agents.set(a.id, { ...a, status: "closed" });
      break;
    }
    case "cancel": {
      const t = m.agents.get(p.agent)!;
      if (t.status === "queued") {
        m.agents.set(t.id, { ...t, status: "cancelled" });
        // D063: a queued actor ends here, so its parent is told now
        if (t.parent !== undefined) { pushMsg(m, t.parent, e, 0, "cancel", t.id); out.push({ kind: "wake", agent: t.parent, reason: "return" }); }
      } else for (const d of [t, ...descendants(m, t.id)]) cancelAgent(m, d.id, out);
      break;
    }
    case "fail": {
      const r = m.res.get(p.reservation)!;
      const a = m.agents.get(r.actor)!;
      const id = `at:${e.id}`; // D047: the attempt a fail records
      m.attempts.set(id, { id, reservation: r.id, agent: a.id, node: { dag: a.assignment.dag, node: a.assignment.node }, contract: r.contract, epoch: a.epoch, outcome: "failed", outputRefs: [], observations: [], actual: r.held, disposition: "work" } as A);
      m.usedIds.add(id);
      m.agents.set(a.id, { ...a, status: a.cancelRequested || a.status === "cancelled" ? "cancelled" : "returned" });
      releaseSlot(m, a.id);
      drain(m, (x) => (x.kind === "dispatchTurn" || x.kind === "cancelActor") && x.agent === a.id);
      // D062: the parent learns of the failed return as it would of a submitReturn
      if (a.parent !== undefined) { pushMsg(m, a.parent, e, 0, "return", a.id); out.push({ kind: "wake", agent: a.parent, reason: "return" }); }
      break;
    }
    case "tick": {
      m.clock = p.to;
      for (const a of m.agents.values()) {
        const r = m.res.get(a.reservation);
        if (isActive(a) && r !== undefined && r.deadline < p.to) cancelAgent(m, a.id, out);
      }
      // §8.6: a planned or collecting item whose `due` has come is `ready`, and the shell is asked to review it
      for (const [id, it] of m.items) {
        if ((it.status === "planned" || it.status === "collecting") && it.due <= p.to) {
          m.items.set(id, { ...it, status: "ready" });
          out.push({ kind: "requestReview", review: id });
        }
      }
      break;
    }
    case "raiseQuestion": {
      const it = m.items.get(p.review)!;
      m.items.set(it.id, { ...it, status: "blocked", questions: [...it.questions, { ...p.question, status: "open" }] });
      m.usedIds.add(p.question.id);
      drain(m, (x) => x.kind === "requestReview" && x.review === it.id);
      break;
    }
    case "submitFeedback": {
      const it = m.items.get(p.review)!;
      const answered = new Set<string>(p.answers.map((a: A) => a.question));
      for (const a of p.answers) { m.judgments.set(a.judgment.id, a.judgment); m.usedIds.add(a.judgment.id); }
      const qs = it.questions.map((q) => (answered.has(q.id) ? { ...q, status: "answered" as const } : q));
      const decided = qs.every((q) => q.status === "answered");
      m.items.set(it.id, { ...it, questions: qs, status: decided ? "decided" : it.status });
      if (decided) drain(m, (x) => x.kind === "requestReview" && x.review === it.id);
      break;
    }
    case "halt": {
      m.halt = p.reason;
      out.push({ kind: "halted", reason: p.reason });
      break;
    }
  }
  const stamped = out.map((x, i) => ({ ...x, id: `fx:${e.id}/${m.emitted.length + i}`, cause: e.id }));
  m.emitted.push(...stamped);
  m.pending.push(...stamped);
  if (e.kind !== "tick") m.clock = Math.max(pre, e.at);
}

export { subjectExists, sheetOf, contractPin, latestV };

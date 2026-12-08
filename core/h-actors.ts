// Handlers for the actor lifecycle: requestSpawn, dispatch, yield, checkpoint, reportDivergence,
// proposeSteering, ackSteering, submitReturn, settle, cancel, fail, tick, raiseQuestion, submitFeedback.

import type { AgentId, AnyArtifact, Attempt, EventOf, Ref, RejectionReason, Reservation, ReservationId, Subject } from "../contract/index.js";
import {
  addMessage, appendArtifact, emit, patchAgent, put, releaseSlot, requestCancel, setAgent, supersede, accept, type Ctx,
} from "./draft.js";
import {
  depthOf, isActive, isValidAccepted, keyIsCurrent, latestV, listed, nodeSubject, nodeOf, dagAt, sameRef,
  scopeDags, sheetAt, subjectKey, 
} from "./model.js";
import { previousOk } from "./plan.js";
import { outOfScope, vetoesAccepted } from "./h-verify.js";

type R = RejectionReason | undefined;

const attemptOf = (c: Ctx, res: ReservationId): Attempt | undefined => Object.values(c.s.attempts).find((t) => t.reservation === res);
const ancestors = (c: Ctx, id: AgentId): Set<AgentId> => {
  const out = new Set<AgentId>();
  for (let p = c.s.agents[id]?.parent; p !== undefined && !out.has(p); p = c.s.agents[p]?.parent) out.add(p);
  return out;
};

// ---------------------------------------------------------------- requestSpawn

/** Work attempts plus open work reservations without an attempt, for (node, contract version): the retry count (I11.2). */
export function retryCount(c: Ctx, dagId: string, node: string, contract: Ref): number {
  let n = 0;
  const attempted = new Set<string>();
  for (const t of Object.values(c.s.attempts)) {
    attempted.add(t.reservation);
    if (c.s.reservations[t.reservation]?.purpose === "work" && t.node.dag.id === dagId && t.node.node === node && sameRef(t.contract, contract)) n++;
  }
  for (const r of Object.values(c.s.reservations)) {
    const a = c.s.agents[r.actor];
    if (r.purpose === "work" && r.state === "open" && !attempted.has(r.id) && a && a.assignment.dag.id === dagId && a.assignment.node === node && sameRef(r.contract, contract)) n++;
  }
  return n;
}

export function requestSpawn(c: Ctx<EventOf<"requestSpawn">>): R {
  const p = c.e.payload, s = c.s, sender = c.sender!;
  if (p.reviews !== undefined && p.role !== "reviewer") return "malformed_payload";
  const dag = dagAt(s, p.assignment.dag);
  const node = nodeOf(dag, p.assignment.node);
  if (c.on("role-authority") && !(scopeDags(s, sender).has(p.assignment.dag.id) && p.assignment.dag.v === latestV(s, p.assignment.dag.id) && node !== undefined)) return "role_not_permitted";
  if (!node) return "role_not_permitted";
  if (c.on("spawn-contract-pin") && !sameRef(p.assignment.contract, node.contract)) return "stale_contract";
  if (p.role === "reviewer" && c.on("reviewer-read-only")) {
    if (!p.reviews) return "reviewer_write";
    const target = p.reviews.agent;
    if (target !== undefined && (target === sender.id || ancestors(c, sender.id).has(target))) return "reviewer_write";
  }
  if (p.role === "reviewer" && p.reviews && c.on("assessor-stamp") && !listed(s.policy.assessorKeys.reviewer, p.reviews.key)) return "unqualified_authority";
  const senderRes = s.reservations[sender.reservation];
  const held = senderRes?.held ?? 0;
  let source: Reservation["source"] = "parent";
  if (p.purpose === "review" && s.budget.reserve >= p.envelope) source = "reserve";
  else if (p.envelope > held) {
    if (!c.on("review-reserve") && p.purpose === "work" && s.budget.reserve >= p.envelope) source = "reserve";
    else if (c.on("budget-escrow")) return "budget_exceeded";
  }
  if (c.on("deadline-inherit") && senderRes && p.deadline > senderRes.deadline) return "deadline_exceeds_parent";
  if (c.on("retry-bound") && depthOf(s, sender.id) + 1 > s.policy.maxDepth) return "depth_limit";
  if (c.on("retry-bound") && p.purpose === "work" && retryCount(c, p.assignment.dag.id, p.assignment.node, p.assignment.contract) >= s.policy.maxRetries) return "retry_limit";
  const draftOk = (() => {
    const st = s.standing[`artifact:${p.assignment.dag.id}@${p.assignment.dag.v}`];
    return st !== undefined && (st.tier === "authorized" || st.tier === "accepted") && st.invalid === undefined;
  })();
  const ready = node.prerequisites.every((q) => {
    const k = `node:${p.assignment.dag.id}@${p.assignment.dag.v}/${q}`;
    return isValidAccepted(s.standing[k]) && keyIsCurrent(s, k);
  });
  if (!ready && !draftOk) return "stale_dependency";
  if (c.on("required-verifier") && !(sheetAt(s, p.assignment.contract)?.content.slots.some((x) => x.required) ?? false)) return "empty_contract";

  const res: Reservation = {
    id: p.reservation, actor: p.child, ...(source === "parent" && senderRes ? { parent: senderRes.id } : {}), purpose: p.purpose, source,
    envelope: p.envelope, held: p.envelope, charged: 0, deadline: p.deadline, inputRefs: p.inputRefs, baseSnapshot: p.baseSnapshot,
    contract: p.assignment.contract, epoch: 0, state: "open",
  };
  c.d.reservations = put(c.d.reservations, res.id, res);
  if (source === "reserve") c.d.budget = { ...c.d.budget, reserve: c.d.budget.reserve - p.envelope };
  else if (senderRes) c.d.reservations = put(c.d.reservations, senderRes.id, { ...c.d.reservations[senderRes.id]!, held: c.d.reservations[senderRes.id]!.held - p.envelope });
  setAgent(c, {
    id: p.child, role: p.role, parent: sender.id, children: [], assignment: p.assignment,
    ...(p.role === "reviewer" && p.reviews ? { reviews: p.reviews } : {}),
    reservation: p.reservation, epoch: 0, status: "queued", cancelRequested: false,
  });
  patchAgent(c, sender.id, { children: [...sender.children, p.child] });
  return undefined;
}

// ---------------------------------------------------------------- dispatch, yield

export function dispatch(c: Ctx<EventOf<"dispatch">>): R {
  const a = c.s.agents[c.e.payload.agent]!;
  if (a.status !== "queued" && a.status !== "waiting") return "invalid_lifecycle";
  if (c.s.slots.holders.length >= c.s.slots.capacity) return "no_worker_slot";
  const res = c.s.reservations[a.reservation];
  if (!res || res.state !== "open" || (c.on("deadline-inherit") && res.deadline < c.e.at)) return "deadline_passed";
  patchAgent(c, a.id, { status: "running" });
  c.d.slots = { ...c.d.slots, holders: [...c.d.slots.holders, a.id] };
  c.d.mailboxes = put(c.d.mailboxes, a.id, (c.d.mailboxes[a.id] ?? []).map((m) => (m.kind === "steer" ? m : { ...m, delivered: true })));
  emit(c, (id, cause) => ({ id, cause, kind: "dispatchTurn", agent: a.id, reservation: a.reservation, epoch: a.epoch }));
  return undefined;
}

export function yieldTurn(c: Ctx<EventOf<"yield">>): R {
  const a = c.sender!;
  const activeChild = a.children.some((k) => isActive(c.s.agents[k]));
  const pending = (c.s.mailboxes[a.id] ?? []).some((m) => !m.delivered);
  if (!(activeChild || pending)) return "invalid_lifecycle"; // the sender is running by rule 7 (D095)
  patchAgent(c, a.id, { status: "waiting" });
  if (c.on("slot-release")) releaseSlot(c, a.id);
  return undefined;
}

// ---------------------------------------------------------------- checkpoint

/** Artifact versions an executor or orchestrator submits: kind `other` (D052), the version rule, `previous`. */
function newArtifacts(c: Ctx, arts: readonly AnyArtifact[]): R {
  for (const a of arts) {
    if (a.kind !== "other") return "malformed_payload";
    const n = c.s.artifacts.other[a.id]?.length ?? 0;
    if (c.on("append-only") && (a.v !== n + 1 || !previousOk(a))) return "stale_version";
  }
  return undefined;
}

function recordArtifacts(c: Ctx, arts: readonly AnyArtifact[]): void {
  for (const a of arts) {
    appendArtifact(c.d, a, "proposed");
    if (a.v > 1) supersede(c, `artifact:${a.id}@${a.v - 1}`);
  }
}

export function checkpoint(c: Ctx<EventOf<"checkpoint">>): R {
  const p = c.e.payload, s = c.s, sender = c.sender!;
  if (!sameRef(p.dag, sender.assignment.dag) || p.dag.v !== latestV(s, p.dag.id)) return "stale_version";
  const dag = dagAt(s, p.dag)!;
  const cp = dag.content.checkpoints.find((x) => x.id === p.checkpoint)!;
  if (!cp.nodes.includes(sender.assignment.node)) return "malformed_payload";
  const res = s.reservations[sender.reservation];
  if (p.snapshot && c.on("evidence-link") && (p.snapshot.workspace !== dag.content.workspace || p.snapshot.parent !== res?.baseSnapshot)) return "snapshot_lineage";
  const bad = newArtifacts(c, p.artifacts);
  if (bad) return bad;
  if (p.snapshot) c.d.snapshots = put(c.d.snapshots, p.snapshot.id, p.snapshot);
  recordArtifacts(c, p.artifacts);
  const itemId = `rq:${p.dag.id}@${p.dag.v}/${p.checkpoint}` as const;
  const item = c.d.reviewQueue[itemId];
  if (item) {
    c.d.reviewQueue = put(c.d.reviewQueue, itemId, { ...item, status: "collecting", evidence: p.evidence });
  }
  if (sender.parent) {
    const parent = sender.parent;
    addMessage(c, parent, sender.id, "checkpoint", p.evidence);
    emit(c, (id, cause) => ({ id, cause, kind: "wake", agent: parent, reason: "checkpoint" }));
  }
  emit(c, (id, cause) => ({ id, cause, kind: "requestReview", review: itemId, dag: p.dag, checkpoint: p.checkpoint }));
  return undefined;
}

// ---------------------------------------------------------------- reportDivergence, steering

export function reportDivergence(c: Ctx<EventOf<"reportDivergence">>): R {
  const sender = c.sender!;
  if (sender.parent === undefined) return "invalid_lifecycle";
  const parent = sender.parent;
  addMessage(c, parent, sender.id, "divergence", c.e.payload.finding.evidence);
  emit(c, (id, cause) => ({ id, cause, kind: "wake", agent: parent, reason: "divergence" }));
  return undefined;
}

export function proposeSteering(c: Ctx<EventOf<"proposeSteering">>): R {
  const p = c.e.payload, sender = c.sender!;
  const target = c.s.agents[p.target]!;
  if (c.on("role-authority") && target.parent !== sender.id) return "not_parent";
  if (!isActive(target)) return "agent_not_active";
  const ch = p.changes?.contract;
  if (ch && !(ch.id === target.assignment.contract.id && ch.v > target.assignment.contract.v)) return "stale_contract";
  addMessage(c, p.target, sender.id, "steer", p.evidence, p.message);
  if (p.changes && (p.changes.contract || p.changes.inputs)) patchAgent(c, p.target, { epoch: target.epoch + 1 });
  emit(c, (id, cause) => ({ id, cause, kind: "deliver", agent: p.target, message: p.message }));
  return undefined;
}

export function ackSteering(c: Ctx<EventOf<"ackSteering">>): R {
  const sender = c.sender!;
  const box = c.s.mailboxes[sender.id] ?? [];
  const m = box.find((x) => x.id === c.e.payload.message);
  if (!m || m.kind !== "steer" || m.delivered) return "invalid_lifecycle";
  c.d.mailboxes = put(c.d.mailboxes, sender.id, box.map((x) => (x.id === m.id ? { ...x, delivered: true } : x)));
  return undefined;
}

// ---------------------------------------------------------------- submitReturn

const ownWork = (c: Ctx, subj: Subject, me: AgentId): boolean => {
  if (subj.kind === "artifact") {
    const a = (c.s.artifacts.other as Record<string, readonly AnyArtifact[] | undefined>)[subj.ref.id]?.[subj.ref.v - 1];
    return a?.authoredBy.kind === "agent" && a.authoredBy.agent === me;
  }
  if (subj.kind === "node") return Object.values(c.s.attempts).some((t) => t.agent === me && t.node.node === subj.node && t.node.dag.id === subj.dag.id && t.node.dag.v === subj.dag.v && c.s.reservations[t.reservation]?.purpose === "work");
  return false;
};

export function submitReturn(c: Ctx<EventOf<"submitReturn">>): R {
  const p = c.e.payload, s = c.s, sender = c.sender!, actor = c.e.actor as Extract<typeof c.e.actor, { kind: "agent" }>;
  const res = s.reservations[p.reservation]!;
  if (res.actor !== sender.id || res.state !== "open") return "reservation_settled";
  if (c.on("single-return") && attemptOf(c, res.id) !== undefined) return "duplicate_return";
  if (c.on("budget-escrow") && p.actual > res.held) return "overrun";
  if (sender.role === "reviewer" && c.on("reviewer-read-only") && (p.candidateSnapshot !== undefined || p.artifacts.length > 0)) return "reviewer_write";
  if (p.judgments.length > 0 && c.on("role-authority")) {
    if (sender.role !== "reviewer" || !sender.reviews) return "role_not_permitted";
    const tk = subjectKey(sender.reviews.target);
    if (p.judgments.some((j) => subjectKey(j.subject) !== tk || !sameRef(j.contract, sender.assignment.contract) || ownWork(c, j.subject, sender.id))) return "role_not_permitted";
  }
  if (p.judgments.some((j) => outOfScope(c, j))) return "malformed_payload"; // D106: the sheet rule of `recordJudgment` binds a reviewer's judgments too
  if (p.judgments.some((j) => vetoesAccepted(c, j))) return "invalid_lifecycle"; // D080: a late veto by a reviewer
  const dag = dagAt(s, sender.assignment.dag);
  if (p.candidateSnapshot) {
    const sn = p.candidateSnapshot;
    if (sn.attempt !== p.attempt) return "malformed_payload";
    if (c.on("evidence-link") && (sn.parent !== res.baseSnapshot || sn.workspace !== dag?.content.workspace)) return "snapshot_lineage";
  }
  const bad = newArtifacts(c, p.artifacts);
  if (bad) return bad;

  const stale = c.on("epoch-check") && actor.epoch < sender.epoch;
  const attempt: Attempt = {
    id: p.attempt, reservation: res.id, agent: sender.id, node: { dag: sender.assignment.dag, node: sender.assignment.node }, contract: res.contract,
    epoch: actor.epoch, outcome: p.outcome, outputRefs: p.outputRefs, observations: p.observations,
    ...(p.candidateSnapshot ? { candidateSnapshot: p.candidateSnapshot.id } : {}), actual: p.actual, disposition: stale ? "observation" : "work",
  };
  c.d.attempts = put(c.d.attempts, attempt.id, attempt);
  const led = (id: Ref["id"]) => c.d.sheets[id as `sheet:${string}`] ?? { attempts: [], judgments: [] };
  c.d.sheets = put(c.d.sheets, res.contract.id, { ...led(res.contract.id), attempts: [...led(res.contract.id).attempts, attempt.id] });
  if (p.candidateSnapshot) c.d.snapshots = put(c.d.snapshots, p.candidateSnapshot.id, p.candidateSnapshot);
  recordArtifacts(c, p.artifacts);
  for (const j of p.judgments) {
    c.d.judgments = put(c.d.judgments, j.id, j);
    c.d.sheets = put(c.d.sheets, j.contract.id, { ...led(j.contract.id), judgments: [...led(j.contract.id).judgments, j.id] });
  }
  patchAgent(c, sender.id, { status: sender.cancelRequested && p.outcome === "cancelled" ? "cancelled" : "returned" });
  releaseSlot(c, sender.id);
  if (sender.parent) {
    const parent = sender.parent;
    addMessage(c, parent, sender.id, "return", p.outputRefs);
    emit(c, (id, cause) => ({ id, cause, kind: "wake", agent: parent, reason: "return" }));
  }
  if (attempt.disposition === "work" && p.outcome === "completed" && res.purpose === "work") {
    const subject = nodeSubject(sender.assignment.dag, sender.assignment.node);
    for (const slot of sheetAt(s, res.contract)?.content.slots ?? []) {
      if (slot.required && slot.kind === "deterministic") {
        emit(c, (id, cause) => ({ id, cause, kind: "runVerifier", subject, contract: res.contract, slot: slot.id }));
      }
    }
    // SUBSTITUTIONS child-integration: a child's return auto-accepts the delegating node.
    if (!c.on("child-integration") && sender.role === "orchestrator" && nodeOf(dag, sender.assignment.node)?.childDag !== undefined) {
      accept(c.d, subject, { contract: res.contract, judgments: {}, deps: [], qualifications: [], event: c.e.id });
    }
  }
  return undefined;
}

// ---------------------------------------------------------------- settle, cancel, fail, tick

export function settle(c: Ctx<EventOf<"settle">>): R {
  const res = c.s.reservations[c.e.payload.reservation]!;
  const again = res.state !== "open";
  if (again && c.on("settle-once")) return "reservation_settled";
  const agent = c.s.agents[res.actor];
  if (!again && (agent === undefined || (agent.status !== "returned" && agent.status !== "cancelled"))) return "invalid_lifecycle";
  if (!again && Object.values(c.s.reservations).some((r) => r.parent === res.id && r.state !== "settled")) return "invalid_lifecycle";
  const actual = attemptOf(c, res.id)?.actual ?? 0;
  const refund = (again ? res.envelope : res.held) - actual; // SUBSTITUTIONS settle-once: a second settle refunds again
  c.d.reservations = put(c.d.reservations, res.id, { ...res, held: 0, charged: res.charged + actual, state: "settled" });
  if (res.source === "free") c.d.budget = { ...c.d.budget, free: c.d.budget.free + refund };
  else if (res.source === "reserve") c.d.budget = { ...c.d.budget, reserve: c.d.budget.reserve + refund };
  else if (res.parent !== undefined) {
    const parent = c.d.reservations[res.parent];
    if (parent) c.d.reservations = put(c.d.reservations, parent.id, { ...parent, held: parent.held + refund });
  }
  c.d.budget = { ...c.d.budget, spent: c.d.budget.spent + actual };
  if (agent?.status === "returned") patchAgent(c, agent.id, { status: "closed" });
  return undefined;
}

export function cancel(c: Ctx<EventOf<"cancel">>): R {
  const target = c.s.agents[c.e.payload.agent]!;
  if (!isActive(target)) return "agent_not_active";
  if (c.e.actor.kind === "agent" && c.on("role-authority") && target.parent !== c.e.actor.agent) return "not_parent";
  if (target.status === "queued") {
    patchAgent(c, target.id, { status: "cancelled" });
    if (target.parent) { // D063: a queued actor ends here, so its parent is told now
      const parent = target.parent;
      addMessage(c, parent, target.id, "cancel", []);
      emit(c, (id, cause) => ({ id, cause, kind: "wake", agent: parent, reason: "return" }));
    }
    return undefined;
  }
  const queue: AgentId[] = [target.id];
  for (let i = 0; i < queue.length; i++) {
    const a = c.s.agents[queue[i]!];
    if (!isActive(a)) continue;
    requestCancel(c, a.id);
    queue.push(...a.children);
  }
  return undefined;
}

export function fail(c: Ctx<EventOf<"fail">>): R {
  const res = c.s.reservations[c.e.payload.reservation]!;
  if (c.on("single-return") && (res.state !== "open" || attemptOf(c, res.id) !== undefined)) return "duplicate_return";
  const agent = c.s.agents[res.actor];
  if (!agent) return "duplicate_return";
  const attempt: Attempt = {
    id: `at:${c.e.id}`, reservation: res.id, agent: agent.id, node: { dag: agent.assignment.dag, node: agent.assignment.node }, contract: res.contract,
    epoch: agent.epoch, outcome: "failed", outputRefs: [], observations: [], actual: res.held, disposition: "work",
  };
  c.d.attempts = put(c.d.attempts, attempt.id, attempt);
  const led = c.d.sheets[res.contract.id] ?? { attempts: [], judgments: [] };
  c.d.sheets = put(c.d.sheets, res.contract.id, { ...led, attempts: [...led.attempts, attempt.id] });
  patchAgent(c, agent.id, { status: agent.cancelRequested || agent.status === "cancelled" ? "cancelled" : "returned" });
  releaseSlot(c, agent.id);
  if (agent.parent) { // D062: the parent learns of the failed return, as it would of a submitReturn
    const parent = agent.parent;
    addMessage(c, parent, agent.id, "return", []);
    emit(c, (id, cause) => ({ id, cause, kind: "wake", agent: parent, reason: "return" }));
  }
  return undefined;
}

export function tick(c: Ctx<EventOf<"tick">>): R {
  const to = c.e.payload.to;
  if (to <= c.s.clock) return "malformed_payload";
  c.d.clock = to; // D054
  if (c.on("deadline-inherit")) {
    for (const a of Object.values(c.s.agents)) {
      if (!isActive(a)) continue;
      const res = c.s.reservations[a.reservation];
      if (res && res.deadline < to) requestCancel(c, a.id);
    }
  }
  for (const item of Object.values(c.s.reviewQueue)) {
    if ((item.status === "planned" || item.status === "collecting") && item.due <= to) {
      c.d.reviewQueue = put(c.d.reviewQueue, item.id, { ...item, status: "ready" });
      emit(c, (id, cause) => ({ id, cause, kind: "requestReview", review: item.id, dag: item.dag, checkpoint: item.checkpoint }));
    }
  }
  return undefined;
}

// ---------------------------------------------------------------- review and feedback

export function raiseQuestion(c: Ctx<EventOf<"raiseQuestion">>): R {
  const p = c.e.payload;
  const item = c.s.reviewQueue[p.review]!;
  if (p.question.status !== "open") return "malformed_payload";
  if (item.status === "decided") return "invalid_lifecycle";
  c.d.reviewQueue = put(c.d.reviewQueue, item.id, { ...item, status: "blocked", questions: [...item.questions, p.question] });
  return undefined;
}

export function submitFeedback(c: Ctx<EventOf<"submitFeedback">>): R {
  const p = c.e.payload;
  const item = c.s.reviewQueue[p.review]!;
  const qs = p.answers.map((a) => a.question);
  if (new Set(qs).size !== qs.length) return "malformed_payload";
  if (qs.some((q) => !item.questions.some((x) => x.id === q && x.status === "open"))) return "invalid_lifecycle";
  if (p.answers.some((a) => outOfScope(c, a.judgment))) return "malformed_payload"; // D105: the sheet rule of `recordJudgment` binds an answer's judgment too
  if (p.answers.some((a) => vetoesAccepted(c, a.judgment))) return "invalid_lifecycle"; // D080: a late veto in the human's answer
  for (const { judgment: j } of p.answers) {
    c.d.judgments = put(c.d.judgments, j.id, j);
    const led = c.d.sheets[j.contract.id] ?? { attempts: [], judgments: [] };
    c.d.sheets = put(c.d.sheets, j.contract.id, { ...led, judgments: [...led.judgments, j.id] });
  }
  const questions = item.questions.map((x) => (qs.includes(x.id) ? { ...x, status: "answered" as const } : x));
  c.d.reviewQueue = put(c.d.reviewQueue, item.id, { ...item, questions, status: questions.some((x) => x.status === "open") ? item.status : "decided" });
  return undefined;
}


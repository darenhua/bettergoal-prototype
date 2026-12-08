// The functional core interface (spec section 8): allowed, expose, reduce, project. Pure: no clock, no I/O, no model calls.
// L5: makeKernel({disabled}) builds in-process mutants. L9: a rejected event leaves protected state byte-equal,
// except evidence recording, fuel charge and settlement (the named exceptions, see protectedView in invariants.ts).
import { applyOps, isAcceptedLevel } from "./apply.js";
import { Derived, anchorsOf, artifactDigest, contractDigest, derive, nodeDigest } from "./derive.js";
import {
  FULL_REGISTRY, REQ_ACTIONABLE, checkRequest, checkRuntime, contractPin, decomposeIds, realizeIds, type Registry,
} from "./guards.js";
import { REVIEW_RESERVE, balance, canTransfer, freeAcct, newLedger, planFunding, resAcct, transfer } from "./ledger.js";
import { publishFacts, route, type Fact } from "./routing.js";
import type {
  ActionTemplate, Actor, ActorId, Amount, Artifact, Attempt, Batch, Decision, Effect, Event, GuardId, HaltReason, ID, Idea, Judgment, LogEntry,
  Message, Op, Pin, Problem, Request, Runtime, State, Verdict,
} from "./types.js";
import { cloneState } from "./state.js";
import { canon, hash, keys, last, normPath, values } from "./util.js";

export type ReduceResult = { state: State; effects: Effect[]; verdict: Verdict; delivered: Message[]; applied: GuardId[] };

export function emptyState(): State {
  return {
    objects: { problems: {}, ideas: {}, artifacts: {}, contracts: {}, qualifications: {}, workspaces: {}, judgments: {} },
    batches: {}, refs: { selected: {}, head: {}, essential: [], delegation: {}, pathOwner: {} },
    acceptances: {}, evaluations: {}, attempts: {}, actors: {}, messages: {}, returns: {},
    ledger: newLedger({ units: 0, steps: 0 }),
    policy: { rootIdea: "", rootContract: { id: "", rev: 0 }, workers: { max: 1 }, maxPendingEffects: 1, reviewReserve: { units: 0, steps: 0 },
      authority: { rolling: [], essential: [], trust: [], consequential: [] }, assessors: {}, recipes: {}, trialContracts: [] },
    clock: 0, log: [],
  };
}

// ---------------------------------------------------------------- small mutation helpers (callers hold a private clone)
const wake = (s: State, id: ActorId): void => { const a = s.actors[id]; if (a && a.life === "waiting") a.life = "queued"; };
const ideaRef = (d: Derived, id: ID) => d.ideaRef(id) ?? { id, rev: 1 };

function chargeFuel(s: State, actorId: ActorId, kind: Request["kind"]): "free" | "reserve" | undefined {
  const one: Amount = { units: 0, steps: 1 };
  if (canTransfer(s.ledger, freeAcct(actorId), "spent", one, "fuel") === undefined) { transfer(s.ledger, freeAcct(actorId), "spent", one, "fuel", actorId); return "free"; }
  if (kind === "review" && canTransfer(s.ledger, REVIEW_RESERVE, "spent", one, "fuel-review") === undefined) { transfer(s.ledger, REVIEW_RESERVE, "spent", one, "fuel-review", actorId); return "reserve"; }
  return undefined;
}

/** Settle an attempt's reservation once: charge usage (<= envelope) and refund the rest to the funding account. */
function settle(s: State, at: Attempt, usage: Amount): void {
  transfer(s.ledger, resAcct(at.id), "spent", usage, "settle", at.actor);
  const rest = { units: at.envelope.units - usage.units, steps: at.envelope.steps - usage.steps };
  if (at.funded === "reserve") transfer(s.ledger, resAcct(at.id), REVIEW_RESERVE, rest, "refund-reserve");
  else transfer(s.ledger, resAcct(at.id), freeAcct(at.requester), rest, "refund");
}

// ---------------------------------------------------------------- handlers: accepted requests
type Out = { effects: Effect[]; facts: Fact[]; note?: string; wakes?: ActorId[] };
const none = (): Out => ({ effects: [], facts: [] });

function doDecompose(s: State, a: Actor, r: Extract<Request, { kind: "decompose" }>): Out {
  const d = derive(s);
  const ids = decomposeIds(r.name);
  const budget = r.budget;
  const isWork = r.returnTo.route === "work";
  const node = isWork ? d.findNode(r.returnTo.target) : undefined;
  let ideaId = r.reuse ?? ids.idea;
  if (!r.reuse) {
    const parentIdea = d.idea(r.parentIdea) as Idea;
    const parentWs = s.objects.workspaces[parentIdea.workspace]!;
    const path = normPath(r.path ?? `/scratch/${r.name}`)!;
    const ws = { kind: "workspace" as const, id: ids.workspace, repo: parentWs.repo, path };
    const mkArt = (id: ID, body: Artifact["body"], file: string, kind: string): Artifact => ({
      kind: "artifact", id, rev: 1, owner: ids.idea, producer: { id: ids.idea, rev: 1 }, contentKind: kind, represents: [], design: r.governing,
      materialization: { workspace: ids.workspace, path: file === "" ? path : `${path}/${file}`, snapshot: `snap:${ids.workspace}:0` }, body, content: "", needs: [],
    });
    const rolling = r.lifetime === "rolling";
    const arts: Artifact[] = [mkArt(ids.output, { kind: "output", exports: [] }, "", r.contentKind)];
    if (rolling) {
      arts.push(
        mkArt(ids.spec, { kind: "spec", elements: [{ id: `${ids.spec}#root`, text: r.objective, criteria: r.criteria.map((c) => c.id) }] }, "docs/spec.md", "spec"),
        mkArt(ids.dag, { kind: "dag", nodes: [], slices: [], aggregate: { id: `${ids.dag}#agg`, contract: r.returnTo.contract } }, "docs/plan.md", "dag"),
        mkArt(ids.results, { kind: "results", presentation: "" }, "docs/results.md", "results"),
        mkArt(ids.trust, { kind: "trust", qualifications: [] }, "docs/trust.md", "trust"),
      );
    }
    const problem: Problem = { kind: "problem", id: ids.problem, rev: 1, objective: r.objective, criteria: r.criteria, parent: { idea: r.parentIdea, anchor: r.governing, relation: r.relation } };
    const common = { kind: "idea" as const, id: ids.idea, rev: 1, problem: ids.problem, hypothesis: r.objective, output: ids.output, workspace: ids.workspace, needs: [], returnTo: r.returnTo };
    const idea: Idea = rolling
      ? { ...common, lifetime: "rolling", controls: { spec: ids.spec, dag: ids.dag, results: ids.results, trust: ids.trust } }
      : { ...common, lifetime: "trial", inline: { spec: [{ id: `${ids.idea}#q`, text: r.objective, criteria: r.criteria.map((c) => c.id) }], contract: r.returnTo.contract, step: { id: `seed:${ids.idea}`, objective: r.objective } } };
    const ops: Op[] = [
      { op: "putObject", object: ws }, { op: "putObject", object: problem }, { op: "putObject", object: idea },
      ...arts.map((x): Op => ({ op: "putObject", object: x })),
      ...arts.map((x): Op => ({ op: "setHead", artifact: x.id, level: "trial", rev: 1 })),
      { op: "select", problem: ids.problem, idea: ids.idea },
      { op: "setPathOwner", path, idea: ids.idea },
    ];
    const err = applyOps(s, ops, "full");
    if (err) throw new Error(`decompose apply: ${err}`);
    ideaId = ids.idea;
  }
  transfer(s.ledger, freeAcct(a.id), freeAcct(ids.actor), { units: budget.units, steps: budget.steps }, "allocate");
  const actor: Actor = {
    id: ids.actor, role: "neon", parent: a.id, idea: ideaId, assignment: isWork ? r.returnTo.target : ids.assignment, label: r.label,
    budget: { ...budget }, life: "queued", inbox: [], returnTo: r.returnTo, target: ideaId,
    ...(node ? { assignmentDigest: nodeDigest(node.node) } : {}),
  };
  s.actors[actor.id] = actor;
  return none();
}

function doRealize(s: State, a: Actor, r: Extract<Request, { kind: "realize" }>): Out {
  const d = derive(s);
  const ids = realizeIds(r.name);
  const node = r.node ? d.findNode(r.node) : undefined;
  const k = d.contract(r.contract)!;
  const target = d.head(r.target, "trial") ?? (last(s.objects.artifacts[r.target]) as Artifact);
  transfer(s.ledger, freeAcct(a.id), resAcct(ids.attempt), { units: r.budget.units, steps: r.budget.steps }, "reserve");
  const at: Attempt = {
    id: ids.attempt, kind: "realize", actor: ids.actor, requester: a.id, assignment: r.assignment, contract: contractPin(k), inputs: r.inputs,
    baseSnapshot: target.materialization.snapshot, reservation: resAcct(ids.attempt), outputs: [], status: "reserved", target: r.target,
    ...(node ? { node: { id: node.node.id, digest: nodeDigest(node.node) } } : {}), writes: r.writes.map((w) => normPath(w)!),
    envelope: { units: r.budget.units, steps: r.budget.steps }, deadline: r.budget.deadline, funded: "free", scope: a.idea,
  };
  s.attempts[at.id] = at;
  s.actors[ids.actor] = {
    id: ids.actor, role: "claude", parent: a.id, idea: a.idea, assignment: r.assignment, label: r.label, budget: { ...r.budget },
    life: "queued", inbox: [], target: node ? node.node.id : r.target, ...(node ? { assignmentDigest: nodeDigest(node.node) } : {}),
  };
  return { effects: [{ kind: "dispatchAttempt", attempt: at.id }], facts: [] };
}

function doReview(s: State, a: Actor, r: Extract<Request, { kind: "review" }>): Out {
  const d = derive(s);
  const k = d.contract(r.contract.ref)!;
  const b = s.batches[r.subject.ref.id]!;
  const per: Amount = { units: r.budget.units, steps: r.budget.steps };
  const plan = planFunding(balance(s.ledger, freeAcct(a.id)), balance(s.ledger, REVIEW_RESERVE), r.slots.length, per)!;
  if (plan.fuel === "free") transfer(s.ledger, freeAcct(a.id), "spent", { units: 0, steps: 1 }, "fuel", a.id);
  else transfer(s.ledger, REVIEW_RESERVE, "spent", { units: 0, steps: 1 }, "fuel-review", a.id);
  const ev = s.evaluations[r.evaluation];
  if (ev) s.evaluations[r.evaluation] = { ...ev, slots: [...new Set([...ev.slots, ...r.slots])] }; // replaced, never mutated: state.ts shares evaluation entries
  else s.evaluations[r.evaluation] = { id: r.evaluation, subject: r.subject, contract: r.contract, slots: [...r.slots], requester: a.id, order: keys(s.evaluations).length, ...(r.section ? { section: r.section } : {}) };
  const effects: Effect[] = [];
  r.slots.forEach((slot, i) => {
    const chk = k.checks.find((x) => x.id === slot)!;
    const q = d.qualification(chk.authority.id)!;
    const pol = s.policy.assessors[q.assessorVersion]!;
    const attemptId = `A:${r.evaluation}.${slot}`;
    const funded = plan.slots[i]!;
    if (funded === "free") transfer(s.ledger, freeAcct(a.id), resAcct(attemptId), per, "reserve");
    else transfer(s.ledger, REVIEW_RESERVE, resAcct(attemptId), per, "reserve-review");
    const human = chk.method === "human";
    let executor: string = pol.id;
    let status: Attempt["status"] = "running";
    if (pol.kind === "codex") {
      executor = `X:${r.evaluation}.${slot}`;
      status = "reserved";
      s.actors[executor] = {
        id: executor, role: "codex", parent: a.id, idea: a.idea, assignment: `review:${r.evaluation}.${slot}`, label: `${slot} review of ${b.id}`,
        budget: { ...per, deadline: r.budget.deadline }, life: "queued", inbox: [], version: q.assessorVersion, target: a.idea,
      };
    }
    const at: Attempt = {
      id: attemptId, kind: "review", actor: executor, requester: a.id, assignment: `review:${r.evaluation}.${slot}`, contract: r.contract, inputs: [r.subject],
      baseSnapshot: "", reservation: resAcct(attemptId), outputs: [], status, writes: [], evaluation: r.evaluation, slot, envelope: per, deadline: r.budget.deadline,
      funded, scope: a.idea, ...(human ? { human: true } : {}),
    };
    s.attempts[attemptId] = at;
    effects.push(human ? { kind: "askHuman", attempt: attemptId } : { kind: "dispatchAttempt", attempt: attemptId });
  });
  return { effects, facts: [] };
}

function batchDigest(b: { expects: Pin[]; ops: Op[]; contract: unknown; evidence: unknown; node?: unknown }): string {
  return hash({ expects: b.expects, ops: b.ops, contract: b.contract, evidence: b.evidence, node: b.node ?? null });
}
function doStage(s: State, a: Actor, r: Extract<Request, { kind: "revise"; mode: "stage" }>): Out {
  const bt = r.batch;
  const batch: Batch = {
    kind: "batch", id: bt.id, author: a.id, scope: a.idea, origin: "stage", expects: bt.expects, ops: bt.ops, contract: bt.contract, evidence: bt.evidence,
    digest: batchDigest(bt), ...(bt.node ? { node: bt.node } : {}), producer: a.id,
  };
  s.batches[batch.id] = batch;
  // Objects are immutable evidence and refs wait for publish. A later revision of an Idea, Problem or Qualification is "current" by being the latest
  // object (they have no ref), so staging one would take effect before publication; those wait for the publish too.
  const heldBack = (o: Op): boolean => o.op === "putObject" && (o.object.kind === "qualification" || o.object.kind === "idea" || o.object.kind === "problem") && o.object.rev > 1;
  const err = applyOps(s, batch.ops.filter((o) => o.op === "putObject" && !heldBack(o)), "full");
  if (err) throw new Error(`stage apply: ${err}`);
  return none();
}

function doPublish(s: State, a: Actor, r: Extract<Request, { kind: "revise"; mode: "publish" }>, evId: string): Out {
  const s0 = cloneState(s);
  const batch = s.batches[r.batch]!;
  const d = derive(s);
  const k = d.contract(batch.contract)!;
  const verdict = d.verdictCurrent(d.batchPin(batch), contractPin(k));
  const err = applyOps(s, batch.ops, "full");
  if (err) throw new Error(`publish apply: ${err}`);
  if (batch.ops.some(isAcceptedLevel) || verdict.state === "accepted") {
    s.acceptances[batch.id] = {
      batch: batch.id, subject: d.batchPin(batch), contract: contractPin(k),
      evaluation: verdict.state === "accepted" ? verdict.evaluation : "", judgments: verdict.state === "accepted" ? verdict.judgments : [], at: evId,
      artifacts: batch.ops.flatMap((o) => (o.op === "setHead" && o.level === "accepted" ? [{ id: o.artifact, rev: o.rev }] : [])),
      ...(batch.node ? { node: batch.node } : {}),
    };
  }
  void a;
  return { effects: [], facts: publishFacts(s0, s) };
}

function doReturn(s: State, a: Actor, r: Extract<Request, { kind: "return" }>, evId: string): Out {
  const rec = { id: `${a.id}:${r.assignment}`, actor: a.id, assignment: r.assignment, route: r.route, target: r.target, outcome: r.outcome, evidence: r.evidence, summary: r.summary, at: evId };
  s.returns[rec.id] = rec;
  const parent = a.parent!;
  const bal = balance(s.ledger, freeAcct(a.id));
  transfer(s.ledger, freeAcct(a.id), freeAcct(parent), bal, "close");
  s.actors[a.id]!.life = "closed";
  wake(s, parent);
  const fact: Fact = r.route === "design" ? { kind: "designReturn", from: a.id, target: r.target, summary: r.summary } : { kind: "workReturn", from: a.id, target: r.target, summary: r.summary };
  return { effects: [], facts: [fact] };
}

function doSend(s: State, a: Actor, r: Extract<Request, { kind: "send" }>): Out {
  return { effects: [], facts: [{ kind: "steer", from: a.id, to: r.to, text: r.text }] };
}

// ---------------------------------------------------------------- handlers: runtime events
function qualifiedAt(s: State, d: Derived, b: Batch, at: Attempt, chk: { authority: { id: ID; rev: number } }, claimed: { id: ID; rev: number }, assessor: string): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const q = d.qualification(chk.authority.id);
  if (!q) reasons.push(`qualification ${chk.authority.id} missing`);
  else {
    if (!q.active) reasons.push(`qualification ${q.id}@${q.rev} is revoked`);
    if (q.rev !== claimed.rev || q.id !== claimed.id) reasons.push(`judgment claims ${claimed.id}@${claimed.rev}, current is ${q.id}@${q.rev}`);
    if (!d.ideaChain(b.scope).includes(q.scope)) reasons.push(`scope ${q.scope} does not cover ${b.scope}`);
    const pol = s.policy.assessors[q.assessorVersion];
    const actorVersion = s.actors[assessor]?.version;
    if (!pol || (pol.kind === "codex" ? actorVersion !== q.assessorVersion : pol.id !== assessor)) reasons.push(`assessor ${assessor} is not ${q.assessorVersion}`);
    // P8 independence
    const prodAttempt = b.attempt ? s.attempts[b.attempt] : undefined;
    const producers = new Set([b.producer, b.author, prodAttempt?.actor, prodAttempt?.requester].filter((x): x is string => !!x));
    if (producers.has(assessor)) reasons.push(`assessor ${assessor} produced the subject`);
    if (q.createdBy === assessor) reasons.push(`qualification was created by ${assessor}`);
    if (q.evidence.some((e) => s.objects.judgments[e.id]?.assessor === assessor)) reasons.push(`qualification rests on evidence judged by ${assessor}`);
  }
  void at;
  return { ok: reasons.length === 0, reasons };
}

function recordJudgment(s: State, evId: string, res: Extract<Runtime, { kind: "effectResult" }> extends infer T ? (T extends { review: infer R } ? R : never) : never): Out {
  const d = derive(s);
  const at = s.attempts[res.attempt]!;
  const ev = s.evaluations[at.evaluation!]!;
  const b = s.batches[ev.subject.ref.id]!;
  const k = d.contract(ev.contract.ref)!;
  const chk = k.checks.find((x) => x.id === at.slot)!;
  const counted = qualifiedAt(s, d, b, at, chk, res.qualification, res.assessor);
  const j: Judgment = {
    kind: "judgment", id: `J:${ev.id}.${at.slot}`, evaluation: ev.id, subject: ev.subject, contract: ev.contract, slot: at.slot!, assessor: res.assessor,
    qualification: res.qualification, evidence: res.evidence, verdict: res.verdict, findings: res.findings, attempt: at.id, counted, at: evId,
    ...(res.confidence !== undefined ? { confidence: res.confidence } : {}),
  };
  s.objects.judgments[j.id] = j;
  settle(s, at, res.usage);
  at.status = "settled";
  at.outputs = [{ id: j.id, rev: 1 }];
  const ac = s.actors[at.actor];
  if (ac) ac.life = "closed";
  wake(s, at.requester);
  const facts: Fact[] = [];
  if (res.findings.length) facts.push({ kind: "observation", from: at.actor, supervisor: at.requester, scope: b.scope, targets: res.findings.map((f) => f.target.anchor), summary: `${at.slot} finding(s): ${res.findings.map((f) => f.text).join(" | ")}`.slice(0, 220) });
  return { effects: [], facts, note: counted.ok ? undefined : `recorded but not counted: ${counted.reasons.join("; ")}` } as Out;
}

function nextRev(s: State, id: ID): number { return (s.objects.artifacts[id]?.length ?? 0) + 1; }
function mkResultArtifact(s: State, d: Derived, at: Attempt, res: Extract<Runtime, { kind: "effectResult" }> extends infer T ? (T extends { realize: infer R } ? R : never) : never): Artifact {
  const prev = (d.head(at.target!, "trial") ?? last(s.objects.artifacts[at.target!])) as Artifact;
  const scopeIdea = d.ideaRef(at.scope) ?? { id: at.scope, rev: 1 };
  return {
    kind: "artifact", id: prev.id, rev: nextRev(s, prev.id), owner: prev.owner, producer: scopeIdea, contentKind: res.contentKind ?? prev.contentKind,
    represents: res.represents ?? prev.represents, design: res.design ?? prev.design,
    materialization: { workspace: prev.materialization.workspace, path: res.path ?? prev.materialization.path, snapshot: res.snapshot }, body: res.body, content: res.content, needs: res.needs ?? [],
  };
}

function doRealizeResult(s: State, evId: string, res: Extract<Runtime, { kind: "effectResult" }> extends infer T ? (T extends { realize: infer R } ? R : never) : never): Out {
  const d = derive(s);
  const at = s.attempts[res.attempt]!;
  const art = mkResultArtifact(s, d, at, res);
  const staleInputs = d.expectsStaleAt(at.inputs, "trial");
  const nodeNow = at.node ? d.findNode(at.node.id) : undefined;
  const nodeChanged = !!at.node && (!nodeNow || nodeDigest(nodeNow.node) !== at.node.digest);
  const stale = staleInputs.length > 0 || nodeChanged;
  const acc = d.head(art.id, "accepted");
  const base: Pin = acc ? { ref: { id: art.id, rev: acc.rev }, anchor: art.id, digest: artifactDigest(acc) } : { ref: { id: art.id, rev: 0 }, anchor: art.id, digest: "none" };
  const ops: Op[] = [
    ...(res.contracts ?? []).map((k): Op => ({ op: "putObject", object: k })),
    { op: "putObject", object: art }, { op: "setHead", artifact: art.id, level: "trial", rev: art.rev }, { op: "setHead", artifact: art.id, level: "accepted", rev: art.rev },
  ];
  const bid = realizeIds(at.id.slice(2)).batch;
  const batch: Batch = {
    kind: "batch", id: bid, author: at.actor, scope: at.scope, origin: stale ? "late" : "realize", attempt: at.id, expects: [base, ...at.inputs],
    ops: stale ? ops.filter((o) => o.op === "putObject") : ops, // stale evidence carries objects only, never a ref op (K6)
    contract: at.contract.ref, evidence: [], digest: "", ...(at.node ? { node: at.node } : {}), producer: at.actor,
  };
  batch.digest = batchDigest(batch);
  s.batches[bid] = batch;
  const err = applyOps(s, stale ? ops.filter((o) => o.op === "putObject") : ops, stale ? "full" : "trial");
  if (err) throw new Error(`realize apply: ${err}`);
  settle(s, at, res.usage);
  at.status = "settled";
  at.outputs = [{ id: bid, rev: 1 }];
  s.actors[at.actor]!.life = "closed";
  wake(s, at.requester);
  return { effects: [], facts: [], note: stale ? `recorded as stale evidence (${staleInputs.length ? "inputs " + staleInputs.map((p) => p.anchor).join(",") : "node changed"}); not trial-authorized` : undefined } as Out;
}

function stopReason(s: State): { reason?: HaltReason; why: string } {
  const d = derive(s);
  const root = d.idea(s.policy.rootIdea);
  if (root) {
    const rev = d.headRev(root.output, "accepted");
    const acc = rev ? d.acceptanceFor({ id: root.output, rev }) : undefined;
    if (rev && acc && acc.contract.ref.id === s.policy.rootContract.id && acc.contract.ref.rev === s.policy.rootContract.rev && d.revValid({ id: root.output, rev }))
      return { reason: "complete", why: "root outcome contract accepted on the current root output head with all declared needs valid" };
  }
  const open = values(s.attempts).filter((x) => x.status === "reserved" || x.status === "running" || x.status === "cancelling");
  const queued = values(s.actors).filter((x) => x.life === "queued" || x.life === "running");
  if (queued.length) return { why: `open: ${queued.length} ready or running actor(s)` };
  if (open.length) {
    if (open.every((x) => x.human)) return { reason: "awaiting_human", why: "only human decisions are pending" };
    return { why: `open: ${open.length} pending effect(s)` };
  }
  const live = values(s.actors).filter((x) => x.role === "neon" && x.life !== "closed");
  const canAct = live.some((x) => (balance(s.ledger, freeAcct(x.id)).steps ?? 0) >= 1);
  if (!canAct) return { reason: "budget_exhausted", why: "no live Neon has a step of fuel left and nothing is pending" };
  return { reason: "blocked", why: "no runnable work, no pending effects, and the root outcome contract is not accepted" };
}

function applyRuntime(s: State, ev: Extract<Event, { type: "runtime" }>): Out {
  const rt = ev.rt;
  switch (rt.kind) {
    case "seed": return doSeed(s, rt.seed);
    case "dispatch": {
      const a = s.actors[rt.actor]!;
      a.life = "running";
      for (const at of values(s.attempts)) if (at.actor === a.id && at.status === "reserved") at.status = "running";
      return none();
    }
    case "yield": s.actors[rt.actor]!.life = "waiting"; return none();
    case "checkpoint": {
      const d = derive(s);
      const at = s.attempts[rt.attempt]!;
      const art = mkResultArtifact(s, d, at, { attempt: at.id, body: rt.body, content: rt.content, snapshot: rt.snapshot, usage: { units: 0, steps: 0 } });
      const n = keys(s.batches).filter((k) => s.batches[k]!.attempt === at.id && s.batches[k]!.origin === "checkpoint").length + 1;
      const batch: Batch = {
        kind: "batch", id: `B:${at.id.slice(2)}.cp${n}`, author: at.actor, scope: at.scope, origin: "checkpoint", attempt: at.id, expects: at.inputs,
        ops: [{ op: "putObject", object: art }], contract: at.contract.ref, evidence: [], digest: "", producer: at.actor, ...(at.node ? { node: at.node } : {}),
      };
      batch.digest = batchDigest(batch);
      s.batches[batch.id] = batch;
      const err = applyOps(s, batch.ops, "full");
      if (err) throw new Error(`checkpoint apply: ${err}`);
      return { effects: [], facts: [{ kind: "observation", from: at.actor, supervisor: at.requester, scope: at.scope, targets: [], summary: `checkpoint ${batch.id}: ${rt.note}` }] };
    }
    case "effectResult":
      return "realize" in rt ? doRealizeResult(s, ev.id, rt.realize) : recordJudgment(s, ev.id, rt.review);
    case "humanDecision": return recordJudgment(s, ev.id, rt.review);
    case "timeout": s.attempts[rt.attempt]!.status = "cancelling"; return { effects: [{ kind: "cancelAttempt", attempt: rt.attempt }], facts: [] };
    case "cancelAck": {
      const at = s.attempts[rt.attempt]!;
      settle(s, at, rt.usage);
      at.status = "cancelled";
      const ac = s.actors[at.actor];
      if (ac) ac.life = "closed";
      wake(s, at.requester);
      return none();
    }
    case "deliver": {
      const m = s.messages[rt.message]!;
      s.actors[m.to]!.inbox.push(m.id);
      return none();
    }
    case "tick": {
      const r = stopReason(s);
      if (r.reason) { s.halted = { reason: r.reason, at: ev.id }; return { effects: [], facts: [], note: `halt ${r.reason}: ${r.why}` }; }
      return { effects: [], facts: [], note: r.why };
    }
    case "finding": return none();
  }
}

function doSeed(s: State, p: import("./types.js").SeedPayload): Out {
  s.policy = p.policy;
  const ops: Op[] = [
    { op: "putObject", object: p.workspace }, { op: "putObject", object: p.problem }, { op: "putObject", object: p.idea },
    ...p.contracts.map((x): Op => ({ op: "putObject", object: x })), ...p.qualifications.map((x): Op => ({ op: "putObject", object: x })),
    ...p.artifacts.map((x): Op => ({ op: "putObject", object: x })), ...p.artifacts.map((x): Op => ({ op: "setHead", artifact: x.id, level: "trial", rev: 1 })),
    { op: "select", problem: p.problem.id, idea: p.idea.id }, { op: "setEssential", problem: p.problem.id, value: true }, { op: "setPathOwner", path: p.path, idea: p.idea.id },
  ];
  const err = applyOps(s, ops, "full");
  if (err) throw new Error(`seed apply: ${err}`);
  const total = { units: p.budget.units + p.policy.reviewReserve.units, steps: p.budget.steps + p.policy.reviewReserve.steps };
  s.ledger = newLedger(total);
  transfer(s.ledger, "grant", freeAcct(p.rootActor.id), { units: p.budget.units, steps: p.budget.steps }, "seed");
  transfer(s.ledger, "grant", REVIEW_RESERVE, p.policy.reviewReserve, "seed");
  s.actors[p.rootActor.id] = {
    id: p.rootActor.id, role: "neon", idea: p.idea.id, assignment: `scope:${p.idea.id}`, label: p.rootActor.label, budget: { ...p.budget }, life: "queued", inbox: [], target: p.idea.id,
  };
  return none();
}

// ---------------------------------------------------------------- reduce
const senderOk = (s: State, actorId: ActorId): boolean => {
  const a = s.actors[actorId];
  if (!a || a.life !== "running" || a.role !== "neon") return false;
  return derive(s).liveOwner(a.assignment)?.id === a.id;
};
const reasonOf = (d: Decision): string => (d.ok ? "" : d.failed.map((f) => f.reason).join("; "));

/** Evidence-class writes that survive a rejection (L9 named exceptions): late results and overruns. */
function rejectedRuntime(s: State, ev: Extract<Event, { type: "runtime" }>, dec: Extract<Decision, { ok: false }>): string[] {
  const rt = ev.rt;
  const ids = new Set(dec.failed.map((f) => f.id));
  if (ids.has("K8-event-fresh") || ids.has("K1-runtime-refs")) return [];
  const attempt = (rt.kind === "effectResult" ? ("realize" in rt ? rt.realize.attempt : rt.review.attempt) : rt.kind === "humanDecision" ? rt.review.attempt : undefined);
  const at = attempt ? s.attempts[attempt] : undefined;
  if (!at) return [];
  const notes: string[] = [];
  if (ids.has("K7-usage-within-envelope") && at.status === "running") {
    settle(s, at, at.envelope); // a runtime failure charges the whole envelope, never a hidden debit
    at.status = "settled";
    const ac = s.actors[at.actor]; if (ac) ac.life = "closed";
    wake(s, at.requester);
    notes.push(`settled ${at.id} at its full envelope (runtime failure)`);
  } else if (ids.has("K7-attempt-open") && (at.status === "settled" || at.status === "cancelled" || at.status === "cancelling") && rt.kind === "effectResult" && "realize" in rt && at.kind === "realize") {
    const d = derive(s);
    const art = mkResultArtifact(s, d, at, rt.realize);
    const n = keys(s.batches).filter((k) => s.batches[k]!.attempt === at.id && s.batches[k]!.origin === "late").length + 1;
    const batch: Batch = { kind: "batch", id: `B:${at.id.slice(2)}.late${n}`, author: at.actor, scope: at.scope, origin: "late", attempt: at.id, expects: at.inputs, ops: [{ op: "putObject", object: art }], contract: at.contract.ref, evidence: [], digest: "", producer: at.actor, ...(at.node ? { node: at.node } : {}) };
    batch.digest = batchDigest(batch);
    s.batches[batch.id] = batch;
    applyOps(s, batch.ops, "full");
    notes.push(`late result kept as evidence ${batch.id}; no settlement, no heads`);
  }
  return notes;
}

export type KernelOpts = { disabled?: ReadonlySet<GuardId>; registry?: Registry };
export function makeKernel(opts: KernelOpts = {}) {
  const disabled: ReadonlySet<GuardId> = opts.disabled ?? new Set();
  const reg = opts.registry ?? FULL_REGISTRY;

  function allowed(s: State, actor: ActorId, req: Request): Decision {
    return checkRequest(s, actor, req, "~probe", disabled, reg);
  }

  function reduce(prev: State, ev: Event): ReduceResult {
    const s = cloneState(prev);
    s.clock = Math.max(s.clock, ev.t);
    const dec: Decision = ev.type === "request" ? checkRequest(s, ev.actor, ev.request, ev.id, disabled, reg) : checkRuntime(s, ev.rt, ev.id, disabled, reg);
    const entry = (verdict: Verdict, facts: Fact[]): void => { s.log.push({ i: s.log.length, event: ev, verdict, facts: facts.map((f) => f.kind) } as LogEntry); };
    if (!dec.ok) {
      const dup = dec.failed.some((f) => f.id === "K8-event-fresh");
      const notes: string[] = [];
      if (!dup) {
        if (ev.type === "request") {
          if (REQ_ACTIONABLE(ev.request) && senderOk(s, ev.actor)) {
            const src = chargeFuel(s, ev.actor, ev.request.kind);
            notes.push(src ? `fuel charged from ${src}` : "no fuel to charge");
          }
        } else notes.push(...rejectedRuntime(s, ev, dec));
      }
      const verdict: Verdict = { ok: false, reason: reasonOf(dec) + (notes.length ? ` [${notes.join("; ")}]` : ""), guards: dec.failed.map((f) => f.id) };
      entry(verdict, []);
      return { state: s, effects: [], verdict, delivered: [], applied: dec.applied };
    }
    const pre = cloneState(s);
    let out: Out;
    if (ev.type === "request") {
      const a = s.actors[ev.actor]!;
      const r = ev.request;
      if (r.kind !== "review" && REQ_ACTIONABLE(r)) chargeFuel(s, ev.actor, r.kind); // review pays its own fuel from its funding plan
      switch (r.kind) {
        case "decompose": out = doDecompose(s, a, r); break;
        case "realize": out = doRealize(s, a, r); break;
        case "review": out = doReview(s, a, r); break;
        case "revise": out = r.mode === "stage" ? doStage(s, a, r) : doPublish(s, a, r, ev.id); break;
        case "return": out = doReturn(s, a, r, ev.id); break;
        case "send": out = doSend(s, a, r); break;
      }
    } else out = applyRuntime(s, ev);
    const msgs = route(pre, s, out.facts, ev.id, ev.type === "request" ? ev.actor : ev.rt.kind);
    for (const m of msgs) { s.messages[m.id] = m; s.actors[m.to]!.inbox.push(m.id); wake(s, m.to); }
    const verdict: Verdict = out.note ? { ok: true, note: out.note } : { ok: true };
    entry(verdict, out.facts);
    return { state: s, effects: out.effects, verdict, delivered: msgs, applied: dec.applied };
  }

  return { allowed, reduce, disabled };
}

export const kernel = makeKernel();
export const reduce = kernel.reduce;
export const allowed = kernel.allowed;
void [canon, anchorsOf, contractDigest, ideaRef, hash];
void ([] as ActionTemplate[]);

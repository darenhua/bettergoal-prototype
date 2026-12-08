// Unit fixtures, part B: the actor lifecycle (requestSpawn, dispatch, yield, checkpoint, reportDivergence,
// proposeSteering, ackSteering, submitReturn, settle, cancel, fail, tick, raiseQuestion, submitFeedback).

import type { Event, QualificationKey, State } from "../contract/index.js";
import { KEY, policy, seedEvent } from "./fixtures/world.js";
import { s01Witness } from "./fixtures/s01-witness.js";
import { A, CTL, CLOCK, ROOT, ev, hjudge, node, prefix, rows, andThen, unseeded, type Case } from "./core-cases.js";
import { dagWithNodes, finding, sheetV2, spawn, steered } from "./core-cases-a.js";
import type { SeedEvent } from "../contract/index.js";

const neon = A("ag:neon");
const realizes = { id: "i:root", v: 1 } as const;
const F = { spawn: "Reserve / dispatch / checkpoint", steer: "Steer / divergence / delegate", ret: "Return / integrate", settle: "Settle / cancel / fail / expire", review: "Review / feedback" };

const seedWith = (over: Partial<SeedEvent["payload"]>): SeedEvent => ({ ...seedEvent, payload: { ...seedEvent.payload, ...over } });
/** A seeded run under a different policy, neon dispatched (event 2 of the witness). */
const running = (over: Partial<SeedEvent["payload"]>): State => andThen(andThen(unseeded(), seedWith(over)), s01Witness[1]);

/** The witness folded to `n` events, then `events`. */
const spikeRunning = (): State => prefix(9);
const reviewerSpawn = (s: State, over: Record<string, unknown> = {}): Event =>
  ev(s, "requestSpawn", neon, {
    child: "ag:rev", role: "reviewer",
    assignment: { dag: { id: "dag:root", v: 2 }, node: "n:spike", problem: { id: "p:root", v: 1 }, idea: realizes, contract: { id: "sheet:spike", v: 1 } },
    reviews: { agent: "ag:claude-spike", target: node(2, "n:spike"), key: KEY.codex },
    reservation: "rs:rev", purpose: "review", envelope: 3, deadline: 900, inputRefs: [], baseSnapshot: "ss:spike-1", ...over,
  });
const reviewerRunning = (): State => { const s = prefix(11); const s1 = andThen(s, reviewerSpawn(s)); return andThen(s1, ev(s1, "dispatch", CTL, { agent: "ag:rev" })); };
const refinedResearch = (): State => { const s = prefix(2); return andThen(s, ev(s, "refine", ROOT, { target: { id: "sheet:research", v: 1 }, next: sheetV2("sheet:research", "root"), evidence: [], reason: "evidence_insufficient" })); };
const planWith = (spec: Parameters<typeof dagWithNodes>[2], sheets: unknown[]) => (s: State): Event =>
  ev(s, "proposePlan", neon, { dag: dagWithNodes("dag:root", 2, spec), results: sheets, evidence: [], reason: "new_evidence" });
const emptySheet = {
  id: "sheet:empty", v: 1, kind: "results", realizes, represents: [], dependsOn: [], fidelity: "tok:s", authoredBy: { kind: "agent", agent: "ag:neon", role: "orchestrator" },
  content: { scope: { dag: "dag:root", node: "n:empty" }, criteria: [], slots: [], evidence: [] },
};
const withEmptyNode = (): State => { const s = prefix(6); return andThen(s, planWith([["n:research", []], ["n:empty", []]], [emptySheet])(s)); };
/** A child orchestrator `ag:k` that yielded on an undelivered steer message. */
function waitingOnSteer(): State {
  let t = prefix(2);
  t = andThen(t, spawn(t, { child: "ag:k", role: "orchestrator", reservation: "rs:k" }));
  t = andThen(t, ev(t, "dispatch", CTL, { agent: "ag:k" }));
  t = andThen(t, ev(t, "proposeSteering", neon, { target: "ag:k", message: "m:s1", directive: "tok:d", evidence: [] }));
  return andThen(t, ev(t, "yield", A("ag:k"), { awaiting: "messages" }));
}
/** A child executor `ag:q` that is spawned and never dispatched. */
const queuedChild = (): State => { const t = prefix(2); return andThen(t, spawn(t, { child: "ag:q", role: "executor", reservation: "rs:q" })); };
/** A child orchestrator `ag:kq` that is spawned and never dispatched. */
const queuedOrchestrator = (): State => { const t = prefix(2); return andThen(t, spawn(t, { child: "ag:kq", role: "orchestrator", reservation: "rs:kq" })); };
const checkpointEv = (s: State, over: Record<string, unknown> = {}): Event => ev(s, "checkpoint", A("ag:claude-spike"), { ...s01Witness[9]!.payload, ...over });
const noSlotPolicy = { ...policy, rules: policy.rules.filter((r) => r.command !== "proposePlan") };

export const casesB: Case[] = [
  // ---------------------------------------------------------------- requestSpawn
  { name: "an executor for the research node: escrow carved from the sender, actor queued", kind: "requestSpawn", reason: "accepted", family: F.spawn, rows: rows("7.2#3", "5.1:requestSpawn"), pre: () => prefix(2),
    event: () => s01Witness[2]!, after: (t) => { const n = t.result.state; if (n.reservations["rs:neon"]!.held !== 42 || n.reservations["rs:research"]!.parent !== "rs:neon") throw new Error("escrow not carved from the parent"); } },
  { name: "a child orchestrator (nested supervision)", kind: "requestSpawn", reason: "accepted", family: F.steer, rows: rows("5.1:requestSpawn"), pre: () => prefix(2), event: (s) => spawn(s, { child: "ag:neon2", role: "orchestrator", reservation: "rs:neon2" }) },
  { name: "a reviewer draws its escrow from the review reserve", kind: "requestSpawn", reason: "accepted", family: F.spawn, rows: rows("5.1:requestSpawn"), pre: () => prefix(11), event: (s) => reviewerSpawn(s),
    after: (t) => { const n = t.result.state; if (n.budget.reserve !== 7 || n.reservations["rs:rev"]!.source !== "reserve" || n.reservations["rs:rev"]!.parent !== undefined) throw new Error("review reserve not drawn"); } },
  { name: "a node outside the sender's scope", kind: "requestSpawn", reason: "role_not_permitted", family: F.spawn, pre: () => prefix(2),
    event: (s) => spawn(s, { assignment: { dag: { id: "dag:root", v: 1 }, node: "n:ghost", problem: { id: "p:root", v: 1 }, idea: realizes, contract: { id: "sheet:research", v: 1 } } }) },
  { name: "an assignment contract that is not the node's pinned contract", kind: "requestSpawn", reason: "stale_contract", family: F.spawn, rows: rows("7.1#4"), pre: () => refinedResearch(),
    event: (s) => spawn(s, { assignment: { dag: { id: "dag:root", v: 1 }, node: "n:research", problem: { id: "p:root", v: 1 }, idea: realizes, contract: { id: "sheet:research", v: 2 } } }) },
  { name: "a reviewer with no review target", kind: "requestSpawn", reason: "reviewer_write", family: F.spawn, pre: () => prefix(11), event: (s) => { const e = reviewerSpawn(s); const p = { ...(e.payload as object) } as Record<string, unknown>; delete p["reviews"]; return { ...e, payload: p } as Event; } },
  { name: "a reviewer that would review its own parent", kind: "requestSpawn", reason: "reviewer_write", family: F.spawn, pre: () => prefix(11), event: (s) => reviewerSpawn(s, { reviews: { agent: "ag:neon", target: node(2, "n:spike"), key: KEY.codex } }) },
  { name: "a reviewer key that policy does not list for reviewers", kind: "requestSpawn", reason: "unqualified_authority", family: F.spawn, pre: () => prefix(11),
    event: (s) => reviewerSpawn(s, { reviews: { agent: "ag:claude-spike", target: node(2, "n:spike"), key: KEY.vitest } }) },
  { name: "an envelope above the sender's held escrow", kind: "requestSpawn", reason: "budget_exceeded", family: F.spawn, pre: () => prefix(2), event: (s) => spawn(s, { envelope: 999 }) },
  { name: "a deadline past the sender's", kind: "requestSpawn", reason: "deadline_exceeds_parent", family: F.spawn, pre: () => prefix(2), event: (s) => spawn(s, { deadline: 5000 }) },
  { name: "a child deeper than policy.maxDepth", kind: "requestSpawn", reason: "depth_limit", family: F.spawn, pre: () => running({ policy: { ...policy, maxDepth: 0 } }), event: (s) => spawn(s) },
  { name: "work attempts and open reservations at policy.maxRetries", kind: "requestSpawn", reason: "retry_limit", family: F.spawn, pre: () => running({ policy: { ...policy, maxRetries: 1 } }), event: (s) => spawn(s) },
  { name: "unmet prerequisites on a DAG revision that is only proposed", kind: "requestSpawn", reason: "stale_dependency", family: F.spawn, pre: () => {
      let s = andThen(unseeded(), seedWith({ policy: noSlotPolicy }));
      for (const e of s01Witness.slice(1, 7)) s = andThen(s, e);
      return s;
    },
    event: (s) => spawn(s, { assignment: { dag: { id: "dag:root", v: 2 }, node: "n:spike", problem: { id: "p:root", v: 1 }, idea: realizes, contract: { id: "sheet:spike", v: 1 } } }) },
  { name: "a node whose contract has no required slot", kind: "requestSpawn", reason: "empty_contract", family: F.spawn, pre: () => withEmptyNode(),
    event: (s) => spawn(s, { assignment: { dag: { id: "dag:root", v: 2 }, node: "n:empty", problem: { id: "p:root", v: 1 }, idea: realizes, contract: { id: "sheet:empty", v: 1 } } }) },

  // ---------------------------------------------------------------- dispatch, yield
  { name: "the controller dispatches a queued actor: slot taken, dispatchTurn emitted", kind: "dispatch", reason: "accepted", family: F.spawn, pre: () => prefix(1), event: () => s01Witness[1]!,
    after: (t) => { if (!t.result.effects.some((x) => x.kind === "dispatchTurn") || t.result.state.slots.holders.length !== 1) throw new Error("no dispatchTurn or slot"); } },
  { name: "dispatching an actor that is already running", kind: "dispatch", reason: "invalid_lifecycle", family: F.spawn, pre: () => prefix(2), event: (s) => ev(s, "dispatch", CTL, { agent: "ag:neon" }) },
  { name: "dispatching with every worker slot taken", kind: "dispatch", reason: "no_worker_slot", family: F.spawn, rows: rows("7.1#9"), pre: () => { const s = prefix(4); return andThen(s, spawn(s, { child: "ag:y", reservation: "rs:y" })); },
    event: (s) => ev(s, "dispatch", CTL, { agent: "ag:y" }) },
  { name: "dispatching an actor past its reservation deadline", kind: "dispatch", reason: "deadline_passed", family: F.spawn, rows: rows("7.1#9"), pre: () => { const s = prefix(2); return andThen(s, spawn(s, { deadline: 5 })); },
    event: (s) => ev(s, "dispatch", CTL, { agent: "ag:x" }, { at: 50 }) },
  { name: "a parent waits on an active child and releases its slot", kind: "yield", reason: "accepted", family: F.spawn, pre: () => prefix(3), event: (s) => ev(s, "yield", neon, { awaiting: "children" }),
    after: (t) => { if (t.result.state.agents["ag:neon"]!.status !== "waiting" || t.result.state.slots.holders.length !== 0) throw new Error("waiting actor kept its slot"); } },
  { name: "yielding with no active child and no undelivered message", kind: "yield", reason: "invalid_lifecycle", family: F.spawn, pre: () => prefix(2), event: (s) => ev(s, "yield", neon, { awaiting: "children" }) },

  // ---------------------------------------------------------------- checkpoint
  { name: "the spike checkpoint: snapshot recorded, review item collecting, wake and requestReview emitted", kind: "checkpoint", reason: "accepted", family: F.spawn, rows: rows("5.1:checkpoint"), pre: () => prefix(9), event: () => s01Witness[9]!,
    after: (t) => { const n = t.result.state; if (n.reviewQueue["rq:dag:root@2/cp:spike"]!.status !== "collecting" || !t.result.effects.some((x) => x.kind === "requestReview") || !t.result.effects.some((x) => x.kind === "wake")) throw new Error("checkpoint effects missing"); } },
  { name: "a checkpoint on a DAG revision that is not the sender's current one", kind: "checkpoint", reason: "stale_version", family: F.spawn, pre: () => spikeRunning(), event: (s) => checkpointEv(s, { dag: { id: "dag:root", v: 1 }, checkpoint: "cp:review" }) },
  { name: "a checkpoint that does not cover the sender's node", kind: "checkpoint", reason: "malformed_payload", family: F.spawn, pre: () => spikeRunning(), event: (s) => checkpointEv(s, { checkpoint: "cp:review" }) },
  { name: "a snapshot whose parent is not the reservation base", kind: "checkpoint", reason: "snapshot_lineage", family: F.spawn, pre: () => spikeRunning(),
    event: (s) => checkpointEv(s, { snapshot: { id: "ss:bad", workspace: "ws:root", parent: "ss:elsewhere", writeSet: ["spikes/a"], fingerprint: "f9" } }) },

  // ---------------------------------------------------------------- divergence and steering
  { name: "a child reports divergence: a message to its parent and a wake", kind: "reportDivergence", reason: "accepted", family: F.steer, rows: rows("7.1#5", "5.1:reportDivergence"), pre: () => prefix(4),
    event: (s) => ev(s, "reportDivergence", A("ag:claude-research"), { finding: finding() }),
    after: (t) => { if (!t.result.effects.some((x) => x.kind === "wake") || t.result.state.mailboxes["ag:neon"]?.[0]?.kind !== "divergence") throw new Error("no divergence message"); } },
  { name: "a root actor reporting divergence (it uses raiseQuestion)", kind: "reportDivergence", reason: "invalid_lifecycle", family: F.steer, pre: () => prefix(2), event: (s) => ev(s, "reportDivergence", neon, { finding: finding() }) },
  { name: "steering a child with changed inputs bumps its epoch", kind: "proposeSteering", reason: "accepted", family: F.steer, rows: rows("5.1:proposeSteering"), pre: () => prefix(4),
    event: (s) => ev(s, "proposeSteering", neon, { target: "ag:claude-research", message: "m:steer-in", directive: "tok:go", evidence: [], changes: { inputs: [{ id: "p:root", v: 1 }] } }),
    after: (t) => { if (t.result.state.agents["ag:claude-research"]!.epoch !== 1 || !t.result.effects.some((x) => x.kind === "deliver")) throw new Error("epoch or deliver missing"); } },
  { name: "steering an actor that is not the sender's child", kind: "proposeSteering", reason: "not_parent", family: F.steer, pre: () => prefix(4),
    event: (s) => ev(s, "proposeSteering", neon, { target: "ag:neon", message: "m:s", directive: "tok:d", evidence: [] }) },
  { name: "steering an actor that already returned", kind: "proposeSteering", reason: "agent_not_active", family: F.steer, pre: () => prefix(5),
    event: (s) => ev(s, "proposeSteering", neon, { target: "ag:claude-research", message: "m:s", directive: "tok:d", evidence: [] }) },
  { name: "a changed contract that is not a newer version of the same sheet", kind: "proposeSteering", reason: "stale_contract", family: F.steer, pre: () => prefix(4),
    event: (s) => ev(s, "proposeSteering", neon, { target: "ag:claude-research", message: "m:s", directive: "tok:d", evidence: [], changes: { contract: { id: "sheet:research", v: 1 } } }) },
  { name: "a waiting actor acknowledging a steer (v3.4 D095: a waiting actor does no work, so D064's rule is gone)", kind: "ackSteering", reason: "agent_not_active", family: F.steer, pre: () => waitingOnSteer(),
    event: (s) => ev(s, "ackSteering", A("ag:k"), { message: "m:s1" }) },
  { name: "a queued actor reporting divergence (D095: only a running actor authors an event)", kind: "reportDivergence", reason: "agent_not_active", family: F.steer, pre: () => queuedChild(),
    event: (s) => ev(s, "reportDivergence", A("ag:q"), { finding: finding() }) },
  { name: "a waiting actor returning (D095: it must be dispatched first)", kind: "submitReturn", reason: "agent_not_active", family: F.ret, pre: () => waitingOnSteer(),
    event: (s) => ev(s, "submitReturn", A("ag:k"), { reservation: "rs:k", attempt: "at:k", outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: 1, judgments: [] }) },
  { name: "a queued actor spawning a child (D095: only a running actor authors an event)", kind: "requestSpawn", reason: "agent_not_active", family: F.spawn, pre: () => queuedOrchestrator(),
    event: (s) => ev(s, "requestSpawn", A("ag:kq"), { ...(spawn(s, { child: "ag:kq2", role: "executor", reservation: "rs:kq2" }).payload as object) }) },
  { name: "the target acknowledges a steering message at a boundary", kind: "ackSteering", reason: "accepted", family: F.steer, pre: () => steered(), event: (s) => ev(s, "ackSteering", A("ag:claude-research", 1), { message: "m:steer-in" }) },
  { name: "acknowledging a message that is not an undelivered steer in the sender's mailbox", kind: "ackSteering", reason: "invalid_lifecycle", family: F.steer, pre: () => steered(), event: (s) => ev(s, "ackSteering", neon, { message: "m:steer-in" }) },

  // ---------------------------------------------------------------- submitReturn
  { name: "an executor returns research notes and observations; the actor returns, its slot is released, the parent is woken", kind: "submitReturn", reason: "accepted", family: F.ret, rows: rows("7.2#5", "5.1:submitReturn"), pre: () => prefix(4), event: () => s01Witness[4]!,
    after: (t) => { const n = t.result.state; if (n.agents["ag:claude-research"]!.status !== "returned" || n.attempts["at:research"]!.disposition !== "work" || !t.result.effects.some((x) => x.kind === "wake")) throw new Error("return effects missing"); } },
  { name: "a completed spike return emits runVerifier for each required deterministic slot", kind: "submitReturn", reason: "accepted", family: F.ret, rows: rows("7.2#5", "5.1:submitReturn"), pre: () => prefix(10), event: () => s01Witness[10]!,
    after: (t) => { const v = t.result.effects.filter((x) => x.kind === "runVerifier"); if (v.length !== 1) throw new Error(`runVerifier x${v.length}`); } },
  { name: "a return under a stale epoch is recorded as an observation, never as work", kind: "submitReturn", reason: "accepted", family: F.ret, rows: rows("7.1#2"), pre: () => steered(),
    event: (s) => ev(s, "submitReturn", A("ag:claude-research", 0), { ...(s01Witness[4]!.payload as object) }),
    after: (t) => { if (t.result.state.attempts["at:research"]!.disposition !== "observation" || t.result.effects.some((x) => x.kind === "runVerifier")) throw new Error("stale return was not an observation"); } },
  { name: "a reviewer returns a judgment on its target", kind: "submitReturn", reason: "accepted", family: F.ret, rows: rows("7.1#5", "5.1:submitReturn"), pre: () => reviewerRunning(),
    event: (s) => ev(s, "submitReturn", A("ag:rev"), { reservation: "rs:rev", attempt: "at:rev", outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: 1,
      judgments: [{ id: "j:rev", subject: node(2, "n:spike"), contract: { id: "sheet:spike", v: 1 }, slot: "slot:pref", assessor: { kind: "agent", agent: "ag:rev" }, assessorKey: KEY.codex, qualification: "q:codex", verdict: "uncertain", evidence: [], findings: [], reason: "tok:r" }] }) },
  { name: "returning another actor's reservation", kind: "submitReturn", reason: "reservation_settled", family: F.ret, pre: () => prefix(4),
    event: (s) => ev(s, "submitReturn", A("ag:claude-research"), { ...(s01Witness[4]!.payload as object), reservation: "rs:neon" }) },
  { name: "an actual above the reservation's held escrow", kind: "submitReturn", reason: "overrun", family: F.ret, pre: () => prefix(4), event: (s) => ev(s, "submitReturn", A("ag:claude-research"), { ...(s01Witness[4]!.payload as object), actual: 99 }) },
  { name: "a reviewer that returns a snapshot", kind: "submitReturn", reason: "reviewer_write", family: F.ret, pre: () => reviewerRunning(),
    event: (s) => ev(s, "submitReturn", A("ag:rev"), { reservation: "rs:rev", attempt: "at:rev", outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: 1, judgments: [],
      candidateSnapshot: { id: "ss:rev", workspace: "ws:root", parent: "ss:spike-1", writeSet: [], fingerprint: "r", attempt: "at:rev" } }) },
  { name: "a reviewer judging a subject that is not its target", kind: "submitReturn", reason: "role_not_permitted", family: F.ret, pre: () => reviewerRunning(),
    event: (s) => ev(s, "submitReturn", A("ag:rev"), { reservation: "rs:rev", attempt: "at:rev", outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: 1,
      judgments: [{ id: "j:rev", subject: node(2, "n:research"), contract: { id: "sheet:spike", v: 1 }, slot: "slot:pref", assessor: { kind: "agent", agent: "ag:rev" }, assessorKey: KEY.codex, qualification: "q:codex", verdict: "accept", evidence: [], findings: [], reason: "tok:r" }] }) },
  { name: "an executor that returns a judgment", kind: "submitReturn", reason: "self_judgment", family: F.ret, pre: () => prefix(4),
    event: (s) => ev(s, "submitReturn", A("ag:claude-research"), { ...(s01Witness[4]!.payload as object),
      judgments: [{ id: "j:self", subject: node(1, "n:research"), contract: { id: "sheet:research", v: 1 }, slot: "slot:human", assessor: { kind: "agent", agent: "ag:claude-research" }, assessorKey: KEY.human, qualification: "q:human", verdict: "accept", evidence: [], findings: [], reason: "tok:r" }] }) },
  { name: "a candidate snapshot whose parent is not the reservation base", kind: "submitReturn", reason: "snapshot_lineage", family: F.ret, pre: () => prefix(10),
    event: (s) => ev(s, "submitReturn", A("ag:claude-spike"), { ...(s01Witness[10]!.payload as object), candidateSnapshot: { id: "ss:spike-1", workspace: "ws:root", parent: "ss:spike-cp", writeSet: ["spikes/a"], fingerprint: "f1", attempt: "at:spike" } }) },

  // ---------------------------------------------------------------- settle, cancel, fail, tick
  { name: "settle charges the actual once and refunds the rest to the parent's escrow", kind: "settle", reason: "accepted", family: F.settle, rows: rows("7.1#9"), pre: () => prefix(5), event: () => s01Witness[5]!,
    after: (t) => { const n = t.result.state; if (n.reservations["rs:research"]!.charged !== 5 || n.reservations["rs:neon"]!.held !== 45 || n.budget.spent !== 5 || n.agents["ag:claude-research"]!.status !== "closed") throw new Error("settle accounting"); } },
  { name: "a second settle of a settled reservation", kind: "settle", reason: "reservation_settled", family: F.settle, pre: () => prefix(6), event: (s) => ev(s, "settle", CTL, { reservation: "rs:research" }) },
  { name: "settling the reservation of a running actor", kind: "settle", reason: "invalid_lifecycle", family: F.settle, pre: () => prefix(4), event: (s) => ev(s, "settle", CTL, { reservation: "rs:research" }) },
  { name: "settling a parent whose child reservation is still open", kind: "settle", reason: "invalid_lifecycle", family: F.settle, pre: () => {
      const s = prefix(5);
      return andThen(s, ev(s, "submitReturn", neon, { reservation: "rs:neon", attempt: "at:neon", outcome: "blocked", outputRefs: [], observations: [], artifacts: [], actual: 2, judgments: [] }));
    }, event: (s) => ev(s, "settle", CTL, { reservation: "rs:neon" }) },
  { name: "the root cancels a running actor: cancelRequested and a cancelActor effect", kind: "cancel", reason: "accepted", family: F.settle, rows: rows("7.1#9"), pre: () => prefix(4), event: (s) => ev(s, "cancel", ROOT, { agent: "ag:claude-research", reason: "root_directive" }),
    after: (t) => { if (!t.result.state.agents["ag:claude-research"]!.cancelRequested || !t.result.effects.some((x) => x.kind === "cancelActor")) throw new Error("no cancel request"); } },
  { name: "cancelling a queued actor ends it at once", kind: "cancel", reason: "accepted", family: F.settle, pre: () => prefix(3), event: (s) => ev(s, "cancel", neon, { agent: "ag:claude-research", reason: "root_directive" }),
    after: (t) => { if (t.result.state.agents["ag:claude-research"]!.status !== "cancelled") throw new Error("queued actor not cancelled"); } },
  { name: "cancelling an actor that already returned", kind: "cancel", reason: "agent_not_active", family: F.settle, pre: () => prefix(5), event: (s) => ev(s, "cancel", ROOT, { agent: "ag:claude-research", reason: "root_directive" }) },
  { name: "an agent cancelling an actor that is not its child", kind: "cancel", reason: "not_parent", family: F.settle, pre: () => prefix(4), event: (s) => ev(s, "cancel", neon, { agent: "ag:neon", reason: "root_directive" }) },
  { name: "the controller records a failed attempt charging the full held escrow", kind: "fail", reason: "accepted", family: F.settle, rows: rows("7.1#2"), pre: () => prefix(4), event: (s) => ev(s, "fail", CTL, { reservation: "rs:research", failure: "adapter_error" }),
    after: (t) => { const n = t.result.state; const a = (n.attempts as Record<string, { outcome: string; actual: number } | undefined>)["at:" + t.result.state.log.at(-1)!.event.id]; if (a?.outcome !== "failed" || a.actual !== 8 || n.agents["ag:claude-research"]!.status !== "returned") throw new Error("failed attempt"); } },
  { name: "a waiting parent's child fails: the parent gets a return message and a wake (D062)", kind: "fail", reason: "accepted", family: F.settle, rows: rows("7.1#2"),
    pre: () => { const s = prefix(3); return andThen(s, ev(s, "yield", neon, { awaiting: "children" })); }, event: (s) => ev(s, "fail", CTL, { reservation: "rs:research", failure: "adapter_error" }),
    after: (t) => { const n = t.result.state; if (n.mailboxes["ag:neon"]?.at(-1)?.kind !== "return" || !t.result.effects.some((x) => x.kind === "wake") || !n.pendingEffects.some((x) => x.kind === "wake")) throw new Error("parent not told"); } },
  { name: "a waiting parent's queued child is cancelled: the parent gets a cancel message and a wake (D063)", kind: "cancel", reason: "accepted", family: F.settle, rows: rows("7.1#9"),
    pre: () => { const s = prefix(3); return andThen(s, ev(s, "yield", neon, { awaiting: "children" })); }, event: (s) => ev(s, "cancel", ROOT, { agent: "ag:claude-research", reason: "root_directive" }),
    after: (t) => { const n = t.result.state; if (n.mailboxes["ag:neon"]?.at(-1)?.kind !== "cancel" || !t.result.effects.some((x) => x.kind === "wake")) throw new Error("parent not told"); } },
  { name: "failing a reservation that already has its attempt", kind: "fail", reason: "duplicate_return", family: F.settle, pre: () => prefix(6), event: (s) => ev(s, "fail", CTL, { reservation: "rs:research", failure: "timeout" }) },
  { name: "a tick past a deadline cancels the actor and makes due review items ready", kind: "tick", reason: "accepted", family: F.settle, rows: rows("7.1#9"), pre: () => spikeRunning(), event: (s) => ev(s, "tick", CLOCK, { to: 950 }),
    after: (t) => { const n = t.result.state; if (n.clock !== 950 || !n.agents["ag:claude-spike"]!.cancelRequested || n.reviewQueue["rq:dag:root@2/cp:spike"]!.status !== "ready") throw new Error("tick effects"); } },
  { name: "a tick that does not move time forward", kind: "tick", reason: "malformed_payload", family: F.settle, pre: () => prefix(5), event: (s) => ev(s, "tick", CLOCK, { to: s.clock }) },

  // ---------------------------------------------------------------- review and feedback
  { name: "the orchestrator raises a question on the spike's review item: item blocked, requestReview drained", kind: "raiseQuestion", reason: "accepted", family: F.review, rows: rows("7.1#5"), pre: () => prefix(13), event: () => s01Witness[13]!,
    after: (t) => { if (t.result.state.reviewQueue["rq:dag:root@2/cp:spike"]!.status !== "blocked" || t.result.state.pendingEffects.some((x) => x.kind === "requestReview")) throw new Error("question effects"); } },
  { name: "a question on a review item that does not exist", kind: "raiseQuestion", reason: "unknown_ref", family: F.review, pre: () => prefix(13), event: (s) => ev(s, "raiseQuestion", neon, { review: "rq:ghost", question: { id: "qn:q", target: { kind: "problem", ref: { id: "p:root", v: 1 } }, alternatives: [], status: "open" } }) },
  { name: "a question ID that is already used", kind: "raiseQuestion", reason: "malformed_payload", family: F.review, pre: () => prefix(14),
    event: (s) => ev(s, "raiseQuestion", neon, { review: "rq:dag:root@2/cp:spike", question: { id: "qn:interpretation", target: { kind: "problem", ref: { id: "p:root", v: 1 } }, alternatives: [], status: "open" } }) },
  { name: "a question on a decided review item", kind: "raiseQuestion", reason: "invalid_lifecycle", family: F.review, pre: () => answered(),
    event: (s) => ev(s, "raiseQuestion", neon, { review: "rq:dag:root@2/cp:spike", question: { id: "qn:again", target: { kind: "problem", ref: { id: "p:root", v: 1 } }, alternatives: [], status: "open" } }) },
  { name: "the root answers the question: judgment recorded, question answered, item decided", kind: "submitFeedback", reason: "accepted", family: F.review, rows: rows("7.1#7"), pre: () => prefix(14), event: (s) => feedback(s),
    after: (t) => { const n = t.result.state; if (n.reviewQueue["rq:dag:root@2/cp:spike"]!.status !== "decided" || n.reviewQueue["rq:dag:root@2/cp:spike"]!.questions[0]!.status !== "answered" || !n.judgments["j:fb"]) throw new Error("feedback effects"); } },
  { name: "feedback on a review item that does not exist", kind: "submitFeedback", reason: "unknown_ref", family: F.review, pre: () => prefix(14), event: (s) => feedback(s, { review: "rq:ghost" }) },
  { name: "an answer to a question that is not open in the item", kind: "submitFeedback", reason: "invalid_lifecycle", family: F.review, pre: () => prefix(14), event: (s) => feedback(s, { question: "qn:other" }) },
  { name: "a feedback judgment under a key that is not a human key", kind: "submitFeedback", reason: "self_judgment", family: F.review, pre: () => prefix(14), event: (s) => feedback(s, { key: KEY.codex }) },
];

function feedback(s: State, over: { review?: string; question?: string; key?: QualificationKey } = {}): Event {
  return ev(s, "submitFeedback", ROOT, {
    review: over.review ?? "rq:dag:root@2/cp:spike",
    answers: [{ question: over.question ?? "qn:interpretation", judgment: {
      id: "j:fb", subject: node(2, "n:spike"), contract: { id: "sheet:spike", v: 1 }, slot: "slot:pref", assessor: { kind: "external", source: "human", id: "root" },
      assessorKey: over.key ?? KEY.human, qualification: "q:human", verdict: "accept", evidence: [], findings: [], reason: "tok:pref" } }],
  });
}
const answered = (): State => { const s = prefix(14); return andThen(s, feedback(s)); };
void hjudge; void ROOT;

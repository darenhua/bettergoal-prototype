// A TOY step, not the reducer. FV02's reducer does not exist yet, so the simulator needs something that
// obeys the `Step` type to drive. The toy is the oracle's own fold rendered back into a contract State:
// its decisions, effects and projected fields are the oracle's. Consequence, stated plainly: toy-vs-oracle
// agreement is a plumbing check of the driver, the comparison harness and the State renderer. It is NOT
// evidence about the real reducer. The mutants below are deliberately wrong toys the oracle must disagree
// with. `naiveStep` shares no oracle code at all.

import type { Disposition, Effect, Event, LogEntry, State, Step, StepResult } from "../contract/index.js";
import { apply } from "../tests/oracle/apply.js";
import { blankState } from "../tests/oracle/compare.js";
import { type M, type PE, emptyModel } from "../tests/oracle/model.js";
import { predict } from "../tests/oracle/rules.js";
import { CLASS_OF } from "../tests/oracle/tables.js";

export type Mutation =
  | "none" // faithful rendering of the oracle's decisions
  | "acceptAll" // never rejects: every event is applied as if valid
  | "noRefund" // settle charges actual but leaks the refund (escrow never returns)
  | "doubleSettle" // a second settle on a settled reservation is accepted and charges again
  | "overspendOk"; // an overrun return is accepted instead of rejected

const models = new WeakMap<State, M>();

const rec = <T>(m: Map<string, T>): Record<string, T> => Object.fromEntries(m);

function effectOf(m: M, p: PE, cause: string, i: number): Effect {
  const id = (p.id ?? `fx:${cause}/${i}`) as Effect["id"];
  const base = { id, cause: cause as Effect["cause"] };
  const a = p.agent !== undefined ? m.agents.get(p.agent) : undefined;
  switch (p.kind) {
    case "dispatchTurn": return { ...base, kind: "dispatchTurn", agent: a!.id, reservation: a!.reservation, epoch: a!.epoch };
    case "deliver": return { ...base, kind: "deliver", agent: a!.id, message: p.message as never };
    case "wake": return { ...base, kind: "wake", agent: p.agent as never, reason: p.reason as never };
    case "cancelActor": return { ...base, kind: "cancelActor", agent: p.agent as never };
    case "runVerifier": return { ...base, kind: "runVerifier", subject: p.subjectObj!, contract: p.contractRef as never, slot: p.slot as never };
    case "requestReview": { const it = m.items.get(p.review!)!; return { ...base, kind: "requestReview", review: it.id, dag: it.dag, checkpoint: it.checkpoint }; }
    case "halted": return { ...base, kind: "halted", reason: p.reason as never };
  }
}

/** Render the oracle model as a contract State. Only fields the model tracks are exact; the rest are empty. */
export function renderState(m: M, log: readonly LogEntry[]): State {
  const byKind = (k: string): Record<string, never> => rec(new Map([...m.art].filter(([, v]) => v[0]?.kind === k))) as never;
  const sheetLedger = Object.fromEntries([...m.art].filter(([, v]) => v[0]?.kind === "results").map(([id]) => [id, {
    attempts: [...m.attempts.values()].filter((a) => [...m.art.values()].some((vs) => vs[0]?.kind === "dag" && vs.some((d) => d.kind === "dag" && d.content.nodes.some((n) => n.id === a.node.node && n.results === id)))).map((a) => a.id),
    judgments: [...m.judgments.values()].filter((j) => j.contract.id === id).map((j) => j.id),
  }]));
  return {
    contract: "v3", seeded: m.seeded, clock: m.clock, fuel: { ...m.fuel },
    budget: { initial: m.budget.initial, free: m.budget.free, reserve: m.budget.reserve, spent: m.budget.spent },
    slots: { capacity: m.slots.capacity, holders: [...m.slots.holders] as never }, policy: m.policy,
    problems: rec(m.problems) as never, ideas: rec(m.ideas) as never, judgments: rec(m.judgments) as never,
    artifacts: { spec: byKind("spec"), dag: byKind("dag"), workspace: byKind("workspace"), results: byKind("results"), trust: byKind("trust"), other: byKind("other") },
    standing: rec(m.standing), sheets: sheetLedger as never, snapshots: rec(m.snapshots) as never, integrations: rec(m.integrations) as never,
    qualifications: rec(m.quals) as never, revocations: rec(m.revocations as Map<string, never>) as never,
    agents: rec(m.agents) as never, mailboxes: rec(m.mail) as never, reservations: rec(m.res) as never, attempts: rec(m.attempts) as never,
    reviewQueue: rec(m.items) as never, log, pendingEffects: m.pending.map((p, i) => effectOf(m, p, p.cause ?? "ev:none", i)),
    ...(m.halt !== undefined ? { halt: m.halt } : {}),
  };
}

export function makeToyStep(mutation: Mutation = "none"): Step {
  return (s: State, e: Event): StepResult => {
    const m = structuredClone(models.get(s) ?? emptyModel());
    const pred = predict(m, e);
    let accepted = pred.verdict === "accept";
    let leak: { kind: "free" | "reserve" | "parent"; id?: string; amount: number } | undefined;
    if (mutation === "acceptAll" && pred.verdict === "reject" && pred.reason !== "halted" && pred.reason !== "fuel_exhausted") accepted = true;
    if (mutation === "doubleSettle" && pred.verdict === "reject" && pred.reason === "reservation_settled" && e.kind === "settle") accepted = true;
    if (mutation === "overspendOk" && pred.verdict === "reject" && pred.reason === "overrun") accepted = true;
    if (mutation === "noRefund" && accepted && e.kind === "settle") {
      const r = m.res.get(e.payload.reservation);
      const att = r === undefined ? undefined : [...m.attempts.values()].find((a) => a.reservation === r.id);
      if (r !== undefined) leak = { kind: r.source, ...(r.parent !== undefined ? { id: r.parent } : {}), amount: r.held - (att?.actual ?? 0) };
    }
    try { apply(m, e, accepted, pred); } catch { apply(m, e, false, pred); accepted = false; }
    if (leak !== undefined) {
      if (leak.kind === "free") m.budget.free -= leak.amount;
      else if (leak.kind === "reserve") m.budget.reserve -= leak.amount;
      else { const pr = m.res.get(leak.id!); if (pr !== undefined) m.res.set(pr.id, { ...pr, held: pr.held - leak.amount }); }
    }
    const disposition: Disposition = accepted ? { kind: "accepted" } : pred.verdict === "duplicate" ? { kind: "duplicate" } : { kind: "rejected", rejection: { event: e.id, reason: pred.verdict === "reject" ? pred.reason : "invalid_lifecycle", class: CLASS_OF[pred.verdict === "reject" ? pred.reason : "invalid_lifecycle"] } as never };
    const effects = m.emitted.map((p, i) => effectOf(m, p, e.id, i));
    const entry: LogEntry = { event: e, disposition, fuel: pred.fuel, effects };
    const next = renderState(m, [...s.log, entry]);
    models.set(next, m);
    return { state: next, effects, ...(disposition.kind === "rejected" ? { rejection: disposition.rejection } : {}) };
  };
}

/** Shares no oracle code: records an accepted entry and changes nothing else. */
export const naiveStep: Step = (s, e) => ({
  state: { ...s, log: [...s.log, { event: e, disposition: { kind: "accepted" }, fuel: 1, effects: [] }] },
  effects: [],
});

export { blankState };

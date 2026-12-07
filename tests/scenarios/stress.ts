// S10 SCALE (fv-subspec §6 S10: at least 1,000 logical frames with bounded runnable worker slots), on the REAL reducer.
// Not a ScenarioDef: `runStress` builds the world, plays the controller, checks the clauses on a disclosed cadence, folds the
// same events through the independent oracle, and returns the exact event list for the replay half of S10.
//
// World: a balanced tree of orchestrators. The root `ag:neon` works on the seeded `dag:root`; every other orchestrator works on
// its own child DAG. An orchestrator's first turn creates one new logical DAG per child orchestrator (`proposePlan`: its own
// Workspace with head `ss:0`, an aggregate sheet and one sheet per node, all new), then revises its own DAG once so that each
// delegating node names its child DAG (every node keeps its sheet), then spawns `fanout` orchestrators on the delegating nodes
// and `leaves` executors on the executor nodes, and yields (a waiting actor holds no slot, I12.1). Revising before spawning is
// forced: a revision cancel-requests every active actor of the old revision whose node changed (`proposePlan` row). Envelopes
// are carved from the parent's held escrow, so an orchestrator's envelope covers its subtree; deadlines are absolute and
// shrink by one per level. Every slot is human-only and never judged, so no `runVerifier`, no `verify` or `integrate` row, no
// checkpoint and no question: the honest end is `halt no_legal_action` once every actor is settled.
//
// The controller is a fixed-order scheduler over the reducer's own state: (1) settle every returned actor whose child
// reservations are settled (bottom-up); (2) while `slots.holders` is below capacity, dispatch the actors that are ready, first
// the waiting orchestrators with a pending `wake` and no active child, in `pendingEffects` order, then the queued actors in
// spawn order; (3) answer the oldest pending `dispatchTurn` with that actor's whole turn. A `wake` whose orchestrator still has
// an active child stays pending until the last child returns. A pass that sends nothing while an actor is active is a stall.

import type {
  Actor, AgentId, DagArtifact, DagId, DagNode, Effect, Event, EventKind, EventOf, HaltReason, NodeId, Ref, ResultsArtifact, SheetId,
  State, Violation, WorkspaceArtifact,
} from "../../contract/index.js";
import { invariantViolations, transitionViolations } from "../../contract/invariants.js";
import { initialState, step } from "../../core/step.js";
import { type CompareResult, type EventReport, compareWithOracle } from "../oracle/compare.js";
import { SLOT, buildSeed } from "./seed.js";

export type StressOptions = {
  /** Orchestrator levels below the root: the leaf orchestrators sit at this level, their executors one deeper. */
  readonly depth: number;
  /** Child orchestrators per non-leaf orchestrator. */
  readonly fanout: number;
  /** Executors per orchestrator. */
  readonly leaves: number;
  /** Worker slots (`slots.capacity`). */
  readonly capacity: number;
  /** State clauses on every event while fewer than `checkFirst` events are processed, then on every `checkEvery`-th, and always on the final state. */
  readonly checkFirst: number;
  readonly checkEvery: number;
  /** Transition clauses on every event (true) or on the state-clause cadence (false). */
  readonly transitionsEveryEvent: boolean;
  /** Fold the event list through the independent oracle: verdict and fuel of every event, the projections after the last. */
  readonly oracle: boolean;
};

export const STRESS_DEFAULTS: StressOptions = { depth: 5, fanout: 3, leaves: 2, capacity: 4, checkFirst: 300, checkEvery: 10, transitionsEveryEvent: false, oracle: true };

/** Logical frames of a shape: every orchestrator (root included) and its executors. */
export const framesOf = (o: Pick<StressOptions, "depth" | "fanout" | "leaves">): number => {
  let orchestrators = 0;
  for (let l = 0, width = 1; l <= o.depth; l++, width *= o.fanout) orchestrators += width;
  return orchestrators * (1 + o.leaves);
};

/** The default shape at the smallest depth that reaches `frames` (120 → depth 3, 1,000 → depth 5). */
export function stressOptions(frames: number): StressOptions {
  let depth = 0;
  while (framesOf({ ...STRESS_DEFAULTS, depth }) < frames) depth++;
  return { ...STRESS_DEFAULTS, depth };
}

/** Measured cost over one window of the run: the reducer per event, and the clause checks per checked event, against the state's size. */
export type CostWindow = {
  readonly fromEvent: number; readonly toEvent: number; readonly agents: number;
  readonly stepMsPerEvent: number; readonly checks: number; readonly stateMsPerCheck: number; readonly transitionMsPerCheck: number;
};

export type StressReport = {
  readonly shape: { readonly depth: number; readonly fanout: number; readonly leaves: number; readonly expectedFrames: number };
  /** Agents ever spawned, root included, read off the final state. */
  readonly frames: number;
  readonly orchestrators: number;
  readonly executors: number;
  /** The longest parent chain in the final actor tree (root = 0). */
  readonly maxDelegationDepth: number;
  readonly slotCapacity: number;
  /** max `state.slots.holders.length` over every state the run produced. */
  readonly peakRunnable: number;
  /** Scheduler passes in which a ready actor stayed undispatched because every slot was held. */
  readonly slotDeferrals: number;
  readonly peakWaiting: number;
  readonly peakQueued: number;
  /** New logical DAGs (the seeded `dag:root` excluded) and DAG revisions (versions above 1). */
  readonly dagsCreated: number;
  readonly dagRevisions: number;
  readonly events: number;
  readonly accepted: number;
  readonly rejected: number;
  readonly duplicates: number;
  readonly firstRejection?: { readonly index: number; readonly id: string; readonly kind: EventKind; readonly reason: string };
  readonly effectsEmitted: Readonly<Record<string, number>>;
  readonly finalPendingEffects: readonly string[];
  readonly fuelUsed: number;
  readonly fuelInitial: number;
  readonly computeSpent: number;
  readonly endReason: HaltReason | undefined;
  readonly elapsedMs: number;
  readonly msPerEvent: number;
  readonly stepMs: number;
  readonly clauses: {
    readonly cadence: string;
    readonly checkFirst: number;
    readonly checkEvery: number;
    readonly stateChecks: number;
    readonly transitionChecks: number;
    /** Per event kind, how many of its events had their transition clauses checked. */
    readonly transitionChecksByKind: Readonly<Record<string, number>>;
    readonly finalStateChecked: boolean;
    readonly violations: readonly { readonly index: number; readonly id: string; readonly kind: EventKind; readonly violations: readonly Violation[] }[];
    readonly ms: number;
  };
  /** About eight windows of the run, each with the reducer's and the clause checks' measured cost. */
  readonly cost: readonly CostWindow[];
  readonly oracle: {
    readonly run: boolean;
    readonly compared: string;
    readonly ok?: boolean;
    readonly eventsCompared?: number;
    readonly counts?: CompareResult["counts"];
    readonly first?: EventReport;
    readonly ms?: number;
  };
  readonly stall?: { readonly index: number; readonly active: number };
  /** Every flaw the run surfaced: a rejection, a violation, a stall, an oracle disagreement, an unexpected effect, a dishonest end. Empty in an honest run. */
  readonly findings: readonly string[];
};

export type StressResult = { readonly events: Event[]; readonly final: State; readonly report: StressReport };

// ------------------------------------------------------------------ the world's fixed numbers

const DEADLINE = 1_000_000; // absolute; a level-L orchestrator gets DEADLINE − L, its executors one less
const OWN = 2; // an orchestrator's own escrow beyond its children's
const EXEC = 2; // an executor's envelope
const ACTUAL = 1; // every attempt reports this much compute
const RESERVE = 5;
const P = { id: "p:root", v: 1 } as const;
const I = { id: "i:root", v: 1 } as const;
const CTL = { kind: "controller" } as const;

type Orch = { readonly tag: string; readonly level: number; readonly dag: DagId };
const execTag = (o: Orch): string => (o.tag === "" ? "r" : o.tag);
const orchId = (tag: string): AgentId => (tag === "" ? "ag:neon" : `ag:o${tag}`);
const childTag = (o: Orch, j: number): string => (o.tag === "" ? `${j}` : `${o.tag}.${j}`);
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

class Abort extends Error {}

export function runStress(opts: Partial<StressOptions> = {}): StressResult {
  const o: StressOptions = { ...STRESS_DEFAULTS, ...opts };
  const t0 = performance.now();
  const envelope = (level: number): number => OWN + o.leaves * EXEC + (level < o.depth ? o.fanout * envelope(level + 1) : 0);
  const rootEnvelope = envelope(0);

  let state = initialState();
  const events: Event[] = [];
  const findings: string[] = [];
  const violations: StressReport["clauses"]["violations"][number][] = [];
  const perEvent: Sample[] = [];
  const transitionChecksByKind: Record<string, number> = {};
  let firstRejection: StressReport["firstRejection"];
  let stepMs = 0, clauseMs = 0, stateChecks = 0, transitionChecks = 0;
  let peakRunnable = 0, peakWaiting = 0, peakQueued = 0, slotDeferrals = 0;
  let stall: StressReport["stall"];
  let finalStateChecked = false;
  const orchs = new Map<AgentId, Orch>([["ag:neon", { tag: "", level: 0, dag: "dag:root" }]]);

  /** Peaks over every state the run produces; returns the number of agents. */
  const observe = (s: State): number => {
    peakRunnable = Math.max(peakRunnable, s.slots.holders.length);
    let waiting = 0, queued = 0, agents = 0;
    for (const a of Object.values(s.agents)) { agents++; if (a.status === "waiting") waiting++; else if (a.status === "queued") queued++; }
    peakWaiting = Math.max(peakWaiting, waiting);
    peakQueued = Math.max(peakQueued, queued);
    return agents;
  };

  const check = (prev: State, next: State, e: Event, index: number, final: boolean): void => {
    const doState = final || index < o.checkFirst || index % o.checkEvery === 0;
    const doTransition = doState || o.transitionsEveryEvent;
    if (!doState && !doTransition) return;
    const v: Violation[] = [];
    const sample = perEvent[index]!;
    if (doState) { const a = performance.now(); v.push(...invariantViolations(next)); sample.stateMs = performance.now() - a; stateChecks++; }
    if (doTransition) {
      const a = performance.now();
      v.push(...transitionViolations(prev, next));
      sample.transitionMs = performance.now() - a;
      transitionChecks++;
      transitionChecksByKind[e.kind] = (transitionChecksByKind[e.kind] ?? 0) + 1;
    }
    clauseMs += (sample.stateMs ?? 0) + (sample.transitionMs ?? 0);
    if (final) finalStateChecked = true;
    if (v.length > 0) {
      violations.push({ index, id: e.id, kind: e.kind, violations: v });
      findings.push(`${e.id} (${e.kind}) violates ${[...new Set(v.map((x) => x.clause))].join(", ")}: ${v[0]!.at}`);
    }
  };

  /** Send one event to the real reducer; any disposition but accepted stops the world (an honest run rejects nothing). */
  const send = <K extends EventKind>(kind: K, actor: EventOf<K>["actor"], payload: EventOf<K>["payload"], final = false): void => {
    const index = events.length;
    const e = { id: `ev:s10-${String(index).padStart(5, "0")}`, at: index, kind, actor, payload } as unknown as Event;
    const prev = state;
    const a = performance.now();
    const r = step(prev, e);
    const ms = performance.now() - a;
    stepMs += ms;
    state = r.state;
    events.push(e);
    perEvent.push({ agents: observe(state), stepMs: ms, stateMs: undefined, transitionMs: undefined });
    const d = state.log[state.log.length - 1]!.disposition;
    check(prev, state, e, index, final || d.kind !== "accepted");
    if (d.kind !== "accepted") {
      const reason = d.kind === "rejected" ? d.rejection.reason : "duplicate";
      firstRejection = { index, id: e.id, kind, reason };
      findings.push(`${e.id} (${kind}) was refused: ${reason}`);
      if (!final) throw new Abort();
    }
  };

  // ---------------------------------------------------------------- payload builders

  const stampOf = (agent: AgentId) => ({ kind: "agent", agent, role: "orchestrator" }) as const;
  const agentActor = (agent: AgentId): Actor => ({ kind: "agent", agent, epoch: state.agents[agent]!.epoch });
  const deadlineOf = (level: number): number => DEADLINE - level;

  const node = (id: NodeId, sheet: SheetId, deadline: number): DagNode => ({
    id, idea: I, target: { output: "artifact", allowedWrites: [] }, prerequisites: [], results: sheet, contract: { id: sheet, v: 1 }, budget: { compute: 1, deadline },
  });
  const nodesFor = (level: number, sheetOf: (n: NodeId) => SheetId, deadline: number): DagNode[] => [
    ...(level < o.depth ? range(o.fanout).map((j) => `n:d${j}` as NodeId) : []),
    ...range(o.leaves).map((k) => `n:e${k}` as NodeId),
  ].map((n) => node(n, sheetOf(n), deadline));

  /** The new logical DAG of orchestrator `child`, proposed by its parent `by`. */
  const newDag = (by: AgentId, child: Orch): EventOf<"proposePlan">["payload"] => {
    const t = `o${child.tag}`;
    const authoredBy = stampOf(by);
    const deadline = deadlineOf(child.level);
    const nodes = nodesFor(child.level, (n) => `sheet:${t}.${n.slice(2)}`, deadline);
    const sheet = (id: SheetId, n?: NodeId): ResultsArtifact => ({
      id, v: 1, kind: "results", realizes: I, represents: [], dependsOn: [], fidelity: "tok:s10-sheet", authoredBy,
      content: { scope: n === undefined ? { dag: child.dag } : { dag: child.dag, node: n }, criteria: [], slots: [SLOT.human], evidence: [] },
    });
    const dag: DagArtifact = {
      id: child.dag, v: 1, kind: "dag", realizes: I, represents: [{ kind: "idea", ref: I }], dependsOn: [], fidelity: "tok:s10-plan", authoredBy,
      content: { targetSpec: { id: "spec:root", v: 1 }, workspace: `ws:${t}`, results: `sheet:${t}`, budget: { compute: nodes.length, deadline }, nodes, checkpoints: [] },
    };
    const workspace: WorkspaceArtifact = {
      id: `ws:${t}`, v: 1, kind: "workspace", realizes: I, represents: [], dependsOn: [], fidelity: "tok:s10-ws", authoredBy, content: { location: "tok:s10-ws", head: "ss:0" },
    };
    return { dag, results: [sheet(`sheet:${t}`), ...nodes.map((n) => sheet(n.results, n.id))], workspace, evidence: [], reason: "complexity" };
  };

  /** One revision of `self`'s own DAG in which each delegating node names its child DAG; every node keeps its sheet and contract. */
  const delegate = (me: AgentId, self: Orch, kids: readonly Orch[]): EventOf<"proposePlan">["payload"] => {
    const cur = state.artifacts.dag[self.dag]!.at(-1)!;
    const childOf = new Map(kids.map((k, j) => [`n:d${j}`, k.dag]));
    const next: DagArtifact = {
      ...cur, v: cur.v + 1, previous: { id: cur.id, v: cur.v }, authoredBy: stampOf(me),
      content: { ...cur.content, nodes: cur.content.nodes.map((n) => { const c = childOf.get(n.id); return c === undefined ? n : { ...n, childDag: c }; }) },
    };
    return { dag: next, results: [], evidence: [], reason: "complexity" };
  };

  const spawn = (me: AgentId, child: AgentId, role: "orchestrator" | "executor", dag: DagId, n: NodeId, env: number, deadline: number, res: `rs:${string}`): void => {
    const cur = state.artifacts.dag[dag]!.at(-1)!;
    const contract: Ref<SheetId> = cur.content.nodes.find((x) => x.id === n)!.contract;
    send("requestSpawn", agentActor(me) as EventOf<"requestSpawn">["actor"], {
      child, role, assignment: { dag: { id: dag, v: cur.v }, node: n, problem: P, idea: I, contract },
      reservation: res, purpose: "work", envelope: env, deadline, inputRefs: [], baseSnapshot: "ss:0",
    });
  };

  const ret = (agent: AgentId): void => {
    const a = state.agents[agent]!;
    send("submitReturn", agentActor(agent) as EventOf<"submitReturn">["actor"], {
      reservation: a.reservation, attempt: `at:${agent.slice(3)}`, outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: ACTUAL, judgments: [],
    });
  };

  /** An orchestrator's first turn: plan its children's DAGs, revise its own, spawn, yield. */
  const firstTurn = (me: AgentId, self: Orch): void => {
    const kids: Orch[] = self.level < o.depth ? range(o.fanout).map((j) => { const tag = childTag(self, j); return { tag, level: self.level + 1, dag: `dag:o${tag}` as DagId }; }) : [];
    for (const k of kids) send("proposePlan", agentActor(me) as EventOf<"proposePlan">["actor"], newDag(me, k));
    if (kids.length > 0) send("proposePlan", agentActor(me) as EventOf<"proposePlan">["actor"], delegate(me, self, kids));
    kids.forEach((k, j) => {
      const id = orchId(k.tag);
      orchs.set(id, k);
      spawn(me, id, "orchestrator", self.dag, `n:d${j}`, envelope(k.level), deadlineOf(k.level), `rs:o${k.tag}`);
    });
    for (const k of range(o.leaves)) spawn(me, `ag:x${execTag(self)}-${k}`, "executor", self.dag, `n:e${k}`, EXEC, deadlineOf(self.level) - 1, `rs:x${execTag(self)}-${k}`);
    send("yield", agentActor(me) as EventOf<"yield">["actor"], { awaiting: "children" });
  };

  const turn = (agent: AgentId): void => {
    const a = state.agents[agent]!;
    if (a.role !== "orchestrator") return ret(agent);
    if (a.children.length === 0) return firstTurn(agent, orchs.get(agent)!);
    if (a.children.some((k) => isActive(state, k))) return send("yield", agentActor(agent) as EventOf<"yield">["actor"], { awaiting: "children" });
    ret(agent);
  };

  // ---------------------------------------------------------------- the controller

  const settleable = (s: State): AgentId[] => Object.values(s.agents).filter((a) =>
    (a.status === "returned" || a.status === "cancelled") && s.reservations[a.reservation]?.state === "open" &&
    a.children.every((k) => s.reservations[s.agents[k]!.reservation]?.state === "settled")).map((a) => a.id);

  const ready = (s: State): AgentId[] => {
    const woken: AgentId[] = [];
    for (const fx of s.pendingEffects) {
      if (fx.kind !== "wake" || woken.includes(fx.agent)) continue;
      const a = s.agents[fx.agent]!;
      if (a.status === "waiting" && !a.children.some((k) => isActive(s, k))) woken.push(a.id);
    }
    return [...woken, ...Object.values(s.agents).filter((a) => a.status === "queued").map((a) => a.id)];
  };

  try {
    const seed = buildSeed({
      params: { initial: rootEnvelope + RESERVE + 100, reserve: RESERVE, rootEnvelope, fuel: 1_000_000_000, slots: o.capacity, deadline: DEADLINE, maxRetries: 2, maxDepth: o.depth + 3, reviewReserveMin: RESERVE },
      nodes: [
        ...(o.depth > 0 ? range(o.fanout).map((j) => ({ id: `n:d${j}` as NodeId, slots: [SLOT.human], compute: 1 })) : []),
        ...range(o.leaves).map((k) => ({ id: `n:e${k}` as NodeId, slots: [SLOT.human], compute: 1 })),
      ],
    }, "ev:s10-00000");
    send("seed", seed.actor, seed.payload);
    for (;;) {
      let sent = false;
      for (const id of settleable(state)) { send("settle", CTL, { reservation: state.agents[id]!.reservation }); sent = true; }
      const queue = ready(state);
      while (queue.length > 0 && state.slots.holders.length < state.slots.capacity) { send("dispatch", CTL, { agent: queue.shift()! }); sent = true; }
      if (queue.length > 0) slotDeferrals++;
      const fx = state.pendingEffects.find((x): x is Extract<Effect, { kind: "dispatchTurn" }> => x.kind === "dispatchTurn");
      if (fx) { turn(fx.agent); sent = true; }
      if (sent) continue;
      const active = Object.values(state.agents).filter((a) => isActive(state, a.id)).length;
      if (active > 0) { stall = { index: events.length, active }; findings.push(`stall: no event to send with ${active} active actors`); break; }
      send("halt", CTL, { reason: "no_legal_action" }, true);
      break;
    }
  } catch (err) {
    if (!(err instanceof Abort)) throw err;
  }
  const final = state;
  if (!finalStateChecked && events.length > 0) {
    // a stall ends without a halt event: the final state still gets its clauses (the transition into it was checked on cadence)
    const v = invariantViolations(final);
    stateChecks++;
    finalStateChecked = true;
    if (v.length > 0) { violations.push({ index: events.length - 1, id: events.at(-1)!.id, kind: events.at(-1)!.kind, violations: v }); findings.push(`final state violates ${[...new Set(v.map((x) => x.clause))].join(", ")}`); }
  }

  // ---------------------------------------------------------------- the oracle and the report, read off the reducer's states

  let oracle: StressReport["oracle"] = { run: false, compared: "not run" };
  if (o.oracle) {
    const a = performance.now();
    const r = compareWithOracle(step, events, { projections: "end" });
    const ms = performance.now() - a;
    oracle = {
      run: true, ok: r.ok, eventsCompared: r.events, counts: r.counts, ms, ...(r.first !== undefined ? { first: r.first } : {}),
      compared: "every event's disposition (accept, or reject with the exact reason, or duplicate) and its fuel charge, then after the last event the six projections (control, budget with conservation, ownership, actor tree, authority, workspace heads)",
    };
    if (!r.ok) findings.push(`oracle disagrees: ${r.first?.id} (${r.first?.kind}) ${r.first?.outcome}: ${r.first?.detail ?? `${r.first?.predicted} vs ${r.first?.observed}`}`);
  }

  const agents = Object.values(final.agents);
  const depthOf = (id: AgentId): number => { let d = 0; for (let p = final.agents[id]?.parent; p !== undefined; p = final.agents[p]?.parent) d++; return d; };
  const effectsEmitted: Record<string, number> = {};
  let accepted = 0, rejected = 0, duplicates = 0;
  for (const x of final.log) {
    if (x.disposition.kind === "accepted") accepted++; else if (x.disposition.kind === "rejected") rejected++; else duplicates++;
    for (const fx of x.effects) effectsEmitted[fx.kind] = (effectsEmitted[fx.kind] ?? 0) + 1;
  }
  const finalPendingEffects = final.pendingEffects.map((x) => x.kind);
  if (finalPendingEffects.some((k) => k !== "halted")) findings.push(`effects still pending at the end: ${finalPendingEffects.filter((k) => k !== "halted").join(", ")}`);
  for (const k of Object.keys(effectsEmitted)) if (!["dispatchTurn", "wake", "halted"].includes(k)) findings.push(`unexpected effect kind emitted: ${k} ×${effectsEmitted[k]}`);
  if (final.halt !== "no_legal_action") findings.push(`the run ended ${final.halt === undefined ? "without a halt" : `with halt ${final.halt}`}, not no_legal_action`);
  const frames = agents.length;
  if (frames !== framesOf(o) && firstRejection === undefined && stall === undefined) findings.push(`frames ${frames} differ from the shape's ${framesOf(o)}`);
  const elapsedMs = performance.now() - t0;

  return {
    events, final,
    report: {
      shape: { depth: o.depth, fanout: o.fanout, leaves: o.leaves, expectedFrames: framesOf(o) },
      frames, orchestrators: agents.filter((a) => a.role === "orchestrator").length, executors: agents.filter((a) => a.role === "executor").length,
      maxDelegationDepth: Math.max(0, ...agents.map((a) => depthOf(a.id))),
      slotCapacity: final.slots.capacity, peakRunnable, slotDeferrals, peakWaiting, peakQueued,
      dagsCreated: Object.keys(final.artifacts.dag).length - 1,
      dagRevisions: Object.values(final.artifacts.dag).reduce((s, vs) => s + vs.length - 1, 0),
      events: final.log.length, accepted, rejected, duplicates, ...(firstRejection !== undefined ? { firstRejection } : {}),
      effectsEmitted, finalPendingEffects,
      fuelUsed: final.fuel.initial - final.fuel.remaining, fuelInitial: final.fuel.initial, computeSpent: final.budget.spent,
      endReason: final.halt, elapsedMs, msPerEvent: elapsedMs / Math.max(1, events.length), stepMs,
      clauses: {
        cadence: `state clauses on every event for the first ${o.checkFirst} events, then on every ${o.checkEvery}-th event (index ≡ 0 mod ${o.checkEvery}), and on the final state; transition clauses ${o.transitionsEveryEvent ? "on every event" : "on the same events"}`,
        checkFirst: o.checkFirst, checkEvery: o.checkEvery, stateChecks, transitionChecks, transitionChecksByKind, finalStateChecked, violations, ms: clauseMs,
      },
      cost: costCurve(perEvent),
      oracle, ...(stall !== undefined ? { stall } : {}), findings,
    },
  };
}

const ACTIVE = new Set(["queued", "running", "waiting"]);
const isActive = (s: State, id: AgentId): boolean => ACTIVE.has(s.agents[id]?.status ?? "closed");

type Sample = { readonly agents: number; readonly stepMs: number; stateMs: number | undefined; transitionMs: number | undefined };

/** The measured cost in about eight windows of the run: ms per event for the reducer, ms per check for the clauses. */
function costCurve(samples: readonly Sample[]): CostWindow[] {
  const width = Math.max(1, Math.ceil(samples.length / 8));
  const mean = (xs: readonly number[]): number => (xs.length === 0 ? 0 : xs.reduce((s, x) => s + x, 0) / xs.length);
  const out: CostWindow[] = [];
  for (let from = 0; from < samples.length; from += width) {
    const w = samples.slice(from, from + width);
    const st = w.flatMap((x) => (x.stateMs === undefined ? [] : [x.stateMs]));
    const tr = w.flatMap((x) => (x.transitionMs === undefined ? [] : [x.transitionMs]));
    out.push({
      fromEvent: from, toEvent: from + w.length - 1, agents: w.at(-1)!.agents, stepMsPerEvent: mean(w.map((x) => x.stepMs)),
      checks: Math.max(st.length, tr.length), stateMsPerCheck: mean(st), transitionMsPerCheck: mean(tr),
    });
  }
  return out;
}

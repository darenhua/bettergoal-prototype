// The virtual event driver. It owns the virtual clock, the deadline, the bounded turns and the
// pending-effect tokens; it consumes the effects a step emits and produces events. The reducer is injected
// (contract/step.ts) and never imported. Everything outside the reducer is mocked here: the three adapters
// (sim/adapters.ts), the external verifier, the human fixture and the controller shell.
//
// Loop: (1) the controller shell acts on what the state shows (dispatch queued actors into free slots,
// settle returned actors, try integrate or commit once the evidence for a node changed); (2) the earliest
// due pending-effect token is answered (a turn, an ack, a verifier run, a cooperative cancel); (3) with
// nothing due, virtual time jumps to the next deadline with a `tick`; (4) with nothing left the driver ends the run
// with the strongest honest halt it can, else the root's `cancelled`.

import type { Agent, DagNode, Effect, Event, HaltReason, Judgment, State, Step } from "../contract/index.js";
import { blankState } from "../tests/oracle/compare.js";
import type { Perturbation } from "./adapters.js";
import { adapterFor, hostile } from "./adapters.js";
import { type Rng, makeRng } from "./prng.js";
import type { Adapter, TurnRequest, TurnReturn } from "./protocol.js";
import { humanJudgment, paramsFor, seedEvent, testJudgment, verifierActor } from "./world.js";

export type DriverOptions = {
  readonly seed: number;
  readonly maxEvents?: number;
  /** Bounded turns: an agent given more dispatchTurns than this is failed by the controller. */
  readonly maxTurnsPerAgent?: number;
  /** Probability that a dispatched agent never answers (its deadline then cancels it). */
  readonly hangRate?: number;
  /** Probability that a turn is perturbed by the hostile wrapper. 0 = honest world. */
  readonly hostility?: number;
  /** Probability the verifier mock rejects (else accepts). */
  readonly verifierRejectRate?: number;
  /** Max virtual latency of an effect, in clock units. */
  readonly maxLatency?: number;
  /**
   * A starting state. An unseeded one gets the seed event first. A SEEDED one is a restart: the log was folded into this state, the seed is not
   * resent, every effect still in `pendingEffects` is a token the shell resumes, and new event IDs and minted IDs use `namespace`.
   */
  readonly initial?: State;
  /** Stop after `maxEvents` events without the honest ending, as a killed process would: the folded log is then the restart's only input. */
  readonly crash?: boolean;
  /** Prefix for the IDs a restarted driver mints, so they cannot collide with the first incarnation's (default: none). */
  readonly namespace?: string;
  /** Called with every turn the driver runs, for protocol conformance checks. */
  readonly observe?: (req: TurnRequest, ret: TurnReturn) => void;
};

export type RunResult = {
  readonly events: readonly Event[];
  readonly final: State;
  readonly halt: HaltReason | undefined;
  /** `stalled`: the run ended by the root's `cancelled`, the last resort, instead of an honest halt. */
  readonly stalled: boolean;
  readonly turns: Readonly<Record<string, number>>;
  readonly rejections: Readonly<Record<string, number>>;
  readonly perturbations: Readonly<Record<string, number>>;
  readonly dispositions: { accepted: number; rejected: number; duplicate: number };
};

const ACTIVE = ["queued", "running", "waiting"];
const active = (a: Agent): boolean => ACTIVE.includes(a.status);

export function runDriver(step: Step, opts: DriverOptions): RunResult {
  const rng: Rng = makeRng(opts.seed);
  const params = paramsFor(rng);
  const maxEvents = opts.maxEvents ?? 300;
  const maxTurns = opts.maxTurnsPerAgent ?? 6;
  const hang = opts.hangRate ?? 0;
  const hostility = opts.hostility ?? 0;
  const latency = opts.maxLatency ?? 3;
  const turns: Record<string, number> = {};
  const rejections: Record<string, number> = {};
  const perturbations: Record<string, number> = {};
  const disp = { accepted: 0, rejected: 0, duplicate: 0 };
  const events: Event[] = [];
  const due = new Map<string, number>(); // pending-effect token → virtual due time
  const handled = new Set<string>();
  const counters: Record<string, number> = {};
  const adapters = (role: Agent["role"]): Adapter => (hostility > 0 ? hostile(adapterFor(role), hostility, (p: Perturbation) => { perturbations[p] = (perturbations[p] ?? 0) + 1; }) : adapterFor(role));
  const attempted = new Set<string>(); // controller's integrate/commit tries, keyed by evidence

  let state = opts.initial ?? blankState();
  let clock = state.clock;
  let seq = 0;
  // a restart resumes the effect tokens the folded state still holds (their virtual due time restarts at the clock)
  for (const fx of state.pendingEffects) due.set(fx.id, clock);

  const ns = opts.namespace ?? "";
  const fresh = (prefix: string): string => {
    counters[prefix] = (counters[prefix] ?? 0) + 1;
    return `${prefix}:d${ns}${counters[prefix]}`;
  };

  const send = (kind: string, actor: unknown, payload: unknown, opt: { id?: string; at?: number } = {}): { accepted: boolean } => {
    const at = Math.max(opt.at ?? clock, state.clock);
    clock = Math.max(clock, at);
    const e = { id: opt.id ?? `ev:d${ns}${++seq}`, at, kind, actor, payload } as unknown as Event;
    events.push(e);
    const r = step(state, e);
    state = r.state;
    const entry = state.log[state.log.length - 1];
    const d = entry?.disposition;
    if (d?.kind === "accepted") disp.accepted++;
    else if (d?.kind === "duplicate") disp.duplicate++;
    else if (d?.kind === "rejected") { disp.rejected++; rejections[d.rejection.reason] = (rejections[d.rejection.reason] ?? 0) + 1; }
    for (const fx of r.effects) if (!due.has(fx.id)) due.set(fx.id, clock + rng.int(0, latency));
    return { accepted: d?.kind === "accepted" };
  };

  const pending = (): Effect[] => state.pendingEffects.filter((e) => e.kind !== "halted");
  const agents = (): Agent[] => Object.values(state.agents) as Agent[];
  const agent = (id: string): Agent | undefined => (state.agents as Record<string, Agent | undefined>)[id];
  const res = (id: string) => (state.reservations as Record<string, Agent extends never ? never : { held: number; state: string; deadline: number; purpose: string } | undefined>)[id];

  // ------------------------------------------------------------ adapter turns
  const runTurn = (a: Agent, reason: TurnRequest["reason"]): void => {
    turns[a.id] = (turns[a.id] ?? 0) + 1;
    if (turns[a.id]! > maxTurns) {
      send("fail", { kind: "controller" }, { reservation: a.reservation, failure: "timeout" });
      return;
    }
    if (rng.chance(hang)) return; // the agent never answers; its deadline will cancel it
    const inbox = (state.mailboxes[a.id] ?? []).filter((m) => m.kind !== "steer");
    const req: TurnRequest = { agent: a.id, role: a.role, epoch: a.epoch, reservation: a.reservation, now: clock, reason, inbox, state, fresh };
    const t = adapters(a.role).turn(req, rng.fork(`turn:${a.id}:${turns[a.id]}`));
    opts.observe?.(req, t);
    const sentIds: string[] = [];
    for (const p of t.proposals) {
      const cur = agent(a.id);
      const epoch = Math.max(0, (cur?.epoch ?? a.epoch) + (p.epochDelta ?? 0));
      const id = p.replayOf !== undefined ? sentIds[sentIds.length - 1] : undefined;
      send(p.kind, { kind: "agent", agent: a.id, epoch }, p.payload, id !== undefined ? { id } : {});
      sentIds.push(events[events.length - 1]!.id);
    }
  };

  // ------------------------------------------------------------ effect tokens
  const answer = (fx: Effect): void => {
    handled.add(fx.id);
    clock = Math.max(clock, due.get(fx.id) ?? clock);
    switch (fx.kind) {
      case "dispatchTurn": { const a = agent(fx.agent); if (a !== undefined && a.status === "running") runTurn(a, "dispatch"); return; }
      case "deliver": { const a = agent(fx.agent); if (a !== undefined && active(a)) send("ackSteering", { kind: "agent", agent: a.id, epoch: a.epoch }, { message: fx.message }); return; }
      case "wake": { const a = agent(fx.agent); if (a !== undefined && a.status === "waiting") send("dispatch", { kind: "controller" }, { agent: a.id }); return; }
      case "cancelActor": {
        const a = agent(fx.agent);
        if (a !== undefined && a.status === "running" && !rng.chance(hang)) {
          const r = res(a.reservation);
          send("submitReturn", { kind: "agent", agent: a.id, epoch: a.epoch }, { reservation: a.reservation, attempt: fresh("at"), outcome: "cancelled", outputRefs: [], observations: [], artifacts: [], actual: Math.min(r?.held ?? 0, 1), judgments: [] });
        }
        // v3.4 (D095): a waiting actor authors nothing, and its deadline may have passed, so it cannot be dispatched to return; the shell fails its reservation
        else if (a !== undefined && a.status === "waiting" && !rng.chance(hang)) send("fail", { kind: "controller" }, { reservation: a.reservation, failure: "timeout" });
        return;
      }
      case "runVerifier": {
        const verdict = rng.chance(opts.verifierRejectRate ?? 0.1) ? "reject" : "accept";
        const sheetV = fx.contract;
        const ev = Object.values(state.attempts).filter((x) => x.node.node === (fx.subject.kind === "node" ? fx.subject.node : "") && x.outcome === "completed").flatMap((x) => x.outputRefs);
        // the test run judges the node's current candidate: its latest completed work attempt under this contract (v3.4, D094)
        const cand = Object.values(state.attempts).filter((x) => fx.subject.kind === "node" && x.node.node === fx.subject.node && x.node.dag.id === fx.subject.dag.id && x.contract.id === sheetV.id && x.contract.v === sheetV.v && x.outcome === "completed" && x.disposition === "work" && state.reservations[x.reservation]?.purpose === "work").at(-1);
        const j: Judgment = testJudgment(fresh("j"), fx.subject, sheetV, fx.slot, verdict, ev.slice(0, 1), cand?.id);
        send("recordJudgment", verifierActor, { judgment: j });
        return;
      }
      case "requestReview": return; // answered by the orchestrator's own turn (raiseQuestion), not by the shell
      case "halted": return;
    }
  };

  // ------------------------------------------------------------ the controller shell
  const nodeKey = (dag: { id: string; v: number }, node: string): string => `${dag.id}@${dag.v}/${node}`;

  const controllerPass = (): boolean => {
    let acted = false;
    // settle returned and cancelled actors whose children are settled
    for (const a of agents().sort((x, y) => (x.id < y.id ? -1 : 1))) {
      if ((a.status === "returned" || a.status === "cancelled") && res(a.reservation)?.state === "open") {
        if (send("settle", { kind: "controller" }, { reservation: a.reservation }).accepted) acted = true;
      }
    }
    // dispatch queued actors into free slots
    for (const a of agents().sort((x, y) => (x.id < y.id ? -1 : 1))) {
      if (a.status === "queued" && state.slots.holders.length < state.slots.capacity) {
        if (send("dispatch", { kind: "controller" }, { agent: a.id }).accepted) acted = true;
      }
    }
    // try to integrate or commit a node once its evidence changed
    for (const dagId of Object.keys(state.artifacts.dag)) {
      const versions = state.artifacts.dag[dagId as `dag:${string}`]!;
      const dag = versions[versions.length - 1]!;
      for (const n of dag.content.nodes as readonly DagNode[]) {
        const key = nodeKey({ id: dag.id, v: dag.v }, n.id);
        const st = (state.standing as Record<string, { tier: string; invalid?: unknown } | undefined>)[`node:${key}`];
        if (st?.tier === "accepted" || st?.invalid !== undefined) continue;
        const done = Object.values(state.attempts).filter((x) => x.node.node === n.id && x.node.dag.id === dag.id && x.node.dag.v === dag.v && x.outcome === "completed" && x.disposition === "work" && state.reservations[x.reservation]?.purpose === "work");
        if (done.length === 0) continue;
        const nJ = Object.values(state.judgments).filter((j) => j.subject.kind === "node" && j.subject.node === n.id).length;
        const tag = `${key}#${nJ}#${done.length}`;
        if (attempted.has(tag) || pending().some((p) => p.kind === "runVerifier" && p.subject.kind === "node" && p.subject.node === n.id)) continue;
        attempted.add(tag);
        const ev = n.target.allowedWrites.length > 0
          ? send("integrate", { kind: "controller" }, { integration: fresh("ig"), workspace: dag.content.workspace, node: { dag: { id: dag.id, v: dag.v }, node: n.id }, attempt: done[done.length - 1]!.id, sheet: n.results })
          : send("commit", { kind: "controller" }, { subject: { kind: "node", dag: { id: dag.id, v: dag.v }, node: n.id }, sheet: n.results });
        if (ev.accepted) acted = true;
      }
    }
    return acted;
  };

  // ------------------------------------------------------------ the human fixture and the ending
  const rootAccepted = (): boolean => {
    const dagId = Object.keys(state.artifacts.dag)[0] as `dag:${string}`;
    const v = state.artifacts.dag[dagId]!.length;
    const st = (state.standing as Record<string, { tier: string; invalid?: unknown } | undefined>)[`artifact:${dagId}@${v}`];
    return st?.tier === "accepted" && st.invalid === undefined;
  };

  const humanJudgesRoot = (): boolean => {
    const dagId = Object.keys(state.artifacts.dag)[0] as `dag:${string}`;
    const versions = state.artifacts.dag[dagId]!;
    const dag = versions[versions.length - 1]!;
    const subject = { kind: "artifact", ref: { id: dag.id, v: dag.v } } as const;
    if (Object.values(state.judgments).some((j) => j.subject.kind === "artifact" && j.subject.ref.id === dag.id && j.assessor.kind === "external" && j.assessor.source === "human")) return false;
    const wsv = state.artifacts.workspace[dag.content.workspace]!.length;
    if (wsv < 2) return false; // nothing was integrated: no independent evidence to cite
    const j = humanJudgment(fresh("j"), subject, { id: dag.content.results, v: 1 }, "slot:human", "accept", [{ id: dag.content.workspace, v: wsv }]);
    send("recordJudgment", { kind: "root" }, { judgment: j });
    send("commit", { kind: "controller" }, { subject, sheet: dag.content.results });
    return true;
  };

  const finish = (): { stalled: boolean } => {
    if (state.halt !== undefined) return { stalled: false };
    const tries: HaltReason[] = ["root_accepted", "blocked_on_human", "no_legal_action", "deadline"];
    for (const reason of tries) {
      if (reason === "deadline") {
        const dagId = Object.keys(state.artifacts.dag)[0] as `dag:${string}`;
        const dl = state.artifacts.dag[dagId]![0]!.content.budget.deadline;
        if (state.clock < dl) send("tick", { kind: "clock" }, { to: dl }, { at: dl });
      }
      if (send("halt", { kind: "controller" }, { reason }).accepted) return { stalled: false };
    }
    send("halt", { kind: "root" }, { reason: "cancelled" });
    return { stalled: true };
  };

  // ------------------------------------------------------------ run
  if (!state.seeded) send("seed", { kind: "root" }, seedEvent(params).payload, { id: "ev:d0", at: 0 });
  let stalled = false;
  for (let guard = 0; guard < maxEvents * 4 && events.length < maxEvents && state.halt === undefined; guard++) {
    let progressed = controllerPass();
    const next = pending().filter((e) => !handled.has(e.id)).sort((a, b) => ((due.get(a.id) ?? 0) - (due.get(b.id) ?? 0)) || (a.id < b.id ? -1 : 1))[0];
    if (next !== undefined) { answer(next); progressed = true; }
    if (progressed) continue;
    if (humanJudgesRoot()) continue;
    if (rootAccepted()) break;
    const live = agents().filter(active);
    if (live.length > 0) {
      const deadline = Math.min(...live.map((a) => res(a.reservation)?.deadline ?? Infinity));
      if (Number.isFinite(deadline) && deadline + 1 > state.clock) { send("tick", { kind: "clock" }, { to: deadline + 1 }, { at: deadline + 1 }); continue; }
    }
    break;
  }
  if (state.halt === undefined && opts.crash !== true) stalled = finish().stalled;
  return { events, final: state, halt: state.halt, stalled, turns, rejections, perturbations, dispositions: disp };
}

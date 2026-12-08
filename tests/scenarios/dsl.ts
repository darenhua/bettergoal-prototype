// The scenario DSL. A scenario is a script of events sent to the REAL reducer through `Run`, which after every event
//   - checks the disposition the script expects (accepted by default, else the exact rejection reason),
//   - runs the state clauses, the transition clauses and the "a commit accepts only its own subject" rule,
//   - lets observers sample the state (coverage).
// `runScenario` then folds the same event list through the independent oracle (strict nested-schema mode, projections after
// every event), evaluates G01 and G02, and reports whether the designated terminal outcome was reached.
// `runNegative` replays a script with named judgment events removed and checks the gate event is refused for the right reason.
// Only scripts/ writes evidence: this module never touches the disk.

import type {
  Actor, AgentId, Event, EventKind, EventOf, GoalViolation, Judgment, NodeId, Ref, RejectionReason, Role, SeedEvent, SheetId, Snapshot, State,
  StepResult, Subject, TerminalOutcome, Violation, World,
} from "../../contract/index.js";
import { g01, g02, reached } from "../../contract/scenario.js";
import { initialState, step } from "../../core/step.js";
import { stepViolations } from "../core-harness.js";
import { type CompareResult, compareWithOracle } from "../oracle/compare.js";
import { KEY } from "./seed.js";
import { humanJudgment, testJudgment, verifierActor } from "../../sim/world.js";

export type Disposition = "accepted" | "duplicate" | RejectionReason;
export type Sent = { readonly event: Event; readonly result: StepResult | undefined; readonly disposition: Disposition | "skipped" };
export type SendOpts = { readonly expect?: Disposition; readonly mark?: string; readonly at?: number; readonly id?: `ev:${string}` };

export const CTL: Actor = { kind: "controller" };
export const ROOT: Actor = { kind: "root" };
export const CLOCK: Actor = { kind: "clock" };
export const VERIFIER: Actor = verifierActor;
export const A = (agent: AgentId, epoch = 0): Actor => ({ kind: "agent", agent, epoch });
export const stamp = (agent: AgentId, role: Role) => ({ kind: "agent", agent, role }) as const;

export const nodeSubject = (dag: number | Ref<`dag:${string}`>, node: NodeId, dagId: `dag:${string}` = "dag:root"): Subject =>
  ({ kind: "node", dag: typeof dag === "number" ? { id: dagId, v: dag } : dag, node });
export const artifactSubject = (id: Ref["id"], v = 1): Subject => ({ kind: "artifact", ref: { id, v } });

export type ScenarioDef = {
  readonly id: string; // S01 … S09
  readonly variant?: string;
  readonly title: string;
  readonly feasible: boolean;
  readonly designated: TerminalOutcome;
  /**
   * Further subjects the designated path must leave accepted (a conjunction with `designated`). The root DAG aggregate does not depend on
   * its nodes (contract §18), so "root accepted" alone cannot show that a nested path respected its own judgments: these can.
   */
  readonly required?: readonly TerminalOutcome[];
  readonly maxEvents: number;
  /** One paragraph: what the world is and what the expected terminal state is, for the sheet. */
  readonly expected: string;
  readonly seed: () => SeedEvent;
  readonly script: (r: Run) => void;
  /** Causal paths to trace in the sheet: names and the marks of the events on each path, in order. */
  readonly paths?: readonly { readonly name: string; readonly marks: readonly string[] }[];
  /** Skip a required judgment and the gate must refuse: `drop` marks are removed, `gate` mark must be rejected with `reason`. */
  readonly negatives?: readonly Negative[];
};
export type Negative = {
  readonly name: string; readonly drop: readonly string[]; readonly gate: string; readonly reason: RejectionReason;
  /** The gate guards an intermediate state the path re-establishes later, so the final outcome may still be reached (default: it must not be). */
  readonly stillReaches?: true;
  /** A defect-ledger ID: the final outcome is still reached because of a known hole, which the sheet prints beside the row. */
  readonly finding?: string;
};

export type RunOptions = {
  readonly skip?: ReadonlySet<string>;
  readonly lenient?: boolean;
  /** State and transition clauses after every event ("every", the default), every k-th event, or never. */
  readonly check?: "every" | number | "none";
  readonly observe?: (prev: State, next: State, e: Event, run: Run) => void;
};

export type ViolationRecord = { readonly index: number; readonly event: string; readonly kind: EventKind; readonly violations: readonly Violation[] };

export class Run {
  state: State = initialState();
  readonly events: Event[] = [];
  readonly sent: Sent[] = [];
  /** mark → index in `events` of the event it names (skipped events have none). */
  readonly marks: Record<string, number> = {};
  private readonly markSent: Record<string, number> = {};
  readonly violations: ViolationRecord[] = [];
  readonly notes: string[] = [];
  readonly metrics: Record<string, number | string> = {};
  /** Clauses checked: the number of events on which the state and transition predicates ran. */
  checked = 0;
  private t = 0;
  private n = 0;
  private fresh = 0;

  constructor(readonly def: Pick<ScenarioDef, "id" | "variant">, readonly opts: RunOptions = {}) {}

  private prefix(): string { return `${this.def.id.toLowerCase()}${this.def.variant ?? ""}`; }
  /** A fresh ID with this prefix, unique within the run: `j:v1`, `at:d2`. */
  next(prefix: string): string { return `${prefix}${++this.fresh}`; }

  /** Send one event to the real reducer. */
  send<K extends EventKind>(kind: K, actor: Actor, payload: EventOf<K>["payload"], o: SendOpts = {}): Sent {
    const index = this.n++;
    const id = o.id ?? (`ev:${this.prefix()}-${String(index + 1).padStart(3, "0")}` as `ev:${string}`);
    if (o.mark !== undefined) this.markSent[o.mark] = this.sent.length;
    const at = o.at ?? Math.max(this.state.clock, ++this.t);
    this.t = Math.max(this.t, at);
    const event = { id, at, kind, actor, payload } as unknown as Event;
    if (o.mark !== undefined && this.opts.skip?.has(o.mark)) {
      const s: Sent = { event, result: undefined, disposition: "skipped" };
      this.sent.push(s);
      return s;
    }
    const prev = this.state;
    const result = step(prev, event);
    this.state = result.state;
    if (o.mark !== undefined) this.marks[o.mark] = this.events.length;
    this.events.push(event);
    const d = result.state.log[result.state.log.length - 1]!.disposition;
    const disposition: Disposition = d.kind === "rejected" ? d.rejection.reason : d.kind;
    const every = this.opts.check ?? "every";
    if (every === "every" || (typeof every === "number" && this.events.length % every === 0)) {
      this.checked++;
      const v = stepViolations(prev, event, result);
      if (v.length > 0) this.violations.push({ index: this.events.length - 1, event: id, kind, violations: v });
    }
    this.opts.observe?.(prev, result.state, event, this);
    const want = o.expect ?? "accepted";
    const s: Sent = { event, result, disposition };
    this.sent.push(s);
    if (!this.opts.lenient && disposition !== want) {
      throw new Error(`${this.def.id}${this.def.variant ?? ""} event ${id} (${kind}${o.mark ? ` "${o.mark}"` : ""}) expected ${want}, the reducer gave ${disposition}`);
    }
    return s;
  }

  note(text: string): void { this.notes.push(text); }
  measure(name: string, value: number | string): void { this.metrics[name] = value; }
  dispositionOf(mark: string): Disposition | "skipped" | undefined {
    const i = this.markSent[mark];
    return i === undefined ? undefined : this.sent[i]!.disposition;
  }

  // ------------------------------------------------------------ thin wrappers: same events, fewer words
  head(ws: `ws:${string}` = "ws:root"): `ss:${string}` { return this.state.artifacts.workspace[ws]!.at(-1)!.content.head; }
  dagV(dag: `dag:${string}` = "dag:root"): number { return this.state.artifacts.dag[dag]!.length; }

  dispatch(agent: AgentId, o: SendOpts = {}): Sent { return this.send("dispatch", CTL, { agent }, o); }
  settle(reservation: `rs:${string}`, o: SendOpts = {}): Sent { return this.send("settle", CTL, { reservation }, o); }

  spawn(by: AgentId, s: {
    child: AgentId; role: Role; node: NodeId; res: `rs:${string}`; env: number; dag?: Ref<`dag:${string}`> | number; contract?: Ref<SheetId>;
    deadline?: number; inputs?: readonly Ref[]; base?: `ss:${string}`; purpose?: "work" | "review"; reviews?: EventOf<"requestSpawn">["payload"]["reviews"]; epoch?: number;
    problem?: Ref<`p:${string}`>; idea?: Ref<`i:${string}`>;
  }, o: SendOpts = {}): Sent {
    const dag = typeof s.dag === "object" ? s.dag : { id: "dag:root" as const, v: s.dag ?? this.dagV() };
    const contract = s.contract ?? { id: `sheet:${s.node.slice(2)}` as SheetId, v: 1 };
    return this.send("requestSpawn", A(by, s.epoch ?? this.state.agents[by]?.epoch ?? 0), {
      child: s.child, role: s.role,
      assignment: { dag, node: s.node, problem: s.problem ?? { id: "p:root", v: 1 }, idea: s.idea ?? { id: "i:root", v: 1 }, contract },
      ...(s.reviews !== undefined ? { reviews: s.reviews } : {}),
      reservation: s.res, purpose: s.purpose ?? "work", envelope: s.env, deadline: s.deadline ?? 900, inputRefs: s.inputs ?? [], baseSnapshot: s.base ?? this.head(),
    }, o);
  }

  ret(agent: AgentId, s: {
    res: `rs:${string}`; attempt?: `at:${string}`; outcome?: EventOf<"submitReturn">["payload"]["outcome"]; outputs?: readonly Ref[]; obs?: readonly Ref[];
    snapshot?: Snapshot; artifacts?: EventOf<"submitReturn">["payload"]["artifacts"]; actual?: number; judgments?: readonly Judgment[]; epoch?: number;
  }, o: SendOpts = {}): Sent {
    return this.send("submitReturn", A(agent, s.epoch ?? this.state.agents[agent]?.epoch ?? 0), {
      reservation: s.res, attempt: s.attempt ?? (`at:${agent.slice(3)}` as `at:${string}`), outcome: s.outcome ?? "completed",
      outputRefs: s.outputs ?? [], observations: s.obs ?? [], ...(s.snapshot !== undefined ? { candidateSnapshot: s.snapshot } : {}),
      artifacts: s.artifacts ?? [], actual: s.actual ?? 1, judgments: s.judgments ?? [],
    }, o);
  }

  /**
   * The work attempt a judgment of `subject` under `contract` is about when the script names none: the node's latest completed work attempt under
   * that contract, the candidate a real test run or reviewer is shown (v3.4, D094). Only a node has attempts; a script whose point is which
   * attempt was judged (S08) names it.
   */
  private judgedAttempt(subject: Subject, contract: Ref<SheetId>): `at:${string}` | undefined {
    if (subject.kind !== "node") return undefined;
    return Object.values(this.state.attempts).filter((t) => t.node.node === subject.node && t.node.dag.id === subject.dag.id && t.contract.id === contract.id && t.contract.v === contract.v &&
      t.outcome === "completed" && t.disposition === "work" && this.state.reservations[t.reservation]?.purpose === "work").at(-1)?.id;
  }

  /** The test runner's judgment (`slot:test` unless named). `attempt` names the work attempt it judged: `integrate` counts an accept only for that attempt (v3.4, D094). */
  verify(subject: Subject, contract: Ref<SheetId>, verdict: Judgment["verdict"], evidence: readonly Ref[] = [], o: SendOpts & { slot?: `slot:${string}`; findings?: Judgment["findings"]; attempt?: `at:${string}` } = {}): Sent {
    const j: Judgment = { ...testJudgment(this.next("j:v"), subject, contract, o.slot ?? "slot:test", verdict, evidence, o.attempt ?? this.judgedAttempt(subject, contract)), findings: o.findings ?? [] };
    return this.send("recordJudgment", VERIFIER, { judgment: j }, o);
  }
  /** The human (root) judgment under the human key. */
  human(subject: Subject, contract: Ref<SheetId>, slot: `slot:${string}`, verdict: Judgment["verdict"], evidence: readonly Ref[] = [], o: SendOpts & { findings?: Judgment["findings"]; id?: `ev:${string}`; attempt?: `at:${string}` } = {}): Sent {
    const j: Judgment = { ...humanJudgment(this.next("j:h"), subject, contract, slot, verdict, evidence, o.attempt ?? this.judgedAttempt(subject, contract)), findings: o.findings ?? [] };
    return this.send("recordJudgment", ROOT, { judgment: j }, o);
  }
  /** A reviewer's judgment, carried in the reviewer's return. */
  review(agent: AgentId, subject: Subject, contract: Ref<SheetId>, verdict: Judgment["verdict"], evidence: readonly Ref[] = [], o: { slot?: `slot:${string}`; findings?: Judgment["findings"]; id?: `j:${string}`; attempt?: `at:${string}` } = {}): Judgment {
    return { id: o.id ?? (this.next("j:r") as `j:${string}`), subject, contract, slot: o.slot ?? "slot:review", assessor: { kind: "agent", agent }, assessorKey: KEY.codex, qualification: "q:codex", verdict, evidence, findings: o.findings ?? [], reason: "tok:review", ...((o.attempt ?? this.judgedAttempt(subject, contract)) !== undefined ? { attempt: (o.attempt ?? this.judgedAttempt(subject, contract))! } : {}) };
  }
  commit(subject: Subject, sheet: SheetId, o: SendOpts = {}): Sent { return this.send("commit", CTL, { subject, sheet }, o); }
  integrate(node: { dag: Ref<`dag:${string}`>; node: NodeId }, attempt: `at:${string}`, sheet: SheetId, o: SendOpts & { workspace?: `ws:${string}`; integration?: `ig:${string}` } = {}): Sent {
    return this.send("integrate", CTL, { integration: o.integration ?? (this.next("ig:") as `ig:${string}`), workspace: o.workspace ?? "ws:root", node, attempt, sheet }, o);
  }
}

// ------------------------------------------------------------------ running a scenario

export type ScenarioResult = {
  readonly def: ScenarioDef;
  readonly run: Run;
  readonly final: State;
  readonly world: World;
  readonly events: readonly Event[];
  readonly g01: readonly GoalViolation[];
  readonly g02: readonly GoalViolation[];
  readonly oracle: CompareResult;
  /** The designated outcome, and every `required` outcome, reached. */
  readonly reached: boolean;
};

export const reachedAll = (final: State, def: ScenarioDef): boolean => reached(final, def.designated) && (def.required ?? []).every((o) => reached(final, o));

export const worldOf = (def: ScenarioDef): World => ({ id: `${def.id}${def.variant ?? ""}`, feasible: def.feasible, designated: def.designated, maxEvents: def.maxEvents });

export function runScenario(def: ScenarioDef, opts: RunOptions = {}): ScenarioResult {
  const run = new Run(def, opts);
  const seed = def.seed();
  run.send("seed", ROOT, seed.payload, { id: seed.id, at: seed.at });
  def.script(run);
  const world = worldOf(def);
  const final = run.state;
  const oracle = compareWithOracle(step, run.events);
  return { def, run, final, world, events: run.events, g01: g01({ world, final }), g02: g02({ world, final }), oracle, reached: reachedAll(final, def) };
}

export type NegativeResult = {
  readonly neg: Negative; readonly gate: Disposition | "skipped" | undefined; readonly refused: boolean;
  /** The designated outcome alone (for S03: the root DAG), then the conjunction with `required`. */
  readonly reachedDesignated: boolean; readonly reachedAll: boolean; readonly violations: readonly ViolationRecord[];
};

/** Replay with the named events removed. The gate event must be refused with `neg.reason` and the designated outcome must not be reached. */
export function runNegative(def: ScenarioDef, neg: Negative): NegativeResult {
  const run = new Run(def, { skip: new Set(neg.drop), lenient: true });
  const seed = def.seed();
  run.send("seed", ROOT, seed.payload, { id: seed.id, at: seed.at });
  try { def.script(run); } catch (e) { run.note(`script aborted after the cut: ${e instanceof Error ? e.message : String(e)}`); }
  const gate = run.dispositionOf(neg.gate);
  return { neg, gate, refused: gate === neg.reason, reachedDesignated: reached(run.state, def.designated), reachedAll: reachedAll(run.state, def), violations: run.violations };
}

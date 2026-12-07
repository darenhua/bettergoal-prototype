// Shared harness for tests/core-*.test.ts. `run` folds events through a reducer, deep-freezes every input
// state (so an in-place mutation throws), and checks every state clause, every transition clause and the
// "a commit or integrate newly accepts exactly its own subject" rule (G0 r3 N4) after every event.

import type { Event, GuardId, State, Step, StepResult } from "../contract/index.js";
import { invariantViolations, subjectKey, transitionViolations, type Violation } from "../contract/invariants.js";
import { initialState, makeStep } from "../core/step.js";

export const deepFreeze = <T>(x: T, seen: WeakSet<object> = new WeakSet()): T => {
  if (x !== null && typeof x === "object" && !seen.has(x)) {
    seen.add(x);
    Object.freeze(x);
    for (const v of Object.values(x)) deepFreeze(v, seen);
  }
  return x;
};

export type TraceEntry = {
  readonly event: Event;
  readonly result: StepResult;
  readonly prev: State;
  readonly violations: Violation[];
  /** Standing keys a step newly made valid accepted. */
  readonly newlyAccepted: string[];
};

const validAccepted = (s: State, k: string): boolean => s.standing[k]?.tier === "accepted" && s.standing[k]?.invalid === undefined;

export function newlyAccepted(prev: State, next: State): string[] {
  return Object.keys(next.standing).filter((k) => validAccepted(next, k) && !(validAccepted(prev, k) && JSON.stringify(prev.standing[k]?.basis) === JSON.stringify(next.standing[k]?.basis)));
}

/** Violations of one step: state clauses on the next state, transition clauses, and the own-subject rule. */
export function stepViolations(prev: State, e: Event, result: StepResult): Violation[] {
  const next = result.state;
  const out = [...invariantViolations(next), ...transitionViolations(prev, next)];
  if (result.rejection === undefined && (e.kind === "commit" || e.kind === "integrate")) {
    const own = e.kind === "commit" ? subjectKey(e.payload.subject) : `node:${e.payload.node.dag.id}@${e.payload.node.dag.v}/${e.payload.node.node}`;
    const extra = newlyAccepted(prev, next).filter((k) => k !== own);
    if (extra.length > 0) out.push({ invariant: "I06", clause: "I06.T1", at: `${e.id} newly accepted ${extra.join(",")} besides its own subject ${own} (G0 r3 N4)` });
  }
  return out;
}

export type RunOptions = { disabled?: ReadonlySet<GuardId>; from?: State; collect?: boolean; freeze?: boolean };

/**
 * Folds `events`. Unless `collect` is set, throws on the first violation, naming the event; with `collect`
 * the violations stay in the trace (guard tests expect them).
 */
export function run(events: readonly Event[], opts: RunOptions = {}): { final: State; trace: TraceEntry[]; step: Step } {
  const stepFn = makeStep(opts.disabled ?? new Set());
  let s = opts.from ?? initialState();
  const trace: TraceEntry[] = [];
  for (const e of events) {
    if (opts.freeze !== false) deepFreeze(s);
    const result = stepFn(s, e);
    const violations = stepViolations(s, e, result);
    if (!opts.collect && violations.length > 0) throw new Error(`${e.id} (${e.kind}) violated ${JSON.stringify(violations)}`);
    trace.push({ event: e, result, prev: s, violations, newlyAccepted: newlyAccepted(s, result.state) });
    s = result.state;
  }
  return { final: s, trace, step: stepFn };
}

/** One event on top of `from`, with the same checks; returns the entry. */
export function stepOnce(from: State, e: Event, opts: Omit<RunOptions, "from"> = {}): TraceEntry {
  return run([e], { ...opts, from }).trace[0]!;
}

export const reasonOf = (t: TraceEntry): string => t.result.rejection?.reason ?? "accepted";

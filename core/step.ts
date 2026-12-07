// FV01 stub with the sub-spec §5 signatures. FV02 implements it.
// Mutation mechanism: every safety guard is consulted through `on(guard)`; FV07 builds a mutant
// with makeStep(new Set(["stale-commit-recheck"])) instead of copying the reducer.

import type {
  Candidate, Effect, Event, GuardId, RecordedScores, Rejection, ResultsView, Scope, State,
} from "../contract/index.js";

export type StepResult = { readonly state: State; readonly effects: readonly Effect[]; readonly rejection?: Rejection };
export type Step = (s: State, e: Event) => StepResult;

const notImplemented = (what: string): never => {
  throw new Error(`not implemented: ${what} (FV02)`);
};

export function makeStep(disabled: ReadonlySet<GuardId>): Step {
  const on = (g: GuardId): boolean => !disabled.has(g);
  return (_s, _e) => {
    void on;
    return notImplemented("step");
  };
}

export const step: Step = makeStep(new Set());

export function deriveFrontier(_s: State): Candidate[] {
  return notImplemented("deriveFrontier");
}

export function isLegal(_s: State, _c: Candidate): boolean {
  return notImplemented("isLegal");
}

export function select(_s: State, _scores: RecordedScores): Candidate | undefined {
  return notImplemented("select");
}

export function projectResults(_s: State, _scope: Scope): ResultsView {
  return notImplemented("projectResults");
}

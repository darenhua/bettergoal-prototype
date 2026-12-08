// The FV05 batch runner: fast-check drives `planArb` for a seed and a run count, every generated Plan goes through `interpret` and `checkSequence`,
// and coverage is recorded for the passing ones. A failing Plan does not stop the batch: it is recorded with its run index (the fast-check path), the
// batch finishes, and then each DISTINCT failure (by signature) is replayed by `fc.check` with `{ seed, path }` and shrunk by fast-check, and the
// shrunk Plan's concrete events are delta-minimized once more. So every failure leaves: seed, path, shrunk Plan, minimal event list, state diff.

import * as fc from "fast-check";
import type { Event, Step } from "../../contract/index.js";
import { type Failure, type SeqResult, checkSequence, minimizeEvents } from "./check.js";
import { type Cov, emptyCov, record } from "./coverage.js";
import { type Plan, type Run, interpret, planArb } from "./gen.js";

export type FailureRecord = {
  readonly seed: number;
  /** fast-check path of the first generated Plan that hit this signature (the run index), and of the shrunk counterexample. */
  readonly path: string;
  readonly shrunkPath: string;
  readonly shrinks: number;
  readonly originalEvents: number;
  readonly plan: Plan;
  readonly events: readonly Event[];
  readonly failure: Failure;
  /** How many generated sequences in this batch failed with this signature. */
  readonly hits: number;
};

export type BatchResult = {
  readonly seed: number;
  readonly numRuns: number;
  readonly hostileRate: number;
  readonly cov: Cov;
  readonly failures: readonly FailureRecord[];
  readonly failedSequences: number;
  readonly elapsedMs: number;
};

export type BatchOptions = { readonly seed: number; readonly numRuns: number; readonly hostileRate?: number; readonly step?: Step; readonly shrink?: boolean; /** Wall-clock bound on fast-check's shrinking of each distinct failure (default 45 s); the event list is then delta-minimized. */ readonly shrinkMs?: number };

export const evaluate = (plan: Plan, o: { hostileRate?: number; step?: Step; observe?: boolean; only?: string } = {}): { run: Run; res: SeqResult } => {
  const run = interpret(plan, { ...(o.hostileRate !== undefined ? { hostileRate: o.hostileRate } : {}), ...(o.step ? { step: o.step } : {}) });
  return { run, res: checkSequence(run.events, { ...(o.step ? { step: o.step } : {}), observe: o.observe ?? false, ...(o.only ? { only: o.only } : {}) }) };
};

export function runBatch(o: BatchOptions): BatchResult {
  const t0 = performance.now();
  const hostileRate = o.hostileRate ?? 220;
  const cov = emptyCov();
  const firsts = new Map<string, { index: number; hits: number; failure: Failure }>();
  let failedSequences = 0, index = 0;
  const prop = fc.property(planArb, (plan) => {
    const i = index++;
    const { run, res } = evaluate(plan, { hostileRate, ...(o.step ? { step: o.step } : {}), observe: true });
    if (res.failure !== undefined) {
      failedSequences++;
      const seen = firsts.get(res.failure.signature);
      if (seen) seen.hits++; else firsts.set(res.failure.signature, { index: i, hits: 1, failure: res.failure });
    } else record(cov, run, res);
    return true;
  });
  fc.assert(prop, { seed: o.seed, numRuns: o.numRuns });
  const failures: FailureRecord[] = [];
  if (o.shrink !== false) {
    for (const [sig, first] of firsts) {
      let shrunk: Plan | undefined, shrunkPath = String(first.index), shrinks = 0, original = 0;
      const hit = (plan: Plan): boolean => evaluate(plan, { hostileRate, ...(o.step ? { step: o.step } : {}), only: sig }).res.failure !== undefined;
      const replay = fc.check(fc.property(planArb, (plan) => !hit(plan)), { seed: o.seed, path: String(first.index), numRuns: first.index + 1, interruptAfterTimeLimit: o.shrinkMs ?? 45_000, markInterruptAsFailure: false });
      if (replay.failed) {
        shrunk = replay.counterexample![0] as Plan;
        shrunkPath = replay.counterexamplePath ?? shrunkPath;
        shrinks = replay.numShrinks;
      }
      if (shrunk === undefined) continue;
      const { run, res } = evaluate(shrunk, { hostileRate, ...(o.step ? { step: o.step } : {}), only: sig });
      original = run.events.length;
      if (res.failure === undefined) continue;
      const events = minimizeEvents(run.events, res.failure, o.step ? { step: o.step } : {});
      const fin = checkSequence(events, { ...(o.step ? { step: o.step } : {}), only: sig }).failure ?? res.failure;
      failures.push({ seed: o.seed, path: String(first.index), shrunkPath, shrinks, originalEvents: original, plan: shrunk, events, failure: fin, hits: first.hits });
    }
  }
  return { seed: o.seed, numRuns: o.numRuns, hostileRate, cov, failures, failedSequences, elapsedMs: performance.now() - t0 };
}

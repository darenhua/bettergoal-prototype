// Independent reference oracle: the model object, the log fold and the comparison harness that
// FV04 and FV05 run against the real reducer. The step is injected (contract/step.ts type), so this file
// never imports core/.

import type { Event, State, Step } from "../../contract/index.js";
import { apply } from "./apply.js";
import { type M, emptyModel } from "./model.js";
import { type Projection, type Section, diffProjection, projectModel, projectState } from "./project.js";
import { type Prediction, hasNested, predict } from "./rules.js";
import { CLASS_OF, type Reason } from "./tables.js";

export class Oracle {
  readonly m: M = emptyModel();
  predict(e: Event): Prediction { return predict(this.m, e); }
  /** Fold one event with the oracle's own verdict (an abstaining prediction counts as accepted). */
  feed(e: Event): Prediction {
    const p = this.predict(e);
    apply(this.m, e, p.verdict === "accept", p);
    return p;
  }
  adopt(e: Event, p: Prediction, accepted: boolean): void { apply(this.m, e, accepted, p); }
  project(): Projection { return projectModel(this.m); }
}

/** The oracle's predictions over a whole log, folded with its own verdicts. */
export function foldLog(events: readonly Event[]): { oracle: Oracle; predictions: Prediction[] } {
  const oracle = new Oracle();
  return { oracle, predictions: events.map((e) => oracle.feed(e)) };
}

/**
 * The unseeded state of contract §8.6 (v3.2, D044), written again from that text: fuel is a placeholder of
 * MAX_SAFE_INTEGER, so the fuel check of §8.1 step 3 cannot fire before the seed replaces it.
 * `tests/initial-state.test.ts` pins this to the reducer's `initialState()` by canonical hash.
 */
export function blankState(): State {
  return {
    contract: "v3", seeded: false, clock: 0, fuel: { initial: Number.MAX_SAFE_INTEGER, remaining: Number.MAX_SAFE_INTEGER },
    budget: { initial: 0, free: 0, reserve: 0, spent: 0 }, slots: { capacity: 0, holders: [] },
    policy: { rules: [], maxRetries: 0, maxDepth: 0, reviewReserveMin: 0, assessorKeys: { reviewer: [], verifier: [], human: [] } },
    problems: {}, ideas: {}, judgments: {},
    artifacts: { spec: {}, dag: {}, workspace: {}, results: {}, trust: {}, other: {} },
    standing: {}, sheets: {}, snapshots: {}, integrations: {}, qualifications: {}, revocations: {},
    agents: {}, mailboxes: {}, reservations: {}, attempts: {}, reviewQueue: {}, log: [], pendingEffects: [],
  };
}

export type Outcome = "agree" | "abstained" | "class_only" | "disagree" | "projection" | "threw" | "protocol";

export type EventReport = {
  readonly index: number; readonly id: string; readonly kind: string;
  readonly predicted: string; readonly observed: string; readonly outcome: Outcome; readonly detail?: string;
};

export type CompareResult = {
  readonly ok: boolean;
  readonly events: number;
  readonly counts: Readonly<Record<Outcome, number>>;
  readonly first?: EventReport;
  readonly reports: readonly EventReport[];
  /** Per event kind: how many events the oracle predicted exactly, and how many it abstained on. */
  readonly byKind: Readonly<Record<string, { agree: number; abstained: number }>>;
};

export type CompareOptions = {
  readonly initial?: State;
  /** "each" compares the five projections after every event (default), "end" only after the last, "none" never. */
  readonly projections?: "each" | "end" | "none";
  /** Keep going after a divergence, adopting the reducer's disposition (default: stop at the first). */
  readonly keepGoing?: boolean;
  readonly sections?: readonly Section[];
  /**
   * "strict" (default): a reducer `malformed_payload` the oracle did not predict is a disagreement. "tolerate" is for the
   * hostile instance corpus, which malforms nested records (snapshots, artifacts, judgments, DAGs) on purpose and
   * whose inner schema the oracle does not model: such an event is `abstained`, with that reason (D070).
   */
  readonly nestedSchema?: "strict" | "tolerate";
};

const show = (p: Prediction): string => (p.verdict === "reject" ? `reject:${p.reason}${p.orEarlier.length > 0 ? `|${p.orEarlier.join("|")}` : ""}` : p.verdict === "accept" ? `accept${p.partial.length > 0 ? `~${[...new Set(p.partial)].join("|")}` : ""}` : "duplicate");

/**
 * Run `events` through `step` and through the oracle, event by event. For each event it compares the
 * disposition (accept, reject with the exact reason, duplicate) and the five projections. A throwing
 * step is reported as its own outcome and does not escape. Where the oracle abstains (a check the
 * contract states but the oracle does not model) it adopts the reducer's disposition so the fold goes on.
 */
export function compareWithOracle(step: Step, events: readonly Event[], opts: CompareOptions = {}): CompareResult {
  const oracle = new Oracle();
  let state = opts.initial ?? blankState();
  const mode = opts.projections ?? "each";
  const counts: Record<Outcome, number> = { agree: 0, abstained: 0, class_only: 0, disagree: 0, projection: 0, threw: 0, protocol: 0 };
  const byKind: Record<string, { agree: number; abstained: number }> = {};
  const reports: EventReport[] = [];
  let first: EventReport | undefined;
  const note = (r: EventReport): void => { reports.push(r); counts[r.outcome]++; if (r.outcome !== "agree" && r.outcome !== "abstained" && first === undefined) first = r; };

  for (const [index, e] of events.entries()) {
    const pred = oracle.predict(e);
    const base = { index, id: e.id, kind: e.kind, predicted: show(pred) };
    let result;
    try { result = step(state, e); } catch (err) {
      note({ ...base, observed: "threw", outcome: "threw", detail: err instanceof Error ? err.message : String(err) });
      break;
    }
    const entry = result.state.log.length === state.log.length + 1 ? result.state.log[result.state.log.length - 1] : undefined;
    if (entry === undefined || entry.event.id !== e.id) {
      note({ ...base, observed: "no log entry", outcome: "protocol", detail: "every processed event must append exactly one log entry" });
      break;
    }
    const d = entry.disposition;
    const observedReason: Reason | undefined = d.kind === "rejected" ? d.rejection.reason : undefined;
    const observed = d.kind === "rejected" ? `reject:${d.rejection.reason}` : d.kind;
    if (d.kind === "rejected" && CLASS_OF[d.rejection.reason] !== d.rejection.class) {
      note({ ...base, observed, outcome: "protocol", detail: `reason ${d.rejection.reason} paired with class ${d.rejection.class}` });
    }
    let outcome: Outcome;
    let detail: string | undefined;
    if (pred.verdict === "duplicate") outcome = d.kind === "duplicate" ? "agree" : "disagree";
    else if (pred.verdict === "reject") {
      if (observedReason === pred.reason) outcome = "agree";
      else if (observedReason !== undefined && pred.orEarlier.includes(observedReason)) outcome = "abstained";
      else if (observedReason !== undefined && CLASS_OF[observedReason] === CLASS_OF[pred.reason]) outcome = "class_only";
      else outcome = "disagree";
    } else if (d.kind === "accepted") outcome = "agree";
    else if (observedReason !== undefined && pred.partial.includes(observedReason)) outcome = "abstained";
    else outcome = "disagree";
    // D070: the oracle models only the top-level shape of a payload. Strict by default; the hostile corpus opts into tolerance, and the abstention is counted.
    if (opts.nestedSchema === "tolerate" && (outcome === "disagree" || outcome === "class_only") && observedReason === "malformed_payload" && hasNested(e) && pred.verdict !== "duplicate") outcome = "abstained";
    if (outcome === "disagree" || outcome === "class_only") detail = `oracle ${base.predicted}, reducer ${observed}`;
    const wantFuel = pred.fuel;
    if (outcome !== "disagree" && outcome !== "class_only" && entry.fuel !== wantFuel) {
      outcome = "projection";
      detail = `fuel charged ${entry.fuel}, oracle ${wantFuel}`;
    }
    const k = (byKind[e.kind] ??= { agree: 0, abstained: 0 });
    if (outcome === "agree") k.agree++;
    if (outcome === "abstained") k.abstained++;
    note({ ...base, observed, outcome, ...(detail !== undefined ? { detail } : {}) });
    if ((outcome === "disagree" || outcome === "class_only" || outcome === "projection") && !opts.keepGoing) { state = result.state; break; }
    oracle.adopt(e, pred, d.kind === "accepted");
    state = result.state;
    const last = index === events.length - 1;
    if (oracle.m.seeded && (mode === "each" || (mode === "end" && last))) {
      const rp = projectState(state);
      const diffs = diffProjection(oracle.project(), rp).filter((x) => opts.sections === undefined || opts.sections.includes(x.section));
      if (!rp.budget.conserved || !rp.budget.spentIsCharged) diffs.push({ section: "budget", at: "budget.conserved", oracle: "true", reducer: String(rp.budget.conserved && rp.budget.spentIsCharged) });
      if (diffs.length > 0) {
        const f = diffs[0]!;
        note({ ...base, observed, outcome: "projection", detail: `${f.section} ${f.at}: oracle ${f.oracle}, reducer ${f.reducer}` });
        if (!opts.keepGoing) break;
      }
    }
  }
  const bad = counts.class_only + counts.disagree + counts.projection + counts.threw + counts.protocol;
  return { ok: bad === 0, events: reports.length, counts, ...(first !== undefined ? { first } : {}), reports, byKind };
}

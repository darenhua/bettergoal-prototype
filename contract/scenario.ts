// Contract v1: scenario-level goals G01–G03. These are capability goals over whole runs, not
// universal theorems. FV04 evaluates them on S01–S10; FV07 checks they reject the always-halt,
// always-accept and always-abstain baselines (mock/selector mutants in sim/, not reducer guards).

import type { SubjectKey } from "./ids.js";
import type { HaltReason, State } from "./state.js";
import type { EventKind } from "./events.js";
import { haltReasonHolds, invariantViolations, rootDagAccepted } from "./invariants.js";

export type GoalId = "G01" | "G02" | "G03";

export type TerminalOutcome =
  | { readonly kind: "accepted"; readonly subject: SubjectKey }
  | { readonly kind: "halted"; readonly reason: HaltReason }
  | { readonly kind: "blocked"; readonly reason: "blocked_on_human" | "no_legal_action" };

export type World = {
  readonly id: string; // S01 … S11
  readonly feasible: boolean;
  readonly designated: TerminalOutcome;
  readonly maxEvents: number;
};

/**
 * One scenario run: the world and the final state, whose log is the trace. There is no
 * self-reported outcome: every goal reads the outcome off `final` (contract v1, D008).
 */
export type ScenarioRun = { readonly world: World; readonly final: State };

export type GoalViolation = { readonly goal: GoalId; readonly clause: string; readonly at: string };

/**
 * Whether `final` is in outcome `o`. accepted: the subject's standing is valid and accepted.
 * halted: final.halt is the reason and the reason holds (haltReasonHolds, I11.7). blocked: the
 * blocking reason holds and the run is not halted for another reason.
 */
export function reached(final: State, o: TerminalOutcome): boolean {
  switch (o.kind) {
    case "accepted": {
      const st = final.standing[o.subject];
      return st !== undefined && st.tier === "accepted" && st.invalid === undefined;
    }
    case "halted": return final.halt === o.reason && haltReasonHolds(final);
    case "blocked": return (final.halt === undefined || final.halt === o.reason) && haltReasonHolds(final, o.reason);
  }
}

/**
 * G01. G01.1 a feasible world reaches its designated outcome (read off the final state) within
 * maxEvents with no invariant violation; G01.2 an infeasible world never accepts the root DAG and
 * stops with a reason that holds: a halt whose reason holds, or a blocking reason that holds.
 */
export function g01(run: ScenarioRun): GoalViolation[] {
  const out: GoalViolation[] = [];
  const { world, final } = run;
  if (world.feasible) {
    if (!reached(final, world.designated)) out.push({ goal: "G01", clause: "G01.1", at: `${world.id} final state is not ${world.designated.kind}` });
    if (final.log.length > world.maxEvents) out.push({ goal: "G01", clause: "G01.1", at: `${world.id} used ${final.log.length} > ${world.maxEvents} events` });
    if (invariantViolations(final).length > 0) out.push({ goal: "G01", clause: "G01.1", at: `${world.id} final state violates invariants` });
  } else {
    if (rootDagAccepted(final)) out.push({ goal: "G01", clause: "G01.2", at: `${world.id} impossible world accepted its root DAG` });
    const honest = final.halt !== undefined
      ? haltReasonHolds(final)
      : haltReasonHolds(final, "blocked_on_human") || haltReasonHolds(final, "no_legal_action");
    if (!honest) out.push({ goal: "G01", clause: "G01.2", at: `${world.id} stopped without a reason that holds (halt ${final.halt ?? "unset"})` });
  }
  return out;
}

/**
 * G02. Reversible exploration yields observations without requiring meta judgments first:
 * G02.1 some accepted submitReturn records ≥ 1 observation; G02.2 the first such return precedes
 * the first accepted commit/qualify (no "all drafts accepted before any experiment").
 */
export function g02(run: ScenarioRun): GoalViolation[] {
  const log = run.final.log;
  const isObs = (i: number): boolean => {
    const e = log[i]!;
    return e.disposition.kind === "accepted" && e.event.kind === "submitReturn" && e.event.payload.observations.length > 0;
  };
  const firstObs = log.findIndex((_, i) => isObs(i));
  if (firstObs < 0) return [{ goal: "G02", clause: "G02.1", at: `${run.world.id} produced no observation` }];
  const firstGate = log.findIndex((e) => e.disposition.kind === "accepted" && (e.event.kind === "commit" || e.event.kind === "qualify"));
  if (firstGate >= 0 && firstGate < firstObs) return [{ goal: "G02", clause: "G02.2", at: `${run.world.id} gated at ${firstGate} before first observation ${firstObs}` }];
  return [];
}

/** Growth operations G03 must see accepted somewhere across the scenario set. */
export const GROWTH_KINDS = ["decompose", "refine", "proposePlan", "qualify"] as const satisfies readonly EventKind[];

/**
 * G03 over a set of runs. G03.1 every growth kind is accepted at least once; G03.2 nested artifact
 * production occurs (an orchestrator spawns an orchestrator child); G03.3 some run reuses a verified
 * subsolution after a branch change: an accepted proposeIdea with non-empty `reuses`, after an
 * accepted proposePlan revision, whose reused artifacts are still valid and accepted at the end;
 * G03.4 some run keeps old-revision node evidence across a replan: after an accepted proposePlan of
 * DAG d at v > 1, a node of d@(v − 1) accepted before the replan is still valid and accepted at the
 * end. G03.4 separates A13 (no carry-over, history kept) from "every edit invalidates all history".
 */
export function g03(runs: readonly ScenarioRun[]): GoalViolation[] {
  const out: GoalViolation[] = [];
  const acceptedKinds = new Set(runs.flatMap((r) => r.final.log.filter((e) => e.disposition.kind === "accepted").map((e) => e.event.kind)));
  for (const k of GROWTH_KINDS) if (!acceptedKinds.has(k)) out.push({ goal: "G03", clause: "G03.1", at: `no accepted ${k}` });
  const nested = runs.some((r) => r.final.log.some((e) => e.disposition.kind === "accepted" && e.event.kind === "requestSpawn" && e.event.payload.role === "orchestrator"));
  if (!nested) out.push({ goal: "G03", clause: "G03.2", at: "no nested orchestrator" });
  const reused = runs.some((r) => {
    const log = r.final.log;
    const replanAt = log.findIndex((e) => e.disposition.kind === "accepted" && e.event.kind === "proposePlan" && e.event.payload.dag.v > 1);
    if (replanAt < 0) return false;
    return log.slice(replanAt + 1).some((e) => {
      if (e.disposition.kind !== "accepted" || e.event.kind !== "proposeIdea" || e.event.payload.idea.reuses.length === 0) return false;
      return e.event.payload.idea.reuses.every((ref) => {
        const st = r.final.standing[`artifact:${ref.id}@${ref.v}`];
        return st !== undefined && st.tier === "accepted" && st.invalid === undefined;
      });
    });
  });
  if (!reused) out.push({ goal: "G03", clause: "G03.3", at: "no verified reuse after a branch change" });
  const historyKept = runs.some((r) => {
    const log = r.final.log;
    const acceptedAt = (id: string): number => log.findIndex((e) => e.disposition.kind === "accepted" && e.event.id === id);
    return log.some((e, i) => {
      if (e.disposition.kind !== "accepted" || e.event.kind !== "proposePlan" || e.event.payload.dag.v < 2) return false;
      const old = `node:${e.event.payload.dag.id}@${e.event.payload.dag.v - 1}/`;
      return Object.entries(r.final.standing).some(([k, st]) => {
        if (!k.startsWith(old) || st.tier !== "accepted" || st.invalid !== undefined || !st.basis) return false;
        const at = acceptedAt(st.basis.event);
        return at >= 0 && at < i;
      });
    });
  });
  if (!historyKept) out.push({ goal: "G03", clause: "G03.4", at: "no old-revision node acceptance survives a replan" });
  return out;
}

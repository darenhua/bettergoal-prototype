// Coverage of the required states (R6): the union of the sub-spec §7 coverage tags and the parent node states. The contract gives the
// node states a derivation (§8.6 `nodeStatus`) but gives the coverage tags none, so each tag is DEFINED here as a predicate over one state,
// and `coverage.md` prints these definitions next to the evidence. A sampler runs after every event of every scenario.

import type { CoverageTag, Event, NodeStatus, State } from "../../contract/index.js";
import { projectResults } from "../../core/step.js";

export const NODE_STATUSES: readonly NodeStatus[] = ["pending", "blocked", "ready", "running", "awaiting_verification", "awaiting_review", "accepted", "failed", "stale"];
export const COVERAGE_TAGS: readonly CoverageTag[] = ["accepted", "rejected", "stale", "provisional", "delegated", "reviewed", "replanned", "terminal"];

const validStandings = (s: State) => Object.entries(s.standing).filter(([, st]) => st.invalid === undefined);

/** One predicate per tag, over a single state. `terminal` is the halt reason, reported by reason as well. */
export const TAG_DEFINITIONS: Record<CoverageTag, { readonly text: string; readonly holds: (s: State) => boolean }> = {
  accepted: { text: "some subject has standing `accepted` and no invalidation", holds: (s) => validStandings(s).some(([, st]) => st.tier === "accepted") },
  rejected: { text: "some subject is invalid with kind `rejected` (a required slot rejected it at a commit or integrate)", holds: (s) => Object.values(s.standing).some((st) => st.invalid?.kind === "rejected") },
  stale: { text: "some subject is invalid with kind `stale` (superseded, dependency, contract or revocation)", holds: (s) => Object.values(s.standing).some((st) => st.invalid?.kind === "stale") },
  provisional: { text: "an `other` artifact version an agent returned is valid at tier `proposed` or `authorized` (a draft awaiting its judgment, never accepted)", holds: (s) => validStandings(s).some(([k, st]) => st.subject.kind === "artifact" && k.startsWith("artifact:art:") && st.tier !== "accepted") },
  delegated: { text: "an orchestrator is assigned to a node whose current DAG revision sets `childDag`", holds: (s) => Object.values(s.agents).some((a) => a.role === "orchestrator" && (s.artifacts.dag[a.assignment.dag.id]?.[a.assignment.dag.v - 1]?.content.nodes.find((n) => n.id === a.assignment.node)?.childDag !== undefined)) },
  reviewed: { text: "a reviewer agent's judgment is recorded", holds: (s) => Object.values(s.judgments).some((j) => j.assessor.kind === "agent") },
  replanned: { text: "some logical DAG has two or more versions", holds: (s) => Object.values(s.artifacts.dag).some((vs) => vs.length >= 2) },
  terminal: { text: "the run is halted (`halt` is set)", holds: (s) => s.halt !== undefined },
};

export type CoverageHit = { statuses: Map<NodeStatus, string>; tags: Map<CoverageTag, string>; halts: Map<string, string>; reviewItems: Map<string, string>; events: number };

/** Sampler for `Run`'s `observe` hook: records where (scenario, event) each status and tag was first seen. */
export function makeSampler(into: CoverageHit, label: string): (prev: State, next: State, e: Event) => void {
  let n = 0;
  return (_prev, next, e) => {
    n++;
    into.events++;
    const at = `${label} #${n} ${e.kind}`;
    for (const dagId of Object.keys(next.artifacts.dag) as `dag:${string}`[]) {
      for (const st of Object.values(projectResults(next, { kind: "dag", dag: dagId }).nodeStatuses)) if (!into.statuses.has(st)) into.statuses.set(st, at);
    }
    for (const tag of COVERAGE_TAGS) if (!into.tags.has(tag) && TAG_DEFINITIONS[tag].holds(next)) into.tags.set(tag, at);
    if (next.halt !== undefined && !into.halts.has(next.halt)) into.halts.set(next.halt, at);
    for (const it of Object.values(next.reviewQueue)) if (!into.reviewItems.has(it.status)) into.reviewItems.set(it.status, at);
  };
}

export const newCoverage = (): CoverageHit => ({ statuses: new Map(), tags: new Map(), halts: new Map(), reviewItems: new Map(), events: 0 });

// Unit fixtures, part A: the common preconditions (§8.1) and the growth family
// (seed, proposeProblem, proposeIdea, selectIdea, decompose, refine, proposePlan).

import type { AnyArtifact, DagArtifact, Event, Idea, Problem, ResultsArtifact, SeedEvent, State } from "../contract/index.js";
import { seedEvent, KEY, rootDag, rootProblem } from "./fixtures/world.js";
import { populatedState } from "./fixtures/states.js";
import { s01Witness } from "./fixtures/s01-witness.js";
import { A, CTL, ROOT, VER, ev, node, notesAccepted, prefix, rootAccepted, rows, seeded, stampOf, andThen, unseeded, type Case } from "./core-cases.js";

const neon = A("ag:neon");
const byNeon = stampOf("ag:neon");
const realizes = { id: "i:root", v: 1 } as const;
const seedWith = (over: Partial<SeedEvent["payload"]>): SeedEvent => ({ ...seedEvent, payload: { ...seedEvent.payload, ...over } });

export const problem = (id: `p:${string}`, over: Partial<Problem> = {}): Problem => ({
  id, v: 1, objective: "tok:o", criteria: [], context: [], cause: { kind: "motivated", by: { kind: "problem", ref: { id: "p:root", v: 1 } }, diagnosis: "unqualified" }, authoredBy: byNeon, ...over,
});
export const idea = (id: `i:${string}`, over: Partial<Idea> = {}): Idea => ({
  id, v: 1, problem: { id: "p:root", v: 1 }, subproblems: [], description: "tok:d", deps: [], reuses: [], authoredBy: byNeon, ...over,
});
export const other = (id: `art:${string}`, v: number, over: Partial<AnyArtifact> = {}): AnyArtifact =>
  ({ id, v, kind: "other", realizes, represents: [], dependsOn: [], fidelity: "tok:f", authoredBy: byNeon, content: { ref: "tok:c" }, ...over }) as AnyArtifact;

/** A new logical DAG `dag:alt` with its workspace (head ss:0, a fork of the root workspace) and sheets. */
export const altPlan = (over: { dag?: Partial<DagArtifact["content"]>; results?: ResultsArtifact[]; workspace?: unknown } = {}) => {
  const sheet = (id: `sheet:${string}`, node?: `n:${string}`): ResultsArtifact => ({
    id, v: 1, kind: "results", realizes, represents: [], dependsOn: [], fidelity: "tok:s", authoredBy: byNeon,
    content: { scope: { dag: "dag:alt", ...(node ? { node } : {}) }, criteria: [], slots: [{ id: "slot:human", required: true, kind: "human", accepts: [KEY.human] }], evidence: [] },
  });
  const dag: DagArtifact = {
    id: "dag:alt", v: 1, kind: "dag", realizes, represents: [{ kind: "idea", ref: realizes }], dependsOn: [], fidelity: "tok:alt", authoredBy: byNeon,
    content: {
      targetSpec: { id: "spec:root", v: 1 }, workspace: "ws:alt", results: "sheet:alt", budget: { compute: 20, deadline: 900 },
      nodes: [{ id: "n:a", idea: realizes, target: { output: "artifact", allowedWrites: [] }, prerequisites: [], results: "sheet:alt-a", contract: { id: "sheet:alt-a", v: 1 }, budget: { compute: 10, deadline: 900 } }],
      checkpoints: [], ...over.dag,
    },
  };
  return {
    dag, results: over.results ?? [sheet("sheet:alt"), sheet("sheet:alt-a", "n:a")],
    workspace: over.workspace ?? { id: "ws:alt", v: 1, kind: "workspace", realizes, represents: [], dependsOn: [], fidelity: "tok:w", authoredBy: byNeon, content: { location: "tok:ws-alt", head: "ss:0" } },
  };
};
const planEv = (s: State, p: ReturnType<typeof altPlan>, over: object = {}): Event =>
  ev(s, "proposePlan", neon, { dag: p.dag, results: p.results, ...(p.workspace ? { workspace: p.workspace } : {}), evidence: [], reason: "new_evidence", ...over });

const altProposed = () => andThen(prefix(6), planEv(prefix(6), altPlan()));
const FAMILY = {
  seed: "Seed / propose idea / select candidate", decompose: "Decompose", refine: "Refine", iterate: "Iterate / replan", common: "Common preconditions (§8.1)",
};

export const casesA: Case[] = [
  // ---------------------------------------------------------------- common preconditions
  { name: "a repeated event ID is recorded as a duplicate and changes nothing protected", kind: "dispatch", reason: "duplicate", family: FAMILY.common, pre: () => prefix(2), event: () => s01Witness[1] },
  { name: "after halt every event is rejected `halted` with fuel 0", kind: "dispatch", reason: "halted", family: FAMILY.common, pre: () => prefix(17), event: (s) => ev(s, "dispatch", CTL, { agent: "ag:neon" }) },
  { name: "not enough fuel: rejected, all remaining fuel charged, the run halts", kind: "commit", reason: "fuel_exhausted", family: FAMILY.common,
    pre: () => andThen(unseeded(), seedWith({ fuel: 2 })), event: (s) => ev(s, "commit", CTL, { subject: { kind: "problem", ref: { id: "p:root", v: 1 } }, sheet: "sheet:root" }),
    after: (t) => { /* seed 1 → 3 left; commit costs 2 */ void t; } },
  { name: "an accepted event that spends the last fuel sets halt fuel_exhausted and emits halted", kind: "dispatch", reason: "accepted", family: FAMILY.common,
    pre: () => andThen(unseeded(), seedWith({ fuel: 2 })), event: (s) => ev(s, "dispatch", CTL, { agent: "ag:neon" }),
    after: (t) => { const n = t.result.state; if (n.halt !== "fuel_exhausted" || n.fuel.remaining !== 0 || t.result.effects.at(-1)?.kind !== "halted" || n.pendingEffects.at(-1)?.kind !== "halted") throw new Error("last-fuel halt"); } },
  { name: "an accepted halt that spends the last fuel keeps its own reason", kind: "halt", reason: "accepted", family: FAMILY.common,
    pre: () => andThen(andThen(unseeded(), seedWith({ fuel: 3 })), ev(seeded(), "dispatch", CTL, { agent: "ag:neon" }, { id: "ev:s-d" })), event: (s) => ev(s, "halt", ROOT, { reason: "cancelled" }),
    after: (t) => { if (t.result.state.halt !== "cancelled" || t.result.state.fuel.remaining !== 0) throw new Error("halt reason"); } },
  { name: "an event before the seed", kind: "dispatch", reason: "not_seeded", family: FAMILY.common, pre: () => unseeded(), event: (s) => ev(s, "dispatch", CTL, { agent: "ag:neon" }) },
  { name: "a second seed", kind: "seed", reason: "already_seeded", family: FAMILY.common, pre: () => seeded(), event: () => ({ ...seedEvent, id: "ev:seed-again" }) },
  { name: "an event stamped before the clock", kind: "dispatch", reason: "malformed_payload", family: FAMILY.common, pre: () => prefix(5), event: (s) => ev(s, "dispatch", CTL, { agent: "ag:neon" }, { at: s.clock - 1 }) },
  { name: "a payload that fails its schema", kind: "dispatch", reason: "malformed_payload", family: FAMILY.common, pre: () => prefix(2), event: (s) => ev(s, "dispatch", CTL, { agent: 7 }) },
  { name: "a payload ID that must be new is already used", kind: "requestSpawn", reason: "malformed_payload", family: FAMILY.common, pre: () => prefix(4),
    event: (s) => spawn(s, { child: "ag:claude-research", reservation: "rs:other" }) },
  { name: "a record whose authoredBy is not the sender's stamp", kind: "proposeIdea", reason: "malformed_payload", family: FAMILY.common, pre: () => prefix(2),
    event: (s) => ev(s, "proposeIdea", neon, { idea: idea("i:forged", { authoredBy: { kind: "root" } }), evidence: [], reason: "new_evidence" }) },
  { name: "a verifier judgment under a key that is not its own", kind: "recordJudgment", reason: "self_judgment", family: FAMILY.common, pre: () => prefix(11),
    event: (s) => ev(s, "recordJudgment", VER, { judgment: judgeSpike(s, { assessorKey: KEY.codex }) }) },
  { name: "an actor kind the event does not allow", kind: "dispatch", reason: "wrong_actor_kind", family: FAMILY.common, pre: () => prefix(2), event: (s) => ev(s, "dispatch", ROOT, { agent: "ag:neon" }) },
  { name: "an unknown agent actor", kind: "yield", reason: "unknown_ref", family: FAMILY.common, pre: () => prefix(2), event: (s) => ev(s, "yield", A("ag:ghost"), { awaiting: "children" }) },
  { name: "an agent that is no longer active", kind: "yield", reason: "agent_not_active", family: FAMILY.common, pre: () => prefix(5), event: (s) => ev(s, "yield", A("ag:claude-research"), { awaiting: "children" }) },
  { name: "a role the event kind does not allow", kind: "proposePlan", reason: "role_not_permitted", family: FAMILY.common, pre: () => prefix(4),
    event: (s) => ev(s, "proposePlan", A("ag:claude-research"), { dag: { ...rootDag, v: 2, authoredBy: stampOf("ag:claude-research", "executor") }, results: [], evidence: [], reason: "new_evidence" }) },
  { name: "an older epoch on a non-return event", kind: "reportDivergence", reason: "stale_epoch", family: FAMILY.common, pre: () => steered(),
    event: (s) => ev(s, "reportDivergence", A("ag:claude-research", 0), { finding: finding() }) },
  { name: "a payload Ref that does not exist", kind: "dispatch", reason: "unknown_ref", family: FAMILY.common, pre: () => prefix(2), event: (s) => ev(s, "dispatch", CTL, { agent: "ag:ghost" }) },
  { name: "a new record that depends on an invalid subject", kind: "proposeIdea", reason: "stale_dependency", family: FAMILY.common,
    // populatedState with its root orchestrator running (it is waiting there, and since v3.4 a waiting actor authors nothing, D095)
    pre: () => ({ ...populatedState, agents: { ...populatedState.agents, "ag:neon": { ...populatedState.agents["ag:neon"]!, status: "running" as const } }, slots: { ...populatedState.slots, holders: ["ag:neon", ...populatedState.slots.holders] } }),
    event: (s) => ev(s, "proposeIdea", neon, { idea: idea("i:dep", { deps: [{ id: "art:assume", v: 1 }] }), evidence: [], reason: "new_evidence" }) },

  // ---------------------------------------------------------------- seed
  { name: "the seed installs every record, the root actor, the root escrow and one review item per checkpoint", kind: "seed", reason: "accepted", family: FAMILY.seed, rows: rows("7.2#3", "7.2#4"),
    pre: () => unseeded(), event: () => seedEvent,
    after: (t) => { const n = t.result.state; if (n.budget.free !== 40 || !n.reviewQueue["rq:dag:root@1/cp:review"]) throw new Error("seed did not install escrow or review item"); } },
  { name: "a root actor that is not queued", kind: "seed", reason: "malformed_payload", family: FAMILY.seed, pre: () => unseeded(), event: () => seedWith({ rootAgent: { ...seedEvent.payload.rootAgent, status: "running" } }) },
  { name: "reserve plus the root envelope exceed the budget", kind: "seed", reason: "budget_exceeded", family: FAMILY.seed, pre: () => unseeded(), event: () => seedWith({ budget: { initial: 40, reserve: 10 } }) },
  { name: "a policy whose maxRetries is 0 (the root's own work reservation already counts one, D065)", kind: "seed", reason: "malformed_payload", family: FAMILY.seed, pre: () => unseeded(), event: () => seedWith({ policy: { ...seedEvent.payload.policy, maxRetries: 0 } }) },
  { name: "a policy that lists one key under two assessor classes (D075)", kind: "seed", reason: "malformed_payload", family: FAMILY.seed, pre: () => unseeded(),
    event: () => seedWith({ policy: { ...seedEvent.payload.policy, assessorKeys: { ...seedEvent.payload.policy.assessorKeys, reviewer: [KEY.codex, KEY.vitest] } } }) },
  { name: "a seeded reserve below the policy floor", kind: "seed", reason: "reserve_protected", family: FAMILY.seed, pre: () => unseeded(), event: () => seedWith({ budget: { initial: 100, reserve: 2 } }) },

  // ---------------------------------------------------------------- proposeProblem
  { name: "a motivated Problem for a verification gap", kind: "proposeProblem", reason: "accepted", family: FAMILY.seed, rows: rows("7.1#4", "7.2#6"), pre: () => prefix(2),
    event: (s) => ev(s, "proposeProblem", neon, { problem: problem("p:verify") }) },
  { name: "the root revises the Problem's criteria", kind: "proposeProblem", reason: "accepted", family: FAMILY.seed, rows: rows("7.1#7"), pre: () => prefix(2),
    event: (s) => ev(s, "proposeProblem", ROOT, { problem: { ...rootProblem, v: 2, authoredBy: { kind: "root" }, criteria: [{ id: "c:root", statement: "tok:new-intent", authority: "root" }] } }) },
  { name: "a Problem whose cause does not resolve", kind: "proposeProblem", reason: "unknown_ref", family: FAMILY.seed, pre: () => prefix(2),
    event: (s) => ev(s, "proposeProblem", neon, { problem: problem("p:x", { cause: { kind: "motivated", by: { kind: "problem", ref: { id: "p:ghost", v: 1 } }, diagnosis: "unqualified" } }) }) },
  { name: "a new Problem that is not version 1", kind: "proposeProblem", reason: "stale_version", family: FAMILY.seed, pre: () => prefix(2), event: (s) => ev(s, "proposeProblem", neon, { problem: problem("p:x", { v: 2 }) }) },
  { name: "an agent revision that drops a criterion", kind: "proposeProblem", reason: "weakens_criteria", family: FAMILY.seed, rows: rows("7.1#7"), pre: () => prefix(2),
    event: (s) => ev(s, "proposeProblem", neon, { problem: { ...rootProblem, v: 2, authoredBy: byNeon, criteria: [] } }) },
  { name: "a new Problem claiming the seed cause", kind: "proposeProblem", reason: "malformed_payload", family: FAMILY.seed, pre: () => prefix(2),
    event: (s) => ev(s, "proposeProblem", neon, { problem: problem("p:x", { cause: { kind: "seed" } }) }) },

  // ---------------------------------------------------------------- proposeIdea
  { name: "a candidate Idea for the root Problem", kind: "proposeIdea", reason: "accepted", family: FAMILY.seed, rows: rows("7.2#1"), pre: () => prefix(2),
    event: (s) => ev(s, "proposeIdea", neon, { idea: idea("i:alt"), evidence: [], reason: "new_evidence" }) },
  { name: "an Idea that reuses a verified artifact", kind: "proposeIdea", reason: "accepted", family: FAMILY.seed, rows: rows("7.2#10"), pre: () => notesAccepted(),
    event: (s) => ev(s, "proposeIdea", neon, { idea: idea("i:reuse", { reuses: [{ id: "art:research-notes", v: 1 }] }), evidence: [], reason: "authorized_alternative" }) },
  { name: "an Idea whose Problem does not exist", kind: "proposeIdea", reason: "unknown_ref", family: FAMILY.seed, pre: () => prefix(2),
    event: (s) => ev(s, "proposeIdea", neon, { idea: idea("i:alt", { problem: { id: "p:ghost", v: 1 } }), evidence: [], reason: "new_evidence" }) },
  { name: "subproblems that are not induced by this Idea", kind: "proposeIdea", reason: "malformed_payload", family: FAMILY.seed, pre: () => prefix(2),
    event: (s) => ev(s, "proposeIdea", neon, { idea: idea("i:alt", { subproblems: ["p:root"] }), evidence: [], reason: "new_evidence" }) },
  { name: "a reused artifact that is not valid accepted", kind: "proposeIdea", reason: "stale_dependency", family: FAMILY.seed, rows: rows("7.2#10"), pre: () => prefix(6),
    event: (s) => ev(s, "proposeIdea", neon, { idea: idea("i:reuse", { reuses: [{ id: "art:research-notes", v: 1 }] }), evidence: [], reason: "authorized_alternative" }) },
  { name: "a new Idea that is not version 1", kind: "proposeIdea", reason: "stale_version", family: FAMILY.seed, pre: () => prefix(2),
    event: (s) => ev(s, "proposeIdea", neon, { idea: idea("i:alt", { v: 2 }), evidence: [], reason: "new_evidence" }) },

  // ---------------------------------------------------------------- selectIdea
  { name: "a Spec version selecting the root Idea supersedes the accepted DAG that targets the old Spec", kind: "selectIdea", reason: "accepted", family: FAMILY.seed, rows: rows("7.2#1", "7.2#2"),
    pre: () => rootAccepted(), event: (s) => ev(s, "selectIdea", neon, { spec: "spec:root", next: specV2() }),
    after: (t) => { const st = t.result.state.standing["artifact:dag:root@2"]; if (st?.invalid?.kind !== "stale") throw new Error("DAG not staled by the Spec revision"); } },
  { name: "a Spec version that skips a version", kind: "selectIdea", reason: "stale_version", family: FAMILY.seed, pre: () => prefix(2), event: (s) => ev(s, "selectIdea", neon, { spec: "spec:root", next: { ...specV2(), v: 3 } }) },
  { name: "a selection whose Idea addresses another Problem", kind: "selectIdea", reason: "malformed_payload", family: FAMILY.seed, pre: () => prefix(2),
    event: (s) => ev(s, "selectIdea", neon, { spec: "spec:root", next: { ...specV2(), content: { ...specV2().content, selected: { "p:other": { id: "i:root", v: 1 } } } } }) },

  // ---------------------------------------------------------------- decompose
  { name: "a complexity diagnosis induces a subproblem and a new Idea version", kind: "decompose", reason: "accepted", family: FAMILY.decompose, rows: rows("7.2#6"), pre: () => prefix(2), event: (s) => decomposeEv(s) },
  { name: "decomposing an Idea version that is no longer current", kind: "decompose", reason: "stale_version", family: FAMILY.decompose, pre: () => andThen(prefix(2), decomposeEv(prefix(2))), event: (s) => decomposeEv(s, "p:other") },
  { name: "an induced Problem whose cause names another Idea version", kind: "decompose", reason: "malformed_payload", family: FAMILY.decompose, pre: () => prefix(2),
    event: (s) => ev(s, "decompose", neon, { idea: realizes, diagnosis: "complexity", evidence: [], induced: [problem("p:session", { cause: { kind: "induced", by: { id: "i:root", v: 9 }, diagnosis: "complexity" } })], nextIdea: idea("i:root", { v: 2, subproblems: ["p:session"], problem: { id: "p:root", v: 1 } }) }) },

  // ---------------------------------------------------------------- refine
  { name: "the root strengthens a sheet by appending a required slot", kind: "refine", reason: "accepted", family: FAMILY.refine, rows: rows("7.1#4", "7.2#4", "7.2#6"), pre: () => prefix(6),
    event: (s) => ev(s, "refine", ROOT, { target: { id: "sheet:research", v: 1 }, next: sheetV2("sheet:research", "root"), evidence: [], reason: "evidence_insufficient" }) },
  { name: "a refine of a version that is not the latest", kind: "refine", reason: "stale_version", family: FAMILY.refine, pre: () => andThen(prefix(6), ev(prefix(6), "refine", ROOT, { target: { id: "sheet:research", v: 1 }, next: sheetV2("sheet:research", "root"), evidence: [], reason: "evidence_insufficient" })),
    event: (s) => ev(s, "refine", ROOT, { target: { id: "sheet:research", v: 1 }, next: sheetV2("sheet:research", "root"), evidence: [], reason: "evidence_insufficient" }) },
  { name: "a refine that skips a version", kind: "refine", reason: "stale_version", family: FAMILY.refine, pre: () => prefix(6),
    event: (s) => ev(s, "refine", ROOT, { target: { id: "sheet:research", v: 1 }, next: { ...sheetV2("sheet:research", "root"), v: 3 }, evidence: [], reason: "evidence_insufficient" }) },
  { name: "an orchestrator revision that drops a required slot", kind: "refine", reason: "weakens_criteria", family: FAMILY.refine, rows: rows("7.1#4"), pre: () => prefix(6),
    event: (s) => ev(s, "refine", neon, { target: { id: "sheet:research", v: 1 }, next: { ...sheetV2("sheet:research", "agent"), content: { ...sheetV2("sheet:research", "agent").content, slots: [] } }, evidence: [], reason: "evidence_insufficient" }) },
  { name: "an executor refining a Spec", kind: "refine", reason: "role_not_permitted", family: FAMILY.refine, pre: () => prefix(4),
    event: (s) => ev(s, "refine", A("ag:claude-research"), { target: { id: "spec:root", v: 1 }, next: { ...specV2(), authoredBy: stampOf("ag:claude-research", "executor") }, evidence: [], reason: "new_evidence" }) },
  { name: "an orchestrator refining a Trust Log", kind: "refine", reason: "role_not_permitted", family: FAMILY.refine, pre: () => prefix(2),
    event: (s) => ev(s, "refine", neon, { target: { id: "trust:root", v: 1 }, next: { id: "trust:root", v: 2, kind: "trust", realizes, represents: [], dependsOn: [], previous: { id: "trust:root", v: 1 }, fidelity: "tok:t", authoredBy: byNeon, content: { qualifications: ["q:vitest"], revocations: [] } }, evidence: [], reason: "new_evidence" }) },
  { name: "refining a Workspace mints a head with no integration", kind: "refine", reason: "role_not_permitted", family: FAMILY.refine, pre: () => prefix(2),
    event: (s) => ev(s, "refine", neon, { target: { id: "ws:root", v: 1 }, next: { id: "ws:root", v: 2, kind: "workspace", realizes, represents: [], dependsOn: [], previous: { id: "ws:root", v: 1 }, fidelity: "tok:w", authoredBy: byNeon, content: { location: "tok:ws-root", head: "ss:0" } }, evidence: [], reason: "new_evidence" }) },
  { name: "refining a DAG into a prerequisite cycle runs proposePlan's structural checks", kind: "refine", reason: "prerequisite_cycle", family: FAMILY.refine, pre: () => prefix(6),
    event: (s) => ev(s, "refine", neon, { target: { id: "dag:root", v: 1 }, next: dagWithNodes("dag:root", 2, [["n:research", ["n:research"]]]), evidence: [], reason: "new_evidence" }) },
  { name: "an orchestrator refines an executor's output artifact", kind: "refine", reason: "accepted", family: FAMILY.refine, rows: rows("7.2#6"), pre: () => prefix(6),
    event: (s) => ev(s, "refine", neon, { target: { id: "art:research-notes", v: 1 }, next: other("art:research-notes", 2, { previous: { id: "art:research-notes", v: 1 } }), evidence: [], reason: "evidence_insufficient" }) },

  // ---------------------------------------------------------------- proposePlan (iterate / replan)
  { name: "a DAG revision with a spike node and checkpoint (S01 event 7): review item planned, assignments re-pinned", kind: "proposePlan", reason: "accepted", family: FAMILY.iterate, rows: rows("7.1#6", "7.2#2", "5.1:proposePlan"), pre: () => prefix(6),
    event: () => s01Witness[6],
    after: (t) => { const n = t.result.state; if (!n.reviewQueue["rq:dag:root@2/cp:spike"] || n.agents["ag:neon"]!.assignment.dag.v !== 2 || n.agents["ag:neon"]!.cancelRequested) throw new Error("plan effects missing"); } },
  { name: "a new logical DAG with its own workspace and sheets", kind: "proposePlan", reason: "accepted", family: FAMILY.iterate, rows: rows("7.2#3", "7.2#4", "5.1:proposePlan"), pre: () => prefix(6), event: (s) => planEv(s, altPlan()) },
  { name: "a revision of a DAG outside the sender's scope", kind: "proposePlan", reason: "role_not_permitted", family: FAMILY.iterate, pre: () => altProposed(),
    event: (s) => planEv(s, { ...altPlan(), dag: { ...altPlan().dag, v: 2, previous: { id: "dag:alt", v: 1 } }, results: [], workspace: undefined as never }) },
  { name: "a revision that skips a version", kind: "proposePlan", reason: "stale_version", family: FAMILY.iterate, pre: () => prefix(6),
    event: (s) => ev(s, "proposePlan", neon, { dag: { ...rootDag, v: 3, authoredBy: byNeon }, results: [], evidence: [], reason: "new_evidence" }) },
  { name: "prerequisites that form a cycle", kind: "proposePlan", reason: "prerequisite_cycle", family: FAMILY.iterate, pre: () => prefix(6),
    event: (s) => ev(s, "proposePlan", neon, { dag: dagWithNodes("dag:root", 2, [["n:research", ["n:b"]], ["n:b", ["n:research"]]]), results: [sheetFor("n:b")], evidence: [], reason: "new_evidence" }) },
  { name: "a node that delegates to its own DAG", kind: "proposePlan", reason: "delegation_cycle", family: FAMILY.iterate, pre: () => prefix(6),
    event: (s) => ev(s, "proposePlan", neon, { dag: { ...rootDag, v: 2, authoredBy: byNeon, content: { ...rootDag.content, nodes: [{ ...rootDag.content.nodes[0]!, childDag: "dag:root" }] } }, results: [], evidence: [], reason: "new_evidence" }) },
  { name: "a revision that moves the DAG to another workspace", kind: "proposePlan", reason: "malformed_payload", family: FAMILY.iterate, pre: () => altProposed(),
    event: (s) => ev(s, "proposePlan", neon, { dag: { ...rootDag, v: 2, authoredBy: byNeon, content: { ...rootDag.content, workspace: "ws:alt" } }, results: [], evidence: [], reason: "new_evidence" }) },
  { name: "a revision that re-points a node of the previous revision at another sheet (D077)", kind: "proposePlan", reason: "weakens_criteria", family: FAMILY.iterate, pre: () => prefix(6),
    event: (s) => ev(s, "proposePlan", neon, { dag: { ...dagWithNodes("dag:root", 2, [["n:research", []]]), content: { ...dagWithNodes("dag:root", 2, [["n:research", []]]).content, nodes: [{ ...rootDag.content.nodes[0]!, results: "sheet:swap", contract: { id: "sheet:swap", v: 1 } }] } }, results: [{ ...sheetFor("n:research"), id: "sheet:swap" }], evidence: [], reason: "new_evidence" }) },
  { name: "a revision that adds a node with a brand-new sheet (no history to weaken)", kind: "proposePlan", reason: "accepted", family: FAMILY.iterate, pre: () => prefix(6),
    event: (s) => ev(s, "proposePlan", neon, { dag: dagWithNodes("dag:root", 2, [["n:research", []], ["n:extra", []]]), results: [sheetFor("n:extra")], evidence: [], reason: "new_evidence" }) },
  { name: "node compute above the DAG budget", kind: "proposePlan", reason: "budget_exceeded", family: FAMILY.iterate, pre: () => prefix(6),
    event: (s) => planEv(s, altPlan({ dag: { budget: { compute: 5, deadline: 900 } } })) },
  { name: "a DAG deadline past the sender's deadline", kind: "proposePlan", reason: "deadline_exceeds_parent", family: FAMILY.iterate, pre: () => prefix(6),
    event: (s) => planEv(s, altPlan({ dag: { budget: { compute: 20, deadline: 5000 } } })) },
];

// ---------------------------------------------------------------- builders used above

export const steered = (): State => {
  const s = prefix(4);
  return andThen(s, ev(s, "proposeSteering", neon, { target: "ag:claude-research", message: "m:steer-in", directive: "tok:go", evidence: [], changes: { inputs: [{ id: "p:root", v: 1 }] } }));
};

export const finding = () => ({ id: "f:x", target: { kind: "problem", ref: { id: "p:root", v: 1 } }, class: "uncertainty", evidence: [], diagnosis: "tok:d" }) as const;

export const specV2 = () => ({
  id: "spec:root", v: 2, kind: "spec", realizes, previous: { id: "spec:root", v: 1 }, represents: [{ kind: "problem", ref: { id: "p:root", v: 1 } }], dependsOn: [], fidelity: "tok:s", authoredBy: byNeon,
  content: { root: { id: "p:root", v: 1 }, selected: { "p:root": realizes }, unresolved: [], assumptions: [] },
}) as AnyArtifact & { kind: "spec" };

export const sheetV2 = (id: `sheet:${string}`, by: "root" | "agent"): ResultsArtifact => ({
  id, v: 2, kind: "results", realizes, represents: [], dependsOn: [], previous: { id, v: 1 }, fidelity: "tok:s2", authoredBy: by === "root" ? { kind: "root" } : byNeon,
  content: {
    scope: { dag: "dag:root", node: "n:research" }, criteria: [],
    slots: [{ id: "slot:human", required: true, kind: "human", accepts: [KEY.human] }, { id: "slot:extra", required: true, kind: "deterministic", accepts: [KEY.vitest] }],
    evidence: [{ id: "notes", kind: "artifact" }],
  },
});

const sheetFor = (n: `n:${string}`): ResultsArtifact => ({
  id: `sheet:${n.slice(2)}`, v: 1, kind: "results", realizes, represents: [], dependsOn: [], fidelity: "tok:s", authoredBy: byNeon,
  content: { scope: { dag: "dag:root", node: n }, criteria: [], slots: [{ id: "slot:human", required: true, kind: "human", accepts: [KEY.human] }], evidence: [] },
});

export const dagWithNodes = (id: `dag:${string}`, v: number, spec: [`n:${string}`, `n:${string}`[]][]): DagArtifact => ({
  ...rootDag, id, v, previous: { id, v: v - 1 }, authoredBy: byNeon,
  content: {
    ...rootDag.content,
    nodes: spec.map(([n, pre]) => n === "n:research" ? { ...rootDag.content.nodes[0]!, prerequisites: pre } : ({
      id: n, idea: realizes, target: { output: "artifact", allowedWrites: [] }, prerequisites: pre, results: `sheet:${n.slice(2)}`, contract: { id: `sheet:${n.slice(2)}`, v: 1 }, budget: { compute: 5, deadline: 900 },
    } as const)),
    checkpoints: [],
  },
});

const decomposeEv = (s: State, _p?: string): Event =>
  ev(s, "decompose", neon, {
    idea: { id: "i:root", v: 1 }, diagnosis: "complexity", evidence: [],
    induced: [problem("p:session", { cause: { kind: "induced", by: { id: "i:root", v: 2 }, diagnosis: "complexity" } })],
    nextIdea: idea("i:root", { v: 2, subproblems: ["p:session"] }),
  });

export const spawn = (s: State, over: Record<string, unknown> = {}): Event =>
  ev(s, "requestSpawn", neon, {
    child: "ag:x", role: "executor",
    assignment: { dag: { id: "dag:root", v: 1 }, node: "n:research", problem: { id: "p:root", v: 1 }, idea: realizes, contract: { id: "sheet:research", v: 1 } },
    reservation: "rs:x", purpose: "work", envelope: 4, deadline: 900, inputRefs: [], baseSnapshot: "ss:0", ...over,
  });

export const judgeSpike = (s: State, over: Record<string, unknown> = {}) => ({
  id: "j:forged", subject: node(2, "n:spike"), contract: { id: "sheet:spike", v: 1 }, slot: "slot:test", assessor: { kind: "external", source: "test-runner", id: "vitest" },
  assessorKey: KEY.vitest, qualification: "q:vitest", verdict: "accept", evidence: [], findings: [], reason: "tok:r", ...over,
}) as const;
export type { Event };

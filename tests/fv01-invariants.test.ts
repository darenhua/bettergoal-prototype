// FV01: no claim is vacuous. For every executable clause of I01–I13 there is a hand-built violating
// state or transition that its predicate flags, and two valid states pass every predicate.
// Each violation is one logical mutation of the populated valid state. `only: true` asserts the
// mutation trips that clause alone; otherwise the clause must be among those flagged and the
// comment says which coupled clause also fires.

import { describe, expect, it } from "vitest";
import type { ClauseId, Event, Judgment, LogEntry, State } from "../contract/index.js";
import { CLAUSES, INVARIANT_IDS, haltFrontier, haltReasonHolds, invariantViolations, transitionViolations } from "../contract/invariants.js";
import { GUARD_INVARIANTS, REQUIRED_MUTANTS } from "../contract/guards.js";
import { halted } from "./fixtures/halt.js";
import { populatedState, replannedState, seedState } from "./fixtures/states.js";
import { KEY } from "./fixtures/world.js";

type DeepMutable<T> = T extends readonly (infer U)[] ? DeepMutable<U>[] : T extends object ? { -readonly [K in keyof T]: DeepMutable<T[K]> } : T;
type M = DeepMutable<State>;

/** JSON round-trip, not structuredClone: fixtures share objects (rootAgent is also in the seed event). */
const clone = <T>(x: T): DeepMutable<T> => JSON.parse(JSON.stringify(x)) as DeepMutable<T>;
const from = (base: State, f: (s: M) => void): State => {
  const c = clone(base);
  f(c);
  return c as State;
};
const mut = (f: (s: M) => void): State => from(populatedState, f);
const clauses = (s: State): ClauseId[] => [...new Set(invariantViolations(s).map((v) => v.clause))].sort();

const spikeKey = "node:dag:root@2/n:spike";

/** Append one log entry to `s` as the step's input and charge `fuel`. */
const stepTo = (s: State, event: Event, disposition: LogEntry["disposition"], fuel = 1, f: (n: M) => void = () => {}): State =>
  from(s, (n) => {
    n.log.push(clone<LogEntry>({ event, disposition, fuel, effects: [] }));
    n.fuel.remaining -= fuel;
    f(n);
  });

type StateCase = { clause: ClauseId; why: string; only: boolean; state: () => State };
type StepCase = { clause: ClauseId; why: string; step: () => [State, State] };

/**
 * Contract v3 (§6.1): `art:lib` is the output of executor `ag:x`'s completed work attempt `at:x` on
 * n:research, so its sheet is sheet:research, and it carries an applicable human accept there.
 */
const libProposed: State = from(populatedState, (n) => {
  const lib = { kind: "artifact", ref: { id: "art:lib", v: 1 } } as const;
  n.agents["ag:x"] = { ...clone(n.agents["ag:claude"]!), id: "ag:x", reservation: "rs:x", assignment: { ...n.agents["ag:claude"]!.assignment, node: "n:research", contract: { id: "sheet:research", v: 1 } } };
  n.agents["ag:neon"]!.children.push("ag:x");
  n.reservations["rs:x"] = { ...clone(n.reservations["rs:claude"]!), id: "rs:x", actor: "ag:x", envelope: 1, charged: 1, contract: { id: "sheet:research", v: 1 } };
  n.reservations["rs:neon"]!.held -= 1; n.budget.spent += 1;
  const x = { ...clone(n.attempts["at:claude"]!), id: "at:x" as const, reservation: "rs:x" as const, agent: "ag:x" as const, node: { dag: { id: "dag:root" as const, v: 2 }, node: "n:research" as const },
    contract: { id: "sheet:research" as const, v: 1 }, outputRefs: [{ id: "art:lib" as const, v: 1 }], observations: [], actual: 1 };
  delete x.candidateSnapshot;
  n.attempts = { "at:x": x, ...n.attempts };
  n.sheets["sheet:research"]!.attempts.push("at:x");
  n.artifacts.other["art:lib"] = [{ ...clone(n.artifacts.other["art:obs"]![0]!), id: "art:lib", authoredBy: { kind: "agent", agent: "ag:x", role: "executor" } }];
  n.standing["artifact:art:lib@1"] = { subject: lib, tier: "proposed" };
  n.judgments["j:lib"] = { ...clone(n.judgments["j:research"]!), id: "j:lib", subject: lib };
  n.sheets["sheet:research"]!.judgments.push("j:lib");
});
const libAccepted: State = from(libProposed, (n) => {
  n.standing["artifact:art:lib@1"] = { subject: { kind: "artifact", ref: { id: "art:lib", v: 1 } }, tier: "accepted",
    basis: { contract: { id: "sheet:research", v: 1 }, judgments: { "slot:human": "j:lib" }, deps: [], qualifications: ["q:human"], event: "ev:commit-lib" } };
});

const stateCases: StateCase[] = [
  { clause: "I01.1", only: true, why: "judgment evidence points at a missing artifact", state: () => mut((s) => { s.judgments["j:test"]!.evidence = [{ id: "art:missing", v: 1 }]; }) },
  { clause: "I01.2", only: true, why: "induced problem no longer listed by its inducing idea", state: () => mut((s) => { s.ideas["i:root"]![1]!.subproblems = []; }) },
  { clause: "I01.3", only: true, why: "idea lists the seed problem as its subproblem", state: () => mut((s) => { s.ideas["i:root"]![1]!.subproblems.push("p:root"); }) },
  { clause: "I01.4", only: true, why: "Spec represents no subject", state: () => mut((s) => { s.artifacts.spec["spec:root"]![0]!.represents = []; }) },
  { clause: "I02.1", only: true, why: "two DAGs share one workspace", state: () => mut((s) => { s.artifacts.dag["dag:child"]![0]!.content.workspace = "ws:root"; }) },
  { clause: "I02.2", only: true, why: "a child node reuses a parent node's sheet", state: () => mut((s) => { const n = s.artifacts.dag["dag:child"]![0]!.content.nodes[0]!; n.results = "sheet:spike"; n.contract = { id: "sheet:spike", v: 1 }; }) },
  // also I06.4: the accepted spike's basis does not list the new prerequisite
  { clause: "I02.3", only: false, why: "prerequisite cycle spike ↔ build", state: () => mut((s) => { s.artifacts.dag["dag:root"]![1]!.content.nodes[1]!.prerequisites = ["n:build"]; }) },
  { clause: "I02.4", only: true, why: "child DAG delegates back to the root DAG (cross-DAG cycle)", state: () => mut((s) => { s.artifacts.dag["dag:child"]![0]!.content.nodes[0]!.childDag = "dag:root"; }) },
  { clause: "I02.4", only: true, why: "self-delegation", state: () => mut((s) => { s.artifacts.dag["dag:child"]![0]!.content.nodes[0]!.childDag = "dag:child"; }) },
  // also I03.2 (children no longer match) and I03.1 (no root left is fine, but neon2's role check holds)
  { clause: "I02.5", only: false, why: "actor parent cycle neon ↔ neon2", state: () => mut((s) => { s.agents["ag:neon"]!.parent = "ag:neon2"; s.agents["ag:neon2"]!.children = ["ag:neon"]; }) },
  { clause: "I03.1", only: true, why: "an executor parents managed children", state: () => mut((s) => { s.agents["ag:neon"]!.role = "executor"; }) },
  { clause: "I03.2", only: true, why: "children list drops a child", state: () => mut((s) => { s.agents["ag:neon"]!.children = ["ag:claude", "ag:neon2"]; }) },
  // also I13.2: the snapshot does not link back to the reviewer's attempt
  { clause: "I03.3", only: false, why: "reviewer attempt wrote a candidate snapshot", state: () => mut((s) => { s.attempts["at:codex"]!.candidateSnapshot = "ss:1"; }) },
  { clause: "I03.3", only: true, why: "reviewer authored an artifact", state: () => mut((s) => { s.artifacts.other["art:obs"]![0]!.authoredBy = { kind: "agent", agent: "ag:codex", role: "reviewer" }; }) },
  { clause: "I03.4", only: true, why: "reviewer descends from the actor it reviews", state: () => mut((s) => { s.agents["ag:codex"]!.reviews!.agent = "ag:neon"; }) },
  // also I03.6: the closed actor now has two attempts
  { clause: "I03.5", only: false, why: "duplicate return for one reservation", state: () => mut((s) => { s.attempts["at:dup"] = { ...clone(s.attempts["at:claude"]!), id: "at:dup" }; delete s.attempts["at:dup"]!.candidateSnapshot; }) },
  // also I09.8: the reviewer's settled reservation now belongs to an active actor
  { clause: "I03.6", only: false, why: "reviewer marked queued after it returned", state: () => mut((s) => { s.agents["ag:codex"]!.status = "queued"; }) },
  { clause: "I04.1", only: true, why: "accepted without the required review slot", state: () => mut((s) => { delete s.standing[spikeKey]!.basis!.judgments["slot:review"]; }) },
  // also I04.2 (judgment targets another contract) and I06.3 (not the DAG's aggregate sheet; I13.4 before v3)
  { clause: "I04.1", only: false, why: "accepted under an empty contract (empty every)", state: () => mut((s) => { s.standing["artifact:dag:child@1"]!.basis!.contract = { id: "sheet:c1", v: 1 }; }) },
  { clause: "I04.2", only: true, why: "review judgment cites a qualification with a different key", state: () => mut((s) => { s.judgments["j:review"]!.qualification = "q:vitest"; }) },
  { clause: "I04.3", only: true, why: "test pass + confident accept override a qualified uncertain on a required slot", state: () => mut((s) => {
    const veto: Judgment = { ...(s.judgments["j:review"] as Judgment), id: "j:veto", verdict: "uncertain", confidence: 0.99 };
    s.judgments["j:veto"] = clone(veto);
  }) },
  { clause: "I04.3", only: true, why: "a qualified required reject is overridden", state: () => mut((s) => {
    s.judgments["j:veto"] = { ...clone(s.judgments["j:test"]!), id: "j:veto", verdict: "reject" };
  }) },
  { clause: "I05.1", only: true, why: "executor revision removes a required slot", state: () => mut((s) => {
    s.artifacts.results["sheet:build"]!.push({ ...clone(s.artifacts.results["sheet:build"]![0]!), v: 2, previous: { id: "sheet:build", v: 1 },
      authoredBy: { kind: "agent", agent: "ag:claude", role: "executor" }, content: { ...clone(s.artifacts.results["sheet:build"]![0]!.content), slots: [] } });
  }) },
  { clause: "I05.2", only: true, why: "agent revision drops a root criterion", state: () => mut((s) => {
    s.problems["p:root"]!.push({ ...clone(s.problems["p:root"]![0]!), v: 2, criteria: [], authoredBy: { kind: "agent", agent: "ag:neon", role: "orchestrator" } });
  }) },
  // also I05.6: the executor is not a reviewer, so the codex key is not bound to it
  { clause: "I05.3", only: false, why: "the executor fills the review slot on its own work", state: () => mut((s) => { s.judgments["j:review"]!.assessor = { kind: "agent", agent: "ag:claude" }; }) },
  { clause: "I05.4", only: true, why: "a reviewer grants its own qualification", state: () => mut((s) => { s.qualifications["q:codex"]!.grantedBy = { kind: "agent", agent: "ag:codex", role: "reviewer" }; }) },
  // also I06.4: the falsified assumption is not one of the node's validity edges (padding, D022)
  { clause: "I06.1", only: false, why: "accepted node depends on a falsified assumption", state: () => mut((s) => { s.standing[spikeKey]!.basis!.deps.push("artifact:art:assume@1"); }) },
  // also I04.2: the revoked qualification makes the judgment inapplicable
  { clause: "I06.2", only: false, why: "acceptance survives revocation of its reviewer", state: () => mut((s) => { s.revocations["rv:1"] = { id: "rv:1", qualification: "q:codex", evidence: [], judgments: [] }; }) },
  { clause: "I06.4", only: true, why: "stale prerequisite hidden by omitting it from the basis", state: () => mut((s) => { s.standing[spikeKey]!.basis!.deps = []; }) },
  { clause: "I06.3", only: true, why: "contract superseded but acceptance not marked stale", state: () => mut((s) => {
    s.artifacts.results["sheet:spike"]!.push({ ...clone(s.artifacts.results["sheet:spike"]![0]!), v: 2, previous: { id: "sheet:spike", v: 1 }, authoredBy: { kind: "root" } });
  }) },
  { clause: "I07.1", only: true, why: "over-invalidation: stale cause outside the subject's basis", state: () => mut((s) => { s.standing["artifact:art:impl@1"]!.invalid!.cause = { kind: "dependency", subject: "artifact:dag:child@1" }; }) },
  { clause: "I07.1", only: true, why: "stale for supersession of a dependency that is still current", state: () => mut((s) => { s.standing["artifact:art:impl@1"]!.invalid!.cause = { kind: "superseded", subject: "artifact:art:assume@1" }; }) },
  { clause: "I06.1", only: true, why: "accepted subject depends on a superseded version", state: () => mut((s) => {
    s.standing["artifact:dag:child@1"]!.basis!.deps = ["artifact:spec:root@1"];
    // contract v3: a Spec has no sheet and is never accepted (§6.1), so the Spec is only a premise here
    s.artifacts.spec["spec:root"]!.push({ ...clone(s.artifacts.spec["spec:root"]![0]!), v: 2, previous: { id: "spec:root", v: 1 }, authoredBy: { kind: "root" } });
  }) },
  { clause: "I07.2", only: true, why: "falsification without authority", state: () => mut((s) => { const c = s.standing["artifact:art:assume@1"]!.invalid!.cause; if (c.kind === "falsification") c.authority = []; }) },
  // also I04.2: the experiment's judgments do not target the hypothesis
  { clause: "I07.3", only: false, why: "successful spike accepted as the hypothesis it tests", state: () => mut((s) => {
    const a = s.standing["artifact:art:assume@1"]!;
    delete a.invalid;
    a.tier = "accepted";
    a.basis = clone(s.standing[spikeKey]!.basis!);
  }) },
  { clause: "I07.4", only: true, why: "rejection cites an accept judgment", state: () => mut((s) => { s.standing["artifact:art:impl@1"]!.invalid = { kind: "rejected", cause: { kind: "required_reject", judgment: "j:test" }, event: "ev:x" }; }) },
  { clause: "I08.1", only: true, why: "version array entry carries the wrong version number", state: () => mut((s) => { s.problems["p:session"]![0]!.v = 2; }) },
  { clause: "I08.2", only: true, why: "one event ID processed twice", state: () => mut((s) => { s.log.push(clone(s.log[0]!)); s.fuel.remaining -= 1; }) },
  { clause: "I08.3", only: true, why: "ledger lists an attempt twice", state: () => mut((s) => { s.sheets["sheet:spike"]!.attempts.push("at:claude"); }) },
  // also I09.2: the negative bucket breaks conservation
  { clause: "I09.1", only: false, why: "negative free budget", state: () => mut((s) => { s.budget.free = -1; }) },
  { clause: "I09.2", only: true, why: "escrow appears from nowhere", state: () => mut((s) => { s.reservations["rs:neon2"]!.held = 16; }) },
  { clause: "I09.3", only: true, why: "spent disagrees with charges", state: () => mut((s) => { s.budget.spent = 8; }) },
  { clause: "I09.4", only: true, why: "child deadline exceeds its parent's", state: () => mut((s) => { s.reservations["rs:neon2"]!.deadline = 2000; }) },
  { clause: "I09.5", only: true, why: "work drew on the review reserve", state: () => mut((s) => { s.reservations["rs:codex"]!.purpose = "work"; }) },
  { clause: "I09.6", only: true, why: "settled reservation still holds escrow", state: () => mut((s) => { s.reservations["rs:claude"]!.held = 3; }) },
  { clause: "I10.1", only: true, why: "workspace head advanced without an integration", state: () => mut((s) => {
    s.artifacts.workspace["ws:root"]!.push({ ...clone(s.artifacts.workspace["ws:root"]![1]!), v: 3, previous: { id: "ws:root", v: 2 } });
  }) },
  // also I10.4: the node's single acceptance now names ig:2, so ig:1 has no acceptance naming it
  { clause: "I10.2", only: false, why: "candidate published against a changed base", state: () => mut((s) => {
    s.snapshots["ss:2"] = { id: "ss:2", workspace: "ws:root", parent: "ss:0", writeSet: ["src/spike"], fingerprint: "f2" };
    s.artifacts.workspace["ws:root"]!.push({ ...clone(s.artifacts.workspace["ws:root"]![1]!), v: 3, previous: { id: "ws:root", v: 2 }, content: { location: "tok:ws-root", head: "ss:2" } });
    s.integrations["ig:2"] = { ...clone(s.integrations["ig:1"]!), id: "ig:2", base: "ss:1", candidate: "ss:2", resultVersion: 3 };
    s.standing[spikeKey]!.basis!.integration = "ig:2";
    s.integrations["ig:1"]!.resultVersion = 2;
  }) },
  { clause: "I10.3", only: true, why: "integrated write-set outside the node's allowed writes", state: () => mut((s) => { s.artifacts.dag["dag:root"]![1]!.content.nodes[1]!.target.allowedWrites = []; }) },
  // also I10.5 (contract v3): n:spike writes a workspace and its acceptance now names no integration
  { clause: "I10.4", only: false, why: "integration with no verified acceptance", state: () => mut((s) => { delete s.standing[spikeKey]!.basis!.integration; }) },
  { clause: "I11.1", only: true, why: "fuel does not match the log", state: () => mut((s) => { s.fuel.remaining = 150; }) },
  { clause: "I11.2", only: true, why: "attempts beyond the retry bound", state: () => mut((s) => { s.policy.maxRetries = 0; }) },
  { clause: "I11.3", only: true, why: "zero-cost event while running", state: () => mut((s) => { s.log[0]!.fuel = 0; s.fuel.remaining = 200; }) },
  // also I11.6: the log spent the last fuel, so it decides fuel_exhausted
  { clause: "I11.4", only: false, why: "fuel exhausted without a halt reason", state: () => from(seedState, (s) => { s.fuel = { initial: 1, remaining: 0 }; }) },
  { clause: "I11.5", only: true, why: "delegation deeper than policy", state: () => mut((s) => { s.policy.maxDepth = 0; }) },
  { clause: "I12.1", only: true, why: "waiting parent retains its worker slot", state: () => mut((s) => { s.slots.holders.push("ag:neon"); }) },
  // also I10.5 (contract v3): n:build writes a workspace and its acceptance names no integration
  { clause: "I12.2", only: false, why: "child return auto-accepts the delegating node", state: () => mut((s) => {
    s.judgments["j:build"] = { ...clone(s.judgments["j:test"]!), id: "j:build", subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:build" }, contract: { id: "sheet:build", v: 1 } };
    s.standing["node:dag:root@2/n:build"] = { subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:build" }, tier: "accepted",
      basis: { contract: { id: "sheet:build", v: 1 }, judgments: { "slot:test": "j:build" }, deps: ["node:dag:root@2/n:spike", "idea:i:root@1"], qualifications: ["q:vitest"], event: "ev:auto" } };
  }) },
  // also I03.8 (the example moves the agent's pin off its node)
  { clause: "I12.3", only: false, why: "obsolete child keeps running unmarked", state: () => mut((s) => { s.agents["ag:neon2"]!.assignment.node = "n:removed"; }) },
  { clause: "I12.4", only: true, why: "a waiting actor with nothing to wait for", state: () => mut((s) => { s.agents["ag:neon2"]!.status = "waiting"; s.slots.holders = []; }) },
  { clause: "I13.1", only: true, why: "ledger links an attempt made under another contract", state: () => mut((s) => { s.sheets["sheet:build"]!.attempts.push("at:claude"); }) },
  { clause: "I13.2", only: true, why: "attempt links the wrong base snapshot", state: () => mut((s) => { s.reservations["rs:claude"]!.baseSnapshot = "ss:c0"; }) },
  { clause: "I13.3", only: true, why: "planned checkpoint has no review item", state: () => mut((s) => { delete s.reviewQueue["rq:dag:root@2/cp:spike"]; }) },
  { clause: "I13.4", only: true, why: "aggregate accepted on node outputs only (by count)", state: () => mut((s) => {
    s.judgments["j:agg"] = { ...clone(s.judgments["j:child-agg"]!), id: "j:agg", subject: { kind: "artifact", ref: { id: "dag:root", v: 2 } }, contract: { id: "sheet:root", v: 1 }, slot: "slot:human", evidence: [{ id: "art:obs", v: 1 }] };
    s.standing["artifact:dag:root@2"] = { subject: { kind: "artifact", ref: { id: "dag:root", v: 2 } }, tier: "accepted",
      basis: { contract: { id: "sheet:root", v: 1 }, judgments: { "slot:human": "j:agg" }, deps: ["artifact:spec:root@1"], qualifications: ["q:human"], event: "ev:agg" } };
  }) },
  { clause: "I10.6", only: true, why: "an integrated node cites a judgment of another attempt (S08: a stale candidate's verdict)", state: () => mut((s) => { s.judgments["j:test"]!.attempt = "at:codex"; }) },
  { clause: "I10.6", only: true, why: "an integrated node cites a judgment that names no attempt", state: () => mut((s) => { delete s.judgments["j:review"]!.attempt; }) },
  { clause: "I13.4", only: true, why: "the root DAG aggregate cites the untouched seed head ws:root@1 (probe4, D096)", state: () => mut((s) => {
    s.judgments["j:agg"] = { ...clone(s.judgments["j:child-agg"]!), id: "j:agg", subject: { kind: "artifact", ref: { id: "dag:root", v: 2 } }, contract: { id: "sheet:root", v: 1 }, slot: "slot:human", evidence: [{ id: "ws:root", v: 1 }] };
    s.standing["artifact:dag:root@2"] = { subject: { kind: "artifact", ref: { id: "dag:root", v: 2 } }, tier: "accepted",
      basis: { contract: { id: "sheet:root", v: 1 }, judgments: { "slot:human": "j:agg" }, deps: ["artifact:spec:root@1"], qualifications: ["q:human"], event: "ev:agg" } };
  }) },
  { clause: "I13.4", only: true, why: "a replanned revision cites a version produced under the previous revision (D096)", state: () => from(replannedState, (s) => {
    s.judgments["j:agg"] = { ...clone(s.judgments["j:child-agg"]!), id: "j:agg", subject: { kind: "artifact", ref: { id: "dag:root", v: 3 } }, contract: { id: "sheet:root", v: 1 }, slot: "slot:human", evidence: [{ id: "ws:root", v: 2 }] };
    s.standing["artifact:dag:root@3"] = { subject: { kind: "artifact", ref: { id: "dag:root", v: 3 } }, tier: "accepted",
      basis: { contract: { id: "sheet:root", v: 1 }, judgments: { "slot:human": "j:agg" }, deps: ["artifact:spec:root@1"], qualifications: ["q:human"], event: "ev:agg" } };
  }) },
  { clause: "I13.5", only: true, why: "ledger lists a judgment for another sheet", state: () => mut((s) => { s.sheets["sheet:build"]!.judgments.push("j:test"); }) },

  // ---- conjuncts the G0 weakening script showed untested (W7–W12)
  { clause: "I09.4", only: true, why: "child envelope exceeds its parent's", state: () => mut((s) => { s.reservations["rs:neon2"]!.envelope = 60; }) },
  { clause: "I09.6", only: true, why: "charged beyond the envelope", state: () => mut((s) => { s.reservations["rs:claude"]!.envelope = 5; }) },
  { clause: "I05.1", only: true, why: "agent revision drops a criterion but keeps every slot", state: () => mut((s) => {
    s.artifacts.results["sheet:root"]!.push({ ...clone(s.artifacts.results["sheet:root"]![0]!), v: 2, previous: { id: "sheet:root", v: 1 },
      authoredBy: { kind: "agent", agent: "ag:neon", role: "orchestrator" }, content: { ...clone(s.artifacts.results["sheet:root"]![0]!.content), criteria: [] } });
  }) },
  // also I04.3: the same judgment is an applicable uncertain on a required slot
  { clause: "I04.2", only: false, why: "basis names an uncertain judgment as the slot's accept", state: () => mut((s) => { s.judgments["j:review"]!.verdict = "uncertain"; }) },
  { clause: "I12.1", only: true, why: "more slot holders than capacity", state: () => mut((s) => { s.slots.capacity = 0; }) },
  { clause: "I10.1", only: true, why: "workspace version whose head is not its integration's candidate", state: () => mut((s) => { s.artifacts.workspace["ws:root"]![1]!.content.head = "ss:0"; }) },

  // ---- contract v1 clauses (G0 blocking fixes)
  { clause: "I05.4", only: true, why: "controller grants a qualification citing nothing", state: () => mut((s) => {
    s.qualifications["q:extra"] = { id: "q:extra", key: { assessor: "extra", version: 1, scopeTag: "x" }, evidence: [], grantedBy: { kind: "controller" }, judgments: [] };
  }) },
  { clause: "I05.4", only: true, why: "qualification cites a supporting judgment that does not exist", state: () => mut((s) => {
    s.qualifications["q:extra"] = { id: "q:extra", key: { assessor: "extra", version: 1, scopeTag: "x" }, evidence: [], grantedBy: { kind: "root" }, judgments: ["j:missing"] };
  }) },
  { clause: "I05.4", only: true, why: "qualification supported by evidence plus a judgment by the qualified key itself", state: () => mut((s) => {
    s.qualifications["q:codex"]!.grantedBy = { kind: "controller" }; s.qualifications["q:codex"]!.evidence = [{ id: "art:obs", v: 1 }]; s.qualifications["q:codex"]!.judgments = ["j:review"];
  }) },
  { clause: "I05.5", only: true, why: "revocation without evidence or judgment (would clear a veto for free)", state: () => mut((s) => {
    s.qualifications["q:extra"] = { id: "q:extra", key: { assessor: "extra", version: 1, scopeTag: "x" }, evidence: [], grantedBy: { kind: "seed" }, judgments: [] };
    s.revocations["rv:x"] = { id: "rv:x", qualification: "q:extra", evidence: [], judgments: [] };
  }) },
  // also I07.5: n:research@2 and n:spike@2 still rest on the falsified Idea
  { clause: "I06.1", only: false, why: "accepted nodes realize a falsified Idea (premise invalid)", state: () => mut((s) => {
    s.judgments["j:test"]!.findings.push({ id: "f:idea", target: { kind: "idea", ref: { id: "i:root", v: 1 } }, class: "invalidated_assumption", evidence: [], diagnosis: "tok:d" });
    s.standing["idea:i:root@1"]!.invalid = { kind: "falsified", cause: { kind: "falsification", experiment: spikeKey, authority: ["j:test"], finding: { judgment: "j:test", finding: "f:idea" } }, event: "ev:f-idea" };
  }) },
  { clause: "I06.1", only: true, why: "accepted DAG targets a superseded Spec (premise not current)", state: () => mut((s) => {
    s.artifacts.spec["spec:root"]!.push({ ...clone(s.artifacts.spec["spec:root"]![0]!), v: 2, previous: { id: "spec:root", v: 1 }, authoredBy: { kind: "root" } });
  }) },
  { clause: "I06.4", only: true, why: "basis omits the Idea the node realizes", state: () => mut((s) => { s.standing[spikeKey]!.basis!.deps = ["node:dag:root@2/n:research"]; }) },
  { clause: "I07.1", only: true, why: "after a replan, a node goes stale for the supersession of its own revision (invalidate all history)", state: () => from(replannedState, (s) => {
    s.standing[spikeKey]!.invalid = { kind: "stale", cause: { kind: "superseded", subject: "node:dag:root@2/n:research" }, event: "ev:plan-3" };
  }) },
  { clause: "I07.1", only: true, why: "a node goes stale because the Idea it realizes was revised (decompose made i:root@2)", state: () => mut((s) => {
    s.standing[spikeKey]!.invalid = { kind: "stale", cause: { kind: "superseded", subject: "idea:i:root@1" }, event: "ev:decompose" };
  }) },
  { clause: "I07.1", only: true, why: "stale for a contract supersession that has not happened", state: () => mut((s) => { s.standing["artifact:art:impl@1"]!.invalid!.cause = { kind: "contract_superseded", contract: { id: "sheet:spike", v: 1 } }; }) },
  { clause: "I07.1", only: true, why: "stale for a revocation that does not exist", state: () => mut((s) => { s.standing["artifact:art:impl@1"]!.invalid!.cause = { kind: "revocation", revocation: "rv:none" }; }) },
  { clause: "I07.1", only: true, why: "stale for a dependency in its basis that is still valid", state: () => mut((s) => {
    s.standing["artifact:art:impl@1"]!.basis!.deps.push("node:dag:root@2/n:research");
    s.standing["artifact:art:impl@1"]!.invalid!.cause = { kind: "dependency", subject: "node:dag:root@2/n:research" };
  }) },
  { clause: "I07.1", only: true, why: "stale through a validity edge that is still valid (W4)", state: () => mut((s) => {
    s.standing[spikeKey]!.invalid = { kind: "stale", cause: { kind: "dependency", subject: "node:dag:root@2/n:research" }, event: "ev:x" };
  }) },
  { clause: "I07.1", only: true, why: "an unaccepted Idea marked stale for a dependency that is still valid", state: () => mut((s) => {
    s.ideas["i:build"] = [{ id: "i:build", v: 1, problem: { id: "p:root", v: 1 }, subproblems: [], description: "tok:b", deps: [{ id: "art:obs", v: 1 }], reuses: [], authoredBy: { kind: "agent", agent: "ag:neon", role: "orchestrator" } }];
    s.standing["idea:i:build@1"] = { subject: { kind: "idea", ref: { id: "i:build", v: 1 } }, tier: "proposed", invalid: { kind: "stale", cause: { kind: "dependency", subject: "artifact:art:obs@1" }, event: "ev:x" } };
  }) },
  { clause: "I07.2", only: true, why: "falsified by an experiment that neither tests the subject nor has a finding on it", state: () => mut((s) => {
    const c = s.standing["artifact:art:assume@1"]!.invalid!.cause; if (c.kind === "falsification") { c.experiment = "node:dag:root@2/n:research"; c.authority = ["j:research"]; }
  }) },
  { clause: "I07.2", only: true, why: "falsification authority is an accept on an optional slot", state: () => mut((s) => {
    s.artifacts.results["sheet:spike"]![0]!.content.slots.push({ id: "slot:opt", required: false, kind: "deterministic", accepts: [KEY.vitest] });
    s.judgments["j:opt"] = { ...clone(s.judgments["j:test"]!), id: "j:opt", slot: "slot:opt" };
    const c = s.standing["artifact:art:assume@1"]!.invalid!.cause; if (c.kind === "falsification") { c.authority = ["j:opt"]; c.finding = { judgment: "j:opt", finding: "f:assume" }; }
  }) },
  // also I04.3: the reject vetoes the spike node's own acceptance
  { clause: "I07.2", only: false, why: "falsification authority is a reject, not an accept", state: () => mut((s) => {
    s.judgments["j:neg"] = { ...clone(s.judgments["j:test"]!), id: "j:neg", verdict: "reject" };
    const c = s.standing["artifact:art:assume@1"]!.invalid!.cause; if (c.kind === "falsification") { c.authority = ["j:neg"]; c.finding = { judgment: "j:neg", finding: "f:assume" }; }
  }) },
  { clause: "I07.5", only: true, why: "an Idea whose dependency is falsified stays valid (S05: stale selectively)", state: () => mut((s) => {
    s.ideas["i:build"] = [{ id: "i:build", v: 1, problem: { id: "p:root", v: 1 }, subproblems: [], description: "tok:b", deps: [{ id: "art:assume", v: 1 }], reuses: [], authoredBy: { kind: "agent", agent: "ag:neon", role: "orchestrator" } }];
    s.standing["idea:i:build@1"] = { subject: { kind: "idea", ref: { id: "i:build", v: 1 } }, tier: "proposed" };
  }) },
  { clause: "I11.6", only: true, why: "an event is accepted after halt", state: () => from(halted(populatedState, "cancelled", { kind: "root" }), (s) => {
    s.log.push(clone<LogEntry>({ event: dispatchNeon, disposition: { kind: "accepted" }, fuel: 0, effects: [] }));
  }) },
  { clause: "I11.6", only: true, why: "an event charges fuel after halt", state: () => from(halted(populatedState, "cancelled", { kind: "root" }), (s) => {
    s.log.push(clone<LogEntry>({ event: dispatchNeon, disposition: { kind: "rejected", rejection: { event: "ev:t-dispatch", reason: "halted", class: "precondition" } }, fuel: 1, effects: [] }));
    s.fuel.remaining -= 1;
  }) },
  // also I11.7: fuel remains
  { clause: "I11.6", only: false, why: "a halt event claims fuel_exhausted", state: () => halted(populatedState, "fuel_exhausted") },
  { clause: "I11.6", only: true, why: "an accepted halt event but halt left unset", state: () => from(halted(populatedState, "cancelled", { kind: "root" }), (s) => { delete s.halt; }) },
  { clause: "I11.7", only: true, why: "halt root_accepted while the root DAG is unaccepted (P5)", state: () => halted(populatedState, "root_accepted") },

  // ---- contract v2 (G0 round 2): B2 assessor binding (D014)
  { clause: "I05.6", only: true, why: "a reviewer agent's judgment fills the deterministic test slot under the vitest key (R2-1a)", state: () => mut((s) => {
    s.judgments["j:fake"] = { ...clone(s.judgments["j:review"]!), id: "j:fake", slot: "slot:test", assessorKey: KEY.vitest, qualification: "q:vitest" };
    s.sheets["sheet:spike"]!.judgments.push("j:fake");
    s.standing[spikeKey]!.basis!.judgments["slot:test"] = "j:fake";
  }) },
  { clause: "I05.6", only: true, why: "a reviewer agent carries the human key (R2-1b)", state: () => mut((s) => { s.judgments["j:research"]!.assessor = { kind: "agent", agent: "ag:codex" }; }) },
  { clause: "I05.6", only: true, why: "a reviewer judges a subject other than its review target", state: () => mut((s) => {
    s.judgments["j:off"] = { ...clone(s.judgments["j:review"]!), id: "j:off", subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:research" }, contract: { id: "sheet:research", v: 1 } };
  }) },
  { clause: "I05.6", only: true, why: "a reviewer judges under another listed reviewer key than its own", state: () => mut((s) => {
    const other = { assessor: "claude", version: 1, scopeTag: "review" };
    s.policy.assessorKeys.reviewer.push(other);
    s.qualifications["q:claude"] = { id: "q:claude", key: other, evidence: [], grantedBy: { kind: "seed" }, judgments: [] };
    s.judgments["j:other"] = { ...clone(s.judgments["j:review"]!), id: "j:other", assessorKey: other, qualification: "q:claude" };
  }) },
  { clause: "I05.6", only: true, why: "an executor that carries a review key judges", state: () => mut((s) => {
    s.agents["ag:claude"]!.reviews = { target: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:spike" }, key: KEY.codex };
    s.judgments["j:ex"] = { ...clone(s.judgments["j:review"]!), id: "j:ex", assessor: { kind: "agent", agent: "ag:claude" } };
  }) },
  { clause: "I05.6", only: true, why: "the policy lists no reviewer key, yet a reviewer judges", state: () => mut((s) => { s.policy.assessorKeys.reviewer = []; }) },
  { clause: "I05.6", only: true, why: "a test runner carries the human key", state: () => mut((s) => {
    s.judgments["j:tr"] = { ...clone(s.judgments["j:research"]!), id: "j:tr", assessor: { kind: "external", source: "test-runner", id: "vitest" } };
  }) },
  { clause: "I05.6", only: true, why: "root judges under the test runner's key", state: () => mut((s) => {
    s.judgments["j:hv"] = { ...clone(s.judgments["j:test"]!), id: "j:hv", assessor: { kind: "external", source: "human", id: "root" }, findings: [] };
  }) },

  // ---- B3 falsification direction (D015)
  { clause: "I07.2", only: true, why: "the authority judgment is an accept with no finding (R2-2a: the v1 fixture)", state: () => mut((s) => { s.judgments["j:test"]!.findings = []; }) },
  { clause: "I07.2", only: true, why: "the cited finding is an uncertainty, not an invalidated assumption (R2-2b)", state: () => mut((s) => { s.judgments["j:test"]!.findings[0]!.class = "uncertainty"; }) },
  { clause: "I07.2", only: true, why: "the cited finding is about another subject", state: () => mut((s) => { s.judgments["j:test"]!.findings[0]!.target = { kind: "artifact", ref: { id: "art:obs", v: 1 } }; }) },
  { clause: "I07.2", only: true, why: "the cited finding sits in a judgment that is not cited as authority", state: () => mut((s) => {
    s.judgments["j:review"]!.findings = clone(s.judgments["j:test"]!.findings);
    const c = s.standing["artifact:art:assume@1"]!.invalid!.cause; if (c.kind === "falsification") c.finding = { judgment: "j:review", finding: "f:assume" };
  }) },
  { clause: "I07.2", only: true, why: "the cause names a finding ID the judgment does not have", state: () => mut((s) => {
    const c = s.standing["artifact:art:assume@1"]!.invalid!.cause; if (c.kind === "falsification") c.finding = { judgment: "j:test", finding: "f:none" };
  }) },
  // N8 survivors R06–R09 (weaken-r2.mjs): each conjunct of the authority rule has its own trace
  { clause: "I07.2", only: true, why: "the experiment is a proposed node, not accepted (R06)", state: () => mut((s) => {
    const build = { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:build" } as const;
    s.standing["node:dag:root@2/n:build"] = { subject: build, tier: "proposed" };
    s.judgments["j:bt"] = { ...clone(s.judgments["j:test"]!), id: "j:bt", subject: build, contract: { id: "sheet:build", v: 1 } };
    const c = s.standing["artifact:art:assume@1"]!.invalid!.cause;
    if (c.kind === "falsification") { c.experiment = "node:dag:root@2/n:build"; c.authority = ["j:bt"]; c.finding = { judgment: "j:bt", finding: "f:assume" }; }
  }) },
  { clause: "I07.2", only: true, why: "an accepted experiment falsifies itself (R07)", state: () => mut((s) => {
    s.judgments["j:test"]!.findings.push({ id: "f:self", target: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:spike" }, class: "invalidated_assumption", evidence: [], diagnosis: "tok:d" });
    s.standing[spikeKey]!.invalid = { kind: "falsified", cause: { kind: "falsification", experiment: spikeKey, authority: ["j:test"], finding: { judgment: "j:test", finding: "f:self" } }, event: "ev:f-self" };
  }) },
  { clause: "I07.2", only: true, why: "the authority judgment, with the finding, judges another node (R08)", state: () => mut((s) => {
    s.judgments["j:research"]!.findings = clone(s.judgments["j:test"]!.findings);
    const c = s.standing["artifact:art:assume@1"]!.invalid!.cause; if (c.kind === "falsification") { c.authority = ["j:research"]; c.finding = { judgment: "j:research", finding: "f:assume" }; }
  }) },
  { clause: "I07.2", only: true, why: "the authority judgment, with the finding, is unqualified (R09)", state: () => mut((s) => {
    s.judgments["j:t2"] = { ...clone(s.judgments["j:test"]!), id: "j:t2" };
    delete s.judgments["j:t2"]!.qualification;
    const c = s.standing["artifact:art:assume@1"]!.invalid!.cause; if (c.kind === "falsification") { c.authority = ["j:t2"]; c.finding = { judgment: "j:t2", finding: "f:assume" }; }
  }) },

  // ---- N3 Spec premises (D018), N7 basis equality (D022), N4 authoritative support (D019)
  // also I07.5: dag:child@1 still valid through the invalid Spec
  { clause: "I06.1", only: false, why: "the root Idea the Spec selects is falsified; the child DAG on that Spec stays accepted (R2-6)", state: () => mut((s) => {
    s.judgments["j:test"]!.findings.push({ id: "f:root", target: { kind: "idea", ref: { id: "i:root", v: 1 } }, class: "invalidated_assumption", evidence: [], diagnosis: "tok:d" });
    s.standing["idea:i:root@1"]!.invalid = { kind: "falsified", cause: { kind: "falsification", experiment: spikeKey, authority: ["j:test"], finding: { judgment: "j:test", finding: "f:root" } }, event: "ev:f-root" };
    for (const k of [spikeKey, "node:dag:root@2/n:research"]) s.standing[k]!.invalid = { kind: "stale", cause: { kind: "dependency", subject: "idea:i:root@1" }, event: "ev:f-root" };
  }) },
  // also I06.1: accepted dag:child@1's target Spec premise is invalid, transitively
  { clause: "I07.5", only: false, why: "a Spec assumption is falsified; the Spec and the DAG targeting it stay valid", state: () => mut((s) => {
    s.artifacts.spec["spec:root"]![0]!.content.assumptions = [{ id: "art:assume", v: 1 }];
  }) },
  { clause: "I06.4", only: true, why: "an unrelated accepted DAG padded into a node's basis (R2-8 padding)", state: () => mut((s) => { s.standing["node:dag:root@2/n:research"]!.basis!.deps.push("artifact:dag:child@1"); }) },
  // also I10.5 (contract v3): n:build writes a workspace and its acceptance names no integration
  { clause: "I06.4", only: false, why: "a delegating node lists two child aggregates", state: () => mut((s) => {
    s.judgments["j:build"] = { ...clone(s.judgments["j:test"]!), id: "j:build", subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:build" }, contract: { id: "sheet:build", v: 1 }, findings: [] };
    s.standing["node:dag:root@2/n:build"] = { subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:build" }, tier: "accepted",
      basis: { contract: { id: "sheet:build", v: 1 }, judgments: { "slot:test": "j:build" }, deps: ["node:dag:root@2/n:spike", "idea:i:root@1", "artifact:dag:child@1", "artifact:dag:child@1"], qualifications: ["q:vitest"], event: "ev:b" } };
  }) },
  { clause: "I05.4", only: true, why: "a controller qualification supported by an unqualified reject (R2-3)", state: () => mut((s) => {
    s.judgments["j:unq"] = { ...clone(s.judgments["j:research"]!), id: "j:unq", verdict: "reject" };
    delete s.judgments["j:unq"]!.qualification;
    s.qualifications["q:new"] = { id: "q:new", key: { assessor: "neon2", version: 1, scopeTag: "review" }, evidence: [], grantedBy: { kind: "controller" }, judgments: ["j:unq"] };
  }) },
  // also I13.6 (the supporting judgment is filed under a sheet that does not judge its subject)
  { clause: "I05.4", only: false, why: "a controller qualification supported by a qualified reject", state: () => mut((s) => {
    s.judgments["j:rej"] = { ...clone(s.judgments["j:research"]!), id: "j:rej", verdict: "reject", subject: { kind: "artifact", ref: { id: "art:obs", v: 1 } } };
    s.qualifications["q:new"] = { id: "q:new", key: { assessor: "neon2", version: 1, scopeTag: "review" }, evidence: [], grantedBy: { kind: "controller" }, judgments: ["j:rej"] };
  }) },
  // also I13.6 (as above)
  { clause: "I05.4", only: false, why: "a controller qualification supported by an accept whose qualification is revoked", state: () => mut((s) => {
    s.qualifications["q:old"] = { id: "q:old", key: { assessor: "old", version: 1, scopeTag: "x" }, evidence: [], grantedBy: { kind: "seed" }, judgments: [] };
    s.revocations["rv:old"] = { id: "rv:old", qualification: "q:old", evidence: [{ id: "ws:root", v: 1 }], judgments: [] };
    s.judgments["j:old"] = { ...clone(s.judgments["j:research"]!), id: "j:old", subject: { kind: "artifact", ref: { id: "art:obs", v: 1 } }, assessorKey: { assessor: "old", version: 1, scopeTag: "x" }, qualification: "q:old" };
    s.policy.assessorKeys.human.push({ assessor: "old", version: 1, scopeTag: "x" });
    s.qualifications["q:new"] = { id: "q:new", key: { assessor: "neon2", version: 1, scopeTag: "review" }, evidence: [], grantedBy: { kind: "controller" }, judgments: ["j:old"] };
  }) },
  { clause: "I05.4", only: true, why: "a controller qualification supported only by the root Problem ref, tier proposed (R2-3)", state: () => mut((s) => {
    s.qualifications["q:new2"] = { id: "q:new2", key: { assessor: "claude", version: 1, scopeTag: "review" }, evidence: [{ id: "p:root", v: 1 }], grantedBy: { kind: "controller" }, judgments: [] };
  }) },
  // also I13.6 (as above)
  { clause: "I05.4", only: false, why: "a controller qualification supported by an accept whose qualification has another key", state: () => mut((s) => {
    s.judgments["j:wq"] = { ...clone(s.judgments["j:research"]!), id: "j:wq", subject: { kind: "artifact", ref: { id: "art:obs", v: 1 } }, qualification: "q:vitest" };
    s.qualifications["q:new"] = { id: "q:new", key: { assessor: "neon2", version: 1, scopeTag: "review" }, evidence: [], grantedBy: { kind: "controller" }, judgments: ["j:wq"] };
  }) },
  { clause: "I05.4", only: true, why: "a controller qualification supported by an authorized but falsified ref", state: () => mut((s) => {
    s.qualifications["q:new"] = { id: "q:new", key: { assessor: "neon2", version: 1, scopeTag: "review" }, evidence: [{ id: "art:assume", v: 1 }], grantedBy: { kind: "controller" }, judgments: [] };
  }) },
  { clause: "I05.5", only: true, why: "a revocation supported only by a ref with no standing", state: () => mut((s) => {
    s.revocations["rv:x"] = { id: "rv:x", qualification: "q:codex", evidence: [{ id: "art:obs", v: 1 }], judgments: [] };
    s.standing[spikeKey]!.invalid = { kind: "stale", cause: { kind: "revocation", revocation: "rv:x" }, event: "ev:rv" };
  }) },
  { clause: "I05.4", only: true, why: "an agent-granted qualification with authoritative support (R12)", state: () => mut((s) => {
    s.qualifications["q:codex"]!.grantedBy = { kind: "agent", agent: "ag:neon", role: "orchestrator" }; s.qualifications["q:codex"]!.evidence = [{ id: "ws:root", v: 1 }];
  }) },
  // also I06.1 (n:build's Idea premise is invalid two hops down) — R02: invalidation through three hops
  { clause: "I07.5", only: false, why: "a node realizes an Idea whose dependency rests on a falsified assumption (three hops, R02)", state: () => mut((s) => {
    s.artifacts.other["art:mid"] = [{ ...clone(s.artifacts.other["art:obs"]![0]!), id: "art:mid", dependsOn: [{ id: "art:assume", v: 1 }] }];
    s.ideas["i:build"] = [{ id: "i:build", v: 1, problem: { id: "p:root", v: 1 }, subproblems: [], description: "tok:b", deps: [{ id: "art:mid", v: 1 }], reuses: [], authoredBy: { kind: "agent", agent: "ag:neon", role: "orchestrator" } }];
    s.artifacts.dag["dag:root"]![1]!.content.nodes[2]!.idea = { id: "i:build", v: 1 };
    s.judgments["j:build"] = { ...clone(s.judgments["j:test"]!), id: "j:build", subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:build" }, contract: { id: "sheet:build", v: 1 }, findings: [] };
    s.standing["node:dag:root@2/n:build"] = { subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:build" }, tier: "accepted",
      basis: { contract: { id: "sheet:build", v: 1 }, judgments: { "slot:test": "j:build" }, deps: ["node:dag:root@2/n:spike", "idea:i:build@1", "artifact:dag:child@1"], qualifications: ["q:vitest"], event: "ev:b" } };
  }) },

  // ---- deferred items 15–18 (D024–D027)
  { clause: "I09.7", only: true, why: "the review reserve is moved into free (P12)", state: () => mut((s) => { s.budget.reserve = 0; s.budget.free += 8; }) },
  { clause: "I09.7", only: true, why: "the seeded reserve is below reviewReserveMin", state: () => mut((s) => { s.policy.reviewReserveMin = 20; }) },
  { clause: "I09.8", only: true, why: "the running orchestrator's reservation is settled (P14)", state: () => mut((s) => { const r = s.reservations["rs:neon2"]!; r.state = "settled"; r.charged = 11; r.held = 0; s.budget.spent += 11; }) },
  { clause: "I11.2", only: true, why: "an open work reservation on n:spike counts against the retry bound (P11)", state: () => mut((s) => {
    s.policy.maxRetries = 1;
    s.agents["ag:x"] = { ...clone(s.agents["ag:claude"]!), id: "ag:x", reservation: "rs:x", status: "queued" };
    s.agents["ag:neon"]!.children.push("ag:x");
    s.reservations["rs:x"] = { ...clone(s.reservations["rs:neon2"]!), id: "rs:x", actor: "ag:x", envelope: 5, held: 5, contract: { id: "sheet:spike", v: 1 } };
    s.reservations["rs:neon"]!.held -= 5;
  }) },
  { clause: "I13.4", only: true, why: "the root DAG aggregate cites only the Spec as evidence (P7)", state: () => mut((s) => {
    s.judgments["j:agg"] = { ...clone(s.judgments["j:child-agg"]!), id: "j:agg", subject: { kind: "artifact", ref: { id: "dag:root", v: 2 } }, contract: { id: "sheet:root", v: 1 }, slot: "slot:human", evidence: [{ id: "spec:root", v: 1 }] };
    s.standing["artifact:dag:root@2"] = { subject: { kind: "artifact", ref: { id: "dag:root", v: 2 } }, tier: "accepted",
      basis: { contract: { id: "sheet:root", v: 1 }, judgments: { "slot:human": "j:agg" }, deps: ["artifact:spec:root@1"], qualifications: ["q:human"], event: "ev:agg" } };
  }) },
  { clause: "I03.7", only: true, why: "the executor authors a DAG revision (P9)", state: () => mut((s) => { s.artifacts.dag["dag:root"]![1]!.authoredBy = { kind: "agent", agent: "ag:claude", role: "executor" }; }) },
  { clause: "I03.7", only: true, why: "the controller authors a Spec version", state: () => mut((s) => { s.artifacts.spec["spec:root"]![0]!.authoredBy = { kind: "controller" }; }) },
  // contract v3 (G0 round 3)
  { clause: "I10.5", only: true, why: "a workspace-writing node accepted by commit: no integration, head unchanged (N2)", state: () => mut((s) => {
    delete s.integrations["ig:1"]; s.artifacts.workspace["ws:root"]!.pop();
    delete s.standing[spikeKey]!.basis!.integration; delete s.standing[spikeKey]!.basis!.base;
  }) },
  // also I13.6 (the judgment filed under the other node's sheet)
  { clause: "I06.3", only: false, why: "a node accepted under another node's weaker sheet (P1)", state: () => mut((s) => {
    const research = { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:research" } as const;
    s.judgments["j:wrongsheet"] = { ...clone(s.judgments["j:test"]!), id: "j:wrongsheet", subject: research, contract: { id: "sheet:build", v: 1 }, findings: [] };
    s.sheets["sheet:build"]!.judgments.push("j:wrongsheet");
    s.standing["node:dag:root@2/n:research"]!.basis = { contract: { id: "sheet:build", v: 1 }, judgments: { "slot:test": "j:wrongsheet" }, deps: ["idea:i:root@1"], qualifications: ["q:vitest"], event: "ev:commit-research" };
  }) },
  // also I13.6 (as above)
  { clause: "I06.3", only: false, why: "an artifact authored by an agent whose attempt is on another node is accepted under the lister's sheet (D038)", state: () => from(libAccepted, (s) => {
    s.artifacts.other["art:lib"]![0]!.authoredBy = { kind: "agent", agent: "ag:claude", role: "executor" };
  }) },
  // also I13.6 (as above)
  { clause: "I06.3", only: false, why: "an artifact its author's attempt does not list is accepted", state: () => from(libAccepted, (s) => { s.attempts["at:x"]!.outputRefs = []; }) },
  // also I13.6 (as above)
  { clause: "I06.3", only: false, why: "an artifact only an observation attempt produced is accepted", state: () => from(libAccepted, (s) => { s.attempts["at:x"]!.disposition = "observation"; }) },
  // also I13.6 (as above)
  { clause: "I06.3", only: false, why: "an artifact only a blocked attempt produced is accepted", state: () => from(libAccepted, (s) => { s.attempts["at:x"]!.outcome = "blocked"; }) },
];

const dispatchNeon: Event = { id: "ev:t-dispatch", at: 1, kind: "dispatch", actor: { kind: "controller" }, payload: { agent: "ag:neon" } };

const stepCases: StepCase[] = [
  { clause: "I03.T1", why: "an executor spawns a managed child", step: () => {
    const e: Event = { id: "ev:t-spawn", at: 130, kind: "requestSpawn", actor: { kind: "agent", agent: "ag:claude", epoch: 0 },
      payload: { child: "ag:x", role: "executor", assignment: populatedState.agents["ag:claude"]!.assignment, reservation: "rs:x", purpose: "work", envelope: 1, deadline: 900, inputRefs: [], baseSnapshot: "ss:1" } };
    return [populatedState, stepTo(populatedState, e, { kind: "accepted" })];
  } },
  { clause: "I06.T1", why: "commit accepts under a contract already superseded in the pre-state", step: () => {
    const prev = mut((s) => {
      delete s.standing["artifact:dag:child@1"];
      s.artifacts.results["sheet:child"]!.push({ ...clone(s.artifacts.results["sheet:child"]![0]!), v: 2, previous: { id: "sheet:child", v: 1 }, authoredBy: { kind: "root" } });
    });
    const e: Event = { id: "ev:commit-child", at: 130, kind: "commit", actor: { kind: "controller" }, payload: { subject: { kind: "artifact", ref: { id: "dag:child", v: 1 } }, sheet: "sheet:child" } };
    return [prev, stepTo(prev, e, { kind: "accepted" }, 2, (n) => { n.standing["artifact:dag:child@1"] = clone(populatedState.standing["artifact:dag:child@1"]!); })];
  } },
  { clause: "I08.T1", why: "an earlier judgment is overwritten", step: () => [populatedState, stepTo(populatedState, dispatchNeon, { kind: "accepted" }, 1, (n) => { n.judgments["j:test"]!.verdict = "reject"; })] },
  { clause: "I08.T1", why: "an invalidation is cleared (same hash restores authority)", step: () => [populatedState, stepTo(populatedState, dispatchNeon, { kind: "accepted" }, 1, (n) => { delete n.standing["artifact:art:impl@1"]!.invalid; })] },
  { clause: "I08.T2", why: "a rejected event moves budget", step: () => [seedState, stepTo(seedState, dispatchNeon, { kind: "rejected", rejection: { event: "ev:t-dispatch", reason: "no_worker_slot", class: "resource" } }, 1, (n) => { n.budget.free -= 1; n.budget.spent += 1; })] },
  { clause: "I08.T3", why: "a repeated event ID is processed again", step: () => [seedState, stepTo(seedState, seedState.log[0]!.event, { kind: "accepted" })] },
  { clause: "I09.T1", why: "a settled reservation is settled again", step: () => {
    const e: Event = { id: "ev:t-settle", at: 130, kind: "settle", actor: { kind: "controller" }, payload: { reservation: "rs:claude" } };
    return [populatedState, stepTo(populatedState, e, { kind: "accepted" })];
  } },
  { clause: "I11.T1", why: "a zero-cost step while running (meta-cycle)", step: () => [seedState, stepTo(seedState, dispatchNeon, { kind: "rejected", rejection: { event: "ev:t-dispatch", reason: "no_worker_slot", class: "resource" } }, 0)] },

  // ---- conjuncts the G0 weakening script showed untested (W1, W5, W6)
  ...integrateCases(),
  { clause: "I03.T1", why: "an orchestrator's spawned child is parented elsewhere", step: () => {
    const e: Event = { id: "ev:t-spawn2", at: 130, kind: "requestSpawn", actor: { kind: "agent", agent: "ag:neon2", epoch: 0 },
      payload: { child: "ag:x", role: "executor", assignment: populatedState.agents["ag:neon2"]!.assignment, reservation: "rs:x", purpose: "work", envelope: 1, deadline: 900, inputRefs: [], baseSnapshot: "ss:1" } };
    return [populatedState, stepTo(populatedState, e, { kind: "accepted" }, 1, (n) => { n.agents["ag:x"] = { ...clone(n.agents["ag:claude"]!), id: "ag:x", parent: "ag:neon", reservation: "rs:x", status: "queued" }; })];
  } },
  { clause: "I03.T1", why: "an orchestrator steers an actor that is not its child", step: () => {
    const e: Event = { id: "ev:t-steer", at: 130, kind: "proposeSteering", actor: { kind: "agent", agent: "ag:neon2", epoch: 0 },
      payload: { target: "ag:claude", message: "m:steer", directive: "tok:d", evidence: [] } };
    return [populatedState, stepTo(populatedState, e, { kind: "accepted" })];
  } },
  { clause: "I03.T2", why: "a waiting actor authors an accepted event (D095, S09j)", step: () => {
    const e: Event = { id: "ev:t-yield", at: 130, kind: "yield", actor: { kind: "agent", agent: "ag:neon", epoch: 0 }, payload: { awaiting: "children" } };
    return [populatedState, stepTo(populatedState, e, { kind: "accepted" })];
  } },
  { clause: "I03.T2", why: "a queued actor authors an accepted event (D095, S09e)", step: () => {
    const prev = mut((s) => { s.agents["ag:neon2"]!.status = "queued"; s.slots.holders = []; });
    const e: Event = { id: "ev:t-yield2", at: 130, kind: "yield", actor: { kind: "agent", agent: "ag:neon2", epoch: 0 }, payload: { awaiting: "children" } };
    return [prev, stepTo(prev, e, { kind: "accepted" })];
  } },
  { clause: "I08.T1", why: "an earlier Problem version is rewritten in place", step: () => [populatedState, stepTo(populatedState, dispatchNeon, { kind: "accepted" }, 1, (n) => { n.problems["p:root"]![0]!.objective = "tok:rewritten"; })] },

  // ---- contract v1 transition clauses
  { clause: "I11.T2", why: "an accepted settle after halt spends budget at fuel 0 (P1)", step: () => {
    const prev = halted(populatedState, "cancelled", { kind: "root" });
    const e: Event = { id: "ev:after-halt", at: 130, kind: "settle", actor: { kind: "controller" }, payload: { reservation: "rs:neon2" } };
    return [prev, stepTo(prev, e, { kind: "accepted" }, 0, (n) => { const r = n.reservations["rs:neon2"]!; r.state = "settled"; r.charged = 11; r.held = 0; n.budget.spent += 11; })];
  } },
  { clause: "I11.T2", why: "a rejected event charges fuel after halt", step: () => {
    const prev = halted(populatedState, "cancelled", { kind: "root" });
    return [prev, stepTo(prev, dispatchNeon, { kind: "rejected", rejection: { event: "ev:t-dispatch", reason: "halted", class: "precondition" } }, 1)];
  } },
  { clause: "I11.T2", why: "a rejected event rewrites the halt reason", step: () => {
    const prev = halted(populatedState, "cancelled", { kind: "root" });
    return [prev, stepTo(prev, dispatchNeon, { kind: "rejected", rejection: { event: "ev:t-dispatch", reason: "halted", class: "precondition" } }, 0, (n) => { n.halt = "no_legal_action"; })];
  } },
  { clause: "I05.T1", why: "an agent refine stores a root-authored contract that drops a required slot (P13)", step: () => {
    const base = clone(populatedState.artifacts.results["sheet:build"]![0]!);
    const nextV = { ...base, v: 2, previous: { id: "sheet:build", v: 1 }, authoredBy: { kind: "root" }, content: { ...base.content, slots: [] } } as const;
    const e: Event = { id: "ev:forge", at: 130, kind: "refine", actor: { kind: "agent", agent: "ag:neon2", epoch: 0 }, payload: { target: { id: "sheet:build", v: 1 }, next: nextV as never, evidence: [], reason: "new_evidence" } };
    return [populatedState, stepTo(populatedState, e, { kind: "accepted" }, 1, (n) => {
      n.artifacts.results["sheet:build"]!.push(clone(nextV) as never);
      n.standing["artifact:sheet:build@2"] = { subject: { kind: "artifact", ref: { id: "sheet:build", v: 2 } }, tier: "proposed" };
    })];
  } },
  { clause: "I05.T1", why: "a controller qualify records the qualification as root-granted", step: () => {
    const q = { id: "q:new", key: { assessor: "new", version: 1, scopeTag: "x" }, evidence: [{ id: "art:obs", v: 1 }], grantedBy: { kind: "root" }, judgments: [] } as const;
    const e: Event = { id: "ev:t-qualify", at: 130, kind: "qualify", actor: { kind: "controller" }, payload: { qualification: q } };
    return [populatedState, stepTo(populatedState, e, { kind: "accepted" }, 1, (n) => { n.qualifications["q:new"] = clone(q); })];
  } },
  { clause: "I06.T1", why: "commit accepts a DAG whose target Spec was superseded in the pre-state", step: () => {
    const prev = mut((s) => {
      delete s.standing["artifact:dag:child@1"];
      s.artifacts.spec["spec:root"]!.push({ ...clone(s.artifacts.spec["spec:root"]![0]!), v: 2, previous: { id: "spec:root", v: 1 }, authoredBy: { kind: "root" } });
    });
    const e: Event = { id: "ev:commit-child", at: 130, kind: "commit", actor: { kind: "controller" }, payload: { subject: { kind: "artifact", ref: { id: "dag:child", v: 1 } }, sheet: "sheet:child" } };
    return [prev, stepTo(prev, e, { kind: "accepted" }, 2, (n) => { n.standing["artifact:dag:child@1"] = clone(populatedState.standing["artifact:dag:child@1"]!); })];
  } },

  // ---- contract v2 (G0 round 2)
  { clause: "I06.T1", why: "an accepted settle mints the spike's acceptance (R2-4b: only commit and integrate accept)", step: () => {
    const prev = mut((s) => { delete s.standing[spikeKey]; });
    const e: Event = { id: "ev:integrate-1", at: 130, kind: "settle", actor: { kind: "controller" }, payload: { reservation: "rs:neon2" } };
    return [prev, stepTo(prev, e, { kind: "accepted" }, 1, (n) => { n.standing[spikeKey] = clone(populatedState.standing[spikeKey]!); })];
  } },
  { clause: "I06.T1", why: "a commit accepts a subject whose basis names another event", step: () => {
    const prev = mut((s) => { delete s.standing["artifact:dag:child@1"]; });
    const e: Event = { id: "ev:commit-other", at: 130, kind: "commit", actor: { kind: "controller" }, payload: { subject: { kind: "artifact", ref: { id: "dag:child", v: 1 } }, sheet: "sheet:child" } };
    return [prev, stepTo(prev, e, { kind: "accepted" }, 2, (n) => { n.standing["artifact:dag:child@1"] = clone(populatedState.standing["artifact:dag:child@1"]!); })];
  } },
  { clause: "I05.T1", why: "ag:neon2 appends an artifact stamped as ag:neon, same kind, other agent (R11)", step: () => {
    const v = { ...clone(populatedState.artifacts.other["art:obs"]![0]!), id: "art:new" as const, authoredBy: { kind: "agent", agent: "ag:neon", role: "orchestrator" } as const };
    const e: Event = { id: "ev:imp", at: 130, kind: "checkpoint", actor: { kind: "agent", agent: "ag:neon2", epoch: 0 }, payload: { dag: { id: "dag:root", v: 2 }, checkpoint: "cp:spike", artifacts: [v], evidence: [] } };
    return [populatedState, stepTo(populatedState, e, { kind: "accepted" }, 1, (n) => { n.artifacts.other["art:new"] = [clone(v)]; })];
  } },
  { clause: "I05.T2", why: "a verifier records a judgment under a key that is not its own", step: () => {
    const j = { ...clone(populatedState.judgments["j:test"]!), id: "j:v2", findings: [], assessorKey: KEY.codex, qualification: "q:codex" } as Judgment;
    const e: Event = { id: "ev:rj", at: 130, kind: "recordJudgment", actor: { kind: "verifier", id: "vitest", key: KEY.vitest }, payload: { judgment: j } };
    return [populatedState, stepTo(populatedState, e, { kind: "accepted" }, 1, (n) => { n.judgments["j:v2"] = clone(j); })];
  } },
  { clause: "I05.T2", why: "a verifier records a judgment stamped with another assessor id", step: () => {
    const j = { ...clone(populatedState.judgments["j:test"]!), id: "j:v3", findings: [], assessor: { kind: "external", source: "test-runner", id: "jest" } } as Judgment;
    const e: Event = { id: "ev:rj", at: 130, kind: "recordJudgment", actor: { kind: "verifier", id: "vitest", key: KEY.vitest }, payload: { judgment: j } };
    return [populatedState, stepTo(populatedState, e, { kind: "accepted" }, 1, (n) => { n.judgments["j:v3"] = clone(j); })];
  } },
  { clause: "I05.T2", why: "root records a judgment under the test runner's key", step: () => {
    const j = { ...clone(populatedState.judgments["j:test"]!), id: "j:r2", findings: [], assessor: { kind: "external", source: "human", id: "root" } } as Judgment;
    const e: Event = { id: "ev:rj", at: 130, kind: "recordJudgment", actor: { kind: "root" }, payload: { judgment: j } };
    return [populatedState, stepTo(populatedState, e, { kind: "accepted" }, 1, (n) => { n.judgments["j:r2"] = clone(j); })];
  } },
  { clause: "I05.T2", why: "a reviewer's return carries a judgment under a key other than its spawn-fixed key", step: () => {
    const prev = mut((s) => { s.agents["ag:codex"]!.status = "running"; s.slots.holders.push("ag:codex"); });
    const j = { ...clone(populatedState.judgments["j:review"]!), id: "j:rv2", assessorKey: KEY.vitest, qualification: "q:vitest" } as Judgment;
    const e: Event = { id: "ev:rv", at: 130, kind: "submitReturn", actor: { kind: "agent", agent: "ag:codex", epoch: 0 }, payload: { reservation: "rs:codex", attempt: "at:rv2", outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: 0, judgments: [j] } };
    return [prev, stepTo(prev, e, { kind: "accepted" }, 1, (n) => { n.judgments["j:rv2"] = clone(j); })];
  } },
  { clause: "I05.T2", why: "the clock records a judgment", step: () => {
    const j = { ...clone(populatedState.judgments["j:test"]!), id: "j:ck", findings: [] } as Judgment;
    return [populatedState, stepTo(populatedState, { id: "ev:ck", at: 130, kind: "tick", actor: { kind: "clock" }, payload: { to: 130 } }, { kind: "accepted" }, 1, (n) => { n.judgments["j:ck"] = clone(j); })];
  } },
  { clause: "I11.T3", why: "a halt deadline whose own at moves the clock to the deadline (R2-5b)", step: () => [populatedState, halted(populatedState, "deadline", { kind: "controller" }, 1000)] },
  { clause: "I11.T3", why: "a root halt cancelled that also moves budget", step: () => {
    const next = halted(populatedState, "cancelled", { kind: "root" });
    return [populatedState, from(next, (n) => { n.budget.free -= 1; n.budget.spent += 1; })];
  } },
  { clause: "I11.T3", why: "a halt step that records no halted effect", step: () => {
    const next = halted(populatedState, "cancelled", { kind: "root" });
    return [populatedState, from(next, (n) => { n.log.at(-1)!.effects = []; n.pendingEffects = []; })];
  } },
  { clause: "I11.T3", why: "the controller halts cancelled (only root may)", step: () => [populatedState, halted(populatedState, "cancelled", { kind: "controller" }, 130)] },
  { clause: "I06.T1", why: "a settle turns an authorized standing into an accepted one", step: () => {
    const prev = mut((s) => { s.standing[spikeKey] = { subject: s.standing[spikeKey]!.subject, tier: "authorized" }; });
    const e: Event = { id: "ev:integrate-1", at: 130, kind: "settle", actor: { kind: "controller" }, payload: { reservation: "rs:neon2" } };
    return [prev, stepTo(prev, e, { kind: "accepted" }, 1, (n) => { n.standing[spikeKey] = clone(populatedState.standing[spikeKey]!); })];
  } },
  { clause: "I06.T1", why: "commit accepts a node of a DAG revision that is no longer current (contract v3)", step: () => {
    const prev = from(replannedState, (s) => { delete s.standing["node:dag:root@2/n:research"]; });
    const e: Event = { id: "ev:commit-research", at: 130, kind: "commit", actor: { kind: "controller" }, payload: { subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:research" }, sheet: "sheet:research" } };
    return [prev, stepTo(prev, e, { kind: "accepted" }, 2, (n) => { n.standing["node:dag:root@2/n:research"] = clone(populatedState.standing["node:dag:root@2/n:research"]!); })];
  } },
  { clause: "I11.T3", why: "a halt step whose clock is not its at", step: () => {
    const next = halted(populatedState, "cancelled", { kind: "root" }, 130);
    return [populatedState, from(next, (n) => { n.clock = 125; })];
  } },
];

/**
 * I06.T1, integrate half (W1). The pre-state is populatedState before ig:1: the spike node is not
 * yet accepted and ws:root is at v1. Each case is fresh on the commit half (deps accepted and
 * current, contract current, qualifications unrevoked) and breaks exactly one integrate conjunct.
 */
function integrateCases(): StepCase[] {
  const before = (f: (s: M) => void = () => {}): State => mut((s) => {
    delete s.standing[spikeKey]; delete s.integrations["ig:1"]; s.artifacts.workspace["ws:root"]!.pop(); f(s);
  });
  const e: Event = { id: "ev:integrate-1", at: 130, kind: "integrate", actor: { kind: "controller" },
    payload: { integration: "ig:1", workspace: "ws:root", node: { dag: { id: "dag:root", v: 2 }, node: "n:spike" }, attempt: "at:claude", sheet: "sheet:spike" } };
  const integrate = (prev: State): [State, State] => [prev, stepTo(prev, e, { kind: "accepted" }, 2, (n) => {
    n.standing[spikeKey] = clone(populatedState.standing[spikeKey]!);
    n.integrations["ig:1"] = clone(populatedState.integrations["ig:1"]!);
    n.artifacts.workspace["ws:root"]!.push(clone(populatedState.artifacts.workspace["ws:root"]![1]!));
  })];
  return [
    { clause: "I06.T1", why: "integrate accepts an observation attempt (stale completion) with a current epoch", step: () => integrate(before((s) => { s.attempts["at:claude"]!.disposition = "observation"; })) },
    { clause: "I06.T1", why: "integrate accepts an attempt from an older epoch of its actor", step: () => integrate(before((s) => { s.agents["ag:claude"]!.epoch = 1; })) },
    { clause: "I06.T1", why: "integrate accepts a candidate whose base is no longer the head", step: () => integrate(before((s) => {
      s.snapshots["ss:h"] = { id: "ss:h", workspace: "ws:root", parent: "ss:0", writeSet: [], fingerprint: "fh" };
      s.artifacts.workspace["ws:root"]![0]!.content.head = "ss:h";
    })) },
    // contract v3.5 (G0 r5 F3): the three conjuncts the integrate row needs beside freshness
    { clause: "I06.T1", why: "integrate accepts an attempt whose outcome is not completed (G0 r5 F3)", step: () => integrate(before((s) => { s.attempts["at:claude"]!.outcome = "partial"; })) },
    { clause: "I06.T1", why: "integrate accepts an attempt of another node than the payload's (G0 r5 F3)", step: () => integrate(before((s) => { s.attempts["at:claude"]!.node = { dag: { id: "dag:root", v: 2 }, node: "n:build" }; })) },
    { clause: "I06.T1", why: "integrate accepts an attempt whose reservation has purpose review (G0 r5 F3)", step: () => integrate(before((s) => { s.reservations["rs:claude"]!.purpose = "review"; })) },
  ];
}

// ---- contract v3.5 (FV05): clauses added from the carry-forward rows
const reviewItemId = Object.keys(populatedState.reviewQueue)[0]! as keyof typeof populatedState.reviewQueue;
stateCases.push(
  { clause: "I03.8", only: true, why: "an actor's assignment pins a contract version its node does not carry (G0 r5 F2)", state: () => mut((s) => { const cur = s.agents["ag:claude"]!.assignment.contract.id; s.agents["ag:claude"]!.assignment.contract = { id: (Object.keys(s.artifacts.results) as `sheet:${string}`[]).find((id) => id !== cur)!, v: 1 }; }) },
  { clause: "I03.8", only: true, why: "an actor's assignment names a node its DAG revision does not have", state: () => mut((s) => { s.agents["ag:claude"]!.assignment.node = "n:ghost"; }) },
  { clause: "I13.6", only: true, why: "a judgment of a Problem is filed under a sheet (no subject but a node, a DAG or a produced artifact has one)", state: () => mut((s) => {
    const j = { ...clone(s.judgments["j:test"]!), id: "j:p" as const, subject: { kind: "problem" as const, ref: { id: "p:root" as const, v: 1 } } };
    s.judgments["j:p"] = j;
    s.sheets[j.contract.id]!.judgments.push("j:p");
  }) },
  { clause: "I13.6", only: true, why: "a judgment of one node is filed under another node's sheet and sits in that sheet's ledger", state: () => mut((s) => {
    const j = { ...clone(s.judgments["j:test"]!), id: "j:w" as const, contract: { id: "sheet:build" as const, v: 1 } };
    s.judgments["j:w"] = j;
    s.sheets["sheet:build"]!.judgments.push("j:w");
  }) },
  // also I11.7: with an actor still active the halt does not hold; the clause under test is the unjudged integrable attempt
  { clause: "I11.8", only: false, why: "a quiet halt leaves a completed attempt of the spike integrable and judged by nobody", state: () => halted(mut((s) => {
    delete s.standing[spikeKey]; delete s.integrations["ig:1"]; s.artifacts.workspace["ws:root"]!.pop();
    for (const j of Object.values(s.judgments)) delete (j as { attempt?: string }).attempt;
  }), "no_legal_action") },
);
stepCases.push(
  { clause: "I06.T2", why: "a commit of one DAG also newly accepts an unrelated artifact (G0 r3 N4, P3)", step: () => {
    const other = Object.entries(populatedState.standing).find(([k, st]) => k !== "artifact:dag:child@1" && st.tier === "accepted" && st.invalid === undefined)![0];
    const prev = mut((s) => { delete s.standing["artifact:dag:child@1"]; delete s.standing[other]; });
    const e: Event = { id: "ev:commit-child", at: 130, kind: "commit", actor: { kind: "controller" }, payload: { subject: { kind: "artifact", ref: { id: "dag:child", v: 1 } }, sheet: "sheet:child" } };
    return [prev, stepTo(prev, e, { kind: "accepted" }, 2, (n) => { n.standing["artifact:dag:child@1"] = clone(populatedState.standing["artifact:dag:child@1"]!); n.standing[other] = clone(populatedState.standing[other]!); })];
  } },
  { clause: "I08.T4", why: "a dispatch rewrites a review item's evidence", step: () => [populatedState, stepTo(populatedState, dispatchNeon, { kind: "accepted" }, 1, (n) => { n.reviewQueue[reviewItemId]!.evidence = [{ id: "spec:root", v: 1 }]; })] },
  { clause: "I08.T4", why: "a settle turns a planned or blocked item decided", step: () => {
    const e: Event = { id: "ev:t-settle", at: 130, kind: "settle", actor: { kind: "controller" }, payload: { reservation: "rs:claude" } };
    return [populatedState, stepTo(populatedState, e, { kind: "accepted" }, 1, (n) => { n.reviewQueue[reviewItemId]!.status = populatedState.reviewQueue[reviewItemId]!.status === "decided" ? "planned" : "decided"; })];
  } },
  { clause: "I08.T4", why: "a dispatch removes a review item", step: () => [populatedState, stepTo(populatedState, dispatchNeon, { kind: "accepted" }, 1, (n) => { delete n.reviewQueue[reviewItemId]; })] },
);

describe("FV01 valid states pass every predicate", () => {
  it("seed state has no violation", () => expect(invariantViolations(seedState)).toEqual([]));
  it("populated state has no violation", () => expect(invariantViolations(populatedState)).toEqual([]));
  it("the populated state is non-vacuous: it contains every structure the clauses quantify over", () => {
    const st = Object.values(populatedState.standing);
    expect(st.some((x) => x.tier === "accepted" && !x.invalid && x.subject.kind === "node")).toBe(true);
    expect(st.some((x) => x.tier === "accepted" && !x.invalid && x.subject.kind === "artifact")).toBe(true);
    expect(st.some((x) => x.invalid?.kind === "stale")).toBe(true);
    expect(st.some((x) => x.invalid?.kind === "falsified")).toBe(true);
    expect(Object.keys(populatedState.integrations)).toHaveLength(2);
    expect(Object.values(populatedState.reservations).map((r) => r.state).sort()).toEqual(["open", "open", "settled", "settled", "settled"]);
    expect(Object.values(populatedState.reservations).some((r) => r.source === "reserve")).toBe(true);
    expect(Object.values(populatedState.agents).map((a) => a.status).sort()).toEqual(["closed", "closed", "closed", "running", "waiting"]);
  });
  it("a valid accepted step passes the transition predicates", () => {
    const next = stepTo(seedState, dispatchNeon, { kind: "accepted" }, 1, (n) => { n.agents["ag:neon"]!.status = "running"; n.slots.holders = ["ag:neon"]; });
    expect(transitionViolations(seedState, next)).toEqual([]);
    expect(invariantViolations(next)).toEqual([]);
  });
  it("a valid rejected step changes only log and fuel", () => {
    const next = stepTo(seedState, dispatchNeon, { kind: "rejected", rejection: { event: "ev:t-dispatch", reason: "no_worker_slot", class: "resource" } });
    expect(transitionViolations(seedState, next)).toEqual([]);
    expect(invariantViolations(next)).toEqual([]);
  });
  it("after a replan, old-revision acceptances stay valid as history (A13), with a dependency on an old-revision node", () => {
    expect(invariantViolations(replannedState)).toEqual([]);
  });
  it("an unaccepted Idea may go stale through its falsified dependency without a basis", () => {
    const s = mut((s) => {
      s.ideas["i:build"] = [{ id: "i:build", v: 1, problem: { id: "p:root", v: 1 }, subproblems: [], description: "tok:b", deps: [{ id: "art:assume", v: 1 }], reuses: [], authoredBy: { kind: "agent", agent: "ag:neon", role: "orchestrator" } }];
      s.standing["idea:i:build@1"] = { subject: { kind: "idea", ref: { id: "i:build", v: 1 } }, tier: "proposed", invalid: { kind: "stale", cause: { kind: "dependency", subject: "artifact:art:assume@1" }, event: "ev:falsify-1" } };
    });
    expect(invariantViolations(s)).toEqual([]);
  });
  it("an experiment that does not test the subject may falsify it through a finding on the subject", () => {
    const s = mut((s) => {
      s.judgments["j:research"]!.findings.push({ id: "f:assume", target: { kind: "artifact", ref: { id: "art:assume", v: 1 } }, class: "invalidated_assumption", evidence: [], diagnosis: "tok:d" });
      const c = s.standing["artifact:art:assume@1"]!.invalid!.cause; if (c.kind === "falsification") { c.experiment = "node:dag:root@2/n:research"; c.authority = ["j:research"]; c.finding = { judgment: "j:research", finding: "f:assume" }; }
    });
    expect(invariantViolations(s)).toEqual([]);
  });
  it("a controller qualification and a revocation with independent support are clean", () => {
    const s = mut((s) => {
      s.qualifications["q:extra"] = { id: "q:extra", key: { assessor: "extra", version: 1, scopeTag: "x" }, evidence: [], grantedBy: { kind: "controller" }, judgments: ["j:research"] };
      s.revocations["rv:x"] = { id: "rv:x", qualification: "q:extra", evidence: [{ id: "ws:root", v: 1 }], judgments: [] };
    });
    expect(invariantViolations(s)).toEqual([]);
  });
  it("an honest halt is clean, and so is a rejected, zero-fuel event after it", () => {
    const h = halted(populatedState, "cancelled", { kind: "root" });
    expect(invariantViolations(h)).toEqual([]);
    const next = stepTo(h, dispatchNeon, { kind: "rejected", rejection: { event: "ev:t-dispatch", reason: "halted", class: "precondition" } }, 0);
    expect(transitionViolations(h, next)).toEqual([]);
    expect(invariantViolations(next)).toEqual([]);
  });
  it("an accepted step whose appended versions carry the sender's stamp is clean", () => {
    const art = { ...clone(populatedState.artifacts.other["art:obs"]![0]!), id: "art:new" as const, authoredBy: { kind: "agent", agent: "ag:neon2", role: "orchestrator" } as const };
    const e: Event = { id: "ev:t-cp", at: 130, kind: "checkpoint", actor: { kind: "agent", agent: "ag:neon2", epoch: 0 }, payload: { dag: { id: "dag:root", v: 2 }, checkpoint: "cp:spike", artifacts: [art], evidence: [] } };
    const next = stepTo(populatedState, e, { kind: "accepted" }, 1, (n) => { n.artifacts.other["art:new"] = [clone(art)]; });
    expect(transitionViolations(populatedState, next)).toEqual([]);
  });
  it("contract v2: an honest halt step, a verifier's stamped judgment and a reviewer's stamped return pass the transition predicates", () => {
    const atDeadline = mut((s) => { s.clock = 1000; });
    expect(transitionViolations(atDeadline, halted(atDeadline, "deadline", { kind: "controller" }, 1000))).toEqual([]);
    expect(transitionViolations(populatedState, halted(populatedState, "cancelled", { kind: "root" }, 130))).toEqual([]);
    const j = { ...clone(populatedState.judgments["j:test"]!), id: "j:v4", findings: [] } as Judgment;
    const rj: Event = { id: "ev:rj", at: 130, kind: "recordJudgment", actor: { kind: "verifier", id: "vitest", key: KEY.vitest }, payload: { judgment: j } };
    const afterRj = stepTo(populatedState, rj, { kind: "accepted" }, 1, (n) => { n.clock = 130; n.judgments["j:v4"] = clone(j); });
    expect(transitionViolations(populatedState, afterRj)).toEqual([]);
    expect(invariantViolations(afterRj)).toEqual([]);
    const prev = mut((s) => { s.agents["ag:codex"]!.status = "running"; s.slots.holders.push("ag:codex"); });
    const rv = { ...clone(populatedState.judgments["j:review"]!), id: "j:rv3" } as Judgment;
    const ret: Event = { id: "ev:rv", at: 130, kind: "submitReturn", actor: { kind: "agent", agent: "ag:codex", epoch: 0 }, payload: { reservation: "rs:codex", attempt: "at:rv3", outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: 0, judgments: [rv] } };
    expect(transitionViolations(prev, stepTo(prev, ret, { kind: "accepted" }, 1, (n) => { n.judgments["j:rv3"] = clone(rv); }))).toEqual([]);
  });
  it("contract v3: an artifact accepted under its producing node's sheet is clean, and so is the commit that accepts it", () => {
    expect(invariantViolations(libProposed)).toEqual([]);
    expect(invariantViolations(libAccepted)).toEqual([]);
    // D038: another agent's completed work return that relists art:lib does not change its sheet
    expect(invariantViolations(from(libAccepted, (s) => { s.attempts["at:claude"]!.outputRefs.push({ id: "art:lib", v: 1 }); }))).toEqual([]);
    const e: Event = { id: "ev:commit-lib", at: 130, kind: "commit", actor: { kind: "controller" }, payload: { subject: { kind: "artifact", ref: { id: "art:lib", v: 1 } }, sheet: "sheet:research" } };
    expect(transitionViolations(libProposed, stepTo(libProposed, e, { kind: "accepted" }, 2, (n) => { n.clock = 130; n.standing["artifact:art:lib@1"] = clone(libAccepted.standing["artifact:art:lib@1"]!); }))).toEqual([]);
  });
  it("states are JSON-compatible (round-trip is lossless)", () => {
    for (const s of [seedState, populatedState]) expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
});

describe("FV01 every state clause has a violating example", () => {
  for (const c of stateCases) {
    it(`${c.clause} flags: ${c.why}`, () => {
      const got = clauses(c.state());
      if (c.only) expect(got).toEqual([c.clause]);
      else expect(got).toContain(c.clause);
    });
  }
});

describe("FV01 every transition clause has a violating example", () => {
  for (const c of stepCases) {
    it(`${c.clause} flags: ${c.why}`, () => {
      const [prev, next] = c.step();
      expect(transitionViolations(prev, next).map((v) => v.clause)).toContain(c.clause);
    });
  }
});

describe("FV01 every halt reason has a state where it holds and one where it does not (I11.7)", () => {
  const nothingRunning = (base: State): State => from(base, (s) => { for (const a of Object.values(s.agents)) if (["queued", "running", "waiting"].includes(a.status)) a.status = "cancelled"; s.slots.holders = []; });
  const question = (base: State): State => from(base, (s) => {
    s.reviewQueue["rq:dag:root@1/cp:review"]!.questions.push({ id: "qn:1", target: { kind: "problem", ref: { id: "p:root", v: 1 } }, alternatives: [], status: "open" });
  });
  const broke = from(seedState, (s) => { s.budget = { initial: 100, free: 100, reserve: 0, spent: 0 }; s.reservations["rs:neon"]!.held = 0; });
  const rootAccepted = mut((s) => {
    s.judgments["j:agg"] = { ...clone(s.judgments["j:child-agg"]!), id: "j:agg", subject: { kind: "artifact", ref: { id: "dag:root", v: 2 } }, contract: { id: "sheet:root", v: 1 }, slot: "slot:human", evidence: [{ id: "ws:root", v: 2 }] };
    s.standing["artifact:dag:root@2"] = { subject: { kind: "artifact", ref: { id: "dag:root", v: 2 } }, tier: "accepted",
      basis: { contract: { id: "sheet:root", v: 1 }, judgments: { "slot:human": "j:agg" }, deps: ["artifact:spec:root@1"], qualifications: ["q:human"], event: "ev:agg" } };
  });
  const atDeadline = mut((s) => { s.clock = 1000; });
  const exhausted = from(seedState, (s) => { s.fuel = { initial: 1, remaining: 0 }; s.halt = "fuel_exhausted"; });
  // A completed work attempt on n:research under a contract whose only required slot is deterministic, never judged.
  const unjudgedWork = from(seedState, (s) => {
    s.artifacts.results["sheet:research"]![0]!.content.slots = [{ id: "slot:test", required: true, kind: "deterministic", accepts: [KEY.vitest] }];
    s.attempts["at:r"] = { id: "at:r", reservation: "rs:neon", agent: "ag:neon", node: { dag: { id: "dag:root", v: 1 }, node: "n:research" }, contract: { id: "sheet:research", v: 1 },
      epoch: 0, outcome: "completed", outputRefs: [], observations: [], actual: 1, disposition: "work" };
  });
  // The root DAG v1 has an applicable human accept under its aggregate sheet and is not yet accepted: commit is legal.
  const committable = from(seedState, (s) => {
    s.judgments["j:agg"] = { id: "j:agg", subject: { kind: "artifact", ref: { id: "dag:root", v: 1 } }, contract: { id: "sheet:root", v: 1 }, slot: "slot:human",
      assessor: { kind: "external", source: "human", id: "root" }, assessorKey: KEY.human, qualification: "q:human", verdict: "accept", evidence: [{ id: "ws:root", v: 2 }], findings: [], reason: "tok:r" };
    // a produced version of the plan (I13.4, D096): an integration of a node of dag:root@1 made ws:root@2. Hand-built, so other clauses may also fire here.
    s.integrations["ig:t"] = { id: "ig:t", workspace: "ws:root", node: { dag: { id: "dag:root", v: 1 }, node: "n:research" }, attempt: "at:t", base: "ss:0", candidate: "ss:t", resultVersion: 2 };
  });
  // populatedState before ig:1: the spike's attempt is verified, fresh and based on the head, so integrate is legal.
  const integrable = mut((s) => { delete s.standing[spikeKey]; delete s.integrations["ig:1"]; s.artifacts.workspace["ws:root"]!.pop(); });
  // n:build delegates to the accepted dag:child@1 and its only required slot has an applicable accept: commit is legal.
  const delegable = mut((s) => {
    s.judgments["j:build"] = { ...clone(s.judgments["j:test"]!), id: "j:build", subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:build" }, contract: { id: "sheet:build", v: 1 }, findings: [] };
    s.artifacts.dag["dag:root"]![1]!.content.nodes[2]!.target.allowedWrites = [];
  });
  const cases: { reason: string; holds: () => State; fails: () => State }[] = [
    { reason: "fuel_exhausted", holds: () => exhausted, fails: () => from(exhausted, (s) => { s.fuel = { initial: 2, remaining: 1 }; }) },
    { reason: "budget_exhausted", holds: () => halted(broke, "budget_exhausted"), fails: () => halted(seedState, "budget_exhausted") },
    { reason: "budget_exhausted (reserve left)", holds: () => halted(broke, "budget_exhausted"), fails: () => halted(from(broke, (s) => { s.budget.reserve = 5; s.budget.free = 95; }), "budget_exhausted") },
    { reason: "deadline", holds: () => halted(atDeadline, "deadline"), fails: () => halted(populatedState, "deadline") },
    { reason: "root_accepted", holds: () => halted(rootAccepted, "root_accepted"), fails: () => halted(populatedState, "root_accepted") },
    { reason: "no_legal_action", holds: () => halted(nothingRunning(seedState), "no_legal_action"), fails: () => halted(seedState, "no_legal_action") },
    { reason: "no_legal_action (pending effect)", holds: () => halted(nothingRunning(seedState), "no_legal_action"),
      fails: () => halted(from(nothingRunning(seedState), (s) => { s.pendingEffects.push({ id: "fx:ev:x/0", cause: "ev:x", kind: "wake", agent: "ag:neon", reason: "return" }); }), "no_legal_action") },
    { reason: "blocked_on_human", holds: () => halted(question(nothingRunning(seedState)), "blocked_on_human"), fails: () => halted(nothingRunning(seedState), "blocked_on_human") },
    { reason: "blocked_on_human (actor active)", holds: () => halted(question(nothingRunning(seedState)), "blocked_on_human"), fails: () => halted(question(seedState), "blocked_on_human") },
    { reason: "cancelled", holds: () => halted(populatedState, "cancelled", { kind: "root" }), fails: () => halted(populatedState, "cancelled") },
    // contract v2 (D013, D023/R03): escrow, the frontier half and pending effects
    { reason: "budget_exhausted (active orchestrator holds escrow, R03)", holds: () => halted(broke, "budget_exhausted"),
      fails: () => halted(from(broke, (s) => { s.reservations["rs:neon"]!.held = 50; s.budget.free = 50; }), "budget_exhausted") },
    { reason: "blocked_on_human (frontier: verify row)", holds: () => halted(question(nothingRunning(seedState)), "blocked_on_human"),
      fails: () => halted(question(nothingRunning(unjudgedWork)), "blocked_on_human") },
    { reason: "blocked_on_human (frontier: integrate row)", holds: () => halted(question(nothingRunning(seedState)), "blocked_on_human"),
      fails: () => halted(question(nothingRunning(committable)), "blocked_on_human") },
    { reason: "blocked_on_human (pending runVerifier)", holds: () => halted(question(nothingRunning(seedState)), "blocked_on_human"),
      fails: () => halted(from(question(nothingRunning(seedState)), (s) => { s.pendingEffects.push({ id: "fx:ev:x/0", cause: "ev:x", kind: "runVerifier", subject: { kind: "node", dag: { id: "dag:root", v: 1 }, node: "n:research" }, contract: { id: "sheet:research", v: 1 }, slot: "slot:human" }); }), "blocked_on_human") },
    { reason: "no_legal_action (frontier: verify row)", holds: () => halted(nothingRunning(seedState), "no_legal_action"),
      fails: () => halted(nothingRunning(unjudgedWork), "no_legal_action") },
    { reason: "no_legal_action (frontier: integrate row)", holds: () => halted(nothingRunning(seedState), "no_legal_action"),
      fails: () => halted(nothingRunning(committable), "no_legal_action") },
    // A checkpoint's unanswered requestReview with no question blocks both frontier halts (contract v2 §18, A27).
    { reason: "no_legal_action (pending requestReview, no question)", holds: () => halted(nothingRunning(seedState), "no_legal_action"),
      fails: () => halted(from(nothingRunning(seedState), (s) => { s.pendingEffects.push({ id: "fx:ev:cp/1", cause: "ev:cp", kind: "requestReview", review: "rq:dag:root@1/cp:review", dag: { id: "dag:root", v: 1 }, checkpoint: "cp:review" }); }), "no_legal_action") },
    { reason: "no_legal_action (an open question is a legal ask_human)", holds: () => halted(nothingRunning(seedState), "no_legal_action"),
      fails: () => halted(question(nothingRunning(seedState)), "no_legal_action") },
    { reason: "blocked_on_human (populated: workspace node integrate row)", holds: () => halted(question(nothingRunning(populatedState)), "blocked_on_human"),
      fails: () => halted(question(nothingRunning(integrable)), "blocked_on_human") },
    { reason: "blocked_on_human (populated: delegating node integrate row)", holds: () => halted(question(nothingRunning(populatedState)), "blocked_on_human"),
      fails: () => halted(question(nothingRunning(delegable)), "blocked_on_human") },
  ];
  // States where blocked_on_human holds although some work looks open: each pins one rule of the halt frontier.
  const honest: { why: string; state: () => State }[] = [
    { why: "completed work waits on a human slot, not a verifier", state: () => from(unjudgedWork, (s) => { s.artifacts.results["sheet:research"]![0]!.content.slots[0]!.kind = "human"; s.artifacts.results["sheet:research"]![0]!.content.slots[0]!.accepts = [KEY.human]; }) },
    { why: "a node's aggregate is accept but its prerequisite is not accepted", state: () => from(delegable, (s) => { delete s.standing[spikeKey]; }) },
    { why: "a delegating node's aggregate is accept but its child DAG is not accepted", state: () => from(delegable, (s) => { delete s.standing["artifact:dag:child@1"]; delete s.judgments["j:child-agg"]; s.sheets["sheet:child"]!.judgments = []; }) },
    { why: "a workspace node's aggregate is accept but its candidate is based on an old head", state: () => from(integrable, (s) => {
      s.snapshots["ss:h"] = { id: "ss:h", workspace: "ws:root", parent: "ss:0", writeSet: [], fingerprint: "fh" };
      s.artifacts.workspace["ws:root"]![0]!.content.head = "ss:h";
    }) },
    { why: "an aggregate-accept subject that is already invalid", state: () => from(committable, (s) => {
      s.judgments["j:rj"] = { ...clone(s.judgments["j:agg"]!), id: "j:rj", subject: { kind: "artifact", ref: { id: "spec:root", v: 1 } }, verdict: "reject" };
      s.standing["artifact:dag:root@1"]!.invalid = { kind: "rejected", cause: { kind: "required_reject", judgment: "j:rj" }, event: "ev:x" };
    }) },
    { why: "an applicable human reject outranks the accept", state: () => from(committable, (s) => { s.judgments["j:no"] = { ...clone(s.judgments["j:agg"]!), id: "j:no", verdict: "reject" }; }) },
    { why: "the only accept on a slot is by the agent whose work it judges", state: () => from(integrable, (s) => { s.judgments["j:review"]!.assessor = { kind: "agent", agent: "ag:claude" }; }) },
  ];
  for (const h of honest) {
    it(`blocked_on_human still holds: ${h.why}`, () => {
      const got = clauses(halted(question(nothingRunning(h.state())), "blocked_on_human"));
      expect(got).not.toContain("I11.6");
      expect(got).not.toContain("I11.7");
    });
  }
  for (const c of cases) {
    it(`${c.reason}: holds → no I11.6/I11.7, does not hold → I11.7`, () => {
      const ok = clauses(c.holds());
      expect(ok).not.toContain("I11.6");
      expect(ok).not.toContain("I11.7");
      expect(clauses(c.fails())).toContain("I11.7");
    });
  }
});

describe("FV01 catalogue is total", () => {
  const ids = Object.keys(CLAUSES) as ClauseId[];
  it("every clause belongs to one of I01–I13", () => {
    for (const id of ids) expect(INVARIANT_IDS).toContain(id.slice(0, 3));
    for (const inv of INVARIANT_IDS) expect(ids.some((id) => id.startsWith(inv))).toBe(true);
  });
  it("every executable clause has a violating example, and every other clause states its reason", () => {
    const covered = new Set<string>([...stateCases.map((c) => c.clause), ...stepCases.map((c) => c.clause)]);
    for (const id of ids) {
      const spec = CLAUSES[id] as { kind: string; reason?: string };
      if (spec.kind === "state" || spec.kind === "transition") expect(covered, id).toContain(id);
      else expect(spec.reason, id).toBeTruthy();
    }
    for (const c of stateCases) expect(CLAUSES[c.clause].kind).toBe("state");
    for (const c of stepCases) expect(CLAUSES[c.clause].kind).toBe("transition");
  });
  it("every invariant is protected by a named guard and has a required mutant", () => {
    const guarded = new Set(Object.values(GUARD_INVARIANTS).flat());
    for (const inv of INVARIANT_IDS) {
      expect(guarded, inv).toContain(inv);
      expect(REQUIRED_MUTANTS[inv as keyof typeof REQUIRED_MUTANTS].guards.length).toBeGreaterThan(0);
    }
  });
  it("aggregation ignores confidence: a confidence-only change cannot flip a verdict", () => {
    const low = mut((s) => { s.judgments["j:review"]!.confidence = 0; });
    expect(invariantViolations(low)).toEqual([]);
  });
});


describe("contract v3: the halt frontier's integrate row matches the commit row (D029, D034)", () => {
  const quietWithQuestion = (base: State): State => from(base, (s) => {
    for (const a of Object.values(s.agents)) if (["queued", "running", "waiting"].includes(a.status)) a.status = "cancelled";
    s.slots.holders = [];
    s.reviewQueue["rq:dag:root@1/cp:review"]!.questions.push({ id: "qn:1", target: { kind: "problem", ref: { id: "p:root", v: 1 } }, alternatives: [], status: "open" });
  });
  const dagJudged = (evidence: { id: "spec:root" | "ws:root"; v: number }): State => from(quietWithQuestion(populatedState), (s) => {
    s.judgments["j:agg"] = { ...clone(s.judgments["j:child-agg"]!), id: "j:agg", subject: { kind: "artifact", ref: { id: "dag:root", v: 2 } }, contract: { id: "sheet:root", v: 1 }, slot: "slot:human", evidence: [evidence] };
    s.sheets["sheet:root"]!.judgments.push("j:agg");
  });
  it("a DAG whose aggregate accepts only on non-independent evidence is not commit-ready, so blocked_on_human holds", () => {
    const s = dagJudged({ id: "spec:root", v: 1 });
    expect(invariantViolations(s)).toEqual([]);
    expect(haltFrontier(s)).toEqual([]);
    expect(haltReasonHolds(s, "blocked_on_human")).toBe(true);
  });
  it("the same DAG citing the untouched seed head ws:root@1 is not commit-ready (D096)", () => {
    const s = dagJudged({ id: "ws:root", v: 1 });
    expect(haltFrontier(s)).toEqual([]);
    expect(haltReasonHolds(s, "blocked_on_human")).toBe(true);
  });
  it("the same DAG citing the version an integration of its own node produced is commit-ready, so blocked_on_human does not hold", () => {
    const s = dagJudged({ id: "ws:root", v: 2 });
    expect(haltFrontier(s)).toEqual(["cand:integrate:artifact:dag:root@2"]);
    expect(haltReasonHolds(s, "blocked_on_human")).toBe(false);
  });
  it("the version a delegated DAG's integration produced counts for the delegating plan (D096)", () => {
    const s = from(dagJudged({ id: "ws:root", v: 2 }), (n) => { n.judgments["j:agg"]!.evidence = [{ id: "ws:child", v: 2 }]; });
    expect(haltFrontier(s)).toEqual(["cand:integrate:artifact:dag:root@2"]);
  });
  it("a version no integration of the plan produced does not count, whatever workspace it is in (D096)", () => {
    const s = from(dagJudged({ id: "ws:root", v: 2 }), (n) => { n.integrations["ig:1"]!.node.dag.v = 1; });
    expect(haltFrontier(s)).toEqual([]);
  });
  it("another revision's integration does not count for the accepted revision (D096)", () => {
    const s = from(quietWithQuestion(replannedState), (n) => {
      n.judgments["j:agg"] = { ...clone(populatedState.judgments["j:child-agg"]!), id: "j:agg", subject: { kind: "artifact", ref: { id: "dag:root", v: 3 } }, contract: { id: "sheet:root", v: 1 }, slot: "slot:human", evidence: [{ id: "ws:root", v: 2 }] };
      n.sheets["sheet:root"]!.judgments.push("j:agg");
    });
    expect(haltFrontier(s)).not.toContain("cand:integrate:artifact:dag:root@3");
  });
  describe("a workspace-writing node is judged per attempt (D094)", () => {
    const beforeIntegration = (f: (s: M) => void = () => {}): State => quietWithQuestion(mut((s) => { delete s.standing[spikeKey]; delete s.integrations["ig:1"]; s.artifacts.workspace["ws:root"]!.pop(); f(s); }));
    const verifySpike = "cand:verify:node:dag:root@2/n:spike/slot:test", integrateSpike = `cand:integrate:${spikeKey}`;
    it("with a judgment that names the integrable attempt on every slot, integrate is legal and verify is empty", () => {
      expect(haltFrontier(beforeIntegration())).toEqual([integrateSpike]);
    });
    it("a judgment that names another attempt covers nothing: verify is listed, integrate is not", () => {
      const f = haltFrontier(beforeIntegration((s) => { s.judgments["j:test"]!.attempt = "at:codex"; }));
      expect(f).toContain(verifySpike);
      expect(f).not.toContain(integrateSpike);
    });
    it("a judgment that names no attempt covers nothing for a workspace-writing node", () => {
      const f = haltFrontier(beforeIntegration((s) => { delete s.judgments["j:test"]!.attempt; }));
      expect(f).toContain(verifySpike);
      expect(f).not.toContain(integrateSpike);
    });
    it("a non-deterministic slot judged for another attempt blocks integrate but asks for no verification", () => {
      const f = haltFrontier(beforeIntegration((s) => { s.judgments["j:review"]!.attempt = "at:codex"; }));
      expect(f).not.toContain(verifySpike);
      expect(f).not.toContain(integrateSpike);
    });
    it("an accept that names the attempt but is not applicable does not make integrate legal", () => {
      const f = haltFrontier(beforeIntegration((s) => {
        s.judgments["j:test"]!.attempt = "at:codex";
        const x = { ...clone(s.judgments["j:test"]!), id: "j:x" as const, attempt: "at:claude" as const, findings: [] };
        delete x.qualification;
        s.judgments["j:x"] = x;
        s.sheets["sheet:spike"]!.judgments.push("j:x");
      }));
      expect(f).not.toContain(integrateSpike);
    });
    it("an accept by the work's own author that names the attempt does not make integrate legal", () => {
      const f = haltFrontier(beforeIntegration((s) => {
        s.judgments["j:review"]!.attempt = "at:codex";
        s.judgments["j:self"] = { ...clone(s.judgments["j:review"]!), id: "j:self", assessor: { kind: "agent", agent: "ag:claude" }, attempt: "at:claude" };
        s.sheets["sheet:spike"]!.judgments.push("j:self");
      }));
      expect(f).not.toContain(integrateSpike);
    });
    it("delegation is followed transitively when evidence is counted (D096)", () => {
      const s = from(dagJudged({ id: "ws:root", v: 2 }), (n) => {
        n.artifacts.dag["dag:child"]![0]!.content.nodes[0]!.childDag = "dag:grand";
        n.integrations["ig:g"] = { id: "ig:g", workspace: "ws:grand", node: { dag: { id: "dag:grand", v: 1 }, node: "n:g1" }, attempt: "at:g", base: "ss:g0", candidate: "ss:g1", resultVersion: 2 };
        n.judgments["j:agg"]!.evidence = [{ id: "ws:grand", v: 2 }];
      });
      expect(haltFrontier(s)).toEqual(["cand:integrate:artifact:dag:root@2"]);
    });
    it("an attempt based on an old head can never integrate, so it owes no judgment", () => {
      const f = haltFrontier(beforeIntegration((s) => {
        s.snapshots["ss:h"] = { id: "ss:h", workspace: "ws:root", parent: "ss:0", writeSet: [], fingerprint: "fh" };
        s.artifacts.workspace["ws:root"]![0]!.content.head = "ss:h";
        delete s.judgments["j:test"]!.attempt;
      }));
      expect(f).toEqual([]);
    });
    it("a node that writes nothing is covered by any judgment on the slot, as before", () => {
      const f = haltFrontier(from(quietWithQuestion(populatedState), (s) => {
        s.artifacts.results["sheet:research"]![0]!.content.slots = [{ id: "slot:test", required: true, kind: "deterministic", accepts: [KEY.vitest] }];
        s.attempts["at:r"] = { id: "at:r", reservation: "rs:neon", agent: "ag:neon", node: { dag: { id: "dag:root", v: 2 }, node: "n:research" }, contract: { id: "sheet:research", v: 1 }, epoch: 0, outcome: "completed", outputRefs: [], observations: [], actual: 1, disposition: "work" };
      }));
      expect(f).toContain("cand:verify:node:dag:root@2/n:research/slot:test");
      const covered = haltFrontier(from(quietWithQuestion(populatedState), (s) => {
        s.artifacts.results["sheet:research"]![0]!.content.slots = [{ id: "slot:test", required: true, kind: "deterministic", accepts: [KEY.vitest] }];
        s.attempts["at:r"] = { id: "at:r", reservation: "rs:neon", agent: "ag:neon", node: { dag: { id: "dag:root", v: 2 }, node: "n:research" }, contract: { id: "sheet:research", v: 1 }, epoch: 0, outcome: "completed", outputRefs: [], observations: [], actual: 1, disposition: "work" };
        s.judgments["j:rt"] = { ...clone(s.judgments["j:test"]!), id: "j:rt", subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:research" }, contract: { id: "sheet:research", v: 1 }, findings: [] };
        delete s.judgments["j:rt"]!.attempt;
      }));
      expect(covered).not.toContain("cand:verify:node:dag:root@2/n:research/slot:test");
    });
  });
  it("an artifact output whose only accept is its own author's is not commit-ready (the self-authorship exclusion of the aggregate, V46)", () => {
    const own = from(libProposed, (s) => { s.judgments["j:lib"]!.assessor = { kind: "agent", agent: "ag:x" }; });
    expect(haltFrontier(quietWithQuestion(own))).toEqual([]);
  });
  it("a commit-ready artifact output is in the halt frontier; an accepted one is not", () => {
    expect(haltFrontier(quietWithQuestion(libProposed))).toEqual(["cand:integrate:artifact:art:lib@1"]);
    expect(haltFrontier(quietWithQuestion(libAccepted))).toEqual([]);
  });
});

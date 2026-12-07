// FV01: no claim is vacuous. For every executable clause of I01–I13 there is a hand-built violating
// state or transition that its predicate flags, and two valid states pass every predicate.
// Each violation is one logical mutation of the populated valid state. `only: true` asserts the
// mutation trips that clause alone; otherwise the clause must be among those flagged and the
// comment says which coupled clause also fires.

import { describe, expect, it } from "vitest";
import type { ClauseId, Event, Judgment, LogEntry, State } from "../contract/index.js";
import { CLAUSES, INVARIANT_IDS, invariantViolations, transitionViolations } from "../contract/invariants.js";
import { GUARD_INVARIANTS, REQUIRED_MUTANTS } from "../contract/guards.js";
import { populatedState, seedState } from "./fixtures/states.js";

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
  { clause: "I03.6", only: true, why: "reviewer marked queued after it returned", state: () => mut((s) => { s.agents["ag:codex"]!.status = "queued"; }) },
  { clause: "I04.1", only: true, why: "accepted without the required review slot", state: () => mut((s) => { delete s.standing[spikeKey]!.basis!.judgments["slot:review"]; }) },
  // also I04.2 (judgment targets another contract) and I13.4 (not the aggregate sheet)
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
  { clause: "I05.3", only: true, why: "the executor fills the review slot on its own work", state: () => mut((s) => { s.judgments["j:review"]!.assessor = { kind: "agent", agent: "ag:claude" }; }) },
  { clause: "I05.4", only: true, why: "a reviewer grants its own qualification", state: () => mut((s) => { s.qualifications["q:codex"]!.grantedBy = { kind: "agent", agent: "ag:codex", role: "reviewer" }; }) },
  { clause: "I06.1", only: true, why: "accepted node depends on a falsified assumption", state: () => mut((s) => { s.standing[spikeKey]!.basis!.deps.push("artifact:art:assume@1"); }) },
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
    s.standing["artifact:spec:root@1"] = { subject: { kind: "artifact", ref: { id: "spec:root", v: 1 } }, tier: "accepted",
      basis: { contract: { id: "sheet:root", v: 1 }, judgments: { "slot:human": "j:spec" }, deps: [], qualifications: ["q:human"], event: "ev:spec" } };
    s.judgments["j:spec"] = { ...clone(s.judgments["j:child-agg"]!), id: "j:spec", subject: { kind: "artifact", ref: { id: "spec:root", v: 1 } }, contract: { id: "sheet:root", v: 1 }, slot: "slot:human" };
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
  { clause: "I10.4", only: true, why: "integration with no verified acceptance", state: () => mut((s) => { delete s.standing[spikeKey]!.basis!.integration; }) },
  { clause: "I11.1", only: true, why: "fuel does not match the log", state: () => mut((s) => { s.fuel.remaining = 150; }) },
  { clause: "I11.2", only: true, why: "attempts beyond the retry bound", state: () => mut((s) => { s.policy.maxRetries = 0; }) },
  { clause: "I11.3", only: true, why: "zero-cost event while running", state: () => mut((s) => { s.log[0]!.fuel = 0; s.fuel.remaining = 200; }) },
  { clause: "I11.4", only: true, why: "fuel exhausted without a halt reason", state: () => from(seedState, (s) => { s.fuel = { initial: 1, remaining: 0 }; }) },
  { clause: "I11.5", only: true, why: "delegation deeper than policy", state: () => mut((s) => { s.policy.maxDepth = 0; }) },
  { clause: "I12.1", only: true, why: "waiting parent retains its worker slot", state: () => mut((s) => { s.slots.holders.push("ag:neon"); }) },
  { clause: "I12.2", only: true, why: "child return auto-accepts the delegating node", state: () => mut((s) => {
    s.judgments["j:build"] = { ...clone(s.judgments["j:test"]!), id: "j:build", subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:build" }, contract: { id: "sheet:build", v: 1 } };
    s.standing["node:dag:root@2/n:build"] = { subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:build" }, tier: "accepted",
      basis: { contract: { id: "sheet:build", v: 1 }, judgments: { "slot:test": "j:build" }, deps: ["node:dag:root@2/n:spike"], qualifications: ["q:vitest"], event: "ev:auto" } };
  }) },
  { clause: "I12.3", only: true, why: "obsolete child keeps running unmarked", state: () => mut((s) => { s.agents["ag:neon2"]!.assignment.node = "n:removed"; }) },
  { clause: "I12.4", only: true, why: "a waiting actor with nothing to wait for", state: () => mut((s) => { s.agents["ag:neon2"]!.status = "waiting"; s.slots.holders = []; }) },
  { clause: "I13.1", only: true, why: "ledger links an attempt made under another contract", state: () => mut((s) => { s.sheets["sheet:build"]!.attempts.push("at:claude"); }) },
  { clause: "I13.2", only: true, why: "attempt links the wrong base snapshot", state: () => mut((s) => { s.reservations["rs:claude"]!.baseSnapshot = "ss:c0"; }) },
  { clause: "I13.3", only: true, why: "planned checkpoint has no review item", state: () => mut((s) => { delete s.reviewQueue["rq:dag:root@2/cp:spike"]; }) },
  { clause: "I13.4", only: true, why: "aggregate accepted on node outputs only (by count)", state: () => mut((s) => {
    s.judgments["j:agg"] = { ...clone(s.judgments["j:child-agg"]!), id: "j:agg", subject: { kind: "artifact", ref: { id: "dag:root", v: 2 } }, contract: { id: "sheet:root", v: 1 }, slot: "slot:human", evidence: [{ id: "art:obs", v: 1 }] };
    s.standing["artifact:dag:root@2"] = { subject: { kind: "artifact", ref: { id: "dag:root", v: 2 } }, tier: "accepted",
      basis: { contract: { id: "sheet:root", v: 1 }, judgments: { "slot:human": "j:agg" }, deps: [], qualifications: ["q:human"], event: "ev:agg" } };
  }) },
  { clause: "I13.5", only: true, why: "ledger lists a judgment for another sheet", state: () => mut((s) => { s.sheets["sheet:build"]!.judgments.push("j:test"); }) },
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
];

describe("FV01 valid states pass every predicate", () => {
  it("seed state has no violation", () => expect(invariantViolations(seedState)).toEqual([]));
  it("populated state has no violation", () => expect(invariantViolations(populatedState)).toEqual([]));
  it("the populated state is non-vacuous: it contains every structure the clauses quantify over", () => {
    const st = Object.values(populatedState.standing);
    expect(st.some((x) => x.tier === "accepted" && !x.invalid && x.subject.kind === "node")).toBe(true);
    expect(st.some((x) => x.tier === "accepted" && !x.invalid && x.subject.kind === "artifact")).toBe(true);
    expect(st.some((x) => x.invalid?.kind === "stale")).toBe(true);
    expect(st.some((x) => x.invalid?.kind === "falsified")).toBe(true);
    expect(Object.keys(populatedState.integrations)).toHaveLength(1);
    expect(Object.values(populatedState.reservations).map((r) => r.state).sort()).toEqual(["open", "open", "settled", "settled"]);
    expect(Object.values(populatedState.reservations).some((r) => r.source === "reserve")).toBe(true);
    expect(Object.values(populatedState.agents).map((a) => a.status).sort()).toEqual(["closed", "closed", "running", "waiting"]);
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


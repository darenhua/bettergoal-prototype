// Every guard in contract/guards.ts is removable, and removing it changes behaviour. For each guard, one or more
// scenarios (a pre-state and an event) run twice from the same state: with the default reducer and with
// `makeStep(new Set([guard]))`. The outcomes must differ. Three further properties show the guard removes exactly
// its own check and nothing else:
//  - only-g-on: with every OTHER guard disabled, a rejecting scenario is still rejected for the same reason
//    (the check lives under this guard and no other);
//  - the S01 witness replays to the same state with the guard disabled (a legal run never relies on a guard),
//    except for `fuel` and `review-queue`, which change what even a legal run records;
//  - the disabled reducer never throws, and where the scenario names the clauses that kill the mutant, the
//    contract's predicates flag exactly the disabled run and not the default run.

import { describe, expect, it } from "vitest";
import type { Event, GuardId, State } from "../contract/index.js";
import { GUARD_IDS, GUARD_INVARIANTS, REQUIRED_MUTANTS, SUBSTITUTIONS } from "../contract/guards.js";
import { invariantViolations, transitionViolations } from "../contract/invariants.js";
import { fold, makeStep, makeStepWith, stateHash, step } from "../core/step.js";
import { readFileSync, readdirSync } from "node:fs";
import { ALL_CASES, caseOf } from "./core-cases-all.js";
import { A, CTL, ROOT, VER, andThen, ev, hjudge, judgment, node, prefix, spikeIntegrated, unseeded, type Case } from "./core-cases.js";
import { refinedPastAttempt } from "./core-cases-c.js";
import { spawn } from "./core-cases-a.js";
import { run, stepViolations } from "./core-harness.js";
import { populatedState } from "./fixtures/states.js";
import { s01Witness } from "./fixtures/s01-witness.js";
import { KEY } from "./fixtures/world.js";

/** `pre` receives the disabled set when the scenario's pre-state can only be built with the guard off (`preOff`). */
type Scenario = { readonly guard: GuardId; readonly name: string; readonly pre: (off?: ReadonlySet<GuardId>) => State; readonly preOff?: boolean; readonly event: (s: State) => Event; readonly rejects?: boolean; readonly kills?: boolean };
const of = (guard: GuardId, c: Case, kills = true): Scenario => ({ guard, name: c.name, pre: () => c.pre(), event: c.event, rejects: c.reason !== "accepted" && c.reason !== "duplicate", kills });

const neon = A("ag:neon");
const realizes = { id: "i:root", v: 1 } as const;
const byNeon = { kind: "agent", agent: "ag:neon", role: "orchestrator" } as const;

// ---- custom scenarios
/** n:rv: a node judged by a semantic codex slot; the reviewer ag:rv is spawned with a WORK reservation on that node and judges it itself. */
const selfReview = (): State => {
  let s = prefix(13);
  const sheet = { id: "sheet:rv", v: 1, kind: "results", realizes, represents: [], dependsOn: [], fidelity: "tok:s", authoredBy: byNeon, content: { scope: { dag: "dag:root", node: "n:rv" }, criteria: [], slots: [{ id: "slot:sem", required: true, kind: "semantic", accepts: [KEY.codex] }], evidence: [] } };
  const v2 = s.artifacts.dag["dag:root"]![1]!;
  const rv = { id: "n:rv", idea: realizes, target: { output: "artifact", allowedWrites: [] }, prerequisites: [], results: "sheet:rv", contract: { id: "sheet:rv", v: 1 }, budget: { compute: 5, deadline: 900 } };
  s = andThen(s, ev(s, "proposePlan", neon, { dag: { ...v2, v: 3, previous: { id: "dag:root", v: 2 }, authoredBy: byNeon, content: { ...v2.content, nodes: [...v2.content.nodes, rv] } }, results: [sheet], evidence: [], reason: "new_evidence" }));
  s = andThen(s, spawn(s, { child: "ag:rv", role: "reviewer", reservation: "rs:rv", assignment: { dag: { id: "dag:root", v: 3 }, node: "n:rv", problem: { id: "p:root", v: 1 }, idea: realizes, contract: { id: "sheet:rv", v: 1 } }, reviews: { target: node(3, "n:rv"), key: KEY.codex } }));
  s = andThen(s, ev(s, "dispatch", CTL, { agent: "ag:rv" }));
  return andThen(s, ev(s, "submitReturn", A("ag:rv"), {
    reservation: "rs:rv", attempt: "at:rv", outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: 1,
    judgments: [{ id: "j:self", subject: node(3, "n:rv"), contract: { id: "sheet:rv", v: 1 }, slot: "slot:sem", assessor: { kind: "agent", agent: "ag:rv" }, assessorKey: KEY.codex, qualification: "q:codex", verdict: "accept", evidence: [], findings: [], reason: "tok:r" }],
  }));
};

/** populatedState before n:spike's integration (the G0 r4 `preSpike`): an experiment node that tests art:assume@1. */
const preSpike = (): State => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const c = JSON.parse(JSON.stringify(populatedState)) as any;
  delete c.integrations["ig:1"]; c.artifacts.workspace["ws:root"].pop(); delete c.standing["node:dag:root@2/n:spike"]; delete c.standing["artifact:art:impl@1"];
  c.standing["artifact:art:assume@1"] = { subject: { kind: "artifact", ref: { id: "art:assume", v: 1 } }, tier: "authorized" };
  return c as State;
};

const planChangingResearch = (s: State): Event => {
  const v1 = s.artifacts.dag["dag:root"]![0]!;
  const n0 = v1.content.nodes[0]!;
  return ev(s, "proposePlan", neon, { dag: { ...v1, v: 2, previous: { id: "dag:root", v: 1 }, authoredBy: byNeon, content: { ...v1.content, nodes: [{ ...n0, budget: { ...n0.budget, compute: 9 } }] } }, results: [], evidence: [], reason: "new_evidence" });
};

const scenarios: Scenario[] = [
  of("ref-validation", caseOf("proposeIdea", "unknown_ref", "an Idea whose Problem does not exist")),
  of("cycle-detection", caseOf("proposePlan", "prerequisite_cycle", "prerequisites that form a cycle")),
  of("logical-identity", caseOf("proposePlan", "malformed_payload", "a revision that moves the DAG")),
  { guard: "role-authority", name: "the root dispatching a queued actor (an actor kind the event does not allow)", pre: () => prefix(1), event: (s) => ev(s, "dispatch", ROOT, { agent: "ag:neon" }), rejects: true, kills: true },
  of("reviewer-read-only", caseOf("submitReturn", "reviewer_write", "a reviewer that returns a snapshot")),
  of("single-return", caseOf("fail", "duplicate_return", "failing a reservation")),
  of("required-verifier", caseOf("commit", "empty_contract", "a node whose contract has no required slot")),
  of("veto", caseOf("integrate", "accepted", "an applicable reject on a workspace-writing node")),
  of("veto", caseOf("recordJudgment", "invalid_lifecycle", "a reject on a required slot of a subject already accepted")), // off: I04.3
  of("no-weakening", caseOf("refine", "weakens_criteria", "an orchestrator revision that drops")),
  { guard: "no-self-acceptance", name: "a reviewer holding a work reservation on a node judges it itself", pre: selfReview, event: (s) => ev(s, "commit", CTL, { subject: node(3, "n:rv"), sheet: "sheet:rv" }), kills: false /* D058: no predicate sees it */ },
  of("stale-commit-recheck", caseOf("commit", "invalid_lifecycle", "re-committing a valid accepted subject")),
  of("epoch-check", caseOf("reportDivergence", "stale_epoch", "an older epoch"), false),
  of("epoch-check", caseOf("integrate", "stale_epoch", "an attempt whose epoch")), // off: integrates an attempt of another epoch (I06.T1)
  of("invalidation", caseOf("falsify", "accepted", "an accepted experiment's cited finding")),
  { guard: "falsify-separation", name: "integrating an experiment node that tests art:assume@1", pre: preSpike,
    event: (s) => ev(s, "integrate", CTL, { integration: "ig:7", workspace: "ws:root", node: { dag: { id: "dag:root", v: 2 }, node: "n:spike" }, attempt: "at:claude", sheet: "sheet:spike" }, { at: 130 }), kills: true },
  { guard: "append-only", name: "a judgment that reuses an earlier judgment's ID", pre: () => prefix(12), event: (s) => hjudge(s, node(2, "n:research"), "sheet:research", "slot:human", "j:spike-test", { verdict: "reject" }), rejects: true, kills: true },
  of("idempotent-event", caseOf("dispatch", "duplicate", "a repeated event ID")), // off: the ID is logged twice (I08.2, I08.T3)
  of("budget-escrow", caseOf("requestSpawn", "budget_exceeded", "an envelope above")),
  of("settle-once", caseOf("settle", "reservation_settled", "a second settle")),
  of("review-reserve", caseOf("seed", "reserve_protected", "a seeded reserve below")),
  of("deadline-inherit", caseOf("requestSpawn", "deadline_exceeds_parent", "a deadline past")),
  of("integration-base", caseOf("integrate", "stale_base", "a candidate based on a head")),
  of("write-set", caseOf("integrate", "write_outside_target", "a candidate writing outside")),
  of("fuel", caseOf("dispatch", "accepted", "the controller dispatches a queued actor")),
  of("retry-bound", caseOf("requestSpawn", "retry_limit", "work attempts and open reservations")),
  of("slot-release", caseOf("yield", "accepted", "a parent waits")),
  { guard: "child-integration", name: "committing a judged delegating node before its child DAG aggregate is accepted", pre: () => { const s = caseOf("commit", "stale_dependency", "a delegating node whose child DAG").pre(); return andThen(s, hjudge(s, node(3, "n:del"), "sheet:del", "slot:human", "j:del-h")); },
    event: (s) => ev(s, "commit", CTL, { subject: node(3, "n:del"), sheet: "sheet:del" }), rejects: true, kills: true },
  { guard: "obsolete-cancel", name: "a plan revision that changes the running orchestrator's node", pre: () => prefix(6), event: planChangingResearch, kills: true },
  of("evidence-link", caseOf("submitReturn", "snapshot_lineage", "a candidate snapshot whose parent")),
  { guard: "aggregate-independent", name: "committing the DAG with every node accepted but no aggregate judgment", pre: () => spikeIntegrated(), event: (s) => ev(s, "commit", CTL, { subject: { kind: "artifact", ref: { id: "dag:root", v: 2 } }, sheet: "sheet:root" }), rejects: true, kills: true },
  of("review-queue", caseOf("seed", "accepted", "the seed installs")),
  { guard: "halt-terminal", name: "an event after the run halted", pre: () => prefix(17), event: (s) => ev(s, "tick", { kind: "clock" }, { to: s.clock + 5 }), rejects: true, kills: true },
  of("honest-halt", caseOf("halt", "invalid_lifecycle", "a halt whose reason does not hold")),
  of("author-stamp", caseOf("proposeIdea", "malformed_payload", "a record whose authoredBy")),
  of("trust-evidence", caseOf("qualify", "unqualified_authority", "a qualification with no support")),
  of("falsify-authority", caseOf("falsify", "unqualified_authority", "an empty authority")),
  of("assessor-stamp", caseOf("recordJudgment", "self_judgment", "a verifier judgment under a key")),
  of("sheet-scope", caseOf("recordJudgment", "malformed_payload", "a judgment under a sheet"), false),
  // contract v3.4 (G1 round 1)
  of("attempt-judged", caseOf("integrate", "missing_required_slot", "an accept that names another attempt")),
  of("sender-running", caseOf("reportDivergence", "agent_not_active", "a queued actor reporting divergence")),
  // contract v3.5 (FV05): the spawn pin (D107) and the two judgment channels `sheet-scope` now covers (D105, D106)
  of("spawn-contract-pin", caseOf("requestSpawn", "stale_contract", "an assignment contract that is not the node")),
  // evidence-produced is one half of the DAG commit's evidence check, which `aggregate-independent` also gates, so it is not the only guard that rejects here
  { guard: "evidence-produced", name: "committing the root DAG on the untouched seed head ws:root@1", kills: true,
    pre: () => { const s = spikeIntegrated(); return andThen(s, hjudge(s, { kind: "artifact", ref: { id: "dag:root", v: 2 } }, "sheet:root", "slot:human", "j:dag-seed", { evidence: [{ id: "ws:root", v: 1 }] })); },
    event: (s) => { const dag = { kind: "artifact", ref: { id: "dag:root", v: 2 } } as const; return ev(s, "commit", CTL, { subject: dag, sheet: "sheet:root" }); } },
  { guard: "sheet-scope", name: "committing n:research under another node's sheet, judged there with the guard off", preOff: true, rejects: true, kills: true,
    pre: (off) => { const s = prefix(13); const sub = node(2, "n:research");
      const s1 = run([ev(s, "recordJudgment", VER, { judgment: judgment({ id: "j:foreign-t", subject: sub, contract: { id: "sheet:spike", v: 1 }, slot: "slot:test", assessor: { kind: "external", source: "test-runner", id: "vitest" }, assessorKey: KEY.vitest, qualification: "q:vitest" }) }), hjudge(s, sub, "sheet:spike", "slot:pref", "j:foreign-p")], { from: s, disabled: off ?? new Set(), collect: true }).final;
      return s1; },
    event: (s) => ev(s, "commit", CTL, { subject: node(2, "n:research"), sheet: "sheet:spike" }) },
  { guard: "sheet-scope", name: "a submitFeedback answer filed under another node's sheet (D105)", rejects: true, kills: true, pre: () => prefix(14),
    event: (s) => ev(s, "submitFeedback", ROOT, { review: "rq:dag:root@2/cp:spike", answers: [{ question: "qn:interpretation", judgment: { id: "j:fb-scope", subject: node(2, "n:spike"), contract: { id: "sheet:research", v: 1 }, slot: "slot:pref", assessor: { kind: "external", source: "human", id: "root" }, assessorKey: KEY.human, qualification: "q:human", verdict: "accept", evidence: [], findings: [], reason: "tok:pref" } }] }) },
  of("stale-commit-recheck", caseOf("integrate", "invalid_lifecycle", "integrating a node that is already accepted"), false), // off: stale_base still rejects it
  { guard: "stale-commit-recheck", name: "integrating an attempt under an older contract than the sheet's current version (G0 r4 N-C)", pre: () => refinedPastAttempt("N-C"),
    event: (s) => ev(s, "integrate", CTL, { integration: "ig:x", workspace: "ws:root", node: { dag: { id: "dag:root", v: 2 }, node: "n:spike" }, attempt: "at:spike", sheet: "sheet:spike" }), rejects: true, kills: true },
  // the child-integration substitution: a child orchestrator's return auto-accepts the delegating node
  { guard: "child-integration", name: "a child orchestrator's completed return accepts the delegating node it was assigned", pre: () => childOrchestrator(), event: (s) => ev(s, "submitReturn", A("ag:kid"), { reservation: "rs:kid", attempt: "at:kid", outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: 1, judgments: [] }), kills: true },
  // the settle-once substitution through a second settle after the actor closed
  { guard: "veto", name: "a confident accept overrides an uncertain verdict", pre: () => confident(), event: (s) => ev(s, "commit", CTL, { subject: node(2, "n:research"), sheet: "sheet:research" }), rejects: true, kills: true },
];

function childOrchestrator(): State {
  let s = prefix(13);
  const sheet = { id: "sheet:del", v: 1, kind: "results", realizes, represents: [], dependsOn: [], fidelity: "tok:s", authoredBy: byNeon, content: { scope: { dag: "dag:root", node: "n:del" }, criteria: [], slots: [{ id: "slot:human", required: true, kind: "human", accepts: [KEY.human] }], evidence: [] } };
  const alt = ALL_CASES.find((c) => c.kind === "proposePlan" && c.name.startsWith("a new logical DAG"))!;
  s = andThen(s, alt.event(s));
  const v2 = s.artifacts.dag["dag:root"]![1]!;
  const del = { id: "n:del", idea: realizes, target: { output: "artifact", allowedWrites: [] }, prerequisites: [], results: "sheet:del", contract: { id: "sheet:del", v: 1 }, budget: { compute: 5, deadline: 900 }, childDag: "dag:alt" };
  s = andThen(s, ev(s, "proposePlan", neon, { dag: { ...v2, v: 3, previous: { id: "dag:root", v: 2 }, authoredBy: byNeon, content: { ...v2.content, nodes: [...v2.content.nodes, del] } }, results: [sheet], evidence: [], reason: "new_evidence" }));
  s = andThen(s, spawn(s, { child: "ag:kid", role: "orchestrator", reservation: "rs:kid", assignment: { dag: { id: "dag:root", v: 3 }, node: "n:del", problem: { id: "p:root", v: 1 }, idea: realizes, contract: { id: "sheet:del", v: 1 } } }));
  return andThen(s, ev(s, "dispatch", CTL, { agent: "ag:kid" }));
}

/** n:research with a human `uncertain` and a human `accept` of confidence 0.95 on the same slot. */
function confident(): State {
  const s = prefix(13);
  const s1 = andThen(s, hjudge(s, node(2, "n:research"), "sheet:research", "slot:human", "j:unc", { verdict: "uncertain" }));
  return andThen(s1, hjudge(s1, node(2, "n:research"), "sheet:research", "slot:human", "j:conf", { verdict: "accept", confidence: 0.95 }));
}

const others = (g: GuardId): ReadonlySet<GuardId> => new Set(GUARD_IDS.filter((x) => x !== g));
const signature = (r: { state: State; rejection?: { reason: string } }): string => `${r.rejection?.reason ?? r.state.log.at(-1)!.disposition.kind}|${stateHash(r.state)}`;

describe("guards", () => {
  it("the contract names 41 guards, every one has a scenario, and every one but no-self-acceptance (D058) has a scenario its mutant dies on", () => {
    expect(GUARD_IDS).toHaveLength(41);
    for (const g of GUARD_IDS) expect(scenarios.some((s) => s.guard === g), g).toBe(true);
    for (const g of GUARD_IDS.filter((x) => x !== "no-self-acceptance")) expect(scenarios.some((s) => s.guard === g && s.kills === true), `${g} has no killing scenario`).toBe(true);
    expect(Object.keys(GUARD_INVARIANTS).sort()).toEqual([...GUARD_IDS].sort());
    for (const g of Object.keys(SUBSTITUTIONS)) expect(GUARD_IDS).toContain(g);
    for (const m of Object.values(REQUIRED_MUTANTS)) for (const g of m.guards) expect(GUARD_IDS).toContain(g);
  });

  for (const sc of scenarios) {
    describe(`${sc.guard}: ${sc.name}`, () => {
      const pre = sc.pre(sc.preOff ? new Set([sc.guard]) : undefined);
      const e = sc.event(pre);
      const on = step(pre, e);
      const off = makeStep(new Set([sc.guard]))(pre, e);

      it("disabling the guard changes the outcome", () => {
        expect(signature(off)).not.toBe(signature(on));
      });
      it("the default reducer raises no violation, and the contract's predicates flag the disabled run on an invariant the guard protects", () => {
        if (!sc.preOff) expect(stepViolations(pre, e, on)).toEqual([]);
        const flagged = [...invariantViolations(off.state), ...transitionViolations(pre, off.state)];
        const protects = GUARD_INVARIANTS[sc.guard] as readonly string[];
        if (sc.kills) expect(flagged.filter((v) => protects.includes(v.invariant)).map((v) => v.clause), `${sc.guard} mutant survived; it flagged ${JSON.stringify(flagged.map((v) => v.clause))}`).not.toEqual([]);
      });
      if (sc.rejects) {
        it("with every other guard disabled the scenario is still rejected for the same reason (the check lives under this guard alone)", () => {
          const only = makeStep(others(sc.guard))(pre, e);
          expect(only.rejection?.reason).toBe(on.rejection?.reason);
        });
      }
    });
  }

  describe("a legal run never relies on a guard", () => {
    const base = stateHash(fold(s01Witness));
    for (const g of GUARD_IDS) {
      it(g, () => {
        const mutated = stateHash(fold(s01Witness, makeStep(new Set([g]))));
        if (g === "fuel" || g === "review-queue") expect(mutated).not.toBe(base);
        else expect(mutated).toBe(base);
      });
    }
  });

  it("the tolerant reducer never throws; the strict one crashes only where ref-validation is off (handlers read payload IDs rule 8 resolves)", () => {
    const sets: [string, ReadonlySet<GuardId>][] = [...GUARD_IDS.map((g) => [g, new Set([g])] as [string, ReadonlySet<GuardId>]), ["all", new Set(GUARD_IDS)]];
    const crashes: Record<string, number> = {};
    for (const [name, off] of sets) {
      const tolerant = makeStep(off), strict = makeStepWith(off, false);
      for (const c of ALL_CASES) {
        const pre = c.pre(); const e = c.event(pre);
        expect(() => tolerant(pre, e), `${name} ${c.name}`).not.toThrow();
        try { strict(pre, e); } catch { crashes[name] = (crashes[name] ?? 0) + 1; }
      }
    }
    expect(Object.keys(crashes).sort()).toEqual(["all", "ref-validation"]);
    expect(crashes["ref-validation"]).toBeGreaterThan(0);
  });

  it("every guard is consulted at one or more sites in core/ (`on(\"guard\")`)", () => {
    const dir = new URL("../core/", import.meta.url);
    const src = readdirSync(dir).filter((f) => f.endsWith(".ts")).map((f) => readFileSync(new URL(f, dir), "utf8")).join("\n");
    for (const g of GUARD_IDS) expect(src.includes(`on("${g}")`), g).toBe(true);
  });
});
void ROOT; void unseeded;

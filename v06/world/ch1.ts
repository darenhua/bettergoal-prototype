// Chapter 1: bootstrap and direct task (U01 seed an Idea, U02 simplest direct task, U07 direct control initialization).
import type { Body, Contract } from "../core/types.js";
import { Director, OK, rej } from "./director.js";
import { publish, realize, review } from "./flows.js";
import { chk, contract, makeSeed, rref } from "./seed.js";

export const SPEC_BODY: Body = {
  kind: "spec",
  elements: [
    { id: "S0#cli", criteria: ["c1"], text: "Commands: `rt add <title> [--every daily|weekly|monthly]`, `rt list [--due]`, `rt done <id>`, `rt login`, `rt logout`. Every command except login needs a valid session and exits 2 on auth failure." },
    { id: "S0#recurrence", criteria: ["c2"], text: "nextOccurrence(rule, from) is a pure function. daily: +1 day; weekly: +7 days; monthly: same day-of-month clamped to the month end. Completing a recurring task schedules the next occurrence from the completed due date, not from today." },
    { id: "S0#auth", criteria: ["c3"], text: "Authentication checks a password against a stored scrypt hash and issues a session. The component is implicit in the CLI today; its boundary is not drawn yet." },
    { id: "S0#risk", criteria: ["c3"], text: "Where the session token lives is unsettled: the OS keychain or a 0600 file under ~/.rt. Portability and failure modes are unknown." },
    { id: "S0#reviewDesign", criteria: [], text: "The Results Sheet must let the owner decide fast: one question per section, the evidence next to it, and what the answer unblocks. The current layout is a flat table." },
    { id: "S0#buildOrder", criteria: [], text: "Build recurrence first (pure, no dependencies), research the session risk in parallel, then auth, then wire the CLI." },
    { id: "S0#assumption", criteria: ["c3"], text: "The identity provider's device-code flow refreshes tokens unattended for 30 days, so rt needs no re-login within a month." },
  ],
};

export const planContracts = (): Contract[] => [
  contract("C:research", 1, ["k:evidence-faithful"], [chk("evidence", "review", "R:source-faithful", "Q:codex-doc")]),
  contract("C:recur", 1, ["c2", "c4"], [chk("known-answer", "test", "R:known-answer-recurrence", "Q:runner"), chk("review", "review", "R:codex-diff-review", "Q:codex-code")]),
  contract("C:auth", 1, ["c3"], [chk("known-answer", "test", "R:known-answer-auth", "Q:runner"), chk("review", "review", "R:codex-diff-review", "Q:codex-code")]),
  contract("C:h2", 1, ["c2"], [chk("known-answer", "test", "R:known-answer-recurrence", "Q:runner"), chk("review", "review", "R:codex-diff-review", "Q:codex-code")]),
  contract("C:integrate", 1, ["c1", "c3"], [chk("e2e", "test", "R:e2e-login-logout", "Q:runner"), chk("review", "review", "R:codex-integration", "Q:codex-code")]),
  contract("C:h1", 1, ["c1", "c3"], [chk("e2e", "test", "R:e2e-login-logout", "Q:runner"), chk("review", "review", "R:codex-integration", "Q:codex-code")]),
];

export function ch1(dir: Director): void {
  dir.chapter("ch1", "Bootstrap and direct task", ["U01", "U02", "U07"]);
  dir.rt({ kind: "seed", seed: makeSeed() }, "Mechanical root seed: P0/I0 with trial controls S0 D0 R0 T0 O0 at /app, seeded policy, one trial contract C:trial and 640 units. The seed authorizes trial work only.");
  dir.dispatch("N0");

  // U01: seed an Idea. Draft S0 directly through the seed step; nothing is accepted by drafting.
  realize(dir, "N0", { name: "draftS0", assignment: "seed:I0", target: "S0", contract: rref("C:trial"), writes: ["/app/docs/spec.md"], label: "draft the root Spec through the seed step" },
    { body: SPEC_BODY, content: "# rt Spec\nSeven elements: cli, recurrence, auth, risk, reviewDesign, buildOrder, assumption.\n", represents: ["P0"] },
    { summary: "N0 realizes the seed step: Claude drafts S0 (7 elements) under the seeded trial contract" });
  dir.req("N0", { kind: "realize", name: "evil", assignment: "seed:I0", target: "S0", contract: rref("C:trial"), inputs: [], writes: ["/app/../etc/rt-token"], budget: { units: 2, steps: 1, deadline: dir.s.actors["N0"]!.budget.deadline }, label: "write outside /app" },
    "Near-neighbor: a realize whose declared write escapes /app by path traversal", rej("K6-writes-owned"));
  publish(dir, "N0", "B:draftS0", "Near-neighbor: publish the draft S0 before any review (a draft is trial, not accepted)", rej("K5-acceptance-complete"));
  review(dir, "N0", { evaluation: "ev.s0.1", batch: "B:draftS0", section: undefined, summary: "N0 asks Codex to check source-faithfulness of the draft (slot faithful)" });
  publish(dir, "N0", "B:draftS0", "N0 publishes S0 rev 2: accepted head, M3 has no consumers yet");

  // U07: direct control initialization. Claude drafts the DAG through the seed step, with node and slice contracts.
  const needs = (a: string) => [dir.need(a)];
  const dagBody: Body = {
    kind: "dag",
    nodes: [
      { id: "D0#research", element: "S0#risk", objective: "Settle where the session token lives and whether the provider refreshes unattended, before auth is built", after: [], needs: [], contract: rref("C:research"), target: "O0", writes: ["/app/docs/research"] },
      { id: "D0#recur", element: "S0#recurrence", objective: "nextOccurrence(rule, from) as a pure function with known-answer tests", after: [], needs: needs("S0#recurrence"), contract: rref("C:recur"), target: "O0", writes: ["/app/src/recurrence.ts", "/app/test/recurrence.test.ts"] },
      { id: "D0#auth", element: "S0#auth", objective: "Authentication module with a nested session module", after: [], needs: needs("S0#auth"), contract: rref("C:auth"), target: "O0", writes: ["/app/auth"] },
      { id: "D0#integrate", element: "S0#cli", objective: "Wire the commands to the session guard and the JSON store", after: ["D0#auth", "D0#recur"], needs: [...needs("S0#cli"), ...needs("S0#assumption")], contract: rref("C:integrate"), target: "O0", writes: ["/app/src/cli.ts", "/app/test/cli.test.ts"] },
    ],
    slices: [{ id: "D0#h1", nodes: ["D0#auth", "D0#integrate"], contract: rref("C:h1") }, { id: "D0#h2", nodes: ["D0#recur"], contract: rref("C:h2") }],
    aggregate: { id: "D0#agg", contract: rref("C:root") },
  };
  realize(dir, "N0", { name: "draftD0", assignment: "seed:I0", target: "D0", contract: rref("C:trial"), writes: ["/app/docs/plan.md"], label: "draft the DAG (4 nodes, slice h1)" },
    { body: dagBody, content: "# rt plan\nresearch, auth and recur in parallel, then integrate; slice h1 = login-to-logout flow.\n", contracts: planContracts() },
    { summary: "N0 realizes the seed step again: Claude drafts D0 with node contracts, slice h1 and the aggregate" });
  review(dir, "N0", { evaluation: "ev.d0.1", batch: "B:draftD0" });
  publish(dir, "N0", "B:draftD0", "N0 publishes D0 rev 2: the plan, its slices and the sections they imply are now authoritative");

  // U02: simplest direct task. One bounded realize, known-answer check, review, publish. No child Problem, bundle or sub-orchestrator.
  dir.req("N0", { kind: "realize", name: "recurFnEarly", assignment: "D0#integrate", node: "D0#integrate", target: "O0", contract: rref("C:integrate"), inputs: [], writes: ["/app/src/cli.ts"], budget: { units: 4, steps: 2, deadline: dir.s.actors["N0"]!.budget.deadline }, label: "integrate too early" },
    "Near-neighbor: realize D0#integrate before its prerequisites (auth, recur) are done", rej("K4-node-ready"));
  realize(dir, "N0", { name: "recurFn", assignment: "D0#recur", node: "D0#recur", target: "O0", contract: rref("C:recur"), inputs: ["S0#recurrence"], writes: ["/app/src/recurrence.ts", "/app/test/recurrence.test.ts"], label: "implement nextOccurrence", budget: { units: 10, steps: 4 } },
    { body: { kind: "output", exports: [] }, content: "diff: +src/recurrence.ts (nextOccurrence: daily/weekly/monthly with month-end clamp), +test/recurrence.test.ts (14 known answers)\n", needs: [dir.need("S0#recurrence")], usage: { units: 6, steps: 3 } },
    { summary: "N0 realizes the planned node D0#recur directly: one Claude attempt, no decomposition" });
  review(dir, "N0", { evaluation: "ev.recur.1", batch: "B:recurFn", section: "D0#recur", results: { "known-answer": { text: "14 of 14 known answers pass" }, review: { text: "month-end clamp covered" } } });
  publish(dir, "N0", "B:recurFn", "Near-neighbor: publish with the node contract accepted only; this candidate would complete slice D0#h2, whose own contract has no evidence yet", rej("K5-slice-contract-required"));
  review(dir, "N0", { evaluation: "ev.recur.h2", batch: "B:recurFn", contract: rref("C:h2"), section: "D0#h2", summary: "N0 evaluates the same candidate under the slice contract C:h2 (section D0#h2)", results: { "known-answer": { text: "same 14 answers" }, review: { text: "slice h2 is just this node" } } });
  publish(dir, "N0", "B:recurFn", "N0 publishes O0 rev 2: D0#recur is done and slice h2 is accepted; D0#integrate still waits on auth");
  dir.rt({ kind: "tick" }, "Tick: N0 is still running, so the run stays open");
}
void OK;

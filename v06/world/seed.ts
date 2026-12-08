// The root fixture (verification spec 3.2): P0:I0[rolling,essential] / {S0,D0,R0,T0,O0}@W0:/app, seeded policy and one trial contract.
// A recurring-task CLI (`rt`) with /app/auth and /app/auth/session modules (root spec section 5).
import type { Artifact, Check, Contract, Policy, Qualification, Ref, SeedPayload } from "../core/types.js";

export const ROOT_BUDGET = { units: 900, steps: 1200, deadline: 100_000 };
const rec = (id: string, text: string) => ({ id, rev: 1, text });
export const RECIPES = [
  rec("R:source-faithful", "Codex compares the draft with the root objective and flags invented requirements."),
  rec("R:known-answer-recurrence", "vitest: nextOccurrence() against a table of dated known answers (daily, weekly, monthly, month-end)."),
  rec("R:known-answer-session", "vitest: session create, touch, expire at 30 min idle, logout invalidates the token."),
  rec("R:known-answer-auth", "vitest: login with a good and a bad password, lockout after 5 failures."),
  rec("R:codex-diff-review", "Codex reviews the changeset against the contract and the pinned interface."),
  rec("R:codex-integration", "Codex reviews integration of the module into the CLI and its error paths."),
  rec("R:e2e-login-logout", "vitest e2e: login, add, complete a recurring task, logout, and the old token is rejected."),
  rec("R:root-acceptance", "vitest: the full CLI acceptance suite against the root criteria c1-c4."),
  rec("R:sheet-review", "Codex reviews the Results Sheet design for answerable questions and honest status."),
  rec("R:extraction-check", "Deterministic: the reference prototype compiles in isolation under the new path and its exported names equal the proposed interface anchor."),
  rec("R:docs-examples", "Deterministic: every fenced example in the usage guide runs against the CLI and exits 0."),
  rec("R:docs-addressing", "Deterministic: the usage guide contains a runnable example of `rt done <id>` using an id printed by `rt list`."),
  rec("R:spike-observation", "Deterministic: the spike records the provider response and the check compares it with the claim under test."),
];
export const rref = (id: string): Ref => ({ id, rev: 1 });
export const chk = (id: string, method: string, recipe: string, authority: string, rev = 1): Check => ({ id, method, recipe: rref(recipe), authority: { id: authority, rev } });
export const contract = (id: string, rev: number, criteria: string[], checks: Check[]): Contract => ({ kind: "contract", id, rev, criteria, checks });

export const QUALIFICATIONS: Qualification[] = [
  { kind: "qualification", id: "Q:runner", rev: 1, capability: "test:vitest", assessorVersion: "runner-vitest-1", scope: "I0", evidence: [], active: true, createdBy: "policy" },
  { kind: "qualification", id: "Q:codex-doc", rev: 1, capability: "review:source-faithful", assessorVersion: "codex-astra-1", scope: "I0", evidence: [], active: true, createdBy: "policy" },
  { kind: "qualification", id: "Q:codex-code", rev: 1, capability: "review:code-diff", assessorVersion: "codex-astra-1", scope: "I0", evidence: [], active: true, createdBy: "policy" },
  { kind: "qualification", id: "Q:codex-sheet", rev: 1, capability: "review:results-sheet", assessorVersion: "codex-astra-1", scope: "I0", evidence: [], active: true, createdBy: "policy" },
  { kind: "qualification", id: "Q:codex-sess", rev: 1, capability: "review:session-store", assessorVersion: "codex-astra-1", scope: "I0", evidence: [], active: true, createdBy: "policy" },
  { kind: "qualification", id: "Q:spike", rev: 1, capability: "test:provider-spike", assessorVersion: "runner-spike-1", scope: "I0", evidence: [], active: true, createdBy: "policy" },
];

export const SEED_CONTRACTS: Contract[] = [
  contract("C:trial", 1, ["k:faithful-to-source"], [chk("faithful", "review", "R:source-faithful", "Q:codex-doc")]),
  contract("C:boundary", 1, ["k:interface-faithful", "k:extraction-isolated"], [chk("interface", "review", "R:codex-diff-review", "Q:codex-code"), chk("extraction", "test", "R:extraction-check", "Q:runner")]),
  contract("C:root", 1, ["c1", "c2", "c3", "c4"], [chk("acceptance", "test", "R:root-acceptance", "Q:runner"), chk("review", "review", "R:codex-integration", "Q:codex-code")]),
];

export const POLICY: Policy = {
  rootIdea: "I0", rootContract: rref("C:root"), workers: { max: 3 }, maxPendingEffects: 6, reviewReserve: { units: 24, steps: 10 },
  authority: { rolling: ["I0"], essential: ["I0"], trust: ["I0"], consequential: [] },
  assessors: {
    "runner-vitest-1": { kind: "runner", id: "runner:vitest" }, "runner-spike-1": { kind: "runner", id: "runner:spike" },
    "codex-astra-1": { kind: "codex", id: "codex" }, "human-owner": { kind: "human", id: "human:owner" },
  },
  recipes: Object.fromEntries(RECIPES.map((r) => [r.id, r])), trialContracts: [rref("C:trial"), rref("C:boundary")],
};

export function makeSeed(): SeedPayload {
  const ws = { kind: "workspace" as const, id: "W0", repo: "recur-cli", path: "/app" };
  const art = (id: string, body: Artifact["body"], file: string, kind: string, content: string): Artifact => ({
    kind: "artifact", id, rev: 1, owner: "I0", producer: { id: "I0", rev: 1 }, contentKind: kind, represents: [], design: "I0#seed",
    materialization: { workspace: "W0", path: file ? `/app/${file}` : "/app", snapshot: "snap:W0:0" }, body, content, needs: [],
  });
  return {
    problem: {
      kind: "problem", id: "P0", rev: 1,
      objective: "Build `rt`, a recurring-task CLI: add, list and complete tasks that recur on a schedule, behind an authenticated session.",
      criteria: [
        { id: "c1", text: "add, list and done persist tasks to ~/.rt/tasks.json" },
        { id: "c2", text: "completing a recurring task creates its next occurrence (daily, weekly, monthly)" },
        { id: "c3", text: "every command needs a valid session; sessions expire after 30 minutes idle; logout invalidates the token" },
        { id: "c4", text: "known-answer tests cover recurrence arithmetic and the session lifecycle" },
      ],
    },
    idea: {
      kind: "idea", id: "I0", rev: 1, problem: "P0", lifetime: "rolling", output: "O0", workspace: "W0", needs: [],
      hypothesis: "A Node CLI over a JSON store, a pure recurrence function and a session module that guards every command satisfies c1-c4.",
      controls: { spec: "S0", dag: "D0", results: "R0", trust: "T0" },
    },
    workspace: ws,
    artifacts: [
      art("S0", { kind: "spec", elements: [{ id: "S0#seed", text: "Draft: build rt as described in P0; one seed step, no decomposition yet.", criteria: ["c1", "c2", "c3", "c4"] }] }, "docs/spec.md", "spec", "# Spec (seed)\nBuild rt as described in P0.\n"),
      art("D0", { kind: "dag", nodes: [], slices: [], aggregate: { id: "D0#agg", contract: rref("C:root") } }, "docs/plan.md", "dag", "# Plan (seed)\nOne step: draft the spec.\n"),
      art("R0", { kind: "results", presentation: "TBD" }, "docs/results.md", "results", "# Results (seed)\n"),
      art("T0", { kind: "trust", qualifications: QUALIFICATIONS.map((q) => ({ id: q.id, rev: q.rev })) }, "docs/trust.md", "trust", "# Trust (seed)\nInherited seeded policy.\n"),
      art("O0", { kind: "output", exports: [] }, "", "code", ""),
    ],
    contracts: SEED_CONTRACTS, qualifications: QUALIFICATIONS, policy: POLICY, rootActor: { id: "N0", label: "root Neon: build rt" }, budget: ROOT_BUDGET, path: "/app",
  };
}

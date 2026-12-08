// Chapter 3: verification spec 4.6 steps 1-2 (U15 discover a module before essential promotion, U16 module inside module).
import { contractDigest, derive, elementDigest, nodeDigest } from "../core/derive.js";
import type { Body, Contract, DagNode, ID, Op, SpecElement } from "../core/types.js";
import { Director, rej } from "./director.js";
import { publish, realize, review } from "./flows.js";
import { moduleOps, specNeed } from "./modules.js";
import { runTrial, trialChild } from "./ch2.js";
import { chk, contract, rref } from "./seed.js";

const dl = (dir: Director, a: ID): number => dir.s.actors[a]!.budget.deadline;
export const authContracts = (): Contract[] => [
  contract("C:session", 1, ["c3", "c4"], [chk("known-answer", "test", "R:known-answer-session", "Q:runner"), chk("review", "review", "R:codex-diff-review", "Q:codex-sess")]),
  contract("C:login", 1, ["c3"], [chk("known-answer", "test", "R:known-answer-auth", "Q:runner"), chk("review", "review", "R:codex-diff-review", "Q:codex-code")]),
  contract("C:slice-auth", 1, ["c3"], [chk("e2e", "test", "R:e2e-login-logout", "Q:runner"), chk("review", "review", "R:codex-integration", "Q:codex-code")]),
];

export function ch3(dir: Director): void {
  dir.chapter("ch3", "Discover a module, retain it, nest a module inside it", ["U15", "U16"]);
  // Step 1: a trial coupling analysis returns reference code and an interface proposal to S0#auth. No parent write changes.
  trialChild(dir, {
    parent: "N0", parentIdea: "I0", name: "QA", governing: "S0#auth", label: "coupling analysis of auth in the CLI", units: 40, steps: 24, contentKind: "reference-code",
    objective: "Analyse how the CLI and auth are coupled; return reference code for an /app/auth module and a proposed interface (login, verify, session store).",
    criteria: ["reference prototype compiles in isolation", "interface lists every export used by the CLI"], work: { content: "", summary: "" }, returnSummary: "",
  });
  dir.yieldSlot("N0");
  dir.dispatch("N:QA");
  const qa = realize(dir, "N:QA", { name: "QAw", assignment: "seed:IQA", target: "OQA", contract: rref("C:trial"), writes: ["/scratch/QA/auth-prototype.ts", "/scratch/QA/INTERFACE.md"], label: "extract reference auth prototype and interface proposal", budget: { units: 10, steps: 4 } },
    { body: { kind: "output", exports: [] }, content: "reference: auth-prototype.ts (login, verify, SessionStore). INTERFACE.md: login(user, pass) -> Session | AuthError; verify(token) -> Principal | null. Snapshot isolated from /app.\n", usage: { units: 7, steps: 3 } });
  review(dir, "N:QA", { evaluation: "ev.QA.1", batch: qa, results: { faithful: { text: "proposal is faithful to the observed coupling" } } });
  // a trial may stage, but never publish, ownership of a path (F06/F09): staging is legal, publication is not
  const qaOps: Op[] = [{ op: "setPathOwner", path: "/app/auth", idea: "IQA" }];
  dir.req("N:QA", { kind: "revise", mode: "stage", batch: { id: "B:qaGrab", expects: [], ops: qaOps, contract: rref("C:boundary"), evidence: [] } }, "N:QA stages a batch that claims /app/auth for itself (staging is only a candidate)");
  publish(dir, "N:QA", "B:qaGrab", "Near-neighbor: the trial publishes ownership of /app/auth (a trial cannot steal the parent's path or admit scope)", rej("K6-trial-cannot-admit"));
  dir.req("N:QA", { kind: "return", assignment: "design:QA", route: "design", target: "S0#auth", outcome: "verified", evidence: [{ id: qa, rev: 1 }], summary: "Reference auth prototype and interface proposal (login, verify, SessionStore)." },
    "N:QA returns the reference prototype and interface proposal to S0#auth (M1 only: no write to the parent)");
  dir.dispatch("N0");

  // Step 2: stage the boundary as a reviewed batch, then activate ownership, interface anchor, delegation and the parent's need atomically.
  const ifaceEl: SpecElement = { id: "SA#iface", criteria: ["c3"], text: "exports login(user, pass) -> Session | AuthError and verify(token) -> Principal | null. A Session never leaves /app/auth except as an opaque token string." };
  const sessionEl: SpecElement = { id: "SA#session", criteria: ["c3", "c4"], text: "Session module boundary: create, touch, expire at 30 minutes idle, revoke on logout; token stored in a 0600 file under ~/.rt." };
  const nodeA: Omit<DagNode, "needs">[] = [
    { id: "DA#session", element: "SA#session", objective: "Session module: create, touch, expire at 30 minutes idle, revoke", after: [], contract: rref("C:session"), target: "OA", writes: ["/app/auth/session"] },
    { id: "DA#login", element: "SA#iface", objective: "login() and verify() on top of the session module", after: ["DA#session"], contract: rref("C:login"), target: "OA", writes: ["/app/auth/login.ts", "/app/auth/verify.ts"] },
  ];
  const d0 = dir.headArtifact("D0");
  const dagBody = d0.body as Extract<Body, { kind: "dag" }>;
  // the parent binds its integration step to the module's accepted interface anchor (a declared need, level accepted)
  const d0rev3: Body = { ...dagBody, nodes: dagBody.nodes.map((n) => (n.id === "D0#integrate" ? { ...n, needs: [...n.needs, specNeed(ifaceEl)] } : n)) };
  const parentD0 = { ...d0, rev: d0.rev + 1, content: d0.content + "\nD0#integrate now needs SA#iface (accepted).\n", body: d0rev3, materialization: { ...d0.materialization, snapshot: "snap:W0:retain" } };
  const ops: Op[] = [
    ...moduleOps({
      name: "A", parentIdea: "I0", parentAnchor: "S0#auth", parentNode: "D0#auth", relation: "part", path: "/app/auth", repo: "recur-cli", objective: "Authentication module for rt with a nested session module",
      hypothesis: "An /app/auth module that owns login, verify and a nested session module can be built and verified without touching the CLI.", spec: [ifaceEl, sessionEl], nodes: nodeA,
      slices: [{ id: "DA#s1", nodes: ["DA#session", "DA#login"], contract: rref("C:slice-auth") }], aggregate: rref("C:auth"), exports: ["SA#iface"],
      nodeNeeds: { "DA#session": [specNeed(sessionEl)], "DA#login": [specNeed(ifaceEl)] }, returnTo: { target: "D0#auth", route: "work", contract: rref("C:auth") },
      contracts: authContracts(), accept: ["spec", "dag"],
    }),
    { op: "putObject", object: parentD0 }, { op: "setHead", artifact: "D0", level: "trial", rev: parentD0.rev }, { op: "setHead", artifact: "D0", level: "accepted", rev: parentD0.rev },
  ];
  const base = (a: string) => dir.pin(a, "accepted");
  dir.req("N0", { kind: "revise", mode: "stage", batch: { id: "B:retainAuth", expects: [base("S0#auth"), base("D0#integrate")], ops, contract: rref("C:boundary"), evidence: [{ id: qa, rev: 1 }] } },
    "N0 stages the boundary batch: IA with S/D/R/T/O at /app/auth, interface anchor SA#iface, delegation of D0#auth, D0 rev 3 with the parent's need, path ownership");
  review(dir, "N0", { evaluation: "ev.retainA.1", batch: "B:retainAuth", results: { interface: { text: "interface matches the proposal and the CLI's call sites" }, extraction: { text: "prototype compiles in isolation and exports equal SA#iface" } } });
  publish(dir, "N0", "B:retainAuth", "N0 publishes the boundary atomically: IA owns /app/auth, SA#iface is an accepted anchor, D0#auth delegates to IA, D0#integrate needs SA#iface. Essential count stays 1");

  // near-neighbor: a sibling that is not a descendant of IA claims a path nested inside IA's boundary
  const sibOps = moduleOps({
    name: "X", parentIdea: "I0", parentAnchor: "S0#auth", relation: "part", path: "/app/auth/session", repo: "recur-cli", objective: "A rival session module", hypothesis: "rival",
    spec: [{ id: "SX#iface", criteria: [], text: "rival interface" }], nodes: [], slices: [], aggregate: rref("C:auth"), exports: [], returnTo: { target: "S0#auth", route: "design", contract: rref("C:trial") }, contracts: [], accept: [],
  });
  dir.req("N0", { kind: "revise", mode: "stage", batch: { id: "B:rival", expects: [], ops: sibOps, contract: rref("C:boundary"), evidence: [] } }, "N0 stages a rival module IX at /app/auth/session, a sibling of IA rather than its child");
  review(dir, "N0", { evaluation: "ev.rival.1", batch: "B:rival", summary: "N0 reviews the rival boundary (the checks pass: path nesting is not a review question)" });
  publish(dir, "N0", "B:rival", "Near-neighbor: publishing IX nests /app/auth/session inside IA's path without IA being its ancestor", rej("K2-path-ownership"));

  // U16: module inside module. IA's own Neon retains IS at /app/auth/session under SA#session.
  dir.req("N0", { kind: "decompose", name: "A", lifetime: "rolling", reuse: "IA", parentIdea: "I0", governing: "S0#auth", target: "D0#auth", relation: "part", objective: "Authentication module", criteria: [], contentKind: "code",
    returnTo: { target: "D0#auth", route: "work", contract: rref("C:auth") }, budget: { units: 220, steps: 110, deadline: dl(dir, "N0") - 10_000 }, label: "run the auth module for D0#auth" },
    "N0 starts a run of the retained module IA for D0#auth (decompose reusing the Idea; the module stays, only the Neon invocation is new)");
  dir.yieldSlot("N0");
  dir.dispatch("N:A");
  const sessSpec: SpecElement[] = [
    { id: "SS#iface", criteria: ["c3"], text: "exports createSession(principal) -> token, touch(token) -> Session | null, revoke(token). touch returns null after 30 minutes idle or after revoke." },
  ];
  const sessNodes: Omit<DagNode, "needs">[] = [{ id: "DS#store", element: "SS#iface", objective: "Session store with idle expiry and revocation", after: [], contract: rref("C:session"), target: "OS", writes: ["/app/auth/session/store.ts", "/app/auth/session/store.test.ts"] }];
  const daHead = dir.headArtifact("DA");
  const daBody = daHead.body as Extract<Body, { kind: "dag" }>;
  const daNext = { ...daHead, rev: daHead.rev + 1, content: daHead.content + "\nDA#login now needs SS#iface.\n", body: { ...daBody, nodes: daBody.nodes.map((n) => (n.id === "DA#login" ? { ...n, needs: [...n.needs, specNeed(sessSpec[0]!)] } : n)) }, materialization: { ...daHead.materialization, snapshot: "snap:WA:bind" } };
  const opsS: Op[] = [
    ...moduleOps({
      name: "S", parentIdea: "IA", parentAnchor: "SA#session", parentNode: "DA#session", relation: "part", path: "/app/auth/session", repo: "recur-cli", objective: "Session module for the auth module",
      hypothesis: "A file-backed session store with idle expiry and revocation satisfies SA#session.", spec: sessSpec, nodes: sessNodes, slices: [], aggregate: rref("C:session"), exports: ["SS#iface"],
      nodeNeeds: { "DS#store": [specNeed(sessSpec[0]!)] }, returnTo: { target: "DA#session", route: "work", contract: rref("C:session") }, contracts: [], accept: ["spec", "dag"],
    }),
    { op: "putObject", object: daNext }, { op: "setHead", artifact: "DA", level: "trial", rev: daNext.rev }, { op: "setHead", artifact: "DA", level: "accepted", rev: daNext.rev },
  ];
  dir.req("N:A", { kind: "revise", mode: "stage", batch: { id: "B:retainSession", expects: [dir.pin("SA#session", "accepted")], ops: opsS, contract: rref("C:boundary"), evidence: [] } },
    "N:A stages IS at /app/auth/session under SA#session: same seed, controls and contract, DA#session delegates to IS, DA#login needs SS#iface");
  // a child cannot promote itself to the essential tree
  dir.req("N:A", { kind: "revise", mode: "stage", batch: { id: "B:promoteA", expects: [], ops: [{ op: "setEssential", problem: "PA", value: true }], contract: rref("C:boundary"), evidence: [] } }, "N:A stages a batch that marks its own Problem PA essential");
  publish(dir, "N:A", "B:promoteA", "Near-neighbor: N:A publishes essential membership for PA (no essential-admission authority; promotion is a separate reviewed revision)", rej("K6-essential-authority"));
  review(dir, "N:A", { evaluation: "ev.retainS.1", batch: "B:retainSession", results: { interface: { text: "SS#iface is minimal and matches SA#session" }, extraction: { text: "store compiles in isolation under /app/auth/session" } } });
  publish(dir, "N:A", "B:retainSession", "N:A publishes the nested boundary: IS owns /app/auth/session inside IA. Local scopes: I0, IA, IS. Essential Problems: still only P0");
  dir.yieldSlot("N:A");
}

// Chapter 7: verification spec 4.6 step 6 (U24 chain of replans, U25 slice contract change, U26 priority-only change, U35 late result after replan).
import type { Body, Contract, DagNode, ID } from "../core/types.js";
import { trialChild, runTrial } from "./ch2.js";
import { Director, rej } from "./director.js";
import { publish, realize, review, snap } from "./flows.js";
import { assertSections, dispatchTo, dlOf, promoteOps, reviseArtifact, sectionMap, stageReviewPublish } from "./revise.js";
import { chk, contract, rref } from "./seed.js";

/** Rules of the messages the last applied event delivered. */
export const rulesOfLast = (dir: Director): string[] => Object.values(dir.s.messages).filter((m) => m.source === dir.lastEventId()).map((m) => m.rule).sort();

export function ch7(dir: Director): void {
  dir.chapter("ch7", "Replan chain: a stale in-flight child, a priority-only change, a slice contract change", ["U24", "U25", "U26", "U35"]);
  // ---- U35: IA's integration attempt is in flight when IA's own plan changes under it
  dir.yieldSlot("N0", "N0 yields: the module IA proceeds on its own");
  dispatchTo(dir, "N:A", "Scheduler wakes N:A (IA's Neon, queued by the M7 from OS)");
  dir.req("N:A", { kind: "realize", name: "sessInt", assignment: "DA#session", node: "DA#session", target: "OA", contract: rref("C:session"), inputs: [dir.pin("SA#session"), dir.pin("SS#iface")],
    writes: ["/app/auth/session-adapter.ts", "/app/auth/verify.ts"], budget: { units: 12, steps: 6, deadline: dlOf(dir, "N:A") }, label: "integrate the accepted session store behind verify()" },
    "N:A realizes the integration step for DA#session (IS already returned the store; this attempt wires it into /app/auth, outside IS's path)");
  dir.dispatch("C:sessInt");
  const da = dir.headArtifact("DA");
  const daBody = da.body as Extract<Body, { kind: "dag" }>;
  const daNodes: DagNode[] = daBody.nodes.map((n) => (n.id === "DA#session" ? { ...n, objective: n.objective + "; wired behind verify() through an adapter" }
    : n.id === "DA#login" ? { ...n, objective: n.objective + "; lock the account for 15 minutes after 5 failed logins" } : n));
  const daRev = reviseArtifact(dir, "DA", { ...daBody, nodes: daNodes }, "replan: adapter step explicit, lockout added to login");
  stageReviewPublish(dir, "N:A", { id: "B:daReplan", ops: promoteOps(daRev), expects: [dir.pin("DA#session", "accepted"), dir.pin("DA#login", "accepted")], evaluation: "ev.daReplan.1",
    stage: "N:A stages a replan of its own DAG (DA rev 3) while the integration attempt runs: DA#session and DA#login change, the other digests do not",
    publish: "N:A publishes DA rev 3 (M4 to the owner of IA). The in-flight attempt was pinned to the old DA#session digest" });
  dir.rt({ kind: "effectResult", realize: { attempt: "A:sessInt", body: { kind: "output", exports: ["SA#iface"] }, content: "adapter.ts wraps createSession/touch/revoke behind verify(token); verify.ts returns Principal | null.\n", snapshot: snap("WA"), usage: { units: 8, steps: 4 }, needs: [dir.need("SS#iface")] } },
    "C:sessInt completes from the earlier plan: settled once, kept as late evidence (origin late), no trial head, no message");
  if (dir.s.batches["B:sessInt"]?.origin !== "late") throw new Error("ch7: expected the late result to be recorded as late evidence");
  publish(dir, "N:A", "B:sessInt", "Near-neighbor: publish the late result (its assignment pinned a node digest that no longer exists; late evidence cannot publish)", rej("K6-origin-publishable", "K4-node-binding-current"));
  dir.yieldSlot("N:A");

  // ---- U24: a trial under the plan design S0#buildOrder investigates, with its own nested trial, and returns a better plan
  dispatchTo(dir, "N0", "Scheduler wakes N0 to work on its plan");
  trialChild(dir, { parent: "N0", parentIdea: "I0", name: "QP", governing: "S0#buildOrder", label: "a better build order", units: 60, steps: 44, contentKind: "plan-design",
    objective: "Propose a better build order for S0#buildOrder by comparing the critical paths of two orderings.", criteria: ["compares at least two orderings", "names the critical path"], work: { content: "", summary: "" }, returnSummary: "" });
  dir.yieldSlot("N0");
  dir.dispatch("N:QP");
  trialChild(dir, { parent: "N:QP", parentIdea: "IQP", name: "QP2", governing: "IQP#q", label: "simulate the two orderings", units: 14, steps: 10, contentKind: "simulation",
    objective: "Simulate research-first against auth-first on a 6 day budget and report the finish day of each.", criteria: ["reports a finish day per ordering"], work: { content: "", summary: "" }, returnSummary: "" });
  dir.yieldSlot("N:QP");
  runTrial(dir, { parent: "N:QP", name: "QP2", governing: "IQP#q", summary: "simulate research-first vs auth-first",
    content: "research-first: auth lands day 5, integrate day 7. auth-first: auth day 3, integrate day 5; research (the spike) only blocks the assumption, not the build.\n",
    returnSummary: "auth-first finishes integrate on day 5 against day 7." });
  dir.dispatch("N:QP", "N:QP wakes on the M1 from QP2");
  const plan = realize(dir, "N:QP", { name: "QPw", assignment: "seed:IQP", target: "OQP", contract: rref("C:trial"), writes: ["/scratch/QP/plan.md"], label: "write the revised build order", budget: { units: 8, steps: 4 } },
    { body: { kind: "output", exports: [] }, content: "Build order: auth and session first (critical path), then integrate; recurrence is pure and can land any time; research last, the spike already answered it.\n", usage: { units: 5, steps: 3 } });
  review(dir, "N:QP", { evaluation: "ev.QP.1", batch: plan });
  dir.req("N:QP", { kind: "return", assignment: "design:QP", route: "design", target: "S0#buildOrder", outcome: "verified", evidence: [{ id: plan, rev: 1 }], summary: "Auth-first ordering; the nested simulation is the evidence." },
    "N:QP returns the better plan to S0#buildOrder (M1); nothing is changed yet");
  dispatchTo(dir, "N0", "N0 wakes on the M1 message");

  // adoption chain: S0#buildOrder first, then D0 as a priority-only reorder (U26)
  const s0 = dir.headArtifact("S0");
  const specBody = s0.body as Extract<Body, { kind: "spec" }>;
  const s0rev = reviseArtifact(dir, "S0", { kind: "spec", elements: specBody.elements.map((e) => (e.id === "S0#buildOrder" ? { ...e, text: "Build order: auth and the session module first (critical path), then integrate; recurrence is pure and cheap and may land at any point; research last, because the spike already answered the open question." } : e)) }, "buildOrder revised from QP");
  stageReviewPublish(dir, "N0", { id: "B:s0buildOrder", ops: promoteOps(s0rev), expects: [dir.pin("S0#buildOrder", "accepted")], evidence: [{ id: plan, rev: 1 }], evaluation: "ev.s0bo.1",
    stage: "N0 stages S0 revising only S0#buildOrder, citing QP's accepted plan", publish: "N0 publishes S0: only S0#buildOrder changes digest; no declared consumer, so no message" });
  const before = sectionMap(dir, "I0");
  const d0 = dir.headArtifact("D0");
  const d0Body = d0.body as Extract<Body, { kind: "dag" }>;
  const order = ["D0#auth", "D0#recur", "D0#integrate", "D0#research"];
  const reordered: Body = { ...d0Body, nodes: order.map((id) => d0Body.nodes.find((n) => n.id === id)!) };
  const d0reorder = reviseArtifact(dir, "D0", reordered, "priority: auth first");
  stageReviewPublish(dir, "N0", { id: "B:d0priority", ops: promoteOps(d0reorder), expects: [dir.pin("D0#auth", "accepted")], evaluation: "ev.d0pri.1",
    stage: "N0 stages D0 with the nodes reordered only (priority): no node, slice, contract or input digest changes",
    publish: "N0 publishes the priority-only D0: M4 wakes the scheduler and node owners; no section is invalidated" });
  if (rulesOfLast(dir).join() !== "M4") throw new Error(`ch7: priority-only change should deliver only M4, got ${rulesOfLast(dir)}`);
  assertSections(dir, "I0", before, "priority-only change");
  if (dir.d.nodeStatus(dir.d.findNode("D0#recur")!.node) !== "done") throw new Error("ch7: D0#recur must stay done after a priority-only change");

  // ---- U25: the slice h2 contract gains a required check; only its section is invalidated
  const weak: Contract = contract("C:h2", 2, ["c2"], [chk("known-answer", "test", "R:known-answer-recurrence", "Q:runner")]);
  dir.req("N0", { kind: "revise", mode: "stage", batch: { id: "B:h2weak", expects: [], ops: [{ op: "putObject", object: weak }], contract: rref("C:trial"), evidence: [] } },
    "Near-neighbor: stage C:h2 rev 2 that drops the required review slot (an executor cannot weaken a contract by revision)", rej("K5-weakening-barred"));
  const strong: Contract = contract("C:h2", 2, ["c2", "c4"], [chk("known-answer", "test", "R:known-answer-recurrence", "Q:runner"), chk("review", "review", "R:codex-diff-review", "Q:codex-code"), chk("leap-year", "test", "R:known-answer-recurrence", "Q:runner")]);
  const beforeH = sectionMap(dir, "I0");
  const d0b = dir.headArtifact("D0");
  const d0bBody = d0b.body as Extract<Body, { kind: "dag" }>;
  const d0slice = reviseArtifact(dir, "D0", { ...d0bBody, slices: d0bBody.slices.map((x) => (x.id === "D0#h2" ? { ...x, contract: { id: "C:h2", rev: 2 } } : x)) }, "slice h2 now also covers leap-year handling");
  stageReviewPublish(dir, "N0", { id: "B:d0slice", ops: promoteOps(d0slice, [{ op: "putObject", object: strong }]), expects: [dir.pin("D0#h2", "accepted")], evaluation: "ev.d0slice.1",
    stage: "N0 stages D0 with slice h2 pinning C:h2 rev 2 (appends a required leap-year check; append-only strengthening)",
    publish: "N0 publishes: M5 reaches the sheet owner; the old h2 evidence cannot certify the new contract; h1 and every node section are untouched" });
  if (rulesOfLast(dir).join() !== "M5") throw new Error(`ch7: slice contract change should deliver only M5, got ${rulesOfLast(dir)}`);
  assertSections(dir, "I0", { ...beforeH, "D0#h2": "stale" }, "slice contract change");

  // ---- U24 second plan revision at the root, then a delegated step whose assignment the replan makes stale (K4 return binding)
  const d0c = dir.headArtifact("D0");
  const d0cBody = d0c.body as Extract<Body, { kind: "dag" }>;
  const docsNode: DagNode = { id: "D0#docs", element: "S0#cli", objective: "Write the rt usage guide", after: [], needs: [dir.need("S0#cli")], contract: rref("C:research"), target: "O0", writes: ["/app/docs/usage.md"] };
  stageReviewPublish(dir, "N0", { id: "B:d0docs", ops: promoteOps(reviseArtifact(dir, "D0", { ...d0cBody, nodes: [...d0cBody.nodes, docsNode] }, "new node D0#docs")), expects: [dir.pin("D0#integrate", "accepted")], evaluation: "ev.d0docs.1",
    stage: "N0 stages a second root replan: a new documentation node D0#docs", publish: "N0 publishes D0 with D0#docs: M4 (a node was added); a new section is planned, nothing else moves" });
  dir.req("N0", { kind: "decompose", name: "DOCS", lifetime: "trial", parentIdea: "I0", governing: "S0#cli", target: "D0#docs", relation: "part", objective: "Write the rt usage guide: commands, session rules and how a task is addressed.", criteria: [{ id: "DOCS.c1", text: "every command has an example" }],
    contentKind: "documentation", returnTo: { target: "D0#docs", route: "work", contract: rref("C:research") }, budget: { units: 14, steps: 10, deadline: dlOf(dir, "N0") - 5_000 }, path: "/scratch/DOCS", label: "usage guide for D0#docs" },
    "N0 delegates D0#docs to a trial child (work return bound to that exact node; the node digest is pinned at assignment)");
  const dd = dir.headArtifact("D0");
  const ddBody = dd.body as Extract<Body, { kind: "dag" }>;
  stageReviewPublish(dir, "N0", { id: "B:d0docs2", ops: promoteOps(reviseArtifact(dir, "D0", { ...ddBody, nodes: ddBody.nodes.map((n) => (n.id === "D0#docs" ? { ...n, objective: "Write the rt usage guide, including how `done` addresses a task by its printed id" } : n)) }, "D0#docs objective sharpened from Q3")), expects: [dir.pin("D0#docs", "accepted")], evaluation: "ev.d0docs2.1",
    stage: "N0 stages a change to D0#docs after the delegation (the Q3 finding: tasks are addressed by their printed id)", publish: "N0 publishes: D0#docs now has a new digest; the child's pinned assignment is stale" });
  dir.dispatch("N:DOCS");
  dir.req("N:DOCS", { kind: "return", assignment: "D0#docs", route: "work", target: "D0#docs", outcome: "verified", evidence: [{ id: "B:storeW", rev: 1 }], summary: "usage guide done" },
    "Near-neighbor: N:DOCS returns a verified result for a node whose digest changed after assignment (a stale assignment can only return unresolved)", rej("K4-return-binding-current"));
  dir.finding("FND-020", "K3-return-evidence checks that a cited candidate is accepted under its own contract, not that it was produced under the returning assignment or scope: N:DOCS could cite B:storeW (another scope's accepted candidate) as evidence for D0#docs. Evidence needs a provenance binding (candidate.assignment == return.assignment), or the guard is only an acceptance check.", "Finding frame: return evidence is not bound to the returning assignment");
  dir.req("N:DOCS", { kind: "return", assignment: "D0#docs", route: "work", target: "D0#docs", outcome: "unresolved", evidence: [], summary: "Assignment changed while I was drafting; returning unresolved so the owner can re-delegate against the new node." },
    "N:DOCS returns an honest unresolved outcome (M2 to the node owner); its budget returns to N0 exactly once");
}
void [publish, review];

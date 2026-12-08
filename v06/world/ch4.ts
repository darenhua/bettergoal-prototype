// Chapter 4: verification spec 4.6 step 3, recursive Results Sheet design (U08 improve Results Sheet design, U14 one artifact accumulates investigations).
import type { Body, ID } from "../core/types.js";
import { runTrial, trialChild } from "./ch2.js";
import { Director, rej } from "./director.js";
import { publish, realize, review } from "./flows.js";
import { rref } from "./seed.js";

const dl = (dir: Director, a: ID): number => dir.s.actors[a]!.budget.deadline;

export function ch4(dir: Director): void {
  dir.chapter("ch4", "Recursive Results Sheet design: a retained support scope, three trials, no product module", ["U08", "U14"]);
  dir.dispatch("N0", "Scheduler wakes N0 to act on S0#reviewDesign");
  // IR is a retained (rolling) support child of S0#reviewDesign: own S/D/R/T/O at /review-design, not a product module, not essential.
  dir.req("N0", { kind: "decompose", name: "R", lifetime: "rolling", parentIdea: "I0", governing: "S0#reviewDesign", target: "S0#reviewDesign", relation: "support", path: "/review-design",
    objective: "Design a Results Sheet that lets the owner decide fast: one question per section, evidence next to it, and what the answer unblocks.", contentKind: "review-design",
    criteria: [{ id: "R.c1", text: "every section states the decision it enables" }, { id: "R.c2", text: "status is derived, never typed in" }],
    returnTo: { target: "S0#reviewDesign", route: "design", contract: rref("C:trial") }, budget: { units: 170, steps: 90, deadline: dl(dir, "N0") - 8_000 }, label: "retained review-design scope" },
    "N0 admits a retained support scope IR (rolling, nonessential) for S0#reviewDesign: it gets SR DR RR TR OR at /review-design");
  dir.yieldSlot("N0");
  dir.dispatch("N:R");
  // Three trials return design evidence to IR's own governing element. Different outcomes accumulate; none becomes durable on its own.
  const governing = "SR#root";
  for (const t of [
    { name: "QUI", label: "wireframe options for the sheet", content: "Two wireframes: A (queue of cards, one question each) and B (table with an evidence drawer). Card layout answers 'what do you need to decide' in one glance.\n", verdict: "accept" as const },
    { name: "QUSER", label: "what the owner needs to decide", content: "Owner interview notes (3 questions): the owner wants the decision, the evidence, and what it unblocks, in that order, and never wants to read a diff.\n", verdict: "accept" as const },
  ]) {
    trialChild(dir, { parent: "N:R", parentIdea: "IR", name: t.name, governing, label: t.label, units: 20, steps: 14, contentKind: "research-note",
      objective: t.label, criteria: ["states a concrete layout or need"], work: { content: "", summary: "" }, returnSummary: "" });
    dir.yieldSlot("N:R");
    runTrial(dir, { parent: "N:R", name: t.name, governing, summary: t.label, content: t.content, returnSummary: `${t.label}: accepted finding for SR#root.` });
    dir.dispatch("N:R", "N:R wakes on the M1 message");
  }
  // a negative result is still evidence: the reviewer rejects, and an honest unresolved return is the only legal one
  trialChild(dir, { parent: "N:R", parentIdea: "IR", name: "QDENS", governing, label: "dense one-line-per-row layout", units: 20, steps: 14, contentKind: "research-note",
    objective: "Test whether a dense one-line-per-row layout is readable.", criteria: ["readable at 40 rows"], work: { content: "", summary: "" }, returnSummary: "" });
  dir.yieldSlot("N:R");
  dir.dispatch("N:QDENS");
  const dens = realize(dir, "N:QDENS", { name: "QDENSw", assignment: "seed:IQDENS", target: "OQDENS", contract: rref("C:trial"), writes: ["/scratch/QDENS/dense.md"], label: "mock a dense layout", budget: { units: 8, steps: 4 } },
    { body: { kind: "output", exports: [] }, content: "dense table, 40 rows, 11 columns. Owner question text truncated to 30 chars.\n", usage: { units: 5, steps: 3 } });
  review(dir, "N:QDENS", { evaluation: "ev.QDENS.1", batch: dens, results: { faithful: { verdict: "reject", text: "the layout hides the question, which the objective requires" } } });
  dir.req("N:QDENS", { kind: "return", assignment: "design:QDENS", route: "design", target: governing, outcome: "verified", evidence: [{ id: dens, rev: 1 }], summary: "dense layout is readable" },
    "Near-neighbor: the trial returns 'verified' citing a candidate its own contract rejected", rej("K3-return-evidence"));
  dir.req("N:QDENS", { kind: "return", assignment: "design:QDENS", route: "design", target: governing, outcome: "unresolved", evidence: [{ id: dens, rev: 1 }], summary: "Negative result: the dense layout hides the question text. Evidence kept." },
    "N:QDENS returns an honest unresolved outcome with the rejecting evidence attached");
  dir.dispatch("N:R", "N:R wakes on the M1 message");

  // IR draws on two accepted findings, realizes its own wireframe output OR, and returns the design to S0#reviewDesign (not to R0).
  const wire = realize(dir, "N:R", { name: "RW", assignment: "seed:IR", target: "OR", contract: rref("C:trial"), writes: ["/review-design/wireframe.svg"], label: "accepted wireframe: card queue with evidence drawer", budget: { units: 10, steps: 4 } },
    { body: { kind: "output", exports: [] }, content: "wireframe.svg: card queue (decision, evidence, unblocks) with a drawer for raw evidence.\n", usage: { units: 6, steps: 3 } });
  review(dir, "N:R", { evaluation: "ev.RW.1", batch: wire, results: { faithful: { text: "matches the owner's needs and the accepted card layout" } } });
  dir.req("N:R", { kind: "revise", mode: "stage", batch: { id: "B:rDirect", expects: [], contract: rref("C:trial"), evidence: [], ops: [] } }, "N:R stages an empty candidate (nothing to write yet)");
  const r0 = dir.headArtifact("R0");
  dir.req("N:R", { kind: "revise", mode: "stage", batch: { id: "B:rGrab", expects: [], contract: rref("C:trial"), evidence: [], ops: [{ op: "putObject", object: { ...r0, rev: r0.rev + 1, content: "all sections passed", body: { kind: "results", presentation: "all sections passed" } } }, { op: "setHead", artifact: "R0", level: "trial", rev: r0.rev + 1 }] } },
    "Near-neighbor: N:R stages a revision of the parent's Results Sheet R0 directly", rej("K3-no-cross-scope-write"));
  dir.req("N:R", { kind: "return", assignment: "design:R", route: "design", target: "S0#reviewDesign", outcome: "verified", evidence: [{ id: wire, rev: 1 }], summary: "Card-queue wireframe accepted; two findings and one negative result retained." },
    "N:R returns the accepted wireframe to S0#reviewDesign (M1). IR stays a retained scope; nothing is published to R0 or D0");
  dir.dispatch("N0", "N0 wakes on the M1 message");
  dir.rt({ kind: "tick" }, "Tick: run stays open; the three trials are evidence, the essential projection is unchanged (P0 only)");

  // The parent revises its own Spec (S0#reviewDesign), then realizes and publishes a revised R0 that needs the new design anchor.
  const s0 = dir.headArtifact("S0");
  const el = (s0.body as Extract<Body, { kind: "spec" }>).elements.map((e) => (e.id === "S0#reviewDesign" ? { ...e, text: "The Results Sheet is a card queue: each card states the decision, shows the evidence beside it, and says what the answer unblocks. Status is derived from judgments. Raw evidence opens in a drawer. (From IR: accepted wireframe, owner needs; a dense layout was rejected.)" } : e));
  dir.req("N0", { kind: "revise", mode: "stage", batch: { id: "B:s0rev3", expects: [dir.pin("S0#reviewDesign", "accepted")], contract: rref("C:trial"), evidence: [{ id: wire, rev: 1 }],
    ops: [{ op: "putObject", object: { ...s0, rev: s0.rev + 1, body: { kind: "spec", elements: el }, content: s0.content + "\nreviewDesign revised from IR.\n", materialization: { ...s0.materialization, snapshot: "snap:W0:s0r3" } } }, { op: "setHead", artifact: "S0", level: "trial", rev: s0.rev + 1 }, { op: "setHead", artifact: "S0", level: "accepted", rev: s0.rev + 1 }] } },
    "N0 stages S0 rev 3 revising only S0#reviewDesign, citing IR's evidence");
  review(dir, "N0", { evaluation: "ev.s0r3.1", batch: "B:s0rev3" });
  publish(dir, "N0", "B:s0rev3", "N0 publishes S0 rev 3: only the S0#reviewDesign digest changes, so every other need stays current (D09)");
  const rev = dir.headArtifact("R0");
  const rb = realize(dir, "N0", { name: "R0w", assignment: "seed:I0", target: "R0", contract: rref("C:trial"), writes: ["/app/docs/results.md"], label: "realize the revised Results Sheet design", budget: { units: 8, steps: 4 } },
    { body: { kind: "results", presentation: "Card queue: decision, evidence, unblocks. Sections are derived from the plan; authored text cannot change a status." }, content: "# Results Sheet (card queue)\nOne card per node, slice and aggregate.\n", needs: [dir.need("S0#reviewDesign")], usage: { units: 5, steps: 3 } });
  void rev;
  review(dir, "N0", { evaluation: "ev.R0w.1", batch: rb });
  publish(dir, "N0", rb, "N0 publishes R0 rev 3: same logical id, new commit-backed version; the three trials remain as evidence");
}
void ({} as ID);

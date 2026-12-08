// Chapter 6: verification spec 4.6 step 5 (U27 positive experiment, negative hypothesis). The spike's own contract passes; its verified
// finding contradicts S0#assumption; exactly the declared consumers go stale; old outputs and evidence remain.
import type { Body, ID } from "../core/types.js";
import { trialChild } from "./ch2.js";
import { Director, rej } from "./director.js";
import { publish, realize, review } from "./flows.js";
import { chk, contract, rref } from "./seed.js";

const dl = (dir: Director, a: ID): number => dir.s.actors[a]!.budget.deadline;

function spike(dir: Director, name: string, pinAssumption: boolean): string {
  const child = `N:${name}`;
  trialChild(dir, { parent: "N0", parentIdea: "I0", name, governing: "S0#assumption", contract: rref("C:spike"), label: "does the provider refresh tokens unattended", units: 34, steps: 22, contentKind: "provider-spike",
    objective: "Run a bounded spike against the (mocked) provider: refresh a token 25 hours after consent and record exactly what the provider answers.", criteria: ["records the raw provider response", "states whether unattended refresh is permitted"],
    work: { content: "", summary: "" }, returnSummary: "" });
  dir.yieldSlot("N0");
  dir.dispatch(child);
  const b = realize(dir, child, { name: `${name}a`, assignment: `seed:I${name}`, target: `O${name}`, contract: rref("C:spike"), ...(pinAssumption ? { inputs: ["S0#assumption"] } : {}), writes: [`/scratch/${name}/spike.ts`, `/scratch/${name}/response.json`], label: "refresh a 25 hour old token", budget: { units: 10, steps: 5 } },
    { body: { kind: "output", exports: [] }, content: `spike: POST /oauth/token grant_type=refresh_token (token age 25h) -> 400 {"error":"invalid_grant","error_description":"refresh requires user re-consent after 24h"}\n`, usage: { units: 6, steps: 3 } });
  review(dir, child, { evaluation: `ev.${name}.1`, batch: b, results: {
    observation: { text: "the spike ran and recorded the raw response; the contract asks only whether it is possible" },
    review: { text: "informative: unattended refresh is not permitted beyond 24h",
      findings: [{ target: dir.pin("S0#assumption", "accepted"), evidence: [], claim: "contradiction", text: "Provider refuses refresh after 24h without user re-consent; S0#assumption (30 days unattended) is false." }] },
  } });
  dir.req(child, { kind: "return", assignment: `design:${name}`, route: "design", target: "S0#assumption", outcome: "verified", evidence: [{ id: b, rev: 1 }], summary: "Provider rejects refresh after 24h (invalid_grant). Contradicts S0#assumption." },
    `${child} returns the experiment to S0#assumption (M1); the pass is about the experiment, not about the hypothesis`);
  dir.dispatch("N0", "N0 wakes on the M1 and M6 messages");
  return b;
}

export function ch6(dir: Director): void {
  dir.chapter("ch6", "Positive experiment, negative hypothesis: falsification stales exactly the declared consumers", ["U27"]);
  dir.dispatch("N0", "Scheduler wakes N0 (still holds the unreviewed D0#research candidate)");
  review(dir, "N0", { evaluation: "ev.research.1", batch: "B:researchW", section: "D0#research", summary: "N0 reviews the D0#research candidate left in flight from chapter 5" });
  publish(dir, "N0", "B:researchW", "N0 publishes O0 rev 3: D0#research is done (a research slice produces evidence under /app/docs/research, not a product PR)");
  // an experiment contract: informative-outcome, not 'the hypothesis is true'
  dir.req("N0", { kind: "revise", mode: "stage", batch: { id: "B:spikeContract", expects: [], contract: rref("C:trial"), evidence: [],
    ops: [{ op: "putObject", object: contract("C:spike", 1, ["k:spike-informative"], [chk("observation", "test", "R:spike-observation", "Q:spike"), chk("review", "review", "R:source-faithful", "Q:codex-doc")]) }] } },
    "N0 stages the experiment contract C:spike: the criterion is 'the outcome is informative', never 'the assumption holds'");

  // first design is circular: the experiment pins the very proposition it tests
  const a = spike(dir, "SP", true);
  const s0 = dir.headArtifact("S0");
  const reviseAssumption = (id: string, evidence: string): void => {
    const elems = (s0.body as Extract<Body, { kind: "spec" }>).elements.map((e) => (e.id === "S0#assumption" ? { ...e, text: "The identity provider refuses to refresh a token more than 24 hours after consent, so rt must ask for a fresh login at least daily (no 30 day unattended refresh)." } : e));
    dir.req("N0", { kind: "revise", mode: "stage", batch: { id, expects: [dir.pin("S0#assumption", "accepted")], contract: rref("C:trial"), evidence: [{ id: evidence, rev: 1 }],
      ops: [{ op: "putObject", object: { ...s0, rev: s0.rev + 1 + (id === "B:s0rev4" ? 1 : 0), body: { kind: "spec", elements: elems }, content: s0.content + "\nassumption revised: provider needs re-consent after 24h.\n", materialization: { ...s0.materialization, snapshot: `snap:W0:${id}` } } },
        { op: "setHead", artifact: "S0", level: "trial", rev: s0.rev + 1 + (id === "B:s0rev4" ? 1 : 0) }, { op: "setHead", artifact: "S0", level: "accepted", rev: s0.rev + 1 + (id === "B:s0rev4" ? 1 : 0) }] } },
      `N0 stages S0 revising only S0#assumption, citing finding ${evidence}`);
  };
  reviseAssumption("B:s0rev4circ", "J:ev.SP.1.review");
  review(dir, "N0", { evaluation: "ev.s0r4c.1", batch: "B:s0rev4circ" });
  publish(dir, "N0", "B:s0rev4circ", "Near-neighbor: adopt a contradiction whose experiment pinned the tested anchor (circular contract design)", rej("K5-contradiction-valid"));
  dir.finding("FND-013", "An experiment contract can depend on the proposition it tests. The kernel flags it only when the dependency is declared (an input pin or a node need on the tested anchor); an undeclared dependency is invisible to it (R07/R08). The check is a guard on adoption, not on the experiment: the experiment's own pass stays accepted.", "Finding frame: circular experiment design caught by K5-contradiction-valid, declared dependencies only");

  // the non-circular spike
  const b = spike(dir, "SP2", false);
  void a; void b;
  const rev = dir.headArtifact("S0").rev;
  void rev;
  reviseAssumption("B:s0rev4", "J:ev.SP2.1.review");
  review(dir, "N0", { evaluation: "ev.s0r4.1", batch: "B:s0rev4" });
  publish(dir, "N0", "B:s0rev4", "N0 publishes S0 with the assumption corrected. M3 reaches the declared consumer (D0#integrate); every other anchor digest is unchanged");
  dir.req("N0", { kind: "realize", name: "integEarly", assignment: "D0#integrate", node: "D0#integrate", target: "O0", contract: rref("C:integrate"), inputs: [], writes: ["/app/src/cli.ts"], budget: { units: 4, steps: 2, deadline: dl(dir, "N0") }, label: "integrate on the old assumption" },
    "Near-neighbor: realize D0#integrate against the falsified assumption (its need on the old S0#assumption digest no longer holds)", rej("K4-node-ready"));
  dir.rt({ kind: "tick" }, "Tick: the run stays open; D0#integrate is blocked, D0#recur and D0#research stay done");
}

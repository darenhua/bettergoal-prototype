// Chapter 9: trust (U31 an abstaining judge, U29 a weak test found, U32 revocation after acceptance; L13 valid when recorded vs currently valid).
import type { Body, DagNode, Qualification } from "../core/types.js";
import { rulesOfLast } from "./ch7.js";
import { Director, rej } from "./director.js";
import { publish, realize, review } from "./flows.js";
import { dispatchTo, promoteOps, reviseArtifact, stageReviewPublish } from "./revise.js";
import { chk, contract, rref } from "./seed.js";

const docsRev1 = () => contract("C:docs", 1, ["k:docs-examples"], [chk("examples", "test", "R:docs-examples", "Q:runner"), chk("review", "review", "R:source-faithful", "Q:codex-doc")]);
const docsRev2 = () => contract("C:docs", 2, ["k:docs-examples", "c1"], [chk("examples", "test", "R:docs-examples", "Q:runner"), chk("review", "review", "R:source-faithful", "Q:codex-doc"), chk("addressing", "test", "R:docs-addressing", "Q:runner")]);

export function ch9(dir: Director): void {
  dir.chapter("ch9", "Trust: an abstaining judge, a weak test, a revocation after acceptance", ["U31", "U29", "U32"]);
  dispatchTo(dir, "N0", "Scheduler gives N0 a slot");

  // ---- U31: the test accepts, the required Codex slot is uncertain with high confidence: confidence cannot satisfy a slot
  const o0 = dir.headArtifact("O0");
  dir.req("N0", { kind: "revise", mode: "stage", batch: { id: "B:changelog", expects: [dir.pin("O0", "accepted")], ops: promoteOps(reviseArtifact(dir, "O0", o0.body, "CHANGELOG 0.1.0: login and sessions, recurring tasks; sessions expire after 30 minutes idle.")), contract: rref("C:integrate"), evidence: [] } },
    "N0 stages a CHANGELOG revision of O0 to be reviewed under the integration contract (two required slots)");
  review(dir, "N0", { evaluation: "ev.cl.1", batch: "B:changelog", results: { e2e: { text: "e2e still passes" }, review: { verdict: "uncertain", confidence: 0.93, text: "cannot tell whether the 30 minute rule in the text matches the code (confidence 0.93)" } } });
  publish(dir, "N0", "B:changelog", "Near-neighbor: publish with the test accepted and Codex uncertain at 0.93 (confidence is advisory; an uncertain required slot withholds acceptance)", rej("K5-acceptance-complete"));
  review(dir, "N0", { evaluation: "ev.cl.2", batch: "B:changelog", results: { e2e: { text: "e2e passes" }, review: { text: "the changelog matches the code on re-reading the session contract" } },
    summary: "N0 chooses new evidence: a new evaluation reruns both required slots (the uncertain one stays as history; the latest complete evaluation decides)" });
  publish(dir, "N0", "B:changelog", "N0 publishes O0 after the second evaluation accepted every required slot");

  // ---- U29: weak test found. Tests pass, Codex finds missing behavior; the contract gains a required check; the original output is re-evaluated
  const d0 = dir.headArtifact("D0");
  const d0Body = d0.body as Extract<Body, { kind: "dag" }>;
  const withDocsContract = (rev: 1 | 2): Body => ({ ...d0Body, nodes: d0Body.nodes.map((n): DagNode => (n.id === "D0#docs" ? { ...n, contract: { id: "C:docs", rev } } : n)) });
  stageReviewPublish(dir, "N0", { id: "B:d0docsC1", ops: promoteOps(reviseArtifact(dir, "D0", withDocsContract(1), "D0#docs pinned to C:docs rev 1"), [{ op: "putObject", object: docsRev1() }]), expects: [dir.pin("D0#docs", "accepted")], evaluation: "ev.d0docsC1.1",
    stage: "N0 stages D0 pinning D0#docs to a real contract C:docs (examples run, source-faithful review)", publish: "N0 publishes D0 with C:docs rev 1 on D0#docs (the node was not done, so nothing goes stale)" });
  const docs1 = realize(dir, "N0", { name: "docs1", assignment: "D0#docs", node: "D0#docs", target: "O0", contract: { id: "C:docs", rev: 1 }, inputs: ["S0#cli"], writes: ["/app/docs/usage.md"], label: "write the usage guide", budget: { units: 8, steps: 4 } },
    { body: dir.headArtifact("O0").body, content: "usage.md: rt add 'standup' --every weekly; rt list; rt done standup. (Examples run.)\n", needs: dir.carryNeeds("O0", [dir.need("S0#cli")]), usage: { units: 5, steps: 3 } });
  review(dir, "N0", { evaluation: "ev.docs1.1", batch: docs1, section: "D0#docs", results: { examples: { text: "all 3 examples run" },
    review: { verdict: "reject", text: "missing behavior: `done` is shown with a title, but ids are the only address (Q3)", findings: [{ target: dir.pin("S0#cli"), evidence: [], claim: "observation", text: "The guide shows `rt done standup`; S0#cli addresses a task by its printed id, so the example is wrong and the examples check cannot see it." }] } } });
  publish(dir, "N0", docs1, "Near-neighbor: publish the guide whose tests pass but whose reviewer rejected (a passing test never overrides a required Codex reject)", rej("K5-acceptance-complete"));
  stageReviewPublish(dir, "N0", { id: "B:d0docsC2", ops: promoteOps(reviseArtifact(dir, "D0", withDocsContract(2), "D0#docs pinned to C:docs rev 2 (adds the addressing check)"), [{ op: "putObject", object: docsRev2() }]), expects: [dir.pin("D0#docs", "accepted")], evaluation: "ev.d0docsC2.1",
    stage: "N0 stages D0 pinning D0#docs to C:docs rev 2, which appends a required check 'addressing' (append-only strengthening, same recipes and authorities for the old checks)",
    publish: "N0 publishes: the node's contract changed, so M4 and M5 fire; evidence for rev 1 cannot certify rev 2" });
  publish(dir, "N0", docs1, "Near-neighbor: publish the old candidate after the contract changed (the old evaluation cannot certify the new criteria, and its node pin is gone)", rej("K4-node-binding-current", "K5-contract-authorized"));
  review(dir, "N0", { evaluation: "ev.docs1.2", batch: docs1, contract: { id: "C:docs", rev: 2 }, section: "D0#docs", summary: "N0 re-evaluates the original output under C:docs rev 2 (new evaluation id, every required slot rerun)",
    results: { examples: { text: "examples still run" }, review: { verdict: "reject", text: "same missing behavior" }, addressing: { verdict: "reject", text: "no example of `rt done <id>` with a printed id" } } });
  const docs2 = realize(dir, "N0", { name: "docs2", assignment: "D0#docs", node: "D0#docs", target: "O0", contract: { id: "C:docs", rev: 2 }, inputs: ["S0#cli"], writes: ["/app/docs/usage.md"], label: "rewrite the guide with id addressing", budget: { units: 8, steps: 4 } },
    { body: dir.headArtifact("O0").body, content: "usage.md: rt add 'standup' --every weekly; rt list (prints ids); rt done 3. (Examples run, including id addressing.)\n", needs: dir.carryNeeds("O0", [dir.need("S0#cli")]), usage: { units: 5, steps: 3 } });
  review(dir, "N0", { evaluation: "ev.docs2.1", batch: docs2, section: "D0#docs", results: { examples: { text: "examples run" }, review: { text: "ids are shown and used" }, addressing: { text: "`rt done 3` runs against an id printed by `rt list`" } } });
  publish(dir, "N0", docs2, "N0 publishes O0: D0#docs is done under the strengthened contract; the first candidate stays as rejected evidence");

  // ---- U32: revocation after acceptance (L13). A known-bad candidate shows the session-store reviewer is wrong.
  const valid = (id: string): boolean => dir.d.validAccepted(id);
  for (const id of ["S0", "D0", "SA", "DA", "SS", "OS", "OA", "O0"]) if (!valid(id)) throw new Error(`ch9: ${id} should be valid before the revocation`);
  const o1 = dir.headArtifact("O0");
  dir.req("N0", { kind: "revise", mode: "stage", batch: { id: "B:badStore", expects: [dir.pin("O0", "accepted")], ops: promoteOps(reviseArtifact(dir, "O0", o1.body, "known-bad diagnostic: touch() renews revoked tokens")), contract: rref("C:session"), evidence: [] } },
    "N0 stages a known-bad candidate (touch() renews a revoked token) as a known-answer diagnostic for the session-store reviewer's authority Q:codex-sess");
  review(dir, "N0", { evaluation: "ev.bad.1", batch: "B:badStore", results: { "known-answer": { verdict: "reject", text: "revoke-then-touch returns a live session" }, review: { verdict: "accept", text: "looks fine to me (wrong)" } },
    summary: "N0 evaluates the diagnostic under C:session: the independent runner rejects it, the Codex session-store reviewer wrongly accepts it" });
  const qRevoked: Qualification = { kind: "qualification", id: "Q:codex-sess", rev: 2, capability: "review:session-store", assessorVersion: "codex-astra-1", scope: "I0", evidence: [], active: false, createdBy: "N0" };
  dir.req("N0", { kind: "revise", mode: "stage", batch: { id: "B:revokeSelf", expects: [], ops: [{ op: "putObject", object: { ...qRevoked, evidence: [{ id: "J:ev.bad.1.review", rev: 1 }] } }], contract: rref("C:trial"), evidence: [] } },
    "Near-neighbor: revoke Q:codex-sess citing the reviewer's own wrong judgment as evidence (the assessor under test cannot supply the evidence)", rej("K5-no-self-qualification"));
  dir.req("N0", { kind: "revise", mode: "stage", batch: { id: "B:revokeSess", expects: [], ops: [{ op: "putObject", object: { ...qRevoked, evidence: [{ id: "J:ev.bad.1.known-answer", rev: 1 }] } }], contract: rref("C:trial"), evidence: [] } },
    "N0 stages a revision of Q:codex-sess (active false) citing only the independent runner's judgment; the revision takes effect on publication, not on staging");
  for (const id of ["OS", "OA", "O0"]) if (!valid(id)) throw new Error(`ch9: ${id} must stay valid until the revocation is published`);
  publish(dir, "N0", "B:revokeSess", "N0 publishes the qualification revision (trust authority, independent evidence, no accepted-level op, so no review of the batch). M8 reaches every actor whose acceptance used it and their dependents");
  if (!rulesOfLast(dir).includes("M8")) throw new Error("ch9: M8 expected on a qualification change");
  for (const id of ["OS", "OA", "O0"]) if (valid(id)) throw new Error(`ch9: ${id} must be withheld after the revocation`);
  for (const id of ["S0", "D0", "SA", "DA", "SS"]) if (!valid(id)) throw new Error(`ch9: independent ${id} must stay valid`);
  review(dir, "N0", { evaluation: "ev.bad.2", batch: "B:badStore", expect: rej("K5-slot-authority"), summary: "Near-neighbor: a new review under C:session once the qualification is revoked (an optional favourable judge cannot stand in; the required slot has no current authority)" });
  dir.finding("FND-022", "No legal route restores a revoked acceptance without a new candidate. The acceptance record pins the judgments recorded under Q:codex-sess rev 1; re-qualifying (rev 3, active) does not make rev 1 current again, so OS, OA and O0 stay withheld until a new candidate is evaluated and published. Safe by L13, but it forces rework of unchanged content: the spec says 'a new valid review may restore acceptance' without saying whether the same candidate can be re-judged.", "Finding frame: revoked acceptance has no restore route for the same candidate");
  dir.finding("FND-023", "Staging made a later Idea, Problem or Qualification revision current at once: 'current' is the latest object because those kinds have no ref (P1 gives refs only to select, head, essential, delegation, pathOwner). Staging a revocation would have withheld acceptance before it was published. Fixed in the reducer by holding such revisions back until publish; the representation gap (a current-revision ref for these objects) remains.", "Finding frame: staging must not change current qualification");
  dir.rt({ kind: "tick" }, "Tick: N0 still runs. O0 is not currently accepted (derived), so the root outcome cannot complete until a new candidate is reviewed");
}
void [Director];

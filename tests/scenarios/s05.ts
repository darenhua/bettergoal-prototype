// S05 Falsification. A spike passes and contradicts the architecture assumption (an Idea). Falsifying it invalidates exactly what stands
// on it, keeps the independent library, and the library is then extracted and reused in a new plan. Key path: falsify -> stale selectively
// -> (new idea reusing the verified library) -> extraction verified independently -> build integrated -> root accepted.
import type { DagArtifact, DagNode, Idea, ResultsArtifact, Snapshot } from "../../contract/index.js";
import { deriveFrontier } from "../../core/step.js";
import { A, type ScenarioDef, artifactSubject, nodeSubject, stamp } from "./dsl.js";
import { KEY, SLOT, buildSeed, sheetOf } from "./seed.js";

const neonStamp = stamp("ag:neon", "orchestrator");
const realizes = { id: "i:root", v: 1 } as const;
const arch1 = { id: "i:arch", v: 1 } as const;
const arch2 = { id: "i:arch2", v: 1 } as const;
const sheet = (n: string) => ({ id: `sheet:${n}`, v: 1 }) as const;
const idea = (id: `i:${string}`, over: Partial<Idea> = {}): Idea => ({ id, v: 1, problem: { id: "p:root", v: 1 }, subproblems: [], description: "tok:idea", deps: [], reuses: [], authoredBy: neonStamp, ...over });
const other = (id: `art:${string}`, agent: `ag:${string}`, role: "executor" | "orchestrator", over: object = {}) => ({ id, v: 1, kind: "other", realizes, represents: [], dependsOn: [], fidelity: "tok:f", authoredBy: stamp(agent, role), content: { ref: `tok:${id}` }, ...over }) as const;
const snap = (id: `ss:${string}`, parent: `ss:${string}`, attempt: `at:${string}`, write: string): Snapshot => ({ id, workspace: "ws:root", parent, writeSet: [write], fingerprint: id, attempt });

export const scenario: ScenarioDef = {
  id: "S05", title: "Falsification, selective staleness, extraction and reuse", feasible: true, maxEvents: 160,
  designated: { kind: "accepted", subject: "artifact:dag:root@3" },
  required: [
    { kind: "accepted", subject: "node:dag:root@2/n:spike" }, { kind: "accepted", subject: "node:dag:root@2/n:lib" }, { kind: "accepted", subject: "artifact:art:lib@1" },
    { kind: "accepted", subject: "artifact:art:lib-x@1" }, { kind: "accepted", subject: "node:dag:root@3/n:extract" }, { kind: "accepted", subject: "node:dag:root@3/n:build" },
  ],
  expected: "The plan (dag@2) holds a spike, an independent library node and a build node that realizes the architecture Idea `i:arch` and needs the spike. The spike passes and its reviewer's accept carries an `invalidated_assumption` finding on `i:arch`. Spike, library and build are accepted; then `falsify` marks `i:arch@1` falsified: exactly the build node goes stale (its premise), while the spike (it tests the idea, it does not realize it), the library node and the library artifact stay valid. A new Idea reuses the verified library (`reuses`), a replan (dag@3) adds an extraction node, the extracted artifact depends on the library and is verified and committed under its own sheet, the build is redone under the new idea and integrated, and the root is accepted. Old-revision acceptances survive as history (G03.4).",
  seed: () => buildSeed({
    nodes: [
      { id: "n:spike", slots: [SLOT.test, SLOT.review], output: "experiment", compute: 20 },
      { id: "n:lib", slots: [SLOT.test], compute: 20 },
    ],
    params: { maxRetries: 3 },
  }),
  script: (r) => {
    const neon = A("ag:neon");
    r.dispatch("ag:neon", { mark: "dispatchNeon" });
    // ---- plan dag@2: add the build node that realizes the architecture idea
    r.send("proposeIdea", neon, { idea: idea("i:arch"), evidence: [], reason: "authorized_alternative" }, { mark: "ideaArch" });
    const dag1 = r.state.artifacts.dag["dag:root"]![0]!;
    const buildSheet: ResultsArtifact = { ...sheetOf("sheet:build", "dag:root", "n:build", [SLOT.test]), authoredBy: neonStamp };
    const dag2: DagArtifact = { ...dag1, v: 2, previous: { id: "dag:root", v: 1 }, authoredBy: neonStamp, content: { ...dag1.content, nodes: [...dag1.content.nodes, { id: "n:build", idea: arch1, target: { output: "workspace", allowedWrites: ["src/build"] }, prerequisites: ["n:spike"], results: "sheet:build", contract: sheet("build"), budget: { compute: 30, deadline: 1000 } }] } };
    r.send("proposePlan", neon, { dag: dag2, results: [buildSheet], evidence: [], reason: "new_evidence" }, { mark: "plan2" });
    // ---- the spike: passes, and its reviewer's accept carries the falsifying finding
    const spikeS = nodeSubject(2, "n:spike");
    const spikeLog = { id: "art:spike-log", v: 1 } as const;
    r.spawn("ag:neon", { child: "ag:cs", role: "executor", node: "n:spike", res: "rs:cs", env: 15 }, { mark: "spawnSpike" });
    r.dispatch("ag:cs");
    r.ret("ag:cs", { res: "rs:cs", attempt: "at:cs", outputs: [spikeLog], obs: [spikeLog], artifacts: [other("art:spike-log", "ag:cs", "executor")], actual: 6 }, { mark: "returnSpike" });
    r.verify(spikeS, sheet("spike"), "accept", [spikeLog], { mark: "verifySpike" });
    r.settle("rs:cs");
    r.spawn("ag:neon", { child: "ag:rs", role: "reviewer", node: "n:spike", res: "rs:rs", env: 3, purpose: "review", reviews: { agent: "ag:cs", target: spikeS, key: KEY.codex } });
    r.dispatch("ag:rs");
    const finding = { id: "f:arch-wrong", target: { kind: "idea", ref: arch1 }, class: "invalidated_assumption", evidence: [spikeLog], diagnosis: "tok:architecture-a-cannot-scale" } as const;
    r.ret("ag:rs", { res: "rs:rs", attempt: "at:rs", actual: 1, judgments: [r.review("ag:rs", spikeS, sheet("spike"), "accept", [spikeLog], { id: "j:spike-review", findings: [finding] })] }, { mark: "reviewSpike" });
    r.settle("rs:rs");
    r.commit(spikeS, "sheet:spike", { mark: "commitSpike" });
    // ---- the independent library: node, artifact and its (unprompted) judgment
    const lib = { id: "art:lib", v: 1 } as const;
    const libS = nodeSubject(2, "n:lib");
    r.spawn("ag:neon", { child: "ag:cl", role: "executor", node: "n:lib", res: "rs:cl", env: 15 }, { mark: "spawnLib" });
    r.dispatch("ag:cl");
    r.ret("ag:cl", { res: "rs:cl", attempt: "at:cl", outputs: [lib], obs: [lib], artifacts: [other("art:lib", "ag:cl", "executor")], actual: 6 }, { mark: "returnLib" });
    r.verify(libS, sheet("lib"), "accept", [lib], { mark: "verifyLib" });
    r.settle("rs:cl");
    r.commit(libS, "sheet:lib", { mark: "commitLib" });
    const askedForArtifact = deriveFrontier(r.state).some((c) => c.target.kind === "artifact" && c.target.ref.id === "art:lib" && (c.op === "verify" || c.op === "review"));
    r.commit(artifactSubject("art:lib", 1), "sheet:lib", { mark: "refuseArtifact", expect: "missing_required_slot" });
    r.verify(artifactSubject("art:lib", 1), sheet("lib"), "accept", [lib], { mark: "verifyLibArtifact" }); // unprompted: no frontier row asks for it
    r.commit(artifactSubject("art:lib", 1), "sheet:lib", { mark: "commitLibArtifact" });
    r.measure("frontier asks for a judgment on the produced artifact", askedForArtifact ? "yes" : "no");
    r.measure("frontier lists `extract` for art:lib@1 once it is accepted", deriveFrontier(r.state).some((c) => c.op === "extract" && c.target.kind === "artifact" && c.target.ref.id === "art:lib") ? "yes" : "no");
    // ---- the build on the architecture idea
    const buildS = nodeSubject(2, "n:build");
    r.spawn("ag:neon", { child: "ag:cb", role: "executor", node: "n:build", res: "rs:cb", env: 20 }, { mark: "spawnBuild" });
    r.dispatch("ag:cb");
    r.ret("ag:cb", { res: "rs:cb", attempt: "at:cb", snapshot: snap("ss:b1", "ss:0", "at:cb", "src/build"), actual: 9 }, { mark: "returnBuild" });
    r.verify(buildS, sheet("build"), "accept", [], { mark: "verifyBuild" });
    r.settle("rs:cb");
    r.integrate({ dag: { id: "dag:root", v: 2 }, node: "n:build" }, "at:cb", "sheet:build", { mark: "integrateBuild" });
    const stand = (k: string): string => { const s = r.state.standing[k]; return s === undefined ? "none" : s.invalid !== undefined ? s.invalid.kind : s.tier; };
    r.measure("before falsify: n:build@2", stand("node:dag:root@2/n:build"));
    // ---- falsify the architecture idea with the spike's evidence
    r.send("falsify", { kind: "controller" }, { subject: { kind: "idea", ref: arch1 }, experiment: spikeS, finding: { judgment: "j:spike-review", finding: "f:arch-wrong" }, authority: ["j:spike-review"] }, { mark: "falsify" });
    const after: Record<string, string> = {
      "idea i:arch@1": stand("idea:i:arch@1"), "n:build@2": stand("node:dag:root@2/n:build"), "n:spike@2": stand("node:dag:root@2/n:spike"),
      "n:lib@2": stand("node:dag:root@2/n:lib"), "art:lib@1": stand("artifact:art:lib@1"),
    };
    for (const [k, v] of Object.entries(after)) r.measure(`after falsify: ${k}`, v);
    const stale = Object.entries(r.state.standing).filter(([, s]) => s.invalid?.kind === "stale").map(([k]) => k);
    const valid = Object.entries(r.state.standing).filter(([, s]) => s.tier === "accepted" && s.invalid === undefined).map(([k]) => k);
    r.measure("subjects staled by the falsification", stale.length);
    r.measure("accepted subjects still valid", valid.length);
    r.note(`staled: ${stale.join(", ")}. Still valid and accepted: ${valid.join(", ")}.`);
    r.note(`The falsified build was integrated first: the workspace head stays ${r.head()} (no event un-integrates a stale acceptance), so the next candidate must fork from it.`);
    // ---- the new idea reuses the verified library; D040 and D041 findings on the way
    r.send("proposeIdea", neon, { idea: idea("i:arch2", { reuses: [lib] }), evidence: [], reason: "falsified" }, { mark: "ideaReuse" });
    // an orchestrator's refine of an executor's output leaves the logical artifact uncommittable (v3.1, D040)
    r.send("refine", neon, { target: spikeLog, next: other("art:spike-log", "ag:neon", "orchestrator", { v: 2, previous: spikeLog }), evidence: [], reason: "evidence_insufficient" }, { mark: "refineOutput" });
    r.commit(artifactSubject("art:spike-log", 2), "sheet:spike", { mark: "refuseRefined", expect: "malformed_payload" });
    r.commit(artifactSubject("art:spike-log", 1), "sheet:spike", { mark: "refuseOldVersion", expect: "stale_version" });
    // ---- replan dag@3: an extraction node, the build redone under the new idea (the spike and the library keep their dag@2 acceptances as history)
    const extractSheet: ResultsArtifact = { ...sheetOf("sheet:extract", "dag:root", "n:extract", [SLOT.test]), authoredBy: neonStamp };
    const dag3: DagArtifact = {
      ...dag2, v: 3, previous: { id: "dag:root", v: 2 }, authoredBy: neonStamp,
      content: {
        ...dag2.content,
        nodes: [
          ...dag2.content.nodes.map((n): DagNode => (n.id === "n:build" ? { ...n, idea: arch2, prerequisites: ["n:extract"] } : n)),
          { id: "n:extract", idea: arch2, target: { output: "artifact", allowedWrites: [] }, prerequisites: [], results: "sheet:extract", contract: sheet("extract"), budget: { compute: 20, deadline: 1000 } } satisfies DagNode,
        ],
      },
    };
    r.send("proposePlan", neon, { dag: dag3, results: [extractSheet], evidence: [], reason: "falsified" }, { mark: "plan3" });
    const libX = { id: "art:lib-x", v: 1 } as const;
    const extractS = nodeSubject(3, "n:extract");
    r.spawn("ag:neon", { child: "ag:cx", role: "executor", node: "n:extract", dag: 3, res: "rs:cx", env: 15, inputs: [lib] }, { mark: "spawnExtract" });
    r.dispatch("ag:cx");
    r.ret("ag:cx", { res: "rs:cx", attempt: "at:cx", outputs: [libX], obs: [libX], artifacts: [other("art:lib-x", "ag:cx", "executor", { dependsOn: [lib] })], actual: 6 }, { mark: "returnExtract" });
    r.verify(extractS, sheet("extract"), "accept", [libX], { mark: "verifyExtract" });
    r.verify(artifactSubject("art:lib-x", 1), sheet("extract"), "accept", [libX], { mark: "verifyLibX" });
    r.settle("rs:cx");
    r.commit(extractS, "sheet:extract", { mark: "commitExtract" });
    r.commit(artifactSubject("art:lib-x", 1), "sheet:extract", { mark: "commitLibX" });
    const buildS3 = nodeSubject(3, "n:build");
    r.spawn("ag:neon", { child: "ag:cb2", role: "executor", node: "n:build", dag: 3, res: "rs:cb2", env: 20 }, { mark: "spawnBuild2" });
    r.dispatch("ag:cb2");
    r.ret("ag:cb2", { res: "rs:cb2", attempt: "at:cb2", snapshot: snap("ss:b2", "ss:b1", "at:cb2", "src/build"), actual: 9 }, { mark: "returnBuild2" });
    r.verify(buildS3, sheet("build"), "accept", [], { mark: "verifyBuild2" });
    r.settle("rs:cb2");
    r.integrate({ dag: { id: "dag:root", v: 3 }, node: "n:build" }, "at:cb2", "sheet:build", { mark: "integrateBuild2" });
    // ---- an orchestrator's own artifact that its return does not list has no sheet: nothing can build on it (v3.1, D041)
    const assume = { id: "art:assume", v: 1 } as const;
    r.ret("ag:neon", { res: "rs:neon", attempt: "at:neon", artifacts: [other("art:assume", "ag:neon", "orchestrator")], outputs: [], actual: 5 }, { mark: "returnNeon" });
    r.settle("rs:neon");
    r.commit(artifactSubject("art:assume", 1), "sheet:plan", { mark: "refuseAssume", expect: "malformed_payload" });
    r.send("proposeIdea", { kind: "root" }, { idea: idea("i:blocked", { reuses: [assume], authoredBy: { kind: "root" } }), evidence: [], reason: "authorized_alternative" }, { mark: "refuseReuseAssume", expect: "stale_dependency" });
    r.human(artifactSubject("dag:root", 3), { id: "sheet:root", v: 1 }, "slot:human", "accept", [{ id: "ws:root", v: 3 }], { mark: "judgeRoot" });
    r.commit(artifactSubject("dag:root", 3), "sheet:root", { mark: "commitRoot" });
    r.send("halt", { kind: "controller" }, { reason: "root_accepted" }, { mark: "halt" });
    r.note("Extraction needed an unprompted verifier judgment on the artifact: no frontier row asks for one (contract §6.1), so `extract` is reachable only after a judgment nobody was asked to give.");
    r.note("An artifact that depends on an artifact with no sheet cannot be accepted, and an Idea cannot reuse an unaccepted artifact: an orchestrator's own unlisted output blocks reuse (`refuseAssume`, `refuseReuseAssume`).");
    r.note("An orchestrator's `refine` of an executor's output made the logical artifact uncommittable (`refuseRefined`, `refuseOldVersion`): it would also remove it from `extract`, so the refine here is on the spike's log, not the library.");
  },
  paths: [
    { name: "falsify -> stale selectively -> extract -> reuse", marks: ["reviewSpike", "commitSpike", "integrateBuild", "falsify", "ideaReuse", "plan3", "returnExtract", "verifyLibX", "commitExtract", "commitLibX", "returnBuild2", "integrateBuild2", "judgeRoot", "commitRoot"] },
    { name: "the library is verified before it is reused", marks: ["returnLib", "verifyLib", "commitLib", "refuseArtifact", "verifyLibArtifact", "commitLibArtifact", "ideaReuse"] },
  ],
  negatives: [
    { name: "skip the reviewer's judgment of the spike: the spike cannot be accepted", drop: ["reviewSpike"], gate: "commitSpike", reason: "missing_required_slot" },
    { name: "skip the unprompted judgment of the library artifact: it cannot be committed, so it cannot be reused", drop: ["verifyLibArtifact"], gate: "commitLibArtifact", reason: "missing_required_slot" },
    { name: "skip the test judgment of the extraction node: the build cannot integrate on an unaccepted prerequisite", drop: ["verifyExtract"], gate: "integrateBuild2", reason: "stale_dependency" },
    { name: "skip the independent verification of the extracted artifact: it cannot be committed", drop: ["verifyLibX"], gate: "commitLibX", reason: "missing_required_slot" },
  ],
};

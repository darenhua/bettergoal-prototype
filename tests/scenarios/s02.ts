// S02 Direct. A trivial task passes its seeded deterministic contract in one attempt: no decomposition, no refinement, no replan.
import type { Snapshot } from "../../contract/index.js";
import { A, type ScenarioDef, artifactSubject, nodeSubject } from "./dsl.js";
import { SLOT, buildSeed } from "./seed.js";

const notes = { id: "art:doc-notes", v: 1 } as const;
const doc = nodeSubject(1, "n:doc");
const docSheet = { id: "sheet:doc", v: 1 } as const;
const snap: Snapshot = { id: "ss:doc", workspace: "ws:root", parent: "ss:0", writeSet: ["docs"], fingerprint: "f1", attempt: "at:claude" };

export const scenario: ScenarioDef = {
  id: "S02", title: "Direct resolution", feasible: true, maxEvents: 40,
  designated: { kind: "accepted", subject: "artifact:dag:root@1" },
  expected: "One workspace node (`n:doc`) whose sheet has one seeded deterministic slot (the test runner). The executor returns once, the runner accepts, the controller integrates, the human judges the DAG aggregate on independent evidence, and the root DAG is accepted. The run must contain no `decompose`, `refine`, `proposePlan` or second spawn, and the node has exactly one work attempt.",
  seed: () => buildSeed({ nodes: [{ id: "n:doc", slots: [SLOT.test], writes: ["docs"], compute: 30 }] }),
  script: (r) => {
    r.dispatch("ag:neon", { mark: "dispatchNeon" });
    r.spawn("ag:neon", { child: "ag:claude", role: "executor", node: "n:doc", res: "rs:claude", env: 20 }, { mark: "spawn" });
    r.dispatch("ag:claude", { mark: "dispatchClaude" });
    r.ret("ag:claude", {
      res: "rs:claude", attempt: "at:claude", outputs: [notes], obs: [notes], snapshot: snap, actual: 6,
      artifacts: [{ id: "art:doc-notes", v: 1, kind: "other", realizes: { id: "i:root", v: 1 }, represents: [], dependsOn: [], fidelity: "tok:notes", authoredBy: { kind: "agent", agent: "ag:claude", role: "executor" }, content: { ref: "tok:docs" } }],
    }, { mark: "return" });
    r.verify(doc, docSheet, "accept", [notes], { mark: "verify" });
    r.settle("rs:claude", { mark: "settleClaude" });
    r.integrate({ dag: { id: "dag:root", v: 1 }, node: "n:doc" }, "at:claude", "sheet:doc", { mark: "integrate" });
    r.ret("ag:neon", { res: "rs:neon", attempt: "at:neon", actual: 4 }, { mark: "returnNeon" });
    r.settle("rs:neon", { mark: "settleNeon" });
    const dag = artifactSubject("dag:root", 1);
    r.human(dag, { id: "sheet:root", v: 1 }, "slot:human", "accept", [{ id: "ws:root", v: 2 }], { mark: "judgeDag" });
    r.commit(dag, "sheet:root", { mark: "commitDag" });
    r.send("halt", { kind: "controller" }, { reason: "root_accepted" }, { mark: "halt" });
    void A;
  },
  paths: [{ name: "one attempt to acceptance", marks: ["spawn", "return", "verify", "integrate", "judgeDag", "commitDag", "halt"] }],
  negatives: [
    { name: "skip the test runner's judgment: integrate is refused", drop: ["verify"], gate: "integrate", reason: "missing_required_slot" },
    { name: "skip the human's judgment of the DAG: the commit is refused", drop: ["judgeDag"], gate: "commitDag", reason: "missing_required_slot" },
  ],
};

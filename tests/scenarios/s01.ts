// S01 Bootstrap. A vague intent becomes research and planning drafts, a reversible spike and a review-queue question. No qualified
// subjective judge exists, so the missing human preference is an explicit blocked question, not endless requalification. This is the
// FV01 witness (tests/fixtures/s01-witness.ts) replayed through the DSL, with the refusals the story implies added between its events.
import type { Event, SeedEvent } from "../../contract/index.js";
import { s01Witness } from "../fixtures/s01-witness.js";
import { type ScenarioDef, nodeSubject } from "./dsl.js";

const MARKS: Record<string, string> = {
  "ev:s01-002": "dispatchNeon", "ev:s01-003": "spawnResearch", "ev:s01-004": "dispatchResearch", "ev:s01-005": "returnResearch", "ev:s01-006": "settleResearch",
  "ev:s01-007": "replan", "ev:s01-008": "spawnSpike", "ev:s01-009": "dispatchSpike", "ev:s01-010": "checkpoint", "ev:s01-011": "returnSpike",
  "ev:s01-012": "verifySpike", "ev:s01-013": "settleSpike", "ev:s01-014": "raiseQuestion", "ev:s01-015": "returnNeon", "ev:s01-016": "settleNeon", "ev:s01-017": "halt",
};
const spike = nodeSubject(2, "n:spike");

export const scenario: ScenarioDef = {
  id: "S01", title: "Bootstrap from a vague intent", feasible: true, maxEvents: 40,
  designated: { kind: "blocked", reason: "blocked_on_human" },
  expected: "The root orchestrator spawns a research executor, replans (reason `ambiguous_intent`) to add a reversible spike node, the spike checkpoints and returns, and the test runner judges its deterministic slot. No subjective judge is qualified, so nothing is accepted: the human-preference slot stays missing, `integrate` of the spike is refused `stale_dependency` (its prerequisite `n:research` is unaccepted; its own preference slot is also missing), and the orchestrator raises one question on the spike's review item and returns `blocked`. The run halts `blocked_on_human` at once, with no active actor, no pending effect and an empty halt frontier. The reversible exploration produced observations before any gate (G02).",
  seed: () => s01Witness[0] as unknown as SeedEvent,
  script: (r) => {
    for (const e of s01Witness.slice(1) as unknown as Event[]) {
      const mark = MARKS[e.id];
      r.send(e.kind, e.actor, (e as unknown as { payload: never }).payload, { id: e.id, at: e.at, ...(mark !== undefined ? { mark } : {}) });
      if (e.id === "ev:s01-012") {
        // the spike needs n:research accepted (a human slot) and its own human preference slot: the machine cannot accept it on its own say-so
        r.integrate({ dag: { id: "dag:root", v: 2 }, node: "n:spike" }, "at:spike", "sheet:spike", { id: "ev:s01x-1", mark: "refuseIntegrate", expect: "stale_dependency" });
        r.commit(spike, "sheet:spike", { id: "ev:s01x-2", mark: "refuseCommit", expect: "invalid_lifecycle" }); // allowedWrites: the node accepts only through integrate
      }
    }
    r.measure("review items", Object.keys(r.state.reviewQueue).length);
    r.measure("open questions", Object.values(r.state.reviewQueue).flatMap((i) => i.questions).filter((q) => q.status === "open").length);
    r.measure("accepted subjects", Object.values(r.state.standing).filter((s) => s.tier === "accepted").length);
  },
  paths: [
    { name: "exploration to an explicit question", marks: ["spawnResearch", "returnResearch", "replan", "spawnSpike", "checkpoint", "returnSpike", "verifySpike", "refuseIntegrate", "raiseQuestion", "returnNeon", "halt"] },
  ],
  negatives: [
    { name: "skip the question: `blocked_on_human` has nothing to wait for", drop: ["raiseQuestion"], gate: "halt", reason: "invalid_lifecycle" },
    { name: "skip the test runner's judgment: its `runVerifier` effect and `verify` frontier row are still open, so the halt is dishonest", drop: ["verifySpike"], gate: "halt", reason: "invalid_lifecycle" },
  ],
};

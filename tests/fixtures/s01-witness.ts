// S01 Bootstrap witness, TypeScript twin of s01-witness.json. tsc checks every event at full depth
// against the Event union; tests/fv01-witness.test.ts checks the JSON deep-equals this array.
// Type-valid only: there is no reducer yet (FV02), so the trace is not replayed in FV01.
//
// Story: vague intent → research draft → plan revision with a reversible spike → spike checkpoint
// and observations → an explicit human-preference question → the root actor returns "blocked" and
// settles → honest halt, blocked on the human (no active actor remains, contract §8.2).
// Minted IDs follow contract §8.1: the review item for (dag:root@2, cp:review) is rq:dag:root@2/cp:review.
// No subjective judge is qualified and nothing is accepted.

import type { DagArtifact, Event, ResultsArtifact } from "../../contract/index.js";
import { KEY, rootDag, seedEvent } from "./world.js";

const neon = { kind: "agent", agent: "ag:neon", epoch: 0 } as const;

const dagV2: DagArtifact = {
  ...rootDag, v: 2, previous: { id: "dag:root", v: 1 },
  authoredBy: { kind: "agent", agent: "ag:neon", role: "orchestrator" },
  dependsOn: [{ id: "art:research-notes", v: 1 }],
  content: {
    ...rootDag.content,
    nodes: [
      ...rootDag.content.nodes,
      {
        id: "n:spike", idea: { id: "i:root", v: 1 }, target: { output: "experiment", allowedWrites: ["spikes/a"] },
        prerequisites: ["n:research"], results: "sheet:spike", contract: { id: "sheet:spike", v: 1 },
        budget: { compute: 10, deadline: 900 },
      },
    ],
    checkpoints: [
      ...rootDag.content.checkpoints,
      { id: "cp:spike", nodes: ["n:spike"], gates: [], criteria: ["c:root"] },
    ],
  },
};

const spikeSheet: ResultsArtifact = {
  id: "sheet:spike", v: 1, kind: "results", realizes: { id: "i:root", v: 1 }, represents: [], dependsOn: [],
  fidelity: "tok:spike", authoredBy: { kind: "agent", agent: "ag:neon", role: "orchestrator" },
  content: {
    scope: { dag: "dag:root", node: "n:spike" }, criteria: [],
    slots: [
      { id: "slot:test", required: true, kind: "deterministic", accepts: [KEY.vitest] },
      { id: "slot:pref", required: true, kind: "human", accepts: [KEY.human] },
    ],
    evidence: [{ id: "spike-log", kind: "test-log" }],
  },
};

export const s01Witness = [
  seedEvent,
  { id: "ev:s01-002", at: 1, kind: "dispatch", actor: { kind: "controller" }, payload: { agent: "ag:neon" } },
  {
    id: "ev:s01-003", at: 2, kind: "requestSpawn", actor: neon,
    payload: {
      child: "ag:claude-research", role: "executor",
      assignment: {
        dag: { id: "dag:root", v: 1 }, node: "n:research", problem: { id: "p:root", v: 1 },
        idea: { id: "i:root", v: 1 }, contract: { id: "sheet:research", v: 1 },
      },
      reservation: "rs:research", purpose: "work", envelope: 8, deadline: 900,
      inputRefs: [{ id: "p:root", v: 1 }], baseSnapshot: "ss:0",
    },
  },
  { id: "ev:s01-004", at: 3, kind: "dispatch", actor: { kind: "controller" }, payload: { agent: "ag:claude-research" } },
  {
    id: "ev:s01-005", at: 10, kind: "submitReturn", actor: { kind: "agent", agent: "ag:claude-research", epoch: 0 },
    payload: {
      reservation: "rs:research", attempt: "at:research", outcome: "completed",
      artifacts: [{
        id: "art:research-notes", v: 1, kind: "other", realizes: { id: "i:root", v: 1 },
        represents: [{ kind: "problem", ref: { id: "p:root", v: 1 } }], dependsOn: [], fidelity: "tok:notes",
        authoredBy: { kind: "agent", agent: "ag:claude-research", role: "executor" }, content: { ref: "tok:two-interpretations" },
      }],
      outputRefs: [{ id: "art:research-notes", v: 1 }], observations: [{ id: "art:research-notes", v: 1 }],
      actual: 5, judgments: [],
    },
  },
  { id: "ev:s01-006", at: 11, kind: "settle", actor: { kind: "controller" }, payload: { reservation: "rs:research" } },
  {
    id: "ev:s01-007", at: 12, kind: "proposePlan", actor: neon,
    payload: { dag: dagV2, results: [spikeSheet], evidence: [{ id: "art:research-notes", v: 1 }], reason: "ambiguous_intent" },
  },
  {
    id: "ev:s01-008", at: 13, kind: "requestSpawn", actor: neon,
    payload: {
      child: "ag:claude-spike", role: "executor",
      assignment: {
        dag: { id: "dag:root", v: 2 }, node: "n:spike", problem: { id: "p:root", v: 1 },
        idea: { id: "i:root", v: 1 }, contract: { id: "sheet:spike", v: 1 },
      },
      reservation: "rs:spike", purpose: "work", envelope: 10, deadline: 900,
      inputRefs: [{ id: "art:research-notes", v: 1 }], baseSnapshot: "ss:0",
    },
  },
  { id: "ev:s01-009", at: 14, kind: "dispatch", actor: { kind: "controller" }, payload: { agent: "ag:claude-spike" } },
  {
    id: "ev:s01-010", at: 20, kind: "checkpoint", actor: { kind: "agent", agent: "ag:claude-spike", epoch: 0 },
    payload: {
      dag: { id: "dag:root", v: 2 }, checkpoint: "cp:spike",
      snapshot: { id: "ss:spike-cp", workspace: "ws:root", parent: "ss:0", writeSet: ["spikes/a"], fingerprint: "f0" },
      artifacts: [], evidence: [],
    },
  },
  {
    id: "ev:s01-011", at: 25, kind: "submitReturn", actor: { kind: "agent", agent: "ag:claude-spike", epoch: 0 },
    payload: {
      reservation: "rs:spike", attempt: "at:spike", outcome: "completed",
      artifacts: [{
        id: "art:spike-log", v: 1, kind: "other", realizes: { id: "i:root", v: 1 }, represents: [], dependsOn: [],
        fidelity: "tok:spike", authoredBy: { kind: "agent", agent: "ag:claude-spike", role: "executor" },
        content: { ref: "tok:both-mockups-render" },
      }],
      outputRefs: [{ id: "art:spike-log", v: 1 }], observations: [{ id: "art:spike-log", v: 1 }],
      candidateSnapshot: { id: "ss:spike-1", workspace: "ws:root", parent: "ss:0", writeSet: ["spikes/a"], fingerprint: "f1", attempt: "at:spike" },
      actual: 9, judgments: [],
    },
  },
  { id: "ev:s01-012", at: 26, kind: "settle", actor: { kind: "controller" }, payload: { reservation: "rs:spike" } },
  {
    id: "ev:s01-013", at: 27, kind: "raiseQuestion", actor: neon,
    payload: {
      review: "rq:dag:root@2/cp:review",
      question: {
        id: "qn:interpretation", target: { kind: "problem", ref: { id: "p:root", v: 1 } },
        alternatives: [{ id: "art:research-notes", v: 1 }, { id: "art:spike-log", v: 1 }], status: "open",
      },
    },
  },
  {
    id: "ev:s01-014", at: 28, kind: "submitReturn", actor: neon,
    payload: {
      reservation: "rs:neon", attempt: "at:neon", outcome: "blocked", artifacts: [],
      outputRefs: [{ id: "art:research-notes", v: 1 }, { id: "art:spike-log", v: 1 }], observations: [], actual: 2, judgments: [],
    },
  },
  { id: "ev:s01-015", at: 29, kind: "settle", actor: { kind: "controller" }, payload: { reservation: "rs:neon" } },
  { id: "ev:s01-016", at: 30, kind: "halt", actor: { kind: "controller" }, payload: { reason: "blocked_on_human" } },
] as const satisfies readonly Event[];

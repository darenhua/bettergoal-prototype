// Hand-scripted honest traces over the seeded world. Each is a valid lifecycle written from contract v3.1
// by hand (no reducer, no driver), with named marks so hostile generators can attach a single fault at a
// known point. The oracle accepts every event of every script (tests/oracle-traces.test.ts).

import type { Event, Judgment } from "../contract/index.js";
import { makeRng } from "./prng.js";
import { KEY, type WorldParams, humanJudgment, paramsFor, seedEvent, testJudgment, verifierActor } from "./world.js";

export type Script = { readonly name: string; readonly params: WorldParams; readonly events: readonly Event[]; readonly at: Readonly<Record<string, number>> };

const neon = (epoch = 0) => ({ kind: "agent", agent: "ag:neon", epoch }) as const;
const claude = (epoch = 0) => ({ kind: "agent", agent: "ag:claude", epoch }) as const;
const codex = (epoch = 0) => ({ kind: "agent", agent: "ag:codex", epoch }) as const;
const ctl = { kind: "controller" } as const;
const implNode = { kind: "node", dag: { id: "dag:root", v: 1 }, node: "n:impl" } as const;
const implContract = { id: "sheet:impl", v: 1 } as const;
const assignImpl = { dag: { id: "dag:root", v: 1 }, node: "n:impl", problem: { id: "p:root", v: 1 }, idea: { id: "i:root", v: 1 }, contract: implContract } as const;
const notes = { id: "art:impl-notes", v: 1 } as const;

class B {
  readonly events: Event[] = [];
  readonly at: Record<string, number> = {};
  t = 0;
  push(name: string, e: Omit<Event, "id" | "at"> & { at?: number }): void {
    this.t = e.at ?? this.t + 1;
    const n = this.events.length + 1;
    this.at[name] = this.events.length;
    this.events.push({ ...e, id: `ev:h${String(n).padStart(2, "0")}`, at: this.t } as Event);
  }
}

/** Full lifecycle: spawn, checkpoint, verify, review, integrate, settle, human judges the DAG, root accepted. */
export function happyPath(seed: number): Script {
  const p = paramsFor(makeRng(seed));
  const b = new B();
  b.events.push(seedEvent(p, 0, "ev:h00"));
  b.at.seed = 0;
  const D = p.deadline - 10;
  b.push("dispatchNeon", { kind: "dispatch", actor: ctl, payload: { agent: "ag:neon" } });
  b.push("spawnClaude", { kind: "requestSpawn", actor: neon(), payload: { child: "ag:claude", role: "executor", assignment: assignImpl, reservation: "rs:claude", purpose: "work", envelope: 30, deadline: D, inputRefs: [{ id: "p:root", v: 1 }], baseSnapshot: "ss:0" } });
  b.push("dispatchClaude", { kind: "dispatch", actor: ctl, payload: { agent: "ag:claude" } });
  b.push("checkpoint", { kind: "checkpoint", actor: claude(), payload: { dag: { id: "dag:root", v: 1 }, checkpoint: "cp:impl", snapshot: { id: "ss:cp", workspace: "ws:root", parent: "ss:0", writeSet: ["src/impl"], fingerprint: "f0" }, artifacts: [], evidence: [] } });
  b.push("returnClaude", {
    kind: "submitReturn", actor: claude(),
    payload: {
      reservation: "rs:claude", attempt: "at:claude", outcome: "completed", outputRefs: [notes], observations: [notes],
      candidateSnapshot: { id: "ss:impl", workspace: "ws:root", parent: "ss:0", writeSet: ["src/impl"], fingerprint: "f1", attempt: "at:claude" },
      artifacts: [{ id: "art:impl-notes", v: 1, kind: "other", realizes: { id: "i:root", v: 1 }, represents: [], dependsOn: [], fidelity: "tok:notes", authoredBy: { kind: "agent", agent: "ag:claude", role: "executor" }, content: { ref: "tok:notes" } }],
      actual: 12, judgments: [],
    },
  });
  b.push("verify", { kind: "recordJudgment", actor: verifierActor, payload: { judgment: testJudgment("j:test", implNode, implContract, "slot:test", "accept", [notes], "at:claude") } });
  b.push("spawnCodex", {
    kind: "requestSpawn", actor: neon(),
    payload: { child: "ag:codex", role: "reviewer", assignment: assignImpl, reviews: { agent: "ag:claude", target: implNode, key: KEY.codex }, reservation: "rs:codex", purpose: "review", envelope: 4, deadline: D, inputRefs: [notes], baseSnapshot: "ss:impl" },
  });
  b.push("dispatchCodex", { kind: "dispatch", actor: ctl, payload: { agent: "ag:codex" } });
  const review: Judgment = { id: "j:review", subject: implNode, contract: implContract, slot: "slot:review", assessor: { kind: "agent", agent: "ag:codex" }, assessorKey: KEY.codex, qualification: "q:codex", verdict: "accept", evidence: [notes], findings: [], reason: "tok:review", attempt: "at:claude" };
  b.push("returnCodex", { kind: "submitReturn", actor: codex(), payload: { reservation: "rs:codex", attempt: "at:codex", outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: 2, judgments: [review] } });
  b.push("settleCodex", { kind: "settle", actor: ctl, payload: { reservation: "rs:codex" } });
  b.push("settleClaude", { kind: "settle", actor: ctl, payload: { reservation: "rs:claude" } });
  b.push("integrate", { kind: "integrate", actor: ctl, payload: { integration: "ig:1", workspace: "ws:root", node: { dag: { id: "dag:root", v: 1 }, node: "n:impl" }, attempt: "at:claude", sheet: "sheet:impl" } });
  b.push("returnNeon", { kind: "submitReturn", actor: neon(), payload: { reservation: "rs:neon", attempt: "at:neon", outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: 5, judgments: [] } });
  b.push("settleNeon", { kind: "settle", actor: ctl, payload: { reservation: "rs:neon" } });
  b.push("judgeDag", { kind: "recordJudgment", actor: { kind: "root" }, payload: { judgment: humanJudgment("j:root", { kind: "artifact", ref: { id: "dag:root", v: 1 } }, { id: "sheet:root", v: 1 }, "slot:human", "accept", [{ id: "ws:root", v: 2 }]) } });
  b.push("commitDag", { kind: "commit", actor: ctl, payload: { subject: { kind: "artifact", ref: { id: "dag:root", v: 1 } }, sheet: "sheet:root" } });
  b.push("halt", { kind: "halt", actor: ctl, payload: { reason: "root_accepted" } });
  return { name: "happy", params: p, events: b.events, at: b.at };
}

/** Steering with an epoch bump, a yield, a cancel, a failure and a tick past a deadline. */
export function racePath(seed: number): Script {
  const p = paramsFor(makeRng(seed + 7919));
  const b = new B();
  b.events.push(seedEvent(p, 0, "ev:r00"));
  b.at.seed = 0;
  const D = 500;
  b.push("dispatchNeon", { kind: "dispatch", actor: ctl, payload: { agent: "ag:neon" } });
  b.push("spawnClaude", { kind: "requestSpawn", actor: neon(), payload: { child: "ag:claude", role: "executor", assignment: assignImpl, reservation: "rs:claude", purpose: "work", envelope: 30, deadline: D, inputRefs: [], baseSnapshot: "ss:0" } });
  b.push("dispatchClaude", { kind: "dispatch", actor: ctl, payload: { agent: "ag:claude" } });
  b.push("steer", { kind: "proposeSteering", actor: neon(), payload: { target: "ag:claude", message: "m:steer1", directive: "tok:narrow", evidence: [], changes: { inputs: [] } } });
  b.push("ack", { kind: "ackSteering", actor: claude(1), payload: { message: "m:steer1" } });
  b.push("divergence", { kind: "reportDivergence", actor: claude(1), payload: { finding: { id: "f:div", target: implNode, class: "uncertainty", evidence: [], diagnosis: "tok:unsure" } } });
  b.push("yieldNeon", { kind: "yield", actor: neon(), payload: { awaiting: "children" } });
  b.push("redispatchNeon", { kind: "dispatch", actor: ctl, payload: { agent: "ag:neon" } });
  b.push("spawnDoc", { kind: "requestSpawn", actor: neon(), payload: { child: "ag:doc", role: "executor", assignment: { ...assignImpl, node: "n:doc", contract: { id: "sheet:doc", v: 1 } }, reservation: "rs:doc", purpose: "work", envelope: 20, deadline: D, inputRefs: [], baseSnapshot: "ss:0" } });
  b.push("dispatchDoc", { kind: "dispatch", actor: ctl, payload: { agent: "ag:doc" } });
  b.push("failDoc", { kind: "fail", actor: ctl, payload: { reservation: "rs:doc", failure: "adapter_error" } });
  b.push("settleDoc", { kind: "settle", actor: ctl, payload: { reservation: "rs:doc" } });
  b.push("cancelClaude", { kind: "cancel", actor: neon(), payload: { agent: "ag:claude", reason: "root_directive" } });
  b.push("returnCancelled", { kind: "submitReturn", actor: claude(1), payload: { reservation: "rs:claude", attempt: "at:claude", outcome: "cancelled", outputRefs: [], observations: [], artifacts: [], actual: 3, judgments: [] } });
  b.push("settleClaude", { kind: "settle", actor: ctl, payload: { reservation: "rs:claude" } });
  b.push("tick", { kind: "tick", actor: { kind: "clock" }, payload: { to: D + 1 }, at: D + 1 });
  return { name: "race", params: p, events: b.events, at: b.at };
}

export const ALL_SCRIPTS = [happyPath, racePath] as const;

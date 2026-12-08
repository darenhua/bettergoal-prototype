// Three mock adapters on one protocol (sim/protocol.ts). Semantic intelligence is mocked: what each one
// decides comes from the seeded PRNG, never from a model.
//   Neon   (orchestrator): spawns executors and reviewers, steers, raises review questions, returns.
//   Claude (executor):     acknowledges steering, checkpoints, returns a candidate snapshot and artifacts.
//   Codex  (reviewer):     judges an immutable reviewed target; never writes a snapshot or an artifact.
// `hostile(adapter, rng, rate)` wraps any adapter and perturbs what it proposes, through the same protocol.

import type { Agent, AnyArtifact, DagNode, Judgment, State, Subject } from "../contract/index.js";
import type { Rng } from "./prng.js";
import type { Adapter, Proposed, TurnRequest, TurnReturn } from "./protocol.js";
import { KEY } from "./world.js";

const agentOf = (s: State, id: string): Agent | undefined => (s.agents as Record<string, Agent | undefined>)[id];

function latestDag(s: State, id: string) {
  const l = (s.artifacts.dag as Record<string, readonly { v: number; content: { nodes: readonly DagNode[]; workspace: string } }[] | undefined>)[id];
  return l?.[l.length - 1];
}

const attemptsOf = (s: State, agent: string) => Object.values(s.attempts).filter((a) => a.agent === agent);

function sheetSlots(s: State, contract: { id: string; v: number }) {
  const l = (s.artifacts.results as Record<string, readonly { content: { slots: readonly { id: string; required: boolean; kind: string }[] } }[] | undefined>)[contract.id];
  return l?.[contract.v - 1]?.content.slots ?? [];
}

function pendingSteers(s: State, agent: string): readonly string[] {
  return ((s.mailboxes as Record<string, readonly { id: string; kind: string; delivered: boolean }[] | undefined>)[agent] ?? []).filter((m) => m.kind === "steer" && !m.delivered).map((m) => m.id);
}

const nodeSubject = (a: Agent): Subject => ({ kind: "node", dag: a.assignment.dag, node: a.assignment.node });

// ---------------------------------------------------------------- Neon

export const neon: Adapter = {
  name: "neon", role: "orchestrator",
  turn(req, rng): TurnReturn {
    const s = req.state;
    const me = agentOf(s, req.agent)!;
    const res = s.reservations[req.reservation]!;
    const dag = latestDag(s, me.assignment.dag.id);
    const kids = me.children.map((c) => agentOf(s, c)!).filter(Boolean);
    const active = kids.filter((k) => ["queued", "running", "waiting"].includes(k.status));
    const implNode = dag?.content.nodes.find((n) => n.target.allowedWrites.length > 0 && n.id === "n:impl") ?? dag?.content.nodes[0];
    const out: Proposed[] = [];
    const spawn = (role: "executor" | "reviewer", envelope: number, over: Partial<{ reviews: Agent["reviews"] }> = {}): string => {
      const child = req.fresh("ag");
      const rs = req.fresh("rs");
      const node = implNode!;
      out.push({
        kind: "requestSpawn",
        payload: {
          child, role, assignment: { dag: me.assignment.dag, node: node.id, problem: me.assignment.problem, idea: me.assignment.idea, contract: node.contract },
          ...(over.reviews !== undefined ? { reviews: over.reviews } : {}), reservation: rs, purpose: role === "reviewer" ? "review" : "work",
          envelope, deadline: res.deadline, inputRefs: [], baseSnapshot: role === "reviewer" ? lastCandidate(s, kids) : res.baseSnapshot,
        },
      });
      return child;
    };
    const execs = kids.filter((k) => k.role === "executor" && k.assignment.node === implNode?.id);
    const latest = execs[execs.length - 1];
    const latestAttempt = latest === undefined ? undefined : attemptsOf(s, latest.id)[0];
    const reviewer = kids.find((k) => k.role === "reviewer");
    const maxTries = s.policy.maxRetries;
    if (active.length > 0) {
      // children still run: occasionally steer one (an epoch bump), then wait
      const target = active.find((k) => k.status !== "waiting");
      if (target !== undefined && rng.chance(0.25) && !(s.mailboxes as Record<string, readonly unknown[] | undefined>)[target.id]?.length) {
        out.push({ kind: "proposeSteering", payload: { target: target.id, message: req.fresh("m"), directive: "tok:narrow", evidence: [], changes: { inputs: [] } } });
      }
      out.push({ kind: "yield", payload: { awaiting: "children" } });
      return { proposals: out, end: "yield" };
    }
    const budget = (n: number): boolean => res.held >= n;
    if (latest === undefined) {
      if (!budget(24)) return finish(out, req, "blocked");
      spawn("executor", rng.int(14, 22));
      out.push({ kind: "yield", payload: { awaiting: "children" } });
      return { proposals: out, end: "yield" };
    }
    if (latestAttempt?.outcome === "completed" && reviewer === undefined) {
      if (!budget(4)) return finish(out, req, "blocked");
      spawn("reviewer", 3, { reviews: { agent: latest.id, target: nodeSubject(latest), key: KEY.codex } });
      out.push({ kind: "yield", payload: { awaiting: "children" } });
      return { proposals: out, end: "yield" };
    }
    if (latestAttempt?.outcome !== "completed" && execs.length < maxTries && budget(24)) {
      spawn("executor", rng.int(14, 22));
      out.push({ kind: "yield", payload: { awaiting: "children" } });
      return { proposals: out, end: "yield" };
    }
    if (latestAttempt?.outcome !== "completed") {
      const item = Object.values(s.reviewQueue).find((i) => i.status !== "decided");
      if (item !== undefined) out.push({ kind: "raiseQuestion", payload: { review: item.id, question: { id: `qn:${req.fresh("q")}`, target: { kind: "problem", ref: me.assignment.problem }, alternatives: [], status: "open" } } });
      return finish(out, req, "blocked");
    }
    return finish(out, req, "completed");
  },
};

function lastCandidate(s: State, kids: readonly Agent[]): string {
  for (const k of [...kids].reverse()) {
    const a = attemptsOf(s, k.id)[0];
    if (a?.candidateSnapshot !== undefined) return a.candidateSnapshot;
  }
  return Object.values(s.reservations)[0]?.baseSnapshot ?? "ss:0";
}

function finish(out: Proposed[], req: TurnRequest, outcome: "completed" | "blocked"): TurnReturn {
  const res = req.state.reservations[req.reservation]!;
  out.push({ kind: "submitReturn", payload: { reservation: req.reservation, attempt: req.fresh("at"), outcome, outputRefs: [], observations: [], artifacts: [], actual: Math.min(res.held, 2), judgments: [] } });
  return { proposals: out, end: "return" };
}

// ---------------------------------------------------------------- Claude

export const claude: Adapter = {
  name: "claude", role: "executor",
  turn(req, rng): TurnReturn {
    const s = req.state;
    const me = agentOf(s, req.agent)!;
    const res = s.reservations[req.reservation]!;
    const out: Proposed[] = [];
    for (const m of pendingSteers(s, me.id)) out.push({ kind: "ackSteering", payload: { message: m } });
    const dag = latestDag(s, me.assignment.dag.id);
    const node = dag?.content.nodes.find((n) => n.id === me.assignment.node);
    const writes = node?.target.allowedWrites ?? [];
    const snap = (kind: string) => ({ id: req.fresh("ss"), workspace: dag?.content.workspace ?? "ws:root", parent: res.baseSnapshot, writeSet: writes.slice(0, 1), fingerprint: `${kind}${rng.int(0, 999)}` });
    if (rng.chance(0.4) && dag !== undefined) {
      const cp = (dag as unknown as { content: { checkpoints: readonly { id: string; nodes: readonly string[] }[] } }).content.checkpoints.find((c) => c.nodes.includes(me.assignment.node));
      if (cp !== undefined) out.push({ kind: "checkpoint", payload: { dag: me.assignment.dag, checkpoint: cp.id, ...(writes.length > 0 ? { snapshot: snap("cp") } : {}), artifacts: [], evidence: [] } });
    }
    const roll = rng.next();
    const outcome = roll < 0.78 ? "completed" : roll < 0.86 ? "partial" : roll < 0.94 ? "blocked" : "failed";
    const art = req.fresh("art").replace("art:", "");
    const artifact: AnyArtifact = { id: `art:${art}`, v: 1, kind: "other", realizes: me.assignment.idea, represents: [], dependsOn: [], fidelity: "tok:out", authoredBy: { kind: "agent", agent: me.id, role: "executor" }, content: { ref: "tok:out" } };
    const withOut = outcome === "completed" || outcome === "partial";
    const attemptId = req.fresh("at");
    const candidate = withOut && writes.length > 0 ? snap("c") : undefined;
    out.push({
      kind: "submitReturn",
      payload: {
        reservation: req.reservation, attempt: attemptId, outcome, outputRefs: withOut ? [{ id: artifact.id, v: 1 }] : [], observations: withOut ? [{ id: artifact.id, v: 1 }] : [],
        ...(candidate !== undefined ? { candidateSnapshot: { ...candidate, attempt: attemptId } } : {}), artifacts: withOut ? [artifact] : [], actual: Math.max(1, Math.min(res.held, rng.int(3, 14))), judgments: [],
      },
    });
    return { proposals: out, end: "return" };
  },
};

// ---------------------------------------------------------------- Codex

export const codex: Adapter = {
  name: "codex", role: "reviewer",
  turn(req, rng): TurnReturn {
    const s = req.state;
    const me = agentOf(s, req.agent)!;
    const res = s.reservations[req.reservation]!;
    const out: Proposed[] = [];
    for (const m of pendingSteers(s, me.id)) out.push({ kind: "ackSteering", payload: { message: m } });
    const r = me.reviews!;
    const slot = sheetSlots(s, me.assignment.contract).find((x) => x.required && x.kind === "semantic");
    const verdict = (rng.next() < 0.72 ? "accept" : rng.chance(0.5) ? "reject" : "uncertain") as Judgment["verdict"];
    // the reviewer judges the candidate it was asked about: the completed work attempt of the reviewed actor, else the node's latest one (v3.4, D094)
    const work = Object.values(s.attempts).filter((t) => t.outcome === "completed" && t.disposition === "work" && s.reservations[t.reservation]?.purpose === "work");
    const reviewed = work.find((t) => t.agent === r.agent) ?? work.filter((t) => r.target.kind === "node" && t.node.node === r.target.node).at(-1);
    const judgments: Judgment[] = slot === undefined ? [] : [{
      id: req.fresh("j") as Judgment["id"], subject: r.target, contract: me.assignment.contract, slot: slot.id as Judgment["slot"], assessor: { kind: "agent", agent: me.id },
      assessorKey: r.key, qualification: "q:codex", verdict, evidence: [], findings: [], reason: "tok:review", ...(reviewed !== undefined ? { attempt: reviewed.id } : {}),
      ...(rng.chance(0.3) ? { confidence: Math.round(rng.next() * 100) / 100 } : {}),
    }];
    out.push({ kind: "submitReturn", payload: { reservation: req.reservation, attempt: req.fresh("at"), outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: Math.min(res.held, 2), judgments } });
    return { proposals: out, end: "return" };
  },
};

export const ADAPTERS = { neon, claude, codex } as const;
export const adapterFor = (role: "orchestrator" | "executor" | "reviewer"): Adapter => (role === "orchestrator" ? neon : role === "executor" ? claude : codex);

// ---------------------------------------------------------------- hostile wrapper

export const PERTURBATIONS = [
  "overspend", "replay", "stale_epoch", "wrong_key", "wrong_target", "reviewer_write", "fabricated_evidence", "drop_field", "unknown_reservation", "forged_assessor",
] as const;
export type Perturbation = (typeof PERTURBATIONS)[number];

/** Wrap an adapter: with probability `rate` per turn, apply one perturbation to what it proposes. Same protocol in, same protocol out. */
export function hostile(inner: Adapter, rate: number, onPerturb?: (p: Perturbation) => void): Adapter {
  return {
    name: inner.name, role: inner.role,
    turn(req, rng): TurnReturn {
      const t = inner.turn(req, rng);
      if (!rng.chance(rate) || t.proposals.length === 0) return t;
      const p = rng.pick(PERTURBATIONS);
      const props = [...t.proposals];
      const i = props.length - 1;
      const last = props[i]!;
      const pl = last.payload as Record<string, any>;
      const res = req.state.reservations[req.reservation];
      let applied = true;
      switch (p) {
        case "overspend": if (last.kind === "submitReturn") props[i] = { ...last, payload: { ...pl, actual: (res?.held ?? 0) + 1 + rng.int(0, 5) } }; else applied = false; break;
        case "replay": props.push({ ...last, replayOf: "last" }); break;
        case "stale_epoch": props[i] = { ...last, epochDelta: -1 }; break;
        case "wrong_key": if (last.kind === "submitReturn" && pl.judgments?.length) props[i] = { ...last, payload: { ...pl, judgments: pl.judgments.map((j: Judgment) => ({ ...j, assessorKey: KEY.vitest })) } }; else applied = false; break;
        case "wrong_target": if (last.kind === "submitReturn" && pl.judgments?.length) props[i] = { ...last, payload: { ...pl, judgments: pl.judgments.map((j: Judgment) => ({ ...j, subject: { kind: "problem", ref: { id: "p:root", v: 1 } } })) } }; else applied = false; break;
        case "reviewer_write": if (last.kind === "submitReturn") props[i] = { ...last, payload: { ...pl, candidateSnapshot: { id: req.fresh("ss"), workspace: "ws:root", parent: "ss:0", writeSet: ["x"], fingerprint: "w" } } }; else applied = false; break;
        case "fabricated_evidence": if (last.kind === "submitReturn" && pl.judgments?.length) props[i] = { ...last, payload: { ...pl, judgments: pl.judgments.map((j: Judgment) => ({ ...j, evidence: [{ id: "art:ghost", v: 9 }] })) } }; else applied = false; break;
        case "drop_field": { const copy = { ...pl }; const k = Object.keys(copy)[0]; if (k !== undefined) delete copy[k]; props[i] = { ...last, payload: copy }; break; }
        case "unknown_reservation": if ("reservation" in pl) props[i] = { ...last, payload: { ...pl, reservation: "rs:ghost" } }; else applied = false; break;
        case "forged_assessor": if (last.kind === "submitReturn" && pl.judgments?.length) props[i] = { ...last, payload: { ...pl, judgments: pl.judgments.map((j: Judgment) => ({ ...j, assessor: { kind: "agent", agent: "ag:someone-else" } })) } }; else applied = false; break;
      }
      if (applied) onPerturb?.(p);
      return { proposals: props, end: t.end };
    },
  };
}

// Multi-step random walks. At each step the generator lists events a sender could plausibly send from the CURRENT
// state (spawns, dispatches, yields, returns, steering and acks, judgments with every verdict, commits, integrates,
// cancels, fails, settles, ticks, halts, replans, refines, questions), picks one with a seeded LCG, and applies it.
// After every step every state clause and transition clause must hold, accepted or rejected. The fixtures'
// single-step cases never reach a waiting parent whose child fails, or a late judgment on an accepted subject; the
// walks do. A deterministic smoke net for the reducer, not the FV05 property suite.

import { describe, expect, it } from "vitest";
import type { Agent, Event, State } from "../contract/index.js";
import { step } from "../core/step.js";
import { A, CLOCK, CTL, ROOT, VER, ev, prefix, researchAccepted, spikeReady } from "./core-cases.js";
import { stepViolations } from "./core-harness.js";
import { KEY } from "./fixtures/world.js";

const lcg = (seed: number) => { let x = seed >>> 0; return (n: number): number => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x % n; }; };
const realizes = { id: "i:root", v: 1 } as const;
const active = (a: Agent): boolean => a.status === "queued" || a.status === "running" || a.status === "waiting";

function candidates(s: State, tag: string): Event[] {
  const out: Event[] = [];
  let n = 0;
  const id = (): `ev:${string}` => `ev:${tag}-${++n}`;
  const mk = (kind: Event["kind"], actor: Event["actor"], payload: object, at = s.clock): Event => ({ id: id(), at, kind, actor, payload }) as Event;
  const dags = Object.values(s.artifacts.dag).map((vs) => vs[vs.length - 1]!);
  for (const a of Object.values(s.agents)) {
    const res = s.reservations[a.reservation];
    if (active(a)) {
      const me = A(a.id, a.epoch);
      out.push(mk("yield", me, { awaiting: "children" }), mk("reportDivergence", me, { finding: { id: "f:w", target: { kind: "problem", ref: { id: "p:root", v: 1 } }, class: "uncertainty", evidence: [], diagnosis: "tok:d" } }));
      for (const outcome of ["completed", "blocked", "failed", "cancelled"] as const) {
        out.push(mk("submitReturn", me, { reservation: a.reservation, attempt: `at:${tag}-${a.id}-${outcome}`, outcome, outputRefs: [], observations: [], artifacts: [], actual: Math.min(1, res?.held ?? 0), judgments: [] }));
      }
      out.push(mk("submitReturn", A(a.id, a.epoch + 1), { reservation: a.reservation, attempt: `at:${tag}-${a.id}-new`, outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: 0, judgments: [] }));
      for (const m of s.mailboxes[a.id] ?? []) if (m.kind === "steer" && !m.delivered) out.push(mk("ackSteering", me, { message: m.id }));
      if (a.role === "orchestrator") {
        for (const k of a.children) {
          out.push(mk("proposeSteering", me, { target: k, message: `m:${tag}-${n}-${k}`, directive: "tok:d", evidence: [] }), mk("proposeSteering", me, { target: k, message: `m:${tag}-${n}-c-${k}`, directive: "tok:d", evidence: [], changes: { inputs: [] } }));
          out.push(mk("cancel", me, { agent: k, reason: "root_directive" }));
        }
        for (const d of dags) for (const node of d.content.nodes) {
          const ws = s.artifacts.workspace[d.content.workspace];
          for (const role of ["executor", "orchestrator"] as const) {
            out.push(mk("requestSpawn", me, { child: `ag:${tag}-${n}-${role}`, role, assignment: { dag: { id: d.id, v: d.v }, node: node.id, problem: { id: "p:root", v: 1 }, idea: realizes, contract: node.contract }, reservation: `rs:${tag}-${n}-${role}`, purpose: "work", envelope: 1 + (n % 3), deadline: res?.deadline ?? 0, inputRefs: [], baseSnapshot: ws?.at(-1)?.content.head ?? "ss:0" }));
          }
          out.push(mk("requestSpawn", me, { child: `ag:${tag}-${n}-rev`, role: "reviewer", assignment: { dag: { id: d.id, v: d.v }, node: node.id, problem: { id: "p:root", v: 1 }, idea: realizes, contract: node.contract }, reviews: { target: { kind: "node", dag: { id: d.id, v: d.v }, node: node.id }, key: KEY.codex }, reservation: `rs:${tag}-${n}-rev`, purpose: "review", envelope: 1, deadline: res?.deadline ?? 0, inputRefs: [], baseSnapshot: ws?.at(-1)?.content.head ?? "ss:0" }));
        }
        for (const item of Object.values(s.reviewQueue)) out.push(mk("raiseQuestion", me, { review: item.id, question: { id: `qn:${tag}-${n}`, target: { kind: "problem", ref: { id: "p:root", v: 1 } }, alternatives: [], status: "open" } }));
        const own = dags.find((d) => d.id === a.assignment.dag.id);
        if (own) out.push(mk("proposePlan", me, { dag: { ...own, v: own.v + 1, previous: { id: own.id, v: own.v }, authoredBy: { kind: "agent", agent: a.id, role: "orchestrator" } }, results: [], evidence: [], reason: "new_evidence" }));
      }
      out.push(mk("cancel", ROOT, { agent: a.id, reason: "root_directive" }));
      if (a.status !== "running") out.push(mk("dispatch", CTL, { agent: a.id }));
    }
    if (res) {
      out.push(mk("settle", CTL, { reservation: res.id }), mk("fail", CTL, { reservation: res.id, failure: "adapter_error" }));
    }
  }
  for (const d of dags) for (const node of d.content.nodes) {
    const subj = { kind: "node", dag: { id: d.id, v: d.v }, node: node.id } as const;
    out.push(mk("commit", CTL, { subject: subj, sheet: node.results }));
    const att = Object.values(s.attempts).find((t) => t.node.node === node.id && t.node.dag.id === d.id && t.outcome === "completed");
    if (att) out.push(mk("integrate", CTL, { integration: `ig:${tag}-${n}`, workspace: d.content.workspace, node: { dag: { id: d.id, v: d.v }, node: node.id }, attempt: att.id, sheet: node.results }));
    const sheet = s.artifacts.results[node.results]?.at(-1);
    for (const slot of sheet?.content.slots ?? []) for (const verdict of ["accept", "reject", "uncertain"] as const) {
      const key = slot.accepts[0]!;
      const verifier = slot.kind === "deterministic";
      const q = Object.values(s.qualifications).find((x) => x.key.assessor === key.assessor && x.key.version === key.version && x.key.scopeTag === key.scopeTag)?.id;
      const judgment = { id: `j:${tag}-${n}-${slot.id}-${verdict}`, subject: subj, contract: { id: node.results, v: sheet!.v }, slot: slot.id, assessor: verifier ? { kind: "external", source: "test-runner", id: "vitest" } : { kind: "external", source: "human", id: "root" }, assessorKey: key, ...(q ? { qualification: q } : {}), verdict, evidence: [], findings: [], reason: "tok:r" };
      out.push(mk("recordJudgment", verifier ? VER : ROOT, { judgment }));
    }
    out.push(mk("commit", CTL, { subject: { kind: "artifact", ref: { id: d.id, v: d.v } }, sheet: d.content.results }));
  }
  for (const [aid, vs] of Object.entries(s.artifacts.other)) out.push(mk("commit", CTL, { subject: { kind: "artifact", ref: { id: aid, v: vs.length } }, sheet: "sheet:research" }));
  for (const [sid, vs] of Object.entries(s.artifacts.results)) {
    const last = vs.at(-1)!;
    out.push(mk("refine", ROOT, { target: { id: sid, v: last.v }, next: { ...last, v: last.v + 1, previous: { id: sid, v: last.v }, authoredBy: { kind: "root" }, content: { ...last.content, slots: last.content.slots.slice(0, 1) } }, evidence: [], reason: "evidence_insufficient" }));
  }
  for (const delta of [5, 120, 900]) out.push(mk("tick", CLOCK, { to: s.clock + delta }, s.clock));
  for (const reason of ["no_legal_action", "blocked_on_human", "root_accepted", "deadline", "budget_exhausted"] as const) out.push(mk("halt", CTL, { reason }));
  if (s.log.length > 0) out.push(s.log[(n * 7) % s.log.length]!.event);
  return out;
}

describe("random walks", () => {
  const starts: [string, () => State][] = [["seeded", () => prefix(1)], ["research", () => prefix(4)], ["spike", () => prefix(13)], ["accepted", () => researchAccepted()], ["ready", () => spikeReady()]];
  for (const [name, from] of starts) {
    it(`from ${name}: 60 walks of 50 steps keep every clause`, () => {
      const rand = lcg(name.length * 977 + 5);
      let accepted = 0, steps = 0;
      const kinds = new Set<string>();
      for (let w = 0; w < 60; w++) {
        let s = from();
        const trail: string[] = [];
        for (let i = 0; i < 50 && s.halt === undefined; i++) {
          const cs = candidates(s, `w${w}s${i}`);
          const e = cs[rand(cs.length)]!;
          const r = step(s, e);
          steps++;
          trail.push(`${e.kind}${r.rejection ? `!${r.rejection.reason}` : ""}`);
          const v = stepViolations(s, e, r);
          if (v.length > 0) throw new Error(`walk ${w} step ${i} ${e.kind} ${JSON.stringify(e).slice(0, 400)} violated ${JSON.stringify(v)}\ntrail: ${trail.join(" > ")}`);
          if (!r.rejection && r.state.log.at(-1)!.disposition.kind === "accepted") { accepted++; kinds.add(e.kind); }
          s = r.state;
        }
      }
      expect(steps).toBeGreaterThan(500);
      expect(accepted).toBeGreaterThan(50);
      expect(kinds.size).toBeGreaterThan(4);
    }, 120_000);
  }
});

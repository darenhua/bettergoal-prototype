// Reusable mock-agent flows. Each one is a short sequence of real requests and mock environment results.
import type { Body, Contract, Finding, ID, Need, Ref, Usage } from "../core/types.js";
import type { Director } from "./director.js";
import { OK } from "./director.js";
import type { Expect } from "./types.js";

export type RealizeSpec = {
  name: string; assignment: ID; target: ID; node?: ID; contract: Ref; inputs?: ID[]; writes: string[]; budget?: { units: number; steps: number }; label: string;
};
export type RealizeOut = { body: Body; content: string; usage?: Usage; needs?: Need[]; represents?: ID[]; path?: string; contracts?: Contract[]; contentKind?: string };

let snapCounter = 0;
export const resetSnaps = (): void => { snapCounter = 0; };
export const snap = (ws: string): string => `snap:${ws}:${++snapCounter}`;

/** Neon requests realize, the scheduler dispatches Claude, the environment returns a candidate. Returns the candidate batch id. */
export function realize(dir: Director, actor: ID, spec: RealizeSpec, out: RealizeOut, opts: { summary?: string; checkpoint?: { body: Body; content: string; note: string } } = {}): string {
  const inputs = (spec.inputs ?? []).map((a) => dir.pin(a));
  const target = dir.s.objects.artifacts[spec.target]![0]!;
  dir.req(actor, {
    kind: "realize", name: spec.name, assignment: spec.assignment, target: spec.target, ...(spec.node ? { node: spec.node } : {}), contract: spec.contract, inputs,
    writes: spec.writes, budget: { units: spec.budget?.units ?? 8, steps: spec.budget?.steps ?? 4, deadline: dir.s.actors[actor]!.budget.deadline }, label: spec.label,
  }, opts.summary ?? `${actor} realizes ${spec.node ?? spec.target}: ${spec.label}`);
  dir.dispatch(`C:${spec.name}`);
  if (opts.checkpoint) {
    dir.rt({ kind: "checkpoint", attempt: `A:${spec.name}`, body: opts.checkpoint.body, content: opts.checkpoint.content, snapshot: snap(target.materialization.workspace), note: opts.checkpoint.note }, `C:${spec.name} checkpoint: ${opts.checkpoint.note}`);
  }
  dir.rt({
    kind: "effectResult",
    realize: { attempt: `A:${spec.name}`, body: out.body, content: out.content, snapshot: snap(target.materialization.workspace), usage: out.usage ?? { units: Math.max(1, (spec.budget?.units ?? 8) - 3), steps: Math.max(1, (spec.budget?.steps ?? 4) - 2) },
      ...(out.needs ? { needs: out.needs } : {}), ...(out.represents ? { represents: out.represents } : {}), ...(out.path ? { path: out.path } : {}), ...(out.contracts ? { contracts: out.contracts } : {}), ...(out.contentKind ? { contentKind: out.contentKind } : {}) },
  }, `C:${spec.name} returns a candidate for ${spec.node ?? spec.target} (trial head, never self-published)`);
  return `B:${spec.name}`;
}

export type SlotOutcome = { verdict?: "accept" | "reject" | "uncertain"; findings?: Finding[]; usage?: Usage; confidence?: number; qualification?: Ref; text?: string };
/** Neon requests a review; each slot is answered by its assessor (deterministic runner or a dispatched Codex). */
export function review(
  dir: Director, actor: ID,
  p: { evaluation: ID; batch: ID; slots?: ID[]; section?: ID; budget?: { units: number; steps: number }; results?: Record<ID, SlotOutcome>; summary?: string; expect?: Expect; contract?: Ref },
): void {
  const b = dir.batch(p.batch);
  const cref = p.contract ?? b.contract;
  const k = dir.d.contract(cref)!;
  const slots = p.slots ?? k.checks.map((x) => x.id);
  dir.req(actor, {
    kind: "review", evaluation: p.evaluation, subject: dir.batchPin(p.batch), contract: dir.cpin(cref), slots, ...(p.section ? { section: p.section } : {}),
    budget: { units: p.budget?.units ?? 3, steps: p.budget?.steps ?? 2, deadline: dir.s.actors[actor]!.budget.deadline },
  }, p.summary ?? `${actor} reviews ${p.batch} under ${cref.id}@${cref.rev}: slots ${slots.join(", ")}`, p.expect ?? OK);
  if (p.expect && !p.expect.ok) return;
  for (const slot of slots) {
    const at = dir.s.attempts[`A:${p.evaluation}.${slot}`]!;
    const o = p.results?.[slot] ?? {};
    const chk = k.checks.find((x) => x.id === slot)!;
    if (dir.s.actors[at.actor]?.role === "codex") dir.dispatch(at.actor);
    dir.rt({
      kind: "effectResult",
      review: { attempt: at.id, assessor: at.actor, qualification: o.qualification ?? dir.qualRef(chk.authority.id), verdict: o.verdict ?? "accept", findings: o.findings ?? [], evidence: [],
        usage: o.usage ?? { units: 1, steps: 1 }, ...(o.confidence !== undefined ? { confidence: o.confidence } : {}) },
    }, `${at.actor} judges slot ${slot}: ${o.verdict ?? "accept"}${o.text ? " - " + o.text : ""}`);
  }
}

/** Publish a reviewed batch (atomic, guarded). */
export function publish(dir: Director, actor: ID, batch: ID, summary?: string, expect: Expect = OK): void {
  dir.req(actor, { kind: "revise", mode: "publish", batch }, summary ?? `${actor} publishes ${batch}`, expect);
}

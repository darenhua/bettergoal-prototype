// Independent reference oracle: the projections, computed twice. `projectModel` reads the oracle's own
// model (folded from the event log). `projectState` reads a reducer State field by field, with code
// that shares nothing with the contract's runtime. The two outputs have one shape, so a difference is
// a finding about exactly one projection: ownership, authority, budget, workspace head or actor tree.

import type { State } from "../../contract/index.js";
import { type M, type PE, peKey } from "./model.js";

export type Projection = {
  readonly control: { clock: number; fuel: number; halt: string | null; reviewItems: Record<string, string>; effects: string[] };
  readonly budget: { initial: number; free: number; reserve: number; spent: number; heldOpen: number; charged: number; conserved: boolean; spentIsCharged: boolean; reservations: Record<string, string> };
  readonly ownership: { reservationOwner: Record<string, string>; attemptOwner: Record<string, string>; slotHolders: string[]; mailboxes: Record<string, string> };
  readonly actorTree: Record<string, string>;
  readonly authority: Record<string, string>;
  readonly workspace: Record<string, string>;
};
export type Section = keyof Projection;
export const SECTIONS: readonly Section[] = ["control", "budget", "ownership", "actorTree", "authority", "workspace"];

const sorted = <T>(xs: readonly T[]): T[] => [...xs].sort();
const rk = (r: { id: string; v: number }): string => `${r.id}@${r.v}`;

type Res = { id: string; actor: string; parent?: string; purpose: string; source: string; envelope: number; held: number; charged: number; state: string };
type Ag = { id: string; role: string; parent?: string; children: readonly string[]; status: string; epoch: number; cancelRequested: boolean; reservation: string; assignment: { dag: { id: string; v: number }; node: string } };
type At = { id: string; agent: string; reservation: string; node: { dag: { id: string; v: number }; node: string }; outcome: string; actual: number; disposition: string };
type Msg = { id: string; kind: string; delivered: boolean };
type St = { tier: string; invalid?: { kind: string } };
type Ws = { content: { head: string } };
type It = { status: string; questions: readonly { id: string; status: string }[] };

type Raw = {
  clock: number; fuel: number; halt: string | null; initial: number; free: number; reserve: number; spent: number;
  res: readonly Res[]; agents: readonly Ag[]; holders: readonly string[]; attempts: readonly At[];
  mail: readonly (readonly [string, readonly Msg[]])[]; standing: readonly (readonly [string, St])[];
  workspaces: readonly (readonly [string, readonly Ws[]])[]; integrations: readonly { id: string; base: string; candidate: string }[];
  items: readonly (readonly [string, It])[]; effects: readonly string[];
};

function shape(r: Raw): Projection {
  const heldOpen = r.res.filter((x) => x.state === "open").reduce((s, x) => s + x.held, 0);
  const charged = r.res.reduce((s, x) => s + x.charged, 0);
  return {
    control: {
      clock: r.clock, fuel: r.fuel, halt: r.halt,
      reviewItems: Object.fromEntries(r.items.map(([id, it]) => [id, `${it.status === "decided" || it.status === "blocked" ? it.status : "open"}/${sorted(it.questions.filter((q) => q.status === "open").map((q) => q.id)).join(",")}`])),
      effects: sorted(r.effects),
    },
    budget: {
      initial: r.initial, free: r.free, reserve: r.reserve, spent: r.spent, heldOpen, charged,
      conserved: r.free + r.reserve + heldOpen + charged === r.initial, spentIsCharged: r.spent === charged,
      reservations: Object.fromEntries(r.res.map((x) => [x.id, `${x.state} env=${x.envelope} held=${x.held} charged=${x.charged} src=${x.source}`])),
    },
    ownership: {
      reservationOwner: Object.fromEntries(r.res.map((x) => [x.id, `${x.actor}<-${x.source === "parent" ? (x.parent ?? "") : ""}`])),
      // keyed by reservation: an actor has one attempt, and `fail` mints no attempt ID in the contract (defect D048)
      attemptOwner: Object.fromEntries(r.attempts.map((x) => [x.reservation, `${x.agent}/${x.reservation}/${rk(x.node.dag)}:${x.node.node}/${x.outcome}/${x.actual}/${x.disposition}`])),
      slotHolders: sorted(r.holders),
      mailboxes: Object.fromEntries(r.mail.filter(([, l]) => l.length > 0).map(([a, l]) => [a, sorted(l.map((x) => `${x.id}:${x.kind}:${x.delivered}`)).join(",")])),
    },
    actorTree: Object.fromEntries(r.agents.map((a) => [a.id, `${a.role} parent=${a.parent ?? "-"} kids=${sorted(a.children).join(",")} ${a.status} e${a.epoch} cancelReq=${a.cancelRequested} rs=${a.reservation} on=${rk(a.assignment.dag)}/${a.assignment.node}`])),
    authority: Object.fromEntries(r.standing.filter(([, s]) => s.tier === "accepted" || s.invalid !== undefined).map(([k, s]) => [k, `${s.tier === "accepted" ? "accepted" : "-"}${s.invalid !== undefined ? ` invalid:${s.invalid.kind}` : ""}`])),
    workspace: {
      ...Object.fromEntries(r.workspaces.map(([id, vs]) => [id, `v${vs.length} head=${vs[vs.length - 1]?.content.head}`])),
      ...Object.fromEntries(r.integrations.map((i) => [i.id, `${i.base}->${i.candidate}`])),
    },
  };
}

const maybe = <T>(x: T | undefined): T[] => (x === undefined ? [] : [x]);

export function projectModel(m: M): Projection {
  const peStr = (p: PE): string => peKey(p);
  const live = (id: string | undefined): boolean => { const a = m.agents.get(id ?? ""); return a !== undefined && ["queued", "running", "waiting"].includes(a.status); };
  return shape({
    clock: m.clock, fuel: m.fuel.remaining, halt: m.halt ?? null, initial: m.budget.initial, free: m.budget.free, reserve: m.budget.reserve, spent: m.budget.spent,
    res: [...m.res.values()] as unknown as Res[], agents: [...m.agents.values()] as unknown as Ag[], holders: m.slots.holders,
    attempts: [...m.attempts.values()] as unknown as At[],
    mail: [...m.mail.entries()] as unknown as [string, Msg[]][], standing: [...m.standing.entries()] as unknown as [string, St][],
    workspaces: [...m.art.entries()].filter(([id]) => id.startsWith("ws:")) as unknown as [string, Ws[]][],
    integrations: [...m.integrations.values()] as unknown as { id: string; base: string; candidate: string }[],
    items: [...m.items.entries()] as unknown as [string, It][], effects: m.pending.filter((p) => p.kind !== "wake" || live(p.agent)).map(peStr),
  });
}

export function projectState(s: State): Projection {
  const liveWake = (e: { agent?: string }): boolean => { const a = (s.agents as Record<string, { status: string } | undefined>)[e.agent ?? ""]; return a !== undefined && ["queued", "running", "waiting"].includes(a.status); };
  const tickCaused = (cause: string): boolean => s.log.some((l) => l.event.id === cause && l.event.kind === "tick");
  const effects = s.pendingEffects.filter((e) => !(e.kind === "requestReview" && tickCaused(e.cause)) && !(e.kind === "wake" && !liveWake(e))).map((e) => {
    const x = e as unknown as Record<string, unknown>;
    switch (e.kind) {
      case "dispatchTurn": return peKey({ kind: "dispatchTurn", agent: String(x.agent) });
      case "deliver": return peKey({ kind: "deliver", agent: String(x.agent), message: String(x.message) });
      case "wake": return peKey({ kind: "wake", agent: String(x.agent), reason: String(x.reason) });
      case "cancelActor": return peKey({ kind: "cancelActor", agent: String(x.agent) });
      case "runVerifier": return peKey({ kind: "runVerifier", subject: subjectKeyOf(x.subject), contract: rk(x.contract as { id: string; v: number }), slot: String(x.slot) });
      case "requestReview": return peKey({ kind: "requestReview", review: String(x.review) });
      case "halted": return peKey({ kind: "halted", reason: String(x.reason) });
    }
  });
  return shape({
    clock: s.clock, fuel: s.fuel.remaining, halt: s.halt ?? null, initial: s.budget.initial, free: s.budget.free, reserve: s.budget.reserve, spent: s.budget.spent,
    res: Object.values(s.reservations) as unknown as Res[], agents: Object.values(s.agents) as unknown as Ag[], holders: s.slots.holders,
    attempts: Object.values(s.attempts) as unknown as At[],
    mail: Object.entries(s.mailboxes) as unknown as [string, Msg[]][], standing: Object.entries(s.standing) as unknown as [string, St][],
    workspaces: Object.entries(s.artifacts.workspace) as unknown as [string, Ws[]][],
    integrations: Object.values(s.integrations) as unknown as { id: string; base: string; candidate: string }[],
    items: Object.entries(s.reviewQueue) as unknown as [string, It][], effects,
  });
}

function subjectKeyOf(x: unknown): string {
  const s = x as { kind: string; ref?: { id: string; v: number }; dag?: { id: string; v: number }; node?: string; id?: string };
  if (s.kind === "node") return `node:${rk(s.dag!)}/${s.node}`;
  if (s.kind === "judgment") return `judgment:${s.id}`;
  return `${s.kind}:${rk(s.ref!)}`;
}

/** Sections that differ, with the first differing entry of each. */
export function diffProjection(a: Projection, b: Projection): { section: Section; at: string; oracle: string; reducer: string }[] {
  const out: { section: Section; at: string; oracle: string; reducer: string }[] = [];
  for (const sec of SECTIONS) {
    const flat = (p: Projection): Map<string, string> => {
      const m = new Map<string, string>();
      const walk = (v: unknown, path: string): void => {
        if (v !== null && typeof v === "object" && !Array.isArray(v)) for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
        else m.set(path, JSON.stringify(v));
      };
      walk(p[sec], sec);
      return m;
    };
    const fa = flat(a), fb = flat(b);
    for (const k of new Set([...fa.keys(), ...fb.keys()])) {
      if (fa.get(k) !== fb.get(k)) { out.push({ section: sec, at: k, oracle: fa.get(k) ?? "(absent)", reducer: fb.get(k) ?? "(absent)" }); break; }
    }
  }
  return out;
}

export { maybe };

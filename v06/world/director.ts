// The mock world's driver. Mock Neon, Claude, Codex and the environment choose requests from state, the inbox and expose();
// every choice goes through the real reducer, and only the kernel decides legality. The Director records each choice as data
// (the serialized world input) and fails generation when a verdict differs from the script's expectation.
import { Derived, artifactDigest, contractDigest, derive, nodeDigest } from "../core/derive.js";
import { expose, targetOf } from "../core/expose.js";
import { contractPin } from "../core/guards.js";
import { emptyState, kernel } from "../core/kernel.js";
import type { Artifact, Event, ID, Need, Pin, Ref, Request, Runtime, State } from "../core/types.js";
import { values } from "../core/util.js";
import type { Expect, InputItem, WorldChapter, WorldInput } from "./types.js";

export const OK: Expect = { ok: true };
export const rej = (...guards: string[]): Expect => ({ ok: false, guards });

export class Director {
  s: State = emptyState();
  chapters: WorldChapter[] = [];
  private cur: WorldChapter | undefined;
  n = 0;
  t = 0;
  get d(): Derived { return derive(this.s); }

  chapter(id: string, title: string, useCases: string[]): void {
    this.cur = { id, title, useCases, items: [] };
    this.chapters.push(this.cur);
  }
  private id(): string { return `e${String(this.n++).padStart(4, "0")}`; }
  private apply(ev: Event, summary: string, expect: Expect, finding?: InputItem["finding"], reason?: string): ReturnType<typeof kernel.reduce> {
    // guard correspondence: an accepted request must be an enabled template at its target
    if (ev.type === "request" && expect.ok) {
      const tgt = targetOf(this.s.actors[ev.actor], ev.request);
      const t = expose(this.s, ev.actor, tgt).find((x) => x.kind === ev.request.kind);
      if (!t || !t.enabled) throw new Error(`${ev.id} ${summary}: ${ev.request.kind} is not an enabled template at ${tgt} (${t ? t.guards.join(",") : "no template"})`);
    }
    const r = kernel.reduce(this.s, ev);
    const ok = r.verdict.ok;
    if (ok !== expect.ok || (!expect.ok && !r.verdict.ok && !expect.guards.every((g) => (r.verdict as { guards: string[] }).guards.includes(g)))) {
      throw new Error(`${ev.id} ${summary}\n  expected ${JSON.stringify(expect)}\n  got      ${JSON.stringify(r.verdict)}`);
    }
    this.s = r.state;
    this.cur!.items.push({ event: ev, summary, expect, ...(finding ? { finding } : {}), ...(reason ? { reason } : {}) });
    return r;
  }
  req(actor: ID, request: Request, summary: string, expect: Expect = OK, reason?: string): void {
    this.apply({ id: this.id(), t: ++this.t, type: "request", actor, request }, summary, expect, undefined, reason);
  }
  rt(rt: Runtime, summary: string, expect: Expect = OK, reason?: string): void {
    this.apply({ id: this.id(), t: ++this.t, type: "runtime", rt }, summary, expect, undefined, reason);
  }
  /** Replay a previously used event id (duplicate delivery, U42). */
  rtDup(eventId: string, rt: Runtime, summary: string, expect: Expect): void {
    this.apply({ id: eventId, t: ++this.t, type: "runtime", rt }, summary, expect);
  }
  lastEventId(): string { return `e${String(this.n - 1).padStart(4, "0")}`; }
  finding(id: string, text: string, summary: string): void {
    this.apply({ id: this.id(), t: ++this.t, type: "runtime", rt: { kind: "finding", id, text } }, summary, OK, { id, text });
  }
  advance(dt: number): void { this.t += dt; }

  // ---- common runtime steps
  dispatch(actor: ID, summary?: string, expect: Expect = OK, reason?: string): void {
    const a = this.s.actors[actor];
    this.rt({ kind: "dispatch", actor }, summary ?? `Scheduler gives ${actor} a worker slot${a ? ` (${a.role})` : ""}`, expect, reason);
  }
  yieldSlot(actor: ID, summary?: string): void { this.rt({ kind: "yield", actor }, summary ?? `${actor} yields its slot and waits`); }

  // ---- state-derived helpers (the mock agents read these, never constants)
  pin(anchor: ID, level: "trial" | "accepted" = "trial"): Pin {
    const p = this.d.pinOf(anchor, level);
    if (!p) throw new Error(`no pin for ${anchor}@${level}`);
    return p;
  }
  need(anchor: ID, level: "trial" | "accepted" = "accepted"): Need {
    const n = this.d.needOf(anchor, level);
    if (!n) throw new Error(`no need for ${anchor}@${level}`);
    return n;
  }
  batch(id: ID) { const b = this.s.batches[id]; if (!b) throw new Error(`no batch ${id}`); return b; }
  batchPin(id: ID): Pin { return this.d.batchPin(this.batch(id)); }
  cpin(ref: Ref): Pin {
    const c = this.d.contract(ref);
    if (!c) throw new Error(`no contract ${ref.id}`);
    return contractPin(c);
  }
  headArtifact(id: ID): Artifact { const a = this.d.head(id, "trial"); if (!a) throw new Error(`no head ${id}`); return a; }
  nodePin(nodeId: ID): { id: ID; digest: string } {
    const n = this.d.findNode(nodeId);
    if (!n) throw new Error(`no node ${nodeId}`);
    return { id: nodeId, digest: nodeDigest(n.node) };
  }
  /** Needs a new output revision carries: everything the previous head declared plus the node's declared needs. */
  carryNeeds(artifact: ID, extra: Need[] = []): Need[] {
    const prev = this.d.head(artifact, "trial");
    const have = prev ? prev.needs : [];
    const out = [...have];
    for (const n of extra) if (!out.some((x) => x.anchor === n.anchor)) out.push(n);
    return out;
  }
  qualRef(id: ID): Ref { const q = this.d.qualification(id); if (!q) throw new Error(`no qualification ${id}`); return { id, rev: q.rev }; }
  actorsOf(role: string): string[] { return values(this.s.actors).filter((a) => a.role === role).map((a) => a.id); }
  toInput(scenario: string, agents: WorldInput["agents"]): WorldInput { return { version: 1, scenario, agents, chapters: this.chapters }; }
}
void [artifactDigest, contractDigest];

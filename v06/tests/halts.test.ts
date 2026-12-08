// Every terminal reason is reachable and honest (L11), proven on small dedicated worlds, plus negative controls
// (an always-refusing kernel and a guard-free kernel) that the world's expectations and reachability witnesses must catch.
import { describe, expect, it } from "vitest";
import { derive } from "../core/derive.js";
import { allGuards, type GuardDef, type ReqCtx, type RtCtx } from "../core/guards.js";
import { checkInvariants } from "../core/invariants.js";
import { emptyState, kernel, makeKernel } from "../core/kernel.js";
import type { Artifact, Event, State } from "../core/types.js";
import { Director, rej } from "../world/director.js";
import { publish, review } from "../world/flows.js";
import { makeSeed, rref } from "../world/seed.js";
import { fullWorld, handWorld } from "./helpers.js";
import type { WorldInput } from "../world/types.js";

function tiny(edit?: (seed: ReturnType<typeof makeSeed>) => void): Director {
  const dir = new Director();
  dir.chapter("t", "tiny", []);
  const seed = JSON.parse(JSON.stringify(makeSeed())) as ReturnType<typeof makeSeed>; // makeSeed shares module-level arrays; never mutate them
  edit?.(seed);
  dir.rt({ kind: "seed", seed }, "seed");
  dir.dispatch("N0");
  return dir;
}
const allOk = (s: State): void => expect(checkInvariants(s).filter((x) => !x.ok)).toEqual([]);

function acceptRoot(dir: Director): void {
  const o0 = dir.headArtifact("O0");
  const next: Artifact = { ...o0, rev: o0.rev + 1, content: "rt v1: add, list, done, recurrence, auth\n", materialization: { ...o0.materialization, snapshot: "snap:W0:root" }, needs: [] };
  dir.req("N0", { kind: "revise", mode: "stage", batch: { id: "B:root", expects: [], contract: rref("C:root"), evidence: [], ops: [
    { op: "putObject", object: next }, { op: "setHead", artifact: "O0", level: "trial", rev: next.rev }, { op: "setHead", artifact: "O0", level: "accepted", rev: next.rev }] } }, "stage the root output under the root outcome contract");
  review(dir, "N0", { evaluation: "ev.root", batch: "B:root" });
  publish(dir, "N0", "B:root");
}

describe("terminal reasons", () => {
  it("complete: root outcome contract accepted on the current root head with valid needs", () => {
    const dir = tiny();
    dir.rt({ kind: "tick" }, "tick before the root outcome is accepted");
    expect(dir.s.halted).toBeUndefined();
    acceptRoot(dir);
    dir.rt({ kind: "tick" }, "tick");
    expect(dir.s.halted?.reason).toBe("complete");
    allOk(dir.s);
    // honest terminal: no free retries after halt
    dir.req("N0", { kind: "revise", mode: "stage", batch: { id: "B:late", expects: [], contract: rref("C:trial"), evidence: [], ops: [] } }, "request after halt", rej("K7-run-open"));
    dir.rt({ kind: "tick" }, "second tick", rej("K7-tick-open"));
  });
  it("a node or slice pass is not completion: only the root outcome contract completes (U28)", () => {
    const dir = tiny();
    const o0 = dir.headArtifact("O0");
    // publish a candidate under the weaker seed contract C:trial instead of C:root
    const next: Artifact = { ...o0, rev: o0.rev + 1, content: "draft", needs: [] };
    dir.req("N0", { kind: "revise", mode: "stage", batch: { id: "B:weak", expects: [], contract: rref("C:trial"), evidence: [], ops: [{ op: "putObject", object: next }, { op: "setHead", artifact: "O0", level: "trial", rev: next.rev }, { op: "setHead", artifact: "O0", level: "accepted", rev: next.rev }] } }, "stage");
    review(dir, "N0", { evaluation: "ev.weak", batch: "B:weak" });
    publish(dir, "N0", "B:weak");
    expect(derive(dir.s).validAccepted("O0")).toBe(true);
    dir.rt({ kind: "tick" }, "tick");
    expect(dir.s.halted).toBeUndefined();
  });
  it("complete is withheld when the root acceptance is no longer current (revocation, L13), and the run stops blocked, not complete", () => {
    const dir = tiny();
    acceptRoot(dir);
    dir.req("N0", { kind: "revise", mode: "stage", batch: { id: "B:revoke", expects: [], contract: rref("C:trial"), evidence: [], ops: [
      { op: "putObject", object: { kind: "qualification", id: "Q:runner", rev: 2, capability: "test:vitest", assessorVersion: "runner-vitest-1", scope: "I0", evidence: [{ id: "J:ev.root.review", rev: 1 }], active: false, createdBy: "N0" } }] } }, "stage the revocation of the test runner qualification");
    publish(dir, "N0", "B:revoke");
    expect(derive(dir.s).validAccepted("O0")).toBe(false);
    allOk(dir.s);
    dir.rt({ kind: "tick" }, "tick while N0 still runs");
    expect(dir.s.halted).toBeUndefined();
    dir.yieldSlot("N0");
    dir.rt({ kind: "tick" }, "tick");
    expect(dir.s.halted?.reason).toBe("blocked");
  });
  it("blocked: nothing runnable, nothing pending, root contract not accepted", () => {
    const dir = tiny();
    dir.yieldSlot("N0");
    dir.rt({ kind: "tick" }, "tick");
    expect(dir.s.halted?.reason).toBe("blocked");
    allOk(dir.s);
  });
  it("budget_exhausted: no live Neon has fuel and nothing is pending", () => {
    const dir = tiny((seed) => { seed.budget = { units: 10, steps: 1, deadline: 100_000 }; });
    dir.req("N0", { kind: "revise", mode: "publish", batch: "B:none" }, "a rejected proposal still costs a step of fuel", rej("K1-refs-resolve"));
    expect(dir.s.ledger.accounts["free:N0"]!.steps).toBe(0);
    dir.yieldSlot("N0");
    dir.rt({ kind: "tick" }, "tick");
    expect(dir.s.halted?.reason).toBe("budget_exhausted");
    allOk(dir.s);
  });
  it("budget_exhausted is not reported while an effect is still pending (wait, do not cut escrowed work)", () => {
    const dir = tiny((seed) => { seed.budget = { units: 40, steps: 6, deadline: 100_000 }; });
    dir.req("N0", { kind: "realize", name: "w", assignment: "seed:I0", target: "S0", contract: rref("C:trial"), inputs: [], writes: ["/app/docs/spec.md"], budget: { units: 8, steps: 4, deadline: 100_000 }, label: "w" }, "reserve 4 of 6 steps");
    dir.req("N0", { kind: "revise", mode: "publish", batch: "B:none" }, "burn a step", rej("K1-refs-resolve"));
    dir.req("N0", { kind: "revise", mode: "publish", batch: "B:none" }, "burn the last free step", rej("K1-refs-resolve"));
    expect(dir.s.ledger.accounts["free:N0"]!.steps).toBe(0);
    dir.yieldSlot("N0");
    dir.rt({ kind: "tick" }, "tick with C:w still queued and its reservation outstanding");
    expect(dir.s.halted).toBeUndefined();
  });
  it("awaiting_human: only a human decision is pending; the decision records an uncounted-or-counted judgment and a halted run takes no more events", () => {
    const edit = (seed: ReturnType<typeof makeSeed>): void => {
      seed.qualifications.push({ kind: "qualification", id: "Q:owner", rev: 1, capability: "decide:owner", assessorVersion: "human-owner", scope: "I0", evidence: [], active: true, createdBy: "policy" });
      seed.contracts.push({ kind: "contract", id: "C:human", rev: 1, criteria: ["k:owner-decides"], checks: [{ id: "owner", method: "human", recipe: rref("R:source-faithful"), authority: { id: "Q:owner", rev: 1 } }] });
    };
    const setup = (): Director => {
      const dir = tiny(edit);
      dir.req("N0", { kind: "revise", mode: "stage", batch: { id: "B:q", expects: [], contract: rref("C:trial"), evidence: [], ops: [] } }, "stage a question candidate");
      dir.req("N0", { kind: "review", evaluation: "ev.h", subject: dir.batchPin("B:q"), contract: dir.cpin(rref("C:human")), slots: ["owner"], budget: { units: 1, steps: 1, deadline: 100_000 } }, "ask the owner");
      return dir;
    };
    const a = setup();
    a.yieldSlot("N0");
    a.rt({ kind: "tick" }, "tick");
    expect(a.s.halted?.reason).toBe("awaiting_human");
    allOk(a.s);
    a.rt({ kind: "yield", actor: "N0" }, "any further runtime event is refused after the halt", rej("K7-run-open"));

    const b = setup();
    b.rt({ kind: "humanDecision", review: { attempt: "A:ev.h.owner", assessor: "human:owner", qualification: { id: "Q:owner", rev: 1 }, verdict: "accept", findings: [], evidence: [], usage: { units: 0, steps: 0 } } }, "the owner decides");
    const j = b.s.objects.judgments["J:ev.h.owner"]!;
    expect(j.verdict).toBe("accept");
    expect(j.counted.ok).toBe(true);
    expect(b.s.attempts["A:ev.h.owner"]!.status).toBe("settled");
    allOk(b.s);
  });
  it("a human decision from anyone but the assigned human is refused", () => {
    const dir = tiny((seed) => {
      seed.qualifications.push({ kind: "qualification", id: "Q:owner", rev: 1, capability: "decide:owner", assessorVersion: "human-owner", scope: "I0", evidence: [], active: true, createdBy: "policy" });
      seed.contracts.push({ kind: "contract", id: "C:human", rev: 1, criteria: ["k"], checks: [{ id: "owner", method: "human", recipe: rref("R:source-faithful"), authority: { id: "Q:owner", rev: 1 } }] });
    });
    dir.req("N0", { kind: "revise", mode: "stage", batch: { id: "B:q", expects: [], contract: rref("C:trial"), evidence: [], ops: [] } }, "stage");
    dir.req("N0", { kind: "review", evaluation: "ev.h", subject: dir.batchPin("B:q"), contract: dir.cpin(rref("C:human")), slots: ["owner"], budget: { units: 1, steps: 1, deadline: 100_000 } }, "ask");
    dir.rt({ kind: "humanDecision", review: { attempt: "A:ev.h.owner", assessor: "N0", qualification: { id: "Q:owner", rev: 1 }, verdict: "accept", findings: [], evidence: [], usage: { units: 0, steps: 0 } } }, "forged decision", rej("K5-assessor-matches-attempt"));
  });
});

// ---------------------------------------------------------------- negative controls
type Kern = { reduce: typeof kernel.reduce };
function mismatches(k: Kern, w: WorldInput): number {
  let s = emptyState();
  let n = 0;
  try {
    for (const c of w.chapters) for (const it of c.items) {
      const r = k.reduce(s, it.event);
      s = r.state;
      if (r.verdict.ok !== it.expect.ok) n++;
      else if (!it.expect.ok && !r.verdict.ok && !it.expect.guards.every((g) => (r.verdict as { guards: string[] }).guards.includes(g))) n++;
    }
  } catch { return Number.POSITIVE_INFINITY; }
  return n;
}
const reachability = (s: State): string[] => {
  const d = derive(s);
  const missing: string[] = [];
  if (!Object.keys(s.refs.head).some((a) => s.refs.head[a]!.accepted !== undefined)) missing.push("an accepted head");
  if (!Object.values(s.objects.judgments).some((j) => j.verdict === "accept")) missing.push("an accepting judgment");
  if (!Object.values(s.returns).some((r) => r.outcome === "verified")) missing.push("a verified return");
  if (Object.keys(s.objects.ideas).filter((i) => s.objects.ideas[i]![0]!.lifetime === "rolling").length < 3) missing.push("three rolling scopes (I0, IA, IS)");
  if (s.refs.essential.length !== 1) missing.push("exactly one essential Problem");
  if (Object.values(s.messages).length === 0) missing.push("routed messages");
  if (!Object.keys(s.refs.delegation).length) missing.push("a delegation");
  void d;
  return missing;
};

describe("negative controls: the positive-reachability and expected-verdict tests catch broken kernels", () => {
  const w = handWorld();
  const finalOf = (k: Kern): State => { let s = emptyState(); try { for (const c of w.chapters) for (const it of c.items) s = k.reduce(s, it.event).state; } catch { /* a crash also fails the witnesses */ } return s; };
  it("the real kernel matches every expectation and reaches every witness", () => {
    expect(mismatches(kernel, w)).toBe(0);
    expect(reachability(finalOf(kernel))).toEqual([]);
  });
  it("a kernel that refuses everything is caught", () => {
    const base = { id: "refuse-all", group: "K1" as const, tier: 0 as const, reason: "refuses everything", applies: () => true, check: () => "refused" };
    const reqG: GuardDef<ReqCtx> = base, rtG: GuardDef<RtCtx> = base;
    const k = makeKernel({ registry: { request: [reqG], runtime: [rtG] } });
    expect(mismatches(k, w)).toBeGreaterThan(0);
    expect(reachability(finalOf(k)).length).toBeGreaterThan(0);
    // safety alone would pass: it never reaches a bad state, which is why reachability is a separate test
    const s = finalOf(k);
    expect(checkInvariants(s).every((x) => x.ok)).toBe(true);
  });
  it("a kernel with every guard disabled is caught by the script's expected rejections (or crashes)", () => {
    const k = makeKernel({ disabled: new Set(allGuards().map((g) => g.id)) });
    expect(mismatches(k, w)).toBeGreaterThan(0);
  });
  it("disabling any single guard that the script exercises with a rejection is caught", () => {
    const rejected = new Set(w.chapters.flatMap((c) => c.items.flatMap((x) => (x.expect.ok ? [] : x.expect.guards))));
    expect(rejected.size).toBeGreaterThan(10);
    for (const id of rejected) {
      const k = makeKernel({ disabled: new Set([id]) });
      expect(mismatches(k, w), `disabling ${id} went unnoticed`).toBeGreaterThan(0);
    }
  });
  it("the unused full world stays buildable (generated chapter, if any, is covered by scale.test.ts)", () => {
    expect(fullWorld().chapters.length).toBeGreaterThanOrEqual(w.chapters.length);
  });
});
void ([] as Event[]);

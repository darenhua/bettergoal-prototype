import { describe, expect, it } from "vitest";
import { allGuards } from "../core/guards.js";
import { protectedView } from "../core/invariants.js";
import { kernel, makeKernel } from "../core/kernel.js";
import type { Event, State } from "../core/types.js";
import { canon } from "../core/util.js";
import { CASES } from "./guard-cases.js";
import { handSteps } from "./helpers.js";

const steps = handSteps();
const keys = allGuards().map((g) => `${g.registry}:${g.id}`);

/** L9: a rejected event leaves protected state byte-equal. Named exceptions: fuel charge and settlement (ledger, attempts), evidence recording (judgments, batches, artifacts), and the actor wake a settlement causes. */
const view = (s: State, ev: Event): string => {
  const v = protectedView(s) as Record<string, unknown>;
  if (ev.type === "runtime") delete v["actorLife"];
  return canon(v);
};

describe("guard registry coverage", () => {
  it("has a case for every registry entry and no stray cases", () => {
    expect(new Set(keys).size).toBe(keys.length);
    expect(Object.keys(CASES).sort()).toEqual([...keys].sort());
  });
  it("covers the K groups the spec names", () => {
    const groups = new Set(allGuards().map((g) => g.group));
    expect([...groups].sort()).toEqual(["K1", "K2", "K3", "K4", "K5", "K6", "K7", "K8"]);
  });
});

describe.each(keys)("guard %s", (key) => {
  const id = key.split(":")[1]!;
  const c = CASES[key]!;
  it("ACCEPT: an exact world (or synthesized) event passes with this guard applied", () => {
    const x = c.accept(steps);
    expect(x, `no accept evidence for ${key}`).toBeDefined();
    const r = kernel.reduce(x!.before, x!.ev);
    expect(r.verdict.ok, JSON.stringify(r.verdict)).toBe(true);
    expect(r.applied).toContain(id);
  });
  it("REJECT: a near-neighbor of that event is refused for this guard, and protected state is unchanged", () => {
    const vs = c.reject(steps);
    expect(vs.length, `no reject variant built for ${key}`).toBeGreaterThan(0);
    for (const v of vs) {
      const r = kernel.reduce(v.before, v.ev);
      expect(r.verdict.ok, `${v.note}: expected a rejection`).toBe(false);
      if (!r.verdict.ok) expect(r.verdict.guards, `${v.note}: ${r.verdict.reason}`).toContain(id);
      expect(view(r.state, v.ev), `${v.note}: protected state changed on rejection`).toBe(view(v.before, v.ev));
    }
  });
});

describe("mutants: a disabled guard stops protecting (L5)", () => {
  // for these, the near-neighbor is accepted outright when only its guard is disabled
  const alone = ["request:K6-writes-owned", "request:K5-acceptance-complete", "request:K3-steer-direct-child", "runtime:K7-worker-cap", "request:K3-return-assignment", "request:K6-origin-publishable"];
  it.each(alone)("with %s disabled the near-neighbor is accepted", (key) => {
    const id = key.split(":")[1]!;
    const k = makeKernel({ disabled: new Set([id]) });
    for (const v of CASES[key]!.reject(steps)) {
      const r = k.reduce(v.before, v.ev);
      expect(r.verdict.ok, `${v.note}: ${r.verdict.ok ? "" : r.verdict.reason}`).toBe(true);
    }
  });
  it.each(keys)("with %s disabled the near-neighbor is never refused for that guard", (key) => {
    const id = key.split(":")[1]!;
    const k = makeKernel({ disabled: new Set([id]) });
    for (const v of CASES[key]!.reject(steps)) {
      let guards: string[] = [];
      try { const r = k.reduce(v.before, v.ev); if (!r.verdict.ok) guards = r.verdict.guards; } catch { /* a handler that cannot run without its guard is also load-bearing evidence */ }
      expect(guards).not.toContain(id);
    }
  });
});

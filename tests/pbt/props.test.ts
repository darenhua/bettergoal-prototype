// The FV05 property as a fast test (the full run is `npm run fv05:props`): a small fixed-seed batch through the same generator and the same
// property function, plus the checks that the property and the generator are not vacuous. A failure whose signature is not in `known.ts` fails the suite.

import { describe, expect, it } from "vitest";
import { makeStep } from "../../core/step.js";
import { scenarioTraces } from "../scenarios/index.js";
import { checkSequence } from "./check.js";
import { type Plan, interpret } from "./gen.js";
import { HOSTILE_IDS, SIM_CLASS_IDS } from "./hostile.js";
import { KNOWN } from "./known.js";
import { runBatch } from "./run.js";

describe("FV05 property, fast variant", () => {
  const batch = runBatch({ seed: 7001, numRuns: 40, shrink: false });

  it("40 generated sequences: no failure outside the logged ones, and the oracle agrees on every event", () => {
    expect(batch.cov.sequences + batch.failedSequences).toBe(40);
    expect(batch.failedSequences, "an unlogged failure: run npm run fv05:props for the shrunk trace").toBe(0);
    const o = batch.cov.oracle;
    expect(o.agree).toBe(o.events);
    expect(o.events).toBeGreaterThan(1500);
  }, 120_000);

  it("the batch is deep and varied, and its honest moves are mostly accepted", () => {
    const c = batch.cov;
    expect(c.honest.accepted / c.honest.total).toBeGreaterThan(0.8);
    expect(c.hostile.total).toBeGreaterThan(300);
    expect((c.milestones["a workspace integration"] ?? 0)).toBeGreaterThan(0);
    expect((c.milestones["a delegated child DAG with an orchestrator"] ?? 0)).toBeGreaterThan(0);
    expect((c.milestones["a replan (DAG v2+)"] ?? 0)).toBeGreaterThan(0);
    expect(Object.keys(c.nodeStatusSeqs).length).toBeGreaterThanOrEqual(7);
    expect(Object.keys(c.hostileClasses).filter((k) => (SIM_CLASS_IDS as readonly string[]).includes(k)).length).toBeGreaterThanOrEqual(28);
  });

  it("every hostile class of sim/hostile.ts has a mutator, and the extra classes are named", () => {
    for (const id of SIM_CLASS_IDS) expect(HOSTILE_IDS).toContain(id);
    expect(HOSTILE_IDS.length).toBeGreaterThan(SIM_CLASS_IDS.length);
  });

  it("the same Plan always gives the same events (the replay file IS the generated sequence)", () => {
    const plan: Plan = { world: 17, shape: 1, pre: 3, bias: 1, ops: Array.from({ length: 40 }, (_, i) => ({ k: i * 37, a: i * 11, b: i * 5, h: (i * 97) % 1000 })) };
    expect(JSON.stringify(interpret(plan).events)).toBe(JSON.stringify(interpret(plan).events));
    expect(checkSequence(interpret(plan).events).failure).toBeUndefined();
  });

  it("the property is not vacuous: with a v3.4 guard removed it fails on the FV04 traces that exercise that guard", async () => {
    const traces = await scenarioTraces();
    for (const guard of ["attempt-judged", "sender-running", "evidence-produced", "sheet-scope", "spawn-contract-pin"] as const) {
      const step = makeStep(new Set([guard]));
      const failing = traces.filter(([, evs]) => checkSequence(evs, { step }).failure !== undefined);
      if (guard !== "spawn-contract-pin") expect(failing.length, guard).toBeGreaterThan(0);
    }
    for (const [name, evs] of traces) expect(checkSequence(evs).failure, name).toBeUndefined();
  }, 120_000);

  it("known failures name their defect", () => {
    for (const [sig, k] of Object.entries(KNOWN)) { expect(sig).toMatch(/^[a-z]+\|/); expect(k.defect).toMatch(/^D\d+$/); }
  });
});

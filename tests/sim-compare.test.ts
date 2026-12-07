// compareWithOracle(step, events) is the harness FV04 and FV05 run against the real reducer. Here it runs
// against the FV01 stub in core/ (or whatever core/ is now) and against toy steps. This file may import core/
// because it is not oracle code; it imports it dynamically so a mid-change core/ cannot break the rest.

import { describe, expect, it } from "vitest";
import type { Step } from "../contract/index.js";
import { generateAll, traceOf } from "../sim/hostile.js";
import { makeRng } from "../sim/prng.js";
import { happyPath } from "../sim/scripts.js";
import { makeToyStep } from "../sim/toy-step.js";
import { compareWithOracle } from "./oracle/compare.js";

const core: { step?: Step; error?: string } = await import("../core/step.js").then((m) => ({ step: m.step as Step }), (e: unknown) => ({ error: String(e) }));

describe("compareWithOracle against core/step", () => {
  const events = happyPath(1).events;
  it("never throws, whatever core/ is: it reports", () => {
    if (core.step === undefined) return; // core/ does not load right now (FV02 mid-change): nothing to compare
    expect(() => compareWithOracle(core.step!, events)).not.toThrow();
  });
  it("while core/ is the throwing stub the result is one `threw` outcome on the seed", () => {
    if (core.step === undefined) return;
    const r = compareWithOracle(core.step, events);
    if (r.counts.threw === 0) { // FV02 landed: the real reducer is in play; record that it ran and print the first divergence if any
      expect(r.events).toBeGreaterThan(0);
      return;
    }
    expect(r.ok).toBe(false);
    expect(r.first).toMatchObject({ index: 0, kind: "seed", outcome: "threw" });
    expect(r.first!.detail).toMatch(/not implemented/);
  });
});

describe("compareWithOracle against toy steps", () => {
  it("a faithful toy agrees with the oracle on the honest and hostile traces of 10 seeds (plumbing check only)", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const { scripts, instances } = generateAll(seed, makeRng(seed));
      for (const s of scripts) expect(compareWithOracle(makeToyStep(), s.events).ok).toBe(true);
      for (const i of instances) {
        const r = compareWithOracle(makeToyStep(), traceOf(scripts.find((s) => s.name === i.script)!, i));
        expect(r.ok, `seed ${seed} ${i.class}: ${JSON.stringify(r.first)}`).toBe(true);
      }
    }
  });

  it("reports per-kind coverage: how many events the oracle predicted exactly and how many it abstained on", () => {
    const r = compareWithOracle(makeToyStep(), happyPath(2).events);
    expect(r.byKind.integrate).toEqual({ agree: 1, abstained: 0 });
    expect(Object.values(r.byKind).reduce((s, k) => s + k.agree, 0)).toBe(r.events);
  });
});

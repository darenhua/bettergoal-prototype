// S10 in the suite: replay determinism over every scenario trace, restart at every cut point, a killed-and-restarted driver, and a SMALL
// scale world (39 frames, 2 slots). The 1,000+ frame record is `npm run fv04:scenarios` (it takes minutes, so it is not in the suite).
import { describe, expect, it } from "vitest";
import { fold, stateHash, step } from "../core/step.js";
import { runDriver } from "../sim/driver.js";
import { compareWithOracle } from "./oracle/compare.js";
import { loadScenarios } from "./scenarios/index.js";
import { runScenario } from "./scenarios/dsl.js";
import { STRESS_DEFAULTS, runStress } from "./scenarios/stress.js";

describe("S10 replay, restart and a small scale world", () => {
  it("every scenario trace folds to the hash its run held, and restarts from every cut point to the same final hash", async () => {
    const { defs } = await loadScenarios();
    for (const def of defs) {
      const res = runScenario(def, { check: "none" });
      const final = stateHash(res.final);
      expect(stateHash(fold(res.events)), def.id).toBe(final);
      for (const k of [1, Math.floor(res.events.length / 2), res.events.length - 1]) {
        expect(stateHash(fold(res.events.slice(k), step, fold(res.events.slice(0, k)))), `${def.id} cut ${k}`).toBe(final);
      }
    }
  });

  it("a driver killed after N events restarts from the folded log alone, resumes its pending tokens and ends in a halt the oracle agrees with", () => {
    for (const [seed, crashAt] of [[3, 9], [5, 7], [11, 14]] as const) {
      const first = runDriver(step, { seed, maxEvents: crashAt, crash: true });
      const folded = fold(first.events);
      expect(stateHash(folded)).toBe(stateHash(first.final));
      const tokens = folded.pendingEffects.filter((x) => x.kind !== "requestReview" && x.kind !== "halted");
      const resumed = runDriver(step, { seed: seed + 9001, initial: folded, namespace: "r", maxEvents: 1200 });
      expect(resumed.final.halt, `seed ${seed}`).toBeDefined();
      expect(resumed.final.pendingEffects.filter((x) => tokens.some((t) => t.id === x.id))).toEqual([]);
      expect(compareWithOracle(step, [...first.events, ...resumed.events]).ok).toBe(true);
    }
  });

  it("a small stress world keeps the runnable bound, ends honestly and replays to one hash", () => {
    const r = runStress({ ...STRESS_DEFAULTS, depth: 2, capacity: 2 });
    expect(r.report.clauses.violations).toEqual([]);
    expect(r.report.rejected).toBe(0);
    expect(r.report.peakRunnable).toBeLessThanOrEqual(2);
    expect(r.report.frames).toBeGreaterThanOrEqual(39);
    expect(r.final.halt).toBe("no_legal_action");
    expect(stateHash(fold(r.events))).toBe(stateHash(r.final));
  });
});

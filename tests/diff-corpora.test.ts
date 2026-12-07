// The oracle against the real reducer on a bounded slice of every corpus: honest scripts, hostile instances (nested-schema
// tolerance on, D070), the S01 witness, driver runs and every replayable unit fixture. Zero disagreements, zero projection
// differences, and no abstention outside the declared reasons. The full run is `npm run fv04:diff`.
import { describe, expect, it } from "vitest";
import type { Event } from "../contract/index.js";
import { canonical } from "../core/canonical.js";
import { initialState, step } from "../core/step.js";
import { runDriver } from "../sim/driver.js";
import { generateAll, traceOf } from "../sim/hostile.js";
import { makeRng } from "../sim/prng.js";
import { ALL_CASES } from "./core-cases-all.js";
import { s01Witness } from "./fixtures/s01-witness.js";
import { type CompareResult, compareWithOracle } from "./oracle/compare.js";

const clean = (r: CompareResult, what: string): void => {
  expect(r.ok, `${what}: ${r.first ? `${r.first.outcome} at ${r.first.index} (${r.first.kind}): ${r.first.detail}` : ""}`).toBe(true);
};

describe("differential: the oracle never disagrees with the reducer", () => {
  it("honest scripts and the S01 witness (strict)", () => {
    for (let seed = 1; seed <= 5; seed++) for (const s of generateAll(seed, makeRng(seed)).scripts) clean(compareWithOracle(step, s.events), `${s.name} ${seed}`);
    clean(compareWithOracle(step, s01Witness as unknown as Event[]), "S01 witness");
  });

  it("hostile instances (tolerate: they malform nested records on purpose)", () => {
    for (let seed = 1; seed <= 3; seed++) {
      const { scripts, instances } = generateAll(seed, makeRng(seed));
      for (const i of instances) clean(compareWithOracle(step, traceOf(scripts.find((x) => x.name === i.script)!, i), { nestedSchema: "tolerate" }), `${seed} ${i.class}`);
    }
  });

  it("driver runs, honest and hostile", () => {
    for (let seed = 1; seed <= 24; seed++) clean(compareWithOracle(step, runDriver(step, { seed, hostility: seed % 2 ? 0.4 : 0, hangRate: seed % 3 === 0 ? 0.2 : 0, verifierRejectRate: seed % 4 === 0 ? 0.5 : 0.1 }).events, { nestedSchema: "tolerate" }), `driver ${seed}`);
  });

  it("every unit fixture whose pre-state a log fold rebuilds: pre-log plus its event (strict)", () => {
    let n = 0;
    for (const c of ALL_CASES) {
      const pre = c.pre();
      let s = initialState();
      const log = pre.log.map((l) => l.event);
      for (const e of log) s = step(s, e).state;
      if (canonical(s) !== canonical(pre)) continue;
      clean(compareWithOracle(step, [...log, c.event(pre)]), `${c.kind}/${c.reason}: ${c.name}`);
      n++;
    }
    expect(n).toBeGreaterThan(150);
  });
});

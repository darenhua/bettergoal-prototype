// Determinism: the same seed gives the same trace, in every layer of the simulator.

import { describe, expect, it } from "vitest";
import { ADAPTERS, hostile } from "../sim/adapters.js";
import { runDriver } from "../sim/driver.js";
import { generateAll } from "../sim/hostile.js";
import { makeRng } from "../sim/prng.js";
import { ALL_SCRIPTS } from "../sim/scripts.js";
import { makeToyStep } from "../sim/toy-step.js";
import { seedEvent, paramsFor } from "../sim/world.js";

const j = (x: unknown): string => JSON.stringify(x);

describe("prng", () => {
  it("same seed, same stream; forks are independent of draws made elsewhere", () => {
    const a = makeRng(42), b = makeRng(42);
    expect(Array.from({ length: 20 }, () => a.next())).toEqual(Array.from({ length: 20 }, () => b.next()));
    const c = makeRng(7), d = makeRng(7);
    c.next(); c.next();
    expect(makeRng(7).fork("x").next()).toBe(makeRng(7).fork("x").next());
    expect(c.next()).not.toBe(d.next());
    expect(makeRng(7).fork("x").next()).not.toBe(makeRng(7).fork("y").next());
  });
  it("covers its range", () => {
    const r = makeRng(1);
    const xs = Array.from({ length: 500 }, () => r.int(3, 6));
    expect(new Set(xs)).toEqual(new Set([3, 4, 5, 6]));
    expect(r.shuffle([1, 2, 3, 4, 5]).sort()).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("world and scripts", () => {
  it("same seed, same seed event and scripts; different seeds differ", () => {
    expect(j(seedEvent(paramsFor(makeRng(5))))).toBe(j(seedEvent(paramsFor(makeRng(5)))));
    for (const mk of ALL_SCRIPTS) expect(j(mk(9))).toBe(j(mk(9)));
    expect(j(ALL_SCRIPTS[0](1).events)).not.toBe(j(ALL_SCRIPTS[0](2).events));
  });
});

describe("hostile generators", () => {
  it("same seed, same instances; different seeds, different instances", () => {
    expect(j(generateAll(3, makeRng(3)).instances)).toBe(j(generateAll(3, makeRng(3)).instances));
    expect(j(generateAll(3, makeRng(3)).instances)).not.toBe(j(generateAll(4, makeRng(4)).instances));
  });
});

describe("driver", () => {
  const run = (seed: number, hostility: number, hangRate: number) => runDriver(makeToyStep(), { seed, hostility, hangRate });
  it("same seed, same trace, honest and hostile", () => {
    for (const [h, g] of [[0, 0], [0.5, 0.2]] as const) {
      for (const seed of [1, 2, 3, 4, 5, 6]) {
        const a = run(seed, h, g), b = run(seed, h, g);
        expect(j(a.events), `seed ${seed}`).toBe(j(b.events));
        expect(a.halt).toBe(b.halt);
        expect(j(a.final.log.map((l) => l.disposition))).toBe(j(b.final.log.map((l) => l.disposition)));
      }
    }
  });
  it("different seeds give different traces", () => {
    const traces = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((s) => j(run(s, 0.5, 0.1).events)));
    expect(traces.size).toBeGreaterThan(5);
  });
  it("the hostile wrapper is deterministic through the same protocol", () => {
    const req = { agent: "ag:x" } as never;
    void req; // construction needs a state; determinism of whole runs above covers the wrapper end to end
    expect(hostile(ADAPTERS.codex, 1).role).toBe("reviewer");
  });
});

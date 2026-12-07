// Hostile-event sweep: every unit fixture's event is mutated (other actors, other times, corrupted payload leaves,
// unknown IDs, wrong types) and applied to the fixture's pre-state. Whatever the reducer does, it must not throw,
// must leave every state and transition clause clean, and a rejection must leave the protected state unchanged.
// A deterministic generator (no Math.random) keeps the sweep reproducible. This is a smoke net for the reducer,
// not the FV05 property suite.

import { describe, expect, it } from "vitest";
import type { Actor, Event, GuardId, State } from "../contract/index.js";
import { GUARD_IDS } from "../contract/guards.js";
import { makeStep, protectedHash, step } from "../core/step.js";
import { ALL_CASES } from "./core-cases-all.js";
import { A, CTL, CLOCK, ROOT, VER } from "./core-cases.js";
import { stepViolations } from "./core-harness.js";

/** A small LCG: the same sequence on every run. */
const lcg = (seed: number) => { let x = seed >>> 0; return (n: number): number => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x % n; }; };

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
const leaves = (x: Json, path: (string | number)[] = [], out: (string | number)[][] = []): (string | number)[][] => {
  if (Array.isArray(x)) x.forEach((v, i) => leaves(v, [...path, i], out));
  else if (x !== null && typeof x === "object") Object.entries(x).forEach(([k, v]) => leaves(v, [...path, k], out));
  else out.push(path);
  return out;
};
const setAt = (x: Json, path: (string | number)[], f: (old: Json) => Json | undefined): Json => {
  if (path.length === 0) return f(x) ?? null;
  const [h, ...rest] = path as [string | number, ...(string | number)[]];
  if (Array.isArray(x)) return x.map((v, i) => (i === h ? setAt(v, rest, f) : v));
  const o = { ...(x as { [k: string]: Json }) };
  if (rest.length === 0) { const v = f(o[h as string]!); if (v === undefined) delete o[h as string]; else o[h as string] = v; } else o[h as string] = setAt(o[h as string]!, rest, f);
  return o;
};
const corrupt = (old: Json, pick: number): Json | undefined => {
  if (typeof old === "string") {
    const prefix = /^[a-z]+:/.exec(old)?.[0] ?? "x:";
    return [`${prefix}ghost`, 7, old === "" ? "z" : "", undefined, old.toUpperCase()][pick % 5] as Json | undefined;
  }
  if (typeof old === "number") return [-1, 0, old + 1, 1e9, 1.5][pick % 5] as Json;
  if (typeof old === "boolean") return !old;
  return pick % 2 === 0 ? undefined : null;
};
const ACTORS: Actor[] = [CTL, ROOT, CLOCK, VER, A("ag:neon"), A("ag:claude-research"), A("ag:claude-spike", 3), A("ag:ghost")];

function mutants(e: Event, s: State, rand: (n: number) => number, n: number): Event[] {
  const out: Event[] = [];
  let k = 0;
  const fresh = (): `ev:${string}` => `ev:h${++k}-${rand(1e6)}`;
  for (const actor of ACTORS) out.push({ ...e, id: fresh(), actor } as Event);
  out.push({ ...e, id: fresh(), at: s.clock - 1 } as Event, { ...e, id: fresh(), at: s.clock + 100000 } as Event, { ...e, id: fresh(), kind: "nonsense" } as unknown as Event);
  const ls = leaves(e.payload as Json);
  for (let i = 0; i < n && ls.length > 0; i++) {
    const path = ls[rand(ls.length)]!;
    const pick = rand(5);
    out.push({ ...e, id: fresh(), payload: setAt(e.payload as Json, path, (old) => corrupt(old, pick)) } as unknown as Event);
  }
  return out;
}

describe("hostile events", () => {
  const cases = ALL_CASES.map((c) => ({ c, pre: c.pre() }));
  it("never throw, never break a clause, and a rejection never touches protected state", () => {
    const rand = lcg(20261207);
    let total = 0, accepted = 0;
    for (const { c, pre } of cases) {
      for (const m of mutants(c.event(pre), pre, rand, 14)) {
        const r = step(pre, m);
        total++;
        if (!r.rejection && r.state.log.at(-1)!.disposition.kind === "accepted") accepted++;
        const v = stepViolations(pre, m, r);
        expect(v, `${c.kind}/${c.reason} mutant ${JSON.stringify(m).slice(0, 300)}`).toEqual([]);
        if (r.rejection) expect(protectedHash(r.state)).toBe(protectedHash(pre));
      }
    }
    expect(total).toBeGreaterThan(3000);
    expect(accepted).toBeGreaterThan(100); // the sweep reaches accepting paths too, not only rejections
  }, 120_000);

  it("no single-guard or all-guards-off reducer throws on a hostile event", () => {
    const rand = lcg(7);
    const sample = cases.filter((_, i) => i % 3 === 0);
    const sets: ReadonlySet<GuardId>[] = [...GUARD_IDS.map((g) => new Set([g])), new Set(GUARD_IDS)];
    for (const off of sets) {
      const stepOff = makeStep(off);
      for (const { c, pre } of sample) for (const m of mutants(c.event(pre), pre, rand, 2)) expect(() => stepOff(pre, m), `${[...off].join(",").slice(0, 40)} ${c.name}`).not.toThrow();
    }
  }, 120_000);
});

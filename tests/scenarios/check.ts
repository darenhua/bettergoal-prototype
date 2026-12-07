// The assertions every scenario test makes, so `tests/scenario-sNN.test.ts` is one line. Reads only what `runScenario` and `runNegative` return.
import { describe, expect, it } from "vitest";
import { type ScenarioDef, runNegative, runScenario } from "./dsl.js";

export function describeScenario(defs: ScenarioDef | readonly ScenarioDef[]): void {
  for (const def of Array.isArray(defs) ? (defs as readonly ScenarioDef[]) : [defs as ScenarioDef]) {
    const label = `${def.id}${def.variant ?? ""} ${def.title}`;
    describe(label, () => {
      const res = runScenario(def);
      it("every scripted event got the disposition the script expects, and the designated outcome is reached", () => {
        expect(res.reached, `${label}: final halt ${res.final.halt ?? "unset"}`).toBe(true);
      });
      it("no state clause and no transition clause is violated after any event", () => {
        expect(res.run.violations).toEqual([]);
        expect(res.run.checked).toBe(res.events.length);
      });
      it("the independent oracle agrees with the reducer on every event and every projection", () => {
        expect(res.oracle.first).toBeUndefined();
        expect(res.oracle.counts.agree).toBe(res.events.length);
        expect(res.oracle.counts.abstained).toBe(0);
      });
      it("the goals hold: G01 within the event bound, G02 where a run has any return", () => {
        expect(res.g01).toEqual([]);
        expect(res.final.log.length).toBeLessThanOrEqual(def.maxEvents);
        if (res.final.log.some((e) => e.event.kind === "submitReturn")) expect(res.g02).toEqual([]);
      });
      it("every traced key path names events that exist, in order", () => {
        for (const p of def.paths ?? []) {
          const idx = p.marks.map((m) => res.run.marks[m]);
          expect(idx.every((i) => i !== undefined), `${p.name}: ${p.marks.filter((m) => res.run.marks[m] === undefined).join(",")}`).toBe(true);
          expect([...idx].sort((a, b) => (a as number) - (b as number))).toEqual(idx);
        }
      });
      for (const neg of def.negatives ?? []) {
        it(`negative: ${neg.name}`, () => {
          const r = runNegative(def, neg);
          expect(r.gate).toBe(neg.reason);
          expect(r.violations).toEqual([]);
          expect(r.reachedAll).toBe(neg.stillReaches === true);
        });
      }
    });
  }
}

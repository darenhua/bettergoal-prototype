// A rejected or duplicate event leaves the protected state unchanged (I08.T2): the hash of everything but
// `log`, `fuel` and `halt` is identical before and after, for every rejection reason and every kind. Only the
// audit log and fuel advance.

import { describe, expect, it } from "vitest";
import { REASON_CLASS } from "../contract/rejection.js";
import { FUEL_COST } from "../contract/events.js";
import { protectedHash, stateHash } from "../core/step.js";
import { ALL_CASES } from "./core-cases-all.js";
import { stepOnce } from "./core-harness.js";
import { s01Witness } from "./fixtures/s01-witness.js";
import { prefix } from "./core-cases.js";

const rejecting = ALL_CASES.filter((c) => c.reason !== "accepted");

describe("a rejected or duplicate event leaves the protected-state hash unchanged", () => {
  for (const c of rejecting) {
    it(`${c.kind} ${c.reason}: ${c.name}`, () => {
      const pre = c.pre();
      const t = stepOnce(pre, c.event(pre));
      const post = t.result.state;
      expect(protectedHash(post)).toBe(protectedHash(pre));
      expect(post.log).toHaveLength(pre.log.length + 1);
      expect(post.log.slice(0, -1)).toEqual(pre.log);
      const e = post.log.at(-1)!;
      expect(e.disposition.kind === "accepted").toBe(false);
      expect(post.fuel.remaining).toBe(pre.fuel.remaining - e.fuel);
      expect(t.result.rejection === undefined).toBe(e.disposition.kind === "duplicate");
    });
  }

  it("the table covers every rejection reason and every event kind", () => {
    const reasons = new Set(rejecting.map((c) => c.reason));
    for (const r of Object.keys(REASON_CLASS)) expect(reasons, r).toContain(r);
    const kinds = new Set(rejecting.map((c) => c.kind));
    for (const k of Object.keys(FUEL_COST)) expect(kinds, k).toContain(k);
  });

  it("a rejection carries the class the contract fixes for its reason", () => {
    for (const c of rejecting.filter((x) => x.reason !== "duplicate")) {
      const pre = c.pre();
      const r = stepOnce(pre, c.event(pre)).result.rejection!;
      expect(r.class).toBe(REASON_CLASS[r.reason]);
    }
  });

  it("a rejected event charges its fuel; after halt it charges none; a duplicate charges its kind's cost", () => {
    const pre = prefix(2);
    const dup = stepOnce(pre, s01Witness[1]!).result.state.log.at(-1)!;
    expect(dup.disposition.kind).toBe("duplicate");
    expect(dup.fuel).toBe(FUEL_COST.dispatch);
    const halted = prefix(17);
    const afterHalt = stepOnce(halted, { ...s01Witness[1]!, id: "ev:late" }).result.state;
    expect(afterHalt.log.at(-1)!.fuel).toBe(0);
    expect(afterHalt.fuel).toEqual(halted.fuel);
    expect(stateHash(afterHalt)).not.toBe(stateHash(halted));
    const dupHalted = stepOnce(halted, s01Witness[1]!).result.state.log.at(-1)!;
    expect(dupHalted.disposition.kind).toBe("duplicate");
    expect(dupHalted.fuel).toBe(0);
  });
});

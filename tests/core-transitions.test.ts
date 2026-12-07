// Unit fixtures for every transition family: for each case, fold the pre-state's events, apply the case's event,
// and require the exact outcome (accepted, duplicate or one rejection reason) with every invariant clause clean.

import { describe, expect, it } from "vitest";
import { ALL_CASES } from "./core-cases-all.js";
import { stepOnce } from "./core-harness.js";

describe.each([...new Set(ALL_CASES.map((c) => c.kind))])("%s", (kind) => {
  for (const c of ALL_CASES.filter((x) => x.kind === kind)) {
    it(`${c.reason}: ${c.name}`, () => {
      const pre = c.pre();
      const t = stepOnce(pre, c.event(pre));
      const got = t.result.rejection ? t.result.rejection.reason : t.result.state.log.at(-1)!.disposition.kind === "duplicate" ? "duplicate" : "accepted";
      expect(got).toBe(c.reason);
      expect(t.violations).toEqual([]);
      c.after?.(t);
    });
  }
});

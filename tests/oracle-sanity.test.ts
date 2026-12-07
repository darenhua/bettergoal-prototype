// The sanity mutant: deliberately wrong steps the oracle must disagree with, and a faithful one it must agree
// with. The faithful toy is the oracle's own fold rendered as a State, so its agreement is a plumbing check
// (driver, harness, renderer), not evidence about the real reducer. The mutants are the evidence that the
// harness can fail: each is caught on a named event or projection.

import { describe, expect, it } from "vitest";
import type { Event, Step } from "../contract/index.js";
import { generateAll, traceOf, type Instance } from "../sim/hostile.js";
import { makeRng } from "../sim/prng.js";
import { happyPath, racePath } from "../sim/scripts.js";
import { type Mutation, makeToyStep, naiveStep } from "../sim/toy-step.js";
import { compareWithOracle } from "./oracle/compare.js";

const { scripts, instances } = generateAll(1, makeRng(1));
const instance = (cls: string, note?: string): { events: Event[]; i: Instance } => {
  const i = instances.find((x) => x.class === cls && (note === undefined || x.note.includes(note)))!;
  return { events: traceOf(scripts.find((s) => s.name === i.script)!, i), i };
};

describe("compareWithOracle on a faithful toy", () => {
  it("agrees on both honest scripts and on every hostile instance of seed 1", () => {
    for (const s of [happyPath(1), racePath(1)]) {
      const r = compareWithOracle(makeToyStep(), s.events);
      expect(r.ok, JSON.stringify(r.first)).toBe(true);
      expect(r.counts.abstained).toBe(0);
    }
    let checked = 0;
    for (const i of instances) {
      const r = compareWithOracle(makeToyStep(), traceOf(scripts.find((s) => s.name === i.script)!, i));
      expect(r.ok, `${i.class}: ${JSON.stringify(r.first)}`).toBe(true);
      checked++;
    }
    expect(checked).toBeGreaterThan(80);
  });

  it("compares exact reasons, not only the class", () => {
    const { events } = instance("double_settle", "settle a settled");
    const wrongReason: Step = (s, e) => {
      const r = makeToyStep()(s, e);
      const entry = r.state.log.at(-1)!;
      if (entry.disposition.kind !== "rejected" || entry.disposition.rejection.reason !== "reservation_settled") return r;
      // same class (precondition), different reason
      const rejection = { event: e.id, reason: "invalid_lifecycle", class: "precondition" } as const;
      return { ...r, rejection, state: { ...r.state, log: [...r.state.log.slice(0, -1), { ...entry, disposition: { kind: "rejected", rejection } }] } };
    };
    const r = compareWithOracle(wrongReason, events);
    expect(r.ok).toBe(false);
    expect(r.first).toMatchObject({ outcome: "class_only", predicted: "reject:reservation_settled", observed: "reject:invalid_lifecycle" });
  });
});

describe("sanity mutants: the oracle demonstrably disagrees", () => {
  const cases: { mutation: Mutation; cls: string; note: string; outcome: string; where: RegExp }[] = [
    { mutation: "acceptAll", cls: "double_settle", note: "settle a settled", outcome: "disagree", where: /reject:reservation_settled/ },
    { mutation: "acceptAll", cls: "wrong_scope", note: "another node's sheet", outcome: "disagree", where: /reject:malformed_payload/ },
    { mutation: "doubleSettle", cls: "double_settle", note: "settle a settled", outcome: "disagree", where: /reject:reservation_settled/ },
    { mutation: "overspendOk", cls: "overspend", note: "more than the 30 held", outcome: "disagree", where: /reject:overrun/ },
  ];
  for (const c of cases) {
    it(`${c.mutation} is caught on ${c.cls}`, () => {
      const { events } = instance(c.cls, c.note);
      expect(compareWithOracle(makeToyStep("none"), events).ok).toBe(true);
      const r = compareWithOracle(makeToyStep(c.mutation), events);
      expect(r.ok).toBe(false);
      expect(r.first!.outcome).toBe(c.outcome);
      expect(r.first!.predicted).toMatch(c.where);
      expect(r.first!.observed).toBe("accepted");
    });
  }

  it("noRefund (escrow never returns) is caught as a budget projection difference at the first settle", () => {
    for (const s of [happyPath(1), racePath(1)]) {
      const r = compareWithOracle(makeToyStep("noRefund"), s.events);
      expect(r.ok).toBe(false);
      expect(r.first!.outcome).toBe("projection");
      expect(r.first!.kind).toBe("settle");
      expect(r.first!.detail).toMatch(/^budget /);
    }
  });

  it("a step that shares no oracle code (accepts everything, changes nothing) is caught", () => {
    const r = compareWithOracle(naiveStep, happyPath(1).events);
    expect(r.ok).toBe(false);
    expect(["projection", "disagree"]).toContain(r.first!.outcome);
  });

  it("with keepGoing the harness counts every divergence of a mutant, not only the first", () => {
    const r = compareWithOracle(makeToyStep("noRefund"), happyPath(1).events, { keepGoing: true });
    expect(r.counts.projection).toBeGreaterThan(1);
  });
});

describe("harness failure modes", () => {
  const happy = happyPath(1).events;
  it("a throwing step is its own outcome and never escapes", () => {
    const throwing: Step = () => { throw new Error("not implemented: step (FV02)"); };
    const r = compareWithOracle(throwing, happy);
    expect(r.ok).toBe(false);
    expect(r.counts.threw).toBe(1);
    expect(r.first).toMatchObject({ index: 0, kind: "seed", outcome: "threw", detail: "not implemented: step (FV02)" });
    expect(r.events).toBe(1);
  });

  it("a step that forgets the log entry is a protocol violation", () => {
    const r = compareWithOracle((s) => ({ state: s, effects: [] }), happy);
    expect(r.first).toMatchObject({ outcome: "protocol" });
  });

  it("a rejection paired with the wrong class is a protocol violation", () => {
    const { events } = instance("double_settle", "settle a settled");
    const bad: Step = (s, e) => {
      const r = makeToyStep()(s, e);
      const entry = r.state.log.at(-1)!;
      if (entry.disposition.kind !== "rejected") return r;
      const rejection = { ...entry.disposition.rejection, class: "protocol" } as never;
      return { ...r, state: { ...r.state, log: [...r.state.log.slice(0, -1), { ...entry, disposition: { kind: "rejected", rejection } }] } };
    };
    expect(compareWithOracle(bad, events).counts.protocol).toBeGreaterThan(0);
  });

  it("projections can be checked at the end only, or not at all", () => {
    const leak = makeToyStep("noRefund");
    expect(compareWithOracle(leak, happy, { projections: "none" }).ok).toBe(true);
    expect(compareWithOracle(leak, happy, { projections: "end" }).ok).toBe(false);
  });
});

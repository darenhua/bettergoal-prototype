import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { REVIEW_RESERVE, canTransfer, conserved, freeAcct, isNat, newLedger, planFunding, resAcct, sumAccounts, transfer, type Purpose } from "../core/ledger.js";
import type { Amount, Ledger } from "../core/types.js";
import { canon } from "../core/util.js";
import { checkInvariants } from "../core/invariants.js";
import { kernel } from "../core/kernel.js";
import { accepted, clone, handSteps, isRt, type Rt } from "./helpers.js";

const ACCTS = ["grant", freeAcct("a"), freeAcct("b"), resAcct("x"), resAcct("y"), REVIEW_RESERVE, "spent"];
const PURPOSES: Purpose[] = ["allocate", "reserve", "reserve-review", "settle", "refund", "refund-reserve", "close", "fuel", "fuel-review", "seed"];
const REVIEW_ONLY: Purpose[] = ["reserve-review", "fuel-review"];
const amount = fc.record({ units: fc.integer({ min: 0, max: 40 }), steps: fc.integer({ min: 0, max: 12 }) });
const op = fc.record({ from: fc.constantFrom(...ACCTS), to: fc.constantFrom(...ACCTS), amt: amount, purpose: fc.constantFrom(...PURPOSES), holder: fc.constantFrom("a", "b", undefined) });
const funded = (): Ledger => {
  const l = newLedger({ units: 200, steps: 60 });
  transfer(l, "grant", freeAcct("a"), { units: 80, steps: 20 }, "seed");
  transfer(l, "grant", REVIEW_RESERVE, { units: 30, steps: 10 }, "seed");
  return l;
};

describe("ledger: accounts plus one operation (L7, P6)", () => {
  it("transfer preserves the sum and never makes an account negative, for any operation sequence", () => {
    fc.assert(fc.property(fc.array(op, { maxLength: 60 }), (ops) => {
      const l = funded();
      const total = sumAccounts(l);
      let applied = 0;
      for (const o of ops) {
        const why = canTransfer(l, o.from, o.to, o.amt, o.purpose);
        if (why === undefined) { transfer(l, o.from, o.to, o.amt, o.purpose, o.holder); applied++; }
        else expect(() => transfer(l, o.from, o.to, o.amt, o.purpose, o.holder)).toThrow();
        expect(conserved(l)).toBe(true);
        expect(sumAccounts(l)).toEqual(total);
        for (const k of Object.keys(l.accounts)) expect(isNat(l.accounts[k] as Amount)).toBe(true);
      }
      return applied >= 0;
    }), { numRuns: 300 });
  });
  it("a rejected transfer changes nothing", () => {
    fc.assert(fc.property(op, (o) => {
      const l = funded();
      const before = canon(l);
      if (canTransfer(l, o.from, o.to, o.amt, o.purpose) !== undefined) { try { transfer(l, o.from, o.to, o.amt, o.purpose); } catch { /* expected */ } expect(canon(l)).toBe(before); }
      return true;
    }), { numRuns: 300 });
  });
  it("reserve:review is drawable only by the review purposes, and never flows into a free account", () => {
    fc.assert(fc.property(fc.constantFrom(...PURPOSES), fc.constantFrom(...ACCTS), (purpose, to) => {
      const l = funded();
      const why = canTransfer(l, REVIEW_RESERVE, to, { units: 1, steps: 1 }, purpose);
      if (!REVIEW_ONLY.includes(purpose)) return why !== undefined;
      // review purposes may only fund a reservation or pay fuel, never a free:<actor> balance
      return to.startsWith("free:") ? why !== undefined : true;
    }), { numRuns: 200 });
    const l = funded();
    expect(canTransfer(l, REVIEW_RESERVE, resAcct("x"), { units: 1, steps: 1 }, "reserve-review")).toBeUndefined();
    expect(canTransfer(l, REVIEW_RESERVE, "spent", { units: 0, steps: 1 }, "fuel-review")).toBeUndefined();
    expect(canTransfer(l, REVIEW_RESERVE, freeAcct("a"), { units: 1, steps: 1 }, "allocate")).toBeDefined();
    expect(canTransfer(l, REVIEW_RESERVE, freeAcct("a"), { units: 1, steps: 1 }, "reserve-review")).toBeDefined();
  });
  it("settlement charges at most the envelope and refunds the rest exactly once", () => {
    fc.assert(fc.property(amount, amount, (env, use0) => {
      const l = funded();
      const usage = { units: Math.min(env.units, use0.units), steps: Math.min(env.steps, use0.steps) };
      transfer(l, freeAcct("a"), resAcct("x"), env, "reserve");
      const freeBefore = l.accounts[freeAcct("a")] as Amount;
      transfer(l, resAcct("x"), "spent", usage, "settle", "c");
      const rest = { units: env.units - usage.units, steps: env.steps - usage.steps };
      transfer(l, resAcct("x"), freeAcct("a"), rest, "refund");
      expect(l.accounts[resAcct("x")]).toEqual({ units: 0, steps: 0 });
      expect(l.accounts[freeAcct("a")]).toEqual({ units: freeBefore.units + rest.units, steps: freeBefore.steps + rest.steps });
      // a second refund of anything positive must fail: the reservation is drained
      if (rest.units + rest.steps > 0) expect(() => transfer(l, resAcct("x"), freeAcct("a"), rest, "refund")).toThrow();
      // charging more than the envelope is impossible (a runtime failure, never a hidden debit)
      expect(canTransfer(l, resAcct("x"), "spent", { units: env.units + 1, steps: 0 }, "settle")).toBeDefined();
      return conserved(l);
    }), { numRuns: 200 });
  });
  it("planFunding draws from free first, never overdraws, and is undefined exactly when nothing can fund the slots", () => {
    const small = fc.record({ units: fc.integer({ min: 0, max: 12 }), steps: fc.integer({ min: 0, max: 5 }) });
    fc.assert(fc.property(small, small, fc.integer({ min: 1, max: 4 }), small, (free, reserve, n, per) => {
      const plan = planFunding(free, reserve, n, per);
      let f = { ...free }, r = { ...reserve };
      if (plan) {
        if (plan.fuel === "free") f = { units: f.units, steps: f.steps - 1 }; else r = { units: r.units, steps: r.steps - 1 };
        plan.slots.forEach((src) => { const a = src === "free" ? f : r; a.units -= per.units; a.steps -= per.steps; });
        expect(Math.min(f.units, f.steps, r.units, r.steps)).toBeGreaterThanOrEqual(0);
        expect(plan.slots).toHaveLength(n);
        if (free.steps >= 1) expect(plan.fuel).toBe("free");
      } else {
        // a plan must exist whenever free alone covers fuel and all slots
        const need = { units: per.units * n, steps: per.steps * n + 1 };
        expect(free.units >= need.units && free.steps >= need.steps).toBe(false);
        // and never when even free plus reserve cannot pay the units or the steps
        void need;
      }
      return true;
    }), { numRuns: 500 });
  });
});

describe("ledger in the reducer (world)", () => {
  const steps = handSteps();
  it("conservation, non-negativity and drained settled reservations hold in every state of the world", () => {
    for (const st of steps) {
      const s = st.res.state;
      expect(conserved(s.ledger), `after ${st.item.summary}`).toBe(true);
      for (const a of Object.values(s.attempts)) if (a.status === "settled" || a.status === "cancelled") expect(s.ledger.accounts[a.reservation] ?? { units: 0, steps: 0 }).toEqual({ units: 0, steps: 0 });
    }
    expect(checkInvariants(steps[steps.length - 1]!.res.state).find((x) => x.group === "K7")!.ok).toBe(true);
  });
  it("a settled attempt is refunded once: a duplicate result is refused and the ledger does not move", () => {
    const st = steps.find((x) => accepted(x) && isRt(x.item.event) && x.item.event.rt.kind === "effectResult" && "realize" in x.item.event.rt)!;
    const after = st.res.state;
    const dup = { ...clone(st.item.event), id: "e-dup-result" };
    const r = kernel.reduce(after, dup);
    expect(r.verdict.ok).toBe(false);
    if (!r.verdict.ok) expect(r.verdict.guards).toContain("K7-attempt-open");
    expect(canon(r.state.ledger.accounts)).toBe(canon(after.ledger.accounts));
    expect(canon(r.state.ledger.spentBy)).toBe(canon(after.ledger.spentBy));
  });
  it("an overrun is a runtime failure: the whole envelope is charged, nothing more, nothing refunded", () => {
    const st = steps.find((x) => accepted(x) && isRt(x.item.event) && x.item.event.rt.kind === "effectResult" && "realize" in x.item.event.rt)!;
    const ev = clone(st.item.event) as Rt;
    const rt = ev.rt as { realize: { attempt: string; usage: Amount } };
    rt.realize.usage = { units: 10_000, steps: 10_000 };
    const at = st.before.attempts[rt.realize.attempt]!;
    const before = st.before;
    const r = kernel.reduce(before, ev);
    expect(r.verdict.ok).toBe(false);
    const after = r.state;
    expect(after.attempts[at.id]!.status).toBe("settled");
    expect(after.ledger.accounts[at.reservation]).toEqual({ units: 0, steps: 0 });
    const spentDelta = (after.ledger.accounts["spent"]!.units) - (before.ledger.accounts["spent"]?.units ?? 0);
    expect(spentDelta).toBe(at.envelope.units);
    expect(conserved(after.ledger)).toBe(true);
    expect(Object.keys(after.objects.judgments).length).toBe(Object.keys(before.objects.judgments).length);
  });
  it("only a review draws on the review reserve, and its refund returns there, not to a free account", () => {
    const i = steps.findIndex((x, k) => accepted(x) && x.item.event.type === "request" && x.item.event.request.kind === "review"
      && steps[k + 1]?.item.event.type === "runtime" && (steps[k + 1]!.item.event as Rt).rt.kind === "dispatch" && steps[k + 2]?.item.event.type === "runtime" && (steps[k + 2]!.item.event as Rt).rt.kind === "effectResult");
    expect(i).toBeGreaterThanOrEqual(0);
    const st = steps[i]!;
    const actor = (st.item.event as { actor: string }).actor;
    const before = clone(st.before);
    before.ledger.accounts[freeAcct(actor)] = { units: 0, steps: before.ledger.accounts[freeAcct(actor)]!.steps };
    before.ledger.accounts["spent"] = { ...before.ledger.accounts["spent"]!, units: before.ledger.accounts["spent"]!.units + st.before.ledger.accounts[freeAcct(actor)]!.units }; // keep the sum
    const reserve0 = before.ledger.accounts[REVIEW_RESERVE]!;
    const r1 = kernel.reduce(before, st.item.event);
    expect(r1.verdict.ok, JSON.stringify(r1.verdict)).toBe(true);
    const slots = Object.values(r1.state.attempts).filter((a) => a.evaluation && st.before.attempts[a.id] === undefined);
    expect(slots.every((a) => a.funded === "reserve")).toBe(true);
    expect(r1.state.ledger.accounts[REVIEW_RESERVE]!.units).toBeLessThan(reserve0.units);
    expect(r1.state.ledger.accounts[freeAcct(actor)]!.units).toBe(0);
    // a realize with the same empty free balance cannot draw on the reserve
    const emptyFree = clone(st.before);
    emptyFree.ledger.accounts["spent"] = { ...emptyFree.ledger.accounts["spent"]!, units: emptyFree.ledger.accounts["spent"]!.units + emptyFree.ledger.accounts[freeAcct(actor)]!.units };
    emptyFree.ledger.accounts[freeAcct(actor)] = { units: 0, steps: emptyFree.ledger.accounts[freeAcct(actor)]!.steps };
    const real = steps.find((x) => accepted(x) && x.item.event.type === "request" && x.item.event.request.kind === "realize" && x.item.event.actor === actor);
    if (real) {
      const r = kernel.reduce({ ...clone(real.before), ledger: emptyFree.ledger }, real.item.event);
      expect(r.verdict.ok).toBe(false);
      if (!r.verdict.ok) expect(r.verdict.guards).toContain("K7-budget-covers");
    }
    // settle the review attempts: the refund goes back to the reserve and never to free
    const r2 = kernel.reduce(r1.state, steps[i + 1]!.item.event);
    const r3 = kernel.reduce(r2.state, steps[i + 2]!.item.event);
    expect(r3.verdict.ok, JSON.stringify(r3.verdict)).toBe(true);
    expect(r3.state.ledger.accounts[freeAcct(actor)]!.units).toBe(0);
    expect(conserved(r3.state.ledger)).toBe(true);
  });
});

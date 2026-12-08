// L7 / P6: the resource ledger is accounts plus one operation, transfer. Conservation is one lemma:
// transfer preserves the sum, so sum(accounts) == total always. Accounts: grant, free:<actor>, res:<attempt>, reserve:review, spent.
import type { Amount, Ledger } from "./types.js";

export const ZERO: Amount = { units: 0, steps: 0 };
export const add = (a: Amount, b: Amount): Amount => ({ units: a.units + b.units, steps: a.steps + b.steps });
export const sub = (a: Amount, b: Amount): Amount => ({ units: a.units - b.units, steps: a.steps - b.steps });
export const covers = (a: Amount, b: Amount): boolean => a.units >= b.units && a.steps >= b.steps;
export const isNat = (a: Amount): boolean => Number.isInteger(a.units) && Number.isInteger(a.steps) && a.units >= 0 && a.steps >= 0;
export const isZero = (a: Amount): boolean => a.units === 0 && a.steps === 0;

export const freeAcct = (actor: string): string => `free:${actor}`;
export const resAcct = (attempt: string): string => `res:${attempt}`;
export const REVIEW_RESERVE = "reserve:review";

export function newLedger(total: Amount): Ledger {
  return { total: { ...total }, accounts: { grant: { ...total } }, spentBy: {}, fuel: 0 };
}
export const balance = (l: Ledger, acct: string): Amount => l.accounts[acct] ?? ZERO;

export type Purpose = "allocate" | "reserve" | "reserve-review" | "settle" | "refund" | "refund-reserve" | "close" | "fuel" | "fuel-review" | "seed";
// Which (source kind -> destination kind) pairs a purpose may use. reserve:review is drawable only by review purposes.
const kind = (a: string): string => (a.includes(":") ? a.slice(0, a.indexOf(":")) : a) + (a === REVIEW_RESERVE ? ":review" : "");
const RULES: Record<Purpose, [string, string][]> = {
  seed: [["grant", "free"], ["grant", "reserve:review"]],
  allocate: [["free", "free"]],
  reserve: [["free", "res"]],
  "reserve-review": [["reserve:review", "res"]],
  settle: [["res", "spent"]],
  refund: [["res", "free"]],
  "refund-reserve": [["res", "reserve:review"]],
  close: [["free", "free"]],
  fuel: [["free", "spent"]],
  "fuel-review": [["reserve:review", "spent"]],
};

export function canTransfer(l: Ledger, from: string, to: string, amt: Amount, purpose: Purpose): string | undefined {
  if (!isNat(amt)) return "amount must be a non-negative integer";
  if (!RULES[purpose].some(([f, t]) => f === kind(from) && t === kind(to))) return `purpose ${purpose} cannot move ${from} -> ${to}`;
  if (!covers(balance(l, from), amt)) return `account ${from} cannot cover ${amt.units}u/${amt.steps}s`;
  return undefined;
}

/** Mutates the ledger in place (callers hold a private clone). Throws on an illegal transfer: guards must have ruled it out. */
export function transfer(l: Ledger, from: string, to: string, amt: Amount, purpose: Purpose, holder?: string): void {
  const bad = canTransfer(l, from, to, amt, purpose);
  if (bad) throw new Error(`ledger: ${bad}`);
  l.accounts[from] = sub(balance(l, from), amt);
  l.accounts[to] = add(balance(l, to), amt);
  if (to === "spent" && holder) l.spentBy[holder] = add(l.spentBy[holder] ?? ZERO, amt);
  if (purpose === "fuel" || purpose === "fuel-review") l.fuel += amt.steps;
}

export function sumAccounts(l: Ledger): Amount {
  let s = ZERO;
  for (const k of Object.keys(l.accounts)) s = add(s, l.accounts[k] as Amount);
  return s;
}
export const conserved = (l: Ledger): boolean => {
  const s = sumAccounts(l);
  return s.units === l.total.units && s.steps === l.total.steps;
};
export const sumPrefix = (l: Ledger, prefix: string): Amount => {
  let s = ZERO;
  for (const k of Object.keys(l.accounts)) if (k.startsWith(prefix)) s = add(s, l.accounts[k] as Amount);
  return s;
};

/** Funding plan for a review: fuel and each slot reservation come from free balance, else from reserve:review (review only). */
export function planFunding(freeBal: Amount, reserveBal: Amount, slots: number, per: Amount): { fuel: "free" | "reserve"; slots: ("free" | "reserve")[] } | undefined {
  let f = freeBal, r = reserveBal;
  const one: Amount = { units: 0, steps: 1 };
  let fuel: "free" | "reserve";
  if (covers(f, one)) { f = sub(f, one); fuel = "free"; } else if (covers(r, one)) { r = sub(r, one); fuel = "reserve"; } else return undefined;
  const out: ("free" | "reserve")[] = [];
  for (let i = 0; i < slots; i++) {
    if (covers(f, per)) { f = sub(f, per); out.push("free"); }
    else if (covers(r, per)) { r = sub(r, per); out.push("reserve"); }
    else return undefined;
  }
  return { fuel, slots: out };
}

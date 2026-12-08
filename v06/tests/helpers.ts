// Shared test fixtures. The world is built in memory (never read from files that only `npm run replay` writes) and folded once per test file.
import { emptyState, kernel, type ReduceResult } from "../core/kernel.js";
import type { Event, State } from "../core/types.js";
import { buildWorld } from "../world/build.js";
import type { InputItem, WorldInput } from "../world/types.js";

export type Step = { i: number; chapter: string; item: InputItem; before: State; res: ReduceResult };
export type Req = Extract<Event, { type: "request" }>;
export type Rt = Extract<Event, { type: "runtime" }>;

/** Hand-written chapters only (ch1..ch10). The generated long-run chapter has its own test (scale.test.ts). */
export const HAND = /^ch([1-9]|10)$/;

let full: WorldInput | undefined;
export function fullWorld(): WorldInput {
  return (full ??= buildWorld());
}
let hand: WorldInput | undefined;
export function handWorld(): WorldInput {
  if (!hand) {
    const w = fullWorld();
    hand = { ...w, chapters: w.chapters.filter((c) => HAND.test(c.id)) };
  }
  return hand;
}

export function fold(w: WorldInput, k: { reduce: typeof kernel.reduce } = kernel): Step[] {
  let s = emptyState();
  const out: Step[] = [];
  let i = 0;
  for (const ch of w.chapters) {
    for (const item of ch.items) {
      const res = k.reduce(s, item.event);
      out.push({ i: i++, chapter: ch.id, item, before: s, res });
      s = res.state;
    }
  }
  return out;
}
let steps: Step[] | undefined;
export const handSteps = (): Step[] => (steps ??= fold(handWorld()));
export const finalState = (st: Step[]): State => st[st.length - 1]!.res.state;

export const isReq = (e: Event): e is Req => e.type === "request";
export const isRt = (e: Event): e is Rt => e.type === "runtime";
export const registryOf = (e: Event): "request" | "runtime" => (e.type === "request" ? "request" : "runtime");
export const accepted = (st: Step): boolean => st.res.verdict.ok;
export const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

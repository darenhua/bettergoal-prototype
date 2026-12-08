// The FV05 generator. A Plan is a few small integers; `interpret` resolves each op against the LIVE reducer state, so what an op means depends on
// the state it lands in (an honest move from the catalogue, or a hostile injection) and the same Plan always gives the same events. That is what
// makes shrinking work: fast-check shrinks the integers (toward the controller's most natural next step) and drops ops, and every shrunk
// Plan is again a runnable sequence. The events are JSON-cloned as they are sent, so the list IS the replay file.

import * as fc from "fast-check";
import type { Event, Step } from "../../contract/index.js";
import { initialState, step as defaultStep } from "../../core/step.js";
import { type HostileId, inject, preludeEvent } from "./hostile.js";
import { type Ctx, type MoveName, choose } from "./moves.js";
import { worldSeed, SHAPES } from "./world.js";

export type Op = { readonly k: number; readonly a: number; readonly b: number; readonly h: number };
export type Plan = { readonly world: number; readonly shape: number; readonly pre: number; readonly bias: number; readonly ops: readonly Op[] };
export type Tag = { readonly move?: MoveName | "seed"; readonly hostile?: HostileId | "prelude"; readonly note?: string };
export type Run = { readonly plan: Plan; readonly events: readonly Event[]; readonly tags: readonly Tag[] };

export const MAX_OPS = 100;
/** Ops per thousand that inject a hostile event instead of an honest move. */
export const HOSTILE_RATE = 220;

export function interpret(plan: Plan, o: { readonly step?: Step; readonly hostileRate?: number } = {}): Run {
  const stepFn = o.step ?? defaultStep;
  const rate = o.hostileRate ?? HOSTILE_RATE;
  let s = initialState();
  const events: Event[] = [];
  const tags: Tag[] = [];
  const counters: Record<string, number> = {};
  const fresh = (p: string): string => `${p}:g${(counters[p] = (counters[p] ?? 0) + 1)}`;
  const send = (e: Event, tag: Tag): void => {
    const clone = JSON.parse(JSON.stringify(e)) as Event;
    events.push(clone);
    tags.push(tag);
    s = stepFn(s, clone).state;
  };

  const pre = preludeEvent(plan.pre, plan.world, plan.shape, fresh);
  if (pre !== undefined) send(pre, { hostile: "prelude" });
  send(worldSeed(plan.world, plan.shape), { move: "seed" });

  let after = 0;
  for (const op of plan.ops.slice(0, MAX_OPS)) {
    if (s.halt !== undefined && after++ >= 2) break; // a halted run takes at most two late probes, then ends
    const c: Ctx = { s, a: op.a, b: op.b, at: s.clock + (op.a % 5 === 0 ? 1 : 0), fresh, n: events.length, bias: plan.bias };
    if (op.h % 1000 < rate || s.halt !== undefined) {
      const h = inject(c, op.k, events);
      if (h !== undefined) { for (const e of h.events) send(e, { hostile: h.id, ...(h.note ? { note: h.note } : {}) }); continue; }
    }
    const m = choose(c, op.k);
    if (m !== undefined) send(m.event, { move: m.name });
  }
  return { plan, events, tags };
}

const nat = fc.nat({ max: 1_000_000 });
export const opArb: fc.Arbitrary<Op> = fc.record({ k: nat, a: nat, b: nat, h: fc.nat({ max: 999 }) });

/** Plans of 1 to MAX_OPS ops. `size: "max"` spreads the length over the whole range instead of favouring short ones. */
export const planArb: fc.Arbitrary<Plan> = fc.record({
  world: fc.nat({ max: 1_000_000 }),
  shape: fc.nat({ max: SHAPES - 1 }),
  pre: fc.nat({ max: 7 }),
  bias: fc.nat({ max: 3 }),
  ops: fc.array(opArb, { minLength: 1, maxLength: MAX_OPS, size: "max" }),
});

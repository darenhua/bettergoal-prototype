// The generated long-run world (world/scale.ts, "chapter 11") gets a FULL check: K1-K8 on the state after every event and every verdict
// against the script, folded straight through the reducer (no per-frame projections, so thousands of events stay affordable).
// The default run uses a reduced size (same generator, same seed); V06_SCALE=1 runs the full size (about 3,700 events, minutes).
import { describe, expect, it } from "vitest";
import { checkInvariants } from "../core/invariants.js";
import { emptyState, kernel } from "../core/kernel.js";
import { values } from "../core/util.js";
import { buildScaleWorld } from "../world/scale.js";
import type { WorldInput } from "../world/types.js";

function fullCheck(world: WorldInput): { n: number; rejected: number; actors: number; ideas: number; peak: number; max: number; bad: string[]; halted: string | undefined } {
  let s = emptyState();
  const bad: string[] = [];
  let n = 0, rejected = 0, peak = 0;
  for (const ch of world.chapters) {
    for (const it of ch.items) {
      const r = kernel.reduce(s, it.event);
      s = r.state;
      n++;
      if (!r.verdict.ok) rejected++;
      if (r.verdict.ok !== it.expect.ok) bad.push(`${ch.id}#${n} ${it.summary}: expected ${it.expect.ok ? "accept" : "reject"}, got ${JSON.stringify(r.verdict)}`);
      else if (!it.expect.ok && !r.verdict.ok) for (const g of it.expect.guards) if (!r.verdict.guards.includes(g)) bad.push(`${ch.id}#${n} ${it.summary}: missing guard ${g}`);
      for (const x of checkInvariants(s)) if (!x.ok) bad.push(`${ch.id}#${n} ${x.group}: ${x.detail}`);
      peak = Math.max(peak, values(s.actors).filter((a) => a.life === "running").length);
      if (bad.length > 20) break;
    }
  }
  return { n, rejected, actors: Object.keys(s.actors).length, ideas: Object.keys(s.objects.ideas).length, peak, max: s.policy.workers.max, bad, halted: s.halted?.reason };
}

describe("generated long-run world", () => {
  it("reduced size: every event keeps K1-K8 and its scripted verdict, workers stay bounded, the run stops blocked", () => {
    const w = buildScaleWorld(20261208, { children: 5, nodes: 12 });
    const r = fullCheck(w);
    expect(r.bad.slice(0, 20)).toEqual([]);
    expect(r.peak).toBeLessThanOrEqual(r.max);
    expect(r.rejected).toBeGreaterThan(0);
    expect(r.halted).toBe("blocked");
  }, 10 * 60_000);
  it("is deterministic: the same seed gives the same input, and the input survives a JSON round trip", () => {
    const a = buildScaleWorld(7, { children: 3, nodes: 12 });
    const b = buildScaleWorld(7, { children: 3, nodes: 12 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.parse(JSON.stringify(a))).toEqual(a);
  }, 5 * 60_000);
  it.skipIf(!process.env["V06_SCALE"])("full size: every event keeps K1-K8 and its scripted verdict", () => {
    const w = buildScaleWorld();
    const r = fullCheck(w);
    console.log(`scale: ${r.n} events (${r.rejected} refused), ${r.actors} actors, ${r.ideas} ideas, peak running ${r.peak}/${r.max}`);
    expect(r.bad.slice(0, 20)).toEqual([]);
    expect(r.peak).toBeLessThanOrEqual(r.max);
  }, 60 * 60_000);
});

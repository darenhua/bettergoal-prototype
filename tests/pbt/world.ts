// The seeded worlds the FV05 generator starts from. One int (`world`) varies the numbers (budget, fuel, slots, deadline, retries, depth),
// one int (`shape`) varies the DAG. Every world is a valid `seed` built by the same builder FV04's scenarios use (tests/scenarios/seed.ts).

import type { NodeSpec } from "../scenarios/seed.js";
import type { SeedEvent } from "../../contract/index.js";
import { SLOT, buildSeed } from "../scenarios/seed.js";

export const SHAPES = 4;

/** Shape 0: three nodes. 1: adds an experiment and a delegable node. 2: adds prerequisites. 3: shape 1 with scarce slots, fuel and budget. */
export function worldSeed(world: number, shape: number): SeedEvent {
  const w = Math.abs(Math.trunc(world));
  const sh = Math.abs(Math.trunc(shape)) % SHAPES;
  const base: NodeSpec[] = [
    { id: "n:impl", slots: [SLOT.test, SLOT.review], writes: ["src/impl"], compute: 20 },
    { id: "n:doc", slots: [SLOT.test], writes: ["docs"], compute: 12 },
    { id: "n:lib", slots: [SLOT.test], compute: 12 },
  ];
  const extra: NodeSpec[] = [
    { id: "n:spike", slots: [SLOT.test, SLOT.review], output: "experiment", compute: 10 },
    { id: "n:auth", slots: [SLOT.test], compute: 25 },
  ];
  const nodes: NodeSpec[] = sh === 0 ? base : sh === 2
    ? [{ ...base[0]!, prereqs: ["n:lib"] }, { ...base[1]!, prereqs: ["n:impl"] }, base[2]!, ...extra]
    : [...base, ...extra];
  const scarce = sh === 3;
  const deadline = 300 + (w % 700);
  return buildSeed({
    nodes,
    checkpoints: [
      { id: "cp:impl", nodes: ["n:impl"], gates: [], criteria: ["c:root"] } as const,
      ...(sh === 0 ? [] : [{ id: "cp:spike", nodes: ["n:spike"], gates: [], criteria: ["c:root"] } as const]),
    ],
    params: {
      initial: scarce ? 150 + (w % 40) : 200 + (w % 60), reserve: 8 + (w % 12), rootEnvelope: scarce ? 80 : 90 + (w % 25),
      fuel: scarce ? 110 + (w % 90) : 160 + (w % 340), slots: scarce ? 2 : 2 + (w % 3), deadline, maxRetries: 2 + (w % 2), maxDepth: scarce ? 2 : 3 + (w % 2), reviewReserveMin: 5,
    },
  }, "ev:g0");
}

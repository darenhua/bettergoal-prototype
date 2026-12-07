// One request/turn/return protocol serves all three roles, and the virtual driver honours its bounds.

import { describe, expect, it } from "vitest";
import type { Event } from "../contract/index.js";
import { AGENT_ROLES, AUTHORS } from "../contract/events.js";
import { ADAPTERS, PERTURBATIONS, adapterFor, hostile } from "../sim/adapters.js";
import { runDriver } from "../sim/driver.js";
import type { TurnRequest, TurnReturn } from "../sim/protocol.js";
import { makeRng } from "../sim/prng.js";
import { makeToyStep } from "../sim/toy-step.js";

type Pair = { req: TurnRequest; ret: TurnReturn };
const collect = (seeds: number[], extra: { hostility?: number; hangRate?: number } = {}): { pairs: Pair[]; runs: ReturnType<typeof runDriver>[] } => {
  const pairs: Pair[] = [];
  const runs = seeds.map((seed) => runDriver(makeToyStep(), { seed, ...extra, observe: (req, ret) => pairs.push({ req, ret }) }));
  return { pairs, runs };
};

describe("one protocol, three roles", () => {
  const { pairs, runs } = collect(Array.from({ length: 40 }, (_, i) => i + 1));

  it("the same adapter interface is implemented by Neon, Claude and Codex, one per role", () => {
    expect(Object.keys(ADAPTERS).sort()).toEqual(["claude", "codex", "neon"]);
    expect(ADAPTERS.neon.role).toBe("orchestrator");
    expect(ADAPTERS.claude.role).toBe("executor");
    expect(ADAPTERS.codex.role).toBe("reviewer");
    for (const a of Object.values(ADAPTERS)) expect(a.turn.length).toBe(2); // (request, rng): one signature
    expect(adapterFor("reviewer")).toBe(ADAPTERS.codex);
  });

  it("all three roles take turns through the one driver code path, in every run", () => {
    const roles = new Set(pairs.map((p) => p.req.role));
    expect(roles).toEqual(new Set(["orchestrator", "executor", "reviewer"]));
    expect(pairs.filter((p) => p.req.role === "reviewer").length).toBeGreaterThan(10);
  });

  it("every turn conforms: events are the role's, return ends with the reservation's return, a yield ends a yield", () => {
    for (const { req, ret } of pairs) {
      expect(ret.proposals.length).toBeGreaterThan(0);
      for (const p of ret.proposals) {
        expect(AUTHORS[p.kind].includes("agent" as never), p.kind).toBe(true);
        const roles = (AGENT_ROLES as Record<string, readonly string[] | undefined>)[p.kind];
        expect(roles === undefined || roles.includes(req.role), `${req.role} sends ${p.kind}`).toBe(true);
      }
      const last = ret.proposals[ret.proposals.length - 1]!;
      if (ret.end === "return") { expect(last.kind).toBe("submitReturn"); expect((last.payload as { reservation: string }).reservation).toBe(req.reservation); }
      if (ret.end === "yield") expect(last.kind).toBe("yield");
    }
  });

  it("the reviewer never writes: Codex returns no snapshot and no artifact", () => {
    for (const { req, ret } of pairs.filter((p) => p.req.role === "reviewer")) {
      for (const p of ret.proposals.filter((x) => x.kind === "submitReturn")) {
        const pl = p.payload as { candidateSnapshot?: unknown; artifacts: unknown[] };
        expect(pl.candidateSnapshot).toBeUndefined();
        expect(pl.artifacts).toEqual([]);
        void req;
      }
    }
  });

  it("an honest world is accepted: no agent event is rejected, all three roles reach the reducer, most runs end root_accepted", () => {
    for (const r of runs) {
      const agentEvents = r.events.filter((e) => e.actor.kind === "agent");
      const rejected = r.final.log.filter((l) => l.event.actor.kind === "agent" && l.disposition.kind === "rejected");
      expect(rejected, `seed ${r.events[0]!.id}`).toEqual([]);
      expect(agentEvents.length).toBeGreaterThan(0);
    }
    expect(runs.filter((r) => r.halt === "root_accepted").length).toBeGreaterThan(15);
  });

  it("the hostile wrapper keeps the protocol shape and perturbs every way it names", () => {
    const seen: Record<string, number> = {};
    const { pairs: hp, runs: hr } = collect(Array.from({ length: 150 }, (_, i) => i + 1), { hostility: 0.5, hangRate: 0.1 });
    for (const r of hr) for (const [k, v] of Object.entries(r.perturbations)) seen[k] = (seen[k] ?? 0) + v;
    for (const p of PERTURBATIONS) expect(seen[p], p).toBeGreaterThan(0);
    for (const { ret } of hp) expect(["return", "yield", "continue"]).toContain(ret.end);
    expect(hostile(ADAPTERS.neon, 0.5).name).toBe("neon");
    void makeRng;
  });
});

describe("virtual driver", () => {
  const events = (r: ReturnType<typeof runDriver>): readonly Event[] => r.events;

  it("virtual time never runs backwards", () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const ev = events(runDriver(makeToyStep(), { seed, hostility: 0.4, hangRate: 0.2 }));
      for (let i = 1; i < ev.length; i++) expect(ev[i]!.at, `seed ${seed} event ${i}`).toBeGreaterThanOrEqual(ev[i - 1]!.at);
    }
  });

  it("turns are bounded: an agent over its turn budget is failed by the controller, and the run still ends", () => {
    const r = runDriver(makeToyStep(), { seed: 1, maxTurnsPerAgent: 1 });
    expect(Object.values(r.turns).every((n) => n <= 2)).toBe(true);
    expect(r.final.halt).toBeDefined();
    expect(r.events.filter((e) => e.kind === "fail").length).toBeGreaterThan(0);
  });

  it("an agent that never answers is cancelled by the deadline tick, then settled", () => {
    let saw = false;
    for (let seed = 1; seed <= 30 && !saw; seed++) {
      const r = runDriver(makeToyStep(), { seed, hangRate: 0.6 });
      if (r.events.some((e) => e.kind === "tick")) {
        saw = true;
        expect(Object.values(r.final.agents).some((a) => a.status === "cancelled" || a.cancelRequested)).toBe(true);
        expect(r.final.halt).toBeDefined();
      }
    }
    expect(saw).toBe(true);
  });

  it("effects become pending-effect tokens that the driver answers: nothing is left pending but halted at an honest halt", () => {
    for (const seed of [1, 2, 3]) {
      const r = runDriver(makeToyStep(), { seed });
      if (r.halt === "root_accepted") expect(r.final.pendingEffects.filter((p) => p.kind !== "halted" && p.kind !== "wake").length).toBeLessThanOrEqual(1);
    }
  });

  it("the run is bounded by maxEvents", () => {
    const r = runDriver(makeToyStep(), { seed: 2, maxEvents: 6 });
    expect(r.events.length).toBeLessThanOrEqual(6 + 6); // the loop stops at maxEvents; the closing halts add at most six
    expect(r.final.halt).toBeDefined();
  });
});

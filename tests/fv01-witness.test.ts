// FV01: the minimal S01 witness is type-valid against Event and the contract tables are total.
// The trace is not replayed by a reducer here (none until FV02). `haltCheck` is a partial fold over
// only the event kinds S01 uses, written from contract v2 §8.2, §8.4 and §10, that tracks exactly
// what the blocked_on_human rule reads: active actors, pending effects, the verify and integrate
// rows of the halt frontier, and open questions (D013).

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Event, EventKind, Ref, VerifierSlot } from "../contract/index.js";
import { ADAPTER_COMMANDS, AGENT_ROLES, AUTHORS, EVENT_FAMILIES, FUEL_COST } from "../contract/events.js";
import { s01Witness } from "./fixtures/s01-witness.js";
import { step, makeStep, deriveFrontier, isLegal, select, projectResults } from "../core/step.js";
import { seedState } from "./fixtures/states.js";
import { seedEvent } from "./fixtures/world.js";

const json = JSON.parse(readFileSync(new URL("./fixtures/s01-witness.json", import.meta.url), "utf8")) as unknown;

describe("S01 witness", () => {
  it("the JSON fixture deep-equals its type-checked TypeScript twin (npm run fixtures:witness regenerates it)", () => {
    expect(json).toEqual(JSON.parse(JSON.stringify(s01Witness)));
  });
  it("is a bootstrap trace: seed first, no acceptance, a human question, an honest halt", () => {
    const kinds = s01Witness.map((e) => e.kind);
    expect(kinds[0]).toBe("seed");
    expect(kinds).not.toContain("commit");
    expect(kinds).not.toContain("integrate");
    expect(kinds).not.toContain("qualify");
    expect(kinds).toContain("raiseQuestion");
    expect(s01Witness.at(-1)).toMatchObject({ kind: "halt", payload: { reason: "blocked_on_human" } });
    expect(new Set(s01Witness.map((e) => e.id)).size).toBe(s01Witness.length);
  });
});

type HaltCheck = { active: string[]; pending: string[]; verify: string[]; integrate: string[]; openQuestions: number; lastIsHalt: boolean };

function haltCheck(events: readonly Event[]): HaltCheck {
  const ACTIVE = ["queued", "running", "waiting"];
  const slots = new Map<string, readonly VerifierSlot[]>();
  const agents = new Map<string, { status: string; parent?: string; purpose: string; node: string; contract: string }>();
  const reservationActor = new Map<string, string>();
  const pending = new Set<string>();
  const done: { node: string; contract: string }[] = [];
  const judged: { node: string; contract: string; slot: string; verdict: string }[] = [];
  let dagV = 1;
  let openQuestions = 0;
  const r = (x: Ref): string => `${x.id}@${x.v}`;
  for (const e of events) {
    switch (e.kind) {
      case "seed":
        for (const sh of e.payload.results) slots.set(r(sh), sh.content.slots);
        agents.set(e.payload.rootAgent.id, { status: "queued", purpose: "work", node: `dag:root@1/${e.payload.rootAgent.assignment.node}`, contract: r(e.payload.rootAgent.assignment.contract) });
        reservationActor.set(e.payload.rootAgent.reservation, e.payload.rootAgent.id);
        break;
      case "proposePlan":
        dagV = e.payload.dag.v;
        for (const sh of e.payload.results) slots.set(r(sh), sh.content.slots);
        break;
      case "requestSpawn": {
        const a = e.payload.assignment;
        agents.set(e.payload.child, { status: "queued", parent: e.actor.agent, purpose: e.payload.purpose, node: `${r(a.dag)}/${a.node}`, contract: r(a.contract) });
        reservationActor.set(e.payload.reservation, e.payload.child);
        break;
      }
      case "dispatch":
        agents.get(e.payload.agent)!.status = "running";
        pending.add(`dispatchTurn:${e.payload.agent}`);
        pending.delete(`wake:${e.payload.agent}`);
        break;
      case "checkpoint": {
        const a = agents.get(e.actor.agent)!;
        if (a.parent) pending.add(`wake:${a.parent}`);
        pending.add(`requestReview:rq:${r(e.payload.dag)}/${e.payload.checkpoint}`);
        break;
      }
      case "submitReturn": {
        const a = agents.get(e.actor.agent)!;
        a.status = "returned";
        pending.delete(`dispatchTurn:${e.actor.agent}`);
        if (a.parent) pending.add(`wake:${a.parent}`);
        if (a.purpose === "work" && e.payload.outcome === "completed") {
          done.push({ node: a.node, contract: a.contract });
          for (const s of slots.get(a.contract) ?? []) if (s.required && s.kind === "deterministic") pending.add(`runVerifier:${a.node}/${a.contract}/${s.id}`);
        }
        break;
      }
      case "recordJudgment": {
        const j = e.payload.judgment;
        const node = j.subject.kind === "node" ? `${r(j.subject.dag)}/${j.subject.node}` : "";
        judged.push({ node, contract: r(j.contract), slot: j.slot, verdict: j.verdict });
        pending.delete(`runVerifier:${node}/${r(j.contract)}/${j.slot}`);
        break;
      }
      case "raiseQuestion":
        openQuestions++;
        pending.delete(`requestReview:${e.payload.review}`);
        break;
      case "settle":
        agents.get(reservationActor.get(e.payload.reservation)!)!.status = "closed";
        break;
      default: break;
    }
  }
  for (const [id, a] of agents) if (!ACTIVE.includes(a.status)) pending.delete(`wake:${id}`);
  const current = (node: string): boolean => node.startsWith(`dag:root@${dagV}/`);
  const verify = done.filter((d) => current(d.node)).flatMap((d) => (slots.get(d.contract) ?? [])
    .filter((s) => s.required && s.kind === "deterministic" && !judged.some((j) => j.node === d.node && j.contract === d.contract && j.slot === s.id))
    .map((s) => `${d.node}/${s.id}`));
  const integrate = [...new Set(judged.map((j) => `${j.node}|${j.contract}`))].filter((nc) => {
    const [node, contract] = nc.split("|") as [string, string];
    const req = (slots.get(contract) ?? []).filter((s) => s.required);
    return req.length > 0 && req.every((s) => judged.some((j) => j.node === node && j.contract === contract && j.slot === s.id && j.verdict === "accept"));
  });
  return {
    active: [...agents].filter(([, a]) => ACTIVE.includes(a.status)).map(([id]) => id),
    pending: [...pending], verify, integrate, openQuestions, lastIsHalt: events.at(-1)?.kind === "halt",
  };
}

describe("S01 witness ends in a halt contract v2 allows (D013)", () => {
  it("at the halt: no active actor, no pending effect, an empty halt frontier and an open question", () => {
    expect(haltCheck(s01Witness)).toEqual({ active: [], pending: [], verify: [], integrate: [], openQuestions: 1, lastIsHalt: true });
  });
  it("the v1 witness (no test-runner judgment, question on another item) fails the same check", () => {
    const v1 = s01Witness.filter((e) => e.kind !== "recordJudgment").map((e) =>
      e.kind === "raiseQuestion" ? { ...e, payload: { ...e.payload, review: "rq:dag:root@2/cp:review" as const } } : e) as readonly Event[];
    const got = haltCheck(v1);
    expect(got.verify).toEqual(["dag:root@2/n:spike/slot:test"]);
    expect(got.pending.sort()).toEqual(["requestReview:rq:dag:root@2/cp:spike", "runVerifier:dag:root@2/n:spike/sheet:spike@1/slot:test"]);
  });
});

describe("contract tables", () => {
  const kinds = Object.keys(FUEL_COST) as EventKind[];
  it("every event kind belongs to a sub-spec §5 family", () => {
    const covered = new Set<string>(Object.values(EVENT_FAMILIES).flat());
    for (const k of kinds) expect(covered, k).toContain(k);
  });
  it("the six parent adapter commands are agent-authored event kinds", () => {
    for (const c of ADAPTER_COMMANDS) {
      expect(AUTHORS[c]).toEqual(["agent"]);
      expect(AGENT_ROLES[c]?.length).toBeGreaterThan(0);
    }
    expect(AGENT_ROLES.requestSpawn).toEqual(["orchestrator"]);
    expect(AGENT_ROLES.proposeSteering).toEqual(["orchestrator"]);
  });
  it("every event costs at least one unit of fuel", () => {
    for (const k of kinds) expect(FUEL_COST[k]).toBeGreaterThanOrEqual(1);
  });
});

describe("core stub", () => {
  it("importing core is safe; every entry point throws not implemented", () => {
    expect(typeof makeStep(new Set(["fuel"]))).toBe("function");
    expect(() => step(seedState, seedEvent)).toThrow(/not implemented/);
    expect(() => deriveFrontier(seedState)).toThrow(/not implemented/);
    expect(() => select(seedState, { by: "ev:x", scores: {} })).toThrow(/not implemented/);
    expect(() => projectResults(seedState, { kind: "sheet", sheet: "sheet:root" })).toThrow(/not implemented/);
    expect(() => isLegal(seedState, { id: "cand:x", op: "plan", target: { kind: "problem", ref: { id: "p:root", v: 1 } }, motivating: { id: "p:root", v: 1 }, requires: { slots: [], tier: "proposed" }, costBound: 1, deps: [], reviewDue: false, unblocks: 0 })).toThrow(/not implemented/);
  });
});

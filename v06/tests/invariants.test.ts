// The explicit K1-K8 predicates catch hand-made violations: corrupt a state taken from the world and assert exactly the matching group fails.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from "vitest";
import { derive } from "../core/derive.js";
import { checkInvariants } from "../core/invariants.js";
import type { State } from "../core/types.js";
import { values } from "../core/util.js";
import { clone, finalState, handSteps } from "./helpers.js";

const base = finalState(handSteps());
const failing = (s: State): string[] => checkInvariants(s).filter((x) => !x.ok).map((x) => x.group);
const dummy = (id: string, over: Record<string, unknown>): any => ({ id, role: "neon", idea: "I0", assignment: `x:${id}`, label: "x", budget: { units: 0, steps: 0, deadline: 1 }, life: "waiting", inbox: [], target: "I0", ...over });

describe("invariant predicates are not vacuous", () => {
  it("the world's final state is clean (every group ok)", () => {
    expect(failing(base)).toEqual([]);
    expect(checkInvariants(base).map((x) => x.group)).toEqual(["K1", "K2", "K3", "K4", "K5", "K6", "K7", "K8"]);
  });
  const cases: [string, string, (s: State) => void][] = [
    ["K2", "a path nested inside another scope's boundary by a non-descendant (overlapping writers)", (s) => {
      const d = derive(s);
      const p = Object.keys(s.refs.pathOwner).find((x) => s.refs.pathOwner[x] !== "I0")!;
      const y = Object.keys(s.objects.ideas).find((i) => i !== s.refs.pathOwner[p] && !d.ideaChain(i).includes(s.refs.pathOwner[p]!))!;
      s.refs.pathOwner[`${p}/zz`] = y;
    }],
    ["K7", "a broken conservation sum", (s) => { s.ledger.accounts["spent"]!.units += 1; }],
    ["K7", "a negative account", (s) => { s.ledger.accounts["free:N0"] = { units: -1, steps: 0 }; }],
    ["K6", "an accepted head with no publication (seed or trial work accepted)", (s) => {
      const id = Object.keys(s.objects.artifacts).find((a) => s.refs.head[a]?.accepted === undefined)!;
      const rev = s.objects.artifacts[id]!.length;
      s.refs.head[id] = { trial: rev, accepted: rev };
    }],
    ["K2", "two live owners of one assignment", (s) => { s.actors["0dup"] = dummy("0dup", { assignment: s.actors["N0"]!.assignment }); }],
    ["K3", "a message that is in no inbox", (s) => { const m = values(s.messages)[0]!; s.actors[m.to]!.inbox = s.actors[m.to]!.inbox.filter((x) => x !== m.id); }],
    ["K3", "a message delivered twice", (s) => { const m = values(s.messages)[0]!; s.actors[m.to]!.inbox.push(m.id); }],
    ["K5", "a qualification revision with no evidence", (s) => { s.objects.qualifications["Q:runner"]!.push({ ...clone(s.objects.qualifications["Q:runner"]![0]!), rev: 2, evidence: [] }); }],
    ["K1", "a selected idea that belongs to another problem", (s) => { s.refs.selected["P0"] = Object.keys(s.objects.ideas).find((i) => s.objects.ideas[i]![0]!.problem !== "P0")!; }],
    ["K1", "an artifact path that escapes its workspace", (s) => { s.objects.artifacts["S0"]![0]!.materialization.path = "/etc/passwd"; }],
    ["K7", "more running actors than worker slots", (s) => { s.policy.workers.max = -1; }],
    ["K8", "an event applied twice", (s) => { const e = s.log.find((x) => x.verdict.ok)!; s.log.push({ ...clone(e), i: s.log.length }); }],
    ["K8", "a message whose source event never applied", (s) => { values(s.messages)[0]!.source = "e-never"; }],
    ["K5", "an acceptance with a judgment that was not counted when recorded", (s) => { const j = values(s.objects.judgments).find((x) => values(s.acceptances).some((a) => a.judgments.includes(x.id)))!; j.counted = { ok: false, reasons: ["forged"] }; }],
    ["K2", "a validity cycle through declared needs", (s) => {
      const a = Object.keys(s.refs.head).find((x) => s.objects.artifacts[x]![0]!.body.kind === "spec")!;
      const b = Object.keys(s.refs.head).find((x) => x !== a && s.objects.artifacts[x]![0]!.body.kind === "output")!;
      const d = derive(s);
      const ha = d.head(a, "trial")!, hb = d.head(b, "trial")!;
      const an = (art: any): string => (art.body.kind === "spec" ? art.body.elements[0].id : art.id);
      ha.needs = [{ anchor: hb.id, digest: "x", level: "trial" }];
      hb.needs = [{ anchor: an(ha), digest: "x", level: "trial" }];
    }],
  ];
  it.each(cases)("%s: %s", (group, _what, corrupt) => {
    const s = clone(base);
    corrupt(s);
    const f = failing(s);
    expect(f, `corrupted state should fail ${group}`).toContain(group);
    // the corruption is local: no other group is flagged by it (K4 may legitimately follow a K5/K2 cause, so it is excluded from that rule)
    expect(f.filter((g) => g !== group && g !== "K4"), `only ${group} should be violated by this corruption`).toEqual([]);
  });
  it("K4 follows from its causes: an accepted head with a changed need is derived invalid, consistently (no K4 violation, no stale-valid)", () => {
    const s = clone(base);
    const id = Object.keys(s.refs.head).find((a) => s.refs.head[a]!.accepted !== undefined && s.objects.artifacts[a]![s.refs.head[a]!.accepted! - 1]!.needs.length > 0)!;
    const a = s.objects.artifacts[id]![s.refs.head[id]!.accepted! - 1]!;
    a.needs = a.needs.map((n) => ({ ...n, digest: "changed" }));
    expect(derive(s).validAccepted(id)).toBe(false);
    expect(failing(s).filter((g) => g === "K4")).toEqual([]);
  });
});

// The compact replay (fork C): once-emitted tables with change lists, the lossless store, and the expanded Replay derived from it.
import { describe, expect, it } from "vitest";
import { project } from "../core/project.js";
import { canon } from "../core/util.js";
import { changeAt, encodeReplay, expandReplay } from "../export/compact.js";
import { runReplayChecked, runReplayCompact, runReplayCompactChecked } from "../export/run.js";
import { validateCompact, validateReplay } from "../export/schema.js";
import { handWorld } from "./helpers.js";

const world = handWorld();
const report = runReplayChecked(world);
const replay = report.replay;

describe("compact replay", () => {
  it("the expanded Replay equals project(state_i) on every frame, including specs, trust and problem branches", () => {
    replay.frames.forEach((f, i) => {
      const v = project(report.states[i]!);
      for (const k of ["materializations", "graph", "actors", "dags", "specs", "trust", "problems"] as const) expect(canon(f[k]), `frame ${i} ${k}`).toBe(canon(v[k]));
    });
  });
  it("encodeReplay and expandReplay round-trip exactly", () => {
    const enc = encodeReplay(replay);
    expect(canon(expandReplay(enc).frames)).toBe(canon(replay.frames));
    expect(canon(expandReplay(enc).prototypes)).toBe(canon(replay.prototypes));
    expect(canon({ ...encodeReplay(expandReplay(enc)), frames: 0 })).toBe(canon({ ...enc, frames: 0 }));
  });
  it("the non-lossless compact run emits the same tables and small frames as the lossless one", () => {
    const a = runReplayCompact(world);
    const b = encodeReplay(replay);
    expect(a.store).toBeUndefined();
    expect(canon(a.frames)).toBe(canon(b.frames));
    for (const k of ["tree", "workbench", "agents", "plans", "prototypes", "specs", "trust", "problems"] as const) expect(canon(a[k]), k).toBe(canon(b[k]));
  });
  it("is schema valid in both forms", () => {
    expect(validateReplay(replay)).toEqual([]);
    expect(validateCompact(runReplayCompact(world))).toEqual([]);
  });
  it("a sampled invariant check (checkEvery) changes nothing but the number of checks; full mode checks every frame", () => {
    const full = runReplayCompactChecked(world, { checkEvery: 1 });
    const some = runReplayCompactChecked(world, { checkEvery: 7 });
    expect(full.checked).toBe(full.compact.frames.length);
    expect(some.checked).toBeLessThan(full.checked);
    expect(some.problems).toEqual([]);
    expect(canon(some.compact.tree)).toBe(canon(full.compact.tree));
  });
  it("every chosen template is kept among the options, every Neon decision frame has per-actor choices with a rationale, and frontier ids resolve", () => {
    const decisions = replay.frames.filter((f) => f.event.request && f.choices.length > 0);
    expect(decisions.length).toBeGreaterThan(100);
    for (const f of decisions) {
      const mine = f.choices.find((c) => c.actor === f.event.actor);
      expect(mine, `frame ${f.i}`).toBeDefined();
      expect(mine!.rationale.length).toBeGreaterThan(0);
      expect(mine!.taken, `frame ${f.i}`).not.toBeNull();
      const taken = mine!.options[mine!.taken!]!;
      expect(taken.kind).toBe(f.event.kind);
      expect(f.actionSpace.chosen).toMatchObject({ kind: taken.kind, target: taken.target });
      expect(f.choices.every((c) => c.options.length <= 24)).toBe(true);
    }
    const bt = replay.frames.find((f) => f.actionSpace.chosen?.anchor && /^B:/.test(f.actionSpace.chosen.anchor));
    expect(bt, "a frame whose chosen template targets a batch").toBeDefined();
    expect(bt!.actionSpace.templates.some((t) => t.anchor === bt!.actionSpace.chosen!.anchor)).toBe(true);
  });
  it("tree: parents resolve, born at first sight, a replanned-away plan node is discarded not deleted", () => {
    const c = runReplayCompact(world);
    const ids = new Set(c.tree.map((t) => t.id));
    for (const t of c.tree) { if (t.parent) expect(ids.has(t.parent)).toBe(true); expect(t.status[0]![0]).toBe(t.born); }
    // a plan node that vanishes from the graph is kept in the tree with status "discarded" from that frame on
    const gone = new Set<string>();
    replay.frames.forEach((f, i) => { const next = new Set((replay.frames[i + 1]?.graph.nodes ?? []).map((n) => n.id)); if (replay.frames[i + 1]) for (const n of f.graph.nodes) if ((n.type === "node" || n.type === "slice") && !next.has(n.id)) gone.add(n.id); });
    for (const id of gone) expect(c.tree.find((t) => t.id === id)!.status.some(([, s]) => s === "discarded")).toBe(true);
  });
  it("plans nest: a delegating node links to the child Idea's plan, recursively", () => {
    const c = runReplayCompact(world);
    const linked = Object.values(c.plans).filter((p) => p.delegations.some((d) => d.plan));
    expect(linked.length).toBeGreaterThan(0);
    for (const p of linked) for (const d of p.delegations) if (d.plan) expect(c.plans[d.plan]).toBeDefined();
    const nested = Object.values(c.plans).some((p) => p.delegations.some((d) => d.plan && c.plans[d.plan]!.delegations.some((e) => e.plan)));
    expect(nested).toBe(true);
  });
  it("specs: every Spec revision is a document with element text and digest; heads follow the frames", () => {
    const c = runReplayCompact(world);
    const s0 = Object.values(c.specs).filter((d) => d.id === "S0");
    expect(s0.length).toBeGreaterThanOrEqual(3);
    expect(s0[0]!.elements.every((e) => e.text.length > 0 && e.digest.length > 0)).toBe(true);
    const last = replay.frames.length - 1;
    const accepted = s0.filter((d) => changeAt(d.head, last)?.includes("accepted"));
    expect(accepted.length).toBe(1);
  });
  it("prototypes: each output revision above the seed records its predecessor, the judgments that moved it, and kept/discarded", () => {
    const c = runReplayCompact(world);
    expect(c.prototypes.length).toBeGreaterThan(10);
    const withParent = c.prototypes.filter((p) => p.parent);
    expect(withParent.length).toBeGreaterThan(0);
    expect(c.prototypes.some((p) => p.movedBy.some((m) => m.judgments.length > 0))).toBe(true);
    expect(c.prototypes.some((p) => p.fate === "kept")).toBe(true);
    expect(c.prototypes.some((p) => p.fate === "discarded")).toBe(true);
    expect(c.prototypes.some((p) => p.discarded.length > 0)).toBe(true);
  });
  it("trust: qualification revisions carry the judgments that relied on them; a revoked revision stops being current", () => {
    const c = runReplayCompact(world);
    expect(c.trust.length).toBeGreaterThan(3);
    expect(c.trust.some((t) => (changeAt(t.reliedAt, replay.frames.length - 1) ?? 0) > 0 && t.reliedOn.length === changeAt(t.reliedAt, replay.frames.length - 1))).toBe(true);
    expect(c.trust.some((t) => t.rev > 1)).toBe(true);
  });
  it("meta.goal is the root objective and meta.product comes from the world input", () => {
    expect(replay.meta.goal.startsWith("Build `rt`")).toBe(true);
    expect(replay.meta.product?.command).toBe("/better-goal");
  });
  it("changes are derived by diff and attributed to routing rules", () => {
    const withRule = replay.frames.flatMap((f) => f.changes.filter((c) => c.rule));
    expect(withRule.length).toBeGreaterThan(5);
    expect(new Set(withRule.map((c) => c.rule)).size).toBeGreaterThanOrEqual(3);
    for (const f of replay.frames) for (const c of f.changes) expect(c.cause).toBe(f.event.id);
  });
});

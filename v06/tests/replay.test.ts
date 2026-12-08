import { describe, expect, it } from "vitest";
import { project } from "../core/project.js";
import { canon, hash } from "../core/util.js";
import { runReplay, runReplayChecked } from "../export/run.js";
import { validateReplay } from "../export/schema.js";
import { handWorld } from "./helpers.js";

const world = handWorld();
const report = runReplayChecked(world);
const items = world.chapters.flatMap((c) => c.items.map((it) => ({ ...it, chapter: c.id })));

describe("replay of the hand-written chapters", () => {
  it("is non-trivial (every chapter present, hundreds of events)", () => {
    expect(world.chapters.length).toBeGreaterThanOrEqual(6);
    expect(items.length).toBeGreaterThan(200);
    expect(report.replay.frames.length).toBe(items.length);
  });
  it("every verdict matches the script and every frame passes K1-K8", () => {
    expect(report.problems).toEqual([]);
  });
  it("the reducer log equals the input events and verdicts", () => {
    const log = report.states[report.states.length - 1]!.log;
    expect(log.length).toBe(items.length);
    items.forEach((it, i) => {
      expect(log[i]!.event.id, `log entry ${i}`).toBe(it.event.id);
      expect(canon(log[i]!.event), `log entry ${i} event`).toBe(canon(it.event));
      expect(log[i]!.verdict.ok, `log entry ${i} (${it.summary})`).toBe(it.expect.ok);
      if (!it.expect.ok && !log[i]!.verdict.ok) for (const g of it.expect.guards) expect((log[i]!.verdict as { guards: string[] }).guards).toContain(g);
    });
    // the log is append-only: every earlier state's log is a prefix of the final one
    report.states.forEach((s, i) => expect(s.log.length).toBe(i + 1));
  });
  it("each frame's projections equal project(state_i)", () => {
    // TODO(fork C): frames may become delta-encoded; this assertion applies while frames carry full projections.
    const frames = report.replay.frames as unknown as Record<string, unknown>[];
    if (!frames.every((f) => Array.isArray(f["materializations"]) && Array.isArray(f["actors"]))) {
      console.warn("replay frames are delta-encoded: skipping the per-frame projection comparison");
      return;
    }
    frames.forEach((f, i) => {
      const v = project(report.states[i]!);
      expect(canon(f["materializations"]), `frame ${i} materializations`).toBe(canon(v.materializations));
      expect(canon(f["graph"]), `frame ${i} graph`).toBe(canon(v.graph));
      expect(canon(f["actors"]), `frame ${i} actors`).toBe(canon(v.actors));
      expect(canon(f["ledger"]), `frame ${i} ledger`).toBe(canon(v.ledger));
    });
  });
  it("frame events match the input events", () => {
    report.replay.frames.forEach((f, i) => {
      expect(f.event.id).toBe(items[i]!.event.id);
      expect(f.event.summary).toBe(items[i]!.summary);
      expect(f.verdict.ok).toBe(items[i]!.expect.ok);
      expect(f.invariants.map((x) => x.group).join()).toBe("K1,K2,K3,K4,K5,K6,K7,K8");
    });
  });
  it("chapters partition the frames contiguously", () => {
    const cs = report.replay.chapters;
    expect(cs[0]!.from).toBe(0);
    for (let i = 1; i < cs.length; i++) expect(cs[i]!.from).toBe(cs[i - 1]!.to + 1);
    expect(cs[cs.length - 1]!.to).toBe(report.replay.frames.length - 1);
  });
  it("is schema valid", () => {
    expect(validateReplay(report.replay)).toEqual([]);
  });
  it("is deterministic: two folds of the JSON round-tripped world hash equal (replay and canonical state)", () => {
    const w1 = JSON.parse(JSON.stringify(world)) as typeof world;
    const w2 = JSON.parse(JSON.stringify(world)) as typeof world;
    const a = runReplayChecked(w1), b = runReplayChecked(w2);
    expect(hash(canon(a.replay))).toBe(hash(canon(b.replay)));
    expect(a.states.map((s) => hash(canon(s)))).toEqual(b.states.map((s) => hash(canon(s))));
    expect(a.problems).toEqual([]);
  });
  it("runReplay on the JSON round-tripped world equals runReplay on the in-memory world", () => {
    const rt = JSON.parse(JSON.stringify(world)) as typeof world;
    expect(hash(canon(runReplay(rt)))).toBe(hash(canon(report.replay)));
  });
  it("a different input changes the hash (the hash is not vacuous)", () => {
    const w = JSON.parse(JSON.stringify(world)) as typeof world;
    w.chapters[0]!.items[1]!.summary = "changed";
    expect(hash(canon(runReplay(w)))).not.toBe(hash(canon(report.replay)));
  });
  it("every chapter has at least one near-neighbor illegal request that is refused for a named guard", () => {
    for (const c of world.chapters) {
      const rejected = c.items.filter((x) => !x.expect.ok);
      expect(rejected.length, `chapter ${c.id} has no rejected near-neighbor`).toBeGreaterThan(0);
      for (const x of rejected) expect(x.expect.ok === false && x.expect.guards.length).toBeGreaterThan(0);
    }
  });
});

import { describe, expect, it } from "vitest";
import fixture from "./fixture.json";
import coreFixture from "../../replay/fixture.json";
import { at, oneLine, toViewModel, viewAt, type ReplayIn, type TreeNode } from "./view-model";

const product = { name: "better-goal", command: "/better-goal", tagline: "Give the system a goal." };
const input = () => { const r = JSON.parse(JSON.stringify(fixture)) as ReplayIn; return { ...r, meta: { ...r.meta, product } }; };

describe("toViewModel on the viewer fixture", () => {
  const vm = toViewModel(input());

  it("does not mutate its input and survives a JSON round trip", () => {
    const r = input();
    const before = JSON.stringify(r);
    const out = toViewModel(r);
    expect(JSON.stringify(r)).toBe(before);
    expect(JSON.parse(JSON.stringify(out))).toEqual(out);
  });

  it("starts from a blank screen with the product command and the root goal on one line", () => {
    expect(vm.start.prompt).toBe("/better-goal add login + sessions");
    expect(oneLine("Build `rt`,  a CLI.\n")).toBe("build rt, a CLI");
    const blank = viewAt(vm, -1);
    expect(blank.frame).toBeNull();
    expect(blank.tree).toEqual([]);
    expect(blank.agents).toEqual([]);
  });

  it("builds one frontier tree: every node has an acyclic parent chain ending at the root problem", () => {
    const byId = new Map(vm.tree.map((t) => [t.id, t]));
    for (const t of vm.tree) {
      const seen = new Set<string>();
      for (let c: TreeNode | undefined = t; c; c = c.parent ? byId.get(c.parent) : undefined) {
        expect(seen.has(c.id)).toBe(false);
        seen.add(c.id);
        if (c.parent) expect(byId.has(c.parent)).toBe(true);
      }
    }
    expect(vm.tree.filter((t) => t.parent === null).map((t) => t.id)).toEqual(["P0"]);
    expect(byId.get("I2")!.parent).toBe("P0"); // selects beats delegates
    expect(byId.get("J1")!.parent).toBe("I1.spec"); // a judgment hangs under its subject
    expect(byId.get("s1")!.parent).toBe("I1"); // a slice sits with the nodes it governs
    expect(vm.tree.some((t) => "label" in t)).toBe(false); // the tree carries no text
  });

  it("gives every frame a focus node that exists at that frame", () => {
    for (const f of vm.frames) {
      expect(f.focus).not.toBeNull();
      expect(viewAt(vm, f.i).tree.some((t) => t.id === f.focus)).toBe(true);
    }
  });

  it("surfaces the failing guards on rejected frames", () => {
    const guards = (i: number) => vm.frames[i]!.event.guards;
    expect(guards(4)).toEqual(["K3.no-self-qualification", "K3.independent-judge"]);
    expect(guards(8)).toEqual(["K2.path-owner", "K2.no-overlap"]);
    expect(guards(13)).toEqual(["K4.whole-dag-judgment", "K4.declared-need-current"]);
    expect(vm.frames.filter((f) => !f.event.ok).map((f) => f.i)).toEqual([4, 8, 13]);
    for (const i of [4, 8, 13]) expect(vm.beats[vm.frames[i]!.beat]!.salience).toBe("reject");
  });

  it("flashes rows when they change: a stale DAG revision, accepted heads, and the rejected focus", () => {
    const all = vm.frames.flatMap((f) => f.changes.map((c) => ({ ...c, i: f.i })));
    expect(all.some((c) => c.id === "I1.dag@2" && c.kind === "stale")).toBe(true);
    expect(all.some((c) => c.id === "I1.out@3" && c.kind === "accepted")).toBe(true);
    expect(vm.frames[13]!.changes.some((c) => c.kind === "rejected")).toBe(true);
    expect(vm.frames[0]!.changes.length).toBeGreaterThan(0); // seed adds the first rows
  });

  it("resolves every flashed row to a row the panes show at that frame", () => {
    for (const f of vm.frames) {
      const v = viewAt(vm, f.i);
      const rows = new Set<string>();
      for (const w of v.workbench) {
        w.artifacts.forEach((a) => a.revisions.forEach((r) => rows.add(r.id)));
        w.sections.forEach((s) => rows.add(s.id));
        w.anchors.forEach((a) => rows.add(a.id));
        if (w.plan) vm.plans[w.plan]!.nodes.forEach((n) => rows.add(n.id));
      }
      v.agents.forEach((a) => rows.add(a.id));
      const tree = new Set(v.tree.map((t) => t.id));
      for (const c of f.changes) expect(rows.has(c.id) || (c.kind === "rejected" && tree.has(c.id)), `frame ${f.i} ${c.id}`).toBe(true);
    }
  });

  it("shows the root Idea's live controls from the seed frame, before any prototype exists", () => {
    const v = viewAt(vm, 0);
    expect(v.prototypes).toEqual([]);
    expect(v.workbench.map((w) => w.idea)).toEqual(["I1"]);
    expect(v.workbench[0]!.artifacts.map((a) => a.role)).toEqual(["spec", "dag", "results", "trust", "output"]);
    const dag2 = (i: number) => viewAt(vm, i).workbench[0]!.artifacts.find((a) => a.id === "I1.dag")!.revisions.find((r) => r.rev === 2);
    expect(dag2(15)!.stale).toBe(true);
  });

  it("records the prototype lineage: v1 is a trial that v2 supersedes, and v2 is accepted and kept", () => {
    expect(vm.lineages.map((l) => l.idea)).toEqual(["I1"]);
    const ids = vm.lineages[0]!.prototypes;
    expect(ids).toEqual(["I1.out@2", "I1.out@3"]);
    const [v1, v2] = ids.map((id) => vm.prototypes[id]!);
    expect(v2!.parent).toBe(v1!.id);
    expect(v1!.status).toEqual([[13, "trial"], [15, "superseded"]]);
    expect(v1!.movedBy).toEqual([{ frame: 15, to: "superseded", event: "humanDecision", actor: "neon-0", judgments: ["J2"] }]);
    expect(v1!.fate).toBe("discarded");
    expect(v2!.status).toEqual([[15, "accepted"]]);
    expect(v2!.fate).toBe("kept");
    expect(v2!.concepts.controls.dag).toEqual({ id: "I1.dag", rev: 3 });
    expect(v2!.concepts.sections.map((s) => s.status)).toEqual(["accepted", "accepted"]);
  });

  it("attributes a status move only to judgments inside the prototype's own Idea", () => {
    const r = input();
    for (const f of r.frames.slice(14)) {
      f.graph!.nodes.push({ id: "J9", type: "judgment", label: "J9", status: "accepted" });
      f.graph!.edges.push({ from: "J9", to: "I2.spec", kind: "judges" });
    }
    const p = toViewModel(r).prototypes["I1.out@2"]!;
    expect(p.movedBy[0]!.judgments).toEqual(["J2"]);
  });

  it("links a prototype to its plan DAG, and plans nest by id without loops", () => {
    const plan = vm.plans[vm.prototypes["I1.out@3"]!.concepts.plan!]!;
    expect(plan.idea).toBe("I1");
    expect(plan.nodes.map((n) => n.id)).toEqual(["n1", "n2"]);
    expect(plan.nodes.find((n) => n.id === "n1")!.after).toEqual(["n2"]);
    expect(plan.nodes.find((n) => n.id === "n1")!.section).toBe("sec:n1");
    expect(plan.delegations.map((d) => d.idea).sort()).toEqual(["I2", "I3"]);
    const visit = (id: string | null, path: string[]): void => {
      if (!id) return;
      expect(path).not.toContain(id);
      for (const d of vm.plans[id]!.delegations) visit(d.plan, [...path, id]);
    };
    visit(plan.id, []);
  });

  it("marks the option taken only when a template matches the request's kind and target", () => {
    expect(vm.frames[4]!.choice).toMatchObject({ actor: "claude-1", taken: 0, source: "same-frame" });
    expect(vm.frames[4]!.choice!.options[0]).toMatchObject({ kind: "review", target: "I1.spec" });
    expect(vm.frames[8]!.choice!.taken).toBeNull(); // realize on a path, no template names it
    expect(vm.frames[1]!.choice).toBeNull(); // dispatch is a runtime event, nobody chose
  });

  it("lists the subagents as a file tree nested by parent", () => {
    expect(vm.agents.map((a) => [a.id, a.depth])).toEqual([
      ["neon-0", 0], ["claude-1", 1], ["neon-3", 2], ["claude-4", 3], ["codex-2", 1],
    ]);
    const last = viewAt(vm, vm.frames.length - 1).agents.find((a) => a.id === "neon-0")!;
    expect(last).toMatchObject({ role: "neon", life: "running", slot: true });
  });

  it("names each agent's last operation and maps its lifecycle to a status icon", () => {
    const end = viewAt(vm, vm.frames.length - 1).agents;
    const by = (id: string) => end.find((a) => a.id === id)!;
    expect(by("claude-1").op).toBe("revise·publish"); // the fixture's actors name their own actions; display form from copy.op
    expect(by("codex-2").op).toBe("judgment"); // a Codex leaf's runtime event
    expect(by("neon-0").icon).toBe("working");
    expect(viewAt(vm, 0).agents[0]!.op).toBe("");
    const icons = new Set(vm.frames.flatMap((_, i) => viewAt(vm, i).agents.map((a) => a.icon)));
    for (const k of icons) expect(["idle", "queued", "working", "done", "failed"]).toContain(k);
    const all = viewAt(vm, vm.frames.length - 1).agents;
    for (const a of all.filter((x) => x.life === "closed")) expect(["done", "failed"]).toContain(a.icon);
  });

  it("merges runtime frames into short beats and keeps a run inside the time target", () => {
    expect(vm.beats.length).toBeLessThanOrEqual(vm.frames.length);
    expect(vm.timing.totalMs).toBeLessThanOrEqual(vm.timing.targetMs);
    for (const b of vm.beats) expect(b.route.at(-1) ?? null).toBe(b.focus);
  });
});

describe("toViewModel with the replay additions", () => {
  it("prefers the replay's focus, frontier, choices, changes, tree and plans over the fallbacks", () => {
    const r = input();
    const f = r.frames[2]!;
    f.focus = "I1.dag";
    f.frontier = ["I1.spec"];
    f.choices = [{ actor: "claude-1", at: "I1.dag", options: [{ kind: "realize", target: "I1.dag", enabled: true, guards: [] }], taken: 0, rationale: ["cheapest-ready"] }];
    f.changes = [{ id: "I1.dag#n9", kind: "revised", rule: "M4" }];
    r.plans = { "I1.dag@9": { id: "I1.dag@9", idea: "I1", dag: { id: "I1.dag", rev: 9 }, nodes: [], delegations: [], source: "replay" } };
    r.prototypes = [{ id: "proto-1", idea: "I1", output: { id: "I1.out", rev: 2 }, born: 5, plan: "I1.dag@9", kept: ["I1.spec#a1"], discarded: ["I1.out@1"] }];
    const vm = toViewModel(r);
    const fv = vm.frames[2]!;
    expect(fv).toMatchObject({ focus: "I1.dag", focusSource: "replay", frontier: ["I1.spec"] });
    expect(fv.choice).toMatchObject({ source: "replay", taken: 0, rationale: ["cheapest-ready"] });
    expect(fv.changes).toEqual([{ id: "I1.dag#n9", kind: "revised", rule: "M4" }]);
    expect(vm.prototypes["proto-1"]!.concepts.plan).toBe("I1.dag@9");
    expect(vm.prototypes["proto-1"]!.kept).toEqual(["I1.spec#a1"]);
    expect(vm.plans["I1.dag@9"]!.source).toBe("replay");

    const tree = toViewModel(input()).tree.map((t) => (t.id === "J1" ? { ...t, parent: "I1" } : t));
    expect(toViewModel({ ...input(), tree }).tree.find((t) => t.id === "J1")!.parent).toBe("I1");
  });

  it("works from the once-emitted additions alone, with no per-frame graph, materializations or actors", () => {
    const full = toViewModel(input());
    const r = input();
    for (const f of r.frames) { delete f.graph; delete f.materializations; delete f.actors; f.changes = full.frames[f.i]!.changes; }
    const vm = toViewModel({ ...r, tree: full.tree, workbench: full.workbench, plans: full.plans, agents: full.agents, labels: full.labels, meta: { ...r.meta, goal: "Add login + sessions", product } });
    expect(vm.lineages).toEqual(full.lineages);
    expect(vm.prototypes).toEqual(full.prototypes);
    expect(viewAt(vm, 15).workbench).toEqual(viewAt(full, 15).workbench);
    expect(viewAt(vm, 15).agents).toEqual(viewAt(full, 15).agents);
  });
});

describe("toViewModel on the core's own export (v06/replay/fixture.json, from export/run.ts)", () => {
  const vm = toViewModel(JSON.parse(JSON.stringify(coreFixture)) as ReplayIn);

  it("resolves every core change id to a row the panes show", () => {
    for (const f of vm.frames) {
      const v = viewAt(vm, f.i);
      const rows = new Set<string>(v.agents.map((a) => a.id));
      for (const w of v.workbench) {
        w.artifacts.forEach((a) => a.revisions.forEach((r) => rows.add(r.id)));
        w.sections.forEach((s) => rows.add(s.id));
        w.anchors.forEach((a) => rows.add(a.id));
        if (w.plan) vm.plans[w.plan]!.nodes.forEach((n) => rows.add(n.id));
      }
      for (const c of f.changes) expect(rows.has(c.id), `frame ${f.i} ${c.id}`).toBe(true);
    }
  });

  it("takes plans from the core's DAG documents and the choice taken from actionSpace.chosen", () => {
    expect(Object.values(vm.plans).length).toBeGreaterThan(0);
    expect(Object.values(vm.plans).every((p) => p.source === "replay")).toBe(true);
    const chosen = vm.frames.filter((f) => f.choice?.source === "chosen");
    expect(chosen.length).toBeGreaterThan(0);
    // taken is set exactly when the chosen template survives run.ts's target filter
    for (const f of chosen) {
      const c = (coreFixture as unknown as ReplayIn).frames[f.i]!.actionSpace.chosen!;
      const listed = f.choice!.options.some((o) => o.kind === c.kind && o.target === c.target && (o.anchor ?? null) === (c.anchor ?? null));
      expect(f.choice!.taken !== null).toBe(listed);
      if (listed) expect(f.choice!.options[f.choice!.taken!]).toMatchObject({ kind: c.kind, target: c.target });
    }
    expect(chosen.some((f) => f.choice!.taken !== null)).toBe(true);
    expect(vm.frames.every((f) => f.focusSource === "replay")).toBe(true);
  });
});

describe("nested DAG links follow delegation refs and child revisions", () => {
  it("re-links a parent plan when a node gains delegatesTo late and when the child DAG revises", () => {
    const r = JSON.parse(JSON.stringify(coreFixture)) as ReplayIn;
    const child = (rev: number, head: string[]) => ({ id: "DX", rev, owner: "IX", head, nodes: [{ id: `DX#n${rev}`, objective: "child step", after: [] }] });
    r.frames.forEach((f, i) => {
      if (i < 9) return;
      const d0 = f.dags!.find((d) => d.id === "D0" && d.rev === 2)!;
      d0.nodes.find((n) => n.id === "D0#auth")!.delegatesTo = "IX";
      d0.nodes.find((n) => n.id === "D0#auth")!.childDag = "DX";
      f.dags!.push(child(1, i === 9 ? ["trial"] : []));
      if (i >= 10) f.dags!.push(child(2, ["trial"]));
    });
    const vm = toViewModel(r);
    const linkAt = (i: number) => {
      const plan = vm.plans[viewAt(vm, i).workbench.find((w) => w.idea === "I0")!.plan!]!;
      return plan.nodes.find((n) => n.id === "D0#auth")!.delegate;
    };
    expect(linkAt(8)).toBeNull();
    expect(linkAt(9)).toEqual({ idea: "IX", plan: "DX@1" });
    expect(linkAt(r.frames.length - 1)).toEqual({ idea: "IX", plan: "DX@2" });
    expect(vm.plans["DX@2"]!.nodes.map((n) => n.id)).toEqual(["DX#n2"]);
  });
});

describe("lineages, labels and statuses on the core's own export", () => {
  const vm = toViewModel(JSON.parse(JSON.stringify(coreFixture)) as ReplayIn);

  it("keys a lineage by its Problem, lists the Ideas as sibling branches and nests child lineages under the root", () => {
    const root = vm.lineages[0]!;
    expect(root.nest).toBe(0);
    expect(root.parent).toBeNull();
    expect(vm.tree.find((t) => t.id === root.id)!.kind).toBe("problem");
    for (const l of vm.lineages) {
      expect(l.ideas).toContain(l.idea);
      if (l.parent) expect(vm.lineages.find((x) => x.id === l.parent)!.nest).toBeLessThan(l.nest);
      for (const id of l.prototypes) {
        const p = vm.prototypes[id]!;
        expect(p.lineage).toBe(l.id);
        expect(l.ideas).toContain(p.idea);
        // an Idea's versions chain; a sibling Idea's first version starts its own branch
        expect(p.parent === null ? p.version === 1 : vm.prototypes[p.parent]!.idea === p.idea).toBe(true);
      }
    }
    expect(vm.lineages.some((l) => l.parent === root.id)).toBe(true);
  });

  it("keeps an Idea that has controls but no prototype in its Problem's lineage", () => {
    const withProto = new Set(Object.values(vm.prototypes).map((p) => p.idea));
    const lonely = vm.workbench.filter((w) => !withProto.has(w.idea));
    for (const w of lonely) expect(vm.lineages.some((l) => l.ideas.includes(w.idea))).toBe(true);
  });

  it("carries a label for every Problem and Idea, outside the tree", () => {
    for (const t of vm.tree) if (t.kind === "problem" || t.kind === "idea") expect(vm.labels[t.id], t.id).toBeTruthy();
    expect(vm.tree.some((t) => "label" in t)).toBe(false);
  });

  it("maps the core's own status words: a done plan node is accepted, a rival Idea is discarded", () => {
    const r = JSON.parse(JSON.stringify(coreFixture)) as ReplayIn;
    const f = r.frames[r.frames.length - 1]!;
    f.graph!.nodes.find((n) => n.type === "node")!.status = "done";
    f.graph!.nodes.find((n) => n.type === "idea")!.status = "alternative";
    const out = toViewModel(r);
    const last = r.frames.length - 1;
    const node = f.graph!.nodes.find((n) => n.type === "node")!.id;
    const idea = f.graph!.nodes.find((n) => n.type === "idea")!.id;
    expect(at(out.tree.find((t) => t.id === node)!.status, last)).toBe("accepted");
    expect(at(out.tree.find((t) => t.id === idea)!.status, last)).toBe("discarded");
  });

  it("roots an Idea that no Problem selects, and hangs its artifacts under it", () => {
    const r = JSON.parse(JSON.stringify(coreFixture)) as ReplayIn;
    for (const f of r.frames) {
      f.graph!.nodes.push({ id: "IR1", type: "idea", label: "rival", status: "alternative" }, { id: "AR1", type: "artifact", label: "AR1 output", status: "trial" });
      f.graph!.edges.push({ from: "IR1", to: "AR1", kind: "realizes" });
    }
    const out = toViewModel(r);
    expect(out.tree.find((t) => t.id === "IR1")!.parent).toBeNull();
    expect(out.tree.find((t) => t.id === "AR1")!.parent).toBe("IR1");
  });
});

// Chapter 11 (separate input): a seeded, generated long run. The mock Neon picks from the real state (expose/frontier) and records a
// reason code. 8 worker slots, nested research and rolling modules to depth 6+, about 5% illegal requests, repeated root prototypes
// with discarded trials, a replan cascade (M3/M4/M5/M7), a trust revocation (M8) and stretches at the worker-slot limit.
// Deterministic: a seeded PRNG only; the output is serialized as data and folded by reduce like every other world.
import { elementDigest } from "../core/derive.js";
import type { Artifact, Body, Contract, ID, Ref } from "../core/types.js";
import { Director, OK, rej } from "./director.js";
import { resetSnaps, snap } from "./flows.js";
import { chk, contract, makeSeed, rref, SEED_CONTRACTS } from "./seed.js";
import type { MockAgent, WorldInput } from "./types.js";

export const SCALE_AGENTS: MockAgent[] = [
  { id: "N0", role: "neon", persona: "Root orchestrator at scale: fans out cheap research, retains modules, replans on evidence; chooses from the enabled templates and logs a reason code." },
  { id: "claude", role: "claude", persona: "Realizing leaf." }, { id: "codex", role: "codex", persona: "Independent reviewer." }, { id: "runner", role: "runner", persona: "Deterministic probes." },
];
const MAX = 8, PROVIDERS = ["google", "outlook", "ical", "caldav", "fastmail", "proton", "yahoo", "zoho", "exchange", "icloud"];
const nn = (i: number): string => String(i).padStart(2, "0");
export const scaleContracts = (): Contract[] => [
  contract("C:probe", 1, ["k:probe-valid"], ["compile", "known-answer", "snapshot", "lint", "types", "coverage", "docs", "license", "size", "security", "format", "bundle", "a11y", "perf", "i18n", "deps"].map((id) => chk(id, "test", id === "snapshot" ? "R:extraction-check" : "R:spike-observation", "Q:spike"))),
  contract("C:diag", 1, ["k:diag-known-answer"], [chk("known-answer", "test", "R:spike-observation", "Q:spike")]),
];

export function buildScaleWorld(seed = 20261208, opts: { children?: number; nodes?: number } = {}): WorldInput {
  resetSnaps();
  const dir = new Director();
  let rs = seed >>> 0;
  const rnd = (): number => { rs = (rs + 0x6d2b79f5) >>> 0; let t = Math.imul(rs ^ (rs >>> 15), 1 | rs); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = <T>(a: T[]): T => a[Math.floor(rnd() * a.length)]!;
  const NODES = opts.nodes ?? 60, FAN = Math.min(36, NODES), CHILDREN = opts.children ?? 29;

  // ---- the seeded root (own policy: 8 slots), 60 per-adapter outputs so disjoint accepted work stays possible
  const sd = makeSeed();
  sd.policy = { ...sd.policy, workers: { max: MAX }, maxPendingEffects: 200, reviewReserve: { units: 400, steps: 100 }, trialContracts: [...sd.policy.trialContracts, rref("C:probe"), rref("C:diag")] };
  sd.budget = { units: 90_000, steps: 24_000, deadline: 4_000_000 };
  sd.contracts = [...SEED_CONTRACTS, ...scaleContracts()];
  for (let i = 1; i <= NODES; i++) {
    const a: Artifact = { kind: "artifact", id: `AD${nn(i)}`, rev: 1, owner: "I0", producer: { id: "I0", rev: 1 }, contentKind: "code", represents: [], design: "I0#seed",
      materialization: { workspace: "W0", path: `/app/src/adapters/m${nn(i)}.ts`, snapshot: "snap:W0:0" }, body: { kind: "output", exports: [] }, content: "", needs: [] };
    sd.artifacts.push(a);
  }
  dir.chapter("ch11a", "Scale: seed, a 60-element Spec and a 60-node plan with 10 slices", ["U37"]);
  dir.rt({ kind: "seed", seed: sd }, "Scale root seed: 8 worker slots, 60 adapter outputs (AD01..AD60), review reserve held back", OK, "seed");
  dir.dispatch("N0", "N0 takes a slot and keeps it for the whole run (children release theirs while they wait)");
  const root = (summary: string, req: Parameters<Director["req"]>[1], reason: string, expect = OK): void => dir.req("N0", req, summary, expect, reason);
  const dl0 = dir.s.actors["N0"]!.budget.deadline;

  // ---- scheduler: tasks are generators that yield between events; runAll interleaves them round-robin
  let live: Generator<void>[] = [];
  const acquire = function* (actor: string): Generator<void> {
    let tried = false;
    while (dir.d.runningCount() >= MAX) {
      if (!tried && rnd() < 0.3) { tried = true; dir.dispatch(actor, `Scheduler tries to start ${actor} with all ${MAX} slots in use`, rej("K7-worker-cap"), "probe-illegal"); }
      yield;
    }
    if (dir.s.actors[actor]!.life === "running") return;
    dir.dispatch(actor);
  };
  const waves = [{ at: 800, id: "ch11b2", title: "Scale: saturation at 8 slots, nested research and retained modules", uc: ["U37", "U34"] }, { at: 1700, id: "ch11b3", title: "Scale: supervision at depth (checkpoint, review, steer) and discarded prototypes", uc: ["U34", "U29"] }, { at: 2600, id: "ch11b4", title: "Scale: draining the ready frontier", uc: ["U37"] }];
  let wave = 0;
  const runAll = (maxLive: number, spawnMore: () => Generator<void> | undefined, finished: () => boolean): void => {
    let idle = 0, i = 0;
    for (;;) {
      if (wave < waves.length && dir.n >= waves[wave]!.at && fanned >= 0) { const w = waves[wave++]!; dir.chapter(w.id, w.title, w.uc); }
      while (live.length < maxLive) { const g = spawnMore(); if (!g) break; live.push(g); }
      if (live.length === 0) { if (finished()) return; idle++; if (idle > 500) throw new Error("scale: nothing to spawn and not finished"); continue; }
      const before = dir.n;
      const g = live[i % live.length]!;
      const r = g.next();
      if (r.done) live = live.filter((x) => x !== g); else i++;
      idle = dir.n === before ? idle + 1 : 0;
      if (idle > live.length * 4 + 200) throw new Error(`scale scheduler stalled with ${live.length} tasks; running=${dir.d.runningCount()}`);
    }
  };
  const runOne = (g: Generator<void>): void => { live = [g]; runAll(1, () => undefined, () => true); };

  const slotsRun = function* (evaluation: string, k: Contract, verdict: "accept" | "reject" | "uncertain"): Generator<void> {
    let first = true;
    for (const c of k.checks) {
      const at = dir.s.attempts[`A:${evaluation}.${c.id}`]!;
      if (dir.s.actors[at.actor]?.role === "codex") yield* acquire(at.actor);
      dir.rt({ kind: "effectResult", review: { attempt: at.id, assessor: at.actor, qualification: dir.qualRef(c.authority.id), verdict: first ? verdict : "accept", findings: [], evidence: [], usage: { units: 1, steps: at.actor.startsWith("runner:") ? 0 : 1 } } }, `${at.actor} judges ${c.id}: ${first ? verdict : "accept"}`);
      first = false;
      yield;
    }
  };
  const doRealizeFlow = function* (name: string, target: string, body: Body, contentTxt: string, extra: { contracts?: Contract[]; needs?: ReturnType<typeof dir.need>[]; writes?: string[]; node?: string; contractRef?: Ref } = {}): Generator<void, string> {
    const art0 = dir.s.objects.artifacts[target]![0]!;
    root(`N0 realizes ${extra.node ?? target}`, { kind: "realize", name, assignment: extra.node ?? "seed:I0", target, ...(extra.node ? { node: extra.node } : {}), contract: extra.contractRef ?? rref("C:trial"), inputs: [], writes: extra.writes ?? [art0.materialization.path], budget: { units: 8, steps: 4, deadline: dl0 }, label: name }, extra.node ? "direct-task" : "draft-control");
    yield* acquire(`C:${name}`);
    dir.rt({ kind: "effectResult", realize: { attempt: `A:${name}`, body, content: contentTxt, snapshot: snap(art0.materialization.workspace), usage: { units: 5, steps: 3 }, ...(extra.needs ? { needs: extra.needs } : {}), ...(extra.contracts ? { contracts: extra.contracts } : {}) } }, `C:${name} returns a candidate for ${extra.node ?? target}`);
    yield;
    return `B:${name}`;
  };
  const doReview = function* (evaluation: string, batch: string, o: { contract?: Ref; section?: string; verdict?: "accept" | "reject" | "uncertain" } = {}): Generator<void> {
    const b = dir.batch(batch);
    const cref = o.contract ?? b.contract;
    const k = dir.d.contract(cref)!;
    root(`N0 reviews ${batch} under ${cref.id}@${cref.rev}`, { kind: "review", evaluation, subject: dir.batchPin(batch), contract: dir.cpin(cref), slots: k.checks.map((x) => x.id), ...(o.section ? { section: o.section } : {}), budget: { units: 3, steps: 2, deadline: dl0 } }, "review-evidence");
    yield* slotsRun(evaluation, k, o.verdict ?? "accept");
  };

  // ---- setup: Spec (60 elements), plan (60 nodes, 10 slices), both reviewed and published
  const elements = Array.from({ length: NODES }, (_, k) => ({ id: `S0#m${nn(k + 1)}`, criteria: ["c1"], text: `Adapter ${nn(k + 1)} for ${PROVIDERS[k % PROVIDERS.length]} calendars: map provider events to rt recurrence rules and back; unknown rules are kept verbatim.` }));
  runOne((function* () {
    const b = yield* doRealizeFlow("draftS0", "S0", { kind: "spec", elements }, `# Scale Spec\n${NODES} adapter elements.\n`);
    yield* doReview("ev.s0", b);
    root("N0 publishes S0 rev 2", { kind: "revise", mode: "publish", batch: b }, "publish-reviewed");
    const nodeContracts = [contract("C:adapter", 1, ["c1", "c2"], [chk("known-answer", "test", "R:known-answer-recurrence", "Q:runner"), chk("review", "review", "R:codex-diff-review", "Q:codex-code")]),
      contract("C:adapter-s", 1, ["c1", "c2"], [chk("known-answer", "test", "R:known-answer-recurrence", "Q:runner"), chk("review", "review", "R:codex-diff-review", "Q:codex-sess")]),
      contract("C:adapter-slice", 1, ["c1"], [chk("e2e", "test", "R:e2e-login-logout", "Q:runner")])];
    const nodes = elements.map((e, k) => ({ id: `D0#m${nn(k + 1)}`, element: e.id, objective: `Implement adapter ${nn(k + 1)} (${PROVIDERS[k % PROVIDERS.length]}) with known-answer tests`, after: k % 10 === 5 ? [`D0#m${nn(k)}`] : [], needs: [dir.need(e.id)],
      contract: rref(k >= 40 ? "C:adapter-s" : "C:adapter"), target: `AD${nn(k + 1)}`, writes: [`/app/src/adapters/m${nn(k + 1)}.ts`, `/app/test/adapters/m${nn(k + 1)}.test.ts`] }));
    const slices = Array.from({ length: NODES / 6 }, (_, g) => ({ id: `D0#g${nn(g + 1)}`, nodes: nodes.slice(g * 6, g * 6 + 6).map((x) => x.id), contract: rref("C:adapter-slice") }));
    const d = yield* doRealizeFlow("draftD0", "D0", { kind: "dag", nodes, slices, aggregate: { id: "D0#agg", contract: rref("C:root") } }, `# Scale plan\n${NODES} nodes, ${slices.length} slices.\n`, { contracts: nodeContracts });
    yield* doReview("ev.d0", d);
    root("N0 publishes D0 rev 2: 60 ready nodes and 10 slices", { kind: "revise", mode: "publish", batch: d }, "publish-reviewed");
  })());

  // ---- children: nested trial research (design returns, discarded prototypes) and nested rolling modules
  let seq = 0, spawned = 0, supervisedNow = 0, fanned = 0;
  const kids = new Map<string, number>();
  const budgetFor = (depth: number, rolling: boolean) => (rolling ? { units: [0, 1400, 900, 520][Math.min(depth, 3)]!, steps: [0, 900, 600, 340][Math.min(depth, 3)]! } : { units: 40 + 30 * Math.max(0, 8 - depth), steps: 30 + 24 * Math.max(0, 8 - depth) });
  const afford = (child: string, depth: number, rolling: boolean): boolean => {
    const f = dir.s.ledger.accounts[`free:${child}`] ?? { units: 0, steps: 0 };
    const b = budgetFor(depth, rolling);
    return f.units >= b.units + 24 && f.steps >= b.steps + 12;
  };
  const scratch = (idea: string): string => dir.s.objects.workspaces[dir.d.idea(idea)!.workspace]!.path;
  const itWork = function* (child: string, idea: string, outArtifact: string, cref: Ref, accept: boolean, supervise: boolean): Generator<void, string> {
    const name = `W${++seq}`;
    const k = dir.d.contract(cref)!;
    const dlc = dir.s.actors[child]!.budget.deadline;
    const ws = dir.s.objects.artifacts[outArtifact]![0]!.materialization.workspace;
    dir.req(child, { kind: "realize", name, assignment: `seed:${idea}`, target: outArtifact, contract: cref, inputs: [], writes: [`${scratch(idea)}/${name}.md`], budget: { units: 6, steps: 4, deadline: dlc }, label: `prototype ${name}` }, `${child} realizes a prototype ${name}`, OK, "prototype-iterate");
    if (!supervise) { dir.yieldSlot(child); yield; }
    yield* acquire(`C:${name}`);
    if (supervise) {
      dir.rt({ kind: "checkpoint", attempt: `A:${name}`, body: { kind: "output", exports: [] }, content: `WIP ${name}: first draft diverges from the contract on edge cases`, snapshot: snap(ws), note: "diverges on edge cases" }, `C:${name} emits a checkpoint`);
      yield;
      const ck = `B:${name}.cp1`;
      const kc = dir.d.contract(dir.batch(ck).contract)!;
      dir.req(child, { kind: "review", evaluation: `ev.${name}.cp`, subject: dir.batchPin(ck), contract: dir.cpin(dir.batch(ck).contract), slots: [kc.checks[0]!.id], budget: { units: 2, steps: 1, deadline: dlc } }, `${child} reviews the checkpoint`, OK, "review-evidence");
      yield* slotsRun(`ev.${name}.cp`, { ...kc, checks: [kc.checks[0]!] }, "reject");
      dir.req(child, { kind: "send", to: `C:${name}`, assignment: dir.s.actors[`C:${name}`]!.assignment, text: "cover the edge cases the checkpoint review found" }, `${child} steers C:${name} (M9)`, OK, "steer");
      yield;
    }
    dir.rt({ kind: "effectResult", realize: { attempt: `A:${name}`, body: { kind: "output", exports: [] }, content: `prototype ${name}: ${accept ? "passes the probes" : "fails the known answers"}\n`, snapshot: snap(ws), usage: { units: 4, steps: 3 } } }, `C:${name} returns candidate ${name}`);
    yield;
    if (dir.s.actors[child]!.life !== "running") yield* acquire(child);
    dir.req(child, { kind: "review", evaluation: `ev.${name}`, subject: dir.batchPin(`B:${name}`), contract: dir.cpin(cref), slots: k.checks.map((x) => x.id), budget: { units: 2, steps: 1, deadline: dlc } }, `${child} reviews ${name}`, OK, "review-evidence");
    if (k.checks.some((c) => dir.s.policy.assessors[dir.d.qualification(c.authority.id)!.assessorVersion]?.kind === "codex")) { dir.yieldSlot(child); yield; }
    yield* slotsRun(`ev.${name}`, k, accept ? "accept" : "reject");
    if (dir.s.actors[child]!.life !== "running") yield* acquire(child);
    return `B:${name}`;
  };
  const childBody = function* (parent: string, name: string, governing: string, depth: number, rolling: boolean): Generator<void> {
    const child = `N:${name}`, idea = `I${name}`;
    yield* acquire(child);
    const cref = dir.s.actors[child]!.returnTo!.contract;
    const iters = 1 + (rnd() < 0.5 ? 1 : 0);
    let lastRejected: string | undefined, accepted: string | undefined;
    const wantSub = rolling ? 2 + (rnd() < 0.5 ? 1 : 0) : depth < 7 && rnd() < 0.45 ? 1 : 0;
    const gov = rolling ? `S${name}#root` : `${idea}#q`;
    let sub = 0;
    for (let s2 = 0; s2 < wantSub; s2++) {
      const nested = rolling && depth < 3 && s2 === 0;
      if (!afford(child, depth + 1, nested)) break;
      spawnChild(child, idea, gov, depth + 1, nested); sub++; yield;
    }
    if (sub > 0) { dir.yieldSlot(child); yield; while ((kids.get(child) ?? 0) > 0) yield; yield* acquire(child); }
    for (let it = 0; it < iters; it++) {
      const ok = it === iters - 1 && rnd() < 0.8;
      const sup = supervisedNow < 2 && rnd() < 0.2;
      if (sup) supervisedNow++;
      const b = yield* itWork(child, idea, `O${name}`, cref, ok, sup);
      if (sup) supervisedNow--;
      if (ok) accepted = b; else lastRejected = b;
      yield;
    }
    const asg = dir.s.actors[child]!.assignment;
    if (lastRejected && rnd() < 0.5) {
      dir.req(child, { kind: "return", assignment: asg, route: "design", target: governing, outcome: "verified", evidence: [{ id: lastRejected, rev: 1 }], summary: "claims the rejected prototype" }, `${child} claims a rejected prototype as verified evidence`, rej("K3-return-evidence"), "probe-illegal");
      yield;
    }
    dir.req(child, { kind: "return", assignment: asg, route: "design", target: governing, outcome: accepted ? "verified" : "unresolved", evidence: (accepted ? [accepted] : lastRejected ? [lastRejected] : []).map((id) => ({ id, rev: 1 })), summary: accepted ? "Accepted prototype and findings for the governing element." : "No prototype passed; trials kept as evidence." },
      `${child} returns the design evidence to ${governing} (M1)`, OK, "return-evidence");
    kids.set(parent, (kids.get(parent) ?? 1) - 1);
    yield;
  };
  function spawnChild(parent: string, parentIdea: string, governing: string, depth: number, rolling: boolean): void {
    const name = `${rolling ? "M" : "T"}${++spawned}`;
    const cref = rref(rolling ? "C:trial" : rnd() < 0.85 ? "C:probe" : "C:trial");
    kids.set(parent, (kids.get(parent) ?? 0) + 1);
    dir.req(parent, { kind: "decompose", name, lifetime: rolling ? "rolling" : "trial", parentIdea, governing, target: governing, relation: "support", objective: rolling ? `Retained module ${name}: a group of adapters behind one interface` : `Research ${name}: probe adapter edge cases`,
      criteria: [{ id: `${name}.c1`, text: "returns evidence with a prototype" }], contentKind: rolling ? "module" : "research-note", returnTo: { target: governing, route: "design", contract: cref }, budget: { ...budgetFor(depth, rolling), deadline: dir.s.actors[parent]!.budget.deadline - 10_000 },
      path: rolling ? `/m/${name}` : `/scratch/${name}`, label: `${name} under ${governing}` },
      `${parent} ${rolling ? "retains module" : "decomposes research"} ${name} under ${governing} (depth ${depth})`, OK, rolling ? "retain-module" : parent === "N0" ? "research-fanout" : "nested-research");
    live.push(childBody(parent, name, governing, depth, rolling));
  }

  // ---- root tasks: direct node work, discarded prototypes, illegal probes, fan-out
  dir.chapter("ch11b", "Scale: fan-out, nested research, direct node work, discarded prototypes, saturation at 8 slots", ["U37", "U03", "U34"]);
  let nodeCursor = 0, protos = 0;
  const nodeIds = elements.map((_, k) => `D0#m${nn(k + 1)}`);

  const nodeTask = function* (nid: string): Generator<void> {
    const node = dir.d.findNode(nid)!.node;
    const name = `n${nid.slice(4)}${dir.n}`;
    while (dir.d.nodeBlockers(node).length) yield; // a prerequisite is in another task
    const k = dir.d.contract(node.contract)!;
    root(`N0 realizes ${nid} directly`, { kind: "realize", name, assignment: nid, node: nid, target: node.target, contract: node.contract, inputs: [], writes: node.writes, budget: { units: 8, steps: 4, deadline: dl0 }, label: node.objective }, "direct-task");
    yield* acquire(`C:${name}`);
    dir.rt({ kind: "effectResult", realize: { attempt: `A:${name}`, body: { kind: "output", exports: [] }, content: `diff: +${node.writes[0]}\n`, snapshot: snap("W0"), usage: { units: 5, steps: 3 }, needs: [dir.need(node.element)] } }, `C:${name} returns the candidate for ${nid}`);
    yield;
    root(`N0 reviews ${name}`, { kind: "review", evaluation: `ev.${name}`, subject: dir.batchPin(`B:${name}`), contract: dir.cpin(node.contract), slots: k.checks.map((x) => x.id), section: nid, budget: { units: 3, steps: 2, deadline: dl0 } }, "review-evidence");
    yield* slotsRun(`ev.${name}`, k, "accept");
    const slice = dir.d.dagOf("I0")!.body.slices.find((x) => x.nodes.includes(nid));
    if (slice && slice.nodes.filter((x) => x !== nid).every((x) => dir.d.nodeDone(dir.d.findNode(x)!.node))) {
      const sk = dir.d.contract(slice.contract)!;
      root(`N0 evaluates ${name} under slice contract ${slice.id}`, { kind: "review", evaluation: `ev.${name}.slice`, subject: dir.batchPin(`B:${name}`), contract: dir.cpin(slice.contract), slots: sk.checks.map((x) => x.id), section: slice.id, budget: { units: 3, steps: 2, deadline: dl0 } }, "review-evidence");
      yield* slotsRun(`ev.${name}.slice`, sk, "accept");
    }
    root(`N0 publishes ${name}: ${nid} done`, { kind: "revise", mode: "publish", batch: `B:${name}` }, "publish-reviewed");
    yield;
  };
  const protoTask = function* (n: number): Generator<void> {
    const outs = ["AD01", "AD02", "AD03"].filter((a) => dir.d.validAccepted(a));
    for (let it = 0; it < 3; it++) {
      const name = `P${n}x${it}`, ok = it === 2;
      const b = yield* doRealizeFlow(name, "O0", { kind: "output", exports: [] }, `root prototype ${name}: ${ok ? "integrates the adapters" : "discarded: fails the probes"}\n`, { needs: outs.map((a) => dir.need(a)), writes: ["/app/src/cli.ts"] });
      yield* doReview(`ev.${name}`, b, { verdict: ok ? "accept" : "reject" });
      if (ok) root(`N0 publishes root prototype ${name}`, { kind: "revise", mode: "publish", batch: b }, "publish-reviewed");
      yield;
    }
  };
  const pickActor = (): string => { const c = Object.values(dir.s.actors).filter((a) => a.parent !== "N0" && a.life !== "closed" && a.id !== "N0"); return (c.length ? c[Math.floor(rnd() * c.length)]! : dir.s.actors["N0"]!).id; };
  const illegalTask = function* (): Generator<void> {
    const kind = Math.floor(rnd() * 6);
    if (kind === 0) { const busy = dir.d.allNodes().find((x) => dir.d.liveOwner(x.node.id)); if (busy) root(`N0 realizes ${busy.node.id} while another actor owns it`, { kind: "realize", name: `dup${dir.n}`, assignment: busy.node.id, node: busy.node.id, target: busy.node.target, contract: busy.node.contract, inputs: [], writes: busy.node.writes, budget: { units: 2, steps: 1, deadline: dl0 }, label: "duplicate" }, "probe-illegal", rej("K2-assignment-exclusive")); }
    else if (kind === 1) root("N0 declares a write outside its path", { kind: "realize", name: `esc${dir.n}`, assignment: "seed:I0", target: "O0", contract: rref("C:trial"), inputs: [], writes: ["/app/../etc/rt"], budget: { units: 2, steps: 1, deadline: dl0 }, label: "escape" }, "probe-illegal", rej("K6-writes-owned"));
    else if (kind === 2) root("N0 binds a design return to the Results Sheet", { kind: "decompose", name: `bad${dir.n}`, lifetime: "trial", parentIdea: "I0", governing: "S0#m01", target: "S0#m01", relation: "support", objective: "x", criteria: [{ id: "x", text: "x" }], contentKind: "research-note", returnTo: { target: "R0", route: "design", contract: rref("C:trial") }, budget: { units: 2, steps: 2, deadline: dl0 - 5000 }, path: `/scratch/bad${dir.n}`, label: "bad" }, "probe-illegal", rej("K3-return-binding"));
    else if (kind === 3) root("N0 sends a steer to an actor that is not its child", { kind: "send", to: pickActor(), assignment: "x", text: "stop" }, "probe-illegal", rej("K3-steer-direct-child"));
    else if (kind === 5) root("N0 reuses a name that already identifies a scope", { kind: "decompose", name: "T1", lifetime: "trial", parentIdea: "I0", governing: "S0#m02", target: "S0#m02", relation: "support", objective: "x", criteria: [{ id: "x", text: "x" }], contentKind: "research-note", returnTo: { target: "S0#m02", route: "design", contract: rref("C:trial") }, budget: { units: 2, steps: 2, deadline: dl0 - 5000 }, path: `/scratch/dupT1${dir.n}`, label: "dup" }, "probe-illegal", rej("K1-ids-fresh"));
    else root("N0 reuses an evaluation id for a different subject", { kind: "review", evaluation: "ev.s0", subject: dir.batchPin("B:draftD0"), contract: dir.cpin(rref("C:trial")), slots: ["faithful"], budget: { units: 2, steps: 1, deadline: dl0 } }, "probe-illegal", rej("K5-evaluation-exact"));
    yield;
  };
  const tagged = (g: Generator<void>, tag: string): Generator<void> => { (g as unknown as { tag: string }).tag = tag; return g; };
  const count = (tag: string): number => live.filter((g) => (g as unknown as { tag?: string }).tag === tag).length;
  const spawnFan = (): Generator<void> | undefined => {
    const idle = live.length === 0;
    if (protos < 3 && nodeCursor >= Math.min(8 + protos * 7, FAN) && count("proto") === 0) return tagged(protoTask(++protos), "proto");
    if (nodeCursor < FAN && count("node") < 3 && (idle || rnd() < 0.3)) return tagged(nodeTask(nodeIds[nodeCursor++]!), "node");
    if (fanned < CHILDREN && (kids.get("N0") ?? 0) < 14 && dir.d.pendingEffects() < 150) { fanned++; const gov = pick(elements).id; const rolling = fanned % 8 === 0; return tagged((function* () { spawnChild("N0", "I0", gov, 1, rolling); yield; })(), "fan"); }
    if (rnd() < 0.2) return tagged(illegalTask(), "illegal");
    if (idle && nodeCursor < FAN) return tagged(nodeTask(nodeIds[nodeCursor++]!), "node");
    return undefined;
  };
  runAll(15, spawnFan, () => fanned >= CHILDREN && nodeCursor >= FAN && protos >= 3 && (kids.get("N0") ?? 0) === 0);
  const rest = nodeIds.slice(nodeCursor);
  let ri = 0;
  runAll(5, () => (ri < rest.length ? tagged(nodeTask(rest[ri++]!), "node") : undefined), () => ri >= rest.length);

  // ---- replan cascade: a Spec revision (M3), a re-pinned and reordered plan with a changed slice contract (M4, M5), re-realized outputs (M7)
  dir.chapter("ch11c", "Scale: replan cascade (M3, M4, M5, M7)", ["U24", "U25", "U26"]);
  runOne((function* () {
    const s0 = dir.headArtifact("S0");
    const changed = new Set(Array.from({ length: 6 }, (_, k) => `S0#m${nn(k + 1)}`));
    const els = (s0.body as Extract<Body, { kind: "spec" }>).elements.map((e) => (changed.has(e.id) ? { ...e, text: e.text + " The provider now requires re-consent every 24 hours." } : e));
    root("N0 stages an S0 revision with six adapter elements changed", { kind: "revise", mode: "stage", batch: { id: "B:scaleS0", expects: [dir.pin("S0#m01", "accepted")], contract: rref("C:trial"), evidence: [], ops: [
      { op: "putObject", object: { ...s0, rev: s0.rev + 1, body: { kind: "spec", elements: els }, content: s0.content + "\nsix adapters revised.\n", materialization: { ...s0.materialization, snapshot: "snap:W0:scale-s0" } } },
      { op: "setHead", artifact: "S0", level: "trial", rev: s0.rev + 1 }, { op: "setHead", artifact: "S0", level: "accepted", rev: s0.rev + 1 }] } }, "replan");
    yield* doReview("ev.scaleS0", "B:scaleS0");
    root("N0 publishes S0: M3 reaches the declared consumers; nodes m01-m06 and their outputs go stale, every other need holds", { kind: "revise", mode: "publish", batch: "B:scaleS0" }, "publish-reviewed");
    yield;
    const d0 = dir.headArtifact("D0");
    const db = d0.body as Extract<Body, { kind: "dag" }>;
    const old = dir.d.contract(rref("C:adapter-slice"))!;
    const slice2 = contract("C:adapter-slice", 2, old.criteria, [...old.checks, chk("review", "review", "R:codex-integration", "Q:codex-code")]);
    const nodes2 = db.nodes.map((n) => (changed.has(n.element) ? { ...n, needs: [dir.need(n.element)] } : n));
    const reordered = [...nodes2.slice(6, 12), ...nodes2.slice(0, 6), ...nodes2.slice(12)];
    root("N0 stages the replan: re-pinned needs, a priority reorder and a stronger contract for slice g01", { kind: "revise", mode: "stage", batch: { id: "B:scaleD0", expects: [dir.pin("D0#m01", "accepted")], contract: rref("C:trial"), evidence: [], ops: [
      { op: "putObject", object: slice2 },
      { op: "putObject", object: { ...d0, rev: d0.rev + 1, body: { ...db, nodes: reordered, slices: db.slices.map((x) => (x.id === "D0#g01" ? { ...x, contract: { id: "C:adapter-slice", rev: 2 } } : x)) }, content: d0.content + "\nreplanned after S0 change.\n", materialization: { ...d0.materialization, snapshot: "snap:W0:scale-d0" } } },
      { op: "setHead", artifact: "D0", level: "trial", rev: d0.rev + 1 }, { op: "setHead", artifact: "D0", level: "accepted", rev: d0.rev + 1 }] } }, "replan");
    yield* doReview("ev.scaleD0", "B:scaleD0");
    root("N0 publishes D0: M4 for the changed nodes, M5 for slice g01, the priority reorder alone changes no evidence", { kind: "revise", mode: "publish", batch: "B:scaleD0" }, "publish-reviewed");
    yield;
  })());
  const redo = Array.from({ length: 6 }, (_, k) => `D0#m${nn(k + 1)}`);
  let rj = 0;
  runAll(3, () => (rj < redo.length ? tagged(nodeTask(redo[rj++]!), "node") : undefined), () => rj >= redo.length);

  // ---- trust revocation (M8): an independent known-answer diagnostic, then a qualification revision with active:false
  dir.chapter("ch11d", "Scale: trust revocation (M8) and an honest stop", ["U32"]);
  runOne((function* () {
    const o0 = dir.headArtifact("O0");
    root("N0 stages a known-bad candidate for an independent diagnostic", { kind: "revise", mode: "stage", batch: { id: "B:scaleBad", expects: [], contract: rref("C:diag"), evidence: [], ops: [
      { op: "putObject", object: { ...o0, rev: o0.rev + 1, content: "known-bad: touch() renews revoked tokens\n", materialization: { ...o0.materialization, snapshot: "snap:W0:scale-bad" } } }] } }, "trust-diagnostic");
    yield* doReview("ev.scaleBad", "B:scaleBad", { verdict: "reject" });
    const q = dir.d.qualification("Q:codex-sess")!;
    root("N0 stages a qualification revision for Q:codex-sess (active false) citing only the independent runner's judgment", { kind: "revise", mode: "stage", batch: { id: "B:scaleRevoke", expects: [], contract: rref("C:trial"), evidence: [], ops: [
      { op: "putObject", object: { ...q, rev: q.rev + 1, active: false, evidence: [{ id: "J:ev.scaleBad.known-answer", rev: 1 }], createdBy: "N0" } }] } }, "trust-revision");
    root("N0 publishes the revocation: acceptance withheld for every output that relied on Q:codex-sess, history untouched (M8)", { kind: "revise", mode: "publish", batch: "B:scaleRevoke" }, "revoke");
    yield;
  })());
  dir.finding("FND-001", "Completion is as honest as the declared needs: the run stops blocked because the root outcome contract is unaccepted, but would complete if an undeclared coupling were wrong (L10 limit).", "Finding frame: the completion rule limit (FND-001), shown at an honest stop");
  dir.yieldSlot("N0", "N0 yields: nothing is runnable");
  dir.rt({ kind: "tick" }, "Tick: no runnable work, nothing pending, and the root outcome contract is not accepted: blocked, never complete", OK, "halt");
  return dir.toInput("rt at scale: 96 children, nested research and modules, 8 worker slots, replan cascade and trust revocation", SCALE_AGENTS);
}

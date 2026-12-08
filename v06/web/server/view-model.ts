// View-model for the v0.6 dashboard (docs/v06/ui-model.md). A pure projection of a Replay: it holds no
// state of its own (design L8). Input types are lenient on purpose: design.md §3 fields, plus the optional
// additions listed in ui-model.md §8. When an addition is present it wins; otherwise a fallback derives the
// same shape from today's per-frame projections. The fallbacks scan every frame, so they suit fixtures; a
// large run supplies the additions and may then omit the per-frame graph, materializations and actors.
// Output is plain JSON (no Map or Set) so Hono can c.json() it.

import { copy } from "./copy";

// ---------------------------------------------------------------- input (design §3 + optional additions)

type Ref = { id: string; rev: number };
type Level = "trial" | "accepted";
type TemplateIn = { kind: string; target: string; enabled: boolean; guards: string[]; anchor?: string };
type GraphNodeIn = { id: string; type: string; label?: string; essential?: boolean; lifetime?: string; status?: string };
type EdgeIn = { from: string; to: string; kind: string };
type ActorIn = {
  id: string; role: string; parent?: string; life: string; slot: boolean; assignment: string; target?: string;
  budget: Budget; inbox: number;
};
type MatIn = {
  id: string; role: string; owner: string; workspace?: string; path?: string;
  revisions: { rev: number; snapshot: string; producer: string; head: string[]; stale: boolean; judgments?: { id: string; verdict: string }[] }[];
  sections?: { target: string; status: string; contract: string; detail?: string }[];
};
type DagDocIn = {
  id: string; rev: number; owner: string; head: string[];
  nodes: { id: string; objective: string; after: string[]; status?: string; delegatesTo?: string; childDag?: string }[];
};
export type ChoiceIn = { actor: string; at?: string; options: TemplateIn[]; taken: number | null; rationale?: string[] };
export type FrameIn = {
  i: number; t?: number; chapter?: string;
  event: { id: string; kind: string; actor?: string; summary: string; request?: unknown };
  verdict: { ok: true } | { ok: false; reason: string; guards: string[] };
  materializations?: MatIn[]; // optional once replay.workbench and replay.prototypes are present
  graph?: { nodes: GraphNodeIn[]; edges: EdgeIn[] }; // optional once replay.tree and replay.plans are present
  actors?: ActorIn[]; // optional once replay.agents is present
  actionSpace: { actor: string; templates: TemplateIn[]; chosen?: { kind: string; target: string; anchor?: string } };
  dags?: DagDocIn[]; // every DAG revision as a document (export/schema.ts); preferred over graph-derived plans
  messages: { id: string; rule: string; to: string; from?: string }[];
  ledger: { grant: number; free: number; reserved: number; spent: number; fuel: number; workers: { used: number; max: number } };
  invariants: { group: string; ok: boolean; detail?: string }[];
  finding?: { id: string; text: string };
  // additions (ui-model.md §8)
  focus?: string;
  frontier?: string[];
  choices?: ChoiceIn[];
  changes?: Change[];
};
export type PrototypeIn = {
  id: string; problem?: string; idea: string; output: Ref; parent?: string; born: number;
  status?: Changes<ProtoStatus>; movedBy?: Prototype["movedBy"];
  controls?: Partial<Record<ControlRole, Ref>>; plan?: string; fate?: "open" | "kept" | "discarded";
  kept?: string[]; discarded?: string[];
  spec?: Anchor[]; trust?: { qualifications: { id: string; scope: string; active: boolean }[] };
};
export type Product = { name: string; command: string; tagline: string };
/** One line: first letter lowercased, backticks and the trailing period dropped, whitespace collapsed. */
export const oneLine = (s: string): string => {
  const t = s.replace(/`/g, "").replace(/\s+/g, " ").trim().replace(/\.$/, "");
  return t.charAt(0).toLowerCase() + t.slice(1);
};
export type ReplayIn = {
  meta: { scenario: string; generatedBy?: string; frames: number; goal?: string; product?: Product };
  chapters: { id: string; title: string; useCases: string[]; from: number; to: number }[];
  frames: FrameIn[];
  // additions (ui-model.md §8), each emitted once for the whole run
  tree?: TreeNode[];
  workbench?: Workbench[];
  prototypes?: PrototypeIn[];
  plans?: Record<string, PlanDoc>;
  agents?: Omit<AgentFile, "op" | "failed">[];
  labels?: Record<string, string>; // node id -> label, for captions; the tree itself carries no text
};

// ---------------------------------------------------------------- output

/** [frame, value] pairs sorted by frame; a value holds from its frame until the next entry. */
export type Changes<T> = [number, T][];
export type Budget = { free: number; reserved: number; spent: number };
export type NodeKind = "problem" | "idea" | "artifact" | "node" | "slice" | "judgment" | "attempt";
export type Status = "open" | "seed" | "trial" | "accepted" | "stale" | "rejected" | "blocked" | "discarded";
export type ControlRole = "spec" | "dag" | "results" | "trust";
export type ProtoStatus = "trial" | "accepted" | "stale" | "superseded" | "discarded";
export type ChangeKind = "added" | "revised" | "stale" | "invalidated" | "accepted" | "rejected";
/** One row that flashes this frame, in export/changes.ts's id scheme: `mat@rev` (artifact revision), `sec:<target>`
 * (Results Sheet section), an anchor id such as `S0#auth` (Spec anchor or plan node), or an actor id. The fallback
 * also uses a tree node id for a `rejected` request. `rule` is the message rule (M1..M9); `cause` is the event id. */
export type Change = { id: string; kind: ChangeKind; rule?: string; cause?: string };
export type Salience = "chapter" | "reject" | "judgment" | "decision" | "runtime";

/** One frontier tree node. No label on purpose: the tree is encoding only (ui-model.md §4). */
export type TreeNode = {
  id: string; parent: string | null; kind: NodeKind; role?: string; lifetime?: "trial" | "rolling";
  weight: 1 | 2 | 3; born: number; status: Changes<Status>; essential: Changes<boolean>;
};
export type Choice = {
  actor: string; at: string | null; options: TemplateIn[]; taken: number | null; rationale: string[];
  source: "replay" | "chosen" | "prev-frame" | "same-frame";
};
export type FrameVM = {
  i: number; chapter: string | null; beat: number;
  event: { kind: string; actor: string | null; summary: string; ok: boolean; reason: string | null; guards: string[] };
  focus: string | null; focusSource: "replay" | "request" | "actor" | "born" | "carry" | "none";
  frontier: string[]; judged: { id: string; status: Status }[]; touched: string[];
  changes: Change[]; choice: Choice | null; messages: { to: string; rule: string }[];
  ledger: FrameIn["ledger"]; failedGroups: string[]; finding: FrameIn["finding"] | null;
};
export type Beat = { from: number; to: number; ms: number; salience: Salience; focus: string | null; route: string[] };
export type Anchor = { id: string; text: string; criteria: string[] };
export type Section = { target: string; status: string; contract: string };

/** Live rows of one Idea's materializations, the left pane's working state (ui-model.md §3). */
export type RevRow = {
  id: string; rev: number; snapshot: string; producer: string; born: number; head: Changes<Level[]>; stale: Changes<boolean>;
  judgments: Changes<string[]>; // ids of judgments pinned to this exact revision, when the replay names them
};
export type ArtifactRow = { id: string; role: string; path: string; born: number; revisions: RevRow[] };
export type SectionRow = { id: string; target: string; born: number; status: Changes<string>; contract: Changes<string> };
/** A Spec anchor or DAG slice/aggregate anchor. `text` needs the replay's anchor documents (ui-model.md §8). */
export type AnchorRow = { id: string; artifact: string; text: string | null; born: number; last: Changes<ChangeKind> };
export type Workbench = {
  idea: string; depth: number; born: number; artifacts: ArtifactRow[]; sections: SectionRow[]; anchors: AnchorRow[];
  plan: Changes<string | null>;
};

export type Prototype = {
  id: string; lineage: string; version: number; idea: string; problem: string | null; parent: string | null;
  output: { id: string; rev: number; snapshot: string; producer: string }; born: number;
  status: Changes<ProtoStatus>;
  movedBy: { frame: number; to: ProtoStatus; event: string; actor: string | null; judgments: string[] }[];
  fate: "open" | "kept" | "discarded"; kept: string[]; discarded: string[];
  /** Pinned at birth: what this version was made of. */
  concepts: {
    controls: Partial<Record<ControlRole, Ref>>; plan: string | null; spec: Anchor[]; sections: Section[];
    trust: { rev: number | null; qualifications: { id: string; scope: string; active: boolean }[] };
  };
};
/** One Problem's lineage: its Ideas are sibling branches (`ideas`, the first is `idea`), each with a chain of prototypes.
 * `id` is the Problem, or the Idea when it has none. `nest` counts the Problems above it; `parent` is the nearest lineage above. */
export type Lineage = { id: string; problem: string | null; idea: string; ideas: string[]; depth: number; nest: number; parent: string | null; prototypes: string[] };
/** Plan node status lives on the tree node with the same id; section status on the workbench row `section`. */
export type PlanNode = { id: string; objective: string; after: string[]; section: string | null; delegate: { idea: string; plan: string | null } | null };
export type PlanDoc = {
  id: string; idea: string; dag: Ref | null; nodes: PlanNode[];
  delegations: { node: string | null; idea: string; plan: string | null }[]; source: "replay" | "derived";
};
export type AgentFile = {
  id: string; role: "neon" | "claude" | "codex"; parent: string | null; depth: number; born: number;
  life: Changes<string>; slot: Changes<boolean>; budget: Changes<Budget>; inbox: Changes<number>;
  assignment: Changes<string>; target: Changes<string | null>;
  /** The operation it last did (an `opKey`), and whether its last return or verdict went badly. Derived from the frames. */
  op: Changes<string | null>; failed: Changes<boolean>;
};
export type ViewModel = {
  product: Product;
  /** The pre-filled start prompt: the product command, then the root objective on one line. */
  start: { prompt: string };
  chapters: ReplayIn["chapters"];
  frames: FrameVM[];
  beats: Beat[];
  timing: { rawMs: number; totalMs: number; targetMs: number };
  tree: TreeNode[];
  labels: Record<string, string>; // node id -> label (Problems, Ideas, plan nodes); the tree itself stays textless
  workbench: Workbench[]; // root Idea first, then by depth
  lineages: Lineage[];
  prototypes: Record<string, Prototype>;
  plans: Record<string, PlanDoc>;
  agents: AgentFile[]; // depth-first order, the filesystem listing
};

// ---------------------------------------------------------------- small helpers

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function push<T>(c: Changes<T>, frame: number, v: T): boolean {
  const last = c[c.length - 1];
  if (last && same(last[1], v)) return false;
  c.push([frame, v]);
  return true;
}
/** Value of a change list at frame i (undefined before its first entry). */
export function at<T>(c: Changes<T>, i: number): T | undefined {
  let lo = 0, hi = c.length - 1, out: T | undefined;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const e = c[mid]!;
    if (e[0] <= i) { out = e[1]; lo = mid + 1; } else hi = mid - 1;
  }
  return out;
}
// The core's own status words per node type: Idea selected|alternative, plan node ready|running|done|blocked,
// slice planned|collecting|accepted|stale|blocked, judgment accept|reject, artifact trial|accepted.
const STATUS: Record<string, Status> = {
  accepted: "accepted", accept: "accepted", pass: "accepted", done: "accepted", trial: "trial", running: "trial",
  stale: "stale", rejected: "rejected", reject: "rejected", fail: "rejected", blocked: "blocked", seed: "seed",
  discarded: "discarded", alternative: "discarded",
};
const toStatus = (s?: string): Status => (s && STATUS[s]) || "open";
const toChange = (s: Status): ChangeKind => (s === "stale" || s === "accepted" || s === "rejected" ? s : "revised");
const KINDS: NodeKind[] = ["problem", "idea", "artifact", "node", "slice", "judgment", "attempt"];
const stripRev = (s: string) => s.replace(/@\d+$/, "");
const levels = (h: string[]): Level[] => (["trial", "accepted"] as Level[]).filter((l) => h.includes(l));
function groupBy<T>(xs: T[], key: (x: T) => number): Map<number, T[]> {
  const m = new Map<number, T[]>();
  for (const x of xs) m.set(key(x), [...(m.get(key(x)) ?? []), x]);
  return m;
}

// ---------------------------------------------------------------- frontier tree

// Parent precedence for the fallback (ui-model.md §4). The graph is not a tree: a node takes the first
// placed candidate in this order, and is retried each frame while it has none.
function parentCandidates(id: string, kind: NodeKind, edges: EdgeIn[], parentOf: Map<string, string | null>): string[] {
  const inc = (ks: string[]) => edges.filter((e) => e.to === id && ks.includes(e.kind)).map((e) => e.from);
  const out = (ks: string[]) => edges.filter((e) => e.from === id && ks.includes(e.kind)).map((e) => e.to);
  if (kind === "idea") return [...inc(["selects"]), ...inc(["delegates"])];
  if (kind === "problem") return inc(["part", "support"]);
  if (kind === "judgment") return out(["judges"]);
  if (kind === "slice") return out(["governs"]).map((n) => parentOf.get(n) ?? "").filter(Boolean);
  return [...inc(["realizes", "part"]), ...inc(["support", "governs"])];
}

function weightOf(n: GraphNodeIn, kind: NodeKind): 1 | 2 | 3 {
  if (kind === "problem" || (kind === "idea" && n.lifetime === "rolling")) return 3;
  if (kind === "idea" || kind === "artifact") return 2;
  return 1;
}

const isRoot = (p: { id: string; kind: NodeKind }, edges: EdgeIn[]) =>
  (p.kind === "problem" && !edges.some((e) => e.to === p.id && (e.kind === "part" || e.kind === "support"))) ||
  (p.kind === "idea" && !edges.some((e) => e.to === p.id && (e.kind === "selects" || e.kind === "delegates")));

function buildTree(frames: FrameIn[]): TreeNode[] {
  const nodes = new Map<string, TreeNode>();
  const parentOf = new Map<string, string | null>();
  const pending: { id: string; kind: NodeKind }[] = [];
  for (const f of frames) {
    const edges = f.graph?.edges ?? [];
    for (const g of f.graph?.nodes ?? []) {
      const kind = KINDS.includes(g.type as NodeKind) ? (g.type as NodeKind) : "artifact";
      let t = nodes.get(g.id);
      if (!t) {
        t = { id: g.id, parent: null, kind, weight: weightOf(g, kind), born: f.i, status: [], essential: [] };
        if (g.lifetime === "trial" || g.lifetime === "rolling") t.lifetime = g.lifetime;
        const role = kind === "artifact" ? f.materializations?.find((m) => m.id === g.id)?.role : undefined;
        if (role) t.role = role;
        nodes.set(g.id, t);
        pending.push({ id: g.id, kind });
      }
      push(t.status, f.i, toStatus(g.status));
      push(t.essential, f.i, !!g.essential);
    }
    // Place orphans until no progress; a candidate must already be placed, so no cycle can form.
    for (let progress = true; progress; ) {
      progress = false;
      for (const p of pending) {
        if (parentOf.has(p.id)) continue;
        const cand = parentCandidates(p.id, p.kind, edges, parentOf).find((c) => c !== p.id && parentOf.has(c));
        if (cand !== undefined) { parentOf.set(p.id, cand); progress = true; }
        else if (p.kind === "problem" && isRoot(p, edges)) {
          parentOf.set(p.id, null); // a root problem
          progress = true;
        }
      }
    }
  }
  // An Idea that no Problem selects and no node delegates to (a rival) is a root, so its artifacts can hang under it.
  // Decided on the last frame's edges: an Idea can appear a frame before the edge that selects it.
  const last = frames[frames.length - 1]?.graph?.edges ?? [];
  for (let progress = true; progress; ) {
    progress = false;
    for (const p of pending) {
      if (parentOf.has(p.id)) continue;
      const cand = parentCandidates(p.id, p.kind, last, parentOf).find((c) => c !== p.id && parentOf.has(c));
      if (cand !== undefined) { parentOf.set(p.id, cand); progress = true; }
      else if (isRoot(p, last)) { parentOf.set(p.id, null); progress = true; }
    }
  }
  // Remaining orphans become roots, in birth order (deterministic).
  for (const t of nodes.values()) t.parent = parentOf.get(t.id) ?? null;
  return [...nodes.values()];
}

/** Tree path from a to b through their lowest common ancestor: the "bounce" route (ui-model.md §6). */
function route(parent: Map<string, string | null>, a: string | null, b: string | null): string[] {
  if (!b) return [];
  if (!a || a === b) return [b];
  const up = (x: string) => { const p: string[] = []; for (let c: string | null = x; c; c = parent.get(c) ?? null) p.push(c); return p; };
  const pa = up(a), pb = up(b);
  const inB = new Set(pb);
  const k = pa.findIndex((x) => inB.has(x));
  if (k < 0) return [a, b];
  return [...pa.slice(0, k + 1), ...pb.slice(0, pb.indexOf(pa[k]!)).reverse()];
}

// ---------------------------------------------------------------- per-frame focus, frontier, choice

function idsIn(x: unknown, out: string[] = []): string[] {
  if (typeof x === "string") out.push(stripRev(x));
  else if (Array.isArray(x)) x.forEach((v) => idsIn(v, out));
  else if (x && typeof x === "object") Object.values(x).forEach((v) => idsIn(v, out));
  return out;
}
const actorTargets = (a: ActorIn, has: (id: string) => boolean): string[] =>
  a.target && has(a.target) ? [a.target] : a.assignment.split(/\s+/).map(stripRev).filter(has);

function chooseFocus(f: FrameIn, prev: string | null, has: (id: string) => boolean, born: string[]): [string | null, FrameVM["focusSource"]] {
  if (f.focus && has(f.focus)) return [f.focus, "replay"];
  const req = idsIn(f.event.request).find(has);
  if (req) return [req, "request"];
  const actor = f.actors?.find((a) => a.id === f.event.actor);
  const t = actor && actorTargets(actor, has)[0];
  if (t) return [t, "actor"];
  if (born.length) return [born[0]!, "born"];
  return prev ? [prev, "carry"] : [null, "none"];
}

function chooseChoice(f: FrameIn, prev: FrameIn | undefined, focus: string | null, preDecision: boolean): Choice | null {
  const actor = f.event.actor;
  const given = f.choices?.find((c) => c.actor === actor) ?? f.choices?.[0];
  if (given) return { actor: given.actor, at: given.at ?? focus, options: given.options, taken: given.taken, rationale: given.rationale ?? [], source: "replay" };
  if (!actor || f.event.request === undefined || f.event.request === null) return null; // runtime events choose nothing
  const ch = f.actionSpace.chosen;
  if (f.actionSpace.actor !== actor && preDecision) return null; // run.ts showed another Neon's options; nobody here chose from them
  if (ch) {
    // export/run.ts puts the pre-decision exposure on a request frame and names the template it took.
    const k = f.actionSpace.templates.findIndex((tp) => tp.kind === ch.kind && tp.target === ch.target && (tp.anchor ?? null) === (ch.anchor ?? null));
    return { actor: f.actionSpace.actor, at: focus, options: f.actionSpace.templates, taken: k < 0 ? null : k, rationale: [], source: "chosen" };
  }
  // A replay that ever names `chosen` (run.ts) puts the pre-decision exposure on the request frame itself.
  // Older replays project post-event, so the options the actor chose from are the previous frame's exposure.
  const fromPrev = !preDecision && !!prev && prev.actionSpace.actor === actor && prev.actionSpace.templates.length > 0;
  const space = fromPrev ? prev!.actionSpace : f.actionSpace.actor === actor ? f.actionSpace : null;
  if (!space || space.templates.length === 0) return null;
  const tgt = idsIn(f.event.request);
  const taken = space.templates.findIndex((tp) => tp.kind === f.event.kind && tgt.includes(tp.target));
  return { actor, at: focus, options: space.templates, taken: taken < 0 ? null : taken, rationale: [], source: fromPrev ? "prev-frame" : "same-frame" };
}

const RUNTIME = new Set(["dispatch", "deliver", "tick", "yield", "timeout", "cancelAck"]);
function salienceOf(f: FrameIn, firstOfChapter: boolean, judged: number): Salience {
  if (firstOfChapter) return "chapter";
  if (!f.verdict.ok) return "reject";
  if (judged > 0 || f.event.kind === "humanDecision") return "judgment";
  return RUNTIME.has(f.event.kind) ? "runtime" : "decision";
}
const BEAT_MS: Record<Salience, number> = { chapter: 1800, reject: 1500, judgment: 1200, decision: 700, runtime: 250 };
const TARGET_MS = 5 * 60_000; // a whole run should watch in about five minutes at 1x
const MIN_MS = 80;
const MAX_RUNTIME_GROUP = 8;

// ---------------------------------------------------------------- per-frame change set (row flashes)

// Fallback rule attribution: a row family maps to the rule that propagates it, used only when that rule
// was delivered on this frame. The replay's own `changes` (ui-model.md §8) replace this guess.
const RULE_OF: Record<string, string> = { node: "M4", spec: "M3", dag: "M4", results: "M5", section: "M5", output: "M7", trust: "M8" };
function deriveChanges(f: FrameIn, prev: FrameIn | undefined, focus: string | null): Change[] {
  if (f.changes) return f.changes;
  const rules = new Set(f.messages.map((m) => m.rule));
  const out: Change[] = [];
  const add = (id: string, kind: ChangeKind, family: string) => {
    const rule = RULE_OF[family];
    out.push(rule && rules.has(rule) ? { id, kind, rule } : { id, kind });
  };
  const pm = new Map((prev?.materializations ?? []).map((m) => [m.id, m]));
  for (const m of f.materializations ?? []) {
    const old = pm.get(m.id);
    for (const rv of m.revisions) {
      const o = old?.revisions.find((x) => x.rev === rv.rev);
      const id = `${m.id}@${rv.rev}`;
      if (!o) add(id, rv.head.includes("accepted") ? "accepted" : "added", m.role);
      else if (rv.stale && !o.stale) add(id, "stale", m.role);
      else if (rv.head.includes("accepted") && !o.head.includes("accepted")) add(id, "accepted", m.role);
    }
    for (const sc of m.sections ?? []) {
      const o = old?.sections?.find((x) => x.target === sc.target);
      const id = `sec:${sc.target}`;
      if (!o) add(id, "added", "section");
      else if (o.status !== sc.status || o.contract !== sc.contract) add(id, toChange(toStatus(sc.status)), "section");
    }
  }
  const pn = new Map((prev?.graph?.nodes ?? []).map((n) => [n.id, n]));
  for (const n of f.graph?.nodes ?? []) {
    if (n.type !== "node") continue;
    const o = pn.get(n.id);
    if (!o) add(n.id, "added", "node");
    else if (o.status !== n.status || o.label !== n.label) add(n.id, toChange(toStatus(n.status)), "node");
  }
  if (!f.verdict.ok && focus) out.push({ id: focus, kind: "rejected" });
  return out;
}

// ---------------------------------------------------------------- plans (DAG in DAG)

function currentRev(m: MatIn | undefined): number | null {
  if (!m || m.revisions.length === 0) return null;
  const pick = m.revisions.find((r) => r.head.includes("trial")) ?? m.revisions.find((r) => r.head.includes("accepted"));
  return (pick ?? m.revisions[m.revisions.length - 1]!).rev;
}

/** Store a plan body under `<dag>@<rev>`, or reuse an identical stored variant. Delegation is a ref (design P1), so
 * links can change without a new DAG revision; a changed body under the same revision gets `<dag>@<rev>.f<frame>`. */
function register(plans: Record<string, PlanDoc>, dag: Ref, idea: string, body: Pick<PlanDoc, "nodes" | "delegations">, frame: number, source: PlanDoc["source"]): string {
  const base = `${dag.id}@${dag.rev}`;
  const variants = Object.keys(plans).filter((k) => k === base || k.startsWith(`${base}.f`));
  const hit = variants.find((k) => same({ nodes: plans[k]!.nodes, delegations: plans[k]!.delegations }, body));
  if (hit) return hit;
  const id = variants.length ? `${base}.f${frame}` : base;
  plans[id] = { id, idea, dag, ...body, source };
  return id;
}

/** Plans from the frame's DAG documents, re-linked every frame. Returns owner Idea → current plan id. */
function plansFromDags(f: FrameIn, plans: Record<string, PlanDoc>): Map<string, string> {
  const dags = f.dags ?? [];
  const rank = (x: DagDocIn) => (x.head.includes("trial") ? 2 : x.head.includes("accepted") ? 1 : 0);
  const current = new Map<string, DagDocIn>(); // DAG artifact id → its current revision
  for (const d of dags) {
    const c = current.get(d.id);
    if (!c || rank(d) > rank(c) || (rank(d) === rank(c) && d.rev > c.rev)) current.set(d.id, d);
  }
  const sections = new Set((f.materializations ?? []).flatMap((m) => (m.sections ?? []).map((s) => s.target)));
  const memo = new Map<string, string | null>();
  const planOf = (d: DagDocIn, seen: Set<string>): string => {
    const key = `${d.id}@${d.rev}`;
    if (memo.has(key)) return memo.get(key)!;
    seen.add(d.id);
    const child = (dagId?: string) => { const c = dagId ? current.get(dagId) : undefined; return c && !seen.has(c.id) ? planOf(c, seen) : null; };
    const nodes: PlanNode[] = d.nodes.map((n) => ({
      id: n.id, objective: n.objective, after: n.after, section: sections.has(n.id) ? `sec:${n.id}` : null,
      delegate: n.delegatesTo ? { idea: n.delegatesTo, plan: child(n.childDag) } : null,
    }));
    seen.delete(d.id);
    const delegations = nodes.flatMap((n) => (n.delegate ? [{ node: n.id, idea: n.delegate.idea, plan: n.delegate.plan }] : []));
    const id = register(plans, { id: d.id, rev: d.rev }, d.owner, { nodes, delegations }, f.i, "replay");
    memo.set(key, id);
    return id;
  };
  for (const d of dags) planOf(d, new Set()); // every revision gets a document, current or not
  return new Map([...current.values()].map((d) => [d.owner, planOf(d, new Set())]));
}

/** Fallback plan for `idea` at frame f, keyed `<dag>@<rev>`; a different body under the same rev gets `.f<i>`. */
function derivePlan(f: FrameIn, idea: string, plans: Record<string, PlanDoc>, kindOf: (id: string) => NodeKind | undefined, visiting = new Set<string>()): string | null {
  const mats = f.materializations ?? [];
  const dag = mats.find((m) => m.owner === idea && m.role === "dag");
  const rev = currentRev(dag);
  if (!dag || rev === null || visiting.has(idea)) return null;
  visiting.add(idea);
  const e = f.graph?.edges ?? [];
  const nodeIds = e.filter((x) => x.from === idea && (x.kind === "realizes" || x.kind === "part") && kindOf(x.to) === "node").map((x) => x.to);
  const results = mats.find((m) => m.owner === idea && m.role === "results");
  const all = e.filter((x) => x.kind === "delegates" && kindOf(x.to) === "idea" && (x.from === idea || nodeIds.includes(x.from)))
    .map((d) => ({ node: d.from === idea ? null : d.from, idea: d.to, plan: null as string | null }));
  const placed = new Set(all.filter((d) => d.node).map((d) => d.idea));
  const delegations = all.filter((d) => d.node || !placed.has(d.idea));
  for (const d of delegations) d.plan = derivePlan(f, d.idea, plans, kindOf, visiting);
  const nodes: PlanNode[] = nodeIds.map((n) => {
    const del = delegations.find((d) => d.node === n);
    return {
      id: n, objective: f.graph?.nodes.find((x) => x.id === n)?.label ?? n,
      after: e.filter((x) => x.from === n && (x.kind === "prerequisite" || x.kind === "needs") && nodeIds.includes(x.to)).map((x) => x.to),
      section: results?.sections?.some((s) => s.target === n) ? `sec:${n}` : null,
      delegate: del ? { idea: del.idea, plan: del.plan } : null,
    };
  });
  visiting.delete(idea);
  return register(plans, { id: dag.id, rev }, idea, { nodes, delegations }, f.i, "derived");
}

// ---------------------------------------------------------------- workbench (live left-pane rows)

function buildWorkbench(F: FrameIn[], plans: Record<string, PlanDoc>, kindOf: (id: string) => NodeKind | undefined, depth: (id: string) => number): Workbench[] {
  const wbs = new Map<string, Workbench>();
  for (const f of F) {
    for (const m of f.materializations ?? []) {
      let wb = wbs.get(m.owner);
      if (!wb) { wb = { idea: m.owner, depth: depth(m.owner), born: f.i, artifacts: [], sections: [], anchors: [], plan: [] }; wbs.set(m.owner, wb); }
      let row = wb.artifacts.find((a) => a.id === m.id);
      if (!row) { row = { id: m.id, role: m.role, path: m.path ?? "", born: f.i, revisions: [] }; wb.artifacts.push(row); }
      for (const rv of m.revisions) {
        let r = row.revisions.find((x) => x.rev === rv.rev);
        if (!r) { r = { id: `${m.id}@${rv.rev}`, rev: rv.rev, snapshot: rv.snapshot, producer: rv.producer, born: f.i, head: [], stale: [], judgments: [] }; row.revisions.push(r); }
        push(r.head, f.i, levels(rv.head));
        push(r.stale, f.i, rv.stale);
        if (rv.judgments) push(r.judgments, f.i, rv.judgments.map((j) => j.id));
      }
      for (const sc of m.sections ?? []) {
        const id = `sec:${sc.target}`;
        let s = wb.sections.find((x) => x.id === id);
        if (!s) { s = { id, target: sc.target, born: f.i, status: [], contract: [] }; wb.sections.push(s); }
        push(s.status, f.i, sc.status);
        push(s.contract, f.i, sc.contract);
      }
    }
    const fromDags = f.dags ? plansFromDags(f, plans) : undefined;
    for (const wb of wbs.values()) push(wb.plan, f.i, fromDags ? fromDags.get(wb.idea) ?? null : derivePlan(f, wb.idea, plans, kindOf));
    // Anchor rows: any `<artifact>#<anchor>` the core's change set names that is not a plan node.
    const planNodes = new Set(Object.values(plans).flatMap((pl) => pl.nodes.map((n) => n.id)));
    for (const c of f.changes ?? []) {
      const art = c.id.includes("#") && !c.id.startsWith("sec:") ? c.id.slice(0, c.id.indexOf("#")) : null;
      const wb = art ? [...wbs.values()].find((w) => w.artifacts.some((a) => a.id === art)) : undefined;
      if (!wb || !art || planNodes.has(c.id)) continue;
      let a = wb.anchors.find((x) => x.id === c.id);
      if (!a) { a = { id: c.id, artifact: art, text: null, born: f.i, last: [] }; wb.anchors.push(a); }
      a.last.push([f.i, c.kind]);
    }
  }
  return [...wbs.values()].sort((a, b) => a.depth - b.depth || a.born - b.born);
}

const CONTROL_ROLES: ControlRole[] = ["spec", "dag", "results", "trust"];
function revAt(row: ArtifactRow | undefined, i: number): number | null {
  const live = (row?.revisions ?? []).filter((r) => r.born <= i);
  const pick = live.find((r) => at(r.head, i)?.includes("trial")) ?? live.find((r) => at(r.head, i)?.includes("accepted")) ?? live[live.length - 1];
  return pick ? pick.rev : null;
}
function protoStatusAt(row: ArtifactRow, rev: number, i: number): ProtoStatus | undefined {
  const r = row.revisions.find((x) => x.rev === rev);
  if (!r || r.born > i) return undefined;
  const later = row.revisions.filter((x) => x.rev > rev && x.born <= i);
  if (at(r.stale, i)) return "stale";
  if (at(r.head, i)?.includes("accepted")) return "accepted";
  if (later.some((x) => at(x.head, i)?.includes("accepted"))) return "superseded";
  if (at(r.head, i)?.includes("trial")) return "trial";
  return later.length ? "superseded" : "trial";
}

// ---------------------------------------------------------------- prototypes

function buildPrototypes(r: ReplayIn, wbs: Workbench[], tree: Map<string, TreeNode>): { lineages: Lineage[]; prototypes: Record<string, Prototype> } {
  const F = r.frames;
  const ancestors = (id: string) => { const a = new Set<string>(); for (let c: string | null | undefined = id; c; c = tree.get(c)?.parent) a.add(c); return a; };
  const problemsAbove = (id: string) => [...ancestors(id)].slice(1).filter((c) => tree.get(c)?.kind === "problem");
  const problemOf = (idea: string) => [...ancestors(idea)].find((c) => tree.get(c)?.kind === "problem") ?? null;
  const depthOf = (id: string) => ancestors(id).size - 1;
  const rowOf = (id: string) => wbs.flatMap((w) => w.artifacts).find((a) => a.id === id);
  const given = r.prototypes ?? wbs.flatMap((w) => w.artifacts.filter((a) => a.role === "output").flatMap((a) =>
    a.revisions.filter((rv) => rv.producer !== "seed").map((rv): PrototypeIn => ({ id: rv.id, idea: w.idea, output: { id: a.id, rev: rv.rev }, born: rv.born }))));
  const judgments = [...tree.values()].filter((t) => t.kind === "judgment");
  const prototypes: Record<string, Prototype> = {};
  const lineages = new Map<string, Lineage>();
  const firstBorn = new Map<string, number>();
  const lineageOf = (idea: string, problem: string | null, born: number): Lineage => {
    const lid = problem ?? idea;
    let lin = lineages.get(lid);
    if (!lin) { lin = { id: lid, problem, idea, ideas: [], depth: depthOf(lid), nest: problemsAbove(lid).length, parent: null, prototypes: [] }; lineages.set(lid, lin); firstBorn.set(lid, born); }
    if (!lin.ideas.includes(idea)) lin.ideas.push(idea);
    return lin;
  };
  for (const p of [...given].sort((a, b) => a.born - b.born)) {
    const lin = lineageOf(p.idea, p.problem ?? problemOf(p.idea), p.born);
    const lid = lin.id;
    const row = rowOf(p.output.id);
    const rv = row?.revisions.find((x) => x.rev === p.output.rev);
    let status = p.status, movedBy = p.movedBy;
    if (!status || !movedBy) {
      status = []; movedBy = [];
      // Prefer judgments pinned to this exact revision; otherwise count only judgments in the Idea's own subtree.
      const mine = judgments.filter((j) => ancestors(j.id).has(p.idea));
      const pinned = rv && rv.judgments.length ? rv.judgments : null;
      const frames = [...new Set((row?.revisions ?? []).flatMap((x) => [x.born, ...x.head.map(([k]) => k), ...x.stale.map(([k]) => k)]))].filter((k) => k >= p.born).sort((a, b) => a - b);
      let since = p.born;
      for (const k of frames) {
        const s = row && protoStatusAt(row, p.output.rev, k);
        if (!s || !push(status, k, s) || k === p.born) continue;
        const js = pinned
          ? (at(pinned, k) ?? []).filter((j) => !(at(pinned, since) ?? []).includes(j))
          : mine.filter((j) => j.born > since && j.born <= k).map((j) => j.id);
        movedBy.push({ frame: k, to: s, event: F[k]!.event.kind, actor: F[k]!.event.actor ?? null, judgments: js });
        since = k;
      }
    }
    const wb = wbs.find((w) => w.idea === p.idea);
    const controls: Partial<Record<ControlRole, Ref>> = { ...p.controls };
    for (const role of CONTROL_ROLES) {
      const a = wb?.artifacts.find((x) => x.role === role);
      const cr = revAt(a, p.born);
      if (!controls[role] && a && cr !== null) controls[role] = { id: a.id, rev: cr };
    }
    const sections = (wb?.sections ?? []).filter((s) => s.born <= p.born).map((s) => ({ target: s.target, status: at(s.status, p.born)!, contract: at(s.contract, p.born)! }));
    const lastStatus = status[status.length - 1]?.[1];
    const chain = lin.prototypes.filter((id) => prototypes[id]!.idea === p.idea); // an Idea's own versions; alternatives are siblings
    prototypes[p.id] = {
      id: p.id, lineage: lid, version: chain.length + 1, idea: p.idea, problem: lin.problem,
      parent: p.parent ?? chain[chain.length - 1] ?? null,
      output: { id: p.output.id, rev: p.output.rev, snapshot: rv?.snapshot ?? "", producer: rv?.producer ?? "" },
      born: p.born, status, movedBy,
      fate: p.fate ?? (lastStatus === "superseded" || lastStatus === "discarded" ? "discarded" : lastStatus === "accepted" ? "kept" : "open"),
      kept: p.kept ?? [], discarded: p.discarded ?? [],
      concepts: {
        controls, plan: p.plan ?? (wb ? at(wb.plan, p.born) ?? null : null), spec: p.spec ?? [], sections,
        trust: { rev: controls.trust?.rev ?? null, qualifications: p.trust?.qualifications ?? [] },
      },
    };
    lin.prototypes.push(p.id);
  }
  // An Idea with live controls but no prototype yet still belongs to its Problem's lineage.
  for (const w of wbs) lineageOf(w.idea, problemOf(w.idea), w.born);
  for (const lin of lineages.values()) {
    lin.parent = problemsAbove(lin.id).find((c) => lineages.has(c)) ?? null;
    lin.ideas.sort((a, b) => (wbs.find((w) => w.idea === a)?.born ?? 0) - (wbs.find((w) => w.idea === b)?.born ?? 0));
  }
  const ls = [...lineages.values()].sort((a, b) => a.depth - b.depth || firstBorn.get(a.id)! - firstBorn.get(b.id)!);
  return { lineages: ls, prototypes };
}

// ---------------------------------------------------------------- agents

function buildAgents(F: FrameIn[], has: (id: string) => boolean): Omit<AgentFile, "op" | "failed">[] {
  const files = new Map<string, Omit<AgentFile, "op" | "failed">>();
  for (const f of F)
    for (const a of f.actors ?? []) {
      let x = files.get(a.id);
      if (!x) {
        const role = a.role === "codex" || a.role === "claude" ? a.role : "neon";
        x = { id: a.id, role, parent: a.parent ?? null, depth: 0, born: f.i, life: [], slot: [], budget: [], inbox: [], assignment: [], target: [] };
        files.set(a.id, x);
      }
      push(x.life, f.i, a.life); push(x.slot, f.i, a.slot); push(x.budget, f.i, a.budget);
      push(x.inbox, f.i, a.inbox); push(x.assignment, f.i, a.assignment); push(x.target, f.i, actorTargets(a, has)[0] ?? null);
    }
  const kids = new Map<string | null, Omit<AgentFile, "op" | "failed">[]>();
  for (const x of files.values()) {
    const p = x.parent && files.has(x.parent) ? x.parent : null;
    kids.set(p, [...(kids.get(p) ?? []), x]);
  }
  const listing: Omit<AgentFile, "op" | "failed">[] = [];
  const walk = (p: string | null, d: number) => {
    for (const x of kids.get(p) ?? []) { x.depth = d; listing.push(x); walk(x.id, d + 1); }
  };
  walk(null, 0);
  return listing;
}

// What an agent last did, read off the replay's frames by event kind and actor. The five tools keep their name (revise adds its
// mode), `send` is Neon's steer, and the leaf runtimes' own events are checkpoint (Claude), result (Claude) and judgment (Codex).
// dispatch, yield and tick are the scheduler's, not the agent's action, so they leave the label as it was.
const BAD_OUTCOMES = new Set(["unresolved", "rejected", "failed"]);
const BAD_VERDICTS = new Set(["reject", "rejected", "failed"]);
const str = (o: unknown, k: string): string | undefined => {
  const v = o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined;
  return typeof v === "string" ? v : undefined;
};
const obj = (o: unknown, k: string): unknown => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined);

function opOf(kind: string, request: unknown, role: AgentFile["role"] | undefined): string | null {
  switch (kind) {
    case "decompose": case "realize": case "review": case "return": case "send": return kind;
    case "revise": { const m = str(request, "mode"); return m ? `revise.${m}` : "revise"; }
    case "checkpoint": return role === "claude" ? kind : null;
    case "effectResult": return role === "claude" ? "result" : role === "codex" ? "judgment" : null;
    default: return null;
  }
}

/** Per agent id: the Changes of its last operation, and of whether its last return or verdict was a bad one. */
function buildOps(F: FrameIn[], roles: Map<string, AgentFile["role"]>): Map<string, Pick<AgentFile, "op" | "failed">> {
  const out = new Map<string, Pick<AgentFile, "op" | "failed">>();
  for (const f of F) {
    const id = f.event.actor;
    if (!id || !roles.has(id)) continue;
    const x = out.get(id) ?? out.set(id, { op: [], failed: [] }).get(id)!;
    const op = opOf(f.event.kind, f.event.request, roles.get(id));
    if (op) push(x.op, f.i, op);
    const outcome = f.event.kind === "return" ? str(f.event.request, "outcome") : undefined;
    const verdict = f.event.kind === "effectResult" ? str(obj(f.event.request, "review"), "verdict") : undefined;
    if (outcome) push(x.failed, f.i, BAD_OUTCOMES.has(outcome));
    else if (verdict) push(x.failed, f.i, BAD_VERDICTS.has(verdict));
    else if (f.event.kind === "timeout") push(x.failed, f.i, true);
  }
  return out;
}

function labelsFromGraph(F: FrameIn[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of F) for (const n of f.graph?.nodes ?? []) if (n.label && !(n.id in out) && n.label !== n.id) out[n.id] = n.label;
  return out;
}

// ---------------------------------------------------------------- entry point

export function toViewModel(r: ReplayIn): ViewModel {
  const F = r.frames;
  const tree = r.tree ?? buildTree(F);
  const byId = new Map(tree.map((t) => [t.id, t]));
  const parent = new Map(tree.map((t) => [t.id, t.parent]));
  const bornAt = (id: string) => byId.get(id)?.born ?? Infinity;
  const kindOf = (id: string) => byId.get(id)?.kind;
  const depth = (id: string) => { let d = 0; for (let c = byId.get(id)?.parent; c; c = byId.get(c)?.parent) d++; return d; };
  const chapterOf = (i: number) => F[i]?.chapter ?? r.chapters.find((c) => i >= c.from && i <= c.to)?.id ?? null;

  // Per-frame indexes over the tree, built once.
  const bornBy = groupBy(tree, (t) => t.born);
  const touchedBy = new Map<number, Set<string>>();
  for (const t of tree)
    for (const [k] of [...t.status, ...t.essential.filter(([k]) => k !== t.born)]) touchedBy.set(k, (touchedBy.get(k) ?? new Set()).add(t.id));

  const preDecision = F.some((f) => f.actionSpace.chosen !== undefined);
  const frames: FrameVM[] = [];
  let focus: string | null = null;
  F.forEach((f, i) => {
    const has = (id: string) => bornAt(id) <= i;
    const born = (bornBy.get(i) ?? []).map((t) => t.id);
    const [fc, src] = chooseFocus(f, focus, has, born);
    focus = fc;
    const enabled = f.actionSpace.templates.filter((tp) => tp.enabled).map((tp) => tp.target);
    const running = (f.actors ?? []).filter((a) => a.life === "running").flatMap((a) => actorTargets(a, has));
    frames.push({
      i, chapter: chapterOf(i), beat: -1,
      event: { kind: f.event.kind, actor: f.event.actor ?? null, summary: f.event.summary, ok: f.verdict.ok,
        reason: f.verdict.ok ? null : f.verdict.reason, guards: f.verdict.ok ? [] : f.verdict.guards },
      focus: fc, focusSource: src,
      frontier: (f.frontier ?? [...new Set([...enabled, ...running])]).filter(has),
      judged: (bornBy.get(i) ?? []).filter((t) => t.kind === "judgment").map((t) => ({ id: t.id, status: at(t.status, i) ?? "open" })),
      touched: [...(touchedBy.get(i) ?? [])],
      changes: deriveChanges(f, F[i - 1], fc),
      choice: chooseChoice(f, F[i - 1], fc, preDecision), messages: f.messages.map((m) => ({ to: m.to, rule: m.rule })),
      ledger: f.ledger, failedGroups: f.invariants.filter((x) => !x.ok).map((x) => x.group), finding: f.finding ?? null,
    });
  });

  // Beats: one per salient frame; consecutive runtime frames merge (ui-model.md §6).
  const beats: Beat[] = [];
  const chapterStarts = new Set(r.chapters.map((c) => c.from));
  frames.forEach((fv, i) => {
    const s = salienceOf(F[i]!, chapterStarts.has(i), fv.judged.length);
    const last = beats[beats.length - 1];
    if (s === "runtime" && last && last.salience === "runtime" && last.to - last.from + 1 < MAX_RUNTIME_GROUP && fv.chapter === frames[last.from]!.chapter) {
      last.to = i; last.focus = fv.focus;
    } else beats.push({ from: i, to: i, ms: BEAT_MS[s], salience: s, focus: fv.focus, route: [] });
    fv.beat = beats.length - 1;
  });
  const rawMs = beats.reduce((n, b) => n + b.ms, 0);
  const scale = rawMs > TARGET_MS ? TARGET_MS / rawMs : 1;
  beats.forEach((b, k) => {
    b.ms = Math.max(MIN_MS, Math.round(b.ms * scale));
    b.route = route(parent, beats[k - 1]?.focus ?? null, b.focus);
  });

  const labels = r.labels ?? labelsFromGraph(F);
  const plans: Record<string, PlanDoc> = { ...(r.plans ?? {}) };
  const workbench = r.workbench ?? buildWorkbench(F, plans, kindOf, depth);
  const { lineages, prototypes } = buildPrototypes(r, workbench, byId);
  const rootProblem = tree.find((t) => t.kind === "problem" && t.parent === null)?.id;
  const files = r.agents ?? buildAgents(F, (id) => byId.has(id));
  const ops = buildOps(F, new Map(files.map((a) => [a.id, a.role])));
  const agents = files.map((a) => ({ ...a, op: ops.get(a.id)?.op ?? [], failed: ops.get(a.id)?.failed ?? [] }));
  const product = r.meta.product;
  if (!product) throw new Error("replay meta carries no product block (name, command, tagline)");
  const goal = r.meta.goal ?? F.find((f) => f.graph?.nodes.some((n) => n.id === rootProblem))?.graph?.nodes.find((n) => n.id === rootProblem)?.label ?? r.meta.scenario;

  return {
    product, start: { prompt: `${product.command} ${oneLine(goal)}` },
    chapters: r.chapters, frames, beats,
    timing: { rawMs, totalMs: beats.reduce((n, b) => n + b.ms, 0), targetMs: TARGET_MS },
    tree, labels, workbench, lineages, prototypes, plans, agents,
  };
}

// ---------------------------------------------------------------- resolve one frame for rendering

export type TreeNodeAt = { id: string; parent: string | null; kind: NodeKind; role?: string; lifetime?: string; weight: 1 | 2 | 3; status: Status; essential: boolean };
export type AgentAt = { id: string; role: AgentFile["role"]; parent: string | null; depth: number; life: string; slot: boolean; budget: Budget; inbox: number; assignment: string; target: string | null; says: string; state: string;
  /** The operation it last did, in its display form (copy.op), or empty before its first. */
  op: string;
  /** The status icon: queued, working, idle (waiting on children), or done / failed once closed. */
  icon: IconStatus };
export type IconStatus = "idle" | "queued" | "working" | "done" | "failed";
export type WorkbenchAt = {
  idea: string; depth: number; plan: string | null;
  artifacts: { id: string; role: string; path: string; revisions: { id: string; rev: number; snapshot: string; producer: string; head: Level[]; stale: boolean }[] }[];
  sections: { id: string; target: string; status: string; contract: string }[];
  anchors: { id: string; artifact: string; text: string | null; last: ChangeKind }[];
};
export type ViewAt = {
  frame: FrameVM | null; tree: TreeNodeAt[]; agents: AgentAt[]; workbench: WorkbenchAt[];
  prototypes: { id: string; status: ProtoStatus }[];
};

// ---------------------------------------------------------------- agent sentences (templates live in copy.ts)

type Index = { node: Map<string, TreeNode>; agent: Map<string, AgentFile>; art: Map<string, number[]> };
const indexes = new WeakMap<ViewModel, Index>();
function indexOf(vm: ViewModel): Index {
  let x = indexes.get(vm);
  if (!x) {
    const art = new Map<string, number[]>();
    for (const w of vm.workbench) for (const a of w.artifacts) art.set(a.id, a.revisions.map((r) => r.born));
    x = { node: new Map(vm.tree.map((t) => [t.id, t])), agent: new Map(vm.agents.map((a) => [a.id, a])), art };
    indexes.set(vm, x);
  }
  return x;
}
const fill = (tpl: string, v: Record<string, string>) => tpl.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");

/** One plain sentence for an agent: its role, assignment kind (seed, plan step, review), the target's domain type and objective. */
function agentSays(vm: ViewModel, ix: Index, a: AgentFile, assignment: string, target: string | null, i: number): string {
  const c = copy.agent, role = c.role[a.role];
  const label = (id: string) => (vm.labels[id] ?? id).replace(/`/g, "");
  const n = target ? ix.node.get(target) : undefined;
  // the nearest Idea that owns a node: the node itself, or its parent chain
  const owner = (id: string | undefined): TreeNode | undefined => { let t = id ? ix.node.get(id) : undefined; while (t && t.kind !== "idea") t = t.parent ? ix.node.get(t.parent) : undefined; return t; };
  const isRoot = (idea: TreeNode | undefined) => !!idea && ix.node.get(idea.parent ?? "")?.parent === null;
  const describe = (t: TreeNode | undefined): string => {
    if (!t) return "";
    const noun = (c.noun as Record<string, string>)[t.role ?? t.kind] ?? t.kind;
    if (t.kind === "node" || t.kind === "slice") return `${noun}: ${label(t.id)}`;
    const o = owner(t.id);
    return `${isRoot(o) ? c.scope.root : ""}${noun}${isRoot(o) || !o ? "" : fill(c.scope.of, { idea: label(o.parent && ix.node.get(o.parent) ? o.parent : o.id) })}`;
  };
  const review = /^(\w+) review of B:([\w.]+)/.exec(assignment);
  if (review) {
    const batch = review[2]!;
    const writer = [...ix.agent.values()].find((x) => x.id.endsWith(`:${batch}`) || x.id.endsWith(`:${batch.split(".")[0]}`));
    const wt = writer && at(writer.target, i) !== undefined ? ix.node.get(at(writer.target, i) ?? "") : ix.node.get(target ?? "");
    const revs = wt && ix.art.get(wt.id)?.filter((b) => b <= i).length;
    return fill(writer ? c.sentence.review : c.sentence.reviewAnon, {
      role, kind: (c.review as Record<string, string>)[review[1]!] ?? review[1]!,
      who: writer ? c.role[writer.role] : "", task: writer ? (at(writer.assignment, i) ?? batch) : "",
      target: describe(wt), rev: revs ? fill(c.sentence.rev, { n: String(revs) }) : "",
    });
  }
  if (n?.kind === "idea") {
    const prob = n.parent ? ix.node.get(n.parent) : undefined;
    const rel = (c.relation as Record<string, string>)[n.lifetime ?? "rolling"] ?? "";
    return fill(c.sentence.seed, { role, relation: rel, objective: label(prob?.kind === "problem" ? prob.id : n.id) });
  }
  return fill(c.sentence.work, { role, task: assignment === "-" ? "" : assignment, target: describe(n) });
}

const iconOf = (life: string, failed: boolean): IconStatus =>
  life === "queued" ? "queued" : life === "running" ? "working" : life === "closed" ? (failed ? "failed" : "done") : "idle";

/** The panes at frame i. i = -1 is the blank screen before the seed (start screen). */
export function viewAt(vm: ViewModel, i: number): ViewAt {
  const live = new Set(vm.tree.filter((t) => t.born <= i).map((t) => t.id));
  const tree = vm.tree.filter((t) => live.has(t.id)).map((t) => ({
    id: t.id, parent: t.parent && live.has(t.parent) ? t.parent : null, kind: t.kind, role: t.role, lifetime: t.lifetime,
    weight: t.weight, status: at(t.status, i) ?? "open", essential: at(t.essential, i) ?? false,
  }));
  const ix = indexOf(vm);
  const agents = vm.agents.filter((a) => a.born <= i).map((a) => {
    const life = at(a.life, i)!, assignment = at(a.assignment, i)!, target = at(a.target, i) ?? null;
    const icon = iconOf(life, at(a.failed, i) ?? false), op = at(a.op, i);
    return {
      id: a.id, role: a.role, parent: a.parent, depth: a.depth, life, slot: at(a.slot, i)!, budget: at(a.budget, i)!,
      inbox: at(a.inbox, i)!, assignment, target, says: agentSays(vm, ix, a, assignment, target, i),
      // the life words are spoken (aria), never drawn
      state: (copy.agent.icon as Record<string, string>)[life === "waiting" ? "idle" : icon] ?? life,
      op: op ? ((copy.op as Record<string, string>)[op] ?? op) : "", icon,
    };
  });
  const born = <T extends { born: number }>(xs: T[]) => xs.filter((x) => x.born <= i);
  const workbench = born(vm.workbench).map((w) => ({
    idea: w.idea, depth: w.depth, plan: at(w.plan, i) ?? null,
    artifacts: born(w.artifacts).map((a) => ({ id: a.id, role: a.role, path: a.path,
      revisions: born(a.revisions).map((r) => ({ id: r.id, rev: r.rev, snapshot: r.snapshot, producer: r.producer, head: at(r.head, i)!, stale: at(r.stale, i)! })) })),
    sections: born(w.sections).map((s) => ({ id: s.id, target: s.target, status: at(s.status, i)!, contract: at(s.contract, i)! })),
    anchors: born(w.anchors).map((a) => ({ id: a.id, artifact: a.artifact, text: a.text, last: at(a.last, i)! })),
  }));
  const prototypes = born(Object.values(vm.prototypes)).map((p) => ({ id: p.id, status: at(p.status, i)! }));
  return { frame: vm.frames[i] ?? null, tree, agents, workbench, prototypes };
}

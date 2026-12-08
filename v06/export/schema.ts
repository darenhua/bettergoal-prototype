// Replay schema (design.md section 3 plus the coordinator's additions). The viewer reads exactly this shape.
// Views come from core/views.ts so project(state) and the frame cannot drift. EXTRA marks fields beyond design.md section 3.
import type { Product } from "../world/types.js";
import type {
  ActorView, DagDoc, GraphNodeView, GraphView, LedgerView, MaterializationView, ProblemBranch, RevisionView, SectionStatus, SectionView, SpecDoc, TrustView,
} from "../core/views.js";

export type { ActorView, DagDoc, GraphNodeView, GraphView, LedgerView, MaterializationView, ProblemBranch, RevisionView, SectionStatus, SectionView, SpecDoc, TrustView };

/** One option offered to an actor on a decision frame. `rationale` is a reason code from the mock policy (never model reasoning). */
export type ChoiceOption = { kind: string; target: string; anchor?: string; enabled: boolean; guards: string[] };
/** The choices one live Neon faced, and which option it took. `rationale` tokens: the event actor's reason code; standing:<life> for the others. */
export type ChoiceOut = { actor: string; at: string; options: ChoiceOption[]; taken: number | null; rationale: string[] };

export type ChangeKind = "added" | "revised" | "stale" | "invalidated" | "accepted" | "rejected";
/** EXTRA: a precise change set, derived by diffing project(state_{i-1}) with project(state_i); `rule` is the routing rule that touched it. */
export type Change = { id: string; kind: ChangeKind; rule?: string; cause: string };

export type Frame = {
  i: number;
  t: number;
  chapter?: string; // EXTRA
  event: { id: string; kind: string; actor?: string; summary: string; request?: unknown };
  verdict: { ok: true; note?: string } | { ok: false; reason: string; guards: string[] };
  materializations: MaterializationView[];
  graph: GraphView;
  /** template.target is a graph node id or a materialization id; `anchor` names the exact Spec element, plan node, batch or actor. `chosen` (EXTRA) is the request the actor actually made, when it is one of the templates. */
  actionSpace: { actor: string; templates: { kind: string; target: string; enabled: boolean; guards: string[]; anchor?: string }[]; chosen?: { kind: string; target: string; anchor?: string } };
  actors: ActorView[];
  messages: { id: string; rule: string; to: string; from: string }[];
  ledger: LedgerView;
  invariants: { group: string; ok: boolean; detail?: string }[];
  finding?: { id: string; text: string };
  focus: string; // EXTRA: graph node id this frame is about
  changes: Change[]; // EXTRA
  dags: DagDoc[]; // EXTRA: every DAG revision as a structured document (nested DAGs link through delegatesTo/childDag)
  specs: SpecDoc[]; // EXTRA: every Spec revision as an anchor document (anchor id, text, digest, criteria)
  trust: TrustView[]; // EXTRA: every qualification revision, whether it is current, and the judgments that relied on it
  problems: ProblemBranch[]; // EXTRA: Problems with more than one Idea: the selected Idea and its alternative sibling branches
  frontier: string[]; // EXTRA: ready targets across the live Neons (graph node or materialization ids), capped
  choices: ChoiceOut[]; // EXTRA: per-actor choices on a Neon decision frame (empty on runtime frames)
};

export type Replay = {
  meta: { specVersion: "0.6"; generatedBy: string; commit: string; scenario: string; frames: number; goal: string; product?: Product };
  chapters: { id: string; title: string; useCases: string[]; from: number; to: number }[];
  frames: Frame[];
  prototypes?: PrototypeC[]; // EXTRA: output-revision lineage, derived over the whole run (also in the compact form)
};

// =====================================================================================================================
// COMPACT FORM (CompactReplay). Large structures appear once with [frame, value] change lists; frames keep only the small
// per-frame record. The field names and shapes of tree / workbench / agents / plans / prototypes match
// v06/web/server/view-model.ts (ReplayIn), which reads them directly. `specs`, `trust` and `problems` are further once-emitted
// tables. `store` (optional, lossless mode) holds entity tracks from which expandReplay rebuilds the per-frame Replay exactly.
//
//   Changes<T>   = [frame, value][] sorted by frame; a value holds from its frame until the next entry.
//   tree         TreeNodeC[]   one per graph node ever seen, text-free: {id, parent, kind, role?, lifetime?, weight, born,
//                              status: Changes<Status>, essential: Changes<boolean>}. parent = the node's hint (problem -> parent
//                              Idea, Idea -> its Problem, artifact/plan node/slice -> owning Idea, judgment -> judged artifact).
//                              A plan node or slice that disappears from the current plan gets status "discarded" at that frame.
//   workbench    WorkbenchC[]  per Idea: artifacts[] {id, role, path, workspace, born, pathChanges, revisions[] RevRowC}, sections[],
//                              anchors[] (one per Spec element: id, text, last: Changes<ChangeKind>), plan: Changes<planId|null>.
//   agents       AgentFileC[]  depth-first listing; life/slot/budget/inbox/assignment/target as Changes.
//   plans        Record<planId, PlanDoc> keyed "<dag>@<rev>" (a changed delegation under the same rev gets ".f<frame>"); nested
//                              DAGs link through delegations[].plan / nodes[].delegate.plan (the child Idea's current plan).
//   specs        Record<"<artifact>@<rev>", SpecDocC>  Spec anchor documents: elements fixed, head: Changes<("trial"|"accepted")[]>.
//   trust        TrustDocC[]   one per qualification revision: static fields; active/current as Changes; reliedOn = the judgments that relied on it,
//                              in order (append-only), reliedAt = Changes of how many of them had relied on it by each frame.
//   problems     ProblemBranchC[]  Problems with more than one Idea: ideas[] {idea, lifetime, status: Changes<selected|alternative>}.
//   prototypes   PrototypeC[]  one per output revision above the seed: predecessor, status/movedBy (the judgments that moved it),
//                              kept/discarded anchors, pinned spec anchors and trust qualifications, fate.
// frames[*].frontier is the capped union of enabled template targets of the live Neons (graph node or materialization ids).
// =====================================================================================================================
export type Changes<T> = [number, T][];
export type Status = "open" | "seed" | "trial" | "accepted" | "stale" | "rejected" | "blocked" | "discarded";
export type ProtoStatus = "trial" | "accepted" | "stale" | "superseded" | "discarded";
export type Level = "trial" | "accepted";
export type NodeKind = "problem" | "idea" | "artifact" | "node" | "slice" | "judgment" | "attempt";
export type TreeNodeC = { id: string; parent: string | null; kind: NodeKind; role?: string; lifetime?: "trial" | "rolling"; weight: 1 | 2 | 3; born: number; status: Changes<Status>; essential: Changes<boolean> };
export type RevRowC = { id: string; rev: number; snapshot: string; producer: string; born: number; head: Changes<Level[]>; stale: Changes<boolean>; judgments: Changes<string[]>; outcome: Changes<string>; iterates?: number; batch?: string };
export type ArtifactRowC = { id: string; role: string; path: string; workspace: string; born: number; pathChanges: Changes<string>; revisions: RevRowC[] };
export type SectionRowC = { id: string; target: string; artifact: string; born: number; status: Changes<string>; contract: Changes<string>; detail: Changes<string | null> };
export type AnchorRowC = { id: string; artifact: string; text: string | null; born: number; last: Changes<ChangeKind> };
export type WorkbenchC = { idea: string; depth: number; born: number; artifacts: ArtifactRowC[]; sections: SectionRowC[]; anchors: AnchorRowC[]; plan: Changes<string | null> };
export type AgentFileC = {
  id: string; role: "neon" | "claude" | "codex"; parent: string | null; depth: number; born: number;
  life: Changes<string>; slot: Changes<boolean>; budget: Changes<{ free: number; reserved: number; spent: number }>; inbox: Changes<number>; assignment: Changes<string>; target: Changes<string | null>;
};
export type PlanNodeC = { id: string; objective: string; after: string[]; section: string | null; delegate: { idea: string; plan: string | null } | null };
export type PlanDocC = { id: string; idea: string; dag: { id: string; rev: number } | null; nodes: PlanNodeC[]; delegations: { node: string | null; idea: string; plan: string | null }[]; source: "replay" | "derived" };
export type SpecDocC = { id: string; rev: number; owner: string; elements: SpecDoc["elements"]; head: Changes<Level[]> };
export type TrustDocC = { id: string; rev: number; capability: string; assessorVersion: string; scope: string; evidence: string[]; createdBy: string; active: Changes<boolean>; current: Changes<boolean>; reliedOn: string[]; reliedAt: Changes<number> };
export type ProblemBranchC = { problem: string; ideas: { idea: string; lifetime: "trial" | "rolling"; status: Changes<"selected" | "alternative"> }[] };
export type PrototypeC = {
  id: string; problem?: string; idea: string; output: { id: string; rev: number }; parent?: string; born: number; status: Changes<ProtoStatus>;
  movedBy: { frame: number; to: ProtoStatus; event: string; actor: string | null; judgments: string[] }[];
  fate: "open" | "kept" | "discarded"; kept: string[]; discarded: string[];
  spec: { id: string; text: string; criteria: string[] }[]; trust: { qualifications: { id: string; scope: string; active: boolean }[] };
};
export type CompactFrame = Omit<Frame, "materializations" | "graph" | "actors" | "dags" | "specs" | "trust" | "problems">;
/** Lossless entity tracks (only when requested): Track<T> = Changes<T | null>, null = absent. Key order = first appearance. */
export type Track<T> = Changes<T | null>;
export type Store = {
  nodes: Record<string, Track<GraphNodeView>>; edges: Record<string, [number, number | null][]>; mats: Record<string, Track<MaterializationView>>;
  actors: Record<string, Track<ActorView>>; dags: Record<string, Track<DagDoc>>; specs: Record<string, Track<SpecDoc>>; trust: Record<string, Track<TrustView>>;
  problems: Record<string, Track<ProblemBranch>>;
};
export type CompactReplay = {
  meta: Replay["meta"]; chapters: Replay["chapters"]; frames: CompactFrame[];
  tree: TreeNodeC[]; workbench: WorkbenchC[]; agents: AgentFileC[]; plans: Record<string, PlanDocC>; prototypes: PrototypeC[];
  specs: Record<string, SpecDocC>; trust: TrustDocC[]; problems: ProblemBranchC[]; store?: Store;
};

// Edge conventions: Idea -realizes-> artifact | plan node | slice; Spec artifact -governs-> plan node; slice -governs-> node;
// judgment -judges-> subject artifact and -judges-> owning Idea; node -delegates-> child Idea; Idea -returns-> target artifact or node;
// Idea -part|support-> child Problem; Problem -selects-> Idea.
const KINDS = ["selects", "part", "support", "realizes", "judges", "returns", "needs", "governs", "delegates"];
const NODE_TYPES = ["problem", "idea", "artifact", "judgment", "node", "slice"];
const GROUPS = ["K1", "K2", "K3", "K4", "K5", "K6", "K7", "K8"];

/** Structural validation of a replay. Returns a list of problems (empty = valid). */
export function validateReplay(r: Replay): string[] {
  const errs: string[] = [];
  const err = (m: string) => errs.push(m);
  if (r.meta.specVersion !== "0.6") err("meta.specVersion must be 0.6");
  if (r.meta.frames !== r.frames.length) err(`meta.frames ${r.meta.frames} != frames.length ${r.frames.length}`);
  r.chapters.forEach((c, k) => {
    if (c.from > c.to) err(`chapter ${c.id}: from > to`);
    if (c.to >= r.frames.length) err(`chapter ${c.id}: to out of range`);
    const prev = r.chapters[k - 1];
    if (prev && c.from !== prev.to + 1) err(`chapter ${c.id}: not contiguous with previous`);
  });
  r.frames.forEach((f, i) => {
    const at = `frame ${i}`;
    if (f.i !== i) err(`${at}: i=${f.i}`);
    if (!f.event.id || !f.event.kind || !f.event.summary) err(`${at}: event incomplete`);
    if (!f.verdict.ok && (!f.verdict.reason || f.verdict.guards.length === 0)) err(`${at}: rejected verdict needs reason and guards`);
    const ids = new Set(f.graph.nodes.map((n) => n.id));
    if (ids.size !== f.graph.nodes.length) err(`${at}: duplicate graph node id`);
    for (const n of f.graph.nodes) if (!NODE_TYPES.includes(n.type)) err(`${at}: bad node type ${n.type}`);
    for (const e of f.graph.edges) {
      if (!KINDS.includes(e.kind)) err(`${at}: bad edge kind ${e.kind}`);
      if (!ids.has(e.from) || !ids.has(e.to)) err(`${at}: dangling edge ${e.from}->${e.to}`);
    }
    if (f.invariants.map((x) => x.group).join() !== GROUPS.join()) err(`${at}: invariants must list K1..K8 in order`);
    const actorIds = new Set(f.actors.map((a) => a.id));
    for (const a of f.actors) {
      if (a.parent && !actorIds.has(a.parent)) err(`${at}: actor ${a.id} parent ${a.parent} missing`);
      if (!ids.has(a.target)) err(`${at}: actor ${a.id} target ${a.target} is not a graph node`);
    }
    const typeOf = new Map(f.graph.nodes.map((n) => [n.id, n.type]));
    const touchesIdea = new Set<string>();
    for (const e of f.graph.edges) {
      if (typeOf.get(e.from) === "idea") touchesIdea.add(e.to);
      if (typeOf.get(e.to) === "idea") touchesIdea.add(e.from);
    }
    for (const n of f.graph.nodes) if (["artifact", "judgment", "node", "slice"].includes(n.type) && !touchesIdea.has(n.id)) err(`${at}: ${n.type} ${n.id} has no edge to an Idea`);
    for (const m of f.materializations) if (typeOf.get(m.owner) !== "idea") err(`${at}: materialization ${m.id} owner ${m.owner} is not an Idea node`);
    const mids = new Set<string>();
    for (const m of f.materializations) { if (mids.has(m.id)) err(`${at}: duplicate materialization ${m.id}`); mids.add(m.id); }
    for (const m of f.messages) if (!m.from) err(`${at}: message ${m.id} lacks from`);
    for (const tp of f.actionSpace.templates) if (!ids.has(tp.target) && !mids.has(tp.target)) err(`${at}: template ${tp.kind} target ${tp.target} is neither a graph node nor a materialization`);
    if (!ids.has(f.focus)) err(`${at}: focus ${f.focus} is not a graph node`);
    const ch = f.actionSpace.chosen;
    if (ch && !f.actionSpace.templates.some((tp) => tp.kind === ch.kind && tp.target === ch.target && (tp.anchor ?? null) === (ch.anchor ?? null))) err(`${at}: chosen ${ch.kind}@${ch.target} is not among the templates`);
    for (const x of f.frontier ?? []) if (!ids.has(x) && !mids.has(x)) err(`${at}: frontier ${x} is neither a graph node nor a materialization`);
    for (const c of f.choices ?? []) {
      if (!actorIds.has(c.actor)) err(`${at}: choice actor ${c.actor} unknown`);
      if (c.taken !== null && !c.options[c.taken]) err(`${at}: choice ${c.actor} taken ${c.taken} out of range`);
      for (const o of c.options) if (!ids.has(o.target) && !mids.has(o.target)) err(`${at}: choice option ${o.kind} target ${o.target} is neither a graph node nor a materialization`);
    }
    if (f.ledger.workers.used > f.ledger.workers.max) err(`${at}: workers.used > max`);
  });
  return errs;
}

const sortedChanges = (c: [number, unknown][]): boolean => c.every((e, k) => k === 0 || (c[k - 1]![0] < e[0]));
/** Structural validation of a compact replay (tables). Returns a list of problems (empty = valid). */
export function validateCompact(c: CompactReplay): string[] {
  const errs: string[] = [];
  const err = (m: string) => errs.push(m);
  const n = c.frames.length;
  if (c.meta.frames !== n) err(`meta.frames ${c.meta.frames} != frames.length ${n}`);
  const ids = new Set(c.tree.map((t) => t.id));
  if (ids.size !== c.tree.length) err("duplicate tree node id");
  for (const t of c.tree) {
    if (t.parent && !ids.has(t.parent)) err(`tree ${t.id}: parent ${t.parent} missing`);
    if (t.born < 0 || t.born >= n) err(`tree ${t.id}: born out of range`);
    if (!sortedChanges(t.status) || !sortedChanges(t.essential)) err(`tree ${t.id}: change list unsorted`);
    if (t.status[0]?.[0] !== t.born) err(`tree ${t.id}: first status not at born`);
  }
  const seen = new Set<string>();
  for (const t of c.tree) { const chain = new Set<string>(); for (let x: string | null = t.id; x; x = c.tree.find((y) => y.id === x)?.parent ?? null) { if (chain.has(x)) { err(`tree cycle at ${x}`); break; } chain.add(x); if (seen.has(x)) break; } seen.add(t.id); }
  const actorIds = new Set(c.agents.map((a) => a.id));
  for (const a of c.agents) {
    if (a.parent && !actorIds.has(a.parent)) err(`agent ${a.id}: parent ${a.parent} missing`);
    if (!ids.has(a.target[0]?.[1] ?? "")) err(`agent ${a.id}: target ${a.target[0]?.[1]} is not a tree node`);
    for (const k of ["life", "slot", "budget", "inbox", "assignment", "target"] as const) if (!sortedChanges(a[k] as [number, unknown][])) err(`agent ${a.id}: ${k} unsorted`);
  }
  for (const w of c.workbench) {
    if (!ids.has(w.idea)) err(`workbench ${w.idea}: not a tree node`);
    for (const a of w.artifacts) for (const r of a.revisions) if (r && (!sortedChanges(r.head) || !sortedChanges(r.stale))) err(`rev ${r.id}: change list unsorted`);
    for (const x of w.sections) if (!sortedChanges(x.status)) err(`section ${x.id}: unsorted`);
  }
  for (const [k, pl] of Object.entries(c.plans)) for (const d of pl.delegations) if (d.plan && !c.plans[d.plan]) err(`plan ${k}: delegation links missing plan ${d.plan}`);
  for (const p of c.prototypes) {
    if (!sortedChanges(p.status)) err(`prototype ${p.id}: status unsorted`);
    if (p.parent && !c.prototypes.some((q) => q.id === p.parent)) err(`prototype ${p.id}: parent ${p.parent} missing`);
    for (const m of p.movedBy) if (m.frame < p.born || m.frame >= n) err(`prototype ${p.id}: movedBy frame ${m.frame} out of range`);
  }
  c.frames.forEach((f, i) => {
    if (f.i !== i) err(`frame ${i}: i=${f.i}`);
    if (!ids.has(f.focus)) err(`frame ${i}: focus ${f.focus} is not a tree node`);
    for (const x of f.frontier) if (!ids.has(x) && !c.workbench.some((w) => w.artifacts.some((a) => a.id === x))) err(`frame ${i}: frontier ${x} unknown`);
    const ch = f.actionSpace.chosen;
    if (ch && !f.actionSpace.templates.some((tp) => tp.kind === ch.kind && tp.target === ch.target && (tp.anchor ?? null) === (ch.anchor ?? null))) err(`frame ${i}: chosen ${ch.kind}@${ch.target} is not among the templates`);
    if (f.invariants.map((x) => x.group).join() !== GROUPS.join()) err(`frame ${i}: invariants must list K1..K8`);
  });
  return errs;
}

export function toReplayJs(r: Replay | CompactReplay): string {
  return `window.REPLAY = ${JSON.stringify(r)};\n`;
}

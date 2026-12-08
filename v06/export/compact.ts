// The compact replay: large structures once, with [frame, value] change lists (schema.ts). One builder serves every path:
// runReplayCompact feeds it each frame's views as they are computed, and encodeReplay feeds it the views of an expanded Replay.
// expandReplay rebuilds the expanded Replay from the lossless store. Pure: no fs, no clock, no node:.
import type { ProjectCache } from "../core/project.js";
import { mergeEdges, type RawViews } from "../core/project.js";
import type {
  ActorView, ChangeKind, Changes, CompactFrame, CompactReplay, DagDoc, Frame, GraphNodeView, MaterializationView, PlanDocC, PlanNodeC, ProblemBranch, ProtoStatus,
  PrototypeC, Replay, SpecDoc, Status, Store, Track, TrustView, TreeNodeC, WorkbenchC, AgentFileC, RevRowC, SectionRowC, AnchorRowC, ArtifactRowC, ProblemBranchC, SpecDocC, TrustDocC,
} from "./schema.js";

type Edge = GraphNodeViewEdge;
type GraphNodeViewEdge = { from: string; to: string; kind: Frame["graph"]["edges"][number]["kind"] };
const same = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);
/** Append to a change list only when the value differs from the last one. Returns true when it pushed. */
export function pushChange<T>(c: Changes<T>, frame: number, v: T, eq: (a: T, b: T) => boolean = same): boolean {
  const l = c[c.length - 1];
  if (l && eq(l[1], v)) return false;
  c.push([frame, v]);
  return true;
}
/** Value of a change list at frame i (undefined before its first entry). */
export function changeAt<T>(c: Changes<T>, i: number): T | undefined {
  let lo = 0, hi = c.length - 1, out: T | undefined;
  while (lo <= hi) { const mid = (lo + hi) >> 1; const e = c[mid]!; if (e[0] <= i) { out = e[1]; lo = mid + 1; } else hi = mid - 1; }
  return out;
}
const eqArr = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, k) => x === b[k]);
const eqNum = (a: number, b: number): boolean => a === b;

const STATUS: Record<string, Status> = {
  accepted: "accepted", accept: "accepted", done: "accepted", trial: "trial", running: "trial", stale: "stale", rejected: "rejected", reject: "rejected",
  blocked: "blocked", seed: "seed", discarded: "discarded",
};
const toStatus = (s?: string): Status => (s && STATUS[s]) || "open";
const weightOf = (n: GraphNodeViewT): 1 | 2 | 3 => (n.type === "problem" || (n.type === "idea" && n.lifetime === "rolling") ? 3 : n.type === "idea" || n.type === "artifact" ? 2 : 1);
type GraphNodeViewT = Frame["graph"]["nodes"][number];

export type FrameCtx = { eventKind: string; actor: string | null };
export type ViewParts = {
  nodes: GraphNodeViewT[]; staticEdges?: Edge[]; dynEdges?: Edge[]; edges?: Edge[];
  materializations: MaterializationView[]; actors: ActorView[]; dags: DagDoc[]; specs: SpecDoc[]; trust: TrustView[]; problems: ProblemBranch[];
};
export const partsOf = (v: RawViews): ViewParts => ({ nodes: v.graph.nodes, staticEdges: v.staticEdges, dynEdges: v.dynEdges, materializations: v.materializations, actors: v.actors, dags: v.dags, specs: v.specs, trust: v.trust, problems: v.problems });

export class CompactBuilder {
  private tree = new Map<string, TreeNodeC>();
  private prevNode = new Map<string, GraphNodeViewT>();
  private alive = new Set<string>();
  private vanishable = new Set<string>();
  private stamp = new Map<string, number>();
  private prevMat = new Map<string, MaterializationView>();
  private wb = new Map<string, WorkbenchC>();
  private rowOf = new Map<string, ArtifactRowC>();
  private secOf = new Map<string, SectionRowC>();
  private anchorOf = new Map<string, AnchorRowC>();
  private anchorDigest = new Map<string, string>();
  private agents = new Map<string, AgentFileC>();
  private plans: Record<string, PlanDocC> = {};
  private dagSig = "";
  private curPlan = new Map<string, string>();
  private specs: Record<string, SpecDocC> = {};
  private prevSpecHead = new Map<string, string>();
  private trustDocs = new Map<string, TrustDocC>();
  private branches = new Map<string, ProblemBranchC>();
  private protos = new Map<string, PrototypeC>();
  private protoPins = new Map<string, Map<string, string>>();
  private protoSeenJ = new Map<string, Set<string>>();
  private ideaBirthAnchors = new Map<string, Map<string, string>>();
  private neonOfIdea = new Map<string, string[]>();
  private lastProtoByIdea = new Map<string, string>();
  private liveAgents = new Map<string, ActorView>();
  // lossless store
  private store: Store | undefined;
  private lastJson = new Map<string, string>();
  private prevEdgeKeys = new Set<string>();
  private frameCount = 0;
  private chg = new Map<string, { id: string; kind: ChangeKind; via: string[] }>();
  private nodeSig = new Map<string, string>();
  private prevSecStatus = new Map<string, string>();
  private note(id: string, kind: ChangeKind, via: string[] = []): void {
    const rank: Record<ChangeKind, number> = { added: 0, revised: 1, accepted: 2, rejected: 3, stale: 4, invalidated: 5 };
    const o = this.chg.get(id);
    if (!o || rank[kind] > rank[o.kind]) this.chg.set(id, { id, kind, via });
  }
  /** The rows this frame touched (diff of the views). Rule attribution happens in the caller, from the messages delivered. */
  drainChanges(): { id: string; kind: ChangeKind; via: string[] }[] {
    const out = [...this.chg.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    this.chg = new Map();
    return out;
  }

  constructor(private readonly lossless: boolean) {
    if (lossless) this.store = { nodes: {}, edges: {}, mats: {}, actors: {}, dags: {}, specs: {}, trust: {}, problems: {} };
  }

  private track<T>(tbl: Record<string, Track<T>>, group: string, key: string, i: number, v: T | null, skipIfSame?: boolean): void {
    const sig = v === null ? "null" : JSON.stringify(v);
    const k = `${group}|${key}`;
    if (this.lastJson.get(k) === sig && skipIfSame !== false) return;
    this.lastJson.set(k, sig);
    (tbl[key] ??= []).push([i, v]);
  }

  private depthOf(id: string): number {
    let d = 0;
    for (let c = this.tree.get(id)?.parent; c; c = this.tree.get(c)?.parent) d++;
    return d;
  }
  private ancestors(id: string): Set<string> {
    const a = new Set<string>();
    for (let c: string | null | undefined = id; c; c = this.tree.get(c)?.parent) a.add(c);
    return a;
  }

  // ------------------------------------------------------------------------------------------------ one frame
  ingest(i: number, v: ViewParts, ctx: FrameCtx, anchorChanges: { id: string; kind: ChangeKind }[]): void {
    this.frameCount = i + 1;
    this.ingestNodes(i, v.nodes);
    if (this.store) this.ingestEdges(i, v);
    this.ingestSpecs(i, v.specs);
    this.ingestMats(i, v.materializations, v.specs);
    this.ingestActors(i, v.actors);
    this.ingestDags(i, v.dags, v.materializations);
    this.ingestTrust(i, v.trust);
    this.ingestProblems(i, v.problems);
    this.ingestPrototypes(i, v, ctx);
    void anchorChanges;
  }

  private ingestNodes(i: number, nodes: GraphNodeViewT[]): void {
    for (const n of nodes) {
      const prev = this.prevNode.get(n.id);
      if (this.vanishable.has(n.id)) this.stamp.set(n.id, i);
      if (prev === n && this.alive.has(n.id)) continue;
      this.prevNode.set(n.id, n);
      this.alive.add(n.id);
      let t = this.tree.get(n.id);
      const st = toStatus(n.status);
      if (!t) {
        t = { id: n.id, parent: n.parent && this.tree.has(n.parent) ? n.parent : null, kind: n.type, ...(n.role ? { role: n.role } : {}), ...(n.lifetime ? { lifetime: n.lifetime } : {}), weight: weightOf(n), born: i, status: [[i, st]], essential: [[i, !!n.essential]] };
        this.tree.set(n.id, t);
        if (n.type === "node" || n.type === "slice") { this.vanishable.add(n.id); this.stamp.set(n.id, i); }
        if (n.type === "node" || n.type === "slice") this.note(n.id, "added");
      } else {
        pushChange(t.status, i, st, (a, b) => a === b);
        pushChange(t.essential, i, !!n.essential, (a, b) => a === b);
        if ((n.type === "node" || n.type === "slice") && prev && prev.status !== n.status) {
          if (n.status === "done" || n.status === "accepted") this.note(n.id, "accepted");
          else if (n.status === "blocked" || n.status === "stale") this.note(n.id, prev.status === "done" || prev.status === "accepted" ? "invalidated" : "stale");
          else this.note(n.id, "revised");
        }
      }
      if (this.store) this.track(this.store.nodes, "n", n.id, i, n);
    }
    for (const id of this.vanishable) {
      if (this.stamp.get(id) !== i && this.alive.has(id)) {
        this.alive.delete(id);
        pushChange(this.tree.get(id)!.status, i, "discarded", (a, b) => a === b);
        if (this.store) this.track(this.store.nodes, "n", id, i, null);
      }
    }
  }

  private ingestEdges(i: number, v: ViewParts): void {
    const st = this.store!;
    const list = v.edges ?? mergeEdges(v.staticEdges ?? [], v.dynEdges ?? [], (id) => this.alive.has(id));
    const cur = new Set<string>();
    for (const e of list) {
      const k = `${e.kind}|${e.from}|${e.to}`;
      cur.add(k);
      if (!this.prevEdgeKeys.has(k)) (st.edges[k] ??= []).push([i, null]);
    }
    for (const k of this.prevEdgeKeys) if (!cur.has(k)) { const sp = st.edges[k]!; sp[sp.length - 1]![1] = i; }
    this.prevEdgeKeys = cur;
  }

  private ingestSpecs(i: number, specs: SpecDoc[]): void {
    for (const sd of specs) {
      const key = `${sd.id}@${sd.rev}`;
      let d = this.specs[key];
      const headSig = sd.head.join("+");
      if (!d) {
        d = { id: sd.id, rev: sd.rev, owner: sd.owner, elements: sd.elements, head: [[i, sd.head]] };
        this.specs[key] = d;
        this.prevSpecHead.set(key, headSig);
        // anchor rows: one per Spec element, born with the first revision that carries it
        const prevRev = this.specs[`${sd.id}@${sd.rev - 1}`];
        for (const e of sd.elements) {
          const was = this.anchorDigest.get(e.id);
          this.anchorDigest.set(e.id, e.digest);
          const rowKey = `${sd.id}|${e.id}`;
          let a = this.anchorOf.get(rowKey);
          if (!a) { a = { id: e.id, artifact: sd.id, text: e.text, born: i, last: [[i, "added"]] }; this.anchorOf.set(rowKey, a); this.ensureWb(sd.owner, i).anchors.push(a); this.note(e.id, "added"); }
          else if (was !== e.digest) { a.text = e.text; pushChange(a.last, i, "revised", (x, y) => x === y); this.note(e.id, "revised"); }
        }
        void prevRev;
      } else if (this.prevSpecHead.get(key) !== headSig) { d.head.push([i, sd.head]); this.prevSpecHead.set(key, headSig); }
      if (this.store) this.track(this.store.specs, "s", key, i, sd);
    }
  }

  private ensureWb(idea: string, i: number): WorkbenchC {
    let w = this.wb.get(idea);
    if (!w) { w = { idea, depth: this.depthOf(idea), born: i, artifacts: [], sections: [], anchors: [], plan: [] }; this.wb.set(idea, w); }
    return w;
  }

  private ingestMats(i: number, mats: MaterializationView[], _specs: SpecDoc[]): void {
    for (const m of mats) {
      const prev = this.prevMat.get(m.id);
      if (prev === m) continue;
      this.prevMat.set(m.id, m);
      const wb = this.ensureWb(m.owner, i);
      let row = this.rowOf.get(m.id);
      if (!row) { row = { id: m.id, role: m.role, path: m.path, workspace: m.workspace, born: i, pathChanges: [[i, m.path]], revisions: [] }; this.rowOf.set(m.id, row); wb.artifacts.push(row); }
      else pushChange(row.pathChanges, i, m.path, (a, b) => a === b);
      for (const rv of m.revisions) {
        const old = prev?.revisions[rv.rev - 1];
        const rid = `${m.id}@${rv.rev}`;
        const via = (rv.staleReasons ?? []).flatMap((t) => [...t.matchAll(/need ([^@\s]+)/g)].map((x) => x[1]!));
        if (!old) this.note(rid, "added");
        else if (rv.head.includes("accepted") && !old.head.includes("accepted")) this.note(rid, "accepted");
        else if (rv.outcome === "rejected" && old.outcome !== "rejected") this.note(rid, "rejected");
        else if (rv.stale && !old.stale) this.note(rid, old.head.includes("accepted") ? "invalidated" : "stale", via);
        else if (old.head.join("+") !== rv.head.join("+") || old.outcome !== rv.outcome) this.note(rid, "revised");
        let r = row.revisions[rv.rev - 1];
        if (!r) {
          r = { id: `${m.id}@${rv.rev}`, rev: rv.rev, snapshot: rv.snapshot, producer: rv.producer, born: i, head: [], stale: [], judgments: [], outcome: [], ...(rv.iterates ? { iterates: rv.iterates } : {}), ...(rv.batch ? { batch: rv.batch } : {}) };
          row.revisions[rv.rev - 1] = r;
        }
        pushChange(r.head, i, rv.head, eqArr);
        pushChange(r.stale, i, rv.stale, (a, b) => a === b);
        pushChange(r.judgments, i, rv.judgments.map((j) => j.id), eqArr);
        pushChange(r.outcome, i, rv.outcome, (a, b) => a === b);
        if (rv.batch && !r.batch) r.batch = rv.batch;
      }
      for (const sc of m.sections ?? []) {
        const key = `${m.id}|${sc.target}`;
        let s = this.secOf.get(key);
        if (!s) { s = { id: `sec:${sc.target}`, target: sc.target, artifact: m.id, born: i, status: [], contract: [], detail: [] }; this.secOf.set(key, s); wb.sections.push(s); }
        pushChange(s.status, i, sc.status, (a, b) => a === b);
        pushChange(s.contract, i, sc.contract, (a, b) => a === b);
        pushChange(s.detail, i, sc.detail ?? null, (a, b) => a === b);
        const oldSt = this.prevSecStatus.get(key);
        this.prevSecStatus.set(key, sc.status);
        const sid = `sec:${sc.target}`;
        if (oldSt === undefined) this.note(sid, "added");
        else if (oldSt !== sc.status) {
          if (sc.status === "accepted") this.note(sid, "accepted");
          else if (sc.status === "blocked" && (sc.detail ?? "").includes("reject")) this.note(sid, "rejected");
          else if (sc.status === "stale") this.note(sid, oldSt === "accepted" ? "invalidated" : "stale");
          else this.note(sid, "revised");
        }
      }
      if (this.store) this.track(this.store.mats, "m", m.id, i, m);
    }
  }

  private ingestActors(i: number, actors: ActorView[]): void {
    for (const a of actors) {
      let f = this.agents.get(a.id);
      if (!f) {
        f = { id: a.id, role: a.role, parent: a.parent ?? null, depth: 0, born: i, life: [], slot: [], budget: [], inbox: [], assignment: [], target: [] };
        this.agents.set(a.id, f);
        this.note(a.id, "added");
        if (a.role === "neon") (this.neonOfIdea.get(a.target) ?? this.neonOfIdea.set(a.target, []).get(a.target)!).push(a.id);
      }
      if (pushChange(f.life, i, a.life, (x, y) => x === y) && f.life.length > 1) this.note(a.id, "revised");
      pushChange(f.slot, i, a.slot, (x, y) => x === y);
      pushChange(f.budget, i, a.budget, (x, y) => x.free === y.free && x.reserved === y.reserved && x.spent === y.spent);
      pushChange(f.inbox, i, a.inbox, eqNum);
      pushChange(f.assignment, i, a.assignment, (x, y) => x === y);
      pushChange(f.target, i, a.target, (x, y) => x === y);
      this.liveAgents.set(a.id, a);
      if (this.store) this.track(this.store.actors, "a", a.id, i, a);
    }
  }

  /** Port of view-model's plansFromDags: one PlanDoc per DAG revision, delegations linked to the child Idea's current plan. */
  private ingestDags(i: number, dags: DagDoc[], _mats: MaterializationView[]): void {
    let sig = "";
    for (const d of dags) {
      sig += `${d.id}@${d.rev}|${d.head.join("+")}`;
      for (const n of d.nodes) sig += `,${n.id}:${n.delegatesTo ?? ""}:${n.childDag ?? ""}`;
      sig += ";";
    }
    for (const d of dags) {
      const key = `${d.id}@${d.rev}`;
      if (this.nodeSig.has(`doc|${key}`)) continue;
      this.nodeSig.set(`doc|${key}`, "1");
      const prevDoc = dags.find((x) => x.id === d.id && x.rev === d.rev - 1);
      for (const n of d.nodes) {
        const sg = `${n.objective}|${n.after.join()}|${n.contract}|${n.target}|${n.writes.join()}|${JSON.stringify(n.needs)}`;
        const was = prevDoc?.nodes.find((x) => x.id === n.id);
        if (prevDoc) {
          const wasSg = was ? `${was.objective}|${was.after.join()}|${was.contract}|${was.target}|${was.writes.join()}|${JSON.stringify(was.needs)}` : undefined;
          if (wasSg === undefined) this.note(n.id, "added"); else if (wasSg !== sg) this.note(n.id, "revised");
        }
      }
    }
    if (this.store) for (const d of dags) this.track(this.store.dags, "d", `${d.id}@${d.rev}`, i, d);
    if (sig !== this.dagSig) {
      this.dagSig = sig;
      const rank = (x: DagDoc) => (x.head.includes("trial") ? 2 : x.head.includes("accepted") ? 1 : 0);
      const current = new Map<string, DagDoc>();
      for (const d of dags) { const c = current.get(d.id); if (!c || rank(d) > rank(c) || (rank(d) === rank(c) && d.rev > c.rev)) current.set(d.id, d); }
      const sections = new Set<string>();
      for (const w of this.wb.values()) for (const s of w.sections) sections.add(s.target);
      const memo = new Map<string, string>();
      const register = (dag: { id: string; rev: number }, idea: string, body: Pick<PlanDocC, "nodes" | "delegations">): string => {
        const base = `${dag.id}@${dag.rev}`;
        const variants = Object.keys(this.plans).filter((k) => k === base || k.startsWith(`${base}.f`));
        const hit = variants.find((k) => same({ nodes: this.plans[k]!.nodes, delegations: this.plans[k]!.delegations }, body));
        if (hit) return hit;
        const id = variants.length ? `${base}.f${i}` : base;
        this.plans[id] = { id, idea, dag, ...body, source: "replay" };
        return id;
      };
      const planOf = (d: DagDoc, seen: Set<string>): string => {
        const key = `${d.id}@${d.rev}`;
        if (memo.has(key)) return memo.get(key)!;
        seen.add(d.id);
        const child = (dagId?: string): string | null => { const c = dagId ? current.get(dagId) : undefined; return c && !seen.has(c.id) ? planOf(c, seen) : null; };
        const nodes: PlanNodeC[] = d.nodes.map((n) => ({ id: n.id, objective: n.objective, after: n.after, section: sections.has(n.id) ? `sec:${n.id}` : null, delegate: n.delegatesTo ? { idea: n.delegatesTo, plan: child(n.childDag) } : null }));
        seen.delete(d.id);
        const delegations = nodes.flatMap((n) => (n.delegate ? [{ node: n.id, idea: n.delegate.idea, plan: n.delegate.plan }] : []));
        const id = register({ id: d.id, rev: d.rev }, d.owner, { nodes, delegations });
        memo.set(key, id);
        return id;
      };
      for (const d of dags) planOf(d, new Set());
      this.curPlan = new Map([...current.values()].map((d) => [d.owner, planOf(d, new Set())]));
    }
    for (const w of this.wb.values()) pushChange(w.plan, i, this.curPlan.get(w.idea) ?? null, (a, b) => a === b);
  }

  private ingestTrust(i: number, trust: TrustView[]): void {
    for (const t of trust) {
      const key = `${t.id}@${t.rev}`;
      let d = this.trustDocs.get(key);
      if (!d) { d = { id: t.id, rev: t.rev, capability: t.capability, assessorVersion: t.assessorVersion, scope: t.scope, evidence: t.evidence, createdBy: t.createdBy, active: [], current: [], reliedOn: [], reliedAt: [] }; this.trustDocs.set(key, d); }
      pushChange(d.active, i, t.active, (a, b) => a === b);
      pushChange(d.current, i, t.current, (a, b) => a === b);
      for (let k = d.reliedOn.length; k < t.reliedOn.length; k++) d.reliedOn.push(t.reliedOn[k]!); // append-only: judgments never stop having relied on it
      pushChange(d.reliedAt, i, t.reliedOn.length, eqNum);
      if (this.store) this.track(this.store.trust, "t", key, i, t);
    }
  }

  private ingestProblems(i: number, problems: ProblemBranch[]): void {
    for (const p of problems) {
      let b = this.branches.get(p.problem);
      if (!b) { b = { problem: p.problem, ideas: [] }; this.branches.set(p.problem, b); }
      for (const x of p.ideas) {
        let e = b.ideas.find((y) => y.idea === x.idea);
        if (!e) { e = { idea: x.idea, lifetime: x.lifetime, status: [] }; b.ideas.push(e); }
        pushChange(e.status, i, x.status, (a, c) => a === c);
      }
      if (this.store) this.track(this.store.problems, "p", p.problem, i, p);
    }
  }

  // ------------------------------------------------------------------------------------------------ prototypes (output revisions)
  private pinnedAnchors(idea: string, v: ViewParts): Map<string, string> {
    const m = new Map<string, string>();
    for (const sd of v.specs) if (sd.owner === idea && (sd.head.includes("trial") || sd.head.includes("accepted")) ) for (const e of sd.elements) if (sd.head.includes("trial") || !m.has(e.id)) m.set(e.id, e.digest);
    for (const d of v.dags) if (d.owner === idea && (d.head.includes("trial") || d.head.includes("accepted"))) for (const n of d.nodes) m.set(n.id, `${n.objective}|${n.after.join()}|${n.contract}|${n.writes.join()}|${JSON.stringify(n.needs)}`);
    return m;
  }

  private statusOf(revs: MaterializationView["revisions"], k: number, ideaClosed: boolean, idea: string): ProtoStatus {
    const r = revs[k]!;
    const later = revs.slice(k + 1);
    if (r.stale) return "stale";
    if (r.head.includes("accepted")) return "accepted";
    if (later.some((x) => x.head.includes("accepted"))) return "superseded";
    if (this.tree.get(idea)?.lifetime === "trial" && ideaClosed) return "discarded";
    if (r.head.includes("trial")) return "trial";
    return later.length ? "superseded" : "trial";
  }

  private ingestPrototypes(i: number, v: ViewParts, ctx: FrameCtx): void {
    // an idea's pinned anchors at its first sight (the baseline for its first prototype)
    for (const w of this.wb.values()) if (!this.ideaBirthAnchors.has(w.idea)) this.ideaBirthAnchors.set(w.idea, this.pinnedAnchors(w.idea, v));
    for (const m of v.materializations) {
      if (m.role !== "output") continue;
      const idea = m.owner;
      const prevView = this.prevProtoMat.get(m.id);
      const neons = this.neonOfIdea.get(idea) ?? [];
      const closed = neons.length > 0 && neons.every((n) => this.liveAgents.get(n)?.life === "closed");
      const sig = `${m.revisions.length}|${m.revisions.map((r) => `${r.head.join("+")}${r.stale ? "!" : ""}${r.judgments.length}`).join(",")}|${closed}`;
      if (prevView === sig) continue;
      this.prevProtoMat.set(m.id, sig);
      m.revisions.forEach((rv, k) => {
        if (rv.rev < 2) return; // revision 1 is the seed (it authorizes trial work only; it is not a prototype)
        const id = `${m.id}@${rv.rev}`;
        const status = this.statusOf(m.revisions, k, closed, idea);
        let p = this.protos.get(id);
        if (!p) {
          const predId = rv.rev - 1 >= 2 ? `${m.id}@${rv.rev - 1}` : undefined;
          const pins = this.pinnedAnchors(idea, v);
          const base = (predId ? this.protoPins.get(predId) : undefined) ?? this.ideaBirthAnchors.get(idea) ?? new Map<string, string>();
          const kept: string[] = [], discarded: string[] = [];
          for (const [a, d] of base) { if (pins.get(a) === d) kept.push(a); else discarded.push(a); }
          const specDoc = v.specs.filter((sd) => sd.owner === idea && sd.head.includes("trial")).at(-1) ?? v.specs.filter((sd) => sd.owner === idea).at(-1);
          const anc = this.ancestors(idea);
          const quals = v.trust.filter((t) => t.current && anc.has(t.scope)).map((t) => ({ id: t.id, scope: t.scope, active: t.active }));
          p = {
            id, idea, output: { id: m.id, rev: rv.rev }, born: i, status: [], movedBy: [], fate: "open", kept, discarded,
            spec: specDoc ? specDoc.elements.map((e) => ({ id: e.id, text: e.text, criteria: e.criteria })) : [], trust: { qualifications: quals },
            ...(predId ? { parent: predId } : {}),
          };
          const prob = this.tree.get(idea)?.parent;
          if (prob) p.problem = prob;
          this.protos.set(id, p);
          this.protoPins.set(id, pins);
          this.protoSeenJ.set(id, new Set());
        }
        const seen = this.protoSeenJ.get(id)!;
        const moved = pushChange(p.status, i, status, (a, b) => a === b);
        const fresh = rv.judgments.map((j) => j.id).filter((j) => !seen.has(j));
        if (moved && p.status.length > 1) {
          p.movedBy.push({ frame: i, to: status, event: ctx.eventKind, actor: ctx.actor, judgments: fresh });
          for (const j of fresh) seen.add(j);
          // an accepted revision discards the earlier revisions it superseded
          if (status === "accepted") for (let q = 0; q < k; q++) { const pr = this.protos.get(`${m.id}@${m.revisions[q]!.rev}`); if (pr && !p.discarded.includes(pr.id)) p.discarded.push(pr.id); }
        }
      });
    }
  }
  private prevProtoMat = new Map<string, string>();

  // ------------------------------------------------------------------------------------------------ finish
  finish(meta: Replay["meta"], chapters: Replay["chapters"], frames: CompactFrame[]): CompactReplay {
    // agents: depth-first listing
    const kids = new Map<string | null, AgentFileC[]>();
    for (const x of this.agents.values()) { const p = x.parent && this.agents.has(x.parent) ? x.parent : null; (kids.get(p) ?? kids.set(p, []).get(p)!).push(x); }
    const listing: AgentFileC[] = [];
    const walk = (p: string | null, d: number): void => { for (const x of kids.get(p) ?? []) { x.depth = d; listing.push(x); walk(x.id, d + 1); } };
    walk(null, 0);
    const wbs = [...this.wb.values()].sort((a, b) => a.depth - b.depth || a.born - b.born);
    const protos = [...this.protos.values()].sort((a, b) => a.born - b.born);
    for (const p of protos) {
      const last = p.status[p.status.length - 1]?.[1];
      const wasAccepted = p.status.some(([, st]) => st === "accepted");
      // a stale revision keeps its historical acceptance (evidence is never deleted); only current validity is withheld
      p.fate = last === "accepted" || (last === "stale" && wasAccepted) ? "kept" : last === "superseded" || last === "discarded" ? "discarded" : "open";
    }
    const out: CompactReplay = {
      meta, chapters, frames, tree: [...this.tree.values()], workbench: wbs, agents: listing, plans: this.plans, prototypes: protos, specs: this.specs,
      trust: [...this.trustDocs.values()], problems: [...this.branches.values()],
    };
    if (this.store) out.store = this.store;
    return out;
  }
}

// ---------------------------------------------------------------------------------------------------- expand (lossless store -> Replay)
const idxOf = (keys: string[]): Map<string, number> => new Map(keys.map((k, n) => [k, n]));
const live = <T>(t: Track<T> | undefined, i: number): T | null => (t ? (changeAt(t, i) ?? null) : null);
const TYPE_RANK: Record<string, number> = { problem: 0, idea: 1, artifact: 2, node: 3, slice: 4, judgment: 5 };

export function expandReplay(c: CompactReplay): Replay {
  const st = c.store;
  if (!st) throw new Error("expandReplay needs a lossless CompactReplay (store missing)");
  const nodeKeys = Object.keys(st.nodes);
  const matKeys = Object.keys(st.mats);
  const matIdx = idxOf(matKeys);
  const edgeKeys = Object.keys(st.edges);
  const frames: Frame[] = c.frames.map((cf, i) => {
    const nodes: GraphNodeViewT[] = [];
    for (const k of nodeKeys) { const n = live(st.nodes[k], i); if (n) nodes.push(n); }
    nodes.sort((a, b) => TYPE_RANK[a.type]! - TYPE_RANK[b.type]! || (a.type === "node" || a.type === "slice" ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : 0));
    // stable: Array.prototype.sort is stable, creation order is preserved inside problem/idea/artifact/judgment groups
    const edges: Edge[] = [];
    for (const k of edgeKeys) {
      const spans = st.edges[k]!;
      if (spans.some(([a, b]) => a <= i && (b === null || i < b))) { const [kind, from, to] = k.split("|") as [Edge["kind"], string, string]; edges.push({ kind, from, to }); }
    }
    edges.sort((a, b) => (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : a.from < b.from ? -1 : a.from > b.from ? 1 : a.to < b.to ? -1 : a.to > b.to ? 1 : 0));
    const mats: MaterializationView[] = [];
    for (const k of matKeys) { const m = live(st.mats[k], i); if (m) mats.push(m); }
    const actors: ActorView[] = [];
    for (const k of Object.keys(st.actors)) { const a = live(st.actors[k], i); if (a) actors.push(a); }
    const sortRev = <T extends { id: string; rev: number }>(xs: T[]): T[] => xs.sort((a, b) => (matIdx.get(a.id) ?? 1e9) - (matIdx.get(b.id) ?? 1e9) || a.rev - b.rev);
    const dags: DagDoc[] = [];
    for (const k of Object.keys(st.dags)) { const d = live(st.dags[k], i); if (d) dags.push(d); }
    const specs: SpecDoc[] = [];
    for (const k of Object.keys(st.specs)) { const d = live(st.specs[k], i); if (d) specs.push(d); }
    const trustKeys = Object.keys(st.trust).map((k) => k.slice(0, k.lastIndexOf("@")));
    const tIdx = idxOf([...new Set(trustKeys)]);
    const trust: TrustView[] = [];
    for (const k of Object.keys(st.trust)) { const t = live(st.trust[k], i); if (t) trust.push(t); }
    trust.sort((a, b) => (tIdx.get(a.id) ?? 0) - (tIdx.get(b.id) ?? 0) || a.rev - b.rev);
    const probIdx = idxOf(nodeKeys.filter((k) => st.nodes[k]![0]![1]?.type === "problem"));
    const problems: ProblemBranch[] = [];
    for (const k of Object.keys(st.problems)) { const p = live(st.problems[k], i); if (p) problems.push(p); }
    problems.sort((a, b) => (probIdx.get(a.problem) ?? 0) - (probIdx.get(b.problem) ?? 0));
    const { ...small } = cf;
    return { ...small, materializations: mats, graph: { nodes, edges }, actors, dags: sortRev(dags), specs: sortRev(specs), trust, problems } as Frame;
  });
  return { meta: c.meta, chapters: c.chapters, frames, prototypes: c.prototypes };
}

// ---------------------------------------------------------------------------------------------------- encode (Replay -> compact)
function toViewParts(f: Frame): ViewParts {
  return { nodes: f.graph.nodes, edges: f.graph.edges, materializations: f.materializations, actors: f.actors, dags: f.dags, specs: f.specs, trust: f.trust, problems: f.problems };
}
export function smallFrame(f: Frame): CompactFrame {
  const { materializations: _m, graph: _g, actors: _a, dags: _d, specs: _s, trust: _t, problems: _p, ...small } = f;
  return small;
}
/** Encode an expanded Replay as a lossless CompactReplay (tables plus store). */
export function encodeReplay(r: Replay): CompactReplay {
  const b = new CompactBuilder(true);
  r.frames.forEach((f, i) => b.ingest(i, toViewParts(f), { eventKind: f.event.kind, actor: f.event.actor ?? null }, []));
  return b.finish(r.meta, r.chapters, r.frames.map(smallFrame));
}
export type { ProjectCache };

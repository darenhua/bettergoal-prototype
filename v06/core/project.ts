// L8: every view is derived from stored records, heads and topology. project(s) is the only way the replay reads state.
// projectRaw(s, cache) is the same derivation for a run of consecutive states: a ProjectCache keeps append-only indexes and
// reuses view objects whose inputs did not change, so a long run costs O(changed + live) per frame instead of O(history).
// Ordering contract (what expandReplay reproduces): graph nodes are problems, ideas, artifacts (each in creation order), plan
// nodes and slices (sorted by id), then judgments (creation order); edges sorted by (kind, from, to); materializations in
// artifact creation order; revisions by rev; sections sorted by target; actors in creation order; dags and specs in
// (artifact creation order, rev) order; trust by (id, rev); problem branches in problem creation order.
import { Derived, derive } from "./derive.js";
import { REVIEW_RESERVE, sumPrefix } from "./ledger.js";
import type { Artifact, Batch, ID, Idea, Judgment, State } from "./types.js";
import type { ActorView, DagDoc, GraphNodeView, GraphView, LedgerView, MaterializationView, ProblemBranch, RevisionView, SpecDoc, TrustView, Views } from "./views.js";
import { elementDigest } from "./derive.js";
import { last } from "./util.js";

type EdgeV = GraphView["edges"][number];
const short = (t: string, n = 44): string => (t.length > n ? t.slice(0, n - 1) + "..." : t);
const ek = (e: EdgeV): string => `${e.kind}|${e.from}|${e.to}`;

export type RawViews = Omit<Views, "graph"> & { graph: { nodes: GraphNodeView[] }; staticEdges: EdgeV[]; dynEdges: EdgeV[] };

/** Valid only along one history (each state extends the previous one). A fresh cache is always safe. */
export class ProjectCache {
  batchByRev = new Map<string, Batch>();
  judgesByBatch = new Map<ID, Judgment[]>();
  relied = new Map<string, ID[]>();
  ideasOfProblem = new Map<ID, ID[]>();
  staticEdges: EdgeV[] = [];
  nodeObj = new Map<ID, GraphNodeView>();
  matCache = new Map<ID, { sig: string; dyn: boolean; view: MaterializationView }>();
  specStatic = new Map<string, SpecDoc["elements"]>();
  private seen = { batches: 0, judgments: 0, ideas: 0, problems: 0 };

  sync(s: State): void {
    const bk = Object.keys(s.batches);
    for (let k = this.seen.batches; k < bk.length; k++) {
      const b = s.batches[bk[k]!]!;
      for (const o of b.ops) if (o.op === "putObject" && o.object.kind === "artifact") { const key = `${o.object.id}@${o.object.rev}`; if (!this.batchByRev.has(key)) this.batchByRev.set(key, b); }
    }
    this.seen.batches = bk.length;
    const pk = Object.keys(s.objects.problems);
    for (let k = this.seen.problems; k < pk.length; k++) {
      const p = last(s.objects.problems[pk[k]!])!;
      if (p.parent) this.staticEdges.push({ from: p.parent.idea, to: p.id, kind: p.parent.relation });
    }
    this.seen.problems = pk.length;
    const ik = Object.keys(s.objects.ideas);
    for (let k = this.seen.ideas; k < ik.length; k++) {
      const i = last(s.objects.ideas[ik[k]!])!;
      (this.ideasOfProblem.get(i.problem) ?? this.ideasOfProblem.set(i.problem, []).get(i.problem)!).push(i.id);
      this.staticEdges.push({ from: i.id, to: i.output, kind: "realizes" });
      if (i.lifetime === "rolling") for (const c of Object.values(i.controls)) this.staticEdges.push({ from: i.id, to: c, kind: "realizes" });
    }
    this.seen.ideas = ik.length;
    const jk = Object.keys(s.objects.judgments);
    for (let k = this.seen.judgments; k < jk.length; k++) {
      const j = s.objects.judgments[jk[k]!]!;
      (this.judgesByBatch.get(j.subject.ref.id) ?? this.judgesByBatch.set(j.subject.ref.id, []).get(j.subject.ref.id)!).push(j);
      const rk = `${j.qualification.id}@${j.qualification.rev}`;
      (this.relied.get(rk) ?? this.relied.set(rk, []).get(rk)!).push(j.id);
      const b = s.batches[j.subject.ref.id];
      if (b) {
        this.staticEdges.push({ from: j.id, to: b.scope, kind: "judges" });
        for (const o of b.ops) if (o.op === "putObject" && o.object.kind === "artifact") this.staticEdges.push({ from: j.id, to: o.object.id, kind: "judges" });
      }
    }
    this.seen.judgments = jk.length;
  }
}

function revisionViews(s: State, d: Derived, c: ProjectCache, id: ID): { views: RevisionView[]; dynamic: boolean; jc: number } {
  const list = s.objects.artifacts[id] ?? [];
  const h = s.refs.head[id] ?? {};
  let dynamic = h.accepted !== undefined;
  let jc = 0;
  const views = list.map((a) => {
    const head: ("trial" | "accepted")[] = [];
    if (h.trial === a.rev) head.push("trial");
    if (h.accepted === a.rev) head.push("accepted");
    const b = c.batchByRev.get(`${id}@${a.rev}`);
    const js = b ? c.judgesByBatch.get(b.id) ?? [] : [];
    jc += js.length;
    const judgments = js.map((j) => ({ id: j.id, slot: j.slot, verdict: j.verdict, counted: j.counted.ok }));
    let stale = false;
    let staleReasons: string[] | undefined;
    if (h.accepted === a.rev) { const r = d.invalidReasons({ id, rev: a.rev }); stale = r.length > 0; if (stale) staleReasons = r; }
    else if (h.trial === a.rev && d.needsOfRev(a).length) { dynamic = true; stale = !d.validHead(id, "trial"); if (stale) staleReasons = ["a declared need no longer holds"]; }
    else if (b && !head.length && b.origin !== "checkpoint" && b.origin !== "late" && !s.acceptances[b.id]) { dynamic = true; stale = d.batchExpectsStale(b); if (stale) staleReasons = ["expected base pins changed"]; }
    let outcome: RevisionView["outcome"] = "pending";
    if (h.accepted === a.rev) outcome = "accepted";
    else if (h.accepted !== undefined && h.accepted > a.rev) outcome = "superseded";
    else if (b && (b.origin === "checkpoint" || b.origin === "late")) outcome = "evidence";
    else if (b && js.some((j) => j.verdict === "reject" && j.counted.ok)) outcome = "rejected";
    return {
      rev: a.rev, snapshot: a.materialization.snapshot, producer: `${a.producer.id}@${a.producer.rev}`, head, stale, ...(a.rev > 1 ? { iterates: a.rev - 1 } : {}),
      ...(b ? { batch: b.id } : {}), outcome, judgments, ...(staleReasons ? { staleReasons } : {}),
    } satisfies RevisionView;
  });
  return { views, dynamic, jc };
}

function sectionsByIdea(s: State, d: Derived): Map<ID, ReturnType<Derived["sections"]>> {
  const m = new Map<ID, ReturnType<Derived["sections"]>>();
  for (const id in s.objects.ideas) { const i = d.idea(id) as Idea; if (i.lifetime === "rolling") m.set(id, d.sections(id)); }
  return m;
}

function materializations(s: State, d: Derived, c: ProjectCache, secs: ReturnType<typeof sectionsByIdea>): MaterializationView[] {
  const out: MaterializationView[] = [];
  for (const id in s.objects.artifacts) {
    const list = s.objects.artifacts[id]!;
    const h = s.refs.head[id];
    const head = (d.head(id, "trial") ?? last(list)) as Artifact;
    const isResults = head.body.kind === "results";
    let jc = 0;
    for (const a of list) { const b = c.batchByRev.get(`${id}@${a.rev}`); if (b) jc += c.judgesByBatch.get(b.id)?.length ?? 0; }
    const sig = `${list.length}|${h?.trial}|${h?.accepted}|${head.materialization.path}|${jc}`;
    const hit = c.matCache.get(id);
    // a quiet artifact (no accepted head, no needs on the trial head, no staged candidate that can go stale) with unchanged revisions, heads and judgments
    if (hit && !hit.dyn && hit.sig === sig) { out.push(hit.view); continue; }
    const { views, dynamic } = revisionViews(s, d, c, id);
    const m: MaterializationView = { id, role: head.body.kind, owner: head.owner, workspace: head.materialization.workspace, path: head.materialization.path, revisions: views };
    if (isResults) {
      m.sections = (secs.get(head.owner) ?? []).map((x) => ({ target: x.target, status: x.status as never, contract: `${x.contract.id}@${x.contract.rev}`, ...(x.detail ? { detail: x.detail } : {}) })).sort((p, q) => (p.target < q.target ? -1 : p.target > q.target ? 1 : 0));
    }
    c.matCache.set(id, { sig, dyn: dynamic || isResults, view: m });
    out.push(m);
  }
  return out;
}

function nodeObj(c: ProjectCache, n: GraphNodeView): GraphNodeView {
  const old = c.nodeObj.get(n.id);
  if (old && old.type === n.type && old.label === n.label && old.status === n.status && old.essential === n.essential && old.lifetime === n.lifetime && old.owner === n.owner && old.role === n.role && old.parent === n.parent) return old;
  c.nodeObj.set(n.id, n);
  return n;
}

function graph(s: State, d: Derived, c: ProjectCache, secs: ReturnType<typeof sectionsByIdea>, wantEdges: boolean): { nodes: GraphNodeView[]; dyn: EdgeV[] } {
  const nodes: GraphNodeView[] = [];
  const ess = new Set(s.refs.essential);
  for (const pid in s.objects.problems) {
    const p = last(s.objects.problems[pid])!;
    nodes.push(nodeObj(c, { id: pid, type: "problem", label: short(p.objective), essential: ess.has(pid), ...(p.parent ? { owner: p.parent.idea, parent: p.parent.idea } : {}) }));
  }
  for (const iid in s.objects.ideas) {
    const i = d.idea(iid)!;
    nodes.push(nodeObj(c, { id: iid, type: "idea", label: short(i.hypothesis), essential: ess.has(i.problem), lifetime: i.lifetime, status: s.refs.selected[i.problem] === iid ? "selected" : "alternative", parent: i.problem }));
  }
  const arts = s.objects.artifacts;
  for (const aid in arts) {
    const a = (d.head(aid, "trial") ?? last(arts[aid]))!;
    const h = s.refs.head[aid];
    const status = h?.accepted !== undefined ? (d.validAccepted(aid) ? "accepted" : "stale") : "trial";
    nodes.push(nodeObj(c, { id: aid, type: "artifact", label: `${aid} ${a.body.kind}`, status, owner: a.owner, role: a.body.kind, parent: a.owner }));
  }
  const planNodes = [...d.allNodes()].sort((x, y) => (x.node.id < y.node.id ? -1 : x.node.id > y.node.id ? 1 : 0));
  for (const { node, idea } of planNodes) nodes.push(nodeObj(c, { id: node.id, type: "node", label: short(node.objective), status: d.nodeStatus(node), owner: idea, parent: idea }));
  const sliceNodes: { id: ID; idea: ID; nodes: ID[] }[] = [];
  for (const iid in s.objects.ideas) {
    const dag = d.dagOf(iid);
    if (dag) for (const sl of dag.body.slices) sliceNodes.push({ id: sl.id, idea: iid, nodes: sl.nodes });
  }
  sliceNodes.sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  for (const sl of sliceNodes) nodes.push(nodeObj(c, { id: sl.id, type: "slice", label: `slice ${sl.id.split("#")[1] ?? sl.id}`, owner: sl.idea, parent: sl.idea, status: secs.get(sl.idea)?.find((x) => x.target === sl.id)?.status ?? "planned" }));
  for (const jid in s.objects.judgments) {
    const j = s.objects.judgments[jid]!;
    const old = c.nodeObj.get(jid);
    if (old) { nodes.push(old); continue; }
    const b = s.batches[j.subject.ref.id];
    const art = b?.ops.find((o) => o.op === "putObject" && o.object.kind === "artifact");
    nodes.push(nodeObj(c, { id: jid, type: "judgment", label: `${j.slot}: ${j.verdict}${j.counted.ok ? "" : " (uncounted)"}`, status: j.verdict, ...(b ? { owner: b.scope } : {}), ...(art && art.op === "putObject" ? { parent: art.object.id } : b ? { parent: b.scope } : {}) }));
  }
  if (!wantEdges) return { nodes, dyn: [] };
  const has = (id: ID): boolean => c.nodeObj.has(id);
  const dyn: EdgeV[] = [];
  const seen = new Set<string>();
  const add = (from: ID, to: ID, kind: EdgeV["kind"]): void => {
    const k = `${kind}|${from}|${to}`;
    if (!seen.has(k)) { seen.add(k); dyn.push({ from, to, kind }); }
  };
  for (const pid in s.refs.selected) add(pid, s.refs.selected[pid]!, "selects");
  for (const aid in s.refs.head) {
    for (const level of ["trial", "accepted"] as const) {
      const a = d.head(aid, level);
      if (!a) continue;
      for (const n of d.needsOfRev(a)) {
        const r = d.resolveAnchor(n.anchor, n.level);
        if (r && r.artifact !== aid && has(aid) && has(r.artifact)) add(aid, r.artifact, "needs");
      }
    }
  }
  for (const { node, idea, dag } of planNodes) {
    add(idea, node.id, "realizes");
    const holder = d.resolveAnchor(node.element, "trial")?.artifact;
    if (holder && has(node.id)) add(holder, node.id, "governs");
    for (const nd of node.needs) { const r = d.resolveAnchor(nd.anchor, nd.level); if (r && has(node.id) && has(r.artifact)) add(node.id, r.artifact, "needs"); }
    void dag;
  }
  for (const node in s.refs.delegation) {
    const to = s.refs.delegation[node]!;
    if (d.findNode(node) && has(node) && has(to) && s.objects.ideas[to]) add(node, to, "delegates");
  }
  for (const sl of sliceNodes) { add(sl.idea, sl.id, "realizes"); for (const n of sl.nodes) if (has(n)) add(sl.id, n, "governs"); }
  for (const iid in s.objects.ideas) {
    const i = d.idea(iid)!;
    if (!i.returnTo) continue;
    const t = i.returnTo.target;
    const dest = i.returnTo.route === "work" ? t : d.resolveAnchor(t, "trial")?.artifact ?? d.resolveAnchor(t, "accepted")?.artifact;
    if (dest && has(dest)) add(iid, dest, "returns");
  }
  return { nodes, dyn };
}

function actors(s: State): ActorView[] {
  const reserved = new Map<string, number>();
  for (const k in s.attempts) {
    const x = s.attempts[k]!;
    if (x.status === "reserved" || x.status === "running" || x.status === "cancelling") reserved.set(x.requester, (reserved.get(x.requester) ?? 0) + (s.ledger.accounts[x.reservation]?.units ?? 0));
  }
  const out: ActorView[] = [];
  for (const k in s.actors) {
    const a = s.actors[k]!;
    out.push({
      id: a.id, role: a.role, ...(a.parent ? { parent: a.parent } : {}), life: a.life, slot: a.life === "running", assignment: a.label, target: a.target,
      budget: { free: s.ledger.accounts[`free:${a.id}`]?.units ?? 0, reserved: reserved.get(a.id) ?? 0, spent: s.ledger.spentBy[a.id]?.units ?? 0 }, inbox: a.inbox.length,
    });
  }
  return out;
}

function ledger(s: State): LedgerView {
  const l = s.ledger;
  const free = sumPrefix(l, "free:"), res = sumPrefix(l, "res:"), rr = l.accounts[REVIEW_RESERVE] ?? { units: 0, steps: 0 }, sp = l.accounts["spent"] ?? { units: 0, steps: 0 };
  let running = 0;
  for (const k in s.actors) if (s.actors[k]!.life === "running") running++;
  return {
    grant: l.total.units, free: free.units, reserved: res.units + rr.units, spent: sp.units, fuel: l.fuel,
    workers: { used: running, max: s.policy.workers.max },
    steps: { grant: l.total.steps, free: free.steps, reserved: res.steps + rr.steps, spent: sp.steps },
  };
}

function dags(s: State, d: Derived): DagDoc[] {
  const out: DagDoc[] = [];
  for (const id in s.objects.artifacts) {
    const list = s.objects.artifacts[id]!;
    if (list[0]!.body.kind !== "dag") continue;
    const h = s.refs.head[id] ?? {};
    const cur = d.head(id, "trial");
    for (const a of list) {
      if (a.body.kind !== "dag") continue;
      const isCur = cur?.rev === a.rev;
      out.push({
        id, rev: a.rev, owner: a.owner, head: [...(h.trial === a.rev ? ["trial" as const] : []), ...(h.accepted === a.rev ? ["accepted" as const] : [])],
        nodes: a.body.nodes.map((n) => {
          const child = s.refs.delegation[n.id];
          const ci = child ? d.idea(child) : undefined;
          return {
            id: n.id, element: n.element, objective: n.objective, after: n.after, needs: n.needs, contract: `${n.contract.id}@${n.contract.rev}`, target: n.target, writes: n.writes,
            status: isCur ? d.nodeStatus(n) : "historic", ...(child ? { delegatesTo: child } : {}), ...(ci && ci.lifetime === "rolling" ? { childDag: ci.controls.dag } : {}),
          };
        }),
        slices: a.body.slices.map((x) => ({ id: x.id, nodes: x.nodes, contract: `${x.contract.id}@${x.contract.rev}` })),
        aggregate: { id: a.body.aggregate.id, contract: `${a.body.aggregate.contract.id}@${a.body.aggregate.contract.rev}` },
      });
    }
  }
  return out;
}

function specs(s: State, c: ProjectCache): SpecDoc[] {
  const out: SpecDoc[] = [];
  for (const id in s.objects.artifacts) {
    const list = s.objects.artifacts[id]!;
    if (list[0]!.body.kind !== "spec") continue;
    const h = s.refs.head[id] ?? {};
    for (const a of list) {
      if (a.body.kind !== "spec") continue;
      const key = `${id}@${a.rev}`;
      let els = c.specStatic.get(key);
      if (!els) { els = a.body.elements.map((e) => ({ id: e.id, text: e.text, digest: elementDigest(e), criteria: e.criteria })); c.specStatic.set(key, els); }
      out.push({ id, rev: a.rev, owner: a.owner, head: [...(h.trial === a.rev ? ["trial" as const] : []), ...(h.accepted === a.rev ? ["accepted" as const] : [])], elements: els });
    }
  }
  return out;
}

function trust(s: State, c: ProjectCache): TrustView[] {
  const out: TrustView[] = [];
  for (const id in s.objects.qualifications) {
    const list = s.objects.qualifications[id]!;
    for (const q of list) {
      out.push({
        id, rev: q.rev, capability: q.capability, assessorVersion: q.assessorVersion, scope: q.scope, active: q.active, current: q.rev === list.length,
        evidence: q.evidence.map((e) => e.id), createdBy: q.createdBy, reliedOn: (c.relied.get(`${id}@${q.rev}`) ?? []).slice(),
      });
    }
  }
  return out;
}

function problems(s: State, c: ProjectCache): ProblemBranch[] {
  const out: ProblemBranch[] = [];
  for (const [pid, ideas] of c.ideasOfProblem) {
    if (ideas.length < 2) continue; // a Problem with one Idea has no sibling branches
    out.push({ problem: pid, ideas: ideas.map((iid) => { const i = last(s.objects.ideas[iid])!; return { idea: iid, status: s.refs.selected[pid] === iid ? "selected" as const : "alternative" as const, lifetime: i.lifetime }; }) });
  }
  return out;
}

export function projectRaw(s: State, c: ProjectCache, opts: { edges?: boolean; derived?: Derived } = {}): RawViews {
  c.sync(s);
  const d = opts.derived ?? derive(s);
  const secs = sectionsByIdea(s, d);
  const g = graph(s, d, c, secs, opts.edges !== false);
  return {
    materializations: materializations(s, d, c, secs), graph: { nodes: g.nodes }, staticEdges: c.staticEdges, dynEdges: g.dyn, actors: actors(s), ledger: ledger(s),
    dags: dags(s, d), essential: [...s.refs.essential], specs: specs(s, c), trust: trust(s, c), problems: problems(s, c),
  };
}

const edgeCmp = (a: EdgeV, b: EdgeV): number => (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : a.from < b.from ? -1 : a.from > b.from ? 1 : a.to < b.to ? -1 : a.to > b.to ? 1 : 0);
/** Merge static and dynamic edges into the canonical (sorted, deduplicated) edge list. */
export function mergeEdges(staticEdges: EdgeV[], dynEdges: EdgeV[], has: (id: ID) => boolean): EdgeV[] {
  const seen = new Set<string>();
  const out: EdgeV[] = [];
  for (const e of [...staticEdges, ...dynEdges]) {
    if (!has(e.from) || !has(e.to)) continue;
    const k = ek(e);
    if (!seen.has(k)) { seen.add(k); out.push(e); }
  }
  return out.sort(edgeCmp);
}

export function project(s: State): Views {
  const raw = projectRaw(s, new ProjectCache());
  const ids = new Set(raw.graph.nodes.map((n) => n.id));
  const { staticEdges, dynEdges, graph: g, ...rest } = raw;
  return { ...rest, graph: { nodes: g.nodes, edges: mergeEdges(staticEdges, dynEdges, (id) => ids.has(id)) } };
}
export const edgeKey = ek;

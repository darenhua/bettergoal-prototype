// L8: status is derived, never stored. One Derived object per state answers every "what is true now" question
// (heads, anchors, need satisfaction, current acceptance, node readiness, sheet sections, message owners, edges).
// L13: authority was checked once, when a judgment was recorded (Judgment.counted). Here, current acceptance is derived from
// current refs only: the qualification ref a judgment used must still be the current, active revision.
import type {
  Acceptance, Actor, ActorId, Artifact, Batch, Contract, DagNode, Dict, Evaluation, ID, Idea, Judgment, Level, Need, Pin,
  Qualification, Ref, State,
} from "./types.js";
import { canon, hash, keys, last, sortedUniq, values } from "./util.js";

// Records are immutable once stored (state.ts shares them across states), so a digest is memoized per object identity.
function memoDigest<T extends object>(f: (x: T) => string): (x: T) => string {
  const m = new WeakMap<T, string>();
  return (x) => { let d = m.get(x); if (d === undefined) { d = f(x); m.set(x, d); } return d; };
}
export const artifactDigest = memoDigest((a: Artifact): string => hash({ body: a.body, content: a.content }));
export const contractDigest = memoDigest((c: Contract): string => hash({ id: c.id, rev: c.rev, criteria: c.criteria, checks: c.checks }));
export const nodeDigest = memoDigest((n: DagNode): string => hash(n)); // position in DAG.nodes (priority) is deliberately not part of the digest
export const sliceDigest = memoDigest((s: { id: ID; nodes: ID[]; contract: Ref }): string => hash({ id: s.id, nodes: [...s.nodes].sort(), contract: s.contract }));
export const elementDigest = memoDigest((e: { id: ID; text: string; criteria: ID[] }): string => hash(e));
export const refKey = (r: Ref): string => `${r.id}@${r.rev}`;

/** Anchor id -> digest for one artifact revision. The artifact id itself is the whole-content anchor. */
const anchorMemo = new WeakMap<Artifact, Dict<string>>();
export function anchorsOf(a: Artifact): Dict<string> {
  const hit = anchorMemo.get(a);
  if (hit) return hit;
  const out = computeAnchors(a);
  anchorMemo.set(a, out);
  return out;
}
function computeAnchors(a: Artifact): Dict<string> {
  const out: Dict<string> = { [a.id]: artifactDigest(a) };
  const b = a.body;
  if (b.kind === "spec") for (const e of b.elements) out[e.id] = elementDigest(e);
  if (b.kind === "dag") {
    for (const n of b.nodes) out[n.id] = nodeDigest(n);
    for (const sl of b.slices) out[sl.id] = sliceDigest(sl);
    out[b.aggregate.id] = hash(b.aggregate);
  }
  return out;
}

export type NeedStatus = "ok" | "missing" | "digest" | "invalid";
export type NodeStatus = "done" | "running" | "ready" | "blocked";
export type Section = { target: ID; kind: "node" | "slice" | "aggregate"; dag: ID; contract: Ref; status: string; detail?: string; evaluation?: ID };
export type Verdict3 =
  | { state: "none" }
  | { state: "pending"; evaluation?: ID }
  | { state: "accepted" | "rejected" | "withheld"; evaluation: ID; judgments: ID[]; why: string[] };

export class Derived {
  private anchorIdx = new Map<string, { artifact: ID; digest: string }>();
  private anchorBuilt: Level | undefined;
  private anchorIdxT = new Map<string, { artifact: ID; digest: string }>();
  private validMemo = new Map<string, boolean>();
  private visiting = new Set<string>();
  constructor(public readonly s: State) {}

  // ---------------------------------------------------------------- objects and heads
  artifact(ref: Ref): Artifact | undefined {
    return this.s.objects.artifacts[ref.id]?.[ref.rev - 1];
  }
  latestRev(id: ID): number {
    return this.s.objects.artifacts[id]?.length ?? 0;
  }
  headRev(id: ID, level: Level): number | undefined {
    const h = this.s.refs.head[id];
    if (!h) return undefined;
    return level === "accepted" ? h.accepted : (h.trial ?? h.accepted);
  }
  head(id: ID, level: Level): Artifact | undefined {
    const r = this.headRev(id, level);
    return r === undefined ? undefined : this.artifact({ id, rev: r });
  }
  idea(id: ID): Idea | undefined {
    return last(this.s.objects.ideas[id]);
  }
  ideaRef(id: ID): Ref | undefined {
    const n = this.s.objects.ideas[id]?.length;
    return n ? { id, rev: n } : undefined;
  }
  contract(ref: Ref): Contract | undefined {
    return this.s.objects.contracts[ref.id]?.[ref.rev - 1];
  }
  qualification(id: ID): Qualification | undefined {
    return last(this.s.objects.qualifications[id]);
  }
  actor(id: ActorId): Actor | undefined {
    return this.s.actors[id];
  }

  // ---------------------------------------------------------------- anchors and needs
  private buildAnchors(level: Level): Map<string, { artifact: ID; digest: string }> {
    const m = new Map<string, { artifact: ID; digest: string }>();
    for (const id of keys(this.s.refs.head)) {
      const a = this.head(id, level);
      if (!a) continue;
      const an = anchorsOf(a);
      for (const k of Object.keys(an)) if (!m.has(k)) m.set(k, { artifact: id, digest: an[k] as string });
    }
    return m;
  }
  resolveAnchor(anchor: ID, level: Level): { artifact: ID; digest: string } | undefined {
    if (level === "accepted") {
      if (this.anchorBuilt === undefined) { this.anchorIdx = this.buildAnchors("accepted"); this.anchorBuilt = "accepted"; }
      return this.anchorIdx.get(anchor);
    }
    if (this.anchorIdxT.size === 0) this.anchorIdxT = this.buildAnchors("trial");
    return this.anchorIdxT.get(anchor);
  }
  pinOf(anchor: ID, level: Level): Pin | undefined {
    const r = this.resolveAnchor(anchor, level);
    if (!r) return undefined;
    const rev = this.headRev(r.artifact, level);
    return rev === undefined ? undefined : { ref: { id: r.artifact, rev }, anchor, digest: r.digest };
  }
  needOf(anchor: ID, level: Level): Need | undefined {
    const r = this.resolveAnchor(anchor, level);
    return r ? { anchor, digest: r.digest, level } : undefined;
  }
  /** The needs a revision declares: its own plus, for an Idea's output, the Idea's needs. */
  needsOfRev(a: Artifact): Need[] {
    const idea = this.idea(a.owner);
    const own = a.needs;
    return idea && idea.output === a.id ? [...own, ...idea.needs] : own;
  }
  needStatus(n: Need): NeedStatus {
    const r = this.resolveAnchor(n.anchor, n.level);
    if (!r) return "missing";
    if (r.digest !== n.digest) return "digest";
    if (n.level === "accepted") return this.validAccepted(r.artifact) ? "ok" : "invalid";
    return this.validHead(r.artifact, "trial") ? "ok" : "invalid";
  }
  needsSatisfied(needs: Need[]): boolean {
    return needs.every((n) => this.needStatus(n) === "ok");
  }
  /** Trial-level validity: every declared need of the trial head still holds (needs name their own level). */
  validHead(id: ID, level: Level): boolean {
    const a = this.head(id, level);
    if (!a) return false;
    const key = `h:${level}:${refKey({ id, rev: a.rev })}`;
    return this.memo(key, () => this.needsSatisfied(this.needsOfRev(a)));
  }
  private memo(key: string, f: () => boolean): boolean {
    const m = this.validMemo.get(key);
    if (m !== undefined) return m;
    if (this.visiting.has(key)) return false; // a validity cycle is never valid (K2 rejects it at publish)
    this.visiting.add(key);
    const v = f();
    this.visiting.delete(key);
    this.validMemo.set(key, v);
    return v;
  }

  // ---------------------------------------------------------------- acceptance (current, derived)
  private accByRev?: Map<string, Acceptance>;
  private accByNode?: Map<ID, Acceptance[]>;
  private buildAcc(): void {
    this.accByRev = new Map();
    this.accByNode = new Map();
    for (const k of keys(this.s.acceptances)) {
      const acc = this.s.acceptances[k] as Acceptance;
      for (const r of acc.artifacts) this.accByRev.set(refKey(r), acc); // last publication wins
      if (acc.node) { const l = this.accByNode.get(acc.node.id) ?? []; l.push(acc); this.accByNode.set(acc.node.id, l); }
    }
  }
  acceptanceFor(ref: Ref): Acceptance | undefined {
    if (!this.accByRev) this.buildAcc();
    return this.accByRev!.get(refKey(ref));
  }
  /** Judgment's qualification ref is still the current, active revision (L13: derived from current refs). */
  qualificationCurrent(j: Judgment): boolean {
    const q = this.qualification(j.qualification.id);
    return !!q && q.rev === j.qualification.rev && q.active;
  }
  acceptanceStillHolds(acc: Acceptance): boolean {
    return acc.judgments.every((id) => {
      const j = this.s.objects.judgments[id];
      return !!j && this.qualificationCurrent(j);
    });
  }
  revValid(ref: Ref): boolean {
    const a = this.artifact(ref);
    if (!a) return false;
    return this.memo(`r:${refKey(ref)}`, () => {
      const acc = this.acceptanceFor(ref);
      return !!acc && this.acceptanceStillHolds(acc) && this.needsSatisfied(this.needsOfRev(a));
    });
  }
  validAccepted(id: ID): boolean {
    const r = this.headRev(id, "accepted");
    return r !== undefined && this.revValid({ id, rev: r });
  }
  /** Why a revision is not currently valid (empty when valid). Used by projections and K4. */
  invalidReasons(ref: Ref): string[] {
    const a = this.artifact(ref);
    if (!a) return ["missing revision"];
    const out: string[] = [];
    const acc = this.acceptanceFor(ref);
    if (!acc) out.push("no acceptance record");
    else
      for (const id of acc.judgments) {
        const j = this.s.objects.judgments[id];
        if (j && !this.qualificationCurrent(j)) out.push(`qualification ${j.qualification.id} no longer current for slot ${j.slot}`);
      }
    for (const n of this.needsOfRev(a)) {
      const st = this.needStatus(n);
      if (st !== "ok") out.push(`need ${n.anchor}@${n.level}: ${st}`);
    }
    return out;
  }

  // ---------------------------------------------------------------- evaluations and the acceptance verdict (P9, L1)
  private evBySubject?: Map<ID, Evaluation[]>;
  private evBySection?: Map<ID, Evaluation[]>;
  private jByEval?: Map<ID, Judgment[]>;
  private buildEvals(): void {
    this.evBySubject = new Map(); this.evBySection = new Map(); this.jByEval = new Map();
    for (const e of values(this.s.evaluations)) {
      const a = this.evBySubject.get(e.subject.ref.id) ?? []; a.push(e); this.evBySubject.set(e.subject.ref.id, a);
      if (e.section) { const b = this.evBySection.get(e.section) ?? []; b.push(e); this.evBySection.set(e.section, b); }
    }
    for (const l of this.evBySubject.values()) l.sort((x, y) => x.order - y.order);
    for (const l of this.evBySection.values()) l.sort((x, y) => x.order - y.order);
    for (const j of values(this.s.objects.judgments)) { const l = this.jByEval.get(j.evaluation) ?? []; l.push(j); this.jByEval.set(j.evaluation, l); }
  }
  evaluationsFor(subject: Pin, contract: Pin): Evaluation[] {
    if (!this.evBySubject) this.buildEvals();
    return (this.evBySubject!.get(subject.ref.id) ?? []).filter((e) => canon(e.subject) === canon(subject) && canon(e.contract) === canon(contract));
  }
  evaluationsOfSection(target: ID): Evaluation[] {
    if (!this.evBySection) this.buildEvals();
    return this.evBySection!.get(target) ?? [];
  }
  judgmentsOf(evaluation: ID): Judgment[] {
    if (!this.jByEval) this.buildEvals();
    return this.jByEval!.get(evaluation) ?? [];
  }
  pendingSlots(e: Evaluation): ID[] {
    const c = this.contract(e.contract.ref);
    if (!c) return [];
    const done = new Set(this.judgmentsOf(e.id).map((j) => j.slot));
    return c.checks.map((k) => k.id).filter((id) => !done.has(id));
  }
  /** P9: use exactly the latest complete evaluation. Slots reject > withhold > accept; uncounted evidence withholds. */
  verdict(subject: Pin, contract: Pin): Verdict3 {
    const c = this.contract(contract.ref);
    if (!c || contractDigest(c) !== contract.digest) return { state: "withheld", evaluation: "", judgments: [], why: ["contract pin does not resolve exactly"] };
    if (c.criteria.length === 0 || c.checks.length === 0) return { state: "withheld", evaluation: "", judgments: [], why: ["contract is empty"] };
    const evs = this.evaluationsFor(subject, contract);
    if (evs.length === 0) return { state: "none" };
    const complete = evs.filter((e) => this.pendingSlots(e).length === 0);
    const e = last(complete);
    if (!e) return { state: "pending", evaluation: (last(evs) as Evaluation).id };
    const js = this.judgmentsOf(e.id);
    const why: string[] = [];
    let reject = false, withhold = false;
    for (const chk of c.checks) {
      const j = js.find((x) => x.slot === chk.id) as Judgment;
      if (!j.counted.ok) { withhold = true; why.push(`${chk.id}: unqualified (${j.counted.reasons.join("; ")})`); continue; }
      if (j.verdict === "reject") { reject = true; why.push(`${chk.id}: reject`); }
      else if (j.verdict === "uncertain") { withhold = true; why.push(`${chk.id}: uncertain`); }
    }
    const ids = js.map((x) => x.id).sort();
    if (reject) return { state: "rejected", evaluation: e.id, judgments: ids, why };
    if (withhold) return { state: "withheld", evaluation: e.id, judgments: ids, why };
    return { state: "accepted", evaluation: e.id, judgments: ids, why: [] };
  }
  /** Verdict plus the qualification-currency check publish needs (derived, not re-judging recorded authority). */
  verdictCurrent(subject: Pin, contract: Pin): Verdict3 {
    const v = this.verdict(subject, contract);
    if (v.state !== "accepted") return v;
    const stale = v.judgments.filter((id) => !this.qualificationCurrent(this.s.objects.judgments[id] as Judgment));
    return stale.length ? { state: "withheld", evaluation: v.evaluation, judgments: v.judgments, why: stale.map((id) => `qualification for ${id} no longer current`) } : v;
  }
  batchPin(b: Batch): Pin {
    return { ref: { id: b.id, rev: 1 }, anchor: b.id, digest: b.digest };
  }

  // ---------------------------------------------------------------- plans, nodes, sections
  /** The DAG revision plans actually run from: accepted head if any, else the trial head (seed plans are trial). */
  dagOf(ideaId: ID): { artifact: Artifact; body: Extract<Artifact["body"], { kind: "dag" }> } | undefined {
    const idea = this.idea(ideaId);
    if (!idea || idea.lifetime !== "rolling") return undefined;
    const a = this.head(idea.controls.dag, "trial");
    return a && a.body.kind === "dag" ? { artifact: a, body: a.body } : undefined;
  }
  private nodesCache?: { node: DagNode; idea: ID; dag: ID }[];
  private nodeMap?: Map<ID, { node: DagNode; idea: ID; dag: ID }>;
  allNodes(): { node: DagNode; idea: ID; dag: ID }[] {
    if (!this.nodesCache) {
      const out: { node: DagNode; idea: ID; dag: ID }[] = [];
      for (const id of keys(this.s.objects.ideas)) {
        const d = this.dagOf(id);
        if (d) for (const n of d.body.nodes) out.push({ node: n, idea: id, dag: d.artifact.id });
      }
      this.nodesCache = out;
      this.nodeMap = new Map();
      for (const x of out) if (!this.nodeMap.has(x.node.id)) this.nodeMap.set(x.node.id, x);
    }
    return this.nodesCache;
  }
  findNode(id: ID): { node: DagNode; idea: ID; dag: ID } | undefined {
    this.allNodes();
    return this.nodeMap!.get(id);
  }
  private liveMap?: Map<string, Actor>;
  liveOwner(assignment: ID): Actor | undefined {
    if (!this.liveMap) {
      this.liveMap = new Map();
      for (const a of values(this.s.actors)) if (a.life !== "closed" && !this.liveMap.has(a.assignment)) this.liveMap.set(a.assignment, a);
    }
    return this.liveMap.get(assignment);
  }
  nodeDone(n: DagNode): boolean {
    if (!this.accByNode) this.buildAcc();
    const dig = nodeDigest(n);
    return (this.accByNode!.get(n.id) ?? []).some((acc) => acc.node!.digest === dig && acc.artifacts.every((r) => this.revValid(r)));
  }
  nodeStatus(n: DagNode): NodeStatus {
    if (this.nodeDone(n)) return "done";
    if (this.liveOwner(n.id)) return "running";
    if (this.nodeBlockers(n).length === 0) return "ready";
    return "blocked";
  }
  nodeBlockers(n: DagNode): string[] {
    const out: string[] = [];
    for (const p of n.after) {
      const pn = this.findNode(p);
      if (!pn) out.push(`prerequisite ${p} missing`);
      else if (!this.nodeDone(pn.node)) out.push(`prerequisite ${p} not done`);
    }
    for (const need of n.needs) {
      const st = this.needStatus(need);
      if (st !== "ok") out.push(`need ${need.anchor}@${need.level}: ${st}`);
    }
    return out;
  }
  /** P5: one section per current node, slice and aggregate, with the contract that element pins. */
  sections(ideaId: ID): Section[] {
    const d = this.dagOf(ideaId);
    if (!d) return [];
    const mk = (target: ID, kind: Section["kind"], contract: Ref, nodes: DagNode[]): Section => {
      const base = { target, kind, dag: d.artifact.id, contract };
      const evs = this.evaluationsOfSection(target);
      const cdig = (() => { const c = this.contract(contract); return c ? contractDigest(c) : ""; })();
      const cur = evs.filter((e) => e.contract.ref.id === contract.id && e.contract.ref.rev === contract.rev && e.contract.digest === cdig);
      if (cur.length === 0) {
        if (evs.length > 0) return { ...base, status: "stale", detail: `evidence is for contract ${evs[evs.length - 1]!.contract.ref.id}@${evs[evs.length - 1]!.contract.ref.rev}` };
        const blocked = nodes.some((n) => this.nodeStatus(n) === "blocked");
        return { ...base, status: blocked ? "blocked" : "planned", ...(blocked ? { detail: nodes.flatMap((n) => this.nodeBlockers(n)).join("; ") } : {}) };
      }
      const e = cur[cur.length - 1] as Evaluation;
      const batch = this.s.batches[e.subject.ref.id];
      const published = !!batch && !!this.s.acceptances[batch.id];
      // a published batch was current at commit; only an unpublished candidate goes stale when its expected pins move
      const subjectStale = !batch || canon(this.batchPin(batch)) !== canon(e.subject) || (!published && this.batchExpectsStale(batch));
      const pend = this.pendingSlots(e);
      const v = this.verdict(e.subject, e.contract);
      if (pend.length > 0) {
        const human = values(this.s.attempts).some((a) => a.evaluation === e.id && a.human && a.status !== "settled" && a.status !== "cancelled");
        return { ...base, status: human ? "awaiting_human" : "collecting", evaluation: e.id, detail: `pending ${pend.join(", ")}` };
      }
      if (subjectStale && v.state !== "accepted") return { ...base, status: "stale", evaluation: e.id, detail: "subject or base changed" };
      if (v.state === "accepted") {
        if (kind !== "node") {
          const acc2 = batch ? this.s.acceptances[batch.id] : undefined;
          const invalid = !!acc2 && !acc2.artifacts.every((r) => this.revValid(r));
          return { ...base, status: subjectStale || invalid ? "stale" : "accepted", evaluation: e.id, detail: subjectStale ? "subject or base changed" : invalid ? "accepted evidence no longer current" : "slice contract accepted on the completing candidate" };
        }
        const acc = this.s.acceptances[e.subject.ref.id];
        const published = !!acc && acc.contract.ref.id === e.contract.ref.id && acc.contract.ref.rev === e.contract.ref.rev;
        if (published) {
          const stillValid = acc!.artifacts.every((r) => this.revValid(r)) && nodes.every((n) => this.nodeDone(n));
          return { ...base, status: stillValid ? "accepted" : "stale", evaluation: e.id, ...(stillValid ? {} : { detail: "accepted evidence no longer current" }) };
        }
        return { ...base, status: subjectStale ? "stale" : "ready", evaluation: e.id, detail: "all required slots accept; not yet published" };
      }
      return { ...base, status: "blocked", evaluation: e.id, detail: v.state === "none" || v.state === "pending" ? "" : v.why.join("; ") };
    };
    const byId = new Map(d.body.nodes.map((n) => [n.id, n]));
    return [
      ...d.body.nodes.map((n) => mk(n.id, "node", n.contract, [n])),
      ...d.body.slices.map((sl) => mk(sl.id, "slice", sl.contract, sl.nodes.map((x) => byId.get(x)).filter((x): x is DagNode => !!x))),
      mk(d.body.aggregate.id, "aggregate", d.body.aggregate.contract, d.body.nodes),
    ];
  }
  /** Expected old pins of a batch that no longer hold. Same-base rule: anchors the batch itself writes are compared with the accepted head only
   * ("none" means no accepted head existed); other anchors with the accepted digest, else the trial digest. */
  staleExpects(b: Batch): Pin[] {
    const writes = new Set(b.ops.flatMap((o) => (o.op === "putObject" && o.object.kind === "artifact" ? [o.object.id] : [])));
    return b.expects.filter((p) => {
      const acc = this.resolveAnchor(p.anchor, "accepted");
      const owner = this.resolveAnchor(p.anchor, "trial") ?? acc;
      if (p.digest === "none") return !!acc;
      if (owner && writes.has(owner.artifact)) return !acc || acc.digest !== p.digest;
      const cur = acc ?? owner;
      return !cur || cur.digest !== p.digest;
    });
  }
  batchExpectsStale(b: Batch): boolean {
    return this.staleExpects(b).length > 0;
  }
  expectsStaleAt(pins: Pin[], level: Level): Pin[] {
    return pins.filter((p) => {
      const r = this.resolveAnchor(p.anchor, level);
      return !r || r.digest !== p.digest;
    });
  }

  // ---------------------------------------------------------------- ownership and routing helpers
  ideaChain(ideaId: ID): ID[] {
    const out: ID[] = [];
    let cur: ID | undefined = ideaId;
    while (cur && !out.includes(cur)) {
      out.push(cur);
      const i = this.idea(cur);
      const p = i ? last(this.s.objects.problems[i.problem]) : undefined;
      cur = p?.parent?.idea;
    }
    return out;
  }
  /** The live Neon of an idea, else the nearest ancestor idea's live Neon (the supervisor route). */
  ownerActor(ideaId: ID): ActorId | undefined {
    for (const i of this.ideaChain(ideaId)) {
      const a = values(this.s.actors).find((x) => x.role === "neon" && x.idea === i && x.life !== "closed");
      if (a) return a.id;
    }
    return undefined;
  }
  /** A trial scope's inline Spec element is a governing anchor too (it is not an artifact). */
  inlineOwner(anchor: ID): ID | undefined {
    for (const id of keys(this.s.objects.ideas)) {
      const i = this.idea(id) as Idea;
      if (i.lifetime === "trial" && i.inline.spec.some((e) => e.id === anchor)) return id;
    }
    return undefined;
  }
  ownerOfAnchor(anchor: ID): ID | undefined {
    const r = this.resolveAnchor(anchor, "trial") ?? this.resolveAnchor(anchor, "accepted");
    if (!r) return this.inlineOwner(anchor);
    return this.head(r.artifact, "trial")?.owner;
  }
  /** Is this anchor a Spec element (an artifact element or a trial's inline element)? */
  isSpecElement(anchor: ID): boolean {
    const r = this.resolveAnchor(anchor, "trial");
    const a = r && this.head(r.artifact, "trial");
    if (a && a.body.kind === "spec" && a.body.elements.some((e) => e.id === anchor)) return true;
    return !!this.inlineOwner(anchor);
  }
  governingSpecOwner(anchor: ID): ID | undefined {
    return this.ownerOfAnchor(anchor);
  }
  runningCount(): number {
    return values(this.s.actors).filter((a) => a.life === "running").length;
  }
  private logIds?: Set<string>;
  /** True when an event with this id is already in the log (one index per Derived, so a probe is O(1)). */
  logHas(id: string): boolean {
    if (!this.logIds) this.logIds = new Set(this.s.log.map((e) => e.event.id));
    return this.logIds.has(id);
  }
  private pubIds?: Set<string>;
  /** Batches a revise-publish request has already applied (from the log; one index per Derived). */
  wasPublished(batch: string): boolean {
    if (!this.pubIds) {
      this.pubIds = new Set();
      for (const e of this.s.log) if (e.verdict.ok && e.event.type === "request" && e.event.request.kind === "revise" && e.event.request.mode === "publish") this.pubIds.add(e.event.request.batch);
    }
    return this.pubIds.has(batch);
  }
  private pendingMemo?: number;
  pendingEffects(): number {
    return (this.pendingMemo ??= values(this.s.attempts).filter((a) => a.status === "reserved" || a.status === "running" || a.status === "cancelling").length);
  }
  essentialSet(): Set<ID> {
    return new Set(this.s.refs.essential);
  }
  /** Descendant actors (children, recursively). */
  descendants(id: ActorId): Actor[] {
    const kids = values(this.s.actors).filter((a) => a.parent === id);
    return kids.flatMap((k) => [k, ...this.descendants(k.id)]);
  }
  childIdeas(ideaId: ID): ID[] {
    return keys(this.s.objects.problems).flatMap((pid) => {
      const p = last(this.s.objects.problems[pid]);
      return p?.parent?.idea === ideaId ? [p.id] : [];
    });
  }
  sortedUniqIds(a: string[]): string[] {
    return sortedUniq(a);
  }
}

export const derive = (s: State): Derived => new Derived(s);

// ---------------------------------------------------------------- P4: one derived edge list and acyclic()
export type EdgeKind = "part" | "support" | "governs" | "needs" | "delegates" | "returns" | "owns" | "prerequisite" | "selects" | "realizes" | "judges";
export type Edge = { kind: EdgeKind; from: string; to: string };

export function edges(s: State): Edge[] {
  const d = derive(s);
  const out: Edge[] = [];
  for (const pid of keys(s.objects.problems)) {
    const p = last(s.objects.problems[pid]);
    const sel = s.refs.selected[pid];
    if (sel) out.push({ kind: "selects", from: pid, to: sel });
    if (p?.parent) out.push({ kind: p.parent.relation, from: p.parent.idea, to: pid });
  }
  for (const iid of keys(s.objects.ideas)) {
    const i = d.idea(iid) as Idea;
    out.push({ kind: "realizes", from: iid, to: i.output });
    if (i.lifetime === "rolling") for (const c of Object.values(i.controls)) out.push({ kind: "realizes", from: iid, to: c });
    if (i.returnTo) out.push({ kind: "returns", from: iid, to: i.returnTo.target });
  }
  for (const aid of keys(s.refs.head)) {
    for (const level of ["trial", "accepted"] as Level[]) {
      const a = d.head(aid, level);
      if (!a) continue;
      for (const n of d.needsOfRev(a)) {
        const r = d.resolveAnchor(n.anchor, n.level);
        if (r && r.artifact !== aid) out.push({ kind: "needs", from: aid, to: r.artifact });
      }
      if (a.body.kind === "dag" && level === "trial") {
        for (const n of a.body.nodes) {
          for (const p of n.after) out.push({ kind: "prerequisite", from: n.id, to: p });
          for (const nd of n.needs) {
            const r = d.resolveAnchor(nd.anchor, nd.level);
            if (r) out.push({ kind: "needs", from: n.id, to: r.artifact });
          }
          out.push({ kind: "governs", from: n.element, to: n.id });
        }
      }
    }
  }
  for (const node of keys(s.refs.delegation)) {
    const fn = d.findNode(node);
    const to = s.refs.delegation[node] as ID;
    out.push({ kind: "delegates", from: fn ? fn.idea : node, to });
    out.push({ kind: "delegates", from: node, to });
  }
  for (const p of keys(s.refs.pathOwner)) out.push({ kind: "owns", from: s.refs.pathOwner[p] as ID, to: p });
  const seen = new Set<string>();
  return out.filter((e) => { const k = `${e.kind}|${e.from}|${e.to}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

/** True iff the subgraph of the given edge kinds has no directed cycle. */
export function acyclic(es: Edge[], kinds: EdgeKind[]): boolean {
  return findCycle(es, kinds) === undefined;
}
export function findCycle(es: Edge[], kinds: EdgeKind[]): string[] | undefined {
  const adj = new Map<string, string[]>();
  for (const e of es) if (kinds.includes(e.kind)) { const l = adj.get(e.from) ?? []; l.push(e.to); adj.set(e.from, l); }
  const state = new Map<string, 1 | 2>();
  const stack: string[] = [];
  const visit = (u: string): string[] | undefined => {
    state.set(u, 1);
    stack.push(u);
    for (const v of adj.get(u) ?? []) {
      if (state.get(v) === 1) return [...stack.slice(stack.indexOf(v)), v];
      if (!state.has(v)) { const c = visit(v); if (c) return c; }
    }
    stack.pop();
    state.set(u, 2);
    return undefined;
  };
  for (const u of [...adj.keys()].sort()) if (!state.has(u)) { const c = visit(u); if (c) return c; }
  return undefined;
}

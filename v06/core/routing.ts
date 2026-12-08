// L6: the message policy M1-M9 is a data table {rule, source, recipients(s0, s1, fact) -> ActorId[]}.
// A message id is hash(event id, rule, target), so delivery is idempotent by key. Routing never invents content or edits plans.
import { Derived, anchorsOf, derive, edges, nodeDigest, sliceDigest } from "./derive.js";
import type { ActorId, Artifact, ID, Message, State } from "./types.js";
import { hash, keys, sortedUniq, values } from "./util.js";

export type Fact =
  | { kind: "designReturn"; from: ActorId; target: ID; summary: string }
  | { kind: "workReturn"; from: ActorId; target: ID; summary: string }
  | { kind: "specChanged"; anchors: ID[] }
  | { kind: "planChanged"; dag: ID; idea: ID; nodes: ID[]; priorityOnly: boolean }
  | { kind: "sliceChanged"; dag: ID; idea: ID; targets: ID[] }
  | { kind: "observation"; from: ActorId; supervisor: ActorId; scope: ID; targets: ID[]; summary: string }
  | { kind: "outputChanged"; anchors: ID[] }
  | { kind: "qualChanged"; qualification: ID }
  | { kind: "steer"; from: ActorId; to: ActorId; text: string };

type Rule = { rule: string; source: Fact["kind"]; recipients: (s0: State, s1: State, f: Fact) => { to: ActorId | undefined; subject: string; text: string }[] };

/** Actors that declare a need on any of these anchors, plus owners of DAG nodes whose element or needs touch them. */
function consumersOf(d: Derived, anchors: ID[]): ActorId[] {
  const out: (ActorId | undefined)[] = [];
  const set = new Set(anchors);
  for (const aid of keys(d.s.refs.head)) {
    for (const level of ["trial", "accepted"] as const) {
      const a = d.head(aid, level);
      if (a && d.needsOfRev(a).some((n) => set.has(n.anchor))) out.push(d.ownerActor(a.owner));
    }
  }
  for (const { node, idea } of d.allNodes()) if (node.needs.some((n) => set.has(n.anchor))) out.push(d.ownerActor(idea));
  return sortedUniq(out.filter((x): x is ActorId => !!x));
}
const owner = (d: Derived, idea: ID | undefined): ActorId | undefined => (idea ? d.ownerActor(idea) : undefined);

export const MESSAGE_RULES: Rule[] = [
  { rule: "M1", source: "designReturn", recipients: (_s0, s1, f) => {
    if (f.kind !== "designReturn") return [];
    const d = derive(s1);
    return [{ to: owner(d, d.ownerOfAnchor(f.target)), subject: f.target, text: `design return to ${f.target}: ${f.summary}` }];
  } },
  { rule: "M2", source: "workReturn", recipients: (_s0, s1, f) => {
    if (f.kind !== "workReturn") return [];
    const d = derive(s1);
    return [{ to: owner(d, d.findNode(f.target)?.idea), subject: f.target, text: `work return for ${f.target}: pending integration and review, not accepted: ${f.summary}` }];
  } },
  { rule: "M3", source: "specChanged", recipients: (_s0, s1, f) => {
    if (f.kind !== "specChanged") return [];
    const d = derive(s1);
    const set = new Set(f.anchors);
    const dagOwners = d.allNodes().filter((n) => set.has(n.node.element)).map((n) => d.ownerActor(n.idea));
    return sortedUniq([...dagOwners.filter((x): x is ActorId => !!x), ...consumersOf(d, f.anchors)]).map((to) => ({ to, subject: f.anchors.join(","), text: `Spec anchor(s) published: ${f.anchors.join(", ")}` }));
  } },
  { rule: "M4", source: "planChanged", recipients: (_s0, s1, f) => {
    if (f.kind !== "planChanged") return [];
    const d = derive(s1);
    const kids = f.nodes.map((n) => owner(d, s1.refs.delegation[n]));
    return sortedUniq([owner(d, f.idea), ...kids].filter((x): x is ActorId => !!x)).map((to) => ({ to, subject: f.dag, text: f.priorityOnly ? `plan priority changed in ${f.dag}` : `plan changed in ${f.dag}: ${f.nodes.join(", ")}` }));
  } },
  { rule: "M5", source: "sliceChanged", recipients: (_s0, s1, f) => {
    if (f.kind !== "sliceChanged") return [];
    const d = derive(s1);
    return [{ to: owner(d, f.idea), subject: f.targets.join(","), text: `slice or experiment contract changed: ${f.targets.join(", ")}; previous evidence cannot certify it` }];
  } },
  { rule: "M6", source: "observation", recipients: (_s0, s1, f) => {
    if (f.kind !== "observation") return [];
    const d = derive(s1);
    const named = f.targets.map((t) => d.ownerOfAnchor(t)).filter((i): i is ID => !!i && d.ideaChain(f.scope).includes(i)).map((i) => d.ownerActor(i));
    return sortedUniq([f.supervisor, ...named.filter((x): x is ActorId => !!x)]).map((to) => ({ to, subject: f.targets.join(",") || f.from, text: f.summary }));
  } },
  { rule: "M7", source: "outputChanged", recipients: (_s0, s1, f) => {
    if (f.kind !== "outputChanged") return [];
    const d = derive(s1);
    const parents: (ActorId | undefined)[] = [];
    for (const a of f.anchors) {
      const o = d.ownerOfAnchor(a);
      const i = o ? d.idea(o) : undefined;
      const pi = i ? s1.objects.problems[i.problem]?.at(-1)?.parent?.idea : undefined;
      parents.push(owner(d, pi));
    }
    return sortedUniq([...parents.filter((x): x is ActorId => !!x), ...consumersOf(d, f.anchors)]).map((to) => ({ to, subject: f.anchors.join(","), text: `output or interface published: ${f.anchors.join(", ")}` }));
  } },
  { rule: "M8", source: "qualChanged", recipients: (_s0, s1, f) => {
    if (f.kind !== "qualChanged") return [];
    const d = derive(s1);
    const users = new Set<ID>();
    for (const acc of values(s1.acceptances)) {
      const uses = acc.judgments.some((j) => s1.objects.judgments[j]?.qualification.id === f.qualification);
      if (uses) for (const r of acc.artifacts) users.add(r.id);
    }
    const es = edges(s1).filter((e) => e.kind === "needs");
    const all = new Set(users);
    for (let grew = true; grew; ) { grew = false; for (const e of es) if (all.has(e.to) && !all.has(e.from)) { all.add(e.from); grew = true; } }
    const actors = [...all].map((aid) => d.head(aid, "trial")?.owner).map((i) => owner(d, i));
    return sortedUniq(actors.filter((x): x is ActorId => !!x)).map((to) => ({ to, subject: f.qualification, text: `qualification ${f.qualification} changed; required-slot acceptance recomputed` }));
  } },
  { rule: "M9", source: "steer", recipients: (_s0, _s1, f) => (f.kind === "steer" ? [{ to: f.to, subject: f.to, text: f.text }] : []) },
];

/** Apply the table to the recorded facts. Returns new messages (existing ids are skipped: idempotent by key). */
export function route(s0: State, s1: State, facts: Fact[], evId: string, from: string): Message[] {
  const out: Message[] = [];
  const seen = new Set<string>();
  facts.forEach((f, k) => {
    for (const r of MESSAGE_RULES) {
      if (r.source !== f.kind) continue;
      for (const x of r.recipients(s0, s1, f)) {
        if (!x.to || !s1.actors[x.to]) continue;
        const id = `m:${hash([evId, r.rule, x.to, f.kind === "specChanged" || f.kind === "outputChanged" || f.kind === "observation" ? k : 0])}`;
        if (s1.messages[id] || seen.has(id)) continue;
        seen.add(id);
        out.push({ id, rule: r.rule, to: x.to, from, source: evId, subject: x.subject, text: x.text });
      }
    }
  });
  return out;
}

// ---------------------------------------------------------------- facts from a publish: diffs of accepted heads
function acceptedBodies(s: State): Map<ID, Artifact> {
  const m = new Map<ID, Artifact>();
  const d = derive(s);
  for (const id of keys(s.refs.head)) { const a = d.head(id, "accepted"); if (a) m.set(id, a); }
  return m;
}
export function publishFacts(s0: State, s1: State): Fact[] {
  const before = acceptedBodies(s0), after = acceptedBodies(s1);
  const facts: Fact[] = [];
  const specAnchors: ID[] = [], outAnchors: ID[] = [];
  const exportedSpecElems = new Set<ID>();
  for (const a of after.values()) if (a.body.kind === "output") for (const e of a.body.exports) exportedSpecElems.add(e);
  for (const [id, a] of after) {
    const old = before.get(id);
    if (old && old.rev === a.rev) continue;
    const na = anchorsOf(a), oa = old ? anchorsOf(old) : {};
    if (a.body.kind === "spec") {
      const ch = Object.keys({ ...na, ...oa }).filter((k) => k !== id && na[k] !== oa[k]);
      specAnchors.push(...ch);
      outAnchors.push(...ch.filter((k) => exportedSpecElems.has(k)));
    }
    if (a.body.kind === "output") outAnchors.push(id);
    if (a.body.kind === "dag") {
      const ob = old && old.body.kind === "dag" ? old.body : undefined;
      const nb = a.body;
      const oldNodes = new Map((ob?.nodes ?? []).map((n) => [n.id, n]));
      const changed: ID[] = [];
      for (const n of nb.nodes) if (!oldNodes.has(n.id) || nodeDigest(oldNodes.get(n.id)!) !== nodeDigest(n)) changed.push(n.id);
      for (const id2 of oldNodes.keys()) if (!nb.nodes.some((n) => n.id === id2)) changed.push(id2);
      const commonOld = (ob?.nodes ?? []).map((n) => n.id).filter((x) => nb.nodes.some((n) => n.id === x));
      const commonNew = nb.nodes.map((n) => n.id).filter((x) => commonOld.includes(x));
      const orderChanged = commonOld.join() !== commonNew.join();
      if (ob && (changed.length > 0 || orderChanged)) facts.push({ kind: "planChanged", dag: id, idea: a.owner, nodes: changed, priorityOnly: changed.length === 0 });
      const targets: ID[] = [];
      const oldSlices = new Map((ob?.slices ?? []).map((x) => [x.id, x]));
      for (const sl of nb.slices) if (!oldSlices.has(sl.id) || sliceDigest(oldSlices.get(sl.id)!) !== sliceDigest(sl)) targets.push(sl.id);
      for (const n of nb.nodes) { const o = oldNodes.get(n.id); if (o && (o.contract.id !== n.contract.id || o.contract.rev !== n.contract.rev)) targets.push(n.id); }
      if (ob && targets.length) facts.push({ kind: "sliceChanged", dag: id, idea: a.owner, targets });
    }
  }
  if (specAnchors.length) facts.unshift({ kind: "specChanged", anchors: sortedUniq(specAnchors) });
  if (outAnchors.length) facts.push({ kind: "outputChanged", anchors: sortedUniq(outAnchors) });
  for (const id of keys(s1.objects.qualifications)) {
    if ((s1.objects.qualifications[id]?.length ?? 0) !== (s0.objects.qualifications[id]?.length ?? 0)) facts.push({ kind: "qualChanged", qualification: id });
  }
  return facts;
}

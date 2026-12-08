// spec section 5.1: expose(state, actor, target) lists possible request kinds at a target. Each template is a skeleton request
// evaluated by the same guard registry as allowed(): disabled templates carry the failing guard ids (guard correspondence by construction).
import { Derived, derive } from "./derive.js";
import { checkRequest, contractPin, type Registry, FULL_REGISTRY } from "./guards.js";
import type { ActionTemplate, Actor, ActorId, GuardId, ID, Request, State } from "./types.js";
import { keys, pathWithin, values } from "./util.js";

const TPL = "~tpl";
type Skel = { kind: Request["kind"]; anchor?: ID; request: Request };

function skeletons(s: State, d: Derived, a: Actor, target: ID): Skel[] {
  const out: Skel[] = [];
  const dl = a.budget.deadline;
  const small = { units: 1, steps: 1, deadline: dl };
  const trialContract = s.policy.trialContracts[0] ?? s.policy.rootContract;
  const stage = (node?: { id: ID; digest: string }): Request => ({ kind: "revise", mode: "stage", batch: { id: TPL, expects: [], ops: [], contract: trialContract, evidence: [], ...(node ? { node } : {}) } });
  const other = s.actors[target];
  if (other) return [{ kind: "send", anchor: other.id, request: { kind: "send", to: other.id, assignment: other.assignment, text: "steer" } }];
  const b = s.batches[target];
  if (b) {
    const c = d.contract(b.contract);
    const slots = c ? c.checks.map((x) => x.id) : [];
    return [
      { kind: "review", anchor: b.id, request: { kind: "review", evaluation: TPL, subject: d.batchPin(b), contract: c ? contractPin(c) : { ref: b.contract, anchor: b.contract.id, digest: "" }, slots, budget: small } },
      { kind: "revise", anchor: b.id, request: { kind: "revise", mode: "publish", batch: b.id } },
    ];
  }
  const n = d.findNode(target);
  if (n) {
    const inputs = n.node.needs.map((x) => d.pinOf(x.anchor, x.level)).filter((p): p is NonNullable<typeof p> => !!p);
    // illustrative writes: the node's declared paths that this scope owns (a delegated node declares its child's path), else the target's own path
    const owned = (p: string): boolean => { let best: { path: string; idea: string } | undefined; for (const q of keys(s.refs.pathOwner)) if (pathWithin(p, q) && (!best || q.length > best.path.length)) best = { path: q, idea: s.refs.pathOwner[q] as string }; return best?.idea === a.idea; };
    const targetPath = s.objects.artifacts[n.node.target]?.[0]?.materialization.path;
    const writes = n.node.writes.filter(owned).length ? n.node.writes.filter(owned) : targetPath ? [targetPath] : n.node.writes;
    return [
      { kind: "realize", anchor: n.node.id, request: { kind: "realize", name: TPL, assignment: n.node.id, target: n.node.target, node: n.node.id, contract: n.node.contract, inputs, writes, budget: small, label: "tpl" } },
      { kind: "decompose", anchor: n.node.id, request: { kind: "decompose", name: TPL, lifetime: "trial", parentIdea: n.idea, governing: n.node.element, target: n.node.id, relation: "part", objective: "tpl", criteria: [], contentKind: "code", returnTo: { target: n.node.id, route: "work", contract: n.node.contract }, budget: small, label: "tpl" } },
    ];
  }
  if (d.isSpecElement(target) && d.ownerOfAnchor(target) === a.idea) {
    return [
      { kind: "decompose", anchor: target, request: { kind: "decompose", name: TPL, lifetime: "trial", parentIdea: a.idea, governing: target, target, relation: "support", objective: "tpl", criteria: [], contentKind: "research", returnTo: { target, route: "design", contract: trialContract }, budget: small, label: "tpl" } },
      { kind: "revise", anchor: target, request: stage() },
    ];
  }
  const idea = d.idea(target);
  if (idea) {
    const specArt = idea.lifetime === "rolling" ? d.head(idea.controls.spec, "trial") : undefined;
    if (a.returnTo) out.push({ kind: "return", anchor: a.assignment, request: { kind: "return", assignment: a.assignment, route: a.returnTo.route, target: a.returnTo.target, outcome: "unresolved", evidence: [], summary: "tpl" } });
    const first = specArt && specArt.body.kind === "spec" ? specArt.body.elements[0] : undefined;
    if (first) out.push({ kind: "decompose", anchor: first.id, request: { kind: "decompose", name: TPL, lifetime: "trial", parentIdea: idea.id, governing: first.id, target: first.id, relation: "support", objective: "tpl", criteria: [], contentKind: "research", returnTo: { target: first.id, route: "design", contract: trialContract }, budget: small, label: "tpl" } });
    out.push({ kind: "revise", anchor: idea.id, request: stage() });
    return out;
  }
  const art = s.objects.artifacts[target]?.[0];
  if (art) {
    const oi = d.idea(art.owner);
    const k = oi && oi.lifetime === "trial" ? oi.inline.contract : trialContract;
    return [{ kind: "realize", anchor: `seed:${art.owner}`, request: { kind: "realize", name: TPL, assignment: `seed:${art.owner}`, target, contract: k, inputs: [], writes: [art.materialization.path], budget: small, label: "tpl" } }];
  }
  return out;
}

export function exposeWith(disabled: ReadonlySet<GuardId>, reg: Registry = FULL_REGISTRY) {
  return function expose(s: State, actorId: ActorId, target: ID, shared?: Derived): ActionTemplate[] {
    const d = shared ?? derive(s);
    const a = s.actors[actorId];
    if (!a) return [];
    return skeletons(s, d, a, target).map((sk) => {
      const dec = checkRequest(s, actorId, sk.request, "~tpl-ev", disabled, reg, d);
      return { kind: sk.kind, target, ...(sk.anchor ? { anchor: sk.anchor } : {}), enabled: dec.ok, guards: dec.ok ? [] : dec.failed.map((f) => f.id), request: sk.request };
    });
  };
}
export const expose = exposeWith(new Set());

/** The local frontier of an actor: the targets worth listing (own scope, undone nodes, candidates to review or publish, live children). */
export function frontier(s: State, actorId: ActorId, shared?: Derived): ID[] {
  const d = shared ?? derive(s);
  const a = s.actors[actorId];
  if (!a || a.role !== "neon") return [];
  const out: ID[] = [a.idea];
  const idea = d.idea(a.idea);
  if (idea) {
    const arts = idea.lifetime === "rolling" ? [idea.controls.spec, idea.controls.dag, idea.controls.results, idea.controls.trust, idea.output] : [idea.output];
    for (const id of arts) if (s.refs.head[id]?.accepted === undefined) out.push(id);
    const dag = d.dagOf(a.idea);
    if (dag) for (const n of dag.body.nodes) if (d.nodeStatus(n) !== "done") out.push(n.id);
  }
  for (const b of values(s.batches)) {
    if (b.scope !== a.idea || (b.origin !== "realize" && b.origin !== "stage") || s.acceptances[b.id]) continue;
    out.push(b.id);
  }
  for (const k of values(s.actors)) if (k.parent === a.id && k.life !== "closed") out.push(k.id);
  return [...new Set(out)];
}
void keys;

/** The target a request is exposed at (graph node, anchor, batch or actor), used to check that an accepted request was enabled. */
export function targetOf(a: Actor | undefined, req: Request): ID {
  switch (req.kind) {
    case "decompose": return req.returnTo.route === "work" ? req.returnTo.target : req.governing;
    case "realize": return req.node ?? req.target;
    case "review": return req.subject.ref.id;
    case "revise": return req.mode === "publish" ? req.batch : (a?.idea ?? "");
    case "return": return a?.idea ?? "";
    case "send": return req.to;
  }
}

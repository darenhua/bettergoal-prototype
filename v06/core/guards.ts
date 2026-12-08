// L4: allowed() is the conjunction of this registry. Each guard has an id, a K group, a tier and a static reason.
// expose() evaluates the same registry on skeleton requests, so guard correspondence holds by construction.
// Tiers: 0 = sender (L3, runs first), 1 = shape (references resolve), 2 = everything else. A failing tier stops evaluation.
import { applyOps, isAcceptedLevel } from "./apply.js";
import { cloneState } from "./state.js";
import { Derived, acyclic, contractDigest, derive, edges, nodeDigest } from "./derive.js";
import { balance, covers, freeAcct, planFunding, REVIEW_RESERVE } from "./ledger.js";
import type {
  Actor, Amount, Artifact, Batch, Contract, Decision, Event, Group, GuardId, Idea, Judgment, Op, Pin, Ref, Request, Runtime, State,
} from "./types.js";
import { canon, keys, last, normPath, pathWithin, values } from "./util.js";

export type Tier = 0 | 1 | 2;
export type GuardDef<C> = { id: GuardId; group: Group; tier: Tier; reason: string; applies: (c: C) => boolean; check: (c: C) => string | undefined };

export type ReqCtx = { s: State; d: Derived; evId: string; actorId: string; a: Actor | undefined; req: Request; memo: Map<string, unknown> };
export type RtCtx = { s: State; d: Derived; evId: string; rt: Runtime; memo: Map<string, unknown> };

const lc = <K extends Request["kind"]>(k: K) => (c: ReqCtx): boolean => c.req.kind === k;
const any = (): boolean => true;
const fuelStep: Amount = { units: 0, steps: 1 };
const free = (c: ReqCtx): Amount => balance(c.s.ledger, freeAcct(c.actorId));
export const REQ_ACTIONABLE = (r: Request): boolean => r.kind !== "send";

// ---- id derivation shared by guards and the kernel
export const decomposeIds = (name: string) => ({
  problem: `P${name}`, idea: `I${name}`, output: `O${name}`, workspace: `W${name}`, actor: `N:${name}`,
  spec: `S${name}`, dag: `D${name}`, results: `R${name}`, trust: `T${name}`, assignment: `design:${name}`,
});
export const realizeIds = (name: string) => ({ attempt: `A:${name}`, actor: `C:${name}`, batch: `B:${name}` });

function deepestOwner(s: State, path: string): { path: string; idea: string } | undefined {
  let best: { path: string; idea: string } | undefined;
  for (const p of keys(s.refs.pathOwner)) if (pathWithin(path, p) && (!best || p.length > best.path.length)) best = { path: p, idea: s.refs.pathOwner[p] as string };
  return best;
}
const spec = (d: Derived, anchor: string): { artifact: Artifact } | undefined => {
  const r = d.resolveAnchor(anchor, "trial");
  const a = r && d.head(r.artifact, "trial");
  return a && a.body.kind === "spec" && a.body.elements.some((e) => e.id === anchor) ? { artifact: a } : undefined;
};
export const contractOk = (c: Contract | undefined): string | undefined =>
  !c ? "contract does not resolve" : c.criteria.length === 0 ? "contract has no criteria" : c.checks.length === 0 ? "contract has no required check slots" : undefined;
export const contractPin = (c: Contract): Pin => ({ ref: { id: c.id, rev: c.rev }, anchor: c.id, digest: contractDigest(c) });
const seedStepId = (idea: string): string => `seed:${idea}`;

/** Contracts that may govern a given assignment (F17/F20: an executor cannot pick an easy contract). */
export function authorizedContracts(d: Derived, ideaId: string, assignment: string): Ref[] {
  const out: Ref[] = [];
  const idea = d.idea(ideaId);
  const node = d.findNode(assignment);
  if (node) out.push(node.node.contract);
  if (assignment === seedStepId(ideaId) && idea) {
    if (idea.lifetime === "trial") out.push(idea.inline.contract);
    else out.push(...d.s.policy.trialContracts);
  }
  return out;
}
/** Every contract currently pinned by a plan, an idea or a return binding, plus seeded trial contracts. */
export function pinnedContracts(d: Derived): Ref[] {
  const out: Ref[] = [...d.s.policy.trialContracts, d.s.policy.rootContract];
  for (const { node } of d.allNodes()) out.push(node.contract);
  for (const id of keys(d.s.objects.ideas)) {
    const i = d.idea(id) as Idea;
    if (i.returnTo) out.push(i.returnTo.contract);
    if (i.lifetime === "trial") out.push(i.inline.contract);
    const dg = d.dagOf(id);
    if (dg) { for (const sl of dg.body.slices) out.push(sl.contract); out.push(dg.body.aggregate.contract); }
  }
  return out;
}
const sameRef = (a: Ref, b: Ref): boolean => a.id === b.id && a.rev === b.rev;

// ---------------------------------------------------------------- post-state of a publish (computed once per decision)
export type Post = { batch: Batch; s2: State; d2: Derived; err?: string };
export function postOf(c: ReqCtx): Post | undefined {
  if (c.req.kind !== "revise" || c.req.mode !== "publish") return undefined;
  const hit = c.memo.get("post") as Post | undefined;
  if (hit) return hit;
  const batch = c.s.batches[c.req.batch];
  if (!batch) return undefined;
  const s2 = cloneState(c.s);
  const err = applyOps(s2, batch.ops, "full");
  const post = { batch, s2, d2: derive(s2), ...(err ? { err } : {}) };
  c.memo.set("post", post);
  return post;
}
const batchOf = (c: ReqCtx): Batch | undefined =>
  c.req.kind === "revise" ? (c.req.mode === "publish" ? c.s.batches[c.req.batch] : undefined) : undefined;
const touched = (ops: Op[]): Artifact[] => ops.flatMap((o) => (o.op === "putObject" && o.object.kind === "artifact" ? [o.object] : []));

// ---------------------------------------------------------------- the request registry
const G = <C>(id: GuardId, group: Group, tier: Tier, reason: string, applies: (c: C) => boolean, check: (c: C) => string | undefined): GuardDef<C> => ({ id, group, tier, reason, applies, check });

export const REQUEST_GUARDS: GuardDef<ReqCtx>[] = [
  // ---- tier 0: sender (L3)
  G("K8-event-fresh", "K8", 0, "An event id is applied at most once", any, (c) => (c.d.logHas(c.evId) ? `event ${c.evId} was already applied` : undefined)),
  G("K7-run-open", "K7", 0, "The run is open (no terminal halt)", any, (c) => (c.s.halted ? `run halted: ${c.s.halted.reason}` : undefined)),
  G("K1-actor-known", "K1", 0, "The sender is a known actor that is not closed", any, (c) => (!c.a ? `unknown actor ${c.actorId}` : c.a.life === "closed" ? `actor ${c.actorId} is closed` : undefined)),
  G("K7-actor-running", "K7", 0, "Only a running actor authors events; queued and waiting actors hold no worker slot", any, (c) => (c.a && c.a.life !== "closed" && c.a.life !== "running" ? `actor ${c.actorId} is ${c.a.life}` : undefined)),
  G("K3-role-neon", "K3", 0, "Only Neon requests mutations; Claude and Codex emit candidates and judgments", any, (c) => (c.a && c.a.role !== "neon" ? `${c.a.role} cannot request ${c.req.kind}` : undefined)),
  G("K3-assignment-held", "K3", 0, "The sender holds its assignment exclusively", any, (c) => (c.a && c.d.liveOwner(c.a.assignment)?.id !== c.a.id ? `assignment ${c.a.assignment} is held by ${c.d.liveOwner(c.a.assignment)?.id ?? "nobody"}` : undefined)),

  // ---- tier 1: shape
  G("K1-refs-resolve", "K1", 1, "Every reference in the request resolves to a typed subject", any, (c) => {
    const { d, s } = c;
    const r = c.req;
    const miss = (m: string) => m;
    switch (r.kind) {
      case "decompose":
        if (!d.idea(r.parentIdea)) return miss(`parent idea ${r.parentIdea} missing`);
        if (!d.isSpecElement(r.governing)) return miss(`governing Spec element ${r.governing} does not resolve`);
        if (!d.contract(r.returnTo.contract)) return miss("return contract does not resolve");
        if (r.reuse && !d.idea(r.reuse)) return miss(`reused idea ${r.reuse} missing`);
        if (r.returnTo.route === "work" && !d.findNode(r.returnTo.target)) return miss(`work return target ${r.returnTo.target} is not a plan node`);
        return undefined;
      case "realize": {
        if (!d.findNode(r.assignment) && !r.assignment.startsWith("seed:")) return miss(`assignment ${r.assignment} is neither a plan node nor a seed`);
        if (r.node && !d.findNode(r.node)) return miss(`node ${r.node} missing`);
        if (!s.objects.artifacts[r.target]) return miss(`target ${r.target} missing`);
        if (!d.contract(r.contract)) return miss("contract does not resolve");
        for (const p of r.inputs) if (!d.resolveAnchor(p.anchor, "trial")) return miss(`input anchor ${p.anchor} missing`);
        return undefined;
      }
      case "review": {
        const b = s.batches[r.subject.ref.id];
        if (!b) return miss(`subject batch ${r.subject.ref.id} missing`);
        if (r.subject.anchor !== b.id || r.subject.digest !== b.digest) return miss("subject pin does not match the batch exactly");
        if (!d.contract(r.contract.ref)) return miss("contract does not resolve");
        return undefined;
      }
      case "revise":
        if (r.mode === "publish") return s.batches[r.batch] ? undefined : miss(`batch ${r.batch} missing`);
        if (!d.contract(r.batch.contract)) return miss("batch contract does not resolve");
        return undefined;
      case "return":
        return d.resolveAnchor(r.target, "trial") || d.resolveAnchor(r.target, "accepted") || d.inlineOwner(r.target) ? undefined : miss(`return target ${r.target} does not resolve`);
      case "send":
        return s.actors[r.to] ? undefined : miss(`actor ${r.to} missing`);
    }
  }),

  // ---- decompose
  G("K1-ids-fresh", "K1", 2, "New identities are fresh and never overwrite history", (c) => c.req.kind !== "send" && c.req.kind !== "return", (c) => {
    const r = c.req, s = c.s;
    if (r.kind === "decompose") {
      const ids = decomposeIds(r.name);
      const derived = r.reuse ? [] : [ids.problem, ids.idea, ids.output, ids.workspace, ...(r.lifetime === "rolling" ? [ids.spec, ids.dag, ids.results, ids.trust] : [])];
      const taken = [...derived, ids.actor].filter((x) => s.objects.problems[x] || s.objects.ideas[x] || s.actors[x] || s.objects.artifacts[x] || s.objects.workspaces[x]);
      return taken.length ? `already exists: ${taken.join(", ")}` : undefined;
    }
    if (r.kind === "realize") {
      const ids = realizeIds(r.name);
      return s.attempts[ids.attempt] || s.actors[ids.actor] || s.batches[ids.batch] ? `attempt name ${r.name} already used` : undefined;
    }
    if (r.kind === "revise" && r.mode === "stage") return s.batches[r.batch.id] ? `batch ${r.batch.id} already exists` : undefined;
    if (r.kind === "review") {
      const clash = r.slots.map((k) => `A:${r.evaluation}.${k}`).filter((id) => s.attempts[id]);
      return clash.length ? `review attempts exist: ${clash.join(", ")}` : undefined;
    }
    return undefined;
  }),
  G("K2-scope-owned", "K2", 2, "A request acts only inside the sender's own scope", (c) => ["decompose", "realize", "review"].includes(c.req.kind), (c) => {
    const r = c.req, a = c.a!;
    if (r.kind === "decompose") return r.parentIdea === a.idea ? undefined : `parent idea ${r.parentIdea} is not the sender's scope ${a.idea}`;
    if (r.kind === "realize") { const t = c.s.objects.artifacts[r.target]?.[0]; return t && t.owner === a.idea ? undefined : `target ${r.target} is owned by ${t?.owner}, not ${a.idea}`; }
    if (r.kind === "review") { const b = c.s.batches[r.subject.ref.id]!; return c.d.ideaChain(b.scope).includes(a.idea) ? undefined : `subject scope ${b.scope} is outside ${a.idea}`; }
    return undefined;
  }),
  G("K2-decompose-governing", "K2", 2, "The governing anchor is a Spec element owned by the parent scope", lc("decompose"), (c) => {
    const r = c.req as Extract<Request, { kind: "decompose" }>;
    const o = c.d.ownerOfAnchor(r.governing);
    return o === r.parentIdea ? undefined : `governing ${r.governing} is owned by ${o}, not ${r.parentIdea}`;
  }),
  G("K3-return-binding", "K3", 2, "Design children return to the governing Spec element; work children to the exact assigned plan node", lc("decompose"), (c) => {
    const r = c.req as Extract<Request, { kind: "decompose" }>;
    if (r.returnTo.route === "design") return r.returnTo.target === r.governing ? undefined : `design return must target the governing element ${r.governing}, not ${r.returnTo.target}`;
    const n = c.d.findNode(r.returnTo.target);
    return n && n.idea === r.parentIdea && r.target === r.returnTo.target ? undefined : `work return must target a plan node of ${r.parentIdea} equal to the assignment target`;
  }),
  G("K6-rolling-admission", "K6", 2, "A rolling scope needs seeded authority along its ancestry and a rolling parent; a trial cannot admit rolling scope", (c) => (c.req.kind === "decompose" && c.req.lifetime === "rolling") || !!batchOf(c), (c) => {
    const authorized = (idea: string): boolean => c.d.ideaChain(idea).some((i) => c.s.policy.authority.rolling.includes(i));
    if (c.req.kind === "decompose") {
      const p = c.d.idea(c.req.parentIdea);
      if (p?.lifetime !== "rolling") return "a trial scope cannot create a rolling boundary";
      return authorized(c.req.parentIdea) ? undefined : `no rolling-admission authority for ${c.req.parentIdea}`;
    }
    const b = batchOf(c)!;
    const fresh = b.ops.filter((o) => o.op === "putObject" && o.object.kind === "idea" && o.object.lifetime === "rolling" && !c.s.objects.ideas[o.object.id]);
    if (fresh.length === 0) return undefined;
    if (c.d.idea(b.scope)?.lifetime !== "rolling") return "a trial scope cannot create a rolling boundary";
    return authorized(b.scope) ? undefined : `no rolling-admission authority for ${b.scope}`;
  }),
  G("K2-assignment-exclusive", "K2", 2, "Only one live actor owns an assignment at a time", (c) => c.req.kind === "realize" || (c.req.kind === "decompose" && c.req.returnTo.route === "work"), (c) => {
    const id = c.req.kind === "realize" ? c.req.assignment : (c.req as Extract<Request, { kind: "decompose" }>).returnTo.target;
    const o = c.d.liveOwner(id);
    return o ? `assignment ${id} is already owned by live actor ${o.id}` : undefined;
  }),
  G("K2-reuse-child-idle", "K2", 2, "A reused rolling child is a descendant scope with no live Neon", (c) => c.req.kind === "decompose" && !!c.req.reuse, (c) => {
    const r = c.req as Extract<Request, { kind: "decompose" }>;
    const i = c.d.idea(r.reuse!)!;
    if (i.lifetime !== "rolling") return "only a retained rolling scope can be reused";
    if (r.reuse === r.parentIdea || !c.d.ideaChain(r.reuse!).includes(r.parentIdea)) return `${r.reuse} is not a descendant of ${r.parentIdea}`;
    const live = values(c.s.actors).find((a) => a.role === "neon" && a.idea === r.reuse && a.life !== "closed");
    return live ? `${r.reuse} already has live Neon ${live.id}` : undefined;
  }),
  G("K2-path-free", "K2", 2, "A new scope's root path is normalized, unowned and nests only under its ancestors' paths", (c) => c.req.kind === "decompose" && !c.req.reuse, (c) => {
    const r = c.req as Extract<Request, { kind: "decompose" }>;
    const raw = r.path ?? `/scratch/${r.name}`;
    const p = normPath(raw);
    if (!p) return `path ${raw} is not a normalized absolute path`;
    if (c.s.refs.pathOwner[p]) return `path ${p} is already owned by ${c.s.refs.pathOwner[p]}`;
    const up = deepestOwner(c.s, p);
    if (up && !c.d.ideaChain(r.parentIdea).includes(up.idea)) return `path ${p} nests under ${up.path} owned by ${up.idea}, which is not an ancestor scope`;
    const inner = keys(c.s.refs.pathOwner).find((q) => pathWithin(q, p) && q !== p);
    return inner ? `path ${p} would contain ${inner}, owned by ${c.s.refs.pathOwner[inner]}` : undefined;
  }),

  // ---- realize
  G("K3-assignment-valid", "K3", 2, "A realize assignment is the scope's seed step or a plan node of the sender's own DAG", lc("realize"), (c) => {
    const r = c.req as Extract<Request, { kind: "realize" }>, a = c.a!;
    if (r.assignment === seedStepId(a.idea)) return undefined;
    const n = c.d.findNode(r.assignment);
    if (!n) return `assignment ${r.assignment} is not a step of ${a.idea}`;
    if (n.idea !== a.idea) return `plan node ${r.assignment} belongs to ${n.idea}`;
    if (r.node !== r.assignment) return "node must equal the assignment for plan-step work";
    return undefined;
  }),
  G("K4-node-ready", "K4", 2, "A plan node is dispatched only when its prerequisites are done and its needs hold", (c) => (c.req.kind === "realize" && !!c.req.node) || (c.req.kind === "decompose" && c.req.returnTo.route === "work"), (c) => {
    const id = c.req.kind === "realize" ? c.req.node! : (c.req as Extract<Request, { kind: "decompose" }>).returnTo.target;
    const n = c.d.findNode(id);
    if (!n) return `node ${id} missing`;
    if (c.d.nodeDone(n.node)) return `node ${id} is already done and still valid`;
    const b = c.d.nodeBlockers(n.node);
    return b.length ? `node ${id} is blocked: ${b.join("; ")}` : undefined;
  }),
  G("K4-inputs-current", "K4", 2, "Pinned inputs still carry their exact digest", lc("realize"), (c) => {
    const r = c.req as Extract<Request, { kind: "realize" }>;
    const stale = c.d.expectsStaleAt(r.inputs, "trial");
    return stale.length ? `stale input pins: ${stale.map((p) => p.anchor).join(", ")}` : undefined;
  }),
  G("K5-contract-pinned", "K5", 2, "Work runs under a nonempty contract that the plan or seed authorizes", lc("realize"), (c) => {
    const r = c.req as Extract<Request, { kind: "realize" }>;
    const bad = contractOk(c.d.contract(r.contract));
    if (bad) return bad;
    const ok = authorizedContracts(c.d, c.a!.idea, r.assignment);
    return ok.some((x) => sameRef(x, r.contract)) ? undefined : `contract ${r.contract.id}@${r.contract.rev} is not pinned for ${r.assignment}`;
  }),
  G("K6-writes-owned", "K6", 2, "Declared writes are normalized paths owned by the sender's scope and not by a child scope", lc("realize"), (c) => {
    const r = c.req as Extract<Request, { kind: "realize" }>;
    if (r.writes.length === 0) return "realize must declare its writes";
    for (const w of r.writes) {
      const p = normPath(w);
      if (!p) return `write ${w} is not a normalized path (traversal or alias)`;
      const o = deepestOwner(c.s, p);
      if (!o || o.idea !== c.a!.idea) return `write ${p} belongs to ${o?.idea ?? "no scope"} (${o?.path ?? "unowned"}), not ${c.a!.idea}`;
    }
    return undefined;
  }),

  // ---- review
  G("K5-contract-exact", "K5", 2, "The contract pin resolves exactly and the contract is nonempty", lc("review"), (c) => {
    const r = c.req as Extract<Request, { kind: "review" }>;
    const k = c.d.contract(r.contract.ref)!;
    if (contractDigest(k) !== r.contract.digest) return "contract digest does not match the pinned revision";
    return contractOk(k);
  }),
  G("K5-slots-valid", "K5", 2, "Requested slots are distinct required check slots of the contract", lc("review"), (c) => {
    const r = c.req as Extract<Request, { kind: "review" }>;
    const k = c.d.contract(r.contract.ref)!;
    if (r.slots.length === 0) return "no slots requested";
    if (new Set(r.slots).size !== r.slots.length) return "duplicate slots";
    const bad = r.slots.filter((x) => !k.checks.some((ch) => ch.id === x));
    return bad.length ? `not slots of ${k.id}: ${bad.join(", ")}` : undefined;
  }),
  G("K5-slot-authority", "K5", 2, "Each slot has a current, active, scope-covering qualification and a known assessor", lc("review"), (c) => {
    const r = c.req as Extract<Request, { kind: "review" }>;
    const k = c.d.contract(r.contract.ref)!, b = c.s.batches[r.subject.ref.id]!;
    for (const slot of r.slots) {
      const chk = k.checks.find((x) => x.id === slot);
      if (!chk) continue;
      const q = c.d.qualification(chk.authority.id);
      if (!q) return `slot ${slot}: qualification ${chk.authority.id} missing`;
      if (!q.active) return `slot ${slot}: qualification ${q.id} is revoked`;
      if (q.rev !== chk.authority.rev) return `slot ${slot}: contract pins ${q.id}@${chk.authority.rev}, current is @${q.rev}`;
      if (!c.d.ideaChain(b.scope).includes(q.scope)) return `slot ${slot}: qualification scope ${q.scope} does not cover ${b.scope}`;
      if (!c.s.policy.assessors[q.assessorVersion]) return `slot ${slot}: no assessor for ${q.assessorVersion}`;
    }
    return undefined;
  }),
  G("K5-evaluation-exact", "K5", 2, "An evaluation id groups judgments for one exact subject and contract", lc("review"), (c) => {
    const r = c.req as Extract<Request, { kind: "review" }>;
    const e = c.s.evaluations[r.evaluation];
    if (!e) return undefined;
    if (canon(e.subject) !== canon(r.subject) || canon(e.contract) !== canon(r.contract)) return `evaluation ${r.evaluation} already belongs to a different subject or contract`;
    const used = r.slots.filter((x) => c.s.attempts[`A:${r.evaluation}.${x}`]);
    return used.length ? `slots already requested in ${r.evaluation}: ${used.join(", ")}` : undefined;
  }),
  G("K5-section-contract", "K5", 2, "A review for a Results Sheet section uses the contract that section pins", (c) => c.req.kind === "review" && !!c.req.section, (c) => {
    const r = c.req as Extract<Request, { kind: "review" }>;
    const sec = c.d.sections(c.a!.idea).find((x) => x.target === r.section);
    if (!sec) return `no section ${r.section} in ${c.a!.idea}`;
    if (!sameRef(sec.contract, r.contract.ref)) return `section ${sec.target} pins ${sec.contract.id}@${sec.contract.rev}`;
    const b = c.s.batches[r.subject.ref.id]!;
    if (sec.kind === "node" && b.node?.id !== sec.target) return `batch ${b.id} does not realize node ${sec.target}`;
    return undefined;
  }),

  // ---- revise (stage and publish)
  G("K1-revise-well-formed", "K1", 2, "A staged batch is well formed: sequential revisions, matching bodies, refs that resolve in store or batch", (c) => c.req.kind === "revise" && c.req.mode === "stage", (c) => {
    const r = c.req as Extract<Request, { kind: "revise"; mode: "stage" }>;
    const puts = r.batch.ops.filter((o) => o.op === "putObject");
    const s2 = puts.length ? cloneState(c.s) : c.s;
    const err = puts.length ? applyOps(s2, puts, "full") : undefined;
    if (err) return err;
    const d2 = puts.length ? derive(s2) : c.d;
    for (const o of r.batch.ops) {
      if (o.op === "putObject" && o.object.kind === "artifact") {
        const prev = c.s.objects.artifacts[o.object.id]?.[o.object.rev - 2];
        if (prev && prev.body.kind !== o.object.body.kind) return `${o.object.id}: role cannot change from ${prev.body.kind} to ${o.object.body.kind}`;
        const ws = s2.objects.workspaces[o.object.materialization.workspace];
        if (!ws) return `${o.object.id}: workspace ${o.object.materialization.workspace} missing`;
        if (!pathWithin(o.object.materialization.path, ws.path)) return `${o.object.id}: path ${o.object.materialization.path} is outside workspace ${ws.path}`;
      }
      if (o.op === "putObject" && o.object.kind === "idea" && o.object.lifetime === "rolling") {
        const ctl = o.object.controls;
        for (const [role, id] of Object.entries(ctl)) {
          const a = s2.objects.artifacts[id]?.[0];
          if (!a || a.body.kind !== (role === "spec" ? "spec" : role === "dag" ? "dag" : role === "results" ? "results" : "trust")) return `idea ${o.object.id}: control ${role}=${id} missing or wrong role`;
        }
      }
      if (o.op === "setHead" && !s2.objects.artifacts[o.artifact]?.[o.rev - 1]) return `setHead ${o.artifact}@${o.rev} does not resolve`;
      if (o.op === "select" && (!d2.idea(o.idea) || !s2.objects.problems[o.problem])) return `select ${o.problem}->${o.idea} does not resolve`;
      if (o.op === "select" && d2.idea(o.idea)?.problem !== o.problem) return `idea ${o.idea} belongs to ${d2.idea(o.idea)?.problem}, not ${o.problem}`;
      if (o.op === "setEssential" && !s2.objects.problems[o.problem]) return `problem ${o.problem} missing`;
      if (o.op === "delegate" && o.idea !== null && !d2.idea(o.idea)) return `idea ${o.idea} missing`;
      if (o.op === "setPathOwner" && (!normPath(o.path) || normPath(o.path) !== o.path)) return `path ${o.path} not normalized`;
    }
    return undefined;
  }),
  G("K3-no-cross-scope-write", "K3", 2, "A batch writes only artifacts and refs owned by its scope, or scopes it creates beneath itself", (c) => c.req.kind === "revise", (c) => {
    const b = c.req.kind === "revise" && c.req.mode === "publish" ? c.s.batches[c.req.batch]! : c.req.kind === "revise" ? c.req.batch : undefined;
    if (!b) return undefined;
    const scope = c.a!.idea;
    // scopes this batch introduces (Idea revision 1) whose Problem hangs beneath the batch's scope or another introduced scope
    const created = new Set<string>();
    const probs = new Map<string, string | undefined>();
    for (const o of b.ops) if (o.op === "putObject" && o.object.kind === "problem") probs.set(o.object.id, o.object.parent?.idea);
    const intro = b.ops.flatMap((o) => (o.op === "putObject" && o.object.kind === "idea" && o.object.rev === 1 ? [o.object] : []));
    for (let grew = true; grew; ) {
      grew = false;
      for (const i of intro) {
        const par = probs.has(i.problem) ? probs.get(i.problem) : c.s.objects.problems[i.problem]?.[0]?.parent?.idea;
        if (!created.has(i.id) && par !== undefined && (par === scope || created.has(par))) { created.add(i.id); grew = true; }
      }
    }
    for (const o of b.ops) {
      if (o.op === "putObject" && o.object.kind === "artifact") {
        const ow = o.object.owner;
        if (ow !== scope && !created.has(ow)) return `artifact ${o.object.id} is owned by ${ow}, not ${scope}`;
      }
      if (o.op === "setHead") {
        const ow = c.s.objects.artifacts[o.artifact]?.[0]?.owner ?? b.ops.flatMap((x) => (x.op === "putObject" && x.object.kind === "artifact" && x.object.id === o.artifact ? [x.object.owner] : []))[0];
        if (ow !== scope && !(ow && created.has(ow))) return `head of ${o.artifact} belongs to ${ow}, not ${scope}`;
      }
      if (o.op === "delegate") {
        const n = c.d.findNode(o.node);
        if (n && n.idea !== scope) return `node ${o.node} belongs to ${n.idea}`;
      }
      if (o.op === "setPathOwner" && o.idea !== null && o.idea !== scope && !created.has(o.idea)) return `path owner ${o.idea} is not within ${scope}`;
      if (o.op === "select") {
        const p = c.s.objects.problems[o.problem]?.[0] ?? b.ops.flatMap((x) => (x.op === "putObject" && x.object.kind === "problem" && x.object.id === o.problem ? [x.object] : []))[0];
        const parentIdea = p?.parent?.idea;
        if (parentIdea !== scope && !(parentIdea && created.has(parentIdea)) && o.problem !== c.s.objects.ideas[scope]?.[0]?.problem) return `problem ${o.problem} is not within ${scope}`;
      }
    }
    return undefined;
  }),
  G("K5-contract-authorized", "K5", 2, "A batch contract is nonempty and pinned by policy, a plan element, an idea seed or a return binding", (c) => c.req.kind === "revise", (c) => {
    const b = batchOf(c) ?? (c.req.kind === "revise" && c.req.mode === "stage" ? c.req.batch : undefined);
    if (!b) return undefined;
    const bad = contractOk(c.d.contract(b.contract));
    if (bad) return bad;
    const staged = b.ops.flatMap((o) => (o.op === "putObject" && o.object.kind === "contract" ? [o.object] : []));
    if (staged.some((k) => k.id === b.contract.id && k.rev === b.contract.rev)) return "a batch cannot be reviewed under a contract it introduces";
    return pinnedContracts(c.d).some((x) => sameRef(x, b.contract)) ? undefined : `contract ${b.contract.id}@${b.contract.rev} is not pinned by any plan, seed or binding`;
  }),
  G("K5-weakening-barred", "K5", 2, "A contract revision may only append required checks; changing or removing one needs consequential authority", (c) => c.req.kind === "revise", (c) => {
    const b = batchOf(c) ?? (c.req.kind === "revise" && c.req.mode === "stage" ? c.req.batch : undefined);
    if (!b) return undefined;
    for (const o of b.ops) {
      if (o.op !== "putObject" || o.object.kind !== "contract" || o.object.rev === 1) continue;
      const next: Contract = o.object;
      const prev = c.s.objects.contracts[next.id]?.[next.rev - 2];
      if (!prev) continue;
      const kept = prev.criteria.every((x) => next.criteria.includes(x)) && prev.checks.every((k) => next.checks.some((n) => canon(n) === canon(k)));
      if (!kept && !c.s.policy.authority.consequential.includes(c.a!.idea)) return `${next.id}@${next.rev} removes or edits a required criterion or check of @${prev.rev}`;
    }
    return undefined;
  }),
  G("K5-no-self-qualification", "K5", 2, "A qualification change needs independent evidence, trust authority, and cannot rest on its own assessor", (c) => c.req.kind === "revise", (c) => {
    const b = batchOf(c) ?? (c.req.kind === "revise" && c.req.mode === "stage" ? c.req.batch : undefined);
    if (!b) return undefined;
    for (const o of b.ops) {
      if (o.op !== "putObject" || o.object.kind !== "qualification") continue;
      const q = o.object;
      if (!c.s.policy.authority.trust.includes(c.a!.idea)) return `${c.a!.idea} has no trust-revision authority`;
      if (q.evidence.length === 0) return `qualification ${q.id}@${q.rev} has no independent evidence`;
      for (const ref of q.evidence) {
        const j = c.s.objects.judgments[ref.id];
        if (!j) return `evidence ${ref.id} is not a recorded judgment`;
        const jv = c.s.policy.assessors; void jv;
        if (j.assessor === q.createdBy || c.s.actors[j.assessor]?.version === q.assessorVersion) return `evidence ${ref.id} was produced by the assessor being qualified`;
      }
      if (q.createdBy !== c.a!.id) return `qualification createdBy ${q.createdBy} is not the sender`;
    }
    return undefined;
  }),
  G("K4-stage-node-pin", "K4", 2, "A batch that closes a plan node pins that node's current digest", (c) => c.req.kind === "revise" && c.req.mode === "stage" && !!c.req.batch.node, (c) => {
    const r = c.req as Extract<Request, { kind: "revise"; mode: "stage" }>;
    const n = c.d.findNode(r.batch.node!.id);
    if (!n) return `node ${r.batch.node!.id} missing`;
    if (n.idea !== c.a!.idea) return `node ${n.node.id} belongs to ${n.idea}`;
    return nodeDigest(n.node) === r.batch.node!.digest ? undefined : `node ${n.node.id} changed since it was pinned`;
  }),

  // publish only
  G("K8-publish-once", "K8", 2, "A batch is published at most once", (c) => c.req.kind === "revise" && c.req.mode === "publish", (c) => (c.s.acceptances[(c.req as { batch: string }).batch] || c.d.wasPublished((c.req as { batch: string }).batch) ? "batch already published" : undefined)),
  G("K6-origin-publishable", "K6", 2, "Only staged and realized candidates can publish; checkpoints and late results are evidence only", (c) => !!batchOf(c), (c) => {
    const b = batchOf(c)!;
    return b.origin === "stage" || b.origin === "realize" ? undefined : `a ${b.origin} candidate is evidence only`;
  }),
  G("K3-publisher-owns-scope", "K3", 2, "Only the Neon of the batch's scope publishes it", (c) => !!batchOf(c), (c) => {
    const b = batchOf(c)!;
    return b.scope === c.a!.idea ? undefined : `batch scope ${b.scope} is not the publisher's scope ${c.a!.idea}`;
  }),
  G("K4-expects-current", "K4", 2, "Expected old pins still match at commit (same-base rule)", (c) => !!batchOf(c), (c) => {
    const stale = c.d.staleExpects(batchOf(c)!);
    return stale.length ? `stale expected pins: ${stale.map((p) => p.anchor).join(", ")}` : undefined;
  }),
  G("K4-node-binding-current", "K4", 2, "A batch closing a plan node still matches that node's current digest", (c) => !!batchOf(c) && !!batchOf(c)!.node, (c) => {
    const b = batchOf(c)!;
    const n = c.d.findNode(b.node!.id);
    return n && nodeDigest(n.node) === b.node!.digest ? undefined : `node ${b.node!.id} changed or was removed since the work was assigned`;
  }),
  G("K5-acceptance-complete", "K5", 2, "Accepted-level publication needs every required slot to accept the exact batch, with current qualifications", (c) => !!batchOf(c) && batchOf(c)!.ops.some(isAcceptedLevel), (c) => {
    const b = batchOf(c)!;
    const k = c.d.contract(b.contract);
    if (!k) return "contract missing";
    const v = c.d.verdictCurrent(c.d.batchPin(b), contractPin(k));
    return v.state === "accepted" ? undefined : v.state === "none" || v.state === "pending" ? `no complete evaluation yet (${v.state})` : `${v.state}: ${v.why.join("; ")}`;
  }),
  G("K5-slice-contract-required", "K5", 2, "Completing a slice needs the slice contract accepted on the same candidate, not just node passes", (c) => !!batchOf(c) && !!batchOf(c)!.node, (c) => {
    const b = batchOf(c)!;
    const n = c.d.findNode(b.node!.id);
    const dg = n && c.d.dagOf(n.idea);
    if (!dg) return undefined;
    for (const sl of dg.body.slices) {
      if (!sl.nodes.includes(b.node!.id)) continue;
      const others = sl.nodes.filter((x) => x !== b.node!.id).map((x) => dg.body.nodes.find((y) => y.id === x));
      if (!others.every((o) => o && c.d.nodeDone(o))) continue;
      const k = c.d.contract(sl.contract);
      if (!k) return `slice ${sl.id} contract missing`;
      const v = c.d.verdictCurrent(c.d.batchPin(b), contractPin(k));
      if (v.state !== "accepted") return `slice ${sl.id} would complete but its contract is not accepted on this candidate (${v.state}${v.state === "rejected" || v.state === "withheld" ? ": " + v.why.join("; ") : ""})`;
    }
    return undefined;
  }),
  G("K6-trial-cannot-admit", "K6", 2, "A trial scope cannot publish ownership, selection or essential changes", (c) => !!batchOf(c), (c) => {
    const b = batchOf(c)!;
    const idea = c.d.idea(b.scope);
    if (idea?.lifetime !== "trial") return undefined;
    const bad = b.ops.find((o) => o.op === "setEssential" || o.op === "setPathOwner" || o.op === "select" || o.op === "delegate");
    return bad ? `a trial scope cannot publish ${bad.op}` : undefined;
  }),
  G("K6-essential-authority", "K6", 2, "Essential membership changes need seeded authority and never duplicate a scope", (c) => !!batchOf(c), (c) => {
    const b = batchOf(c)!;
    for (const o of b.ops) {
      if (o.op !== "setEssential") continue;
      if (!c.s.policy.authority.essential.includes(c.a!.idea)) return `no essential-admission authority for ${c.a!.idea}`;
      if (o.value && c.s.refs.essential.includes(o.problem)) return `${o.problem} is already essential`;
    }
    return undefined;
  }),
  G("K1-post-refs", "K1", 2, "The post-state resolves: one selected idea per problem of that problem, complete rolling bundles, unique anchors", (c) => !!batchOf(c), (c) => {
    const p = postOf(c)!;
    if (p.err) return p.err;
    const s2 = p.s2;
    for (const pid of keys(s2.refs.selected)) {
      const i = p.d2.idea(s2.refs.selected[pid] as string);
      if (!i || i.problem !== pid) return `selected[${pid}] -> ${s2.refs.selected[pid]} is not an idea of that problem`;
    }
    const seen = new Map<string, string>();
    for (const id of keys(s2.objects.ideas)) {
      const i = p.d2.idea(id) as Idea;
      if (i.lifetime !== "rolling") continue;
      for (const [role, aid] of Object.entries(i.controls)) {
        const a = s2.objects.artifacts[aid]?.[0];
        if (!a) return `rolling ${id}: ${role} control ${aid} missing`;
        if (seen.has(aid)) return `control ${aid} shared by ${seen.get(aid)} and ${id}`;
        seen.set(aid, id);
      }
    }
    for (const aid of keys(s2.refs.head)) {
      const a = p.d2.head(aid, "trial");
      if (a && a.body.kind === "dag") {
        const refs = [...a.body.nodes.map((n) => n.contract), ...a.body.slices.map((x) => x.contract), a.body.aggregate.contract];
        for (const r of refs) { const bad = contractOk(p.d2.contract(r)); if (bad) return `${aid}@${a.rev}: contract ${r.id}@${r.rev}: ${bad}`; }
        const ids = new Set(a.body.nodes.map((n) => n.id));
        for (const n of a.body.nodes) for (const q of n.after) if (!ids.has(q)) return `${aid}@${a.rev}: node ${n.id} has missing predecessor ${q}`;
        for (const x of a.body.slices) for (const q of x.nodes) if (!ids.has(q)) return `${aid}@${a.rev}: slice ${x.id} has missing node ${q}`;
      }
    }
    const owners = new Map<string, string>();
    for (const aid of keys(s2.refs.head)) {
      const a = p.d2.head(aid, "trial");
      if (!a) continue;
      for (const k of [...(a.body.kind === "spec" ? a.body.elements.map((e) => e.id) : []), ...(a.body.kind === "dag" ? [...a.body.nodes.map((n) => n.id), ...a.body.slices.map((x) => x.id), a.body.aggregate.id] : [])]) {
        if (owners.has(k) && owners.get(k) !== aid) return `anchor ${k} appears in both ${owners.get(k)} and ${aid}`;
        owners.set(k, aid);
      }
    }
    return undefined;
  }),
  G("K2-path-ownership", "K2", 2, "Path owners are normalized, never overlap a sibling, and nest only along ownership ancestry", (c) => !!batchOf(c), (c) => {
    const p = postOf(c)!;
    const po = p.s2.refs.pathOwner;
    const ps = keys(po);
    for (const a of ps) {
      if (normPath(a) !== a) return `path ${a} is not normalized`;
      for (const b of ps) {
        if (a === b || !pathWithin(b, a)) continue; // b nested in a
        if (!p.d2.ideaChain(po[b] as string).includes(po[a] as string)) return `${b} (${po[b]}) nests inside ${a} (${po[a]}) but ${po[a]} is not its ancestor`;
      }
    }
    return undefined;
  }),
  G("K2-no-cycles", "K2", 2, "Delegation, prerequisite, validity-need and parent chains stay acyclic in the post-state", (c) => !!batchOf(c), (c) => {
    const p = postOf(c)!;
    const es = edges(p.s2);
    for (const [label, ks] of [["delegation", ["delegates"]], ["prerequisite", ["prerequisite"]], ["validity", ["needs"]], ["parent", ["part", "support"]]] as const) {
      if (!acyclic(es, [...ks])) return `${label} graph has a cycle`;
    }
    return undefined;
  }),
  G("K4-needs-hold", "K4", 2, "Every artifact made accepted by the batch has all declared needs satisfied in the post-state (trial output never satisfies an accepted need)", (c) => !!batchOf(c), (c) => {
    const p = postOf(c)!;
    for (const o of p.batch.ops) {
      if (o.op !== "setHead" || o.level !== "accepted") continue;
      const a = p.d2.artifact({ id: o.artifact, rev: o.rev });
      if (!a) continue;
      for (const n of p.d2.needsOfRev(a)) {
        // the new acceptance record does not exist yet in s2, so evaluate needs of other artifacts only
        const st = p.d2.needStatus(n);
        if (st !== "ok" && !(p.d2.resolveAnchor(n.anchor, n.level)?.artifact === o.artifact)) return `${o.artifact}@${o.rev} need ${n.anchor}@${n.level} is ${st}`;
      }
    }
    return undefined;
  }),
  G("K5-contradiction-valid", "K5", 2, "A contradiction adopted by a batch is a verified finding from an accepted evaluation whose own contract never depended on the tested anchor", (c) => !!batchOf(c) && batchOf(c)!.evidence.length > 0, (c) => {
    const b = batchOf(c)!;
    for (const ref of b.evidence) {
      const j = c.s.objects.judgments[ref.id] as Judgment | undefined;
      if (!j) continue;
      for (const f of j.findings) {
        if (f.claim !== "contradiction") continue;
        const subj = c.s.batches[j.subject.ref.id];
        if (!subj) return `finding subject ${j.subject.ref.id} missing`;
        const v = c.d.verdict(j.subject, j.contract);
        if (v.state !== "accepted") return `finding in ${ref.id} is not verified: its evaluation is ${v.state}`;
        const circular = subj.expects.some((p) => p.anchor === f.target.anchor) || (subj.node && c.d.findNode(subj.node.id)?.node.needs.some((n) => n.anchor === f.target.anchor));
        if (circular) return `circular contract design: the experiment ${subj.id} depends on the anchor ${f.target.anchor} it contradicts`;
      }
    }
    return undefined;
  }),

  // ---- return
  G("K3-return-assignment", "K3", 2, "A return closes the sender's own live assignment", lc("return"), (c) => ((c.req as Extract<Request, { kind: "return" }>).assignment === c.a!.assignment ? undefined : `assignment ${(c.req as Extract<Request, { kind: "return" }>).assignment} is not ${c.a!.assignment}`)),
  G("K3-return-route", "K3", 2, "A design return goes only to the governing Spec element; a work return only to the assigned plan node", lc("return"), (c) => {
    const r = c.req as Extract<Request, { kind: "return" }>;
    const b = c.a!.returnTo;
    if (!b) return "this run has no return binding";
    if (b.route !== r.route) return `binding route is ${b.route}, not ${r.route}`;
    return b.target === r.target ? undefined : `binding target is ${b.target}, not ${r.target}`;
  }),
  G("K3-return-evidence", "K3", 2, "A verified return cites a candidate that its own contract accepts; unresolved returns are always honest", lc("return"), (c) => {
    const r = c.req as Extract<Request, { kind: "return" }>;
    if (r.outcome === "unresolved") return undefined;
    if (r.evidence.length === 0) return "a verified return needs evidence";
    for (const ref of r.evidence) {
      const b = c.s.batches[ref.id];
      if (!b) return `evidence ${ref.id} is not a candidate batch`;
      const k = c.d.contract(b.contract);
      if (!k) return "evidence contract missing";
      if (c.d.verdictCurrent(c.d.batchPin(b), contractPin(k)).state !== "accepted") return `candidate ${b.id} is not accepted under its contract`;
    }
    return undefined;
  }),
  G("K3-return-once", "K3", 2, "A return is recorded once", lc("return"), (c) => (c.s.returns[`${c.actorId}:${(c.req as Extract<Request, { kind: "return" }>).assignment}`] ? "already returned" : undefined)),
  G("K4-return-binding-current", "K4", 2, "A verified work return needs its assigned node unchanged since assignment", lc("return"), (c) => {
    const r = c.req as Extract<Request, { kind: "return" }>;
    if (r.outcome !== "verified" || r.route !== "work" || !c.a!.assignmentDigest) return undefined;
    const n = c.d.findNode(r.target);
    return n && nodeDigest(n.node) === c.a!.assignmentDigest ? undefined : `assigned node ${r.target} changed after assignment; return unresolved instead`;
  }),
  G("K7-close-settled", "K7", 2, "A scope closes only after its descendants and its attempts are settled", lc("return"), (c) => {
    const open = c.d.descendants(c.actorId).filter((x) => x.life !== "closed").map((x) => x.id);
    const att = values(c.s.attempts).filter((x) => x.requester === c.actorId && (x.status === "reserved" || x.status === "running" || x.status === "cancelling")).map((x) => x.id);
    return open.length || att.length ? `open descendants [${open.join(",")}] attempts [${att.join(",")}]` : undefined;
  }),

  // ---- send
  G("K3-steer-direct-child", "K3", 2, "send(steer) reaches only a direct live child in its current assignment", lc("send"), (c) => {
    const r = c.req as Extract<Request, { kind: "send" }>;
    const t = c.s.actors[r.to]!;
    if (t.parent !== c.actorId) return `${t.id} is not a direct child of ${c.actorId}`;
    if (t.life === "closed") return `${t.id} is closed`;
    return t.assignment === r.assignment ? undefined : `${t.id} works on ${t.assignment}, not ${r.assignment}`;
  }),

  // ---- resources (K7)
  G("K7-fuel", "K7", 2, "Every actionable request charges one step of fuel (a review may draw it from the review reserve)", (c) => REQ_ACTIONABLE(c.req), (c) => {
    if (covers(free(c), fuelStep)) return undefined;
    return c.req.kind === "review" && covers(balance(c.s.ledger, REVIEW_RESERVE), fuelStep) ? undefined : "no step fuel left";
  }),
  G("K7-budget-covers", "K7", 2, "Free balance covers the allocation or reservation (a review may draw on the review reserve, nothing else may)", (c) => ["decompose", "realize", "review"].includes(c.req.kind), (c) => {
    const r = c.req as Extract<Request, { kind: "decompose" | "realize" | "review" }>;
    if (!Number.isInteger(r.budget.units) || !Number.isInteger(r.budget.steps) || r.budget.units < 0 || r.budget.steps < 0) return "budget must be non-negative integers";
    if (r.kind === "review") {
      const plan = planFunding(free(c), balance(c.s.ledger, REVIEW_RESERVE), r.slots.length, { units: r.budget.units, steps: r.budget.steps });
      return plan ? undefined : `free ${free(c).units}u/${free(c).steps}s and the review reserve cannot fund ${r.slots.length} slot(s) of ${r.budget.units}u/${r.budget.steps}s`;
    }
    const need = { units: r.budget.units, steps: r.budget.steps + 1 };
    return covers(free(c), need) ? undefined : `free ${free(c).units}u/${free(c).steps}s cannot cover ${need.units}u/${need.steps}s (includes 1 fuel step)`;
  }),
  G("K7-deadline-ceiling", "K7", 2, "A child's deadline never exceeds its parent's ceiling", (c) => ["decompose", "realize", "review"].includes(c.req.kind), (c) => {
    const r = c.req as Extract<Request, { kind: "decompose" | "realize" | "review" }>;
    return r.budget.deadline <= c.a!.budget.deadline ? undefined : `deadline ${r.budget.deadline} exceeds ceiling ${c.a!.budget.deadline}`;
  }),
  G("K7-effects-capacity", "K7", 2, "Pending effects stay within the configured bound", (c) => c.req.kind === "realize" || c.req.kind === "review", (c) => {
    const add = c.req.kind === "review" ? c.req.slots.length : 1;
    return c.d.pendingEffects() + add <= c.s.policy.maxPendingEffects ? undefined : `pending effects would exceed ${c.s.policy.maxPendingEffects}`;
  }),
];

// ---------------------------------------------------------------- the runtime-event registry
const R = <K extends Runtime["kind"]>(k: K) => (c: RtCtx): boolean => c.rt.kind === k;
const attemptOf = (c: RtCtx) => {
  const rt = c.rt;
  const id = rt.kind === "effectResult" ? ("realize" in rt ? rt.realize.attempt : rt.review.attempt) : rt.kind === "humanDecision" ? rt.review.attempt : rt.kind === "checkpoint" || rt.kind === "timeout" || rt.kind === "cancelAck" ? rt.attempt : undefined;
  return id ? c.s.attempts[id] : undefined;
};
export const RUNTIME_GUARDS: GuardDef<RtCtx>[] = [
  G("K8-event-fresh", "K8", 0, "An event id is applied at most once", any, (c) => (c.d.logHas(c.evId) ? `event ${c.evId} was already applied` : undefined)),
  G("K7-run-open", "K7", 0, "The run is open (no terminal halt)", (c) => c.rt.kind !== "tick" && c.rt.kind !== "finding", (c) => (c.s.halted ? `run halted: ${c.s.halted.reason}` : undefined)),
  G("K1-seed-once", "K1", 1, "The root is seeded exactly once, mechanically", R("seed"), (c) => (keys(c.s.objects.ideas).length ? "state is already seeded" : undefined)),
  G("K1-runtime-refs", "K1", 1, "Runtime events name known actors and attempts", (c) => c.rt.kind !== "seed" && c.rt.kind !== "tick" && c.rt.kind !== "finding" && c.rt.kind !== "deliver", (c) => {
    const rt = c.rt;
    if (rt.kind === "dispatch" || rt.kind === "yield") return c.s.actors[rt.actor] ? undefined : `unknown actor ${rt.actor}`;
    return attemptOf(c) ? undefined : "unknown attempt";
  }),
  G("K7-dispatch-lifecycle", "K7", 2, "Only a queued or waiting actor is given a slot", R("dispatch"), (c) => {
    const a = c.s.actors[(c.rt as { actor: string }).actor]!;
    return a.life === "queued" || a.life === "waiting" ? undefined : `actor ${a.id} is ${a.life}`;
  }),
  G("K7-worker-cap", "K7", 2, "Live worker calls never exceed the pool", R("dispatch"), (c) => (c.d.runningCount() < c.s.policy.workers.max ? undefined : `all ${c.s.policy.workers.max} worker slots are in use`)),
  G("K7-yield-running", "K7", 2, "Only a running actor yields its slot", R("yield"), (c) => {
    const a = c.s.actors[(c.rt as { actor: string }).actor]!;
    return a.life === "running" ? undefined : `actor ${a.id} is ${a.life}`;
  }),
  G("K7-attempt-open", "K7", 2, "A result is accepted only for an attempt that is running (not cancelled or already settled)", (c) => c.rt.kind === "effectResult" || c.rt.kind === "humanDecision" || c.rt.kind === "checkpoint", (c) => {
    const a = attemptOf(c)!;
    return a.status === "running" ? undefined : `attempt ${a.id} is ${a.status}`;
  }),
  G("K5-assessor-matches-attempt", "K5", 2, "A review result comes from the assessor assigned to that attempt", (c) => (c.rt.kind === "effectResult" && "review" in c.rt) || c.rt.kind === "humanDecision", (c) => {
    const rt = c.rt as { review: { attempt: string; assessor: string } };
    const a = c.s.attempts[rt.review.attempt]!;
    if (a.kind !== "review") return `attempt ${a.id} is not a review`;
    return a.actor === rt.review.assessor ? undefined : `attempt ${a.id} is assigned to ${a.actor}, not ${rt.review.assessor}`;
  }),
  G("K1-result-kind-matches", "K1", 2, "A realize result belongs to a realize attempt and keeps the artifact's role", (c) => c.rt.kind === "effectResult" && "realize" in c.rt, (c) => {
    const rt = c.rt as { realize: { attempt: string; body: { kind: string } } };
    const a = c.s.attempts[rt.realize.attempt]!;
    if (a.kind !== "realize") return `attempt ${a.id} is not a realize`;
    const t = c.s.objects.artifacts[a.target!]?.[0];
    return t && t.body.kind === rt.realize.body.kind ? undefined : `result role ${rt.realize.body.kind} does not match ${a.target}`;
  }),
  G("K7-usage-within-envelope", "K7", 2, "Actual usage never exceeds the reserved envelope (an overrun is a runtime failure, never a hidden debit)", (c) => (c.rt.kind === "effectResult") || c.rt.kind === "humanDecision" || c.rt.kind === "cancelAck", (c) => {
    const a = attemptOf(c)!;
    const rt = c.rt as { realize?: { usage: Amount }; review?: { usage: Amount }; usage?: Amount };
    const u = rt.realize?.usage ?? rt.review?.usage ?? rt.usage!;
    return covers(a.envelope, u) ? undefined : `usage ${u.units}u/${u.steps}s exceeds envelope ${a.envelope.units}u/${a.envelope.steps}s`;
  }),
  G("K7-timeout-expired", "K7", 2, "A timeout applies only to an open attempt past its deadline", R("timeout"), (c) => {
    const a = attemptOf(c)!;
    if (a.status !== "running" && a.status !== "reserved") return `attempt ${a.id} is ${a.status}`;
    return c.s.clock > a.deadline ? undefined : `clock ${c.s.clock} has not passed deadline ${a.deadline}`;
  }),
  G("K7-cancel-pending", "K7", 2, "A cancel acknowledgment settles only an attempt that is being cancelled", R("cancelAck"), (c) => {
    const a = attemptOf(c)!;
    return a.status === "cancelling" ? undefined : `attempt ${a.id} is ${a.status}`;
  }),
  G("K8-message-once", "K8", 2, "A message is delivered to an inbox at most once", R("deliver"), (c) => {
    const m = c.s.messages[(c.rt as { message: string }).message];
    if (!m) return "unknown message";
    return c.s.actors[m.to]?.inbox.includes(m.id) ? `message ${m.id} was already delivered to ${m.to}` : undefined;
  }),
  G("K7-tick-open", "K7", 2, "A halted run takes no further ticks", R("tick"), (c) => (c.s.halted ? `already halted: ${c.s.halted.reason}` : undefined)),
];

// ---------------------------------------------------------------- evaluation
export type Registry = { request: GuardDef<ReqCtx>[]; runtime: GuardDef<RtCtx>[] };
export const FULL_REGISTRY: Registry = { request: REQUEST_GUARDS, runtime: RUNTIME_GUARDS };

function run<C>(defs: GuardDef<C>[], c: C, disabled: ReadonlySet<GuardId>): Decision {
  const applied: GuardId[] = [];
  for (const tier of [0, 1, 2] as Tier[]) {
    const failed: { id: GuardId; group: Group; reason: string }[] = [];
    for (const g of defs) {
      if (g.tier !== tier || disabled.has(g.id) || !g.applies(c)) continue;
      applied.push(g.id);
      const why = g.check(c);
      if (why !== undefined) failed.push({ id: g.id, group: g.group, reason: why });
    }
    if (failed.length) return { ok: false, failed, applied };
  }
  return { ok: true, applied };
}
export const checkRequest = (s: State, actorId: string, req: Request, evId: string, disabled: ReadonlySet<GuardId>, reg: Registry = FULL_REGISTRY, d: Derived = derive(s)): Decision =>
  run(reg.request, { s, d, evId, actorId, a: s.actors[actorId], req, memo: new Map() }, disabled);
export const checkRuntime = (s: State, rt: Runtime, evId: string, disabled: ReadonlySet<GuardId>, reg: Registry = FULL_REGISTRY): Decision =>
  run(reg.runtime, { s, d: derive(s), evId, rt, memo: new Map() }, disabled);
export const allGuards = (): { id: GuardId; group: Group; tier: Tier; reason: string; registry: "request" | "runtime" }[] => [
  ...REQUEST_GUARDS.map((g) => ({ id: g.id, group: g.group, tier: g.tier, reason: g.reason, registry: "request" as const })),
  ...RUNTIME_GUARDS.map((g) => ({ id: g.id, group: g.group, tier: g.tier, reason: g.reason, registry: "runtime" as const })),
];
export type { Event };
void last;

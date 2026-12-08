// One accept case and one or more near-neighbor reject cases per guard (keyed "<registry>:<guard id>").
// Accept evidence is the first accepted world event in which the guard was applied (or a synthesized event where the world has none).
// A reject case is that same event with ONE field, ref or state fact changed so that only this guard's fact is false.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Derived, anchorsOf, derive, nodeDigest } from "../core/derive.js";
import { kernel } from "../core/kernel.js";
import type { Event, State } from "../core/types.js";
import { accepted, clone, isReq, isRt, registryOf, type Req, type Rt, type Step } from "./helpers.js";

export type Variant = { note: string; before: State; ev: Event };
export type Case = { accept: (steps: Step[]) => { before: State; ev: Event } | undefined; reject: (steps: Step[]) => Variant[] };
export type Ctx = { s: State; ev: Event; st: Step; steps: Step[]; d: Derived; a: any; r: any };

const q = (ev: Event): any => (ev as Req).request;
const rtOf = (ev: Event): any => (ev as Rt).rt;
const actorOf = (s: State, ev: Event) => s.actors[(ev as Req).actor];

function candidates(key: string, steps: Step[], pick?: (st: Step) => boolean): Step[] {
  const [reg, id] = key.split(":") as ["request" | "runtime", string];
  return steps.filter((st) => accepted(st) && registryOf(st.item.event) === reg && st.res.applied.includes(id) && (!pick || pick(st)));
}
type Part = { pick?: (st: Step) => boolean; last?: boolean; mutate: (c: Ctx) => void; note?: string };
function mk(key: string, ...parts: Part[]): Case {
  const first = parts[0]!;
  return {
    accept: (steps) => {
      const c = candidates(key, steps, first.pick);
      const st = first.last ? c[c.length - 1] : c[0];
      return st && { before: st.before, ev: st.item.event };
    },
    reject: (steps) =>
      parts.flatMap((p) => {
        const c = candidates(key, steps, p.pick);
        const st = p.last ? c[c.length - 1] : c[0];
        if (!st) return [];
        const s = clone(st.before), ev = clone(st.item.event);
        const ctx: Ctx = { s, ev, st, steps, d: derive(s), a: isReq(ev) ? s.actors[ev.actor] : undefined, r: isReq(ev) ? ev.request : undefined };
        p.mutate(ctx);
        return [{ note: p.note ?? key, before: s, ev }];
      }),
  };
}
const kind = (k: string, extra?: (r: any) => boolean) => (st: Step): boolean => isReq(st.item.event) && st.item.event.request.kind === k && (!extra || extra(st.item.event.request));
const rtKind = (k: string, extra?: (r: any) => boolean) => (st: Step): boolean => isRt(st.item.event) && st.item.event.rt.kind === k && (!extra || extra(st.item.event.rt));
const effect = (which: "realize" | "review") => rtKind("effectResult", (r) => which in r);
const stageK = kind("revise", (r) => r.mode === "stage");
const publishK = kind("revise", (r) => r.mode === "publish");
const anyAnchor = (s: State): string => {
  const d = derive(s);
  const a = d.head("S0", "trial")!;
  return Object.keys(anchorsOf(a)).find((k) => k !== "S0")!;
};
const dummyActor = (id: string, over: Record<string, unknown>): any => ({ id, role: "claude", idea: "I0", assignment: `x:${id}`, label: "x", budget: { units: 0, steps: 0, deadline: 1 }, life: "waiting", inbox: [], target: "I0", ...over });
/** Dictionaries are insertion-ordered (liveOwner takes the first match), so a dup that must win goes first. */
const putFirst = (s: State, id: string, a: any): void => { s.actors = { [id]: a, ...s.actors }; };
const otherIdea = (s: State, not: string[]): string => Object.keys(s.objects.ideas).find((i) => !not.includes(i))!;

export const CASES: Record<string, Case> = {
  // ---------------------------------------------------------------- request tier 0 (sender, L3)
  "request:K8-event-fresh": mk("request:K8-event-fresh", { last: true, mutate: ({ s, ev }) => { ev.id = s.log[0]!.event.id; } }),
  "request:K7-run-open": mk("request:K7-run-open", { mutate: ({ s }) => { s.halted = { reason: "blocked", at: "e" }; } }),
  "request:K1-actor-known": mk("request:K1-actor-known", { mutate: ({ ev }) => { (ev as Req).actor = "ghost"; } }),
  "request:K7-actor-running": mk("request:K7-actor-running", { mutate: ({ s, ev }) => { actorOf(s, ev)!.life = "waiting"; } }),
  "request:K3-role-neon": mk("request:K3-role-neon", { mutate: ({ s, ev }) => { actorOf(s, ev)!.role = "claude"; } }),
  "request:K3-assignment-held": mk("request:K3-assignment-held", { mutate: ({ s, ev }) => { putFirst(s, "0dup", dummyActor("0dup", { assignment: actorOf(s, ev)!.assignment })); } }),
  // ---------------------------------------------------------------- tier 1
  "request:K1-refs-resolve": mk("request:K1-refs-resolve",
    { pick: kind("decompose"), last: true, note: "decompose: parent idea", mutate: ({ r }) => { r.parentIdea = "NOPE"; } },
    { pick: kind("realize"), last: true, note: "realize: target", mutate: ({ r }) => { r.target = "NOPE"; } },
    { pick: kind("review"), last: true, note: "review: subject batch", mutate: ({ r }) => { r.subject = { ...r.subject, ref: { id: "B:none", rev: 1 }, anchor: "B:none" }; } },
    { pick: publishK, last: true, note: "publish: batch", mutate: ({ r }) => { r.batch = "B:none"; } },
    { pick: stageK, last: true, note: "stage: contract", mutate: ({ r }) => { r.batch.contract = { id: "C:none", rev: 1 }; } },
    { pick: kind("return"), last: true, note: "return: target", mutate: ({ r }) => { r.target = "NOPE"; } },
    { pick: kind("send"), last: true, note: "send: recipient", mutate: ({ r }) => { r.to = "ghost"; } }),
  // ---------------------------------------------------------------- tier 2: identities and scope
  "request:K1-ids-fresh": mk("request:K1-ids-fresh",
    { pick: kind("decompose"), last: true, note: "decompose: name of an existing Neon", mutate: ({ s, r }) => { r.name = Object.keys(s.actors).find((i) => i.startsWith("N:"))!.slice(2); } },
    { pick: kind("realize"), last: true, note: "realize: name of an existing attempt", mutate: ({ s, r }) => { r.name = Object.keys(s.attempts).find((i) => i.startsWith("A:") && !i.includes(".") && s.attempts[i]!.kind === "realize")!.slice(2); } },
    { pick: stageK, last: true, note: "stage: id of an existing batch", mutate: ({ s, r }) => { r.batch.id = Object.keys(s.batches)[0]!; } },
    { pick: kind("review"), last: true, note: "review: attempts of an existing evaluation", mutate: ({ s, r }) => { const at = Object.values(s.attempts).find((x) => x.kind === "review")!; r.evaluation = at.evaluation; r.slots = [at.slot]; } }),
  "request:K2-scope-owned": mk("request:K2-scope-owned",
    { pick: kind("decompose"), last: true, note: "decompose in another scope", mutate: ({ s, a }) => { a.idea = otherIdea(s, [a.idea]); } },
    { pick: kind("realize"), last: true, note: "realize a foreign artifact", mutate: ({ s, a }) => { a.idea = otherIdea(s, [a.idea]); } },
    { pick: kind("review"), last: true, note: "review outside the subtree", mutate: ({ s, d, a, r }) => { const b = s.batches[r.subject.ref.id]!; const chain = d.ideaChain(b.scope); a.idea = otherIdea(s, chain); } }),
  "request:K2-decompose-governing": mk("request:K2-decompose-governing", { pick: kind("decompose", (r) => !r.reuse || true), last: true, mutate: ({ s, d, r }) => {
    const mine = r.parentIdea as string;
    const foreign = Object.keys(s.objects.ideas).filter((i) => i !== mine).flatMap((i) => { const idea = d.idea(i)!; const h = idea.lifetime === "rolling" ? d.head(idea.controls.spec, "trial") : undefined; return h ? [(h.body as any).elements[0].id as string] : []; });
    r.governing = foreign.find((x) => d.ownerOfAnchor(x) !== mine)!;
  } }),
  "request:K3-return-binding": mk("request:K3-return-binding", { pick: kind("decompose"), last: true, mutate: ({ r }) => { r.returnTo = { ...r.returnTo, target: "R0", route: "design" }; } }),
  "request:K6-rolling-admission": mk("request:K6-rolling-admission", { pick: kind("decompose", (r) => r.lifetime === "rolling"), last: true, mutate: ({ s }) => { s.policy.authority.rolling = []; } }),
  "request:K2-assignment-exclusive": mk("request:K2-assignment-exclusive", { pick: kind("realize"), last: true, mutate: ({ s, a, r }) => { s.actors["0dup"] = dummyActor("0dup", { idea: a.idea, assignment: r.assignment }); } }),
  "request:K2-reuse-child-idle": mk("request:K2-reuse-child-idle", { pick: kind("decompose", (r) => !!r.reuse), mutate: ({ s, r }) => { s.actors["0kid"] = dummyActor("0kid", { role: "neon", idea: r.reuse }); } }),
  "request:K2-path-free": mk("request:K2-path-free", { pick: kind("decompose", (r) => !r.reuse), last: true, mutate: ({ r }) => { r.path = "/app"; } }),
  // ---------------------------------------------------------------- tier 2: realize
  "request:K3-assignment-valid": mk("request:K3-assignment-valid", { pick: kind("realize"), mutate: ({ r }) => { r.assignment = "seed:IZZ"; delete r.node; } }),
  "request:K4-node-ready": mk("request:K4-node-ready", { pick: kind("realize", (r) => !!r.node), last: true, mutate: ({ d, a, r }) => {
    const n = d.allNodes().find((x) => x.idea === a.idea && x.node.id !== r.node && d.nodeStatus(x.node) !== "ready")!;
    r.assignment = n.node.id; r.node = n.node.id;
  } }),
  "request:K4-inputs-current": mk("request:K4-inputs-current", { pick: kind("realize"), mutate: ({ s, r }) => { const an = anyAnchor(s); r.inputs = [{ ref: { id: "S0", rev: 1 }, anchor: an, digest: "bogus" }]; } }),
  "request:K5-contract-pinned": mk("request:K5-contract-pinned", { pick: kind("realize"), mutate: ({ s, r }) => { const id = Object.keys(s.objects.contracts).find((c) => c !== r.contract.id && !s.policy.trialContracts.some((t) => t.id === c))!; r.contract = { id, rev: 1 }; } }),
  "request:K6-writes-owned": mk("request:K6-writes-owned", { pick: kind("realize"), mutate: ({ r }) => { r.writes = ["/etc/passwd"]; } }),
  // ---------------------------------------------------------------- tier 2: review
  "request:K5-contract-exact": mk("request:K5-contract-exact", { pick: kind("review"), mutate: ({ r }) => { r.contract = { ...r.contract, digest: "bogus" }; } }),
  "request:K5-slots-valid": mk("request:K5-slots-valid", { pick: kind("review"), mutate: ({ r }) => { r.slots = ["nope"]; } }),
  "request:K5-slot-authority": mk("request:K5-slot-authority", { pick: kind("review"), last: true, mutate: ({ s, d, r }) => {
    const chk = d.contract(r.contract.ref)!.checks.find((x) => x.id === r.slots[0])!;
    const list = s.objects.qualifications[chk.authority.id]!;
    list[list.length - 1]!.active = false;
  } }),
  "request:K5-evaluation-exact": mk("request:K5-evaluation-exact", { pick: kind("review"), last: true, mutate: ({ s, r }) => { r.evaluation = Object.values(s.evaluations).find((e) => e.subject.digest !== r.subject.digest)!.id; } }),
  "request:K5-section-contract": mk("request:K5-section-contract", { pick: kind("review", (r) => !!r.section), last: true, mutate: ({ d, a, r }) => {
    const other = d.sections(a.idea).find((x) => x.target !== r.section && (x.contract.id !== r.contract.ref.id || x.contract.rev !== r.contract.ref.rev));
    r.section = other ? other.target : "NOPE-SECTION";
  } }),
  // ---------------------------------------------------------------- tier 2: revise
  "request:K1-revise-well-formed": mk("request:K1-revise-well-formed", { pick: stageK, mutate: ({ r }) => { r.batch.ops = [...r.batch.ops, { op: "setHead", artifact: "NOPE", level: "trial", rev: 1 }]; } }),
  "request:K3-no-cross-scope-write": mk("request:K3-no-cross-scope-write", { pick: stageK, last: true, mutate: ({ s, a, r }) => {
    const id = Object.keys(s.objects.artifacts).find((x) => s.objects.artifacts[x]![0]!.owner !== a.idea)!;
    const list = s.objects.artifacts[id]!;
    r.batch.ops = [...r.batch.ops, { op: "putObject", object: { ...clone(list[list.length - 1]!), rev: list.length + 1 } }];
  } }),
  "request:K5-contract-authorized": mk("request:K5-contract-authorized", { pick: stageK, mutate: ({ s, r }) => {
    s.objects.contracts["C:unpinned"] = [{ kind: "contract", id: "C:unpinned", rev: 1, criteria: ["k"], checks: [{ id: "x", method: "review", recipe: { id: "R:source-faithful", rev: 1 }, authority: { id: "Q:codex-doc", rev: 1 } }] }];
    r.batch.contract = { id: "C:unpinned", rev: 1 };
  } }),
  "request:K5-weakening-barred": mk("request:K5-weakening-barred", { pick: stageK, mutate: ({ r }) => { r.batch.ops = [...r.batch.ops, { op: "putObject", object: { kind: "contract", id: "C:trial", rev: 2, criteria: ["k:faithful-to-source"], checks: [] } }]; } }),
  "request:K5-no-self-qualification": mk("request:K5-no-self-qualification", { pick: stageK, mutate: ({ s, ev, r }) => { r.batch.ops = [...r.batch.ops, { op: "putObject", object: { ...clone(s.objects.qualifications["Q:runner"]![0]!), rev: 2, evidence: [], createdBy: (ev as Req).actor } }]; } }),
  "request:K4-stage-node-pin": {
    accept: (steps) => { const x = synthStage(steps, false); return x && { before: x.before, ev: x.ev }; },
    reject: (steps) => { const x = synthStage(steps, true); return x ? [{ note: "stale node pin", before: x.before, ev: x.ev }] : []; },
  },
  // ---------------------------------------------------------------- tier 2: publish
  "request:K8-publish-once": { accept: (steps) => { const st = candidates("request:K8-publish-once", steps)[0]; return st && { before: st.before, ev: st.item.event }; },
    reject: (steps) => { const c = candidates("request:K8-publish-once", steps, publishK); const st = c[c.length - 1]; return st ? [{ note: "publish again", before: st.res.state, ev: { ...clone(st.item.event), id: "e-publish-again" } }] : []; } },
  "request:K6-origin-publishable": mk("request:K6-origin-publishable", { pick: publishK, mutate: ({ s, r }) => { s.batches[r.batch]!.origin = "checkpoint"; } }),
  "request:K3-publisher-owns-scope": mk("request:K3-publisher-owns-scope", { pick: publishK, last: true, mutate: ({ s, r }) => { const b = s.batches[r.batch]!; b.scope = otherIdea(s, [b.scope]); } }),
  "request:K4-expects-current": mk("request:K4-expects-current", { pick: publishK, mutate: ({ s, r }) => { s.batches[r.batch]!.expects.push({ ref: { id: "S0", rev: 1 }, anchor: "S0", digest: "bogus" }); } }),
  "request:K4-node-binding-current": mk("request:K4-node-binding-current", { pick: (st) => publishK(st) && !!st.before.batches[q(st.item.event).batch]?.node, mutate: ({ s, r }) => { s.batches[r.batch]!.node!.digest = "bogus"; } }),
  "request:K5-acceptance-complete": mk("request:K5-acceptance-complete", { pick: publishK, mutate: ({ s }) => { s.evaluations = {}; } }),
  "request:K5-slice-contract-required": mk("request:K5-slice-contract-required", { pick: (st) => publishK(st) && !!st.before.batches[q(st.item.event).batch]?.node, mutate: ({ s, r }) => {
    const b = s.batches[r.batch]!;
    for (const k of Object.keys(s.evaluations)) if (s.evaluations[k]!.contract.ref.id !== b.contract.id) delete s.evaluations[k];
  } }),
  "request:K6-trial-cannot-admit": mk("request:K6-trial-cannot-admit", { pick: (st) => publishK(st) && st.before.batches[q(st.item.event).batch]!.ops.some((o) => ["setPathOwner", "select", "delegate", "setEssential"].includes(o.op)), mutate: ({ s, r }) => {
    const scope = s.batches[r.batch]!.scope;
    const list = s.objects.ideas[scope]!;
    const i = list[list.length - 1]!;
    list[list.length - 1] = { kind: "idea", id: i.id, rev: i.rev, problem: i.problem, hypothesis: i.hypothesis, output: i.output, workspace: i.workspace, needs: [], lifetime: "trial", inline: { spec: [{ id: `${i.id}#q`, text: "x", criteria: [] }], contract: { id: "C:trial", rev: 1 }, step: { id: `seed:${i.id}`, objective: "x" } } };
  } }),
  "request:K6-essential-authority": mk("request:K6-essential-authority", { pick: publishK, last: true, mutate: ({ s, r }) => { s.batches[r.batch]!.ops.push({ op: "setEssential", problem: "P0", value: true }); } }),
  "request:K1-post-refs": mk("request:K1-post-refs", { pick: publishK, last: true, mutate: ({ s, r }) => { const i = Object.keys(s.objects.ideas).find((x) => s.objects.ideas[x]![0]!.problem !== "P0")!; s.batches[r.batch]!.ops.push({ op: "select", problem: "P0", idea: i }); } }),
  "request:K2-path-ownership": mk("request:K2-path-ownership", { pick: publishK, last: true, mutate: ({ s, d, r }) => {
    const po = s.refs.pathOwner;
    const p = Object.keys(po).find((x) => po[x] !== "I0")!;
    const y = Object.keys(s.objects.ideas).find((i) => i !== po[p] && !d.ideaChain(i).includes(po[p]!))!;
    s.batches[r.batch]!.ops.push({ op: "setPathOwner", path: `${p}/zz`, idea: y });
  } }),
  "request:K2-no-cycles": mk("request:K2-no-cycles", { pick: publishK, last: true, mutate: ({ s, d, r }) => { const n = d.allNodes()[0]!; s.batches[r.batch]!.ops.push({ op: "delegate", node: n.node.id, idea: n.idea }); } }),
  "request:K4-needs-hold": mk("request:K4-needs-hold", { pick: (st) => publishK(st) && st.before.batches[q(st.item.event).batch]!.ops.some((o) => o.op === "setHead" && o.level === "accepted"), last: true, mutate: ({ s, d, r }) => {
    const o = s.batches[r.batch]!.ops.find((x) => x.op === "setHead" && x.level === "accepted") as { artifact: string; rev: number };
    const anchor = ["S0#risk", "D0#research", "O0"].find((x) => d.resolveAnchor(x, "accepted")?.artifact !== o.artifact && d.resolveAnchor(x, "accepted"))!;
    s.objects.artifacts[o.artifact]![o.rev - 1]!.needs = [{ anchor, digest: "bogus", level: "accepted" }];
  } }),
  "request:K5-contradiction-valid": mk("request:K5-contradiction-valid", { pick: (st) => publishK(st) && st.before.batches[q(st.item.event).batch]!.evidence.length > 0, last: true, mutate: ({ s, r }) => {
    const jid = Object.keys(s.objects.judgments)[0]!;
    const j = s.objects.judgments[jid]!;
    const anchor = s.batches[j.subject.ref.id]!.expects[0]!.anchor; // the judged experiment pinned this anchor: a circular contract design
    j.findings = [{ target: { ref: { id: "S0", rev: 1 }, anchor, digest: "x" }, evidence: [], text: "x", claim: "contradiction" }];
    s.batches[r.batch]!.evidence = [{ id: jid, rev: 1 }];
  } }),
  // ---------------------------------------------------------------- tier 2: return and send
  "request:K3-return-assignment": mk("request:K3-return-assignment", { pick: kind("return"), mutate: ({ r }) => { r.assignment = "other"; } }),
  "request:K3-return-route": mk("request:K3-return-route", { pick: kind("return"), mutate: ({ r }) => { r.target = "R0"; } }),
  "request:K3-return-evidence": mk("request:K3-return-evidence", { pick: kind("return", (r) => r.outcome === "verified"), mutate: ({ r }) => { r.evidence = []; } }),
  "request:K3-return-once": mk("request:K3-return-once", { pick: kind("return"), mutate: ({ s, ev, r }) => { const id = `${(ev as Req).actor}:${r.assignment}`; s.returns[id] = { id, actor: (ev as Req).actor, assignment: r.assignment, route: "design", target: "x", outcome: "unresolved", evidence: [], summary: "", at: "e" }; } }),
  "request:K4-return-binding-current": mk("request:K4-return-binding-current", { pick: kind("return", (r) => r.outcome === "verified" && r.route === "work"), mutate: ({ a }) => { a.assignmentDigest = "bogus"; } }),
  "request:K7-close-settled": mk("request:K7-close-settled", { pick: kind("return"), mutate: ({ s, ev, a }) => { s.actors["0kid"] = dummyActor("0kid", { parent: (ev as Req).actor, idea: a.idea }); } }),
  "request:K3-steer-direct-child": mk("request:K3-steer-direct-child", { pick: kind("send"), mutate: ({ r }) => { r.to = "N0"; } }),
  // ---------------------------------------------------------------- tier 2: resources
  "request:K7-fuel": mk("request:K7-fuel", { pick: (st) => ["decompose", "realize", "revise", "return"].includes((st.item.event as Req).request.kind), mutate: ({ s, ev }) => { const k = `free:${(ev as Req).actor}`; s.ledger.accounts[k] = { units: s.ledger.accounts[k]!.units, steps: 0 }; } }),
  "request:K7-budget-covers": mk("request:K7-budget-covers", { pick: kind("realize"), mutate: ({ r }) => { r.budget.units = 1e9; } }),
  "request:K7-deadline-ceiling": mk("request:K7-deadline-ceiling", { pick: kind("realize"), mutate: ({ a, r }) => { r.budget.deadline = a.budget.deadline + 1; } }),
  "request:K7-effects-capacity": mk("request:K7-effects-capacity", { pick: kind("realize"), mutate: ({ s }) => { s.policy.maxPendingEffects = 0; } }),

  // ================================================================ runtime registry
  "runtime:K8-event-fresh": mk("runtime:K8-event-fresh", { pick: (st) => st.i > 0, mutate: ({ s, ev }) => { ev.id = s.log[0]!.event.id; } }),
  "runtime:K7-run-open": mk("runtime:K7-run-open", { pick: (st) => st.i > 0 && rtOf(st.item.event).kind !== "tick" && rtOf(st.item.event).kind !== "finding", mutate: ({ s }) => { s.halted = { reason: "blocked", at: "e" }; } }),
  "runtime:K1-seed-once": { accept: (steps) => { const st = candidates("runtime:K1-seed-once", steps)[0]; return st && { before: st.before, ev: st.item.event }; },
    reject: (steps) => { const st = candidates("runtime:K1-seed-once", steps)[0]; return st ? [{ note: "re-seed", before: st.res.state, ev: { ...clone(st.item.event), id: "e-reseed" } }] : []; } },
  "runtime:K1-runtime-refs": mk("runtime:K1-runtime-refs", { pick: rtKind("dispatch"), mutate: ({ ev }) => { rtOf(ev).actor = "ghost"; } }),
  "runtime:K7-dispatch-lifecycle": mk("runtime:K7-dispatch-lifecycle", { pick: rtKind("dispatch"), mutate: ({ s, ev }) => { s.actors[rtOf(ev).actor]!.life = "running"; } }),
  "runtime:K7-worker-cap": mk("runtime:K7-worker-cap", { pick: rtKind("dispatch"), mutate: ({ s }) => { s.policy.workers.max = 0; } }),
  "runtime:K7-yield-running": mk("runtime:K7-yield-running", { pick: rtKind("yield"), mutate: ({ s, ev }) => { s.actors[rtOf(ev).actor]!.life = "waiting"; } }),
  "runtime:K7-attempt-open": mk("runtime:K7-attempt-open",
    { pick: effect("realize"), last: true, note: "realize result for a settled attempt", mutate: ({ s, ev }) => { s.attempts[rtOf(ev).realize.attempt]!.status = "settled"; } },
    { pick: effect("review"), last: true, note: "review result for a settled attempt", mutate: ({ s, ev }) => { s.attempts[rtOf(ev).review.attempt]!.status = "settled"; } },
    { pick: rtKind("checkpoint"), last: true, note: "checkpoint from a cancelled attempt", mutate: ({ s, ev }) => { s.attempts[rtOf(ev).attempt]!.status = "cancelled"; } }),
  "runtime:K5-assessor-matches-attempt": mk("runtime:K5-assessor-matches-attempt", { pick: effect("review"), mutate: ({ ev }) => { rtOf(ev).review.assessor = "impostor"; } }),
  "runtime:K1-result-kind-matches": mk("runtime:K1-result-kind-matches", { pick: effect("realize"), mutate: ({ ev }) => { const b = rtOf(ev).realize.body; rtOf(ev).realize.body = b.kind === "output" ? { kind: "results", presentation: "" } : { kind: "output", exports: [] }; } }),
  "runtime:K7-usage-within-envelope": mk("runtime:K7-usage-within-envelope", { pick: effect("realize"), mutate: ({ ev }) => { rtOf(ev).realize.usage = { units: 1e6, steps: 1e6 }; } }),
  "runtime:K7-timeout-expired": {
    accept: (steps) => { const x = synthTimeout(steps, true); return x && { before: x.before, ev: x.ev }; },
    reject: (steps) => { const x = synthTimeout(steps, false); return x ? [{ note: "timeout before the deadline", before: x.before, ev: x.ev }] : []; },
  },
  "runtime:K7-cancel-pending": {
    accept: (steps) => { const x = synthCancel(steps, true); return x && { before: x.before, ev: x.ev }; },
    reject: (steps) => { const x = synthCancel(steps, false); return x ? [{ note: "cancelAck for a running attempt", before: x.before, ev: x.ev }] : []; },
  },
  "runtime:K8-message-once": {
    accept: (steps) => { const x = synthDeliver(steps, true); return x && { before: x.before, ev: x.ev }; },
    reject: (steps) => { const x = synthDeliver(steps, false); return x ? [{ note: "second delivery of a message", before: x.before, ev: x.ev }] : []; },
  },
  "runtime:K7-tick-open": mk("runtime:K7-tick-open", { pick: rtKind("tick"), mutate: ({ s }) => { s.halted = { reason: "blocked", at: "e" }; } }),
};

// ---------------------------------------------------------------- synthesized accept/reject pairs (the world has no such event yet)
function synthStage(steps: Step[], stale: boolean): { before: State; ev: Event } | undefined {
  const st = [...steps].reverse().find((x) => accepted(x) && isReq(x.item.event) && x.res.verdict.ok && (() => {
    const a = x.before.actors[(x.item.event as Req).actor];
    return !!a && a.role === "neon" && !!derive(x.before).dagOf(a.idea)?.body.nodes.length;
  })());
  if (!st) return undefined;
  const actor = (st.item.event as Req).actor;
  const d = derive(st.before);
  const n = d.dagOf(st.before.actors[actor]!.idea)!.body.nodes[0]!;
  const ev: Event = { id: `e-synth-stage${stale ? "-bad" : ""}`, t: st.before.clock + 1, type: "request", actor, request: { kind: "revise", mode: "stage", batch: { id: "B:synthNode", expects: [], ops: [], contract: { id: "C:trial", rev: 1 }, evidence: [], node: { id: n.id, digest: stale ? "bogus" : nodeDigest(n) } } } };
  return { before: st.before, ev };
}
const attemptStep = (steps: Step[]): { st: Step; attempt: string } | undefined => {
  const st = steps.find((x) => accepted(x) && isRt(x.item.event) && x.item.event.rt.kind === "effectResult" && "realize" in x.item.event.rt);
  return st ? { st, attempt: ((st.item.event as Rt).rt as any).realize.attempt as string } : undefined;
};
function synthTimeout(steps: Step[], expired: boolean): { before: State; ev: Event } | undefined {
  const a = attemptStep(steps);
  if (!a) return undefined;
  const at = a.st.before.attempts[a.attempt]!;
  return { before: a.st.before, ev: { id: `e-synth-timeout-${expired}`, t: expired ? at.deadline + 1 : a.st.before.clock, type: "runtime", rt: { kind: "timeout", attempt: a.attempt } } };
}
function synthCancel(steps: Step[], cancelling: boolean): { before: State; ev: Event } | undefined {
  const a = attemptStep(steps);
  if (!a) return undefined;
  const at = a.st.before.attempts[a.attempt]!;
  let before = a.st.before;
  if (cancelling) before = kernel.reduce(before, { id: "e-synth-to", t: at.deadline + 1, type: "runtime", rt: { kind: "timeout", attempt: a.attempt } }).state;
  return { before, ev: { id: `e-synth-cancel-${cancelling}`, t: before.clock + 1, type: "runtime", rt: { kind: "cancelAck", attempt: a.attempt, usage: { units: 0, steps: 0 } } } };
}
function synthDeliver(steps: Step[], undelivered: boolean): { before: State; ev: Event } | undefined {
  const st = steps.find((x) => accepted(x) && x.res.delivered.length > 0);
  if (!st) return undefined;
  const m = st.res.delivered[0]!;
  const before = clone(st.res.state);
  if (undelivered) before.actors[m.to]!.inbox = before.actors[m.to]!.inbox.filter((x) => x !== m.id);
  return { before, ev: { id: `e-synth-deliver-${undelivered}`, t: before.clock + 1, type: "runtime", rt: { kind: "deliver", message: m.id } } };
}

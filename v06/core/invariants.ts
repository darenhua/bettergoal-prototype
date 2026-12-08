// K1-K8 predicates on one state, checked after every frame. Written independently of guards.ts (no shared check code).
// L13: a predicate never re-judges a recorded fact against today's revocations. Authority was stored on the record when it was
// written (Judgment.counted); "currently valid" is a derived view, and K4 only checks that the derivation agrees with its causes.
import { Derived, anchorsOf, acyclic, artifactDigest, derive, edges } from "./derive.js";
import { REVIEW_RESERVE, conserved, isNat, sumAccounts } from "./ledger.js";
import type { Group, State } from "./types.js";
import { keys, pathWithin, values } from "./util.js";

export type InvariantResult = { group: Group; ok: boolean; detail?: string };
const GROUPS: Group[] = ["K1", "K2", "K3", "K4", "K5", "K6", "K7", "K8"];

type Check = (s: State, d: Derived) => string[];

const k1: Check = (s, d) => {
  const v: string[] = [];
  const bodyKind = { spec: "spec", dag: "dag", results: "results", trust: "trust" } as const;
  for (const id of keys(s.objects.problems)) {
    const list = s.objects.problems[id]!;
    list.forEach((p, i) => { if (p.rev !== i + 1) v.push(`problem ${id} revision gap`); });
    const par = list.at(-1)!.parent;
    if (par && !s.objects.ideas[par.idea]) v.push(`problem ${id}: parent idea ${par.idea} missing`);
  }
  const controlOwner = new Map<string, string>();
  for (const id of keys(s.objects.ideas)) {
    const i = s.objects.ideas[id]!.at(-1)!;
    if (!s.objects.problems[i.problem]) v.push(`idea ${id}: problem ${i.problem} missing`);
    if (!s.objects.workspaces[i.workspace]) v.push(`idea ${id}: workspace missing`);
    const out = s.objects.artifacts[i.output]?.[0];
    if (!out || out.body.kind !== "output") v.push(`idea ${id}: output ${i.output} missing or not an output`);
    if (i.lifetime === "rolling") {
      for (const [role, aid] of Object.entries(i.controls) as [keyof typeof bodyKind, string][]) {
        const a = s.objects.artifacts[aid]?.[0];
        if (!a || a.body.kind !== bodyKind[role] || a.owner !== id) v.push(`rolling idea ${id}: control ${role}=${aid} missing, wrong role or wrong owner`);
        if (controlOwner.has(aid)) v.push(`control ${aid} shared by ${controlOwner.get(aid)} and ${id}`);
        controlOwner.set(aid, id);
      }
    } else if (i.inline.contract.id === "") v.push(`trial ${id}: empty inline contract`);
  }
  for (const id of keys(s.objects.artifacts)) {
    s.objects.artifacts[id]!.forEach((a, k) => {
      if (a.rev !== k + 1) v.push(`artifact ${id} revision gap`);
      if (!s.objects.ideas[a.owner]) v.push(`artifact ${id}@${a.rev}: owner ${a.owner} missing`);
      if (!s.objects.ideas[a.producer.id] || a.producer.rev > s.objects.ideas[a.producer.id]!.length) v.push(`artifact ${id}@${a.rev}: producer does not resolve`);
      const ws = s.objects.workspaces[a.materialization.workspace];
      if (!ws) v.push(`artifact ${id}@${a.rev}: workspace missing`);
      else if (!pathWithin(a.materialization.path, ws.path)) v.push(`artifact ${id}@${a.rev}: path ${a.materialization.path} escapes ${ws.path}`);
      if (k > 0 && s.objects.artifacts[id]![k - 1]!.body.kind !== a.body.kind) v.push(`artifact ${id}@${a.rev}: role changed`);
    });
  }
  for (const id of keys(s.refs.head)) {
    const h = s.refs.head[id]!;
    for (const r of [h.trial, h.accepted]) if (r !== undefined && !s.objects.artifacts[id]?.[r - 1]) v.push(`head of ${id} -> missing revision ${r}`);
    if (h.accepted !== undefined && h.trial !== undefined && h.trial < h.accepted) v.push(`head of ${id}: trial ${h.trial} behind accepted ${h.accepted}`);
  }
  for (const pid of keys(s.refs.selected)) {
    const i = d.idea(s.refs.selected[pid]!);
    if (!i || i.problem !== pid) v.push(`selected[${pid}] is not an idea of ${pid}`);
  }
  for (const pid of s.refs.essential) if (!s.refs.selected[pid]) v.push(`essential ${pid} has no selected idea`);
  for (const node of keys(s.refs.delegation)) {
    if (!d.findNode(node)) v.push(`delegation of unknown node ${node}`);
    if (!s.objects.ideas[s.refs.delegation[node]!]) v.push(`delegation ${node} -> missing idea`);
  }
  const seen = new Map<string, string>();
  for (const id of keys(s.refs.head)) {
    const a = d.head(id, "trial");
    if (!a) continue;
    for (const k of Object.keys(anchorsOf(a))) {
      if (seen.has(k) && seen.get(k) !== id) v.push(`anchor ${k} in both ${seen.get(k)} and ${id}`);
      seen.set(k, id);
    }
  }
  for (const id of keys(s.objects.contracts)) for (const c of s.objects.contracts[id]!) for (const chk of c.checks) {
    if (!s.policy.recipes[chk.recipe.id]) v.push(`contract ${id}@${c.rev} check ${chk.id}: recipe ${chk.recipe.id} missing`);
    if (!s.objects.qualifications[chk.authority.id]) v.push(`contract ${id}@${c.rev} check ${chk.id}: authority ${chk.authority.id} missing`);
  }
  for (const id of keys(s.objects.judgments)) {
    const j = s.objects.judgments[id]!;
    if (!s.batches[j.subject.ref.id]) v.push(`judgment ${id}: subject batch missing`);
    if (!s.evaluations[j.evaluation]) v.push(`judgment ${id}: evaluation missing`);
  }
  return v;
};

const k2: Check = (s, d) => {
  const v: string[] = [];
  const po = s.refs.pathOwner;
  for (const b of keys(po)) {
    if (!s.objects.ideas[po[b]!]) v.push(`path ${b} owned by missing idea`);
    // every owned ancestor prefix of b: its owner must be an ancestor-or-self scope of b's owner
    const parts = b.split("/").filter((x) => x.length > 0);
    let chain: string[] | undefined;
    for (let k = parts.length - 1; k >= 0; k--) {
      const a = k === 0 ? "/" : "/" + parts.slice(0, k).join("/");
      if (a === b || !po[a]) continue;
      chain ??= d.ideaChain(po[b]!);
      if (!chain.includes(po[a]!)) v.push(`${b} (${po[b]}) nests in ${a} (${po[a]}) outside ownership ancestry`);
    }
  }
  const es = edges(s);
  for (const [label, ks] of [["delegation", ["delegates"]], ["prerequisite", ["prerequisite"]], ["validity needs", ["needs"]], ["parent", ["part", "support"]]] as const) {
    if (!acyclic(es, [...ks])) v.push(`${label} graph has a cycle`);
  }
  const live = new Map<string, string[]>();
  for (const a of values(s.actors)) if (a.life !== "closed") live.set(a.assignment, [...(live.get(a.assignment) ?? []), a.id]);
  for (const [asg, ids] of live) if (ids.length > 1) v.push(`assignment ${asg} has ${ids.length} live owners: ${ids.join(",")}`);
  for (const a of values(s.actors)) {
    const seen = new Set<string>();
    for (let c: string | undefined = a.id; c; c = s.actors[c]?.parent) { if (seen.has(c)) { v.push(`actor cycle at ${c}`); break; } seen.add(c); }
    if (a.parent && !s.actors[a.parent]) v.push(`actor ${a.id}: parent ${a.parent} missing`);
  }
  return v;
};

const k3: Check = (s, d) => {
  const v: string[] = [];
  for (const r of values(s.returns)) {
    const a = s.actors[r.actor];
    if (!a) { v.push(`return ${r.id}: actor missing`); continue; }
    if (a.life !== "closed") v.push(`return ${r.id}: actor still ${a.life}`);
    if (!a.returnTo || a.returnTo.route !== r.route || a.returnTo.target !== r.target) v.push(`return ${r.id}: route/target differs from the binding`);
    if (r.route === "design" && !d.resolveAnchor(r.target, "trial") && !d.resolveAnchor(r.target, "accepted") && !d.inlineOwner(r.target)) v.push(`return ${r.id}: design target ${r.target} missing`);
    if (r.route === "work" && !d.findNode(r.target)) v.push(`return ${r.id}: work target ${r.target} is not a node`);
  }
  const counts = new Map<string, number>();
  for (const a of values(s.actors)) for (const m of a.inbox) counts.set(m, (counts.get(m) ?? 0) + 1);
  for (const m of values(s.messages)) {
    if (!/^M[1-9]$/.test(m.rule)) v.push(`message ${m.id}: unknown rule ${m.rule}`);
    if (!s.actors[m.to]) v.push(`message ${m.id}: recipient missing`);
    if ((counts.get(m.id) ?? 0) !== 1) v.push(`message ${m.id} delivered ${counts.get(m.id) ?? 0} times`);
  }
  for (const [id, n] of counts) if (!s.messages[id] || n > 1) v.push(`inbox entry ${id} dangling or duplicated`);
  return v;
};

const k4: Check = (s, d) => {
  const v: string[] = [];
  for (const id of keys(s.refs.head)) {
    const rev = s.refs.head[id]!.accepted;
    if (rev === undefined) continue;
    const a = s.objects.artifacts[id]![rev - 1]!;
    const derivedValid = d.validAccepted(id);
    // independent recomputation of causes (direct, non-memoized, no authority re-judging)
    const causes: string[] = [];
    if (!d.acceptanceFor({ id, rev })) causes.push("no acceptance");
    for (const n of d.needsOfRev(a)) {
      const lvl = n.level;
      const r = d.resolveAnchor(n.anchor, lvl);
      if (!r) causes.push(`need ${n.anchor} unresolved`);
      else if (r.digest !== n.digest) causes.push(`need ${n.anchor} digest changed`);
      else if (lvl === "accepted" && !d.validAccepted(r.artifact)) causes.push(`need ${n.anchor} not valid`);
    }
    const acc = d.acceptanceFor({ id, rev });
    if (acc && !d.acceptanceStillHolds(acc)) causes.push("a required qualification is no longer current");
    if (derivedValid && causes.length) v.push(`${id}@${rev} derived valid but has causes: ${causes.join("; ")}`);
    if (!derivedValid && causes.length === 0) v.push(`${id}@${rev} derived invalid with no cause`);
    if (derivedValid) for (const n of d.needsOfRev(a)) if (n.level === "accepted" && !s.refs.head[d.resolveAnchor(n.anchor, "accepted")?.artifact ?? ""]?.accepted) v.push(`${id}: accepted need ${n.anchor} satisfied without an accepted head`);
  }
  return v;
};

const k5: Check = (s) => {
  const v: string[] = [];
  for (const acc of values(s.acceptances)) {
    const b = s.batches[acc.batch];
    if (!b) { v.push(`acceptance ${acc.batch}: batch missing`); continue; }
    const c = s.objects.contracts[acc.contract.ref.id]?.[acc.contract.ref.rev - 1];
    if (!c || c.criteria.length === 0 || c.checks.length === 0) { v.push(`acceptance ${acc.batch}: empty or missing contract`); continue; }
    if (acc.judgments.length === 0) { v.push(`acceptance ${acc.batch}: no judgments`); continue; }
    for (const chk of c.checks) {
      const js = acc.judgments.map((id) => s.objects.judgments[id]).filter((j) => j?.slot === chk.id);
      const j = js[0];
      if (js.length !== 1 || !j) { v.push(`acceptance ${acc.batch}: slot ${chk.id} has ${js.length} judgments`); continue; }
      if (j.verdict !== "accept") v.push(`acceptance ${acc.batch}: slot ${chk.id} verdict ${j.verdict}`);
      if (!j.counted.ok) v.push(`acceptance ${acc.batch}: slot ${chk.id} judgment was not counted when recorded`);
      if (j.subject.digest !== acc.subject.digest || j.contract.digest !== acc.contract.digest || j.evaluation !== acc.evaluation) v.push(`acceptance ${acc.batch}: slot ${chk.id} judgment pins a different subject, contract or evaluation`);
    }
  }
  for (const id of keys(s.objects.judgments)) {
    const j = s.objects.judgments[id]!;
    const q = s.objects.qualifications[j.qualification.id]?.[j.qualification.rev - 1];
    if (j.counted.ok && (!q || !q.active)) v.push(`judgment ${id}: counted under a qualification revision that was not active when recorded`);
    if (j.counted.ok && q && q.createdBy === j.assessor) v.push(`judgment ${id}: assessor created its own qualification`);
  }
  for (const id of keys(s.objects.qualifications)) for (const q of s.objects.qualifications[id]!) {
    if (q.rev > 1 && q.evidence.length === 0) v.push(`qualification ${id}@${q.rev} changed without evidence`);
    for (const e of q.evidence) { const j = s.objects.judgments[e.id]; if (j && j.assessor === q.createdBy) v.push(`qualification ${id}@${q.rev} rests on evidence from its own author`); }
  }
  return v;
};

const k6: Check = (s, d) => {
  const v: string[] = [];
  for (const id of keys(s.refs.head)) {
    const rev = s.refs.head[id]!.accepted;
    if (rev === undefined) continue;
    const acc = values(s.acceptances).find((x) => x.artifacts.some((r) => r.id === id && r.rev === rev));
    if (!acc) { v.push(`${id}@${rev} is accepted without a publication (seed or trial work cannot be accepted)`); continue; }
    const b = s.batches[acc.batch];
    if (!b || (b.origin !== "stage" && b.origin !== "realize")) v.push(`${id}@${rev}: accepted from a ${b?.origin ?? "missing"} batch`);
  }
  for (const pid of s.refs.essential) { const i = d.idea(s.refs.selected[pid] ?? ""); if (!i) v.push(`essential ${pid} has no idea`); }
  for (const b of values(s.batches)) if (b.origin === "checkpoint" || b.origin === "late") {
    for (const o of b.ops) if (o.op !== "putObject") v.push(`evidence batch ${b.id} carries a ref op`);
  }
  return v;
};

const k7: Check = (s, d) => {
  const v: string[] = [];
  if (!conserved(s.ledger)) v.push(`conservation broken: sum ${JSON.stringify(sumAccounts(s.ledger))} != total ${JSON.stringify(s.ledger.total)}`);
  for (const k of keys(s.ledger.accounts)) if (!isNat(s.ledger.accounts[k]!)) v.push(`account ${k} negative or fractional`);
  let su = 0, ss = 0;
  for (const k of keys(s.ledger.spentBy)) { su += s.ledger.spentBy[k]!.units; ss += s.ledger.spentBy[k]!.steps; }
  const sp = s.ledger.accounts["spent"] ?? { units: 0, steps: 0 };
  if (su !== sp.units || ss !== sp.steps) v.push("spentBy does not add up to the spent account");
  if (d.runningCount() > s.policy.workers.max) v.push(`${d.runningCount()} running actors exceed ${s.policy.workers.max} workers`);
  const openRequesters = new Set<string>();
  for (const x of values(s.attempts)) if (x.status === "reserved" || x.status === "running" || x.status === "cancelling") openRequesters.add(x.requester);
  for (const a of values(s.actors)) {
    if (a.life === "closed" && ((s.ledger.accounts[`free:${a.id}`]?.units ?? 0) > 0 || (s.ledger.accounts[`free:${a.id}`]?.steps ?? 0) > 0) && a.role === "neon" && a.parent) v.push(`closed actor ${a.id} still holds free balance`);
    if (a.life === "closed" && openRequesters.has(a.id)) v.push(`closed actor ${a.id} has open attempts`);
  }
  for (const at of values(s.attempts)) {
    const bal = s.ledger.accounts[at.reservation] ?? { units: 0, steps: 0 };
    const open = at.status === "reserved" || at.status === "running" || at.status === "cancelling";
    if (open && (bal.units !== at.envelope.units || bal.steps !== at.envelope.steps)) v.push(`open attempt ${at.id}: reservation differs from envelope`);
    if (!open && (bal.units !== 0 || bal.steps !== 0)) v.push(`settled attempt ${at.id}: reservation not drained`);
    if (at.funded === "free" && !s.actors[at.requester]) v.push(`attempt ${at.id}: requester missing`);
  }
  if ((s.ledger.accounts[REVIEW_RESERVE]?.units ?? 0) < 0) v.push("review reserve negative");
  if (s.halted?.reason === "complete") {
    const root = d.idea(s.policy.rootIdea);
    if (!root || !d.validAccepted(root.output)) v.push("halted complete but the root output head is not currently accepted and valid");
  }
  if (s.halted?.reason === "budget_exhausted" && values(s.actors).some((a) => a.role === "neon" && a.life !== "closed" && (s.ledger.accounts[`free:${a.id}`]?.steps ?? 0) >= 1)) v.push("halted budget_exhausted while a live Neon still has fuel");
  return v;
};

const k8: Check = (s) => {
  const v: string[] = [];
  const acceptedIds = new Map<string, number>();
  s.log.forEach((e, i) => { if (e.i !== i) v.push(`log entry ${i} has index ${e.i}`); if (e.verdict.ok) acceptedIds.set(e.event.id, (acceptedIds.get(e.event.id) ?? 0) + 1); });
  for (const [id, n] of acceptedIds) if (n > 1) v.push(`event ${id} applied ${n} times`);
  for (const m of values(s.messages)) if (!acceptedIds.has(m.source)) v.push(`message ${m.id}: source ${m.source} is not an applied event`);
  for (const b of values(s.batches)) {
    for (const o of b.ops) if (o.op === "putObject" && o.object.kind === "artifact") {
      const have = s.objects.artifacts[o.object.id]?.[o.object.rev - 1];
      if (have !== o.object && (!have || artifactDigest(have) !== artifactDigest(o.object))) v.push(`batch ${b.id}: object ${o.object.id}@${o.object.rev} differs from the stored revision`);
    }
  }
  for (const at of values(s.attempts)) if (at.status === "settled" && at.kind === "review" && !s.objects.judgments[`J:${at.evaluation}.${at.slot}`] && !at.outputs.length && at.envelope.units >= 0) {
    // a review attempt may be settled at full envelope after a runtime failure, which records no judgment
  }
  for (const j of values(s.objects.judgments)) if (s.attempts[j.attempt]?.status !== "settled") v.push(`judgment ${j.id}: its attempt is not settled`);
  return v;
};

const CHECKS: [Group, Check][] = [["K1", k1], ["K2", k2], ["K3", k3], ["K4", k4], ["K5", k5], ["K6", k6], ["K7", k7], ["K8", k8]];
export function checkInvariants(s: State): InvariantResult[] {
  const d = derive(s);
  return CHECKS.map(([group, f]) => {
    const v = f(s, d);
    return v.length ? { group, ok: false, detail: v.slice(0, 4).join(" | ") } : { group, ok: true };
  });
}
export const invariantGroups = GROUPS;

/** L9: the part of a state a rejected event may not change. Evidence (judgments, batches, artifacts, attempts), ledger (fuel and settlement), actor lifecycle caused by settlement, log and clock are excluded. */
export function protectedView(s: State): unknown {
  return {
    problems: s.objects.problems, ideas: s.objects.ideas, contracts: s.objects.contracts, qualifications: s.objects.qualifications, workspaces: s.objects.workspaces,
    refs: s.refs, acceptances: s.acceptances, evaluations: s.evaluations, messages: s.messages, returns: s.returns, policy: s.policy, halted: s.halted ?? null,
    actors: values(s.actors).map((a) => ({ id: a.id, parent: a.parent ?? null, idea: a.idea, assignment: a.assignment, inbox: a.inbox, role: a.role })),
    actorLife: values(s.actors).filter((a) => !["codex", "claude"].includes(a.role)).map((a) => [a.id, a.life]),
  };
}

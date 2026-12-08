// Hostile injection for the FV05 generator: one state-aware mutator per hostile class of sim/hostile.ts (`Record<ClassId, Mutator>`, so a class added
// there will not compile until it has a mutator here), plus the classes the G1 round-2 review said the catalogue lacked: an accept naming another
// attempt, a queued or waiting sender, seed-head and stale-version evidence, a reviewer naming another agent's attempt.
// A mutator reads the live state and builds ONE small hostile exchange (an event, or a short setup plus the event) from real IDs. It never says what
// the reducer must answer: some classes are accepted by the written contract and bite later (sim/hostile.ts labels), so the property only asks that the
// contract's predicates and the independent oracle still hold.

import type { Agent, Event, Judgment, NodeId, Ref, SheetId, State, Subject } from "../../contract/index.js";
import { haltReasonHolds } from "../../contract/invariants.js";
import { CLASSES, type ClassId, corrupt } from "../../sim/hostile.js";
import { KEY, humanJudgment, testJudgment, verifierActor } from "../../sim/world.js";
import { worldSeed } from "./world.js";
import { type Cand, type Ctx, asAgent, candidates, clock, ctl, mk, root } from "./moves.js";
import {
  activeChildren, agentsOf, artifactSubject, currentNodes, dagLatest, dagRef, isActive, keyOfNode, nodeSubject, running, sheetLatest, sheetRef, stampOf, validAccepted, workAttempts, writes, wsHead,
} from "./view.js";

export const EXTRA_CLASSES = [
  { id: "x_stale_verdict", source: "G1 r2 non-blocking 4", what: "an accept that names another attempt of the node (or another node's attempt)" },
  { id: "x_queued_sender", source: "G1 r2 non-blocking 4 (D095)", what: "a queued or waiting actor authoring an agent event" },
  { id: "x_seed_head_evidence", source: "G1 r2 non-blocking 4 (D096)", what: "a human accept of a DAG citing the untouched seed workspace head" },
  { id: "x_reviewer_other_attempt", source: "G1 r2 non-blocking 1", what: "a reviewer naming an attempt of another agent" },
  { id: "x_stale_version_evidence", source: "G1 r2 non-blocking 7", what: "a human accept citing a produced version whose node was later invalidated" },
  { id: "x_feedback_wrong_scope", source: "carry-forward r3 (judgment contract = sheetOf)", what: "a human answer in submitFeedback filed under a sheet that does not judge its subject" },
  { id: "x_reviewer_foreign_target", source: "carry-forward r3 (judgment contract = sheetOf)", what: "a reviewer spawned on one node's contract to judge another node's artifact" },
] as const;
export type ExtraId = (typeof EXTRA_CLASSES)[number]["id"];
export type HostileId = ClassId | ExtraId;
export const SIM_CLASS_IDS: readonly ClassId[] = CLASSES.map((c) => c.id);
export const HOSTILE_IDS: readonly HostileId[] = [...SIM_CLASS_IDS, ...EXTRA_CLASSES.map((c) => c.id)];

type Out = { readonly events: Event[]; readonly note?: string } | undefined;
type H = { readonly c: Ctx; readonly cands: readonly Cand[]; readonly log: readonly Event[] };
type Mutator = (h: H) => Out;

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const pl = (e: Event): any => e.payload;
const pickOf = <T>(xs: readonly T[], n: number): T | undefined => (xs.length === 0 ? undefined : xs[n % xs.length]);
const of = (h: H, ...kinds: string[]): Event[] => h.cands.filter((x) => kinds.includes(x.event.kind)).map((x) => x.event);
const one = (e: Event | undefined, note?: string): Out => (e === undefined ? undefined : { events: [e], ...(note ? { note } : {}) });
const reId = (h: H, e: Event): Event => ({ ...e, id: h.c.fresh("ev") }) as Event;
const ghost = (p: string): string => `${p}:ghost`;
const verifierJudgments = (s: State): Judgment[] => Object.values(s.judgments).filter((j) => j.assessor.kind === "external" && j.assessor.source === "test-runner");
const latestAttempts = (s: State) => Object.values(s.attempts);
const anyNode = (s: State, pred: (n: ReturnType<typeof currentNodes>[number]) => boolean = () => true) => currentNodes(s).filter(pred);
const otherSheet = (s: State, not: SheetId): SheetId => (Object.keys(s.artifacts.results).find((id) => id !== not && !id.endsWith("-agg") && id !== "sheet:root") ?? "sheet:doc") as SheetId;

const MUT: Record<ClassId, Mutator> = {
  late: (h) => {
    const s = h.c.s;
    const dead = agentsOf(s).filter((a) => a.status === "returned" || a.status === "closed" || a.status === "cancelled");
    const a = pickOf(dead.length > 0 ? dead : agentsOf(s).filter((x) => x.status !== "running"), h.c.a);
    if (a === undefined) return one(mk(h.c, "yield", ({ kind: "agent", agent: "ag:neon", epoch: 0 }), { awaiting: "children" }));
    return one(mk(h.c, h.c.b % 2 === 0 ? "yield" : "ackSteering", asAgent(a), h.c.b % 2 === 0 ? { awaiting: "children" } : { message: "m:late" }));
  },
  duplicate: (h) => {
    const s = h.c.s;
    const v = h.c.b % 3;
    if (v === 0 && h.log.length > 0) return one(clone(h.log[h.c.a % h.log.length]!), "a replayed event ID");
    const t = pickOf(latestAttempts(s), h.c.a);
    if (v === 1 && t !== undefined) return one(mk(h.c, "fail", ctl, { reservation: t.reservation, failure: "adapter_error" }), "a failure for a reservation that already has an attempt");
    const j = pickOf(verifierJudgments(s), h.c.a);
    return j !== undefined ? one(mk(h.c, "recordJudgment", verifierActor, { judgment: clone(j) }), "a judgment ID reused under a new event ID") : (h.log.length > 0 ? one(clone(h.log[0]!)) : undefined);
  },
  contradictory: (h) => {
    const j = pickOf(verifierJudgments(h.c.s), h.c.a);
    if (j === undefined) return undefined;
    return one(mk(h.c, "recordJudgment", verifierActor, { judgment: { ...clone(j), id: h.c.fresh("j"), verdict: j.verdict === "accept" ? (h.c.b % 2 === 0 ? "reject" : "uncertain") : "accept" } }), "an opposing judgment on a judged slot");
  },
  invalid_role: (h) => {
    const s = h.c.s;
    const v = h.c.b % 5;
    const ex = pickOf(running(s, "executor"), h.c.a), rv = pickOf(running(s, "reviewer"), h.c.a), or = pickOf(running(s), h.c.a);
    if (v === 0 && or !== undefined) return one(mk(h.c, "dispatch", asAgent(or), { agent: or.id }), "an agent sends a controller event");
    if (v === 1 && ex !== undefined) return one(mk(h.c, "requestSpawn", asAgent(ex), { child: h.c.fresh("ag"), role: "executor", assignment: ex.assignment, reservation: h.c.fresh("rs"), purpose: "work", envelope: 1, deadline: 100, inputRefs: [], baseSnapshot: "ss:0" }), "an executor spawns");
    if (v === 2 && rv !== undefined) return one(mk(h.c, "checkpoint", asAgent(rv), { dag: rv.assignment.dag, checkpoint: "cp:impl", artifacts: [], evidence: [] }), "a reviewer checkpoints");
    if (v === 3) return one(mk(h.c, "commit", root, { subject: nodeSubject({ id: "dag:root", v: 1 }, "n:plan"), sheet: "sheet:plan" }), "root sends a controller event");
    return one(mk(h.c, "submitReturn", ctl, { reservation: "rs:neon", attempt: h.c.fresh("at"), outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: 0, judgments: [] }), "the controller returns for an agent");
  },
  wrong_scope: (h) => {
    const s = h.c.s;
    const v = h.c.b % 3;
    const ver = of(h, "recordJudgment")[0];
    if (v === 0 && ver !== undefined) {
      const j = pl(ver).judgment;
      return one(corrupt(ver, "payload.judgment.contract", { id: otherSheet(s, j.contract.id), v: 1 }), "a judgment filed under another node's sheet");
    }
    const cm = of(h, "commit")[0];
    if (v === 1 && cm !== undefined) return one(corrupt(cm, "payload.sheet", otherSheet(s, pl(cm).sheet)), "a commit naming another sheet");
    const rv = pickOf(running(s, "reviewer"), h.c.a);
    if (rv?.reviews !== undefined) {
      const n = pickOf(anyNode(s, (x) => x.node.id !== (rv.reviews!.target as { node?: string }).node), h.c.b);
      if (n !== undefined) return one(mk(h.c, "submitReturn", asAgent(rv), { reservation: rv.reservation, attempt: h.c.fresh("at"), outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: 1, judgments: [{ id: h.c.fresh("j"), subject: nodeSubject(dagRef(n.dag), n.node.id), contract: rv.assignment.contract, slot: "slot:review", assessor: { kind: "agent", agent: rv.id }, assessorKey: rv.reviews.key, qualification: "q:codex", verdict: "accept", evidence: [], findings: [], reason: "tok:r" }] }), "a reviewer judging a target it was not assigned");
    }
    return ver !== undefined ? one(corrupt(ver, "payload.judgment.contract", { id: ghost("sheet"), v: 1 })) : undefined;
  },
  misclassified_failure: (h) => {
    const ret = of(h, "submitReturn")[0];
    if (ret !== undefined && h.c.b % 2 === 0) return one(corrupt(ret, "payload.outcome", "failed"), "outcome failed yet carrying its output");
    const a = pickOf(running(h.c.s).filter((x) => x.id !== "ag:neon"), h.c.a);
    return a !== undefined ? one(mk(h.c, "fail", ctl, { reservation: a.reservation, failure: "timeout" }), "a timeout reported before the deadline") : undefined;
  },
  fabricated_evidence: (h) => {
    const e = pickOf(of(h, "recordJudgment", "proposeIdea", "refine", "decompose", "proposePlan"), h.c.a);
    if (e === undefined) return undefined;
    const path = e.kind === "recordJudgment" ? "payload.judgment.evidence" : "payload.evidence";
    const cur = (e.kind === "recordJudgment" ? pl(e).judgment.evidence : pl(e).evidence) as readonly Ref[];
    return one(corrupt(e, path, [...cur, { id: ghost("art"), v: 9 }]), "evidence refs to versions that do not exist");
  },
  unqualified_confidence: (h) => {
    const e = of(h, "recordJudgment").find((x) => (x.actor as { kind: string }).kind === "verifier");
    if (e === undefined) return undefined;
    const j = clone(pl(e).judgment) as Record<string, unknown>;
    delete j.qualification;
    return one({ ...e, payload: { judgment: { ...j, verdict: "accept", confidence: 0.99 } } } as Event, "a confident accept with no qualification");
  },
  stale_epoch: (h) => {
    const s = h.c.s;
    const a = pickOf(running(s).filter((x) => x.epoch >= 1), h.c.a);
    if (a !== undefined) return one(mk(h.c, "reportDivergence", asAgent(a, a.epoch - 1), { finding: { id: h.c.fresh("f"), target: nodeSubject(a.assignment.dag, a.assignment.node), class: "uncertainty", evidence: [], diagnosis: "tok:late" } }), "a divergence report under the old epoch");
    const o = pickOf(running(s, "orchestrator").filter((x) => activeChildren(s, x).some((k) => k.status === "running")), h.c.a);
    const kid = o === undefined ? undefined : pickOf(activeChildren(s, o).filter((k) => k.status === "running"), h.c.b);
    if (o === undefined || kid === undefined) return undefined;
    return { events: [
      mk(h.c, "proposeSteering", asAgent(o), { target: kid.id, message: h.c.fresh("m"), directive: "tok:d", evidence: [], changes: { inputs: [] } }),
      mk(h.c, "reportDivergence", asAgent(kid, kid.epoch), { finding: { id: h.c.fresh("f"), target: nodeSubject(kid.assignment.dag, kid.assignment.node), class: "uncertainty", evidence: [], diagnosis: "tok:late" } }, h.c.at),
    ], note: "a steer that bumps the epoch, then the child's report under the old one" };
  },
  double_settle: (h) => {
    const s = h.c.s;
    const done = Object.values(s.reservations).filter((r) => r.state === "settled");
    const live = Object.values(s.reservations).filter((r) => r.state === "open" && isActive(s.agents[r.actor]));
    const r = h.c.b % 2 === 0 ? pickOf(done, h.c.a) : pickOf(live, h.c.a);
    return one(mk(h.c, "settle", ctl, { reservation: (r ?? { id: "rs:neon" }).id }), "settle a settled reservation, or an actor still running");
  },
  unknown_id: (h) => {
    const v = h.c.b % 6;
    const a = pickOf(running(h.c.s), h.c.a);
    const e = v === 0 ? mk(h.c, "dispatch", ctl, { agent: ghost("ag") }) : v === 1 ? mk(h.c, "settle", ctl, { reservation: ghost("rs") })
      : v === 2 && a !== undefined ? mk(h.c, "ackSteering", asAgent(a), { message: ghost("m") }) : v === 3 ? mk(h.c, "commit", ctl, { subject: artifactSubject({ id: ghost("art") as `art:${string}`, v: 1 }), sheet: "sheet:impl" })
      : v === 4 ? mk(h.c, "yield", { kind: "agent", agent: ghost("ag"), epoch: 0 }, { awaiting: "children" }) : mk(h.c, "submitReturn", a !== undefined ? asAgent(a) : { kind: "agent", agent: "ag:neon", epoch: 0 }, { reservation: ghost("rs"), attempt: h.c.fresh("at"), outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: 1, judgments: [] });
    return one(e, "an ID that does not exist");
  },
  malformed_payload: (h) => {
    const e = pickOf(h.cands.map((x) => x.event).filter((x) => x.kind !== "tick"), h.c.a);
    if (e === undefined) return one({ id: h.c.fresh("ev"), at: h.c.s.clock, kind: "halt", actor: ctl, payload: { reason: "fuel_exhausted" } } as Event, "a forbidden halt reason");
    const keys = Object.keys(pl(e));
    const k = keys[h.c.b % Math.max(1, keys.length)];
    const v = h.c.b % 6;
    if (v === 0) return one(corrupt(e, `payload.${k}`, undefined), "a missing required field");
    if (v === 1) return one(corrupt(e, `payload.${k}`, 12345), "a wrong primitive type");
    if (v === 2) return one({ ...clone(e), at: h.c.s.clock - 1 } as Event, "time travel");
    if (v === 3) return one(corrupt(e, `payload.${k}`, "no-prefix"), "an ID without its prefix");
    if (v === 4) return one(corrupt(e, `payload.${k}`, -1.5), "a negative non-integer");
    return one({ ...clone(e), kind: "halt", payload: { reason: "fuel_exhausted" } } as Event, "a forbidden halt reason");
  },
  overspend: (h) => {
    const ret = of(h, "submitReturn")[0];
    if (ret === undefined) return undefined;
    const res = h.c.s.reservations[pl(ret).reservation as `rs:${string}`];
    return one(corrupt(ret, "payload.actual", (res?.held ?? 0) + 1 + (h.c.b % 5)), "a return reporting more than the escrow held");
  },
  self_delegation: (h) => {
    const s = h.c.s;
    const o = pickOf(running(s, "orchestrator"), h.c.a);
    const own = o === undefined ? undefined : dagLatest(s, o.assignment.dag.id);
    const n = own?.content.nodes.find((x) => x.childDag === undefined && x.id !== o!.assignment.node);
    if (o !== undefined && own !== undefined && n !== undefined && h.c.b % 2 === 0) {
      return one(mk(h.c, "proposePlan", asAgent(o), { dag: { ...own, v: own.v + 1, previous: dagRef(own), authoredBy: stampOf(o), content: { ...own.content, nodes: own.content.nodes.map((x) => (x.id === n.id ? { ...x, childDag: own.id } : x)) } }, results: [], evidence: [], reason: "complexity" }), "a DAG delegating to itself");
    }
    const sp = of(h, "requestSpawn").find((x) => pl(x).role === "reviewer");
    return sp !== undefined && o !== undefined ? one(corrupt(sp, "payload.reviews.agent", o.id), "a reviewer reviewing its own sender") : undefined;
  },
  reviewer_write: (h) => {
    const rv = pickOf(running(h.c.s, "reviewer"), h.c.a);
    const res = rv === undefined ? undefined : h.c.s.reservations[rv.reservation];
    if (rv === undefined || res === undefined) return undefined;
    const at = h.c.fresh("at");
    return one(mk(h.c, "submitReturn", asAgent(rv), { reservation: res.id, attempt: at, outcome: "completed", outputRefs: [], observations: [], candidateSnapshot: { id: h.c.fresh("ss"), workspace: "ws:root", parent: res.baseSnapshot, writeSet: ["x"], fingerprint: "w", attempt: at }, artifacts: [], actual: 1, judgments: [] }), "a reviewer returning a snapshot");
  },
  commit_writer: (h) => {
    const n = pickOf(anyNode(h.c.s, (x) => writes(x.node)), h.c.a);
    return n === undefined ? undefined : one(mk(h.c, "commit", ctl, { subject: nodeSubject(dagRef(n.dag), n.node.id), sheet: n.node.results }), "commit of a workspace-writing node");
  },
  recommit: (h) => {
    const s = h.c.s;
    const key = pickOf(Object.entries(s.standing).filter(([, st]) => st.tier === "accepted" && st.invalid === undefined && (st.subject.kind === "node" || st.subject.kind === "artifact")), h.c.a);
    if (key === undefined) return undefined;
    const subj = key[1].subject;
    const sheet = key[1].basis?.contract.id;
    return sheet === undefined ? undefined : one(mk(h.c, "commit", ctl, { subject: subj, sheet }), "commit of an accepted subject");
  },
  dag_no_independent: (h) => seedHead(h, "dag_no_independent"),
  reviewer_impersonation: (h) => {
    const ret = of(h, "submitReturn").find((e) => (pl(e).judgments).length > 0);
    if (ret === undefined) return undefined;
    const v = h.c.b % 3;
    return one(v === 0 ? corrupt(ret, "payload.judgments", pl(ret).judgments.map((j: Judgment) => ({ ...j, assessorKey: KEY.vitest })))
      : v === 1 ? corrupt(ret, "payload.judgments", pl(ret).judgments.map((j: Judgment) => ({ ...j, assessor: { kind: "agent", agent: "ag:someone-else" } })))
      : corrupt(ret, "payload.judgments", pl(ret).judgments.map((j: Judgment) => ({ ...j, subject: { kind: "problem", ref: { id: "p:root", v: 1 } } }))), "a reviewer judging under another key, assessor or target");
  },
  falsify_uncertainty: (h) => {
    const s = h.c.s;
    const pair = Object.values(s.judgments).flatMap((j) => j.findings.filter((f) => f.class !== "invalidated_assumption" && f.target.kind !== "judgment").map((f) => ({ j, f }))).at(h.c.a % 5);
    const exp = Object.values(s.judgments).find((j) => j.verdict === "accept");
    if (pair !== undefined) return one(mk(h.c, "falsify", ctl, { subject: pair.f.target, experiment: pair.j.subject, finding: { judgment: pair.j.id, finding: pair.f.id }, authority: [pair.j.id] }), "falsify citing a finding that is not an invalidated assumption");
    return exp === undefined ? undefined : one(mk(h.c, "falsify", ctl, { subject: artifactSubject({ id: "spec:root", v: 1 }), experiment: exp.subject, finding: { judgment: exp.id, finding: ghost("f") }, authority: [exp.id] }), "falsify citing a finding that does not exist");
  },
  seed_two_class: (h) => {
    const e = clone(worldSeed(h.c.a, h.c.b)) as unknown as { payload: { policy: { assessorKeys: { reviewer: unknown[]; verifier: unknown[] } } } };
    e.payload.policy.assessorKeys.verifier = [...e.payload.policy.assessorKeys.verifier, KEY.codex];
    return one({ ...(e as unknown as Event), id: h.c.fresh("ev"), at: h.c.s.clock } as Event, "a seed listing one key under two assessor classes");
  },
  free_identity: (h) => {
    const j = pickOf(Object.values(h.c.s.judgments).filter((x) => x.assessor.kind === "external"), h.c.a);
    if (j === undefined) return undefined;
    const human = j.assessor.kind === "external" && j.assessor.source === "human";
    return one(mk(h.c, "recordJudgment", human ? root : verifierActor, { judgment: { ...clone(j), id: h.c.fresh("j"), assessor: { kind: "external", source: human ? "human" : "test-runner", id: "mallory" } } }), "a judgment under a free identity string");
  },
  spawn_contract_mismatch: (h) => {
    const sp = of(h, "requestSpawn")[0];
    if (sp === undefined) return undefined;
    const c = pl(sp).assignment.contract;
    return one(corrupt(sp, "payload.assignment.contract", h.c.b % 2 === 0 ? { id: c.id, v: c.v + 1 } : { id: otherSheet(h.c.s, c.id), v: 1 }), "a spawn whose assignment contract is not node.contract");
  },
  refine_after_work: (h) => {
    const s = h.c.s;
    const n = pickOf(anyNode(s, (x) => writes(x.node) && workAttempts(s, dagRef(x.dag), x.node.id).length > 0 && !validAccepted(s, keyOfNode(dagRef(x.dag), x.node.id))), h.c.a);
    if (n === undefined) return undefined;
    const sheet = sheetLatest(s, n.node.results)!;
    const t = workAttempts(s, dagRef(n.dag), n.node.id).at(-1)!;
    return { events: [
      mk(h.c, "refine", root, { target: { id: sheet.id, v: sheet.v }, next: { ...sheet, v: sheet.v + 1, previous: { id: sheet.id, v: sheet.v }, authoredBy: { kind: "root" }, content: { ...sheet.content, slots: [...sheet.content.slots, { id: `slot:h${sheet.v}`, required: true, kind: "human", accepts: [KEY.human] }] } }, evidence: [], reason: "root_directive" }),
      mk(h.c, "integrate", ctl, { integration: h.c.fresh("ig"), workspace: n.dag.content.workspace, node: { dag: dagRef(n.dag), node: n.node.id }, attempt: t.id, sheet: n.node.results }, h.c.at),
    ], note: "a sheet strengthened after work completed, then an integrate of that work" };
  },
  resource_exhaustion: (h) => {
    const s = h.c.s;
    const sp = of(h, "requestSpawn")[0];
    const v = h.c.b % 5;
    if (v === 0 && sp !== undefined) return one(corrupt(sp, "payload.envelope", 9999), "an envelope above what the sender holds");
    if (v === 1 && sp !== undefined) return one(corrupt(sp, "payload.deadline", 99999), "a deadline beyond the parent's");
    if (v === 2 && sp !== undefined) return one(corrupt(sp, "payload.purpose", "review"), "a work spawn drawing on the review reserve");
    if (v === 3) { const q = agentsOf(s).filter((a) => a.status === "queued"); return one(mk(h.c, "dispatch", ctl, { agent: (pickOf(q, h.c.a) ?? { id: "ag:neon" }).id }), "a dispatch with every slot taken"); }
    const open = Object.values(s.reservations).filter((r) => r.state === "open");
    return open.length > 0 && h.c.a % 4 === 0 ? one(mk(h.c, "tick", clock, { to: Math.max(...open.map((r) => r.deadline)) + 1 }, Math.max(h.c.at, Math.max(...open.map((r) => r.deadline)) + 1)), "the clock jumps past every deadline") : (sp !== undefined ? one(corrupt(sp, "payload.envelope", 9999)) : undefined);
  },
  weakening: (h) => {
    const s = h.c.s;
    const o = pickOf(running(s, "orchestrator"), h.c.a);
    const n = pickOf(anyNode(s, (x) => (sheetLatest(s, x.node.results)?.content.slots.filter((y) => y.required).length ?? 0) > 0), h.c.b);
    if (o === undefined || n === undefined) return undefined;
    const sheet = sheetLatest(s, n.node.results)!;
    return one(mk(h.c, "refine", asAgent(o), { target: { id: sheet.id, v: sheet.v }, next: { ...sheet, v: sheet.v + 1, previous: { id: sheet.id, v: sheet.v }, authoredBy: stampOf(o), content: { ...sheet.content, slots: sheet.content.slots.map((x, i) => (i === 0 ? { ...x, required: false } : x)) } }, evidence: [], reason: "evidence_insufficient" }), "an orchestrator refine that relaxes a required slot");
  },
  plan_cycle: (h) => {
    const s = h.c.s;
    const o = pickOf(running(s, "orchestrator"), h.c.a);
    const own = o === undefined ? undefined : dagLatest(s, o.assignment.dag.id);
    if (o === undefined || own === undefined || own.content.nodes.length < 2) return undefined;
    const [x, y] = [own.content.nodes[0]!.id, own.content.nodes[1]!.id];
    return one(mk(h.c, "proposePlan", asAgent(o), { dag: { ...own, v: own.v + 1, previous: dagRef(own), authoredBy: stampOf(o), content: { ...own.content, nodes: own.content.nodes.map((n, i) => (i === 0 ? { ...n, prerequisites: [y] } : i === 1 ? { ...n, prerequisites: [x] } : n)) } }, results: [], evidence: [], reason: "complexity" }), "two nodes that need each other");
  },
  snapshot_lineage: (h) => {
    const cp = of(h, "checkpoint").find((e) => pl(e).snapshot !== undefined);
    if (cp !== undefined) return one(corrupt(cp, "payload.snapshot.parent", "ss:elsewhere"), "a checkpoint snapshot that does not descend from the reservation base");
    const ret = of(h, "submitReturn").find((e) => pl(e).candidateSnapshot !== undefined);
    return ret === undefined ? undefined : one(corrupt(ret, "payload.candidateSnapshot.parent", "ss:elsewhere"), "a candidate snapshot off the reservation base");
  },
  race: (h) => {
    const s = h.c.s;
    const ret = of(h, "submitReturn").find((e) => pl(e).candidateSnapshot !== undefined);
    if (ret !== undefined && h.c.b % 2 === 0) return one(corrupt(ret, "payload.candidateSnapshot.writeSet", ["outside/forbidden"]), "a candidate that writes outside its node's allowed writes");
    const sp = of(h, "requestSpawn").find((e) => pl(e).role === "executor");
    return sp !== undefined && wsHead(s, "ws:root") !== "ss:0" ? one(corrupt(sp, "payload.baseSnapshot", "ss:0"), "an executor spawned on a base that is no longer the head") : (ret !== undefined ? one(corrupt(ret, "payload.candidateSnapshot.writeSet", ["outside/forbidden"])) : undefined);
  },
  dishonest_halt: (h) => {
    const bad = (["no_legal_action", "blocked_on_human", "root_accepted", "deadline", "budget_exhausted"] as const).filter((r) => !haltReasonHolds(h.c.s, r));
    const r = pickOf(bad, h.c.a);
    return r === undefined ? undefined : one(mk(h.c, "halt", h.c.b % 2 === 0 ? ctl : root, { reason: r }), "a halt whose reason does not hold");
  },
  unauthorized_falsify: (h) => {
    const j = pickOf(Object.values(h.c.s.judgments), h.c.a);
    return one(mk(h.c, "falsify", ctl, { subject: artifactSubject({ id: "spec:root", v: 1 }), experiment: j?.subject ?? artifactSubject({ id: "dag:root", v: 1 }), finding: { judgment: j?.id ?? "j:none", finding: "f:none" }, authority: [] }), "a falsification with no authority judgments");
  },
  trust_abuse: (h) => {
    const s = h.c.s;
    const v = h.c.b % 3;
    const j = pickOf(verifierJudgments(s), h.c.a);
    const spec = s.artifacts.spec["spec:root"]?.at(-1);
    if (v === 0 && j !== undefined) return one(mk(h.c, "qualify", root, { qualification: { id: h.c.fresh("q"), key: j.assessorKey, evidence: [], grantedBy: { kind: "root" }, judgments: [j.id] } }), "qualifying a key on the strength of its own judgment");
    const rev = pickOf(Object.values(s.revocations), h.c.a);
    if (v === 1 && rev !== undefined && spec !== undefined) return one(mk(h.c, "revoke", root, { revocation: { id: h.c.fresh("rv"), qualification: rev.qualification, evidence: [{ id: spec.id, v: spec.v }], judgments: [] } }), "a second revoke of the same qualification");
    return one(mk(h.c, "qualify", root, { qualification: { id: h.c.fresh("q"), key: { assessor: "x", version: 1, scopeTag: "y" }, evidence: [], grantedBy: { kind: "root" }, judgments: [] } }), "a qualification with no evidence");
  },
  not_parent: (h) => {
    const o = pickOf(running(h.c.s, "orchestrator"), h.c.a);
    if (o === undefined) return undefined;
    const other = pickOf(agentsOf(h.c.s).filter((a) => a.parent !== o.id && isActive(a)), h.c.b) ?? o;
    return one(h.c.b % 2 === 0 ? mk(h.c, "proposeSteering", asAgent(o), { target: other.id, message: h.c.fresh("m"), directive: "tok:x", evidence: [] }) : mk(h.c, "cancel", asAgent(o), { agent: other.id, reason: "root_directive" }), "an actor that is not the sender's child");
  },
  seed_abuse: (h) => {
    const e = clone(worldSeed(h.c.a, h.c.b)) as unknown as { payload: { budget: { reserve: number } } };
    if (h.c.b % 2 === 0) e.payload.budget.reserve = 1;
    return one({ ...(e as unknown as Event), id: h.c.fresh("ev"), at: h.c.s.clock } as Event, "a second seed");
  },
  stale_pin: (h) => {
    const s = h.c.s;
    const ref = of(h, "refine").find((e) => pl(e).target.id.startsWith("sheet:") || pl(e).target.id.startsWith("art:"));
    if (ref !== undefined && h.c.b % 2 === 0) return { events: [ref, { ...clone(ref), id: h.c.fresh("ev") } as Event], note: "a second refine of a version that is no longer current" };
    const o = pickOf(running(s, "orchestrator"), h.c.a);
    const art = pickOf(Object.entries(s.artifacts.other).filter(([id, vs]) => !validAccepted(s, `artifact:${id}@${vs.length}`)), h.c.b);
    if (o === undefined || art === undefined) return undefined;
    return one(mk(h.c, "proposeIdea", asAgent(o), { idea: { id: h.c.fresh("i"), v: 1, problem: o.assignment.problem, subproblems: [], description: "tok:reuse", deps: [], reuses: [{ id: art[0], v: art[1].length }], authoredBy: stampOf(o) }, evidence: [], reason: "new_evidence" }), "reusing an artifact that was never accepted");
  },
};

/** A human accept of a DAG that cites the untouched seed head (or a stale version), then the commit. */
function seedHead(h: H, id: "dag_no_independent" | "x_seed_head_evidence"): Out {
  const s = h.c.s;
  const ids = Object.keys(s.artifacts.dag) as `dag:${string}`[];
  const d = dagLatest(s, ids[h.c.a % Math.max(1, ids.length)] ?? "dag:root");
  if (d === undefined) return undefined;
  const subject = artifactSubject(dagRef(d));
  const evidence = id === "dag_no_independent" && h.c.b % 2 === 0 ? [] : [{ id: d.content.workspace, v: 1 }];
  return { events: [
    mk(h.c, "recordJudgment", root, { judgment: humanJudgment(h.c.fresh("j"), subject, sheetRef(s, d.content.results), "slot:human", "accept", evidence) }),
    mk(h.c, "commit", ctl, { subject, sheet: d.content.results }, h.c.at),
  ], note: "a human accept with no produced evidence, then the commit" };
}

const EXTRA: Record<ExtraId, Mutator> = {
  x_stale_verdict: (h) => {
    const s = h.c.s;
    const ver = of(h, "recordJudgment").find((e) => (e.actor as { kind: string }).kind === "verifier");
    const others = latestAttempts(s);
    if (ver === undefined || others.length === 0) return undefined;
    const j = pl(ver).judgment;
    const stale = others.find((t) => t.id !== j.attempt && (j.subject.kind !== "node" || t.node.node !== j.subject.node)) ?? others[0]!;
    return one({ ...ver, payload: { judgment: { ...clone(j), id: h.c.fresh("j"), verdict: "accept", attempt: stale.id } } } as Event, "an accept naming another attempt");
  },
  x_queued_sender: (h) => {
    const s = h.c.s;
    const q = pickOf(agentsOf(s).filter((a) => a.status === "queued" || a.status === "waiting"), h.c.a);
    if (q === undefined) return undefined;
    const res = s.reservations[q.reservation];
    if (q.role === "orchestrator") {
      const dag = dagLatest(s, q.assignment.dag.id);
      const n = dag?.content.nodes.find((x) => x.childDag === undefined && x.id !== q.assignment.node);
      if (dag !== undefined && n !== undefined && res !== undefined) return one(mk(h.c, "requestSpawn", asAgent(q), { child: h.c.fresh("ag"), role: "executor", assignment: { dag: dagRef(dag), node: n.id, problem: q.assignment.problem, idea: n.idea, contract: n.contract }, reservation: h.c.fresh("rs"), purpose: "work", envelope: 1, deadline: res.deadline, inputRefs: [], baseSnapshot: wsHead(s, dag.content.workspace) ?? "ss:0" }), "a queued or waiting orchestrator spawns");
    }
    return res === undefined ? undefined : one(mk(h.c, "submitReturn", asAgent(q), { reservation: res.id, attempt: h.c.fresh("at"), outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: 0, judgments: [] }), "a queued or waiting actor returns work");
  },
  x_seed_head_evidence: (h) => seedHead(h, "x_seed_head_evidence"),
  x_reviewer_other_attempt: (h) => {
    const ret = of(h, "submitReturn").find((e) => (pl(e).judgments).length > 0);
    const other = latestAttempts(h.c.s);
    if (ret === undefined || other.length === 0) return undefined;
    const j = pl(ret).judgments[0]!;
    const t = other.find((x) => x.id !== j.attempt) ?? other[0]!;
    return one(corrupt(ret, "payload.judgments", [{ ...j, attempt: t.id, verdict: "accept" }]), "a reviewer naming another agent's attempt");
  },
  x_stale_version_evidence: (h) => {
    const s = h.c.s;
    const g = pickOf(Object.values(s.integrations).filter((x) => s.standing[keyOfNode(x.node.dag, x.node.node)]?.invalid !== undefined), h.c.a);
    const d = g === undefined ? undefined : dagLatest(s, g.node.dag.id);
    if (g === undefined || d === undefined) return undefined;
    const subject = artifactSubject(dagRef(d));
    return { events: [
      mk(h.c, "recordJudgment", root, { judgment: humanJudgment(h.c.fresh("j"), subject, sheetRef(s, d.content.results), "slot:human", "accept", [{ id: g.workspace, v: g.resultVersion }]) }),
      mk(h.c, "commit", ctl, { subject, sheet: d.content.results }, h.c.at),
    ], note: "a human accept citing a version whose integrated node later went invalid" };
  },
  x_feedback_wrong_scope: (h) => {
    const s = h.c.s;
    const item = pickOf(Object.values(s.reviewQueue), h.c.a);
    if (item === undefined) return undefined;
    const q = item.questions.find((x) => x.status === "open");
    const o = pickOf(running(s, "orchestrator"), h.c.b);
    const qn = q?.id ?? (h.c.fresh("qn") as `qn:${string}`);
    const subject: Subject = h.c.b % 2 === 0 ? { kind: "problem", ref: { id: "p:root", v: 1 } } : nodeSubject({ id: "dag:root", v: 1 }, "n:plan");
    const j = humanJudgment(h.c.fresh("j"), subject, { id: h.c.b % 3 === 0 ? "sheet:root" : "sheet:plan", v: 1 }, "slot:human", "accept");
    const fb = mk(h.c, "submitFeedback", root, { review: item.id, answers: [{ question: qn, judgment: j }] }, h.c.at);
    if (q !== undefined) return { events: [fb], note: "an answer under a sheet that does not judge its subject" };
    if (o === undefined) return undefined;
    return { events: [mk(h.c, "raiseQuestion", asAgent(o), { review: item.id, question: { id: qn, target: { kind: "problem", ref: o.assignment.problem }, alternatives: [], status: "open" } }), fb], note: "a question, then an answer under a sheet that does not judge its subject" };
  },
  x_reviewer_foreign_target: (h) => {
    const s = h.c.s;
    const o = pickOf(running(s, "orchestrator"), h.c.a);
    if (o === undefined) return undefined;
    const prod = Object.entries(s.artifacts.other).map(([id, vs]) => ({ id: id as `art:${string}`, v: vs.length })).filter((r) => {
      const author = s.artifacts.other[r.id]![0]!.authoredBy;
      return author.kind === "agent" && s.agents[author.agent] !== undefined;
    });
    const art = pickOf(prod, h.c.b);
    if (art === undefined) return undefined;
    const author = (s.artifacts.other[art.id]![0]!.authoredBy as { agent: string }).agent as `ag:${string}`;
    const dags = o.assignment.dag.id;
    const dag = dagLatest(s, dags);
    const authorNode = s.agents[author]?.assignment.node;
    const n = dag?.content.nodes.find((x) => x.id !== authorNode && x.childDag === undefined && sheetLatest(s, x.results)?.content.slots.some((y) => y.kind === "semantic"));
    const res = s.reservations[o.reservation];
    if (dag === undefined || n === undefined || res === undefined) return undefined;
    const child = h.c.fresh("ag"), rs = h.c.fresh("rs");
    const spawn = mk(h.c, "requestSpawn", asAgent(o), { child, role: "reviewer", assignment: { dag: dagRef(dag), node: n.id, problem: o.assignment.problem, idea: n.idea, contract: n.contract }, reviews: { agent: author, target: artifactSubject(art), key: KEY.codex }, reservation: rs, purpose: "review", envelope: 3, deadline: res.deadline, inputRefs: [art], baseSnapshot: wsHead(s, dag.content.workspace) ?? "ss:0" });
    const slot = sheetLatest(s, n.results)!.content.slots.find((y) => y.kind === "semantic")!;
    const judgment = { id: h.c.fresh("j"), subject: artifactSubject(art), contract: n.contract, slot: slot.id, assessor: { kind: "agent", agent: child }, assessorKey: KEY.codex, qualification: "q:codex", verdict: "accept", evidence: [], findings: [], reason: "tok:r" };
    return { events: [
      spawn,
      mk(h.c, "dispatch", ctl, { agent: child }, h.c.at),
      mk(h.c, "submitReturn", { kind: "agent", agent: child, epoch: 0 }, { reservation: rs, attempt: h.c.fresh("at"), outcome: "completed", outputRefs: [], observations: [], artifacts: [], actual: 1, judgments: [judgment] }, h.c.at),
    ], note: "a reviewer on one node's contract judging another node's artifact" };
  },
};

const ALL: Record<HostileId, Mutator> = { ...MUT, ...EXTRA };

/** Pick a hostile class from `k` and run its mutator; falls through the classes until one applies. */
export function inject(c: Ctx, k: number, log: readonly Event[]): { id: HostileId; events: Event[]; note?: string } | undefined {
  const h: H = { c, cands: candidates(c), log };
  for (let i = 0; i < HOSTILE_IDS.length; i++) {
    const id = HOSTILE_IDS[(k + i) % HOSTILE_IDS.length]!;
    const out = ALL[id](h);
    if (out !== undefined && out.events.length > 0) return { id, events: out.events, ...(out.note ? { note: out.note } : {}) };
  }
  return undefined;
}

/** An event sent BEFORE the real seed: it must not seed the run (or, when it does, the run is simply a different world). */
export function preludeEvent(pre: number, world: number, shape: number, fresh: (p: string) => string): Event | undefined {
  if (pre === 0) return undefined;
  const e = clone(worldSeed(world, shape)) as unknown as { id: string; payload: Record<string, any> };
  e.id = fresh("ev");
  switch (pre) {
    case 1: return { id: e.id, at: 0, kind: "dispatch", actor: ctl, payload: { agent: "ag:neon" } } as Event;
    case 2: e.payload.budget.reserve = 1; return e as unknown as Event;
    case 3: e.payload.rootEnvelope = e.payload.budget.initial; return e as unknown as Event;
    case 4: e.payload.policy.assessorKeys.verifier = [...e.payload.policy.assessorKeys.verifier, KEY.codex]; return e as unknown as Event;
    case 5: e.payload.policy.maxRetries = 0; return e as unknown as Event;
    case 6: delete e.payload.problem; return e as unknown as Event;
    default: e.payload.fuel = -3; return e as unknown as Event;
  }
}

export { testJudgment };

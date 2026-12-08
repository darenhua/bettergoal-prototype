// FV06: replay TLC traces (formal/tla, dumped by scripts/fv06-tlc.ts) on the TypeScript reducer.
//
// Each trace is a sequence of TLA states. State i's `lastEv` names the one reducer event that step stands for
// (formal/tla/MAPPING.md). This script builds that event for the concrete world of scripts/fv06-world.ts, sends it to
// the reducer, and after every step checks:
//   1. the disposition is `accepted` (the model only takes legal steps);
//   2. the projection of the reducer state equals the TLA state (agents, reservations, budget, slots, standings,
//      workspace heads, attempts, revocation, halt);
//   3. the reducer's own state and transition clauses (tests/core-harness.ts stepViolations).
// A witness trace must agree at every step with zero violations. A mutant trace (one guard disabled in the model) is
// replayed on makeStep(new Set([guard])), where it must agree and the reducer must flag the clause TLC flagged; it is then
// replayed on the faithful `step`, where some event must be refused.
//
// Usage: npm run fv06:replay [-- <manifest>]   (default evidence/FV06/traces/manifest.json)
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Actor, AgentId, Event, EventKind, EventOf, GuardId, Judgment, Ref, SheetId, State, Step, Subject } from "../contract/index.js";
import { initialState, makeStep, step as faithful } from "../core/step.js";
import { stepViolations } from "../tests/core-harness.js";
import { KEY } from "../tests/scenarios/seed.js";
import { humanJudgment, testJudgment, verifierActor } from "../sim/world.js";
import { AGENTS, DAG, NODE, prefix, seed } from "./fv06-world.js";

type Tla = Record<string, unknown>;
type Entry = { name: string; kind: "witness" | "mutant" | "finding"; config: string; file: string; disabled: string[]; invariant?: string; clause?: string };
type Outcome = { name: string; kind: string; steps: number; agree: boolean; detail: string[]; flagged?: string[]; faithful?: string };

const CTL: Actor = { kind: "controller" };
const ROOT: Actor = { kind: "root" };
const A = (agent: AgentId, epoch: number): Actor => ({ kind: "agent", agent, epoch });

/** Config "resorch" (formal/tla ReviewOrch = TRUE): o2 is a review-purpose orchestrator with envelope 5, c1 has envelope 3. */
function useConfig(config: string): void {
  Object.assign(AGENTS, config === "resorch"
    ? { o2: { ...BASE_AGENTS["o2"]!, purpose: "review", env: 5 }, c1: { ...BASE_AGENTS["c1"]!, env: 3 } }
    : { o2: BASE_AGENTS["o2"]!, c1: BASE_AGENTS["c1"]! });
}
const BASE_AGENTS = { ...AGENTS };
const agentId = (x: string): AgentId => (x === "neon" ? "ag:neon" : AGENTS[x]!.id);
const resId = (x: string) => `rs:${x}` as `rs:${string}`;
const snapId = (s: string) => (s === "ss0" ? "ss:0" : `ss:${s}`) as `ss:${string}`;
const nodeKey = (n: keyof typeof NODE) => `node:${NODE[n].dag.id}@${NODE[n].dag.v}/${NODE[n].node}`;
const subjKey: Record<string, string> = { a: nodeKey("a"), b: nodeKey("b"), c: nodeKey("c"), d: nodeKey("d"), dagr: "artifact:dag:root@2", dagc: "artifact:dag:c@1" };
const nodeSubj = (n: keyof typeof NODE): Subject => ({ kind: "node", dag: NODE[n].dag, node: NODE[n].node });
const dagSubj = (d: keyof typeof DAG): Subject => ({ kind: "artifact", ref: DAG[d].ref });

class Driver {
  state: State = initialState();
  private n = 0;
  private j = 0;
  readonly violations: string[] = [];
  last = "accepted";
  constructor(private readonly step: Step) {}
  send<K extends EventKind>(kind: K, actor: Actor, payload: EventOf<K>["payload"]): string {
    const event = { id: `ev:fv06-${String(++this.n).padStart(3, "0")}`, at: this.n, kind, actor, payload } as unknown as Event;
    const prev = this.state;
    const result = this.step(prev, event);
    this.state = result.state;
    for (const v of stepViolations(prev, event, result)) this.violations.push(`${event.id} ${kind}: ${v.clause} ${v.at}`);
    const d = result.state.log.at(-1)!.disposition;
    this.last = d.kind === "rejected" ? d.rejection.reason : d.kind;
    return this.last;
  }
  jid(p: string) { return `j:${p}${++this.j}`; }
}

/** The reducer event a TLA step stands for (formal/tla/MAPPING.md). */
function toEvent(dr: Driver, ev: Tla): [EventKind, Actor, unknown] {
  const k = ev["kind"] as string;
  const x = ev["agent"] as string;
  const epochOf = (a: string) => dr.state.agents[agentId(a)]?.epoch ?? 0;
  switch (k) {
    case "requestSpawn": {
      const row = AGENTS[x]!, node = NODE[row.node];
      return ["requestSpawn", A(row.parent, epochOf(row.parent === "ag:neon" ? "neon" : "o2")), {
        child: row.id, role: row.role,
        assignment: { dag: node.dag, node: node.node, problem: { id: "p:root", v: 1 }, idea: { id: "i:root", v: 1 }, contract: { id: node.sheet, v: 1 } },
        ...(row.role === "reviewer" ? { reviews: { target: nodeSubj("a"), key: KEY.codex } } : {}),
        reservation: resId(x), purpose: row.purpose, envelope: row.env, deadline: 900, inputRefs: [], baseSnapshot: snapId(ev["base"] as string),
      }];
    }
    case "dispatch": return ["dispatch", CTL, { agent: agentId(x) }];
    case "yield": return ["yield", A(agentId(x), ev["ep"] as number), { awaiting: "children" }];
    case "submitReturn": {
      const row = AGENTS[x];
      const node = row ? NODE[row.node] : undefined;
      const snap = ev["snapshot"] === true && node?.ws !== undefined
        ? { candidateSnapshot: { id: snapId(x), workspace: node.ws, parent: snapId(ev["base"] as string), writeSet: node.writes, fingerprint: x, attempt: `at:${x}` } } : {};
      return ["submitReturn", A(agentId(x), ev["ep"] as number), {
        reservation: resId(x), attempt: `at:${x}`, outcome: ev["outcome"], outputRefs: [], observations: [], ...snap, artifacts: [], actual: ev["actual"], judgments: [],
      }];
    }
    case "fail": return ["fail", CTL, { reservation: resId(x), failure: "adapter_error" }];
    case "settle": return ["settle", CTL, { reservation: resId(x) }];
    case "cancel": return ["cancel", CTL, { agent: agentId(x), reason: "authorized_alternative" }];
    case "proposeSteering": return ["proposeSteering", A(agentId(ev["by"] as string), ev["byEp"] as number), {
      target: agentId(x), message: `m:steer-${x}`, directive: "tok:steer", evidence: [], changes: { inputs: [{ id: "p:root", v: 1 }] },
    }];
    case "ackSteering": return ["ackSteering", A(agentId(x), ev["ep"] as number), { message: `m:steer-${x}` }];
    case "recordJudgment": {
      const n = ev["node"] as keyof typeof NODE, at = ev["att"] as string, node = NODE[n];
      const contract = { id: node.sheet, v: 1 } as Ref<SheetId>;
      const attempt = at === "none" ? undefined : (`at:${at}` as const);
      const verdict = ev["verdict"] as Judgment["verdict"];
      return n === "b"
        ? ["recordJudgment", ROOT, { judgment: humanJudgment(dr.jid("h"), nodeSubj(n), contract, "slot:human", verdict, [], attempt) }]
        : ["recordJudgment", verifierActor, { judgment: testJudgment(dr.jid("v"), nodeSubj(n), contract, "slot:test", verdict, [], attempt) }];
    }
    case "judgeDag": {
      const d = ev["dag"] as keyof typeof DAG;
      const [w, v] = ev["cite"] as [string, number];
      return ["recordJudgment", ROOT, { judgment: humanJudgment(dr.jid("h"), dagSubj(d), { id: DAG[d].sheet, v: 1 }, "slot:human", "accept", [{ id: w === "c" ? "ws:c" : "ws:root", v }]) }];
    }
    case "integrate": {
      const n = ev["node"] as keyof typeof NODE, node = NODE[n];
      return ["integrate", CTL, { integration: `ig:${n}`, workspace: node.ws, node: { dag: node.dag, node: node.node }, attempt: `at:${ev["att"] as string}`, sheet: node.sheet }];
    }
    case "commit": {
      const s = ev["subject"] as string;
      return s === "d"
        ? ["commit", CTL, { subject: nodeSubj("d"), sheet: NODE.d.sheet }]
        : ["commit", CTL, { subject: dagSubj(s as keyof typeof DAG), sheet: DAG[s as keyof typeof DAG].sheet }];
    }
    case "revoke": return ["revoke", ROOT, { revocation: { id: "rv:vitest", qualification: "q:vitest", evidence: [{ id: "spec:root", v: 1 }], judgments: [] } }];
    case "halt": return ["halt", CTL, { reason: ev["reason"] }];
    default: throw new Error(`no reducer event for TLA action ${k}`);
  }
}

// ------------------------------------------------------------------ projection: reducer state -> TLA variables

const STATUS_NONE = "none";
function project(s: State, names: readonly string[]) {
  const ag: Record<string, unknown> = {}, res: Record<string, unknown> = {}, att: Record<string, unknown> = {};
  for (const x of names) {
    const a = s.agents[agentId(x)];
    ag[x] = a ? { st: a.status, ep: a.epoch, cr: a.cancelRequested } : { st: STATUS_NONE, ep: 0, cr: false };
    const r = s.reservations[resId(x)];
    res[x] = r ? { st: r.state, held: r.held, charged: r.charged, src: r.source } : { st: STATUS_NONE, held: 0, charged: 0, src: STATUS_NONE };
    const t = Object.values(s.attempts).find((y) => y.reservation === resId(x));
    att[x] = t ? { kind: t.outcome, disp: t.disposition, ep: t.epoch, actual: t.actual } : { kind: "none", disp: "none", ep: 0, actual: 0 };
  }
  const st: Record<string, unknown> = {};
  for (const [m, key] of Object.entries(subjKey)) {
    const g = s.standing[key];
    const inv = g?.invalid === undefined ? "none" : g.invalid.kind === "rejected" ? "rejected" : g.invalid.cause.kind === "revocation" ? "revocation" : g.invalid.cause.kind === "dependency" ? "dependency" : `other:${g.invalid.kind}/${g.invalid.cause.kind}`;
    const ig = g?.basis?.integration !== undefined ? s.integrations[g.basis.integration] : undefined;
    const bj = Object.values(g?.basis?.judgments ?? {})[0];
    const bjAtt = bj !== undefined ? s.judgments[bj]?.attempt : undefined;
    st[m] = { acc: g?.tier === "accepted", inv, batt: ig ? ig.attempt.slice(3) : "none", ig: ig !== undefined, bjAtt: bjAtt ? bjAtt.slice(3) : "none" };
  }
  const heads = Object.fromEntries((["root", "c"] as const).map((w) => {
    const vs = s.artifacts.workspace[`ws:${w}`]!;
    return [w, { versions: vs.length, head: vs.at(-1)!.content.head }];
  }));
  const mail: Record<string, unknown> = {}, steer: Record<string, unknown> = {};
  for (const x of names) {
    const box = s.mailboxes[agentId(x)] ?? [];
    mail[x] = box.some((m) => m.kind !== "steer" && !m.delivered);
    const st = box.find((m) => m.kind === "steer");
    steer[x] = st === undefined ? "none" : st.delivered ? "acked" : "pending";
  }
  return {
    ag, res, att, st, heads, mail, steer, holders: [...s.slots.holders].sort(),
    budget: { free: s.budget.free, reserve: s.budget.reserve, spent: s.budget.spent },
    revoked: Object.keys(s.revocations).length > 0, halted: s.halt ?? "none",
  };
}

function expected(t: Tla, names: readonly string[]) {
  const pick = (v: unknown) => v as Record<string, Record<string, unknown>>;
  const ag = pick(t["ag"]), res = pick(t["res"]), att = pick(t["att"]), st = pick(t["st"]);
  const ws = t["ws"] as Record<string, Array<Record<string, unknown>>>;
  const holders = (t["holders"] as string[]).map(agentId).sort();
  return {
    ag: Object.fromEntries(names.map((x) => [x, { st: ag[x]!["st"], ep: ag[x]!["ep"], cr: ag[x]!["cr"] }])),
    res: Object.fromEntries(names.map((x) => [x, { st: res[x]!["st"], held: res[x]!["held"], charged: res[x]!["charged"], src: res[x]!["src"] }])),
    att: Object.fromEntries(names.map((x) => [x, { kind: att[x]!["kind"], disp: att[x]!["disp"], ep: att[x]!["ep"], actual: att[x]!["actual"] }])),
    st: Object.fromEntries(Object.keys(subjKey).map((m) => [m, { acc: st[m]!["acc"], inv: st[m]!["inv"], batt: st[m]!["batt"], ig: st[m]!["ig"], bjAtt: (st[m]!["bj"] as Tla)["att"] }])),
    mail: Object.fromEntries(names.map((x) => [x, (t["mail"] as Tla)[x]])),
    steer: Object.fromEntries(names.map((x) => [x, (t["steer"] as Tla)[x]])),
    heads: Object.fromEntries((["root", "c"] as const).map((w) => [w, { versions: ws[w]!.length + 1, head: snapId(ws[w]!.length === 0 ? "ss0" : (ws[w]!.at(-1)!["att"] as string)) }])),
    holders,
    budget: { free: t["free"], reserve: t["reserve"], spent: t["spent"] },
    revoked: t["revoked"], halted: t["halted"],
  };
}

function diff(a: unknown, b: unknown, path = ""): string[] {
  if (typeof a === "object" && a !== null && typeof b === "object" && b !== null && !Array.isArray(a)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].flatMap((k) => diff((a as Tla)[k], (b as Tla)[k], `${path}.${k}`));
  }
  return JSON.stringify(a) === JSON.stringify(b) ? [] : [`${path}: tla=${JSON.stringify(a)} reducer=${JSON.stringify(b)}`];
}

// ------------------------------------------------------------------ TLC JSON trace -> plain values

/** TLC's -dumpTrace json: `counterexample.state` is [[index, vars], ...]; records and functions are objects, sequences and sets arrays. */
function states(file: string): Tla[] {
  const raw = JSON.parse(readFileSync(file, "utf8")) as { counterexample: { state: [number, Tla][] } };
  return raw.counterexample.state.map(([, vars]) => vars);
}

function replay(entry: Entry, root: string, stepFn: Step, compare: boolean): Outcome & { violations: string[]; firstRefusal?: string | undefined } {
  useConfig(entry.config);
  const trace = states(join(root, entry.file));
  const names = Object.keys(trace[0]!["ag"] as Tla);
  const dr = new Driver(stepFn);
  const s0 = seed();
  dr.send("seed", ROOT, s0.payload);
  prefix(dr);
  const detail: string[] = [];
  let agree = true;
  let firstRefusal: string | undefined;
  const check = (i: number) => {
    if (!compare) return;
    const d = diff(expected(trace[i]!, names), project(dr.state, names));
    if (d.length > 0) { agree = false; detail.push(`state ${i + 1}: ${d.slice(0, 6).join("; ")}`); }
  };
  check(0);
  for (let i = 1; i < trace.length && (agree || !compare); i++) {
    const ev = trace[i]!["lastEv"] as Tla;
    const [kind, actor, payload] = toEvent(dr, ev);
    const disp = dr.send(kind, actor, payload as never);
    if (disp !== "accepted") {
      firstRefusal ??= `step ${i} ${kind} ${JSON.stringify(ev)} -> ${disp}`;
      if (compare) { agree = false; detail.push(`state ${i + 1}: ${kind} ${JSON.stringify(ev)} refused ${disp}`); }
      continue;
    }
    check(i);
  }
  return { name: entry.name, kind: entry.kind, steps: trace.length - 1, agree, detail, violations: dr.violations, ...(firstRefusal ? { firstRefusal } : {}) };
}

function main() {
  const manifest = process.argv[2] ?? "evidence/FV06/traces/manifest.json";
  const root = dirname(manifest);
  const entries = JSON.parse(readFileSync(manifest, "utf8")) as Entry[];
  const out: Outcome[] = [];
  let ok = true;
  for (const e of entries) {
    if (e.kind === "witness") {
      const r = replay(e, root, faithful, true);
      const pass = r.agree && r.violations.length === 0;
      ok &&= pass;
      out.push({ ...r, detail: [...r.detail, ...r.violations.map((v) => `violation: ${v}`)] });
      console.log(`${pass ? "AGREE " : "DIFFER"} witness ${e.name}: ${r.steps} steps${pass ? "" : `\n  ${[...r.detail, ...r.violations].slice(0, 8).join("\n  ")}`}`);
    } else if (e.kind === "finding") {
      // The faithful model violates a clause because the reducer does: every event accepted, states agree, and the reducer flags the same clause.
      const r = replay(e, root, faithful, true);
      const flagged = [...new Set(r.violations.map((v) => v.split(" ")[2]!))];
      const pass = r.agree && flagged.includes(e.clause!);
      ok &&= pass;
      out.push({ name: e.name, kind: e.kind, steps: r.steps, agree: r.agree, detail: r.detail, flagged });
      console.log(`${pass ? "AGREE " : "DIFFER"} finding ${e.name} (TLC ${e.invariant}): ${r.steps} steps; faithful reducer accepts every event and flags ${flagged.join(",") || "nothing"}`);
    } else {
      const mutant = replay(e, root, makeStep(new Set(e.disabled as GuardId[])), true);
      const flagged = [...new Set(mutant.violations.map((v) => v.split(" ")[2]!))];
      const exact = flagged.includes(e.clause!);
      const family = flagged.some((c) => c.split(".")[0] === e.clause!.split(".")[0]);
      // On the faithful reducer the mutant's bad step either is refused, or (for a guard that changes an effect, not acceptance)
      // is accepted with a different, clean result: the projection leaves the mutant trace and no clause is violated.
      const real = replay(e, root, faithful, false);
      const realCmp = replay(e, root, faithful, true);
      const refused = real.firstRefusal !== undefined;
      const diverged = !refused && !realCmp.agree && real.violations.length === 0;
      if (diverged) real.firstRefusal = `nothing refused; the state leaves the mutant trace with no violation (${realCmp.detail[0]})`;
      const pass = mutant.agree && family && (refused || diverged);
      ok &&= pass;
      out.push({ name: e.name, kind: e.kind, steps: mutant.steps, agree: mutant.agree, detail: mutant.detail, flagged, faithful: real.firstRefusal ?? "no event refused" });
      console.log(`${pass ? "AGREE " : "DIFFER"} mutant ${e.name} (disabled ${e.disabled.join(",")}; TLC ${e.invariant}): ${mutant.steps} steps; reducer flags ${flagged.join(",") || "nothing"} (${exact ? "exact" : family ? "same invariant" : "miss"}); faithful step refuses: ${real.firstRefusal ?? "nothing"}${mutant.agree ? "" : `\n  ${mutant.detail.slice(0, 6).join("\n  ")}`}`);
    }
  }
  writeFileSync(join(root, "replay-results.json"), `${JSON.stringify(out, null, 2)}\n`);
  console.log(`${out.length} traces replayed; ${ok ? "all agree" : "DISAGREEMENT"}`);
  process.exit(ok ? 0 : 1);
}

main();

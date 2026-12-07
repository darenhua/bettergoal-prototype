// FV04 evidence writer. Runs every scenario on the real reducer, replays each trace through the independent oracle, runs the negative
// tests, samples coverage after every event, and writes:
//   evidence/FV04/scenarios/S0x.md   one sheet per scenario (expected vs actual terminal state, key paths event by event, invariant report,
//                                    oracle agreement, negatives, measurements)
//   evidence/FV04/traces/S0x[v].json the event log with every event's disposition, marks and the final state hash (replayable)
//   evidence/FV04/coverage.md        the required-state coverage, the definitions it uses, G03, the halt reasons reached
//   evidence/FV04/outcomes.md        one row per scenario and variant
// plus S10 (replay, restart, stress): evidence/FV04/scenarios/S10.md, from scripts/fv04-s10.ts.
//   npx tsx scripts/fv04-scenarios.ts            everything (the full 1,000+ frame stress run takes minutes)
//   npx tsx scripts/fv04-scenarios.ts --quick    S01-S09 and a reduced S10 (verify:quick); it leaves S10.md, the S10 trace and outcomes.md alone
// Exit code 1 when any scenario misses its designated outcome, violates a clause, disagrees with the oracle, or leaves a required state unreached.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Event, State } from "../contract/index.js";
import { CLAUSES } from "../contract/invariants.js";
import { g03 } from "../contract/scenario.js";
import { stateHash } from "../core/step.js";
import { COVERAGE_TAGS, NODE_STATUSES, TAG_DEFINITIONS, makeSampler, newCoverage } from "../tests/scenarios/coverage.js";
import { type NegativeResult, type ScenarioDef, type ScenarioResult, runNegative, runScenario } from "../tests/scenarios/dsl.js";
import { loadScenarios } from "../tests/scenarios/index.js";
import { renderS10, runS10 } from "./fv04-s10.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const quick = process.argv.includes("--quick");
const out = (rel: string, text: string): void => { const p = join(root, "evidence/FV04", rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); };
const nameOf = (d: ScenarioDef): string => `${d.id}${d.variant ?? ""}`;
const pad = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const esc = (s: string): string => s.replace(/\|/g, "\\|");

// ------------------------------------------------------------------ one-line event summaries
const refS = (r: { id: string; v: number }): string => `${r.id}@${r.v}`;
const subjS = (x: { kind: string; ref?: { id: string; v: number }; dag?: { id: string; v: number }; node?: string; id?: string }): string =>
  x.kind === "node" ? `${refS(x.dag!)}/${x.node}` : x.kind === "judgment" ? x.id! : refS(x.ref!);
function brief(e: Event): string {
  const p = e.payload as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  switch (e.kind) {
    case "seed": return `root ${p.rootAgent.id}, DAG ${p.dag.id}, ${p.dag.content.nodes.length} nodes, budget ${p.budget.initial}`;
    case "requestSpawn": return `${p.child} (${p.role}${p.purpose === "review" ? ", review" : ""}) on ${refS(p.assignment.dag)}/${p.assignment.node} under ${refS(p.assignment.contract)}, escrow ${p.envelope}`;
    case "dispatch": return p.agent;
    case "yield": return `awaiting ${p.awaiting}`;
    case "checkpoint": return `${p.checkpoint} of ${refS(p.dag)}${p.snapshot ? `, snapshot ${p.snapshot.id}` : ""}`;
    case "submitReturn": return `${p.reservation} ${p.outcome}, ${p.artifacts.length} artifact(s), ${p.judgments.length} judgment(s)${p.candidateSnapshot ? `, candidate ${p.candidateSnapshot.id}` : ""}, actual ${p.actual}`;
    case "recordJudgment": return `${p.judgment.slot} ${p.judgment.verdict} on ${subjS(p.judgment.subject)} under ${refS(p.judgment.contract)}${p.judgment.findings.length ? `, ${p.judgment.findings.length} finding(s)` : ""}`;
    case "commit": return `${subjS(p.subject)} under ${p.sheet}`;
    case "integrate": return `${refS(p.node.dag)}/${p.node.node} attempt ${p.attempt} into ${p.workspace}`;
    case "settle": return p.reservation;
    case "proposePlan": return `${p.dag.id}@${p.dag.v}, ${p.dag.content.nodes.length} nodes (${p.reason})`;
    case "refine": return `${refS(p.target)} -> v${p.next.v} (${p.reason})`;
    case "decompose": return `${refS(p.idea)} into ${p.induced.length} subproblem(s) (${p.diagnosis})`;
    case "proposeIdea": return `${p.idea.id}@${p.idea.v}${p.idea.reuses.length ? ` reusing ${p.idea.reuses.map(refS).join(",")}` : ""}`;
    case "falsify": return `${subjS(p.subject)} by experiment ${subjS(p.experiment)}, finding ${p.finding.finding}`;
    case "qualify": return `${p.qualification.id} for ${p.qualification.key.assessor}`;
    case "revoke": return `${p.revocation.id} of ${p.revocation.qualification}`;
    case "proposeSteering": return `${p.target}: ${p.message}${p.changes ? " (changes: epoch bump)" : ""}`;
    case "ackSteering": return p.message;
    case "reportDivergence": return `${p.finding.id} (${p.finding.class}) on ${subjS(p.finding.target)}`;
    case "raiseQuestion": return `${p.question.id} on ${p.review}`;
    case "cancel": return `${p.agent} (${p.reason})`;
    case "fail": return `${p.reservation} (${p.failure})`;
    case "tick": return `to ${p.to}`;
    case "halt": return p.reason;
    default: return Object.keys(p).join(",");
  }
}
const actorS = (e: Event): string => (e.actor.kind === "agent" ? `${e.actor.agent}@e${e.actor.epoch}` : e.actor.kind === "verifier" ? `verifier:${e.actor.id}` : e.actor.kind);
const dispOf = (s: State, i: number): string => { const d = s.log[i]!.disposition; return d.kind === "rejected" ? `REFUSED ${d.rejection.reason}` : d.kind; };

// ------------------------------------------------------------------ sheets
const outcomeText = (o: ScenarioDef["designated"]): string => (o.kind === "accepted" ? `\`${o.subject}\` valid and accepted` : o.kind === "halted" ? `halted \`${o.reason}\`, reason holds` : `blocked \`${o.reason}\`, reason holds`);

function actualText(res: ScenarioResult): string {
  const f = res.final;
  const accepted = Object.entries(f.standing).filter(([, s]) => s.tier === "accepted" && s.invalid === undefined).map(([k]) => k);
  const invalid = Object.entries(f.standing).filter(([, s]) => s.invalid !== undefined).map(([k, s]) => `${k} (${s.invalid!.kind})`);
  return `halt \`${f.halt ?? "none"}\` at event ${f.log.length}; ${accepted.length} subject(s) valid and accepted${invalid.length ? `; invalid: ${invalid.slice(0, 6).join(", ")}${invalid.length > 6 ? ", …" : ""}` : ""}; budget free ${f.budget.free}, spent ${f.budget.spent}, reserve ${f.budget.reserve}; fuel left ${f.fuel.remaining}`;
}

function sheet(res: ScenarioResult, negs: NegativeResult[]): string {
  const { def, run, final } = res;
  const L: string[] = [];
  const kindHist = new Map<string, number>();
  for (const e of res.events) kindHist.set(e.kind, (kindHist.get(e.kind) ?? 0) + 1);
  const rej = final.log.filter((l) => l.disposition.kind === "rejected").length;
  L.push(`## ${nameOf(def)} ${def.title}${def.variant ? ` (variant ${def.variant})` : ""}`, "");
  L.push(`Feasible world: ${def.feasible ? "yes" : "no (impossible: it must halt honestly and never accept the root DAG)"}. Event bound ${def.maxEvents}.`, "");
  L.push("### Expected versus actual terminal state", "", def.expected, "");
  L.push("| | Terminal state |", "|---|---|", `| Expected | ${outcomeText(def.designated)}${(def.required ?? []).length ? `, and also ${(def.required ?? []).map((o) => (o.kind === "accepted" ? `\`${o.subject}\`` : o.kind)).join(", ")} accepted` : ""} |`, `| Actual | ${actualText(res)} |`, `| Designated outcome reached | **${res.reached ? "yes" : "NO"}** |`, "");
  L.push("### Invariant report", "");
  L.push(`The ${Object.values(CLAUSES).filter((c) => c.kind === "state").length} state clauses, the ${Object.values(CLAUSES).filter((c) => c.kind === "transition").length} transition clauses and the own-subject rule (a \`commit\`/\`integrate\` accepts only its own subject) ran after **every** event: ${run.checked} of ${res.events.length} events checked, **${run.violations.length} violation(s)**${run.violations.length ? ` (${JSON.stringify(run.violations.slice(0, 2))})` : ""}. ${rej} of ${res.events.length} events were refused by the reducer, each as the script expected.`, "");
  L.push("### Oracle agreement", "");
  const c = res.oracle.counts;
  L.push(`The independent oracle (\`tests/oracle/\`, no core imports) predicted every event's disposition with its exact rejection reason and compared six projections (control, budget, ownership, actor tree, authority, workspace) after every event: agree ${c.agree}, abstained ${c.abstained}, class_only ${c.class_only}, disagree ${c.disagree}, projection ${c.projection}, threw ${c.threw}, protocol ${c.protocol} of ${res.oracle.events} events. ${res.oracle.ok ? "**Full agreement.**" : `**DIVERGENCE** ${JSON.stringify(res.oracle.first)}`}`, "");
  L.push("### Goals", "", `G01 (designated outcome, bound, no violation; or honest halt for an impossible world): ${res.g01.length === 0 ? "holds" : `**violated** ${JSON.stringify(res.g01)}`}. G02 (an observation precedes the first gate): ${res.g02.length === 0 ? "holds" : `not applicable or violated ${JSON.stringify(res.g02)}`}. G03 is evaluated over all scenarios in \`coverage.md\`.`, "");
  for (const p of def.paths ?? []) {
    L.push(`### Key path: ${p.name}`, "", "| # | Mark | Event | Kind | Actor | Disposition | What it does |", "|---|---|---|---|---|---|---|");
    p.marks.forEach((m, i) => {
      const idx = run.marks[m];
      if (idx === undefined) { L.push(`| ${i + 1} | ${m} | (missing) | | | | |`); return; }
      const e = res.events[idx]!;
      L.push(`| ${i + 1} | ${m} | ${e.id} | ${e.kind} | ${actorS(e)} | ${dispOf(final, idx)} | ${esc(pad(brief(e), 150))} |`);
    });
    L.push("");
  }
  L.push("### Negative tests: skipping a required judgment", "", "Each row replays the script with the named judgment events removed. The gate event must be refused with the exact reason. \"Designated reached\" is the root outcome alone; \"All required reached\" adds the nested path.", "", "| Skipped | Gate | Expected reason | Actual | Refused | Designated reached | All required reached |", "|---|---|---|---|---|---|---|");
  for (const n of negs) L.push(`| ${esc(n.neg.name)} (drop ${n.neg.drop.join(", ")}) | ${n.neg.gate} | ${n.neg.reason} | ${n.gate ?? "—"} | ${n.refused ? "yes" : "**NO**"} | ${n.reachedDesignated ? "yes" : "no"} | ${n.reachedAll ? (n.neg.finding ? `**YES, finding ${n.neg.finding}**` : n.neg.stillReaches ? "yes (early gate: re-established later)" : "**YES**") : "no"} |`);
  if (negs.some((n) => n.reachedDesignated && !n.reachedAll && !n.neg.stillReaches)) L.push("", "**Finding (D078).** In at least one row the root DAG is still accepted although a judgment its own nested plan required was skipped: a DAG aggregate is judged on its own contract and does not depend on its nodes (contract §18). The nested path is not completed, but the root outcome alone does not notice.");
  L.push("");
  const m = Object.entries(run.metrics);
  if (m.length) { L.push("### Measurements", "", "| Measure | Value |", "|---|---|", ...m.map(([k, v]) => `| ${esc(k)} | ${v} |`), ""); }
  if (run.notes.length) { L.push("### Observations", "", ...run.notes.map((t) => `- ${t}`), ""); }
  L.push("### Event kinds", "", [...kindHist].sort().map(([k, n]) => `${k} ${n}`).join(", "), "");
  L.push("### Full trace", "", "| # | Event | Kind | Actor | Disposition | Detail |", "|---|---|---|---|---|---|");
  res.events.forEach((e, i) => L.push(`| ${i} | ${e.id} | ${e.kind} | ${actorS(e)} | ${dispOf(final, i)} | ${esc(pad(brief(e), 110))} |`));
  L.push("", `Event log (replayable JSON): \`evidence/FV04/traces/${nameOf(def)}.json\`. Final state hash \`${stateHash(final).slice(0, 16)}…\`.`, "");
  return L.join("\n");
}

function traceJson(res: ScenarioResult, negs: NegativeResult[]): string {
  return JSON.stringify({
    scenario: nameOf(res.def), title: res.def.title, designated: res.def.designated, required: res.def.required ?? [], reached: res.reached, finalHalt: res.final.halt ?? null,
    finalStateSha256: stateHash(res.final), events: res.events.length, marks: res.run.marks,
    negatives: negs.map((n) => ({ name: n.neg.name, drop: n.neg.drop, gate: n.neg.gate, expected: n.neg.reason, actual: n.gate, refused: n.refused, designatedReached: n.reachedDesignated, allRequiredReached: n.reachedAll })),
    log: res.events.map((e, i) => ({ event: e, disposition: dispOf(res.final, i), fuel: res.final.log[i]!.fuel, effects: res.final.log[i]!.effects.map((f) => f.kind) })),
  }, null, 1);
}

// ------------------------------------------------------------------ run
const { defs, missing } = await loadScenarios();
if (missing.length) console.log(`scenario modules not found: ${missing.join(", ")}`);
const coverage = newCoverage();
const results: { res: ScenarioResult; negs: NegativeResult[] }[] = [];
let failures = 0;
for (const def of defs) {
  const res = runScenario(def, { observe: makeSampler(coverage, nameOf(def)) });
  const negs = (def.negatives ?? []).map((n) => runNegative(def, n));
  results.push({ res, negs });
  const bad = !res.reached || res.run.violations.length > 0 || !res.oracle.ok || res.g01.length > 0 || negs.some((n) => !n.refused || n.violations.length > 0 || (n.reachedAll && !n.neg.stillReaches));
  if (bad) failures++;
  console.log(`${nameOf(def)}: ${res.events.length} events, reached ${res.reached}, halt ${res.final.halt ?? "none"}, violations ${res.run.violations.length}, oracle ${res.oracle.ok ? "agrees" : "DIVERGES"}, negatives ${negs.filter((n) => n.refused).length}/${negs.length} refused${bad ? "  <-- FAIL" : ""}`);
}
const ids = [...new Set(results.map((r) => r.res.def.id))];
for (const id of ids) {
  const group = results.filter((r) => r.res.def.id === id);
  out(`scenarios/${id}.md`, [`# ${id}: evidence sheet (generated by \`npm run fv04:scenarios\`)`, "", ...group.map((g) => sheet(g.res, g.negs))].join("\n"));
  for (const g of group) out(`traces/${nameOf(g.res.def)}.json`, traceJson(g.res, g.negs));
}

// ---- G03 and coverage
const goals = g03(results.map((r) => ({ world: r.res.world, final: r.res.final })));
const grown = new Map<string, number>();
for (const r of results) for (const l of r.res.final.log) if (l.disposition.kind === "accepted" && ["decompose", "refine", "proposePlan", "qualify", "proposeIdea", "selectIdea", "falsify", "revoke", "integrate", "commit"].includes(l.event.kind)) grown.set(l.event.kind, (grown.get(l.event.kind) ?? 0) + 1);
const haltReasons = ["fuel_exhausted", "budget_exhausted", "deadline", "root_accepted", "no_legal_action", "blocked_on_human", "cancelled"];
const gaps: string[] = [];
const cov: string[] = ["# FV04 coverage of the required states", "", `Generated by \`npm run fv04:scenarios\`. ${coverage.events} events across ${results.length} scenario runs were sampled after every event. The contract derives the nine parent node states (\`nodeStatus\`, §8.6) but writes no derivation for the eight sub-spec §7 coverage tags, so each tag is defined here as a predicate over one state and every definition is listed. The required set is the union (R6).`, ""];
cov.push("## Node states (parent), sampled from `projectResults` after every event", "", "| State | Reached | First seen |", "|---|---|---|");
for (const s of NODE_STATUSES) { const at = coverage.statuses.get(s); if (!at) gaps.push(`node state ${s}`); cov.push(`| ${s} | ${at ? "yes" : "**NO**"} | ${at ?? "—"} |`); }
cov.push("", "## Coverage tags (sub-spec §7), as defined", "", "| Tag | Definition | Reached | First seen |", "|---|---|---|---|");
for (const t of COVERAGE_TAGS) { const at = coverage.tags.get(t); if (!at) gaps.push(`tag ${t}`); cov.push(`| ${t} | ${esc(TAG_DEFINITIONS[t].text)} | ${at ? "yes" : "**NO**"} | ${at ?? "—"} |`); }
cov.push("", "## Terminal states: halt reasons reached", "", "| Halt reason | Reached | First seen |", "|---|---|---|");
for (const h of haltReasons) { const at = coverage.halts.get(h); if (!at) gaps.push(`halt ${h}`); cov.push(`| ${h} | ${at ? "yes" : "**NO**"} | ${at ?? "—"} |`); }
cov.push("", "## Review-item states", "", "| Status | Reached | First seen |", "|---|---|---|");
for (const s of ["planned", "collecting", "ready", "blocked", "decided"]) cov.push(`| ${s} | ${coverage.reviewItems.has(s) ? "yes" : "no"} | ${coverage.reviewItems.get(s) ?? "—"} |`);
cov.push("", "## Growth operations (G03)", "", `Accepted events across the scenarios: ${[...grown].sort().map(([k, n]) => `${k} ${n}`).join(", ")}.`, "", `G03: ${goals.length === 0 ? "**holds**: every growth kind (decompose, refine, proposePlan, qualify) is accepted somewhere, an orchestrator spawns an orchestrator, a verified subsolution is reused after a branch change, and an old-revision acceptance survives a replan." : `**violated** ${JSON.stringify(goals)}`}`, "");
cov.push("## Gaps", "", gaps.length === 0 ? "None: every required state is reached." : gaps.map((g) => `- ${g}: not reached by any scenario`).join("\n"), "");
out("coverage.md", cov.join("\n"));
if (gaps.length > 0 || goals.length > 0) failures++;

// ---- S10
// quick mode (verify:quick) checks S10 at reduced scale and prints the verdict, but never overwrites the full-scale record
const s10 = await runS10({ full: !quick });
if (!quick) {
  out("scenarios/S10.md", renderS10(s10, true));
  for (const [name, text] of Object.entries(s10.traceFiles)) out(`traces/${name}`, text);
}
if (!s10.ok) failures++;

// ---- outcomes table
const rows = results.map(({ res, negs }) => `| ${nameOf(res.def)} | ${res.def.title} | ${res.def.feasible ? "feasible" : "impossible"} | ${outcomeText(res.def.designated)} | halt \`${res.final.halt ?? "none"}\`, ${res.reached ? "reached" : "NOT reached"} | ${res.events.length} | ${res.run.violations.length} | ${res.oracle.ok ? `agree ${res.oracle.counts.agree}/${res.oracle.events}` : "DIVERGES"} | ${negs.filter((n) => n.refused).length}/${negs.length} |`);
if (!quick) out("outcomes.md", ["# FV04 outcomes", "", "Generated by `npm run fv04:scenarios`.", "", "| Scenario | World | Kind | Designated | Actual | Events | Clause violations | Oracle | Negatives refused |", "|---|---|---|---|---|---|---|---|---|", ...rows, `| S10 | Replay, restart, scale | — | determinism, restart, ${s10.stress.frames}+ frames | ${s10.ok ? "all hold" : "FAILS"} | ${s10.stress.events} | ${s10.stress.violations} | ${s10.stress.oracle} | — |`, ""].join("\n"));
console.log(`${failures === 0 ? "OK" : `${failures} FAILURE(S)`}: ${results.length} scenario runs, S10 ${s10.ok ? "ok" : "FAILS"}; coverage gaps: ${gaps.length ? gaps.join("; ") : "none"}`);
process.exit(failures === 0 ? 0 : 1);

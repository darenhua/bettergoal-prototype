// Generates evidence/FV02/transition-coverage.md: the transition coverage matrix and the state-field audit.
//   npm run core:matrix            (runs the unit fixtures under vitest, then writes the file)
// Exit 1 when a parent §7.1 row, §7.2 row or §5.1 adapter command has no passing unit test, when a unit test
// fails, or when a State field has no primitive/artifact/supporting-record classification. The parent rows are
// parsed out of docs/parent-spec-v0.2.md, so the totals are never typed by hand. The case-to-row mapping is data
// in tests/core-cases*.ts (`rows`), checked here; `buildReport` is pure so tests/core-matrix.test.ts can seed
// known-bad inputs and confirm each is reported.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ADAPTER_COMMANDS, FUEL_COST } from "../contract/events.js";
import type { State } from "../contract/index.js";
import { ALL_CASES } from "../tests/core-cases-all.js";
import { stepOnce } from "../tests/core-harness.js";
import type { Case } from "../tests/core-cases.js";

export type ParentRow = { readonly id: string; readonly section: "7.1" | "7.2"; readonly n: number; readonly title: string };

/** Rows of the two tab-separated tables in parent §7.1 and §7.2, in spec order. */
export function parseParentRows(spec: string): ParentRow[] {
  const lines = spec.split("\n");
  const out: ParentRow[] = [];
  for (const [section, heading, header] of [["7.1", "7.1 Concrete transition rules", "Assessed observation"], ["7.2", "7.2 Cross-artifact integration rules", "Source change"]] as const) {
    const at = lines.findIndex((l) => l.startsWith(heading));
    if (at < 0 || !lines[at + 1]?.startsWith(header)) continue;
    let n = 0;
    for (let i = at + 2; i < lines.length && lines[i]!.includes("\t"); i++) out.push({ id: `${section}#${++n}`, section, n, title: lines[i]!.split("\t")[0]! });
  }
  return out;
}

/** The six §5.1 adapter commands as the parent spec's own sentence lists them. */
export function parseAdapterCommands(spec: string): string[] {
  const m = /role-authorized commands \(([^)]*)\)/.exec(spec);
  return m ? m[1]!.split(",").map((x) => x.trim()) : [];
}

/** How State fields map to the parent's model (§3, sub-spec §4). Every field must appear. */
export const FIELD_MAP: Readonly<Record<string, { readonly class: "primitive" | "artifact" | "supporting record"; readonly is: string }>> = {
  contract: { class: "supporting record", is: "contract version stamp" },
  seeded: { class: "supporting record", is: "seed-done flag" },
  clock: { class: "supporting record", is: "virtual clock (Budget.deadline basis)" },
  fuel: { class: "supporting record", is: "step fuel (Budget)" },
  budget: { class: "supporting record", is: "compute budget and review reserve (Budget)" },
  slots: { class: "supporting record", is: "worker slots (agent runtime)" },
  policy: { class: "supporting record", is: "seeded authority table (Trust Log policy)" },
  problems: { class: "primitive", is: "Problem versions" },
  ideas: { class: "primitive", is: "Idea versions" },
  judgments: { class: "primitive", is: "Judgment" },
  "artifacts.spec": { class: "artifact", is: "Spec versions" },
  "artifacts.dag": { class: "artifact", is: "DAG versions" },
  "artifacts.workspace": { class: "artifact", is: "Workspace versions (accepted head)" },
  "artifacts.results": { class: "artifact", is: "Results Sheet contract versions" },
  "artifacts.trust": { class: "artifact", is: "Trust Log versions" },
  "artifacts.other": { class: "artifact", is: "artifact outputs (kind `other`: executor and reviewer outputs under the five typed artifacts' envelope)" },
  standing: { class: "supporting record", is: "authority tier and validity per subject (Standing, AcceptanceBasis)" },
  sheets: { class: "supporting record", is: "Results Sheet attempt and judgment ledgers (append-only refs)" },
  snapshots: { class: "supporting record", is: "provisional workspace snapshots" },
  integrations: { class: "supporting record", is: "integrations that advanced a head" },
  qualifications: { class: "supporting record", is: "Trust Log qualification records" },
  revocations: { class: "supporting record", is: "Trust Log revocation records" },
  agents: { class: "supporting record", is: "Agent (actor tree)" },
  mailboxes: { class: "supporting record", is: "Message (agent mailboxes)" },
  reservations: { class: "supporting record", is: "Reservation (escrow)" },
  attempts: { class: "supporting record", is: "Attempt" },
  reviewQueue: { class: "supporting record", is: "ReviewItem (review queue)" },
  log: { class: "supporting record", is: "event ledger (audit)" },
  pendingEffects: { class: "supporting record", is: "effect tokens a log-fold restart resumes" },
  halt: { class: "supporting record", is: "halt reason" },
};

/**
 * The State field paths, typed so that a field added to `State` or `State["artifacts"]` fails to compile here until
 * it is listed (and then classified in FIELD_MAP): the audit cannot silently skip a new field.
 */
const TOP: Record<keyof State, true> = {
  contract: true, seeded: true, clock: true, fuel: true, budget: true, slots: true, policy: true, problems: true, ideas: true, judgments: true,
  artifacts: true, standing: true, sheets: true, snapshots: true, integrations: true, qualifications: true, revocations: true, agents: true,
  mailboxes: true, reservations: true, attempts: true, reviewQueue: true, log: true, pendingEffects: true, halt: true,
};
const ART: Record<keyof State["artifacts"], true> = { spec: true, dag: true, workspace: true, results: true, trust: true, other: true };
export const STATE_FIELDS: readonly string[] = [
  ...Object.keys(TOP).filter((k) => k !== "artifacts"), ...Object.keys(ART).map((k) => `artifacts.${k}`),
];
const fieldValue = (s: Record<string, unknown>, f: string): unknown => (f.startsWith("artifacts.") ? (s["artifacts"] as Record<string, unknown>)[f.slice(10)] : s[f]);

export type CaseResult = { readonly c: Case; readonly id: string; readonly status: "passed" | "failed" | "missing"; readonly writes: readonly string[] };
export type Report = { readonly ok: boolean; readonly problems: string[]; readonly markdown: string; readonly parentRows: number; readonly coveredRows: number; readonly adapter: number; readonly adapterCovered: number };

/** Stable per-case ID: kind.reason.n, n counting cases of the same kind and reason in table order. */
export function caseIds(cases: readonly Case[]): string[] {
  const seen = new Map<string, number>();
  return cases.map((c) => { const k = `${c.kind}.${c.reason}`; const n = (seen.get(k) ?? 0) + 1; seen.set(k, n); return `${k}.${n}`; });
}

export function buildReport(input: { spec: string; results: readonly CaseResult[]; stateFieldsSeen: readonly string[]; adapterContract: readonly string[]; generated: string }): Report {
  const problems: string[] = [];
  const rows = parseParentRows(input.spec);
  const adapter = parseAdapterCommands(input.spec);
  if (rows.filter((r) => r.section === "7.1").length === 0 || rows.filter((r) => r.section === "7.2").length === 0) problems.push("parent §7.1 or §7.2 table not found (inconclusive, not a match)");
  if (adapter.length === 0) problems.push("parent §5.1 command list not found (inconclusive, not a match)");
  if (JSON.stringify([...adapter].sort()) !== JSON.stringify([...input.adapterContract].sort())) problems.push(`adapter commands differ: spec [${adapter}] vs contract [${input.adapterContract}]`);
  for (const r of input.results) if (r.status !== "passed") problems.push(`unit test ${r.id} ${r.status}`);

  const passing = input.results.filter((r) => r.status === "passed");
  const forRow = (row: string): CaseResult[] => passing.filter((r) => r.c.rows?.includes(row));
  const cell = (rs: readonly CaseResult[]): string => rs.map((r) => `\`${r.id}\``).join("<br>");
  const kinds = (rs: readonly CaseResult[]): string => [...new Set(rs.map((r) => r.c.kind))].join(", ");
  const fields = (rs: readonly CaseResult[]): string => [...new Set(rs.flatMap((r) => r.writes))].filter((f) => !["log", "fuel", "clock", "pendingEffects", "halt"].includes(f)).join(", ");
  let covered = 0;
  const table = (section: "7.1" | "7.2"): string[] => {
    const head = ["| # | Parent rule | Event kinds | Unit tests (all pass) | Fields written (observed) | Pass |", "|---|---|---|---|---|---|"];
    const body = rows.filter((r) => r.section === section).map((r) => {
      const rs = forRow(r.id);
      if (rs.length > 0) covered++; else problems.push(`parent row ${r.id} (${r.title}) has no passing unit test`);
      return `| ${r.n} | ${r.title} | ${kinds(rs) || "none"} | ${cell(rs) || "none"} | ${fields(rs) || "none"} | ${rs.length > 0 ? "pass" : "FAIL"} |`;
    });
    return [...head, ...body];
  };
  const t71 = table("7.1"), t72 = table("7.2");

  let adapterCovered = 0;
  const adapterRows = adapter.map((cmd) => {
    const acc = passing.filter((r) => r.c.kind === cmd && r.c.reason === "accepted");
    const rej = passing.filter((r) => r.c.kind === cmd && r.c.reason !== "accepted");
    const tagged = passing.filter((r) => r.c.rows?.includes(`5.1:${cmd}`));
    const ok = acc.length > 0 && rej.length > 0 && tagged.length > 0;
    if (ok) adapterCovered++; else problems.push(`adapter command ${cmd} lacks a passing accept case, rejection case or §5.1 mapping`);
    return `| \`${cmd}\` | \`${cmd}\` | ${cell(acc)} | ${cell(rej)} | ${ok ? "pass" : "FAIL"} |`;
  });

  const byFamily = new Map<string, CaseResult[]>();
  for (const r of passing) byFamily.set(r.c.family, [...(byFamily.get(r.c.family) ?? []), r]);
  const familyRows = [...byFamily.entries()].map(([f, rs]) => `| ${f} | ${[...new Set(rs.map((r) => r.c.kind))].join(", ")} | ${rs.filter((r) => r.c.reason === "accepted").length} | ${rs.filter((r) => r.c.reason !== "accepted").length} |`);
  const kindRows = Object.keys(FUEL_COST).map((k) => {
    const rs = passing.filter((r) => r.c.kind === k);
    const acc = rs.filter((r) => r.c.reason === "accepted").length, rej = rs.filter((r) => r.c.reason !== "accepted").length;
    if (acc === 0 || rej === 0) problems.push(`event kind ${k} lacks an accept or a rejection case`);
    return `| \`${k}\` | ${acc} | ${rej} | ${[...new Set(rs.filter((r) => r.c.reason !== "accepted").map((r) => r.c.reason))].join(", ")} |`;
  });

  const written = new Map<string, Set<string>>();
  for (const r of input.results.filter((x) => x.c.reason === "accepted")) for (const f of r.writes) written.set(f, (written.get(f) ?? new Set()).add(r.c.kind));
  const fieldRows = input.stateFieldsSeen.map((f) => {
    const m = FIELD_MAP[f];
    if (!m) problems.push(`State field ${f} has no classification (a parent rule would need an unmapped field)`);
    return `| \`${f}\` | ${m?.class ?? "UNMAPPED"} | ${m?.is ?? "UNMAPPED"} | ${[...(written.get(f) ?? [])].sort().join(", ") || "none observed"} |`;
  });
  for (const f of Object.keys(FIELD_MAP)) if (!input.stateFieldsSeen.includes(f)) problems.push(`FIELD_MAP names ${f}, which State does not have`);

  const total = input.results.length;
  const md = [
    "# FV02 transition coverage matrix and state-field audit", "",
    `Generated by \`scripts/core-matrix.ts\` (\`npm run core:matrix\`) on ${input.generated}. Do not edit by hand.`, "",
    `Parent rows are parsed from \`docs/parent-spec-v0.2.md\`; each cell lists unit-test IDs from \`tests/core-cases*.ts\`, run by \`tests/core-transitions.test.ts\`. ${total} unit tests, ${passing.length} passing.`, "",
    `Summary: parent §7.1 rows ${rows.filter((r) => r.section === "7.1" && forRow(r.id).length > 0).length}/${rows.filter((r) => r.section === "7.1").length}, §7.2 rows ${rows.filter((r) => r.section === "7.2" && forRow(r.id).length > 0).length}/${rows.filter((r) => r.section === "7.2").length}, §5.1 adapter commands ${adapterCovered}/${adapter.length}, event kinds with an accept and a rejection case ${kindRows.filter((r) => !r.includes("| 0 |")).length}/${Object.keys(FUEL_COST).length}.`, "",
    `Verdict: ${problems.length === 0 ? "every parent rule maps to an event kind with a passing test, and every State field has a classification" : `NOT MET (${problems.length} problems, listed at the end)`}.`, "",
    "## Parent §7.1 concrete transition rules", "", ...t71, "",
    "## Parent §7.2 cross-artifact integration rules", "", ...t72, "",
    "## Parent §5.1 adapter commands (the six, agent-authored, proposal tier)", "",
    "| Command | Event kind | Accept case | Rejection cases | Pass |", "|---|---|---|---|---|", ...adapterRows, "",
    "## Sub-spec §5 families", "", "| Family | Event kinds exercised | Accept cases | Rejection and duplicate cases |", "|---|---|---|---|", ...familyRows, "",
    "## Every event kind", "", "| Kind | Accept cases | Rejection cases | Reasons exercised |", "|---|---|---|---|", ...kindRows, "",
    "## State-field audit", "",
    "Each `State` field maps to a parent primitive, one of the five typed artifacts, or a supporting record (parent §5.1, sub-spec §4, assumption A11). \"Written by\" lists the event kinds whose accepted unit cases changed the field, observed by diffing the state before and after.", "",
    "| State field | Class | Is | Written by (observed) |", "|---|---|---|---|", ...fieldRows, "",
    ...(problems.length > 0 ? ["## Problems", "", ...problems.map((p) => `- ${p}`), ""] : []),
  ].join("\n");
  return { ok: problems.length === 0, problems, markdown: md, parentRows: rows.length, coveredRows: covered, adapter: adapter.length, adapterCovered };
}

function observedWrites(c: Case): string[] {
  const pre = c.pre();
  const t = stepOnce(pre, c.event(pre));
  const a = pre as unknown as Record<string, unknown>, b = t.result.state as unknown as Record<string, unknown>;
  return STATE_FIELDS.filter((f) => JSON.stringify(fieldValue(a, f)) !== JSON.stringify(fieldValue(b, f)));
}

function vitestStatuses(): Map<string, "passed" | "failed"> {
  const dir = mkdtempSync(join(tmpdir(), "core-matrix-"));
  const out = join(dir, "report.json");
  try {
    execFileSync("npx", ["vitest", "run", "tests/core-transitions.test.ts", "--reporter=json", `--outputFile=${out}`], { cwd: fileURLToPath(new URL("..", import.meta.url)), stdio: ["ignore", "ignore", "ignore"] });
  } catch { /* a failing test still writes the report */ }
  const json = JSON.parse(readFileSync(out, "utf8")) as { testResults: { assertionResults: { fullName: string; status: string }[] }[] };
  return new Map(json.testResults.flatMap((f) => f.assertionResults.map((a) => [a.fullName, a.status === "passed" ? "passed" : "failed"] as const)));
}

export function main(): number {
  const root = new URL("..", import.meta.url);
  const spec = readFileSync(new URL("docs/parent-spec-v0.2.md", root), "utf8");
  const statuses = vitestStatuses();
  const ids = caseIds(ALL_CASES);
  const results: CaseResult[] = ALL_CASES.map((c, i) => ({
    c, id: ids[i]!, status: statuses.get(`${c.kind} ${c.reason}: ${c.name}`) ?? "missing", writes: observedWrites(c),
  }));
  const report = buildReport({ spec, results, stateFieldsSeen: STATE_FIELDS, adapterContract: ADAPTER_COMMANDS, generated: "2026-12-07" });
  writeFileSync(new URL("evidence/FV02/transition-coverage.md", root), report.markdown);
  console.log(`parent rows ${report.coveredRows}/${report.parentRows}; adapter commands ${report.adapterCovered}/${report.adapter}; unit tests ${results.filter((r) => r.status === "passed").length}/${results.length}`);
  for (const p of report.problems) console.error(`PROBLEM: ${p}`);
  return report.ok ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main());

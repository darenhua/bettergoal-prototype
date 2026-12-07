// Conjunct weakening: weaken one conjunct of a contract predicate at a time, run the suite, and
// require it to go red. W1–W13 are the G0 review's script (evidence/gates/G0-review.md appendix),
// patterns byte-identical; W13 is its control. N01+ cover the clauses contract v1 added.
// Files are restored from memory after every mutant and in `finally`, never with git, so
// uncommitted work survives. Exit 1 if a pattern is missing or a mutant survives.
// It rewrites contract files in place while it runs: never run it while another agent or a
// watcher is testing the same checkout.
//   npm run weaken          (all)       npm run weaken -- W1 N12   (by name prefix)

import { readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const R = fileURLToPath(new URL("..", import.meta.url));
const I = `${R}contract/invariants.ts`;
const S = `${R}contract/scenario.ts`;
const orig = { [I]: readFileSync(I, "utf8"), [S]: readFileSync(S, "utf8") };
const muts = [
  [I, "W1 I06.T1 drop integrate half (epoch/base/observation)", "integrationStale = !t || t.disposition !== \"work\" || !agent || agent.epoch !== t.epoch || !cand || cand.parent !== head || (b.base !== undefined && b.base !== head);", "integrationStale = false;"],
  [I, "W2 I07.1 contract_superseded disjunct always ok", "(c.kind === \"contract_superseded\" && b !== undefined && sameRef(c.contract, b.contract) && !isLatest(s, c.contract));", "(c.kind === \"contract_superseded\");"],
  [I, "W3 I07.1 revocation disjunct always ok", "(c.kind === \"revocation\" && b !== undefined && s.revocations[c.revocation] !== undefined &&", "(c.kind === \"revocation\") || (false &&"],
  [I, "W4 I07.1 dependency need not be invalid", "b.deps.includes(c.subject) && s.standing[c.subject]?.invalid !== undefined) ||", "b.deps.includes(c.subject)) ||"],
  [I, "W5 I03.T1 drop spawn-parent and steer-child lines", "      if (e.kind === \"requestSpawn\" && next.agents[e.payload.child]?.parent !== e.actor.agent) flag(\"I03.T1\", `${e.id} spawned child not parented by sender`);\n      if (e.kind === \"proposeSteering\" && prev.agents[e.payload.target]?.parent !== e.actor.agent) flag(\"I03.T1\", `${e.id} steers a non-child`);\n", ""],
  [I, "W6 I08.T1 drop version-array prefix check", "    for (const [label, a, b] of versionMaps) for (const [id, vs] of Object.entries(a)) prefix(`${label}.${id}`, vs, b[id]);\n", ""],
  [I, "W7 I09.4 drop envelope <= parent", " || r.envelope > p.envelope)) flag(\"I09.4\"", ")) flag(\"I09.4\""],
  [I, "W8 I09.6 drop charged <= envelope", "      if (r.charged > r.envelope) flag(\"I09.6\", `${r.id} charged beyond envelope`);\n", ""],
  [I, "W9 I05.1 drop keepsCriteria", "if (!keepsCriteria || !keepsSlots) flag(\"I05.1\"", "if (!keepsSlots) flag(\"I05.1\""],
  [I, "W10 I04.2 drop verdict === accept", "if (!j || !slot || j.verdict !== \"accept\" || ", "if (!j || !slot || "],
  [I, "W11 I12.1 drop capacity", " || holders.length > s.slots.capacity) flag(\"I12.1\"", ") flag(\"I12.1\""],
  [I, "W12 I10.1 drop base/candidate match", " || !g || g.base !== vs[k - 2]!.content.head || g.candidate !== vs[k - 1]!.content.head) flag(\"I10.1\"", " || !g) flag(\"I10.1\""],
  [I, "W13 I11.1 drop remaining = initial - used (control: has an example)", " || f.remaining !== f.initial - used) flag(\"I11.1\"", ") flag(\"I11.1\""],
  [I, "N01 I11.T2 drop accepted-after-halt", "    if (accepted) flag(\"I11.T2\"", "    if (false) flag(\"I11.T2\""],
  [I, "N02 I11.T2 drop fuel-after-halt", "if (entry.fuel !== 0) flag(\"I11.T2\"", "if (false) flag(\"I11.T2\""],
  [I, "N03 I11.T2 drop halt-unchanged", "if (next.halt !== prev.halt) flag(\"I11.T2\"", "if (false) flag(\"I11.T2\""],
  [I, "N04 I11.6 drop accepted-after-halt", "if (e.disposition.kind === \"accepted\") flag(\"I11.6\"", "if (false) flag(\"I11.6\""],
  [I, "N05 I11.6 drop fuel-after-halt", "if (e.fuel !== 0) flag(\"I11.6\"", "if (false) flag(\"I11.6\""],
  [I, "N06 I11.6 drop halt-event-claims-fuel_exhausted", "if (haltEvent(s)?.payload.reason === \"fuel_exhausted\") flag(", "if (false) flag("],
  [I, "N07 I11.6 drop halt = log source", "if (s.halt !== source) flag(\"I11.6\"", "if (false) flag(\"I11.6\""],
  [I, "N08 I11.7 fuel_exhausted always holds", "case \"fuel_exhausted\": return s.fuel.remaining === 0;", "case \"fuel_exhausted\": return true;"],
  [I, "N09 I11.7 budget_exhausted always holds", "case \"budget_exhausted\": return s.budget.reserve === 0 &&", "case \"budget_exhausted\": return true ||"],
  [I, "N10 I11.7 budget_exhausted ignores reserve", "return s.budget.reserve === 0 && active.every", "return active.every"],
  [I, "N11 I11.7 deadline always holds", "return d !== undefined && s.clock >= d.content.budget.deadline;", "return true;"],
  [I, "N12 I11.7 root_accepted always holds", "case \"root_accepted\": return rootDagAccepted(s);", "case \"root_accepted\": return true;"],
  [I, "N13 I11.7 no_legal_action always holds", "case \"no_legal_action\": return active.length === 0 &&", "case \"no_legal_action\": return true ||"],
  [I, "N14 I11.7 no_legal_action ignores pending effects", "return active.length === 0 && s.pendingEffects.every((x) => x.kind === \"halted\");", "return active.length === 0;"],
  [I, "N15 I11.7 blocked_on_human always holds", "case \"blocked_on_human\": return active.length === 0 &&", "case \"blocked_on_human\": return true ||"],
  [I, "N16 I11.7 blocked_on_human needs no question", " && Object.values(s.reviewQueue).some((q) => q.questions.some((x) => x.status === \"open\"));", ";"],
  [I, "N17 I11.7 cancelled by anyone", "case \"cancelled\": return haltEvent(s)?.actor.kind === \"root\";", "case \"cancelled\": return true;"],
  [I, "N18 I05.T1 drop version stamp", "if (!stamped(vs[i]!.authoredBy)) flag(", "if (false) flag("],
  [I, "N19 I05.T1 drop qualification stamp", "if (!has(prev.qualifications, qid) && !stamped(q.grantedBy)) flag(", "if (false) flag("],
  [I, "N20 I05.4 drop support check", "if (q.grantedBy.kind !== \"seed\" && !supported(", "if (false && !supported("],
  [I, "N21 I05.4/5 support need not be non-empty", "evidence.length + judgments.length > 0 &&", "true &&"],
  [I, "N22 I05.4/5 cited judgments need not exist", "judgments.every((jid) => s.judgments[jid] !== undefined) &&", "true &&"],
  [I, "N23 I05.4/5 self-key support allowed", "judgments.every((jid) => key === undefined || !s.judgments[jid] ||", "true || judgments.every((jid) => key === undefined || !s.judgments[jid] ||"],
  [I, "N24 I05.5 drop revocation support", "if (!supported(r.evidence, r.judgments, s.qualifications[r.qualification]?.key)) flag(", "if (false) flag("],
  [I, "N25 I07.2 authority slot need not be required", "slot !== undefined && slot.required && j.verdict === \"accept\"", "slot !== undefined && j.verdict === \"accept\""],
  [I, "N26 I07.2 authority need not accept", "slot.required && j.verdict === \"accept\" &&", "slot.required &&"],
  [I, "N27 I07.2 experiment need not be about the subject", "if (!ok || !aboutSubject) flag(\"I07.2\"", "if (!ok) flag(\"I07.2\""],
  [I, "N28 I07.5 drop cascade", "if (bad !== undefined) flag(\"I07.5\"", "if (false) flag(\"I07.5\""],
  [I, "N29 invalidAt not transitive", "return subj !== undefined && validityEdges(s, subj).some((d) => invalidAt(s, d, seen));", "return false;"],
  [I, "N30 I07.1 allow same-revision supersession", "if (c.kind === \"superseded\" && st.subject.kind === \"node\" && c.subject.startsWith(", "if (false && c.subject.startsWith("],
  [I, "N30b I07.1 allow supersession through an Idea premise", "if (c.kind === \"superseded\" && premises(s, st.subject).some(", "if (false && premises(s, st.subject).some("],
  [I, "N31 I07.1 no-basis cause never accepted", "const unbased = c.kind === \"dependency\" && b === undefined", "const unbased = false && b === undefined"],
  [I, "N32 I07.1 no-basis cause need not be invalid", ".includes(c.subject) && invalidAt(s, c.subject);", ".includes(c.subject);"],
  [I, "N33 I06.1 premise need not be valid", "if (premise) return !invalidAt(s, d) && (", "if (premise) return ("],
  [I, "N34 I06.1 premise need not be current", "(!checkCurrent || !premise.current || keyIsCurrent(s, d))", "true"],
  [I, "N35 I06.1 currency checked for historical subjects", "const current = keyIsCurrent(s, k);", "const current = true;"],
  [I, "N36 I06.1 currency never checked", "const current = keyIsCurrent(s, k);", "const current = false;"],
  [I, "N37 I06.4 premises need not be listed", "for (const d of validityEdges(s, st.subject)) if (!b.deps.includes(d)) flag(\"I06.4\"", "for (const d of structuralDeps(s, st.subject)) if (!b.deps.includes(d)) flag(\"I06.4\""],
  [I, "N38 I06.T1 drop dependency recheck", "b.deps.some((d) => !depHolds(prev, st.subject, d, true)) ||", ""],
  [S, "N39 G01 accepted outcome always reached", "final.standing[o.subject];\n      return st !== undefined && st.tier === \"accepted\" && st.invalid === undefined;", "final.standing[o.subject];\n      return true;"],
  [S, "N40 G01 halted outcome ignores honesty", "case \"halted\": return final.halt === o.reason && haltReasonHolds(final);", "case \"halted\": return final.halt === o.reason;"],
  [S, "N41 G01 blocked outcome always reached", "case \"blocked\": return (final.halt === undefined || final.halt === o.reason) && haltReasonHolds(final, o.reason);", "case \"blocked\": return true;"],
  [S, "N42 G01.2 drop never-accepts", "if (rootDagAccepted(final)) out.push(", "if (false) out.push("],
  [S, "N43 G01.2 drop honest stop", "if (!honest) out.push(", "if (false) out.push("],
  [S, "N44 G03.4 dropped", "if (!historyKept) out.push(", "if (false) out.push("],
  [S, "N45 G03.4 acceptance may follow the replan", "return at >= 0 && at < i;", "return at >= 0;"],
];
const only = process.argv.slice(2);
let bad = 0;
try {
  for (const [file, name, from, to] of muts) {
    if (only.length && !only.some((p) => name.startsWith(p))) continue;
    if (orig[file].split(from).length !== 2) { console.log(`${name}: PATTERN NOT FOUND OR NOT UNIQUE`); bad++; continue; }
    writeFileSync(file, orig[file].replace(from, to));
    let out;
    try { out = execSync("npx vitest run 2>&1", { cwd: R, encoding: "utf8" }); } catch (e) { out = e.stdout; }
    writeFileSync(file, orig[file]);
    const tests = (out.match(/Tests\s+(.*)/) || [])[1];
    const failed = [...out.matchAll(/FAIL .*?> (.*)/g)].map((m) => m[1]).slice(0, 2);
    const killed = failed.length > 0;
    if (!killed) bad++;
    console.log(`${name}: ${killed ? "KILLED" : "SURVIVED"}  Tests ${tests}${failed.length ? "  first failing: " + failed.join(" | ") : ""}`);
  }
} finally {
  for (const [f, text] of Object.entries(orig)) writeFileSync(f, text);
}
console.log(bad === 0 ? "every weakening turns the suite red" : `${bad} weakening(s) survived or did not apply`);
process.exit(bad === 0 ? 0 : 1);

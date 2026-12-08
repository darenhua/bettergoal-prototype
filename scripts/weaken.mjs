// Conjunct weakening: weaken one conjunct of a contract predicate at a time, run the suite, and
// require it to go red. W1–W13 are the G0 review's script (evidence/gates/G0-review.md appendix),
// patterns byte-identical; W13 is its control. N01+ cover the clauses contract v1 added. R01–R16 are
// the G0 round-2 reviewer's script (evidence/gates/G0-review-r2.md appendix, weaken-r2.mjs), patterns
// byte-identical except R10 and R14. Contract v2 rewrote R14's line (D020), and v2's cited-finding
// rule (D015) made R10's conjunct redundant, so it was deleted. Each carries the same weakening
// ("a non-halted stop is honest", "the authority may be empty") on the line that now holds the
// rule. V01+ cover the code contract v2 added, X01+ the code contract v3 added, Y01+ contract v3.1.
// Files are restored from memory after every mutant and in `finally`, never with git, so
// uncommitted work survives. Exit 1 if a pattern is missing or a mutant survives.
// It rewrites contract files in place while it runs: never run it while another agent or a
// watcher is testing the same checkout.
//   npm run weaken          (all)       npm run weaken -- W1 N12   (by name prefix)
//   npm run weaken -- --check           (only check every pattern applies exactly once)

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
  [I, "N14 I11.7 halts ignore pending effects", "const quiet = (): boolean => s.pendingEffects.every((x) => x.kind === \"halted\") && ", "const quiet = (): boolean => "],
  [I, "N15 I11.7 blocked_on_human always holds", "case \"blocked_on_human\": return active.length === 0 &&", "case \"blocked_on_human\": return true ||"],
  [I, "N16 I11.7 blocked_on_human needs no question", "return active.length === 0 && quiet() && asked();", "return active.length === 0 && quiet();"],
  [I, "N17 I11.7 cancelled by anyone", "case \"cancelled\": return haltEvent(s)?.actor.kind === \"root\";", "case \"cancelled\": return true;"],
  [I, "N18 I05.T1 drop version stamp", "if (!stamped(vs[i]!.authoredBy)) flag(", "if (false) flag("],
  [I, "N19 I05.T1 drop qualification stamp", "if (!has(prev.qualifications, qid) && !stamped(q.grantedBy)) flag(", "if (false) flag("],
  [I, "N20 I05.4 drop support check", "if (q.grantedBy.kind !== \"seed\" && !supported(", "if (false && !supported("],
  [I, "N21 I05.4/5 support need not be non-empty", "evidence.length + judgments.length > 0 &&", "true &&"],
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
  // ---- G0 round-2 reviewer (weaken-r2.mjs), byte-identical except R14
  [I, "R01 DAG target Spec premise need not be current", "return d ? [{ key: refKey(d.content.targetSpec), current: true }] : [];", "return d ? [{ key: refKey(d.content.targetSpec), current: false }] : [];"],
  [I, "R02 invalidAt one hop only", "  if (seen.has(key)) return false;\n", "  if (seen.has(key) || seen.size > 0) return false;\n"],
  [I, "R03 budget_exhausted ignores orchestrator escrow", "active.every((a) => a.role !== \"orchestrator\" || (s.reservations[a.reservation]?.held ?? 0) === 0)", "true"],
  [I, "R04 deadline strict", "s.clock >= d.content.budget.deadline", "s.clock > d.content.budget.deadline"],
  [I, "R05 I11.6 fuel source strict", "else if (s.seeded && spent >= f.initial) source = \"fuel_exhausted\";", "else if (s.seeded && spent > f.initial) source = \"fuel_exhausted\";"],
  [I, "R06 I07.2 experiment need not be accepted", "exp !== undefined && exp.tier === \"accepted\" &&", "exp !== undefined &&"],
  [I, "R07 I07.2 experiment may be the subject", "c.kind === \"falsification\" && c.experiment !== k &&", "c.kind === \"falsification\" &&"],
  [I, "R08 I07.2 authority may judge another subject", "j.verdict === \"accept\" && subjectKey(j.subject) === c.experiment && applicable(", "j.verdict === \"accept\" && applicable("],
  [I, "R09 I07.2 authority need not be applicable", "subjectKey(j.subject) === c.experiment && applicable(s, j, slot, revoked);", "subjectKey(j.subject) === c.experiment;"],
  [I, "R10 I07.2 authority may be empty (ported: v2 made the v1 conjunct redundant)", "c.kind === \"falsification\" && c.authority.includes(ref.judgment)", "c.kind === \"falsification\" && (c.authority.length === 0 || c.authority.includes(ref.judgment))"],
  [I, "R11 I05.T1 stamp compares author kind only", "const stamped = (a: Author): boolean => stamp !== undefined && canonical(a) === canonical(stamp);", "const stamped = (a: Author): boolean => stamp !== undefined && a.kind === stamp.kind;"],
  [I, "R12 I05.4 agent grantor allowed", "if (q.grantedBy.kind === \"agent\") flag(\"I05.4\"", "if (false) flag(\"I05.4\""],
  [I, "R13 root_accepted reads an older root DAG version", "isValidAccepted(s.standing[`artifact:${id}@${n}`])", "isValidAccepted(s.standing[`artifact:${id}@${Math.max(1, n - 1)}`])"],
  [S, "R14 G01.2 any non-halted stop is honest (ported: v2 rewrote the line)", "const honest = final.halt !== undefined && haltReasonHolds(final);", "const honest = final.halt !== undefined ? haltReasonHolds(final) : true;"],
  [S, "R15 blocked outcome reached under another halt", "case \"blocked\": return (final.halt === undefined || final.halt === o.reason) && haltReasonHolds(final, o.reason);", "case \"blocked\": return haltReasonHolds(final, o.reason);"],
  [S, "R16 G03.4 survivor may be invalid", "if (!k.startsWith(old) || st.tier !== \"accepted\" || st.invalid !== undefined || !st.basis) return false;", "if (!k.startsWith(old) || st.tier !== \"accepted\" || !st.basis) return false;"],
  // ---- contract v2 code
  // B2 assessor binding: I05.6 (state), I05.T2 (transition)
  [I, "V01 I05.6 agent key need not equal its spawn-fixed key", "agent.reviews !== undefined && sameKey(agent.reviews.key, j.assessorKey) &&", "agent.reviews !== undefined &&"],
  [I, "V02 I05.6 any agent role may judge", "? agent !== undefined && agent.role === \"reviewer\" &&", "? agent !== undefined &&"],
  [I, "V03 I05.6 reviewer may judge any subject", "subjectKey(agent.reviews.target) === subjectKey(j.subject)\n", "true\n"],
  [I, "V04 I05.6 human key not checked", ": a.source === \"human\" ? listed(table.human, j.assessorKey) :", ": a.source === \"human\" ? true :"],
  [I, "V05 I05.6 verifier key not checked", ": listed(table.verifier, j.assessorKey);", ": true;"],
  [I, "V06 I05.6 reviewer spawn key need not be listed", "if (a.role === \"reviewer\" && a.reviews && !listed(table.reviewer, a.reviews.key)) flag(", "if (false) flag("],
  [I, "V07 I05.T2 assessor not compared", "if (expected === undefined || canonical(j.assessor) !== canonical(expected) || !keyOk(j.assessorKey)) flag(", "if (expected === undefined || !keyOk(j.assessorKey)) flag("],
  [I, "V08 I05.T2 key not compared", "if (expected === undefined || canonical(j.assessor) !== canonical(expected) || !keyOk(j.assessorKey)) flag(", "if (expected === undefined || canonical(j.assessor) !== canonical(expected)) flag("],
  [I, "V09 I05.T2 verifier key free", "a.kind === \"verifier\" ? sameKey(a.key, k)", "a.kind === \"verifier\" ? true"],
  [I, "V10 I05.T2 root key free", "a.kind === \"root\" ? prev.policy.assessorKeys.human.some((x) => sameKey(x, k))", "a.kind === \"root\" ? true"],
  [I, "V11 I05.T2 reviewer key free", "a.kind === \"agent\" ? sender?.reviews !== undefined && sameKey(sender.reviews.key, k)", "a.kind === \"agent\" ? true"],
  // B3 falsification cites a typed finding: I07.2
  [I, "V12 I07.2 finding class not read", " && cited.class === \"invalidated_assumption\";", ";"],
  [I, "V13 I07.2 finding may target another subject", "cited !== undefined && subjectKey(cited.target) === k &&", "cited !== undefined &&"],
  [I, "V14 I07.2 finding judgment need not be authority", "c.kind === \"falsification\" && c.authority.includes(ref.judgment)", "c.kind === \"falsification\""],
  // N1 only commit/integrate accept: I06.T1
  [I, "V15 I06.T1 any kind may accept", "if ((e.kind !== \"commit\" && e.kind !== \"integrate\") || b.event !== e.id) {", "if (b.event !== e.id) {"],
  [I, "V16 I06.T1 basis.event unchecked", "if ((e.kind !== \"commit\" && e.kind !== \"integrate\") || b.event !== e.id) {", "if ((e.kind !== \"commit\" && e.kind !== \"integrate\")) {"],
  [I, "V17 I06.T1 any pre-existing standing skips the check", "if (was !== undefined && was.tier === \"accepted\" && canonical(was.basis) === canonical(b)) continue;", "if (was !== undefined) continue;"],
  // N2 halt frame: I11.T3
  [I, "V18 I11.T3 reason may become true in the halt step", "if (!held) flag(\"I11.T3\"", "if (false) flag(\"I11.T3\""],
  [I, "V19 I11.T3 frame unchecked", "if (!oneHalted || canonical(protectedState(next)) !== canonical(framed)) flag(", "if (!oneHalted) flag("],
  [I, "V20 I11.T3 effect count unchecked", "if (!oneHalted || canonical(protectedState(next)) !== canonical(framed)) flag(", "if (canonical(protectedState(next)) !== canonical(framed)) flag("],
  [I, "V21 I11.T3 anyone may halt cancelled", "const held = reason === \"cancelled\" ? e.actor.kind === \"root\" :", "const held = reason === \"cancelled\" ? true :"],
  [I, "V22 I11.T3 clock may move anywhere", "const framed = { ...protectedState(prev), clock: e.at,", "const framed = { ...protectedState(prev), clock: next.clock,"],
  // N3 Spec premises
  [I, "V23 Spec has no premises", "if (subj.kind === \"artifact\" && subj.ref.id.startsWith(\"spec:\")) {", "if (false) {"],
  // N4 authoritative support: I05.4, I05.5
  [I, "V24 support judgments need not be authoritative", "judgments.every((jid) => authoritativeJudgment(s.judgments[jid])) &&", "true &&"],
  [I, "V25 support refs need not be authoritative", "evidence.every((r) => authoritativeRef(r));", "true;"],
  [I, "V26 support judgment may be a reject", "return j !== undefined && j.verdict === \"accept\" && q !== undefined", "return j !== undefined && q !== undefined"],
  [I, "V27 support judgment's qualification may have another key", "sameKey(q.key, j.assessorKey) && !revoked.has(j.qualification!);", "!revoked.has(j.qualification!);"],
  [I, "V28 support judgment's qualification may be revoked", " && !revoked.has(j.qualification!);", ";"],
  [I, "V29 support ref may be proposed", "return st !== undefined && (st.tier === \"authorized\" || st.tier === \"accepted\") && !invalidAt(", "return st !== undefined && !invalidAt("],
  [I, "V30 support ref may be invalid", " && !invalidAt(s, refKey(r));", ";"],
  // N7 basis equality: I06.4, I07.1
  [I, "V31 I06.4 padding allowed", "if (extra.length !== child.length || child.length > 1) flag(\"I06.4\"", "if (child.length > 1) flag(\"I06.4\""],
  [I, "V32 I06.4 several child aggregates allowed", "if (extra.length !== child.length || child.length > 1) flag(\"I06.4\"", "if (extra.length !== child.length) flag(\"I06.4\""],
  [I, "V33 I07.1 stale through a padded basis", "if ((c.kind === \"dependency\" || c.kind === \"superseded\") && !basisEdge(", "if (false && !basisEdge("],
  // B1 halt frontier: haltFrontier, haltReasonHolds
  [I, "V34 halts ignore the frontier", " && haltFrontier(s).length === 0;", ";"],
  [I, "V35 no_legal_action ignores open questions", "return active.length === 0 && quiet() && !asked();", "return active.length === 0 && quiet();"],
  [I, "V36 frontier: verify row dropped", "if ((writes ? integrable : done).some((t) => !covers(t))) out.push(", "if (false) out.push("],
  [I, "V37 frontier: verify row for any slot kind", "if (!slot.required || slot.kind !== \"deterministic\" || done.length === 0) continue;", "if (!slot.required || done.length === 0) continue;"],
  [I, "V38 frontier: integrate ignores the aggregate", "if (st?.invalid !== undefined || isValidAccepted(st) || aggregate(s, subj, c) !== \"accept\") return false;", "if (st?.invalid !== undefined || isValidAccepted(st)) return false;"],
  [I, "V39 frontier: integrate ignores invalid standing", "if (st?.invalid !== undefined || isValidAccepted(st) || aggregate(", "if (isValidAccepted(st) || aggregate("],
  [I, "V40 frontier: integrate includes accepted subjects", "if (st?.invalid !== undefined || isValidAccepted(st) || aggregate(", "if (st?.invalid !== undefined || aggregate("],
  [I, "V41 frontier: integrate ignores dependencies", "return validityEdges(s, subj).every((d) => depHolds(s, subj, d, true));", "return true;"],
  [I, "V42 frontier: integrate ignores the child DAG", "if (n.childDag !== undefined && !latestDagAccepted(s, n.childDag)) continue;", ""],
  [I, "V43 frontier: integrate ignores workspace freshness and attempt binding", "      if (writes && !integrable.some((t) => acceptsAttempt(s, subj, c, t.id))) continue;\n", ""],
  [I, "V44 frontier: DAG aggregates never counted", "if (ready(dagSubj, agg) && citesIndependentEvidence(s, d, accepts)) out.push(", "if (false) out.push("],
  [I, "V45 aggregate: reject does not outrank accept", "return js.some((j) => j.verdict === \"reject\") ? \"reject\" :", "return false ? \"reject\" :"],
  [I, "V46 aggregate: the work's own agent may accept", " && !(j.assessor.kind === \"agent\" && authors.has(j.assessor.agent)));", ");"],
  // deferred items 15–18
  [I, "V47 I09.7 reserve conservation dropped", "if (b.reserve + fromReserve !== seed.payload.budget.reserve) flag(", "if (false) flag("],
  [I, "V48 I09.7 floor dropped", "if (seed.payload.budget.reserve < s.policy.reviewReserveMin) flag(", "if (false) flag("],
  [I, "V49 I09.8 dropped", "if (r.state === \"settled\" && ACTIVE.has(s.agents[r.actor]?.status ?? \"closed\")) flag(", "if (false) flag("],
  [I, "V50 I11.2 open reservations not counted", "if (r.purpose !== \"work\" || r.state !== \"open\" || attempted.has(r.id) || !a) continue;", "continue;"],
  [I, "V51 I13.4 any ref is independent evidence", "(s.judgments[jid]?.evidence ?? []).some((r) => r.id.startsWith(\"ws:\") && produced.has(", "(s.judgments[jid]?.evidence ?? []).some((r) => true || produced.has("],
  [I, "V52 I03.7 executor may plan", "(a.authoredBy.kind === \"agent\" && a.authoredBy.role !== \"orchestrator\")", "false"],
  [I, "V53 I03.7 controller may plan", "(a.authoredBy.kind === \"controller\" || (", "(false || ("],
  // contract v3 (G0 round 3)
  [I, "X01 I06.3 sheet identity dropped", "if (b.contract.id !== sheetOf(s, st.subject)) flag(\"I06.3\"", "if (false) flag(\"I06.3\""],
  [I, "X02 sheetOf: another agent's attempt produces", "const t = Object.values(s.attempts).find((x) => x.agent === author.agent);", "const t = Object.values(s.attempts).find((x) => x.outputRefs.some((r) => r.id === subj.ref.id));"],
  [I, "X03 sheetOf: an observation attempt produces", "if (!t || t.outcome !== \"completed\" || t.disposition !== \"work\" || ", "if (!t || t.outcome !== \"completed\" || "],
  [I, "X04 sheetOf: an uncompleted attempt produces", "if (!t || t.outcome !== \"completed\" || t.disposition", "if (!t || t.disposition"],
  [I, "X12 sheetOf: the author's attempt need not list the artifact", "  if (!t.outputRefs.some((r) => r.id === subj.ref.id)) return undefined;\n", ""],
  [I, "X05 sheetOf: an artifact never has a sheet", "  if (!subj.ref.id.startsWith(\"art:\")) return undefined;\n", "  return undefined;\n"],
  [I, "X06 I06.T1 an invalid pre-state may be accepted", "if (was?.invalid !== undefined) flag(\"I06.T1\"", "if (false) flag(\"I06.T1\""],
  [I, "X07 I06.T1 re-accepting is allowed", "if (isValidAccepted(was)) flag(\"I06.T1\"", "if (false) flag(\"I06.T1\""],
  [I, "X08 I06.T1 a non-current subject may be accepted", "if (!keyIsCurrent(prev, k)) flag(\"I06.T1\"", "if (false) flag(\"I06.T1\""],
  [I, "X09 I10.5 dropped", "if (node && node.target.allowedWrites.length > 0 && b.integration === undefined) flag(", "if (false) flag("],
  [I, "X10 frontier: artifacts never counted", "if (vs.length > 0 && sheet !== undefined && ready(subj, latestSheet(sheet))) out.push(", "if (false) out.push("],
  [I, "X11 frontier: a DAG commit needs no independent evidence", "if (ready(dagSubj, agg) && citesIndependentEvidence(s, d, accepts)) out.push(", "if (ready(dagSubj, agg)) out.push("],
  // contract v3.1 (D039): the integrated attempt is under the sheet's current contract version
  [I, "Y01 I06.T1 integrate attempt contract unchecked", "if (t && !sameRef(t.contract, b.contract)) integrationStale = true;", ""],
  [I, "Y02 I06.T1 integrate attempt contract compares the sheet id only", "if (t && !sameRef(t.contract, b.contract)) integrationStale = true;", "if (t && t.contract.id !== b.contract.id) integrationStale = true;"],
  // contract v3.4 (G1 round 1): D094 attempt binding, D095 running senders, D096 produced evidence
  [I, "Z01 I10.6 dropped", "if (s.judgments[jid]?.attempt !== g.attempt) flag(\"I10.6\"", "if (false) flag(\"I10.6\""],
  [I, "Z02 I10.6 any named attempt suffices", "if (s.judgments[jid]?.attempt !== g.attempt) flag(\"I10.6\"", "if (s.judgments[jid]?.attempt === undefined) flag(\"I10.6\""],
  [I, "Z03 I03.T2 dropped", "if (e.actor.kind === \"agent\" && prev.agents[e.actor.agent]?.status !== \"running\") flag(\"I03.T2\"", "if (false) flag(\"I03.T2\""],
  [I, "Z04 I03.T2 a queued or waiting actor may act (v3.3)", "prev.agents[e.actor.agent]?.status !== \"running\") flag(\"I03.T2\"", "!([\"queued\", \"running\", \"waiting\"] as string[]).includes(prev.agents[e.actor.agent]?.status ?? \"\")) flag(\"I03.T2\""],
  [I, "Z05 I13.4 the seed head counts", "r.id.startsWith(\"ws:\") && produced.has(`${r.id}@${r.v}`)));", "r.id.startsWith(\"ws:\") && (produced.has(`${r.id}@${r.v}`) || r.v === 1)));"],
  [I, "Z06 I13.4 any revision of the DAG counts", "(g.node.dag.id === dag.id && g.node.dag.v === dag.v) || below.has(g.node.dag.id))", "g.node.dag.id === dag.id || below.has(g.node.dag.id))"],
  [I, "Z07 I13.4 a delegated DAG's versions never count", "|| below.has(g.node.dag.id))\n", ")\n"],
  [I, "Z08 I13.4 delegation is followed one level only", "    for (const rev of s.artifacts.dag[id] ?? []) for (const n of rev.content.nodes) if (n.childDag) todo.push(n.childDag);\n", ""],
  [I, "Z09 verify row: any judgment covers an attempt of a workspace-writing node", "(!writes || j.attempt === t.id));", "true);"],
  [I, "Z10 verify row: an attempt that can never integrate still owes a judgment", "if ((writes ? integrable : done).some((t) => !covers(t))) out.push(", "if (done.some((t) => !covers(t))) out.push("],
  [I, "Z11 halt integrate row needs no judgment of the attempt", "if (writes && !integrable.some((t) => acceptsAttempt(s, subj, c, t.id))) continue;", "if (writes && integrable.length === 0) continue;"],
  [I, "Z12 acceptsAttempt: an accept of any attempt counts", "j.verdict === \"accept\" && j.attempt === attemptId && applicable(", "j.verdict === \"accept\" && j.attempt !== undefined && applicable("],
  [I, "Z13 acceptsAttempt: the accept need not be applicable", "j.verdict === \"accept\" && j.attempt === attemptId && applicable(s, j, slot, revoked) && ", "j.verdict === \"accept\" && j.attempt === attemptId && "],
  [I, "Z14 acceptsAttempt: the work's own author may judge it", "applicable(s, j, slot, revoked) && !(j.assessor.kind === \"agent\" && authors.has(j.assessor.agent))));\n}", "applicable(s, j, slot, revoked)));\n}"],
  // contract v3.5 (FV05): I03.8, I06.T2, the three integrate conjuncts of I06.T1, I08.T4, I11.8, I13.6
  [I, "P01 I03.8 the node must exist in the pinned revision", "if (!d || !n || !sameRef(n.contract, a.assignment.contract)) flag(\"I03.8\"", "if (!sameRef(n?.contract ?? a.assignment.contract, a.assignment.contract)) flag(\"I03.8\""],
  [I, "P02 I03.8 the pin need not be the node's contract", "if (!d || !n || !sameRef(n.contract, a.assignment.contract)) flag(\"I03.8\"", "if (!d || !n) flag(\"I03.8\""],
  [I, "P03 I06.T1 integrate: the attempt need not be completed", "if (t && t.outcome !== \"completed\") flag(", "if (false) flag("],
  [I, "P04 I06.T1 integrate: the attempt may be another node's", "if (t && (t.node.dag.id !== n.dag.id || t.node.dag.v !== n.dag.v || t.node.node !== n.node)) flag(", "if (false) flag("],
  [I, "P05 I06.T1 integrate: the reservation need not be work", "if (t && prev.reservations[t.reservation]?.purpose !== \"work\") flag(", "if (false) flag("],
  [I, "P06 I06.T2 a commit may accept other subjects", "if (!(isValidAccepted(was) && canonical(was!.basis) === canonical(st.basis))) flag(\"I06.T2\"", "if (false) flag(\"I06.T2\""],
  [I, "P07 I08.T4 an item may vanish", "if (n === undefined) { flag(\"I08.T4\"", "if (n === undefined) { void ((\"I08.T4\") as string); if (false) flag(\"I08.T4\""],
  [I, "P08 I08.T4 questions may be rewritten", "if (!keptQuestions) flag(\"I08.T4\"", "if (false) flag(\"I08.T4\""],
  [I, "P09 I08.T4 any event may change an item", "if (!ok) flag(\"I08.T4\"", "if (false) flag(\"I08.T4\""],
  [I, "P10 I11.8 judged by any judgment, not one naming the attempt", "j.slot === slot.id && j.attempt === t.id && subjectKey(j.subject) === nk", "j.slot === slot.id && subjectKey(j.subject) === nk"],
  [I, "P11 I11.8 dropped", "if (!judged) flag(\"I11.8\"", "if (false) flag(\"I11.8\""],
  [I, "P12 I13.6 judgments need not be filed under their subject's sheet", "if (sheetOf(s, j.subject) !== j.contract.id) flag(\"I13.6\"", "if (false) flag(\"I13.6\""],
];
const args = process.argv.slice(2);
const check = args.includes("--check");
const only = args.filter((a) => a !== "--check");
let bad = 0;
try {
  for (const [file, name, from, to] of muts) {
    if (only.length && !only.some((p) => name.startsWith(p))) continue;
    if (orig[file].split(from).length !== 2) { console.log(`${name}: PATTERN NOT FOUND OR NOT UNIQUE`); bad++; continue; }
    if (check) continue;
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
if (check) console.log(bad === 0 ? `all ${muts.length} patterns apply exactly once` : `${bad} pattern(s) missing or not unique`);
else console.log(bad === 0 ? "every weakening turns the suite red" : `${bad} weakening(s) survived or did not apply`);
process.exit(bad === 0 ? 0 : 1);

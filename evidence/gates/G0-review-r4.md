# G0 review, round 4: the research contract (contract v3)

**Independent agent review (not human).** Reviewer: a fresh subagent that wrote neither FV01, any of its revisions, nor rounds 1–3 of this review. Inputs: the repo at commit `f6b879f`, `docs/contract-v3.md` (with a diff against `d0e96a5:docs/contract-v2.md`), `contract/invariants.ts`, `contract/guards.ts`, `docs/assumptions.md`, `tests/fixtures/states.ts`, `tests/fv01-g0r3-regressions.test.ts`, `evidence/defects.md` (D029–D038), `evidence/gates/carry-forward.md` and `evidence/gates/G0-review-r3.md`. Date: 2026-12-07.

**The bar (the whole bar, unchanged from round 3).** G0 passes when (a) every I01–I13 and G01–G03 has an executable predicate or a documented assumption that constrains the intended behaviour and that some concrete trace can violate; (b) the contract is specific enough that FV02 and FV03 can be built in parallel without systematically disagreeing on legality, rejection reasons, frontier or halt; (c) no parent or sub-spec claim is weakened without disclosure. A finding blocks only if it breaks (a), (b) or (c). Items in `carry-forward.md` block only if v3 made them worse.

## Verdict: REVISE (one blocking finding; it predates v3 and the fix is text-sized)

- **B1 (r3) and B2 (r3) are fixed, and the fixes hold for variants.** I reran every round-3 probe unchanged. Each output matches the D037 closing note. Eleven variants (G1a–G2i, X1, X2), with other IDs, nodes, sheets, slot kinds and authorship paths, behave as §6.1 and the `integrate` row say (table below).
- **(a) holds.** The new clauses I06.3 (sheet identity) and I10.5 are both executable, and each has a violating example. Their weakenings are killed: `X01 I06.3 sheet identity dropped: KILLED` and `X09 I10.5 dropped: KILLED`, as well as the `sheetOf` weakenings X02–X05 and X12.
- **(b) fails in one place, B1 (r4).** The `integrate` row does not require the integrated attempt to be under the sheet's current contract version. `haltFrontier` and the §8.4 text do require it. So after a sheet refine, `integrate` is legal under the row while the frontier is empty, and a `blocked_on_human` halt from the same pre-state also passes every predicate. Contract §8.4 claims that `haltFrontier` decides legality exactly and that FV02 and FV03 must agree with it on every halt. That claim is false for this state. The state is reachable whenever root re-versions a workspace node's sheet after its work completes, and every required slot of the new version is deterministic or human. The gap was in v2 as well, and round 3 did not report it. Its precedent is round-3 B2: a row omits a check that another part of the contract states, and no predicate decides between the two. It is not in `carry-forward.md`, so it is assessed on the bar alone.
- **(c)** holds for everything v3 changed. B1 (r4) also narrows parent §6.2 ("no legal productive action") without disclosure, but only under the row's reading. That is the same conditional pattern as round-3 B1, point 3.
- **No v3 regression blocks.** The §6.1 `sheetOf` rule, the artifact candidates in the halt frontier, I06.3, I10.5, the reordered `integrate` checks and the D038 author binding each behave as written. I found three non-blocking items (N1–N3 below).

After B1 (r4) I see no other blocker. The fix is one row precondition plus one I06.T1 conjunct, or the opposite choice written into the frontier. A focused recheck of B1 (r4) is enough.

## Commands and output

Every command ran from the repo root. Before and after this review, `git status --short` printed only ` M evidence/coordination-log.md`. That change predates this review and is not the reviewer's. `npm run weaken` ran alone, with no other process using the checkout.

```
$ npm run typecheck   → tsc --noEmit -p .  (exit 0, no output)
$ npm test            → Test Files 7 passed (7) / Tests 284 passed (284)
$ npm run weaken      → exit 0; 139 lines ": KILLED" (round 3: 127), no other result line; last line "every weakening turns the suite red"
```

## Round-3 blocking findings: confirmed fixed

The round-3 appendix scripts were extracted byte for byte from `G0-review-r3.md` (`probe-r3e`, `probe-r3`, `probe-r3b`, `probe-r3c`, `probe-r3d`) and rerun at `f6b879f`:

```
B1-P4' blocked_on_human holds, halt frontier: {"holds":false,"f":["cand:integrate:artifact:art:lib@1"]}
N1 integrate of a rejected node: invalid kept, tier accepted, head advanced: {"t":["I06.T1"],"s":[]}
P1 n:research accepted under sheet:build (another node's weaker sheet): ["I06.3"]
P2 commit (not integrate) accepts workspace-writing n:spike ...: {"t":[],"s":["I10.5"]}        (clean pre-state, probe-r3d)
P3 commit of n:research (already accepted) also accepts dag:child@1: {"t":[],"s":[]}          (N4, carried forward)
P4 art:lib aggregate accept under sheet:spike ...: {"holds":true,"f":[],"s":["I05.6"]}           (art:lib has no producer, so no sheet: correct)
P4c art:lib accepted under sheet:build: ["I06.3"]
P5 ["I04.2"]; P6 {"free":91,"holds":true,...}; P7 []; P7b []                                     (N6, N7, carried forward)
P8 accepted re-commit: {"t":["I06.T1"],"s":[]};  P8 same event rejected invalid_lifecycle: {"t":[],"s":[]}
B3g-a..d and B2g-a..b (round-2 generality): unchanged, each flagged
```

Generality (`probe-r4.mts`, appendix). The variants use another artifact (`art:y`), node (`n:build`), sheet (`sheet:build`), executor (`ag:y`, a child of `ag:neon2`) and slot kind (deterministic, test-runner):

| # | Variant | Output | Reading |
|---|---|---|---|
| G1a | `art:y`, the output of `ag:y`'s completed work attempt on `n:build`, with an applicable verifier accept. Nothing active, one open question | `{"sheet":"sheet:build","s":[],"f":["cand:integrate:artifact:art:y@1","cand:verify:…/n:build/slot:test"],"h":false}` | B1 fixed generally: the artifact is commit-ready, so the halt is blocked. The `verify` candidate is legitimate, because `at:y` is a work attempt on `n:build` |
| G1a′ / G1a″ | `art:y` accepted under `sheet:build` / under `sheet:spike` | `[]` / `["I04.1","I04.2","I06.3"]` | Sheet identity holds for artifacts |
| G1b | The same, but `art:y` authored by the orchestrator `ag:neon2` (no attempt) | `{"sheet":null,"f":["cand:verify:…"],"h":false}`. No artifact candidate | As §6.1 says |
| G1c | The producing attempt has `disposition: observation` | `{"sheet":null,"f":[]}` | As §6.1 says |
| G1d | D038: `at:claude` (another agent, another node) relists `art:y`. `art:y` is accepted under `sheet:build` | `{"sheet":"sheet:build","s":[]}` | D038 binding holds |
| G1e | The orchestrator refines `art:y` to v2 | `{"v1":"sheet:build","v2":null,"s":[],"f":[…verify only]}` | Consistent with §6.1, but undisclosed (N1) |
| G2g | `commit` of a different node, `n:research`, which is `rejected` in a clean pre-state | `{"pre":[],"t":["I06.T1"],"s":[]}` | B2 fixed generally, and also on `commit` |
| G2h | `integrate` of rejected `n:spike` that also deletes `invalid` | `{"pre":[],"t":["I06.T1","I08.T1"]}` | Both the permanence and the freshness rules fire |
| G2i | `integrate` of `n:spike@2` after a replan to `dag:root@3` | `{"pre":[],"t":["I06.T1"]}` | The new currency conjunct fires |
| X1 | An accepted `commit` step of `art:y` from the G1a state | `{"t":[],"s":[]}` | The new frontier candidate is a clean accepted step, so the frontier's claim is correct |
| X2 | `dag:child` accepted under the node sheet `sheet:c1` (the I13.4 half moved to I06.3) | `["I04.1","I04.2","I06.3"]` | Nothing was lost in the move |

## Blocking finding

### B1 (r4). The `integrate` row and the halt frontier disagree on the attempt's contract version, so legality, frontier and halt are unpinned after a sheet refine

Text:

- `docs/contract-v3.md:267` (`integrate`): "Attempt `work`, `completed`, for this node → `invalid_lifecycle`" and "attempt epoch = actor epoch". Neither these nor any later check names the attempt's contract. "The judged contract is the sheet's current version" is about the judgments, not the attempt.
- `docs/contract-v3.md:328` (§8.4 halt frontier): "For a node with `allowedWrites`, some completed work attempt **under the current contract** has its agent's current epoch, a candidate whose parent is the workspace's current head …". `contract/invariants.ts:378` (`workAttempts`) filters on `sameRef(t.contract, c)` with `c` the latest sheet version.
- `docs/contract-v3.md:330`: "`haltFrontier` decides it exactly, and FV02's `isLegal` and FV03's oracle must agree with it on every halt."
- I06.T1's `integrationStale` (`invariants.ts`, I06.T1 block) checks the attempt's disposition, epoch, candidate parent and base, but not its contract.

Probe N-C (`probe-r4.mts`), the minimal form. The pre-state is `populatedState` before `ig:1`, with nothing active and one open question. The executor `ag:claude` returned a completed work attempt under `sheet:spike@1`. Root then refines `sheet:spike` to v2 with a single human `slot:human` (root may change slots, `:255`), and root records an accept on `n:spike` under v2 through `recordJudgment`. Only root acts. N-B is the same probe with v2 = {deterministic `slot:test`, human `slot:human`}. There, the verifier records `slot:test` without a `verify` candidate, because that row also needs an attempt under the current contract (`:317`), which is the situation §6.1 already describes for artifacts. Neither probe uses a reviewer, because a reviewer judges only under its assignment contract (`:264`), and that is the node's pinned v1. Every row check holds: the attempt is work, completed and for this node; the node is in the current revision; it is not invalid and not accepted; the epoch is 0 = 0; the candidate parent `ss:0` is the head; the write-set is within `allowedWrites`; the workspace is the DAG's; the sheet is `sheetOf`; the contract is current; the dependencies hold; and the aggregate is `accept` under v2.

```
N-C pre (clean, frontier, blocked_on_human) / integrate (t, s): {"pre":{"s":[],"f":[],"h":true},"int":{"t":[],"s":[]}}
N-B pre: clean / frontier / blocked_on_human: {"s":[],"f":[],"h":true}
N-B integrate (row-legal …) (t, s): {"t":[],"s":[]}
N-B halt blocked_on_human from the same pre-state (t, s): {"t":[],"s":[]}
```

(N-A, the same probe with a reviewer judgment under v2, prints the same output. It is not reachable, because of `:264`, and B1 (r4) does not rely on it.)

Consequences:

1. **Legality.** An FV02 that reads `:267` literally accepts this `integrate`. An FV02 that reads `:328` and `:330` rejects it, with a reason the contract never names. No predicate decides between them.
2. **Frontier and halt.** FV03's oracle, built from §8.4, lists no candidate, so it accepts a `blocked_on_human` halt. That halt passes I11.T3, even though under the row a controller `integrate` is legal. This is the same shape as round-3 B1, point 3, and it narrows parent §6.2 without disclosure under the row's reading.
3. **Not a corner.** A new contract version after work completes is the route A15 and §6 name for clearing a veto. Sub-spec S04 ("stronger Results Sheet") exercises sheet re-versioning, although a v2 that keeps a required semantic slot cannot be filled without a replan (`:264`), and then both readings agree. Under the frontier's reading, a workspace-writing node can never be accepted after a sheet refine without a replan. This is derived from `:257` (`assignment.contract = node.contract`, which stays v1 in the existing DAG revision) and the fixture, not run. Under the row's reading, the node can be accepted. FV04 would get different outcomes depending on which reading the reducer chose.

**Fix (pick one and write it):**

1. (Matches the current frontier.) Add to the `integrate` row: "the attempt's contract is the sheet's current version → `stale_contract`", placed after the contract-currency check. Add the conjunct `!sameRef(t.contract, b.contract)` to I06.T1's `integrationStale`, with one violating example built like N-B. State in §6 or A15 that, for a workspace-writing node, a strengthened contract clears a veto only through a replan, because spawns pin `node.contract`.
2. (Matches the current row.) Drop `sameRef(t.contract, c)` from the `integrate` half of `haltFrontier` (keep it for `verify`), and change `:328` to "some completed work attempt for this node".

Either way, add N-C as a regression test.

## Non-blocking findings

| # | Finding | Where | Probe | Suggested handling |
|---|---|---|---|---|
| N1 | An orchestrator's `refine` of an executor's output makes the logical artifact uncommittable for good. v1 is no longer current (`stale_version`). v2's author has no completed work attempt listing it, so v2 has no sheet. If v1 was already accepted, it stays valid but is no longer current, so the `extract` row ("valid accepted current") stops listing it. `refine` lets orchestrators refine any `other` artifact. §6.1 discloses the orchestrator-assumption case but not this one. FV02 and FV03 agree through `sheetOf`, so (b) holds | `docs/contract-v3.md` §6.1, `refine` row | G1e: `{"v1":"sheet:build","v2":null,…}` | One §6.1 bullet. FV04 S05 should report it |
| N2 | §6.1 says "an orchestrator's assumption" has no sheet. That is true only while the orchestrator's own completed work return does not list the assumption in `outputRefs`. Orchestrators do return | §6.1 consequences, §18 | X3: `ag:neon2` returns completed work on `n:build` listing its own `art:assume2` → `sheetOf` = `"sheet:build"` | Reword it as "an artifact whose author has no completed work attempt listing it" |
| N3 | (Text only: there is no reducer yet to produce reasons.) The reason for an invalid node outside the current revision differs by kind. `commit` checks invalidity before currency (`invalid_lifecycle`). `integrate` checks currency first (`stale_version`, right after the attempt check). Each row is explicit, and §8.1 pins left-to-right order, so this is not a disagreement. It is a trap for an FV03 that shares one helper between the two rows | `:266`, `:267` | none needed | FV03 note only |

## v3 regressions checked (none found)

- **§6.1 `sheetOf`.** It is stable under legal events. Its inputs are the stamped `authoredBy`, an immutable attempt (I03.5, one per actor), the reservation purpose and an immutable DAG version. G1d confirms that a relisting by another agent changes nothing. Before the author's attempt completes, an artifact has no sheet, and it gains one only through its author's own return.
- **Halt frontier artifact candidates.** `ready` covers every `commit` precondition that applies to an `other` artifact. Not invalid, not valid accepted, dependencies with currency and aggregate `accept` under the latest sheet are each checked directly. The latest version gives currency, and an `accept` aggregate implies a required slot. The removed verdict filter in the DAG evidence check is equivalent, because an `accept` aggregate excludes any applicable reject or uncertain on a required slot.
- **I06.3.** No legal v2 trace in the suite trips it. Specs, Ideas and Problems now have no sheet. A grep found no requirement for an accepted Spec, Idea or Problem in the parent, the sub-spec or `contract/scenario.ts`. That is a grep, not a full read. Reuse goes through DAGs and `other` artifacts. The I06.1 premise text about "a Spec's selected Ideas" is now unreachable for accepted Specs but harmless.
- **I10.5.** `n:build` (delegating, with `allowedWrites`) can now be accepted only through `integrate`. v2 already stated that in its On-acceptance column, so the rule is not new.
- **Reordered `integrate` checks.** The v3-marked checks keep `commit`'s relative order (invalidity, sheet, contract, empty, dependencies, child) and `commit`'s reasons, as the row claims.
- **D038 author binding.** See G1b, G1c and G1d.
- **S01 witness.** The §8.5 text was updated, and `tests/fv01-witness.test.ts` passes.

## Additions to the carry-forward list

- **Contract (with the B1 (r4) fix):** pick the attempt-contract rule, write it in the `integrate` row or the frontier, and add N-C (and N-B) as regression tests. Add the N1 bullet and the N2 rewording to §6.1.
- **FV02:** whichever B1 (r4) reading is chosen, `isLegal(integrate)` must equal membership in `haltFrontier` on N-B and N-C.
- **FV03:** keep the `commit` and `integrate` precondition orders separate (N3). Generate the sheet-refine-after-work path (N-B, N-C) as a frontier and halt case.
- **FV04:** S04 must state the expected outcome when a sheet is strengthened after a workspace node's work completes, either a replan or an `integrate` with the old attempt (B1 (r4)). S05 should report artifacts made uncommittable by an orchestrator `refine` (N1).
- **FV07:** under fix 1, the `stale-commit-recheck` mutant must be killed on an `integrate` with an old-contract attempt.

## Appendix: `probe-r4.mts`

Run from the repo root with `npx tsx <file>`, and never while `npm run weaken` runs. The round-3 scripts were rerun unchanged from the `G0-review-r3.md` appendix. Full output:

```
G1a art:y (executor on n:build) sheetOf / clean / frontier / blocked_on_human: {"sheet":"sheet:build","s":[],"f":["cand:integrate:artifact:art:y@1","cand:verify:node:dag:root@2/n:build/slot:test"],"h":false}
G1a' art:y accepted under sheet:build: []
G1a'' art:y accepted under sheet:spike (another node's sheet): ["I04.1","I04.2","I06.3"]
G1b art:y authored by orchestrator ag:neon2 (no attempt): sheetOf / frontier / blocked_on_human: {"sheet":null,"f":["cand:verify:node:dag:root@2/n:build/slot:test"],"h":false}
G1c producing attempt is an observation: sheetOf / frontier: {"sheet":null,"f":[]}
G1d (D038) at:claude relists art:y: sheetOf / accepted state clean: {"sheet":"sheet:build","s":[]}
G1e orchestrator refine of art:y: sheetOf v1 / v2, clean, frontier: {"v1":"sheet:build","v2":null,"s":[],"f":["cand:verify:node:dag:root@2/n:build/slot:test"]}
G2g commit of rejected n:research (pre clean?, t, s): {"pre":[],"t":["I06.T1"],"s":[]}
G2h integrate of rejected n:spike that also clears invalid (pre, t, s): {"pre":[],"t":["I06.T1","I08.T1"]}
G2i integrate of n:spike@2 after replan to v3 (pre, t): {"pre":[],"t":["I06.T1"]}
N-A pre: clean / frontier / blocked_on_human (at:claude under sheet:spike@1, aggregate accept under @2): {"s":[],"f":[],"h":true}
N-A integrate with the @1 attempt, judged under @2 (t, s): {"t":[],"s":[]}
N-A the controller halts blocked_on_human instead (t): []
N-B pre: clean / frontier / blocked_on_human: {"s":[],"f":[],"h":true}
N-B integrate (row-legal: attempt work+completed for the node, epoch, base, write-set, aggregate accept under v2) (t, s): {"t":[],"s":[]}
N-B halt blocked_on_human from the same pre-state (t, s): {"t":[],"s":[]}
X1 accepted commit of art:y from G1a (t, s): {"t":[],"s":[]}
X2 dag:child accepted under sheet:c1 instead of sheet:child: ["I04.1","I04.2","I06.3"]
X3 (N2) orchestrator ag:neon2 returns completed work listing its own assumption art:assume2: sheetOf: "sheet:build"
N-C pre (clean, frontier, blocked_on_human) / integrate (t, s): {"pre":{"s":[],"f":[],"h":true},"int":{"t":[],"s":[]}}
```

```ts
const R = "/home/ubuntu/code/coding-agent/fv-prototype";
const { invariantViolations, transitionViolations, haltReasonHolds, haltFrontier, sheetOf } = await import(`${R}/contract/invariants.ts`);
const { populatedState, replannedState } = await import(`${R}/tests/fixtures/states.ts`);
const { KEY } = await import(`${R}/tests/fixtures/world.ts`);
const clone = (x: any) => JSON.parse(JSON.stringify(x));
const mut = (f: (s: any) => void, base: any = populatedState) => { const c = clone(base); f(c); return c; };
const cl = (s: any) => [...new Set(invariantViolations(s).map((v: any) => v.clause))].sort();
const tl = (p: any, n: any) => [...new Set(transitionViolations(p, n).map((v: any) => v.clause))].sort();
const show = (name: string, v: unknown) => console.log(`${name}: ${JSON.stringify(v)}`);
const nothing = (s: any) => { for (const a of Object.values<any>(s.agents)) if (["queued", "running", "waiting"].includes(a.status)) a.status = "cancelled"; s.slots.holders = []; };
const q = (s: any) => { s.reviewQueue["rq:dag:root@1/cp:review"].questions.push({ id: "qn:9", target: { kind: "problem", ref: { id: "p:root", v: 1 } }, alternatives: [], status: "open" }); };
const accept = (n: any, key: string, subj: any, contract: any, judgments: any, quals: string[], event: string) => {
  n.standing[key] = { subject: subj, tier: "accepted", basis: { contract, judgments, deps: [], qualifications: quals, event } };
};

// ---- B1 generality: a different artifact (art:y), node (n:build), sheet (sheet:build), executor (ag:y), slot kind (deterministic)
const Y = { kind: "artifact", ref: { id: "art:y", v: 1 } };
const YK = "artifact:art:y@1";
const withY = (opts: { author?: any; disposition?: string; relist?: boolean } = {}) => mut((n) => {
  nothing(n); q(n);
  const byY = opts.author ?? { kind: "agent", agent: "ag:y", role: "executor" };
  n.agents["ag:y"] = { ...clone(n.agents["ag:claude"]), id: "ag:y", parent: "ag:neon2", reservation: "rs:y", status: "closed",
    assignment: { ...n.agents["ag:claude"].assignment, node: "n:build", contract: { id: "sheet:build", v: 1 } } };
  n.agents["ag:neon2"].children.push("ag:y");
  n.reservations["rs:y"] = { ...clone(n.reservations["rs:claude"]), id: "rs:y", actor: "ag:y", parent: "rs:neon2", envelope: 2, held: 0, charged: 2, baseSnapshot: "ss:1", contract: { id: "sheet:build", v: 1 } };
  n.reservations["rs:neon2"].held -= 2; n.budget.spent += 2;
  n.attempts["at:y"] = { id: "at:y", reservation: "rs:y", agent: "ag:y", node: { dag: { id: "dag:root", v: 2 }, node: "n:build" }, contract: { id: "sheet:build", v: 1 },
    epoch: 0, outcome: "completed", outputRefs: [{ id: "art:y", v: 1 }], observations: [], actual: 2, disposition: opts.disposition ?? "work" };
  n.sheets["sheet:build"].attempts.push("at:y");
  n.artifacts.other["art:y"] = [{ ...clone(n.artifacts.other["art:obs"][0]), id: "art:y", authoredBy: byY }];
  n.standing[YK] = { subject: Y, tier: "proposed" };
  n.judgments["j:y"] = { ...clone(n.judgments["j:test"]), id: "j:y", subject: Y, contract: { id: "sheet:build", v: 1 }, findings: [], evidence: [{ id: "art:y", v: 1 }] };
  n.sheets["sheet:build"].judgments.push("j:y");
  if (opts.relist) n.attempts["at:claude"].outputRefs.push({ id: "art:y", v: 1 });
});
{
  const s = withY();
  show("G1a art:y (executor on n:build) sheetOf / clean / frontier / blocked_on_human", { sheet: sheetOf(s, Y), s: cl(s), f: haltFrontier(s), h: haltReasonHolds(s, "blocked_on_human") });
  show("G1a' art:y accepted under sheet:build", cl(mut((n) => accept(n, YK, Y, { id: "sheet:build", v: 1 }, { "slot:test": "j:y" }, ["q:vitest"], "ev:c-y"), s)));
  show("G1a'' art:y accepted under sheet:spike (another node's sheet)", cl(mut((n) => accept(n, YK, Y, { id: "sheet:spike", v: 1 }, { "slot:test": "j:y" }, ["q:vitest"], "ev:c-y"), s)));
  const o = withY({ author: { kind: "agent", agent: "ag:neon2", role: "orchestrator" } });
  show("G1b art:y authored by orchestrator ag:neon2 (no attempt): sheetOf / frontier / blocked_on_human", { sheet: sheetOf(o, Y) ?? null, f: haltFrontier(o), h: haltReasonHolds(o, "blocked_on_human") });
  const ob = withY({ disposition: "observation" });
  show("G1c producing attempt is an observation: sheetOf / frontier", { sheet: sheetOf(ob, Y) ?? null, f: haltFrontier(ob) });
  const rl = withY({ relist: true });
  const rlAcc = mut((n) => accept(n, YK, Y, { id: "sheet:build", v: 1 }, { "slot:test": "j:y" }, ["q:vitest"], "ev:c-y"), rl);
  show("G1d (D038) at:claude relists art:y: sheetOf / accepted state clean", { sheet: sheetOf(rl, Y), s: cl(rlAcc) });
  // orchestrator refines the executor's output: v1 no longer current, v2 has no sheet
  const rf = mut((n) => { n.artifacts.other["art:y"].push({ ...clone(n.artifacts.other["art:y"][0]), v: 2, previous: { id: "art:y", v: 1 }, authoredBy: { kind: "agent", agent: "ag:neon2", role: "orchestrator" } });
    n.standing["artifact:art:y@2"] = { subject: { kind: "artifact", ref: { id: "art:y", v: 2 } }, tier: "proposed" }; }, s);
  show("G1e orchestrator refine of art:y: sheetOf v1 / v2, clean, frontier", { v1: sheetOf(rf, Y), v2: sheetOf(rf, { kind: "artifact", ref: { id: "art:y", v: 2 } }) ?? null, s: cl(rf), f: haltFrontier(rf) });
}

// ---- B2 generality
const SK = "node:dag:root@2/n:spike";
const RK = "node:dag:root@2/n:research";
const research = { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:research" };
const preSpike = (f: (s: any) => void = () => {}) => mut((s) => {
  delete s.integrations["ig:1"]; s.artifacts.workspace["ws:root"].pop(); delete s.standing[SK];
  delete s.standing["artifact:art:impl@1"]; s.standing["artifact:art:assume@1"] = { subject: { kind: "artifact", ref: { id: "art:assume", v: 1 } }, tier: "authorized" };
  f(s);
});
const integrateStep = (before: any, f: (n: any) => void, id = "ev:int-x") => mut((n) => {
  const e = { id, at: 130, kind: "integrate", actor: { kind: "controller" }, payload: { integration: "ig:7", workspace: "ws:root", node: { dag: { id: "dag:root", v: 2 }, node: "n:spike" }, attempt: "at:claude", sheet: "sheet:spike" } };
  n.log.push({ event: e, disposition: { kind: "accepted" }, fuel: 2, effects: [] }); n.fuel.remaining -= 2; n.clock = 130;
  const b = clone(populatedState.standing[SK].basis); b.event = id; b.integration = "ig:7";
  n.standing[SK] = { ...(n.standing[SK] ?? { subject: populatedState.standing[SK].subject }), tier: "accepted", basis: b };
  n.integrations["ig:7"] = { ...clone(populatedState.integrations["ig:1"]), id: "ig:7" };
  n.artifacts.workspace["ws:root"].push(clone(populatedState.artifacts.workspace["ws:root"][1]));
  f(n);
}, before);
{
  // g: commit (not integrate) of a different node, n:research, rejected in the pre-state
  const before = mut((s) => {
    s.judgments["j:rej-r"] = { ...clone(s.judgments["j:research"]), id: "j:rej-r", verdict: "reject" }; s.sheets["sheet:research"].judgments.push("j:rej-r");
    s.standing[RK] = { subject: research, tier: "authorized", invalid: { kind: "rejected", cause: { kind: "required_reject", judgment: "j:rej-r" }, event: "ev:rej-r" } };
    delete s.standing[SK]; delete s.integrations["ig:1"]; s.artifacts.workspace["ws:root"].pop();
    delete s.standing["artifact:art:impl@1"]; s.standing["artifact:art:assume@1"] = { subject: { kind: "artifact", ref: { id: "art:assume", v: 1 } }, tier: "authorized" };
  });
  const after = mut((n) => {
    n.log.push({ event: { id: "ev:c-r", at: 130, kind: "commit", actor: { kind: "controller" }, payload: { subject: research, sheet: "sheet:research" } }, disposition: { kind: "accepted" }, fuel: 2, effects: [] });
    n.fuel.remaining -= 2; n.clock = 130;
    n.standing[RK] = { ...n.standing[RK], tier: "accepted", basis: { ...clone(populatedState.standing[RK].basis), event: "ev:c-r" } };
  }, before);
  show("G2g commit of rejected n:research (pre clean?, t, s)", { pre: cl(before), t: tl(before, after), s: cl(after) });
  // h: integrate of rejected n:spike that also drops the invalid field
  const pre = preSpike((s) => {
    s.judgments["j:rej"] = { ...clone(s.judgments["j:test"]), id: "j:rej", verdict: "reject", findings: [] }; delete s.judgments["j:rej"].qualification; s.sheets["sheet:spike"].judgments.push("j:rej");
    s.standing[SK] = { subject: populatedState.standing[SK].subject, tier: "authorized", invalid: { kind: "rejected", cause: { kind: "required_reject", judgment: "j:rej" }, event: "ev:rej" } };
  });
  show("G2h integrate of rejected n:spike that also clears invalid (pre, t, s)", { pre: cl(pre), t: tl(pre, integrateStep(pre, (n) => { delete n.standing[SK].invalid; })) });
  // i: integrate of n:spike@2 after a replan to dag:root@3 (not current)
  const preR = mut((s) => { delete s.integrations["ig:1"]; s.artifacts.workspace["ws:root"].pop(); delete s.standing[SK]; delete s.standing["artifact:art:impl@1"];
    s.standing["artifact:art:assume@1"] = { subject: { kind: "artifact", ref: { id: "art:assume", v: 1 } }, tier: "authorized" }; }, replannedState);
  show("G2i integrate of n:spike@2 after replan to v3 (pre, t)", { pre: cl(preR), t: tl(preR, integrateStep(preR, () => {})) });
}

// ---- New: the integrate row does not require the attempt to be under the current contract; haltFrontier does
{
  const pre = preSpike((s) => {
    nothing(s); q(s);
    const v2 = { ...clone(s.artifacts.results["sheet:spike"][0]), v: 2, previous: { id: "sheet:spike", v: 1 }, authoredBy: { kind: "root" } };
    s.artifacts.results["sheet:spike"].push(v2);
    s.standing["artifact:sheet:spike@2"] = { subject: { kind: "artifact", ref: { id: "sheet:spike", v: 2 } }, tier: "authorized" };
    s.judgments["j:test2"] = { ...clone(s.judgments["j:test"]), id: "j:test2", contract: { id: "sheet:spike", v: 2 }, findings: [] };
    s.judgments["j:review2"] = { ...clone(s.judgments["j:review"]), id: "j:review2", contract: { id: "sheet:spike", v: 2 } };
    s.sheets["sheet:spike"].judgments.push("j:test2", "j:review2");
  });
  show("N-A pre: clean / frontier / blocked_on_human (at:claude under sheet:spike@1, aggregate accept under @2)", { s: cl(pre), f: haltFrontier(pre), h: haltReasonHolds(pre, "blocked_on_human") });
  const after = integrateStep(pre, (n) => { n.standing[SK].basis.contract = { id: "sheet:spike", v: 2 }; n.standing[SK].basis.judgments = { "slot:test": "j:test2", "slot:review": "j:review2" }; });
  show("N-A integrate with the @1 attempt, judged under @2 (t, s)", { t: tl(pre, after), s: cl(after) });
  const halted = mut((n) => {
    const fx = { id: "fx:ev:halt-x/0", cause: "ev:halt-x", kind: "halted", reason: "blocked_on_human" };
    n.log.push({ event: { id: "ev:halt-x", at: 130, kind: "halt", actor: { kind: "controller" }, payload: { reason: "blocked_on_human" } }, disposition: { kind: "accepted" }, fuel: 1, effects: [fx] });
    n.fuel.remaining -= 1; n.clock = 130; n.halt = "blocked_on_human"; n.pendingEffects = [...n.pendingEffects, fx];
  }, pre);
  show("N-A the controller halts blocked_on_human instead (t)", tl(pre, halted));
}

// ---- N-B: reachable form. Root refines sheet:spike to v2 = {slot:test deterministic, slot:human human}; the verifier and root
// judge n:spike under v2 via recordJudgment (no reviewer). at:claude stays under v1, and node.contract stays v1 in dag:root@2.
{
  const pre = preSpike((s) => {
    nothing(s); q(s);
    const v1 = s.artifacts.results["sheet:spike"][0];
    const v2 = { ...clone(v1), v: 2, previous: { id: "sheet:spike", v: 1 }, authoredBy: { kind: "root" },
      content: { ...clone(v1.content), slots: [v1.content.slots[0], { id: "slot:human", required: true, kind: "human", accepts: [KEY.human] }] } };
    s.artifacts.results["sheet:spike"].push(v2);
    s.standing["artifact:sheet:spike@2"] = { subject: { kind: "artifact", ref: { id: "sheet:spike", v: 2 } }, tier: "proposed" };
    s.judgments["j:test-v2"] = { ...clone(s.judgments["j:test"]), id: "j:test-v2", contract: { id: "sheet:spike", v: 2 }, findings: [] };
    s.judgments["j:human-v2"] = { ...clone(s.judgments["j:research"]), id: "j:human-v2", subject: clone(populatedState.standing[SK].subject), contract: { id: "sheet:spike", v: 2 } };
    s.sheets["sheet:spike"].judgments.push("j:test-v2", "j:human-v2");
  });
  show("N-B pre: clean / frontier / blocked_on_human", { s: cl(pre), f: haltFrontier(pre), h: haltReasonHolds(pre, "blocked_on_human") });
  const after = integrateStep(pre, (n) => { const b = n.standing[SK].basis; b.contract = { id: "sheet:spike", v: 2 }; b.judgments = { "slot:test": "j:test-v2", "slot:human": "j:human-v2" }; b.qualifications = ["q:vitest", "q:human"]; }, "ev:int-b");
  show("N-B integrate (row-legal: attempt work+completed for the node, epoch, base, write-set, aggregate accept under v2) (t, s)", { t: tl(pre, after), s: cl(after) });
  const halted = mut((n) => {
    const fx = { id: "fx:ev:halt-b/0", cause: "ev:halt-b", kind: "halted", reason: "blocked_on_human" };
    n.log.push({ event: { id: "ev:halt-b", at: 130, kind: "halt", actor: { kind: "controller" }, payload: { reason: "blocked_on_human" } }, disposition: { kind: "accepted" }, fuel: 1, effects: [fx] });
    n.fuel.remaining -= 1; n.clock = 130; n.halt = "blocked_on_human"; n.pendingEffects = [...n.pendingEffects, fx];
  }, pre);
  show("N-B halt blocked_on_human from the same pre-state (t, s)", { t: tl(pre, halted), s: cl(halted) });
}

// ---- Extra v3-regression checks
{
  // commit step of art:y from the G1a state: the new frontier candidate is also predicate-clean as an accepted step
  const s = withY();
  const after = mut((n) => {
    n.log.push({ event: { id: "ev:c-y", at: 130, kind: "commit", actor: { kind: "controller" }, payload: { subject: Y, sheet: "sheet:build" } }, disposition: { kind: "accepted" }, fuel: 2, effects: [] });
    n.fuel.remaining -= 2; n.clock = 130; accept(n, YK, Y, { id: "sheet:build", v: 1 }, { "slot:test": "j:y" }, ["q:vitest"], "ev:c-y");
  }, s);
  show("X1 accepted commit of art:y from G1a (t, s)", { t: tl(s, after), s: cl(after) });
  // dag:child accepted under a node sheet instead of its aggregate sheet (the I13.4 half was moved to I06.3)
  show("X2 dag:child accepted under sheet:c1 instead of sheet:child", cl(mut((n) => { n.standing["artifact:dag:child@1"].basis.contract = { id: "sheet:c1", v: 1 }; })));
  // N2: an orchestrator whose own completed work return lists its assumption gives it a sheet
  const o = mut((n) => {
    n.artifacts.other["art:assume2"] = [{ ...clone(n.artifacts.other["art:assume"][0]), id: "art:assume2", authoredBy: { kind: "agent", agent: "ag:neon2", role: "orchestrator" } }];
    n.standing["artifact:art:assume2@1"] = { subject: { kind: "artifact", ref: { id: "art:assume2", v: 1 } }, tier: "proposed" };
    n.agents["ag:neon2"].status = "returned"; n.slots.holders = [];
    n.attempts["at:neon2"] = { id: "at:neon2", reservation: "rs:neon2", agent: "ag:neon2", node: { dag: { id: "dag:root", v: 2 }, node: "n:build" }, contract: { id: "sheet:build", v: 1 },
      epoch: 0, outcome: "completed", outputRefs: [{ id: "art:assume2", v: 1 }], observations: [], actual: 1, disposition: "work" };
  });
  show("X3 (N2) orchestrator ag:neon2 returns completed work listing its own assumption art:assume2: sheetOf", sheetOf(o, { kind: "artifact", ref: { id: "art:assume2", v: 1 } }) ?? null);
}

// ---- N-C: as N-B, but v2 has only a human slot, so only root acts (no verifier acting without a candidate)
{
  const pre = preSpike((s) => {
    nothing(s); q(s);
    const v1 = s.artifacts.results["sheet:spike"][0];
    s.artifacts.results["sheet:spike"].push({ ...clone(v1), v: 2, previous: { id: "sheet:spike", v: 1 }, authoredBy: { kind: "root" },
      content: { ...clone(v1.content), slots: [{ id: "slot:human", required: true, kind: "human", accepts: [KEY.human] }] } });
    s.standing["artifact:sheet:spike@2"] = { subject: { kind: "artifact", ref: { id: "sheet:spike", v: 2 } }, tier: "proposed" };
    s.judgments["j:human-c"] = { ...clone(s.judgments["j:research"]), id: "j:human-c", subject: clone(populatedState.standing[SK].subject), contract: { id: "sheet:spike", v: 2 } };
    s.sheets["sheet:spike"].judgments.push("j:human-c");
  });
  const after = integrateStep(pre, (n) => { const b = n.standing[SK].basis; b.contract = { id: "sheet:spike", v: 2 }; b.judgments = { "slot:human": "j:human-c" }; b.qualifications = ["q:human"]; }, "ev:int-c");
  show("N-C pre (clean, frontier, blocked_on_human) / integrate (t, s)", { pre: { s: cl(pre), f: haltFrontier(pre), h: haltReasonHolds(pre, "blocked_on_human") }, int: { t: tl(pre, after), s: cl(after) } });
}
```

# G0 review, round 5

**Independent agent review (not human).** Reviewer: a fresh Claude agent that did not write FV01 or any earlier review. Commit reviewed: `d395c5f` ("FV01 revision 4", contract v3.1, D039–D043). Fix diff: `33e59ac..d395c5f`. Scope, as the coordinator set it in `evidence/coordination-log.md`: (1) is B1 (r4) fixed in general, and (2) does the fix diff break the bar anywhere. Problems that predate the diff go to `carry-forward.md` and do not block.

## Verdict: PASS

B1 (r4) is fixed in general. The `integrate` row, I06.T1 and `haltFrontier` now agree on the attempt's contract version in every variant I ran: a third sheet version, an attempt under a non-latest version, an attempt under another sheet's id, and positive controls where the attempt is under the current version. The diff adds no predicate weakening, and both new weakenings (Y01, Y02) are killed. One non-blocking finding is against the diff: the new disclosure states the replan rule more narrowly than it really applies (F1). FV02 and FV03 still get the same legality from it, so (b) holds. The weakening itself is disclosed, so (c) holds, but the trigger condition in the text should be corrected.

## Evidence (my own runs, at `d395c5f`, clean tree except the coordinator's uncommitted `coordination-log.md` line)

- `npm run typecheck`: exit 0.
- `npm test`: 8 files, 286 of 286 passed.
- `npm run weaken`, run alone in its own call with nothing else in the checkout: exit 0. 141 lines ": KILLED", 0 other result lines, and the last line reads "every weakening turns the suite red". Y01 and Y02 are each killed by both N-C and N-B. The tree was clean afterwards.
- `probe-r4.mts`, extracted byte for byte from the `G0-review-r4.md` appendix and rerun unchanged. N-A, N-B and N-C integrates now print `"t":["I06.T1"]`. Each pre-state stays clean, with frontier `[]` and `blocked_on_human` true. The N-B halt stays `{"t":[],"s":[]}`. Every other line (G1a–G2i, X1–X3) is the same as the r4 output. This matches the D043 closing note.

## Part 1: B1 (r4) is fixed in general

Variants (`probe-r5.mts`, appendix). Each one starts from the N-C construction, with `sheet:spike` refined to human-only versions and the integrate judged under the latest version. Column `pre` is the state clauses on the pre-state, `f` is the n:spike frontier entries, `h` is `blocked_on_human`, `t` is the transition clauses on the integrate, and `s` is the state clauses on the post-state.

| # | Situation (pre-state clean) | f / h | integrate t | Agrees? |
|---|---|---|---|---|
| V0 | No refine. Attempt @1, basis @1 (positive control) | candidate / false | `[]` | yes, legal on both |
| V1b | Sheet @2. Attempt, assignment and reservation @2, basis @2 (positive control) | candidate / false | `[]`. A `blocked_on_human` halt from the same pre-state gives `["I11.T3"]` | yes, legal on both |
| V2b | Sheet @3. Attempt, assignment and reservation @2, basis @3 | `[]` / true | `["I06.T1"]` | yes, illegal on both |
| V3 | Sheet @3 (two refines). Attempt @1, basis @3 | `[]` / true | `["I06.T1"]`. The halt is clean | yes |
| V5 | Sheet @2. Attempt @1, basis @1 (stale judged contract, existing check) | `[]` / true | `["I06.T1"]` | yes |
| V6b | Sheet @2. Attempt @2, basis @1 | candidate / false | `["I06.T1"]` | yes. The frontier candidate is the basis @2 integrate of V1b. This integrate is flagged by the existing `isLatest(basis.contract)` check. It is not a new disagreement |

V1, V2, V4 and V6 set only the attempt's contract, so I13.1 flags their pre-states, and the table leaves them out. In V2 and V4 the new conjunct gives what the frontier gives. V6 is explained by V6b. V4 (attempt under `sheet:build@1`, basis `sheet:spike@1`) is flagged `I06.T1` and has no frontier candidate, so comparing by sheet id would not be enough (Y02 checks the same thing).

The text matches the predicate. The `integrate` row (`docs/contract-v3.md:279`) has "the attempt's contract is the sheet's current version → `stale_contract`" right after the judged-contract check. The predicate checks `sameRef(t.contract, b.contract)`, and `stale` already requires `isLatest(b.contract)`, so together they require the attempt to be at the current version, as the row says. §8.4 now cites the row. Both contract checks in the row give `stale_contract`, so whichever fails first, FV02 and FV03 get the same reason. The frontier gives no reasons, only membership, and that matches in every variant.

## Part 2: the diff adds no bar violation

- **`contract/invariants.ts`.** Two lines are added. They add a conjunct to `integrationStale`, and nothing else changed, so no existing check got weaker. The comment's claim ("`stale` already requires [the judged contract] to be current") holds: `stale` contains `!isLatest(prev, b.contract)`.
- **`scripts/weaken.mjs`.** Two weakenings are added and none removed. W1's pattern is still byte-identical, as D043 says.
- **D042 reorder.** The `integrate` row now checks "not invalid, not already valid accepted" before currency, and `commit` (`:278`) uses the same order. The predicates flag each condition on its own, so the reorder changes only the reason text, and it removes the N3 trap.
- **D040, D041 (§6.1, §18).** These are text only and match `sheetOf`, as G1e and X3 show. A grep for "orchestrator's assumption" in `docs/` finds only the reworded sentence and the changelog. A grep of `docs/` for `stale_version` lines that mention `integrate` finds only the reordered row (`:279`) and the §8.4 frontier text (`:340`), which lists conditions and gives no reasons, so its order does not matter.
- **`CONTRACT_VERSION` stays `"v3"` for v3.1.** No state shape changed, and the changelog says so. Acceptable.
- **`evidence/FV01/results-sheet.md`, `defects.md`, `carry-forward.md`.** The counts (286 tests, 141 of 141) match my runs. D039–D042 were logged as "open" and closed by D043, which follows the log-before-fix rule.

## Findings

| # | Finding | Blocking? | Evidence | Suggested handling |
|---|---|---|---|---|
| F1 | **The v3.1 disclosure scopes the replan rule too narrowly.** §4 (`:154`), §6 (`:193`), A15 and §18 say that *once a workspace-writing node's work has completed*, a strengthened contract clears a veto only through a replan, "because a new spawn pins `node.contract` and steering reaches only an active actor". The rows make it wider. `node.contract` is a versioned ref inside the immutable DAG revision (fixture: `sheet:spike@1`). `requestSpawn` requires `assignment.contract = node.contract` (`:269`). The `refine` row cancels every actor whose assignment contract was superseded (`:267`). No event changes an actor's `assignment.contract`: `steer` and `ackSteering` only deliver a message. So once a workspace-writing node's sheet is refined, no attempt in that DAG revision can ever be under the current version, and the node can be integrated only after a replan, **whether or not its work had completed**. The "steering" route the text names does not exist. Round 4 already stated the wider rule: B1 (r4) consequence 3 says that under the frontier's reading "a workspace-writing node can never be accepted after a sheet refine without a replan", and fix 1 says "a strengthened contract clears a veto only through a replan", neither with a "work completed" qualifier. Legality is unaffected: FV02 and FV03 both build from the rows, and V1b, V2b, V3 and N-C agree. The weakening class is already disclosed | No. (b) holds and the class is disclosed, but the trigger condition is wrong | V1b shows that only an attempt under the current version integrates, and that needs an assignment the `requestSpawn` row rejects. This is derived from the rows, not run, because there is no reducer | Replace "once a workspace-writing node's work has completed" with "once a workspace-writing node's sheet is refined" in §4, §6, A15, §18 and the D039 changelog row, and drop "steering reaches only an active actor". FV04 S04 should expect a replan after any strengthening of a workspace node's sheet, including one made before work starts, and should count spawns made between the refine and the replan, whose attempts can never integrate |
| F2 | (Predates the diff.) No predicate ties `assignment.contract` (or `attempt.contract`) to `node.contract`. V1b's pre-state, with an agent at `sheet:spike@2` on a node pinned to `@1`, is clean. Only the `requestSpawn` row text enforces the pin. Since v3.1 the pin decides whether a refined workspace node can ever integrate, so an FV02 that skips the pin check produces states that both I06.T1 and the frontier accept | No (outside the diff) | V1b: `{"node":{"id":"sheet:spike","v":1},"agent":{"id":"sheet:spike","v":2},"clean":[]}` | Carry-forward: an FV05 property or I13 clause `assignment.contract = node.contract` for agents spawned in a DAG revision. The FV03 differential must generate a `requestSpawn` with a non-pinned contract |
| F3 | (Predates the diff.) The I06.T1 `integrate` half does not check that the attempt is `completed`, that it is for the payload's node, or that its reservation's purpose is `work`. The row requires the first two ("Attempt `work`, `completed`, for this node"), and the frontier's `workAttempts` filters on all three. FV02 and FV03 both read the row, so they agree on legality. The gap is that no predicate flags these integrates (bar (a)) | No (outside the diff) | Run (`probe-r5c.mts`, appendix). From a clean pre-state, with the attempt `blocked`, for `n:research`, or under a `review` reservation, the integrate gives `"t":[]` while the n:spike frontier is `[]` in all three | Carry-forward: add those conjuncts with violating examples. Until then, the FV02 and FV03 differential covers them |

## Can FV02 and FV03 start in parallel?

Yes. The only legality question this round was the attempt-contract rule. The row, I06.T1 and the frontier now decide it the same way in every variant. F1 is a disclosure fix for FV04, and F2 and F3 are predicate gaps that the FV03 oracle against FV02 differential should exercise.

## Appendix: `probe-r5.mts`

Run from the repo root with `npx tsx <file>`, never while `npm run weaken` runs. Full output at `d395c5f`:

```
V0 no refine, attempt @1, basis @1: {"pre":[],"f":["cand:integrate:node:dag:root@2/n:spike"],"h":false,"t":[],"s":[]}
V1 sheet @2, attempt @2 (attempt only), basis @2: {"pre":["I13.1"],"f":["cand:integrate:node:dag:root@2/n:spike"],"h":false,"t":[],"s":["I13.1"]}
V1b same, agent assignment and reservation also @2: {"pre":[],"f":["cand:integrate:node:dag:root@2/n:spike"],"h":false,"t":[],"s":[]}
V2 sheet @3, attempt @2, basis @3: {"pre":["I13.1"],"f":[],"h":true,"t":["I06.T1"],"s":["I13.1"]}
V3 sheet @3, attempt @1, basis @3: {"pre":[],"f":[],"h":true,"t":["I06.T1"],"s":[]}
V4 attempt sheet:build@1, basis sheet:spike@1 (no refine): {"pre":["I13.1"],"f":[],"h":true,"t":["I06.T1"],"s":["I13.1"]}
V5 sheet @2, attempt @1, basis @1 (stale judged contract): {"pre":[],"f":[],"h":true,"t":["I06.T1"],"s":["I06.3"]}
V6 sheet @2, attempt @2, basis @1: {"pre":["I13.1"],"f":["cand:integrate:node:dag:root@2/n:spike"],"h":false,"t":["I06.T1"],"s":["I06.3","I13.1"]}
V2b sheet @3, attempt/assignment/reservation @2, basis @3: {"pre":[],"f":[],"h":true,"t":["I06.T1"],"s":[]}
V6b sheet @2, attempt/assignment/reservation @2, basis @1: {"pre":[],"f":["cand:integrate:node:dag:root@2/n:spike"],"h":false,"t":["I06.T1"],"s":["I06.3"]}
V1b-halt blocked_on_human from V1b pre-state (t): ["I11.T3"]
V1b node.contract in dag:root@2 vs agent assignment (no predicate ties them): {"node":{"id":"sheet:spike","v":1},"agent":{"id":"sheet:spike","v":2},"clean":[]}
V3-halt blocked_on_human from V3 pre-state (t): []
```

```ts
const R = "/home/ubuntu/code/coding-agent/fv-prototype";
const { invariantViolations, transitionViolations, haltReasonHolds, haltFrontier } = await import(`${R}/contract/invariants.ts`);
const { populatedState } = await import(`${R}/tests/fixtures/states.ts`);
const { KEY } = await import(`${R}/tests/fixtures/world.ts`);
const clone = (x: any) => JSON.parse(JSON.stringify(x));
const mut = (f: (s: any) => void, base: any = populatedState) => { const c = clone(base); f(c); return c; };
const cl = (s: any) => [...new Set(invariantViolations(s).map((v: any) => v.clause))].sort();
const tl = (p: any, n: any) => [...new Set(transitionViolations(p, n).map((v: any) => v.clause))].sort();
const show = (name: string, v: unknown) => console.log(`${name}: ${JSON.stringify(v)}`);
const nothing = (s: any) => { for (const a of Object.values<any>(s.agents)) if (["queued", "running", "waiting"].includes(a.status)) a.status = "cancelled"; s.slots.holders = []; };
const q = (s: any) => { s.reviewQueue["rq:dag:root@1/cp:review"].questions.push({ id: "qn:9", target: { kind: "problem", ref: { id: "p:root", v: 1 } }, alternatives: [], status: "open" }); };
const SK = "node:dag:root@2/n:spike";
const P: any = populatedState;
const preSpike = (f: (s: any) => void = () => {}) => mut((s) => {
  delete s.integrations["ig:1"]; s.artifacts.workspace["ws:root"].pop(); delete s.standing[SK];
  delete s.standing["artifact:art:impl@1"]; s.standing["artifact:art:assume@1"] = { subject: { kind: "artifact", ref: { id: "art:assume", v: 1 } }, tier: "authorized" };
  f(s);
});
const integrateStep = (before: any, f: (n: any) => void, id = "ev:int-x") => mut((n) => {
  const e = { id, at: 130, kind: "integrate", actor: { kind: "controller" }, payload: { integration: "ig:7", workspace: "ws:root", node: { dag: { id: "dag:root", v: 2 }, node: "n:spike" }, attempt: "at:claude", sheet: "sheet:spike" } };
  n.log.push({ event: e, disposition: { kind: "accepted" }, fuel: 2, effects: [] }); n.fuel.remaining -= 2; n.clock = 130;
  const b = clone(P.standing[SK].basis); b.event = id; b.integration = "ig:7";
  n.standing[SK] = { ...(n.standing[SK] ?? { subject: P.standing[SK].subject }), tier: "accepted", basis: b };
  n.integrations["ig:7"] = { ...clone(P.integrations["ig:1"]), id: "ig:7" };
  n.artifacts.workspace["ws:root"].push(clone(P.artifacts.workspace["ws:root"][1]));
  f(n);
}, before);
// push human-only sheet:spike versions up to `top`, judgment under `top`
const refined = (top: number, attemptV: number | null, attemptSheet = "sheet:spike") => preSpike((s) => {
  nothing(s); q(s);
  const v1 = s.artifacts.results["sheet:spike"][0];
  for (let v = 2; v <= top; v++) {
    s.artifacts.results["sheet:spike"].push({ ...clone(v1), v, previous: { id: "sheet:spike", v: v - 1 }, authoredBy: { kind: "root" },
      content: { ...clone(v1.content), slots: [{ id: "slot:human", required: true, kind: "human", accepts: [KEY.human] }] } });
    s.standing[`artifact:sheet:spike@${v}`] = { subject: { kind: "artifact", ref: { id: "sheet:spike", v } }, tier: "proposed" };
  }
  if (top > 1) {
    s.judgments["j:h"] = { ...clone(s.judgments["j:research"]), id: "j:h", subject: clone(P.standing[SK].subject), contract: { id: "sheet:spike", v: top } };
    s.sheets["sheet:spike"].judgments.push("j:h");
  }
  if (attemptV !== null) {
    const c = { id: attemptSheet, v: attemptV };
    s.attempts["at:claude"].contract = c;
  }
});
const basisTop = (top: number) => (n: any) => { const b = n.standing[SK].basis; b.contract = { id: "sheet:spike", v: top }; b.judgments = { "slot:human": "j:h" }; b.qualifications = ["q:human"]; };
const row = (name: string, pre: any, after: any) => show(name, { pre: cl(pre), f: haltFrontier(pre).filter((x: string) => x.includes("n:spike")), h: haltReasonHolds(pre, "blocked_on_human"), t: tl(pre, after), s: cl(after) });

// V0 positive control: no refine, original integrate (attempt v1, basis v1)
{ const pre = preSpike((s) => { nothing(s); q(s); }); row("V0 no refine, attempt @1, basis @1", pre, integrateStep(pre, () => {})); }
// V1 positive: sheet refined to @2, attempt under @2 (as if steered), basis @2
{ const pre = refined(2, 2); row("V1 sheet @2, attempt @2 (attempt only), basis @2", pre, integrateStep(pre, basisTop(2))); }
{ const pre = refined(2, 2); pre.agents["ag:claude"].assignment.contract = { id: "sheet:spike", v: 2 }; pre.reservations["rs:claude"].contract = { id: "sheet:spike", v: 2 };
  row("V1b same, agent assignment and reservation also @2", pre, integrateStep(pre, basisTop(2))); }
// V2 three versions: attempt @2, sheet @3, basis @3
{ const pre = refined(3, 2); row("V2 sheet @3, attempt @2, basis @3", pre, integrateStep(pre, basisTop(3))); }
// V3 attempt under @1 of sheet @3 (two refines)
{ const pre = refined(3, null); row("V3 sheet @3, attempt @1, basis @3", pre, integrateStep(pre, basisTop(3))); }
// V4 attempt under another sheet's current version (sheet:build@1), no refine, basis sheet:spike@1
{ const pre = refined(1, 1, "sheet:build"); row("V4 attempt sheet:build@1, basis sheet:spike@1 (no refine)", pre, integrateStep(pre, () => {})); }
// V5 attempt @1, basis left at stale @1 while sheet @2 (judged-contract check, pre-existing)
{ const pre = refined(2, null); row("V5 sheet @2, attempt @1, basis @1 (stale judged contract)", pre, integrateStep(pre, () => {})); }
// V6 attempt @2, basis @1 while sheet @2
{ const pre = refined(2, 2); row("V6 sheet @2, attempt @2, basis @1", pre, integrateStep(pre, () => {})); }
const pin = (s: any, v: number) => { s.agents["ag:claude"].assignment.contract = { id: "sheet:spike", v }; s.reservations["rs:claude"].contract = { id: "sheet:spike", v }; return s; };
{ const pre = pin(refined(3, 2), 2); row("V2b sheet @3, attempt/assignment/reservation @2, basis @3", pre, integrateStep(pre, basisTop(3))); }
{ const pre = pin(refined(2, 2), 2); row("V6b sheet @2, attempt/assignment/reservation @2, basis @1", pre, integrateStep(pre, () => {})); }
const haltStep = (pre: any, id: string) => mut((n) => {
  const fx = { id: `fx:${id}/0`, cause: id, kind: "halted", reason: "blocked_on_human" };
  n.log.push({ event: { id, at: 130, kind: "halt", actor: { kind: "controller" }, payload: { reason: "blocked_on_human" } }, disposition: { kind: "accepted" }, fuel: 1, effects: [fx] });
  n.fuel.remaining -= 1; n.clock = 130; n.halt = "blocked_on_human"; n.pendingEffects = [...n.pendingEffects, fx];
}, pre);
{ const pre = pin(refined(2, 2), 2); show("V1b-halt blocked_on_human from V1b pre-state (t)", tl(pre, haltStep(pre, "ev:halt-v1b")));
  show("V1b node.contract in dag:root@2 vs agent assignment (no predicate ties them)", { node: pre.artifacts.dag["dag:root"][1].content.nodes.find((n: any) => n.id === "n:spike").contract, agent: pre.agents["ag:claude"].assignment.contract, clean: cl(pre) }); }
{ const pre = refined(3, null); show("V3-halt blocked_on_human from V3 pre-state (t)", tl(pre, haltStep(pre, "ev:halt-v3"))); }
```

## Appendix: `probe-r5c.mts` (F3)

Run from the repo root with `npx tsx <file>`. Output at `d395c5f`:

```
F3a attempt not completed: pre / f / integrate t: {"pre":[],"f":[],"t":[]}
F3b attempt for another node: pre / f / integrate t: {"pre":[],"f":[],"t":[]}
F3c reservation purpose not work: pre / f / integrate t: {"pre":[],"f":[],"t":[]}
```

```ts
const R = "/home/ubuntu/code/coding-agent/fv-prototype";
const { invariantViolations, transitionViolations, haltReasonHolds, haltFrontier } = await import(`${R}/contract/invariants.ts`);
const { populatedState } = await import(`${R}/tests/fixtures/states.ts`);
const { KEY } = await import(`${R}/tests/fixtures/world.ts`);
const clone = (x: any) => JSON.parse(JSON.stringify(x));
const mut = (f: (s: any) => void, base: any = populatedState) => { const c = clone(base); f(c); return c; };
const cl = (s: any) => [...new Set(invariantViolations(s).map((v: any) => v.clause))].sort();
const tl = (p: any, n: any) => [...new Set(transitionViolations(p, n).map((v: any) => v.clause))].sort();
const show = (name: string, v: unknown) => console.log(`${name}: ${JSON.stringify(v)}`);
const nothing = (s: any) => { for (const a of Object.values<any>(s.agents)) if (["queued", "running", "waiting"].includes(a.status)) a.status = "cancelled"; s.slots.holders = []; };
const q = (s: any) => { s.reviewQueue["rq:dag:root@1/cp:review"].questions.push({ id: "qn:9", target: { kind: "problem", ref: { id: "p:root", v: 1 } }, alternatives: [], status: "open" }); };
const SK = "node:dag:root@2/n:spike";
const P: any = populatedState;
const preSpike = (f: (s: any) => void = () => {}) => mut((s) => {
  delete s.integrations["ig:1"]; s.artifacts.workspace["ws:root"].pop(); delete s.standing[SK];
  delete s.standing["artifact:art:impl@1"]; s.standing["artifact:art:assume@1"] = { subject: { kind: "artifact", ref: { id: "art:assume", v: 1 } }, tier: "authorized" };
  f(s);
});
const integrateStep = (before: any, f: (n: any) => void, id = "ev:int-x") => mut((n) => {
  const e = { id, at: 130, kind: "integrate", actor: { kind: "controller" }, payload: { integration: "ig:7", workspace: "ws:root", node: { dag: { id: "dag:root", v: 2 }, node: "n:spike" }, attempt: "at:claude", sheet: "sheet:spike" } };
  n.log.push({ event: e, disposition: { kind: "accepted" }, fuel: 2, effects: [] }); n.fuel.remaining -= 2; n.clock = 130;
  const b = clone(P.standing[SK].basis); b.event = id; b.integration = "ig:7";
  n.standing[SK] = { ...(n.standing[SK] ?? { subject: P.standing[SK].subject }), tier: "accepted", basis: b };
  n.integrations["ig:7"] = { ...clone(P.integrations["ig:1"]), id: "ig:7" };
  n.artifacts.workspace["ws:root"].push(clone(P.artifacts.workspace["ws:root"][1]));
  f(n);
}, before);
{ const pre = preSpike((s) => { nothing(s); q(s); s.attempts["at:claude"].outcome = "blocked"; });
  show("F3a attempt not completed: pre / f / integrate t", { pre: cl(pre), f: haltFrontier(pre).filter((x: string) => x.includes("n:spike")), t: tl(pre, integrateStep(pre, () => {})) }); }
{ const pre = preSpike((s) => { nothing(s); q(s); s.attempts["at:claude"].node = { dag: { id: "dag:root", v: 2 }, node: "n:research" }; });
  show("F3b attempt for another node: pre / f / integrate t", { pre: cl(pre), f: haltFrontier(pre).filter((x: string) => x.includes("n:spike")), t: tl(pre, integrateStep(pre, () => {})) }); }
{ const pre = preSpike((s) => { nothing(s); q(s); s.reservations["rs:claude"].purpose = "review"; });
  show("F3c reservation purpose not work: pre / f / integrate t", { pre: cl(pre), f: haltFrontier(pre).filter((x: string) => x.includes("n:spike")), t: tl(pre, integrateStep(pre, () => {})) }); }
```

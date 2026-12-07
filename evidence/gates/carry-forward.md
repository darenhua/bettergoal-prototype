# Carry-forward from gate G0

This file lists what later phases inherit from G0. It comes from the "Carry forward" list, the non-blocking findings and the §18 table of `evidence/gates/G0-review-r3.md`, after FV01 revision 3 (contract v3, defects D029–D036). Each item says whether v3 already wrote the rule, so the phase only implements it, or whether the item is still open.

Labels:

- **v3 text.** Contract v3 states the rule, with its reason. The phase must implement it.
- **v3 predicate.** A clause in `contract/invariants.ts` checks it and has a violating example. The phase must keep it green.
- **Open.** No contract text or predicate covers it yet. The phase owns it.

## FV02 (reducer)

| Item | Source | Status |
|---|---|---|
| Implement `integrate` with `commit`'s checks, in the order and with the reasons in contract §8.2: node not invalid and not valid accepted (`invalid_lifecycle`), `sheet = sheetOf(node)` (`malformed_payload`), contract current (`stale_contract`), no required slot (`empty_contract`), dependencies valid, accepted and current, and the child DAG accepted (`stale_dependency`) | r3 B2 (D031) | v3 text; I06.T1 predicate for the invalid pre-state |
| Reject a `commit` of a node whose target has `allowedWrites` (`invalid_lifecycle`) | r3 N2 (D032) | v3 text; I10.5 predicate |
| Reject a re-commit of a valid accepted subject (`invalid_lifecycle`) | r3 N3 (D033) | v3 text; I06.T1 predicate |
| Reject a `commit` of a non-current subject (`stale_version`) | D035 | v3 text; I06.T1 predicate |
| Reject a DAG `commit` with no applicable required-slot accept citing independent evidence (`missing_required_slot`) | r3 N5 (D034) | v3 text; I13.4 predicate |
| Implement `sheetOf` (contract §6.1) for `commit`, `integrate` and `recordJudgment`, and the guard `sheet-scope` | r3 B1 (D029, D036) | v3 text; I06.3 predicate for accepted subjects |
| Accept only the event's own subject: a `commit` of X must not also accept Y | r3 N4 (`probe-r3.mts` P3) | Open. Contract §8.2 implies it but no predicate flags P3 |
| Write the schema parser for "payload fails its schema" | contract §18 | Open |
| Replay the S01 witness and confirm the honest `blocked_on_human` halt at `ev:s01-017` | contract §18, r3 §18 table | Open. Checked so far only by a partial fold |

## FV03 (simulator and oracle)

| Item | Source | Status |
|---|---|---|
| Compare exact rejection reasons. The rows the review said to wait for (B2, N3, N5) are now written | r3 "Can FV02 and FV03 start in parallel?" | v3 text |
| Model `sheetOf` independently. Add the artifact half of the `integrate` frontier row: the latest version of each `other` artifact that has a sheet | r3 B1 (D029) | v3 text; `haltFrontier` covers it |
| Rejection cases to generate: a `commit` of a workspace-writing node, a re-commit, and a DAG `commit` without independent evidence | r3 N2, N3, N5 | v3 text |
| Hostile reviewer mocks that try the round-2 impersonations: wrong key, wrong target | r3 carry-forward | v3 predicate (I05.6, I05.T2). Mocks are open |
| A mock that cites an `uncertainty` finding in a `falsify` payload | r3 carry-forward | v3 predicate (I07.2). Mock is open |
| A seed whose policy lists one key under two assessor classes | r3 N6 (`probe-r3.mts` P5) | Open. The seed precondition "classes are disjoint" is not written |
| Free verifier `id` and human `id` in state: a test-runner judgment with another verifier id, a human-source judgment with id `mallory` | r3 N6 (`probe-r3.mts` P7, P7b) | Open in state. I05.T2 pins both at the transition. Fix candidate: human `id` is `root` in I05.6 |

## FV04 (scenarios)

| Item | Source | Status |
|---|---|---|
| S05: run the causal path falsify, extract, reuse through committed artifact outputs. Report whether extraction stalls because no frontier row asks for a judgment on an `other` artifact | r3 B1, contract v3 §6.1, §18 | Open |
| S05: an artifact that depends on an artifact with no sheet, such as an orchestrator's assumption, can never be accepted. Report whether this blocks reuse | contract v3 §6.1 | Open |
| S06: measure the re-verification cost (no acceptance carry-over, no revalidation event) | A13 | Open |
| S06/S07: after a rejecting commit or `contract_superseded` staleness, only a new artifact version or a replan re-accepts. Measure how often that forces a replan | D035, A15 | Open |
| S07: a node goes stale by revocation while its DAG aggregate stays accepted | contract §18, r3 §18 table | Open |
| S08: restate the expected outcome under A14 (stale return accepted as an observation) | A14, r3 §18 table | Open |
| S09: count budget halts that interrupt active work (`budget_exhausted` holds with 91 units free and two active orchestrators holding nothing) | r3 N7 (`probe-r3.mts` P6) | Open |
| S09: count runs that stall on a question-less `requestReview` | contract §18, A27 | Open |

## FV05 (property tests)

| Item | Source | Status |
|---|---|---|
| Property: a workspace-writing node is accepted only with an integration | r3 N2 | v3 predicate (I10.5) |
| Property: only the event's own subject is newly accepted | r3 N4 | Open |
| Property: an accepted subject's basis contract is its own sheet | r3 B1 item 4 | v3 predicate (I06.3) |
| Property: every recorded judgment's `contract.id` is `sheetOf(subject)` | contract v3 §18 | Open. A judgment under another sheet is caught only when a basis cites it |
| `ReviewItem.status` and `evidence` immutability: both are mutable and outside I08.T1 | contract §18, r3 §18 table | Open |
| I08.D1 replay determinism and I13.D1 projection fidelity, once the reducer exists | contract §11 | Deferred clauses |
| Run `npm run weaken` in isolation. It rewrites `contract/` files in place, so no test, probe or watcher may run in the same checkout at the same time | r3 N8, process note | Documented in `scripts/weaken.mjs` |

## FV07 (mutants)

| Item | Source | Status |
|---|---|---|
| A mutant that disables `sheet-scope` (`makeStep(new Set(["sheet-scope"]))`) and is killed by I06.3 | r3 B1 (D036) | v3 guard; mutant run is open |
| `stale-commit-recheck` now also covers `integrate`'s invalidity and currency checks. Its mutant must be killed through I06.T1 on an `integrate` step | r3 B2 (D031) | v3 text; mutant run is open |

# FV02 — Implement the whole pure functional core: Results Sheet

## Pinned by the coordinator (sheet v1, 2026-12-07)

Builders must not edit this section. A changed claim needs a versioned edit by the coordinator, recorded in `evidence/coordination-log.md`.

- **Risk retired:** R1, the four primitives and five artifacts can't express the whole process without side channels.
- **Claim to the judge:** Every parent transition is a typed event over the four primitives, the five artifacts and the declared supporting records, handled by one pure function. That covers parent §7.1 rows, §7.2 rows and the six §5.1 adapter commands.
- **Hard evidence:** A transition coverage matrix: parent rule → event type → unit test ID → pass. A state-field audit mapping every `State` field to a primitive, artifact or supporting record. A test that a rejected event leaves the protected-state hash unchanged. An import check showing the core has no effectful dependencies. One canonical replay format.
- **Would refute the claim:** A parent rule that needs an unmapped field. A reducer branch that inspects free text.
- **Story beat:** "The whole scientific process fits in one pure function."

## Evidence (filled in by the builder)

Run on 2026-12-07 on the working tree (nothing committed by FV02; `git rev-parse --short HEAD` read `550292e` at the last run, and FV02 began at `6650f72`). Every number below is from the command named beside it.

| Hard evidence | Where | Result | Meets the claim |
|---|---|---|---|
| The core: one pure function over the four primitives, five artifacts and supporting records | `core/` (16 files, about 2,700 lines): `engine.ts` (`makeStep`, `step`, `initialState`), `h-grow.ts`, `h-actors.ts`, `h-verify.ts`, `schema.ts` (boundary parser), `model.ts`, `frontier.ts`, `halt.ts`, `project.ts`, `replay.ts` | All 28 event kinds implemented with the §8.1 order, the §8.2 rows and the §10 effects; `deriveFrontier`, `isLegal`, `select`, `projectResults` and `haltFrontier` implemented | Yes |
| Transition coverage matrix, parent rule → event kind → unit test → pass | `evidence/FV02/transition-coverage.md`, written by `npm run core:matrix` (`scripts/core-matrix.ts`) from the parent rows it parses out of `docs/parent-spec-v0.2.md` | `parent rows 19/19; adapter commands 6/6; unit tests 189/189` (§7.1 9/9, §7.2 10/10, the six §5.1 commands each with an accept and a rejection case, 28/28 event kinds with an accept and a rejection case). The script exits 1 on an uncovered row, a failing test or an unclassified field; `tests/core-matrix.test.ts` seeds six known-bad inputs and each is reported | Yes. The row-to-case mapping is data in the cases (`rows`), chosen by the builder; the script checks that each row has a passing case, not that the mapping is apt |
| State-field audit: every `State` field → primitive, artifact or supporting record | Same file, last section; `FIELD_MAP` in `scripts/core-matrix.ts`; `STATE_FIELDS` is typed `Record<keyof State, true>`, so a field added to the contract fails to compile until classified | 30 fields (3 primitives, 6 artifact kinds, 21 supporting records), each with the event kinds observed writing it. No parent rule needed an unmapped field | Yes |
| A rejected event leaves the protected-state hash unchanged | `tests/core-protected.test.ts`: one test per rejection case, all 39 reasons and all 28 kinds | 137 rejection and duplicate cases, each `protectedHash(after) === protectedHash(before)`, the log grew by one entry, fuel fell by exactly the entry's charge. `tests/core-hostile.test.ts` repeats it, with every clause checked, on 4,725 mutated events (167 accepted) without a throw or a violation | Yes |
| Import check, no effectful dependencies | `tests/core-purity.test.ts`; `scripts/import-scan.ts` through `tests/fv01-boundaries.test.ts` | `core/` imports only its own modules and `import type` from `contract/`, never `contract/invariants.ts` or a node builtin; no `Date`, `Math.random`, `process`, `console`, `fetch`, timer or `crypto` in `core/`; SHA-256 is written in pure TypeScript. Metamorphic test: renaming every ContentToken in the S01 witness gives the same state up to the renaming, so no decision reads token text | Yes |
| One canonical replay format | `core/replay.ts`, `tests/core-replay.test.ts`, `tests/core-witness.test.ts` | `fold(events) → state`; `canonical` JSON (sorted keys, no `undefined`, equal to the contract's `canonical` on every state tested); `stateHash` is SHA-256 (standard vectors pass); the replay file is newline-delimited canonical event JSON, and `parseEvents` rejects any line that is not exactly an `Event`. `fold(eventsOf(s))` rebuilds `s` | Yes |
| S01 witness replay | `tests/core-witness.test.ts` | All 17 events accepted, no state or transition clause violated at any step, final `halt = blocked_on_human` with `haltReasonHolds`, `reached(...)` and an empty `haltFrontier`, fuel 182 of 200; two replays and the JSON twin give one hash; hostile events woven between the witness events (duplicates, forged seeds) leave the protected hash of the clean run | Yes. The fixture states no per-event expectation, so "as the fixture expects" means all accepted |
| Every guard removable, with behaviour change | `tests/core-guards.test.ts`; `evidence/FV02/guard-sites.md` (`npm run core:guards`) | 37/37 guards have a site in `core/`. Each has a scenario run with and without it: the outcome differs; the contract's predicates flag the disabled run on an invariant the guard protects (36 of 37, asserted; `no-self-acceptance` survives every predicate, D058); a rejecting scenario is still rejected when every other guard is off; the S01 witness replays identically with any one guard off, except `fuel` and `review-queue`, which change what a legal run records | Yes, with D058 |
| Unit fixtures per transition family and reason | `tests/core-transitions.test.ts` over `tests/core-cases*.ts`; `tests/core-pairs.test.ts` | 189 cases: every kind has an accept and a rejection case, all 39 reasons are produced, every (kind, reason) pair of §8.2 is exercised except four listed as unreachable with their defect rows (D059, D060). Each case runs `invariantViolations` and `transitionViolations` and the "a commit newly accepts only its own subject" rule | Yes |
| Multi-step behaviour | `tests/core-walk.test.ts` | Seeded random walks over events generated from the current state (spawn, dispatch, yield, return, steer, ack, judge, commit, integrate, cancel, fail, settle, tick, halt, replan, refine, question): 11,181 steps from five start states, about 5,500 accepted, 16–17 event kinds accepted per start, every clause clean after every step. The walks found two reducer-reachable clause violations (D061, and a stale `wake` drained inside a halt step, I11.T3, fixed in `engine.ts`); four traces written from review found D062–D065. All six are fixed | Yes, bounded: a smoke net, not the FV05 suite |
| `isLegal` and the halt frontier | `tests/core-frontier.test.ts` | On every state the fixtures reach (about 390), the core's `haltFrontier` lists the same IDs as the contract's; each derived `verify` and `integrate` candidate is legal exactly when its ID is in the frontier, including G0 r4 N-B and N-C; the core's `sheetOf`, `structuralDeps`, `premises` and halt reasons equal the contract's. Every node status of §8.6 is reached by a test | Yes |

`npm run typecheck` (whole repo): exit 0, no output after the tsc line. `npm test` tail:

```
 Test Files  26 passed (26)
      Tests  903 passed (903)
```

Of the 903, 286 are the FV01 tests (all still pass); the rest are FV02's `tests/core-*` and FV03's files.

**Falls short or open.**

- **Contract changes (v3.2).** The contract was ambiguous or wrong in 20 places; each was logged in `evidence/defects.md` (D044–D057, D061–D066) before the reducer diverged and then written into `docs/contract-v3.md` (v3.2 changelog, §8.6, the affected rows). One predicate changed: D057 (`rootDagId` and I09.7 read the first accepted seed entry, not `log[0]`); `npm run weaken -- --check` still finds all 141 patterns once. D066 also corrects the round-5 F1 wording in §4, §6, §18 and A15. Open findings, not changed: D058 (the `no-self-acceptance` mutant survives every predicate), D059 and D060 (four dead checks).
- **Disclosed edits outside `core/`, `tests/core-*`, `package.json` and the vitest config.** `tests/fv01-witness.test.ts`: the "core stub" block asserted every entry point throws `not implemented`; replaced by a smoke check. `contract/invariants.ts` (D057), `docs/contract-v3.md` and `docs/assumptions.md` (A15 wording). `evidence/defects.md` rows D044–D066 appended. `package.json` gains `core:matrix` and `core:guards`; `vitest.config.ts` a 30 s test timeout.
- **Known conflicts with FV03's oracle** (its `tests/oracle` files, read only for these two lines): the oracle charges no fuel before the seed (the reducer charges, D044) and sets review item `due: 0` (the reducer derives it, D045). The coordinator should reconcile both against v3.2. The "implementation choices" table in the contract lists the other places a second implementation may differ.
- **Not run.** `npm run weaken` (141 mutants of `contract/` rewritten in place) was skipped: FV03 is working in the same checkout and the mutant runs would race it. Only `--check` ran. FV07 owns mutants against the reducer.
- **Mutation tolerance.** `makeStep(disabled)` with a non-empty set turns an exception into a `malformed_payload` rejection. Strictly (`makeStepWith(disabled, false)`) only `ref-validation` crashes: handlers read payload IDs that rule 8 normally resolves. `tests/core-guards.test.ts` asserts that.
- **Not done.** A property-based model against the oracle and replay of formal counterexamples (FV03, FV05, FV07). The round-5 rows for FV03, FV04 and FV05 are not FV02's; the contract rows (F1) are done.

## Status

DONE: every hard-evidence item is produced and meets the claim as stated above, with the caveats listed (D058 open; two oracle conflicts for the coordinator; weaken not run).

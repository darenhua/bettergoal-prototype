# FV06 action ↔ reducer-event mapping

Each TLA+ action in `Reducer.tla` is exactly one reducer event, built by `toEvent` in `scripts/fv06-replay.ts` for the world in `scripts/fv06-world.ts`. Line numbers are at commit `8b88335`.

| TLA+ action | Reducer event (actor) | Handler | What the action keeps from the handler | What it leaves out |
|---|---|---|---|---|
| `Spawn(x)` | `requestSpawn` (parent agent, running) | `core/h-actors.ts:41` `requestSpawn` | Source choice: reserve for a review when `reserve ≥ envelope`, else carve from the parent's `held`, else `budget_exceeded`. Retry bound through `RetryCount` (`retryCount`, line 27). The base snapshot is the workspace head. The new actor is `queued`. | Scope, contract, reviewer and deadline checks always pass in this world. Depth is static (2 ≤ `maxDepth` 4). Draft readiness always holds, because both DAGs are authorized. |
| `Dispatch(x)` | `dispatch` (controller) | `h-actors.ts:96` | `queued` or `waiting` actor, a free slot, an open reservation. Delivers non-steer mail. | The deadline never passes, because no `tick` is modelled. |
| `Yield(x)` | `yield` (agent, running) | `h-actors.ts:109` `yieldTurn` | Needs an active child or undelivered mail. Releases the slot (`slot-release`). | |
| `Return(x, o, a, e)` | `submitReturn` (agent, running; epoch `e`) | `h-actors.ts:208` | Open reservation, no earlier attempt, `actual ≤ held` (overrun). A stale epoch gives an `observation` (A14). The status becomes `returned`, or `cancelled` when cancel was requested and the outcome is `cancelled`. Releases the slot and mails the parent. An executor's candidate snapshot has parent = reservation base. With `child-integration` off, o2's completed return auto-accepts n:d. | Outputs, artifacts and reviewer judgments (rv returns none). `actual` is always 1. A full spend comes only from `fail`. |
| `Fail(x)` | `fail` (controller) | `h-actors.ts:313` | An attempt with `actual = held`; `returned`, or `cancelled` if cancel was requested. | |
| `Settle(x)` | `settle` (controller) | `h-actors.ts:269` | Charge the actual, refund `held − actual` to `free`, `reserve` or the parent's `held`. Parent-sourced children must be settled first. `returned` becomes `closed`. With `settle-once` off, a second settle refunds `envelope − actual` again. | |
| `Cancel(x)` | `cancel` (controller) | `h-actors.ts:290` | A queued actor ends `cancelled` and mails its parent. A running or waiting actor and its active descendants get `cancelRequested`. | A cancel sent by the parent agent. Only the controller sends one here. |
| `Steer(x)` | `proposeSteering` with `changes.inputs` (parent, running) | `h-actors.ts:175` | The epoch goes up by one and a steer message is pending. At most one steer per target. | A contract change in the steer. |
| `Ack(x)` | `ackSteering` (agent, running) | `h-actors.ts:188` | Delivers the pending steer. | |
| `Judge(n, x, v)` | `recordJudgment`: verifier on `slot:test` (n:a, n:c, n:d), root on `slot:human` (n:b) | `core/h-verify.ts:29` | Names a completed attempt of the node, or none for n:d. Veto check (`vetoesAccepted`, line 22): no applicable reject on a valid accepted subject. | `uncertain` verdicts, confidence, findings, and judgments on `other` artifacts. |
| `JudgeDag(d)` | `recordJudgment` by root on the DAG's aggregate `slot:human`, citing a produced workspace version | `h-verify.ts:29` (accept) and `core/model.ts` `citesIndependentEvidence` (at commit) | Cites only a version that an integration produced (I13.4). For `dagr` that includes `ws:c`, through delegation. | A human reject of a DAG. |
| `Integrate(n, x)` | `integrate` (controller) | `h-verify.ts:123` | Checks in handler order: a completed work attempt, not invalid and not accepted, current epoch, candidate parent = head (`stale_base`), dependencies (`stale_dependency`), the aggregate, then `attempt-judged`. A `reject` aggregate records the rejection and cascades (D049). On accept, the basis cites the accept that names the attempt, and the workspace head advances. | Write-set, workspace and sheet checks always pass. Basis deps for `n:a` and `n:c` are empty, apart from premises that never go invalid. |
| `Commit(s)` | `commit` (controller) for n:d, dag:root@2, dag:c@1 | `h-verify.ts:100` | Not invalid and not accepted. The child DAG is accepted (`child-integration`). The aggregate, with reject recorded. A DAG needs the human accept with produced evidence. | `commit` of a workspace node, which the model never attempts (always `invalid_lifecycle`). |
| `Revoke` | `revoke` of `q:vitest` by root, citing `spec:root@1` | `h-verify.ts:246` | Every valid accepted subject whose basis uses `q:vitest` goes stale (`revocation`), then the dependency cascade (`core/facts.ts` `cascade`). Test judgments stop being applicable. | Revocation of another key, and re-qualification. |
| `Halt(r)` | `halt` (controller) | `h-verify.ts:268`, `core/halt.ts:68` `haltPreHolds` | `root_accepted` and `budget_exhausted` as the predicate states them. Halt is terminal. | `deadline`, `no_legal_action`, `blocked_on_human`, `cancelled`, and fuel (no fuel counter). |

## State projection compared after every step

`project` and `expected` in `scripts/fv06-replay.ts` compare the following:

- Actor status, epoch and `cancelRequested`.
- Reservation state, `held`, `charged` and source.
- Attempt outcome, disposition, epoch and actual.
- Standing for n:a, n:b, n:c, n:d, dag:root@2 and dag:c@1: accepted, the invalid kind and cause, and the integrated attempt.
- Workspace version count and head for `ws:root` and `ws:c`.
- Slot holders.
- `free`, `reserve` and `spent`.
- Revocation and halt.

## Guard mutants

`Disabled` takes a guard ID from `contract/guards.ts`. Each mutant is the model's copy of `makeStep(new Set([guard]))`:

| Guard | Model change | Reducer change (`core/`) |
|---|---|---|
| `attempt-judged` | `Integrate` skips the named-accept check; the basis cites any accept | `h-verify.ts:149` and `basisOf` line 66 |
| `integration-base` | `Integrate` skips `base = head` | `h-verify.ts:136` |
| `settle-once` | a second `Settle` refunds `envelope − actual` again | `h-actors.ts:272`, 277 |
| `budget-escrow` | `Spawn` may overdraw the parent; `Return` may overrun by 1 | `h-actors.ts:61`, 213 |
| `slot-release` | `Yield` keeps the slot | `h-actors.ts:115` |
| `veto` | `Judge` may record a reject on an accepted subject | `h-verify.ts:23`; the aggregate is unchanged for one-slot sheets (`core/model.ts` `allSlotResults`) |
| `stale-commit-recheck` | `Integrate`/`Commit` skip the invalid, accepted and dependency checks | `h-verify.ts:94`, 105, 130 |
| `child-integration` | `Commit(d)` skips the child DAG; o2's return auto-accepts n:d | `h-verify.ts:96`, `h-actors.ts:260` |
| `invalidation` | `Revoke` marks nothing stale | `h-verify.ts:254` |
| `retry-bound` | `Spawn` skips the retry count | `h-actors.ts:65` |
| `epoch-check` | a stale-epoch return is work, and `Integrate` skips the epoch check | `h-actors.ts:230`, `h-verify.ts:132` |
| `honest-halt` | `Halt` skips `HaltHolds` | `h-verify.ts:271` |

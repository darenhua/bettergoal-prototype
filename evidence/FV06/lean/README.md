# FV06 task 3: Lean proof of budget conservation

**Status: PROVED.** The proof covers the abstraction below. It is not a proof about the TypeScript itself.

Proof: `formal/lean/Budget.lean`. Build log: `build.txt` (this folder).

## Rebuild

```sh
formal/lean/build-evidence.sh      # clean build; rewrites evidence/FV06/lean/build.txt
# or by hand:
cd formal/lean && rm -rf .lake && ~/.elan/bin/lake build
```

The project uses core Lean `leanprover/lean4:v4.36.0` only, with no Mathlib and no dependencies.

## Theorems (verbatim)

```lean
def Conserved (s : St) : Prop :=
  s.free + s.reserve + total heldOpen s.r s.n + total Res.charged s.r s.n = s.initial ∧
  s.spent = total Res.charged s.r s.n

theorem step_preserves {s s' : St} (h : Inv s) (hs : Step s s') : Inv s'
theorem step_conserves {s s' : St} (h : Inv s) (hs : Step s s') : Conserved s'
theorem reachable_conserves {s : St} (h : Reachable s) :
    s.free + s.reserve + total heldOpen s.r s.n + total Res.charged s.r s.n = s.initial ∧
    s.spent = total Res.charged s.r s.n
theorem reachable_refund_exact {s : St} (h : Reachable s) (i : Nat) (hi : i < s.n)
    (hopen : (s.r i).isOpen = true) : refund (s.r i) + (s.r i).actual.getD 0 = (s.r i).held
theorem reachable_I09_6 {s : St} (h : Reachable s) (i : Nat) (hi : i < s.n) :
    ((s.r i).isOpen = false → (s.r i).held = 0) ∧ ((s.r i).isOpen = true → (s.r i).charged = 0)
```

`Reachable` starts from `seedSt initial reserve env` with any naturals where `reserve + env ≤ initial`. It then takes any finite number of `Step`s. The result therefore holds for every initial budget, every seeded reserve, every envelope and any number of reservations.

Conservation alone is not inductive, so `Inv` strengthens it with five more facts:
- `cap`: an open reservation's recorded actual is at most its `held`.
- `parentLt`: a parent's index is below its child's.
- `parentOpen`: an open child has an open parent.
- `settledEmpty`: a settled reservation has `held = 0`.
- `openUncharged`: an open reservation has `charged = 0`.

`cap` makes the settle refund `held − actual` exact, so Nat truncation never fires (`reachable_refund_exact`). The spawn and seed subtractions are exact by their guards. `parentOpen` makes a child's refund land in a `held` that `Σ held(open)` counts.

`#print axioms` reports `[propext, Quot.sound]` for all five theorems. `grep -nwE 'sorry|admit|axiom|native_decide'` finds no hits. Both outputs are in `build.txt`.

## Model and its mapping to the reducer

The state holds `initial, free, reserve, spent` and a reservation table `r : Nat → Res` of length `n`. Each record `Res` holds `src` (free, reserve or parent index), `held`, `charged`, `actual : Option Nat` and `isOpen`.

| Lean | Reducer | Guards modelled |
|---|---|---|
| `seedSt` | `seed`, core/h-grow.ts:95-116 | `reserve + env ≤ initial` (95). Root has `source: "free"` and holds `rootEnvelope` (113). `free = initial − reserve − env` (100) |
| `Step.spawnReserve` | `requestSpawn`, core/h-actors.ts:58, 60, 83 | `env ≤ reserve` |
| `Step.spawnParent` | `requestSpawn`, core/h-actors.ts:59-61, 84 | `env ≤ parent.held` (`budget-escrow`). Parent is open and has no attempt (see assumptions) |
| `Step.submitReturn` | `submitReturn`, core/h-actors.ts:211-213 | Open (211). No prior attempt (212). `actual ≤ held`, the overrun check (213) |
| `Step.fail` | `fail`, core/h-actors.ts:313-333 | Open and no attempt (315). Records `actual = held` (320) |
| `Step.settle` / `settleSt` | `settle`, core/h-actors.ts:269-288 | Open (272, `settle-once`). All children settled (275). Charges `actual ?? 0` (276). Refunds `held − actual` to `free`, `reserve` or the parent's `held` (277-284). `spent += actual` (285) |

## What the model widens, narrows and leaves out

**Wider than the reducer.** These changes add states, so the proof covers more than the reducer reaches:
- Settle drops the actor-status guard (h-actors.ts:274).
- `spawnReserve` is allowed for any purpose. The reducer allows it only for review spawns (58), or for work spawns when `review-reserve` is off (60).
- A parent carve is allowed even when the reserve would cover the spawn.

Settle without an attempt charges 0. This matches the reducer's `?? 0` at line 276.

**Narrower than the reducer.** `spawnParent` requires the parent reservation to be open with no recorded attempt. `requestSpawn` does not check this itself. The fact was checked by reading the code, not proved in Lean. It follows from these reducer facts:
- engine.ts:77 requires the sender to be `running`.
- `submitReturn` and `fail` move the actor to returned or cancelled (h-actors.ts:245, 325).
- Only `dispatch` sets `running` (h-actors.ts:102), and only from queued or waiting (98). `queued` is set only at spawn (88). `waiting` is set only by `yield` from a running actor (114). So a returned or cancelled actor never runs again.
- `settle` needs the actor returned or cancelled (h-actors.ts:274), so a running sender's reservation is open. The model's own `Step.settle` drops this guard. The narrower `spawnParent` precondition stands in for it.

Without this precondition, a carve after the return could push `held` below the recorded actual, and the settle refund would go negative.

**Step completeness.** A grep of `core/*.ts` finds these writers of the budget, reservations and attempts, and no others:
- `seed` writes the budget and the reservations (h-grow.ts:100, 111).
- `requestSpawn` writes reservations and the reserve (h-actors.ts:82-84).
- `submitReturn` writes attempts (236).
- `settle` writes reservations and the budget (278-285).
- `fail` writes attempts (322).

Every other event leaves these fields unchanged, so it is a stutter step for this model.

**Left out:**
- Fuel, deadlines, epochs, slots, effects, messages and agents. Agent status is abstracted to the two preconditions above.
- Retry and depth bounds, roles, artifacts and judgments.
- Reservation IDs. Reservations are indexed by spawn order, and the reducer's record map is modelled as a total function, so table entries past `n` are never read.
- `envelope`, so `charged ≤ envelope` (the rest of I09.6) and I09.4's `envelope ≤ parent envelope` are not proved.
- I09.7 (reserve conservation) is not proved. See the note below.

**Non-vacuity and sensitivity.** `tr3_reachable` builds a concrete reachable trace: seed 100/10/50, carve 20, return 5, settle. A `decide` check confirms its buckets: free 40, reserve 10, root held 45, spent 5. A second `decide` check shows that settling the settled child again breaks `Conserved`, because it charges the actual a second time. The `hopen` guard excludes this. The check is analogous to the `settle-once` substitution, not identical. The reducer's second settle refunds `envelope − actual` (h-actors.ts:277), and the model's refunds 0.

## Note on I09.7 (inferred, not run)

invariants.ts:992 sums `held` and `charged` over reserve-sourced reservations only. The schema lets `purpose` and `role` vary independently (core/schema.ts:129). So an orchestrator spawned with `purpose: "review"` draws from `reserve` (h-actors.ts:58). Orchestrators may call `requestSpawn` (core/tables.ts:22). That orchestrator could then carve a child from its reserve-sourced `held`. The child is parent-sourced, so I09.7 as computed would drop by the child's envelope. I09.2 still holds. This reading is inferred from the code and was not reproduced with a run.

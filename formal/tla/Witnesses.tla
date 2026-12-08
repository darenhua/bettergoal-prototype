----------------------------- MODULE Witnesses -----------------------------
(***************************************************************************)
(* Reachability witnesses. Each W_x is the NEGATION of an interesting      *)
(* state, checked as an invariant on its own TLC run. TLC must violate it  *)
(* (exit 12, with a trace); a W_x that holds (exit 0) means the state is   *)
(* unreachable and every invariant whose antecedent needs it is vacuous.   *)
(* scripts/fv06-tlc.ts runs them; scripts/fv06-replay.ts replays the       *)
(* traces on the TypeScript reducer.                                       *)
(***************************************************************************)
EXTENDS Reducer

AccA1 == [n |-> "a", att |-> "a1", v |-> "accept"]

\* Random-walk depth marker: in TLC simulation mode (-simulate) this breaks on the first state 25 steps deep, so TLC dumps a
\* random 25-step behaviour for scripts/fv06-replay.ts. Not a reachability witness.
W_Deep == TLCGet("level") < 26

\* Race and attempt binding (S08 shape): a1 was judged on its stale candidate, a2 rebased on the new head and integrated.
\* EXPECTED UNREACHABLE in this world (scripts/fv06-tlc.ts EXPECTED_VACUOUS): nothing but n:a can advance ws:root before n:a.
W_RebasedIntegrated == ~(st["a"].ig /\ st["a"].batt = "a2" /\ AccA1 \in judg /\ base["a2"] # "ss0")
\* Attempt binding without a rebase: a1 was judged, but a2 is the attempt integrated (it needed its own accept).
W_OtherAttemptIntegrated == ~(st["a"].ig /\ st["a"].batt = "a2" /\ AccA1 \in judg)
\* Sibling dependency race: n:b integrated on top of n:a's candidate after n:a was accepted.
W_DependentIntegrated == ~(ValidAcc("b") /\ st["b"].ig /\ base[st["b"].batt] # "ss0")
\* Delegation: the depth-2 executor's work integrated in dag:c, dag:c accepted, then the delegating node n:d committed.
W_DelegatedAccepted == ~(ValidAcc("d") /\ ValidAcc("dagc") /\ st["c"].ig /\ att["c1"].kind = "completed")
\* Revocation turns accepted n:a stale, and n:b stale by the dependency cascade.
W_RevocationCascade == ~(st["a"].inv = "revocation" /\ st["b"].inv = "dependency")
\* Revocation reaches across delegation: n:d stale by revocation while dag:c (human slot) stays accepted.
W_RevokeDelegated == ~(st["d"].inv = "revocation" /\ ValidAcc("dagc"))
\* A veto recorded: an integrate whose aggregate is reject marks the node rejected.
W_Rejected == ~(\E n \in WsNodes : st[n].inv = "rejected")
\* Steering: a late return under the old epoch is recorded as an observation.
W_Observation == ~(\E x \in Spawnable : att[x].disp = "observation")
\* Steering acknowledged, then a work return under the new epoch integrated.
W_SteeredIntegrated == ~(steer["a1"] = "acked" /\ st["a"].batt = "a1" /\ st["a"].ig)
\* Supervision: both orchestrators waiting at once.
W_BothWaiting == ~(ag[Neon].st = "waiting" /\ ag["o2"].st = "waiting")
\* All worker slots full with an actor still queued.
W_SlotsFull == ~(Cardinality(holders) = Cap /\ \E x \in Spawnable : ag[x].st = "queued")
\* A nested settle with a refund flowing up two levels: c1 and o2 settled, both under their envelopes.
W_NestedRefund == ~(res["c1"].st = "settled" /\ res["o2"].st = "settled" /\ res["c1"].charged < Env["c1"] /\ res["o2"].charged < Env["o2"])
\* Retry bound reached on n:a without acceptance.
W_RetryLimit == ~(RetryCount("a") = MaxRetries /\ ~st["a"].acc)
\* The review reserve drained by the reviewer.
W_ReserveDrained == ~(res["rv"].src = "reserve" /\ reserve = 0)
\* A cancelled actor: cancelRequested, then a cancelled return.
W_CancelledReturn == ~(\E x \in Spawnable : ag[x].st = "cancelled" /\ att[x].kind = "cancelled")
\* Each modelled halt reason.
W_HaltRootAccepted == ~(halted = "root_accepted")
W_HaltBudgetExhausted == ~(halted = "budget_exhausted")
=============================================================================

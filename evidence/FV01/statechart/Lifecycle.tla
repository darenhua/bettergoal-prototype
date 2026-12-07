---- MODULE Lifecycle ----
EXTENDS Naturals
\* Contract v0 lifecycle: one actor frame, its reservation, and one subject version's standing.
\* Action names are contract event kinds. cancelReq = active frame with cancelRequested set.
VARIABLES actor, slot, res, settles, wasSettled, standing, verified, wasInvalid
vars == <<actor, slot, res, settles, wasSettled, standing, verified, wasInvalid>>

Invalid == {"stale", "falsified", "rejected"}
Valid == {"proposed", "authorized", "accepted"}
Live == {"running", "waiting", "cancelReq"}

Init == /\ actor = "queued" /\ slot = FALSE /\ res = "open" /\ settles = 0 /\ wasSettled = FALSE
        /\ standing = "proposed" /\ verified = FALSE /\ wasInvalid = FALSE

AU == UNCHANGED <<standing, verified, wasInvalid>>
RU == UNCHANGED <<res, settles, wasSettled>>
SU == UNCHANGED <<actor, slot, res, settles, wasSettled>>

dispatch == actor \in {"queued", "waiting"} /\ ~slot /\ actor' = "running" /\ slot' = TRUE /\ RU /\ AU
yield == actor = "running" /\ actor' = "waiting" /\ slot' = FALSE /\ RU /\ AU
submitReturn == actor = "running" /\ actor' = "returned" /\ slot' = FALSE /\ RU /\ AU
submitReturnCancelled == actor = "cancelReq" /\ slot /\ actor' = "cancelled" /\ slot' = FALSE /\ RU /\ AU
fail == actor \in Live /\ actor' = "returned" /\ slot' = FALSE /\ RU /\ AU
cancelQueued == actor = "queued" /\ actor' = "cancelled" /\ UNCHANGED slot /\ RU /\ AU
cancel == actor \in {"running", "waiting"} /\ actor' = "cancelReq" /\ UNCHANGED slot /\ RU /\ AU
tick == actor \in {"running", "waiting"} /\ actor' = "cancelReq" /\ UNCHANGED slot /\ RU /\ AU
settle == res = "open" /\ actor \in {"returned", "cancelled"}
          /\ actor' = (IF actor = "returned" THEN "closed" ELSE actor)
          /\ res' = "settled" /\ settles' = settles + 1 /\ wasSettled' = TRUE /\ UNCHANGED slot /\ AU

proposePlan == standing = "proposed" /\ standing' = "authorized" /\ UNCHANGED <<verified, wasInvalid>> /\ SU
recordJudgment == standing = "authorized" /\ ~verified /\ verified' = TRUE /\ UNCHANGED <<standing, wasInvalid>> /\ SU
recordReject == standing \in {"proposed", "authorized"} /\ standing' = "rejected" /\ wasInvalid' = TRUE /\ UNCHANGED verified /\ SU
commit == standing = "authorized" /\ verified /\ standing' = "accepted" /\ UNCHANGED <<verified, wasInvalid>> /\ SU
revoke == standing = "accepted" /\ standing' = "stale" /\ wasInvalid' = TRUE /\ UNCHANGED verified /\ SU
falsify == standing \in Valid /\ standing' = "falsified" /\ wasInvalid' = TRUE /\ UNCHANGED verified /\ SU

Done == actor \in {"closed", "cancelled"} /\ res = "settled" /\ standing \in Invalid \cup {"accepted"} /\ UNCHANGED vars

Next == dispatch \/ yield \/ submitReturn \/ submitReturnCancelled \/ fail \/ cancelQueued \/ cancel \/ tick \/ settle
     \/ proposePlan \/ recordJudgment \/ recordReject \/ commit \/ revoke \/ falsify \/ Done

WaitingHoldsNoSlot == actor \notin {"running", "cancelReq"} => ~slot
SettledNeverReopens == /\ settles <= 1 /\ (wasSettled => res = "settled")
AcceptedRequiresVerification == standing = "accepted" => verified
InvalidNeverValid == wasInvalid => standing \in Invalid
====

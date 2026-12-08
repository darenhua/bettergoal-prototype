---------------------------- MODULE ChartRace ----------------------------
(* Chart-only bound for /statechart: the root orchestrator never yields and no budget is settled, so the race on n:a fits the
   chart budget. The full model is checked by scripts/fv06-tlc.ts, not by this module. *)
EXTENDS Reducer
ChartBound == ag[Neon].st = "running" /\ \A x \in All : res[x].st # "settled"
=============================================================================

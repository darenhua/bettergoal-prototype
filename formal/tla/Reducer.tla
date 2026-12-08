------------------------------ MODULE Reducer ------------------------------
(***************************************************************************)
(* FV06: a finite model of the pure reducer core/ step(state, event) for   *)
(* one concrete world (scripts/fv06-world.ts). Every action is exactly one *)
(* reducer event; formal/tla/MAPPING.md names the handler and lines.       *)
(*                                                                         *)
(* World after the setup prefix (seed, dispatch neon, proposePlan dag:c,   *)
(* proposePlan dag:root@2):                                                *)
(*   n:a  writes ws:root, slot:test (verifier key, q:vitest)               *)
(*   n:b  writes ws:root, slot:human, prerequisite n:a                     *)
(*   n:d  no writes, slot:test, childDag dag:c (accepted by commit)        *)
(*   n:c  (dag:c) writes ws:c, slot:test                                   *)
(*   dagr = dag:root@2, dagc = dag:c@1, aggregate sheets with slot:human   *)
(* Agents: neon (root orchestrator, running) and the spawnable table       *)
(* below.                                                                  *)
(*                                                                         *)
(* Disabled is a set of contract/guards.ts guard IDs. Each one switches    *)
(* the model to what makeStep(new Set([guard])) does, so a counterexample  *)
(* of a mutant run can be replayed on the guard-disabled reducer.          *)
(***************************************************************************)
EXTENDS Integers, FiniteSets, Sequences, TLC

CONSTANTS Spawnable,   \* subset of the agent table that may be spawned
          Disabled,    \* guard IDs switched off (mutants); {} is the faithful model
          SteerTargets, \* agents the parent may steer (epoch bump)
          Features,    \* event families explored: subset of {"cancel","fail","reject","revoke","halt"}
          ReviewOrch   \* TRUE: o2 is spawned with purpose "review" (envelope 5, c1 envelope 3), which the schema allows (D-FV06-1)
Feat(x) == x \in Features

Neon == "neon"
Table == {"a1", "a2", "a3", "b1", "b2", "o2", "c1", "rv"}
ASSUME Spawnable \subseteq Table /\ SteerTargets \subseteq Spawnable
All == Spawnable \cup {Neon}

Parent == [x \in Table |-> IF x = "c1" THEN "o2" ELSE Neon]
Role   == [x \in Table |-> CASE x = "o2" -> "orchestrator" [] x = "rv" -> "reviewer" [] OTHER -> "executor"]
NodeOf == [x \in Table |-> CASE x \in {"a1","a2","a3","rv"} -> "a" [] x \in {"b1","b2"} -> "b" [] x = "c1" -> "c" [] OTHER -> "d"]
Env    == [x \in Table |-> CASE x = "o2" -> (IF ReviewOrch THEN 5 ELSE 20) [] x = "rv" -> 5 [] x = "c1" /\ ReviewOrch -> 3 [] OTHER -> 8]
Purpose == [x \in Table |-> IF x = "rv" \/ (x = "o2" /\ ReviewOrch) THEN "review" ELSE "work"]
RoleOf(x) == IF x = Neon THEN "orchestrator" ELSE Role[x]
Executors == {x \in Spawnable : Role[x] = "executor"}

Initial == 240  SeedReserve == 5  RootEnv == 100  Cap == 3  MaxRetries == 2

WsNodes == {"a", "b", "c"}                 \* nodes whose target has allowedWrites
WsOf == [n \in {"a","b","c","d"} |-> IF n = "c" THEN "c" ELSE "root"]
TestNodes == {"a", "c", "d"}               \* slot:test, filled by the verifier key q:vitest
Dags == {"dagr", "dagc"}
Subjects == {"a", "b", "c", "d"} \cup Dags
DepsOf == [s \in Subjects |-> CASE s = "b" -> {"a"} [] s = "d" -> {"dagc"} [] OTHER -> {}]

ON(g) == g \notin Disabled
Active == {"queued", "running", "waiting"}
NoAtt == [kind |-> "none", disp |-> "none", ep |-> 0, actual |-> 0]
NoJ == [n |-> "none", att |-> "none", v |-> "none"]

VARIABLES ag, res, att, base, holders, mail, steer, judg, dagJ, st, ws, revoked, halted, free, reserve, spent, lastEv
vars == <<ag, res, att, base, holders, mail, steer, judg, dagJ, st, ws, revoked, halted, free, reserve, spent, lastEv>>
\* lastEv records the event a step stands for. It is excluded from the VIEW, so it never splits a state.
view == <<ag, res, att, base, holders, mail, steer, judg, dagJ, st, ws, revoked, halted, free, reserve, spent>>

HeadOf(w) == IF ws[w] = <<>> THEN "ss0" ELSE ws[w][Len(ws[w])].att
ValidAcc(s) == st[s].acc /\ st[s].inv = "none"
Applicable(j) == j.n \notin TestNodes \/ ~revoked   \* a human judgment is always applicable; a test one until q:vitest is revoked
Src(x) == res[x].src

Init ==
  /\ ag = [x \in All |-> IF x = Neon THEN [st |-> "running", ep |-> 0, cr |-> FALSE] ELSE [st |-> "none", ep |-> 0, cr |-> FALSE]]
  /\ res = [x \in All |-> IF x = Neon THEN [st |-> "open", held |-> RootEnv, charged |-> 0, src |-> "free"]
                                        ELSE [st |-> "none", held |-> 0, charged |-> 0, src |-> "none"]]
  /\ att = [x \in All |-> NoAtt]
  /\ base = [x \in Executors |-> "none"]
  /\ holders = {Neon}
  /\ mail = [x \in All |-> FALSE]
  /\ steer = [x \in All |-> "none"]
  /\ judg = {}
  /\ dagJ = [d \in Dags |-> FALSE]
  /\ st = [s \in Subjects |-> [acc |-> FALSE, inv |-> "none", bj |-> NoJ, batt |-> "none", ig |-> FALSE]]
  /\ ws = [w \in {"root", "c"} |-> <<>>]
  /\ revoked = FALSE
  /\ halted = "none"
  /\ free = Initial - SeedReserve - RootEnv
  /\ reserve = SeedReserve
  /\ spent = 0
  /\ lastEv = [kind |-> "init"]

\* ---------------------------------------------------------------- helpers
Children(p) == {x \in Spawnable : Parent[x] = p}
ActiveDesc(x) == {x} \cup {y \in Spawnable : Parent[y] = x /\ ag[y].st \in Active}  \* depth 2 is the deepest the table goes
RetryCount(n) == Cardinality({x \in Spawnable : NodeOf[x] = n /\ Purpose[x] = "work" /\ (att[x].kind # "none" \/ res[x].st = "open")})

\* Invalidation cascade (core/facts.ts cascade): a valid accepted subject whose basis deps hold an invalid subject goes stale.
Cascade(s0) == [s \in Subjects |->
                 IF s0[s].acc /\ s0[s].inv = "none" /\ \E d \in DepsOf[s] : s0[d].inv # "none"
                 THEN [s0[s] EXCEPT !.inv = "dependency"] ELSE s0[s]]
CascadeAll(s0) == Cascade(Cascade(s0))   \* the dependency chain is at most two long (b -> a, d -> dagc)

\* Slot verdict over applicable judgments on a node (§6): reject > accept > unresolved. (No uncertain verdict is modelled.)
NodeJ(n) == {j \in judg : j.n = n /\ Applicable(j)}
\* With guard veto off the reducer's substitution (core/model.ts allSlotResults) only overrides a reject when another required
\* deterministic slot passes or an accept is confident; every sheet here has one required slot and no confidence, so the
\* aggregate is unchanged and only recordJudgment's veto check (vetoesAccepted) is lost.
Verdict(n) == IF \E j \in NodeJ(n) : j.v = "reject" THEN "reject"
              ELSE IF \E j \in NodeJ(n) : j.v = "accept" THEN "accept" ELSE "unresolved"
NoHalt == halted = "none"

\* ---------------------------------------------------------------- actor events (core/h-actors.ts)
Spawn(x) ==
  LET p == Parent[x]
      fromReserve == Purpose[x] = "review" /\ reserve >= Env[x]
      fits == fromReserve \/ Env[x] <= res[p].held \/ ~ON("budget-escrow")
  IN /\ NoHalt /\ ag[x].st = "none" /\ ag[p].st = "running"
     /\ fits
     /\ (Purpose[x] = "work" /\ ON("retry-bound")) => RetryCount(NodeOf[x]) < MaxRetries
     /\ ag' = [ag EXCEPT ![x] = [st |-> "queued", ep |-> 0, cr |-> FALSE]]
     /\ res' = IF fromReserve THEN [res EXCEPT ![x] = [st |-> "open", held |-> Env[x], charged |-> 0, src |-> "reserve"]]
               ELSE [res EXCEPT ![x] = [st |-> "open", held |-> Env[x], charged |-> 0, src |-> "parent"], ![p].held = @ - Env[x]]
     /\ reserve' = IF fromReserve THEN reserve - Env[x] ELSE reserve
     /\ base' = IF x \in Executors THEN [base EXCEPT ![x] = HeadOf(WsOf[NodeOf[x]])] ELSE base
     /\ lastEv' = [kind |-> "requestSpawn", agent |-> x, base |-> IF x \in Executors THEN HeadOf(WsOf[NodeOf[x]]) ELSE HeadOf("root")]
     /\ UNCHANGED <<att, holders, mail, steer, judg, dagJ, st, ws, revoked, halted, free, spent>>

Dispatch(x) ==
  /\ NoHalt /\ ag[x].st \in {"queued", "waiting"} /\ Cardinality(holders) < Cap /\ res[x].st = "open"
  /\ ag' = [ag EXCEPT ![x].st = "running"]
  /\ holders' = holders \cup {x}
  /\ mail' = [mail EXCEPT ![x] = FALSE]
  /\ lastEv' = [kind |-> "dispatch", agent |-> x]
  /\ UNCHANGED <<res, att, base, steer, judg, dagJ, st, ws, revoked, halted, free, reserve, spent>>

Yield(x) ==
  /\ NoHalt /\ RoleOf(x) # "reviewer" /\ ag[x].st = "running"
  /\ (\E y \in Children(x) : ag[y].st \in Active) \/ mail[x] \/ steer[x] = "pending"
  /\ ag' = [ag EXCEPT ![x].st = "waiting"]
  /\ holders' = IF ON("slot-release") THEN holders \ {x} ELSE holders
  /\ lastEv' = [kind |-> "yield", agent |-> x, ep |-> ag[x].ep]
  /\ UNCHANGED <<res, att, base, mail, steer, judg, dagJ, st, ws, revoked, halted, free, reserve, spent>>

\* submitReturn. e is the envelope epoch: the current one, or 0 after a steer (a late return, recorded as an observation, A14).
Return(x, outcome, actual, e) ==
  LET stale == ON("epoch-check") /\ e < ag[x].ep
      autoAccept == ~ON("child-integration") /\ x = "o2" /\ outcome = "completed" /\ ~stale
  IN /\ NoHalt /\ ag[x].st = "running" /\ res[x].st = "open" /\ att[x].kind = "none"
     /\ (ON("budget-escrow") => actual <= res[x].held)
     /\ att' = [att EXCEPT ![x] = [kind |-> outcome, disp |-> IF stale THEN "observation" ELSE "work", ep |-> e, actual |-> actual]]
     /\ ag' = [ag EXCEPT ![x].st = IF ag[x].cr /\ outcome = "cancelled" THEN "cancelled" ELSE "returned"]
     /\ holders' = holders \ {x}
     /\ mail' = IF x = Neon THEN mail ELSE [mail EXCEPT ![Parent[x]] = TRUE]
     /\ st' = IF autoAccept THEN [st EXCEPT !["d"] = [acc |-> TRUE, inv |-> "none", bj |-> NoJ, batt |-> "none", ig |-> FALSE]] ELSE st
     /\ lastEv' = [kind |-> "submitReturn", agent |-> x, outcome |-> outcome, actual |-> actual, ep |-> e,
                   snapshot |-> (x \in Executors /\ outcome = "completed"), base |-> IF x \in Executors THEN base[x] ELSE "none"]
     /\ UNCHANGED <<res, base, steer, judg, dagJ, ws, revoked, halted, free, reserve, spent>>

\* The actual a return reports is 1 (refund the rest). A full spend is the controller's fail (actual = held). With guard
\* budget-escrow off, a return may also overrun its held by one. (Bound: one value keeps the budget lattice small.)
Actuals(x) == {1} \cup (IF ~ON("budget-escrow") THEN {res[x].held + 1} ELSE {})

Fail(x) ==
  /\ NoHalt /\ ag[x].st # "none" /\ res[x].st = "open" /\ att[x].kind = "none"
  /\ att' = [att EXCEPT ![x] = [kind |-> "failed", disp |-> "work", ep |-> ag[x].ep, actual |-> res[x].held]]
  /\ ag' = [ag EXCEPT ![x].st = IF ag[x].cr \/ ag[x].st = "cancelled" THEN "cancelled" ELSE "returned"]
  /\ holders' = holders \ {x}
  /\ mail' = IF x = Neon THEN mail ELSE [mail EXCEPT ![Parent[x]] = TRUE]
  /\ lastEv' = [kind |-> "fail", agent |-> x]
  /\ UNCHANGED <<res, base, steer, judg, dagJ, st, ws, revoked, halted, free, reserve, spent>>

Settle(x) ==
  LET again == res[x].st = "settled"
      actual == att[x].actual
      refund == (IF again THEN (IF x = Neon THEN RootEnv ELSE Env[x]) ELSE res[x].held) - actual
  IN /\ NoHalt
     /\ \/ res[x].st = "open" /\ ag[x].st \in {"returned", "cancelled"}
           /\ \A y \in Children(x) : ~(res[y].src = "parent" /\ res[y].st = "open")
        \/ again /\ ~ON("settle-once")
     /\ res' = LET r1 == [res EXCEPT ![x] = [@ EXCEPT !.st = "settled", !.held = 0, !.charged = @ + actual]]
               IN IF Src(x) = "parent" THEN [r1 EXCEPT ![Parent[x]].held = @ + refund] ELSE r1
     /\ free' = IF Src(x) = "free" THEN free + refund ELSE free
     /\ reserve' = IF Src(x) = "reserve" THEN reserve + refund ELSE reserve
     /\ spent' = spent + actual
     /\ ag' = IF ag[x].st = "returned" THEN [ag EXCEPT ![x].st = "closed"] ELSE ag
     /\ lastEv' = [kind |-> "settle", agent |-> x]
     /\ UNCHANGED <<att, base, holders, mail, steer, judg, dagJ, st, ws, revoked, halted>>

\* cancel by the controller: a queued actor ends now; a running or waiting one and its active descendants get cancelRequested.
Cancel(x) ==
  /\ NoHalt /\ ag[x].st \in Active
  /\ IF ag[x].st = "queued"
     THEN /\ ag' = [ag EXCEPT ![x].st = "cancelled"]
          /\ mail' = IF x = Neon THEN mail ELSE [mail EXCEPT ![Parent[x]] = TRUE]
     ELSE /\ ag' = [y \in All |-> IF y \in ActiveDesc(x) THEN [ag[y] EXCEPT !.cr = TRUE] ELSE ag[y]]
          /\ UNCHANGED mail
  /\ lastEv' = [kind |-> "cancel", agent |-> x]
  /\ UNCHANGED <<res, att, base, holders, steer, judg, dagJ, st, ws, revoked, halted, free, reserve, spent>>

\* proposeSteering with changes (epoch + 1) by the running parent; at most one steer per target bounds the epoch.
Steer(x) ==
  /\ NoHalt /\ x \in SteerTargets /\ ag[Parent[x]].st = "running" /\ ag[x].st \in Active /\ ag[x].ep = 0
  /\ ag' = [ag EXCEPT ![x].ep = 1]
  /\ steer' = [steer EXCEPT ![x] = "pending"]
  /\ lastEv' = [kind |-> "proposeSteering", agent |-> x, by |-> Parent[x], byEp |-> ag[Parent[x]].ep]
  /\ UNCHANGED <<res, att, base, holders, mail, judg, dagJ, st, ws, revoked, halted, free, reserve, spent>>

Ack(x) ==
  /\ NoHalt /\ ag[x].st = "running" /\ steer[x] = "pending"
  /\ steer' = [steer EXCEPT ![x] = "acked"]
  /\ lastEv' = [kind |-> "ackSteering", agent |-> x, ep |-> ag[x].ep]
  /\ UNCHANGED <<ag, res, att, base, holders, mail, judg, dagJ, st, ws, revoked, halted, free, reserve, spent>>

\* ---------------------------------------------------------------- judgments and acceptance (core/h-verify.ts)
\* recordJudgment on a node: the verifier (slot:test) or root (slot:human on n:b). A workspace node's judgment names a completed
\* attempt of that node (it may be stale or an observation: Judgment.attempt is a claimed label); n:d's names none (commit ignores it).
JudgeTargets(n) == IF n \in WsNodes THEN {x \in Spawnable : NodeOf[x] = n /\ Purpose[x] = "work" /\ att[x].kind = "completed"} ELSE {"none"}
Judge(n, x, v) ==
  LET j == [n |-> n, att |-> x, v |-> v]
  IN /\ NoHalt /\ j \notin judg
     /\ (n = "d" => "o2" \in Spawnable /\ att["o2"].kind # "none")  \* the verifier runs on n:d once its orchestrator has returned
     /\ ~(ON("veto") /\ v = "reject" /\ ValidAcc(n) /\ Applicable(j))
     /\ judg' = judg \cup {j}
     /\ lastEv' = [kind |-> "recordJudgment", node |-> n, att |-> x, verdict |-> v]
     /\ UNCHANGED <<ag, res, att, base, holders, mail, steer, dagJ, st, ws, revoked, halted, free, reserve, spent>>

\* The human's accept of a DAG aggregate citing a produced workspace version (I13.4): one of its own nodes' integrations, or
\* for dagr also one of dag:c's (dagr delegates to dag:c).
Produced(d) == IF d = "dagc" THEN ws["c"] # <<>> ELSE ws["root"] # <<>> \/ ws["c"] # <<>>
JudgeDag(d) ==
  /\ NoHalt /\ ~dagJ[d] /\ Produced(d)
  /\ dagJ' = [dagJ EXCEPT ![d] = TRUE]
  /\ lastEv' = [kind |-> "judgeDag", dag |-> d, cite |-> IF d = "dagc" \/ ws["root"] = <<>> THEN <<"c", Len(ws["c"]) + 1>> ELSE <<"root", Len(ws["root"]) + 1>>]
  /\ UNCHANGED <<ag, res, att, base, holders, mail, steer, judg, st, ws, revoked, halted, free, reserve, spent>>

DepsHold(s) == \A d \in DepsOf[s] : ValidAcc(d)

Integrate(n, x) ==
  LET w == WsOf[n]
      named == {j \in NodeJ(n) : j.v = "accept" /\ j.att = x}
      anyAcc == {j \in NodeJ(n) : j.v = "accept"}
      bj == IF named # {} THEN CHOOSE j \in named : TRUE ELSE CHOOSE j \in anyAcc : TRUE
  IN /\ NoHalt /\ NodeOf[x] = n /\ Purpose[x] = "work"
     /\ att[x].kind = "completed" /\ att[x].disp = "work"
     /\ (ON("stale-commit-recheck") => ~st[n].acc /\ st[n].inv = "none")
     /\ (ON("epoch-check") => ag[x].ep = att[x].ep)
     /\ (ON("integration-base") => base[x] = HeadOf(w))
     /\ (ON("stale-commit-recheck") => DepsHold(n))
     /\ Verdict(n) \in {"accept", "reject"}
     /\ IF Verdict(n) = "reject"
        THEN /\ st' = CascadeAll([st EXCEPT ![n].inv = "rejected"])
             /\ UNCHANGED ws
             /\ lastEv' = [kind |-> "integrate", node |-> n, att |-> x, outcome |-> "rejected"]
        ELSE /\ (ON("attempt-judged") => named # {})
             /\ st' = [st EXCEPT ![n] = [acc |-> TRUE, inv |-> "none", bj |-> bj, batt |-> x, ig |-> TRUE]]
             /\ ws' = [ws EXCEPT ![w] = Append(@, [node |-> n, att |-> x, base |-> HeadOf(w)])]
             /\ lastEv' = [kind |-> "integrate", node |-> n, att |-> x, outcome |-> "accepted"]
     /\ UNCHANGED <<ag, res, att, base, holders, mail, steer, judg, dagJ, revoked, halted, free, reserve, spent>>

\* commit: n:d (no allowedWrites, delegating) and the two DAG aggregates.
Commit(s) ==
  LET v == IF s \in Dags THEN (IF dagJ[s] THEN "accept" ELSE "unresolved") ELSE Verdict(s)
      bj == IF s \in Dags THEN [n |-> s, att |-> "none", v |-> "accept"] ELSE CHOOSE j \in NodeJ(s) : j.v = "accept"
  IN /\ NoHalt
     /\ (ON("stale-commit-recheck") => ~st[s].acc /\ st[s].inv = "none")
     /\ (ON("stale-commit-recheck") => DepsHold(s) \/ s = "d")
     /\ (s = "d" /\ ON("child-integration") => ValidAcc("dagc"))
     /\ v \in {"accept", "reject"}
     /\ IF v = "reject"
        THEN st' = CascadeAll([st EXCEPT ![s].inv = "rejected"])
        ELSE st' = [st EXCEPT ![s] = [acc |-> TRUE, inv |-> "none", bj |-> bj, batt |-> "none", ig |-> FALSE]]
     /\ lastEv' = [kind |-> "commit", subject |-> s, outcome |-> IF v = "reject" THEN "rejected" ELSE "accepted"]
     /\ UNCHANGED <<ag, res, att, base, holders, mail, steer, judg, dagJ, ws, revoked, halted, free, reserve, spent>>

\* revoke q:vitest (root, citing the authorized spec:root@1): every subject whose basis uses it goes stale, then the cascade.
UsesVitest(s) == st[s].bj.n \in TestNodes /\ st[s].bj.v = "accept"
Revoke ==
  /\ NoHalt /\ ~revoked
  /\ revoked' = TRUE
  /\ st' = IF ON("invalidation")
           THEN CascadeAll([s \in Subjects |-> IF ValidAcc(s) /\ UsesVitest(s) THEN [st[s] EXCEPT !.inv = "revocation"] ELSE st[s]])
           ELSE st
  /\ lastEv' = [kind |-> "revoke"]
  /\ UNCHANGED <<ag, res, att, base, holders, mail, steer, judg, dagJ, ws, halted, free, reserve, spent>>

\* halt (controller), only for a reason that holds (core/halt.ts haltPreHolds). Modelled reasons: root_accepted, budget_exhausted.
HaltHolds(r) ==
  CASE r = "root_accepted" -> ValidAcc("dagr")
    [] r = "budget_exhausted" -> reserve = 0 /\ \A x \in All : (ag[x].st \in Active /\ RoleOf(x) = "orchestrator") => res[x].held = 0
Halt(r) ==
  /\ NoHalt /\ (ON("honest-halt") => HaltHolds(r))
  /\ halted' = r
  /\ lastEv' = [kind |-> "halt", reason |-> r]
  /\ UNCHANGED <<ag, res, att, base, holders, mail, steer, judg, dagJ, st, ws, revoked, free, reserve, spent>>

Next ==
  \/ \E x \in Spawnable : Spawn(x) \/ (Feat("cancel") /\ Cancel(x)) \/ Steer(x)
  \/ \E x \in All : Dispatch(x) \/ Yield(x) \/ (Feat("fail") /\ Fail(x)) \/ Settle(x) \/ Ack(x)
  \/ \E x \in All : \E o \in {"completed", "cancelled"} : \E a \in Actuals(x) : \E e \in {0, ag[x].ep} :
        (o = "cancelled" => ag[x].cr) /\ Return(x, o, a, e)
  \/ \E n \in {"a", "b", "c", "d"} : \E x \in JudgeTargets(n) : \E v \in (IF Feat("reject") THEN {"accept", "reject"} ELSE {"accept"}) : Judge(n, x, v)
  \/ \E d \in Dags : JudgeDag(d) \/ Commit(d)
  \/ \E n \in WsNodes : \E x \in Spawnable : Integrate(n, x)
  \/ Commit("d")
  \/ Feat("revoke") /\ Revoke
  \/ Feat("halt") /\ \E r \in {"root_accepted", "budget_exhausted"} : Halt(r)

Spec == Init /\ [][Next]_vars

\* ======================================================================= invariants (contract/invariants.ts clause IDs)
Agents == Spawnable \cup {Neon}
\* f is "held", "charged" or "reserve" (held + charged of reserve-sourced reservations only).
RECURSIVE SumOver(_, _)
SumOver(S, f) == IF S = {} THEN 0 ELSE
  LET x == CHOOSE y \in S : TRUE
      v == CASE f = "held" -> res[x].held [] f = "charged" -> res[x].charged
             [] f = "reserve" -> (IF res[x].src = "reserve" THEN res[x].held + res[x].charged ELSE 0)
  IN v + SumOver(S \ {x}, f)
SumHeld == SumOver(All, "held")
SumCharged == SumOver(All, "charged")
SumReserveSrc == SumOver(All, "reserve")

I09_1 == free >= 0 /\ reserve >= 0 /\ spent >= 0 /\ \A x \in All : res[x].held >= 0 /\ res[x].charged >= 0
I09_2 == free + reserve + SumHeld + SumCharged = Initial
I09_3 == spent = SumCharged
I09_5 == \A x \in Spawnable : res[x].src = "reserve" => Purpose[x] = "review"
I09_6 == \A x \in All : (res[x].st = "settled" => res[x].held = 0) /\ (res[x].st = "open" => res[x].charged = 0)
           /\ res[x].charged <= (IF x = Neon THEN RootEnv ELSE Env[x])
I09_7 == reserve + SumReserveSrc = SeedReserve
I09_8 == \A x \in All : res[x].st = "settled" => ag[x].st \notin Active
I09 == I09_1 /\ I09_2 /\ I09_3 /\ I09_5 /\ I09_6 /\ I09_7 /\ I09_8

\* I04: every valid accepted subject's basis names an applicable accept on its required slot, and no applicable veto stands.
BasisOk(s) == IF s \in Dags THEN dagJ[s] ELSE st[s].bj \in judg /\ st[s].bj.n = s /\ st[s].bj.v = "accept" /\ Applicable(st[s].bj)
I04_1_2 == \A s \in Subjects : ValidAcc(s) => BasisOk(s)
I04_3 == \A s \in Subjects \ Dags : ValidAcc(s) => ~\E j \in judg : j.n = s /\ j.v = "reject" /\ Applicable(j)
I04 == I04_1_2 /\ I04_3

\* I06: dependencies of a valid accepted subject hold; no reliance on the revoked qualification.
I06_1 == \A s \in Subjects : ValidAcc(s) => DepsHold(s)
I06_2 == \A s \in Subjects : ValidAcc(s) => ~(revoked /\ UsesVitest(s))
I06 == I06_1 /\ I06_2

\* I07: a stale subject's cause lies in its own basis; a rejection cites a reject judgment; the cascade is complete.
I07_1 == \A s \in Subjects : /\ st[s].inv = "revocation" => st[s].acc /\ UsesVitest(s) /\ revoked
                             /\ st[s].inv = "dependency" => st[s].acc /\ \E d \in DepsOf[s] : st[d].inv # "none"
I07_4 == \A s \in Subjects : st[s].inv = "rejected" => \E j \in judg : j.n = s /\ j.v = "reject"
I07_5 == \A s \in Subjects : st[s].acc /\ (\E d \in DepsOf[s] : st[d].inv # "none") => st[s].inv # "none"
I07 == I07_1 /\ I07_4 /\ I07_5

\* I10: workspace versions are an integration chain; each integration's node is accepted naming it and naming its attempt.
I10_1_2 == \A w \in {"root", "c"} : \A k \in 1..Len(ws[w]) :
             /\ ws[w][k].base = (IF k = 1 THEN "ss0" ELSE ws[w][k-1].att)
             /\ base[ws[w][k].att] = ws[w][k].base           \* candidate parent = the reservation base
I10_4 == \A w \in {"root", "c"} : \A k \in 1..Len(ws[w]) : LET n == ws[w][k].node IN st[n].acc /\ st[n].ig /\ st[n].batt = ws[w][k].att
I10_5 == \A n \in WsNodes : ValidAcc(n) => st[n].ig
I10_6 == \A n \in WsNodes : st[n].ig => st[n].bj.att = st[n].batt     \* scope: integrated nodes only (G1 r2 non-blocking 2)
I10 == I10_1_2 /\ I10_4 /\ I10_5 /\ I10_6

\* I11: retry bound per node; the halt reason holds. (Depth is static: the table is two deep under maxDepth 4.)
I11_2 == \A n \in {"a", "b", "c", "d"} : RetryCount(n) <= MaxRetries
I11_7 == halted # "none" => HaltHolds(halted)
I11 == I11_2 /\ I11_7

\* I12: slot holders are exactly the running actors within capacity; a delegating node accepted only over its accepted child;
\* a waiting actor has an active child or an undelivered message.
I12_1 == holders = {x \in All : ag[x].st = "running"} /\ Cardinality(holders) <= Cap
I12_2 == ValidAcc("d") => ValidAcc("dagc")
I12_4 == \A x \in All : ag[x].st = "waiting" => (\E y \in Children(x) : ag[y].st \in Active) \/ mail[x] \/ steer[x] = "pending"
I12 == I12_1 /\ I12_2 /\ I12_4

\* I02: the model has no proposePlan, so the topology is fixed by the constants. These are static sanity checks, not ordering checks.
I02 == /\ \A x \in Table : Parent[x] # x /\ (Parent[x] # Neon => Parent[Parent[x]] = Neon)   \* actor parent graph acyclic
       /\ "a" \notin DepsOf["a"] /\ "b" \notin DepsOf["a"]                                  \* prerequisites acyclic

TypeOK == /\ halted \in {"none", "root_accepted", "budget_exhausted"}
          /\ \A x \in All : ag[x].st \in {"none", "queued", "running", "waiting", "returned", "cancelled", "closed"}

Safety == TypeOK /\ I02 /\ I04 /\ I06 /\ I07 /\ I09 /\ I10 /\ I11 /\ I12

\* Progress, bounded: while not halted, a state with an active actor always has an enabled event (no stuck run).
NotStuck == halted # "none" \/ (\A x \in All : ag[x].st \notin Active) \/ ENABLED Next

\* I06.T1 as an action property: a step newly accepts a subject only through commit or integrate, from a fresh pre-state.
NewlyAccepted == {s \in Subjects : ~st[s].acc /\ st'[s].acc}
I06_T1 == [][\A s \in NewlyAccepted : lastEv'.kind \in {"commit", "integrate"} /\ st[s].inv = "none" /\ DepsHold(s)
                                        /\ (s \in WsNodes => att[st'[s].batt].disp = "work" /\ ag[st'[s].batt].ep = att[st'[s].batt].ep)]_vars
\* I09.T1: settle charges once.
I09_T1 == [][lastEv'.kind = "settle" => res[lastEv'.agent].st = "open"]_vars
\* I11.T2: halt is terminal.
I11_T2 == [][halted # "none" => UNCHANGED vars]_vars
=============================================================================

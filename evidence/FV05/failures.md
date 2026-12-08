# FV05 failures

5 distinct failure signature(s) over 8 failing sequence(s). Each is shrunk by fast-check (seed and path below) and then delta-minimized.

## D104: `clause|I07|I07.2|revoke|I07.2`

| Field | Value |
|---|---:|
| Invariant | I07 |
| Clause / outcome | I07.2 |
| Failing event | #16 `revoke` (`ev:g884`) |
| Seed and path | seed 5050, run 62, shrunk path `62:0:2:9:8:8:9:9:10:8:17:24:17:20` (13 shrinks) |
| Sequences hit | 3 |
| Events | 81 generated, 17 after minimization (`failures/D104.jsonl`) |
| Root cause | contract |
| Status | open: I07.2 reads an authority judgment's applicability against the current revoked set; a later revocation of the experiment's key makes a legal falsification look unauthorized. Needs a coordinator decision (move the conjunct to a transition clause, or reverse the falsification) |

State diff / detail:

```
artifact:art:g6@1 falsified without an authorized experiment on it
```

## D111-7326dd: `oracle|oracle|disagree|checkpoint|reject:snapshot_lineage / reject:malformed_payload`

| Field | Value |
|---|---:|
| Invariant | oracle |
| Clause / outcome | disagree |
| Failing event | #4 `checkpoint` (`ev:g565`) |
| Seed and path | seed 5051, run 14, shrunk path `14:1:0:5:8:0:11:10:10:11:13:10:13:20` (13 shrinks) |
| Sequences hit | 1 |
| Events | 90 generated, 5 after minimization (`failures/D111-7326dd.jsonl`) |
| Root cause | oracle |
| Status | open: oracle shape table has no optional members (checkpoint.snapshot of the wrong type) |

State diff / detail:

```
checkpoint disagree: oracle reject:snapshot_lineage, reducer reject:malformed_payload
```

## D110: `clause|I05|I05.4|falsify|I05.4`

| Field | Value |
|---|---:|
| Invariant | I05 |
| Clause / outcome | I05.4 |
| Failing event | #11 `falsify` (`ev:g925`) |
| Seed and path | seed 5052, run 94, shrunk path `94:0:2:14:9:13:11:8:9:10:28` (10 shrinks) |
| Sequences hit | 2 |
| Events | 80 generated, 12 after minimization (`failures/D110.jsonl`) |
| Root cause | contract |
| Status | open: I05.4 reads the standing of a qualification's cited evidence now; a later falsify of what the evidence rests on makes a legal grant look unsupported. Same decision as D104 |

State diff / detail:

```
q:g11 granted without independent support
```

## D111-000ae8: `oracle|oracle|disagree|proposeSteering|accept / reject:malformed_payload`

| Field | Value |
|---|---:|
| Invariant | oracle |
| Clause / outcome | disagree |
| Failing event | #3 `proposeSteering` (`ev:g697`) |
| Seed and path | seed 5055, run 269, shrunk path `269:0:2:1:1:27:9:10:16:12:11:10:10:12:15:13:12:13:13:19:19:19:19:19:26:25:25:25:25:25` (29 shrinks) |
| Sequences hit | 1 |
| Events | 39 generated, 4 after minimization (`failures/D111-000ae8.jsonl`) |
| Root cause | oracle |
| Status | open: oracle shape table has no optional members (proposeSteering.changes of the wrong type) |

State diff / detail:

```
proposeSteering disagree: oracle accept, reducer reject:malformed_payload
```

## D112: `oracle|oracle|disagree|proposePlan|reject:prerequisite_cycle / reject:stale_dependency`

| Field | Value |
|---|---:|
| Invariant | oracle |
| Clause / outcome | disagree |
| Failing event | #16 `proposePlan` (`ev:g1444`) |
| Seed and path | seed 5056, run 80, shrunk path `80:2:9:5:10:10:11:10:15:11:18` (10 shrinks) |
| Sequences hit | 1 |
| Events | 92 generated, 17 after minimization (`failures/D112.jsonl`) |
| Root cause | oracle |
| Status | open: oracle lacks rule 9 (a DAG revision that depends on an invalid subject) before the cycle check; probable, not confirmed |

State diff / detail:

```
proposePlan disagree: oracle reject:prerequisite_cycle, reducer reject:stale_dependency
```


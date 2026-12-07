# FV06 — Formal model or proof via Poteto pstack: Results Sheet

## Pinned by the coordinator (sheet v1, 2026-12-07)

Builders must not edit this section. A changed claim needs a versioned edit by the coordinator, recorded in `evidence/coordination-log.md`.

- **Risk retired:** R3/R6, event-ordering bugs that sampling misses.
- **Claim to the judge:** Within the declared bounds, no interleaving of the modelled actions violates I02, I04, I06, I07, I09, I10, I11 or I12. Budget conservation (or required-slot acceptance) is proved for all naturals in Lean.
- **Hard evidence:** The TLC config, distinct states, diameter and bounds, plus **reachability witnesses** showing the interesting states are actually reached. An action ↔ reducer-event mapping table, and formal traces replayed on the TypeScript reducer. The Lean theorem statement with `#print axioms`. A /statechart rendering. A project-local recheck skill.
- **Would refute the claim:** A reachability witness fails, meaning the check was vacuous. An unresolved counterexample. Lean using `sorry` or custom axioms.
- **Story beat:** "Every ordering, not just the ones we sampled."

## Evidence (filled in by the builder)

For each item under Hard evidence, give the file path or command, the actual output or number, and whether it meets the claim. State plainly where it falls short.

## Status

PENDING

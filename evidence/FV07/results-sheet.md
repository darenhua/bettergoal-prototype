# FV07 — Mutation and counterexample replay: Results Sheet

## Pinned by the coordinator (sheet v1, 2026-12-07)

Builders must not edit this section. A changed claim needs a versioned edit by the coordinator, recorded in `evidence/coordination-log.md`.

- **Risk retired:** R7, the checks are decorative.
- **Claim to the judge:** Every claimed safety property detects its planted fault, and the goals reject always-halt and always-accept baselines.
- **Hard evidence:** A mutant × detector matrix (scenario, PBT, TLC) with time to detect and shrunk trace per cell. Results of replaying formal counterexamples on the reducer, plus the list of replay gaps.
- **Would refute the claim:** A mutant that survives for a claimed property.
- **Story beat:** "We broke it on purpose, and the checks noticed every time."

## Evidence (filled in by the builder)

For each item under Hard evidence, give the file path or command, the actual output or number, and whether it meets the claim. State plainly where it falls short.

## Status

PENDING

# FV08 — Reconcile defects and maintain verification: Results Sheet

## Pinned by the coordinator (sheet v1, 2026-12-07)

Builders must not edit this section. A changed claim needs a versioned edit by the coordinator, recorded in `evidence/coordination-log.md`.

- **Risk retired:** R9, the evidence describes a stale version, or defects were "fixed" by weakening a check.
- **Claim to the judge:** Every defect found is classified and fixed without weakening anything, and all evidence is regenerated at the final commit.
- **Hard evidence:** A defect ledger: trace, invariant, root cause, fix, recheck. A diff of the invariant catalogue showing no silent removals or weakenings. An `npm run verify` log stamped with the final commit hash. The /maintain-formal-verification-skill drift report.
- **Would refute the claim:** An invariant changed without a ledger entry. An evidence hash that doesn't match the final commit.
- **Story beat:** "What we found, how we fixed it, and proof nothing got quietly weaker."

## Evidence (filled in by the builder)

For each item under Hard evidence, give the file path or command, the actual output or number, and whether it meets the claim. State plainly where it falls short.

## Status

PENDING

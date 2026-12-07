# FV05 — Stateful property-based test the actual reducer: Results Sheet

## Pinned by the coordinator (sheet v1, 2026-12-07)

Builders must not edit this section. A changed claim needs a versioned edit by the coordinator, recorded in `evidence/coordination-log.md`.

- **Risk retired:** R6/R7b, the scenarios only test paths we already thought of.
- **Claim to the judge:** Across at least 2,000 generated hostile sequences, no invariant breaks, and the generated runs reach deep, varied states rather than trivial ones.
- **Hard evidence:** A run manifest (seeds, counts, max length, elapsed time). Coverage histograms of node states, event kinds, nesting depth and accepted/rejected ratio. The oracle agreement count. Every failure with its shrunk trace, state diff, invariant ID and fix status.
- **Would refute the claim:** Coverage concentrated in shallow states, or most events rejected trivially. Any unresolved in-scope violation.
- **Story beat:** "Random adversaries couldn't break it, and they got deep."

## Evidence (filled in by the builder)

For each item under Hard evidence, give the file path or command, the actual output or number, and whether it meets the claim. State plainly where it falls short.

## Status

PENDING

# FV03 — Build mocked intelligence and independent oracle: Results Sheet

## Pinned by the coordinator (sheet v1, 2026-12-07)

Builders must not edit this section. A changed claim needs a versioned edit by the coordinator, recorded in `evidence/coordination-log.md`.

- **Risk retired:** R7a, the mocks are too cooperative or the oracle mirrors the core, so tests pass vacuously.
- **Claim to the judge:** The simulator produces every hostile class in sub-spec §6, and the oracle shares no code with the core.
- **Hard evidence:** A hostile-class catalogue with a histogram of generated instances per class. An import graph showing the oracle never imports from `core/`. A sanity mutant: a deliberately wrong reducer that the oracle disagrees with on fixtures. One mock protocol serving all three roles.
- **Would refute the claim:** A hostile class with zero generated instances. Any shared helper between the oracle and the core.
- **Story beat:** "Our adversary is real and our referee is independent."

## Evidence (filled in by the builder)

For each item under Hard evidence, give the file path or command, the actual output or number, and whether it meets the claim. State plainly where it falls short.

## Status

PENDING

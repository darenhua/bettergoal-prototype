# FV02 — Implement the whole pure functional core: Results Sheet

## Pinned by the coordinator (sheet v1, 2026-12-07)

Builders must not edit this section. A changed claim needs a versioned edit by the coordinator, recorded in `evidence/coordination-log.md`.

- **Risk retired:** R1, the four primitives and five artifacts can't express the whole process without side channels.
- **Claim to the judge:** Every parent transition is a typed event over the four primitives, the five artifacts and the declared supporting records, handled by one pure function. That covers parent §7.1 rows, §7.2 rows and the six §5.1 adapter commands.
- **Hard evidence:** A transition coverage matrix: parent rule → event type → unit test ID → pass. A state-field audit mapping every `State` field to a primitive, artifact or supporting record. A test that a rejected event leaves the protected-state hash unchanged. An import check showing the core has no effectful dependencies. One canonical replay format.
- **Would refute the claim:** A parent rule that needs an unmapped field. A reducer branch that inspects free text.
- **Story beat:** "The whole scientific process fits in one pure function."

## Evidence (filled in by the builder)

For each item under Hard evidence, give the file path or command, the actual output or number, and whether it meets the claim. State plainly where it falls short.

## Status

PENDING

# Missing-input assumptions (A-series)

The sub-spec cites inputs that do not exist. These assumptions stand in for them; each is revisited at FV09.

- A1 Parent research DAG v0.2: not needed. The "parent kernel contract snapshot" that FV01 depends on is the
  parent engineering spec (to be supplied) plus sub-spec §§4–5, frozen by FV01 as `docs/contract-v0.md`.
- A2 Engineering audit ("Pasted markdown(6).md"): does not exist. Its named findings (acceptance deadlock,
  versioning, semantic/deterministic boundary, budget, interleaving) are treated as covered by I04/I06, I08,
  §5 semantic-event rule, I09, and the TLC model respectively. No further audit content is assumed.
- A3 Companion `functional_core_verification_research_dag.docx`: does not exist. `docs/fv-plan.md` is the
  authoritative FV01–FV09 DAG.
- A4 Parent T01–T19 mapping: derived from the parent engineering spec once supplied; if it has no T-IDs,
  the mapping is reported as a gap rather than invented.
- A5 Gate reviews G0–G4 are performed by a fresh subagent given only artifacts, not the author's reasoning.
  This is labeled "independent agent review", not human review.

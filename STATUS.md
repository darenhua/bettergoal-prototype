# STATUS: handoff for resuming (2026-12-08)

The prototype is capped for the user's demo. After the demo, rebuild it properly from here. This file is the single place to resume from. Update it and commit at every stop.

## Where things are

| Track | State | Commit / tag |
|---|---|---|
| v1 (spec v0.2, FV01–FV09) | **Frozen baseline.** FV01–FV04 done; G0 passed on round 5, G1 on round 2. FV05 is reduced and partial: 2,400 sequences, with open defects D104, D108 and D110–D112. FV06 is merged: 4 TLC configs pass, 17/17 witnesses, and the Lean budget conservation proof has no sorry. G2 was never run. FV07–FV09 are superseded. | tag `v1-baseline` (`e61539d`) |
| v0.6 design | `docs/v06/design.md` holds lessons L1–L13 from v1 and primitive decisions P1–P10 (objects plus refs, a six-op revise batch, tagged unions, one edge index, derived sheet sections, a transfer ledger, a four-state actor lifecycle, an independence predicate, a reevaluation rule, dropped redundant fields). `docs/v06/design-system.md` is the user's UI system (light default, Columbia-blue send button with white text). `docs/v06/ui-model.md` is the per-pane view-model, with coordinator decisions at the end. | `1b2581a` and earlier |
| v0.6 core prototype | **Demo-capped and green.** It is a pure reducer in `v06/core/` (kernel, guards registry, routing M1–M9, ledger, invariants K1–K8, project, expose). The world is in `v06/world/`: 10 hand chapters plus a generated scale run. The export is `v06/export/` (`runReplay`). There are 308 tests passing and 1 skipped. | `e856b24` |
| v0.6 dashboard | **Demo-ready.** Vite + Hono app in `v06/web/`. The server folds the real core over `v06/world/replay.json` at startup and serves the view-model at `/api/vm`. Built: start screen (`/better-goal` plus a blue send button), the materializations lineage with controls, the textless canvas frontier tree, the subagent file tree, the choice card when paused, the nested DAG drill-down, and change flashes. Verified headless: zero console errors, every /api route returns 200, all 497 frames played. Screenshots are in `evidence/v06/screenshots/ui-*.png`. Not checked: dark scheme, narrow layouts, and the scale replay in the UI. | `1ef46b5` |

## How to run

```bash
cd /home/ubuntu/code/coding-agent/fv-prototype
npm --prefix v06 run typecheck && npm --prefix v06 run test
npm --prefix v06 run replay      # regenerates v06/replay/replay*.json (gitignored), checks K1–K8 on every frame (~1 min)
npm --prefix v06/web install     # first time only
npm --prefix v06/web run dev -- --port 5199 --strictPort   # dashboard at http://localhost:5199/ (the input v06/world/replay.json is committed, so this works without running replay)
```

Last verified at `e856b24`: `replay ok: every frame passes K1-K8, every verdict matches the script, schema valid`.
- Main replay: 497 frames, ch1–ch10 = 33/46/37/61/28/43/66/74/56/53. replay.json is 36 MB; the compact form is 1.8 MB and is proven equivalent.
- Scale run: 3,634 frames, 2,189 tree nodes, 403 actors, depth 17, max frontier 83. replay-scale.json is 40 MB.

## What the demo shows, and what it does not
- **Shows.** The real v0.6 reducer runs over a scripted, mocked world. A recurring-task CLI is built with nested /app/auth and /app/auth/session modules and a recursive Results Sheet design. The run covers checkpoint, review and steer; falsification; a replan chain; trust revocation; a same-base collision; and an impossible task ending honestly. Near-neighbor illegal requests are refused with named guards.
- **Not established.**
  - No independent review of the v0.6 core.
  - No property tests, TLA+ or Lean on v0.6.
  - The oracle (L12) has not been written.
  - The mock agents are scripted or seeded and make no semantic choices. Spec coverage is partial: the world covers a subset of U01–U42, and no full witness matrix exists.
  - The open findings FND-001 to FND-024 in `docs/v06/findings.md` are unresolved.

## Open findings to decide (docs/v06/findings.md)
- FND-001: completion versus required descendant integration (D078/F29). Resolved by L10 for declared needs only; undeclared coupling remains (R07).
- FND-002: the three spec files cross-reference names and versions that don't exist.
- FND-003 to FND-012: the P1–P10 design deviations from spec §3. Each needs a user yes or no.
- FND-013 to FND-024: found while building. Experiment pass versus truth; free failed proposals; seed scope; reevaluation; recorded versus current validity; expressiveness of the five actions; first publish of an anchor; what makes a return "verified"; aggregate section versus completion; restoring acceptance after revocation; current revision without a ref; stranded scope.

## Next steps after the demo (in order)
1. Rebuild the dashboard properly per `docs/v06/ui-model.md`:
   - finish the choice card, the nested-DAG drill-down and the change flashes, plus the dark and narrow layouts;
   - use the compact replay form for load speed;
   - offer the scale run as a second scenario.
2. Close the replay gaps the view-model asked for (ui-model.md "additions"): per-actor choices for every live Neon, Spec anchor text documents, full prototype lineage with what was kept and discarded, and `meta.goal`.
3. Get user decisions on FND-003 to FND-012 and the other open findings.
4. Write the v0.6 verification plan (`docs/v06/plan.md`), slicing formal models by concern:
   - ledger: reuse the FV06 Lean proof;
   - acceptance conjunction: finite or Lean;
   - stale-publish races: a small TLA+ model, reusing the FV06 rebase pattern;
   - routing and invalidation: an exhaustive check on a small graph.

   Add an independent oracle (L12), the U01–U42 witness matrix with near-neighbors, and the mutants from verification spec §6.4 using in-process `makeKernel({disabled})`. Use light gates: one independent review per stage.

## Coordination log
`evidence/coordination-log.md` holds the full history of dispatches, gates and decisions. The last row covers the v0.6 pivot and the v1 freeze.

## Known demo gaps (from the UI builder)
- The core emits no `frontier` set, so the ready halo shows only one actor's targets.
- There is no Spec anchor text, no trust qualifications, and no `choices` rationale tokens.
- Rival Idea `IX` has no selecting edge from `PX`, so it renders as a second root.
- Clicking the focus node while playing pauses and opens the choice card.
- This machine lacks some glyphs (⏎ ⎿ ❯ braille), so they are drawn as pixel SVG.

## Last commit
`HEAD` (dashboard text pass; see git log), after `1ef46b5` (dashboard demo), on top of `e856b24` (core). Tag `v1-baseline` = `e61539d`. No agents are running.

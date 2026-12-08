# ChartRace

TLC reached 196 states and 393 steps. The chart draws 3 states and 3 arrows.
The chart does not draw 318 steps that stay in one chart state.
The view hides 72 steps, so the chart does not draw them.

## I09_7 breaks
The shortest path has 3 steps:
0. Reserve untouched
1. the root spawns a review-purpose orchestrator: Orchestrator funded by the reserve
2. the controller dispatches it: Orchestrator funded by the reserve
3. the orchestrator spawns a work child: Child carved from reserve-funded escrow

## Rules not checked
I09_2
TLC stopped with exit 150 before it checked this rule:
```
Error: Parsing or semantic analysis failed.
```

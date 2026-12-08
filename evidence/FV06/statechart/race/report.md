# ChartRace

TLC reached 129 states and 204 steps. The chart draws 16 states and 18 arrows.
The chart does not draw 78 steps that stay in one chart state.
The step the orchestrator spawns an executor changes only one of Executor a1 and Executor a2 at a time.
The step the controller dispatches it changes only one of Executor a1 and Executor a2 at a time.
The step the executor returns its candidate changes only one of Executor a1 and Executor a2 at a time.
The step the controller integrates changes Node n:a and Executor a1, or Node n:a and Executor a2, or Node n:a, Executor a1 and Executor a2, at the same time.

## Rules that hold
I09_2, I10_1_2, I10_6, I12_1

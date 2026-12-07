# Lifecycle

TLC reached 81 states and 255 steps. The chart draws 15 states and 20 arrows.
The view hides 21 steps, so the chart does not draw them.
The step settle (charge once, refund rest) changes Actor and Reservation at the same time.

## Rules that hold
WaitingHoldsNoSlot, SettledNeverReopens, AcceptedRequiresVerification, InvalidNeverValid, NoDeadlock

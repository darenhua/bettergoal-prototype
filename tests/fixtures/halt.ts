// Appends an accepted halt entry (fuel 1, effect `halted`) to a state, sets `halt`, `clock = at` and
// appends the effect to pendingEffects, as the reducer would (I11.T3). Whether the reason holds is up
// to the base state.

import type { Actor, Event, HaltReason, LogEntry, State } from "../../contract/index.js";

export function halted(base: State, reason: HaltReason, actor: Extract<Actor, { kind: "controller" | "root" }> = { kind: "controller" }, at = base.clock): State {
  const event: Event = { id: `ev:halt-${reason}`, at, kind: "halt", actor, payload: { reason } };
  const entry: LogEntry = { event, disposition: { kind: "accepted" }, fuel: 1, effects: [{ id: `fx:${event.id}/0`, cause: event.id, kind: "halted", reason }] };
  return { ...base, clock: at, log: [...base.log, entry], pendingEffects: [...base.pendingEffects, ...entry.effects], fuel: { ...base.fuel, remaining: base.fuel.remaining - 1 }, halt: reason };
}

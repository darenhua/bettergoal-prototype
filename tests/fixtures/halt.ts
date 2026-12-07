// Appends an accepted halt entry (fuel 1, effect `halted`) to a state and sets `halt`, as the
// reducer would. Whether the reason holds is up to the base state.

import type { Actor, Event, HaltReason, LogEntry, State } from "../../contract/index.js";

export function halted(base: State, reason: HaltReason, actor: Extract<Actor, { kind: "controller" | "root" }> = { kind: "controller" }, at = base.clock): State {
  const event: Event = { id: `ev:halt-${reason}`, at, kind: "halt", actor, payload: { reason } };
  const entry: LogEntry = { event, disposition: { kind: "accepted" }, fuel: 1, effects: [{ id: `fx:${event.id}/0`, cause: event.id, kind: "halted", reason }] };
  return { ...base, log: [...base.log, entry], fuel: { ...base.fuel, remaining: base.fuel.remaining - 1 }, halt: reason };
}

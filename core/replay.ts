// The one canonical replay representation: a log of events folds to a state; the state has one canonical
// JSON form and one SHA-256 hash. The on-disk form of a replay is newline-delimited canonical event JSON.

import type { Event, State, Step } from "../contract/index.js";
import { canonical, hashOf } from "./canonical.js";
import { initialState, step } from "./engine.js";
import { eventParses } from "./schema.js";

/** fold(events) → state, from the unseeded state unless `from` is given. */
export const fold = (events: readonly Event[], stepFn: Step = step, from: State = initialState()): State =>
  events.reduce((s, e) => stepFn(s, e).state, from);

/** The events a state has processed, in order (every disposition): `fold(eventsOf(s))` rebuilds `s`. */
export const eventsOf = (s: State): Event[] => s.log.map((x) => x.event);

export const serializeState = (s: State): string => canonical(s);
export const stateHash = (s: State): string => hashOf(s);

/** Everything a rejected or duplicate event must leave unchanged: the state minus `log`, `fuel` and `halt` (I08.T2). */
export const protectedOf = (s: State): Omit<State, "log" | "fuel" | "halt"> => {
  const { log: _l, fuel: _f, halt: _h, ...rest } = s;
  return rest;
};
export const protectedHash = (s: State): string => hashOf(protectedOf(s));

/** Newline-delimited canonical event JSON, the replay file format. */
export const serializeEvents = (events: readonly Event[]): string => events.map(canonical).join("\n") + (events.length > 0 ? "\n" : "");

/** Parses a replay file; undefined when any line is not exactly an `Event`. */
export function parseEvents(text: string): Event[] | undefined {
  const out: Event[] = [];
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue;
    let x: unknown;
    try { x = JSON.parse(line); } catch { return undefined; }
    if (!eventParses(x)) return undefined;
    out.push(x as Event);
  }
  return out;
}

/** Replays a replay file: the final state and its hash. */
export function replay(text: string, stepFn: Step = step): { state: State; hash: string } | undefined {
  const events = parseEvents(text);
  if (!events) return undefined;
  const state = fold(events, stepFn);
  return { state, hash: stateHash(state) };
}

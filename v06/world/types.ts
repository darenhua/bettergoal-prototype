// The serialized synthetic world: ordered input events per chapter with expected verdicts (v06/world/replay.json).
// A mock agent's choice is made in code at generation time; the run is a deterministic fold of reduce over this JSON.
import type { Event } from "../core/types.js";

export type Expect = { ok: true } | { ok: false; guards: string[] };
export type InputItem = {
  event: Event;
  summary: string; // human-readable one-liner shown in the replay
  expect: Expect;
  finding?: { id: string; text: string }; // a step the five actions could not express (event.kind is runtime 'finding')
  reason?: string; // reason code of the mock policy that chose this request (for example 'research-fanout')
};
export type WorldChapter = { id: string; title: string; useCases: string[]; items: InputItem[] };
export type MockAgent = { id: string; role: "neon" | "claude" | "codex" | "runner" | "human"; persona: string };
export type Product = { name: string; command: string; tagline: string };
export type WorldInput = { version: 1; product?: Product; scenario: string; agents: MockAgent[]; chapters: WorldChapter[] };

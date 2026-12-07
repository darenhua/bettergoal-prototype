// The scenario registry: one module per world (S01-S09; S10 is replay and scale, scripts/fv04-s10.ts).
import type { Event } from "../../contract/index.js";
import { type ScenarioDef, runScenario } from "./dsl.js";
import { scenario as s01 } from "./s01.js";
import { scenario as s02 } from "./s02.js";
import { scenario as s03 } from "./s03.js";
import { scenario as s04 } from "./s04.js";
import { scenario as s05 } from "./s05.js";
import { scenario as s06 } from "./s06.js";
import { scenario as s07 } from "./s07.js";
import { scenario as s08 } from "./s08.js";
import { scenario as s09 } from "./s09.js";

export const MODULES = ["s01", "s02", "s03", "s04", "s05", "s06", "s07", "s08", "s09"] as const;
const ALL: readonly (ScenarioDef | readonly ScenarioDef[])[] = [s01, s02, s03, s04, s05, s06, s07, s08, s09];

export async function loadScenarios(): Promise<{ defs: ScenarioDef[]; missing: string[] }> {
  return { defs: ALL.flatMap((x) => (Array.isArray(x) ? [...(x as readonly ScenarioDef[])] : [x as ScenarioDef])), missing: [] };
}

/** Every scenario's event list, for the differential. */
export async function scenarioTraces(): Promise<[string, readonly Event[], "strict"][]> {
  const { defs } = await loadScenarios();
  return defs.map((d) => [`${d.id}${d.variant ?? ""}`, runScenario(d).events, "strict"]);
}

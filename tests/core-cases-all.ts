import { casesA } from "./core-cases-a.js";
import { casesB } from "./core-cases-b.js";
import { casesC } from "./core-cases-c.js";
import type { Case } from "./core-cases.js";

/** Every unit fixture: the table the transition test, the protected-state test and the coverage matrix share. */
export const ALL_CASES: readonly Case[] = [...casesA, ...casesB, ...casesC];

/** The case with this kind and reason whose name starts with `prefix`; throws when none or several match. */
export function caseOf(kind: Case["kind"], reason: Case["reason"], prefix: string): Case {
  const hits = ALL_CASES.filter((c) => c.kind === kind && c.reason === reason && c.name.startsWith(prefix));
  if (hits.length !== 1) throw new Error(`${hits.length} cases match ${kind}/${reason}/${prefix}`);
  return hits[0]!;
}

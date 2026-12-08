// FV06: which reducer events the replayed TLC traces exercise. Prints a count per event kind (and per outcome for integrate
// and commit) over every trace in evidence/FV06/traces/manifest.json, split into witness and walk traces versus mutant
// traces. Run after npm run fv06:tlc; written to evidence/FV06/traces/coverage.json.
import { readFileSync, writeFileSync } from "node:fs";

type Entry = { name: string; kind: string; file: string };
const dir = "evidence/FV06/traces";
const entries = JSON.parse(readFileSync(`${dir}/manifest.json`, "utf8")) as Entry[];
const counts: Record<string, Record<string, number>> = { faithful: {}, mutant: {} };
let steps = 0;
for (const e of entries) {
  if (e.kind === "finding") continue; // its last step violates I09.7 by design; counted in neither bucket
  const bucket = e.kind === "mutant" ? "mutant" : "faithful";
  const trace = (JSON.parse(readFileSync(`${dir}/${e.file}`, "utf8")) as { counterexample: { state: [number, Record<string, Record<string, string>>][] } }).counterexample.state;
  for (const [, vars] of trace.slice(1)) {
    const ev = vars["lastEv"]!;
    const key = ev["outcome"] !== undefined && (ev["kind"] === "integrate" || ev["kind"] === "commit") ? `${ev["kind"]}:${ev["outcome"]}` : ev["kind"]!;
    counts[bucket]![key] = (counts[bucket]![key] ?? 0) + 1;
    if (bucket === "faithful") steps++;
  }
}
const out = { traces: entries.length, faithfulSteps: steps, ...counts };
writeFileSync(`${dir}/coverage.json`, `${JSON.stringify(out, null, 2)}\n`);
console.log(JSON.stringify(out, null, 2));

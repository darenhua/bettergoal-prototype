// Dev runner: `npx tsx scripts/scenario.ts s02` runs one scenario module, prints the outcome, the invariant and oracle verdicts,
// the negative tests and the notes. The evidence writer is scripts/fv04-scenarios.ts.
import { runNegative, runScenario } from "../tests/scenarios/dsl.js";

const name = process.argv[2];
if (name === undefined) { console.log("usage: tsx scripts/scenario.ts s02"); process.exit(2); }
const { scenario } = await import(`../tests/scenarios/${name}.js`);
const defs = Array.isArray(scenario) ? scenario : [scenario];
for (const def of defs) {
  const res = runScenario(def);
  console.log(`${def.id}${def.variant ?? ""}: events ${res.events.length}, reached ${res.reached}, halt ${res.final.halt}, clause checks ${res.run.checked}, violations ${res.run.violations.length}, oracle ${res.oracle.ok ? "agrees" : "DISAGREES"} ${JSON.stringify(res.oracle.counts)}, G01 ${res.g01.length}, G02 ${res.g02.length}`);
  if (res.run.violations.length > 0) console.log(JSON.stringify(res.run.violations.slice(0, 3)));
  if (!res.oracle.ok) console.log(res.oracle.first);
  for (const g of [...res.g01, ...res.g02]) console.log("  goal", JSON.stringify(g));
  for (const n of def.negatives ?? []) {
    const r = runNegative(def, n);
    console.log(`  negative "${n.name}": gate ${r.gate}, refused ${r.refused}, designated reached ${r.reachedDesignated}, all required reached ${r.reachedAll}, violations ${r.violations.length}`);
  }
  for (const [k, v] of Object.entries(res.run.metrics)) console.log(`  metric ${k} = ${v}`);
  for (const t of res.run.notes) console.log(`  note ${t}`);
}

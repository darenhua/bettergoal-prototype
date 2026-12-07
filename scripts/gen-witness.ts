// Regenerates tests/fixtures/s01-witness.json from its type-checked TypeScript twin.
// tests/fv01-witness.test.ts fails if the two drift.
import { writeFileSync } from "node:fs";
import { s01Witness } from "../tests/fixtures/s01-witness.js";

writeFileSync(new URL("../tests/fixtures/s01-witness.json", import.meta.url), `${JSON.stringify(s01Witness, null, 2)}\n`);

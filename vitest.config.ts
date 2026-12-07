import { defineConfig } from "vitest/config";

// The core sweeps (tests/core-guards, core-hostile) fold hundreds of events per case; 30 s is headroom, not a target.
export default defineConfig({
  test: { include: ["tests/**/*.test.ts"], testTimeout: 30_000 },
});

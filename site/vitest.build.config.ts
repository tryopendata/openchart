import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The acceptance tests read dist/ after `astro build`; `make build` runs them.
// Every `.test.ts` suite under tests/ is one: a new suite runs without being
// listed here, and tests/deploy.test.mjs (node --test) stays out.
// They import the landing data modules, which read datasets through the same
// `@datasets` alias astro.config.mjs sets.
export default defineConfig({
  resolve: {
    alias: { "@datasets": fileURLToPath(new URL("../examples/src/data", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    testTimeout: 180_000,
  },
});

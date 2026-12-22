import { defineConfig } from "vitest/config";
import path from "node:path";

// Tests run against a REAL PostgreSQL database named *_test. Never the dev database.
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    environment: "node",
    // One database, so test files run one at a time (each resets the tables it uses).
    fileParallelism: false,
    pool: "forks",
    testTimeout: 60_000,
    hookTimeout: 60_000,
    env: {
      DATABASE_URL: "postgresql://logeshkumar@localhost:5432/prowider_test?schema=public",
DIRECT_URL: "postgresql://logeshkumar@localhost:5432/prowider_test?schema=public",
      WEBHOOK_SECRET: "test-webhook-secret-0123456789abcdef",
      SESSION_SECRET: "test-session-secret-0123456789abcdef",
      APP_URL: "http://localhost:3000",
    },
  },
});

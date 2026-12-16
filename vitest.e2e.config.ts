import { defineConfig } from "vitest/config";

/** Tests in a real browser. They need a finished build: `pnpm build`, then `pnpm e2e`. */
export default defineConfig({ test: { include: ["e2e/**/*.e2e.ts"], testTimeout: 90_000, hookTimeout: 60_000 } });

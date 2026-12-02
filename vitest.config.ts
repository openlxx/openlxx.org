import { defineConfig } from "vitest/config";

// Only the sources: never copies under build/, tmp/ or .claude/worktrees/.
export default defineConfig({ test: { include: ["{src,web}/**/*.test.{ts,tsx}"] } });

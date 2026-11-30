/**
 * Vitest scope.
 *
 * The repository lives at the root of the Harness workspace and may contain
 * `.agents/worktrees/*` checkouts (one per coding session). The default include
 * pattern would collect the test copies inside those worktrees, inflating the count
 * and letting a stale branch break this checkout's suite. Only `tests/` is ours.
 */
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.spec.ts'],
    exclude: ['node_modules/**', '.agents/**', 'backup/**', 'snapshot_*/**', '.build/**'],
  },
})

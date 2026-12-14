/**
 * Row ellipsis triggers keep the context-menu package's row geometry.
 *
 * The shipped `contextMenu.button` factory ignores the legacy `className` prop; without
 * the explicit `size: 'row'` its trigger falls back to an unstyled native button
 * (browser gray background, 16px glyph). Both the workspace header and the session row
 * must pass the row size so the ellipsis lights on hover without a background box.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const overlay = readFileSync(new URL('../overlays/vendor/ui-workspace/src/client/rows/Rows.tsx', import.meta.url), 'utf8')

describe('row context-menu triggers', () => {
  it('pass size row to every contextMenu.button factory call', () => {
    const calls = [...overlay.matchAll(/renderFactorySlot\('contextMenu\.button', \{[\s\S]*?\n\s*\}\)/g)].map((match) => match[0])
    expect(calls).toHaveLength(2)
    for (const call of calls) expect(call).toMatch(/\bsize:\s*'row'/)
  })
})

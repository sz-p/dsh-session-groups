/**
 * Group-row popover contract.
 *
 * The reference client offers creation from Ungrouped, edit/move/delete on custom
 * groups, and nothing on the host-owned Archived bucket. These decisions live in a
 * pure module so the takeover renderer can reuse them without a DOM.
 */
import { describe, expect, it } from 'vitest'

import { commitNameDraft, menuActions } from '../src/features/session-groups/menu.ts'

describe('menuActions', () => {
  it('offers only creation on the fixed Ungrouped bucket', () => {
    expect(menuActions('ungrouped')).toEqual([{ id: 'create', label: '新建分组', needsName: true }])
  })

  it('offers rename, move and delete on a custom group', () => {
    expect(menuActions('custom').map((action) => action.id)).toEqual(['rename', 'move-up', 'move-down', 'delete'])
    expect(menuActions('custom').find((action) => action.id === 'delete')?.danger).toBe(true)
  })

  it('offers nothing on the host-owned Archived bucket', () => {
    expect(menuActions('archived')).toEqual([])
  })
})

describe('commitNameDraft', () => {
  it('trims the committed name', () => {
    expect(commitNameDraft('  重构  ')).toBe('重构')
  })

  it('treats a whitespace-only draft as a cancel', () => {
    expect(commitNameDraft('   ')).toBeNull()
    expect(commitNameDraft('')).toBeNull()
  })
})

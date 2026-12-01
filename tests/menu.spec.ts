/**
 * Group-row popover contract.
 *
 * A custom group offers only the two actions about the group itself; order is changed
 * by dragging the row. The fixed buckets own no name and no order, so they show no
 * menu at all — a new group starts from the workspace-row plus.
 */
import { describe, expect, it } from 'vitest'

import { commitNameDraft, menuActions } from '../src/features/session-groups/menu.ts'

describe('menuActions', () => {
  it('offers no menu on the fixed Ungrouped bucket', () => {
    expect(menuActions('ungrouped')).toEqual([])
  })

  it('offers rename and delete on a custom group, and nothing about ordering', () => {
    expect(menuActions('custom').map((action) => action.id)).toEqual(['rename', 'delete'])
    expect(menuActions('custom').find((action) => action.id === 'delete')?.danger).toBe(true)
  })

  it('carries the workspace-menu anatomy: rename first, a separated danger delete after it', () => {
    expect(menuActions('custom')).toEqual([
      { id: 'rename', label: '重命名', needsName: true },
      { id: 'delete', label: '删除分组', danger: true, separatorBefore: true },
    ])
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

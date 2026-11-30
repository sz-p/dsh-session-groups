/**
 * Drop decisions: filing a dragged session into a bucket row.
 *
 * The gesture is a thin layer over these rules; keeping them pure lets the suite pin
 * the cross-workspace refusal and the archived-bucket refusal that a GUI check would
 * otherwise have to eyeball.
 */
import { describe, expect, it } from 'vitest'

import { resolveSessionDrop } from '../src/features/session-groups/drag.ts'
import { bucketSessions } from '../src/features/session-groups/bucket.ts'
import type { GroupRecord } from '../src/features/session-groups/state.ts'

const base = {
  sourceWorkspaceKey: 'w1',
  targetWorkspaceKey: 'w1',
} as const

const group = (id: string): GroupRecord => ({ id, workspaceId: 'w1', name: 'G', order: 0 })

describe('resolveSessionDrop', () => {
  it('files a session into the dropped custom group', () => {
    expect(resolveSessionDrop({ ...base, targetKind: 'custom', targetGroupId: 'g1' })).toEqual({ accept: true, groupId: 'g1' })
  })

  it('returns a session to Ungrouped when dropped on the Ungrouped bucket', () => {
    expect(resolveSessionDrop({ ...base, targetKind: 'ungrouped' })).toEqual({ accept: true, groupId: null })
  })

  it('refuses the Archived bucket as a destination', () => {
    expect(resolveSessionDrop({ ...base, targetKind: 'archived' })).toEqual({ accept: false, reason: 'archived-target' })
  })

  it('rejects a cross-workspace drop, because host membership follows cwd', () => {
    expect(resolveSessionDrop({ ...base, targetWorkspaceKey: 'w2', targetKind: 'custom', targetGroupId: 'g2' }))
      .toEqual({ accept: false, reason: 'cross-workspace' })
    expect(resolveSessionDrop({ ...base, targetWorkspaceKey: 'w2', targetKind: 'ungrouped' }))
      .toEqual({ accept: false, reason: 'cross-workspace' })
  })

  it('refuses to refile an archived row, so unarchiving restores its group', () => {
    expect(resolveSessionDrop({ ...base, targetKind: 'custom', targetGroupId: 'g1', archived: true }))
      .toEqual({ accept: false, reason: 'archived-session' })
  })

  it('refuses a custom target that carries no stored group id', () => {
    expect(resolveSessionDrop({ ...base, targetKind: 'custom' })).toEqual({ accept: false, reason: 'missing-group' })
  })

  it('keeps the assignment through archive and restores the group on unarchive', () => {
    const input = {
      sessionIds: ['a', 'b'],
      rows: { a: { id: 'a', updatedAt: 2 }, b: { id: 'b', updatedAt: 1 } },
      pinned: [],
      groups: [group('g1')],
      assignments: { a: 'g1' },
      orderBy: 'updated' as const,
      archivedFilter: 'show' as const,
    }
    const archived = bucketSessions({ ...input, archived: new Set(['a']) })
    expect(archived.find((bucket) => bucket.kind === 'archived')?.sessions.map((row) => row.id)).toEqual(['a'])
    expect(archived.find((bucket) => bucket.key === 'g1')?.sessions).toEqual([])

    const restored = bucketSessions({ ...input, archived: new Set() })
    expect(restored.find((bucket) => bucket.key === 'g1')?.sessions.map((row) => row.id)).toEqual(['a'])
  })
})

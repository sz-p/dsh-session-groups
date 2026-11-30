/**
 * Renderer model: the row facts the takeover browser derives before drawing a
 * workspace's session-group buckets. These assertions stand in for GUI checks that
 * cannot run in vitest (no DOM, no Harness runtime): the derivation is pure, so the
 * fold count, the active-folder highlight and the overflow watermark are testable.
 */
import { describe, expect, it } from 'vitest'

import type { GroupRecord } from '../src/features/session-groups/state.ts'
import {
  GROUP_WATERMARK_BASE,
  deriveGroupChildren,
  dropGroupWatermark,
  groupChildKey,
  groupLabelKey,
  rowNeedsAttention,
  toggleGroupWatermark,
  type GroupChildrenInput,
} from '../src/features/session-groups/render.ts'
import type { SessionRowLike } from '../src/features/session-groups/bucket.ts'

const group = (id: string, name: string, order: number): GroupRecord => ({ id, workspaceId: 'w1', name, order })

const row = (id: string, updatedAt: number, extra: Partial<SessionRowLike> = {}): SessionRowLike => ({
  id,
  updatedAt,
  ...extra,
})

const base = (overrides: Partial<GroupChildrenInput> = {}): GroupChildrenInput => ({
  workspaceKey: 'w1',
  sessionIds: ['a', 'b', 'c'],
  rows: { a: row('a', 100), b: row('b', 300), c: row('c', 200) },
  archived: new Set<string>(),
  pinned: [],
  groups: [],
  assignments: {},
  orderBy: 'updated',
  archivedFilter: 'show',
  collapsedGroups: new Set<string>(),
  ...overrides,
})

describe('deriveGroupChildren: fixed buckets', () => {
  it('renders the fixed Ungrouped bucket for every workspace, even without any custom group', () => {
    const children = deriveGroupChildren(base())
    expect(children.map((child) => child.kind)).toEqual(['ungrouped'])
    expect(children[0]?.sessions.map((session) => session.id)).toEqual(['b', 'c', 'a'])
    expect(children[0]?.sessionCount).toBe(3)
  })

  it('keeps Ungrouped and custom headers visible while empty, because they are drop targets', () => {
    const children = deriveGroupChildren(base({ sessionIds: [], rows: {}, groups: [group('g1', 'Empty', 0)] }))
    expect(children.map((child) => child.bucketKey)).toEqual(['ungrouped', 'g1'])
    expect(children.every((child) => child.sessionCount === 0)).toBe(true)
  })

  it('renders Archived only while it has rows or the archived-only view is active', () => {
    const archived = new Set(['c'])
    expect(deriveGroupChildren(base({ archived, archivedFilter: 'default' })).some((child) => child.kind === 'archived')).toBe(false)
    expect(deriveGroupChildren(base({ archived, archivedFilter: 'show' })).some((child) => child.kind === 'archived')).toBe(true)
    const only = deriveGroupChildren(base({ archived: new Set(), archivedFilter: 'only' }))
    expect(only.map((child) => child.kind)).toEqual(['archived'])
    expect(only[0]?.sessionCount).toBe(0)
  })

  it('gives each bucket a workspace-scoped key', () => {
    const children = deriveGroupChildren(base({ groups: [group('g1', 'G', 0)] }))
    expect(children.map((child) => child.key)).toEqual([
      groupChildKey('w1', 'ungrouped'),
      groupChildKey('w1', 'g1'),
    ])
  })
})

describe('deriveGroupChildren: current bucket', () => {
  it('marks exactly the bucket holding the current session as active', () => {
    const children = deriveGroupChildren(
      base({
        groups: [group('g1', 'One', 0), group('g2', 'Two', 1)],
        assignments: { a: 'g1', b: 'g2' },
        currentSessionId: 'b',
      }),
    )
    expect(children.filter((child) => child.containsCurrent).map((child) => child.bucketKey)).toEqual(['g2'])
  })

  it('marks the Ungrouped bucket for a current session filed nowhere', () => {
    const children = deriveGroupChildren(base({ currentSessionId: 'a' }))
    expect(children.find((child) => child.kind === 'ungrouped')?.containsCurrent).toBe(true)
    expect(children.filter((child) => child.containsCurrent)).toHaveLength(1)
  })
})

describe('deriveGroupChildren: folding and counts', () => {
  const many = Array.from({ length: 7 }, (_, index) => row(`s${index}`, 1000 - index))

  it('keeps the total row count on a folded bucket instead of counting mounted children', () => {
    const key = groupChildKey('w1', 'ungrouped')
    const children = deriveGroupChildren(
      base({ sessionIds: many.map((session) => session.id), rows: Object.fromEntries(many.map((session) => [session.id, session])), collapsedGroups: new Set([key]) }),
    )
    const ungrouped = children.find((child) => child.kind === 'ungrouped')
    expect(ungrouped?.sessionCount).toBe(7)
    expect(ungrouped?.sessions).toHaveLength(0)
    expect(ungrouped?.expanded).toBe(false)
  })

  it('opens group folders by default', () => {
    expect(deriveGroupChildren(base()).every((child) => child.expanded)).toBe(true)
  })
})

describe('per-bucket watermark', () => {
  const rows = Array.from({ length: 9 }, (_, index) => row(`s${index}`, 100 - index))
  const ids = rows.map((session) => session.id)

  it('shows five rows while nothing bears attention', () => {
    const children = deriveGroupChildren(
      base({ sessionIds: ids, rows: Object.fromEntries(rows.map((session) => [session.id, session])) }),
    )
    expect(children[0]?.sessions).toHaveLength(GROUP_WATERMARK_BASE)
    expect(children[0]?.hiddenCount).toBe(4)
    expect(children[0]?.watermark).toBe(GROUP_WATERMARK_BASE)
  })

  it('raises the watermark to the last attention-bearing row within the maximum', () => {
    const withAttention = rows.map((session, index) => (index === 7 ? { ...session, running: true } : session))
    const children = deriveGroupChildren(
      base({ sessionIds: ids, rows: Object.fromEntries(withAttention.map((session) => [session.id, session])) }),
    )
    expect(children[0]?.watermark).toBe(8)
    expect(children[0]?.sessions).toHaveLength(8)
    expect(children[0]?.hiddenCount).toBe(1)
  })

  it('stops automatic raising at the maximum', () => {
    const many = Array.from({ length: 100 }, (_, index) => row(`s${index}`, 1000 - index))
    const withAttention = many.map((session, index) => (index === 60 ? { ...session, completed: true } : session))
    const children = deriveGroupChildren(
      base({
        sessionIds: many.map((session) => session.id),
        rows: Object.fromEntries(withAttention.map((session) => [session.id, session])),
      }),
    )
    expect(children[0]?.watermark).toBe(GROUP_WATERMARK_BASE)
    expect(children[0]?.sessions).toHaveLength(GROUP_WATERMARK_BASE)
  })

  it('never lowers an explicit watermark when rows stop needing attention', () => {
    const key = groupChildKey('w1', 'ungrouped')
    const children = deriveGroupChildren(
      base({
        sessionIds: ids,
        rows: Object.fromEntries(rows.map((session) => [session.id, session])),
        watermarks: { [key]: 9 },
      }),
    )
    expect(children[0]?.watermark).toBe(9)
    expect(children[0]?.sessions).toHaveLength(9)
    expect(children[0]?.hiddenCount).toBe(0)
  })

  it('adds five rows per Show more click without the automatic 50 cap', () => {
    expect(toggleGroupWatermark(50, 30)).toBe(55)
    expect(toggleGroupWatermark(50, 5)).toBe(Number.POSITIVE_INFINITY)
    expect(toggleGroupWatermark(5, 12)).toBe(10)
    expect(toggleGroupWatermark(Number.POSITIVE_INFINITY, 0)).toBeNull()
  })

  it('drops an explicit watermark on collapse, and only then allocates', () => {
    const marks = { [groupChildKey('w1', 'ungrouped')]: 10 }
    const key = groupChildKey('w1', 'ungrouped')
    expect(dropGroupWatermark(marks, key)).toEqual({})
    expect(dropGroupWatermark(marks, 'w1::elsewhere')).toBe(marks)
  })
})

describe('labels and attention', () => {
  it('localizes the fixed buckets through the shipped dictionary', () => {
    expect(groupLabelKey('ungrouped')).toBe('group.ungrouped')
    expect(groupLabelKey('archived')).toBe('row.archived')
    expect(groupLabelKey('custom')).toBeUndefined()
  })

  it('carries a custom group name as its own label', () => {
    const children = deriveGroupChildren(base({ groups: [group('g1', '重构', 0)] }))
    expect(children.find((child) => child.kind === 'custom')?.label).toBe('重构')
  })

  it('treats running, subagents, pending interaction and unread completion as attention', () => {
    expect(rowNeedsAttention({ id: 'a', running: true })).toBe(true)
    expect(rowNeedsAttention({ id: 'a', runningSubagentCount: 2 })).toBe(true)
    expect(rowNeedsAttention({ id: 'a', pendingInteraction: 'approval' })).toBe(true)
    expect(rowNeedsAttention({ id: 'a', completed: true })).toBe(true)
    expect(rowNeedsAttention({ id: 'a' })).toBe(false)
  })
})

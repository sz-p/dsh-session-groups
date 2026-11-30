import { describe, expect, it } from 'vitest'
import { bucketSessions, requiredWatermark, watermarkRows, type BucketInput, type SessionRowLike } from '../src/features/session-groups/bucket.ts'
import type { GroupRecord } from '../src/features/session-groups/state.ts'

const group = (id: string, name: string, order: number): GroupRecord => ({ id, workspaceId: 'w1', name, order })

const row = (id: string, updatedAt: number, extra: Partial<SessionRowLike> = {}): SessionRowLike => ({ id, updatedAt, ...extra })

const base = (overrides: Partial<BucketInput> = {}): BucketInput => ({
  sessionIds: ['a', 'b', 'c'],
  rows: { a: row('a', 100), b: row('b', 300), c: row('c', 200) },
  archived: new Set<string>(),
  pinned: [],
  groups: [],
  assignments: {},
  orderBy: 'updated',
  archivedFilter: 'show',
  ...overrides,
})

describe('bucketSessions', () => {
  it('puts every unassigned session in the virtual ungrouped bucket', () => {
    const buckets = bucketSessions(base())
    expect(buckets).toHaveLength(1)
    expect(buckets[0]?.kind).toBe('ungrouped')
    expect(buckets[0]?.sessions.map((session) => session.id)).toEqual(['b', 'c', 'a'])
  })

  it('renders ungrouped first, custom groups by order, archive last', () => {
    const buckets = bucketSessions(
      base({
        groups: [group('g2', 'Later', 2), group('g1', 'Earlier', 1)],
        assignments: { a: 'g1', b: 'g2' },
        archived: new Set(['c']),
      }),
    )
    expect(buckets.map((bucket) => bucket.key)).toEqual(['ungrouped', 'g1', 'g2', 'archived'])
    expect(buckets[1]?.sessions.map((session) => session.id)).toEqual(['a'])
    expect(buckets[3]?.sessions.map((session) => session.id)).toEqual(['c'])
  })

  it('ignores an assignment that points at a deleted group', () => {
    const buckets = bucketSessions(base({ groups: [group('g1', 'Kept', 0)], assignments: { a: 'gone' } }))
    const ungrouped = buckets.find((bucket) => bucket.kind === 'ungrouped')
    expect(ungrouped?.sessions.map((session) => session.id)).toContain('a')
  })

  it('floats pinned sessions first, most recently pinned first', () => {
    const buckets = bucketSessions(base({ pinned: ['a', 'c'] }))
    expect(buckets[0]?.sessions.map((session) => session.id)).toEqual(['a', 'c', 'b'])
  })

  it('uses the host order in manual mode', () => {
    const buckets = bucketSessions(base({ orderBy: 'manual' }))
    expect(buckets[0]?.sessions.map((session) => session.id)).toEqual(['a', 'b', 'c'])
  })

  it('honours the three archived filters', () => {
    const archived = new Set(['c'])
    expect(bucketSessions(base({ archived, archivedFilter: 'default' })).some((bucket) => bucket.kind === 'archived')).toBe(false)
    expect(bucketSessions(base({ archived, archivedFilter: 'show' })).some((bucket) => bucket.kind === 'archived')).toBe(true)
    const only = bucketSessions(base({ archived, archivedFilter: 'only' }))
    expect(only).toHaveLength(1)
    expect(only[0]?.sessions.map((session) => session.id)).toEqual(['c'])
  })

  it('keeps an archived session in the archive bucket even when it is assigned', () => {
    const buckets = bucketSessions(base({ groups: [group('g1', 'G', 0)], assignments: { c: 'g1' }, archived: new Set(['c']) }))
    expect(buckets.find((bucket) => bucket.kind === 'archived')?.sessions.map((session) => session.id)).toEqual(['c'])
    expect(buckets.find((bucket) => bucket.key === 'g1')?.sessions).toHaveLength(0)
  })

  it('never grows an archive bucket while nothing is archived', () => {
    expect(bucketSessions(base({ archivedFilter: 'show' })).some((bucket) => bucket.kind === 'archived')).toBe(false)
  })

  it('keeps the fixed Ungrouped header for an empty workspace', () => {
    const buckets = bucketSessions(base({ sessionIds: [], rows: {} }))
    expect(buckets).toHaveLength(1)
    expect(buckets[0]).toMatchObject({ key: 'ungrouped', kind: 'ungrouped', sessions: [] })
  })

  it('keeps custom groups visible while they are empty, because they are drop targets', () => {
    const buckets = bucketSessions(base({ groups: [group('g1', 'Empty', 0)] }))
    expect(buckets.map((bucket) => bucket.key)).toEqual(['ungrouped', 'g1'])
    expect(buckets[1]?.sessions).toEqual([])
  })

  it('treats an assignment to another workspace group as ungrouped', () => {
    const buckets = bucketSessions(base({ assignments: { a: 'g-other-workspace' } }))
    expect(buckets[0]?.sessions.map((session) => session.id)).toEqual(['b', 'c', 'a'])
  })

  it('skips a session id the list no longer carries a row for', () => {
    const buckets = bucketSessions(base({ sessionIds: ['a', 'gone', 'b'] }))
    expect(buckets[0]?.sessions.map((session) => session.id)).toEqual(['b', 'a'])
  })

  it('lets a pinned session lead its own group, not the workspace', () => {
    const buckets = bucketSessions(
      base({
        groups: [group('g1', 'G', 0)],
        assignments: { a: 'g1' },
        pinned: ['c'],
      }),
    )
    expect(buckets.find((bucket) => bucket.key === 'g1')?.sessions.map((session) => session.id)).toEqual(['a'])
    expect(buckets[0]?.sessions.map((session) => session.id)).toEqual(['c', 'b'])
  })

  it('falls back to the Host order when updated times tie', () => {
    const rows = { a: row('a', 100), b: row('b', 100), c: row('c', 100) }
    const buckets = bucketSessions(base({ sessionIds: ['c', 'a', 'b'], rows }))
    expect(buckets[0]?.sessions.map((session) => session.id)).toEqual(['c', 'a', 'b'])
  })

  it('hides an archived session without dropping its assignment', () => {
    const buckets = bucketSessions(
      base({ groups: [group('g1', 'G', 0)], assignments: { c: 'g1' }, archived: new Set(['c']), archivedFilter: 'default' }),
    )
    expect(buckets.some((bucket) => bucket.kind === 'archived')).toBe(false)
    expect(buckets.find((bucket) => bucket.key === 'g1')?.sessions).toHaveLength(0)
  })

  it('shows only archived rows in the archived-only view', () => {
    const buckets = bucketSessions(
      base({
        groups: [group('g1', 'G', 0)],
        assignments: { a: 'g1' },
        archived: new Set(['c']),
        archivedFilter: 'only',
      }),
    )
    expect(buckets.map((bucket) => bucket.key)).toEqual(['archived'])
    expect(buckets[0]?.sessions.map((session) => session.id)).toEqual(['c'])
  })

  it('orders custom groups by their stored order, including negative orders', () => {
    const buckets = bucketSessions(
      base({
        groups: [group('g1', 'Newest', -1), group('g2', 'Oldest', -3), group('g3', 'Middle', -2)],
      }),
    )
    expect(buckets.map((bucket) => bucket.key)).toEqual(['ungrouped', 'g2', 'g3', 'g1'])
  })
})

describe('watermarks', () => {
  const rows = Array.from({ length: 9 }, (_, index) => row(`s${index}`, 100 - index))

  it('raises the watermark to cover every attention-bearing row within the maximum', () => {
    expect(requiredWatermark(rows, 5, 50, () => false)).toBe(5)
    expect(requiredWatermark(rows, 5, 50, (session) => session.id === 's7')).toBe(8)
    expect(requiredWatermark(rows, 5, 3, (session) => session.id === 's7')).toBe(5)
  })

  it('reveals the blank rows plus the first watermark non-blank rows', () => {
    const withBlank = [row('blank', 500, { blank: true }), ...rows]
    const { visible, hidden } = watermarkRows(withBlank, 5)
    expect(visible.map((session) => session.id)).toEqual(['blank', 's0', 's1', 's2', 's3', 's4'])
    expect(hidden).toBe(4)
  })

  it('does not count blank rows when raising the watermark', () => {
    const withBlank = [row('blank', 500, { blank: true }), ...rows]
    expect(requiredWatermark(withBlank, 5, 50, (session) => session.id === 's7')).toBe(8)
  })

  it('stops raising the watermark at the configured maximum', () => {
    const many = Array.from({ length: 100 }, (_, index) => row(`s${index}`, 1000 - index))
    // Beyond the cap the qualifying row no longer raises the watermark at all.
    expect(requiredWatermark(many, 5, 50, (session) => session.id === 's60')).toBe(5)
    expect(requiredWatermark(many, 5, 50, (session) => session.id === 's49')).toBe(50)
  })
})

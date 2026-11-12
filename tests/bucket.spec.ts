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
})

/**
 * Session-row reorder contract inside a group bucket.
 *
 * The bucket only contributes the anchors; the returned order is the workspace-wide
 * order the browser persists. Other buckets must keep their relative order.
 */
import { describe, expect, it } from 'vitest'

import { moveSessionInOrder, type SessionOrderRow } from '../src/features/session-groups/session-order.ts'

const fullOrder = ['u1', 'u2', 'a1', 'a2', 'a3', 'u3']
const bucketRows: SessionOrderRow[] = [
  { id: 'a1' },
  { id: 'a2' },
  { id: 'a3' },
]

describe('moveSessionInOrder', () => {
  it('moves a bucket row before / after a sibling in the full workspace order', () => {
    expect(moveSessionInOrder(fullOrder, bucketRows, 'a3', 'a1', 'before', false))
      .toEqual(['u1', 'u2', 'a3', 'a1', 'a2', 'u3'])
    expect(moveSessionInOrder(fullOrder, bucketRows, 'a1', 'a3', 'after', false))
      .toEqual(['u1', 'u2', 'a2', 'a3', 'a1', 'u3'])
  })

  it('keeps rows of other buckets in their relative order', () => {
    const next = moveSessionInOrder(fullOrder, bucketRows, 'a2', 'a1', 'before', false)
    expect(next).not.toBeNull()
    expect(next?.filter(id => id.startsWith('u'))).toEqual(['u1', 'u2', 'u3'])
  })

  it('returns null for a drop that reproduces the order or targets itself', () => {
    expect(moveSessionInOrder(fullOrder, bucketRows, 'a1', 'a2', 'before', false)).toBeNull()
    expect(moveSessionInOrder(fullOrder, bucketRows, 'a2', 'a1', 'after', false)).toBeNull()
    expect(moveSessionInOrder(fullOrder, bucketRows, 'a2', 'a2', 'before', false)).toBeNull()
  })

  it('refuses a blank source row, as the shipped row does', () => {
    const rows: SessionOrderRow[] = [{ id: 'blank', blank: true }, { id: 'a1' }]
    expect(moveSessionInOrder(['blank', 'a1'], rows, 'blank', 'a1', 'after', false)).toBeNull()
  })

  it('refuses a mixed pinned / unpinned drop', () => {
    const rows: SessionOrderRow[] = [{ id: 'p1', pinned: true }, { id: 'a1' }]
    expect(moveSessionInOrder(['p1', 'a1'], rows, 'p1', 'a1', 'after', true)).toBeNull()
    expect(moveSessionInOrder(['p1', 'a1'], rows, 'p1', 'a1', 'after', false)).toBeNull()
  })

  it('rejects ids outside the full order, such as another workspace\'s session', () => {
    expect(moveSessionInOrder(fullOrder, bucketRows, 'other', 'a1', 'before', false)).toBeNull()
    expect(moveSessionInOrder(fullOrder, bucketRows, 'a1', 'other', 'after', false)).toBeNull()
  })
})

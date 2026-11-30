/**
 * Custom-group drag reorder contract.
 *
 * The row layer hands the drop to this pure helper; the Host `group/reorder` endpoint
 * writes the returned list back verbatim. Only custom groups move: the fixed buckets
 * never enter the list.
 */
import { describe, expect, it } from 'vitest'

import { GROUP_DRAG_TYPE, moveGroupId } from '../src/features/session-groups/reorder.ts'

const order = ['a', 'b', 'c', 'd'] as const

describe('moveGroupId', () => {
  it('inserts a group before the row under the pointer', () => {
    expect(moveGroupId(order, 'd', 'b', 'before')).toEqual(['a', 'd', 'b', 'c'])
  })

  it('inserts a group after the row under the pointer', () => {
    expect(moveGroupId(order, 'a', 'c', 'after')).toEqual(['b', 'c', 'a', 'd'])
  })

  it('moves a group to the end and to the start', () => {
    expect(moveGroupId(order, 'a', 'd', 'after')).toEqual(['b', 'c', 'd', 'a'])
    expect(moveGroupId(order, 'd', 'a', 'before')).toEqual(['d', 'a', 'b', 'c'])
  })

  it('returns null when the drop reproduces the current order', () => {
    expect(moveGroupId(order, 'a', 'b', 'before')).toBeNull()
    expect(moveGroupId(order, 'b', 'a', 'after')).toBeNull()
    expect(moveGroupId(order, 'c', 'b', 'after')).toBeNull()
  })

  it('rejects a drop onto itself', () => {
    expect(moveGroupId(order, 'b', 'b', 'before')).toBeNull()
    expect(moveGroupId(order, 'b', 'b', 'after')).toBeNull()
  })

  it('rejects ids outside the list, such as another workspace\'s group', () => {
    expect(moveGroupId(order, 'other', 'b', 'before')).toBeNull()
    expect(moveGroupId(order, 'a', 'other', 'after')).toBeNull()
  })

  it('uses a dedicated MIME type so a group drag is never read as a session id', () => {
    expect(GROUP_DRAG_TYPE).toBe('application/x-dsh-session-group')
  })
})

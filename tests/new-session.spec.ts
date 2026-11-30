/**
 * "New session in this group": choosing which blank to file.
 *
 * The plus button delegates creation to the shipped flow, which may reuse an existing
 * blank instead of making one. These cases pin the choice without a DOM.
 */
import { describe, expect, it } from 'vitest'

import { pickCreatedBlank } from '../src/features/session-groups/new-session.ts'
import { menuActions, supportsNewSession } from '../src/features/session-groups/menu.ts'

const pick = (overrides: Partial<Parameters<typeof pickCreatedBlank>[0]> = {}): string | undefined =>
  pickCreatedBlank({
    workspaceSessionIds: ['a', 'b', 'c'],
    isBlank: id => id === 'b',
    isArchived: () => false,
    ...overrides,
  })

describe('supportsNewSession', () => {
  it('offers the plus on Ungrouped and custom groups', () => {
    expect(supportsNewSession('ungrouped')).toBe(true)
    expect(supportsNewSession('custom')).toBe(true)
  })

  it('offers no plus on the archived bucket', () => {
    expect(supportsNewSession('archived')).toBe(false)
  })
})

describe('pickCreatedBlank', () => {
  it('files the selected blank the new-session flow opened', () => {
    expect(pick({ currentId: 'b' })).toBe('b')
  })

  it('falls back to the first reusable blank in Host order', () => {
    expect(pick({ currentId: undefined })).toBe('b')
    expect(pick({ isBlank: id => id === 'a' || id === 'c', currentId: 'a' })).toBe('a')
  })

  it('never files an archived blank', () => {
    expect(pick({ currentId: 'b', isArchived: id => id === 'b' })).toBeUndefined()
  })

  it('ignores blanks outside the workspace membership', () => {
    expect(pick({ workspaceSessionIds: ['z'], currentId: 'b' })).toBeUndefined()
  })

  it('waits for a blank when the workspace has none yet', () => {
    expect(pick({ isBlank: () => false })).toBeUndefined()
  })
})

describe('group-row actions', () => {
  it('offers create on Ungrouped, edit/move/delete on custom groups, nothing on Archived', () => {
    expect(menuActions('ungrouped').map((action) => action.id)).toEqual(['create'])
    expect(menuActions('custom').map((action) => action.id)).toEqual(['rename', 'move-up', 'move-down', 'delete'])
    expect(menuActions('archived')).toEqual([])
  })
})

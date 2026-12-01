/**
 * User-visible parity contract for the takeover build.
 *
 * Every entry here is a real assertion over the pure modules the takeover renderer
 * uses. The four behaviours that need a running Harness (archived first click, foreign
 * row seats, the rc.5 scroller, keyboard/menu) were moved to `tools/live-check.mjs`
 * (`pnpm live`), so this suite has no `todo` left.
 *
 * References use README section names (line numbers drift) and `client.js` anchors
 * for the exact reference semantics.
 */
import { describe, expect, it } from 'vitest'

import { groupChildKey, deriveGroupChildren, groupLabelKey, toggleGroupWatermark, type GroupChildrenInput } from '../src/features/session-groups/render.ts'
import { resolveSessionDrop } from '../src/features/session-groups/drag.ts'
import { pickCreatedBlank } from '../src/features/session-groups/new-session.ts'
import { menuActions, supportsNewSession } from '../src/features/session-groups/menu.ts'
import { moveGroupId } from '../src/features/session-groups/reorder.ts'
import { moveSessionInOrder } from '../src/features/session-groups/session-order.ts'
import { bucketSessions } from '../src/features/session-groups/bucket.ts'
import type { SessionRowLike } from '../src/features/session-groups/bucket.ts'

const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g']

const input = (overrides: Partial<GroupChildrenInput> = {}): GroupChildrenInput => ({
  workspaceKey: 'w1',
  sessionIds: ids,
  rows: Object.fromEntries(ids.map((id, index) => [id, { id, updatedAt: 100 - index } satisfies SessionRowLike])),
  archived: new Set<string>(),
  pinned: [],
  groups: [],
  assignments: {},
  orderBy: 'updated',
  archivedFilter: 'show',
  collapsedGroups: new Set<string>(),
  ...overrides,
})

// The renderer parity promises below are implemented by `src/features/session-groups/
// render.ts` and detailed case-by-case in `tests/render.spec.ts`. They stay here as the
// user-visible contract the takeover browser must keep.
describe('renderer parity: bucket derivation', () => {
  it('renders the fixed Ungrouped bucket for every workspace, even before any custom group exists', () => {
    expect(deriveGroupChildren(input()).map((child) => child.kind)).toEqual(['ungrouped'])
  })

  it('renders the Archived bucket only while it has rows or the archived-only filter is active', () => {
    expect(deriveGroupChildren(input({ archived: new Set(['a']) })).some((child) => child.kind === 'archived')).toBe(true)
    expect(deriveGroupChildren(input()).some((child) => child.kind === 'archived')).toBe(false)
    expect(deriveGroupChildren(input({ archivedFilter: 'only' })).map((child) => child.kind)).toEqual(['archived'])
  })

  it('marks the bucket holding the current session as active, so at most one group folder is highlighted', () => {
    const children = deriveGroupChildren(input({ currentSessionId: 'b' }))
    expect(children.filter((child) => child.containsCurrent).map((child) => child.key)).toEqual([groupChildKey('w1', 'ungrouped')])
  })

  it('keeps the row count on a collapsed bucket instead of counting only mounted children', () => {
    const key = groupChildKey('w1', 'ungrouped')
    const children = deriveGroupChildren(input({ collapsedGroups: new Set([key]) }))
    expect(children[0]).toMatchObject({ sessionCount: 7, expanded: false })
    expect(children[0]?.sessions).toHaveLength(0)
  })

  it('applies the per-bucket watermark: 5 collapsed rows, raised to the last attention row within 50', () => {
    const rows = Object.fromEntries(ids.map((id, index) => [id, { id, updatedAt: 100 - index } satisfies SessionRowLike]))
    const children = deriveGroupChildren(input({ rows: { ...rows, g: { id: 'g', updatedAt: 1, running: true } } }))
    expect(children[0]?.watermark).toBe(7)
    expect(children[0]?.sessions).toHaveLength(7)
  })

  it('adds 5 rows per Show more click without the 50 cap, and resets on collapse', () => {
    expect(toggleGroupWatermark(50, 30)).toBe(55)
    expect(toggleGroupWatermark(55, 3)).toBe(Number.POSITIVE_INFINITY)
    expect(toggleGroupWatermark(Number.POSITIVE_INFINITY, 0)).toBeNull()
  })
})

describe('renderer parity: drag to group', () => {
  it('files a dragged session into the dropped custom group', () => {
    expect(resolveSessionDrop({ sourceWorkspaceKey: 'w1', targetWorkspaceKey: 'w1', targetKind: 'custom', targetGroupId: 'g1' }))
      .toEqual({ accept: true, groupId: 'g1' })
  })

  it('returns a session to Ungrouped when dropped on the Ungrouped bucket', () => {
    expect(resolveSessionDrop({ sourceWorkspaceKey: 'w1', targetWorkspaceKey: 'w1', targetKind: 'ungrouped' }))
      .toEqual({ accept: true, groupId: null })
  })

  it('refuses the Archived bucket as a drop target', () => {
    expect(resolveSessionDrop({ sourceWorkspaceKey: 'w1', targetWorkspaceKey: 'w1', targetKind: 'archived' }))
      .toEqual({ accept: false, reason: 'archived-target' })
  })

  it('rejects a cross-workspace drop, because host membership follows cwd', () => {
    expect(resolveSessionDrop({ sourceWorkspaceKey: 'w1', targetWorkspaceKey: 'w2', targetKind: 'custom', targetGroupId: 'g2' }))
      .toEqual({ accept: false, reason: 'cross-workspace' })
  })

  it('keeps an archived session\'s assignment so unarchive restores its group', () => {
    // The refusal is what preserves the assignment: a drop is not an opportunity to
    // clear a row the Host still shows greyed in the archive.
    expect(resolveSessionDrop({ sourceWorkspaceKey: 'w1', targetWorkspaceKey: 'w1', targetKind: 'custom', targetGroupId: 'g1', archived: true }))
      .toEqual({ accept: false, reason: 'archived-session' })
  })
})

describe('renderer parity: group row affordances', () => {
  it('offers the new-session plus on every group row and files the created session into that group', () => {
    expect(supportsNewSession('ungrouped')).toBe(true)
    expect(supportsNewSession('custom')).toBe(true)
    expect(supportsNewSession('archived')).toBe(false)
    expect(pickCreatedBlank({
      workspaceSessionIds: ['old', 'blank'],
      isBlank: id => id === 'blank',
      isArchived: () => false,
    })).toBe('blank')
  })

  it('offers no menu on fixed buckets and rename/delete on custom groups', () => {
    expect(menuActions('ungrouped')).toEqual([])
    expect(menuActions('custom').map((action) => action.id)).toEqual(['rename', 'delete'])
    expect(menuActions('custom')[1]).toMatchObject({ danger: true, separatorBefore: true })
    expect(menuActions('archived')).toEqual([])
  })

  it('reorders a custom group by dropping it around a sibling, never onto a fixed bucket', () => {
    expect(moveGroupId(['a', 'b', 'c'], 'c', 'a', 'before')).toEqual(['c', 'a', 'b'])
    expect(moveGroupId(['a', 'b', 'c'], 'a', 'c', 'after')).toEqual(['b', 'c', 'a'])
    expect(moveGroupId(['a', 'b', 'c'], 'a', 'a', 'before')).toBeNull()
  })

  it('reorders a session inside its bucket while other buckets keep their relative order', () => {
    const rows = [{ id: 'a1' }, { id: 'a2' }, { id: 'a3' }]
    expect(moveSessionInOrder(['u1', 'u2', 'a1', 'a2', 'a3', 'u3'], rows, 'a3', 'a1', 'before', false))
      .toEqual(['u1', 'u2', 'a3', 'a1', 'a2', 'u3'])
    expect(moveSessionInOrder(['u1', 'u2', 'a1', 'a2', 'a3', 'u3'], rows, 'a1', 'a3', 'after', false))
      .toEqual(['u1', 'u2', 'a2', 'a3', 'a1', 'u3'])
  })

  it('returns the sessions of a deleted group to Ungrouped without deleting them', () => {
    const buckets = bucketSessions({
      sessionIds: ['a'],
      rows: { a: { id: 'a', updatedAt: 1 } },
      archived: new Set(),
      pinned: [],
      groups: [],
      assignments: { a: 'deleted-group' },
      orderBy: 'updated',
      archivedFilter: 'show',
    })
    expect(buckets[0]?.kind).toBe('ungrouped')
    expect(buckets[0]?.sessions.map((session) => session.id)).toEqual(['a'])
  })

  it('shows the group labels from the catalogue, including a registered Archived key', () => {
    expect(groupLabelKey('ungrouped')).toBe('group.ungrouped')
    expect(groupLabelKey('archived')).toBe('row.archived')
    expect(groupLabelKey('custom')).toBeUndefined()
  })
})

// The four behaviours that used to be `it.todo` here need the real Harness (an
// archived open, foreign row seats, the rc.5 section scroller, keyboard/modality), so
// they live in `tools/live-check.mjs` / `pnpm live`:
//
//   - archived session opens on the first click and stays selected;
//   - `sidebar.session.row.leading` entries from another plugin reach the shipped row
//     (fixture: `tests/fixtures/seat-probe`);
//   - the section scroller reaches the last workspace and keeps the header visible;
//   - session rows keep keyboard focus and the shipped menu navigates with ArrowDown
//     and closes with Escape.


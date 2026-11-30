/**
 * Parity backlog for the takeover build.
 *
 * These are the behaviours the README promises and the hand-written `client.js`
 * already implements, but the vendored renderer does not yet. They are `todo` rather
 * than failing assertions on purpose: the takeover build is parked behind
 * `exports["./client.takeover"]`, and shipping a permanently red suite would hide the
 * regressions the other specs are meant to catch. Each entry becomes a real test when
 * its step lands — the step order matches `docs/TEST-PLAN.md`.
 *
 * References use README section names (line numbers drift) and `client.js` anchors
 * for the exact reference semantics.
 */
import { describe, it } from 'vitest'

describe('renderer parity: bucket derivation (next: extract the tree overlay)', () => {
  it.todo('renders the fixed Ungrouped bucket for every workspace, even before any custom group exists')
  it.todo('renders the Archived bucket only while it has rows or the archived-only filter is active')
  it.todo('marks the bucket holding the current session as active, so at most one group folder is highlighted')
  it.todo('keeps the row count on a collapsed bucket instead of counting only mounted children')
  it.todo('applies the per-bucket watermark: 5 collapsed rows, raised to the last attention row within 50')
  it.todo('adds 5 rows per Show more click without the 50 cap, and resets on collapse')
})

describe('renderer parity: drag to group (next: group-row drop zone)', () => {
  it.todo('files a dragged session into the dropped custom group')
  it.todo('returns a session to Ungrouped when dropped on the Ungrouped bucket')
  it.todo('refuses the Archived bucket as a drop target')
  it.todo('rejects a cross-workspace drop, because host membership follows cwd')
  it.todo('keeps an archived session\'s assignment so unarchive restores its group')
})

describe('renderer parity: group row affordances', () => {
  it.todo('offers the new-session plus on every group row and files the created session into that group')
  it.todo('offers create on Ungrouped, edit/move/delete on custom groups, and nothing on Archived')
  it.todo('returns the sessions of a deleted group to Ungrouped without deleting them')
  it.todo('shows the group labels from the catalogue, including a registered Archived key')
})

describe('renderer parity: shipped behaviours that must survive the takeover', () => {
  it.todo('opens an archived session on the first click and keeps it open (session b849d568)')
  it.todo('renders foreign row seats: schedule clock and forge worktree/change-request marks (session e2eda571)')
  it.todo('keeps the panel root as the only scroller and pins the header (README scrolling section)')
  it.todo('keeps keyboard focus and menu navigation working on the shipped row primitives')
})

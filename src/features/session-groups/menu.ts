/**
 * Pure decisions for the group-row popover.
 *
 * Kept out of `GroupMenu.tsx` so the action set and the name-draft rule can be tested
 * without a DOM or React: the takeover renderer has to offer exactly these actions per
 * bucket kind, and the reference client (`client.js`) has no archived-group menu.
 */

/** One actionable row in the popover. */
export interface GroupMenuAction {
  readonly id: 'create' | 'rename' | 'move-up' | 'move-down' | 'delete'
  readonly label: string
  readonly danger?: boolean
  /** Absent when the action only needs the group's identity. */
  readonly needsName?: boolean
}

/**
 * Actions offered for one bucket kind. Fixed buckets are not editable; the ungrouped
 * bucket still offers creation, because "add a group here" belongs at the top of the
 * list a user is looking at. The archived bucket is host-owned and offers nothing.
 * @param kind - the bucket kind the popover belongs to.
 * @returns the actions to render, in order.
 */
export function menuActions(kind: 'ungrouped' | 'custom' | 'archived'): GroupMenuAction[] {
  if (kind === 'archived') return []
  if (kind === 'ungrouped') return [{ id: 'create', label: '新建分组', needsName: true }]
  return [
    { id: 'rename', label: '重命名', needsName: true },
    { id: 'move-up', label: '上移' },
    { id: 'move-down', label: '下移' },
    { id: 'delete', label: '删除分组', danger: true },
  ]
}

/**
 * Whether a bucket row offers the chat-plus ("new session here").
 *
 * Every group row does except the host-owned Archived bucket: a new session cannot be
 * created "inside the archive", and filing a fresh blank there would immediately hide
 * it again.
 * @param kind - the bucket kind the row belongs to.
 * @returns whether the row renders the plus.
 */
export function supportsNewSession(kind: 'ungrouped' | 'custom' | 'archived'): boolean {
  return kind !== 'archived'
}

/**
 * Decide what an inline name draft commits.
 * @param value - raw input value.
 * @returns the trimmed name, or null when the draft is only whitespace (cancel).
 */
export function commitNameDraft(value: string): string | null {
  const name = value.trim()
  return name === '' ? null : name
}

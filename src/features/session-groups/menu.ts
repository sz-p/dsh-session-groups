/**
 * Pure decisions for the group-row popover.
 *
 * Kept out of `GroupMenu.tsx` so the action set and the name-draft rule can be tested
 * without a DOM or React: the takeover renderer has to offer exactly these actions per
 * bucket kind, and the reference client (`client.js`) has no archived-group menu.
 */

/** One actionable row in the popover. */
export interface GroupMenuAction {
  readonly id: 'rename' | 'delete'
  readonly label: string
  readonly danger?: boolean
  /** Draw the shipped menu's dividing rule above this entry. */
  readonly separatorBefore?: boolean
  /** Absent when the action only needs the group's identity. */
  readonly needsName?: boolean
}

/**
 * Actions offered for one bucket kind.
 *
 * Fixed buckets are not editable: Ungrouped and Archived own no name and no order, so
 * they show no menu at all (a new group starts from the workspace-row plus instead).
 * A custom group keeps only the two actions that are about the group itself; order is
 * changed by dragging the row, not by menu entries.
 * @param kind - the bucket kind the popover belongs to.
 * @returns the actions to render, in order.
 */
export function menuActions(kind: 'ungrouped' | 'custom' | 'archived'): GroupMenuAction[] {
  if (kind !== 'custom') return []
  return [
    { id: 'rename', label: '重命名', needsName: true },
    { id: 'delete', label: '删除分组', danger: true, separatorBefore: true },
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

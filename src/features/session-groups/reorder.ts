/**
 * Group-row drag and reorder decisions.
 *
 * Sessions are filed by dragging a row onto a bucket; custom groups are ordered by
 * dragging one group row onto another. The two gestures share the row surface, so the
 * group payload uses its own MIME type: a group drag never reads as a session id.
 *
 * Pure so the renderer and vitest share one decision, exactly like `drag.ts`.
 */

/** DataTransfer type carrying a dragged custom-group id (never a session id). */
export const GROUP_DRAG_TYPE = 'application/x-dsh-session-group'

/** Where a dropped group lands relative to the row under the pointer. */
export type GroupDropHalf = 'before' | 'after'

/**
 * Move one group inside its workspace's ordered id list.
 *
 * The order is the same list `group/reorder` stores (ascending `order`), so the result
 * can be written back unchanged. `null` means "nothing to write": the ids are not both
 * present (for example a cross-workspace drag) or the drop reproduces the current
 * order.
 * @param order - custom-group ids of one workspace, in render order.
 * @param movedId - the id carried by the drag.
 * @param targetId - the id of the row under the pointer.
 * @param half - insert before or after the target row.
 * @returns the new order, or null when the gesture changes nothing.
 */
export function moveGroupId(
  order: readonly string[],
  movedId: string,
  targetId: string,
  half: GroupDropHalf,
): string[] | null {
  if (movedId === targetId) return null
  const from = order.indexOf(movedId)
  const target = order.indexOf(targetId)
  if (from < 0 || target < 0) return null
  const next = [...order]
  next.splice(from, 1)
  const at = next.indexOf(targetId)
  next.splice(half === 'before' ? at : at + 1, 0, movedId)
  return next.every((id, index) => id === order[index]) ? null : next
}

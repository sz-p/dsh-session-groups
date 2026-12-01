/**
 * Session-row reorder decisions inside one group bucket.
 *
 * The shipped browser reorders a workspace's session rows as one flat account. The
 * group layer splits that account into buckets, so a drag inside a bucket has to move
 * the source relative to the target in the *workspace-wide* order: the bucket rows
 * only decide the anchor, never the complete list. Keeping the full order matters
 * because the browser persists one manual order per workspace; returning just the
 * bucket's ids would drop every other bucket back to host order.
 *
 * Pure so the takeover renderer and vitest share one decision.
 */

/** The fields the reorder rule reads from one rendered session row. */
export interface SessionOrderRow {
  readonly id: string
  readonly blank?: boolean
  readonly pinned?: boolean
}

/** Where a dropped session lands relative to the row under the pointer. */
export type SessionDropHalf = 'before' | 'after'

/**
 * Move one session inside a workspace's complete order, anchored on a bucket row.
 *
 * `rows` is the bucket's rendered rows (the rows the pointer can reach), while
 * `order` is the complete workspace order. Other buckets keep their relative order.
 * The drag block rules match the shipped row: a blank row never starts a drag, and a
 * pinned source only targets pinned rows.
 * @param order - complete workspace session order, as the browser currently shows it.
 * @param rows - rendered rows of the bucket the drag stays inside.
 * @param sourceId - the id carried by the drag.
 * @param targetId - the row under the pointer.
 * @param half - insert before or after the target.
 * @param pinned - whether the drag started on a pinned row.
 * @returns the new complete order, or null when the gesture changes nothing.
 */
export function moveSessionInOrder(
  order: readonly string[],
  rows: readonly SessionOrderRow[],
  sourceId: string,
  targetId: string,
  half: SessionDropHalf,
  pinned: boolean,
): string[] | null {
  const source = rows.find(row => row.id === sourceId)
  const target = rows.find(row => row.id === targetId)
  if (source === undefined || target === undefined || source.blank === true) return null
  if (source.id === target.id || source.pinned === true !== pinned || target.pinned === true !== pinned) return null
  if (!order.includes(source.id) || !order.includes(target.id)) return null
  const next = order.filter(id => id !== source.id)
  const targetIndex = next.indexOf(target.id)
  if (targetIndex < 0) return null
  next.splice(targetIndex + (half === 'after' ? 1 : 0), 0, source.id)
  return next.every((id, index) => id === order[index]) ? null : next
}

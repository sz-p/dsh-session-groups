/**
 * Choosing the blank session a group's plus button should file.
 *
 * "New session in this group" starts the shipped new-session flow in the group's
 * workspace, then files the blank it opens. The flow may reuse an existing blank, so
 * the browser cannot assume it just created one; it has to pick the blank that the
 * open actually selected. Pure so vitest can pin the edge cases (archived blanks are
 * never reused, the current blank wins, no blank yet means "wait for the list").
 */

export interface CreatedBlankInput {
  /** Workspace membership in Host order (the order `new-session` selects from). */
  readonly workspaceSessionIds: readonly string[]
  /** Whether one session is still an unsent blank. */
  readonly isBlank: (sessionId: string) => boolean
  /** Whether one session is in the Host archive set. */
  readonly isArchived: (sessionId: string) => boolean
  /** The selected session, when the caller already knows it. */
  readonly currentId?: string
}

/**
 * Pick the blank session a plus-click most likely opened.
 * @param input - workspace membership plus blank/archive predicates.
 * @returns the selected blank, another reusable blank, or undefined while none exists.
 */
export function pickCreatedBlank(input: CreatedBlankInput): string | undefined {
  const usable = (sessionId: string): boolean =>
    input.workspaceSessionIds.includes(sessionId)
    && input.isBlank(sessionId)
    && !input.isArchived(sessionId)
  if (input.currentId !== undefined && usable(input.currentId)) return input.currentId
  // The shipped createInWorkspace reuses the first non-archived blank in Host order,
  // so that is the blank an unopened reuse would have picked as well.
  return input.workspaceSessionIds.find(sessionId => usable(sessionId))
}

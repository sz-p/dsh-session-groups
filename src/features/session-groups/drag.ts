/**
 * Drop decisions for filing a dragged session into a session-group bucket.
 *
 * The gesture is browser-local, but its rules are the same ones the Host enforces:
 *
 * - the Archived bucket is a host-owned view, never a destination;
 * - a session belongs to the workspace of its `cwd`, so a cross-workspace drop is
 *   impossible (the Host has no "move this session to another workspace" API);
 * - an archived row is shown greyed and is not draggable in the first place, and a
 *   drop that still arrives is refused rather than silently clearing its assignment
 *   (so unarchiving restores the original group);
 * - dropping on Ungrouped clears the assignment, which is the "unfile" gesture.
 *
 * Pure so the takeover drop handler and vitest share one decision.
 */
import type { BucketKind } from './bucket.ts'

/** Why a drop was refused; callers may surface it in a toast later. */
export type DropRefusal = 'archived-target' | 'archived-session' | 'cross-workspace' | 'missing-group'

/** Outcome of one drop. */
export type SessionDrop =
  | { readonly accept: true; readonly groupId: string | null }
  | { readonly accept: false; readonly reason: DropRefusal }

export interface SessionDropInput {
  /** Workspace key the dragged session belongs to (`owningGroupKey`). */
  readonly sourceWorkspaceKey: string
  /** Workspace key of the bucket row under the pointer. */
  readonly targetWorkspaceKey: string
  /** Kind of the bucket under the pointer. */
  readonly targetKind: BucketKind
  /** Stored id of a custom bucket; absent for the fixed buckets. */
  readonly targetGroupId?: string
  /** Whether the dragged session is in the Host archive set. */
  readonly archived?: boolean
}

/**
 * Decide whether one drop files a session, and into which group.
 * @param input - source and target identity plus the session's archive state.
 * @returns the accepted assignment (`null` = Ungrouped), or the refusal reason.
 */
export function resolveSessionDrop(input: SessionDropInput): SessionDrop {
  if (input.archived === true) return { accept: false, reason: 'archived-session' }
  if (input.targetKind === 'archived') return { accept: false, reason: 'archived-target' }
  if (input.sourceWorkspaceKey !== input.targetWorkspaceKey) {
    return { accept: false, reason: 'cross-workspace' }
  }
  if (input.targetKind === 'ungrouped') return { accept: true, groupId: null }
  if (input.targetGroupId === undefined || input.targetGroupId === '') {
    return { accept: false, reason: 'missing-group' }
  }
  return { accept: true, groupId: input.targetGroupId }
}

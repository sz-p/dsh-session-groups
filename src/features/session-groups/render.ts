/**
 * Renderer model for one workspace's session-group buckets.
 *
 * `bucket.ts` answers "which sessions belong to which bucket"; this module answers
 * the row questions the takeover browser needs before it can draw them:
 *
 * - the stable key of a bucket row (workspace + bucket, never a bare group id),
 * - the catalogue key a fixed bucket localizes through,
 * - how many rows a folded bucket owns (the total, not the mounted children),
 * - whether the bucket holds the current session (at most one folder is lit),
 * - how many rows the per-bucket watermark reveals, and
 * - the "Show more" step: `+5`, then all remaining rows, then back to the
 *   watermark on collapse.
 *
 * Pure on purpose: the overlay (`vendor/ui-workspace/src/client/tree.ts`) owns the
 * React and slot glue, while every rule above stays importable by vitest.
 */
import {
  bucketSessions,
  requiredWatermark,
  watermarkRows,
  type BucketInput,
  type BucketKind,
  type SessionRowLike,
} from './bucket.ts'

/** Non-blank rows a bucket shows while nothing raises its watermark. */
export const GROUP_WATERMARK_BASE = 5
/** Highest watermark attention-bearing rows raise automatically. */
export const GROUP_WATERMARK_MAX = 50
/** Rows one "Show more" click adds to the watermark. */
export const GROUP_WATERMARK_STEP = 5

/** Fixed buckets localize through the shipped `workspace` dictionary. */
export type GroupLabelKey = 'group.ungrouped' | 'row.archived'

/** One bucket as the browser renders it. */
export interface GroupChild {
  /** `${workspaceKey}::${bucketKey}`; stable across derivations. */
  readonly key: string
  /** The bucket's own key: `ungrouped`, `archived`, or a stored group id. */
  readonly bucketKey: string
  readonly kind: BucketKind
  /** Stored group id; absent for both fixed buckets. */
  readonly groupId?: string
  /** Stored custom name, or the untranslated fixed label. */
  readonly label: string
  /** Present for the fixed buckets only; the row localizes through it. */
  readonly localeKey?: GroupLabelKey
  /** Total rows in the bucket, counted even while the folder is folded. */
  readonly sessionCount: number
  /** Folder state: group rows are open until the user folds them. */
  readonly expanded: boolean
  /** Whether the selected session is inside this bucket. */
  readonly containsCurrent: boolean
  /** Rows the watermark currently reveals (empty while the folder is folded). */
  readonly sessions: readonly SessionRowLike[]
  /** Rows the watermark hides; 0 once Show more has revealed everything. */
  readonly hiddenCount: number
  /** Watermark actually applied to this bucket (`Infinity` when fully revealed). */
  readonly watermark: number
}

/** Everything the bucket derivation needs, plus the renderer facts. */
export interface GroupChildrenInput extends BucketInput {
  /** Workspace key the buckets belong to (the shipped group key). */
  readonly workspaceKey: string
  /**
   * Folded bucket keys (`${workspaceKey}::${bucketKey}`). Group folders are open by
   * default, matching the reference client's `collapsedGroups !== true` rule.
   */
  readonly collapsedGroups: ReadonlySet<string>
  /** Explicit watermarks raised by Show more; an absent key means auto only. */
  readonly watermarks?: Readonly<Record<string, number>>
  /** Selected session id, highlighting the one bucket that contains it. */
  readonly currentSessionId?: string
}

/** Key one bucket row inside its workspace. */
export function groupChildKey(workspaceKey: string, bucketKey: string): string {
  return `${workspaceKey}::${bucketKey}`
}

/** Catalogue key for a fixed bucket; custom groups carry their stored name. */
export function groupLabelKey(kind: BucketKind): GroupLabelKey | undefined {
  if (kind === 'ungrouped') return 'group.ungrouped'
  if (kind === 'archived') return 'row.archived'
  return undefined
}

/** Whether one row bears attention (running, subagent, waiting, unread completion). */
export function rowNeedsAttention(row: SessionRowLike): boolean {
  return row.running === true
    || (row.runningSubagentCount ?? 0) > 0
    || row.pendingInteraction !== undefined
    || row.completed === true
}

/**
 * Apply the Show more rule to one bucket's watermark.
 *
 * A click reveals five more non-blank rows; when at most five rows remain it reveals
 * them all (`Infinity`), because the next click is meant to fold the overflow again.
 * @param current - watermark currently applied.
 * @param hiddenCount - rows the watermark still hides.
 * @param step - rows one click adds.
 * @returns the next watermark, or null when the overflow should fold back.
 */
export function toggleGroupWatermark(
  current: number,
  hiddenCount: number,
  step: number = GROUP_WATERMARK_STEP,
): number | null {
  if (hiddenCount === 0) return null
  if (hiddenCount <= step) return Number.POSITIVE_INFINITY
  return current + step
}

/**
 * Forget one bucket's explicit watermark.
 * @returns the same object when nothing changed, so React can skip a repaint.
 */
export function dropGroupWatermark(
  watermarks: Readonly<Record<string, number>>,
  key: string,
): Readonly<Record<string, number>> {
  if (watermarks[key] === undefined) return watermarks
  const next = { ...watermarks }
  delete next[key]
  return next
}

/**
 * Derive every rendered bucket row of one workspace.
 * @param input - workspace ids, rows, sets, group document, view state and watermarks.
 * @returns one row per bucket, in render order (Ungrouped, customs, Archived).
 */
export function deriveGroupChildren(input: GroupChildrenInput): GroupChild[] {
  const base = input.watermarkBase ?? GROUP_WATERMARK_BASE
  const max = input.watermarkMax ?? GROUP_WATERMARK_MAX
  const attention = (row: SessionRowLike): boolean =>
    row.id === input.currentSessionId
    || (input.attention ?? rowNeedsAttention)(row)
  return bucketSessions(input).map((bucket) => {
    const key = groupChildKey(input.workspaceKey, bucket.key)
    const expanded = !input.collapsedGroups.has(key)
    const stored = input.watermarks?.[key]
    // Requirements are monotonic for the panel's lifetime: an explicit watermark is
    // never lowered by a row that stopped needing attention.
    const watermark = Math.max(stored ?? base, requiredWatermark(bucket.sessions, base, max, attention))
    const visible = expanded ? watermarkRows(bucket.sessions, watermark) : { visible: [] as SessionRowLike[], hidden: 0 }
    const localeKey = groupLabelKey(bucket.kind)
    return {
      key,
      bucketKey: bucket.key,
      kind: bucket.kind,
      ...(bucket.groupId === undefined ? {} : { groupId: bucket.groupId }),
      label: bucket.label,
      ...(localeKey === undefined ? {} : { localeKey }),
      sessionCount: bucket.sessions.length,
      expanded,
      containsCurrent: input.currentSessionId !== undefined
        && bucket.sessions.some((row) => row.id === input.currentSessionId),
      sessions: visible.visible,
      hiddenCount: visible.hidden,
      watermark,
    }
  })
}

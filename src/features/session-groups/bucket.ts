/**
 * Group derivation for one workspace.
 *
 * Pure: it receives the workspace's session ids, the session rows, the archive and
 * pin sets, the plugin-owned group definitions and assignments, and the view
 * options, and returns the ordered buckets the browser renders.
 *
 * Two buckets are virtual and can never be renamed or deleted:
 * "Ungrouped" is every visible session with no assignment, "Archived" is every
 * session the Host reports as archived (archived membership is orthogonal to
 * grouping, so an archived session keeps its assignment but renders in the archive
 * bucket and returns to its group when unarchived).
 */
import type { GroupRecord } from './state.ts'

/** Where one bucket comes from. */
export type BucketKind = 'ungrouped' | 'custom' | 'archived'

/** The fields the derivation reads from a session row. */
export interface SessionRowLike {
  readonly id: string
  readonly blank?: boolean
  readonly running?: boolean
  /** Running direct children, as the shipped row shows an ongoing state for them. */
  readonly runningSubagentCount?: number
  /** Pending interaction kind; any value is an attention-bearing row. */
  readonly pendingInteraction?: string
  /** Finished while not selected and not yet opened. */
  readonly completed?: boolean
  readonly updatedAt?: number
}

/** One rendered bucket: a virtual fixed bucket or one stored custom group. */
export interface Bucket {
  readonly key: string
  readonly kind: BucketKind
  readonly label: string
  readonly groupId?: string
  readonly sessions: readonly SessionRowLike[]
}

/** Archived-session visibility, mirroring the shipped filter. */
export type ArchivedFilter = 'default' | 'show' | 'only'

/** Session order inside a bucket. */
export type OrderBy = 'updated' | 'manual'

export interface BucketInput {
  readonly sessionIds: readonly string[]
  readonly rows: Readonly<Record<string, SessionRowLike | undefined>>
  readonly archived: ReadonlySet<string>
  readonly pinned: readonly string[]
  readonly groups: readonly GroupRecord[]
  readonly assignments: Readonly<Record<string, string>>
  readonly orderBy: OrderBy
  readonly archivedFilter: ArchivedFilter
  /** Non-blank rows visible while nothing raises the watermark; the shipped value is 5. */
  readonly watermarkBase?: number
  /** Highest watermark attention-bearing rows raise automatically; the shipped value is 50. */
  readonly watermarkMax?: number
  /** Whether one row bears attention (running, waiting, unread completion, current). */
  readonly attention?: (row: SessionRowLike) => boolean
}

const WATERMARK_BASE = 5
const WATERMARK_MAX = 50

/** Smallest watermark that covers every attention-bearing row, as shipped. */
export function requiredWatermark(
  sessions: readonly SessionRowLike[],
  base: number = WATERMARK_BASE,
  max: number = WATERMARK_MAX,
  attention?: (row: SessionRowLike) => boolean,
): number {
  let index = 0
  let required = base
  for (const session of sessions) {
    if (session.blank === true) continue
    index += 1
    if (index <= max && attention !== undefined && attention(session)) required = index
  }
  return required
}

/** Show the blank rows plus the first `watermark` non-blank rows, in list order. */
export function watermarkRows<T extends SessionRowLike>(sessions: readonly T[], watermark: number): { visible: T[]; hidden: number } {
  let count = 0
  const visible = sessions.filter((session) => {
    if (session.blank === true) return true
    count += 1
    return count <= watermark
  })
  return { visible, hidden: sessions.length - visible.length }
}

/** Order one bucket: pinned first (most recently pinned first), then the view's mode. */
function orderBucket(sessions: readonly SessionRowLike[], input: BucketInput): SessionRowLike[] {
  const pinIndex = new Map(input.pinned.map((id, index) => [id, index]))
  const hostIndex = new Map(input.sessionIds.map((id, index) => [id, index]))
  return [...sessions].sort((left, right) => {
    const leftPin = pinIndex.get(left.id) ?? Number.MAX_SAFE_INTEGER
    const rightPin = pinIndex.get(right.id) ?? Number.MAX_SAFE_INTEGER
    if (leftPin !== rightPin) return leftPin - rightPin
    if (input.orderBy === 'manual') return (hostIndex.get(left.id) ?? 0) - (hostIndex.get(right.id) ?? 0)
    return (right.updatedAt ?? 0) - (left.updatedAt ?? 0)
  })
}

/**
 * Derive every bucket of one workspace, in render order.
 * @param input - workspace ids, rows, sets, group state and view options.
 * @returns ungrouped first, then custom groups by their order, then archived.
 */
export function bucketSessions(input: BucketInput): Bucket[] {
  const groups = [...input.groups].sort((left, right) => left.order - right.order)
  const ungrouped: SessionRowLike[] = []
  const archived: SessionRowLike[] = []
  const custom = new Map<string, SessionRowLike[]>(groups.map((group) => [group.id, []]))
  const known = new Set(custom.keys())

  for (const id of input.sessionIds) {
    const row = input.rows[id]
    if (row === undefined) continue
    if (input.archived.has(id)) {
      if (input.archivedFilter !== 'default') archived.push(row)
      continue
    }
    if (input.archivedFilter === 'only') continue
    const groupId = input.assignments[id]
    const bucket = groupId !== undefined && known.has(groupId) ? custom.get(groupId) : ungrouped
    bucket?.push(row)
  }

  // The archived-only view shows the archive bucket alone: the other headers would
  // be empty by construction. Otherwise Ungrouped and every custom group stay
  // visible even when empty, because both are drop targets.
  const buckets: Bucket[] = []
  if (input.archivedFilter !== 'only') {
    buckets.push({ key: 'ungrouped', kind: 'ungrouped', label: 'Ungrouped', sessions: orderBucket(ungrouped, input) })
    for (const group of groups) {
      buckets.push({
        key: group.id,
        kind: 'custom',
        label: group.name,
        groupId: group.id,
        sessions: orderBucket(custom.get(group.id) ?? [], input),
      })
    }
  }
  // The archive bucket only exists while it has something to show. The archived-only
  // view is the exception: it is a dedicated screen, so its fixed bucket stays on
  // screen even while empty (the renderer then shows the archived empty state).
  if (archived.length > 0 || input.archivedFilter === 'only') {
    buckets.push({ key: 'archived', kind: 'archived', label: 'Archived', sessions: orderBucket(archived, input) })
  }
  return buckets
}

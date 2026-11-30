/**
 * The session-group row and the hook that feeds it.
 *
 * The shipped browser already renders "groups" as folder rows — a `GroupNode` whose
 * `workspaceId` is undefined is its virtual ungrouped bucket, styled by
 * `Rows.module.css`. This plugin reuses that exact markup and those exact
 * stylesheet classes, so a session group is visually indistinguishable from the
 * shipped project row and inherits its hover, focus and active treatments instead of
 * re-implementing them.
 *
 * Only the group layer itself is ours: the bucket labels, the archive treatment, the
 * count badge, the new-session plus, the drop zone that files a dragged session, the
 * in-place name field, and the drag handle that reorders a custom group. The popover
 * carries rename and delete only; creation starts from the workspace-row plus and
 * renders `SessionGroupDraftRow` at the spot the new group will occupy.
 */
import { useState, type DragEvent } from 'react'
import clsx from 'clsx'
import {
  IconArchiveOutlineRegular,
  IconEllipsisOutlineRegular,
  IconFolderCloseRegular,
  IconFolderOpenRegular,
  IconNewChatOutlineRegular,
  IconTriangleRightFillRegular,
} from '@deepseek-ai/dsh-client-ui-primitives'
import css from '../../../vendor/ui-workspace/src/client/rows/Rows.module.css'
import type { Bucket } from './bucket.ts'
import { GroupMenu, InlineGroupNameInput, ensureGroupStyles, menuActions, type GroupMenuAction } from './GroupMenu.tsx'
import { GROUP_DRAG_TYPE, type GroupDropHalf } from './reorder.ts'
import { sessionGroupsStore } from './store.ts'

/** Locale lookup supplied by the surrounding browser, matching the shipped `t`. */
export type Translate = (key: string, params?: Record<string, unknown>) => string

/** Icon per bucket kind: the two fixed buckets read differently from custom groups. */
function BucketIcon({ kind, collapsed }: { kind: Bucket['kind']; collapsed: boolean }): unknown {
  if (kind === 'archived') return <IconArchiveOutlineRegular />
  return collapsed ? <IconFolderCloseRegular /> : <IconFolderOpenRegular />
}

/** What a menu pick asks the surrounding browser to do. */
export type GroupAction = (action: GroupMenuAction['id'], name?: string) => void

export interface SessionGroupRowProps {
  readonly bucket: Bucket
  readonly collapsed: boolean
  readonly containsCurrent: boolean
  /** False for the fixed buckets, which cannot be reordered. */
  readonly reorderable: boolean
  readonly onToggle: () => void
  /** Stored group id, required only when the popover is wired. */
  readonly groupId?: string
  /** Nesting depth in pixels, so the row, editor and drop zone line up. */
  readonly indent?: number
  /** Enables the popover; absent means a read-only header. */
  readonly onAction?: GroupAction
  /** Starts a session in this bucket's workspace and files it here. */
  readonly onNewSession?: () => void
  /** Files a dragged session id into this bucket. Absent on the host-owned Archived
   * bucket, which is not a drop target. */
  readonly onDropSession?: (sessionId: string) => void
  /** Reorders a dragged custom group around this row; absent on fixed buckets. */
  readonly onReorderGroup?: (movedGroupId: string, half: GroupDropHalf) => void
  /** Total rows in the bucket; the count badge stays right even while folded. */
  readonly count?: number
  /** Count label shown on the row; defaults to the bucket row count. */
  readonly t: Translate
}

/** Where the pointer sits on a row. */
function dropHalf(event: { clientY: number; currentTarget: { getBoundingClientRect: () => { top: number; height: number } } }): GroupDropHalf {
  const rect = event.currentTarget.getBoundingClientRect()
  return event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
}

/** One session-group header, shaped like the shipped project row. */
export function SessionGroupRow({
  bucket,
  collapsed,
  containsCurrent,
  reorderable,
  onToggle,
  groupId,
  indent = 12,
  onAction,
  onNewSession,
  onDropSession,
  onReorderGroup,
  count: totalCount,
  t,
}: SessionGroupRowProps): unknown {
  ensureGroupStyles()
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null)
  const [editing, setEditing] = useState(false)
  const [dropActive, setDropActive] = useState(false)
  const [dragHalf, setDragHalf] = useState<GroupDropHalf | null>(null)
  // Deleting a group is the one destructive action here; it asks first, like the
  // shipped archive flow does, and says where the sessions go.
  const [confirmDelete, setConfirmDelete] = useState(false)
  // Keys follow the shipped dictionary: `group.ungrouped` and `row.archived` already
  // exist there, so the fixed buckets need no dictionary registration of their own.
  // A custom group always shows its stored name.
  const label = bucket.kind === 'ungrouped'
    ? t('group.ungrouped')
    : bucket.kind === 'archived'
      ? t('row.archived')
      : bucket.label
  const count = totalCount ?? bucket.sessions.length
  const actions = onAction === undefined ? [] : menuActions(bucket.kind)
  const canReorder = reorderable && groupId !== undefined && onReorderGroup !== undefined
  const pick = (action: GroupMenuAction): void => {
    setMenuAt(null)
    if (action.needsName === true) {
      setEditing(true)
      return
    }
    if (action.id === 'delete') {
      setConfirmDelete(true)
      return
    }
    onAction?.(action.id)
  }
  const onDragOver = (event: DragEvent<HTMLDivElement>): void => {
    if (Array.from(event.dataTransfer?.types ?? []).includes(GROUP_DRAG_TYPE)) {
      if (!canReorder || editing) return
      event.preventDefault()
      event.stopPropagation()
      event.dataTransfer.dropEffect = 'move'
      setDragHalf(dropHalf(event))
      return
    }
    if (onDropSession === undefined) return
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = 'move'
    setDropActive(true)
  }
  const onDragLeave = (event: DragEvent<HTMLDivElement>): void => {
    // Keep the highlight while the pointer is still inside the row's subtree.
    if (event.relatedTarget !== null && event.currentTarget.contains(event.relatedTarget as Node)) return
    setDropActive(false)
    setDragHalf(null)
  }
  const onDrop = (event: DragEvent<HTMLDivElement>): void => {
    const half = dropHalf(event)
    if (Array.from(event.dataTransfer?.types ?? []).includes(GROUP_DRAG_TYPE)) {
      const moved = event.dataTransfer?.getData(GROUP_DRAG_TYPE) ?? ''
      setDragHalf(null)
      if (!canReorder || moved === '') return
      event.preventDefault()
      event.stopPropagation()
      if (moved !== groupId) onReorderGroup?.(moved, half)
      return
    }
    if (onDropSession === undefined) return
    event.preventDefault()
    setDropActive(false)
    const sessionId = event.dataTransfer?.getData('text/plain') ?? ''
    if (sessionId !== '') onDropSession(sessionId)
  }
  return (
    <>
      <div
        className={clsx(
          css.projectRow,
          'dsg-groupRow',
          dropActive && 'dsg-dropActive',
          dragHalf === 'before' && 'dsg-groupDropBefore',
          dragHalf === 'after' && 'dsg-groupDropAfter',
        )}
        style={{ '--dsh-workspace-indent': `${indent}px` } as Record<string, string>}
        data-row-key={`dsg-group:${bucket.key}`}
        data-group-kind={bucket.kind}
        data-group-id={groupId}
        role="treeitem"
        aria-expanded={!collapsed}
        aria-label={label}
        onClick={editing ? undefined : onToggle}
        draggable={canReorder && !editing}
        onDragStart={!canReorder
          ? undefined
          : (event: DragEvent<HTMLDivElement>) => {
            if (groupId === undefined || event.dataTransfer === null) return
            event.stopPropagation()
            event.dataTransfer.effectAllowed = 'move'
            event.dataTransfer.setData(GROUP_DRAG_TYPE, groupId)
          }}
        onDragEnd={() => { setDragHalf(null) }}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <span className={clsx(css.slot, css.folder, containsCurrent && css.folderActive)}>
          <BucketIcon kind={bucket.kind} collapsed={collapsed} />
        </span>
        <span className={clsx(css.slot, css.chevron)}>
          <IconTriangleRightFillRegular className={clsx(css.arrow, !collapsed && css.arrowOpen)} />
        </span>
        <span className={css.projectText}>
          {editing
            ? (
                <InlineGroupNameInput
                  initial={label}
                  commitOnBlur
                  onCommit={(name) => {
                    setEditing(false)
                    onAction?.('rename', name)
                  }}
                  onCancel={() => { setEditing(false) }}
                />
              )
            : <span className={css.title}>{label}</span>}
        </span>
        {/* The count stays visible at rest (the reference row's `meta` cell) and
            yields to the hover action strip, like the shipped project row does. The
            name field owns the row while it is open. */}
        {editing || count === 0 ? null : <span className="dsg-groupCount">{count}</span>}
        {editing ? null : (
          <span className={css.rowActions}>
            {onNewSession === undefined ? null : (
              <button
                type="button"
                className={css.iconButton}
                aria-label={`在「${label}」中新建会话`}
                onClick={(event: { stopPropagation: () => void }) => {
                  event.stopPropagation()
                  onNewSession()
                }}
              >
                <IconNewChatOutlineRegular />
              </button>
            )}
            {actions.length === 0 ? null : (
              <button
                type="button"
                className={css.iconButton}
                aria-label={`${label} 菜单`}
                aria-haspopup="menu"
                aria-expanded={menuAt !== null}
                onClick={(event: { stopPropagation: () => void; currentTarget: { getBoundingClientRect: () => { left: number; bottom: number } } }) => {
                  event.stopPropagation()
                  const rect = event.currentTarget.getBoundingClientRect()
                  setMenuAt({ x: rect.left, y: rect.bottom })
                }}
              >
                <IconEllipsisOutlineRegular />
              </button>
            )}
          </span>
        )}
      </div>
      {confirmDelete ? (
        <div className="dsg-confirm" style={{ '--dsg-indent': `${indent}px` } as Record<string, string>}>
          <span className="dsg-confirmText">删除分组「{label}」？组内会话会回到未分组。</span>
          <button type="button" className="dsg-confirmDanger" onClick={() => { setConfirmDelete(false); onAction?.('delete') }}>删除</button>
          <button type="button" className="dsg-confirmCancel" onClick={() => { setConfirmDelete(false) }}>取消</button>
        </div>
      ) : null}
      {menuAt === null ? null : (
        <GroupMenu
          actions={actions}
          position={menuAt}
          onPick={pick}
          onDismiss={() => { setMenuAt(null) }}
        />
      )}
    </>
  )
}

/**
 * The row a workspace-row plus opens: an empty group folder whose title cell is
 * already focused. Enter creates the group where this row sits (first custom group,
 * matching the Host's newest-first `order`); Escape or a blur cancels, so no group is
 * written until the user names it.
 */
export function SessionGroupDraftRow({
  indent = 12,
  onCreate,
  onCancel,
}: {
  readonly indent?: number
  readonly onCreate: (name: string) => void
  readonly onCancel: () => void
}): unknown {
  ensureGroupStyles()
  return (
    <div
      className={clsx(css.projectRow, 'dsg-groupRow', 'dsg-groupDraft')}
      style={{ '--dsh-workspace-indent': `${indent}px` } as Record<string, string>}
      data-row-key="dsg-group:draft"
      data-group-kind="draft"
      role="treeitem"
    >
      <span className={clsx(css.slot, css.folder)}>
        <IconFolderOpenRegular />
      </span>
      <span className={clsx(css.slot, css.chevron)}>
        <IconTriangleRightFillRegular className={clsx(css.arrow, css.arrowOpen)} />
      </span>
      <span className={css.projectText}>
        <InlineGroupNameInput initial="" onCommit={onCreate} onCancel={onCancel} />
      </span>
    </div>
  )
}

/**
 * Read the group document.
 * @returns the current snapshot; the caller re-renders when the document changes.
 */
export function groupsSnapshot(): ReturnType<typeof sessionGroupsStore.getSnapshot> {
  return sessionGroupsStore.getSnapshot()
}

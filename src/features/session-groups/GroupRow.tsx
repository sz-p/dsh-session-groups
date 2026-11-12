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
 * count badge, and the popover that creates, renames, reorders and deletes groups.
 * The popover and its actions are optional props: without them the row stays a plain
 * header, which is what an unwired build renders.
 */
import { useState } from 'react'
import clsx from 'clsx'
import {
  IconArchiveOutlineRegular,
  IconEllipsisOutlineRegular,
  IconFolderCloseRegular,
  IconFolderOpenRegular,
  IconTriangleRightFillRegular,
} from '@deepseek-ai/dsh-client-ui-primitives'
import css from '../../../vendor/ui-workspace/src/client/rows/Rows.module.css'
import type { Bucket } from './bucket.ts'
import { GroupMenu, GroupNameEditor, menuActions, type GroupMenuAction } from './GroupMenu.tsx'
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
  /** False for the fixed buckets, which cannot be reordered or dropped onto. */
  readonly reorderable: boolean
  readonly onToggle: () => void
  /** Stored group id, required only when the popover is wired. */
  readonly groupId?: string
  /** Nesting depth, so the inline editor lines up with its row. */
  readonly indent?: number
  /** Enables the popover; absent means a read-only header. */
  readonly onAction?: GroupAction
  readonly t: Translate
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
  t,
}: SessionGroupRowProps): unknown {
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null)
  const [editing, setEditing] = useState<'create' | 'rename' | null>(null)
  // Deleting a group is the one destructive action here; it asks first, like the
  // shipped archive flow does, and says where the sessions go.
  const [confirmDelete, setConfirmDelete] = useState(false)
  // Keys follow the shipped dictionary: `group.ungrouped` already exists there, so the
  // fixed buckets need no dictionary registration of their own. A custom group always
  // shows its stored name.
  const label = bucket.kind === 'ungrouped'
    ? t('group.ungrouped')
    : bucket.kind === 'archived'
      ? t('group.archived')
      : bucket.label
  const count = bucket.sessions.length
  const actions = onAction === undefined ? [] : menuActions(bucket.kind)
  const pick = (action: GroupMenuAction): void => {
    setMenuAt(null)
    if (action.needsName === true) {
      setEditing(action.id === 'create' ? 'create' : 'rename')
      return
    }
    if (action.id === 'delete') {
      setConfirmDelete(true)
      return
    }
    onAction?.(action.id)
  }
  return (
    <>
      <div
        className={clsx(css.projectRow, 'dsg-groupRow')}
        data-row-key={`dsg-group:${bucket.key}`}
        data-group-kind={bucket.kind}
        role="treeitem"
        aria-expanded={!collapsed}
        aria-label={label}
        onClick={onToggle}
        draggable={reorderable}
      >
        <span className={clsx(css.slot, css.folder, containsCurrent && css.folderActive)}>
          <BucketIcon kind={bucket.kind} collapsed={collapsed} />
        </span>
        <span className={clsx(css.slot, css.chevron)}>
          <IconTriangleRightFillRegular className={clsx(css.arrow, !collapsed && css.arrowOpen)} />
        </span>
        <span className={css.projectText}>
          <span className={css.title}>{label}</span>
        </span>
        <span className={css.rowActions}>
          {count === 0 ? null : <span className="dsg-groupCount">{count}</span>}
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
      </div>
      {editing === null ? null : (
        <GroupNameEditor
          initial={editing === 'rename' ? bucket.label : ''}
          indent={indent}
          onCommit={(name) => { setEditing(null); onAction?.(editing === 'create' ? 'create' : 'rename', name) }}
          onCancel={() => { setEditing(null) }}
        />
      )}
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
 * Read the group document.
 * @returns the current snapshot; the caller re-renders when the document changes.
 */
export function groupsSnapshot(): ReturnType<typeof sessionGroupsStore.getSnapshot> {
  return sessionGroupsStore.getSnapshot()
}

/**
 * Group-row popover and in-place name editor.
 *
 * Deliberately a plugin-owned menu rather than a `contextMenus` registration: the
 * shipped menu service composes entries from other packages' registrations, and a
 * group is this plugin's own concept, so it must not appear in the workspace menu's
 * entry space. Styling uses the shipped design tokens only, so the popover reads like
 * the rest of the shell without depending on a hashed class map from another package.
 */

import { Fragment, useRef, useState } from 'react'
import { IconEditOutlineRegular, IconTrashOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { commitNameDraft, type GroupMenuAction } from './menu.ts'

export { menuActions } from './menu.ts'
export type { GroupMenuAction } from './menu.ts'

const CSS_TEXT = `
.dsg-menuBackdrop{position:fixed;inset:0;z-index:60}
.dsg-menu{position:fixed;z-index:61;min-width:144px;padding:4px;border-radius:16px;background:var(--dsw-specific-menu-fill,rgba(44,44,46,.98));box-shadow:var(--dsw-shadow-lv3,0 8px 24px rgba(0,0,0,.36));display:flex;flex-direction:column;gap:2px}
.dsg-menuItem{display:flex;align-items:center;gap:6px;min-height:34px;padding:6px 8px;border:0;border-radius:12px;background:transparent;color:var(--dsw-alias-label-primary,#eee);font-size:13px;line-height:20px;text-align:left;cursor:pointer}
.dsg-menuItem:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.08))}
.dsg-menuItem[data-danger=true]{color:var(--dsw-alias-state-error-primary,#ec1313)}
.dsg-menuItem[data-danger=true]:hover{background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ec1313) 5%,transparent)}
.dsg-menuItemIcon{flex:none;width:16px;height:16px;display:inline-flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-tertiary,#8a8f98)}
.dsg-menuItem[data-danger=true] .dsg-menuItemIcon{color:var(--dsw-alias-state-error-primary,#ec1313)}
.dsg-menuSeparator{height:1px;margin:3px 6px;background:var(--dsw-alias-border-secondary,rgba(255,255,255,.12))}
.dsg-nameInput{width:100%;min-width:0;box-sizing:border-box;height:24px;padding:0 4px;border:0.5px solid var(--dsw-alias-border-l4,rgba(255,255,255,.22));border-radius:var(--dsw-radius-sm,4px);background:var(--dsw-alias-button-elevated-fill,rgba(255,255,255,.08));color:var(--dsw-alias-label-primary,#eee);font-size:14px;line-height:20px;outline:none}
.dsg-nameInput:focus{border-color:var(--dsw-alias-state-business-primary,#5b8bff)}
.dsg-groupRow{height:32px}
.dsg-groupCount{font-size:12px;line-height:20px;color:var(--dsw-alias-label-tertiary,#8a8f98);font-variant-numeric:tabular-nums}
.dsg-groupRow:hover .dsg-groupCount{display:none}
.dsg-groupRow.dsg-dropActive{background-color:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.08));outline:1px solid var(--dsw-alias-border-secondary,rgba(255,255,255,.18));outline-offset:-1px}
/* Group drag insert marker: a 2px rule between rows, drawn over the row edge so the
   list does not shift. The shipped session marker is scoped to .sessionRow, so the
   group row carries its own. */
.dsg-groupRow.dsg-groupDropBefore,.dsg-groupRow.dsg-groupDropAfter{position:relative}
.dsg-groupRow.dsg-groupDropBefore::before,.dsg-groupRow.dsg-groupDropAfter::after{content:'';position:absolute;z-index:1;left:4px;right:4px;height:2px;border-radius:1px;background:var(--dsw-alias-state-business-primary,#5b8bff);pointer-events:none}
.dsg-groupRow.dsg-groupDropBefore::before{top:-1px}
.dsg-groupRow.dsg-groupDropAfter::after{bottom:-1px}
.dsg-groupDraft{background-color:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.06))}
`

/** Inject the popover stylesheet once, tagged like the shipped CSS pipeline does. */
export function ensureGroupStyles(): void {
  if (typeof document === 'undefined') return
  const id = 'dsg-group-menu'
  if (document.querySelector(`style[data-plugin-css="${id}"]`) !== null) return
  const tag = document.createElement('style')
  tag.dataset.plugin = 'dsh-session-groups'
  tag.dataset.pluginCss = id
  tag.textContent = CSS_TEXT
  document.head.appendChild(tag)
}

/** The popover itself: a backdrop plus the action list. */
export function GroupMenu({ actions, position, onPick, onDismiss }: {
  readonly actions: readonly GroupMenuAction[]
  readonly position: { x: number; y: number }
  readonly onPick: (action: GroupMenuAction) => void
  readonly onDismiss: () => void
}): unknown {
  ensureGroupStyles()
  return (
    <>
      <div className="dsg-menuBackdrop" onClick={onDismiss} onContextMenu={(event: { preventDefault: () => void }) => { event.preventDefault(); onDismiss() }} />
      <div className="dsg-menu" role="menu" style={{ left: `${position.x}px`, top: `${position.y}px` }}>
        {actions.map(action => (
          <Fragment key={action.id}>
            {action.separatorBefore === true ? <div className="dsg-menuSeparator" role="separator" /> : null}
            <button
              type="button"
              role="menuitem"
              className="dsg-menuItem"
              data-danger={action.danger === true ? 'true' : 'false'}
              onClick={() => { onPick(action) }}
            >
              <span className="dsg-menuItemIcon" aria-hidden="true">
                {action.id === 'rename' ? <IconEditOutlineRegular size={14} /> : <IconTrashOutlineRegular size={14} />}
              </span>
              {action.label}
            </button>
          </Fragment>
        ))}
      </div>
    </>
  )
}

/**
 * The in-place name field.
 *
 * It occupies the row's title cell, so renaming happens where the group already is
 * instead of in a detached line or a dialog. Enter commits, Escape cancels; a rename
 * also commits on blur (clicking another row accepts the draft), while a new-group
 * draft cancels on blur so an accidental click cannot create a group the user never
 * named.
 */
export function InlineGroupNameInput({ initial, commitOnBlur = false, onCommit, onCancel }: {
  readonly initial: string
  readonly commitOnBlur?: boolean
  readonly onCommit: (name: string) => void
  readonly onCancel: () => void
}): unknown {
  ensureGroupStyles()
  const [draft, setDraft] = useState(initial)
  const composing = useRef(false)
  const settled = useRef(false)
  const finish = (name: string | null): void => {
    if (settled.current) return
    settled.current = true
    if (name === null) onCancel()
    else onCommit(name)
  }
  const commit = (): void => {
    const name = commitNameDraft(draft)
    if (name === null) finish(null)
    else finish(name)
  }
  return (
    <input
      className="dsg-nameInput"
      autoFocus
      value={draft}
      aria-label="分组名称"
      onFocus={(event: { target: { select: () => void } }) => { event.target.select() }}
      onChange={(event: { target: { value: string } }) => { setDraft(event.target.value) }}
      onCompositionStart={() => { composing.current = true }}
      onCompositionEnd={() => { composing.current = false }}
      onClick={(event: { stopPropagation: () => void }) => { event.stopPropagation() }}
      onDoubleClick={(event: { stopPropagation: () => void }) => { event.stopPropagation() }}
      onKeyDown={(event: { key: string; preventDefault: () => void; stopPropagation: () => void }) => {
        event.stopPropagation()
        if (event.key === 'Enter' && !composing.current) {
          event.preventDefault()
          commit()
        }
        if (event.key === 'Escape') {
          event.preventDefault()
          finish(null)
        }
      }}
      onBlur={() => {
        if (commitOnBlur) commit()
        else finish(null)
      }}
    />
  )
}

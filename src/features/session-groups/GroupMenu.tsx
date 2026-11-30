/**
 * Group-row popover and inline name editor.
 *
 * Deliberately a plugin-owned menu rather than a `contextMenus` registration: the
 * shipped menu service composes entries from other packages' registrations, and a
 * group is this plugin's own concept, so it must not appear in the workspace menu's
 * entry space. Styling uses the shipped design tokens only, so the popover reads like
 * the rest of the shell without depending on a hashed class map from another package.
 */

import { useState } from 'react'
import { commitNameDraft, type GroupMenuAction } from './menu.ts'

export { menuActions } from './menu.ts'
export type { GroupMenuAction } from './menu.ts'

const CSS_TEXT = `
.dsg-menuBackdrop{position:fixed;inset:0;z-index:60}
.dsg-menu{position:fixed;z-index:61;min-width:160px;padding:4px;border-radius:8px;background:var(--dsw-specific-menu-fill,rgba(44,44,46,.98));box-shadow:var(--dsw-shadow-lv3,0 8px 24px rgba(0,0,0,.36));display:flex;flex-direction:column;gap:2px}
.dsg-menuItem{display:flex;align-items:center;gap:6px;min-height:30px;padding:6px 8px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-primary,#eee);font-size:13px;line-height:20px;text-align:left;cursor:pointer}
.dsg-menuItem:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.08))}
.dsg-menuItem[data-danger=true]{color:var(--dsw-alias-label-error,#ff6b6b)}
.dsg-nameEditor{display:flex;align-items:center;gap:6px;padding:4px 8px 4px calc(var(--dsg-indent,12px) + 34px)}
.dsg-nameInput{flex:1;min-width:0;height:28px;padding:0 8px;border:1px solid var(--dsw-alias-border-secondary,rgba(255,255,255,.18));border-radius:6px;background:var(--dsw-alias-bg-secondary,rgba(255,255,255,.06));color:var(--dsw-alias-label-primary,#eee);font-size:13px}
.dsg-confirm{display:flex;align-items:center;gap:6px;padding:4px 8px 4px calc(var(--dsg-indent,12px) + 34px);font-size:12px;line-height:17px;color:var(--dsw-alias-label-secondary,rgba(255,255,255,.7))}
.dsg-confirmText{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsg-confirmDanger,.dsg-confirmCancel{height:24px;padding:0 8px;border:0;border-radius:6px;font-size:12px;cursor:pointer}
.dsg-confirmDanger{background:var(--dsw-alias-bg-error,rgba(255,107,107,.16));color:var(--dsw-alias-label-error,#ff6b6b)}
.dsg-confirmCancel{background:transparent;color:var(--dsw-alias-label-secondary,rgba(255,255,255,.7))}
.dsg-confirmCancel:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.08))}
.dsg-groupRow{height:32px}
.dsg-groupCount{font-size:12px;line-height:20px;color:var(--dsw-alias-label-tertiary,#8a8f98);font-variant-numeric:tabular-nums}
.dsg-groupRow:hover .dsg-groupCount{display:none}
.dsg-groupRow.dsg-dropActive{background-color:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.08));outline:1px solid var(--dsw-alias-border-secondary,rgba(255,255,255,.18));outline-offset:-1px}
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
          <button
            key={action.id}
            type="button"
            role="menuitem"
            className="dsg-menuItem"
            data-danger={action.danger === true ? 'true' : 'false'}
            onClick={() => { onPick(action) }}
          >
            {action.label}
          </button>
        ))}
      </div>
    </>
  )
}

/** Inline name editor: Enter commits, Escape cancels, blur cancels. */
export function GroupNameEditor({ initial, indent, onCommit, onCancel }: {
  readonly initial: string
  readonly indent: number
  readonly onCommit: (name: string) => void
  readonly onCancel: () => void
}): unknown {
  ensureGroupStyles()
  const [draft, setDraft] = useState(initial)
  return (
    <div className="dsg-nameEditor" style={{ '--dsg-indent': `${indent}px` } as Record<string, string>}>
      <input
        className="dsg-nameInput"
        autoFocus
        value={draft}
        aria-label="鍒嗙粍鍚嶇О"
        onChange={(event: { target: { value: string } }) => { setDraft(event.target.value) }}
        onKeyDown={(event: { key: string; stopPropagation: () => void; preventDefault: () => void }) => {
          event.stopPropagation()
          if (event.key === 'Enter') {
            const name = commitNameDraft(draft)
            if (name === null) onCancel()
            else onCommit(name)
          }
          if (event.key === 'Escape') { event.preventDefault(); onCancel() }
        }}
        onBlur={onCancel}
      />
    </div>
  )
}

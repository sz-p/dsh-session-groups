/**
 * Browser half of the session-groups bundle.
 *
 * Takes over the `sidebar.workspaces` region and renders one level of groups
 * under every workspace:
 *
 *   workspace -> group -> session
 *
 * "Ungrouped" and "Archived" are fixed, virtual buckets: they are derived from
 * the workspace snapshot and the archive set, so they cannot be renamed or
 * deleted by construction. Only custom groups come from the Host sidecar. A
 * session is filed into a group only when the user asks for it, so every new
 * session falls into "Ungrouped" without the plugin writing anything.
 *
 * The visual design mirrors the shipped workspace browser: same row heights and
 * indents, the same disclosure/folder swap on hover, the same resting-vs-hover
 * cluster, the shipped icon paths, and theme tokens only.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-session-groups',
  factory(require) {
    const React = require('react')
    const { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } = React
    const h = React.createElement

    const API = 'dsh-session-groups/api'
    const NAME_MAX = 40
    const INDENT_STEP = 12
    /** Rough height of a popup menu, used to keep it inside the visible area. */
    const MENU_ESTIMATE = 180
    /** Rough width of a popup menu, used for the same clamp. */
    const MENU_WIDTH = 200

    const DICT = {
      zh: {
        'section.title': '工作区',
        'group.ungrouped': '未分组',
        'group.archived': '已归档',
        'stray.title': '未关联工作区',
        'search.placeholder': '搜索会话',
        'empty.workspaces': '还没有工作区',
        'empty.sessions': '暂无会话',
        'empty.archived': '没有已归档会话',
        'state.loading': '正在加载…',
        'state.unavailable': '分组数据不可用，暂时无法归组。',
        'state.crashed': '会话分组面板渲染失败：',
        'state.retry': '重试',
        'action.newSession': '新会话',
        'action.newGroup': '新建分组',
        'action.addWorkspace': '添加工作区…',
        'action.viewOptions': '视图选项',
        'action.collapseAll': '折叠全部',
        'action.expandAll': '展开全部',
        'action.more': '更多操作',
        'menu.fork': '分叉会话',
        'menu.sessionId': '复制 Session ID',
        'menu.moveToGroup': '移动到分组…',
        'delete.workspace': '删除工作区',
        'toast.archivedNotOpenable': '已归档对话暂时无法查看，请取消归档后查看',
        'action.search': '搜索会话',
        'action.clearSearch': '清除',
        'action.rename': '重命名',
        'action.delete': '删除',
        'action.cancel': '取消',
        'action.save': '保存',
        'action.move': '移动到分组…',
        'action.archive': '归档会话',
        'action.unarchive': '取消归档',
        'action.pin': '置顶会话',
        'action.unpin': '取消置顶',
        'action.copyId': '复制会话 ID',
        'action.copied': '已复制',
        'hover.copy': '复制',
        'toast.archived': '会话已归档',
        'toast.undo': '撤销',
        'toast.copyFailed': '复制失败，请重试',
        'archive.confirm.turn': '进行中的回合',
        'archive.confirm.subagents.one': '{n} 个运行中的子智能体：{names}',
        'archive.confirm.subagents.other': '{n} 个运行中的子智能体：{names}',
        'archive.confirm.jobs.one': '{n} 个后台任务：{names}',
        'archive.confirm.jobs.other': '{n} 个后台任务：{names}',
        'archive.confirm.schedules.one': '{n} 条定时提醒：{names}',
        'archive.confirm.schedules.other': '{n} 条定时提醒：{names}',
        'archive.confirm.other.one': '{n} 项其他工作（{kind}）',
        'archive.confirm.other.other': '{n} 项其他工作（{kind}）',
        'archive.confirm.listSeparator': '、',
        'archive.confirm.pending': '正在停止并归档…',
        'archive.confirm.activity': '将被停止的工作',
        'row.pinned': '已置顶',
        'session.new': '新会话',
        'session.untitled': '未命名',
        'time.ago': '{t}前',
        'hover.created': '创建于 {time}',
        'date.ymd': '{y}年{m}月{d}日',
        'workspace.defaultName': '默认工作区',
        'status.running': '进行中',
        'status.subagentsRunning.one': '{n} 个子智能体运行中',
        'status.subagentsRunning.other': '{n} 个子智能体运行中',
        'status.warning': '等待交互',
        'status.done': '已完成',
        'status.idle': '空闲',
        'dialog.newGroupTitle': '在「{workspace}」下新建分组',
        'dialog.renameGroupTitle': '重命名分组',
        'dialog.renameSessionTitle': '重命名会话',
        'dialog.renameWorkspaceTitle': '重命名工作区',
        'dialog.moveTitle': '把「{session}」移动到',
        'dialog.deleteGroupTitle': '删除分组「{name}」？',
        'dialog.deleteGroupBody': '只清除分组关系，组内 {n} 个会话会回到「未分组」，不会被删除。',
        'dialog.archiveRunningTitle': '停止并归档此会话？',
        'dialog.archiveRunningBody':
          '“{title}”仍有正在进行的工作。归档会先停止这些工作；之后可在侧栏筛选“全部对话（显示已归档）”中恢复会话，被停止的工作不会自动继续。',
        'toast.pinFailed': '置顶失败，请稍后重试',
        'toast.unpinFailed': '取消置顶失败，请稍后重试',
        'sessions.expand': '展开其余 {n} 个会话',
        'sessions.collapse': '收起',
        'search.results.aria': '搜索结果',
        'search.pending': '正在搜索会话历史…',
        'search.noMatches': '无匹配会话',
        'search.hasMore': '仅显示前 {n} 条结果，请缩小搜索范围。',
        'search.failed': '内容检索不可用，仅按标题匹配。',
        'menu.groupBy': '分组方式',
        'menu.groupBy.workspace': '按工作区',
        'menu.groupBy.tree': '工作区树',
        'menu.groupBy.flat': '单一列表',
        'menu.orderBy': '排序方式',
        'menu.orderBy.updated': '最近更新',
        'menu.orderBy.manual': '手动',
        'menu.archivedFilter': '已归档会话',
        'menu.archivedFilter.default': '不显示',
        'menu.archivedFilter.show': '显示为分组',
        'menu.archivedFilter.only': '仅显示已归档',
        'dialog.stopAndArchive': '停止并归档',
        'dialog.deleteWorkspaceTitle': '删除工作区「{name}」？',
        'dialog.deleteWorkspaceBody': '只从工作区列表移除，文件夹与会话记录保留；其会话会显示在「未关联工作区」下。',
        'field.placeholder': '最多 40 字，同一工作区内不可重名',
        'time.now': '刚刚',
        'time.minutes': '{n}分钟',
        'time.hours': '{n}小时',
        'time.yesterday': '昨天',
        'time.days': '{n}天',
        'time.months': '{n}个月',
        'time.years': '{n}年',
        'error.nameRequired': '请填写名称',
        'error.nameTooLong': '名称最多 40 个字符',
        'error.nameReserved': '「未分组」「已归档」是默认分组，不能占用此名称',
        'error.nameTaken': '该工作区已有同名分组',
        'error.revisionConflict': '分组数据已被其他窗口修改，已刷新，请重试。',
        'error.groupNotFound': '该分组已不存在，请刷新后重试。',
        'error.workspaceRequired': '缺少工作区',
        'error.badRequest': '请求不合法。',
        'error.internal': '插件内部错误。',
        'error.generic': '操作失败：{detail}',
      },
      en: {
        'section.title': 'Workspaces',
        'group.ungrouped': 'Ungrouped',
        'group.archived': 'Archived',
        'stray.title': 'Unassigned workspace',
        'search.placeholder': 'Search sessions',
        'empty.workspaces': 'No workspaces yet',
        'empty.sessions': 'No sessions',
        'empty.archived': 'No archived sessions',
        'state.loading': 'Loading…',
        'state.unavailable': 'Group data is unavailable, so filing is disabled.',
        'state.crashed': 'The session-groups panel failed to render: ',
        'state.retry': 'Retry',
        'action.newSession': 'New session',
        'action.newGroup': 'New group',
        'action.addWorkspace': 'Add workspace…',
        'action.viewOptions': 'View options',
        'action.collapseAll': 'Collapse all',
        'action.expandAll': 'Expand all',
        'action.more': 'More actions',
        'menu.fork': 'Fork session',
        'menu.sessionId': 'Copy session ID',
        'menu.moveToGroup': 'Move to group…',
        'delete.workspace': 'Delete workspace',
        'toast.archivedNotOpenable': 'Archived sessions cannot be opened. Unarchive it to view.',
        'action.search': 'Search sessions',
        'action.clearSearch': 'Clear',
        'action.rename': 'Rename',
        'action.delete': 'Delete',
        'action.cancel': 'Cancel',
        'action.save': 'Save',
        'action.move': 'Move to group…',
        'action.archive': 'Archive',
        'action.unarchive': 'Unarchive',
        'action.pin': 'Pin session',
        'action.unpin': 'Unpin',
        'action.copyId': 'Copy session id',
        'action.copied': 'Copied',
        'hover.copy': 'Copy',
        'toast.archived': 'Session archived',
        'toast.undo': 'Undo',
        'toast.copyFailed': 'Copy failed. Try again.',
        'archive.confirm.turn': 'The turn in progress',
        'archive.confirm.subagents.one': '{n} running subagent: {names}',
        'archive.confirm.subagents.other': '{n} running subagents: {names}',
        'archive.confirm.jobs.one': '{n} background job: {names}',
        'archive.confirm.jobs.other': '{n} background jobs: {names}',
        'archive.confirm.schedules.one': '{n} scheduled reminder: {names}',
        'archive.confirm.schedules.other': '{n} scheduled reminders: {names}',
        'archive.confirm.other.one': '{n} other item of work ({kind})',
        'archive.confirm.other.other': '{n} other items of work ({kind})',
        'archive.confirm.listSeparator': ', ',
        'archive.confirm.pending': 'Stopping and archiving…',
        'archive.confirm.activity': 'Work that will be stopped',
        'row.pinned': 'Pinned',
        'session.new': 'New Session',
        'session.untitled': 'Untitled',
        'time.ago': '{t} ago',
        'hover.created': 'Created {time}',
        'date.ymd': '{y}-{m}-{d}',
        'workspace.defaultName': 'Default workspace',
        'status.running': 'Running',
        'status.subagentsRunning.one': '{n} subagent running',
        'status.subagentsRunning.other': '{n} subagents running',
        'status.warning': 'Waiting for you',
        'status.done': 'Completed',
        'status.idle': 'Idle',
        'dialog.newGroupTitle': 'New group in “{workspace}”',
        'dialog.renameGroupTitle': 'Rename group',
        'dialog.renameSessionTitle': 'Rename session',
        'dialog.renameWorkspaceTitle': 'Rename workspace',
        'dialog.moveTitle': 'Move “{session}” to',
        'dialog.deleteGroupTitle': 'Delete group “{name}”?',
        'dialog.deleteGroupBody': 'Only the grouping is cleared. Its {n} sessions return to Ungrouped and are kept.',
        'dialog.archiveRunningTitle': 'Stop and archive this session?',
        'dialog.archiveRunningBody':
          '“{title}” still has work in progress. Archiving stops it first; you can restore the session later from the “All conversations (show archived)” filter in the sidebar, and the stopped work will not resume on its own.',
        'toast.pinFailed': 'Pin failed. Try again later.',
        'toast.unpinFailed': 'Unpin failed. Try again later.',
        'sessions.expand': 'Show {n} more sessions',
        'sessions.collapse': 'Show less',
        'search.results.aria': 'Search results',
        'search.pending': 'Searching session history…',
        'search.noMatches': 'No matching sessions',
        'search.hasMore': 'Showing the first {n} results; narrow your search.',
        'search.failed': 'Content search is unavailable; matching titles only.',
        'menu.groupBy': 'Group by',
        'menu.groupBy.workspace': 'By workspace',
        'menu.groupBy.tree': 'Workspace tree',
        'menu.groupBy.flat': 'Single list',
        'menu.orderBy': 'Sort by',
        'menu.orderBy.updated': 'Last updated',
        'menu.orderBy.manual': 'Manual',
        'menu.archivedFilter': 'Archived sessions',
        'menu.archivedFilter.default': 'Hidden',
        'menu.archivedFilter.show': 'As a group',
        'menu.archivedFilter.only': 'Archived only',
        'dialog.stopAndArchive': 'Stop and archive',
        'dialog.deleteWorkspaceTitle': 'Delete workspace “{name}”?',
        'dialog.deleteWorkspaceBody': 'This removes the registration only; the folder and session logs are kept, and its sessions appear under Unassigned workspace.',
        'field.placeholder': 'Up to 40 characters, unique inside the workspace',
        'time.now': 'now',
        'time.minutes': '{n}min',
        'time.hours': '{n}h',
        'time.yesterday': 'yesterday',
        'time.days': '{n}d',
        'time.months': '{n}mo',
        'time.years': '{n}y',
        'error.nameRequired': 'A name is required',
        'error.nameTooLong': 'Names are limited to 40 characters',
        'error.nameReserved': '“Ungrouped” and “Archived” are fixed buckets; pick another name',
        'error.nameTaken': 'This workspace already has a group with that name',
        'error.revisionConflict': 'Group data changed in another window and was reloaded — please retry.',
        'error.groupNotFound': 'That group no longer exists — refresh and retry.',
        'error.workspaceRequired': 'Missing workspace',
        'error.badRequest': 'The request was rejected as invalid.',
        'error.internal': 'Internal plugin error.',
        'error.generic': 'Failed: {detail}',
      },
    }

    function language() {
      const lang = String(document.documentElement?.lang ?? '').toLowerCase()
      return lang.startsWith('en') ? 'en' : 'zh'
    }

    function t(key, vars) {
      const table = DICT[language()] ?? DICT.zh
      const text = table[key] ?? DICT.zh[key] ?? key
      if (vars === undefined) return text
      return text.replace(/\{(\w+)\}/g, (match, name) => (vars[name] === undefined ? match : String(vars[name])))
    }

    /**
     * Fonts, metrics and tokens copied from the shipped workspace browser so the
     * region keeps looking like the rest of the sidebar. Only `--dsw-*` tokens
     * are referenced; no host class name is reused.
     */
    const CSS = `
.dsg-root{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;height:100%;box-sizing:border-box;overflow-y:auto;overflow-x:hidden;scrollbar-gutter:stable;padding-right:8px;color:var(--dsw-alias-label-primary);font-size:14px;line-height:20px;position:relative}
.dsg-header{position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:flex-end;gap:4px;height:36px;box-sizing:border-box;padding-left:12px;margin:2px 0 4px;border-radius:var(--dsw-radius-md);color:var(--dsw-alias-label-tertiary);background:var(--dsw-specific-sidebar-fill);overflow:hidden;flex:none}
.dsg-headerLabel{flex:none;max-width:45%;overflow:hidden;white-space:nowrap;line-height:20px;position:relative;left:-1px;transition:max-width .18s var(--ds-ease-in-out),opacity .12s var(--ds-ease-in-out),transform .18s var(--ds-ease-in-out)}
.dsg-headerLabelHidden{max-width:0;opacity:0;visibility:hidden;transform:translate(-4px)}
.dsg-searchSlot{display:flex;align-items:center;flex:1;min-width:0;max-width:28px;margin-left:auto;transition:max-width .18s var(--ds-ease-in-out)}
.dsg-searchSlotOpen{max-width:100%}
.dsg-search{display:flex;align-items:center;width:100%;height:28px;border:.5px solid transparent;border-radius:var(--dsw-radius-sm);cursor:text;transition:height .18s var(--ds-ease-in-out),border-color .18s var(--ds-ease-in-out)}
.dsg-searchOpen{height:32px;padding-right:4px;border-color:var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md)}
.dsg-searchInput{flex:1;width:0;min-width:0;opacity:0;pointer-events:none;border:none;outline:none;background:0 0;color:var(--dsw-alias-label-primary);font-size:13px;line-height:18px;transition:opacity .12s var(--ds-ease-in-out)}
.dsg-searchInputOpen{opacity:1;pointer-events:auto;margin-left:-2px}
.dsg-searchInput::placeholder{color:var(--dsw-alias-label-tertiary)}
.dsg-headerActions{display:flex;align-items:center;gap:4px;flex:none;overflow:hidden;transition:max-width .18s var(--ds-ease-in-out),opacity .12s var(--ds-ease-in-out),transform .18s var(--ds-ease-in-out)}
.dsg-headerActionsHidden{max-width:0;opacity:0;visibility:hidden;pointer-events:none;transform:translate(4px)}
.dsg-iconButton{display:inline-flex;align-items:center;justify-content:center;flex:none;width:28px;height:28px;padding:0;border:none;border-radius:var(--dsw-radius-sm);background:0 0;color:var(--dsw-alias-label-secondary);cursor:pointer}
.dsg-iconButton:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dsg-iconButton:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-alias-state-business-primary);outline-offset:-2px}
/* The sidebar shell (ui-sidebar .scrollFade) already paints the 24px bottom fade
   over this region; the shipped browser only keeps a 16px tail so the last row clears
   it at scroll end. Drawing a second fade here stacks two gradients on the same band
   and washes out the final row, so this list deliberately has none. */
.dsg-listArea{display:flex;flex-direction:column;flex:1 1 auto;min-height:0}
.dsg-list{flex:none;padding:0 0 16px}
.dsg-section+.dsg-section{margin-top:4px}
.dsg-section>*+*{margin-top:2px}
.dsg-row{display:flex;align-items:center;box-sizing:border-box;border-radius:var(--dsw-radius-md);border-left:3px solid transparent;border-right:3px solid transparent;padding:0 8px;padding-left:calc(12px - 3px + var(--dsg-indent,0px));background-clip:padding-box;color:var(--dsw-alias-label-primary);cursor:pointer;-webkit-user-select:none;user-select:none;position:relative}
/* Insertion line with its chevron tip, as shipped. */
.dsg-dropBefore:before,.dsg-dropAfter:after{content:"";position:absolute;left:-3px;right:1px;height:12px;pointer-events:none;z-index:1;background:linear-gradient(55deg,transparent calc(50% - 1px),var(--dsw-alias-state-business-primary) calc(50% - 1px) calc(50% + 1px),transparent calc(50% + 1px)) 0 0/5px 7px no-repeat,linear-gradient(125deg,transparent calc(50% - 1px),var(--dsw-alias-state-business-primary) calc(50% - 1px) calc(50% + 1px),transparent calc(50% + 1px)) 0 5px/5px 7px no-repeat,linear-gradient(var(--dsw-alias-state-business-primary) 0 0) 4px 5px/calc(100% - 4px) 2px no-repeat}
.dsg-dropBefore:before{top:-7px}
.dsg-dropAfter:after{bottom:-7px}
.dsg-row:hover,.dsg-rowOpen{background-color:var(--dsw-alias-interactive-bg-hover)}
.dsg-rowSelected{background-color:var(--dsw-alias-interactive-bg-hover)}
.dsg-projectRow{height:34px;gap:6px}
.dsg-groupRow{height:32px;gap:6px;color:var(--dsw-alias-label-secondary)}
.dsg-sessionRow{height:32px;gap:0}
.dsg-slot{display:inline-flex;align-items:center;justify-content:center;flex:none;width:16px;height:20px;color:var(--dsw-alias-label-tertiary)}
.dsg-chevron{display:none;color:var(--dsw-alias-label-caption)}
/* Level 1 and level 2 rows behave the same: folder at rest, disclosure triangle on hover. */
.dsg-row:hover .dsg-chevron{display:inline-flex}
.dsg-row:hover .dsg-folder{display:none}
.dsg-arrow{transition:transform .15s var(--ds-ease-in-out)}
.dsg-arrowOpen{transform:rotate(90deg)}
.dsg-folderActive{color:var(--dsw-alias-state-business-primary)}
.dsg-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px;line-height:20px}
.dsg-sessionRow .dsg-title{margin:0 6px}
.dsg-meta{flex:none;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:20px}
.dsg-projectRow:hover .dsg-meta{display:none}
.dsg-rowResting{display:inline-flex;align-items:center;gap:6px;flex:none;color:var(--dsw-alias-label-tertiary)}
.dsg-time{flex:none;font-size:10px;line-height:16px;margin-right:-1px}
.dsg-pin{display:inline-flex;align-items:center;justify-content:center;flex:none;width:16px;height:20px;color:var(--dsw-alias-label-caption)}
.dsg-rowActions{display:none;align-items:center;gap:13px;flex:none}
.dsg-row:hover .dsg-rowActions,.dsg-rowOpen .dsg-rowActions{display:inline-flex}
.dsg-sessionRow:hover .dsg-rowResting,.dsg-rowOpen .dsg-rowResting{display:none}
.dsg-rowButton{display:inline-flex;align-items:center;justify-content:center;flex:none;width:24px;height:24px;margin:-4px;padding:0;border:none;border-radius:var(--dsw-radius-xs);background:0 0;color:var(--dsw-alias-label-tertiary);cursor:pointer}
.dsg-rowButton:hover{color:var(--dsw-alias-label-primary)}
.dsg-rowButton:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-alias-state-business-primary);outline-offset:-2px}
.dsg-archived .dsg-title{color:var(--dsw-alias-label-caption)}
.dsg-archived .dsg-slot{color:var(--dsw-alias-label-dimmed)}
.dsg-dot{position:relative;display:inline-block;flex:none;width:10px;height:10px;color:var(--dsw-alias-state-idle-primary)}
.dsg-dot:after{content:"";position:absolute;inset:20%;border-radius:50%;background:currentColor}
.dsg-dotDone{color:var(--dsw-alias-state-success-primary)}
.dsg-dotWarning{color:var(--dsw-alias-state-warn-primary)}
.dsg-spin{transform-origin:center;animation:dsg-spin 1.5s linear infinite;color:var(--dsw-alias-label-tertiary)}
.dsg-spinTrack{opacity:.25}
.dsg-spinArc{stroke-dasharray:12 150;animation:dsg-dash 1.5s ease-in-out infinite}
@keyframes dsg-spin{to{transform:rotate(360deg)}}
@keyframes dsg-dash{0%{stroke-dasharray:1 150;stroke-dashoffset:0}50%{stroke-dasharray:90 150;stroke-dashoffset:-35}100%{stroke-dasharray:90 150;stroke-dashoffset:-124}}
.dsg-empty{display:flex;flex-direction:column;align-items:center;gap:8px;margin-top:80px;padding:0 12px;color:var(--dsw-alias-label-tertiary);font-size:13px;line-height:20px}
.dsg-emptyIcon{color:var(--dsw-alias-label-caption);margin-bottom:4px}
.dsg-note{padding:10px 12px;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}
.dsg-notice{padding:4px 8px;color:var(--dsw-alias-state-warn-primary);font-size:12px;line-height:18px}
.dsg-banner{display:flex;align-items:center;gap:8px;margin:0 0 6px;padding:6px 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-state-warn-primary);font-size:12px;line-height:18px}
.dsg-menu{position:fixed;z-index:1100;box-sizing:border-box;display:flex;flex-direction:column;gap:0;min-width:min(144px,calc(100vw - 16px));max-width:min(360px,calc(100vw - 16px));padding:4px;border:0;border-radius:var(--dsw-radius-lg);background:var(--dsw-menu-surface-fill);-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter);backdrop-filter:var(--dsw-menu-backdrop-filter);box-shadow:var(--dsw-elevation-prominent);--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);animation:dsg-fade .15s var(--ds-ease-in-out)}
@keyframes dsg-fade{0%{opacity:0}}
/* View options uses the shipped menu's dense variant and 200px width. */
.dsg-menuView{min-width:min(200px,calc(100vw - 16px))}
.dsg-menuDense .dsg-menuItem{min-height:30px;padding-block:4px}
.dsg-menuDense .dsg-menuLabel{padding-block:3px}
.dsg-menuItem{display:flex;align-items:center;gap:6px;width:100%;box-sizing:border-box;min-height:34px;padding:6px 8px;border:none;border-radius:var(--dsw-radius-md);background:transparent;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;text-align:left;cursor:pointer}
.dsg-menuItem:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.dsg-menuItem:focus-visible{background:var(--dsw-alias-interactive-bg-hover);outline:none}
.dsg-menuItemDanger{color:var(--dsw-alias-state-error-primary)}
.dsg-menuItemDanger:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover-danger,var(--dsw-alias-interactive-bg-hover))}
.dsg-menuSeparator{height:.5px;margin:3px 8px;background:var(--dsw-alias-border-l2)}
.dsg-menuLabel{padding:6px 8px;font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary)}
/* The shipped menu keeps a 14px selection check at the trailing edge. */
.dsg-menuCheck{flex:none;width:14px;height:14px;color:var(--dsw-alias-label-primary)}
.dsg-menuItemIcon{display:inline-flex;align-items:center;justify-content:center;flex:none;width:14px;height:14px;color:var(--dsw-alias-menu-icon)}
.dsg-menuItemIcon svg{width:14px;height:14px}
.dsg-menuItemLabel{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsg-menuShortcut{flex:none;margin-inline-start:auto;color:var(--dsw-alias-label-caption);font-size:11px;line-height:16px}
/* The shipped menus reveal shortcut hints only once the keyboard is the input modality. */
html:not([data-input-modality=keyboard]) .dsg-menuShortcut{display:none}
.dsg-overlay{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:24px;background:var(--dsw-alias-bg-mask-1);-webkit-backdrop-filter:var(--dsw-mask-blur);backdrop-filter:var(--dsw-mask-blur)}
.dsg-dialog{box-sizing:border-box;position:relative;z-index:1;display:flex;flex-direction:column;gap:20px;width:min(380px,100%);max-height:100%;padding:0 0 24px;overflow:hidden;border:0;border-radius:var(--dsw-radius-panel);background:var(--dsw-alias-bg-layer-2);box-shadow:var(--dsw-elevation-prominent);animation:dsg-fade .2s var(--ds-ease-in-out)}
.dsg-dialogHeader{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:22px 14px 12px 24px}
.dsg-dialogTitle{margin:0;font-size:16px;line-height:24px;font-weight:500;color:var(--dsw-alias-label-primary)}
.dsg-dialogText{margin:0;padding:0 24px;font-size:14px;line-height:22px;color:var(--dsw-alias-label-primary)}
.dsg-dialogBody{display:flex;flex-direction:column;gap:6px;min-width:0;padding:0 24px;overflow-y:auto}
.dsg-dialogFooter{display:flex;align-items:center;justify-content:flex-end;gap:8px;padding:0 24px}
.dsg-input{box-sizing:border-box;width:100%;height:34px;padding:0 12px;border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-1));font:inherit;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-primary);outline:none}
.dsg-input:focus-visible{border-color:var(--dsw-alias-state-business-primary)}
.dsg-button{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:4px;height:36px;padding:0 14px;border:none;border-radius:var(--dsw-radius-md);background:transparent;color:var(--dsw-alias-label-primary);font-size:14px;line-height:22px;cursor:pointer;box-shadow:inset 0 0 0 .5px var(--dsw-alias-border-l3)}
.dsg-button:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dsg-button:disabled{cursor:not-allowed;opacity:.4}
.dsg-buttonPrimary{background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-state-business-primary));color:var(--dsw-alias-label-primary-foreground,#fff);box-shadow:none}
.dsg-buttonPrimary:hover{background:var(--dsw-alias-button-primary-hover,var(--dsw-alias-state-business-primary))}
.dsg-cardError{color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:18px}
.dsg-drop{outline:1.5px dashed var(--dsw-alias-state-business-primary);outline-offset:-2px}
.dsg-tooltip{position:fixed;z-index:120;display:inline-flex;align-items:center;width:max-content;box-sizing:border-box;max-width:min(50vw,calc(100vw - 24px));padding:3px 7px;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-tooltip-bg);color:var(--dsw-static-neutral-bluish-00,#fff);font-size:13px;line-height:20px;white-space:pre-line;pointer-events:none;animation:dsg-fade .15s var(--ds-ease-in-out)}
.dsg-hovercard{position:fixed;z-index:100;box-sizing:border-box;width:244px;padding:12px 16px;border-radius:var(--dsw-radius-lg);background:var(--dsw-hovercard-bg,#2C2C2E);box-shadow:var(--dsw-shadow-lv3,var(--dsw-elevation-prominent));pointer-events:none;animation:dsg-fade .15s var(--ds-ease-in-out)}
.dsg-hovercardCopy{pointer-events:auto;cursor:pointer}
.dsg-hovercardCopied{color:#fff;font-size:14px;line-height:20px;text-align:center}
/* Toast surface, bottom-centred like the shipped one. */
.dsg-toasts{position:fixed;left:50%;bottom:24px;z-index:1200;display:flex;flex-direction:column;gap:8px;align-items:center;transform:translateX(-50%);pointer-events:none}
.dsg-toast{display:flex;align-items:center;gap:12px;box-sizing:border-box;max-width:min(480px,calc(100vw - 32px));padding:8px 12px;border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-2);box-shadow:var(--dsw-elevation-prominent);color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;pointer-events:auto;animation:dsg-fade .15s var(--ds-ease-in-out)}
.dsg-toastAction{border:none;background:0 0;padding:0;cursor:pointer;color:var(--dsw-alias-link,var(--dsw-alias-state-business-primary));font-size:13px;line-height:20px}
.dsg-hoverContent{display:flex;flex-direction:column;gap:8px}
.dsg-hoverTitle{color:#fff;font-size:14px;line-height:20px;overflow-wrap:break-word}
.dsg-hoverPath{color:#cfd3d6;font-size:12px;line-height:16px;word-break:break-all}
.dsg-hoverTime{color:#cfd3d6;font-size:12px;line-height:16px}
.dsg-hoverStatus{display:flex;align-items:center;gap:8px;color:#adb2b8;font-size:12px;line-height:20px}
/* Search/loading skeleton rows, as shipped. */
.dsg-skeletonRow{display:flex;align-items:flex-start;gap:6px;box-sizing:border-box;min-height:48px;padding:6px 12px 7px}
.dsg-skeletonDot{flex:none;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-bg-skeleton);animation:dsg-skeleton 2s cubic-bezier(.36,0,.64,1) infinite}
.dsg-skeletonBars{display:flex;flex-direction:column;flex:1;gap:6px;min-width:0}
.dsg-skeletonBar{width:65%;height:16px;border-radius:var(--dsw-radius-xs);background:var(--dsw-alias-bg-skeleton);animation:dsg-skeleton 2s cubic-bezier(.36,0,.64,1) infinite}
.dsg-skeletonBarWide{width:90%;height:13px}
@keyframes dsg-skeleton{0%{opacity:1}40%{opacity:.6}80%,to{opacity:1}}
/* Overflow row that reveals the rows a group's watermark hid. */
.dsg-more{box-sizing:border-box;width:100%;height:28px;padding:0 12px 0 calc(12px + 16px + 6px + var(--dsg-indent,0px));border:none;border-radius:var(--dsw-radius-sm);background:0 0;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px;text-align:left;cursor:pointer}
.dsg-more:hover{color:var(--dsw-alias-label-secondary)}
/* Tooltip shortcut chips, as shipped. */
.dsg-tooltipKeys{display:inline-flex;align-items:center;gap:2px;margin-left:6px;color:inherit;font-size:11px;line-height:14px}
.dsg-tooltipKey{display:inline-flex;align-items:center;justify-content:center;min-width:16px;height:16px;padding:0 2px;border-radius:4px;background:var(--dsw-alias-tooltip-key-bg,#3a3a3c)}
/* Search-result rows, as shipped. */
.dsg-searchResult{box-sizing:border-box;display:flex;flex-direction:column;align-items:stretch;width:100%;min-height:48px;padding:4px 9px;border:none;border-radius:var(--dsw-radius-lg);background:0 0;color:var(--dsw-alias-label-primary);text-align:left;cursor:pointer}
.dsg-searchResult:hover,.dsg-searchResultSelected{background:var(--dsw-alias-interactive-bg-hover)}
.dsg-searchResultHeading{display:flex;align-items:center;min-width:0}
.dsg-searchResultTitle{flex:0 auto;min-width:0;margin:0 6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px;line-height:20px}
.dsg-searchResultMeta{display:flex;align-items:center;gap:6px;min-width:0;margin-left:calc(16px + 6px)}
.dsg-searchResultWorkspace{max-width:40%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:17px;color:var(--dsw-alias-label-tertiary)}
.dsg-searchResultSnippet{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:17px;color:var(--dsw-alias-label-secondary)}
.dsg-searchStatus{padding:10px 12px;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}
/* Title fade masks while the hover marquee runs, as shipped. */
.dsg-sessionRow:hover .dsg-title{text-overflow:clip}
.dsg-archiveActivity{margin:0 0 8px;padding-left:18px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px}
.dsg-dialogPending{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}
.dsg-sessionRow .dsg-title[data-scrolled]{mask-image:linear-gradient(90deg,#0000,#000 12px)}
.dsg-sessionRow .dsg-title[data-clipped]{mask-image:linear-gradient(270deg,#0000,#000 12px)}
.dsg-sessionRow .dsg-title[data-scrolled][data-clipped]{mask-image:linear-gradient(90deg,#0000,#000 12px calc(100% - 12px),#0000)}
@media (prefers-reduced-motion:reduce){.dsg-arrow,.dsg-searchSlot,.dsg-search,.dsg-searchInput,.dsg-headerLabel,.dsg-menu{transition:none;animation:none}.dsg-spin,.dsg-spinArc{animation:none}}
@media (pointer:coarse){.dsg-searchInput{font-size:16px}}
`

    /** Host-identical icon geometry; viewBox and stroke/fill come from the shipped icon. */
    function svg(size, children, className, viewBox) {
      return h(
        'svg',
        {
          className,
          width: size,
          height: size,
          viewBox: viewBox ?? '0 0 16 16',
          fill: 'none',
          strokeWidth: 1,
          'aria-hidden': true,
        },
        children,
      )
    }

    const STROKE = { stroke: 'currentColor', fill: 'none' }
    const FILL = { fill: 'currentColor', stroke: 'none' }

    /** `IconFolderOpenRegular` when expanded, `IconFolderCloseRegular` when collapsed. */
    function IconFolder({ open, className }) {
      if (open === true) {
        return svg(16, [
          h('path', {
            key: 'a',
            fill: 'currentColor',
            opacity: 0.16,
            d: 'M2.55912 7.93683C2.67584 7.49906 3.0723 7.19446 3.52536 7.19446H13.6491C14.3061 7.19446 14.7846 7.81725 14.6153 8.45209L13.4411 12.856C13.3244 13.2938 12.9279 13.5984 12.4748 13.5984H2.35113C1.69411 13.5984 1.21562 12.9756 1.38489 12.3407L2.55912 7.93683Z',
          }),
          h('path', {
            key: 'b',
            fill: 'currentColor',
            d: 'M13.6491 6.69446C14.6346 6.69453 15.3522 7.62895 15.0983 8.58118L13.9245 12.9845C13.7494 13.6412 13.1539 14.0988 12.4743 14.0988H2.35126C1.36574 14.0988 0.648153 13.1643 0.902044 12.212L2.07587 7.80774C2.25102 7.15128 2.84567 6.69455 3.52509 6.69446H13.6491ZM3.52509 7.69446C3.29865 7.69455 3.10004 7.84674 3.04169 8.06555L1.86786 12.4698C1.78345 12.7872 2.02285 13.0988 2.35126 13.0988H12.4743C12.7007 13.0988 12.8992 12.9463 12.9577 12.7277L14.1325 8.32336C14.2171 8.00598 13.9776 7.69453 13.6491 7.69446H3.52509Z',
          }),
          h('path', {
            key: 'c',
            fill: 'currentColor',
            d: 'M4.7666 1.90137C5.13227 1.90144 5.48571 2.03525 5.75977 2.27734L7.27246 3.61328C7.36379 3.69382 7.48174 3.73828 7.60352 3.73828H12.3994C13.2276 3.73841 13.8993 4.41005 13.8994 5.23828V6.7168C13.8183 6.70327 13.735 6.69436 13.6494 6.69434H12.8994V5.23828C12.8993 4.96233 12.6754 4.73841 12.3994 4.73828H7.60352C7.23781 4.73828 6.88446 4.60438 6.61035 4.3623L5.09766 3.02637C5.00636 2.94576 4.88838 2.90144 4.7666 2.90137H2.0498C1.77366 2.90137 1.5498 3.12523 1.5498 3.40137V9.78223L0.902344 12.2119C0.648452 13.1642 1.36604 14.0986 2.35156 14.0986H2.0498C1.2214 14.0986 0.549838 13.427 0.549805 12.5986V3.40137C0.549805 2.57294 1.22138 1.90137 2.0498 1.90137H4.7666Z',
          }),
        ], className)
      }
      return svg(16, [
        h('path', { key: 'a', ...STROKE, d: 'M1.50439 3.11059C1.50439 2.55831 1.95211 2.1106 2.50439 2.1106H5.43389C5.67773 2.1106 5.91318 2.19969 6.09593 2.36113L7.71649 3.79265C7.89924 3.95409 8.1347 4.04319 8.3785 4.04319H13.4958C14.0481 4.04319 14.4958 4.4909 14.4958 5.04319V12.8894C14.4958 13.4417 14.0481 13.8894 13.4958 13.8894H2.50439C1.95211 13.8894 1.50439 13.4417 1.50439 12.8894V4.04319V3.11059Z' }),
        h('path', { key: 'b', ...STROKE, d: 'M3.63501 7.66614H12.3647' }),
      ], className)
    }

    /** `IconEditOutlineRegular` — the shipped rename icon. */
    function IconEdit({ size = 14, className }) {
      return svg(size, [
        h('path', { key: 'a', fill: 'currentColor', d: 'M8.85596 2.69971H4.19971C3.37141 2.69971 2.69992 3.37146 2.69971 4.19971V11.8003C2.69992 12.6285 3.37141 13.3003 4.19971 13.3003H11.8003C12.6283 13.2999 13.3001 12.6283 13.3003 11.8003V7.89893H14.3003V11.8003C14.3001 13.1806 13.1806 14.2999 11.8003 14.3003H4.19971C2.81913 14.3003 1.69992 13.1808 1.69971 11.8003V4.19971C1.69992 2.81918 2.81913 1.69971 4.19971 1.69971H8.85596V2.69971Z' }),
        h('path', { key: 'b', ...STROKE, d: 'M7.7849 8.23878L13.888 2.13574' }),
      ], className)
    }

    /** `IconTrashOutlineRegular` — the shipped delete icon. */
    function IconTrash({ size = 14, className }) {
      return svg(size, [
        h('path', { key: 'a', ...STROKE, d: 'M1.28149 3.88831H14.7187' }),
        h('path', { key: 'b', ...STROKE, d: 'M5.41602 3.88833V2.47962C5.41602 2.29282 5.52492 2.11366 5.71876 1.98157C5.9126 1.84948 6.17551 1.77527 6.44964 1.77527H9.55053C9.82466 1.77527 10.0876 1.84948 10.2814 1.98157C10.4753 2.11366 10.5842 2.29282 10.5842 2.47962V3.88833' }),
        h('path', { key: 'c', ...STROKE, d: 'M2.57349 3.88831L3.19366 13.2943C3.21937 13.5502 3.33952 13.7872 3.53065 13.9593C3.72178 14.1313 3.97016 14.2259 4.22729 14.2246H11.7728C12.0299 14.2259 12.2783 14.1313 12.4694 13.9593C12.6605 13.7872 12.7807 13.5502 12.8064 13.2943L13.4266 3.88831' }),
        h('path', { key: 'd', ...STROKE, d: 'M6.44946 6.98926V11.1238' }),
        h('path', { key: 'e', ...STROKE, d: 'M9.55054 6.98926V11.1238' }),
      ], className)
    }

    /** `IconBranchOutlineRegular` — the shipped fork icon. */
    function IconBranch({ size = 14, className }) {
      return svg(size, [
        h('path', { key: 'a', ...STROKE, d: 'M1.01503 8.0001L5.6964 8.0001C6.41913 8.0001 6.78049 8.0001 7.12115 7.91951C7.4232 7.84804 7.71233 7.73014 7.97821 7.57C8.27809 7.38939 8.5364 7.13669 9.05303 6.63129L11.3281 4.40564' }),
        h('path', { key: 'b', ...STROKE, d: 'M1.01221 7.9999L5.6964 7.9999C6.41913 7.9999 6.78049 7.9999 7.12115 8.08049C7.4232 8.15196 7.71233 8.26986 7.97821 8.43C8.27809 8.61061 8.5364 8.86331 9.05303 9.36871L11.3281 11.5944' }),
        h('circle', { key: 'c', ...STROKE, cx: 12.4502, cy: 3.3079, r: 1.56962 }),
        h('circle', { key: 'd', ...STROKE, cx: 12.4502, cy: 12.6921, r: 1.56962 }),
      ], className)
    }

    /** `IconCopyOutlineRegular` — the shipped "copy session id" icon. */
    function IconCopy({ size = 14, className }) {
      return svg(size, [
        h('rect', { key: 'a', ...STROKE, x: 1.52075, y: 4.07373, width: 10.3932, height: 10.3932, rx: 2 }),
        h('path', { key: 'b', fill: 'currentColor', d: 'M11.9792 1.53296C13.36 1.53296 14.4792 2.65225 14.4792 4.03296V9.42847C14.4792 10.3756 13.9521 11.1987 13.1755 11.6228V10.3298C13.3652 10.0787 13.4792 9.7674 13.4792 9.42847V4.03296C13.4792 3.20453 12.8077 2.53296 11.9792 2.53296H6.58374C6.27966 2.53301 5.99684 2.6235 5.7605 2.77905H4.42358C4.85652 2.03463 5.66056 1.53304 6.58374 1.53296H11.9792Z' }),
      ], className)
    }

    /** `IconNewChatOutlineRegular` — the shipped row button for "new session". */
    function IconNewChat({ size = 16, className }) {
      return svg(size, [
        h('path', { key: 'a', ...STROKE, d: 'M2.37091 11.2501C1.58745 9.89288 1.32067 8.29835 1.61969 6.76006C1.91872 5.22177 2.76342 3.8433 3.99826 2.87846C5.2331 1.91362 6.77494 1.42737 8.33988 1.50925C9.90482 1.59113 11.3875 2.23562 12.5149 3.32406C13.6425 4.41269 14.3387 5.87206 14.4754 7.4334C14.612 8.99474 14.18 10.5529 13.2587 11.8209C12.3375 13.0888 10.9891 13.9813 9.46194 14.3337C8.18691 14.628 6.85895 14.5294 5.64989 14.0605C5.1712 13.8748 4.76962 13.4932 4.26534 13.3967C3.67413 13.2835 2.95257 13.5598 2.03794 14.3337' }),
        h('path', { key: 'b', ...STROKE, d: 'M8 5V11' }),
        h('path', { key: 'c', ...STROKE, d: 'M5 8H11' }),
      ], className)
    }

    /** `IconProjectAddOutlineRegular` — the shipped header button for "add workspace". */
    function IconProjectAdd({ size = 16, className }) {
      return svg(size, [
        h('path', { key: 'a', fill: 'currentColor', d: 'M5.54492 2.06738C5.91034 2.06754 6.26318 2.20149 6.53711 2.44336L7.94043 3.68164V4.7998C7.71462 4.74105 7.50367 4.63139 7.32617 4.47461L5.87598 3.19238C5.78477 3.11185 5.66658 3.06754 5.54492 3.06738H2.94922C2.67322 3.06738 2.44946 3.29145 2.44922 3.56738V12.4326C2.44927 12.7087 2.67311 12.9326 2.94922 12.9326H12.9326C13.2086 12.9325 13.4326 12.7086 13.4326 12.4326V8.53613H14.4326V12.4326C14.4326 13.2609 13.7609 13.9325 12.9326 13.9326H2.94922C2.12083 13.9326 1.44927 13.261 1.44922 12.4326V3.56738C1.44946 2.73916 2.12094 2.06738 2.94922 2.06738H5.54492Z' }),
        h('path', { key: 'b', ...STROKE, d: 'M9.75977 4.50208H14.5509' }),
        h('path', { key: 'c', ...STROKE, d: 'M12.1492 6.89758L12.1492 2.10642' }),
      ], className)
    }

    /** `IconUnarchiveOutlineRegular` — 20×20 viewBox in the shipped icon set. */
    function IconUnarchive({ size = 20, className }) {
      return svg(size, [
        h('path', {
          key: 'a',
          fill: 'currentColor',
          fillRule: 'evenodd',
          clipRule: 'evenodd',
          d: 'M15.8659 2.05975C17.2603 2.05995 18.3913 3.19096 18.3914 4.58527V5.4874C18.3914 6.02747 18.2192 6.52672 17.9303 6.93735C17.9336 6.96524 17.9388 6.99318 17.9388 7.02195V12.8884C17.9388 13.6345 17.9395 14.2379 17.8996 14.7254C17.8642 15.1593 17.7936 15.5499 17.6373 15.9141L17.5654 16.0685C17.278 16.6328 16.8405 17.1046 16.3038 17.434L16.0679 17.5661C15.66 17.7739 15.2196 17.8598 14.7237 17.9003C14.2362 17.9401 13.6327 17.9405 12.8867 17.9405H7.11122C6.36511 17.9405 5.76171 17.9401 5.27418 17.9003C4.84051 17.8649 4.44949 17.7952 4.08545 17.6391L3.93104 17.5661C3.36673 17.2785 2.89392 16.8414 2.56465 16.3044L2.43245 16.0685C2.22473 15.6608 2.13878 15.2211 2.09825 14.7254C2.05841 14.2379 2.05912 13.6345 2.05912 12.8884V7.02195C2.05912 6.99284 2.06422 6.96449 2.06758 6.93629C1.77931 6.52592 1.60858 6.02687 1.60858 5.4874V4.58527C1.60876 3.19084 2.73962 2.05975 4.1341 2.05975H15.8659ZM16.4984 7.92936C16.296 7.98169 16.0847 8.01288 15.8659 8.01291H4.1341C3.91478 8.01291 3.70246 7.98194 3.49955 7.92936V12.8884C3.49955 13.6582 3.50053 14.1927 3.53445 14.608C3.56769 15.0146 3.62923 15.244 3.71635 15.415L3.7925 15.5514C3.98339 15.8627 4.25749 16.1165 4.58464 16.2833L4.72529 16.3435C4.88095 16.3993 5.08638 16.4402 5.39158 16.4651C5.80685 16.4991 6.34138 16.5001 7.11122 16.5001H12.8867C13.6564 16.5001 14.1911 16.499 14.6063 16.4651C15.0128 16.432 15.2423 16.3703 15.4133 16.2833L15.5508 16.2061C15.8618 16.0152 16.116 15.7419 16.2827 15.415L16.3429 15.2732C16.3985 15.1177 16.4396 14.9128 16.4645 14.608C16.4985 14.1927 16.4984 13.6583 16.4984 12.8884V7.92936ZM4.1341 3.50019C3.53511 3.50019 3.0492 3.98631 3.04902 4.58527V5.4874C3.04902 6.08649 3.535 6.57248 4.1341 6.57248H15.8659C16.4648 6.57228 16.951 6.08638 16.951 5.4874V4.58527C16.9509 3.98644 16.4647 3.50038 15.8659 3.50019H4.1341Z',
        }),
        h('path', { key: 'b', ...STROKE, strokeLinecap: 'round', strokeLinejoin: 'round', d: 'M10 14.1V10.1M7.85 12.05L10 9.9L12.15 12.05' }),
      ], className, '0 0 20 20')
    }

    function IconTriangle({ open, className }) {
      return svg(14, [
        h('path', {
          key: 'a',
          ...FILL,
          d: 'M5.5 4.5C5.5 4.40714 5.52586 4.31612 5.57467 4.23713C5.62349 4.15815 5.69334 4.09431 5.77639 4.05279C5.85945 4.01126 5.95242 3.99368 6.0449 4.00202C6.13738 4.01036 6.22572 4.04429 6.3 4.1L10.967 7.6C11.0291 7.64657 11.0795 7.70697 11.1142 7.77639C11.1489 7.84582 11.167 7.92238 11.167 8C11.167 8.07762 11.1489 8.15418 11.1142 8.22361C11.0795 8.29303 11.0291 8.35343 10.967 8.4L6.3 11.9C6.22572 11.9557 6.13738 11.9896 6.0449 11.998C5.95242 12.0063 5.85945 11.9887 5.77639 11.9472C5.69334 11.9057 5.62349 11.8419 5.57467 11.7629C5.52586 11.6839 5.5 11.5929 5.5 11.5V4.5Z',
        }),
      ], `dsg-arrow${open === true ? ' dsg-arrowOpen' : ''}${className === undefined ? '' : ` ${className}`}`)
    }

    function IconEllipsis({ className }) {
      return svg(16, [
        h('path', { key: 'a', ...FILL, d: 'M3 9C3.55228 9 4 8.55228 4 8C4 7.44772 3.55228 7 3 7C2.44772 7 2 7.44772 2 8C2 8.55228 2.44772 9 3 9Z' }),
        h('path', { key: 'b', ...FILL, d: 'M8 9C8.55228 9 9 8.55228 9 8C9 7.44772 8.55228 7 8 7C7.44772 7 7 7.44772 7 8C7 8.55228 7.44772 9 8 9Z' }),
        h('path', { key: 'c', ...FILL, d: 'M13 9C13.5523 9 14 8.55228 14 8C14 7.44772 13.5523 7 13 7C12.4477 7 12 7.44772 12 8C12 8.55228 12.4477 9 13 9Z' }),
      ], className)
    }

    function IconSearch({ className }) {
      return svg(14, [
        h('path', { key: 'a', ...STROKE, d: 'M6.58727 11.8586C9.55061 11.8586 11.9529 9.45637 11.9529 6.49304C11.9529 3.5297 9.55061 1.12744 6.58727 1.12744C3.62394 1.12744 1.22168 3.5297 1.22168 6.49304C1.22168 9.45637 3.62394 11.8586 6.58727 11.8586Z' }),
        h('path', { key: 'b', ...STROKE, d: 'M10.2991 10.3933L14.7783 14.8725' }),
      ], className)
    }

    function IconClose({ className }) {
      return svg(14, [
        h('path', { key: 'a', ...STROKE, d: 'M3.5 3.5L12.5 12.5' }),
        h('path', { key: 'b', ...STROKE, d: 'M12.5 3.5L3.5 12.5' }),
      ], className)
    }

    function IconArchive({ size = 20, className }) {
      return svg(size, [
        h('path', { key: 'a', ...STROKE, d: 'M13.5 2.5H2.5C1.94772 2.5 1.5 2.94772 1.5 3.5V4.5C1.5 5.05228 1.94772 5.5 2.5 5.5H13.5C14.0523 5.5 14.5 5.05228 14.5 4.5V3.5C14.5 2.94772 14.0523 2.5 13.5 2.5Z' }),
        h('path', { key: 'b', ...STROKE, d: 'M2.5 5.5V13.5C2.5 13.7652 2.60536 14.0196 2.79289 14.2071C2.98043 14.3946 3.23478 14.5 3.5 14.5H12.5C12.7652 14.5 13.0196 14.3946 13.2071 14.2071C13.3946 14.0196 13.5 13.7652 13.5 13.5V5.5' }),
        h('path', { key: 'c', ...STROKE, d: 'M6.5 9.5H9.5' }),
      ], className)
    }

    /** `IconPinFillRegular` when pinned, `IconPinOutlineRegular` otherwise. */
    function IconPin({ filled, size = 14, className }) {
      const head = filled === true ? { fill: 'currentColor', stroke: 'currentColor', strokeLinejoin: 'round' } : { ...STROKE, strokeLinejoin: 'round' }
      return svg(size, [
        h('path', { key: 'a', ...head, d: 'M9.96976 1.70572L13.1554 3.93629L10.9019 8.12317L11.5158 11.605L10.7192 12.7427L2.52767 7.00693L3.3243 5.86922L6.80612 5.25528L9.96976 1.70572Z' }),
        h('path', { key: 'b', fill: 'currentColor', d: 'M6.05285 9.47511C6.27284 9.16094 6.70586 9.08458 7.02003 9.30457C7.3342 9.52455 7.41055 9.95757 7.19057 10.2717L3.98587 14.4708L3.21223 13.9291L6.05285 9.47511Z' }),
      ], className)
    }

    function IconSliders({ className }) {
      return svg(16, [
        h('path', { key: 'a', ...STROKE, d: 'M2.3 5H8.15' }),
        h('path', { key: 'b', ...STROKE, d: 'M12.05 5H13.7' }),
        h('circle', { key: 'c', ...STROKE, cx: 9.95, cy: 5, r: 1.45 }),
        h('path', { key: 'd', ...STROKE, d: 'M2.3 11H3.95' }),
        h('path', { key: 'e', ...STROKE, d: 'M7.85 11H13.7' }),
        h('circle', { key: 'f', ...STROKE, cx: 5.75, cy: 11, r: 1.45 }),
      ], className)
    }

    /** `IconWorkspaceTreeOutlineRegular` — the shipped "workspace tree" group mode. */
    function IconWorkspaceTree({ size = 14, className }) {
      return svg(size, [
        h('path', {
          key: 'a',
          ...STROKE,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          d: 'M14 12.05c0 .8-.65 1.45-1.46 1.45H3.46C2.65 13.5 2 12.85 2 12.05v-8.1c0-.8.65-1.45 1.46-1.45h2.4c.49 0 .94.24 1.21.65l.5.73c.27.4.73.65 1.21.65h3.76c.8 0 1.46.65 1.46 1.45v6.02Z',
        }),
        h('path', { key: 'b', ...STROKE, strokeLinecap: 'round', strokeLinejoin: 'round', d: 'M8.7 8.1v3M11.2 8.1v3' }),
      ], className)
    }

    /** `IconFlatListOutlineRegular` — the shipped "single list" group mode. */
    function IconFlatList({ size = 14, className }) {
      return svg(size, [
        h('path', { key: 'a', ...STROKE, strokeLinecap: 'round', d: 'M6 3.5h7.5M6 8h7.5M6 12.5h7.5' }),
        h('path', { key: 'b', ...STROKE, strokeLinecap: 'round', d: 'M2.6 3.5h.01M2.6 8h.01M2.6 12.5h.01' }),
      ], className)
    }

    /** `IconChevronsUpDownOutlineRegular` — the shipped "manual order" icon. */
    function IconChevrons({ size = 14, className }) {
      return svg(size, [
        h('path', { key: 'a', ...STROKE, strokeLinecap: 'round', strokeLinejoin: 'round', d: 'm5.1 6 2.9-2.9L10.9 6' }),
        h('path', { key: 'b', ...STROKE, strokeLinecap: 'round', strokeLinejoin: 'round', d: 'm5.1 10 2.9 2.9 2.9-2.9' }),
      ], className)
    }

    /** `IconClockOutlineRegular` — the shipped "recently updated" icon. */
    function IconClock({ size = 14, className }) {
      return svg(size, [
        h('path', { key: 'a', ...STROKE, d: 'M8 14C11.3137 14 14 11.3137 14 8C14 4.68629 11.3137 2 8 2C4.68629 2 2 4.68629 2 8C2 11.3137 4.68629 14 8 14Z' }),
        h('path', { key: 'b', ...STROKE, d: 'M8 4.31V8.46L11 10.08' }),
      ], className)
    }

    /** `IconQueueOutlineRegular` — the shipped "show archived as a group" icon. */
    function IconQueue({ size = 14, className }) {
      return svg(size, [
        h('path', { key: 'a', ...STROKE, d: 'M5 6.75H11' }),
        h('path', { key: 'b', ...STROKE, d: 'M5 9H8' }),
        h('path', {
          key: 'c',
          ...STROKE,
          d: 'M2.37067 11.2497C1.5872 9.89252 1.32042 8.29798 1.61945 6.7597C1.91847 5.22141 2.76317 3.84293 3.99801 2.87809C5.23285 1.91325 6.7747 1.427 8.33964 1.50888C9.90458 1.59076 11.3873 2.23526 12.5147 3.32369C13.6422 4.41232 14.3384 5.8717 14.4751 7.43304C14.6118 8.99438 14.1797 10.5525 13.2585 11.8205C12.3372 13.0885 10.9889 13.9809 9.4617 14.3334C8.18666 14.6277 6.8587 14.529 5.64964 14.0601C5.17095 13.8745 4.76937 13.4929 4.26509 13.3963C3.67389 13.2832 2.95232 13.5595 2.0377 14.3334',
        }),
      ], className)
    }

    /** `IconArchiveCheckOutlineRegular` — the shipped "archived only" icon. */
    function IconArchiveCheck({ size = 14, className }) {
      return svg(size, [
        h('rect', { key: 'a', ...STROKE, strokeLinecap: 'round', strokeLinejoin: 'round', x: 1.9, y: 2.1, width: 12.2, height: 3.4, rx: 1.1 }),
        h('path', {
          key: 'b',
          ...STROKE,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          d: 'M2.95 5.7v4.8a2.9 2.9 0 0 0 2.9 2.9h4.3a2.9 2.9 0 0 0 2.9-2.9V5.7',
        }),
        h('path', { key: 'c', ...STROKE, strokeLinecap: 'round', strokeLinejoin: 'round', d: 'm6 9.35 1.4 1.4 2.6-2.6' }),
      ], className)
    }

    /** `IconArchiveOffOutlineRegular` — the shipped "hide archived" icon. */
    function IconArchiveOff({ size = 14, className }) {
      return svg(size, [
        h('mask', { key: 'm', id: 'dsg-icon-archive-off-mask', maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: 16, height: 16 },
          h('rect', { x: 0, y: 0, width: 16, height: 16, fill: '#fff', stroke: 'none' }),
          h('path', { d: 'm2.2 1.3 11.6 12.8', stroke: '#000', strokeWidth: 4 }),
        ),
        h('g', { key: 'g', mask: 'url(#dsg-icon-archive-off-mask)' },
          h('rect', { ...STROKE, strokeLinecap: 'round', strokeLinejoin: 'round', x: 1.9, y: 2.1, width: 12.2, height: 3.4, rx: 1.1 }),
          h('path', { ...STROKE, strokeLinecap: 'round', strokeLinejoin: 'round', d: 'M2.95 5.7v4.8a2.9 2.9 0 0 0 2.9 2.9h4.3a2.9 2.9 0 0 0 2.9-2.9V5.7' }),
        ),
        h('path', { key: 's', ...STROKE, strokeLinecap: 'round', strokeLinejoin: 'round', d: 'm2.2 1.3 11.6 12.8' }),
      ], className)
    }

    /** `IconCheckOutlineRegular` — the shipped selection check. */
    function IconCheck({ size = 14, className }) {
      return svg(size, [
        h('path', {
          key: 'a',
          stroke: 'currentColor',
          fill: 'none',
          strokeWidth: 1,
          d: 'M2.25 8.5L5.49732 11.7473C5.90519 12.1552 6.57263 12.1344 6.95426 11.7018L13.75 4',
        }),
      ], className)
    }

    /** Spinner used for the running state, matching the host's StateDot. */
    function Spinner() {
      return h(
        'svg',
        { className: 'dsg-spin', width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true },
        h('circle', { className: 'dsg-spinTrack', cx: 12, cy: 12, r: 9, stroke: 'currentColor', strokeWidth: 2, fill: 'none' }),
        h('circle', { className: 'dsg-spinArc', cx: 12, cy: 12, r: 9, stroke: 'currentColor', strokeWidth: 2, fill: 'none', strokeLinecap: 'round' }),
      )
    }

    /** @returns the host's state name for a session status row. */
    function statusState(status) {
      if (status === undefined || status === null) return 'idle'
      if (status.pendingInteraction !== undefined && status.pendingInteraction !== null) return 'warning'
      if (status.running === true) return 'running'
      if (status.completionUnread === true) return 'done'
      return 'idle'
    }

    function StatusSlot({ state }) {
      if (state === 'running') return h('span', { className: 'dsg-slot' }, h(Spinner))
      const color = state === 'warning' ? ' dsg-dotWarning' : state === 'done' ? ' dsg-dotDone' : ''
      return h('span', { className: 'dsg-slot' }, h('span', { className: `dsg-dot${color}` }))
    }

    /** Loading placeholder row, as shipped. */
    function SkeletonRow() {
      return h(
        'div',
        { className: 'dsg-skeletonRow' },
        h('span', { className: 'dsg-skeletonDot' }),
        h(
          'span',
          { className: 'dsg-skeletonBars' },
          h('span', { className: 'dsg-skeletonBar' }),
          h('span', { className: 'dsg-skeletonBar dsg-skeletonBarWide' }),
        ),
      )
    }

    function titleOf(row) {
      // Shipped wording: a fresh session is `session.new`, an untitled one `session.untitled`.
      if (row.blank === true) return t('session.new')
      if (typeof row.title === 'string' && row.title.trim().length > 0) return row.title
      if (typeof row.displayTitle === 'string' && row.displayTitle.trim().length > 0) return row.displayTitle
      return t('session.untitled')
    }

    /** The shipped rule: the stored default title is shown through the dictionary. */
    function workspaceTitle(workspace) {
      const raw = typeof workspace.title === 'string' && workspace.title.length > 0 ? workspace.title : workspace.path
      return raw === 'default-workspace' ? t('workspace.defaultName') : raw
    }

    /** Relative time label mirroring the shipped `time.*` keys. */
    function relativeTime(value) {
      if (typeof value !== 'number' || value <= 0) return ''
      const diff = Date.now() - value
      const minute = 60000
      const hour = 60 * minute
      const day = 24 * hour
      if (diff < minute) return t('time.now')
      if (diff < hour) return t('time.minutes', { n: Math.floor(diff / minute) })
      if (diff < day) return t('time.hours', { n: Math.floor(diff / hour) })
      if (diff < 30 * day) return t('time.days', { n: Math.floor(diff / day) })
      if (diff < 365 * day) return t('time.months', { n: Math.floor(diff / (30 * day)) })
      return t('time.years', { n: Math.floor(diff / (365 * day)) })
    }

    /** Hover-card variant of the relative label: distances wrap in the ago template. */
    function hoverRelativeTime(value) {
      if (typeof value !== 'number' || value <= 0) return ''
      const diff = Date.now() - value
      const minute = 60000
      const hour = 60 * minute
      const day = 24 * hour
      if (diff < minute) return t('time.now')
      if (diff < hour) return t('time.ago', { t: t('time.minutes', { n: Math.floor(diff / minute) }) })
      if (diff < day) return t('time.ago', { t: t('time.hours', { n: Math.floor(diff / hour) }) })
      if (diff < 30 * day) return t('time.ago', { t: t('time.days', { n: Math.floor(diff / day) }) })
      if (diff < 365 * day) return t('time.ago', { t: t('time.months', { n: Math.floor(diff / (30 * day)) }) })
      return t('time.ago', { t: t('time.years', { n: Math.floor(diff / (365 * day)) }) })
    }

    /** Absolute creation time through the dictionary's date template, like the shipped card. */
    function createdLabel(value) {
      if (typeof value !== 'number' && typeof value !== 'string') return ''
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return ''
      const pad = (part) => String(part).padStart(2, '0')
      const ymd = t('date.ymd', { y: date.getFullYear(), m: date.getMonth() + 1, d: date.getDate() })
      return t('hover.created', { time: `${ymd} ${pad(date.getHours())}:${pad(date.getMinutes())}` })
    }

    /** Abbreviate the user's home prefix, like the shipped hover card. */
    function abbreviatePath(path) {
      if (typeof path !== 'string' || path.length === 0) return ''
      return path
        .replace(/^[A-Za-z]:\\Users\\[^\\]+/i, '~')
        .replace(/^\/home\/[^/]+/, '~')
        .replace(/^\/Users\/[^/]+/, '~')
    }

    /** Key tokens of a shipped command's shortcut, for menus and tooltips. */
    function shortcutKeys(commandId) {
      const mac = document.documentElement?.dataset?.platform === 'darwin'
      const primary = mac ? '⌘' : 'Ctrl'
      const alt = mac ? '⌥' : 'Alt'
      const shift = mac ? '⇧' : 'Shift'
      if (commandId === 'session.rename') return [primary, alt, 'G']
      if (commandId === 'session.fork') return [primary, alt, 'F']
      if (commandId === 'session.archive') return [primary, shift, 'A']
      if (commandId === 'session.new') return [primary, 'N']
      if (commandId === 'session.search') return [primary, 'K']
      if (commandId === 'workspace.add') return [primary, 'O']
      return []
    }

    /** Platform label for a shipped command's shortcut, as the menus show it. */
    function shortcutLabel(commandId) {
      const keys = shortcutKeys(commandId)
      if (keys.length === 0) return undefined
      const mac = document.documentElement?.dataset?.platform === 'darwin'
      return mac ? keys.join('') : keys.join('+')
    }

    /** Running children of one session, as the shipped row counts them. */
    function runningChildren(list, parentId, statusOf) {
      const catalog = list?.projectionsBySession?.[parentId]?.values?.subagentCatalog
      if (!Array.isArray(catalog)) return 0
      let count = 0
      for (const child of catalog) {
        const status = statusOf(child.id)
        if ((status?.running ?? list?.byId?.[child.id]?.running) === true) count += 1
      }
      return count
    }

    /** Non-blank rows a group shows while nothing raises its watermark, as shipped. */
    const SESSION_WATERMARK_BASE = 5
    /** Highest watermark attention-bearing sessions raise automatically. */
    const SESSION_WATERMARK_AUTO_MAX = 50

    /** Overflow at or below this many px never triggers the title marquee. */
    const MIN_TITLE_REVEAL_PX = 8
    /** Marqueed title speed, in CSS px per millisecond, as shipped. */
    const TITLE_MARQUEE_PX_PER_MS = 0.03

    /** Place one title's scroll position and publish the shipped fade-mask hooks. */
    function placeTitle(element, left, range) {
      if (typeof element.scrollTo === 'function') element.scrollTo({ left, behavior: 'instant' })
      else element.scrollLeft = left
      if (left > 0) element.dataset.scrolled = ''
      else delete element.dataset.scrolled
      if (left < range) element.dataset.clipped = ''
      else delete element.dataset.clipped
    }

    /** Return one title to its resting state: scrolled to the start, both masks off. */
    function restTitle(element) {
      if (typeof element.scrollTo === 'function') element.scrollTo({ left: 0, behavior: 'instant' })
      else element.scrollLeft = 0
      delete element.dataset.scrolled
      delete element.dataset.clipped
    }

    /** One line of the archive dialog's "work that will be stopped" list, as shipped. */
    function activityLine(entry, translate) {
      const items = Array.isArray(entry?.items) ? entry.items : []
      const n = items.length
      const names = items.map((item) => item.label ?? item.id).join(translate('archive.confirm.listSeparator'))
      const plural = n === 1 ? 'one' : 'other'
      switch (entry?.kind) {
        case 'turn':
          return translate('archive.confirm.turn')
        case 'subagent':
          return translate(`archive.confirm.subagents.${plural}`, { n, names })
        case 'job':
          return translate(`archive.confirm.jobs.${plural}`, { n, names })
        case 'schedule':
          return translate(`archive.confirm.schedules.${plural}`, { n, names })
        default:
          return translate(`archive.confirm.other.${plural}`, { kind: String(entry?.kind ?? ''), n })
      }
    }

    /** Show the blank rows plus the first `watermark` non-blank rows, in list order. */
    function watermarkRows(rows, watermark) {
      let count = 0
      const visible = rows.filter((row) => {
        if (row.blank === true) return true
        count += 1
        return count <= watermark
      })
      return { visible, hidden: rows.length - visible.length }
    }

    /** Raise each group's watermark to its requirement; returns `marks` itself when nothing rises. */
    function raiseWatermarks(marks, required) {
      let raised = marks
      for (const [key, watermark] of required) {
        if (watermark > (raised[key] ?? SESSION_WATERMARK_BASE)) raised = { ...raised, [key]: watermark }
      }
      return raised
    }

    async function call(endpoint, payload) {
      const response = await fetch(`${API}/${endpoint}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload ?? {}),
      })
      const body = await response.json().catch(() => null)
      if (body === null || typeof body !== 'object') {
        const error = new Error(`bad-response-${response.status}`)
        error.code = 'internal'
        throw error
      }
      if (body.ok !== true) {
        const error = new Error(typeof body.error === 'string' ? body.error : `http-${response.status}`)
        error.code = typeof body.error === 'string' ? body.error : 'internal'
        error.view = body.value
        throw error
      }
      return body.value
    }

    const ERROR_KEYS = {
      'name-required': 'nameRequired',
      'name-too-long': 'nameTooLong',
      'name-reserved': 'nameReserved',
      'name-taken': 'nameTaken',
      'revision-conflict': 'revisionConflict',
      'group-not-found': 'groupNotFound',
      'workspace-required': 'workspaceRequired',
      'bad-request': 'badRequest',
      internal: 'internal',
    }

    function errorText(error) {
      const key = ERROR_KEYS[typeof error?.code === 'string' ? error.code : '']
      if (key !== undefined) return t(`error.${key}`)
      return t('error.generic', { detail: String(error?.message ?? error) })
    }

    // ---- foreign row seats --------------------------------------------------
    // The shipped browsing entry declares the per-row seats
    // (`sidebar.session.row.leading`, `.trailing`, `.hover`) and other packages
    // contribute to them. This bundle shadows that entry, so the declaration
    // outlives the renderer that used to call `renderSlot`, and the
    // contributions (the forge worktree/change-request glyphs, the schedule
    // clock mark and task list, ...) would disappear from the sidebar. A
    // replacement may not declare those child slots again — declaring is
    // claiming — so the seats are rendered here from the registry's live
    // winner list, with the same standard props and the same inject face the
    // coordinator would have bound.
    //
    // One entry failing must never take the sidebar with it: each foreign
    // component sits in its own boundary and simply leaves its seat empty.

    const FOREIGN_STANDARD_PROPS = [
      'useRemoteAccess',
      'useResource',
      'useContextMenu',
      'useWorkspaces',
      'usePanelInfo',
      'useSessions',
      'useSessionStatus',
      'useSessionRetainInfo',
      'useSessionAccess',
      'useWorkspaceAccess',
      'renderFactorySlot',
    ]

    /** One selector hook per observable source, cached like the shipped binder. */
    const foreignHookCache = new WeakMap()
    function foreignSelectorHook(source) {
      let hook = foreignHookCache.get(source)
      if (hook === undefined) {
        const subscribe = (listener) => source.subscribe(listener)
        const getSnapshot = () => source.getSnapshot()
        hook = (selector) => selector(React.useSyncExternalStore(subscribe, getSnapshot))
        foreignHookCache.set(source, hook)
      }
      return hook
    }

    function foreignName(name) {
      return `use${name.charAt(0).toUpperCase()}${name.slice(1)}`
    }

    /** Bind an entry's inject face: plain props stay, `hooks` become selector hooks. */
    const foreignInjectCache = new WeakMap()
    function foreignInject(entry) {
      let bound = foreignInjectCache.get(entry)
      if (bound !== undefined) return bound
      bound = {}
      let face
      try {
        face = typeof entry.inject === 'function' ? entry.inject() : undefined
      } catch (error) {
        reportForeignSeat(entry, error)
      }
      if (face !== null && typeof face === 'object') {
        for (const [name, value] of Object.entries(face)) {
          if (name === 'hooks') {
            for (const [hookName, source] of Object.entries(value ?? {})) {
              if (source !== null && typeof source === 'object' && typeof source.getSnapshot === 'function') {
                bound[foreignName(hookName)] = foreignSelectorHook(source)
              }
            }
          } else if (name !== 'keyedHooks') {
            bound[name] = value
          }
        }
      }
      foreignInjectCache.set(entry, bound)
      return bound
    }

    /** The entry's own locale namespace, translated by the live locale service. */
    const foreignTranslateCache = new WeakMap()
    function foreignTranslate(entry, locale) {
      if (entry.locale === undefined || locale === undefined || typeof locale.bind !== 'function') return undefined
      let byLocale = foreignTranslateCache.get(entry)
      if (byLocale === undefined) {
        byLocale = new WeakMap()
        foreignTranslateCache.set(entry, byLocale)
      }
      let translate = byLocale.get(locale)
      if (translate === undefined) {
        translate = locale.bind(entry.locale)
        byLocale.set(locale, translate)
      }
      return translate
    }

    /** Report one broken foreign entry once, not once per row. */
    const foreignReported = new WeakSet()
    function reportForeignSeat(entry, error) {
      if (entry !== null && typeof entry === 'object') {
        if (foreignReported.has(entry)) return
        foreignReported.add(entry)
      }
      const id = entry?.options?.id ?? entry?.options?.key ?? 'entry'
      void call('client/error', {
        message: `slot seat ${String(id)}: ${String(error?.message ?? error)}`,
        stack: String(error?.stack ?? ''),
      }).catch(() => {})
    }

    /** Stable per-registration key, so a replaced entry remounts (and retries). */
    const foreignEntryKeys = new WeakMap()
    let foreignEntrySequence = 0
    function foreignEntryKey(entry) {
      let key = foreignEntryKeys.get(entry)
      if (key === undefined) {
        foreignEntrySequence += 1
        key = foreignEntrySequence
        foreignEntryKeys.set(entry, key)
      }
      return key
    }

    class ForeignSeatBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { failed: false }
      }

      static getDerivedStateFromError() {
        return { failed: true }
      }

      componentDidCatch(error) {
        reportForeignSeat(this.props.entry, error)
      }

      render() {
        return this.state.failed === true ? null : this.props.children
      }
    }

    /**
     * Render the live winners of one declared list seat for a session row.
     * Subscribes to the seat's version so a contribution arriving later (or
     * replaced by HMR) repaints the rows without a reload.
     */
    function ForeignSeat({ slot, sessionId, services, standard }) {
      const registry = services.slots
      const subscribe = useMemo(
        () => (listener) =>
          registry !== undefined && typeof registry.subscribe === 'function'
            ? registry.subscribe(slot, listener)
            : () => {},
        [registry, slot],
      )
      const getVersion = useMemo(
        () => () => (registry !== undefined && typeof registry.getVersion === 'function' ? registry.getVersion(slot) : 0),
        [registry, slot],
      )
      React.useSyncExternalStore(subscribe, getVersion)
      if (registry === undefined || typeof registry.entriesOfSlot !== 'function') return null
      let winners
      try {
        winners = registry.entriesOfSlot(slot)
      } catch (error) {
        reportForeignSeat(null, error)
        return null
      }
      if (winners.length === 0) return null
      // The outlet's row order: explicit `order`, ties in registration order.
      const entries = winners
        .map((entry, index) => ({ entry, index }))
        .sort(
          (left, right) =>
            (left.entry.options?.order ?? 0) - (right.entry.options?.order ?? 0) || left.index - right.index,
        )
        .map(({ entry }) => entry)
      return h(
        'span',
        { 'data-slot': slot, style: { display: 'contents' } },
        entries.map((entry) => {
          const props = { ...standard, ...foreignInject(entry), sessionId }
          const translate = foreignTranslate(entry, services.locale)
          if (translate !== undefined) props.t = translate
          return h(
            ForeignSeatBoundary,
            { key: `e${foreignEntryKey(entry)}`, entry },
            h(entry.component, props),
          )
        }),
      )
    }

    /** Standard props this slot's foreign entries receive from our own registration. */
    function foreignStandard(props) {
      const standard = {}
      for (const name of FOREIGN_STANDARD_PROPS) {
        if (typeof props[name] === 'function') standard[name] = props[name]
      }
      return standard
    }

    /** Diagnostics: which contributions the three row seats currently carry. */
    function foreignSeatIds(services) {
      const seats = {}
      for (const key of ['sidebar.session.row.leading', 'sidebar.session.row.trailing', 'sidebar.session.row.hover']) {
        const name = key.slice(key.lastIndexOf('.') + 1)
        try {
          seats[name] = (services.slots?.entriesOfSlot?.(key) ?? []).map(
            (entry) => String(entry.options?.id ?? entry.options?.key ?? 'entry'),
          )
        } catch (error) {
          seats[name] = `error:${String(error?.message ?? error)}`
        }
      }
      return seats
    }

    function Row({ className, indent, title, role, onClick, onContextMenu, onDragOver, onDrop, onDragLeave, onDragEnd, draggable, onDragStart, onMouseEnter, onMouseLeave, children }) {
      return h(
        'div',
        {
          className,
          style: { '--dsg-indent': `${indent}px` },
          title,
          role,
          draggable: draggable === true,
          onClick,
          onContextMenu,
          onDragOver,
          onDrop,
          onDragLeave,
          onDragEnd,
          onDragStart,
          onMouseEnter,
          onMouseLeave,
        },
        children,
      )
    }

    /**
     * Whether two menu descriptors address the same row. Clicking the same row's
     * trigger again toggles its menu closed; another row swaps the open menu.
     */
    function sameMenuTarget(left, right) {
      if (left.kind !== right.kind) return false
      if (left.kind === 'session') return left.sessionId === right.sessionId
      if (left.kind === 'workspace') return left.workspaceId === right.workspaceId
      if (left.kind === 'group') return left.groupId === right.groupId
      return left.kind === 'view'
    }

    function Menu({ x, y, items, onClose, align, dense, listClassName }) {
      const reference = useRef(null)
      const closeRef = useRef(onClose)
      closeRef.current = onClose
      const [placement, setPlacement] = useState(null)

      // The shipped menu opens with `align="end"`: its trailing edge sits on the
      // trigger's trailing edge, so a menu anchored to a right-hand icon stays
      // inside the sidebar. Measure before paint and clamp to the viewport; the
      // measurement is state (not an inline DOM write) so a parent re-render
      // cannot undo it.
      useLayoutEffect(() => {
        const element = reference.current
        if (element === null) return
        const rect = element.getBoundingClientRect()
        const width = rect.width
        const height = rect.height
        const left =
          align === 'end'
            ? Math.max(8, Math.min(x - width, window.innerWidth - width - 8))
            : Math.max(8, Math.min(x, window.innerWidth - width - 8))
        const top = Math.max(8, Math.min(y, window.innerHeight - height - 8))
        setPlacement({ left, top })
      }, [align, x, y])

      useEffect(() => {
        // A press anywhere outside the menu dismisses it. A press on a menu trigger
        // is left to that trigger: its click handler decides whether to close (same
        // target) or switch menus, so the outside handler must not close first.
        const onPointerDown = (event) => {
          const menu = reference.current
          const target = event.target
          if (menu !== null && menu !== undefined && target instanceof Node && menu.contains(target)) return
          if (target instanceof Element && target.closest('[data-dsg-menu-trigger]') !== null) return
          closeRef.current()
        }
        const onKeyDown = (event) => {
          if (event.key === 'Escape') closeRef.current()
        }
        document.addEventListener('mousedown', onPointerDown)
        document.addEventListener('keydown', onKeyDown)
        const first = reference.current?.querySelector('[role="menuitem"],[role="menuitemradio"]')
        if (first !== null && first !== undefined && typeof first.focus === 'function') first.focus()
        return () => {
          document.removeEventListener('mousedown', onPointerDown)
          document.removeEventListener('keydown', onKeyDown)
        }
      }, [])

      /** Arrow-key navigation inside the menu, as the shipped menu supports. */
      const onKeyDown = (event) => {
        const entries = Array.from(reference.current?.querySelectorAll('[role="menuitem"],[role="menuitemradio"]') ?? [])
        if (entries.length === 0) return
        const active = entries.indexOf(document.activeElement)
        if (event.key === 'ArrowDown') {
          event.preventDefault()
          entries[(active + 1 + entries.length) % entries.length].focus()
        } else if (event.key === 'ArrowUp') {
          event.preventDefault()
          entries[(active - 1 + entries.length) % entries.length].focus()
        } else if (event.key === 'Home') {
          event.preventDefault()
          entries[0].focus()
        } else if (event.key === 'End') {
          event.preventDefault()
          entries[entries.length - 1].focus()
        }
      }
      const nodes = []
      for (const item of items) {
        if (item === null) continue
        if (item.separatorBefore === true && nodes.length > 0) {
          nodes.push(h('div', { key: `sep-${item.key}`, className: 'dsg-menuSeparator' }))
        }
        if (item.heading === true) {
          nodes.push(h('div', { key: item.key, className: 'dsg-menuLabel' }, item.label))
          continue
        }
        const checked = item.checked === true
        nodes.push(
          h(
            'button',
            {
              key: item.key,
              type: 'button',
              role: item.checked === undefined ? 'menuitem' : 'menuitemradio',
              'aria-checked': item.checked === undefined ? undefined : checked,
              className: `dsg-menuItem${item.danger === true ? ' dsg-menuItemDanger' : ''}`,
              onClick: () => {
                onClose()
                item.run()
              },
            },
            item.icon !== undefined || item.reserveIcon === true
              ? h('span', { className: 'dsg-menuItemIcon', 'aria-hidden': true }, item.icon)
              : null,
            h('span', { className: 'dsg-menuItemLabel' }, item.label),
            item.shortcut === undefined ? null : h('span', { className: 'dsg-menuShortcut' }, item.shortcut),
            checked ? h(IconCheck, { className: 'dsg-menuCheck' }) : null,
          ),
        )
      }
      const className = `dsg-menu${dense === true ? ' dsg-menuDense' : ''}${listClassName === undefined ? '' : ` ${listClassName}`}`
      return h(
        'div',
        {
          ref: reference,
          className,
          style: {
            left: placement === null ? x : placement.left,
            top: placement === null ? y : placement.top,
            transform: placement === null && align === 'end' ? 'translateX(-100%)' : undefined,
          },
          role: 'menu',
          onKeyDown,
        },
        nodes,
      )
    }

    /** Own error boundary: reports a render crash to the Host half and keeps the styles mounted. */
    class Boundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }

      static getDerivedStateFromError(error) {
        return { error }
      }

      componentDidCatch(error, info) {
        void call('client/error', {
          message: String(error?.message ?? error),
          stack: `${String(error?.stack ?? '')}\n${String(info?.componentStack ?? '')}`,
        }).catch(() => {})
      }

      render() {
        return h(
          React.Fragment,
          null,
          h('style', { dangerouslySetInnerHTML: { __html: CSS } }),
          this.state.error === null
            ? this.props.children
            : h('div', { className: 'dsg-note', style: { color: 'var(--dsw-alias-state-error-primary)' } }, t('state.crashed'), String(this.state.error?.message ?? '')),
        )
      }
    }

    const IDENTITY = (value) => value

    function Browser(props) {
      const wide = props.wide !== false
      const useWorkspaces = props.useWorkspaces
      const useSessions = props.useSessions
      const useSessionStatus = props.useSessionStatus
      // These selector hooks need an explicit selector function.
      const workspaceSnapshot = typeof useWorkspaces === 'function' ? useWorkspaces(IDENTITY) : undefined
      const sessionSnapshot = typeof useSessions === 'function' ? useSessions(IDENTITY) : undefined
      const statusSnapshot = typeof useSessionStatus === 'function' ? useSessionStatus(IDENTITY) : undefined

      const [query, setQuery] = useState('')
      const [searchOpen, setSearchOpen] = useState(false)
      const [collapsedWorkspaces, setCollapsedWorkspaces] = useState({})
      const [collapsedGroups, setCollapsedGroups] = useState({})
      const [expandedGroups, setExpandedGroups] = useState({})
      // Per-group raised watermarks. Like the shipped browser, auto-revealed rows
      // stay visible until the user folds the group (or the overflow row); a fresh
      // recomputation every render would snap other groups shut whenever the
      // current session changes.
      const [storedWatermarks, setStoredWatermarks] = useState({})
      // My panel shows the archived bucket as a group by default (it is one of the two
      // fixed buckets), so "as a group" is the default here.
      const [archivedFilter, setArchivedFilter] = useState('show')
      // 'workspace' keeps the three-level tree, 'tree' nests workspaces by path ancestry,
      // 'flat' lists every session in one list — the shipped view options.
      const [groupBy, setGroupBy] = useState('workspace')
      // 'updated' mirrors the shipped default; 'manual' uses the Host's own session order,
      // which drag reordering rewrites through insertSessionBefore.
      const [orderBy, setOrderBy] = useState('updated')
      const [remoteSearch, setRemoteSearch] = useState({ query: '', status: 'idle', items: [], hasMore: false })
      const [remote, setRemote] = useState({ phase: 'loading', revision: 0, groups: [], assignments: {} })
      const [failure, setFailure] = useState(null)
      const [notice, setNotice] = useState(null)
      const [menu, setMenu] = useState(null)
      const [dialog, setDialog] = useState(null)
      const [archiving, setArchiving] = useState(false)
      const [field, setField] = useState('')
      const [dialogError, setDialogError] = useState(null)
      const pendingFile = useRef(null)
      const reported = useRef(false)
      const root = useRef(null)
      const searchInput = useRef(null)
      const tipTarget = useRef(null)
      const tipTimer = useRef(null)
      const cardTimer = useRef(null)
      const [tip, setTip] = useState(null)
      const [hoverCard, setHoverCard] = useState(null)
      const [toasts, setToasts] = useState([])
      // The shipped rows and menus gate every action on the access snapshot. The two
      // keyed hooks below are always called in this order; only their key changes.
      const useSessionAccess = typeof props.useSessionAccess === 'function' ? props.useSessionAccess : () => undefined
      const useWorkspaceAccess = typeof props.useWorkspaceAccess === 'function' ? props.useWorkspaceAccess : () => undefined
      const accessSessionId = menu !== null && menu.kind === 'session' ? menu.sessionId : ''
      const accessWorkspaceId = menu !== null && menu.kind === 'workspace' ? menu.workspaceId : ''
      const canPin = useSessionAccess(accessSessionId, 'workspace/pinSession') !== false
      const canUnpin = useSessionAccess(accessSessionId, 'workspace/unpinSession') !== false
      const canRenameSession = useSessionAccess(accessSessionId, 'session/rename') !== false
      const canForkSession = useSessionAccess(accessSessionId, 'session/fork') !== false
      const canArchiveSession = useSessionAccess(accessSessionId, 'workspace/archiveSession') !== false
      const canUnarchiveSession = useSessionAccess(accessSessionId, 'workspace/unarchiveSession') !== false
      const canRenameWorkspace = useWorkspaceAccess(accessWorkspaceId, 'workspace/rename') !== false
      const canDeleteWorkspace = useWorkspaceAccess(accessWorkspaceId, 'workspace/delete') !== false

      const services = props.services ?? {}
      const foreign = foreignStandard(props)
      const uiWorkspace = services.uiWorkspace
      const workspacesService = services.workspaces
      const sessionsService = services.sessions

      const applyView = useCallback((view) => {
        if (view === undefined || view === null) return
        setRemote({
          phase: 'ready',
          revision: typeof view.revision === 'number' ? view.revision : 0,
          groups: Array.isArray(view.groups) ? view.groups : [],
          assignments: typeof view.assignments === 'object' && view.assignments !== null ? view.assignments : {},
        })
      }, [])

      const run = useCallback(
        async (endpoint, payload) => {
          const view = await call(endpoint, { ...payload, revision: remote.revision })
          applyView(view)
          return view
        },
        [applyView, remote.revision],
      )

      const reload = useCallback(async () => {
        try {
          const view = await call('state', {})
          applyView(view)
          setFailure(null)
        } catch (error) {
          setRemote((current) => ({ ...current, phase: 'failed' }))
          setFailure(errorText(error))
        }
      }, [applyView])

      useEffect(() => {
        void reload()
      }, [reload])

      useEffect(() => {
        void call('client/ping', { stage: 'mount', agent: String(navigator?.userAgent ?? '') }).catch(() => {})
      }, [])

      useEffect(() => {
        if (notice === null) return undefined
        const timer = setTimeout(() => setNotice(null), 2600)
        return () => clearTimeout(timer)
      }, [notice])

      useEffect(() => {
        if (searchOpen && searchInput.current !== null) searchInput.current.focus()
      }, [searchOpen])

      useEffect(() => {
        if (dialog === null) return undefined
        const onKeyDown = (event) => {
          if (event.key === 'Escape') setDialog(null)
        }
        document.addEventListener('keydown', onKeyDown)
        return () => document.removeEventListener('keydown', onKeyDown)
      }, [dialog])

      // Host content search, debounced and cancellable like the shipped browser. Local
      // title/workspace hits stay instant; remote hits add their message snippets.
      useEffect(() => {
        const trimmed = query.trim()
        if (!searchOpen || trimmed.length === 0) {
          setRemoteSearch({ query: '', status: 'idle', items: [], hasMore: false })
          return undefined
        }
        const controller = new AbortController()
        const timer = setTimeout(() => {
          setRemoteSearch((current) => ({ ...current, query: trimmed, status: 'pending' }))
          void Promise.resolve(sessionsService?.search(trimmed, controller.signal))
            .then((result) => {
              if (controller.signal.aborted) return
              const value =
                result !== null && typeof result === 'object' && 'ok' in result
                  ? result.ok === true
                    ? result.value
                    : undefined
                  : result
              setRemoteSearch({
                query: trimmed,
                status: value === undefined ? 'error' : 'ready',
                items: Array.isArray(value?.items) ? value.items : [],
                hasMore: value?.hasMore === true,
              })
            })
            .catch(() => {
              if (controller.signal.aborted) return
              setRemoteSearch({ query: trimmed, status: 'error', items: [], hasMore: false })
            })
        }, 250)
        return () => {
          clearTimeout(timer)
          controller.abort()
        }
      }, [query, searchOpen, sessionsService])

      const statusOf = useCallback(
        (sessionId) => {
          if (statusSnapshot === undefined || statusSnapshot === null) return undefined
          if (typeof statusSnapshot.get === 'function') return statusSnapshot.get(sessionId)
          return statusSnapshot[sessionId]
        },
        [statusSnapshot],
      )

      const byId = sessionSnapshot?.byId ?? {}
      const sessionIds = Array.isArray(sessionSnapshot?.ids) ? sessionSnapshot.ids : []
      const workspaceItems = Array.isArray(workspaceSnapshot?.items) ? workspaceSnapshot.items : []
      const archived = useMemo(
        () => new Set(Array.isArray(workspaceSnapshot?.archivedSessionIds) ? workspaceSnapshot.archivedSessionIds : []),
        [workspaceSnapshot],
      )
      const pinned = useMemo(
        () => new Set(Array.isArray(workspaceSnapshot?.pinnedSessionIds) ? workspaceSnapshot.pinnedSessionIds : []),
        [workspaceSnapshot],
      )
      const currentSessionId = useMemo(() => {
        for (const id of sessionIds) {
          const row = byId[id]
          if (row !== undefined && typeof row.retainedBy === 'object' && row.retainedBy !== null && (row.retainedBy.mainView ?? 0) > 0) return id
        }
        return undefined
      }, [sessionIds, byId])

      /** Smallest watermark that covers every attention-bearing row, as shipped. */
      const requiredWatermark = useCallback(
        (rows) => {
          let index = 0
          let required = SESSION_WATERMARK_BASE
          for (const row of rows) {
            if (row.blank === true) continue
            index += 1
            const status = statusOf(row.id)
            const attention =
              row.running === true ||
              runningChildren(sessionSnapshot, row.id, statusOf) > 0 ||
              (status?.pendingInteraction !== undefined && status?.pendingInteraction !== null) ||
              status?.completionUnread === true
            if ((index <= SESSION_WATERMARK_AUTO_MAX && attention) || row.id === currentSessionId) required = index
          }
          return required
        },
        [sessionSnapshot, statusOf, currentSessionId],
      )

      /** Workspace title that owns one session, for the search result's meta line. */
      const workspaceTitleFor = useCallback(
        (sessionId) => {
          const owner = workspaceItems.find((item) => (item.sessionIds ?? []).includes(sessionId))
          return owner === undefined ? '' : workspaceTitle(owner)
        },
        [workspaceItems],
      )

      /** Local title hits merged with the Host's content hits, deduplicated by session. */
      const searchResults = useMemo(() => {
        const trimmed = query.trim()
        if (trimmed.length === 0) return []
        const needle = trimmed.toLowerCase()
        const merged = new Map()
        for (const id of sessionIds) {
          const row = byId[id]
          if (row === undefined || row.origin === 'subagent' || row.parentId !== undefined) continue
          const label = titleOf(row)
          if (!label.toLowerCase().includes(needle)) continue
          merged.set(id, { id, title: label, workspace: workspaceTitleFor(id), snippet: '' })
        }
        if (remoteSearch.query === trimmed) {
          for (const item of remoteSearch.items) {
            if (item === null || typeof item !== 'object') continue
            const id = typeof item.sessionId === 'string' ? item.sessionId : typeof item.id === 'string' ? item.id : undefined
            if (id === undefined) continue
            const row = byId[id]
            const existing = merged.get(id)
            const title =
              existing?.title ??
              (typeof item.title === 'string' && item.title.length > 0 ? item.title : row === undefined ? id : titleOf(row))
            const snippet =
              existing?.snippet ??
              (typeof item.snippet === 'string' ? item.snippet : typeof item.excerpt === 'string' ? item.excerpt : '')
            merged.set(id, { id, title, workspace: existing?.workspace ?? workspaceTitleFor(id), snippet })
          }
        }
        return Array.from(merged.values())
      }, [query, sessionIds, byId, remoteSearch, workspaceTitleFor])

      const model = useMemo(() => {
        const accounted = new Set()
        for (const workspace of workspaceItems) {
          for (const id of workspace.sessionIds ?? []) accounted.add(id)
        }
        const needle = query.trim().toLowerCase()
        const keep = (row) => needle.length === 0 || titleOf(row).toLowerCase().includes(needle)
        const assignmentOf = (sessionId) => {
          const groupId = remote.assignments[sessionId]
          if (typeof groupId !== 'string') return undefined
          return remote.groups.some((group) => group.id === groupId) ? groupId : undefined
        }

        // Shipped order: pinned sessions float first (most recently pinned first),
        // then everything else by most recent activity. Manual mode uses the Host order
        // that drag reordering rewrites.
        const pinnedList = Array.isArray(workspaceSnapshot?.pinnedSessionIds) ? workspaceSnapshot.pinnedSessionIds : []
        const pinIndex = new Map(pinnedList.map((id, index) => [id, index]))
        const hostIndex = new Map()
        for (const workspace of workspaceItems) {
          ;(workspace.sessionIds ?? []).forEach((id, index) => {
            if (!hostIndex.has(id)) hostIndex.set(id, index)
          })
        }
        const orderBucket = (rows) => {
          if (orderBy === 'manual') {
            return rows.slice().sort((left, right) => (hostIndex.get(left.id) ?? 0) - (hostIndex.get(right.id) ?? 0))
          }
          return rows.slice().sort((left, right) => {
            const leftPin = pinIndex.get(left.id) ?? Number.MAX_SAFE_INTEGER
            const rightPin = pinIndex.get(right.id) ?? Number.MAX_SAFE_INTEGER
            if (leftPin !== rightPin) return leftPin - rightPin
            return (right.updatedAt ?? 0) - (left.updatedAt ?? 0)
          })
        }

        const sections = workspaceItems.map((workspace) => {
          const custom = remote.groups
            .filter((group) => group.workspaceId === workspace.workspaceId)
            .slice()
            .sort((left, right) => (left.order ?? 0) - (right.order ?? 0))
          const buckets = new Map()
          buckets.set('ungrouped', [])
          for (const group of custom) buckets.set(group.id, [])
          buckets.set('archived', [])
          for (const sessionId of workspace.sessionIds ?? []) {
            const row = byId[sessionId]
            if (row === undefined || row.origin === 'subagent') continue
            if (archived.has(sessionId)) {
              if (keep(row)) buckets.get('archived').push(row)
              continue
            }
            if (!keep(row)) continue
            const groupId = assignmentOf(sessionId)
            buckets.get(groupId ?? 'ungrouped').push(row)
          }
          const groups = [
            { key: 'ungrouped', kind: 'ungrouped', label: t('group.ungrouped'), sessions: orderBucket(buckets.get('ungrouped')) },
          ]
          for (const group of custom) {
            groups.push({
              key: group.id,
              kind: 'custom',
              label: group.name,
              id: group.id,
              sessions: orderBucket(buckets.get(group.id)),
            })
          }
          groups.push({ key: 'archived', kind: 'archived', label: t('group.archived'), sessions: orderBucket(buckets.get('archived')) })
          return {
            workspaceId: workspace.workspaceId,
            title: workspace.title,
            path: workspace.path,
            createdAt: workspace.createdAt,
            custom: custom.map((group) => ({ id: group.id, name: group.name })),
            groups,
          }
        })

        const stray = orderBucket(
          sessionIds
            .map((id) => byId[id])
            .filter(
              (row) =>
                row !== undefined && row.origin !== 'subagent' && row.parentId === undefined && !accounted.has(row.id) && keep(row),
            ),
        )

        // The shipped "single list" mode: every session once, in the current order.
        const flatSeen = new Set()
        const flatAll = []
        for (const workspace of workspaceItems) {
          for (const id of workspace.sessionIds ?? []) {
            if (flatSeen.has(id)) continue
            flatSeen.add(id)
            const row = byId[id]
            if (row === undefined || row.origin === 'subagent') continue
            if (!keep(row)) continue
            if (archived.has(id) ? archivedFilter === 'default' : archivedFilter === 'only') continue
            flatAll.push(row)
          }
        }

        return { sections, stray, flat: orderBucket(flatAll) }
      }, [workspaceItems, byId, sessionIds, archived, remote, query, orderBy])

      const openSession = useCallback(
        (sessionId) => {
          try {
            // An archived session is viewable here. The shipped navigation, though,
            // clears an archived main selection as soon as the previous reference is
            // released; mark the explicit click so its guard leaves this one open.
            if (archived.has(sessionId)) services.allowArchivedOpen?.(sessionId)
            uiWorkspace?.openSession(sessionId)
          } catch (error) {
            pushToast(errorText(error))
          }
        },
        [archived, services, uiWorkspace],
      )

      const createSession = useCallback(
        (workspaceId, groupId) => {
          try {
            uiWorkspace?.startSession(workspaceId)
            if (typeof groupId === 'string') {
              pendingFile.current = { workspaceId, groupId, known: new Set(sessionIds) }
            }
          } catch (error) {
            pushToast(errorText(error))
          }
        },
        [uiWorkspace, sessionIds],
      )

      useEffect(() => {
        const pending = pendingFile.current
        if (pending === null || typeof pending.groupId !== 'string') return
        const workspace = workspaceItems.find((item) => item.workspaceId === pending.workspaceId)
        if (workspace === undefined) return
        const fresh = (workspace.sessionIds ?? []).find((id) => !pending.known.has(id) && byId[id]?.blank === true)
        if (fresh === undefined) return
        pendingFile.current = null
        void run('assign', { sessionIds: [fresh], groupId: pending.groupId }).catch((error) => setNotice(errorText(error)))
      }, [workspaceItems, byId, run])

      const archive = useCallback(
        async (sessionId, stopActivity) => {
          try {
            await uiWorkspace?.archiveSession(sessionId, stopActivity === true ? { stopActivity: true } : undefined)
            // The shipped toast offers an undo right after archiving.
            pushToast(t('toast.archived'), {
              label: t('toast.undo'),
              run: () => {
                void uiWorkspace?.unarchiveSession(sessionId).catch(() => {})
              },
            })
          } catch (error) {
            const refusal = error?.name === 'WorkspaceArchiveError' ? error.rpcError : undefined
            if (refusal?.code === 'workspace/session-active') {
              const target = byId[sessionId]
              setDialog({
                kind: 'archive-running',
                sessionId,
                title: target === undefined ? '' : titleOf(target),
                activity: Array.isArray(refusal.details?.activity) ? refusal.details.activity : [],
              })
              return
            }
            pushToast(errorText(error))
          }
        },
        [uiWorkspace, byId],
      )

      const unarchive = useCallback(
        async (sessionId) => {
          try {
            await uiWorkspace?.unarchiveSession(sessionId)
          } catch (error) {
            pushToast(errorText(error))
          }
        },
        [uiWorkspace],
      )

      /** Crawl an overflowing title while its row is hovered, exactly like the shipped row. */
      const marqueeFrame = useRef(0)
      const marqueeRevealing = useRef(false)
      const startMarquee = useCallback((element, pointerType) => {
        if (element === null || element === undefined || pointerType === 'touch' || marqueeRevealing.current) return
        marqueeRevealing.current = true
        const range = element.scrollWidth - element.clientWidth
        if (range <= MIN_TITLE_REVEAL_PX) return
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          placeTitle(element, range, range)
          return
        }
        cancelAnimationFrame(marqueeFrame.current)
        let previous
        let position = 0
        const step = (now) => {
          position += previous === undefined ? 0 : (now - previous) * TITLE_MARQUEE_PX_PER_MS
          previous = now
          placeTitle(element, Math.min(position, range), range)
          if (position < range) marqueeFrame.current = requestAnimationFrame(step)
        }
        marqueeFrame.current = requestAnimationFrame(step)
      }, [])

      const endMarquee = useCallback((element) => {
        marqueeRevealing.current = false
        cancelAnimationFrame(marqueeFrame.current)
        if (element !== null && element !== undefined) restTitle(element)
      }, [])

      useEffect(() => () => cancelAnimationFrame(marqueeFrame.current), [])

      /** Insertion-line bookkeeping: one row is marked at a time, cleared by hand. */
      const dropRow = useRef(null)
      const clearDropRow = useCallback(() => {
        if (dropRow.current !== null) {
          dropRow.current.classList.remove('dsg-dropBefore', 'dsg-dropAfter')
          dropRow.current = null
        }
      }, [])
      const markDropRow = useCallback((element, half) => {
        if (dropRow.current !== null && dropRow.current !== element) {
          dropRow.current.classList.remove('dsg-dropBefore', 'dsg-dropAfter')
        }
        dropRow.current = element
        element.classList.toggle('dsg-dropBefore', half === 'before')
        element.classList.toggle('dsg-dropAfter', half === 'after')
      }, [])

      /** A styled drag image (the shipped drag preview look). */
      const dragImage = useRef(null)
      const startDragImage = useCallback((event, label) => {
        const element = document.createElement('div')
        element.textContent = label
        element.style.cssText =
          'position:fixed;top:-1000px;left:0;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:4px 8px;border-radius:12px;background:var(--dsw-specific-sidebar-fill);color:var(--dsw-alias-label-primary);font-size:14px;line-height:20px'
        document.body.appendChild(element)
        dragImage.current = element
        if (typeof event.dataTransfer?.setDragImage === 'function') event.dataTransfer.setDragImage(element, 12, 16)
      }, [])
      const endDrag = useCallback(() => {
        if (dragImage.current !== null) {
          dragImage.current.remove()
          dragImage.current = null
        }
        clearDropRow()
      }, [clearDropRow])

      const reorderSession = useCallback(
        async (workspaceId, sessionId, beforeSessionId, groupId) => {
          try {
            await workspacesService?.insertSessionBefore(workspaceId, sessionId, beforeSessionId)
            if (groupId !== undefined) await run('assign', { sessionIds: [sessionId], groupId })
          } catch (error) {
            pushToast(errorText(error))
          }
        },
        [workspacesService, run],
      )

      const reorderWorkspace = useCallback(
        async (workspaceId, beforeWorkspaceId) => {
          try {
            await workspacesService?.insertBefore(workspaceId, beforeWorkspaceId)
          } catch (error) {
            pushToast(errorText(error))
          }
        },
        [workspacesService],
      )

      const tidyUp = useCallback(() => endDrag(), [endDrag])

      const togglePin = useCallback(
        async (sessionId, isPinned) => {
          try {
            if (isPinned) await uiWorkspace?.unpinSession(sessionId)
            else await uiWorkspace?.pinSession(sessionId)
            // In manual order a new pin fronts the row, exactly as the shipped store does.
            if (!isPinned && orderBy === 'manual') {
              const owner = workspaceItems.find((item) => (item.sessionIds ?? []).includes(sessionId))
              if (owner !== undefined) await workspacesService?.insertSessionBefore(owner.workspaceId, sessionId)
            }
          } catch {
            pushToast(t(isPinned ? 'toast.unpinFailed' : 'toast.pinFailed'))
          }
        },
        [uiWorkspace, orderBy, workspaceItems, workspacesService],
      )

      const forkSession = useCallback(
        async (sessionId) => {
          try {
            await uiWorkspace?.forkSession(sessionId)
          } catch (error) {
            pushToast(errorText(error))
          }
        },
        [uiWorkspace],
      )

      const renameSession = useCallback(        async (sessionId, title) => {
          try {
            const result = await sessionsService?.using(sessionId, { source: 'workspaceOperation' }, (reference) =>
              reference.binding.session.rename(title),
            )
            if (result?.ok !== true) throw new Error(result?.error?.message ?? 'rename-failed')
          } catch (error) {
            pushToast(errorText(error))
          }
        },
        [sessionsService],
      )

      const deleteWorkspace = useCallback(
        async (workspaceId) => {
          try {
            await workspacesService?.delete(workspaceId)
          } catch (error) {
            pushToast(errorText(error))
          }
        },
        [workspacesService],
      )

      const renameWorkspace = useCallback(
        async (workspaceId, title) => {
          try {
            await workspacesService?.rename(workspaceId, title)
          } catch (error) {
            pushToast(errorText(error))
          }
        },
        [workspacesService],
      )

      const addWorkspace = useCallback(async () => {
        try {
          const path = await uiWorkspace?.pickDirectory()
          if (typeof path === 'string' && path.length > 0) await workspacesService?.create({ path })
        } catch (error) {
          setNotice(errorText(error))
        }
      }, [uiWorkspace, workspacesService])

      const placeMenu = useCallback((event, descriptor) => {
        hideCard()
        // Native menus are viewport-fixed (portaled), so they are never clipped by
        // the sidebar's width; anchor to the trigger and clamp to the viewport.
        // `align: 'end'` mirrors the shipped menu's `align="end"`: the menu's
        // trailing edge lands on the trigger's trailing edge, so a menu opened from
        // the header's right-hand icons stays inside the sidebar.
        const rect = event?.currentTarget?.getBoundingClientRect?.()
        const alignEnd = descriptor.align === 'end'
        const anchorX = rect === undefined || rect === null ? (event?.clientX ?? 12) : alignEnd ? rect.right : rect.left
        const anchorTop = rect === undefined || rect === null ? (event?.clientY ?? 12) : rect.bottom + 4
        const left = alignEnd
          ? Math.max(8, Math.min(anchorX, window.innerWidth - 8))
          : Math.max(8, Math.min(anchorX, window.innerWidth - MENU_WIDTH - 8))
        const top = Math.max(8, Math.min(anchorTop, window.innerHeight - MENU_ESTIMATE - 8))
        const next = { ...descriptor, x: left, y: top }
        const toggle = event?.type === 'click'
        // A click on the trigger that opened the current menu closes it; a right-click
        // always opens (or reopens) the context menu for the row under the pointer.
        setMenu((current) => (
          toggle && current !== null && sameMenuTarget(current, next) ? null : next
        ))
      }, [])

      const assign = useCallback(
        (sessionIds_, groupId) => {
          void run('assign', { sessionIds: sessionIds_, groupId }).catch((error) => {
            if (error?.view !== undefined) applyView(error.view)
            pushToast(errorText(error))
          })
        },
        [run, applyView],
      )

      /** Shipped-style tooltip: a 500 ms hover delay on any `[data-tip]` element. */
      const showTip = useCallback((element) => {
        tipTarget.current = element
        if (tipTimer.current !== null) clearTimeout(tipTimer.current)
        tipTimer.current = setTimeout(() => {
          const rect = element.getBoundingClientRect()
          const keys = (element.getAttribute('data-tip-keys') ?? '').split(' ').filter((part) => part.length > 0)
          setTip({ label: element.getAttribute('data-tip') ?? '', keys, x: rect.left, y: rect.bottom + 6 })
        }, 500)
      }, [])

      const hideTip = useCallback(() => {
        tipTarget.current = null
        if (tipTimer.current !== null) clearTimeout(tipTimer.current)
        setTip(null)
      }, [])

      /** Shipped-style hover card: 800 ms, only while no menu is open. */
      const hideCard = useCallback(() => {
        if (cardTimer.current !== null) clearTimeout(cardTimer.current)
        cardTimer.current = null
        setHoverCard(null)
      }, [])

      const openCard = useCallback((build) => {
        if (cardTimer.current !== null) clearTimeout(cardTimer.current)
        cardTimer.current = setTimeout(() => {
          cardTimer.current = null
          setHoverCard(build())
        }, 800)
      }, [])

      /** Give the pointer time to travel from the row into the card before hiding it. */
      const hideCardSoon = useCallback(() => {
        if (cardTimer.current !== null) clearTimeout(cardTimer.current)
        cardTimer.current = setTimeout(() => {
          cardTimer.current = null
          setHoverCard(null)
        }, 160)
      }, [])

      /** Bottom-centred toast, optionally with one action (the shipped toast surface). */
      const pushToast = useCallback((text, action) => {
        const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
        setToasts((current) => [...current, { id, text, action }])
        setTimeout(
          () => setToasts((current) => current.filter((toast) => toast.id !== id)),
          action === undefined ? 3000 : 6000,
        )
      }, [])

      const submitDialog = useCallback(async () => {
        if (dialog === null) return
        setDialogError(null)
        try {
          if (dialog.kind === 'create-group') {
            await run('group/create', { workspaceId: dialog.workspaceId, name: field })
            setCollapsedWorkspaces((current) => ({ ...current, [dialog.workspaceId]: false }))
          } else if (dialog.kind === 'rename-group') {
            await run('group/rename', { groupId: dialog.groupId, name: field })
          } else if (dialog.kind === 'rename-session') {
            const title = field.trim()
            if (title.length === 0) {
              setDialogError(t('error.nameRequired'))
              return
            }
            await renameSession(dialog.sessionId, title)
          } else if (dialog.kind === 'rename-workspace') {
            const title = field.trim()
            if (title.length === 0) {
              setDialogError(t('error.nameRequired'))
              return
            }
            if (title === (dialog.currentTitle ?? '').trim()) {
              setDialog(null)
              return
            }
            await renameWorkspace(dialog.workspaceId, title)
          }
          setDialog(null)
        } catch (error) {
          if (error?.view !== undefined) applyView(error.view)
          setDialogError(errorText(error))
        }
      }, [dialog, field, run, renameSession, renameWorkspace, applyView])

      // Diagnostics: report once what the tree actually rendered with.
      useEffect(() => {
        if (reported.current || remote.phase !== 'ready') return
        reported.current = true
        const sessions = model.sections.reduce(
          (sum, section) => sum + section.groups.reduce((inner, group) => inner + group.sessions.length, 0),
          0,
        )
        void call('client/ping', {
          stage: 'render',
          agent: String(navigator?.userAgent ?? ''),
          detail: JSON.stringify({
            workspaces: model.sections.length,
            sessions,
            customGroups: remote.groups.length,
            stray: model.stray.length,
            seats: foreignSeatIds(services),
          }),
        }).catch(() => {})
      }, [remote.phase, remote.groups.length, model])

      if (!wide) return null

      /** Forget one or more groups' raised watermark (explicit fold, or collapsing the overflow). */
      const dropWatermarks = (matches) =>
        setStoredWatermarks((marks) => {
          if (!Object.keys(marks).some(matches)) return marks
          return Object.fromEntries(Object.entries(marks).filter(([key]) => !matches(key)))
        })

      // One requirement per rendered group: the base watermark, raised by any row
      // that needs attention (running, waiting, unread, or the current session).
      // Requirements are monotonic for the life of the panel (see storedWatermarks):
      // switching to another session may reveal more rows here, but never folds rows
      // the user can still see in the groups they left.
      const requiredWatermarks = new Map()
      for (const section of model.sections) {
        for (const group of section.groups) {
          requiredWatermarks.set(
            `${section.workspaceId}::${group.key}`,
            Math.max(SESSION_WATERMARK_BASE, requiredWatermark(group.sessions)),
          )
        }
      }
      const sessionWatermarks = raiseWatermarks(storedWatermarks, requiredWatermarks)
      // Raise during render so the first frame already shows the required rows.
      if (sessionWatermarks !== storedWatermarks) {
        setStoredWatermarks((marks) => raiseWatermarks(marks, requiredWatermarks))
      }

      const sessionRow = (row, indent, context) => {
        const isArchived = archived.has(row.id)
        const isPinned = pinned.has(row.id)
        const isBlank = row.blank === true
        const subagents = runningChildren(sessionSnapshot, row.id, statusOf)
        const state = statusState(statusOf(row.id))
        return h(
          Row,
          {
            key: row.id,
            className: `dsg-row dsg-sessionRow${isArchived ? ' dsg-archived' : ''}${row.id === currentSessionId ? ' dsg-rowSelected' : ''}`,
            indent,
            role: 'treeitem',
            draggable: isArchived !== true,
            onClick: () => openSession(row.id),
            onContextMenu: (event) => {
              event.preventDefault()
              placeMenu(event, { kind: 'session', sessionId: row.id, title: titleOf(row), archived: isArchived, pinned: isPinned })
            },
            onMouseEnter: (event) => {
              if (isBlank) return
              const rect = event.currentTarget.getBoundingClientRect()
              openCard(() => ({
                x: Math.max(8, Math.min(rect.left, window.innerWidth - 244 - 8)),
                y: Math.min(rect.bottom + 8, window.innerHeight - 120),
                sessionId: row.id,
                title: titleOf(row),
                path: abbreviatePath(row.cwd),
                time: hoverRelativeTime(row.updatedAt),
                status:
                  subagents > 0
                    ? t(subagents === 1 ? 'status.subagentsRunning.one' : 'status.subagentsRunning.other', { n: subagents })
                    : isArchived
                      ? t('group.archived')
                      : t(`status.${state}`),
                copy: typeof row.cwd === 'string' ? row.cwd : '',
              }))
            },
            onMouseLeave: hideCardSoon,
            onDragStart: (event) => {
              event.dataTransfer?.setData('application/x-dsh-session-groups', row.id)
              if (event.dataTransfer !== null && event.dataTransfer !== undefined) event.dataTransfer.effectAllowed = 'move'
              startDragImage(event, titleOf(row))
            },
            onDragEnd: tidyUp,
            // Rows accept a dragged session before or after themselves, showing the
            // shipped insertion line; a drop into another group also refiles it.
            onDragOver:
              context === undefined
                ? undefined
                : (event) => {
                    if (!Array.from(event.dataTransfer?.types ?? []).includes('application/x-dsh-session-groups')) return
                    event.preventDefault()
                    event.stopPropagation()
                    const rect = event.currentTarget.getBoundingClientRect()
                    markDropRow(event.currentTarget, event.clientY < rect.top + rect.height / 2 ? 'before' : 'after')
                  },
            onDrop:
              context === undefined
                ? undefined
                : (event) => {
                    const dragged = event.dataTransfer?.getData('application/x-dsh-session-groups')
                    const rect = event.currentTarget.getBoundingClientRect()
                    const half = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
                    tidyUp()
                    if (typeof dragged !== 'string' || dragged.length === 0 || dragged === row.id) return
                    event.preventDefault()
                    event.stopPropagation()
                    const index = context.rows.findIndex((entry) => entry.id === row.id)
                    const beforeSessionId =
                      half === 'before' ? row.id : index >= 0 && index + 1 < context.rows.length ? context.rows[index + 1].id : undefined
                    void reorderSession(context.workspaceId, dragged, beforeSessionId, context.groupId)
                  },
          },
          // The leading cell is always rendered, like the shipped row: it holds the dot
          // only while the primary status is not idle (a running child counts as
          // ongoing) and stays an empty 16px cell for idle, archived and blank rows.
          // Keeping the cell present holds every session title on one guide, which is
          // the same cell the watermark "expand/collapse" row reserves. The shipped
          // row also renders the leading seat in that idle cell (the schedule mark and
          // other ambient contributions), so the seat is rendered here too.
          isBlank || isArchived
            ? h('span', { className: 'dsg-slot' })
            : state === 'idle' && subagents === 0
              ? h(
                  'span',
                  { className: 'dsg-slot' },
                  h(ForeignSeat, {
                    slot: 'sidebar.session.row.leading',
                    sessionId: row.id,
                    services,
                    standard: foreign,
                  }),
                )
              : h(StatusSlot, { state: subagents > 0 ? 'running' : state }),
          h(
            'span',
            {
              className: 'dsg-title',
              onMouseEnter: (event) => startMarquee(event.currentTarget, event.pointerType),
              onMouseLeave: (event) => endMarquee(event.currentTarget),
              // Double-click renames, exactly like the shipped row.
              onDoubleClick: isBlank
                ? undefined
                : (event) => {
                    event.stopPropagation()
                    setField(titleOf(row))
                    setDialogError(null)
                    setDialog({ kind: 'rename-session', sessionId: row.id })
                  },
            },
            titleOf(row),
          ),
          // The shipped row shows the resting cluster (time + seat icons + pin) only
          // for settled rows, swapping it for the action bar on hover.
          isBlank
            ? null
            : h(
                'span',
                { className: 'dsg-rowResting' },
                h('span', { className: 'dsg-time' }, relativeTime(row.updatedAt)),
                h(ForeignSeat, {
                  slot: 'sidebar.session.row.trailing',
                  sessionId: row.id,
                  services,
                  standard: foreign,
                }),
                isPinned && !isArchived
                  ? h('span', { className: 'dsg-pin', role: 'img', title: t('row.pinned'), 'aria-label': t('row.pinned') }, h(IconPin, { filled: true }))
                  : null,
              ),
          isBlank
            ? null
            : h(
                'span',
                { className: 'dsg-rowActions', onClick: (event) => event.stopPropagation() },
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dsg-rowButton',
                    'aria-label': t('action.more'),
                    title: t('action.more'),
                    'data-dsg-menu-trigger': 'true',
                    onClick: (event) => {
                      event.stopPropagation()
                      placeMenu(event, {
                        kind: 'session',
                        sessionId: row.id,
                        title: titleOf(row),
                        archived: isArchived,
                        pinned: isPinned,
                      })
                    },
                  },
                  h(IconEllipsis),
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dsg-rowButton',
                    'aria-label': isArchived ? t('action.unarchive') : t('action.archive'),
                    'data-tip': isArchived ? t('action.unarchive') : t('action.archive'),
                    onClick: (event) => {
                      event.stopPropagation()
                      if (isArchived) void unarchive(row.id)
                      else void archive(row.id, false)
                    },
                  },
                  isArchived ? h(IconUnarchive, { size: 14 }) : h(IconArchive, { size: 14 }),
                ),
                isArchived
                  ? null
                  : h(
                      'button',
                      {
                        type: 'button',
                        className: 'dsg-rowButton',
                        'aria-label': isPinned ? t('action.unpin') : t('action.pin'),
                        'data-tip': isPinned ? t('action.unpin') : t('action.pin'),
                        onClick: (event) => {
                          event.stopPropagation()
                          void togglePin(row.id, isPinned)
                        },
                      },
                      h(IconPin, { filled: isPinned }),
                    ),
              ),
        )
      }

      const menuNode = (() => {
        if (menu === null) return null
        const items = []
        if (menu.kind === 'workspace') {
          items.push({
            key: 'new-group',
            label: t('action.newGroup'),
            icon: h(IconFolder, { size: 14 }),
            run: () => {
              setField('')
              setDialogError(null)
              setDialog({ kind: 'create-group', workspaceId: menu.workspaceId, workspaceName: menu.workspaceName })
            },
          })
          if (canRenameWorkspace) {
            items.push({
              key: 'rename',
              label: t('action.rename'),
              icon: h(IconEdit, { size: 14 }),
              separatorBefore: true,
              run: () => {
                // The shipped dialog seeds the displayed name and refuses an unchanged one.
                setField(menu.workspaceName)
                setDialogError(null)
                setDialog({ kind: 'rename-workspace', workspaceId: menu.workspaceId, currentTitle: menu.workspaceName })
              },
            })
          }
          if (canDeleteWorkspace) {
            items.push({
              key: 'delete',
              label: t('delete.workspace'),
              icon: h(IconTrash, { size: 14 }),
              danger: true,
              separatorBefore: true,
              run: () => setDialog({ kind: 'delete-workspace', workspaceId: menu.workspaceId, name: menu.workspaceName }),
            })
          }
        } else if (menu.kind === 'group') {
          items.push({
            key: 'new-session',
            label: t('action.newSession'),
            icon: h(IconNewChat, { size: 14 }),
            run: () => createSession(menu.workspaceId, menu.groupId),
          })
          items.push({
            key: 'rename',
            label: t('action.rename'),
            icon: h(IconEdit, { size: 14 }),
            separatorBefore: true,
            run: () => {
              setField(menu.groupName)
              setDialogError(null)
              setDialog({ kind: 'rename-group', groupId: menu.groupId })
            },
          })
          items.push({
            key: 'delete',
            label: t('action.delete'),
            icon: h(IconTrash, { size: 14 }),
            danger: true,
            separatorBefore: true,
            run: () => setDialog({ kind: 'delete-group', groupId: menu.groupId, name: menu.groupName, count: menu.count }),
          })
        } else if (menu.kind === 'view') {
          // Shipped view-options anatomy: label + icon rows, separators between the
          // three sections, dense 30px rows and the check on the trailing edge.
          items.push({
            key: 'collapse',
            label: t('action.collapseAll'),
            reserveIcon: true,
            run: () => {
              const next = {}
              for (const section of model.sections) next[section.workspaceId] = true
              setCollapsedWorkspaces(next)
              const groups = {}
              for (const section of model.sections) for (const group of section.groups) groups[`${section.workspaceId}::${group.key}`] = true
              groups.__stray = true
              setCollapsedGroups(groups)
              setStoredWatermarks({})
            },
          })
          items.push({
            key: 'expand',
            label: t('action.expandAll'),
            reserveIcon: true,
            run: () => {
              setCollapsedWorkspaces({})
              setCollapsedGroups({})
            },
          })
          items.push({ key: 'group-heading', heading: true, separatorBefore: true, label: t('menu.groupBy') })
          items.push({
            key: 'group-workspace',
            label: t('menu.groupBy.workspace'),
            icon: h(IconFolder, {}),
            checked: groupBy === 'workspace',
            run: () => setGroupBy('workspace'),
          })
          items.push({
            key: 'group-tree',
            label: t('menu.groupBy.tree'),
            icon: h(IconWorkspaceTree),
            checked: groupBy === 'tree',
            run: () => setGroupBy('tree'),
          })
          items.push({
            key: 'group-flat',
            label: t('menu.groupBy.flat'),
            icon: h(IconFlatList),
            checked: groupBy === 'flat',
            run: () => setGroupBy('flat'),
          })
          items.push({ key: 'order-heading', heading: true, separatorBefore: true, label: t('menu.orderBy') })
          items.push({
            key: 'order-updated',
            label: t('menu.orderBy.updated'),
            icon: h(IconClock),
            checked: orderBy === 'updated',
            run: () => setOrderBy('updated'),
          })
          items.push({
            key: 'order-manual',
            label: t('menu.orderBy.manual'),
            icon: h(IconChevrons),
            checked: orderBy === 'manual',
            run: () => setOrderBy('manual'),
          })
          items.push({ key: 'archived-heading', heading: true, separatorBefore: true, label: t('menu.archivedFilter') })
          items.push({
            key: 'archived-only',
            label: t('menu.archivedFilter.only'),
            icon: h(IconArchiveCheck),
            checked: archivedFilter === 'only',
            run: () => setArchivedFilter('only'),
          })
          items.push({
            key: 'archived-show',
            label: t('menu.archivedFilter.show'),
            icon: h(IconQueue),
            checked: archivedFilter === 'show',
            run: () => setArchivedFilter('show'),
          })
          items.push({
            key: 'archived-default',
            label: t('menu.archivedFilter.default'),
            icon: h(IconArchiveOff),
            checked: archivedFilter === 'default',
            run: () => setArchivedFilter('default'),
          })
        } else {
          // Plugin-owned item first, then the shipped session menu in its own order:
          // pin(100) · rename(200) · fork(300) · separator · copy(450) · separator · archive(600).
          items.push({
            key: 'move',
            label: t('menu.moveToGroup'),
            icon: h(IconFolder, { size: 14 }),
            run: () => setDialog({ kind: 'move', sessionId: menu.sessionId, title: menu.title }),
          })
          if (menu.archived !== true && (menu.pinned === true ? canUnpin : canPin)) {
            items.push({
              key: 'pin',
              label: menu.pinned === true ? t('action.unpin') : t('action.pin'),
              icon: h(IconPin, { filled: menu.pinned === true, size: 14 }),
              run: () => void togglePin(menu.sessionId, menu.pinned === true),
            })
          }
          if (canRenameSession) {
            items.push({
              key: 'rename',
              label: t('action.rename'),
              icon: h(IconEdit, { size: 14 }),
              shortcut: shortcutLabel('session.rename'),
              run: () => {
                setField(menu.title)
                setDialogError(null)
                setDialog({ kind: 'rename-session', sessionId: menu.sessionId })
              },
            })
          }
          if (canForkSession) {
            items.push({
              key: 'fork',
              label: t('menu.fork'),
              icon: h(IconBranch, { size: 14 }),
              shortcut: shortcutLabel('session.fork'),
              run: () => void forkSession(menu.sessionId),
            })
          }
          items.push({
            key: 'copy',
            label: t('menu.sessionId'),
            icon: h(IconCopy, { size: 14 }),
            separatorBefore: true,
            run: () => {
              void navigator?.clipboard?.writeText(menu.sessionId).then(
                () => pushToast(t('action.copied')),
                () => pushToast(t('toast.copyFailed')),
              )
            },
          })
          if (menu.archived === true ? canUnarchiveSession : canArchiveSession) {
            items.push(
              menu.archived === true
                ? {
                    key: 'unarchive',
                    label: t('action.unarchive'),
                    icon: h(IconUnarchive, { size: 14 }),
                    separatorBefore: true,
                    run: () => void unarchive(menu.sessionId),
                  }
                : {
                    key: 'archive',
                    label: t('action.archive'),
                    icon: h(IconArchive, { size: 14 }),
                    shortcut: shortcutLabel('session.archive'),
                    separatorBefore: true,
                    run: () => void archive(menu.sessionId, false),
                  },
            )
          }
        }
        return h(Menu, {
          x: menu.x,
          y: menu.y,
          items,
          align: menu.align,
          dense: menu.dense,
          listClassName: menu.listClassName,
          onClose: () => setMenu(null),
        })
      })()

      // Native dialog anatomy: fixed mask + centred panel, 16px/500 title, 34px field,
      // 36px buttons, right-aligned footer.
      const dialogNode = (() => {
        if (dialog === null) return null
        const close = () => {
          setArchiving(false)
          setDialog(null)
        }
        const errorNode = dialogError === null ? null : h('div', { className: 'dsg-cardError' }, dialogError)
        const shell = (title, bodyNodes, footerNodes) =>
          h(
            'div',
            { className: 'dsg-overlay', onClick: close },
            h(
              'div',
              {
                className: 'dsg-dialog',
                role: 'dialog',
                'aria-modal': true,
                'aria-label': title,
                onClick: (event) => event.stopPropagation(),
              },
              h(
                'div',
                { className: 'dsg-dialogHeader' },
                h('h2', { className: 'dsg-dialogTitle' }, title),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dsg-iconButton',
                    'aria-label': t('action.cancel'),
                    'data-tip': t('action.cancel'),
                    onClick: close,
                  },
                  h(IconClose),
                ),
              ),
              ...bodyNodes,
              footerNodes,
            ),
          )

        if (dialog.kind === 'delete-group' || dialog.kind === 'delete-workspace' || dialog.kind === 'archive-running') {
          const content =
            dialog.kind === 'delete-group'
              ? { title: t('dialog.deleteGroupTitle', { name: dialog.name }), body: t('dialog.deleteGroupBody', { n: dialog.count }) }
              : dialog.kind === 'delete-workspace'
                ? { title: t('dialog.deleteWorkspaceTitle', { name: dialog.name }), body: t('dialog.deleteWorkspaceBody') }
                : { title: t('dialog.archiveRunningTitle'), body: t('dialog.archiveRunningBody', { title: dialog.title }) }
          const confirmLabel =
            dialog.kind === 'delete-group' || dialog.kind === 'delete-workspace' ? t('action.delete') : t('dialog.stopAndArchive')
          const activity = dialog.kind === 'archive-running' && Array.isArray(dialog.activity) ? dialog.activity : []
          return shell(
            content.title,
            [
              h('p', { className: 'dsg-dialogText' }, content.body),
              activity.length === 0
                ? null
                : h(
                    'ul',
                    { className: 'dsg-archiveActivity', 'aria-label': t('archive.confirm.activity') },
                    ...activity.map((entry, index) => h('li', { key: `${entry?.kind ?? 'work'}-${index}` }, activityLine(entry, t))),
                  ),
              archiving === true ? h('div', { className: 'dsg-dialogPending', role: 'status' }, t('archive.confirm.pending')) : null,
              errorNode,
            ],
            h(
              'div',
              { className: 'dsg-dialogFooter' },
              h('button', { type: 'button', className: 'dsg-button', disabled: archiving === true, onClick: close }, t('action.cancel')),
              h(
                'button',
                {
                  type: 'button',
                  className: 'dsg-button dsg-buttonPrimary',
                  disabled: archiving === true,
                  onClick: () => {
                    const current = dialog
                    if (current.kind === 'archive-running') {
                      // The shipped dialog stays open, reports progress, then settles.
                      setArchiving(true)
                      void uiWorkspace
                        ?.archiveSession(current.sessionId, { stopActivity: true })
                        .then(() => {
                          setArchiving(false)
                          close()
                          pushToast(t('toast.archived'), {
                            label: t('toast.undo'),
                            run: () => {
                              void uiWorkspace?.unarchiveSession(current.sessionId).catch(() => {})
                            },
                          })
                        })
                        .catch((error) => {
                          setArchiving(false)
                          setDialogError(errorText(error))
                        })
                      return
                    }
                    close()
                    if (current.kind === 'delete-workspace') {
                      void deleteWorkspace(current.workspaceId)
                      return
                    }
                    void run('group/delete', { groupId: current.groupId }).catch((error) => {
                      if (error?.view !== undefined) applyView(error.view)
                      pushToast(errorText(error))
                    })
                  },
                },
                confirmLabel,
              ),
            ),
          )
        }

        if (dialog.kind === 'move') {
          const section = model.sections.find((item) => item.groups.some((group) => group.sessions.some((row) => row.id === dialog.sessionId)))
          const targets = [{ id: null, label: t('group.ungrouped') }]
          for (const group of section?.custom ?? []) targets.push({ id: group.id, label: group.name })
          return shell(
            t('dialog.moveTitle', { session: dialog.title }),
            [
              h(
                'div',
                { className: 'dsg-dialogBody' },
                ...targets.map((target) =>
                  h(
                    'button',
                    {
                      key: target.id ?? 'ungrouped',
                      type: 'button',
                      className: 'dsg-menuItem',
                      onClick: () => {
                        const sessionId = dialog.sessionId
                        close()
                        assign([sessionId], target.id)
                      },
                    },
                    target.label,
                  ),
                ),
              ),
            ],
            h(
              'div',
              { className: 'dsg-dialogFooter' },
              h('button', { type: 'button', className: 'dsg-button', onClick: close }, t('action.cancel')),
            ),
          )
        }

        const title =
          dialog.kind === 'create-group'
            ? t('dialog.newGroupTitle', { workspace: dialog.workspaceName })
            : dialog.kind === 'rename-group'
              ? t('dialog.renameGroupTitle')
              : dialog.kind === 'rename-session'
                ? t('dialog.renameSessionTitle')
                : t('dialog.renameWorkspaceTitle')
        return shell(
          title,
          [
            h(
              'div',
              { className: 'dsg-dialogBody' },
              h('input', {
                className: 'dsg-input',
                value: field,
                maxLength: NAME_MAX,
                autoFocus: true,
                placeholder: dialog.kind === 'rename-session' ? '' : t('field.placeholder'),
                onChange: (event) => setField(event.target.value),
                onKeyDown: (event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    void submitDialog()
                  }
                },
              }),
              errorNode,
            ),
          ],
          h(
            'div',
            { className: 'dsg-dialogFooter' },
            h('button', { type: 'button', className: 'dsg-button', onClick: close }, t('action.cancel')),
            h('button', { type: 'button', className: 'dsg-button dsg-buttonPrimary', onClick: () => void submitDialog() }, t('action.save')),
          ),
        )
      })()

      // While a query is active the shipped browser replaces the tree with a result list.
      const searching = searchOpen && query.trim().length > 0
      const searchPending = searching && remoteSearch.status === 'pending'
      const searchNodes = searching
        ? [
            searchPending
              ? h('div', { key: 'search-status', className: 'dsg-searchStatus', role: 'status' }, t('search.pending'))
              : remoteSearch.status === 'error'
                ? h('div', { key: 'search-status', className: 'dsg-searchStatus', role: 'status' }, t('search.failed'))
                : remoteSearch.status === 'ready' && remoteSearch.hasMore
                  ? h('div', { key: 'search-status', className: 'dsg-searchStatus' }, t('search.hasMore', { n: searchResults.length }))
                  : null,
            searchResults.length === 0 && !searchPending
              ? h('div', { key: 'search-empty', className: 'dsg-searchStatus' }, t('search.noMatches'))
              : null,
            ...searchResults.map((result) =>
              h(
                'button',
                {
                  key: result.id,
                  type: 'button',
                  className: `dsg-searchResult${result.id === currentSessionId ? ' dsg-searchResultSelected' : ''}`,
                  onClick: () => {
                    openSession(result.id)
                    setQuery('')
                    setSearchOpen(false)
                  },
                },
                h('span', { className: 'dsg-searchResultHeading' }, h('span', { className: 'dsg-searchResultTitle' }, result.title)),
                h(
                  'span',
                  { className: 'dsg-searchResultMeta' },
                  result.workspace.length === 0 ? null : h('span', { className: 'dsg-searchResultWorkspace' }, result.workspace),
                  result.snippet.length === 0 ? null : h('span', { className: 'dsg-searchResultSnippet' }, result.snippet),
                ),
              ),
            ),
          ]
        : null

      const loading = remote.phase === 'loading' || (workspaceSnapshot !== undefined && workspaceSnapshot.phase !== 'ready')

      const body =
        model.sections.length === 0
          ? h(
              'div',
              { className: 'dsg-empty' },
              h('span', { className: 'dsg-emptyIcon' }, h(IconArchive, { size: 24 })),
              h('div', null, t('empty.workspaces')),
            )
          : model.sections.map((section) => {
              if (
                archivedFilter === 'only' &&
                !section.groups.some((group) => group.kind === 'archived' && group.sessions.length > 0)
              ) {
                return null
              }
              const open = collapsedWorkspaces[section.workspaceId] !== true
              // "Workspace tree" nests a workspace under every registered ancestor of
              // its real path; every level adds one indent step.
              const ownPath = String(section.path ?? '').replace(/[\\/]+$/, '').toLowerCase()
              const depth =
                groupBy === 'tree'
                  ? workspaceItems.filter((item) => {
                      const other = String(item.path ?? '').replace(/[\\/]+$/, '').toLowerCase()
                      if (item.workspaceId === section.workspaceId || other.length === 0) return false
                      return ownPath.startsWith(`${other}\\`) || ownPath.startsWith(`${other}/`)
                    }).length
                  : 0
              const baseIndent = depth * INDENT_STEP
              // A group nests one step under its workspace. A session is a leaf of its
              // group: its leading 16px status cell takes the group's folder column, so
              // it shares the group's step instead of adding a second one. That is the
              // alignment the shipped browser keeps between a parent row and its session
              // rows — a title sits one leading cell plus the label gap past its parent's
              // indent, never a whole extra indent deeper. Adding a second step here made
              // the third level look far deeper than the two rows above it.
              const groupIndent = baseIndent + INDENT_STEP
              const sessionIndent = groupIndent
              const isCurrent =
                currentSessionId !== undefined && section.groups.some((group) => group.sessions.some((r) => r.id === currentSessionId))
              return h(
                'div',
                { key: section.workspaceId, className: 'dsg-section' },
                h(
                  Row,
                  {
                    className: 'dsg-row dsg-projectRow',
                    indent: baseIndent,
                    role: 'treeitem',
                    onClick: () => {
                      if (open) dropWatermarks((storedKey) => storedKey.startsWith(`${section.workspaceId}::`))
                      setCollapsedWorkspaces((current) => ({ ...current, [section.workspaceId]: current[section.workspaceId] !== true }))
                    },
                    onContextMenu: (event) => {
                      event.preventDefault()
                      placeMenu(event, {
                        kind: 'workspace',
                        workspaceId: section.workspaceId,
                        workspaceName: workspaceTitle(section),
                      })
                    },
                    onMouseEnter: (event) => {
                      const rect = event.currentTarget.getBoundingClientRect()
                      openCard(() => ({
                        x: Math.max(8, Math.min(rect.left, window.innerWidth - 244 - 8)),
                        y: Math.min(rect.bottom + 8, window.innerHeight - 120),
                        title: workspaceTitle(section),
                        path: abbreviatePath(section.path),
                        time: createdLabel(section.createdAt),
                        status: '',
                        copy: section.path,
                      }))
                    },
                    onMouseLeave: hideCardSoon,
                    // Workspace rows reorder through the Host's own workspace order.
                    draggable: true,
                    onDragStart: (event) => {
                      event.dataTransfer?.setData('application/x-dsh-session-groups-workspace', section.workspaceId)
                      if (event.dataTransfer !== null && event.dataTransfer !== undefined) event.dataTransfer.effectAllowed = 'move'
                      startDragImage(event, workspaceTitle(section))
                    },
                    onDragEnd: tidyUp,
                    onDragOver: (event) => {
                      if (!Array.from(event.dataTransfer?.types ?? []).includes('application/x-dsh-session-groups-workspace')) return
                      event.preventDefault()
                      const rect = event.currentTarget.getBoundingClientRect()
                      markDropRow(event.currentTarget, event.clientY < rect.top + rect.height / 2 ? 'before' : 'after')
                    },
                    onDrop: (event) => {
                      const dragged = event.dataTransfer?.getData('application/x-dsh-session-groups-workspace')
                      const rect = event.currentTarget.getBoundingClientRect()
                      const half = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
                      tidyUp()
                      if (typeof dragged !== 'string' || dragged.length === 0 || dragged === section.workspaceId) return
                      event.preventDefault()
                      const index = model.sections.findIndex((item) => item.workspaceId === section.workspaceId)
                      const before =
                        half === 'before'
                          ? section.workspaceId
                          : index >= 0 && index + 1 < model.sections.length
                            ? model.sections[index + 1].workspaceId
                            : undefined
                      void reorderWorkspace(dragged, before)
                    },
                  },
                  h(
                    'span',
                    { className: `dsg-slot dsg-folder${isCurrent ? ' dsg-folderActive' : ''}` },
                    h(IconFolder, { open }),
                  ),
                  h('span', { className: 'dsg-slot dsg-chevron' }, h(IconTriangle, { open })),
                  h('span', { className: 'dsg-title' }, workspaceTitle(section)),
                  h(
                    'span',
                    { className: 'dsg-rowActions', onClick: (event) => event.stopPropagation() },
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'dsg-rowButton',
                        'aria-label': t('action.more'),
                        'data-tip': t('action.more'),
                        'data-dsg-menu-trigger': 'true',
                        onClick: (event) =>
                          placeMenu(event, {
                            kind: 'workspace',
                            workspaceId: section.workspaceId,
                            workspaceName: workspaceTitle(section),
                          }),
                      },
                      h(IconEllipsis),
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'dsg-rowButton',
                        'aria-label': t('action.newSession'),
                        'data-tip': t('action.newSession'),
                        'data-tip-keys': shortcutKeys('session.new').join(' '),
                        onClick: () => createSession(section.workspaceId, undefined),
                      },
                      h(IconNewChat, { size: 14 }),
                    ),
                  ),
                ),
                open
                  ? section.groups
                      .filter((group) => {
                        if (group.kind !== 'archived') return archivedFilter !== 'only'
                        if (archivedFilter === 'default') return false
                        return group.sessions.length > 0
                      })
                      .map((group) => {
                        const key = `${section.workspaceId}::${group.key}`
                        const groupOpen = collapsedGroups[key] !== true
                        const droppable = group.kind !== 'archived'
                        // Same rule as level 1: the bucket holding the current session
                        // carries the highlighted folder, so at most one group is lit.
                        const isCurrentGroup = currentSessionId !== undefined && group.sessions.some((r) => r.id === currentSessionId)
                        const rows = group.sessions
                        const expanded = expandedGroups[key] === true
                        const watermark = sessionWatermarks[key] ?? SESSION_WATERMARK_BASE
                        const { visible, hidden } = expanded
                          ? { visible: rows, hidden: 0 }
                          : watermarkRows(rows, watermark)
                        return h(
                          'div',
                          { key },
                          h(
                            Row,
                            {
                              className: 'dsg-row dsg-groupRow',
                              indent: groupIndent,
                              role: 'treeitem',
                              onClick: () => {
                                // Folding the group resets its auto-revealed rows, exactly
                                // like the shipped folder row.
                                if (groupOpen) dropWatermarks((storedKey) => storedKey === key)
                                setCollapsedGroups((current) => ({ ...current, [key]: current[key] !== true }))
                              },
                              onContextMenu:
                                group.kind === 'custom'
                                  ? (event) => {
                                      event.preventDefault()
                                      placeMenu(event, {
                                        kind: 'group',
                                        groupId: group.id,
                                        groupName: group.label,
                                        workspaceId: section.workspaceId,
                                        count: group.sessions.length,
                                      })
                                    }
                                  : undefined,
                              onDragOver:
                                droppable === true
                                  ? (event) => {
                                      event.preventDefault()
                                      event.currentTarget.classList.add('dsg-drop')
                                    }
                                  : undefined,
                              onDragLeave:
                                droppable === true ? (event) => event.currentTarget.classList.remove('dsg-drop') : undefined,
                              onDrop:
                                droppable === true
                                  ? (event) => {
                                      event.currentTarget.classList.remove('dsg-drop')
                                      const sessionId = event.dataTransfer?.getData('application/x-dsh-session-groups')
                                      if (typeof sessionId === 'string' && sessionId.length > 0) {
                                        event.preventDefault()
                                        assign([sessionId], group.kind === 'ungrouped' ? null : group.id)
                                      }
                                    }
                                  : undefined,
                            },
                            h(
                              'span',
                              { className: `dsg-slot dsg-folder${isCurrentGroup ? ' dsg-folderActive' : ''}` },
                              h(IconFolder, { open: groupOpen }),
                            ),
                            h('span', { className: 'dsg-slot dsg-chevron' }, h(IconTriangle, { open: groupOpen })),
                            h('span', { className: 'dsg-title' }, group.label),
                            h('span', { className: 'dsg-meta' }, group.sessions.length > 0 ? String(group.sessions.length) : ''),
                            group.kind === 'archived'
                              ? null
                              : h(
                                  'span',
                                  { className: 'dsg-rowActions', onClick: (event) => event.stopPropagation() },
                                  group.kind === 'custom'
                                    ? h(
                                        'button',
                                        {
                                          type: 'button',
                                          className: 'dsg-rowButton',
                                          'aria-label': t('action.more'),
                                          'data-tip': t('action.more'),
                                          'data-dsg-menu-trigger': 'true',
                                          onClick: (event) =>
                                            placeMenu(event, {
                                              kind: 'group',
                                              groupId: group.id,
                                              groupName: group.label,
                                              workspaceId: section.workspaceId,
                                              count: group.sessions.length,
                                            }),
                                        },
                                        h(IconEllipsis),
                                      )
                                    : null,
                                  h(
                                    'button',
                                    {
                                      type: 'button',
                                      className: 'dsg-rowButton',
                                      'aria-label': t('action.newSession'),
                                      'data-tip': t('action.newSession'),
                        'data-tip-keys': shortcutKeys('session.new').join(' '),
                                      onClick: () => createSession(section.workspaceId, group.kind === 'ungrouped' ? undefined : group.id),
                                    },
                                    h(IconNewChat, { size: 14 }),
                                  ),
                                ),
                          ),
                          groupOpen
                            ? [
                                ...visible.map((row) =>
                                  sessionRow(
                                    row,
                                    sessionIndent,
                                    group.kind === 'archived'
                                      ? undefined
                                      : {
                                          workspaceId: section.workspaceId,
                                          groupId: group.kind === 'ungrouped' ? null : group.id,
                                          rows,
                                        },
                                  ),
                                ),
                                hidden > 0 || expanded
                                  ? h(
                                      'button',
                                      {
                                        key: `${key}-more`,
                                        type: 'button',
                                        className: 'dsg-more',
                                        style: { '--dsg-indent': `${sessionIndent}px` },
                                        onClick: () => {
                                          // Collapsing the overflow also drops the auto-raised
                                          // watermark, so "展开其余 {n}" comes back as shipped.
                                          if (expanded) dropWatermarks((storedKey) => storedKey === key)
                                          setExpandedGroups((current) => ({ ...current, [key]: current[key] !== true }))
                                        },
                                      },
                                      expanded ? t('sessions.collapse') : t('sessions.expand', { n: hidden }),
                                    )
                                  : null,
                              ]
                            : null,
                        )
                      })
                  : null,
              )
            })

      return h(
        'div',
        {
          className: 'dsg-root',
          ref: root,
          onMouseOver: (event) => {
            const element = event.target instanceof Element ? event.target.closest('[data-tip]') : null
            if (element === null || element === tipTarget.current) return
            showTip(element)
          },
          onMouseOut: (event) => {
            const element = event.target instanceof Element ? event.target.closest('[data-tip]') : null
            if (element === null) return
            if (event.relatedTarget instanceof Node && element.contains(event.relatedTarget)) return
            hideTip()
          },
          onMouseDown: () => {
            hideTip()
            hideCard()
          },
        },
        h(
          'div',
          { className: 'dsg-header' },
          h('span', { className: `dsg-headerLabel${searchOpen ? ' dsg-headerLabelHidden' : ''}` }, t('section.title')),
          h(
            'span',
            { className: `dsg-searchSlot${searchOpen ? ' dsg-searchSlotOpen' : ''}` },
            h(
              'span',
              {
                className: `dsg-search${searchOpen ? ' dsg-searchOpen' : ''}`,
                onClick: () => {
                  setSearchOpen(true)
                  searchInput.current?.focus()
                },
              },
              h(
                'button',
                {
                  type: 'button',
                  className: 'dsg-iconButton',
                  'aria-label': t('action.search'),
                  'data-tip': t('action.search'),
                'data-tip-keys': shortcutKeys('session.search').join(' '),
                  onClick: () => {
                    setSearchOpen(true)
                    searchInput.current?.focus()
                  },
                },
                h(IconSearch, { size: searchOpen ? 11 : 14 }),
              ),
              h('input', {
                ref: searchInput,
                className: `dsg-searchInput${searchOpen ? ' dsg-searchInputOpen' : ''}`,
                type: 'text',
                value: query,
                tabIndex: searchOpen ? 0 : -1,
                placeholder: t('search.placeholder'),
                onChange: (event) => setQuery(event.target.value),
                onKeyDown: (event) => {
                  if (event.key === 'Escape') {
                    setQuery('')
                    setSearchOpen(false)
                  }
                },
              }),
              searchOpen
                ? h(
                    'button',
                    {
                      type: 'button',
                      className: 'dsg-iconButton',
                      'aria-label': t('action.clearSearch'),
                      'data-tip': t('action.clearSearch'),
                      onClick: (event) => {
                        event.stopPropagation()
                        setQuery('')
                        setSearchOpen(false)
                      },
                    },
                    h(IconClose),
                  )
                : null,
            ),
          ),
          h(
            'span',
            { className: `dsg-headerActions${searchOpen ? ' dsg-headerActionsHidden' : ''}` },
            h(
              'button',
              {
                type: 'button',
                className: 'dsg-iconButton',
                'aria-label': t('action.viewOptions'),
                'data-tip': t('action.viewOptions'),
                'data-dsg-menu-trigger': 'true',
                onClick: (event) => placeMenu(event, { kind: 'view', align: 'end', dense: true, listClassName: 'dsg-menuView' }),
              },
              h(IconSliders),
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'dsg-iconButton',
                'aria-label': t('action.addWorkspace'),
                'data-tip': t('action.addWorkspace'),
                'data-tip-keys': shortcutKeys('workspace.add').join(' '),
                onClick: () => void addWorkspace(),
              },
              h(IconProjectAdd, { size: 16 }),
            ),
          ),
        ),
        failure === null
          ? null
          : h(
              'div',
              { className: 'dsg-banner' },
              h('span', { style: { flex: '1 1 auto' } }, failure),
              h('button', { type: 'button', className: 'dsg-button', onClick: () => void reload() }, t('state.retry')),
            ),
        notice === null ? null : h('div', { className: 'dsg-notice' }, notice),
        dialogNode,
        h(
          'div',
          { className: 'dsg-listArea' },
          h(
            'div',
            { className: 'dsg-list' },
            searchNodes !== null
              ? searchNodes
              : groupBy === 'flat'
                ? model.flat.map((row) => sessionRow(row, 0))
                : loading && model.sections.length === 0
                  ? [0, 1, 2].map((index) => h(SkeletonRow, { key: `skeleton-${index}` }))
                  : body,
            model.stray.length === 0 || searchNodes !== null || groupBy === 'flat'
              ? null
              : h(
                  'div',
                  { className: 'dsg-section', style: { marginTop: 4 } },
                  h(
                    Row,
                    {
                      className: 'dsg-row dsg-groupRow',
                      indent: 0,
                      role: 'treeitem',
                      onClick: () => setCollapsedGroups((current) => ({ ...current, __stray: current.__stray !== true })),
                    },
                    h(
                      'span',
                      { className: 'dsg-slot dsg-folder' },
                      h(IconFolder, { open: collapsedGroups.__stray !== true }),
                    ),
                    h('span', { className: 'dsg-slot dsg-chevron' }, h(IconTriangle, { open: collapsedGroups.__stray !== true })),
                    h('span', { className: 'dsg-title' }, t('stray.title')),
                    h('span', { className: 'dsg-meta' }, String(model.stray.length)),
                  ),
                  // The stray bucket is a root-level group, so its sessions share its
                  // indent for the same reason a workspace group's sessions do.
                  collapsedGroups.__stray !== true ? model.stray.map((row) => sessionRow(row, 0)) : null,
                ),
          ),
        ),
        menuNode,
        toasts.length === 0
          ? null
          : h(
              'div',
              { className: 'dsg-toasts' },
              ...toasts.map((toast) =>
                h(
                  'div',
                  { key: toast.id, className: 'dsg-toast' },
                  h('span', null, toast.text),
                  toast.action === undefined
                    ? null
                    : h(
                        'button',
                        {
                          type: 'button',
                          className: 'dsg-toastAction',
                          onClick: () => {
                            setToasts((current) => current.filter((entry) => entry.id !== toast.id))
                            toast.action.run()
                          },
                        },
                        toast.action.label,
                      ),
                ),
              ),
            ),
        tip === null
          ? null
          : h(
              'div',
              { className: 'dsg-tooltip', style: { left: tip.x, top: tip.y } },
              tip.label,
              tip.keys.length === 0
                ? null
                : h('span', { className: 'dsg-tooltipKeys' }, ...tip.keys.map((key, index) => h('span', { key: index, className: 'dsg-tooltipKey' }, key))),
            ),
        hoverCard === null
          ? null
          : h(
              'div',
              {
                className: `dsg-hovercard${hoverCard.copy ? ' dsg-hovercardCopy' : ''}`,
                style: { left: hoverCard.x, top: hoverCard.y },
                // Keep the card alive while the pointer is inside it, so its copy
                // action is reachable, exactly like the shipped hover card.
                onMouseEnter: () => {
                  if (cardTimer.current !== null) clearTimeout(cardTimer.current)
                  cardTimer.current = null
                },
                onMouseLeave: hideCardSoon,
                onClick: hoverCard.copy
                  ? () => {
                      void navigator?.clipboard?.writeText(hoverCard.copy).then(
                        () => {
                          setHoverCard((current) => (current === null ? null : { ...current, copied: true }))
                          setTimeout(() => setHoverCard(null), 900)
                        },
                        () => pushToast(t('toast.copyFailed')),
                      )
                    }
                  : undefined,
              },
              hoverCard.copied === true
                ? h('div', { className: 'dsg-hovercardCopied' }, t('action.copied'))
                : h(
                    'div',
                    { className: 'dsg-hoverContent' },
                    h('div', { className: 'dsg-hoverTitle' }, hoverCard.title),
                    hoverCard.path === undefined || hoverCard.path.length === 0 ? null : h('div', { className: 'dsg-hoverPath' }, hoverCard.path),
                    hoverCard.time === undefined || hoverCard.time.length === 0 ? null : h('div', { className: 'dsg-hoverTime' }, hoverCard.time),
                    hoverCard.sessionId === undefined
                      ? null
                      : h(ForeignSeat, {
                          slot: 'sidebar.session.row.hover',
                          sessionId: hoverCard.sessionId,
                          services,
                          standard: foreign,
                        }),
                    hoverCard.status === undefined || hoverCard.status.length === 0
                      ? null
                      : h('div', { className: 'dsg-hoverStatus' }, hoverCard.status),
                  ),
            ),
      )
    }

    return {
      inject: ['slots', 'uiWorkspace', 'workspaces', 'sessions'],
      apply(ctx) {
        void call('client/ping', { stage: 'apply', agent: String(navigator?.userAgent ?? '') }).catch(() => {})
        const services = {
          uiWorkspace: ctx.get('uiWorkspace'),
          workspaces: ctx.get('workspaces'),
          sessions: ctx.get('sessions'),
          // The foreign row seats read the live slot registry and translate through
          // each contribution's own locale namespace.
          slots: ctx.slots,
          locale: ctx.get('locale'),
        }

        // The shipped navigation treats an archived main selection as invalid: when
        // a session becomes current it releases the previous reference, that release
        // publishes a session-list change, and `clearArchivedCurrent` then clears the
        // new current because it is archived. That made the first click on an
        // archived row open the conversation and immediately close it. This plugin's
        // sidebar intentionally opens archived rows, so the guard is taught to leave
        // a session the user just opened alone; every other clear (startup restore,
        // another window archiving the current session) keeps its shipped behavior.
        const archivedOpen = new Set()
        const clearArchivedCurrent = typeof services.uiWorkspace?.clearArchivedCurrent === 'function'
          ? services.uiWorkspace.clearArchivedCurrent
          : undefined
        if (clearArchivedCurrent !== undefined) {
          const patchedClearArchivedCurrent = function clearArchivedCurrentForSessionGroups() {
            const current = Object.values(services.sessions?.list.getSnapshot().byId ?? {}).find(
              (row) => (row.retainedBy?.mainView ?? 0) > 0,
            )
            if (current !== undefined && archivedOpen.has(current.id)) return false
            return clearArchivedCurrent.call(this)
          }
          const owned = Object.hasOwn(services.uiWorkspace, 'clearArchivedCurrent')
          services.uiWorkspace.clearArchivedCurrent = patchedClearArchivedCurrent
          ctx.effect(() => () => {
            if (services.uiWorkspace.clearArchivedCurrent !== patchedClearArchivedCurrent) return
            if (owned) services.uiWorkspace.clearArchivedCurrent = clearArchivedCurrent
            else delete services.uiWorkspace.clearArchivedCurrent
          }, 'session-groups: archived selection')
        }
        services.allowArchivedOpen = (sessionId) => { archivedOpen.add(sessionId) }

        ctx.slots.inject('sidebar.workspaces', () =>
          ctx.slots.register(
            {
              name: 'sidebar.workspaces',
              // The shipped browser registers at the default priority 0; a lower
              // value shadows it. Unloading this plugin restores the shipped list.
              //
              // Do NOT declare `children` here: the five child slots
              // (sidebar.session.row.*, sidebar.workspaces.session.row.action,
              // sidebar.workspaces.directoryFlow) are declared by the shipped
              // occupant, and "declaring is claiming" makes a second declaration
              // of the same name throw. The shipped registration stays live
              // underneath ours, so other plugins' contributions to those slots
              // keep working; the row seats this sidebar can show are rendered
              // explicitly from the registry (see ForeignSeat), and the shipped
              // row actions are reimplemented above.
              priority: -1,
            },
            (props) => h(Boundary, null, h(Browser, { ...props, services })),
          ),
        )
      },
    }
  },
})

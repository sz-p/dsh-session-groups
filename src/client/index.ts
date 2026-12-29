/**
 * Client-half entry: the vendored `@deepseek-ai/dsh-client-ui-workspace` browser
 * half plus this plugin's session-group delta.
 *
 * The bundle takes over the whole shipped package: our cordis patch disables the
 * shipped `ui-workspace` row, so the registrations performed by the vendored
 * `apply` (the browsing region and its five child slots, row actions, dialogs,
 * toasts, context menus, the `uiWorkspace` service and the dictionaries) are the
 * only ones on the ledger.
 *
 * Diagnostics: the vendored code knows nothing about this plugin's Host routes, so
 * this entry reports page-level failures to `/dsh-session-groups/api/client/error`.
 * It deliberately does NOT touch `ctx.slots.register`: an earlier revision wrapped
 * every registered component to catch render crashes, which mutated a shared service
 * and is suspected of breaking another package's entry.
 */
import { apply as vendoredApply, inject as vendoredInject } from '../../vendor/ui-workspace/src/client/index.ts'
import { SessionGroupRow } from '@session-groups/GroupRow.tsx'
import { sessionGroupsStore } from '@session-groups/store.ts'

const API = 'dsh-session-groups/api'

/** Report one diagnostic line to the Host half. */
function report(message: string, stack?: string): void {
  void fetch(`${API}/client/error`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message, stack }),
  }).catch(() => {})
}

if (typeof window !== 'undefined') {
  window.addEventListener('error', (event) => {
    report(`window error: ${event.message}`, (event.error as Error | undefined)?.stack)
  })
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason as Error | undefined
    report(`unhandled rejection: ${String(reason?.message ?? reason)}`, reason?.stack)
  })
}

export const inject = vendoredInject

export function apply(
  ctx: Parameters<typeof vendoredApply>[0],
  config: Parameters<typeof vendoredApply>[1],
): void {
  report(`apply: ${new Date().toISOString()}`)
  // Proves the plugin-owned Host route is reachable from the browser and that the
  // store publishes a stable snapshot. The group layer reads through the same store.
  const describe = (): string => {
    const snapshot = sessionGroupsStore.getSnapshot()
    return `phase=${snapshot.phase} revision=${snapshot.state.revision} groups=${snapshot.state.groups.length} assignments=${Object.keys(snapshot.state.assignments).length}`
  }
  sessionGroupsStore.subscribe(() => report(`groups store: ${describe()}`))
  report(`group row component: ${typeof SessionGroupRow}`)
  void sessionGroupsStore
    .refresh()
    .then(() => report(`groups state: ${describe()}`))
    .catch((error: Error) => report(`groups state failed: ${error.message}`))
  try {
    vendoredApply(ctx, config)
    report('apply done')
  } catch (error) {
    const failure = error as Error
    report(`apply threw: ${String(failure?.message ?? failure)}`, failure?.stack)
    throw error
  }
}

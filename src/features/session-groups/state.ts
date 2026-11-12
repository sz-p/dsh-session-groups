/**
 * Session-group state, as the browser half consumes it.
 *
 * The Group layer keeps its own sidecar on the Host (`index.js`: a JSON document
 * with the group definitions and the `sessionId -> groupId` map, guarded by a
 * `revision`) and exposes it over `/dsh-session-groups/api`. Workspace membership
 * and archive state stay owned by the Harness workspace registry; this module only
 * carries the plugin's own layer.
 *
 * Only sessions the user has explicitly filed carry an assignment, so a session
 * that is absent from `assignments` is exactly a session in the fixed "Ungrouped"
 * bucket — which is why new sessions need no write at all.
 */

/** One custom group. The fixed buckets are virtual and never stored. */
export interface GroupRecord {
  readonly id: string
  readonly workspaceId: string
  readonly name: string
  readonly order: number
}

/** The whole plugin-owned document, as the Host reports it. */
export interface GroupsState {
  readonly revision: number
  readonly groups: readonly GroupRecord[]
  readonly assignments: Readonly<Record<string, string>>
}

/** A rejected call, carrying the Host's error code and the state to adopt. */
export interface GroupsFailure extends Error {
  readonly code: string
  readonly state?: GroupsState
}

const EMPTY: GroupsState = { revision: 0, groups: [], assignments: {} }

/** Default route prefix the Host half registers. */
export const API_BASE = 'dsh-session-groups/api'

/**
 * Browser caller for the plugin-owned Host routes.
 *
 * Every write sends the revision it was composed against; the Host rejects a stale
 * write and returns the current document, so two windows cannot silently clobber
 * each other.
 */
export class SessionGroupsApi {
  constructor(private readonly base: string = API_BASE) {}

  /** @returns the current document; an empty one when the Host has none yet. */
  async load(): Promise<GroupsState> {
    return this.post('state', {})
  }

  /** @returns the document after creating a group in one workspace. */
  async create(workspaceId: string, name: string, revision: number): Promise<GroupsState> {
    return this.post('group/create', { workspaceId, name, revision })
  }

  /** @returns the document after renaming one group. */
  async rename(groupId: string, name: string, revision: number): Promise<GroupsState> {
    return this.post('group/rename', { groupId, name, revision })
  }

  /** @returns the document after deleting one group (its sessions return to Ungrouped). */
  async remove(groupId: string, revision: number): Promise<GroupsState> {
    return this.post('group/delete', { groupId, revision })
  }

  /** @returns the document after reordering one workspace's groups. */
  async reorder(workspaceId: string, groupIds: readonly string[], revision: number): Promise<GroupsState> {
    return this.post('group/reorder', { workspaceId, groupIds, revision })
  }

  /** @returns the document after filing sessions into a group, or back to Ungrouped. */
  async assign(sessionIds: readonly string[], groupId: string | null, revision: number): Promise<GroupsState> {
    return this.post('assign', { sessionIds, groupId, revision })
  }

  /** @returns the document after dropping groups and assignments the Host no longer has. */
  async prune(workspaceIds: readonly string[], sessionIds: readonly string[], revision: number): Promise<GroupsState> {
    return this.post('prune', { workspaceIds, sessionIds, revision })
  }

  /** POST one endpoint and unwrap the `{ ok, value }` envelope. */
  private async post(endpoint: string, payload: unknown): Promise<GroupsState> {
    const response = await fetch(`${this.base}/${endpoint}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const body = (await response.json().catch(() => null)) as
      | { ok?: boolean; error?: string; value?: GroupsState }
      | null
    if (body === null) throw failure(`bad-response-${response.status}`, 'internal')
    if (body.ok !== true) throw failure(body.error ?? `http-${response.status}`, body.error ?? 'internal', body.value)
    return body.value ?? EMPTY
  }
}

/** Build one rejection carrying the Host's code, and the state worth adopting. */
function failure(message: string, code: string, state?: GroupsState): GroupsFailure {
  const error = new Error(message) as GroupsFailure & { code: string; state?: GroupsState }
  Object.defineProperty(error, 'code', { value: code, enumerable: true })
  if (state !== undefined) Object.defineProperty(error, 'state', { value: state, enumerable: true })
  return error
}

/** Shared instance; the group layer's UI uses this one. */
export const sessionGroups = new SessionGroupsApi()

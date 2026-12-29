/**
 * Host half of the session-groups bundle.
 *
 * Owns one durable sidecar — the group definitions and the "this session was
 * explicitly filed into this group" map — and serves it to the Client half over
 * a plugin-owned HTTP prefix. Everything else about a session (which workspace
 * it belongs to, whether it is archived) stays owned by the Harness workspace
 * registry; this plugin never writes those.
 */
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile, appendFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import z from '@deepseek-ai/schemastery'

/**
 * Live Workspace navigation preferences projected to the browser.
 *
 * These mirror the shipped `ui-workspace` row. This bundle disables that row and
 * takes over its browser half, so it must also own the Config schema whose
 * volatile fields the shipped browser code reads through its synced `apply`
 * config (`recentViewLimit`, `searchRetryMs`, `searchRetryMaxMs`).
 */
export const Config = z.object({
  recentViewLimit: z.natural().default(10).volatile(),
  searchRetryMs: z.natural().min(100).max(60_000).default(2_000).volatile(),
  searchRetryMaxMs: z.natural().min(100).max(300_000).default(30_000).volatile(),
})

/** Plugin-owned HTTP prefix; the Client half posts relative to the page origin. */
const ROUTE_PREFIX = '/dsh-session-groups/api'

const UNIT = { name: 'dsh-session-groups', version: 1 }
const NAME_MAX = 40
/** Names owned by the two fixed buckets, which are virtual and never stored. */
const RESERVED_NAMES = new Set(['未分组', '已归档', 'Ungrouped', 'Archived'])

/**
 * Resolve the Harness home the same way the shipped helper does: an explicit
 * `$DSH_HOME`, else `~/.dsh`.
 * @returns the absolute Harness home path.
 */
function resolveDshHome() {
  const configured = process.env.DSH_HOME
  const base = typeof configured === 'string' && configured.trim().length > 0 ? configured : join(homedir(), '.dsh')
  return resolve(base)
}

/** @returns the absolute path of this plugin's data directory. */
function dataDir() {
  return join(resolveDshHome(), 'dsh-session-groups')
}

/** @returns the absolute path of the plugin's sidecar file. */
function storePath() {
  return join(dataDir(), 'groups.v1.json')
}

/** @returns a fresh empty document. */
function emptyStore() {
  return { revision: 0, groups: [], assignments: {} }
}

/**
 * Coerce a stored document into the shape this version understands, dropping
 * entries that cannot be read. A damaged file therefore degrades to an empty
 * document instead of blocking the sidebar.
 * @param raw - parsed JSON of unknown shape.
 * @returns the normalized document plus an optional warning code.
 */
function normalizeStore(raw) {
  if (typeof raw !== 'object' || raw === null) return { store: emptyStore(), warning: 'unreadable' }
  const revision = Number.isSafeInteger(raw.revision) && raw.revision >= 0 ? raw.revision : 0
  const groups = []
  if (Array.isArray(raw.groups)) {
    for (const entry of raw.groups) {
      if (typeof entry !== 'object' || entry === null) continue
      const { id, workspaceId, name } = entry
      if (typeof id !== 'string' || typeof workspaceId !== 'string' || typeof name !== 'string') continue
      if (name.trim().length === 0) continue
      groups.push({ id, workspaceId, name, order: Number.isSafeInteger(entry.order) ? entry.order : groups.length })
    }
  }
  const assignments = {}
  if (typeof raw.assignments === 'object' && raw.assignments !== null && !Array.isArray(raw.assignments)) {
    for (const [sessionId, groupId] of Object.entries(raw.assignments)) {
      if (typeof groupId === 'string' && groupId.length > 0) assignments[sessionId] = groupId
    }
  }
  return { store: { revision, groups, assignments } }
}

/** Endpoints that only read, so they carry no revision. */
const READ_ONLY_ENDPOINTS = new Set(['state', 'client/ping', 'client/graph', 'client/error'])

/**
 * Validate a user-supplied group name.
 * @param value - raw name from the request.
 * @returns the trimmed name, or a stable error code.
 */
function normalizeName(value) {
  if (typeof value !== 'string') return { error: 'name-required' }
  const name = value.trim()
  if (name.length === 0) return { error: 'name-required' }
  if (name.length > NAME_MAX) return { error: 'name-too-long' }
  if (/[\u0000-\u001f\u007f]/.test(name)) return { error: 'name-illegal' }
  if (RESERVED_NAMES.has(name)) return { error: 'name-reserved' }
  return { name }
}

/**
 * Decide whether a request may touch the sidecar: loopback peer, and — when the
 * browser sends one — a same-origin `Origin`.
 * @param request - incoming Node request.
 * @returns whether the request is trusted.
 */
function isTrusted(request) {
  const address = request.socket?.remoteAddress ?? ''
  const loopback = address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1'
  if (!loopback) return false
  const origin = request.headers.origin
  if (origin === undefined) return true
  const host = request.headers.host
  if (typeof host !== 'string') return false
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

/** Write one JSON response. */
function send(response, status, body) {
  const payload = JSON.stringify(body)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
    'cache-control': 'no-store',
  })
  response.end(payload)
}

/** Read one JSON body with a small cap. */
async function readBody(request) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > 1_000_000) throw new Error('body-too-large')
    chunks.push(chunk)
  }
  if (size === 0) return {}
  const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('bad-request')
  return parsed
}

/** `webServer` serves the plugin-owned prefix the Client half posts to. */
export const inject = ['webServer']

/**
 * Host half of the bundle.
 * @param ctx - plugin context; `webServer` serves the plugin-owned prefix.
 */
export function apply(ctx) {
  /** @type {{ store: ReturnType<typeof emptyStore> | null, warning: string | undefined, chain: Promise<unknown> }} */
  const state = { store: null, warning: undefined, chain: Promise.resolve() }

  /** Load the sidecar once, quarantining a file that cannot be parsed. */
  async function load() {
    if (state.store !== null) return state.store
    const file = storePath()
    let text
    try {
      text = await readFile(file, 'utf8')
    } catch (error) {
      if (error?.code === 'ENOENT') {
        state.store = emptyStore()
        return state.store
      }
      throw error
    }
    try {
      const normalized = normalizeStore(JSON.parse(text))
      state.store = normalized.store
      state.warning = normalized.warning
    } catch {
      const quarantine = `${file}.corrupt-${Date.now()}`
      await rename(file, quarantine).catch(() => {})
      state.store = emptyStore()
      state.warning = 'recovered'
    }
    return state.store
  }

  /** Durable write: temp file, then rename over the primary. */
  async function persist(store) {
    const file = storePath()
    await mkdir(dataDir(), { recursive: true })
    const temporary = `${file}.tmp`
    await writeFile(temporary, `${JSON.stringify({ unit: UNIT, ...store }, null, 2)}\n`, 'utf8')
    await rename(temporary, file)
  }

  /** Run one read-modify-write against the store, serialized in-process. */
  function mutate(operation) {
    const next = state.chain.then(async () => {
      const store = await load()
      const result = operation(store)
      if (result?.error !== undefined) return { error: result.error }
      store.revision += 1
      await persist(store)
      return { value: result?.value }
    })
    state.chain = next.catch(() => {})
    return next
  }

  /** Snapshot sent to the Client after every successful call. */
  function view() {
    const store = state.store ?? emptyStore()
    return {
      revision: store.revision,
      groups: store.groups.map((group) => ({ ...group })),
      assignments: { ...store.assignments },
      ...(state.warning === undefined ? {} : { warning: state.warning }),
    }
  }

  /** Reject a write that was composed against another revision. */
  function conflict(payload) {
    const store = state.store ?? emptyStore()
    return payload.revision !== store.revision ? { error: 'revision-conflict' } : null
  }

  async function dispatch(endpoint, payload) {
    switch (endpoint) {
      case 'state':
        return { value: view() }

      case 'client/graph': {
        // Diagnostics: reports whether the Host's composed Client graph carries
        // this plugin's browser row.
        let text = ''
        try {
          const modules = ctx.get('clientModules')
          text = JSON.stringify(modules?.graph?.() ?? null)
        } catch (error) {
          return { value: { error: String(error?.message ?? error) } }
        }
        const needle = '@psz/dsh-session-groups'
        const index = text.indexOf(needle)
        return {
          value: {
            bytes: text.length,
            present: index >= 0,
            excerpt: index < 0 ? text.slice(0, 400) : text.slice(Math.max(0, index - 400), index + 200),
          },
        }
      }

      case 'client/error': {
        // Diagnostics: a render crash inside the browser half is otherwise only
        // visible in the page console; record it next to the sidecar.
        const at = new Date().toISOString()
        const file = join(dataDir(), '.client-error')
        try {
          await mkdir(dataDir(), { recursive: true })
          // Append rather than overwrite: two reports can arrive in the same tick, and
          // overwriting made their interleaving unreadable.
          await appendFile(file, `${at}\n${String(payload.message ?? '')}\n${String(payload.stack ?? '').slice(0, 4000)}\n---\n`, 'utf8')
        } catch {
          return { value: { at, written: false } }
        }
        return { value: { at, written: true } }
      }

      case 'client/ping': {
        // Diagnostics: proves from the Host side how far the browser half got.
        // `stage: "apply"` proves the bundle loaded and applied, `"mount"` proves
        // the panel rendered, and `"render"` records what the tree rendered with.
        const at = new Date().toISOString()
        const stage = typeof payload.stage === 'string' && /^[a-z]{3,12}$/.test(payload.stage) ? payload.stage : 'mount'
        const file = join(dataDir(), `.client-ping-${stage}`)
        try {
          await mkdir(dataDir(), { recursive: true })
          await writeFile(file, `${at}\n${String(payload.agent ?? '')}\n${String(payload.detail ?? '')}\n`, 'utf8')
        } catch (error) {
          return { value: { at, stage, written: false, error: String(error?.message ?? error) } }
        }
        return { value: { at, stage, written: true } }
      }

      case 'group/create': {
        const name = normalizeName(payload.name)
        if (name.error !== undefined) return { error: name.error }
        if (typeof payload.workspaceId !== 'string' || payload.workspaceId.length === 0) return { error: 'workspace-required' }
        const store = state.store ?? emptyStore()
        if (store.groups.some((group) => group.workspaceId === payload.workspaceId && group.name === name.name)) {
          return { error: 'name-taken' }
        }
        const id = `g-${randomUUID()}`
        return mutate((current) => {
          current.groups.push({ id, workspaceId: payload.workspaceId, name: name.name, order: -Date.now() })
          return { value: { groupId: id } }
        })
      }

      case 'group/rename': {
        const name = normalizeName(payload.name)
        if (name.error !== undefined) return { error: name.error }
        return mutate((current) => {
          const group = current.groups.find((entry) => entry.id === payload.groupId)
          if (group === undefined) return { error: 'group-not-found' }
          if (current.groups.some((entry) => entry.id !== group.id && entry.workspaceId === group.workspaceId && entry.name === name.name)) {
            return { error: 'name-taken' }
          }
          group.name = name.name
          return {}
        })
      }

      case 'group/delete':
        return mutate((current) => {
          const index = current.groups.findIndex((entry) => entry.id === payload.groupId)
          if (index < 0) return { error: 'group-not-found' }
          current.groups.splice(index, 1)
          for (const [sessionId, groupId] of Object.entries(current.assignments)) {
            if (groupId === payload.groupId) delete current.assignments[sessionId]
          }
          return {}
        })

      case 'group/reorder': {
        const order = Array.isArray(payload.groupIds) ? payload.groupIds.filter((id) => typeof id === 'string') : []
        return mutate((current) => {
          const scoped = current.groups.filter((group) => group.workspaceId === payload.workspaceId)
          if (scoped.length !== order.length) return { error: 'bad-request' }
          const byId = new Map(scoped.map((group) => [group.id, group]))
          if (order.some((id) => !byId.has(id))) return { error: 'bad-request' }
          order.forEach((id, index) => {
            byId.get(id).order = index
          })
          return {}
        })
      }

      case 'assign': {
        const sessionIds = Array.isArray(payload.sessionIds) ? payload.sessionIds.filter((id) => typeof id === 'string') : []
        if (sessionIds.length === 0) return { error: 'bad-request' }
        const groupId = payload.groupId
        if (groupId !== null && typeof groupId !== 'string') return { error: 'bad-request' }
        return mutate((current) => {
          if (groupId !== null && !current.groups.some((group) => group.id === groupId)) return { error: 'group-not-found' }
          for (const sessionId of sessionIds) {
            if (groupId === null) delete current.assignments[sessionId]
            else current.assignments[sessionId] = groupId
          }
          return {}
        })
      }

      case 'prune': {
        const workspaceIds = new Set(Array.isArray(payload.workspaceIds) ? payload.workspaceIds : [])
        const sessionIds = new Set(Array.isArray(payload.sessionIds) ? payload.sessionIds : [])
        return mutate((current) => {
          const kept = current.groups.filter((group) => workspaceIds.has(group.workspaceId))
          if (kept.length === current.groups.length) return {}
          current.groups = kept
          const live = new Set(current.groups.map((group) => group.id))
          for (const [sessionId, groupId] of Object.entries(current.assignments)) {
            if (!live.has(groupId) || !sessionIds.has(sessionId)) delete current.assignments[sessionId]
          }
          return {}
        })
      }

      default:
        return { error: 'unknown-endpoint' }
    }
  }

  async function handle(request, response) {
    if (!isTrusted(request)) {
      send(response, 403, { ok: false, error: 'forbidden' })
      return
    }
    if (request.method !== 'POST') {
      send(response, 405, { ok: false, error: 'method-not-allowed' })
      return
    }
    const pathname = new URL(request.url ?? '/', 'http://localhost').pathname
    if (!pathname.startsWith(`${ROUTE_PREFIX}/`)) {
      send(response, 404, { ok: false, error: 'not-found' })
      return
    }
    const endpoint = pathname.slice(ROUTE_PREFIX.length + 1)
    let payload
    try {
      payload = await readBody(request)
    } catch {
      send(response, 400, { ok: false, error: 'bad-request' })
      return
    }
    try {
      await load()
      if (!READ_ONLY_ENDPOINTS.has(endpoint)) {
        const stale = conflict(payload)
        if (stale !== null) {
          send(response, 409, { ok: false, ...stale, value: view() })
          return
        }
      }
      const result = await dispatch(endpoint, payload)
      if (result.error !== undefined) {
        send(response, 400, { ok: false, error: result.error, value: view() })
        return
      }
      send(response, 200, { ok: true, value: { ...view(), ...(result.value ?? {}) } })
    } catch (error) {
      send(response, 500, { ok: false, error: 'internal', detail: String(error?.message ?? error) })
    }
  }

  ctx.effect(() =>
    ctx.webServer.register({
      kind: 'prefix',
      path: ROUTE_PREFIX,
      handler: (request, response) => {
        void handle(request, response)
      },
    }),
  )
}

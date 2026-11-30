/**
 * Host-half contract tests.
 *
 * The Host half (`index.js`) owns the single durable sidecar and the plugin's HTTP
 * prefix. These tests drive it exactly as the browser does: register the route on a
 * fake `webServer`, post JSON, and read the `{ ok, value }` envelope. The file is
 * imported as-is, so a change in the route names, the envelope or the revision guard
 * fails here before the browser sees it.
 */
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { apply } from '../index.js'

/** Captured route handler of one Host instance. */
type Handler = (request: FakeRequest, response: FakeResponse) => void

class FakeRequest {
  readonly socket: { remoteAddress: string }

  constructor(
    readonly method: string,
    readonly url: string,
    readonly headers: Record<string, string>,
    private readonly body: string,
    address = '127.0.0.1',
  ) {
    this.socket = { remoteAddress: address }
  }

  async *[Symbol.asyncIterator](): AsyncGenerator<Buffer> {
    if (this.body !== '') yield Buffer.from(this.body)
  }
}

class FakeResponse {
  status = 0
  headers: Record<string, string> = {}
  body = ''
  /** Resolves once the Host ends the response. */
  readonly finished: Promise<void>
  private settle!: () => void

  constructor() {
    this.finished = new Promise((resolve) => {
      this.settle = resolve
    })
  }

  writeHead(status: number, headers: Record<string, string>): void {
    this.status = status
    this.headers = headers
  }

  end(payload: string): void {
    this.body = payload
    this.settle()
  }
}

interface Reply {
  status: number
  body: Record<string, unknown> & { ok?: boolean; error?: string; value?: Record<string, unknown> }
}

interface CallOptions {
  method?: string
  address?: string
  host?: string
  origin?: string
  rawBody?: string
}

/** One booted Host half attached to a temporary DSH home. */
interface Host {
  call(endpoint: string, payload?: unknown, options?: CallOptions): Promise<Reply>
}

let home = ''
const previousHome = process.env.DSH_HOME

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'dsg-host-'))
  process.env.DSH_HOME = home
})

afterEach(async () => {
  if (previousHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = previousHome
  await rm(home, { recursive: true, force: true })
})

/** Start one Host half and return its route-bound caller. */
function boot(): Host {
  let handler: Handler = () => {
    throw new Error('route was never registered')
  }
  apply({
    effect(callback: () => unknown) {
      callback()
      return () => {}
    },
    webServer: {
      register(route: { handler: Handler }) {
        handler = route.handler
        return () => {}
      },
    },
    get() {
      return undefined
    },
  } as never)
  return {
    async call(endpoint, payload = {}, options = {}) {
      const body = options.rawBody ?? JSON.stringify(payload)
      const request = new FakeRequest(
        options.method ?? 'POST',
        `/dsh-session-groups/api/${endpoint}`,
        {
          host: options.host ?? '127.0.0.1:8080',
          ...(options.origin === undefined ? {} : { origin: options.origin }),
        },
        body,
        options.address,
      )
      const response = new FakeResponse()
      handler(request, response)
      await response.finished
      return { status: response.status, body: JSON.parse(response.body) as Reply['body'] }
    },
  }
}

/** @returns the groups currently in the sidecar. */
async function readGroups(): Promise<Array<Record<string, unknown>>> {
  const text = await readFile(join(home, 'dsh-session-groups', 'groups.v1.json'), 'utf8')
  return (JSON.parse(text) as { groups: Array<Record<string, unknown>> }).groups
}

describe('state and the sidecar', () => {
  it('reports an empty document before the sidecar exists', async () => {
    const { status, body } = await boot().call('state')
    expect(status).toBe(200)
    expect(body.ok).toBe(true)
    expect(body.value).toEqual({ revision: 0, groups: [], assignments: {} })
  })

  it('persists a created group and serves it to the next Host instance', async () => {
    const first = boot()
    const created = await first.call('group/create', { workspaceId: 'w1', name: '  重构  ', revision: 0 })
    expect(created.status).toBe(200)
    const value = created.body.value as { revision: number; groups: Array<Record<string, unknown>> }
    expect(value.revision).toBe(1)
    expect(value.groups[0]).toMatchObject({ workspaceId: 'w1', name: '重构' })
    expect(String(value.groups[0]?.id)).toMatch(/^g-/)

    const second = boot()
    const state = await second.call('state')
    const restored = state.body.value as { revision: number; groups: Array<Record<string, unknown>> }
    expect(restored.revision).toBe(1)
    expect(restored.groups[0]).toMatchObject({ workspaceId: 'w1', name: '重构' })

    const raw = JSON.parse(await readFile(join(home, 'dsh-session-groups', 'groups.v1.json'), 'utf8'))
    expect(raw.unit).toEqual({ name: 'dsh-session-groups', version: 1 })
  })

  it('quarantines a corrupt sidecar instead of breaking the panel', async () => {
    const file = join(home, 'dsh-session-groups', 'groups.v1.json')
    await mkdir(join(home, 'dsh-session-groups'), { recursive: true })
    await writeFile(file, '{ not json', 'utf8')

    const state = await boot().call('state')
    expect(state.status).toBe(200)
    expect(state.body.value).toMatchObject({ revision: 0, groups: [], assignments: {}, warning: 'recovered' })
    const names = await readdir(join(home, 'dsh-session-groups'))
    expect(names.some((name) => name.startsWith('groups.v1.json.corrupt-'))).toBe(true)
  })
})

describe('group name rules', () => {
  it('trims, rejects empty/too-long/illegal names and the fixed bucket names', async () => {
    const host = boot()
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ workspaceId: 'w1', name: '   ', revision: 0 }, 'name-required'],
      [{ workspaceId: 'w1', name: 'x'.repeat(41), revision: 0 }, 'name-too-long'],
      [{ workspaceId: 'w1', name: 'a\u0001b', revision: 0 }, 'name-illegal'],
      [{ workspaceId: 'w1', name: '未分组', revision: 0 }, 'name-reserved'],
      [{ workspaceId: 'w1', name: 'Archived', revision: 0 }, 'name-reserved'],
    ]
    for (const [payload, error] of cases) {
      const reply = await host.call('group/create', payload)
      expect(reply.status, String(payload.name)).toBe(400)
      expect(reply.body.error).toBe(error)
    }
  })

  it('rejects a duplicate name in one workspace but allows it in another', async () => {
    const host = boot()
    expect((await host.call('group/create', { workspaceId: 'w1', name: '重构', revision: 0 })).status).toBe(200)
    const duplicate = await host.call('group/create', { workspaceId: 'w1', name: '重构', revision: 1 })
    expect(duplicate.status).toBe(400)
    expect(duplicate.body.error).toBe('name-taken')
    const other = await host.call('group/create', { workspaceId: 'w2', name: '重构', revision: 1 })
    expect(other.status).toBe(200)
  })

  it('does not let a rename steal another group name', async () => {
    const host = boot()
    const first = await host.call('group/create', { workspaceId: 'w1', name: 'A', revision: 0 })
    const second = await host.call('group/create', { workspaceId: 'w1', name: 'B', revision: 1 })
    const firstId = (first.body.value as { groups: Array<{ id: string }> }).groups[0]?.id
    const secondId = (second.body.value as { groups: Array<{ id: string }> }).groups[1]?.id
    const clash = await host.call('group/rename', { groupId: secondId, name: 'A', revision: 2 })
    expect(clash.status).toBe(400)
    expect(clash.body.error).toBe('name-taken')
    const kept = await host.call('group/rename', { groupId: firstId, name: 'A2', revision: 2 })
    expect(kept.status).toBe(200)
  })
})

describe('revision guard', () => {
  it('rejects a stale write and returns the current document', async () => {
    const host = boot()
    await host.call('group/create', { workspaceId: 'w1', name: 'A', revision: 0 })
    const stale = await host.call('group/create', { workspaceId: 'w1', name: 'B', revision: 0 })
    expect(stale.status).toBe(409)
    expect(stale.body.error).toBe('revision-conflict')
    expect((stale.body.value as { revision: number }).revision).toBe(1)
    expect((stale.body.value as { groups: unknown[] }).groups).toHaveLength(1)
  })
})

describe('group mutations', () => {
  it('reorders one workspace and rejects a foreign or partial id list', async () => {
    const host = boot()
    await host.call('group/create', { workspaceId: 'w1', name: 'A', revision: 0 })
    const second = await host.call('group/create', { workspaceId: 'w1', name: 'B', revision: 1 })
    const ids = (second.body.value as { groups: Array<{ id: string; order: number }> }).groups
      .slice()
      .sort((left, right) => left.order - right.order)
      .map((group) => group.id)

    const reordered = await host.call('group/reorder', { workspaceId: 'w1', groupIds: ids.slice().reverse(), revision: 2 })
    expect(reordered.status).toBe(200)
    const stored = (await readGroups()).slice().sort((left, right) => (left.order as number) - (right.order as number))
    expect(stored.map((group) => group.id)).toEqual(ids.slice().reverse())

    const partial = await host.call('group/reorder', { workspaceId: 'w1', groupIds: [ids[0]], revision: 3 })
    expect(partial.status).toBe(400)
    const foreign = await host.call('group/reorder', { workspaceId: 'w1', groupIds: ['g-missing', ids[0]], revision: 3 })
    expect(foreign.status).toBe(400)
  })

  it('deletes a group and returns its sessions to Ungrouped', async () => {
    const host = boot()
    const created = await host.call('group/create', { workspaceId: 'w1', name: 'A', revision: 0 })
    const groupId = (created.body.value as { groups: Array<{ id: string }> }).groups[0]?.id as string
    await host.call('assign', { sessionIds: ['s1', 's2'], groupId, revision: 1 })
    const deleted = await host.call('group/delete', { groupId, revision: 2 })
    expect(deleted.status).toBe(200)
    expect(deleted.body.value).toMatchObject({ groups: [], assignments: {} })
    const missing = await host.call('group/delete', { groupId, revision: 3 })
    expect(missing.body.error).toBe('group-not-found')
  })

  it('assigns, unassigns and rejects an unknown group', async () => {
    const host = boot()
    const created = await host.call('group/create', { workspaceId: 'w1', name: 'A', revision: 0 })
    const groupId = (created.body.value as { groups: Array<{ id: string }> }).groups[0]?.id as string
    const assigned = await host.call('assign', { sessionIds: ['s1'], groupId, revision: 1 })
    expect(assigned.body.value).toMatchObject({ assignments: { s1: groupId } })
    const cleared = await host.call('assign', { sessionIds: ['s1'], groupId: null, revision: 2 })
    expect(cleared.body.value).toMatchObject({ assignments: {} })
    const unknown = await host.call('assign', { sessionIds: ['s1'], groupId: 'g-missing', revision: 3 })
    expect(unknown.status).toBe(400)
    expect(unknown.body.error).toBe('group-not-found')
    const empty = await host.call('assign', { sessionIds: [], groupId, revision: 3 })
    expect(empty.body.error).toBe('bad-request')
  })

  it('prunes groups of gone workspaces and assignments of gone sessions', async () => {
    const host = boot()
    const first = await host.call('group/create', { workspaceId: 'w1', name: 'A', revision: 0 })
    const firstId = (first.body.value as { groups: Array<{ id: string }> }).groups[0]?.id as string
    const second = await host.call('group/create', { workspaceId: 'w2', name: 'B', revision: 1 })
    const secondId = (second.body.value as { groups: Array<{ id: string }> }).groups[1]?.id as string
    await host.call('assign', { sessionIds: ['s1', 's2'], groupId: firstId, revision: 2 })
    await host.call('assign', { sessionIds: ['s3'], groupId: secondId, revision: 3 })

    const pruned = await host.call('prune', { workspaceIds: ['w1'], sessionIds: ['s1'], revision: 4 })
    expect(pruned.status).toBe(200)
    expect(pruned.body.value).toMatchObject({
      groups: [expect.objectContaining({ id: firstId })],
      assignments: { s1: firstId },
    })
  })
})

describe('request trust and routing', () => {
  it('refuses non-loopback peers and cross-origin requests', async () => {
    const host = boot()
    const remote = await host.call('state', {}, { address: '10.0.0.7' })
    expect(remote.status).toBe(403)
    expect(remote.body.error).toBe('forbidden')
    const cross = await host.call('state', {}, { origin: 'http://evil.example' })
    expect(cross.status).toBe(403)
    const same = await host.call('state', {}, { origin: 'http://127.0.0.1:8080' })
    expect(same.status).toBe(200)
  })

  it('rejects non-POST, foreign paths and unknown endpoints', async () => {
    const host = boot()
    expect((await host.call('state', {}, { method: 'GET' })).status).toBe(405)
    const unknown = await host.call('nope', { revision: 0 })
    expect(unknown.status).toBe(400)
    expect(unknown.body.error).toBe('unknown-endpoint')
    const badBody = await host.call('state', {}, { rawBody: '[1,2]' })
    expect(badBody.status).toBe(400)
    expect(badBody.body.error).toBe('bad-request')
  })

  it('records client diagnostics next to the sidecar', async () => {
    const host = boot()
    const ping = await host.call('client/ping', { stage: 'apply', agent: 'tests', detail: 'boot' })
    expect(ping.body.value).toMatchObject({ stage: 'apply', written: true })
    const pingFile = await readFile(join(home, 'dsh-session-groups', '.client-ping-apply'), 'utf8')
    expect(pingFile).toContain('tests')

    const error = await host.call('client/error', { message: 'render: boom', stack: 'at x' })
    expect(error.body.value).toMatchObject({ written: true })
    const errorFile = await readFile(join(home, 'dsh-session-groups', '.client-error'), 'utf8')
    expect(errorFile).toContain('render: boom')
  })
})

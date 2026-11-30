/**
 * Browser data layer tests: the Host-route caller and the observable store.
 *
 * Every group fact the panel renders comes through these two modules, so the
 * revision guard is the contract that keeps two windows from overwriting each
 * other. `fetch` is stubbed; nothing here needs a running Harness.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SessionGroupsApi, type GroupsState } from '../src/features/session-groups/state.ts'
import { SessionGroupsStore } from '../src/features/session-groups/store.ts'

type FetchMock = ReturnType<typeof vi.fn>

const document = (overrides: Partial<GroupsState> = {}): GroupsState => ({
  revision: 0,
  groups: [],
  assignments: {},
  ...overrides,
})

/** Shape the route caller consumes; only `status` and `json` are read. */
function reply(body: unknown, status = 200): Response {
  return { status, json: async () => body } as unknown as Response
}

/** Parse the JSON body of one recorded fetch call. */
function sentBody(mock: FetchMock, call = 0): Record<string, unknown> {
  const init = mock.mock.calls[call]?.[1] as { body?: string } | undefined
  return JSON.parse(init?.body ?? '{}') as Record<string, unknown>
}

let fetchMock: FetchMock

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('SessionGroupsApi', () => {
  it('posts to the Host prefix and unwraps the value envelope', async () => {
    const state = document({ revision: 3, groups: [{ id: 'g1', workspaceId: 'w1', name: 'A', order: 1 }] })
    fetchMock.mockResolvedValue(reply({ ok: true, value: state }))

    const api = new SessionGroupsApi()
    await expect(api.load()).resolves.toEqual(state)

    const [url, init] = fetchMock.mock.calls[0] as [string, { method: string; body: string }]
    expect(url).toBe('dsh-session-groups/api/state')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual({})
  })

  it('uses a caller-supplied prefix for every route', async () => {
    fetchMock.mockResolvedValue(reply({ ok: true, value: document() }))
    const api = new SessionGroupsApi('/custom/api')
    await api.assign(['s1'], null, 4)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/custom/api/assign')
    expect(sentBody(fetchMock)).toEqual({ sessionIds: ['s1'], groupId: null, revision: 4 })
  })

  it('turns a rejected envelope into an error carrying the Host code and state', async () => {
    const current = document({ revision: 9 })
    fetchMock.mockResolvedValue(reply({ ok: false, error: 'revision-conflict', value: current }, 409))

    const api = new SessionGroupsApi()
    await expect(api.create('w1', 'A', 8)).rejects.toMatchObject({
      message: 'revision-conflict',
      code: 'revision-conflict',
      state: current,
    })
  })

  it('fails with bad-response when the Host returns no JSON', async () => {
    fetchMock.mockResolvedValue({ status: 500, json: async () => { throw new Error('not json') } } as unknown as Response)
    const api = new SessionGroupsApi()
    await expect(api.load()).rejects.toMatchObject({ code: 'internal' })
  })
})

describe('SessionGroupsStore', () => {
  it('starts loading, adopts the document and notifies once', async () => {
    fetchMock.mockResolvedValue(reply({ ok: true, value: document({ revision: 2 }) }))
    const store = new SessionGroupsStore()
    const listener = vi.fn()
    store.subscribe(listener)

    expect(store.getSnapshot()).toMatchObject({ phase: 'loading', state: { revision: 0 } })
    await store.refresh()

    expect(store.getSnapshot()).toMatchObject({ phase: 'ready', state: { revision: 2 } })
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('keeps a stable snapshot while the document does not change', async () => {
    const state = document({ revision: 2 })
    fetchMock.mockResolvedValue(reply({ ok: true, value: state }))
    const store = new SessionGroupsStore()
    const listener = vi.fn()
    store.subscribe(listener)

    await store.refresh()
    const snapshot = store.getSnapshot()
    await store.refresh()
    expect(store.getSnapshot()).toBe(snapshot)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('adopts the Host document after a stale write and reports failure', async () => {
    const current = document({ revision: 5, groups: [{ id: 'g1', workspaceId: 'w1', name: 'A', order: 1 }] })
    fetchMock.mockResolvedValue(reply({ ok: false, error: 'revision-conflict', value: current }, 409))

    const store = new SessionGroupsStore()
    await expect(store.create('w1', 'B')).resolves.toBe(false)

    expect(store.getSnapshot()).toMatchObject({ phase: 'error', state: { revision: 5 } })
    expect(sentBody(fetchMock)).toEqual({ workspaceId: 'w1', name: 'B', revision: 0 })
  })

  it('composes the next write against the adopted revision', async () => {
    fetchMock
      .mockResolvedValueOnce(reply({ ok: true, value: document({ revision: 5 }) }))
      .mockResolvedValueOnce(reply({ ok: false, error: 'revision-conflict', value: document({ revision: 6 }) }, 409))
      .mockResolvedValueOnce(reply({ ok: true, value: document({ revision: 7 }) }))

    const store = new SessionGroupsStore()
    await store.refresh()
    await expect(store.rename('g1', 'A')).resolves.toBe(false)
    await expect(store.rename('g1', 'A')).resolves.toBe(true)

    expect(sentBody(fetchMock, 1)).toEqual({ groupId: 'g1', name: 'A', revision: 5 })
    expect(sentBody(fetchMock, 2)).toEqual({ groupId: 'g1', name: 'A', revision: 6 })
  })

  it('routes every command to its Host endpoint with the current revision', async () => {
    fetchMock.mockResolvedValue(reply({ ok: true, value: document({ revision: 1 }) }))
    const store = new SessionGroupsStore()
    await store.refresh()

    await store.create('w1', 'A')
    await store.rename('g1', 'B')
    await store.remove('g1')
    await store.reorder('w1', ['g2', 'g1'])
    await store.assign(['s1', 's2'], 'g1')
    await store.prune(['w1'], ['s1'])

    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      'dsh-session-groups/api/state',
      'dsh-session-groups/api/group/create',
      'dsh-session-groups/api/group/rename',
      'dsh-session-groups/api/group/delete',
      'dsh-session-groups/api/group/reorder',
      'dsh-session-groups/api/assign',
      'dsh-session-groups/api/prune',
    ])
  })

  it('stops notifying after unsubscribe', async () => {
    fetchMock.mockResolvedValue(reply({ ok: true, value: document({ revision: 1 }) }))
    const store = new SessionGroupsStore()
    const listener = vi.fn()
    const unsubscribe = store.subscribe(listener)
    unsubscribe()
    await store.refresh()
    expect(listener).not.toHaveBeenCalled()
  })

  it('surfaces a failed read as the error phase without losing the last document', async () => {
    fetchMock
      .mockResolvedValueOnce(reply({ ok: true, value: document({ revision: 4 }) }))
      .mockRejectedValueOnce(new Error('offline'))
    const store = new SessionGroupsStore()
    await store.refresh()
    await store.refresh()
    expect(store.getSnapshot()).toMatchObject({ phase: 'error', state: { revision: 4 } })
  })
})

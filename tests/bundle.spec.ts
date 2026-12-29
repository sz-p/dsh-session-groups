/**
 * Loader artifact smoke test.
 *
 * The browser half must be a loader closure factory (`window.__ModuleLoader__.load`)
 * whose only requires are the shipped externals, and whose factory yields `apply` /
 * `inject`. This catches a broken committed artifact even when no Harness is running;
 * `tools/check.mjs` validates the same shape, this suite validates that the bundle
 * actually evaluates.
 */
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { describe, expect, it } from 'vitest'

interface LoadedModule {
  apply: unknown
  inject: readonly string[]
}

function loadBundle(): { id: string; module: LoadedModule } {
  const code = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  let captured: { id: string; factory: (require: (id: string) => unknown) => LoadedModule } | undefined
  const window = {
    __ModuleLoader__: {
      load: (definition: typeof captured) => { captured = definition },
    },
    addEventListener: () => undefined,
  }
  const noop = () => undefined
  // React is only executed while rendering, which this test never does; component
  // modules are referenced at import time, so every export may be a function.
  const primitiveProxy = (): unknown => new Proxy(function () {}, {
    get: (_target, property) => (property === 'then' ? undefined : primitiveProxy()),
    apply: () => null,
    construct: () => ({}),
  })
  const react = new Proxy(function () {}, {
    get: (_target, property) => {
      if (property === 'createElement') return () => null
      if (property === 'Fragment') return Symbol.for('fragment')
      if (property === 'useSyncExternalStore') return (_subscribe: unknown, get: () => unknown) => get()
      return noop
    },
  })
  const jsxRuntime = { jsx: () => null, jsxs: () => null, Fragment: Symbol.for('fragment') }
  const store = { defineStore: () => ({}), createSnapshotStore: () => ({ getSnapshot: () => ({}), subscribe: () => noop, set: noop }) }
  class Service { constructor(..._args: unknown[]) {} }
  const requireExternal = (specifier: string): unknown => {
    switch (specifier) {
      case 'react': return react
      case 'react/jsx-runtime': return jsxRuntime
      case '@deepseek-ai/dsh-client-store': return store
      case '@deepseek-ai/dsh-client-ui-primitives/client': return primitiveProxy()
      case '@deepseek-ai/cordis': return { Service }
      default: throw new Error(`unexpected external: ${specifier}`)
    }
  }
  vm.runInNewContext(code, {
    window,
    console,
    require: requireExternal,
    fetch: () => Promise.resolve({ ok: true, json: async () => ({}) }),
    setTimeout,
    clearTimeout,
    queueMicrotask,
    AbortController,
    AbortSignal,
    URL,
    TextEncoder,
    TextDecoder,
  })
  if (captured === undefined) throw new Error('bundle did not call window.__ModuleLoader__.load')
  return { id: captured.id, module: captured.factory(requireExternal) }
}

describe('lib/client.js loader artifact', () => {
  it('evaluates as a loader closure factory and exports apply/inject', () => {
    const { id, module: loaded } = loadBundle()
    expect(id).toBe('@psz/dsh-session-groups')
    expect(typeof loaded.apply).toBe('function')
    expect(loaded.inject).toEqual(expect.arrayContaining(['slots', 'sessions', 'workspaces', 'locale']))
    expect(loaded.inject).not.toContain('@deepseek-ai/dsh-client-ui-workspace')
  })
})

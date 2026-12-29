#!/usr/bin/env node
/**
 * Live check for the takeover client.
 *
 * `pnpm test` covers the pure modules; this script covers the four behaviours that only
 * exist once the real Harness is running:
 *
 *   1. an archived session opens on the first click and stays open;
 *   2. foreign `sidebar.session.row.leading` entries still reach the shipped row
 *      (via `tests/fixtures/seat-probe`);
 *   3. the section scroller keeps working with the group layer's extra rows;
 *   4. session-row focus and the shipped menu's keyboard navigation still work.
 *
 * It also replays the group CRUD / drag / collapse flows so a build cannot pass the
 * unit suite while the rendered panel is broken.
 *
 * Everything runs against a throwaway `DSH_HOME` under `.tmp/live-check` and a headless
 * Chrome on a private debugging port; the running desktop instance is not touched.
 *
 * Usage:
 *   node tools/live-check.mjs             # seed from ~/.dsh, run, clean up
 *   node tools/live-check.mjs --no-seed   # blank profile (no archived/show-more checks)
 *   node tools/live-check.mjs --keep      # keep the temp home, screenshots and logs
 *
 * Environment overrides:
 *   DSH_APP               Desktop install dir (default %LOCALAPPDATA%\Programs\DeepSeek Harness or /Applications/DeepSeek Harness.app)
 *   DSH_BIN / DSH_CLI     CLI path (defaults to the installed Desktop app)
 *   CHROME_PATH           Chrome/Edge executable
 *   DSH_REAL_HOME         source home to seed from (default ~/.dsh)
 */
import { spawn, spawnSync } from 'node:child_process'
import { createServer } from 'node:net'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, cpSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const TMP = join(ROOT, '.tmp', 'live-check')
const LIVE_HOME = join(TMP, 'home')
const PROFILE = join(LIVE_HOME, 'profiles', 'web')
const PROBE = join(ROOT, 'tests', 'fixtures', 'seat-probe')
const SEED = !process.argv.includes('--no-seed')
const KEEP = process.argv.includes('--keep')

const checks = []
const logs = []
const check = (name, ok, detail = '') => {
  checks.push({ name, ok, detail })
  logs.push(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail === '' ? '' : ` — ${detail}`}`)
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail === '' ? '' : ` — ${detail}`}`)
}
const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms))

// Tool discovery ---------------------------------------------------------------------
const LOCAL_APPDATA = process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local')
const IS_MAC = process.platform === 'darwin'
const APP = process.env.DSH_APP ?? (IS_MAC
  ? '/Applications/DeepSeek Harness.app'
  : join(LOCAL_APPDATA, 'Programs', 'DeepSeek Harness'))
const DESKTOP_EXE = process.env.DSH_BIN ?? (IS_MAC
  ? join(APP, 'Contents', 'MacOS', 'DeepSeek Harness')
  : join(APP, 'DeepSeek Harness.exe'))
const CLI_JS = join(APP, IS_MAC ? 'Contents' : '', 'Resources', 'app.asar', 'dsh', 'node_modules',
  '@deepseek-ai', 'dsh-desktop-host', 'lib', 'cli.js')

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  ].filter(Boolean)
  return candidates.find((path) => existsSync(path))
}

const CHROME = findChrome()
if (CHROME === undefined) throw new Error('no Chrome/Edge executable found; set CHROME_PATH')
if (!existsSync(DESKTOP_EXE) && process.env.DSH_CLI === undefined) {
  throw new Error(`DSH desktop executable not found at ${DESKTOP_EXE}; set DSH_BIN or DSH_CLI`)
}

/** CLI command line, using the desktop binary as Node so no .cmd/shell quoting is needed. */
function cliArgs(args) {
  if (process.env.DSH_CLI !== undefined) return { command: process.env.DSH_CLI, args, shell: true }
  return {
    command: DESKTOP_EXE,
    args: ['--expose-internals', CLI_JS, ...args],
    shell: false,
    env: { ELECTRON_RUN_AS_NODE: '1' },
  }
}

function runCli(args) {
  const spec = cliArgs(args)
  const result = spawnSync(spec.command, spec.args, {
    cwd: ROOT,
    env: { ...process.env, ...spec.env, DSH_HOME: LIVE_HOME },
    shell: spec.shell ?? false,
    encoding: 'utf8',
  })
  if (result.status !== 0) {
    throw new Error(`CLI failed (${result.status}): ${args.join(' ')}\n${result.stdout ?? ''}\n${result.stderr ?? ''}`)
  }
}

// Temp home --------------------------------------------------------------------------
function freshDir(path) {
  rmSync(path, { recursive: true, force: true, maxRetries: 8, retryDelay: 400 })
  mkdirSync(path, { recursive: true })
}

function findWorkspaceRegistry() {
  const realHome = process.env.DSH_REAL_HOME ?? join(homedir(), '.dsh')
  const registryPath = join(realHome, 'storages', 'workspace.json')
  if (!existsSync(registryPath)) return undefined
  return { realHome, registryPath, registry: JSON.parse(readFileSync(registryPath, 'utf8')) }
}

/** Index every real session directory by its session id. */
function indexSessionDirs(realHome) {
  const index = new Map()
  const sessionsRoot = join(realHome, 'sessions')
  if (!existsSync(sessionsRoot)) return index
  for (const bucket of readdirSync(sessionsRoot)) {
    const bucketPath = join(sessionsRoot, bucket)
    if (!statSync(bucketPath).isDirectory()) continue
    for (const entry of readdirSync(bucketPath)) {
      const entryPath = join(bucketPath, entry)
      if (!statSync(entryPath).isDirectory()) continue
      index.set(entry, entryPath)
    }
  }
  return index
}

function seedHome() {
  const found = findWorkspaceRegistry()
  if (found === undefined) return { seeded: false, reason: 'no ~/.dsh workspace registry' }
  const { realHome, registry } = found
  // Workspace storage v3 keeps folders under the environment table instead of
  // `Workspace.path`; older v2 stores keep a single `path` on the workspace.
  const environments = registry.tables.environments
  const archived = new Set(registry.global.archivedSessionIds ?? [])
  const entries = Object.entries(registry.tables.workspaces ?? {})
    .map(([workspaceId, workspace]) => {
      const paths = workspace.defaultEnvironmentId === undefined
        ? (workspace.path === undefined ? [] : [workspace.path])
        : (environments?.[workspace.defaultEnvironmentId]?.resources ?? [])
          .map(resource => resource.path)
          .filter(Boolean)
      return {
        workspaceId,
        workspace,
        paths,
        unarchived: workspace.sessionIds.filter((id) => !archived.has(id)).length,
      }
    })
  const primary = entries.find(({ paths }) =>
    paths.some(path => resolve(path).toLowerCase() === resolve(ROOT).toLowerCase()))
  if (primary === undefined) return { seeded: false, reason: `no workspace registered for ${ROOT}` }
  // The repo's workspace may hold only archived sessions after normal use. Add one
  // helper workspace with at least two unarchived sessions so the drag-reorder check
  // still has a source and target in one Ungrouped bucket.
  const helper = entries
    .filter((entry) => entry.workspaceId !== primary.workspaceId && entry.unarchived >= 2)
    .sort((left, right) => right.unarchived - left.unarchived)[0]
  const { workspaceId, workspace } = primary
  // Fold the helper's unarchived Sessions into the primary (auto-expanded) Workspace
  // in the throwaway home only, so the reorder check runs on visible rows.
  const helperUnarchived = helper === undefined
    ? []
    : helper.workspace.sessionIds.filter((id) => !archived.has(id))
  const seededWorkspace = {
    ...workspace,
    sessionIds: [...new Set([...workspace.sessionIds, ...helperUnarchived])],
  }
  const sessionDirs = indexSessionDirs(realHome)
  const keptIds = seededWorkspace.sessionIds.filter((id) => sessionDirs.has(id))

  const sessionsRoot = join(LIVE_HOME, 'sessions')
  mkdirSync(sessionsRoot, { recursive: true })
  for (const id of keptIds) {
    const source = sessionDirs.get(id)
    const bucket = dirname(source).slice(join(realHome, 'sessions').length + 1)
    cpSync(source, join(sessionsRoot, bucket, id), { recursive: true })
  }

  // Only this workspace's projections: other workspaces still render as headers, but a
  // missing projection keeps rows the harness does not need out of the list (and avoids
  // 404s for logs from the real home).
  const projcache = join(realHome, 'storages', 'session_projcache', 'sessions')
  const liveProjcache = join(LIVE_HOME, 'storages', 'session_projcache', 'sessions')
  mkdirSync(liveProjcache, { recursive: true })
  if (existsSync(projcache)) {
    for (const id of keptIds) {
      for (const name of [`${id}.json`, `${id.replace(/^session-/, '')}.json`]) {
        const source = join(projcache, name)
        if (existsSync(source)) {
          cpSync(source, join(liveProjcache, name))
          break
        }
      }
    }
  }

  const environmentId = workspace.defaultEnvironmentId
  const environment = environmentId === undefined ? undefined : environments?.[environmentId]
  const selectedIds = new Set(keptIds)
  const minimal = {
    unit: registry.unit,
    global: {
      initialized: true,
      // v3 selects workspaces by id and has no defaultWorkspaceId; keep the v2
      // field only for a store that still uses it.
      ...(environment === undefined ? { defaultWorkspaceId: workspaceId } : {}),
      workspaceIds: [workspaceId],
      archivedSessionIds: [...archived].filter((id) => selectedIds.has(id)),
      pinnedSessionIds: (registry.global.pinnedSessionIds ?? []).filter((id) => selectedIds.has(id)),
    },
    tables: {
      workspaces: { [workspaceId]: seededWorkspace },
      ...(environment === undefined ? {} : { environments: { [environmentId]: environment } }),
    },
  }
  mkdirSync(join(LIVE_HOME, 'storages'), { recursive: true })
  writeFileSync(join(LIVE_HOME, 'storages', 'workspace.json'), JSON.stringify(minimal, null, 2), 'utf8')
  return { seeded: true, workspaceId, sessions: keptIds.length }
}

// pnpm has to run for `link:` installs; the user's npmrc may point `cafile` at a file
// pnpm's native build rejects, so give it a copy without that single line.
function prepareNpmrc() {
  const userNpmrc = join(homedir(), '.npmrc')
  const lines = existsSync(userNpmrc)
    ? readFileSync(userNpmrc, 'utf8').split(/\r?\n/).filter((line) => !/^\s*cafile\s*=/.test(line))
    : ['registry=https://registry.npmjs.org/']
  const path = join(TMP, 'npmrc')
  writeFileSync(path, `${lines.join('\n')}\n`, 'utf8')
  return path
}

function installPlugin(target) {
  const spec = cliArgs(['plugin', '--profile', 'web', 'add', `link:${target}`])
  const result = spawnSync(spec.command, spec.args, {
    cwd: ROOT,
    env: {
      ...process.env,
      ...spec.env,
      DSH_HOME: LIVE_HOME,
      npm_config_userconfig: join(TMP, 'npmrc'),
    },
    shell: spec.shell ?? false,
    encoding: 'utf8',
  })
  if (result.status !== 0) {
    throw new Error(`install ${target} failed:\n${result.stdout ?? ''}\n${result.stderr ?? ''}`)
  }
}

/** Register both bundles in the generated profile manifest. */
function registerBundles() {
  const manifestPath = join(PROFILE, 'package.json')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const bundles = manifest.dsh?.profile?.bundles ?? []
  for (const name of ['@psz/dsh-session-groups', '@local/dsh-seat-probe']) {
    if (!bundles.includes(name)) bundles.push(name)
  }
  manifest.dsh = { ...manifest.dsh, profile: { ...manifest.dsh?.profile, bundles } }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
}

// CDP client -------------------------------------------------------------------------
async function freePort() {
  return new Promise((resolvePromise, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolvePromise(port))
    })
  })
}

class Cdp {
  constructor(socket) {
    this.socket = socket
    this.nextId = 0
    this.pending = new Map()
    this.exceptions = []
    this.consoleErrors = []
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data)
      if (message.id !== undefined) {
        const entry = this.pending.get(message.id)
        if (entry === undefined) return
        this.pending.delete(message.id)
        if (message.error !== undefined) entry.reject(new Error(JSON.stringify(message.error)))
        else entry.resolve(message.result)
        return
      }
      if (message.method === 'Runtime.exceptionThrown') {
        this.exceptions.push(message.params.exceptionDetails?.text ?? 'exception')
      }
      if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
        this.consoleErrors.push(message.params.entry.text)
      }
    })
  }

  static async open(url, port) {
    const deadline = Date.now() + 20000
    let version
    while (Date.now() < deadline) {
      try {
        version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()
        break
      } catch {
        await sleep(250)
      }
    }
    if (version === undefined) throw new Error('Chrome DevTools endpoint did not come up')
    const created = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })
    const page = await created.json()
    const socket = new WebSocket(page.webSocketDebuggerUrl)
    await new Promise((resolvePromise, reject) => {
      socket.addEventListener('open', resolvePromise, { once: true })
      socket.addEventListener('error', reject, { once: true })
    })
    const cdp = new Cdp(socket)
    await cdp.send('Runtime.enable')
    await cdp.send('Page.enable')
    await cdp.send('Log.enable')
    await cdp.send('Page.bringToFront')
    try { await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }) } catch {}
    return cdp
  }

  send(method, params = {}, timeoutMs = 45000) {
    return new Promise((resolvePromise, reject) => {
      const id = ++this.nextId
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`CDP timeout: ${method}`))
      }, timeoutMs)
      this.pending.set(id, {
        resolve: (value) => { clearTimeout(timer); resolvePromise(value) },
        reject: (error) => { clearTimeout(timer); reject(error) },
      })
      this.socket.send(JSON.stringify({ id, method, params }))
    })
  }

  async eval(expression) {
    const result = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (result.exceptionDetails !== undefined) {
      throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text ?? 'evaluate failed')
    }
    return result.result.value
  }

  async waitFor(expression, timeoutMs = 20000) {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      try {
        if (await this.eval(expression)) return true
      } catch {}
      await sleep(400)
    }
    return false
  }

  async key(key, code, windowsVirtualKeyCode) {
    for (const type of ['keyDown', 'keyUp']) {
      await this.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode, nativeVirtualKeyCode: windowsVirtualKeyCode })
    }
  }

  async screenshot(path) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(path, Buffer.from(data, 'base64'))
  }

  close() {
    try { this.socket.close() } catch {}
  }
}

// Scenarios --------------------------------------------------------------------------
/** Click the workspace-row plus that starts a group draft. */
function workspaceCreate() {
  return `(() => {
  // Prefer the workspace of an Ungrouped bucket that already carries session rows:
  // the group and the drag source must belong to the same workspace.
  const busy = [...document.querySelectorAll('[data-group-kind="ungrouped"]')]
    .find(candidate => candidate.parentElement.querySelectorAll('[data-row-key^="session:"]').length > 0)
  const workspaceId = busy?.getAttribute('data-row-key')?.slice('dsg-group:'.length).split('::')[0]
  const row = workspaceId === undefined
    ? document.querySelector('[data-row-key^="workspace:"]')
    : document.querySelector('[data-row-key="workspace:' + workspaceId + '"]')
  if (row === null) return false
  const button = [...row.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? '').includes('新建分组'))
  if (button === undefined) return false
  button.click()
  return true
})()`
}

const PICK_MENU = (text) => `(() => {
  const item = [...document.querySelectorAll('.dsg-menuItem')].find(b => b.textContent.includes(${JSON.stringify(text)}))
  if (item === undefined) return false
  item.click()
  return true
})()`

const TYPE_NAME = (name) => `(() => {
  const input = document.querySelector('.dsg-nameInput')
  if (input === null) return false
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  setter.call(input, ${JSON.stringify(name)})
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  return true
})()`

/** The first Ungrouped bucket that actually carries session rows. */
const POPULATED_UNGROUPED = `(() => {
  const rows = [...document.querySelectorAll('[data-group-kind="ungrouped"]')]
  return rows.find(row => row.parentElement.querySelectorAll('[data-row-key^="session:"]').length > 0) ?? null
})()`

/** An Ungrouped bucket holding at least two ordinary rows that can exchange order. */
const REORDERABLE_UNGROUPED = `(() => {
  const rows = [...document.querySelectorAll('[data-group-kind="ungrouped"]')]
  return rows.find((row) => {
    const sessions = [...row.parentElement.querySelectorAll('[data-row-key^="session:"]')]
      .filter(n => !n.className.includes('archived') && (n.querySelector('[class*="_title"]')?.textContent ?? '') !== '新会话')
    return sessions.length >= 2
  }) ?? null
})()`

const GROUP_TEXT = `JSON.stringify([...document.querySelectorAll('[data-row-key^="dsg-group:"]')].map(n => ({
  key: n.getAttribute('data-row-key'), kind: n.getAttribute('data-group-kind'),
  expanded: n.getAttribute('aria-expanded'),
  count: n.querySelector('.dsg-groupCount')?.textContent ?? null,
  title: n.querySelector('[class*="_title"]')?.textContent ?? null,
  textContent: n.textContent.replace(/\\s+/g, ' ').trim().slice(0, 120)
})))`

/**
 * Dismiss the release-notes / account onboarding modals a fresh profile shows. They are
 * `aria-modal` and mark the app inert, which would block keyboard checks even though
 * programmatic clicks still go through.
 */
async function dismissOverlays(cdp) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const clicked = await cdp.eval(`(() => {
      const dialogs = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')]
      for (const dialog of dialogs) {
        const close = dialog.querySelector('button[aria-label="关闭"]')
        if (close !== null) { close.click(); return 'close' }
        const fallback = [...dialog.querySelectorAll('button')]
          .find(b => ['继续', '开始使用', '稍后', '关闭'].includes(b.textContent.trim()))
        if (fallback !== undefined) { fallback.click(); return 'text' }
      }
      const continueButton = [...document.querySelectorAll('button')]
        .find(b => b.textContent.trim() === '继续')
      if (continueButton !== undefined) { continueButton.click(); return 'continue' }
      return null
    })()`)
    if (clicked === null) break
    await sleep(800)
  }
  for (let wait = 0; wait < 20; wait += 1) {
    if (!(await cdp.eval(`document.querySelector('[role="dialog"][aria-modal="true"]') !== null`))) return true
    await sleep(300)
  }
  return false
}

async function run() {
  freshDir(TMP)
  mkdirSync(join(LIVE_HOME, 'profiles'), { recursive: true })
  const seed = SEED ? seedHome() : { seeded: false, reason: '--no-seed' }
  console.log(`seed: ${seed.seeded ? `${seed.sessions} session(s), workspace ${seed.workspaceId}` : seed.reason}`)

  prepareNpmrc()
  installPlugin(ROOT)
  installPlugin(PROBE)
  registerBundles()

  const port = await freePort()
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    `--remote-debugging-port=${port}`, `--user-data-dir=${join(TMP, 'chrome')}`, 'about:blank',
  ], { stdio: 'ignore' })

  const cli = cliArgs(['web', '--no-open', '--port', '0'])
  const server = spawn(cli.command, cli.args, {
    cwd: ROOT,
    env: { ...process.env, ...cli.env, DSH_HOME: LIVE_HOME },
    shell: cli.shell ?? false,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let serverLog = ''
  server.stdout.on('data', (chunk) => { serverLog += chunk })
  server.stderr.on('data', (chunk) => { serverLog += chunk })

  let url
  const serverDeadline = Date.now() + 90000
  while (Date.now() < serverDeadline && url === undefined) {
    const match = /dsh web: (http:\/\/\S+)/.exec(serverLog)
    if (match !== null) url = match[1]
    else await sleep(250)
  }
  if (url === undefined) {
    console.error(serverLog)
    throw new Error('the live web instance did not print its URL')
  }

  const cdp = await Cdp.open(url, port)
  let failure = null
  try {
    await sleep(12000)
    // A fresh profile shows release notes and the "开始使用" account gate; both mark the
    // app inert until dismissed.
    const dismissed = await dismissOverlays(cdp)
    check('first-run onboarding was dismissed', dismissed === true)
    await sleep(800)
    // The sidebar can be rail-collapsed at the default 764px window; keep it wide so
    // the group menu opens on-screen and its hover state is reachable.
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 960, deviceScaleFactor: 1, mobile: false })
    await sleep(500)
    await cdp.waitFor(`document.querySelector('[data-row-key^="dsg-group:"]') !== null`, 30000)
    if (seed.seeded) await cdp.waitFor(`document.querySelector('[data-row-key$="::archived"]') !== null`, 20000)
    // The seeded sessions can arrive after the first workspace header; the group must
    // be created in a workspace whose Ungrouped bucket actually holds rows.
    await cdp.waitFor(`[...document.querySelectorAll('[data-row-key^="workspace:"]')].some(row => {
      const ungrouped = row.parentElement.querySelector('[data-row-key$="::ungrouped"]')
      return ungrouped !== null && ungrouped.parentElement.querySelectorAll('[data-row-key^="session:"]').length > 0
    })`, 30000)

    // 1. Buckets ---------------------------------------------------------------------
    const groups = JSON.parse(await cdp.eval(GROUP_TEXT))
    check('fixed Ungrouped bucket renders', groups.some((group) => group.kind === 'ungrouped'))
    if (seed.seeded) {
      check('Archived bucket renders with rows', groups.some((group) => group.kind === 'archived' && Number(group.count ?? 0) > 0))
    }

    // 2. Group CRUD ------------------------------------------------------------------
    const ungroupedMenu = await cdp.eval(`(() => {
      const row = document.querySelector('[data-row-key$="::ungrouped"]')
      if (row === null) return 'missing'
      return [...row.querySelectorAll('button')].some(b => (b.getAttribute('aria-label') ?? '').includes('菜单'))
    })()`)
    check('the fixed Ungrouped bucket has no more-menu button', ungroupedMenu === false, String(ungroupedMenu))

    const createOpened = await cdp.eval(workspaceCreate())
    await sleep(400)
    const draft = await cdp.eval(`(() => {
      const row = document.querySelector('[data-group-kind="draft"]')
      const input = row?.querySelector('.dsg-nameInput') ?? null
      return {
        row: row !== null,
        input: input !== null,
        inPlace: input !== null && input.closest('[data-row-key]') === row,
      }
    })()`)
    check('workspace plus opens an in-place group draft', createOpened === true && draft.row && draft.input && draft.inPlace, JSON.stringify(draft))
    await cdp.eval(TYPE_NAME('LiveGroup'))
    await cdp.waitFor(`document.querySelectorAll('[data-group-kind="custom"]').length > 0`, 12000)
    const stateText = await cdp.eval(`fetch('dsh-session-groups/api/state', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).then(r => r.text())`)
    let stateValue = null
    try { stateValue = JSON.parse(stateText) } catch {}
    const created = (stateValue?.value?.groups ?? []).some((group) => group.name === 'LiveGroup')
      && (await cdp.eval(`document.querySelectorAll('[data-group-kind="custom"]').length > 0`))
    check('the draft commits a custom group', created, `draft=${JSON.stringify(draft)} state=${stateText}`)

    // 3. Drag a non-blank session into it -------------------------------------------
    const dragged = await cdp.eval(`(() => {
      const titleOf = node => (node.querySelector('[class*="_title"]')?.textContent ?? '').trim()
      const target = document.querySelector('[data-group-kind="custom"]')
      if (target === null) return null
      const targetKey = target.getAttribute('data-row-key')
      const workspaceId = targetKey.slice('dsg-group:'.length).split('::')[0]
      const ungrouped = document.querySelector('[data-row-key="dsg-group:' + workspaceId + '::ungrouped"]')
      if (ungrouped === null) return null
      const source = [...ungrouped.parentElement.querySelectorAll('[data-row-key^="session:"]')]
        .find(n => !n.className.includes('archived') && titleOf(n) !== '新会话')
      if (source === undefined) return null
      const id = source.getAttribute('data-row-key').slice('session:'.length)
      const dataTransfer = new DataTransfer()
      dataTransfer.setData('text/plain', id)
      window.__dsgDrag = dataTransfer
      source.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer }))
      return { id, target: targetKey, workspaceId }
    })()`)
    await sleep(500)
    if (dragged !== null) {
      await cdp.eval(`(() => {
        const target = document.querySelector(${JSON.stringify(`[data-row-key="${dragged.target}"]`)})
        const source = document.querySelector(${JSON.stringify(`[data-row-key="session:${dragged.id}"]`)})
        if (target === null) return false
        const dataTransfer = window.__dsgDrag instanceof DataTransfer ? window.__dsgDrag : new DataTransfer()
        dataTransfer.setData('text/plain', ${JSON.stringify(dragged.id)})
        const rect = target.getBoundingClientRect()
        const options = { bubbles: true, cancelable: true, dataTransfer, clientY: rect.top + rect.height / 2 }
        target.dispatchEvent(new DragEvent('dragover', options))
        target.dispatchEvent(new DragEvent('drop', options))
        source?.dispatchEvent(new DragEvent('dragend', options))
        return true
      })()`)
    }
    await sleep(1800)
    const dragLanded = dragged === null ? false : await cdp.eval(`(() => {
      const target = document.querySelector(${JSON.stringify(`[data-row-key="${dragged.target}"]`)})
      const wrapper = target?.parentElement
      return wrapper !== undefined && wrapper.querySelectorAll('[data-row-key^="session:"]').length === 1
    })()`)
    const dragDetail = dragged === null ? 'source/target missing' : JSON.stringify({
      source: dragged.id,
      target: dragged.target,
      landed: dragLanded,
      targetRows: await cdp.eval(`(() => {
        const target = document.querySelector(${JSON.stringify(`[data-row-key="${dragged.target}"]`)})
        return target === null ? -1 : target.parentElement.querySelectorAll('[data-row-key^="session:"]').length
      })()`),
      state: await cdp.eval(`fetch('dsh-session-groups/api/state', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).then(r => r.text())`),
    })
    check('drag a session into a custom group', dragged !== null && dragLanded, dragDetail)

    // 4. Collapse keeps the count ----------------------------------------------------
    await cdp.eval(`document.querySelector('[data-group-kind="custom"]').click()`)
    await sleep(400)
    const collapsed = await cdp.eval(`(() => {
      const row = document.querySelector('[data-group-kind="custom"]')
      return row.getAttribute('aria-expanded') === 'false'
        && row.parentElement.querySelectorAll('[data-row-key^="session:"]').length === 0
        && (row.querySelector('.dsg-groupCount')?.textContent ?? '') === '1'
    })()`)
    await cdp.eval(`document.querySelector('[data-group-kind="custom"]').click()`)
    await sleep(400)
    const reexpanded = await cdp.eval(`(() => {
      const row = document.querySelector('[data-group-kind="custom"]')
      return row.getAttribute('aria-expanded') === 'true' && row.parentElement.querySelectorAll('[data-row-key^="session:"]').length === 1
    })()`)
    check('collapse hides rows but keeps the count; expand restores', collapsed && reexpanded)

    // 5. Rename in place (opened from the group row's right-click menu) --------------
    const renameMenuOpened = await cdp.eval(`(() => {
      const row = document.querySelector('[data-group-kind="custom"]')
      if (row === null) return false
      const rect = row.getBoundingClientRect()
      // Keep the synthetic menu inside the viewport so its items are hit-testable.
      row.dispatchEvent(new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: Math.max(8, Math.min(rect.left + 40, window.innerWidth - 168)),
        clientY: Math.max(8, Math.min(rect.top + 16, window.innerHeight - 120)),
      }))
      return true
    })()`)
    await sleep(300)
    const customMenuItems = JSON.parse(await cdp.eval(`JSON.stringify([...document.querySelectorAll('.dsg-menuItem')].map(b => b.textContent))`))
    const customMenuShape = await cdp.eval(`(() => {
      const menu = document.querySelector('.dsg-menu')
      return {
        icons: menu?.querySelectorAll('.dsg-menuItemIcon svg').length ?? 0,
        separators: menu?.querySelectorAll('.dsg-menuSeparator').length ?? 0,
      }
    })()`)
    const customMenuMetrics = JSON.parse(await cdp.eval(`(() => {
      const menu = document.querySelector('.dsg-menu')
      const item = menu?.querySelector('.dsg-menuItem')
      if (menu === null || item === null || item === undefined) return null
      const cs = getComputedStyle(menu)
      const ci = getComputedStyle(item)
      return JSON.stringify({ width: cs.width, minWidth: cs.minWidth, radius: cs.borderRadius, itemHeight: ci.height, itemRadius: ci.borderRadius, gap: ci.gap })
    })()`))
    const groupDangerRect = await cdp.eval(`(() => {
      const menu = document.querySelector('.dsg-menu')
      const danger = menu === null ? undefined : [...menu.querySelectorAll('.dsg-menuItem')].find(b => (b.textContent ?? '').includes('删除'))
      if (danger === undefined) return null
      const rect = danger.getBoundingClientRect()
      return JSON.stringify({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 })
    })()`)
    let customMenuDangerHover = null
    if (groupDangerRect !== null) {
      const point = JSON.parse(groupDangerRect)
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y })
      await sleep(250)
      customMenuDangerHover = JSON.parse(await cdp.eval(`(() => {
        const menu = document.querySelector('.dsg-menu')
        const danger = menu === null ? undefined : [...menu.querySelectorAll('.dsg-menuItem')].find(b => (b.textContent ?? '').includes('删除'))
        if (danger === undefined) return null
        const cs = getComputedStyle(danger)
        return JSON.stringify({ background: cs.backgroundColor, color: cs.color })
      })()`))
    }
    // Read the theme's error token through the browser instead of pinning the
    // literal from one DSH release; the token's rendered color changed in 0.4.
    const themeDangerColor = await cdp.eval(`(() => {
      const probe = document.createElement('span')
      probe.style.color = 'var(--dsw-alias-state-error-primary)'
      document.body.appendChild(probe)
      const color = getComputedStyle(probe).color
      probe.remove()
      return color
    })()`)
    await cdp.eval(PICK_MENU('重命名'))
    await sleep(300)
    const renameInPlace = await cdp.eval(`(() => {
      const row = document.querySelector('[data-group-kind="custom"]')
      const input = row?.querySelector('.dsg-nameInput') ?? null
      if (input === null) return null
      const field = input.getBoundingClientRect()
      const line = row.getBoundingClientRect()
      return {
        sameRow: input.closest('[data-row-key]') === row,
        insideVertically: field.top >= line.top - 1 && field.bottom <= line.bottom + 1,
      }
    })()`)
    await cdp.eval(TYPE_NAME('重命名组'))
    await sleep(1600)
    check(
      'right-click opens the group menu with only rename and delete',
      renameMenuOpened === true
        && customMenuItems.length === 2
        && customMenuItems.some((text) => text.includes('重命名'))
        && customMenuItems.some((text) => text.includes('删除分组'))
        && !customMenuItems.some((text) => /上移|下移/.test(text)),
      JSON.stringify(customMenuItems),
    )
    check(
      'group menu matches the workspace menu width, radius, icons and danger hover',
      customMenuShape.icons === 2
        && customMenuShape.separators === 1
        && customMenuMetrics !== null
        && customMenuMetrics.width === '144px'
        && customMenuMetrics.radius === '16px'
        && customMenuMetrics.itemHeight === '34px'
        && customMenuMetrics.itemRadius === '12px'
        && customMenuDangerHover !== null
        && customMenuDangerHover.color === themeDangerColor
        && /0\.05\)$/.test(customMenuDangerHover.background),
      JSON.stringify({ shape: customMenuShape, menu: customMenuMetrics, hover: customMenuDangerHover }),
    )
    check('rename opens the name field in the group row', renameInPlace !== null && renameInPlace.sameRow && renameInPlace.insideVertically, JSON.stringify(renameInPlace))
    check('rename a group', await cdp.eval(`(() => {
      const row = document.querySelector('[data-group-kind="custom"]')
      return (row?.querySelector('[class*="_title"]')?.textContent ?? '') === '重命名组'
    })()`))

    // 6. Delete returns the session to Ungrouped ------------------------------------
    const hadCustomBeforeDelete = await cdp.eval(`document.querySelectorAll('[data-group-kind="custom"]').length > 0`)
    await cdp.eval(`(() => {
      const row = document.querySelector('[data-group-kind="custom"]')
      ;[...row.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? '').includes('菜单')).click()
      return true
    })()`)
    await sleep(300)
    await cdp.eval(PICK_MENU('删除分组'))
    await sleep(1600)
    const deleteShape = await cdp.eval(`(() => {
      const ungrouped = ${POPULATED_UNGROUPED}
      return {
        custom: document.querySelectorAll('[data-group-kind="custom"]').length,
        confirm: document.querySelector('.dsg-confirm') !== null,
        rows: ungrouped === null ? 0 : ungrouped.parentElement.querySelectorAll('[data-row-key^="session:"]').length,
      }
    })()`)
    check(
      'delete removes the group immediately and returns sessions to Ungrouped',
      hadCustomBeforeDelete && deleteShape.custom === 0 && deleteShape.confirm === false && deleteShape.rows > 0,
      JSON.stringify({
        ...deleteShape,
        state: await cdp.eval(`fetch('dsh-session-groups/api/state', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).then(r => r.text())`),
        bucket: await cdp.eval(`(() => {
          const row = document.querySelector('[data-row-key$="::ungrouped"]')
          return row === null ? 'no ungrouped' : row.parentElement.outerHTML.slice(0, 500)
        })()`),
      }),
    )

    // 6a. Session-row drag reorder inside a bucket ----------------------------------
    const reorderBefore = JSON.parse(await cdp.eval(`(() => {
      const ungrouped = ${REORDERABLE_UNGROUPED}
      const rows = [...ungrouped.parentElement.querySelectorAll('[data-row-key^="session:"]')]
        .filter(n => !n.className.includes('archived') && (n.querySelector('[class*="_title"]')?.textContent ?? '') !== '新会话')
      return JSON.stringify(rows.map(n => n.getAttribute('data-row-key')))
    })()`))
    const sessionReorder = await cdp.eval(`(() => {
      const ungrouped = ${REORDERABLE_UNGROUPED}
      const rows = [...ungrouped.parentElement.querySelectorAll('[data-row-key^="session:"]')]
        .filter(n => !n.className.includes('archived') && (n.querySelector('[class*="_title"]')?.textContent ?? '') !== '新会话')
      if (rows.length < 2) return null
      const source = rows.at(-2)
      const target = rows.at(-1)
      const dataTransfer = new DataTransfer()
      source.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer }))
      const rect = target.getBoundingClientRect()
      return {
        source: source.getAttribute('data-row-key'),
        target: target.getAttribute('data-row-key'),
        clientY: rect.bottom - 2,
      }
    })()`)
    await sleep(500)
    if (sessionReorder !== null) {
      const targetSelector = `[data-row-key="${sessionReorder.target}"]`
      const sourceSelector = `[data-row-key="${sessionReorder.source}"]`
      await cdp.eval(`(() => {
        const target = document.querySelector(${JSON.stringify(targetSelector)})
        const source = document.querySelector(${JSON.stringify(sourceSelector)})
        const dataTransfer = new DataTransfer()
        const options = { bubbles: true, cancelable: true, dataTransfer, clientY: ${JSON.stringify(sessionReorder.clientY)} }
        target.dispatchEvent(new DragEvent('dragover', options))
        target.dispatchEvent(new DragEvent('drop', options))
        source?.dispatchEvent(new DragEvent('dragend', options))
        return true
      })()`)
    }
    await sleep(1800)
    const reorderAfter = JSON.parse(await cdp.eval(`(() => {
      const ungrouped = ${REORDERABLE_UNGROUPED}
      const rows = [...ungrouped.parentElement.querySelectorAll('[data-row-key^="session:"]')]
        .filter(n => !n.className.includes('archived') && (n.querySelector('[class*="_title"]')?.textContent ?? '') !== '新会话')
      return JSON.stringify(rows.map(n => n.getAttribute('data-row-key')))
    })()`))
    check(
      'session rows reorder by dragging within a bucket',
      sessionReorder !== null
        && reorderBefore.length >= 2
        && reorderAfter.length >= 2
        && reorderAfter.at(-2) === reorderBefore.at(-1)
        && reorderAfter.at(-1) === reorderBefore.at(-2),
      `before=${JSON.stringify(reorderBefore.slice(-2))} after=${JSON.stringify(reorderAfter.slice(-2))}`,
    )

    // 6b. Custom-group drag reorder -------------------------------------------------
    const createGroup = async (name) => {
      await cdp.eval(workspaceCreate())
      await sleep(300)
      await cdp.eval(TYPE_NAME(name))
      await cdp.waitFor(`[...document.querySelectorAll('[data-group-kind="custom"]')].some(n => n.textContent.includes(${JSON.stringify(name)}))`, 12000)
    }
    await createGroup('OrderA')
    await createGroup('OrderB')
    const orderBefore = JSON.parse(await cdp.eval(`JSON.stringify(
      [...document.querySelectorAll('[data-group-kind="custom"]')].map(n => n.textContent.replace(/\\s+/g, ' ').trim())
    )`))
    const reorderDispatched = await cdp.eval(`(() => {
      const rows = [...document.querySelectorAll('[data-group-kind="custom"]')]
      if (rows.length < 2) return false
      const source = rows[0]
      const target = rows.at(-1)
      const dataTransfer = new DataTransfer()
      dataTransfer.setData('application/x-dsh-session-group', source.getAttribute('data-group-id'))
      const rect = target.getBoundingClientRect()
      const options = { bubbles: true, cancelable: true, dataTransfer, clientY: rect.bottom - 1 }
      source.dispatchEvent(new DragEvent('dragstart', options))
      target.dispatchEvent(new DragEvent('dragover', options))
      target.dispatchEvent(new DragEvent('drop', options))
      source.dispatchEvent(new DragEvent('dragend', options))
      return true
    })()`)
    await sleep(1800)
    const orderAfter = JSON.parse(await cdp.eval(`JSON.stringify(
      [...document.querySelectorAll('[data-group-kind="custom"]')].map(n => n.textContent.replace(/\\s+/g, ' ').trim())
    )`))
    check(
      'custom groups reorder by dragging a row around a sibling',
      reorderDispatched === true
        && orderBefore.length === 2
        && orderAfter.length === 2
        && orderAfter[0] === orderBefore[1]
        && orderAfter[1] === orderBefore[0],
      `before=${JSON.stringify(orderBefore)} after=${JSON.stringify(orderAfter)}`,
    )

    // 7. Seat probe ------------------------------------------------------------------
    const probe = await cdp.eval(`JSON.stringify({
      count: document.querySelectorAll('[data-seat-probe]').length,
      rows: [...document.querySelectorAll('[data-seat-probe]')].map(n => n.closest('[data-row-key]')?.getAttribute('data-row-key') ?? null)
    })`)
    const probeInfo = JSON.parse(probe)
    check('foreign row-seat entries reach the shipped row', probeInfo.count > 0 && probeInfo.rows.every((key) => key?.startsWith('session:')))

    // 8. Archived first click (seeded) ----------------------------------------------
    if (seed.seeded) {
      const target = await cdp.eval(`(() => {
        const row = [...document.querySelectorAll('[data-row-key^="session:"]')].find(n => n.className.includes('archived'))
        if (row === undefined) return null
        row.click()
        return row.getAttribute('data-row-key')
      })()`)
      await sleep(600)
      const immediate = await cdp.eval(`document.querySelector('[data-row-key^="session:"][aria-selected="true"]')?.getAttribute('data-row-key') ?? null`)
      await sleep(3200)
      const settled = await cdp.eval(`document.querySelector('[data-row-key^="session:"][aria-selected="true"]')?.getAttribute('data-row-key') ?? null`)
      check('archived session opens on first click and stays selected', target !== null && immediate === target && settled === target)

      // 9. Show more / collapse -----------------------------------------------------
      const overflow = await cdp.eval(`(() => {
        const button = [...document.querySelectorAll('button')].find(b => b.textContent.startsWith('展开其余'))
        if (button === undefined) return null
        const wrapper = button.parentElement
        return { text: button.textContent, rows: wrapper.querySelectorAll('[data-row-key^="session:"]').length }
      })()`)
      await cdp.eval(`([...document.querySelectorAll('button')].find(b => b.textContent.startsWith('展开其余'))).click()`)
      await sleep(500)
      const afterOne = await cdp.eval(`(() => {
        const group = document.querySelector('[data-row-key$="::archived"]')?.parentElement
        return group === null || group === undefined ? 0 : group.querySelectorAll('[data-row-key^="session:"]').length
      })()`)
      for (let i = 0; i < 6; i += 1) {
        const more = await cdp.eval(`[...document.querySelectorAll('button')].some(b => b.textContent.startsWith('展开其余'))`)
        if (!more) break
        await cdp.eval(`([...document.querySelectorAll('button')].find(b => b.textContent.startsWith('展开其余'))).click()`)
        await sleep(400)
      }
      const allShown = await cdp.eval(`(() => {
        const group = document.querySelector('[data-row-key$="::archived"]')?.parentElement
        const collapse = [...document.querySelectorAll('button')].some(b => b.textContent === '收起')
        return { rows: group === null || group === undefined ? 0 : group.querySelectorAll('[data-row-key^="session:"]').length, collapse }
      })()`)
      await cdp.eval(`([...document.querySelectorAll('button')].find(b => b.textContent === '收起')).click()`)
      await sleep(500)
      const folded = await cdp.eval(`(() => {
        const group = document.querySelector('[data-row-key$="::archived"]')?.parentElement
        return group === null || group === undefined ? 0 : group.querySelectorAll('[data-row-key^="session:"]').length
      })()`)
      const firstStep = overflow === null ? 0 : afterOne - overflow.rows
      // With at most the step size (5) hidden rows, one click intentionally reveals
      // everything; the multi-click path only exists while more than 5 stay hidden.
      const revealsAllInOneStep = afterOne === allShown.rows && firstStep > 0 && firstStep <= 5
      check(
        'Show more adds rows in steps and folds back',
        overflow !== null
          && afterOne > overflow.rows
          && allShown.collapse
          && (allShown.rows > afterOne || revealsAllInOneStep)
          && folded === overflow.rows,
        `start=${overflow?.rows ?? 'n/a'} afterOne=${afterOne} all=${allShown.rows} folded=${folded}`,
      )
    }

    // 10. Scrolling ------------------------------------------------------------------
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 480, deviceScaleFactor: 1, mobile: false })
    await sleep(800)
    const scroll = await cdp.eval(`(() => {
      const listArea = [...document.querySelectorAll('*')].find(el => /listArea/.test(String(el.className)) && el.scrollHeight > el.clientHeight + 1)
      const outer = [...document.querySelectorAll('*')].find(el => /scrollArea/.test(String(el.className)) && getComputedStyle(el).overflowY === 'auto')
      if (listArea === undefined || outer === undefined) return { ok: false }
      listArea.scrollTop = listArea.scrollHeight
      outer.scrollTop = outer.scrollHeight
      const last = [...document.querySelectorAll('[data-row-key^="workspace:"]')].at(-1)
      const header = document.querySelector('[data-sidebar-workspace-header]')
      const rect = last?.getBoundingClientRect() ?? null
      return {
        ok: true,
        listScrollable: listArea.scrollHeight > listArea.clientHeight,
        outerScrollable: outer.scrollHeight > outer.clientHeight,
        lastVisible: rect !== null && rect.top < window.innerHeight && rect.bottom > 0,
        headerVisible: header !== null && header.getBoundingClientRect().top > -1,
      }
    })()`)
    check('section scroller reaches the last row and keeps the header visible', scroll.ok === true && scroll.listScrollable && scroll.lastVisible && scroll.headerVisible, JSON.stringify(scroll))

    // 11. Keyboard -------------------------------------------------------------------
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 960, deviceScaleFactor: 1, mobile: false })
    await sleep(500)
    const focus = await cdp.eval(`(() => {
      const row = [...document.querySelectorAll('[data-row-key^="session:"]')].find(n => !n.className.includes('archived'))
      row.focus()
      return document.activeElement === row
    })()`)
    check('session rows keep keyboard focus', focus === true)

    await cdp.eval(`(() => {
      const row = document.querySelector('[data-row-key^="workspace:"]')
      ;[...row.querySelectorAll('button')].find(b => b.getAttribute('aria-haspopup') === 'menu').click()
      return true
    })()`)
    await sleep(400)
    const menuOpened = await cdp.eval(`document.activeElement?.getAttribute('role') === 'menuitem'`)
    const first = await cdp.eval(`(document.activeElement?.innerText ?? '').trim()`)
    await cdp.eval(`document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))`)
    await sleep(250)
    const second = await cdp.eval(`(document.activeElement?.innerText ?? '').trim()`)
    await cdp.eval(`document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))`)
    await sleep(300)
    const menuClosed = await cdp.eval(`document.querySelectorAll('[role="menuitem"]').length === 0`)
    check('shipped menu opens focused and navigates with the keyboard', menuOpened && second !== first && menuClosed, `${first} -> ${second}`)

    // 12. Diagnostics ----------------------------------------------------------------
    const errorLog = join(LIVE_HOME, 'dsh-session-groups', '.client-error')
    const diagnostics = existsSync(errorLog) ? readFileSync(errorLog, 'utf8') : ''
    check('no render/apply failure was reported', !/render:|apply threw|unhandled rejection/i.test(diagnostics))
    check('no uncaught page exception', cdp.exceptions.length === 0, cdp.exceptions.slice(0, 2).join(' | '))
  } catch (error) {
    failure = error
    try { await cdp.screenshot(join(TMP, 'failure.png')) } catch {}
    console.error(error)
  } finally {
    cdp.close()
    if (process.platform === 'win32') {
      for (const child of [server.pid, chrome.pid]) {
        try { spawnSync('taskkill', ['/PID', String(child), '/T', '/F'], { stdio: 'ignore' }) } catch {}
      }
    } else {
      server.kill('SIGTERM')
      chrome.kill('SIGTERM')
    }
  }

  // Chrome releases its user-data-dir asynchronously after taskkill.
  await sleep(1500)
  if (!KEEP && failure === null) {
    try {
      rmSync(TMP, { recursive: true, force: true, maxRetries: 6, retryDelay: 400 })
    } catch (error) {
      console.warn(`could not remove ${TMP}: ${String(error.message)}`)
    }
  } else {
    console.log(`artifacts kept in ${TMP}`)
  }

  const failed = checks.filter((entry) => !entry.ok)
  console.log(`\n${checks.length - failed.length}/${checks.length} live checks passed`)
  if (failure !== null) process.exitCode = 1
  else if (failed.length > 0) process.exitCode = 1
}

await run()

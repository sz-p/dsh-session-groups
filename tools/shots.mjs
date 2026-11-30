#!/usr/bin/env node
/**
 * README screenshot capture.
 *
 * `pnpm live` proves the panel works; this script produces the demo image the README
 * embeds. It launches the real Desktop runtime against a throwaway `DSH_HOME`, seeds this
 * repository's own session history, files it into demo groups through the plugin's
 * sidecar, and photographs the sidebar:
 *
 *   docs/images/sidebar-groups.png  light theme, workspace → groups → sessions
 *
 * Nothing here is hand-drawn: the frame is a live render of the shipped bundle. The
 * seeding is demo data only — the running desktop instance and its `~/.dsh` are never
 * written, only read to copy session logs into the temporary home.
 *
 * Usage:
 *   node tools/shots.mjs                  # capture into docs/images
 *   node tools/shots.mjs --keep           # keep the temp home, chrome profile and logs
 *   node tools/shots.mjs --out <dir>      # write elsewhere
 *   node tools/shots.mjs --workspace <id> # seed a specific workspace id
 *
 * Environment overrides (same as `tools/live-check.mjs`):
 *   DSH_APP, DSH_BIN, DSH_CLI, CHROME_PATH, DSH_REAL_HOME
 */
import { spawn, spawnSync } from 'node:child_process'
import { createServer } from 'node:net'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, cpSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const TMP = join(ROOT, '.tmp', 'shots')
const LIVE_HOME = join(TMP, 'home')
const PROFILE = join(LIVE_HOME, 'profiles', 'web')
const KEEP = process.argv.includes('--keep')
const OUT_ARG = process.argv.indexOf('--out')
if (OUT_ARG > 0 && process.argv[OUT_ARG + 1] === undefined) throw new Error('--out needs a directory')
const OUT = OUT_ARG > 0 ? resolve(process.argv[OUT_ARG + 1]) : join(ROOT, 'docs', 'images')
const WORKSPACE_ARG = process.argv.indexOf('--workspace')
if (WORKSPACE_ARG > 0 && process.argv[WORKSPACE_ARG + 1] === undefined) throw new Error('--workspace needs an id')
const WORKSPACE_ID = WORKSPACE_ARG > 0 ? process.argv[WORKSPACE_ARG + 1] : undefined

/** Demo group names, in display order, with the session titles they collect. */
const DEMO_GROUPS = [
  { name: '侧栏与分组', match: /迭代开发|缩进/ },
  { name: '交互细节', match: /下拉菜单|归档会话|分组切换|展开收起|视图选项|阴影/ },
  { name: '发布与文档', match: /发布|Git|README|CHANGELOG/ },
]
/** Sessions moved to the Archived bucket so it has rows worth showing. */
const DEMO_ARCHIVED = /重写\s*Git\s*提交|底部阴影/

const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms))

// Tool discovery ---------------------------------------------------------------------
const LOCAL_APPDATA = process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local')
const APP = process.env.DSH_APP ?? join(LOCAL_APPDATA, 'Programs', 'DeepSeek Harness')
const DESKTOP_EXE = process.env.DSH_BIN ?? join(APP, 'DeepSeek Harness.exe')
const CLI_JS = join(APP, 'resources', 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'cli.js')

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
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

// Demo home --------------------------------------------------------------------------
function freshDir(path) {
  rmSync(path, { recursive: true, force: true, maxRetries: 8, retryDelay: 400 })
  mkdirSync(path, { recursive: true })
}

/** Read one session title out of its projection without loading the whole file. */
function readTitle(projectionPath) {
  const raw = readFileSync(projectionPath, 'utf8')
  const match = /"title"\s*:\s*\{[^{}]*?"val"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(raw)
  return match === null ? '' : JSON.parse(`"${match[1]}"`)
}

/**
 * This repository's checkout paths: the worktree the script runs from and the main
 * checkout it belongs to (a linked worktree lives under `.agents/worktrees/…`, while
 * DSH registers the main checkout as the workspace path).
 * @returns every absolute checkout path, lower-cased for comparison.
 */
function repositoryRoots() {
  const roots = new Set([ROOT])
  const listed = spawnSync('git', ['worktree', 'list', '--porcelain'], { cwd: ROOT, encoding: 'utf8' })
  if (listed.status === 0) {
    for (const line of listed.stdout.split(/\r?\n/)) {
      if (line.startsWith('worktree ')) roots.add(resolve(line.slice('worktree '.length)))
    }
  }
  return [...roots].map((path) => path.toLowerCase())
}

/**
 * Build the throwaway home: this repository's workspace, its sessions and projections,
 * a minimal workspace registry, and a demo `groups.v1.json` sidecar. A workspace other
 * than this repository is never used — screenshots must not publish someone else's
 * session titles.
 * @returns the workspace id and a short description of what was seeded.
 */
function seedHome() {
  const realHome = process.env.DSH_REAL_HOME ?? join(homedir(), '.dsh')
  const registryPath = join(realHome, 'storages', 'workspace.json')
  if (!existsSync(registryPath)) throw new Error(`no workspace registry at ${registryPath}`)
  const registry = JSON.parse(readFileSync(registryPath, 'utf8'))
  const workspaces = registry.tables.workspaces ?? {}
  const roots = repositoryRoots()
  const workspaceId = WORKSPACE_ID ?? Object.keys(workspaces).find((id) => {
    const path = workspaces[id].path
    return typeof path === 'string' && roots.includes(resolve(path).toLowerCase())
  })
  const workspace = workspaces[workspaceId]
  if (workspace === undefined) {
    const known = Object.entries(workspaces)
      .map(([id, entry]) => `  ${id}  ${String(entry.path)}`)
      .join('\n')
    throw new Error([
      `no DSH workspace is registered for this checkout (${roots.join(', ')}).`,
      'Open this repository once in DSH so it gets a workspace, or pass --workspace <id>.',
      `Registered workspaces:\n${known || '  (none)'}`,
    ].join('\n'))
  }

  const projectionRoot = join(realHome, 'storages', 'session_projcache', 'sessions')
  const titles = new Map()
  const ids = []
  for (const id of workspace.sessionIds ?? []) {
    const projection = [`${id}.json`, `${id.replace(/^session-/, '')}.json`]
      .map((name) => join(projectionRoot, name))
      .find((path) => existsSync(path))
    if (projection === undefined) continue
    titles.set(id, readTitle(projection))
    ids.push(id)
  }
  if (ids.length === 0) throw new Error(`workspace ${workspaceId} has no session projections to seed`)

  // Demo filing: this project's own work log, grouped by what each session touched.
  const groups = []
  const assignments = {}
  DEMO_GROUPS.forEach((entry, index) => {
    const groupId = `g-demo-${index + 1}`
    groups.push({ id: groupId, workspaceId, name: entry.name, order: index })
    for (const id of ids) {
      if (entry.match.test(titles.get(id) ?? '')) assignments[id] = groupId
    }
  })
  // Keep every demo group populated even when the local history drifted.
  let cursor = 0
  for (const group of groups) {
    for (;;) {
      const filled = Object.values(assignments).filter((value) => value === group.id).length
      if (filled >= 2 || cursor >= ids.length) break
      const id = ids[cursor]
      cursor += 1
      if (assignments[id] === undefined) assignments[id] = group.id
    }
  }

  const archived = ids.filter((id) => DEMO_ARCHIVED.test(titles.get(id) ?? ''))
  if (archived.length === 0) archived.push(...ids.slice(-2))
  for (const id of archived) delete assignments[id]

  const pinned = Object.entries(assignments).find(([, groupId]) => groupId === 'g-demo-2')?.[0]

  // Copy only this workspace: other workspaces still render as headers without rows.
  const sessionsRoot = join(LIVE_HOME, 'sessions')
  const liveProjections = join(LIVE_HOME, 'storages', 'session_projcache', 'sessions')
  mkdirSync(sessionsRoot, { recursive: true })
  mkdirSync(liveProjections, { recursive: true })
  const buckets = readdirSync(join(realHome, 'sessions'))
  for (const id of ids) {
    const source = buckets
      .map((bucket) => join(realHome, 'sessions', bucket, id))
      .find((path) => existsSync(path) && statSync(path).isDirectory())
    if (source !== undefined) {
      const bucket = dirname(source).slice(join(realHome, 'sessions').length + 1)
      cpSync(source, join(sessionsRoot, bucket, id), { recursive: true })
    }
    const projection = [`${id}.json`, `${id.replace(/^session-/, '')}.json`]
      .map((name) => join(projectionRoot, name))
      .find((path) => existsSync(path))
    if (projection !== undefined) cpSync(projection, join(liveProjections, projection.slice(projectionRoot.length + 1)))
  }

  const minimal = {
    unit: registry.unit,
    global: {
      initialized: true,
      defaultWorkspaceId: workspaceId,
      workspaceIds: [workspaceId],
      archivedSessionIds: archived,
      pinnedSessionIds: pinned === undefined ? [] : [pinned],
    },
    tables: { workspaces: { [workspaceId]: workspace } },
  }
  mkdirSync(join(LIVE_HOME, 'storages'), { recursive: true })
  writeFileSync(join(LIVE_HOME, 'storages', 'workspace.json'), JSON.stringify(minimal, null, 2), 'utf8')

  mkdirSync(join(LIVE_HOME, 'dsh-session-groups'), { recursive: true })
  writeFileSync(join(LIVE_HOME, 'dsh-session-groups', 'groups.v1.json'), `${JSON.stringify({
    unit: { name: 'dsh-session-groups', version: 1 },
    revision: 1,
    groups,
    assignments,
  }, null, 2)}\n`, 'utf8')

  return { workspaceId, sessions: ids.length, groups: groups.length, archived: archived.length }
}

// pnpm has to resolve `link:` installs; the user's npmrc may point `cafile` at a file
// pnpm's native build rejects, so give it a copy without that single line.
function prepareNpmrc() {
  const userNpmrc = join(homedir(), '.npmrc')
  const lines = existsSync(userNpmrc)
    ? readFileSync(userNpmrc, 'utf8').split(/\r?\n/).filter((line) => !/^\s*cafile\s*=/.test(line))
    : ['registry=https://registry.npmjs.org/']
  writeFileSync(join(TMP, 'npmrc'), `${lines.join('\n')}\n`, 'utf8')
}

function installPlugin() {
  const spec = cliArgs(['plugin', '--profile', 'web', 'add', `link:${ROOT}`])
  const result = spawnSync(spec.command, spec.args, {
    cwd: ROOT,
    env: { ...process.env, ...spec.env, DSH_HOME: LIVE_HOME, npm_config_userconfig: join(TMP, 'npmrc') },
    shell: spec.shell ?? false,
    encoding: 'utf8',
  })
  if (result.status !== 0) {
    throw new Error(`installing this repository into the throwaway profile failed:\n${result.stdout ?? ''}\n${result.stderr ?? ''}`)
  }
}

function registerBundle() {
  const manifestPath = join(PROFILE, 'package.json')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const bundles = manifest.dsh?.profile?.bundles ?? []
  if (!bundles.includes('@sz-p/dsh-session-groups')) bundles.push('@sz-p/dsh-session-groups')
  manifest.dsh = { ...manifest.dsh, profile: { ...manifest.dsh?.profile, bundles } }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
}

// CDP --------------------------------------------------------------------------------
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
      if (message.method === 'Runtime.exceptionThrown') this.exceptions.push(message.params.exceptionDetails?.text ?? 'exception')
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

  /** Capture one PNG of the current viewport, optionally clipped in CSS pixels. */
  async screenshot(path, clip) {
    const params = { format: 'png', captureBeyondViewport: false }
    if (clip !== undefined) params.clip = { ...clip, scale: 1 }
    const { data } = await this.send('Page.captureScreenshot', params)
    writeFileSync(path, Buffer.from(data, 'base64'))
  }

  close() {
    try { this.socket.close() } catch {}
  }
}

/**
 * Dismiss the release-notes / account onboarding modals a fresh profile shows. They are
 * `aria-modal` and mark the app inert, which would otherwise hide the sidebar's hover
 * treatment behind a dialog.
 */
async function dismissOverlays(cdp) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const clicked = await cdp.eval(`(() => {
      const dialogs = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')]
      for (const dialog of dialogs) {
        const close = dialog.querySelector('button[aria-label="关闭"]')
        if (close !== null) { close.click(); return 'close' }
        const fallback = [...dialog.querySelectorAll('button')]
          .find(b => ['继续', '开始使用', '稍后', '关闭', 'Continue', 'Get started', 'Later', 'Close'].includes(b.textContent.trim()))
        if (fallback !== undefined) { fallback.click(); return 'text' }
      }
      const continueButton = [...document.querySelectorAll('button')]
        .find(b => ['继续', 'Continue'].includes(b.textContent.trim()))
      if (continueButton !== undefined) { continueButton.click(); return 'continue' }
      return null
    })()`)
    if (clicked === null) break
    await sleep(900)
  }
  for (let wait = 0; wait < 20; wait += 1) {
    if (!(await cdp.eval(`document.querySelector('[role="dialog"][aria-modal="true"]') !== null`))) return true
    await sleep(300)
  }
  return false
}

/** Widen the sidebar so session titles are not all ellipsised; the handle is real UI. */
async function widenSidebar(cdp, extra = 72) {
  const handle = await cdp.eval(`(() => {
    const element = [...document.querySelectorAll('*')].find(n => getComputedStyle(n).cursor === 'col-resize')
    if (element === undefined) return null
    const rect = element.getBoundingClientRect()
    return { x: rect.x + rect.width / 2, edge: rect.x, y: Math.round(innerHeight / 2) }
  })()`)
  if (handle === null) return null
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: handle.x, y: handle.y, button: 'left', buttons: 1, clickCount: 1 })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: handle.x + extra, y: handle.y, button: 'left', buttons: 1 })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: handle.x + extra, y: handle.y, button: 'left', buttons: 0, clickCount: 1 })
  await sleep(800)
  return cdp.eval(`(() => {
    const element = [...document.querySelectorAll('*')].find(n => getComputedStyle(n).cursor === 'col-resize')
    return element === undefined ? null : element.getBoundingClientRect().x
  })()`)
}

/** Measure the part of the sidebar the screenshots frame. */
async function measure(cdp) {
  return JSON.parse(await cdp.eval(`JSON.stringify((() => {
    const rect = (element) => { const r = element.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, bottom: r.bottom } }
    const handle = [...document.querySelectorAll('*')].find(n => getComputedStyle(n).cursor === 'col-resize')
    const label = [...document.querySelectorAll('*')].find(n => n.childElementCount === 0 && n.textContent.trim() === '工作区')
    const groups = [...document.querySelectorAll('[data-row-key^="dsg-group:"]')]
    const sessions = [...document.querySelectorAll('[data-row-key^="session:"]')]
    return {
      edge: handle === undefined ? 280 : rect(handle).x,
      section: label === undefined ? null : rect(label.parentElement),
      groups: groups.map(el => ({ key: el.getAttribute('data-row-key'), kind: el.getAttribute('data-group-kind'), rect: rect(el) })),
      sessions: sessions.map(el => ({ key: el.getAttribute('data-row-key'), rect: rect(el) })),
    }
  })())`))
}

/** Pixel size of a PNG, read straight from its IHDR so no image library is needed. */
function pngSize(path) {
  const bytes = readFileSync(path)
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
}

async function run() {
  freshDir(TMP)
  mkdirSync(join(LIVE_HOME, 'profiles'), { recursive: true })
  mkdirSync(OUT, { recursive: true })
  const seeded = seedHome()
  console.log(`seed: ${seeded.sessions} session(s), ${seeded.groups} demo group(s), ${seeded.archived} archived`)

  prepareNpmrc()
  installPlugin()
  registerBundle()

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
  try {
    await sleep(12000)
    if (!(await dismissOverlays(cdp))) throw new Error('first-run onboarding could not be dismissed')
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1200, deviceScaleFactor: 2, mobile: false })
    await sleep(1200)
    if (!(await cdp.waitFor(`document.querySelector('[data-row-key^="dsg-group:"]') !== null`, 30000))) {
      throw new Error('the group rows never rendered')
    }

    await widenSidebar(cdp)
    const geometry = await measure(cdp)
    // Refuse to photograph a half-rendered panel: a screenshot that silently drops a
    // seeded group would be worse than no screenshot at all.
    const customRendered = geometry.groups.filter((group) => group.kind === 'custom').length
    if (customRendered !== seeded.groups) {
      throw new Error(`expected ${seeded.groups} custom group(s), the panel rendered ${customRendered}`)
    }
    if (seeded.archived > 0 && !geometry.groups.some((group) => group.kind === 'archived')) {
      throw new Error('the Archived bucket did not render')
    }
    if (geometry.sessions.length === 0) throw new Error('no session row rendered')
    const contentBottom = Math.max(
      ...geometry.groups.map((group) => group.rect.bottom),
      ...geometry.sessions.map((session) => session.rect.bottom),
    )
    const contentTop = geometry.section === null ? 200 : geometry.section.y - 4
    const frame = { x: 0, y: contentTop, width: geometry.edge, height: contentBottom + 10 - contentTop }

    // One frame: light theme, workspace → group → session ------------------------------
    const lightPath = join(OUT, 'sidebar-groups.png')
    await cdp.screenshot(lightPath, frame)
    console.log(`wrote ${lightPath} (${JSON.stringify(pngSize(lightPath))})`)
    if (cdp.exceptions.length > 0) console.warn(`page exceptions: ${cdp.exceptions.slice(0, 2).join(' | ')}`)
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

  await sleep(1200)
  if (KEEP) console.log(`artifacts kept in ${TMP}`)
  else {
    try { rmSync(TMP, { recursive: true, force: true, maxRetries: 6, retryDelay: 400 }) } catch (error) {
      console.warn(`could not remove ${TMP}: ${String(error.message)}`)
    }
  }
}

await run()

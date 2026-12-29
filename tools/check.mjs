/**
 * Repository self-check.
 *
 * Guards the invariants this plugin learned the hard way:
 *
 * 1. the manifest, the patch and the files on disk agree;
 * 2. the built artifact is a loader closure factory whose only external
 *    specifiers are the ones the shipped bundle itself requires;
 * 3. `dsh.client.inject` never names a Loader row this bundle disables — a
 *    dependency on a disabled client row broke another package's slot assembly;
 * 4. the vendored upstream tree is byte-identical to what PROVENANCE.md claims
 *    (run with `--write` after re-syncing to refresh the checksums).
 *
 * Usage: node tools/check.mjs [--write]
 */
import { createHash } from 'node:crypto'
import { readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Script } from 'node:vm'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const WRITE = process.argv.includes('--write')
/** Runtime externals the shipped ui-workspace bundle also requires. */
const EXTERNALS = [
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-client-store',
  '@deepseek-ai/dsh-client-ui-primitives/client',
  'react',
  'react/jsx-runtime',
]

const failures = []
const notes = []
const fail = (message) => failures.push(message)
const ok = (message) => notes.push(message)

/**
 * Hash one vendored file the way Git stores it.
 *
 * `core.autocrlf=true` checks text files out with CRLF on Windows; upstream and the
 * recorded checksums are canonical LF. Undoing CRLF pairs before hashing keeps a
 * platform checkout from being reported as an edit (which made every release gate
 * fail on this machine).
 * @param {Buffer} bytes - file bytes as checked out.
 * @returns {string} sha256 of the canonical content.
 */
function canonicalHash(bytes) {
  const hash = createHash('sha256')
  if (!bytes.includes(0x0d)) return hash.update(bytes).digest('hex')
  const canonical = Buffer.allocUnsafe(bytes.length)
  let length = 0
  for (let index = 0; index < bytes.length; index += 1) {
    const byte = bytes[index]
    if (byte === 0x0d && bytes[index + 1] === 0x0a) continue
    canonical[length] = byte
    length += 1
  }
  return hash.update(canonical.subarray(0, length)).digest('hex')
}

/** Read one file relative to the repository root. */
const read = (path) => readFile(join(ROOT, path), 'utf8')
const exists = async (path) => {
  try {
    await stat(join(ROOT, path))
    return true
  } catch {
    return false
  }
}

// 1. manifest / patch / files agree -------------------------------------------------
const manifest = JSON.parse(await read('package.json'))
for (const [key, target] of Object.entries(manifest.exports ?? {})) {
  const path = typeof target === 'string' ? target : target.default
  if (typeof path !== 'string' || path.includes('*')) continue
  if (!(await exists(path))) fail(`exports["${key}"] points at a missing file: ${path}`)
}
for (const entry of manifest.files ?? []) {
  if (entry.includes('*')) continue
  if (!(await exists(entry))) fail(`files[] lists a missing path: ${entry}`)
}
const patchPath = manifest.dsh?.bundle?.patch
if (patchPath === undefined || !(await exists(patchPath))) fail('dsh.bundle.patch is missing')
if (manifest.dsh?.client?.platform !== 'web') fail('dsh.client.platform must be "web"')
if (manifest.exports?.['./client'] === undefined) fail('exports["./client"] is required for a browser half')
const clientEntry = manifest.exports?.['./client']
if (typeof clientEntry === 'string' && !(await exists(clientEntry))) fail(`client entry missing: ${clientEntry}`)
ok(`manifest checked (client entry: ${String(clientEntry)})`)

// 2. artifact shape -----------------------------------------------------------------
// Every declared browser half is checked, not just the active one: the takeover build
// is parked behind `./client.takeover` and must stay loadable and honest.
const clientExports = Object.entries(manifest.exports ?? {}).filter(([key]) => key.startsWith('./client'))
if (clientExports.length === 0) fail('no ./client export declared')
for (const [key, target] of clientExports) {
  const artifactPath = typeof target === 'string' ? target : target.default
  if (typeof artifactPath !== 'string') {
    fail(`exports["${key}"] has no usable target`)
    continue
  }
  if (!(await exists(artifactPath))) {
    fail(`artifact not found for exports["${key}"]: ${artifactPath}`)
    continue
  }
  const artifact = await read(artifactPath)
  try {
    new Script(artifact, { filename: artifactPath })
  } catch (error) {
    fail(`artifact for exports["${key}"] does not parse: ${String(error.message)}`)
  }
  if (!/window\.__ModuleLoader__\.load\(/.test(artifact)) {
    fail(`artifact for exports["${key}"] does not call window.__ModuleLoader__.load`)
  }
  const requires = new Set([...artifact.matchAll(/require\(\s*["']([^"']+)["']\s*\)/g)].map((match) => match[1]))
  for (const specifier of requires) {
    if (!EXTERNALS.includes(specifier)) fail(`exports["${key}"] requires an unexpected external: ${specifier}`)
  }
  ok(`artifact ${key} (${artifactPath}) parses, loader-shaped, ${requires.size} external(s), all expected`)
}

// 3. inject must not name a row this bundle disables ---------------------------------
// Normalize CRLF first: `core.autocrlf=true` checks the patch out with CRLF on Windows,
// and the multiline row regex below is written against canonical LF.
const patch = (await read(patchPath)).replaceAll('\r\n', '\n')
const disabled = new Set()
for (const match of patch.matchAll(/-\s*id:\s*([^\s]+)\s*\n(?:.*\n)*?\s*disabled:\s*true/g)) disabled.add(match[1])
const injects = manifest.dsh?.client?.inject ?? []
for (const name of injects) {
  // The row id is the package name without its scope for shipped rows.
  const rowId = name.replace(/^@deepseek-ai\//, '').replace(/^dsh-/, '')
  if (disabled.has(rowId) || disabled.has(name)) {
    fail(`dsh.client.inject names "${name}" while the patch disables "${rowId}" — this breaks graph ordering`)
  }
}
ok(`patch disables ${disabled.size} row(s); inject list checked against them`)

// 3a. the active client entry and the shipped-row posture must agree -----------------
// A takeover entry needs the shipped row off (two registrants would collide); the
// hand-written client needs it on (it occupies the region at priority -1 while the
// shipped row keeps providing the browsing services).
const activeClient = manifest.exports?.['./client']
const shippedDisabled = disabled.has('ui-workspace')
if (activeClient === './lib/client.js' && !shippedDisabled) {
  fail('exports["./client"] is the takeover build but cordis.patch.yml does not disable "ui-workspace"')
}
if (activeClient === './client.js' && shippedDisabled) {
  fail('exports["./client"] is the hand-written client but cordis.patch.yml disables "ui-workspace" — feature mode needs the shipped browser')
}
ok(`active client (${String(activeClient)}) and shipped-row posture agree (${shippedDisabled ? 'disabled' : 'enabled'})`)

// 3b. every overlay must replace a file that exists in the pristine vendored tree ---
// An overlay whose target moved upstream would silently stop applying; the build would
// keep succeeding with the unmodified upstream file.
if (await exists('overlays')) {
  const overlayFiles = await walk('overlays')
  for (const path of overlayFiles) {
    const target = path.replace(/^overlays[\\/]/, '')
    if (!(await exists(target))) fail(`overlay has no vendored counterpart: ${target}`)
  }
  if (overlayFiles.length > 0) ok(`overlays checked (${overlayFiles.length} file(s), each replaces a vendored file)`)
}

// 4. vendored tree checksums ---------------------------------------------------------
async function walk(directory) {
  const out = []
  for (const entry of await readdir(join(ROOT, directory), { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) out.push(...(await walk(path)))
    else out.push(path)
  }
  return out
}
const vendorFiles = (await walk('vendor')).filter((path) => !path.endsWith('PROVENANCE.md') && !path.endsWith('CHECKSUMS.json'))
const checksums = {}
for (const path of vendorFiles.sort()) {
  const bytes = await readFile(join(ROOT, path))
  checksums[relative(ROOT, join(ROOT, path)).replaceAll('\\', '/')] = canonicalHash(bytes)
}
if (WRITE) {
  await writeFile(join(ROOT, 'vendor', 'CHECKSUMS.json'), `${JSON.stringify(checksums, null, 2)}\n`, 'utf8')
  ok(`vendor checksums written (${Object.keys(checksums).length} files)`)
} else if (await exists('vendor/CHECKSUMS.json')) {
  const recorded = JSON.parse(await read('vendor/CHECKSUMS.json'))
  const drifted = Object.keys({ ...recorded, ...checksums }).filter((path) => recorded[path] !== checksums[path])
  if (drifted.length > 0) fail(`vendored files were edited (must stay pristine): ${drifted.join(', ')}`)
  else ok(`vendor tree pristine (${Object.keys(checksums).length} files)`)
} else {
  fail('vendor/CHECKSUMS.json is missing — run: node tools/check.mjs --write')
}

// report ----------------------------------------------------------------------------
for (const note of notes) console.log(`ok   ${note}`)
for (const failure of failures) console.error(`FAIL ${failure}`)
console.log(failures.length === 0 ? '\ncheck passed' : `\ncheck failed: ${failures.length} problem(s)`)
process.exitCode = failures.length === 0 ? 0 : 1

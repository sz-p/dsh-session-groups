/**
 * Switch the active browser half between the two checkpoints.
 *
 *   node tools/mode.mjs status     show which artifact is active
 *   node tools/mode.mjs feature    hand-written client (checkpoint A)
 *   node tools/mode.mjs takeover   vendored build with the group layer (checkpoint D)
 *
 * Two files change together, because the mode also decides whether the shipped
 * `ui-workspace` row must stay enabled:
 *
 * - feature  : `exports["./client"]` → `./client.js`, and the shipped row stays
 *              ENABLED (it provides the browsing services while our client occupies
 *              the region at priority -1).
 * - takeover : `exports["./client"]` → `./lib/client.js`, and the shipped row is
 *              DISABLED in the bundle patch (the vendored apply registers everything
 *              the shipped row used to; two registrations at the same priority
 *              collide).
 *
 * The Harness re-composes both only at **application start**. Switching ownership of
 * the workspace services at runtime (disabling `ui-workspace` or this bundle) removes
 * the live `uiWorkspace` service, and `ui-chat`/`ui-conversation` have a hard dependency
 * on it: their composer/panel can be disposed and may not remount when the service
 * returns. Always restart DeepSeek Harness after switching; do not hot-toggle the rows.
 */
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const MANIFEST = join(ROOT, 'package.json')
const PATCH = join(ROOT, 'cordis.patch.yml')

/** Target client entry and shipped-row posture per mode. */
const MODES = {
  feature: { client: './client.js', shippedRow: 'enabled' },
  takeover: { client: './lib/client.js', shippedRow: 'disabled' },
}

/** The disable entry this tool adds for takeover mode. */
const DISABLE = "- id: ui-workspace\n  name: '@deepseek-ai/dsh-client-ui-workspace'\n  disabled: true\n"
/** The entry normally follows the explanatory header and precedes the insert list. */
const INSERT = '- insert:'
/** CRLF and LF are both valid checkouts (`core.autocrlf=true` on Windows). */
const DISABLED = /^- id: ui-workspace\r?\n {2}name: '@deepseek-ai\/dsh-client-ui-workspace'\r?\n {2}disabled: true\r?\n/m
/** The disable entry, in the file's own newline style. */
const disableEntry = (eol) => [
  '- id: ui-workspace',
  "  name: '@deepseek-ai/dsh-client-ui-workspace'",
  '  disabled: true',
  '',
].join(eol)

const manifest = JSON.parse(await readFile(MANIFEST, 'utf8'))
const patch = await readFile(PATCH, 'utf8')
const active = manifest.exports?.['./client']
const requested = process.argv[2] ?? 'status'
const shippedDisabled = DISABLED.test(patch)

if (requested === 'status') {
  const mode = Object.entries(MODES).find(([, value]) => value.client === active)?.[0] ?? 'unknown'
  console.log(`active client: ${String(active)}  (mode: ${mode})`)
  console.log(`shipped ui-workspace row is ${shippedDisabled ? 'disabled' : 'enabled'} in cordis.patch.yml`)
  const expected = mode === 'unknown' ? undefined : MODES[mode].shippedRow
  if (expected !== undefined && (expected === 'disabled') !== shippedDisabled) {
    console.log(`MISMATCH: ${mode} mode expects the shipped row to be ${expected}`)
    process.exitCode = 1
  }
  process.exit(process.exitCode ?? 0)
}

const target = MODES[requested]
if (target === undefined) {
  console.error(`unknown mode "${requested}" — use feature, takeover or status`)
  process.exit(1)
}
manifest.exports['./client'] = target.client
await writeFile(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')

let nextPatch = patch
if (target.shippedRow === 'disabled') {
  if (!shippedDisabled) {
    const at = patch.indexOf(INSERT)
    if (at < 0) throw new Error('cordis.patch.yml has no `- insert:` entry to anchor the disable override')
    const eol = patch.includes('\r\n') ? '\r\n' : '\n'
    nextPatch = `${patch.slice(0, at)}${disableEntry(eol)}${patch.slice(at)}`
  }
} else {
  nextPatch = patch.replace(DISABLED, '')
}
if (nextPatch !== patch) await writeFile(PATCH, nextPatch, 'utf8')

console.log(`client entry -> ${target.client}`)
console.log(`shipped ui-workspace row -> ${target.shippedRow}`)
console.log('next: restart DeepSeek Harness entirely (do NOT hot-toggle the plugin row; removing uiWorkspace unloads ui-chat/ui-conversation)')

/**
 * Switch the active browser half between the two checkpoints.
 *
 *   node tools/mode.mjs status     show which artifact is active
 *   node tools/mode.mjs feature    hand-written client (checkpoint A)
 *   node tools/mode.mjs takeover   vendored build with the group layer (checkpoint D)
 *
 * Only the manifest is changed; the Harness re-reads `exports["./client"]` when the
 * plugin row restarts. The mode also decides whether the shipped `ui-workspace` row
 * must stay enabled:
 *
 * - feature  : the shipped row stays ENABLED and provides the browsing services while
 *              our client occupies the region at priority -1.
 * - takeover : the shipped row must be DISABLED, because the vendored apply registers
 *              everything the shipped row used to (two registrations at the same
 *              priority would collide).
 *
 * After switching, restart the plugin row (disable, then enable) in the Harness.
 */
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const MANIFEST = join(ROOT, 'package.json')

/** Target client entry per mode. */
const MODES = {
  feature: { client: './client.js', shippedRow: 'enabled' },
  takeover: { client: './lib/client.js', shippedRow: 'disabled' },
}

const manifest = JSON.parse(await readFile(MANIFEST, 'utf8'))
const active = manifest.exports?.['./client']
const requested = process.argv[2] ?? 'status'

if (requested === 'status') {
  const mode = Object.entries(MODES).find(([, value]) => value.client === active)?.[0] ?? 'unknown'
  console.log(`active client: ${String(active)}  (mode: ${mode})`)
  console.log(`shipped ui-workspace row must be ${MODES[mode]?.shippedRow ?? 'unknown'}`)
  process.exit(0)
}

const target = MODES[requested]
if (target === undefined) {
  console.error(`unknown mode "${requested}" — use feature, takeover or status`)
  process.exit(1)
}
manifest.exports['./client'] = target.client
await writeFile(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
console.log(`client entry -> ${target.client}`)
console.log(`next: ${target.shippedRow === 'enabled' ? 'enable' : 'disable'} the shipped "ui-workspace" row, then restart this plugin row`)

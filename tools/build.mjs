/**
 * Build the plugin's browser half into the loader artifact the Harness serves.
 *
 * Mirrors the shipped mechanism (`packages/client/tsdown.client.ts`) with a much
 * smaller surface:
 *
 * - the artifact is a closure factory: `window.__ModuleLoader__.load({ id, factory })`,
 *   and every external is resolved through the injected `require`, never a bare import;
 * - `*.module.css` is compiled by lightningcss into a hashed class map plus a tagged
 *   `<style>` injection module, exactly like the shipped preset;
 * - only the runtime externals the shipped bundle itself requires stay external.
 */
import { cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { dirname, basename, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { transform } from 'lightningcss'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BUILD = join(ROOT, '.build')
const PLUGIN_ID = '@psz/dsh-session-groups'

/** Runtime externals the shipped ui-workspace bundle also requires. */
const EXTERNALS = [
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-client-store',
  '@deepseek-ai/dsh-client-ui-primitives/client',
  'react',
  'react/jsx-runtime',
]

/** @returns whether the path exists (files and directories alike). */
async function pathExists(path) {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

/** @returns every file below a directory, as repo-relative POSIX paths. */
async function listFiles(directory, prefix = '') {
  const { readdir } = await import('node:fs/promises')
  const out = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = prefix === '' ? entry.name : `${prefix}/${entry.name}`
    if (entry.isDirectory()) out.push(...(await listFiles(join(directory, entry.name), path)))
    else out.push(path)
  }
  return out
}

/**
 * Compile one CSS Module into the shipped shape: the hashed class map as the
 * default export and a one-shot tagged `<style>` injection at first evaluation.
 * @returns an esbuild plugin.
 */
function cssModules() {
  return {
    name: 'dsh-css-modules',
    setup(pluginBuild) {
      pluginBuild.onLoad({ filter: /\.module\.css$/ }, async (args) => {
        const source = await readFile(args.path)
        // lightningcss' own `[hash]` is not stable across processes, which made every
        // rebuild rewrite every class name (and the committed artifact churn). Derive
        // the prefix from the repo-relative path instead: deterministic, and unique
        // per stylesheet so two files cannot collide on a local class name.
        const relativePath = relative(ROOT, args.path).split(sep).join('/')
        const prefix = createHash('sha256').update(relativePath).digest('hex').slice(0, 6)
        const { code, exports } = transform({
          filename: args.path,
          code: source,
          cssModules: { pattern: `dsg${prefix}_[local]` },
          minify: true,
        })
        const classMap = {}
        // lightningcss returns the export map in a hash order that varies per process;
        // sort it so two builds of the same sources are byte-identical.
        for (const local of Object.keys(exports ?? {}).sort()) classMap[local] = exports[local].name
        const tagId = `${PLUGIN_ID}/${basename(args.path)}`
        const contents = [
          `const css = ${JSON.stringify(code.toString())};`,
          `const tagId = ${JSON.stringify(tagId)};`,
          "if (typeof document !== 'undefined' && document.querySelector('style[data-plugin-css=' + JSON.stringify(tagId) + ']') === null) {",
          "  const tag = document.createElement('style');",
          `  tag.dataset.plugin = ${JSON.stringify(PLUGIN_ID)};`,
          '  tag.dataset.pluginCss = tagId;',
          '  tag.textContent = css;',
          '  document.head.appendChild(tag);',
          '}',
          `export default ${JSON.stringify(classMap)};`,
        ].join('\n')
        return { contents, loader: 'js', resolveDir: dirname(args.path) }
      })
    },
  }
}

// Assemble the build tree: the pristine vendored sources plus this plugin's own
// sources, with optional per-file overlays. Overlays keep `vendor/` byte-identical
// to upstream (tools/check.mjs enforces that) while letting the group layer carry a
// small, reviewable modification to a file the shipped browser owns.
await rm(BUILD, { recursive: true, force: true })
await mkdir(BUILD, { recursive: true })
await cp(join(ROOT, 'vendor'), join(BUILD, 'vendor'), { recursive: true })
await cp(join(ROOT, 'src'), join(BUILD, 'src'), { recursive: true })
await cp(join(ROOT, 'tsconfig.json'), join(BUILD, 'tsconfig.json'))
const overlays = join(ROOT, 'overlays')
if (await pathExists(overlays)) {
  await cp(overlays, join(BUILD, 'overlays'), { recursive: true })
  // Every overlay mirrors a repo-relative path and replaces that file in the build tree.
  for (const relative of await listFiles(overlays)) {
    const target = join(BUILD, relative)
    await mkdir(dirname(target), { recursive: true })
    await cp(join(overlays, relative), target)
  }
}

const result = await build({
  absWorkingDir: BUILD,
  entryPoints: ['src/client/index.ts'],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'browser',
  target: 'es2022',
  jsx: 'automatic',
  tsconfig: join(BUILD, 'tsconfig.json'),
  minify: false,
  sourcemap: false,
  external: EXTERNALS,
  // Pure, browser-safe packages the shipped preset inlines instead of requiring:
  // they never appear in the shipped bundle's require list.
  alias: {
    '@deepseek-ai/dsh-util-values': './vendor/util-values/src/index.ts',
    '@deepseek-ai/dsh-util-text-search': './vendor/util-text-search/src/index.ts',
    '@deepseek-ai/dsh-util-workspace-path': './vendor/util-workspace-path/src/index.ts',
    '@deepseek-ai/dsh-api-workspace-controller/default-workspace': './vendor/workspace-controller/src/default-workspace.ts',
    // Lets an overlay (which lives inside the vendored tree) reference this plugin's
    // own modules without a fragile relative climb. A prefix alias covers every module
    // under the feature directory.
    '@session-groups': './src/features/session-groups',
  },
  plugins: [cssModules()],
  logLevel: 'warning',
})

const bundled = result.outputFiles[0].text
const artifact = [
  '// Generated by tools/build.mjs —do not edit. Source: src/client/**, vendor/ui-workspace/**.',
  'window.__ModuleLoader__.load({',
  `\tid: ${JSON.stringify(PLUGIN_ID)},`,
  '\tfactory: (require) => {',
  '\t\tconst module = { exports: {} };',
  '\t\tconst exports = module.exports;',
  bundled.replace(/^/gm, '\t\t'),
  '\t\treturn module.exports;',
  '\t},',
  '});',
  '',
].join('\n')

await mkdir(join(ROOT, 'lib'), { recursive: true })
await writeFile(join(ROOT, 'lib/client.js'), artifact)

const required = [...new Set([...artifact.matchAll(/require\("([^"]+)"\)/g)].map((match) => match[1]))].sort()
console.log(`lib/client.js ${artifact.length} bytes`)
console.log(`requires: ${required.join(', ') || '(none)'}`)
const unexpected = required.filter((specifier) => !EXTERNALS.includes(specifier))
console.log(`unexpected requires: ${unexpected.join(', ') || '(none)'}`)

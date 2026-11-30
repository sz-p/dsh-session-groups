# Engineering notes

Standalone engineering of the session-groups plugin: what is vendored, how the
bundle is built, how it is verified, and exactly what remains.

## Layout

```
index.js                     Host half: group sidecar + plugin-owned HTTP routes
src/client/index.ts          Browser entry: vendored apply + this plugin's diagnostics
src/features/session-groups/
  state.ts                   Host-route client (revision-guarded writes)
  store.ts                   Observable store for useSyncExternalStore
  bucket.ts                  Pure group derivation for one workspace
  GroupRow.tsx               Session-group header row (shipped markup + classes)
vendor/                      Pristine copy of upstream sources (see PROVENANCE.md)
overlays/                    Optional per-file replacements applied at build time
tools/build.mjs              Build: pristine tree + overlays -> lib/client.js
tools/check.mjs              Self-check (manifest, artifact, patch, vendor hashes)
tests/                       vitest specs: bucket derivation, group popover, data layer, Host API
vitest.config.ts             Test scope (`tests/` only; worktree copies excluded)
docs/UPSTREAM.md             Verified upstream tag/commit baseline for the iteration
docs/SESSIONS.md             Digest of the project's DSH sessions and their lessons
docs/TEST-PLAN.md            Behaviour-to-test matrix and the ordered parity backlog
```

## Commands

```powershell
pnpm bundle                  # node tools/build.mjs -> lib/client.js
pnpm check                   # node tools/check.mjs (self-check)
pnpm test                    # vitest run (tests/ only; see vitest.config.ts)
pnpm release                 # bundle + check + test
node tools/check.mjs --write # refresh vendor checksums after a re-sync
```

`tools/check.mjs` hashes vendored files after undoing Git's CRLF checkout conversion
(`core.autocrlf=true` on Windows), so a clean checkout is not reported as an edit.
Vitest is scoped to `tests/**/*.spec.ts`; `.agents/worktrees/**` copies are excluded.

Note: vitest 5 has no `basic` reporter — `--reporter=basic` fails with `ERR_LOAD_URL`.
Use the default reporter.

## Build model

1. `.build/` is assembled fresh: `vendor/` + `src/` + `tsconfig.json`.
2. Every file under `overlays/` replaces the file at the same repo-relative path in
   `.build/`. This is how the group layer modifies a file the shipped browser owns
   **without** touching `vendor/` (which stays byte-identical to upstream).
3. esbuild bundles `src/client/index.ts` as CommonJS, `platform: browser`, with these
   and only these externals: `@deepseek-ai/cordis`, `@deepseek-ai/dsh-client-store`,
   `@deepseek-ai/dsh-client-ui-primitives`, `react`, `react/jsx-runtime`. That list was
   derived from the shipped bundle's own `require` calls, not guessed.
4. `*.module.css` is compiled by lightningcss into a hashed class map plus a tagged
   `<style>` injection, mirroring the shipped preset. Our own components can import a
   vendored stylesheet and share its class map with the vendored components. The class
   prefix is derived from the repo-relative path and the export map is sorted, because
   lightningcss' own `[hash]` and map order vary per process — without this, every
   rebuild rewrote every class name and the committed artifact churned.
5. The result is wrapped into the loader closure factory:
   `window.__ModuleLoader__.load({ id, factory(require) { ... return { apply, inject } } })`.
6. Three specifiers are inlined through aliases because the shipped preset inlines
   them: `@deepseek-ai/dsh-util-values`, `@deepseek-ai/dsh-util-workspace-path`,
   `@deepseek-ai/dsh-api-workspace-controller/default-workspace`.
7. `@session-groups/*` is a prefix alias to `src/features/session-groups/*` so overlay
   files can import this plugin's modules without a fragile relative climb.

`tsconfig.json` must **not** enable `verbatimModuleSyntax`: upstream sources rely on
esbuild's elision of type-only imports that are not written as `import type`.

## Activation model

`cordis.patch.yml` disables the shipped `ui-workspace` row and inserts this bundle, so
the vendored `apply` is the only registrant of the browsing region and its five child
slots, the row actions, dialogs, toasts, context menus, the `uiWorkspace` service and
the dictionaries.

Reverting to the shipped browser: drop the `disabled` override (or disable this
bundle) and restart the host. The early hand-written client is still on disk as
`client.js`; pointing `exports["./client"]` at `./client.js` while the shipped
`ui-workspace` row is enabled restores that variant.

## Rules learned the hard way

1. **Never mutate a shared service.** An early diagnostic replaced
   `ctx.slots.register` to catch render crashes. The assignment survived the entry's
   unload, wrapped other packages' components, and produced a
   `renderSlot of undefined` crash in `ui-conversation` that looked like a slot bug
   for several rounds (the stack still named the old bundle revision).
2. **`dsh.client.inject` must never name a Loader row this bundle disables.** A
   dependency on the disabled `ui-workspace` row broke client-graph ordering, and
   ui-conversation's entry lost its children kit (`renderSlot` undefined). Exactly this
   is now a `tools/check.mjs` guard.
3. **Verify with slot state, not error windows.** Client-graph reloads can produce
   transient errors that recover; a slot's `active` flag is the durable signal.
4. **Match upstream's version.** Sources copied from `master` (`0.2.2-rc.2`) crashed on
   this `0.2.2-rc.1` runtime. `vendor/PROVENANCE.md` records the exact tag and commit.
5. The host half must be restarted for `index.js` changes to take effect — a client
   reload does not reload the Host plugin.
6. **An archived session must survive its own open.** The shipped navigation clears
   an archived main selection from `clearArchivedCurrent()`; opening one releases the
   previous main reference, that release publishes a session-list change, and the new
   current is archived — so the first click opened and immediately closed. The
   takeover build gates this in its vendored `navigation.ts` through
   `allowArchivedOpen` (and drops the now-wrong "not openable" aria-description in
   the `Rows.tsx` overlay); the hand-written `client.js` cannot change the shipped
   service, so it wraps `uiWorkspace.clearArchivedCurrent` on the service instance
   (own property, restored by `ctx.effect` on unload) and only skips the clear for
   the session the sidebar just opened. Unit tests cannot cover this shipped
   interaction; verify it live with an archived row and no `render:` line in
   `.client-error`.

## Verification loop

```powershell
node tools/build.mjs
plugin_manager set_plugin include:session-groups false   # then true
# wait ~14s, then read:
#   <DSH_HOME>/dsh-session-groups/.client-error  (append-only diagnostics)
# and query the Slots provider for sidebar.workspaces occupants
```

Pass criteria: `tools/check.mjs` green, vitest green, the region occupant reports
`active: true`, and no new crash appears in `.client-error`.

## Remaining work: the rendering integration

The test contracts and the ordered backlog live in `docs/TEST-PLAN.md`; the shipped
browser already renders a **recursive** tree, which makes this far smaller than a
rewrite:

| Location | Role |
|---|---|
| `overlays/vendor/ui-workspace/src/client/tree.ts` | `deriveGroups(...)` builds `GroupNode[]`; `GroupNode.kind` distinguishes workspace / virtual ungrouped / … This is where the session-group buckets belong (use `bucket.ts`). |
| `WorkspaceBrowser.tsx:373` | `deriveGroups(list, workspaces, rowState, statuses, {...})` — the derivation call site. |
| `WorkspaceBrowser.tsx:387, 426, 477` | `group.sessions` and `watermarkRows(group.sessions, …)` — per-group rows and the watermark. |
| `WorkspaceBrowser.tsx:554` | `<ProjectRowItem …>` — the folder header row; a session group can reuse it directly. |
| `WorkspaceBrowser.tsx:612, 746` | `<SessionNodeItem …>` — session rows, reusable unchanged. |
| `WorkspaceBrowser.tsx:659` | `rootGroups.map(group => renderGroup(group, 0))` — recursion with a depth argument, i.e. nesting is already supported. |
| `Rows.tsx:257` | `ProjectRowItem` / `ProjectRow` markup that `GroupRow.tsx` mirrors. |

Still to do:

1. Extend the derivation so each workspace yields its buckets (labels from the locale,
   archive bucket last, ungrouped first) — expected to be a single overlay file.
2. Register `groups.*` dictionary keys through the shipped `ctx.locale.register(NS, …)`
   (no upstream file change needed).
3. Group CRUD + drag-to-group: menus over `store.ts` (`create/rename/remove/reorder/assign`).
4. Keep `tools/check.mjs`, vitest and the verification loop green at every step.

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
  render.ts                  Pure renderer model: keys, labels, fold count,
                             current bucket, per-bucket watermark / Show more
  drag.ts                    Pure drop decision (custom / Ungrouped / refusals)
  new-session.ts             Which blank a group's plus files
  menu.ts                    Group-row action set and name-draft rule
  GroupRow.tsx               Session-group header (shipped row markup + drop zone)
  GroupMenu.tsx              Popover, inline name editor, delete confirmation
vendor/                      Pristine copy of upstream sources (see PROVENANCE.md)
overlays/                    Per-file replacements applied at build time
  vendor/ui-workspace/src/client/tree.ts             bucket children in deriveGroups
  vendor/ui-workspace/src/client/rows/WorkspaceBrowser.tsx  group rows + fold/watermark
  vendor/ui-workspace/src/client/rows/Rows.tsx        workspace plus creates a group
  vendor/ui-workspace/src/client/rows/SearchResultItem.tsx  archived results open directly
  vendor/ui-workspace/src/client/navigation.ts        keep an archived open
  vendor/ui-workspace/src/client/stores.ts            Archived shown as a group
tools/build.mjs              Build: pristine tree + overlays -> lib/client.js
tools/check.mjs              Self-check (manifest, artifact, patch, vendor hashes)
tools/live-check.mjs         Real Harness + headless Chrome regression (23 checks; workspace v3 seed, Windows/macOS)
tools/shots.mjs              Real Harness + headless Chrome README screenshot
docs/images/                 Demo screenshot embedded by README (generated, not hand-drawn)
tests/fixtures/seat-probe/   Fixture bundle contributing one row-seat marker
tests/                       vitest specs: bucket/render/drag/new-session/menu,
                             data layer, Host API, parity contract
vitest.config.ts             Test scope (`tests/` only; worktree copies excluded)
docs/UPSTREAM.md             Verified upstream tag/commit baseline for the iteration
docs/SESSIONS.md             Digest of the project's DSH sessions and their lessons
docs/TEST-PLAN.md            Behaviour-to-test matrix and the live-check list
client.js                    Feature-mode fallback (hand-written client)
```

## Commands

```powershell
pnpm bundle                  # node tools/build.mjs -> lib/client.js
pnpm check                   # node tools/check.mjs (self-check)
pnpm test                    # vitest run (tests/ only; see vitest.config.ts)
pnpm live                    # real Harness + headless Chrome (tools/live-check.mjs)
pnpm shots                   # regenerate docs/images demo screenshot (tools/shots.mjs)
pnpm release                 # bundle + check + test
node tools/check.mjs --write # refresh vendor checksums after a re-sync
```

`tools/check.mjs` hashes vendored files after undoing Git's CRLF checkout conversion
(`core.autocrlf=true` on Windows), so a clean checkout is not reported as an edit.
Vitest is scoped to `tests/**/*.spec.ts`; `.agents/worktrees/**` copies are excluded.

`tools/shots.mjs` reuses live-check's throwaway home: it files this checkout's own
sessions into three demo groups through the sidecar and photographs the sidebar. It
refuses to seed any workspace other than this checkout, so the published screenshot can
never leak another project's session titles.

Note: vitest 5 has no `basic` reporter — `--reporter=basic` fails with `ERR_LOAD_URL`.
Use the default reporter.

## Build model

1. `.build/` is assembled fresh: `vendor/` + `src/` + `tsconfig.json`.
2. Every file under `overlays/` replaces the file at the same repo-relative path in
   `.build/`. This is how the group layer modifies a file the shipped browser owns
   **without** touching `vendor/` (which stays byte-identical to upstream).
3. esbuild bundles `src/client/index.ts` as CommonJS, `platform: browser`, with these
   and only these externals: `@deepseek-ai/cordis`, `@deepseek-ai/dsh-client-store`,
   `@deepseek-ai/dsh-client-ui-primitives/client`, `react`, `react/jsx-runtime`. That list was
   derived from the shipped bundle's own `require` calls, not guessed.
4. `*.module.css` is compiled by lightningcss into a hashed class map plus a tagged
   `<style>` injection, mirroring the shipped preset. Our own components can import a
   vendored stylesheet and share its class map with the vendored components. The class
   prefix is derived from the repo-relative path and the export map is sorted, because
   lightningcss' own `[hash]` and map order vary per process — without this, every
   rebuild rewrote every class name and the committed artifact churned.
5. The result is wrapped into the loader closure factory:
   `window.__ModuleLoader__.load({ id, factory(require) { ... return { apply, inject } } })`.
6. Four specifiers are inlined through aliases because the shipped preset inlines
   them: `@deepseek-ai/dsh-util-values`, `@deepseek-ai/dsh-util-text-search`,
   `@deepseek-ai/dsh-util-workspace-path`,
   `@deepseek-ai/dsh-api-workspace-controller/default-workspace`. `fuzzysort` (imported
   by the text-search source) is also bundled into the artifact.
7. `@session-groups/*` is a prefix alias to `src/features/session-groups/*` so overlay
   files can import this plugin's modules without a fragile relative climb.

`tsconfig.json` must **not** enable `verbatimModuleSyntax`: upstream sources rely on
esbuild's elision of type-only imports that are not written as `import type`.

## Activation model

`cordis.patch.yml` disables the shipped `ui-workspace` row and inserts this bundle, so
the vendored `apply` is the only registrant of the browsing region and its five child
slots, the row actions, dialogs, toasts, context menus, the `uiWorkspace` service and
the dictionaries.

**Switch ownership only at application start.** `ui-chat` and `ui-conversation` declare
`uiWorkspace` as a hard service dependency (`'uiWorkspace'` appears in both client
inject lists, and `ui-workspace` appears in both packages' `dsh.client.inject`). Disabling
`ui-workspace` — or this bundle, which replaced it — in a running client removes that
service and the loader disposes the dependent chat/conversation entries. Re-enabling the
provider does not reliably remount them: the composer can stay hidden until a full app
restart (observed once during a live hot-swap; clean boot is fine). So after
`tools/mode.mjs` (or any patch that changes who owns `uiWorkspace`), restart DeepSeek
Harness itself, not just the plugin row.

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
4. **Match upstream's version.** Sources copied from `master` (`0.2.2-rc.2`) once
   crashed on the then-running `0.2.2-rc.1` runtime. For DSH `0.4.0-rc.1`, `vendor/`
   was re-synced to tag `dsh-v0.4.0-rc.1` and all six overlays were rebased onto the
   new `ui-workspace` (streamed `session/searchStream`, workspace environments,
   React 19, `useContextMenuOpener`, `/client` package entry). The Host `index.js`
   exports the same synced `Config` schema as the shipped row, and the client entry
   forwards that config to the vendored `apply`. `vendor/PROVENANCE.md` records the
   exact tag and commit.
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

## Group layer wiring (as built)

The shipped browser already renders a recursive tree, so the group layer is a small,
reviewable set of overlays plus pure modules, not a second renderer:

| Location | Role |
|---|---|
| `overlays/vendor/ui-workspace/src/client/tree.ts` | `groupChildren(...)` calls `deriveGroupChildren` from `@session-groups/render.ts` for every real workspace and maps bucket rows back to the shipped `SessionNode`. |
| `WorkspaceBrowser.tsx` (overlay) | `SessionTree` owns bucket fold state and explicit watermarks, renders `SessionGroupRow` + shipped `SessionNodeItem`s, the Show more button, the per-bucket drop zone and the new-session plus. The group document is read through `useSyncExternalStore` and is a memo input. The workspace-row create action opens the inline group draft instead of starting a session. |
| `src/features/session-groups/render.ts` | Fixed buckets, labels/dictionary keys, total counts, current-bucket highlight, per-bucket watermark (`5`, auto-raise to the last attention row within `50`), `+5` Show more / reveal-all / fold reset. |
| `src/features/session-groups/drag.ts` | `resolveSessionDrop`: custom and Ungrouped accept; Archived target, cross-workspace drop, archived row and a custom target without an id are refused. |
| `src/features/session-groups/reorder.ts` | Group-row drag: `GROUP_DRAG_TYPE` keeps a group payload apart from a session id; `moveGroupId` inserts before/after a sibling and returns `null` for self-drops, cross-workspace ids and no-op orders. |
| `src/features/session-groups/session-order.ts` | Session-row drag inside a bucket: `moveSessionInOrder` moves the source against the bucket anchor but returns the complete workspace order, so every other bucket keeps its relative order; blank sources and mixed pinned blocks are refused. |
| `src/features/session-groups/new-session.ts` | Picks the blank a bucket's `+` should file (current blank first, archived blanks never). |
| `WorkspaceBrowser.tsx` group actions | The workspace-row `+` (plus icon) opens `SessionGroupDraftRow` at the new group's slot and commits through `sessionGroupsStore.create`; rename (in-place field in the group row), delete and drag-reorder go through the same store. Delete takes effect immediately and returns its sessions to Ungrouped. Bucket session rows keep real drag wiring for both filing and same-bucket reorder. |
| `overlays/.../stores.ts` | Initial `archivedFilter: 'show'`, so the fixed Archived bucket is on screen by default like the reference client. |

### Rules this step added

1. **Reading an external store inside a memo requires that store in the memo inputs.**
   The first wiring subscribed with a state bump but left the memo dependencies
   unchanged, so group edits repainted the tree with stale children. The fix uses
   `useSyncExternalStore` and puts its snapshot in `deriveGroups`' dependency list.
2. **A group row reuses the shipped project row, including its 32px height override
   and the "count at rest, actions on hover" split.** Do not re-create row markup: the
   folder/chevron slots are what align a session title with its group title.
3. **Drop targets live on the group header, not on the session rows.** The shipped row
   already puts the session id in `dataTransfer` (`text/plain`); the group row reads it
   and refuses anything it does not own.

### Live check (`pnpm live`)

`tools/live-check.mjs` boots a throwaway Harness and drives a headless browser through
the behaviours a unit test cannot see:

1. it seeds a temporary `DSH_HOME` from the local `~/.dsh` (one workspace, its session
   logs and projections) so archived rows, Show more and foreign seats exist;
2. it links this bundle **and** `tests/fixtures/seat-probe` into a temporary `web`
   profile, starts `dsh web --port 0` and Chrome with a private debugging port;
3. it dismisses the `aria-modal` onboarding dialogs (they make the app inert), then runs
   17 assertions over the rendered DOM: buckets, group CRUD, real `DataTransfer` drag,
   archived first click, stepped Show more, the section scroller, focus/menu keys,
   seat-probe markers and `.client-error`;
4. it kills both processes and removes the temp tree unless `--keep` is passed.

The probe fixture is a hand-written loader closure (`tests/fixtures/seat-probe/client.js`)
that registers one entry in `sidebar.session.row.leading`; finding its marker inside a
session row proves the shipped slot machinery still reaches rows through the group layer.

Rules learned in this step:

1. **A first-run modal makes the whole app inert.** Programmatic `.click()` still works,
   which makes failures look like empty text and missing focus. Dismiss `aria-modal`
   dialogs before asserting, and prefer `textContent` over `innerText` in harness checks
   (inert/hidden trees report an empty `innerText`).
2. **Never resolve `DSH_HOME` relative to a different working directory.** `pwsh
   -WorkingDirectory` changes paths, so the live harness passes absolute paths and its
   own temp home; otherwise it would quietly boot the user's real profile.
3. **Give every CDP call a timeout.** A hung `Runtime.evaluate` (awaiting a blocked
   promise) otherwise stalls the whole gate indefinitely.

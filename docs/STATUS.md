# Status

Engineering state of the session-groups plugin at the time of writing. The
architecture, build model and hard-won rules live in `ENGINEERING.md`; this file is
the work log: what is done, what is not, and how to verify either.

## Running configuration

| | |
|---|---|
| Activation | takeover mode: `cordis.patch.yml` disables the shipped `ui-workspace` row and inserts this bundle; the host half stays in `index.js` |
| Client | `exports["./client"]` → `lib/client.js` (the build of the vendored browser + this plugin's group layer) |
| Fallback | `node tools/mode.mjs feature` + restart DeepSeek Harness: shipped browser with the hand-written `client.js` occupying the region |
| Host | `index.js`: group sidecar (`<DSH_HOME>/dsh-session-groups/groups.v1.json`) + `/dsh-session-groups/api` routes |
| Verified on | Harness `0.4.0-rc.1` (Desktop), vendored from tag `dsh-v0.4.0-rc.1` |

## Done and verified

| Item | Evidence |
|---|---|
| Build pipeline (overlays, CSS Modules, loader closure artifact, 5 externals) | `node tools/build.mjs` → `lib/client.js`, `check passed` |
| Loader artifact evaluates and exports `apply`/`inject` | `tests/bundle.spec.ts`, 1/1 (Node VM + loader stubs) |
| Self-check: manifest, **both** client exports, inject-vs-disabled-row guard, overlay-vs-vendor guard, vendor checksums | `tools/check.mjs`, 7 checks green |
| Group derivation (ungrouped / custom / archived, ordering, filters, watermarks) | `tests/bucket.spec.ts`, 21/21 |
| Renderer model (fixed buckets, fold count, current bucket, per-bucket watermark + Show more) | `tests/render.spec.ts`, 17/17 |
| Drop decisions (custom / Ungrouped accepted; Archived, cross-workspace, archived row refused) | `tests/drag.spec.ts`, 7/7 |
| New-session plus (which blank to file, archived blanks skipped) and per-kind actions | `tests/new-session.spec.ts`, 8/8 |
| Browser data layer (route caller, store, conflict adoption) | `tests/store.spec.ts`, 11/11 |
| Host API contract (sidecar, naming, revision guard, trust, persistence) | `tests/host.spec.ts`, 14/14 |
| Group popover contract (actions per bucket kind, workspace-menu anatomy, name draft) | `tests/menu.spec.ts`, 6/6 |
| Session-row reorder inside a bucket (full workspace order, other buckets untouched, pinned/blank refusals) | `tests/session-order.spec.ts`, 10/10 |
| User-visible parity contract | `tests/parity.spec.ts`, 17 real + 4 live |
| Renderer wiring: every real workspace derives its fixed Ungrouped bucket, custom groups, Archived (when visible), fold state and watermark | `overlays/.../tree.ts` + `WorkspaceBrowser.tsx`; build + static checks |
| Group rows: shipped project-row markup/indent, count, plus, popover, immediate delete, drop zone | `SessionGroupRow`, build |
| Archived default shown as a group (reference-client behaviour) | `overlays/.../stores.ts` (`archivedFilter: 'show'`) |
| Archived first click kept open | vendored `navigation.ts` overlay (`allowArchivedOpen`) |
| Upstream baseline verified (repo, package, tag, commit) | `docs/UPSTREAM.md`; tag `dsh-v0.4.0-rc.1` = `a27af8b2…` |
| Live takeover verification on the `0.4.0-rc.1` runtime | `pnpm live` — independent `DSH_HOME` + temporary web profile + headless Chrome/CDP; 23/23 checks pass (buckets, draft creation, right-click group menu with matching width/radius/row-height and danger hover, in-place rename, group drag reorder, session reorder inside a bucket, immediate delete, archived first click, Show more, scroller, keyboard, seat probe, diagnostics) |
| Cross-platform live seed | `tools/live-check.mjs` now reads workspace storage v3 (environment table) as well as v2, accepts macOS Chrome/Desktop paths, and augments the throwaway home with a second workspace's unarchived Sessions when the repo workspace has fewer than two for the reorder check; the real `~/.dsh` is never written |
| Streamed search smoke | Isolated `0.4.0-rc.1` web instance: entering a query exercises `session/searchStream` and settles on the no-match state with no page exception or console error |
| README demo screenshot | `pnpm shots` — same throwaway home, this checkout's sessions filed into three demo groups; `docs/images/sidebar-groups.png` is a 2× live render of the light theme |
| Foreign row seats | `tests/fixtures/seat-probe` registers `sidebar.session.row.leading`; its marker renders inside the shipped session row |
| Project session history read and digested | `docs/SESSIONS.md` (14 sessions + this iteration) |

## Runtime coverage

The four behaviours that used to be `it.todo` now run in `pnpm live` / `tools/live-check.mjs`
against a real Harness:

1. **Archived first click** — a seeded archived row is clicked once and must stay selected
   3 s later, with no `render:` line in `.client-error`.
2. **Foreign row seats** — the seat-probe fixture's marker must appear inside a shipped
   `SessionNodeItem` (the same slot mechanism the schedule/forge plugins use).
3. **Scrolling** — the section scroller reaches the last workspace at 1280×480 and
   the header stays visible.
4. **Keyboard** — session rows take focus, the shipped workspace menu opens focused,
   ArrowDown moves the active item, Escape closes it.

The harness requires a local Desktop runtime and Chrome/Edge; it is intentionally not part
of `pnpm release`. Run it whenever an overlay, layout or slot change lands.

## Acceptance test

1. Reload the Web UI. Each workspace shows `未分组` (holding its sessions), any custom
   groups, and `已归档` when it has archived sessions — each a shipped-style folder row.
   `未分组` has no `⋯`; custom groups do.
2. Hover a workspace row → `+` → type a name in the draft group row → Enter. The group
   appears immediately (page-local write, no reload); Esc / blur cancels.
3. A custom group → `⋯` (or right-click) → 重命名 / 删除分组. Rename edits the row's
   own title slot; delete takes effect immediately and moves its sessions to 未分组.
   Drag one custom group row above/below another to reorder them.
4. Drag a session row onto a custom group row: it moves there; onto `未分组`: it
   returns; onto `已归档`: nothing happens.
5. A group row's `+` opens a blank session that is filed into that group.
6. Watch `<DSH_HOME>/dsh-session-groups/.client-error`: every write appends a
   `groups store: revision=… groups=…` line, and any render failure appears as a
   `render:` entry.

## Verification loop for any further change

```powershell
pnpm bundle                   # artifact (default client)
pnpm check                    # invariants
pnpm test                     # unit + Host contract tests (120, 0 todo)
pnpm live                     # real Harness + headless Chrome (23 checks)
# restart DeepSeek Harness itself (not only the plugin row) after a mode/ownership
# change, wait ~15 s, then read the append-only diagnostics:
#   <DSH_HOME>/dsh-session-groups/.client-error
```

Pass criteria: `check` green, tests green, `pnpm live` 23/23 for UI/slot changes, and no
new `render:` line. For a slot-level change also query the Slots provider:
`sidebar.workspaces` must show this bundle's registration as `active: true`.

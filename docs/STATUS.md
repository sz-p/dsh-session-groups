# Status

Engineering state of the session-groups plugin at the time of writing. The
architecture, build model and hard-won rules live in `ENGINEERING.md`; this file is
the work log: what is done, what is not, and how to verify either.

## Running configuration

| | |
|---|---|
| Activation | takeover mode: `cordis.patch.yml` disables the shipped `ui-workspace` row and inserts this bundle; the host half stays in `index.js` |
| Client | `exports["./client"]` → `lib/client.js` (the build of the vendored browser + this plugin's group layer) |
| Fallback | `node tools/mode.mjs feature` + remove the `ui-workspace` disable + restart: shipped browser with the hand-written `client.js` occupying the region |
| Host | `index.js`: group sidecar (`<DSH_HOME>/dsh-session-groups/groups.v1.json`) + `/dsh-session-groups/api` routes |
| Verified on | Harness `0.2.2-rc.5` (Desktop), vendored from tag `dsh-v0.2.2-rc.5` |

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
| Group popover contract (actions per bucket kind, name draft) | `tests/menu.spec.ts`, 5/5 |
| User-visible parity contract | `tests/parity.spec.ts`, 15 real + 4 `todo` |
| Renderer wiring: every real workspace derives its fixed Ungrouped bucket, custom groups, Archived (when visible), fold state and watermark | `overlays/.../tree.ts` + `WorkspaceBrowser.tsx`; build + static checks |
| Group rows: shipped project-row markup/indent, count, plus, popover, delete confirm, drop zone | `SessionGroupRow`, build |
| Archived default shown as a group (reference-client behaviour) | `overlays/.../stores.ts` (`archivedFilter: 'show'`) |
| Archived first click kept open | vendored `navigation.ts` overlay (`allowArchivedOpen`) |
| Upstream baseline verified (repo, package, tag, commit) | `docs/UPSTREAM.md`; tag `dsh-v0.2.2-rc.5` = `9c2670d3…` |
| Live takeover verification on the rc.5 runtime | independent `DSH_HOME` + temporary web profile + headless Chrome/CDP: sidebar renders `默认工作区 → 未分组 → 新会话`; menu create, drag into group, collapse/expand, rename, delete all pass with no console error/exception |
| Project session history read and digested | `docs/SESSIONS.md` (14 sessions + this iteration) |

## Not done

These four are the remaining `todo` entries in `tests/parity.spec.ts`; all need the
running Harness or a browser, not a unit test:

1. **Archived first click** — the navigation overlay implements it, but the race only
   appears with the real session-list reference counting. Verify live: click an
   archived row once, it must stay open, and `.client-error` must gain no `render:` line.
2. **Foreign row seats** — `sidebar.session.row.leading/trailing/hover` entries from
   other plugins (schedule clock, forge marks) must render on the shipped
   `SessionNodeItem` the takeover build uses. Verify live against the desktop profile.
3. **Scrolling** — the panel root must stay the only scroller with a sticky header
   (README's "滚动结构" section). Verify with many rows at a short window height.
4. **Keyboard focus and menu navigation** — shipped row focus rings and the official
   `Menu` primitive's arrow/Enter/Escape behaviour must survive. Verify with the
   keyboard modality on.

## Acceptance test

1. Reload the Web UI. Each workspace shows `未分组` (holding its sessions), any custom
   groups, and `已归档` when it has archived sessions — each a shipped-style folder row
   with a count and `⋯`.
2. `未分组` → `⋯` → 新建分组 → type a name → Enter. The group appears immediately
   (page-local write, no reload).
3. A custom group → `⋯` → 重命名 / 上移 / 下移 / 删除分组 (delete asks first).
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
pnpm test                     # unit + Host contract tests
# restart the plugin row, wait ~15 s, then read the append-only diagnostics:
#   <DSH_HOME>/dsh-session-groups/.client-error
```

Pass criteria: `check` green, tests green, and no new `render:` line. For a slot-level
change also query the Slots provider: `sidebar.workspaces` must show this bundle's
registration as `active: true`.

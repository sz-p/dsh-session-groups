# Session Groups (会话分组)

[简体中文](README.md) | **English**

Adds a **session-group** level under every workspace in the [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH) sidebar, turning the two-level "workspace → session" list into three levels:

```text
workspace  →  group  →  session
```

Group membership is the plugin's own data layer: the host half writes a single sidecar file, while archive, pin, new-session and every other write still go through DSH's own services. The plugin never touches the host's session or workspace storage.

> This is a community plugin, not affiliated with DeepSeek. The browser half is built from the upstream `@deepseek-ai/dsh-client-ui-workspace` package — see [Architecture](#architecture) and [License and third-party code](#license-and-third-party-code).

## Demo

A live render of the plugin in a real Harness, regenerated with `pnpm shots`: under one workspace sit Ungrouped, three custom groups and Archived; group counts stay visible, a pinned session floats to the front of its group, and the over-watermark "交互细节" group shows five rows plus a "Show 2 more sessions".

[![Sidebar: under the dsh-session-groups workspace are Ungrouped, three custom groups and Archived; rows carry counts, a pinned session shows a pin, and one group offers "Show 2 more sessions"](docs/images/sidebar-groups.png)](docs/images/sidebar-groups.png)

## Features

| Capability | Detail |
|---|---|
| **Two fixed groups** | Every workspace always has **Ungrouped** (no membership, not archived) and **Archived** (listed in the host's `archivedSessionIds`). The data model keeps them unrenamable and undeletable |
| **Custom groups** | Create from the workspace-row plus; rename / delete from the group menu (icons and dividing rule match the workspace context menu); drag a group row to reorder. Delete takes effect immediately and only clears membership: the sessions fall back to Ungrouped and are never deleted |
| **Drag to file** | Drop a session row on a group row to file it; drop on Ungrouped to unfile; dropping on Archived or across workspaces is refused |
| **Plus buttons** | The workspace-row plus creates a group (name it in place); a group row's chat-plus opens a new session in that group |
| **Fold and counts** | Clicking a group row folds / unfolds it (same as workspace rows); counts stay visible; **View options** folds or unfolds everything |
| **Watermark and Show more** | A group folds once it exceeds its watermark; running, waiting-for-input, unread-completed and current rows raise that group's watermark to their position. The watermark only rises and resets when the user folds the group |
| **Search** | The search box in the panel header filters the session tree by title; the takeover build keeps the upstream `session/searchStream` streamed content search and its result list |
| **Upstream-consistent interaction** | Hovering a row swaps the relative time for actions (`⋯` / archive / pin), a hover card appears after ~0.8 s, right-clicking any row opens the same menu as `⋯`, double-clicking a session title renames it, menus support ↑ / ↓ / Home / End / Esc, and session rows can be dragged to reorder inside their group |
| **Light and dark** | Only `--dsw-*` theme tokens are used, so it follows theme switches; `prefers-reduced-motion` and touch input are taken into account |

## Install

### Requirements

- **DSH Runtime**: DSH `0.4.x` (`engines.dsh` is `^0.4.0-rc.1`; verified on `0.4.0-rc.1`).
- **Development & Build**: Node.js 22+ and pnpm 12+.

### Installation Methods

#### Method 1: Via DSH Web UI (Recommended)

1. Open the DSH Web UI and navigate to the **Plugins** settings page.
2. Click **Add plugin**.
3. Enter the package name:
   ```text
   @psz/dsh-session-groups
   ```
4. Confirm installation and enable the plugin.
5. **Restart DSH Desktop** for host-side changes to take effect (reloading the page is not enough).

#### Method 2: Via DSH CLI

Run the following command in your terminal to install into the current profile (e.g. `desktop`):

```powershell
# Add and install the plugin
dsh plugin --profile desktop add @psz/dsh-session-groups

# Restart DSH Desktop to take effect
```

#### Method 3: From Source via Local Link (Development)

For customization or development:

```powershell
# 1. Clone the repository
git clone https://github.com/sz-p/dsh-session-groups.git
cd dsh-session-groups

# 2. Install dependencies and build client bundle
pnpm install
pnpm bundle

# 3. Symlink local checkout into DSH profile
dsh plugin --profile desktop add "link:<absolute-path-to-this-repo>"
```

### Uninstallation

Removing the plugin immediately restores the official sidebar. Your group data is preserved in `<DSH_HOME>/dsh-session-groups/`, so reinstalling restores your previous groups:

```powershell
dsh plugin --profile desktop remove @psz/dsh-session-groups
```

> **Takeover install**: `cordis.patch.yml` disables the shipped `ui-workspace` row, so this plugin takes over every registration that row used to make (the browsing region and its five child slots, row actions, dialogs, toasts, context menus, the `uiWorkspace` service and the dictionaries). In other words it **replaces the whole sidebar browsing region** rather than adding a few rows next to it. To go back to "shipped sidebar plus a small injection", switch to the `feature` fallback mode (see [Development](#development)).

## Usage

- **Create a group**: hover a workspace row → click its plus → type the name in place → Enter; Escape or blur cancels.
- **Reorder groups**: drag a custom group row above or below another one; the fixed buckets never take part in ordering.
- **Rename in place**: group menu (`⋯` or right-click) → rename; the field appears in that group row's own title slot.
- **Order sessions inside a group**: drag a session row above/below a sibling; drop it on another group's header to file it there.
- **Delete without a second confirmation**: the group disappears immediately and its sessions return to Ungrouped.
- **New sessions land in Ungrouped**: the plugin only writes membership when the user explicitly moves a session; "no record" already means Ungrouped.
- **Archiving keeps membership**: archiving only moves a session into the Archived bucket; after unarchiving it returns to its group if that group still exists.
- **No cross-workspace moves**: the host derives a session's workspace from its `cwd`, and there is no "move this session to another workspace" API, so dragging only works inside a workspace.
- **After a workspace is deleted**: the host keeps the session logs, those sessions lose their membership, and they show up in the **Unattached** bucket at the bottom of the panel instead of disappearing.
- **Sorting matches upstream**: pinned sessions float to the front of their group (most recently pinned first), the rest are ordered by `updatedAt` descending, so new sessions naturally come first.
- **Naming rules**: group names are unique per workspace and may not reuse "Ungrouped" or "Archived".

## Data and storage

A single sidecar file, easy to back up:

```text
<DSH_HOME>/dsh-session-groups/groups.v1.json
```

```jsonc
{
  "revision": 7,
  "groups": [{ "id": "g-…", "workspaceId": "…", "name": "Refactor", "order": -1731400000000 }],
  "assignments": { "session-…": "g-…" }   // only sessions the user filed explicitly
}
```

Writes use a temp file plus rename and carry a `revision` optimistic-concurrency check: if another window wrote first, this write is rejected with a refresh prompt instead of overwriting it. `DSH_HOME` defaults to `~/.dsh`.

The host half exposes a few **read-only** endpoints under `/dsh-session-groups/api`, and only answers loopback, same-origin requests:

| Endpoint | Purpose |
|---|---|
| `state` | Read the current group document |
| `client/graph` | Whether the host-composed client module graph contains this plugin's browser row |
| `client/ping` | Browser-half liveness; `stage` is `apply` / `mount` / `render`, each writing a `.client-ping-*` file |
| `client/error` | Panel render failures, written to `.client-error` |

## Architecture

The browser half is **built from the upstream repository**: `vendor/` is a byte-for-byte copy of tag `dsh-v0.4.0-rc.1` (commit `a27af8b2…`), edits to shipped files live in `overlays/` at the same repo-relative paths, the plugin's own pure logic and components live in `src/features/session-groups/`, and the build output `lib/client.js` is the default entry.

| Location | Role |
|---|---|
| `index.js` | Host half: group sidecar plus the plugin-owned HTTP prefix; also exports the `Config` schema mirroring the shipped `ui-workspace` (browser-synced settings) |
| `vendor/` | Byte-for-byte upstream copy (`vendor/PROVENANCE.md`, `vendor/CHECKSUMS.json`) |
| `overlays/vendor/ui-workspace/src/client/**` | The few changes the shipped files need (group children in the tree, group rows in the renderer, archived first click, archived shown by default, archived search results open directly, workspace plus creates a group) |
| `src/features/session-groups/**` | Testable pure logic: `bucket` (bucket derivation), `render` (fold / counts / watermark), `drag` (session drop decisions), `reorder` (group drag ordering), `new-session` (which blank a plus files), `menu` (action set), `state` / `store` (host routes and subscriptions) |
| `client.js` | Hand-written client used by the `feature` fallback mode |
| `lib/client.js` | Default entry for takeover mode (the build of `vendor` + `overlays` + `src`) |
| `tools/` | Build (`build.mjs`), self-check (`check.mjs`), live regression (`live-check.mjs`), README screenshot (`shots.mjs`), mode switch (`mode.mjs`) |

The build has three steps: assemble `vendor/` + `src/` into `.build/`, overwrite files from `overlays/` at identical paths, then bundle with esbuild as CommonJS for the browser and compile `*.module.css` with lightningcss, finally wrapping the result in DSH's loader closure factory. The only externals are the five modules the host itself seeds: `@deepseek-ai/cordis`, `@deepseek-ai/dsh-client-store`, `@deepseek-ai/dsh-client-ui-primitives/client`, `react` and `react/jsx-runtime`; `@deepseek-ai/dsh-util-text-search` and `fuzzysort` are bundled into the artifact.

## Differences from the shipped sidebar

- **One extra level**: group rows (folder / count / `⋯` / plus), the group menu, drag-to-file and the **Unattached** fallback bucket at the bottom.
- **Archived is shown as a group by default** (upstream hides archived sessions by default and has no group level).
- **Archived sessions open on click** (upstream refuses to open them by default).
- **Pinning floats within the session's own group** (upstream floats to the top of the workspace); unpinning returns to the current sort order.
- **Blank sessions show "New session" inline** (upstream leaves the row title empty and only says so in the hover card).
- **The workspace-row plus creates a group** (upstream it opens a new session; group rows keep their chat-plus for sessions), and Ungrouped carries no `⋯` menu.
- **The group menu keeps only Rename and Delete**: icons and a dividing rule match the workspace context menu, and a group row also opens it on right-click; order moves to dragging a group row, delete takes effect immediately, and the rename field edits in place.
- **The workspace plus is a plain `+`** that creates a group, while session rows can still be dragged to reorder inside their group.
- **Row-level foreign seats** (`sidebar.session.row.leading/trailing/hover`) are rendered by this plugin from the slot registry instead of the shipped `renderSlot`: the result looks the same, but an entry that declares and renders its own child slots cannot work.
- **Menus and dialogs are reimplemented here**: metrics match the shipped primitives, but there are no submenus and no hover-stage animation; menus have arrow-key navigation, rows do not.

## Development

```powershell
pnpm install
pnpm bundle     # rebuild lib/client.js (the default entry)
pnpm check      # manifest, artifact, overlays, vendor checksums, inject-vs-disable conflicts
pnpm test       # vitest: bucket derivation / renderer model / drag / data layer / host contract
pnpm live       # real Harness + headless Chrome regression (Windows desktop environment)
pnpm shots      # regenerate the README screenshot (docs/images/)
pnpm release    # bundle + check + test
node tools/mode.mjs status   # current entry and what the shipped row should be doing
```

`pnpm live` seeds a temporary `DSH_HOME` from `~/.dsh`, starts a real Harness on an idle port and drives headless Chrome/CDP through group CRUD, dragging, archiving, scrolling, keyboard navigation and a foreign slot probe. It needs DSH Desktop and Chrome/Edge on the machine, so it is not part of `pnpm release`. `pnpm shots` reuses the same throwaway home, files this repository's own sessions into three demo groups and writes the sidebar screenshot to `docs/images/` (it needs Desktop and Chrome/Edge too, and never writes the real `~/.dsh`). To return to "shipped sidebar plus the hand-written client", run `node tools/mode.mjs feature`, point `exports["./client"]` back at `./client.js`, and remove the `ui-workspace` disable from the patch.

## Compatibility and risks

- **It takes over the whole browsing region**: if a DSH upgrade changes the `sidebar.workspaces` props, this plugin has to follow (re-align `vendor/` and `overlays/`, see `docs/UPSTREAM.md`).
- **Render failures stay contained**: a broken panel shows a single notice and leaves the rest of the sidebar intact; disabling or removing the plugin restores the shipped list.
- **Version pinning is deliberate**: sources copied straight from `master` once crashed the renderer on an older runtime, so `vendor/` must be pinned to the tag that matches the running Harness instead of following `master`.

## Privacy

- No telemetry, no analytics, no outbound network requests; the only HTTP is loopback, same-origin and read-only.
- Group data is written only to the local `<DSH_HOME>/dsh-session-groups/groups.v1.json` and contains no session content.
- Diagnostics (`.client-ping-*`, `.client-error`) are appended to the local `DSH_HOME` only and never uploaded.

## Repository layout

```text
index.js                 Host half: group sidecar plus plugin HTTP routes
client.js                Hand-written client for the feature fallback mode
lib/client.js            Takeover build output (the default entry)
cordis.patch.yml         Plugin patch: disable the shipped ui-workspace row, insert this bundle
locale/{zh,en}.json      The plugin's own strings
src/client/index.ts      Browser entry
src/features/session-groups/   Group logic and components
overlays/                Same-path replacements for vendored files
vendor/                  Byte-for-byte upstream copy
tests/                   vitest specs and the foreign-seat probe fixture
tools/                   Build, self-check, live regression, README screenshot, mode switch
docs/                    Engineering, status, test plan, upstream baseline, session notes
docs/images/             README demo screenshot (generated by `pnpm shots`)
```

## Documentation

| File | Contents |
|---|---|
| [`docs/ENGINEERING.md`](docs/ENGINEERING.md) | Layout, build model, activation, lessons learned |
| [`docs/STATUS.md`](docs/STATUS.md) | Current state, verification evidence, acceptance script |
| [`docs/TEST-PLAN.md`](docs/TEST-PLAN.md) | Behaviour-to-test matrix and parity list |
| [`docs/UPSTREAM.md`](docs/UPSTREAM.md) | Upstream verification result and iteration baseline |
| [`docs/SESSIONS.md`](docs/SESSIONS.md) | Development session notes (historical record) |
| [`docs/RELEASE.md`](docs/RELEASE.md) | Open-source and npm release checklist and steps (Chinese) |
| [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) | Third-party code and licenses |

## License and third-party code

Released under the [MIT license](LICENSE), copyright `sz-p`.

Everything under `vendor/` is a byte-for-byte copy of the upstream [deepseek-harness](https://github.com/deepseek-ai/deepseek-harness) repository (MIT, Copyright (c) 2026 DeepSeek). The upstream license and notice are reproduced in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md), the sync procedure is in [`vendor/PROVENANCE.md`](vendor/PROVENANCE.md), and `pnpm check` guards against drift through `vendor/CHECKSUMS.json`.

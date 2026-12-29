# Vendored upstream sources

Everything under this directory is copied **verbatim** from the DeepSeek Harness
repository (MIT License, Copyright (c) 2026 DeepSeek) so the plugin can be built
standalone while the browser half stays the shipped implementation.

| | |
|---|---|
| Upstream | https://github.com/deepseek-ai/deepseek-harness |
| Tag | `dsh-v0.4.0-rc.1` |
| Commit | `a27af8b2726eccfcbdbffc1c79b5100248bb81bc` |
| Package version | `@deepseek-ai/dsh-client-ui-workspace@0.4.0-rc.1` |
| Chosen because | the running Harness reports `0.4.0-rc.1`; the previous baseline was `0.2.2-rc.5` |

## What is copied

| Path | Source path upstream | Why |
|---|---|---|
| `ui-workspace/src` | `packages/client/ui-workspace/src` | the whole browser half: region, rows, tree, stores, session actions, dialogs, toasts, context menus, picker, dictionaries, recently-viewed sessions, Edit workspace dialog and streamed search |
| `ui-workspace/locale` | `packages/client/ui-workspace/locale` | the shipped UI dictionaries (8 languages) |
| `util-values/src` | `packages/util/values/src` | pure fold helpers the shipped preset **inlines** instead of requiring |
| `util-text-search/src` | `packages/util/text-search/src` | multilingual fuzzy index the sidebar tree and Workspace picker use; upstream inlines it, so this build bundles its source and `fuzzysort` instead of requiring a module-table row |
| `util-workspace-path/src` | `packages/util/workspace-path/src` | same |
| `workspace-controller/src/default-workspace.ts` | `packages/api/workspace-controller/src/default-workspace.ts` | the default-workspace naming fold the shipped preset inlines |

## Local modifications

**None.** The vendored tree is kept byte-identical to upstream so it can be
re-synced with a plain copy. Session-group behavior is added by this plugin's own
sources under `src/` (see `src/client/index.ts`), by the overrides under
`overlays/`, and by the pure-package aliases in `tools/build.mjs`.

## Re-syncing

```sh
git -C <harness-clone> fetch --depth 1 origin tag <tag>
git -C <harness-clone> worktree add --detach <rc-dir> <tag>
git -C <rc-dir> sparse-checkout set \
  packages/client/ui-workspace \
  packages/util/values \
  packages/util/text-search \
  packages/util/workspace-path \
  packages/api/workspace-controller
# then copy the paths listed above, refresh checksums, and rebuild:
node tools/check.mjs --write
node tools/build.mjs
pnpm test
```

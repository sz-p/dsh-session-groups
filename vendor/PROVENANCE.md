# Vendored upstream sources

Everything under this directory is copied **verbatim** from the DeepSeek Harness
repository (MIT License, Copyright (c) 2026 DeepSeek) so the plugin can be built
standalone while the browser half stays the shipped implementation.

| | |
|---|---|
| Upstream | https://github.com/deepseek-ai/deepseek-harness |
| Tag | `dsh-v0.2.2-rc.1` |
| Commit | `66491b05e3f05ad35bcdd4f6cd7ed26041d9e3db` |
| Package version | `@deepseek-ai/dsh-client-ui-workspace@0.2.2-rc.1` |
| Chosen because | the running Harness in this profile reports `0.2.2-rc.1`; an earlier copy taken from `master` (`0.2.2-rc.2`) crashed the slot at render time on this runtime |

## What is copied

| Path | Source path upstream | Why |
|---|---|---|
| `ui-workspace/src` | `packages/client/ui-workspace/src` | the whole browser half: region, rows, tree, stores, session actions, dialogs, toasts, context menus, picker, dictionaries |
| `ui-workspace/locale` | `packages/client/ui-workspace/locale` | the shipped UI dictionaries (8 languages) |
| `util-values/src` | `packages/util/values/src` | pure fold helpers the shipped preset **inlines** instead of requiring |
| `util-workspace-path/src` | `packages/util/workspace-path/src` | same |
| `workspace-controller/src/default-workspace.ts` | `packages/api/workspace-controller/src/default-workspace.ts` | the default-workspace constant the shipped preset inlines |

## Local modifications

**None.** The vendored tree is kept byte-identical to upstream so it can be
re-synced with a plain copy. Session-group behavior is added by this plugin's own
sources under `src/` (see `src/client/index.ts`), and the build maps the three
inlined specifiers to the vendored copies through `tools/build.mjs` aliases.

## Re-syncing

```powershell
git -C <harness-clone> fetch --depth 1 origin tag <tag>
git -C <harness-clone> worktree add --detach <rc-dir> <tag>
git -C <rc-dir> sparse-checkout set packages/client/ui-workspace packages/util/values packages/util/workspace-path packages/api/workspace-controller
# then copy the five paths listed above and update this table
```

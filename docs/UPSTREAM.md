# 上游核实与迭代基线

本文件回答两个问题：**`@deepseek-ai/dsh-client-ui-workspace` 的原始仓库是哪一个**，
以及**本轮迭代应该以哪个版本为基线**。核实时间：2026-11-30。

## 结论

| 项 | 值 |
|---|---|
| 仓库 | <https://github.com/deepseek-ai/deepseek-harness> |
| 包路径 | `packages/client/ui-workspace` |
| 包名 | `@deepseek-ai/dsh-client-ui-workspace` |
| 请求中的链接 | `https://github.com/deepseek-ai/deepseek-harness/tree/master/packages/client/ui-workspace` —— 可访问（HTTP 200），页面标题与包描述一致 |
| 本机运行版本 | `0.2.2-rc.5`（Desktop profile；`vendor/PROVENANCE.md` 记录） |
| 迭代基线 | **tag `dsh-v0.2.2-rc.5`，commit `9c2670d3bce5275e0d1610272958121af87787bb`** |
| `master` 现状 | 最新发布提交为 `release(dsh): 0.2.3-alpha.3`，与本机 `0.2.2-rc.5` 不同；**不要**直接拿 master 覆盖本机运行时 |

## 核实过程

1. 打开 `tree/master/packages/client/ui-workspace`：页面正常返回，包名、目录结构与需求一致。
2. GitHub Contents API 读取 **tag 下的 `package.json`**：
   `…/contents/packages/client/ui-workspace/package.json?ref=dsh-v0.2.2-rc.5`
   → `"name": "@deepseek-ai/dsh-client-ui-workspace"`，`"version": "0.2.2-rc.5"`。
3. GitHub Git Refs API 读取 tag：
   `…/git/refs/tags/dsh-v0.2.2-rc.5`
   → commit `9c2670d3bce5275e0d1610272958121af87787bb`，与 `vendor/PROVENANCE.md` 完全一致。
4. 页面显示的 `master` 最新发布提交为 `release(dsh): 0.2.3-alpha.3`。历史会话也记录过：
   从 master（当时 `0.2.2-rc.2`）拷来的源码在当时的 `0.2.2-rc.1` 运行时上渲染崩溃。
5. 本轮再次核对：Desktop 运行时已自动升级到 `0.2.2-rc.5`（`dsh --version` 与
   `resources/runtime/primary-runtime/runtime.json` 均为 `0.2.2-rc.5`），因此 `vendor/`
   已整体平移 `dsh-v0.2.2-rc.1` → `dsh-v0.2.2-rc.5`，两个 overlay
   （`WorkspaceBrowser.tsx` / `Rows.tsx`）已用三方合并重新落到新基线上。

因此：**需求里的 GitHub 地址正确，但"基于原始仓库"必须钉在运行版本对应的 tag 上**，而不是
跟随 master。升级运行时之后再整体平移基线。

## 本仓库如何使用原始仓库

- `vendor/` 是 tag 的**逐字节拷贝**（只做 Git 换行归一化），由 `vendor/CHECKSUMS.json` 守护；
  不在 `vendor/` 里改一行代码。
- 插件自己的代码在 `src/`；对原始文件的修改放在 `overlays/<同样的相对路径>`，构建时覆盖。
- 宿主半边 `index.js` 只写自己的 sidecar，不碰宿主的会话/工作区存储。
- 两种客户端模式（`tools/mode.mjs status`）：
  - `takeover`（当前）：`lib/client.js` = `vendor` + `overlays` 的构建，原始 `apply` 接管全部注册；
  - `feature`（回退）：手写 `client.js` 占用 `sidebar.workspaces`，官方行保持启用。

## 重新同步（升级运行时后）

```powershell
# 1. 取运行版本对应的 tag
git -C <harness-clone> fetch --depth 1 origin tag dsh-vX.Y.Z
git -C <harness-clone> worktree add --detach <dir> dsh-vX.Y.Z
git -C <dir> sparse-checkout set packages/client/ui-workspace `
  packages/util/values packages/util/workspace-path packages/api/workspace-controller

# 2. 覆盖 vendor 的五个路径（见 vendor/PROVENANCE.md 的表）

# 3. 刷新校验和并回归
node tools/check.mjs --write
node tools/build.mjs
pnpm test
```

升级检查单：`vendor/PROVENANCE.md` 的 tag/commit、`package.json` 的 `engines.dsh`、
`dsh.client.inject` 列表、overlay 的目标文件是否仍存在（`check` 会拦住），以及
`cordis.patch.yml` 里的 `ui-workspace` 行 id。

## 与需求的偏差说明

需求描述里说"原始仓库应该是 …，需要你核实"。核实结果为**是**，但补充两点：

1. 该目录是 monorepo 的一个包，不是独立仓库；历史记录里的 package 版本号才是基线判据。
2. 迭代应以 tag 而不是 `master` 为基线；`docs/TEST-PLAN.md` 的验收行为来自本仓库 README
   与上游 README 的交集，上游 README 中本插件不需要的部分（Workspace picker、目录选择等）
   不纳入本轮范围。

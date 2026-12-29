# 上游核实与迭代基线

核实时间：2026-12-29。

## 结论

| 项 | 值 |
|---|---|
| 仓库 | <https://github.com/deepseek-ai/deepseek-harness> |
| 包路径 | `packages/client/ui-workspace` |
| 包名 | `@deepseek-ai/dsh-client-ui-workspace` |
| 本机运行版本 | `0.4.0-rc.1`（Desktop profile；`Runtime.getVersion` 与安装包的 `package.json` 一致） |
| 迭代基线 | **tag `dsh-v0.4.0-rc.1`，commit `a27af8b2726eccfcbdbffc1c79b5100248bb81bc`** |
| 插件要求 | `engines.dsh` = `^0.4.0-rc.1`，已在 `0.4.0-rc.1` 实机验证 |
| 同步日期 | 2026-12-29 |

上一轮基线为 `dsh-v0.2.2-rc.5`。这次是跨两个次版本的升级，不是只放宽
`engines.dsh`：上游侧栏内部 API 有实际变更，必须整体平移 `vendor/` 并重新移植
overlay。

## 本轮需要跟进的上游变化

- 会话内容搜索改为 `session/searchStream` 流式端点，侧栏搜索使用
  `@deepseek-ai/dsh-util-text-search`（依赖 `fuzzysort@4.0.2`）；旧的一元
  `session/search` 已移除。
- 工作区存储升级为环境模型：`WorkspaceView` 通过环境/目录列表描述工作区。
  本插件仍按工作区 id 保存分组，不改写宿主的工作区存储。
- 浏览器外部依赖路径改为 `@deepseek-ai/dsh-client-ui-primitives/client` 等；
  客户端运行在 React 19 上。
- 上下文菜单工厂改用 `useContextMenuOpener` 和 `getTriggerProps(target, options, opener)`，
  行按钮显式传入 `opener`。
- `ui-workspace` 的 Host 半边导出 `Config`
  （`recentViewLimit`、`searchRetryMs`、`searchRetryMaxMs`，均为 volatile），
  浏览器 `apply(ctx, config)` 通过同步配置读取。本插件接管该行后必须在自己的
  `index.js` 里导出同形 `Config`，并把浏览器 `apply` 收到的 `config` 原样转发
  给 vendored `apply`。
- 新增最近查看会话（Recent views）、Edit workspace 对话框、持久化搜索过滤与
  `ui-session-status` 客户端依赖；`dsh.client.inject` 已补上
  `@deepseek-ai/dsh-client-ui-session-status`。

## 本仓库如何使用原始仓库

- `vendor/` 是 tag 的**逐字节拷贝**（只做 Git 换行归一化），由
  `vendor/CHECKSUMS.json` 守护；不在 `vendor/` 里改一行代码。
- 插件自己的代码在 `src/`；对原始文件的修改放在 `overlays/<同样的相对路径>`，
  构建时覆盖。当前有 6 个 overlay：
  - `navigation.ts`：允许已归档会话被显式打开后保持在主视图；
  - `stores.ts`：默认 `archivedFilter: 'show'`，让「已归档」桶作为分组可见；
  - `tree.ts`：在每个真实工作区下派生会话分组 `children`；
  - `rows/Rows.tsx`：工作区行加号改为「新建分组」，归档行不再标注不可打开；
  - `rows/SearchResultItem.tsx`：归档搜索结果也允许直接打开；
  - `rows/WorkspaceBrowser.tsx`：分组行渲染、折叠、水位线、拖拽归组/组内排序、
    原位命名、分组菜单，以及工作区加号的分组草稿。
- `vendor/util-text-search/src` 是新增的逐字节拷贝；`tools/build.mjs` 通过别名
  把 `@deepseek-ai/dsh-util-text-search` 指向它，并把 `fuzzysort` 打进产物。
- 宿主半边 `index.js` 只写自己的 sidecar（分组定义与归属），不碰宿主的
  会话/工作区存储；同时导出与官方 `ui-workspace` 同形的 `Config`。

## 重新同步（升级运行时后）

```sh
# 1. 取运行版本对应的 tag
git -C <harness-clone> fetch --depth 1 origin tag dsh-vX.Y.Z
git -C <harness-clone> worktree add --detach <dir> dsh-vX.Y.Z
git -C <dir> sparse-checkout set packages/client/ui-workspace \
  packages/util/values packages/util/text-search packages/util/workspace-path \
  packages/api/workspace-controller

# 2. 覆盖 vendor 的六个路径（见 vendor/PROVENANCE.md 的表）

# 3. 刷新校验和并回归
node tools/check.mjs --write
node tools/build.mjs
pnpm test
```

升级检查单：`vendor/PROVENANCE.md` 的 tag/commit、`package.json` 的 `engines.dsh`
与 `dsh.client.inject`、Host `Config` 字段是否仍与官方 `ui-workspace` 一致、
overlay 的目标文件是否仍存在（`check` 会拦住）、`cordis.patch.yml` 里的
`ui-workspace` 行 id，以及是否新增了需要 vendoring/内联的纯包依赖。

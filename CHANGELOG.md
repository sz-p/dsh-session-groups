# Changelog

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 与[语义化版本](https://semver.org/lang/zh-CN/)。

## [Unreleased]

暂无。

## [1.3.0] - 2026-12-29

适配 DSH `0.4.0-rc.1`。

### 变更

- 上游基线从 `dsh-v0.2.2-rc.5` 平移到 `dsh-v0.4.0-rc.1`（commit `a27af8b2…`），并按新上游结构重新移植 6 个 overlay。
- 浏览器入口 `apply(ctx, config)` 现在接收并原样转发宿主导出的同步配置；`index.js` 新增与官方 `ui-workspace` 同形的 `Config`（`recentViewLimit` / `searchRetryMs` / `searchRetryMaxMs`）。
- 会话搜索跟进新的 `session/searchStream` 流式端点与 `@deepseek-ai/dsh-util-text-search`；新增 `vendor/util-text-search/src`，构建时内联该原语并把 `fuzzysort@4.0.2` 打进产物。
- 适配新版上下文菜单 opener API（`useContextMenuOpener`）、工作区环境模型、React 19 与 `/client` 外部依赖路径。
- `engines.dsh` 改为 `^0.4.0-rc.1`；`dsh.client.inject` 增加 `@deepseek-ai/dsh-client-ui-session-status`。

### 修复

- 保持侧栏分组树、工作区加号新建分组、分组折叠/拖拽/水位线、原位重命名、删除即生效、归档会话可直接打开等行为在新版上游上不变。

### 测试

- 更新 `tests/bundle.spec.ts` 以适配新的 `@deepseek-ai/dsh-client-ui-primitives/client` 外部路径；当前 120 项单测全部通过，`node tools/check.mjs` 通过（48 个 vendor 文件校验和一致）。
- 在临时 `DSH_HOME`、独立 Web 端口与无头 Chrome/CDP 下对 DSH `0.4.0-rc.1` 做实机验证：`node tools/live-check.mjs` 23/23 通过（含分组 CRUD、拖拽归组与组内排序、归档首击、Show more、滚动、键盘与外部槽位探针），无页面异常或控制台错误；另外单独验证了新的 `session/searchStream` 检索路径。
- `tools/live-check.mjs` 适配 workspace 存储 v3 的环境表播种逻辑，并支持 macOS 的 Desktop/Chrome 路径。

## [1.2.0] - 2026-12-14

### 修复

- 修复工作区行与会话行的三点菜单图标悬停时出现灰色背景块的问题：改用 context-menu 包自带的 `size: 'row'` 行内控件，悬停只高亮图标本身。

### 测试

- 新增 `tests/row-trigger.spec.ts`，覆盖两个行内 `contextMenu.button` 调用都传入行尺寸。
- 当前单测 120 项；`node tools/check.mjs` 通过。

## [1.1.0] - 2026-12-01

自 1.0.0 起，分组交互按「工作区 → 分组 → 会话」的实际操作顺序重做。

### 新增

- 工作区行的加号改为「新建分组」：分组名输入框直接出现在新分组将占据的位置，Enter 创建，Esc / 失焦取消。
- 自定义分组可拖动排序：拖到另一分组的上 / 下方即写入新顺序。
- 分组内的会话行恢复拖拽排序：拖到同组另一行上 / 下方调整位置；拖到分组行仍归入该分组。

### 变更

- 「未分组」不再显示 `⋯` 菜单；新建分组改由工作区行加号触发。
- 自定义分组菜单只保留「重命名」「删除分组」，移除上移 / 下移；菜单图标、危险色和分割线与工作区右键菜单一致，并支持右键分组行打开。
- 分组重命名改为在分组行内原地编辑，输入框不再出现在分组下方另起一行。
- 工作区行「新建分组」使用纯 `+` 图标，不再使用文件夹图标。
- 删除分组不再弹出二次确认，直接删除并把组内会话移回「未分组」。

### 修复

- 修复分组桶接管会话列表后，会话行不能再拖拽调整顺序的问题。
- 分组菜单与工作区右键菜单对齐：宽度 144px、圆角 16px、行高 34px；危险项悬停改为与工作区菜单一致的 5% 红色背景。

### 测试

- 新增 `session-order` 纯逻辑与 10 条单测：完整工作区顺序、其他桶相对顺序、首尾移动、置顶块、空白行、桶外目标。
- 分组菜单契约补充工作区菜单同构断言（宽度、圆角、行高、图标、分割线、危险悬停）；实机检查改为右键打开菜单，并覆盖分组内会话拖拽排序与删除立即生效。
- 当前单测 119 项、实机 23/23；`node tools/check.mjs` 通过。

### 文档

- README（中/英）更新分组新建、排序、删除、右键菜单与原地重命名说明。

## [1.0.0] - 2026-11-30

正式发布版本 1.0.0。

### 文档
- README（中/英）新增详尽的【安装】说明（含 Web 界面、CLI 与源码链接三种方式及卸载指南）。
- README（中/英）增补「演示」一节：分组树截图放在 `docs/images/sidebar-groups.png`。
- 新增 `tools/shots.mjs`（`pnpm shots`）：从本仓库的会话历史播种临时 `DSH_HOME`，启动真实 Harness 并重新生成上述截图。

### 新增
- 侧栏每个工作区下的会话分组：固定「未分组」「已归档」+ 自定义分组（新建 / 重命名 / 上移 / 下移 / 删除）。
- 会话行拖拽归组；拖到「未分组」取消归组；拖到「已归档」或跨工作区一律拒绝。
- 工作区行与分组行的聊天加号：新建会话并直接归入该分组。
- 分组折叠与计数、水位线与「显示更多」、视图选项折叠 / 展开全部。
- 面板搜索按标题过滤会话树；takeover 构建保留官方 `sessions.search` 内容检索。
- 分组菜单、右键菜单、悬停信息卡、双击重命名，以及菜单的 ↑ / ↓ / Home / End / Esc 导航。
- 只引用 `--dsw-*` 主题 token，跟随明暗主题；考虑 `prefers-reduced-motion` 与触屏。
- 宿主 sidecar `<DSH_HOME>/dsh-session-groups/groups.v1.json`：临时文件 + rename 写入，`revision` 乐观并发控制。
- 只读诊断端点 `state` / `client/graph` / `client/ping` / `client/error`，仅响应回环 + 同源请求。

### 说明
- 接管式安装：`cordis.patch.yml` 停用官方 `ui-workspace` 行，由本插件替换整个侧栏浏览区域；停用或卸载即恢复官方侧栏，分组数据保留。
- 浏览器半边基于上游 `dsh-v0.2.2-rc.5`（commit `9c2670d3…`）构建，`vendor/` 为逐字节拷贝，许可与同步方式见 `THIRD_PARTY_NOTICES.md` 与 `vendor/PROVENANCE.md`。
- 要求 DSH `>=0.2.2-rc.1 <0.3.0`，已在 `0.2.2-rc.5` 实机验证。

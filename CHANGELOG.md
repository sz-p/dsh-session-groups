# Changelog

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 与[语义化版本](https://semver.org/lang/zh-CN/)。

## [Unreleased]

### 变更

- 工作区行的加号从「新建会话」改为「新建分组」：分组名输入框直接出现在新分组将占据的位置，Enter 创建，Esc / 失焦取消。
- 「未分组」不再显示 `⋯` 菜单；新建分组改由工作区行加号触发。
- 自定义分组菜单只保留「重命名」「删除分组」；移除上移 / 下移，改为拖动分组行到另一分组的上 / 下方来调整顺序。
- 分组重命名改为在分组行内原地编辑，输入框不再出现在分组下方另起一行。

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

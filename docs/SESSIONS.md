# 本工程 DSH 会话纪要（2026-11-30）

读取范围：`%USERPROFILE%\.dsh\sessions\<project-session-dir>\`
下全部 14 个会话（13 个用户会话 + 1 个评审子智能体），时间均为本地时间（Asia/Shanghai）。
会话日志是 zstd 分帧的 JSONL（每条记录一个 frame），用 `node:zlib` 逐帧解码后提取
`user/message`、`assistant/message`、`session/title` 与 `todo/write`。

> **提交号说明**：2026-11-30 的开源发布准备重写了全部 Git 历史（清理本机路径与个人邮箱、
> 移除陈旧快照），因此下文表格里的提交号是**重写前的旧哈希**，在当前历史中已不存在；提交
> 标题与改动内容仍然对得上。

## 会话清单

| 会话 | 标题 | 用户诉求 | 结果 / 对应提交 |
|---|---|---|---|
| `4c63ab54` 09:50 | 重写 Git 提交信息并强制推送 | 统一作者为 `sz-p`，重写全部提交并强推 Gitee | 重建 3 条提交：`c783dab`（初始化 + takeover 快照）、`e1cfb14`（默认切回手写 client）、`cbf4172`（`tools/mode.mjs` 双模式）；标签同步、强推 |
| `d9b4dadc` 10:37 | 判定并移除底部阴影 | 判定侧栏底部阴影官方是否有，没有则移除 | 确认与侧栏外壳重复，删除 `.dsg-fade`；提交 `75fc3a4` |
| `54376072` 10:38 | 修复会话展开收起缩进 | 展开/收起会话行缩进不一致 | `sessionIndent = groupIndent` 类修复；提交 `2fc8bc6` |
| `9fbc3fc9` 10:39 | 修复视图选项下拉框样式 | 视图选项下拉框样式与原版不符 | 无最终答复，被 `73665510` 覆盖 |
| `73665510` 10:39 | 修复视图选项下拉菜单样式 | 下拉菜单样式不对 | 按官方 Menu 原语重做（图标、勾选、分隔线、dense 度量）；提交 `2082ccc` |
| `b849d568` 10:40 | 修复归档会话首次点击 | 已归档会话第一次点击不显示详情 | `clearArchivedCurrent` 竞态：打开即被清；overlay `navigation.ts` 增加 `allowArchivedOpen`；提交 `2fc5c5c` |
| `5298f4a6` 10:41 | 修复下拉菜单点击空白不关闭 | 点击空白处菜单不消失 | 无最终答复，被 `7ad2563d` 覆盖 |
| `7ad2563d` 10:43 | 修复下拉菜单无法关闭 | 同上 | 文档级外部点击关闭；提交 `6bbdcbe` |
| `9f0fb663` 10:56 | 修复第三层缩进过大 | 第三层缩进明显大于前两层 | 无最终答复，被 `6cf7c70e` 覆盖 |
| `6cf7c70e` 10:58 | 修复缩进层级不一致 | 同上 | 会话行不再叠加一级缩进，与分组标题同列；提交 `bcf950c` |
| `e2eda571` 10:59 | 修复正常状态信息丢失 | 正常态（非悬停）行内信息少了 | 恢复 `sidebar.session.row.leading/trailing` 外部条目（定时任务时钟、forge 标记）；提交 `344684c` |
| `e420e8d2` 11:11 | 修复分组切换展开状态 | 切换会话时其它分组的展开/收起乱变 | 显示水位只升不降；提交 `be6b0fb` |
| `778fd5d3` 11:13 | （子智能体）UI/UX 复核 | 只评审缩进修复，不改文件 | 结论：当前改法正确；几何自校验 12/24/24；指出无浏览器控制是验证缺口 |
| `ce7c5a9b` 11:27 | 原始仓库迭代开发准备 | 读 README 与全部会话，核实上游，补测试驱动迭代 | 本会话 |

## 横向结论

1. **所有功能修复都落在 `client.js`（feature 模式）**。`vendor/` + `overlays/` + `lib/client.js`
   的 takeover 方案在初始化提交里已经存在，但默认入口被切回手写客户端；本轮之前单元测试
   始终只有 `tests/bucket.spec.ts` 10 项。
2. **验证方式**：`node --check`、`node tools/check.mjs`、vitest、重载桌面 profile 的插件行后
   读 `<DSH_HOME>/dsh-session-groups/.client-ping-*` / `.client-error`，UI 细节靠无头 Chrome
   截图逐像素比对。至少一个会话明确记录"没有浏览器控制权"，其视觉结论只能算推断。
3. **并发工作流**：一个会话一个 worktree/branch，完成后 fast-forward 合 master、推 Gitee、
   删 worktree；多个会话并行时互不覆盖，遗留的 worktree 会保留。当前目录也是这种 worktree。
4. **生效路径**：Desktop profile 的依赖是 `link:<absolute-path-to-this-repo>`（主检出），
   所以本 worktree 的改动不会自动出现在运行中的侧栏；需要切换链接或合并到主检出后重载。
5. **测试发现的坑**：在主检出跑 vitest 会扫到 `.agents/worktrees/**` 里的测试副本，导致
   "6 个文件 / 60 项"这类虚高计数；本次新增 `vitest.config.ts` 把 `tests/` 之外排除。
6. **换行/编码坑**：Windows 上 `core.autocrlf=true` 把 vendor 检出成 CRLF，而校验和按 LF
   记录，导致 `check` 在任何未改动的检出上都失败；本次让 `check` 先做 CRLF→LF 归一化。
   另外 `tools/build.mjs` 有一处被写坏的 UTF-8 em dash，已修复。
7. **构建不可复现**：lightningcss 的 `[hash]` 与导出表顺序每次进程都不同，导致每次 rebuild
   都重写全部 CSS 类名（提交产物反复抖动）。本次改为按 repo 相对路径派生的
   `dsg<6hex>_` 前缀并对导出表排序，连续两次 `pnpm bundle` 已验证字节一致。
7. **产品语义的事实来源**：README 的「收尾版差异清单」+ `client.js`。例如拖入分组只允许
   `group.kind !== 'archived'`，`assign([sessionId], group.kind === 'ungrouped' ? null : group.id)`；
   分组水位线用 `sessionWatermarks[key] ?? 5`，折叠时才 `watermarkRows`。

## 对后续迭代的要求

- 先让 `pnpm test` 覆盖 Host 契约、数据层与分组推导（本会话已完成）；
- 渲染层与拖拽行为按 `docs/TEST-PLAN.md` 的顺序逐条从 `parity.spec.ts` 的 todo 转正；
- 每条 UI 改动都要在真实页面回归（截图 + `.client-error`），不能只靠单测；
- 不要把 `master` 的上游源码直接拷进 `vendor/`，先对齐运行版本（见 `docs/UPSTREAM.md`）。

## 第 2 版迭代：基于原始仓库（2026-11-30）

| 提交 | 内容 |
|---|---|
| `10b99dd` | 抽出 `render.ts`：桶键/标签/折叠计数/当前桶/按桶水位线与 Show more，17 项测试 |
| `2662da9` | 接管浏览器按工作区渲染固定未分组桶 + 自定义桶 + 归档桶，折叠与水位线接线 |
| `23f9649` | `drag.ts` 拖入决策，分组行 drop zone，跨工作区/归档目标/归档会话拒绝 |
| `12abbd7` | `new-session.ts` 加号归组；`supportsNewSession`；分组行动作与标签转正 |
| `bbae43e` | 分组文档改用 `useSyncExternalStore` 并进入派生依赖；计数常显、行高 32px；归档默认显示为分组 |
| `f7dfb8c` | 默认入口切到 `lib/client.js`，补丁停用官方 `ui-workspace`；`mode.mjs`/`check.mjs` 双向守卫；产物 VM 冒烟测试 |
| 本次 | 运行版本自动升级到 `0.2.2-rc.5`，`vendor/` 整体平移并三方合并两个 overlay |

### 本轮验证方式

除单测/自检/构建外，用**独立临时 DSH_HOME + 临时 web profile** 启动真实 Harness
（端口 0，不影响用户桌面实例），再用无头 Chrome CDP 驱动真实页面：

- 侧栏渲染出 `工作区 → 默认工作区 → 未分组(1) → 新会话`，无 console error / exception；
- 菜单「新建分组」→ 输入名称 → Enter：分组行即时出现，sidecar 写入 `revision=1`；
- 将会话拖到自定义分组：会话行移入该组、计数变为 1；
- 折叠后会话行隐藏但计数保留，展开恢复；
- 重命名即时生效；删除弹出确认文案，删除后会话回到未分组。

### 第 2 版补充：实机检查固化（2026-11-30）

把上述临时 CDP 脚本收敛为可重复的 `pnpm live`（`tools/live-check.mjs`，17 项）：

- 从 `~/.dsh` 播种一个工作区（含 12 条已归档会话）到独立临时 `DSH_HOME`；
- 临时 web profile 同时链接本插件与 `tests/fixtures/seat-probe`（注册
  `sidebar.session.row.leading` 的外部槽位探针）；
- 自动关闭「预览版说明 / 开始使用」两个 `aria-modal` 弹窗（它们会让整页 inert）；
- 断言：固定桶、新建/重命名/删除、真实 DataTransfer 拖入、折叠计数、归档首击保持、
  Show more 5→10→12→收起、rc.5 列表滚动到末行且表头可见、会话行焦点、菜单方向键/
  Escape、外部座位标记、`.client-error` 无 `render:`、无未捕获异常。

结果：17/17 通过；`pnpm test` 99 passed、0 todo。

### 热切换事故复盘（2026-11-30）

首次把运行中的 Desktop 从 feature 切到 takeover 时，采用了“停用 session-groups →
停用 ui-workspace → 启用 session-groups”的热切换。侧栏接管成功（`apply done`、
`sidebar.workspaces` active），但欢迎页的**聊天输入框消失**，完整重启 DSH 后恢复。

根因（已核实上游源码）：

- `ui-chat` / `ui-conversation` 的客户端 apply 都把 `'uiWorkspace'` 列为**硬服务依赖**，
  且两个包的 `dsh.client.inject` 都包含 `@deepseek-ai/dsh-client-ui-workspace`；
- 热停用 `ui-workspace` 会让 `uiWorkspace` 服务消失，依赖它的 chat/conversation 条目被
  loader 卸载；重新启用 session-groups 只是重新提供服务，已经卸载的消费方不会可靠重挂载；
- 完整重启时，图在启动阶段组合，session-groups 先提供服务、chat/conversation 正常加载，
  因此没有问题。

结论：**不是 takeover 代码的缺陷，而是“热切换服务提供者”的操作风险**。切换模式必须完整
重启 DSH；插件行 reload 只适用于同一服务提供者下的客户端文件更新。相关警告已写入
`cordis.patch.yml`、`tools/mode.mjs`、`docs/ENGINEERING.md` 与 `docs/STATUS.md`。


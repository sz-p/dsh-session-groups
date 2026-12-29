# 测试计划（基于原始仓库的迭代）

本工程有**两层验证**：

1. `pnpm test`：纯逻辑与 Host 契约（不需要运行中的 Harness，不写 `~/.dsh`）；
2. `pnpm live`：真实 Harness + 无头 Chrome 的实机回归，覆盖只有运行时才存在的
   归档首击、外部行座位、滚动、键盘等行为。

行为的事实来源：`README.md`（用户可见行为）、`src/features/session-groups/**`（纯决策）、
`overlays/**`（官方 `0.4.0-rc.1` 源码上的少量改动）以及 `tests/fixtures/seat-probe`（外部槽位探针）。

## 运行方式

```powershell
pnpm test                 # vitest：当前 120 passed，0 todo
node tools/check.mjs      # 清单 / 产物 / overlay / vendor 校验和 / 模式一致性
node tools/build.mjs      # 重建 lib/client.js（默认入口）
pnpm live                 # 真实 Harness + headless Chrome，23 项实机检查
```

`pnpm test` 与 `check` 都不需要 Harness。`pnpm live` 会在 `.tmp/live-check` 下创建
**独立 DSH_HOME** 和临时 web profile，链接本仓库与 seat-probe，启动 `dsh web --port 0`
和无头 Chrome 的私有调试端口；不接触正在运行的桌面实例。默认从 `~/.dsh` 播种一个
工作区（含归档会话）以覆盖归档/Show more；`--no-seed` 使用空 profile，`--keep`
保留现场与截图。要求已安装 Desktop 运行时与 Chrome/Edge，可用 `DSH_BIN`、
`CHROME_PATH`、`DSH_REAL_HOME` 覆盖路径。

## 单元覆盖（120）

| 文件 | 覆盖对象 | 用例 | 说明 |
|---|---|---|---|
| `tests/bundle.spec.ts` | `lib/client.js` | 1 | Node VM + 装载器桩中实际求值产物：loader id、`apply`/`inject`、外部依赖只有官方 5 个、inject 不含被停用的 `ui-workspace` |
| `tests/bucket.spec.ts` | `bucket.ts` | 21 | 固定桶/自定义桶/归档桶、三种归档过滤、置顶与两种排序、跨工作区归属、空工作区、水位线与 50 上限、空白行不计数 |
| `tests/render.spec.ts` | `render.ts` | 17 | 渲染模型：工作区作用域键、字典键、折叠计数、当前桶唯一高亮、按桶水位线/自动抬升/Show more(+5、全展开、折叠重置)、行注意判定 |
| `tests/drag.spec.ts` | `drag.ts` + `bucket.ts` | 7 | 自定义组/未分组接受；归档目标、跨工作区、归档会话、缺组 id 拒绝；归档保留归属并在取消归档后回组 |
| `tests/new-session.spec.ts` | `new-session.ts` + `menu.ts` | 8 | 加号归组：优先当前空白、跳过归档空白、无空白时等待；每类桶的加号与动作集 |
| `tests/reorder.spec.ts` | `reorder.ts` | 7 | 自定义分组拖拽排序：上 / 下插入、首尾移动、原地落下与自拖不写入、跨工作区 id 拒绝、专用 MIME |
| `tests/session-order.spec.ts` | `session-order.ts` | 10 | 分组内会话拖拽排序：全工作区顺序、其他桶相对顺序、首尾移动、原地落下、空白行/置顶块/跨工作区 id 与桶外目标拒绝 |
| `tests/store.spec.ts` | `state.ts` + `store.ts` | 11 | Host 路由调用、`{ok,value}` 信封、revision 冲突采纳、快照稳定性、订阅/退订、失败读的 error 相位 |
| `tests/host.spec.ts` | `index.js` | 14 | 真实 `apply` + 假 `webServer`：sidecar 持久化/损坏隔离、命名规则、revision 守卫、增删改序、assign/prune、回环与同源校验、诊断端点 |
| `tests/menu.spec.ts` | `menu.ts` | 6 | 分组行动作集（自定义组仅重命名 / 删除、删除带危险色与分割线，固定桶无菜单）与名称草稿规则 |
| `tests/parity.spec.ts` | 用户可见契约 | 21 | 渲染/拖拽/分组行/会话排序 17 条真实断言；另 4 条运行时行为改由 `pnpm live` 覆盖 |
| `tests/row-trigger.spec.ts` | overlay `Rows.tsx` | 1 | 工作区行与会话行的 `contextMenu.button` 工厂调用都传 `size: 'row'`，三点图标使用行内尺寸（透明底、仅图标悬停高亮） |

## 实机覆盖（23 项，`tools/live-check.mjs`）

| 检查 | 说明 |
|---|---|
| 首次运行弹窗可关闭 | 「预览版说明」/「开始使用」是 `aria-modal`，不关闭会让整页 inert |
| 固定未分组桶渲染 | 每个真实工作区都有 |
| 归档桶渲染且计数 > 0 | 默认 `archivedFilter: 'show'` |
| 未分组没有 `⋯` 菜单 | 固定桶不再提供菜单 |
| 工作区加号打开原地草稿 | 分组草稿行与输入框同在一个 `data-row-key` 行内 |
| 草稿提交后写入并渲染 | 页面输入名称 → Host `revision=1` → 分组行出现 |
| 拖入自定义组 | 真实 `DataTransfer` 触发 dragstart/dragover/drop |
| 折叠保留计数、展开恢复 | 计数来自总数而非已挂载子行 |
| 右键打开分组菜单且只有重命名 / 删除 | 右键分组行弹出菜单（非仅 `⋯`），不再出现上移 / 下移 |
| 分组菜单与工作区菜单同构 | 两个菜单项各带图标、删除前有分割线；144px 宽 / 16px 圆角 / 34px 行高，危险项悬停为 5% 红底 |
| 重命名在分组行内 | 输入框与分组行 `data-row-key` 相同、纵向落在行高内 → Enter |
| 拖动分组行调整顺序 | 专用 MIME 的 dragstart/dragover/drop → 两行顺序互换 |
| 分组内会话行拖拽排序 | 同桶两行拖拽后顺序互换，写入 manual 顺序 |
| 删除立即生效、会话回未分组 | 不出现确认条，删除后会话仍在 |
| 外部行座位仍渲染 | seat-probe 注册 `sidebar.session.row.leading`，标记出现在会话行 |
| 归档会话首击保持打开 | 点击后立即选中，3 秒后仍选中 |
| Show more 分步展开并可收起 | 5 → 10 → 12 → 收起回 5 |
| 列表区滚动到末行 | `useSectionScroller` 绑定的 listArea + 外层 scrollArea 都能滚到末行 |
| 表头保持可见 | 表头在滚动区之外，滚动后仍在视口 |
| 会话行获得键盘焦点 | 官方 `SessionNodeItem` 的 `tabIndex=0` |
| 官方菜单键盘导航 | 打开即聚焦首项，ArrowDown 移动，Escape 关闭 |
| 无渲染/应用失败 | `.client-error` 无 `render:` / `apply threw`，无未捕获异常 |

`pnpm live` 不是 `pnpm release` 的一部分：它依赖本机 Desktop 运行时和浏览器，属于集成门；
发布前在改过 overlay/布局/插槽时手动跑一次。

## 行为 → 验证矩阵（摘要）

| README 行为 | 验证点 |
|---|---|
| 新会话默认未分组；未记录归属即未分组 | `bucket` |
| 归档保留归属，取消归档回原组 | `bucket` + `drag` |
| 删除分组只清归属，立即生效（无二次确认） | `host` + `bucket` + live 删除检查 |
| 自定义组菜单只有重命名 / 删除，固定桶无菜单 | `menu` + live |
| 分组菜单图标 / 分割线 / 右键打开与工作区菜单同构 | `menu` + live |
| 工作区加号原地新建分组 | `reorder` + live |
| 同一工作区不能重名/占用保留名 | `host` |
| 两个窗口不能互相覆盖 | `store` + `host` |
| 排序：置顶优先，其余按 updated/manual | `bucket` |
| 归档过滤三态 | `bucket` + live 归档桶 |
| 水位线 5、关注行抬升、上限 50 | `render` + live Show more |
| 固定未分组、折叠计数、当前桶高亮 | `render` + live |
| 拖入自定义组 / 归入未分组 / 拒绝非法目标 | `drag` + live |
| 分组加号新建会话并归组 | `new-session` + live |
| 拖动分组行调整顺序 | `reorder` + live |
| 分组内会话行拖拽排序 | `session-order` + live |
| 归档会话可直接打开并保持 | live |
| 外部行座位（定时任务/forge 等） | live（seat-probe） |
| 滚动与表头 | live |
| 键盘焦点/菜单导航 | live |
| 数据文件/诊断端点 | `host` |

## 仍需人工目视的部分

1. 精确的像素/明暗主题外观（自动化只检查 DOM 结构与文本）。
2. 真实第三方插件（定时任务时钟、forge 工作树标记）的视觉差异；机制已由 seat-probe 证明。
3. 真实桌面实例（本仓库作为 link 依赖）**完整重启**后的插件行与聊天输入框状态。

## 每次迭代的完成标准

1. `pnpm test` 全绿（120 项，0 todo）；
2. `node tools/check.mjs` 通过；
3. `node tools/build.mjs` 后产物可解析；
4. 改动 UI/overlay/插槽时：`pnpm live` 23/23，且 `.client-error` 无新 `render:` 行。

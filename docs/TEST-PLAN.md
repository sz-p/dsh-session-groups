# 测试计划（基于原始仓库的迭代）

本文件是**测试先行的路线图**：右侧栏会话分组要迁移到 `vendor/ui-workspace` 的原始实现上，
先把可自动化的契约固定下来，再按顺序推进实现。行为的事实来源有两处：

1. `README.md`（用户可见行为与差异清单，行号以当前版本为准）；
2. `client.js`（feature 模式的手写参考实现，语义最完整）。

`lib/client.js`（takeover 模式）目前是占位实现，因此它**不进入任何绿灯断言**；相关行为先
以 `tests/parity.spec.ts` 的 `it.todo` 记录，落地一条就把对应 todo 改成真实断言。

## 运行方式

```powershell
pnpm test                 # vitest，当前 99 passed + 4 todo
node tools/check.mjs      # 清单 / 产物 / overlay / vendor 校验和
node tools/build.mjs      # 重建 lib/client.js（默认入口）
```

`pnpm test` 与 `check` 都不需要运行中的 Harness，也不写 `~/.dsh`（Host 测试用临时 `DSH_HOME`）。

## 当前覆盖（99 passed + 4 todo）

| 文件 | 覆盖对象 | 用例 | 说明 |
|---|---|---|---|
| `tests/bundle.spec.ts` | `lib/client.js` | 1 | 在 Node VM + 装载器桩中实际求值产物：loader id、`apply`/`inject`、外部依赖只有官方 5 个、inject 不含被停用的 `ui-workspace` |
| `tests/bucket.spec.ts` | `src/features/session-groups/bucket.ts` | 21 | 分组推导的纯逻辑：固定桶/自定义桶/归档桶、三种归档过滤、置顶与两种排序、跨工作区归属、空工作区、水位线与 50 上限、空白行不计数 |
| `tests/render.spec.ts` | `render.ts` | 17 | 渲染模型：工作区作用域键、字典键、折叠计数、当前桶唯一高亮、按桶水位线/自动抬升/Show more(+5、全展开、折叠重置)、行注意判定 |
| `tests/drag.spec.ts` | `drag.ts` + `bucket.ts` | 7 | 拖入决策：自定义组/未分组接受；归档目标、跨工作区、归档会话、缺组 id 拒绝；归档保留归属并在取消归档后回组 |
| `tests/new-session.spec.ts` | `new-session.ts` + `menu.ts` | 8 | 加号归组：优先当前空白、跳过归档空白、无空白时等待；每类桶的加号与动作集 |
| `tests/store.spec.ts` | `state.ts` + `store.ts` | 11 | Host 路由调用（端点、请求体、`{ok,value}` 信封）、revision 冲突后的采纳、快照稳定性、订阅/退订、失败读的 error 相位 |
| `tests/host.spec.ts` | `index.js`（Host 半边） | 14 | 真实 `apply` + 假 `webServer`：sidecar 持久化/损坏隔离、命名规则（保留名/重复/长度/控制字符）、revision 守卫、增删改序、assign/prune、回环与同源校验、诊断端点 |
| `tests/menu.spec.ts` | `menu.ts` | 5 | 分组行的动作集合：未分组只有新建、自定义有重命名/上下移/删除、已归档为空；名称草稿 trim 与空草稿取消 |
| `tests/parity.spec.ts` | 用户可见契约 | 19 | 渲染/拖拽/分组行 15 条已转正；剩余 4 条仍是 todo（见下节） |

## 行为 → 验证矩阵

### 已自动化

| README 行为 | 验证点 |
|---|---|
| 新会话默认落在未分组；未记录归属即未分组 | `bucket`：无 assignment 全部进 ungrouped |
| 归档保留归属，取消归档回到原分组 | `bucket`：归档会话不进自定义桶且 assignment 不被清除 |
| 删除分组只清归属，回调未分组 | `host`：`group/delete` 级联清理 assignments；`bucket`：指向已删分组的归属回落 ungrouped |
| 分组行菜单项按桶类型区分 | `menu`：未分组只有新建、自定义 4 项、已归档为空 |
| 同一工作区不能重名、不能占用「未分组/已归档」 | `host`：create/rename 的 `name-taken`、`name-reserved` |
| 两个窗口不能互相覆盖 | `store`：冲突后采纳 Host 文档；`host`：409 + 当前文档 |
| 被删工作区/失效会话的归属要清理 | `host`：`prune` |
| 排序：置顶优先，最近置顶在前；其余按 `updatedAt` 或手动顺序 | `bucket`：置顶分区、manual/updated、时间相同回落到 Host 顺序 |
| 归档过滤三态 | `bucket`：default/show/only |
| 水位线 5、关注行抬升、上限 50 | `bucket` / `render`：自动抬升与 `requiredWatermark` / `watermarkRows` |
| 固定「未分组」对每个工作区都在 | `render`：无自定义组也返回 ungrouped；空工作区仍有表头 |
| 折叠桶计数用总数 | `render`：`sessionCount` 与 `sessions` 分离 |
| 当前会话所在桶高亮且只有一个 | `render`：`containsCurrent` 只命中一个桶 |
| 按桶水位线、Show more +5/全展开/折叠重置 | `render`：`toggleGroupWatermark` / `dropGroupWatermark` |
| 拖入自定义组 / 拖回未分组 | `drag`：`resolveSessionDrop` 返回 `{accept,groupId}` |
| 归档桶不可拖入、跨工作区拒绝 | `drag`：三种 refusal |
| 归档会话直接打开且保持打开 | `navigation.ts` overlay（运行时回归；见下节 todo） |
| 加号在分组工作区新建会话并归组 | `new-session`：`pickCreatedBlank`；`menu`：`supportsNewSession` |
| 数据文件位置与格式 | `host`：`<DSH_HOME>/dsh-session-groups/groups.v1.json`，`unit` 字段 |
| 诊断端点 `client/ping` / `client/error` | `host`：写 `.client-ping-*` / `.client-error` |

### 仍为 todo（需要 Harness 运行时或浏览器）

`tests/parity.spec.ts` 的 4 条 todo 都属于"接管后必须存活的官方行为"，单测无法覆盖：

1. 已归档会话首次点击保持打开（`b849d568` 的修复，依赖宿主导航与引用计数）。
2. `sidebar.session.row.leading/trailing/hover` 上的外部条目（定时任务时钟、forge 标记）。
3. 滚动结构：面板根节点是唯一滚动容器、表头 sticky（官方外壳 `overflow:hidden`）。
4. 键盘焦点与菜单方向键导航（官方 Menu 原语）。

验证方式：重载插件行后检查 `<DSH_HOME>/dsh-session-groups/.client-error` 无新 `render:` 行，
并用真实页面做一次归档首击/拖拽/滚动的目视回归。

## 测试基建缺口

1. **overlay 不可直接 import**：`overlays/**` 依赖 `@deepseek-ai/*` 运行时包（Loader 里才有），
   本仓库没有也不应引入这些依赖。可测试的做法是把纯决策从 overlay 抽到
   `src/features/session-groups/*.ts`，overlay 只留 React/插槽胶水。
2. **没有 DOM 环境**：`GroupRow.tsx` / `GroupMenu.tsx` 需要 `jsdom` + React 测试库才能做组件测试；
   在决定引入之前，分组行的交互继续用真实 Harness 页面回归（截图 + `.client-error`）。
3. **没有浏览器驱动**：本地可用无头 Chrome 截图/取 DOM（见历史会话），但需要启动桌面实例并
   切换插件模式；这属于集成验证，不放进 `pnpm test`。

## 每次迭代的完成标准

1. `pnpm test` 全绿，且新增行为至少有一条从 `parity.spec.ts` 转正的断言；
2. `node tools/check.mjs` 通过；
3. `node tools/build.mjs` 后 takeover 产物仍可解析；
4. 涉及 UI 的改动：重载插件行并确认 `.client-error` 无新 `render:` 行，必要时截图对比官方侧栏。

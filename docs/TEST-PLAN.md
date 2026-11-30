# 测试计划（基于原始仓库的迭代）

本文件是**测试先行的路线图**：右侧栏会话分组要迁移到 `vendor/ui-workspace` 的原始实现上，
先把可自动化的契约固定下来，再按顺序推进实现。行为的事实来源有两处：

1. `README.md`（用户可见行为与差异清单，行号以当前版本为准）；
2. `client.js`（feature 模式的手写参考实现，语义最完整）。

`lib/client.js`（takeover 模式）目前是占位实现，因此它**不进入任何绿灯断言**；相关行为先
以 `tests/parity.spec.ts` 的 `it.todo` 记录，落地一条就把对应 todo 改成真实断言。

## 运行方式

```powershell
pnpm test                 # vitest，当前 51 passed + 19 todo
node tools/check.mjs      # 清单 / 产物 / overlay / vendor 校验和
node tools/build.mjs      # 重建 lib/client.js（takeover 产物）
```

`pnpm test` 与 `check` 都不需要运行中的 Harness，也不写 `~/.dsh`（Host 测试用临时 `DSH_HOME`）。

## 当前覆盖（51 项）

| 文件 | 覆盖对象 | 用例 | 说明 |
|---|---|---|---|
| `tests/bucket.spec.ts` | `src/features/session-groups/bucket.ts` | 21 | 分组推导的纯逻辑：固定桶/自定义桶/归档桶、三种归档过滤、置顶与两种排序、跨工作区归属、空工作区、水位线与 50 上限、空白行不计数 |
| `tests/store.spec.ts` | `state.ts` + `store.ts` | 11 | Host 路由调用（端点、请求体、`{ok,value}` 信封）、revision 冲突后的采纳、快照稳定性、订阅/退订、失败读的 error 相位 |
| `tests/host.spec.ts` | `index.js`（Host 半边） | 14 | 真实 `apply` + 假 `webServer`：sidecar 持久化/损坏隔离、命名规则（保留名/重复/长度/控制字符）、revision 守卫、增删改序、assign/prune、回环与同源校验、诊断端点 |
| `tests/menu.spec.ts` | `src/features/session-groups/menu.ts` | 5 | 分组行的动作集合：未分组只有新建、自定义有重命名/上下移/删除、已归档为空；名称草稿 trim 与空草稿取消 |
| `tests/parity.spec.ts` | 待迁入 takeover 的行为 | 19 todo | 见下节 |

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
| 水位线 5、关注行抬升、上限 50 | `bucket`：`requiredWatermark` / `watermarkRows` |
| 数据文件位置与格式 | `host`：`<DSH_HOME>/dsh-session-groups/groups.v1.json`，`unit` 字段 |
| 诊断端点 `client/ping` / `client/error` | `host`：写 `.client-ping-*` / `.client-error` |

### 待自动化（按实现顺序）

1. **渲染层桶推导**（`overlays/.../tree.ts` 的 `groupChildren` → 抽成纯函数）
   - 每个工作区都渲染固定「未分组」（README「行为要点」开头）——当前只在存在自定义分组时返回 `children`。
   - 折叠桶的计数必须用总数，不能用已挂载子行数（参考 `client.js` 分组行的 `dsg-meta` 渲染）。
   - 含当前会话的桶要高亮（README「层级高亮规则两级一致」）——当前硬编码 `containsCurrent: false`。
   - 每个桶独立水位线（README「行为要点」与「收尾版」第 6 条）——当前桶内全量渲染。
2. **拖入分组**（`GroupRow` 增加 drop zone）
   - 拖到自定义分组 = `assign`；拖到「未分组」= `assign(null)`（`client.js` 的 `onDrop` 分支）。
   - 「已归档」不可作为目标（`client.js` 的 `droppable` 计算）。
   - 跨工作区必须拒绝（README「不能跨工作区移动」）：归属按 `cwd` 由宿主决定，客户端不得写入别的工作区分组。
3. **分组行操作**
   - 分组行的聊天加号：在该分组所属工作区新建会话并归组（README「分组行」一条）。
   - 菜单项按桶类型区分（README「行为要点」与「有意的偏离」）；删除确认文案。
   - `group.archived` 等字典键需要本插件注册（上游只有 `group.ungrouped`）。
4. **必须存活的官方行为**（takeover 后回归）
   - 已归档会话首次点击保持打开（session `b849d568` 的修复）。
   - `sidebar.session.row.leading/trailing/hover` 上的外部条目（定时任务时钟、forge 标记）。
   - 滚动结构（README「滚动结构」）、键盘焦点与菜单导航。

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

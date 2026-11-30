# 会话分组（@local/dsh-session-groups）

在 DeepSeek Harness 侧边栏的每个工作区下面增加**一级会话分组**，形成三级结构：

```
工作区  →  分组  →  会话
```

每个工作区固定带有两个**默认分组**，它们由数据模型保证不可改名、不可删除：

| 分组 | 来源 | 含义 |
|---|---|---|
| **未分组** | 派生（会话没有分组归属且未归档） | 新会话默认落在这里 |
| **已归档** | 派生（会话在宿主的 `archivedSessionIds` 里） | 归档的会话仍然留在它所属的工作区下，只是进了这个桶 |

除这两个之外的分组都可以**新建 / 重命名 / 删除 / 排序**；删除分组只清除归属，组内会话回到「未分组」，不会被删除。

## 迭代基线（2026-11-30，第 2 版）

默认客户端已从手写 `client.js` 切换为**上游源码构建**：

- `vendor/ui-workspace` 是上游 tag `dsh-v0.2.2-rc.5` 的逐字节拷贝（见 `vendor/PROVENANCE.md`）；
- `overlays/vendor/ui-workspace/**` 只放"官方文件需要的那几行改动"（分组树的 children 字段、渲染区的分组行、归档首击、归档默认显示）；
- `src/features/session-groups/**` 承载全部可测的纯逻辑：`bucket`（桶推导）、`render`（折叠/计数/当前桶/水位线）、`drag`（拖入决策）、`new-session`（加号归组）、`menu`（动作集）、`state`/`store`（宿主路由与订阅）；
- 默认入口 `exports["./client"]` → `lib/client.js`；`client.js` 仅作为 feature 模式回退参考保留。

## 行为要点

- **新会话默认进「未分组」**：插件只在用户显式移动时写入归属，"没有记录"就等于未分组，所以新建会话不需要插件做任何事。
- **归档保留归属**：归档只是把会话移进「已归档」桶；取消归档后，如果原分组还在，会回到原分组。
- **不能跨工作区移动**：宿主的会话归属由 `cwd` 决定，没有"把会话挪到另一个工作区"的 API，所以拖拽只在工作区内生效。
- **工作区被删除后**：宿主保留会话日志，这些会话失去归属，会显示在面板底部的「未关联工作区」桶里（不会消失）。
- 点击会话行打开会话；**会话行悬停**时右侧的相对时间会换成操作条：`⋯`、归档（已归档行是取消归档）、置顶（已置顶行是实心图钉）。悬停约 0.8 秒会浮出一张信息卡（完整标题 + 路径 + 相对时间 + 状态）。
- **会话排序与官方一致**：置顶会话先浮到所在分组最前（最近置顶在前），其余按 `updatedAt` 倒序（最近有活动的在前）。新会话因此天然排在最前。
- **工作区行悬停**时文件夹图标会换成三角箭头，并出现 `⋯`（新建会话 / 新建分组 / 重命名 / 删除工作区）和聊天加号图标（在该工作区新建会话）；展开时是"打开文件夹"，收起时是"关闭文件夹"，含当前会话的工作区文件夹图标为高亮色。
- **分组行**点击即收起 / 展开（与工作区行一致）；自定义分组有 `⋯`（新建会话 / 重命名 / 删除），每个分组行都有聊天加号（在该分组下新建会话）。
- **自动展开的会话不会被切换会话收回去**：运行中、等待输入、有未读完成或当前会话所在的行会把该分组的显示水位抬到它所在的位置；水位在面板存续期间只升不降，只有用户收起该分组（或点「收起」）时才重置。因此在其它分组之间切换会话，不会让原分组的「展开其余 N 个会话」突然变回收起态。
- 面板顶部：**搜索按钮**（点击展开输入框，出现清除按钮，Esc 退出）、**视图选项**（折叠全部 / 展开全部）、**添加工作区**。新会话用侧栏原生的「新会话」按钮或工作区行/分组行的加号。
- 交互与官方对齐的还有：图标按钮悬停 0.5 秒出现深色提示气泡；**右键任意行**弹出与该行 `⋯` 相同的菜单；**双击会话标题**进入重命名；空会话行（刚创建、还没发消息）不显示时间/操作条。
- 会话可以直接**拖到分组行**完成归组（拖到「未分组」即取消归组）。

## 视觉一致性

面板的外观是照官方 `ui-workspace` 的浏览区域 1:1 复刻的，而不是自定义风格：

- **度量**取自官方样式：区域根 `padding-right:8px`、区块头 36px、工作区行 34px / 会话与分组行 32px、行间距 2px（区块间 4px）、缩进每级 12px、行内 `border-inline:3px solid transparent` 与 `padding-clip` 组合、悬停/当前态都是 `--dsw-alias-interactive-bg-hover`。
- **缩进只叠加到“分组”这一级**：工作区行按 `depth × 12px`（默认按工作区模式 `depth = 0`，“工作区树”模式按路径祖先每层 +12px），分组行在其上再 `+12px`；**会话行不再叠加**——它前置的 16px 状态格正好落在分组文件夹那一列，标题与分组标题同列。（原先会话行按 `+2` 级缩进，第三层因此比上面两层深出一整级；官方 `SessionNodeItem` 的对齐约定是“父行标题 = 子会话标题”，不是每层各加一格。）
- **图标**使用官方 sprite 里的同一份路径数据（folder-close / triangle-right-fill / ellipsis-outline / plus-outline / search-outline / close-fill / archive-outline / pin-fill），`stroke-width:1`、`currentColor` 着色，尺寸与官方调用点一致（文件夹 16、箭头 14、行内按钮 24）。
- **状态点**复刻官方 `StateDot`：10×10 盒子 + `inset:20%` 实心圆；运行中改用 14×14 的旋转环（轨道 25% 透明度 + 动画弧）。
- **颜色**只引用 `--dsw-*` 主题 token（含 `--dsw-menu-surface-fill`、`--dsw-menu-backdrop-filter`、`--dsw-elevation-prominent`、`--ds-ease-in-out`），因此跟随明暗主题与主题切换。
- 官方那套样式是运行时注入的 CSS-in-JS（类名带哈希前缀）。接管构建**直接复用**官方同一份 CSS Module 与行结构（文件夹行、会话行、按钮槽位），因此度量天然一致；本插件只补充自己的 `dsg-` 前缀样式（分组计数、drop 高亮、分组菜单/内联编辑器/删除确认）。
- 官方同款细节也一并复刻：悬停时"时间/置顶 → 操作按钮"的切换、归档行标题变 `--dsw-alias-label-caption`、标题省略号截断、搜索框 28px→32px 的展开动画、空态（24px 图标 + 13px 文案、`margin-top:80px`）、以及 `prefers-reduced-motion` 与触屏字号覆盖。
- **悬停信息卡按官方 HoverCard 原语复刻**：`position:fixed`、**固定宽 244px**、`padding:12px 16px`、`border-radius:var(--dsw-radius-lg)`、背景 `var(--dsw-hovercard-bg,#2C2C2E)`、`box-shadow:var(--dsw-shadow-lv3)`；内容为纵向 `gap:8px`，标题 14px/20px `#fff`，路径 12px/16px `#cfd3d6`（`word-break:break-all`），时间 12px/16px `#cfd3d6`（用 `time.ago` 模板，即「3分钟前」而非行内的「3分钟」），状态行 12px/20px `#adb2b8`。会话卡显示 标题/路径/相对时间/状态，工作区卡显示 标题/路径/**绝对创建时间**（`创建于 2026年11月3日 09:37`）。
- **默认工作区名称沿用官方方案**：存储标题等于 `default-workspace` 时，界面显示字典里的 `workspace.defaultName`（「默认工作区」/ Default workspace）；重命名弹窗以**显示名**作为初值，并沿用官方规则**拒绝未修改的提交**（所以不会把数据库里的 `default-workspace` 真的改成这四个字）。时间与空标题文案也按官方字典核对过：`session.new`=新会话、`session.untitled`=未命名、`time.ago`=「{t}前」、`date.ymd`=「{y}年{m}月{d}日」。
- **层级高亮规则两级一致**：包含「当前会话」的工作区文件夹用高亮色，同理包含当前会话的**分组**文件夹也用高亮色——由于一个会话只属于一个分组，全部二级分组里同时只会有一个亮起。
- **菜单按官方 Menu 原语的度量复刻**：容器 `padding:4px`、`radius-lg`、`--dsw-menu-surface-fill` + 背景模糊 + `--dsw-elevation-prominent`、**无边框**；菜单项 `min-height:34px / padding:6px 8px / radius-md / gap:6px / 13px·20px`，悬停 `interactive-bg-hover`，危险项 `state-error-primary` + `interactive-bg-hover-danger`；分隔线 `.5px`、`margin:3px 8px`、`border-l2`。菜单是 **`position:fixed`**（官方用 portal），因此不会再被侧栏宽度裁切。
- **菜单项与官方逐条对齐**（含图标与快捷键提示）：会话菜单沿用官方注册的顺序与分隔线 —— `pin(100)` → `rename(200)` → `fork(300)` → ⟨分隔线⟩ `copy(450)` → ⟨分隔线⟩ `archive(600)`（已归档时该项变为 unarchive，且不出现置顶）；图标用官方同一份路径数据：重命名 `edit-outline`、分叉 `branch-outline`、复制 ID `copy-outline`、置顶 `pin-outline/fill`、归档 `archive-outline`、取消归档 `unarchive-outline`，颜色 `--dsw-alias-menu-icon`、尺寸 14px。工作区菜单为 重命名(`edit-outline`) + 删除工作区(`trash-outline`，危险色、带前置分隔线)；「新建分组」是本插件新增项，排在最前。快捷键提示来自官方注册表（重命名 `Ctrl+Alt+G`、分叉 `Ctrl+Alt+F`、归档 `Ctrl+Shift+A`；macOS 为 `⌘⌥G`/`⌘⌥F`/`⌘⇧A`），并且和官方一样**只在键盘输入模式**下显示（`html:not([data-input-modality=keyboard]) .dsg-menuShortcut{display:none}`），鼠标操作时不显示。
- **弹窗（重命名 / 新建分组 / 删除确认 / 停止并归档）按官方 Dialog 原语复刻**：全屏遮罩（`bg-mask-1` + `mask-blur`）+ 居中面板（`width:min(380px,100%)`、`radius-panel`、`bg-layer-2`、`elevation-prominent`）；标题 16px/24px/500，正文 14px/22px，输入框 34px（`border-l4` + `radius-md` + `bg-layer-3`），按钮 36px（`radius-md`，主按钮 `button-primary-fill`），页脚右对齐 gap 8px，右上角 28px 关闭按钮；Esc 或点击遮罩关闭。

### 滚动结构（改动前务必读）

> 本节描述 feature 模式（手写 `client.js`）的面板。默认的 takeover 模式直接使用官方
> rc.5 的 `useSectionScroller` 结构，滚动由官方侧栏外壳与列表区自行协商，不再经过这里的
> 根节点滚动容器。

官方侧栏给这一区域的外层是：

```css
.regionArea{min-height:0;flex-direction:column;flex:1;display:flex;overflow:hidden}
```

而槽位挂载点 `[data-slot="sidebar.workspaces"]` 的样式是 `display:contents`，不参与布局。也就是说：**区域有确定高度，而且溢出会被裁掉**。

因此面板的**根节点自己就是唯一滚动容器**（`flex:1 1 auto;min-height:0;height:100%;overflow-y:auto`），顶部那一行用 `position:sticky;top:0` 固定。不要把滚动放到内层的会话列表上：一旦高度链没有传到内层，列表就不会滚，而内容会被外层 `overflow:hidden` 裁掉、再也看不到（这正是曾经出现过的"侧栏无法上下滚动"）。菜单是滚动容器的绝对定位子节点，定位时必须加上 `scrollTop` 并做可见区域钳制。

## 实现方式

- **客户端半边基于原始仓库构建**：`vendor/ui-workspace` 是上游 `@deepseek-ai/dsh-client-ui-workspace@0.2.2-rc.5` 的逐字节拷贝，分组层通过 `overlays/` 覆盖其中的文件、再加上 `src/features/session-groups/**` 的纯逻辑与组件实现。默认入口是构建产物 `lib/client.js`；`cordis.patch.yml` 停用官方 `ui-workspace` 行，由本插件接管该包原有的全部注册（浏览区域及 5 个子槽位、行操作、弹窗、toast、右键菜单、`uiWorkspace` 服务与字典）。
- **可回退**：运行 `node tools/mode.mjs feature` 并把 `exports["./client"]` 指回 `./client.js`、删掉补丁里的 `ui-workspace` disable，即可恢复"官方侧栏 + 手写客户端"的旧模式；停用/卸载插件也会让官方侧栏自动回来。
- **宿主半边**只做两件事：把分组定义与归属写进一个 sidecar 文件，以及通过插件自有的 HTTP 前缀把它提供给浏览器。会话归属、归档、新建会话等写操作全部走宿主自己的服务（`uiWorkspace` / `workspaces`），插件不碰宿主的存储。

数据文件（单一 sidecar，可直接备份）：

```
<DSH_HOME>/dsh-session-groups/groups.v1.json
```

```jsonc
{
  "revision": 7,
  "groups": [{ "id": "g-…", "workspaceId": "…", "name": "重构", "order": -1731400000000 }],
  "assignments": { "session-…": "g-…" }   // 只有被显式归组的会话才有记录
}
```

写入是"临时文件 + rename"，并带 `revision` 乐观并发控制：另一个窗口先改过，本次写入会被拒绝并提示刷新，不会互相覆盖。

## 诊断端点

宿主半边在 `/dsh-session-groups/api` 下暴露了几个只读端点，只在回环 + 同源请求下响应：

| 端点 | 用途 |
|---|---|
| `state` | 读取当前分组文档 |
| `client/graph` | 宿主组合出的客户端模块图里是否包含本插件的浏览器行 |
| `client/ping` | 浏览器半边的探活：`stage` 为 `apply` / `mount` / `render`，分别写入 `.client-ping-*` 文件 |
| `client/error` | 面板渲染异常，写入 `.client-error` |

## 安装与移除

```powershell
# 装入 desktop profile（本机）
dsh plugin --profile desktop add "link:<absolute-path-to-this-repo>"
# 移除后官方侧栏立即恢复，分组数据保留在 <DSH_HOME>/dsh-session-groups/
dsh plugin --profile desktop remove @local/dsh-session-groups
```

## 开发与测试

```powershell
pnpm test        # vitest：分组推导 / 渲染模型 / 拖拽决策 / 浏览器数据层 / 宿主 API 契约
pnpm check       # 清单、产物、overlay、vendor 校验和、inject 与 disable 冲突
pnpm bundle      # 重建 lib/client.js（= 默认入口；vendor + overlays + src 的构建）
pnpm live        # 真实 Harness + 无头 Chrome：归档首击/外部行座位/滚动/键盘等 17 项
node tools/mode.mjs status   # 当前入口与官方行应有的状态
```

工程结构、两种客户端模式（feature / takeover）与构建模型见 [docs/ENGINEERING.md](docs/ENGINEERING.md)；
上游基线核实见 [docs/UPSTREAM.md](docs/UPSTREAM.md)；本工程历史会话纪要见
[docs/SESSIONS.md](docs/SESSIONS.md)；行为到测试的对照与后续 parity 清单见
[docs/TEST-PLAN.md](docs/TEST-PLAN.md)。

## 与官方的差异清单（第 1 版，已被文末「收尾版」取代）

> 注：以下两节差异清单描述的是 **feature 模式（手写 `client.js`）** 与官方的逐条对比。
> 默认的 takeover 模式直接复用官方 `ui-workspace` 源码，清单里大部分差异（搜索、拖拽排序、
> 跑马灯、toast、菜单、骨架行等）已随官方实现一并存在；保留清单用于 feature 回退模式对照。

以下差异是按官方 bundle 源码逐条比对后得出的（截至 DSH 0.2.2-rc.5）。

### A. 槽位机制限制（子座位改由登记表渲染）

1. **其他插件的行级贡献按槽位登记表显式渲染**：官方占用者声明的 5 个子槽位（`sidebar.session.row.leading/trailing/hover`、`sidebar.workspaces.session.row.action`、`sidebar.workspaces.directoryFlow`）在"声明即占用"的规则下不能重复声明，而只有声明者才会拿到 `renderSlot`。本插件改用 `slots.entriesOfSlot()` 读取该槽位的实时胜出条目，按官方 outlet 的 props 约定（标准 props + 条目 `inject` 面 + 条目自己的 locale 命名空间）逐个渲染，因此 `sidebar.session.row.leading` 上的**定时任务时钟**（`schedule-mark`）、`sidebar.session.row.trailing` 上的 **forge 工作树/变更请求标记**（`forge-panel.row`）以及 `sidebar.session.row.hover` 上的对应卡片区段都能显示；每个条目自带错误边界，单个条目崩溃时只留空该座位。官方自己的归档/置顶/新会话按钮仍按同样图标与行为重实现。

### B. 原生有、本插件没有的功能

2. **搜索只是标题过滤**：官方走 `sessions.search`（Host 内容检索）并渲染结果列表（工作区名 + 消息片段 + 状态行 + hasMore）、搜索骨架行与无结果态；本插件做标题子串过滤、树内过滤。（另：官方内容检索需要 `session-query-sqlite` 打开，本机组合是 `openAt: never`。）
3. **拖动排序**：官方可拖动工作区行与会话行排序（`insertSessionBefore`），拖动时显示蓝色插入线（`dropBefore/dropAfter`）与自定义拖影；本插件只能把会话拖到分组行做归组，没有组内排序、没有插入线、用浏览器默认拖影。
4. **标题跑马灯与渐隐遮罩**：官方悬停时长标题匀速滚动（0.03px/ms；溢出不足 8px 不滚；reduced-motion 直接跳到末尾）并加 `data-scrolled/data-clipped` 渐隐；本插件只做省略号截断。
5. **视图选项内容**：官方是 分组方式（按工作区平铺 / 工作区树 / 单一列表）+ 排序方式（最近更新 / 手动）+ 归档过滤；本插件是 折叠全部 / 展开全部（分组是本插件的功能，取代了它们的分组方式）。
6. **归档过滤三态**：官方有 默认 / 显示 / 仅显示已归档；本插件在「已归档」非空时始终显示该分组。
7. **溢出「显示更多」**：官方分组超过水位线时折叠并给出 `sessionOverflowButton`；本插件全量渲染（会话多时会有性能差，当前 31 个无感）。
8. **加载骨架**：官方是骨架行；本插件是一行「正在加载…」文字。
9. **悬停卡点击复制**：官方 HoverCard 支持 `copyText`（点击卡片复制路径并显示「已复制」）；本插件卡片是 `pointer-events:none`，不可点击（避免抢 hover）。
10. **子智能体运行状态**：官方把 `runningSubagentCount > 0` 当作一条 ongoing 状态（旋转环 + 「N 个子智能体运行中」）；本插件不读该字段。
11. **键盘可达性**：官方菜单支持方向键/Enter/Esc 导航、子菜单、并按 `remoteAccess` 过滤无权项；官方行在键盘输入模态下有焦点态。本插件菜单无键盘导航、不过滤无权项（无权的操作点击后由宿主返回错误提示）。
12. **Toast 体系**：官方用 toast（含归档后的「撤销」等）；本插件用面板内一行提示。
13. **归档确认的明细**：官方会列出"将被停止的工作"（回合 / 子智能体 / 后台任务 / 定时提醒）；本插件只有标题与说明（文案已按官方字典）。
14. **Tooltip 快捷键**：官方 tooltip 会带快捷键（如搜索 `Ctrl+K`）；本插件 tooltip 只有文字（菜单内的快捷键提示已对齐）。

### C. 有意的偏离（二级分组功能带来的）

15. **置顶语义**：官方置顶会改写客户端"手动排序"，因此**取消置顶后那行留在原位**，且该工作区此后按手动排序渲染，浮动范围是**工作区**最前；本插件是"浮到所在**分组**最前（最近置顶在前）、其余按最近活动倒序"，取消置顶后回到按活动排序的位置。
16. **分组数据独立存放**：官方没有分组概念；本插件的分组归属存在 `~/.dsh/dsh-session-groups/groups.v1.json`，会话的工作区归属仍由宿主掌握（删除分组只清归属，回到「未分组」）。
17. **空白会话的标题**：官方行内标题为空（只有悬停卡显示「新会话」）；本插件按需求在行内显示「新会话」。
18. **工作区菜单多一项「新建分组」**（原生只有 重命名 / 删除工作区）；本插件也去掉了官方没有的「新会话」项。
19. **多一层分组**：因此多出分组行的文件夹/计数/`⋯`、分组菜单、拖入归组，以及底部的「未关联工作区」兜底区（官方把无工作区会话直接列在末尾的「未分组」组里）。
20. **同名分组限制**：同一工作区内不可重名，且不能占用「未分组」「已归档」这两个名字。

### D. 替换官方浏览区域本身的风险

21. DSH 升级若改动 `sidebar.workspaces` 的 props，本插件需要跟进；面板渲染出错时只显示一条提示，不影响侧栏其余部分，停用插件即可恢复官方列表。

### 本轮按源码新对齐的行为（此前不一致）

- 空闲会话左侧**不再显示状态点**（官方 `showStatus = primaryStatus.state !== "idle"`，空闲时渲染 leading 槽位，通常为空）。
- 归档行与空白行的左侧单元**留空**（官方只在非归档且非空白时渲染点；归档行的状态只出现在悬停卡）。
- 归档确认弹窗改用官方标题/正文（含会话名）与「停止并归档」按钮。
- 置顶/取消置顶失败提示改用官方文案。
- 搜索展开时头部操作按钮按官方规则隐藏（`max-width:0` + 淡出 + 位移）。

## 与官方的差异清单（收尾版）

### 已补齐（逐项对照官方源码实现）

1. **搜索**：`sessions.search` 内容检索 + 结果列表（工作区名 + 消息片段）+ 搜索骨架行 + 无结果态 + `hasMore` 提示 + 内容检索不可用时的回退提示；250ms 防抖与 `AbortController` 取消。
2. **拖动排序**：会话用 `insertSessionBefore`（跨分组拖动同时改写归属）、工作区用 `insertBefore`；官方同款**插入线**（两段渐变组成的箭头尖 + 2px 业务色横线）与**拖影**（`--dsw-specific-sidebar-fill` 配色的离屏元素 + `setDragImage`）。
3. **排序方式菜单**：最近更新 / 手动（手动 = 宿主 `sessionIds` 顺序；手动模式下置顶会把该行插到最前，等价官方 `pinSessionOrder`）。
4. **分组方式菜单**：按工作区（三级树）/ 工作区树（按真实路径祖先嵌套，每层 +12px 缩进）/ 单一列表。
5. **归档过滤三态**：不显示 / 显示为分组 / 仅显示已归档。
6. **溢出「显示更多」**：水位线 5、关注行（运行/子智能体/等待交互/已完成未读/当前）自动抬升到最多 50、官方文案「展开其余 {n} 个会话」/「收起」。
7. **加载骨架行**：官方骨架（16px 圆点 + 16px/13px 条 + 2s 动画）。
8. **tooltip 快捷键芯片**：`Ctrl K` / `Ctrl O` / `Ctrl N`，macOS 为 `⌘`/`⌥`/`⇧`。
9. **子智能体运行状态**：读 `projectionsBySession[..].values.subagentCatalog`，有运行中的子会话时该行显示运行旋转环，悬停卡显示「N 个子智能体运行中」，并参与水位线抬升。
10. **悬停卡点击复制路径**：会话卡复制 cwd、工作区卡复制路径；160ms 停留窗口让指针能进入卡片；复制后卡片显示「已复制」；失败弹 toast。
11. **Toast 体系**：底部居中、可带一个操作按钮；**归档成功带「撤销」**；置顶/取消置顶/复制失败等均走 toast。
12. **归档确认弹窗**：官方标题/正文 + 「将被停止的工作」明细（回合/子智能体/后台任务/定时提醒，`names` 用「、」连接）+ 「正在停止并归档…」进度态 + **弹窗保持打开直到成功**。
13. **菜单**：图标与快捷键提示（仅键盘输入模式显示）、↑/↓/Home/End/Esc 导航、按 `remoteAccess` **过滤无权项**。
14. **行级语义**：空闲行不再显示状态点；归档行与空白行左侧留空；**标题跑马灯**（0.03px/ms、溢出 ≤8px 不滚、reduced-motion 直接跳到末尾）与**两端 12px 渐隐遮罩**。

### 仍存在的差异

**A. 槽位子座位的呈现方式不同**：`sidebar.session.row.leading/trailing/hover` 上的其他插件贡献（本机实测为定时任务时钟 `schedule-mark` 与 forge 工作树/变更请求标记 `forge-panel.row`）由本插件按登记表显式渲染，不再经过官方 `renderSlot`；显示结果一致，但条目组件不持有官方 outlet 的 `renderSlot` 座位，若某个条目自己再声明并渲染子槽位则不可用。

**B. 有意偏离（分组功能带来的）**：
- 分组数据存在自己的 sidecar（`~/.dsh/dsh-session-groups/groups.v1.json`），会话的工作区归属仍由宿主掌握。
- 空白会话行内显示「新会话」（官方行内为空，只有卡片显示「新会话」）——按用户要求。
- 工作区菜单多一项「新建分组」，并去掉了官方没有的「新会话」项。
- 置顶浮动范围是**它所在的分组**（官方是工作区最前）；取消置顶后按当前排序模式回位（官方会留在手动顺序里的位置）。
- 「已归档」默认**显示为分组**（官方默认隐藏已归档——官方没有分组层）。
- **已归档会话可以直接打开查看**（官方默认拒绝打开；本插件按需求允许，并在导航层保留该主视图选择）。
- 「工作区树」用路径祖先前缀判定层级（官方用真实的子工作区注册关系），可嵌套多级而非仅一层。

**C. 细节差异**：
- 菜单与弹窗是本插件自己的实现：视觉与官方原语度量一致，但没有子菜单、没有 hover 展开延迟那套菜单阶段动画。
- 行没有键盘焦点/方向键导航（官方菜单有，行本身在键盘模态下有焦点态）。
- 搜索的**本地**匹配只覆盖会话标题（官方还匹配工作区名）；工作区名只在结果的 meta 行展示。
- `runningSubagentCount` 已实现，但官方支持"多条状态并存"的完整展示（本插件取最高优先级一条）。

**D. 风险**：替换官方浏览区域本身——DSH 若改动 `sidebar.workspaces` 的 props 需要跟进；面板渲染异常时只显示一条提示，不影响侧栏其余部分，停用插件即可恢复官方列表。

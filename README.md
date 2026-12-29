# 会话分组 · Session Groups

**简体中文** | [English](README.en.md)

在 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）侧边栏的每个工作区下面增加一级**会话分组**，把「工作区 → 会话」的两级列表变成三级：

```text
工作区  →  分组  →  会话
```

分组归属是插件自己的一层数据：宿主半边只写一个 sidecar 文件，归档、置顶、新建会话等写操作仍然走 DSH 原有的服务，插件不碰宿主的会话/工作区存储。

> 本项目是社区插件，与 DeepSeek 官方无隶属关系。浏览器半边基于上游原仓库 `@deepseek-ai/dsh-client-ui-workspace` 构建，见[架构](#架构)与[许可](#许可与第三方代码)。

## 演示

插件在真实 Harness 里的渲染，可用 `pnpm shots` 重新生成：工作区下面是「未分组」、三个自定义分组和「已归档」；分组计数常显，置顶会话浮在组内最前，超过水位线的「交互细节」只铺 5 行再给一个「展开其余 2 个会话」。

[![侧栏：工作区 dsh-session-groups 下面是未分组、侧栏与分组、交互细节、发布与文档四个分组，最后是已归档；分组行带计数，置顶会话带图钉，交互细节给出「展开其余 2 个会话」](docs/images/sidebar-groups.png)](docs/images/sidebar-groups.png)

## 功能

| 能力 | 说明 |
|---|---|
| **两个固定分组** | 每个工作区固定带「未分组」（没有归属且未归档）与「已归档」（在宿主的 `archivedSessionIds` 里），由数据模型保证不可改名、不可删除 |
| **自定义分组** | 工作区行加号新建；重命名 / 删除在分组菜单里（图标与分割线跟工作区右键菜单一致）；拖动分组行调整顺序。删除立即生效，只清归属，组内会话回到「未分组」，不会被删除 |
| **拖拽归组** | 会话行拖到分组行即归组；拖到「未分组」＝取消归组；拖到「已归档」跨工作区一律拒绝 |
| **加号新建** | 工作区行的加号新建分组（原地输入名称）；分组行的聊天加号在该分组下新建会话 |
| **折叠与计数** | 分组行点击收起 / 展开（与工作区行一致），计数常显；「视图选项」可折叠全部 / 展开全部 |
| **水位线与显示更多** | 分组超过水位线时折叠；运行中、等待输入、有未读完成、当前会话所在的行会把该分组的显示水位抬到它所在的位置，水位只升不降，用户收起分组时才重置 |
| **搜索** | 面板顶部搜索框按标题过滤会话树；takeover 构建保留官方的 `session/searchStream` 流式内容检索与结果列表 |
| **与官方一致的交互** | 行悬停时相对时间换成操作条（`⋯` / 归档 / 置顶）、悬停约 0.8 秒浮出信息卡、右键任意行弹出与 `⋯` 相同的菜单、双击会话标题重命名、菜单支持 ↑ / ↓ / Home / End / Esc；会话行可在所在分组内拖拽排序 |
| **明暗主题** | 只引用 `--dsw-*` 主题 token，跟随主题切换；考虑 `prefers-reduced-motion` 与触屏 |

## 安装

### 环境要求

- **DSH 运行环境**：DSH `0.4.x`（`engines.dsh` 为 `^0.4.0-rc.1`，已在 `0.4.0-rc.1` 实机验证）。
- **开发与构建环境**：Node.js 22+ 与 pnpm 12+。

### 安装方式

#### 方式一：通过 DSH Web 界面安装（推荐）

1. 打开 DSH Web 界面（侧栏点击 **Plugins** / 插件管理页面）。
2. 点击 **Add plugin**（添加插件）。
3. 在输入框中输入包名：
   ```text
   @psz/dsh-session-groups
   ```
4. 确认安装并启用插件。
5. **重启 DSH Desktop** 使宿主半边改动生效（仅刷新页面不够）。

#### 方式二：通过 DSH CLI 命令行安装

在终端中执行以下命令添加到当前 profile（例如 `desktop`）：

```powershell
# 添加并安装插件
dsh plugin --profile desktop add @psz/dsh-session-groups

# 重启 DSH Desktop 生效
```

#### 方式三：从源码本地链接安装（开发调试）

如需二次开发或从源码运行：

```powershell
# 1. 克隆仓库
git clone https://github.com/sz-p/dsh-session-groups.git
cd dsh-session-groups

# 2. 安装依赖并构建产物
pnpm install
pnpm bundle

# 3. 将本地路径软链接至 DSH profile
dsh plugin --profile desktop add "link:<absolute-path-to-this-repo>"
```

### 卸载说明

卸载插件后官方侧栏立即恢复，分组数据仍保留在 `<DSH_HOME>/dsh-session-groups/`，重新安装后即可恢复原先分组：

```powershell
dsh plugin --profile desktop remove @psz/dsh-session-groups
```

> **接管式安装说明**：`cordis.patch.yml` 停用官方的 `ui-workspace` 行，由本插件接管该包原有的全部注册（浏览区域及其 5 个子槽位、行操作、弹窗、toast、右键菜单、`uiWorkspace` 服务与字典）。也就是说它**替换整个侧栏浏览区域**，而不是在旁边加几行。想回到「官方侧栏 + 少量注入」的形态，可切到 `feature` 回退模式（见[开发](#开发)）。

## 使用

- **新建分组**：悬停工作区行 → 点加号 → 在分组位置原地输入名称 → Enter；Esc 或失焦取消。
- **调整分组顺序**：把一个自定义分组行拖到另一个分组行的上 / 下方，松手即写入新顺序；固定桶不参与排序。
- **重命名原地完成**：分组菜单（`⋯` 或右键）→ 重命名，输入框出现在该分组行自己的标题位置。
- **分组内排序**：拖动会话行到同组另一行的上 / 下方即可调整位置；拖到另一个分组行则归入该分组。
- **删除分组不需要二次确认**：点删除后分组立即消失，组内会话回到「未分组」。
- **新会话默认进「未分组」**：插件只在用户显式移动时写入归属，「没有记录」就等于未分组。
- **归档保留归属**：归档只是把会话移进「已归档」桶；取消归档后，如果原分组还在，会回到原分组。
- **不能跨工作区移动**：宿主按 `cwd` 决定会话归属，没有「把会话挪到另一个工作区」的 API，所以拖拽只在工作区内生效。
- **工作区被删除后**：宿主保留会话日志，这些会话失去归属，会显示在面板底部的「未关联工作区」桶里（不会消失）。
- **排序与官方一致**：置顶会话先浮到所在分组最前（最近置顶在前），其余按 `updatedAt` 倒序，新会话天然排在最前。
- **命名约束**：同一工作区内分组不可重名，也不能占用「未分组」「已归档」这两个名字。

## 数据与存储

单一 sidecar 文件，可直接备份：

```text
<DSH_HOME>/dsh-session-groups/groups.v1.json
```

```jsonc
{
  "revision": 7,
  "groups": [{ "id": "g-…", "workspaceId": "…", "name": "重构", "order": -1731400000000 }],
  "assignments": { "session-…": "g-…" }   // 只有被显式归组的会话才有记录
}
```

写入采用「临时文件 + rename」，并带 `revision` 乐观并发控制：另一个窗口先改过时，本次写入会被拒绝并提示刷新，不会互相覆盖。`DSH_HOME` 默认是 `~/.dsh`。

宿主半边在 `/dsh-session-groups/api` 下只暴露几个**只读**端点，且只在回环 + 同源请求下响应：

| 端点 | 用途 |
|---|---|
| `state` | 读取当前分组文档 |
| `client/graph` | 宿主组合出的客户端模块图里是否包含本插件的浏览器行 |
| `client/ping` | 浏览器半边探活：`stage` 为 `apply` / `mount` / `render`，分别写入 `.client-ping-*` |
| `client/error` | 面板渲染异常，写入 `.client-error` |

## 架构

客户端半边**基于上游原仓库构建**：`vendor/` 是 tag `dsh-v0.4.0-rc.1`（commit `a27af8b2…`）的逐字节拷贝，对官方文件的改动以「同路径覆盖」放在 `overlays/`，插件自己的纯逻辑与组件在 `src/features/session-groups/`，构建产物 `lib/client.js` 是默认入口。

| 位置 | 作用 |
|---|---|
| `index.js` | 宿主半边：分组 sidecar + 插件自有 HTTP 前缀；并导出与官方 `ui-workspace` 同形的 `Config`（浏览器端同步配置） |
| `vendor/` | 上游源码逐字节拷贝（`vendor/PROVENANCE.md`、`vendor/CHECKSUMS.json`） |
| `overlays/vendor/ui-workspace/src/client/**` | 官方文件里的少量改动（分组树的 children、渲染区的分组行、归档首击、归档默认显示、归档搜索结果可直接打开、工作区加号改为新建分组） |
| `src/features/session-groups/**` | 可测的纯逻辑：`bucket`（桶推导）、`render`（折叠 / 计数 / 水位线）、`drag`（会话拖入决策）、`reorder`（分组拖拽排序）、`new-session`（加号归组）、`menu`（动作集）、`state` / `store`（宿主路由与订阅） |
| `client.js` | `feature` 回退模式用的手写客户端 |
| `lib/client.js` | takeover 模式的默认入口（= `vendor` + `overlays` + `src` 的构建产物） |
| `tools/` | 构建（`build.mjs`）、自检（`check.mjs`）、实机回归（`live-check.mjs`）、README 截图（`shots.mjs`）、模式切换（`mode.mjs`） |

构建分三步：把 `vendor/` + `src/` 组装到 `.build/` → 用 `overlays/` 同路径覆盖 → esbuild 以 CommonJS 打成浏览器包、lightningcss 编译 `*.module.css`，最后包装进 DSH 的 loader 闭包工厂。外部依赖只有宿主自带的 5 个：`@deepseek-ai/cordis`、`@deepseek-ai/dsh-client-store`、`@deepseek-ai/dsh-client-ui-primitives/client`、`react`、`react/jsx-runtime`；`@deepseek-ai/dsh-util-text-search` 与 `fuzzysort` 会被打包进产物。

## 与官方侧栏的差异

- **多一层分组**：因此多了分组行（文件夹 / 计数 / `⋯` / 加号）、分组菜单、拖入归组，以及底部的「未关联工作区」兜底区。
- **「已归档」默认显示为分组**（官方默认隐藏归档，官方没有分组层）。
- **已归档会话可以直接打开查看**（官方默认拒绝打开）。
- **置顶浮动范围是它所在的分组**（官方是工作区最前）；取消置顶后按当前排序模式回位。
- **空白会话行内显示「新会话」**（官方行内为空，只有悬停卡显示）。
- **工作区行的加号改为「新建分组」**（官方是新建会话，分组行的聊天加号仍新建会话）；「未分组」没有 `⋯` 菜单。
- **分组菜单只有「重命名」「删除分组」**：图标、分割线与工作区右键菜单一致，也可右键分组行打开；顺序改为拖动分组行调整，不再提供上移 / 下移；删除直接生效，重命名在行内原地编辑。
- **工作区加号是纯 `+` 图标**，点击后新建分组；会话行在分组内仍可拖拽排序。
- **行级外部座位**（`sidebar.session.row.leading/trailing/hover`）由本插件按槽位登记表显式渲染，不再经过官方 `renderSlot`：显示结果一致，但条目组件自身再声明子槽位不可用。
- **菜单与弹窗是本插件自己的实现**：度量与官方原语一致，但没有子菜单、没有 hover 展开那套阶段动画；菜单有方向键导航，行本身没有。

## 开发

```powershell
pnpm install
pnpm bundle     # 重建 lib/client.js（默认入口）
pnpm check      # 清单、产物、overlay、vendor 校验和、inject 与 disable 冲突
pnpm test       # vitest：分组推导 / 渲染模型 / 拖拽 / 数据层 / 宿主契约
pnpm live       # 真实 Harness + 无头 Chrome 的实机回归（Windows Desktop 环境）
pnpm shots      # 重新生成 README 的演示截图（docs/images/）
pnpm release    # bundle + check + test
node tools/mode.mjs status   # 当前入口与官方行应有的状态
```

`pnpm live` 会从 `~/.dsh` 播种一个临时 `DSH_HOME`，用独立端口启动真实 Harness，加无头 Chrome/CDP 跑分组 CRUD、拖拽、归档、滚动、键盘与外部槽位探针等断言；它需要本机有 DSH Desktop 与 Chrome/Edge，因此不在 `pnpm release` 里。`pnpm shots` 复用同一套临时 home，把本仓库自己的会话归入三个演示分组后拍一张侧栏截图到 `docs/images/`（同样需要 Desktop 与 Chrome/Edge，且不会写真实的 `~/.dsh`）。想回到官方侧栏 + 手写客户端：`node tools/mode.mjs feature`，把 `exports["./client"]` 指回 `./client.js`，并删掉补丁里的 `ui-workspace` disable。

## 兼容性与风险

- **接管整个浏览区域**：DSH 升级若改动 `sidebar.workspaces` 的 props，本插件需要跟进（重新对齐 `vendor/` 与 `overlays/`，见 `docs/UPSTREAM.md`）。
- **渲染异常可控**：面板渲染出错时只显示一条提示，不影响侧栏其余部分；停用或卸载插件即恢复官方列表。
- **已知的版本约束**：从 `master` 直接拷来的源码曾与运行版本不匹配导致渲染崩溃，因此 `vendor/` 必须钉在运行版本对应的 tag 上，而不是跟随 `master`。

## 隐私

- 无遥测、无统计、无外部网络请求；唯一的 HTTP 是宿主侧**回环 + 同源**的只读端点。
- 分组数据只写本机 `<DSH_HOME>/dsh-session-groups/groups.v1.json`，不含会话正文。
- 诊断文件（`.client-ping-*`、`.client-error`）只追加到本机 `DSH_HOME`，不会上传。

## 目录结构

```text
index.js                 宿主半边：分组 sidecar + 插件 HTTP 路由
client.js                feature 回退模式的手写客户端
lib/client.js            takeover 模式产物（默认入口）
cordis.patch.yml         插件补丁：停用官方 ui-workspace 行、插入本 bundle
locale/{zh,en}.json      插件自有文案
src/client/index.ts      浏览器入口
src/features/session-groups/   分组纯逻辑与组件
overlays/                对 vendor 文件的同路径覆盖
vendor/                  上游源码逐字节拷贝
tests/                   vitest 规格与外部槽位探针 fixture
tools/                   构建、自检、实机回归、README 截图、模式切换
docs/                    工程 / 状态 / 测试计划 / 上游基线 / 会话纪要
docs/images/             README 演示截图（`pnpm shots` 生成）
```

## 文档

| 文件 | 内容 |
|---|---|
| [`docs/ENGINEERING.md`](docs/ENGINEERING.md) | 布局、构建模型、激活方式、踩过的坑 |
| [`docs/STATUS.md`](docs/STATUS.md) | 当前工程状态、验证证据、验收步骤 |
| [`docs/TEST-PLAN.md`](docs/TEST-PLAN.md) | 行为到测试的对照与 parity 清单 |
| [`docs/UPSTREAM.md`](docs/UPSTREAM.md) | 上游原仓库的核实结果与迭代基线 |
| [`docs/SESSIONS.md`](docs/SESSIONS.md) | 本工程的开发会话纪要（历史记录） |
| [`docs/RELEASE.md`](docs/RELEASE.md) | 开源发布与 npm 发布的工作清单、操作步骤 |
| [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) | 第三方代码与许可证 |

## 许可与第三方代码

本项目以 [MIT](LICENSE) 许可发布，版权归 `sz-p`。

`vendor/` 下的代码是上游 [deepseek-harness](https://github.com/deepseek-ai/deepseek-harness) 的逐字节拷贝（MIT，Copyright (c) 2026 DeepSeek），上游许可证与版权声明复述在 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)，同步过程见 [`vendor/PROVENANCE.md`](vendor/PROVENANCE.md)；`pnpm check` 用 `vendor/CHECKSUMS.json` 守护其未漂移。

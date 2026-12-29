# 开源发布工作清单与操作指南

本文件记录「把这个仓库开源到 GitHub，并发布到 npm」还差哪些事、每一步怎么做。
核查时间：2026-11-30，基于本机 `master` 分支（29 个提交，工作树干净）。

> **执行状态（2026-11-30）**：1.1–1.6 已在本仓库落地（包名、npm 元数据、内网 registry、`.gitattributes`、README、`CHANGELOG.md` 与 `v0.3.0` tag），内网主机名已用 `git filter-repo` 从全部历史清除并强推 Gitee。剩余工作：GitHub 建仓与首推（第 2 节）、npm 发布（第 3 节）。1.1–1.6 保留为操作参考和回滚说明。

优先级：**P0** = 发布前必须做；**P1** = 首次发布建议做；**P2** = 可以以后再说。

---

## 0. 现状核查

已经具备的（不用重做）：

| 项 | 状态 / 证据 |
|---|---|
| 许可证 | `LICENSE` = MIT，版权 `sz-p` |
| 第三方代码合规 | `THIRD_PARTY_NOTICES.md` 复述上游 MIT；`vendor/PROVENANCE.md` + `vendor/CHECKSUMS.json`；`node tools/check.mjs` 校验 48 个 vendor 文件未漂移 |
| 中英 README | `README.md` / `README.en.md`，安装、架构、隐私、许可齐全 |
| 构建产物 | `lib/client.js`（默认入口）已提交，构建可复现（连续两次 `node tools/build.mjs` 的 SHA-256 相同） |
| 门禁 | `check` 7/7 通过；`vitest run` 9 个文件 99/99 通过 |
| 插件清单 | `package.json` 的 `dsh.bundle.patch`、`dsh.client.inject`、`exports`、`engines.dsh` 完整 |
| 展示资源 | `locale/{zh,en}.json` 的 `meta.title`/`meta.description`、`icon.svg`（合法 SVG）、`docs/images/sidebar-groups.png` 演示截图（`pnpm shots` 生成）都在 |
| 打包范围 | `npm pack --dry-run`：约 90 个文件，压缩约 300 KB / 解压约 1.2 MB，含 `lib/client.js`、补丁、locale、icon |
| 敏感信息 | 工作树无 token、无 `.npmrc`、无个人绝对路径 |

本次已处理（2026-11-30）：

1. 包名改为 `@psz/dsh-session-groups`，删除 `"private": true`，重建 `lib/client.js`。
2. 补齐 npm/GitHub 元数据：`repository`、`homepage`、`bugs`、`keywords`、`author`、`publishConfig`、`packageManager`、`prepublishOnly`。
3. `tools/live-check.mjs` 的 npmrc 回退改为公共 registry；内网主机名已从全部提交历史清除（`git filter-repo --replace-text`）并强推 Gitee。
4. 新增 `.gitattributes`（LF + `vendor/** linguist-vendored`）。
5. README（中/英）安装与卸载改为 npm + GitHub，隐私节删除失实的「不含维护者信息」声明。
6. 新增 `CHANGELOG.md`，打 `v0.3.0` 注释 tag。

剩余（第 2、3 节）：

- GitHub 建仓与首推、仓库设置、CI 与发布流水线、社区文件。
- npm 账号/scope 确认与首次发布、发布后验证。
- 名称冲突提醒：无 scope 的 `dsh-session-groups` 已被 `westformula1` 占用（另一个实现，最新 0.3.0），所以本包必须用 scope。
- GitHub 上 `sz-p/dsh-session-groups` 仍未创建（查询为 404）。

---

## 1. 发布前必须完成的仓库改动（P0）

### 1.1 改包名（`@local/...` → 你的 scope）

**为什么必须改**：`@local` 是本地占位 scope，npm 不认；`private: true` 会直接阻止 `npm publish`。同时不要用无 scope 的 `dsh-session-groups`——已被别人占用。

**选名**：`@psz/dsh-session-groups`（公共 registry 未占用）。如果 npm 登录后的用户名不是 `psz`，把 scope 换成你的 npm 用户名或组织名；scope 必须与 npm 账号一致，否则发布报 403。

**所有需要同步替换的位置**（`@local/dsh-session-groups` 共 9 处手写 + 1 处生成）：

| 文件 | 行 | 作用 |
|---|---|---|
| `package.json` | 2 | 包名（npm 清单） |
| `cordis.patch.yml` | 27 | Loader 行的 `name`，必须与包名一致 |
| `tools/build.mjs` | 22 | `PLUGIN_ID`，写进产物的 loader id 和 CSS tag |
| `index.js` | 236 | `client/graph` 诊断的 needle |
| `client.js` | 20 | feature 回退模式手写客户端的 loader id |
| `tests/bundle.spec.ts` | 78 | 产物 id 断言 |
| `tools/live-check.mjs` | 222 | 实机回归注册 bundle 的名称 |
| `README.md` | 43 | 卸载命令 |
| `README.en.md` | 43 | 卸载命令 |
| `lib/client.js` | — | **不要手改**，由 `node tools/build.mjs` 重新生成 |

一键替换（PowerShell；用 .NET 写入避免 BOM）：

```powershell
$old = '@local/dsh-session-groups'
$new = '@psz/dsh-session-groups'      # 换成你的 scope
$files = @(
  'package.json','cordis.patch.yml','tools/build.mjs','index.js',
  'tests/bundle.spec.ts','tools/live-check.mjs','client.js',
  'README.md','README.en.md'
)
foreach ($f in $files) {
  $full = (Resolve-Path $f).Path
  $text = [IO.File]::ReadAllText($full)
  if ($text.Contains($old)) {
    [IO.File]::WriteAllText($full, $text.Replace($old, $new), [Text.UTF8Encoding]::new($false))
    "updated $f"
  }
}
# 验证：应为空（排除本文件的说明文字；测试夹具是 @local/dsh-seat-probe，不受影响）
git grep -n '@local/dsh-session-groups' -- ':!docs/RELEASE.md'
# 重建 + 门禁
node tools/build.mjs
node tools/check.mjs
node node_modules/vitest/vitest.mjs run
```

改完后本机 profile 里的旧链接也要换掉（否则插件行仍指向旧包名）：

```powershell
dsh plugin --profile desktop remove @local/dsh-session-groups
dsh plugin --profile desktop add "@psz/dsh-session-groups"     # 发布后
# 或发布前继续用源码： dsh plugin --profile desktop add "link:<本仓库绝对路径>"
```

（本机的 `dsh` 不在 PATH 上时，直接用 Web 的 Plugins 页面：移除旧的 `@local/dsh-session-groups`，再 Add plugin 输入新包名。）

然后在 Plugins 里确认插件行变成新名字并重启 DSH（host 侧改动必须重启，不能只刷新页面）。
分组数据路径 `<DSH_HOME>/dsh-session-groups/groups.v1.json` 与包名无关，不受影响。

### 1.2 补全 `package.json` 发布元数据

目标片段（其余字段保持原样）：

```json
{
  "name": "@psz/dsh-session-groups",
  "version": "0.3.0",
  "description": "Session groups under every workspace in the DeepSeek Harness sidebar, with fixed Ungrouped and Archived buckets.",
  "license": "MIT",
  "author": "sz-p",
  "repository": {
    "type": "git",
    "url": "git+https://github.com/sz-p/dsh-session-groups.git"
  },
  "homepage": "https://github.com/sz-p/dsh-session-groups#readme",
  "bugs": { "url": "https://github.com/sz-p/dsh-session-groups/issues" },
  "keywords": [
    "dsh-plugin",
    "dsh-bundle",
    "deepseek-harness",
    "session-groups",
    "sidebar",
    "workspace"
  ],
  "publishConfig": { "access": "public" },
  "packageManager": "pnpm@12.3.4",
  "scripts": {
    "bundle": "node tools/build.mjs",
    "check": "node tools/check.mjs",
    "test": "vitest run",
    "live": "node tools/live-check.mjs",
    "release": "node tools/build.mjs && node tools/check.mjs && vitest run",
    "prepublishOnly": "node tools/build.mjs && node tools/check.mjs && vitest run"
  }
}
```

要点：

- **删掉 `"private": true`**（不是改成 false）。
- `repository.url` 必须与 GitHub 仓库完全一致，否则 `--provenance` 会拒绝/告警。
- `publishConfig.access = public` 让 scoped 包默认公开，避免忘记 `--access public`。
- `prepublishOnly` 保证发布的产物是最新构建，不会把旧 `lib/client.js` 发出去（发布机需装 devDependencies）。
- `packageManager` 固定 pnpm 版本，CI 可直接读取。

### 1.3 去掉内网 registry 硬编码

已处理：`tools/live-check.mjs` 的 npmrc 回退（`prepareNpmrc`）原来在内网 registry 上，现改为：

```js
: ['registry=https://registry.npmjs.org/']
```

（`link:` 安装仍要解析 `clsx` 依赖，所以保留一个可用 registry；若按 1.7 把 `clsx` 移到 devDependencies，这里可以写 `[]`。）

**历史也一并清除了**：该内网主机名曾出现在提交 `2edfa68`。2026-11-30 用 `git filter-repo --replace-text` 把整个历史里的内网 URL 替换为公共 registry，然后强推 Gitee。复核命令：

```powershell
# 把 <内网域名> 换成实际的公司域名后执行
git log --all -S '<内网域名>' --oneline    # 应无输出
git grep -n '<内网域名>'                    # 工作树应无输出
```

若以后还需要做同样的清洗（例如误提交了新的内部地址），流程是：

```powershell
# 需要 git-filter-repo（pip install git-filter-repo）
'<内网主机名>==>registry.npmjs.org' | Set-Content replacements.txt
git filter-repo --replace-text replacements.txt
git remote add gitee https://gitee.com/sz-p/dsh-session-groups.git
git push gitee --force --all
git push gitee --force --tags
```

### 1.4 添加 `.gitattributes`

目的：统一 LF，消除 Windows `autocrlf` 造成的「构建后 `lib/client.js` 显示 modified」；同时让 GitHub 语言统计不把 `vendor/` 算成你的代码。

```gitattributes
* text=auto eol=lf

# Vendored upstream sources: real, but not ours.
vendor/** linguist-vendored

*.png binary
*.ico binary
```

添加后做一次归一化提交：

```powershell
git add --renormalize .
git add .gitattributes
git commit -m "chore: 统一 LF 换行并标注 vendor 为第三方代码"
```

之后 `node tools/build.mjs` 不再产生换行噪音。

### 1.5 更新 README 安装章节

`README.md` / `README.en.md` 的「安装」与卸载命令改成：

```powershell
# 方式 A（推荐）：Plugins > Add plugin，输入包名
#   @psz/dsh-session-groups
# 方式 B：CLI
dsh plugin --profile desktop add @psz/dsh-session-groups

# 从源码开发
git clone https://github.com/sz-p/dsh-session-groups.git
dsh plugin --profile desktop add "link:<本仓库绝对路径>"
```

卸载：

```powershell
dsh plugin --profile desktop remove @psz/dsh-session-groups
```

同时：

- 把两个 README 里的 `https://gitee.com/sz-p/dsh-session-groups.git` 换成 GitHub 地址。
- 隐私节已删掉「仓库与文档中不含维护者的个人路径、邮箱或公司信息」这类绝对声明（历史里曾有内网 registry 主机名，提交作者邮箱也是个人邮箱）。保留可核实的三条：本机数据、无遥测、诊断文件不上传。
- 在「文档」表格里加一行指向 `docs/RELEASE.md`。

### 1.6 版本、CHANGELOG 与 tag

- 首个公开版本已按当时的 `0.3.0` 发布。后续版本按 3.5 流程递增版本号，并同步 `engines.dsh`（当前为 `^0.4.0-rc.1`，对应 DSH `0.4.0-rc.1`）。
- 新增 `CHANGELOG.md`，采用 Keep a Changelog 格式，首条写 `0.3.0 — 首个公开版本`，概述 takeover 模式、两个固定分组、拖拽、加号、水位线、搜索、宿主 sidecar/只读端点。
- 发布 tag 用带注释 tag：`git tag -a v0.3.0 -m "v0.3.0"`。

### 1.7 可选清理（P2）

- 删除开发 tag：`git tag -d checkpoint-a-feature-mode checkpoint-current`（然后 `git push gitee --delete <tag>`）。公开仓库不需要它们。
- `clsx` 已被 esbuild 打进 `lib/client.js`，宿主 `index.js` 不 import 它；可把 `clsx` 从 `dependencies` 移到 `devDependencies`（改完执行一次 `pnpm install` 更新 lockfile）。这样用户安装时少一个依赖，1.3 的 fallback registry 也可以去掉。
- 加 `.editorconfig`（LF、UTF-8、2 空格）。
- 作者邮箱隐私：提交作者名与邮箱随历史公开（`git log --format='%an <%ae>'`）。若在意，**在首次推送前**把邮箱改成 GitHub noreply：`git filter-repo --email-callback 'return b"sz-p@users.noreply.github.com"'`。
- `docs/SESSIONS.md` 会随 npm 包一起发布（`files` 含 `docs`），确认其中没有不想公开的内容；里面的旧提交哈希是历史重写前的，已注明。

---

## 2. GitHub 建仓与首推

### 2.1 建仓

远处状态：历史清洗后 Gitee 远端已重新命名为 `gitee` 并完成强推，`origin` 暂时不存在，直接添加 GitHub 即可。

网页方式：GitHub → New repository → 名称 `dsh-session-groups`，**不要**勾选 README/LICENSE/gitignore（仓库已有历史），Public。

或 CLI（此时 `origin` 空闲）：

```powershell
gh repo create sz-p/dsh-session-groups --public --description "Session groups under every workspace in the DeepSeek Harness sidebar" --source . --remote origin --push
```

### 2.2 推送

网页建仓的话，补上远端再推；CLI 建仓可跳过 `remote add`：

```powershell
git remote add origin https://github.com/sz-p/dsh-session-groups.git
git push -u origin master
git push origin --tags      # 只推 v0.3.0；开发 tag 先按 1.7 删掉
```

分支名：可以继续用 `master`（Gitee 镜像不用改），也可以 `git branch -m master main` 后推 `main`，但要同步改 Gitee 默认分支和本文命令。二选一即可。

### 2.3 仓库设置

- Description 与 README 首段一致；Topics：`dsh`、`deepseek-harness`、`dsh-plugin`、`sidebar`、`session-groups`、`typescript`。
- License 应被自动识别为 MIT；没有就手动选择。
- Social preview：用 `icon.svg` 导出 1280×640 PNG 上传。
- Settings → Features：Issues 开，Discussions 按需，Wiki/Projects 关。
- Settings → Branches：给默认分支加保护，要求 PR + CI 通过（单人维护可只要求 CI）。
- Settings → Actions → General：允许 GitHub Actions。

### 2.4 新增 CI（`.github/workflows/ci.yml`）

Windows 专属的 `pnpm live` 不进 CI；其余全部在 Ubuntu 上跑：

```yaml
name: ci
on:
  push:
    branches: [master]
  pull_request:

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with:
          version: 12.3.4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm bundle
      - run: pnpm check
      - run: pnpm test
      - name: 提交的产物必须与重建结果一致
        run: git diff --exit-code -- lib/client.js
```

说明：`pnpm-workspace.yaml` 的 `allowBuilds: esbuild` 已经允许 esbuild 的 postinstall（CI 上必需）；`tests` 与 `tools` 没有 Windows 专有路径（`tools/live-check.mjs` 不在测试内），Ubuntu 可跑。

### 2.5 新增发布流水线（`.github/workflows/publish.yml`）

**方案 A（token，最省事）**：在 npmjs.com 生成 Granular Access Token（勾选 publish、scope 对应包、允许绕过 2FA），存到仓库 Secrets `NPM_TOKEN`。

```yaml
name: publish
on:
  push:
    tags: ['v*']

jobs:
  npm:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with:
          version: 12.3.4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          registry-url: https://registry.npmjs.org
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - name: tag 与 package.json 版本一致
        run: node -e "const p=require('./package.json');if('v'+p.version!==process.env.GITHUB_REF_NAME)process.exit(1)"
      - run: pnpm release
      - run: npm publish --access public --provenance
        env:
          NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}
```

**方案 B（Trusted Publishing，无长期 token，更安全）**：在 npmjs.com 包设置里配置 Trusted Publisher（GitHub owner/repo/workflow = `sz-p/dsh-session-groups` + `publish.yml`），workflow 去掉 `registry-url` 和 `NODE_AUTH_TOKEN`，加 `permissions: id-token: write`，仍用 `npm publish --access public --provenance`。首次发布前必须先有这个包名（首次可用方案 A 发，再切 B）。

### 2.6 社区文件（P1）

- `CONTRIBUTING.md`：Node 22+/pnpm 12，`pnpm install` → `pnpm bundle` → `pnpm release`；`pnpm live` 需 Windows + DSH Desktop + Chrome；改 overlay/布局必须跑 live；提交前 `git diff` 检查 `lib/client.js` 是重建结果。
- `SECURITY.md`：通过 GitHub Security Advisories 私下报告，别开公开 issue；说明插件在本机运行、只写 `DSH_HOME`。
- `.github/ISSUE_TEMPLATE/bug_report.yml`：必填 DSH 版本、插件版本、OS、复现步骤、`<DSH_HOME>/dsh-session-groups/.client-error` 尾部。
- `.github/PULL_REQUEST_TEMPLATE.md`：是否重建产物、是否跑 live、是否改 vendor/overlay。

---

## 3. npm 发布操作

### 3.0 先处理本机 npm 配置（重要）

这台机器的 `~/.npmrc` 指向公司内网（registry 主机、`strict-ssl=false`、自定义 `cafile`）。本文件不记录具体主机名和本机路径——需要时从 `~/.npmrc` 自己看。

后果与对策：

1. **绝不能直接 `npm publish`**：会尝试发到内网 registry。所有 npm 命令显式加 `--registry=https://registry.npmjs.org/`。
2. **`cafile` 会让 pnpm 启动失败**（`Invalid CA certificate (entry 1)`，已复现）。发布前跑 `pnpm release` 时用干净的 userconfig：

   ```powershell
   $clean = Join-Path $env:TEMP 'npmrc-clean'
   @('registry=https://registry.npmjs.org/') | Set-Content $clean -Encoding ascii
   $env:npm_config_userconfig = $clean
   pnpm release
   ```

   或者直接删掉 `~/.npmrc` 里的 `cafile=` 那一行（`tools/live-check.mjs` 已经会为它自己启动的 pnpm 去掉这一行）。
3. 不要把内网 `.npmrc` 复制进仓库；仓库里也不要有 `.npmrc`。

### 3.1 账号与 scope

```powershell
npm login --registry=https://registry.npmjs.org/
npm whoami  --registry=https://registry.npmjs.org/
```

- 若用户名是 `sz-p`：`@sz-p` scope 直接可用。
- 若不是：把包名换成 `@<你的用户名>/dsh-session-groups`，或在该账号下创建组织 `sz-p`（公共包免费），再按 1.1 全局替换。
- 开启 2FA；用 Access Token 发布时勾选“绕过 2FA”。

### 3.2 发布前预检

```powershell
$env:npm_config_userconfig = $clean    # 见 3.0
pnpm install
pnpm release                            # bundle + check + test，必须全绿
npm pack --dry-run --json | ConvertFrom-Json |
  Select-Object name,version,size,unpackedSize,entryCount
```

核对打包清单至少包含：`index.js`、`lib/client.js`、`cordis.patch.yml`、`locale/en.json`、`locale/zh.json`、`icon.svg`、`README.md`、`LICENSE`。**不要**包含 `.build/`、`backup/`、`node_modules/`、`.tmp/`。

可选但推荐：把打出来的 tgz 装进一个临时 profile 实测（验证 `files` 没漏文件）：

```powershell
npm pack --pack-destination $env:TEMP
# 在 Plugins > Add plugin 里输入：file:<%TEMP%>\sz-p-dsh-session-groups-0.3.0.tgz
# 或 dsh plugin --profile web add "file:<tgz 路径>"
# 验证侧栏分组出现后，再 remove
```

### 3.3 首次发布

```powershell
npm publish --registry=https://registry.npmjs.org/ --access public
```

若走 GitHub Actions（推荐）：提交 → 打 tag → 推 tag，由 `publish.yml` 执行，带 provenance 签名。

### 3.4 发布后验证

```powershell
npm view '@psz/dsh-session-groups' version dist.tarball dist.integrity
npm view '@psz/dsh-session-groups' --json | ConvertFrom-Json | Select-Object name,version,license,repository,keywords
```

- npmjs.com 页面：README 渲染、LICENSE、provenance 徽章、版本时间正确。
- 在本机 Plugins → Add plugin 输入 `@psz/dsh-session-groups`，安装后侧栏出现分组；卸载后恢复官方侧栏。
- 用另一个干净 profile（如 `--profile web`）安装，确认不依赖本机源码链接。
- GitHub Release 用 `v0.3.0` tag，正文取 `CHANGELOG.md`。

### 3.5 后续版本流程

1. 改代码 → `pnpm release` → 提交（含重建的 `lib/client.js`）。
2. `npm version patch|minor` 或手改 `package.json` + `CHANGELOG.md`。
3. `git tag -a vX.Y.Z -m ...` → push master + tag。
4. CI 发布；`npm view` 确认；必要时 `npm deprecate` 旧版本。
5. DSH 发布不兼容的大版本时：先按 `docs/UPSTREAM.md` 对齐 vendor tag、更新 `engines.dsh`，重新移植 overlay 并实机验证，再发新版。

---

## 4. 面向用户的安装说明（可直接放进 README）

> 要求 DSH `0.4.x`（`engines.dsh` = `^0.4.0-rc.1`，已在 `0.4.0-rc.1` 实机验证）。
>
> 1. 打开 DSH Web 的 **Plugins** 页面 → **Add plugin** → 输入 `@psz/dsh-session-groups` → 安装并启用。
> 2. 重启 DSH（host 侧改动需要重启，刷新页面不够）。
> 3. 侧栏每个工作区下出现「未分组 / 自定义分组 / 已归档」。
>
> 这是**接管式**插件：它替换整个侧栏浏览区域。卸载后官方侧栏立即恢复，分组数据保留在 `<DSH_HOME>/dsh-session-groups/`。

---

## 5. 风险与注意事项

| 风险 | 说明 / 对策 |
|---|---|
| **同名包冲突** | 无 scope 的 `dsh-session-groups` 已被 `westformula1` 发布（另一个实现，最新 0.3.0）。务必用 scope；README 可加一句「与其他同名项目无关」。 |
| **engines 上界** | `^0.4.0-rc.1`：DSH 升到 0.5.0 后安装会被 plugin manager 直接拒绝（`incompatible-version`）。升级 DSH 时必须同步对齐 vendor、overlay 与 `engines.dsh` 再发版。 |
| **内网信息** | 工作树与全部历史中的内网 registry 主机名已清除；今后提交前用 `git grep` 自查，别把公司内网地址、代理配置或 `.npmrc` 带进仓库。 |
| **提交作者身份** | 提交作者名与邮箱会随历史公开（`git log --format='%an <%ae>'` 查看）。若不希望公开个人邮箱，在首推 GitHub 前用 `git filter-repo --email-callback` 改成 GitHub noreply 邮箱；这会再次改写全部哈希。 |
| **pnpm 起不来** | 本机 `~/.npmrc` 的 `cafile` 导致 `Invalid CA certificate`；用 3.0 的干净 userconfig 或删掉该行。 |
| **CRLF 噪音** | 没有 `.gitattributes` 时，Windows 构建会让 `lib/client.js` 显示 modified；按 1.4 处理。 |
| **误发内网 registry** | 本机默认 registry 是公司内网。所有发布命令显式 `--registry=https://registry.npmjs.org/`；发布交给 CI 最稳。 |
| **产物过期** | `lib/client.js` 是提交进仓库的；`prepublishOnly` 会在发布前重建并校验，CI 也用 `git diff --exit-code` 兜底。 |
| **包体积** | 约 300 KB，包含 `vendor/`、`src/`、`tests/`、`tools/`、`docs/`。可接受；若想精简，从 `files` 移除 `tests`、`tools`、`docs`，但会失去源码透明度。 |
| **数据路径** | 改名/换 registry 不影响 `<DSH_HOME>/dsh-session-groups/` 里的数据；卸载不会删除它。 |

---

## 6. 一页速查

```powershell
# 1) 改名（1.1 脚本）→ package.json 元数据（1.2）→ 内网串（1.3）→ .gitattributes（1.4）→ README（1.5）
# 2) 门禁
node tools/build.mjs; node tools/check.mjs; node node_modules/vitest/vitest.mjs run

# 3) 历史处理（可选，首推前）
#    git filter-repo --replace-text replacements.txt

# 4) GitHub（gitee 远端已就位）
git remote add origin https://github.com/sz-p/dsh-session-groups.git
git push -u origin master
gh repo edit --add-topic dsh,deepseek-harness,dsh-plugin,sidebar,session-groups

# 5) CI/发布流水线入仓
#    .github/workflows/ci.yml, .github/workflows/publish.yml

# 6) npm
npm login --registry=https://registry.npmjs.org/
pnpm release
npm publish --registry=https://registry.npmjs.org/ --access public

# 7) GitHub Release 用已存在的 v0.3.0 tag
git push origin v0.3.0
```

验收标准：

- [ ] `git grep '@local/dsh-session-groups' -- ':!docs/RELEASE.md'` 为空（测试夹具是 `@local/dsh-seat-probe`，不受影响）
- [ ] `pnpm release` 全绿；`npm pack --dry-run` 清单正确
- [ ] GitHub 仓库可访问、CI 绿、LICENSE 识别为 MIT、README 渲染正常
- [ ] `npm view '@psz/dsh-session-groups' version` 返回 `0.3.0`
- [ ] 干净 profile 通过 Plugins 安装成功，重启后侧栏出现分组；卸载后恢复
- [ ] `git status` 干净（含 `.gitattributes` 归一化后）

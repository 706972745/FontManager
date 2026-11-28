# 任务卡：插件中心 —— ①同名插件重复上传撞三方冲突（传不上去）②插件信息/面板自身不自动更新

> 来源：用户 2026-11-28 两次反馈（合并为一张卡，因两条缺陷共用同一处"fork 落后 + 聚合落不了 main"的底层原因）。
> 产出人：架构（高见远）。本文同时是**影响分析**与**设计文档**（根因 / 方案 / 分解 / 发布步骤），取证时间 **2026-11-28T03:59Z**（本机 UTC）。
> 基线：面板最新已发布 **1.4.5**（release v1 资产）；本仓 `a776b42`（1.4.6 两次方案已 revert）。
> **本卡只做诊断与设计，不改任何源码。**

```text
- 通道：slow（T02 实测 S7 规模 5 文件/1279 行；T03+T04 预判 S3 跨边界五桶。spec：`.spec/workshop-freshness/spec.md`，留痕见 §7）
- 写入范围：src/workshop/upload.ts, src/workshop/UploadDialog.tsx, src/workshop/i18n.ts, src/workshop/App.tsx, src/lib/useWorkshopPanel.ts, src/components/PanelHost.tsx, src-tauri/src/workshop.rs, tools/build-workshop-panel.mjs, CHANGELOG-agent.md, STATE.md, docs/agents/rules/github-upload.md, tests/workshopFreshness.test.ts
- 允许新增：tools/panel-meta.mjs, tests/workshopUploadFork.test.ts, tests/workshopPanelMeta.test.ts, docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md, .spec/workshop-freshness/spec.md, src/workshop/refreshBackoff.ts
- S8=否（顶格重试声明：未发生 fast lane 三件套连续失败后顶格重试）
```

**验收标准**（P0/P1 分级见 §5）

1. 作者在 fork 落后/分叉的情况下再次上传同名插件，**不会再生成一个必冲突的 PR**：要么 fork 被同步成功并正常开 PR，要么在上传阶段就给出可执行的明确提示（「你的 fork 落后，去浏览器点一次 Sync fork，回来后自动继续」），并能在用户同步完成后自动续跑。
2. 开 PR 之后必须自查 `mergeable_state`；为 `dirty` 时给出一句人话 + 明确出口（重试 / 打开 PR），**不允许**把用户留在「等待冲突解决」。
3. 内容与线上逐字节相同时，**在造分支之前**就判定为「无需更新」，不再产生孤儿分支与 422。
4. 面板「更新于」显示的是**清单自身生成时间**（`by-app/fm.json` 的 `generatedAt`），不是本机拉取时间；清单陈旧时界面不再谎称「刚刚」。
5. 面板自更新的检查节奏从「进程启动后 12 秒查一次 + 24 小时 TTL」改为「启动一次 + 每小时一次，TTL 6 小时」，新面板最迟 6 小时内自动装上（不再需要重启才有机会）。
6. `node tools/build-workshop-panel.mjs --version X.Y.Z` 一次产出 `panel-fm.zip` + `panel-fm-meta.json`（`sha256`/`size` 由写出的字节现算），且**拒绝版本号非递增**（含等于历史已发布最大值）。
7. 面板产物不含任何令牌（构建脚本自检 `ghp_|github_pat_|gho_|ghu_|ghs_` 零命中）。
8. 门禁 G1–G7 + M1 + M2/M3 + M6 全绿，原始输出贴回本卡。

**证据要求**：`npx tsc --noEmit`、`pnpm i18n:check`、`pnpm build`、`pnpm test`、`cargo check --locked --all-targets`、`cargo test --lib`、`check-silent-paths`、`route-c --assert-on`、`check-deps`、`check-silent-errors`、`check-scope`、`triage.sh` 的**原始输出**；新增测试 `tests/workshopUploadFork.test.ts` / `tests/workshopPanelMeta.test.ts` 必须在改动回退后**变红**（Revert 验证）。

**禁止**：新增/升级依赖；改 `src/App.tsx`（LB-08，见 §1）；改 `fontStore.ts`、`api.rs`、`installer.nsi`、`.github/workflows/*`；改 registry 仓（跨仓部分见 §5 T05，另行处置）；**面板产物或提交内容里出现任何令牌**；未列文件。

**越界后果**：任务整体打回（M1 机械检查）。

---

## 1. 影响分析

### 1.1 承重墙三问（结论：0 命中）

```text
$ for f in src/main.tsx src/design/primitives/BootErrorBoundary.tsx src/state/fontStore.ts \
    src-tauri/src/store.rs src-tauri/src/parser.rs src-tauri/src/api.rs src-tauri/src/installer.rs \
    src-tauri/windows/installer.nsi .github/workflows/release.yml src/design/tokens.css \
    src/design/springs.ts src/App.tsx src/app.css src-tauri/src/window_round.rs \
    src-tauri/src/window_dock.rs src-tauri/src/lib.rs src-tauri/src/services/fonts.rs ; do
    case " src/workshop/upload.ts src/workshop/UploadDialog.tsx src/workshop/i18n.ts \
           src/workshop/App.tsx src/lib/useWorkshopPanel.ts src/components/PanelHost.tsx \
           src-tauri/src/workshop.rs tools/build-workshop-panel.mjs " in *" $f "*) echo "HIT $f";; esac
  done
（无输出 = 0 命中）
```

两条容易误判的路径，写死口径，避免下一轮再吵：

- **`src/workshop/App.tsx` ≠ `src/App.tsx`**。`scripts/triage.sh` 的 `S1_PATHS` 是**逐条整路径精确匹配**（`scripts/triage.sh:238-257`），`src/workshop/App.tsx` 不命中 S1。
- **`src/App.tsx` 确实在 LB-08**（`--qb-radius` 写入点），因此本卡的「面板自更新节奏」**故意不落在 `src/App.tsx`**：现有那处 12 秒单次调用（`src/App.tsx:390-415`）原样保留，新节奏落在 `src/lib/useWorkshopPanel.ts` + `src/components/PanelHost.tsx`（`PanelHost` 在 `src/App.tsx:1114` 常驻挂载，不需要动 LB 文件）。
  - 代价：启动后会有两个调用者。因此 T03 在 Rust 侧加一把 in-flight 互斥（见 §5 T03-③），让 `workshop_panel_autoupdate` 并发安全；新 hook 的首次 tick 定在 **60s**（App.tsx 那次在 12s），两者不会同时发起下载。

### 1.2 影响面

| 面 | 影响 |
|---|---|
| 直接功能 | 插件上传（缺陷 1）；插件中心列表新鲜度 + 面板自更新（缺陷 2） |
| 间接功能 | 插件安装的 `sha256` 校验链路（清单陈旧 → 装到 404/校验失败）、下架后的列表一致性 |
| 数据与落盘 | 无用户数据改动。仅 `prefs.panelUpdateCheckedAt` 的语义从"24h 节流"变"6h 节流"（键名不变，向后兼容） |
| 产物 | `panel-fm.zip` / `panel-fm-meta.json` 需重新构建并发布（面板是独立产物，不随主程序打包） |
| 跨仓 | `706972745/Manager-Workshop` 的 `AGGREGATE_PAT` / ruleset / 可选新 workflow（§5 T05，**本仓不动**） |

### 1.3 回归项

1. 新建插件（目录不存在）上传：不多发删除请求，正常开 PR。
2. 同名覆盖上传：旧目录里被删掉的文件不残留（1.4.5 已修，别回退）。
3. fork **已是最新**时上传：不额外发 `merge-upstream` / `PATCH ref`，链路与今天等价。
4. fork **落后但可同步**（上游没动过 workflows）时上传：同步成功、PR 无冲突。
5. fork **分叉**（有独有提交）时上传：给出明确提示 + 一键同步 + 同步后自动续跑。
6. 内容逐字节相同：造分支**之前**就报「无需更新」，fork 里不留孤儿 `upload/*` 分支。
7. 面板已是最新时：不重复下载（in-flight 互斥 + 版本比较）。
8. 关掉 `pluginCenterAutoUpdate` 开关：一次都不查（后端闸门 ①）。
9. 面板未安装：不查也不自动装（闸门 ②）。
10. 清单 `generatedAt` 缺失（老格式/坏数据）：回落显示本机拉取时间，不报错、不白屏。

---

## 2. 实测取证（2026-11-28，全部为 GitHub API 原始返回值）

### 2.1 缺陷 1：同名重复上传 → `mergeable_state: "dirty"`

**① 上游 main 最新 = `70e7ae9269a8c5b2f113146590d43fdd3be50bb3`（2026-11-28T03:38:48Z，`[remove] FM-ADOBE-FONT__helloooooseff`）**

**② 同一插件（同 id、同目录 `plugins/FM-ADOBE-FONT__helloooooseff`）在 30 分钟内连开 3 个 PR，全部关闭且未合并：**

| PR | 开 | 关 | merged | mergeable_state |
|---|---|---|---|---|
| #43 | 03:05:20Z | 03:17:38Z | false | —（同因） |
| #44 | 03:18:07Z | 03:34:10Z | false | —（同因） |
| #45 | 03:33:00Z | 03:34:05Z | false | **`dirty`** |

`get_pull_request(#45)` 原始返回片段：

```json
{"number":45,"merged":false,"mergeable_state":"dirty",
 "head":{"ref":"upload/FM-ADOBE-FONT-1795836765961","sha":"138ad36c…","repo":{"full_name":"helloooooseff/Manager-Workshop"}},
 "base":{"ref":"main","sha":"da094374…","repo":{"full_name":"706972745/Manager-Workshop"}},
 "additions":427,"changed_files":3}
```

`mergeable_state: "dirty"` 就是 GitHub 侧的「有冲突，等待冲突解决」。冲突面 = 该目录里**上游与本分支都改过**的文件：上游先在该日上午 02:34:17Z（`636ccf3`）整目录删除、再在 02:40:39Z（`ad1392df`，PR #41 于 02:41:33Z 合并）以 v0.3.4 整目录**重新添加**（`README.md` +312 / `adobe-font.exe` / `plugin.json` +115）；而 fork 的 merge-base 上还是 11-27 的老版本 → 三方合并里该目录被两边都改写 → both-modified。

**③ fork 的真实状态（根因所在）：**

| 项 | 上游 `706972745/Manager-Workshop` | fork `helloooooseff/Manager-Workshop` |
|---|---|---|
| main HEAD | `70e7ae92…`（11-28T03:38:48Z） | `fdae2dcd…`（**11-27T01:08:53Z**） |
| 独有提交 | — | `fdae2dcd` 只改 `panel-fm-meta.json`（+5/-5，作者 `706972745`） |
| `.github/workflows/` 文件数 | **6** | **4** |
| `aggregate.yml` | 10,046 B · `ffac1ff2…` | 4,669 B · `b9fe1c43…` |
| `auto-merge.yml` | 3,296 B（上游 11-28 新增） | **不存在** |
| `auto-merge-index.yml` | 3,229 B（上游 11-28 新增） | **不存在** |

**④ 令牌能力（决定性约束）**：`src-tauri/src/workshop.rs:1426` `const GITHUB_SCOPE: &str = "public_repo";`，同文件 `:1421-1425` 的注释是当年**明确否掉**加 `workflow` scope 的决议（"加它等于让每个用户多授权「可管理 Actions」，与最小权限相悖"）。

**⑤ 1.4.6 两次方案的失败点（本仓 git 历史原文）**：

- `932d1b3`（PATCH ref force 对齐）提交信息自述：*"OAuth 缺 workflow scope 且上游 workflow 有差异时仍会 422，捕获后按旧行为回退旧树"* —— 即**同步必然失败 + 失败后继续用旧树造 PR**。
- `d488ac2`（分支直接挂上游 commit）提交信息自述：*"实测：PATCH fork main 对齐上游会被 workflow 政策拦（422）"*，方案是把 parent 换成上游 sha；父方案 `upload.ts:541-545` 的注释已经写明后果：*"拿上游 sha 造出来的 ref 在 fork 里会被 GitHub 判 404（对象不在 fork 的对象库里）"*。
- 用户裁决（`23a6ee7` / `4199545` / `a776b42` 三条提交信息）：1.4.5 实测同名覆盖仍冲突（PR #44）→ 恢复 1.4.6 → 1.4.6 上传失败 → 11:41 回到 1.4.5。

### 2.2 缺陷 2：清单陈旧 + 面板不自更新

**① `by-app/fm.json` 的最后一次重算 / 内容（客户端唯一请求的那份分片）：**

```json
// blob 46a7e68d1449ae4b39d8eeaa4e946886c43b0371
{"version":1,"generatedAt":"2026-11-28T02:41:41Z", "plugins":[{"id":"FM-ADOBE-FONT", "version":"0.3.4",
  "dir":"plugins/FM-ADOBE-FONT__helloooooseff", ...}]}
```

- 该文件最后一次提交 = `10b22685…`（PR **#42**，**2026-11-28T03:01:22Z** 才被合并）→ 相对上传（02:40:39Z）滞后 **20 分钟**，滞后全部来自"等人点合并"。
- **此刻它是坏的**：`FM-ADOBE-FONT` 目录已在 03:38:48Z 被删除（`70e7ae9`），而分片仍把它列在架上（`generatedAt` 停在 02:41:41Z，取证时已陈旧 **78 分钟**）。用户点「安装」必然 404。

**② 为什么它没被重算 —— 挂着的聚合 PR（本轮最关键的新证据）：**

```json
{"number":47,"state":"open","title":"chore(index): 重生成 index.json 与 by-app 切片",
 "created_at":"2026-11-28T03:38:59Z","head":{"ref":"chore/index-20261128-033856","sha":"cdacd932…"},
 "base":{"ref":"main","sha":"70e7ae92…"},"user":{"login":"github-actions[bot]"}}
```

链条（`Manager-Workshop/.github/workflows/aggregate.yml` 原文自述）：

1. 个人账号仓可以把 `GitHub Actions` 加进 ruleset bypass（API 422）→ `GITHUB_TOKEN` 推 main 被 required PR 拦；
2. 于是降级：① 有 `AGGREGATE_PAT` 就用它直推 → ② 否则 `GITHUB_TOKEN` 再试 → ③ 都不行就**开一个 `chore(index):` PR 等人点**；
3. 2026-11-28T03:02:21Z 补了 `auto-merge-index.yml`，本意是让这类 PR 自动合并（`github-token: ${{ secrets.AGGREGATE_PAT || github.token }}`）；
4. **实际没生效**：PR #47 自 03:38:59Z 起挂着（取证时 20+ 分钟，且没有任何自动合并迹象）。`|| github.token` 这一支绕不过 ruleset（与第 1 步同一个理由），所以只要 `AGGREGATE_PAT` 缺失/失效，第 3 条路就退化成"等人点"。

> 结论：**清单能不能新，取决于有没有人手动合并 `chore(index):` PR**，而不是取决于面板刷新多勤。这是缺陷 2 里"插件信息不更新"的真因。

**③ 面板侧缓存与刷新触发（代码复核，全部无问题 —— 排除法用）：**

- `src/workshop/api.ts:104-121` `fetchIndexText({fresh})`：`?v=<ts>` + `cache: "no-cache"`，12s 超时 + 1 次重试。
- `src/workshop/App.tsx:469-508`：挂载时三级缓存（localStorage → 主程序 `workshop-index-cache.json` → 网络），且有缓存时**每次都 `load(true)`** 强拉；`CACHE_TTL_MS = 60_000` 只用于 `load(false)`。
- `src/workshop/App.tsx:654-658`：15 秒轮询**只在「上传弹窗开着 && 有 pending 记录」**时挂；`App.tsx:596-601` 另有下架 20 秒轮询 + 180 秒放弃。
  → 也就是说：别人合并、或你自己在本机另一处合并，面板**不会**主动跟进（要重开面板）。这可以接受（重开即强拉），不是主因。

**④ 面板自更新链路（这里是真 bug，两处）：**

- `src/App.tsx:390-415`：**进程启动后 12 秒调一次，进程不重启就再也不查**。
- `src-tauri/src/workshop.rs:702-707`：`panelUpdateCheckedAt` 24 小时内直接跳过（注释写"最多两天查一次"是过期注释，常量 `PANEL_CHECK_TTL_SECS = 24*3600`）。
  → 组合结果：**新面板发布后，用户既要等过 24 小时、又必须重启**才可能装上。
- 版本落点：`tools/build-workshop-panel.mjs:165-170` **只打印** `sha256` / 体积，不写 meta、不带版本号；`panel-fm-meta.json` 一直是手工编辑的 release 资产。
  **漂移实证**：客户端实际读的 release 资产 = `{"version":"1.4.5","sha256":"7bb5278f…","size":174094}`，而 registry 仓根目录的 `panel-fm-meta.json` = `{"version":"1.4.1","sha256":"b5ffa379…","size":173618}` —— 差 **4 个版本**，本该拦住它的 `sync-panel-meta.yml` 没拦住。
- **1.4.6 已经被发布过一次**（`4199545`：174,070 B / `3b1b3b73…`），随后又被换回 1.4.5（`a776b42`）。任何当时装上的机器 `prefs.workshopPanelVersion = "1.4.6"`，而客户端只装**严格大于**本机版本的面板（`workshop.rs:720-727`）→ **永不可能回退**。⇒ 下一次发布必须 **> 1.4.6**（用 **1.4.7**），绝不能用 1.4.6。

**⑤ 「卡片版本号不变」到底是哪一层（明确回答任务书 d 项）：**

清单数据层。卡片版本 = `entry.version`（来自 `by-app/fm.json`），「更新」按钮由 `hasUpdate(entry.version, installedVersions.get(id))` 决定（`src/lib/workshop.ts:346-356`）。已装版本来自 Rust `read_installed_identity()` 读**已装目录的 `plugin.json`**（`src-tauri/src/workshop.rs:453-470`），装完即新，不是它的问题。**清单陈旧 = 卡片版本陈旧 = 没有更新按钮**，一级因果。

---

## 3. 根因结论

### R1（缺陷 1）fork 的「当前性」被 GitHub 权限政策硬封死，而客户端在封死后仍然去开 PR

一条话：**上传分支的合并基线永远是 fork 的 main；fork 一旦落后，每次上传自己的 `plugin.json` 都必然 both-modified；而 fork 无法被 `public_repo` 令牌同步，因为上游改过 `.github/workflows`（6 个文件 vs fork 4 个），任何把 fork 对齐到上游的 ref 更新都会被 GitHub 以「OAuth App 不得创建/更新 workflow 文件」拒绝（422）。**

拆开是三个必然：

1. **必然冲突**：`buildManifest()` 每次上传都重写 `uploadedAt`（`src/workshop/upload.ts:975`），叠加 version 变化 → 上游那份 `plugin.json` 与 fork 那份**永远不同** → 只要 fork 落后且上游动过同一目录，`merge-base` 就在更早的提交上，三方合并 both-modified。
2. **必然同步不上**：`merge-upstream` 与 `PATCH ref {force:true}` 都要让 `.github/workflows/*` 在 fork 里发生变化 → 缺 `workflow` scope 一律 422；而"加 `workflow` scope"是被 `workshop.rs:1421-1425` 决议否掉的。**这不是实现 bug，是权限与产品选择的硬约束。**
3. **必然静默**：`forkBase()` 第 ③b 步把 403/404/409/422 全 catch 掉继续走（`upload.ts:442-444`），调用方无从知道"这次 PR 注定冲突"。用户看到的是"PR 开了、然后永远等"。

> 因此：**任何"让 fork 变新"的方案（含 1.4.6 那两次）都会重复失败** —— 除非绕开"用作者令牌改 fork 的 workflow 文件"这一条，或者干脆不要 fork 参与合并。

### R2（缺陷 2）清单的落地路径上有一道必须人工的闸门，而面板自更新只有"启动那一次"

1. **清单侧**：`aggregate.yml` → 推 main 被 required PR 拦 → 开 `chore(index):` PR → 自动化（`auto-merge-index.yml`）因为 `AGGREGATE_PAT` 不生效而退化成"等人点"。证据：PR #47 挂 20+ 分钟，`fm.json` `generatedAt` 停在 78 分钟前。**面板刷新再勤也拿不到不存在的更新。**
2. **面板自身**：24h TTL + 进程内只查一次 → 新面板要"过了一天且重启过"才装上；且版本落点靠手改 release 资产，仓库里的 meta 已漂 4 个版本（1.4.1 vs 1.4.5），说明"发布即忘"是必然而不是偶发。
3. **放大器**：面板把**本机拉取时间**当"更新于"显示（`App.tsx:47` 的 `ago(fetchedAt)`，`fetchedAt = Date.now()`），`generatedAt` 解析了却从未上屏（全仓仅 `src/lib/workshop.ts:76/159/174` 三处引用）→ 数据 78 分钟旧，界面写"刚刚"。这条让 R2 长期不可见。

---

## 4. 修复方案

### 4.1 缺陷 1：分两半，本仓那一半 P0，跨仓那一半才是"零点击"

#### 方案 A（本仓，P0）——「不再静默造冲突 PR」+「一键同步 fork，同步完自动续跑」

`src/workshop/upload.ts`：

1. `forkBase()` 拆成 `ensureFork()` + `syncFork()`，返回**结构化结果**而不是"永远返回一个能用的 base"：

```ts
export type ForkSync =
  | { ok: true; sha: string; tree: string; how: "current" | "merge-upstream" | "force" }
  | { ok: false; reason: "behind" | "diverged"; forkSha: string; upstreamSha: string; syncUrl: string };

async function syncFork(token: string, login: string, upSha: string, upTree: string): Promise<ForkSync>
```

顺序：读 fork ref → 相等即 `current` → `merge-upstream` → 复读，相等即 `merge-upstream` → `PATCH ref {force:true}` → 成功即 `force` → **403/404/409/422 → `{ok:false}`**。
**删掉**第 446-451 行"回落到 fork 旧树继续"那条路（这正是 1.4.6 重复踩的坑：注释自己都写了"PR 可能冲突"）。`syncUrl = https://github.com/${login}/${Manager-Workshop}`（该页有 GitHub 原生的 **Sync fork** / **Discard commits** 按钮）。

2. `uploadPlugins()` 拿到 `ok:false` 就抛 `ForkBehindError`（带 `syncUrl` / `reason`），**不建 blob、不建分支、不开 PR**。

3. 同一轮里加两个前置/后置检查：

- **前置·无变更预判**：tree 造好后，`if (tree.sha === upstreamTree) throw new UploadMessage("uploadErrNoChange")` —— 在 `POST /git/refs` 之前返回。既挡住了 422 "No commits between"，也不再留孤儿 `upload/*` 分支。
- **后置·冲突自查**：开完 PR 轮询 `GET /repos/706972745/Manager-Workshop/pulls/{n}`（最多 3 次、间隔 1.5s，GitHub 的 mergeable 是异步算的），`mergeable_state === "dirty"` → 抛 `UploadConflictError(prUrl)`。UI 说"已开 PR，但检测到上游同时改过这个文件，冲突了 —— 点重试再传一次"，而不是让用户对着"等待冲突解决"发呆。**PR 不自动关**（关了就丢证据），但必须把话说全。

`src/workshop/UploadDialog.tsx`：

4. 捕获 `ForkBehindError` → 渲染一步引导（复用现有 banner 样式）：一句原因（"GitHub 不允许本软件同步你自己的 fork，因为上游改过 Actions 工作流"）+ 一个「打开我的 fork」按钮（`panelApi.openUrl(syncUrl)`，已有 `holdBlurGuard` 保护失焦）+ 自动轮询 `forkHeadSha(token, login)`（3 秒一次，上限 120 秒），一旦 `sha === upstreamSha` 就**自动重跑 `uploadPlugins`**（用户不需要再点上传）。

5. 新增 i18n 键（9 套语言，走 G1）：`uploadForkBehind` / `uploadForkBehindHint` / `uploadForkOpen` / `uploadForkSynced` / `uploadConflict`。

**为什么不会重复踩 1.4.6 的坑：**

| 1.4.6 的坑 | 方案 A 为什么不会踩 |
|---|---|
| 用 `PATCH ref force` 把 fork 对齐上游 → 422 | 照样会 422，但**不再假装成功**：直接升级成用户可见的一步操作，把决定权交回 GitHub 的网页会话（浏览器的 Sync fork 走用户自己的登录态，与令牌 scope 无关） |
| 同步失败后回落到旧树继续造 commit → PR 必冲突 | 这条回退**被删掉了**。拿不到 `ok:true` 就不上传 |
| 分支挂上游 sha → ref 404（对象不在 fork 对象库） | 不再尝试跨仓挂对象：fork 同步成功后的 parent 是 fork 自己的 ref，天然存在 |
| 改一次代码就发一次面板，靠"再试一次"碰运气 | 冲突变成**可判定的状态**（`mergeable_state`）+ **可执行的出口**（sync 一次就绪），不再靠实验 |

**残留代价（必须写清）**：方案 A 下，作者每轮上传大概率要点一次「打开我的 fork → Sync fork」。因为上游每次合并都会让 fork 落后，而同步被 scope 封死。这是**能立刻让上传恢复可用**的最小代价，但仍不是零点击。零点击要靠方案 B。

#### 方案 B（跨仓，P1）——让 fork 完全不参与合并：registry 侧「以当前 main 为基重建该插件目录」

新增 `Manager-Workshop/.github/workflows/apply-upload.yml`（`pull_request_target: [opened, synchronize]`，与现有 `auto-merge.yml` 同一个触发面）：

1. 只处理「head 来自 fork + 标题 `[upload]` + 非 draft」的 PR；
2. 用 API 读 **PR head 的树**（`/repos/{fork}/git/trees/{head_sha}?recursive=1`），只取 `plugins/<id>__<作者>/` 下的 path（**作者仓库里的对象读得到，不跨仓引用**）；
3. 逐个 blob 下载，跑 `.github/scripts/validate_plugins.py`（同一套规则，一步不少）；
4. 在 **registry 侧**造 blob → `tree(base_tree = 当前 main 的树, 先 sha:null 删旧目录)` → commit（parent = 当前 main）→ 用带 ruleset bypass 的 PAT 推 main；
5. 评论 + 关闭 PR："已按当前 main 重建并落地：commit `<sha>`"。

**为什么它能根治**：落地 commit 的 parent **就是当前 main**，是一次"重放"而不是三方合并 —— `merge-base` 恒等于 base 树，**冲突在数学上不存在**。作者的 fork 多旧都无所谓，`mergeable_state` 变成纯装饰。同时它顺带修掉一个隐藏 bug：fork 落后时 `upload.ts:562-568` 用 `?ref=base.sha` 探测旧目录会 404 → 不删旧目录 → 旧版本多出来的文件残留在仓库里。

**为什么它可能落地不了 / 依赖什么**：第 4 步要能推 main，就需要一个**能绕 ruleset 的管理员 PAT** —— 和缺陷 2 要的是同一个东西（见 §4.2）。两个缺陷在这里汇合，这是本卡最重要的架构结论。

#### 方案 C（评估后否掉，留痕防诈尸）

| 备选 | 结论 |
|---|---|
| 给令牌加 `workflow` scope（`GITHUB_SCOPE = "public_repo workflow"`） | **否**。违反 `workshop.rs:1421-1425` 的既有决议，等于让每个上传者授权"可管理 Actions"；解决内部工具问题不该扩大全部用户的权限面 |
| 维护者令牌直推 main（`fc8909f`/`5c650b6` 那条） | **否**。只在维护者本人机器上成立，普通作者技术上绕不过（`DECISIONS.md` 旧决议 §3-5 口径），且把管理员令牌放进客户端是安全红线 |
| 让 PR 冲突可被"网页一键解决" | **否**。需要人工逐文件点"接受我的"，比现在更差；而且 `plugin.json` 由程序生成，人不该手改 |
| 只改 `uploadedAt` 不写进 `plugin.json` | **否（但值得做）**：能减少同类diff，**不能**解决 version 变化带来的 both-modified。可作为 P2 顺手项，不作为方案 |

### 4.2 缺陷 2：三处，按"谁的锅谁修"

#### ① 清单侧（跨仓，P0-blocking）——让聚合结果**不需要人点** 就能落到 main

两条路，按成本排序，**任选一条即可，建议先用 (a) 验证再决定是否上 (b)**：

- **(a) 先把 `AGGREGATE_PAT` 修好**（纯运维，无代码）：确认它是**管理员身份**、含 `Contents: Read and write`、且对 `Manager-Workshop` 有权限。验证方式（可机械判定）：手动合并 #47 之后再触发一次聚合，看下一次 `git log` 是 `github-actions[bot]` **直接提交**（而不是 `Merge pull request #NN from .../chore/index-...`）。
- **(b) 给 ruleset 加**路径条件**（更稳，不依赖长期 PAT）**：把「Require a pull request」规则限制到 `plugins/**`（+ 其它需审的路径），把 `index.json` / `by-app/**` 放行 → `GITHUB_TOKEN` 就能直推，`aggregate.yml` 的第 ② 支直接成功，再没有 `chore(index):` PR。
  **待确认**：ruleset 的 pull_request 规则是否支持 file path 条件（本卡取证手段只到 API，无法改设置验证）→ §8 列为待确认项，由维护者在网页上确认；不支持则回落到 (a)。

#### ② 面板自更新（本仓，P0）

- `src-tauri/src/workshop.rs`
  - `PANEL_CHECK_TTL_SECS`: `24 * 3600` → `6 * 3600`，并把那句"最多两天查一次"的过期注释改成与常量一致；
  - 加 in-flight 互斥：`static PANEL_UPDATE_BUSY: AtomicBool`，进入时 `compare_exchange`，已在跑就立刻返回 `{checked:false}`（保证多调用者安全，见 §1.1）；
  - `PanelUpdateOutcome` 语义不变（不改命令签名，避开 S5）。
- `src/lib/useWorkshopPanel.ts` 新增 `useWorkshopPanelAutoUpdate()`：首次 **60s**，之后每 **1h** 调一次 `ipc.workshopPanelAutoupdate()`；成功且 `updated` 时 `dispatchEvent("workshop-panel-changed")` + toast（复用 `toast.pluginCenterUpdated`）。
- `src/components/PanelHost.tsx` 里挂这个 hook（`PanelHost` 在 `src/App.tsx:1114` 常驻，不动 LB 文件）。
- **不改** `src/App.tsx`（LB-08）：那处 12s 单次调用留着无害，后端 TTL + in-flight 互斥保证不会重复下载。

#### ③ 清单陈旧**可见**（本仓，P1）

- `src/workshop/App.tsx`：`Cache` 增加 `generatedAt: number | null`（由 `parseWorkshopIndexStrict` 已返回的 `generatedAt` 转 ms）；`persistedCache()` / `savePersistedCache()` 一起存（向后兼容：老缓存没有该字段 → `null`）。
- 「更新于」改为显示**清单生成时间**：`ago(generatedAt ?? fetchedAt)`；`generatedAt` 缺失才回落 `fetchedAt`（老数据不报错、不白屏）。
  ⚠️ **只改调用点，不动 `ago()` 函数体**：`tests/workshopFreshness.test.ts:104` 对 `if (secs < 45) return panelT(locale, "updatedJustNow")` 这行有逐字断言。测试是防线，不是要顺手改的东西。
- 附加：`generatedAt` 超过 30 分钟时，标签后加一句短的「（上游还没重算）」，把 R2 从"看不见"变成"看得见"。新增 1 个 i18n 键。

#### ④ 版本落点（本仓，P0）—— 让"发布面板"不再靠手抄 sha

- 新增 `tools/panel-meta.mjs`（纯函数，可被单测 import）：
  ```ts
  export function buildMeta({ version, zipBytes, current }) // → { ok, meta?, reason? }
  ```
  规则：`version` 必须匹配 `^\d+\.\d+\.\d+$`；必须**严格大于** `current.version`（`current` 取 registry 现有 meta）；`sha256` / `size` 由 `zipBytes` **现算**，不接受外部传值。
- `tools/build-workshop-panel.mjs`：加 `--version X.Y.Z`（缺省则读 `--meta-in <path>`），构建后写 `<out>/panel-fm-meta.json`；再加**安全红线自检**：扫 `workshop.html` 与全部 chunk 的文本，命中 `ghp_|github_pat_|gho_|ghu_|ghs_` 直接 `exit 1`（令牌绝不许进面板产物）。
- `tests/workshopPanelMeta.test.ts`：三条断言 —— sha 与字节一一对应；版本非递增被拒；命中令牌字样被拒。

---

## 5. 文件级任务分解（按依赖排序）

| ID | 任务 | 源文件 | 依赖 | 优先级 |
|---|---|---|---|---|
| **T01** | **取证与设计**（本文档）：根因、方案评估、分解、发布步骤 | 仅本卡（`docs/agents/cards/…`） | — | P0（已产出） |
| **T02** | **上传链路：去掉静默回退 + fork 落后可恢复**。① `syncFork()` 结构化返回；② 删回落旧树；③ 无变更前置预判；④ PR `mergeable_state` 自查；⑤ Dialog 引导步 + 轮询续跑；⑥ 5 个 i18n 键 ×9 语言；⑦ 新增 `tests/workshopUploadFork.test.ts`（覆盖 `current/merge-upstream/force/behind/diverged` 五态与"no-change 不建分支"） | `src/workshop/upload.ts`, `src/workshop/UploadDialog.tsx`, `src/workshop/i18n.ts`, `tests/workshopUploadFork.test.ts`(新) | T01 | **P0** |
| **T03** | **面板新鲜度 + 自更新节奏**。① `Cache.generatedAt` 落盘与上屏；② 30 分钟陈旧提示；③ TTL 24h→6h + in-flight 互斥；④ `useWorkshopPanelAutoUpdate` + PanelHost 挂载；⑤ 1 个 i18n 键；⑥ 补 `tests/workshopFreshness.test.ts` 断言（`generatedAt` 优先于 `fetchedAt`） | `src/workshop/App.tsx`, `src/lib/useWorkshopPanel.ts`, `src/components/PanelHost.tsx`, `src-tauri/src/workshop.rs`, `src/workshop/i18n.ts`, `tests/workshopFreshness.test.ts` | T01 | **P0** |
| **T04** | **面板发布工具链**。① `tools/panel-meta.mjs` 纯函数；② build 脚本 `--version` + 写 meta + 版本递增闸门 + 令牌自检；③ `tests/workshopPanelMeta.test.ts` | `tools/build-workshop-panel.mjs`, `tools/panel-meta.mjs`(新), `tests/workshopPanelMeta.test.ts`(新) | T01 | **P0** |
| **T05** | **跨仓收口 + 面板 1.4.7 发布**（**本仓零代码改动**，只做操作与验证）。① 修 `AGGREGATE_PAT` 或 ruleset 路径条件 → 验证 #47 之后聚合能直推 main；②（P1）`apply-upload.yml` 落地重建方案（T02 的零点击版）；③ 按 §6 发 1.4.7；④ 端到端验收 | `Manager-Workshop`（另一仓）+ release v1 资产 | T02, T03, T04 | **P0**（①②为 P1） |

**依赖图**

```mermaid
graph LR
  T01[ T01 取证与设计 ] --> T02[ T02 上传链路 P0 ]
  T01 --> T03[ T03 面板新鲜度/自更新 P0 ]
  T01 --> T04[ T04 发布工具链 P0 ]
  T02 --> T05[ T05 跨仓收口 + 1.4.7 发布 ]
  T03 --> T05
  T04 --> T05
```

**建议执行顺序**：T02 → T04 → T03 → T05。
理由：T04 必须在 T05 之前（没有 meta 就没法发布）；T03 独立可并行，但它的验收依赖 T05 的清单侧修复才能看到"6 小时内自动装上"的真实效果。

**合并提交纪律**：T02 / T03 / T04 各自成批提交，每批单独跑一次 `triage.sh` 并贴留痕 —— 混成一个大 diff 会把 T02 从 fast 拖进 slow（S3/S7）。

---

## 6. 面板版本发布步骤（1.4.5 → **1.4.7**）

> **为什么是 1.4.7 而不是 1.4.6**：1.4.6 曾真实发布过（`4199545`，174,070 B / `3b1b3b73…`），随后被换回 1.4.5（`a776b42`）。当时装上的机器 `prefs.workshopPanelVersion = "1.4.6"`，而客户端只装 `remote > local`（`src-tauri/src/workshop.rs:720-727`）→ **用 1.4.6 会让这批机器永远收不到更新，也不会降级**。版本号必须 > 所有历史发布过的最大值。

1. `source "E:/…/toolchain/env.sh"`；`pnpm install --frozen-lockfile`（如未装）；`pnpm build` → 必须看到 `✓ built in …`。
2. `node tools/build-workshop-panel.mjs --version 1.4.7 --meta-in <当前线上 meta 的副本>` →
   产出 `panel-fm.zip` 与 `panel-fm-meta.json`；脚本打印 `体积 / sha256 / 内部结构`，并**拒绝**非递增版本、拒绝产物含令牌字样。
3. **先传 zip，再传 meta**（顺序不能反：`sync-panel-meta.yml` 会用 meta 里的 sha 校验 zip；反了会出现"zip 新、meta 旧"把客户端的 sha256 硬门槛判红 → 用户点「下载插件中心面板」直接失败）。
   `gh release upload v1 panel-fm.zip --clobber` → `gh release upload v1 panel-fm-meta.json --clobber`。
4. 在 `Manager-Workshop` 提交仓库根 `panel-fm-meta.json`，内容与刚上传的资产**逐字节相同**，提交信息里写清 `版本 / 体积 / sha256`（这是"仓库内唯一真源"，也是让 1.4.1 那种漂移不再发生的落点）。
5. **核对（三处必须一致）**：
   - 本机 `sha256sum panel-fm.zip` == meta 里的 `sha256` == 按客户端路径下载回来的资产实算 sha；
   - `curl --ssl-no-revoke -L https://github.com/706972745/Manager-Workshop/releases/download/v1/panel-fm-meta.json` 的 `version` == `1.4.7`、`size` == zip 实际字节；
   - 仓库根 `panel-fm-meta.json` 与上面两份一致。
6. 本机验收：把 `prefs.panelUpdateCheckedAt` 清掉（或等 6h）→ 重启 → 12s/60s 内应自动装 1.4.7，`prefs.workshopPanelVersion` 变 `1.4.7`，面板窗口被关掉重开（`workshop.rs:741-746`）后界面确实是新版；`diag.log` 出现 `[workshop] 面板已自动更新：v1.4.5 → 1.4.7`。
7. 若某台机器停在 1.4.6（历史产物）：1.4.7 > 1.4.6 → 一次正常升级即可，无需人工干预。**不要去改客户端的版本比较去"允许降级"**。

---

## 7. 判级留痕（工程师收工前填原始输出）

预判（架构侧，非证据）：

| 批次 | 预判 | 理由 |
|---|---|---|
| T02 | **预判 fast → 实测 slow（S7 规模 5 文件/1279 行）** | 预判依据：4 文件（含 1 新增测试），只落在 `src/workshop` 一个模块桶 → 不命中 S3；不碰 `package.json`/`Cargo.toml`（S4）、不改命令签名/DTO（S5）、不碰权限/迁移字样（S6）、规模 < 10 文件且 < 500 行（S7）。**估错点见下方归因** |
| T03+T04 | **slow** | S3 命中：`src/workshop` + `src/lib` + `src/components` + `src-tauri/src` + `tools` 五桶且同时含 `src/*` 与 `src-tauri/*`；S5 需自查（`workshop.rs` 的 `#[tauri::command]` 签名一行不动才算没命中） |

> **T02 预判失败的归因（留给下次估算用）**：`scripts/triage.sh` 的 S7 按**工作区账面体积**计 —— 未跟踪的**新增测试全文**（289 行）与**未跟踪的任务卡全文**（412 行）都计入规模，而卡片做 fast/slow 预判时习惯只数"代码改动行"。**结论：凡是"新写一个 fake-fetch 八态测试 + 同时改卡"的任务，一律按 slow 预算，不要按代码行数估。** 细节算术见 §7.1。

```text
$ bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md
判级：fast（未命中 S1–S12；diff 1 文件/406 行；base=HEAD；rules=S-1.3）
  - 注：S8=否（任务卡声明，未触发顶格重试）
```

> ⚠️ 上面这条是**只有本卡落盘时**的判级（diff = 任务卡自己），只能证明"卡本身没越界"，**不能**当 T02–T04 的判级结论。T02/T03/T04 每批代码提交后必须**各跑一次**并原样贴回本节的表格下方。

```text
$ bash scripts/check-scope.sh docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md --base HEAD
[check-scope] 通过：1 个改动文件全部在写入范围内
EXIT 0
```

补充口径（避免下轮再吵）：

- **S6 的坑**：`src/workshop/upload.ts` 里本来就有 `export const PERMS`（:44）。S6 只扫**新增行内容**，所以 T02 **不许**在新增行/注释里出现 `PERMS`、`perm_for`、`data_root(`、`migrate_`、`state.corrupt` 字样 —— 否则会被判成"碰权限表"直接 slow。写注释时用「权限白名单常量」这类描述，别抄标识符。
- **slow ⇒ spec 前置**：按 `AGENTS.md` 门禁表，slow lane ① 是 `bash scripts/check-spec.sh --spec <spec.md>`（9 字段 + 人签 + 承重墙对账）。若 T03+T04 判为 slow，开工前必须先落 `.spec/workshop-freshness/spec.md` 并取得人签，否则不能动手。

### 7.1 T02 实测判级与门禁原始输出（2026-11-28，工程师）

> 测量时刻：**仅代码改动**（`src/workshop/upload.ts`、`UploadDialog.tsx`、`i18n.ts` + 新增 `tests/workshopUploadFork.test.ts` + 本任务卡），三个留痕文档（`CHANGELOG-agent.md` / `STATE.md` / `docs/agents/rules/github-upload.md`）**尚未改动**。

```text
$ bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md
判级：slow（命中 S7 规模 5 文件/1279 行；base=HEAD；rules=S-1.3）
  - S7 规模 5 文件/1279 行
  - 注：S8=否（任务卡声明，未触发顶格重试）
  - 规模统计：5 文件/1279 行（阈值 >10 文件或 >500 行）
```

**与本节预判不符**（预判 fast，理由「规模 < 10 文件且 < 500 行」）。1279 行的拆解（`git diff --numstat --diff-filter=ACMRD HEAD` + 未跟踪文件的 `wc -l`）：

```text
257  82  src/workshop/upload.ts          → 339
190   4  src/workshop/UploadDialog.tsx   → 194
 45   0  src/workshop/i18n.ts            →  45
                代码改动小计            = 492 行（≤ 500）

289  tests/workshopUploadFork.test.ts    （未跟踪，全文计入）
412  docs/agents/cards/2026-11-28-…-refresh.md（未跟踪，全文计入）
```

结论：**越过阈值的是「新增测试 289 + 未跟踪的任务卡 412」，不是代码失控**。卡片把 fast 上限定成 <500 行时按 4 文件估，低估了三件事：5 个 i18n 键 ×9 语言 = 45 行、一个覆盖八态的 fake-fetch 测试 ≈ 290 行、Dialog 的引导条与自动续跑接线 ≈ 190 行。
**拆卡也降不下来**：测试 289 + `upload.ts` 339 已 ≥ 500（S7 按工作区整体计，不按提交分批）。
⇒ **2026-11-28 已裁定：T02 走 slow lane**（主理人与用户确认；`slow（命中 S7 规模 5 文件/1279 行）` 原样留痕）。S7 是**账面规模**，拆 commit 只是把事实切碎、不改变实际风险，故**不拆 commit、不做假拆**；spec 由架构补、人签由主理人取，取到之前不开 T03/T04（它们同属这张 spec）。

```text
$ pnpm i18n:check
（略去逐语言明细，末行）
OK

$ pnpm build
…
dist/assets/main-BWIrWe79.js                                      1,331.00 kB │ gzip:  393.39 kB
✓ built in 7.25s

$ pnpm test
1..537
# tests 537
# suites 0
# pass 536
# fail 0
# cancelled 0
# skipped 1
# todo 0
# duration_ms 4847.4267

$ node tools/check-silent-paths.mjs src-tauri/windows/installer.nsi
安装器静默路径检查 —— src-tauri/windows/installer.nsi
扫描：1079 行 · MessageBox 3 处 · /S 区段内 Abort/Quit 9 处 · 预处理嵌套深度残留 0
[WARN] 行 312（Function ZfmDirLeave） MessageBox 位于 Function（/S 下页面回调不执行，仅影响 GUI 路径）…
[WARN] 行 518（Function .onInit） Abort 前 5 行没有 SetErrorLevel …（位于 !if 预处理块内）
结果：FAIL 0 · WARN 2 · PASS
（两条 WARN 均为存量，本次未改 installer.nsi）

$ node tools/route-c.mjs --assert-on
on

$ node scripts/check-deps.mjs --base HEAD
[check-deps] 比较基线：HEAD
[check-deps] 无依赖清单/锁文件变化
PASS

$ node scripts/check-silent-errors.mjs --base HEAD
[check-silent-errors] 比较基线：HEAD
[check-silent-errors] 未跟踪新文件：0 个（按全文新增行判定）
存量未判定（本门禁只判新增行，存量清理需另开含源码范围的任务卡）
PASS

$ bash scripts/check-scope.sh docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md --base HEAD
[check-scope] 提示：写入范围内的文件当前不存在（可能是「允许新增」以外的笔误）：tools/panel-meta.mjs
[check-scope] 提示：写入范围内的文件当前不存在（可能是「允许新增」以外的笔误）：tests/workshopPanelMeta.test.ts
[check-scope] 通过：5 个改动文件全部在写入范围内
EXIT 0
```

**验收断言（原样）**

```text
$ grep -n "PR 可能冲突" src/workshop/upload.ts
（无输出，EXIT 1 —— §9 第 1 项达成）

$ grep -c '"uploadForkBehind"\|"uploadForkBehindHint"\|"uploadForkOpen"\|"uploadForkSynced"\|"uploadConflict"' src/workshop/i18n.ts
45        （5 键 × 9 语言）
```

**Revert 验证（行为级，不是"删导出"级别的假红）**

把两处实现临时还原成 1.4.6 行为 —— ①`if (!synced.ok) throw` 改成「失败就拿上游 sha/tree 继续」（即静默回落）；②删掉 `tree.sha === upstreamTree` 的无变更预判：

```text
$ node --test tests/workshopUploadFork.test.ts
ok 1 - current：fork 已对齐 → 一个同步写请求都不发，正常开 PR
ok 2 - merge-upstream：官方同步成功 → how=merge-upstream，不再 PATCH
ok 3 - force：官方同步被拒（422）→ PATCH ref 成功即 force，照常开 PR
not ok 4 - behind：同步被 GitHub 拒绝 → ForkBehindError，且不建 blob / 分支 / PR
  error: 'Missing expected rejection.'
not ok 5 - diverged：fork 有独有提交（409）且 force 也被拒 → reason=diverged
  error: 'Missing expected rejection.'
not ok 6 - no-change：新 tree 与上游树相同 → 建分支之前就报 uploadErrNoChange
  error: 'Missing expected rejection.'
ok 7 - conflict：PR 开了但 mergeable_state=dirty → UploadConflictError，且不删分支
ok 8 - mergeable_state 一直是 null（异步没算完）→ 不报错、不误报冲突
# tests 8 / pass 5 / fail 3
$ cp 备份 → 源码还原
$ node --test tests/workshopUploadFork.test.ts
# tests 8 / pass 8 / fail 0
```

**未跑 G4/G5**：本次**未改 Rust**（`src-tauri/**` 一个字节未动），故未跑 `cargo check --locked --all-targets` / `cargo test --lib`。

**已知偏离（如实留痕）**

1. **判级 slow ≠ 预判 fast**，理由与算术见上；**2026-11-28 已裁定：T02 按 slow 记账**（主理人与用户确认；不拆 commit、不做假拆，spec 由架构补）。
2. ~~**`check-scope` 的三个留痕文件不在「写入范围」**~~ → **2026-11-28 已闭合（主理人裁定补卡）**：三条路径已补进 §0「写入范围」，卡末留修订记录。
   下面的 EXIT 1 是**修订前的测量**（保留作证据，不要拿它当现状）：

```text
### 修订前的测量（写入范围未补，属已声明偏离）
$ bash scripts/check-scope.sh docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md --base HEAD
[check-scope] 范围内：5 个文件；范围外：3 个文件
[check-scope] 越界文件清单：
[check-scope]   ✗ CHANGELOG-agent.md
[check-scope]   ✗ STATE.md
[check-scope]   ✗ docs/agents/rules/github-upload.md
[check-scope] 结论：任务整体打回（手册第四部分 ③：出现范围外文件 → 整个任务打回，不解释）
EXIT 1
```

```text
### 修订后的测量（写入范围已补 3 条；2026-11-28 实测）

# ① 整个 T02 改动集（8 文件）对照新范围 —— 这才是关键证据
$ bash scripts/check-scope.sh docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md --base a776b42
[check-scope] 提示：写入范围内的文件当前不存在（可能是「允许新增」以外的笔误）：tools/panel-meta.mjs
[check-scope] 提示：写入范围内的文件当前不存在（可能是「允许新增」以外的笔误）：tests/workshopPanelMeta.test.ts
[check-scope] 通过：8 个改动文件全部在写入范围内
EXIT 0

# ② 默认口径（--base HEAD）
#    T02 代码已提交为 94418db，此刻工作区只剩本次「补卡」这一处改动，
#    所以这条只能证明「补卡动作本身不越界」；证明改动集不越界的是上面 ①。
$ bash scripts/check-scope.sh docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md --base HEAD
[check-scope] 通过：1 个改动文件全部在写入范围内
EXIT 0
```

   两条提示（`tools/panel-meta.mjs` / `tests/workshopPanelMeta.test.ts`）是 T04 的「允许新增」文件尚未创建，属预期噪音，不是越界。
3. **保留了一个组合入口 `forkBase()`**（`ensureFork()` + `syncFork()` 的组合，返回 `ForkSync`）：`tests/workshopDelete.test.ts:91-100` 逐字断言 `async function forkBase` 存在且 `await forkBase(` 只有 1 处。为避免为改动既有断言（本卡硬约束）而保留该入口，同步/对齐逻辑仍只有一份。

### 7.2 架构补件：spec 落地与 check-spec 原始输出（2026-11-28）

slow lane ① 的 spec 已按用户定案落盘：**`.spec/workshop-freshness/spec.md`**（范围 = T02 已落地 + T03/T04 待做；方案 B 与 `AGGREGATE_PAT` 明确排除在外，见该 spec「范围边界」表）。

```text
$ bash scripts/check-spec.sh --spec .spec/workshop-freshness/spec.md --base HEAD
[check-spec] spec：.spec/workshop-freshness/spec.md
[check-spec] 比较基线：HEAD（今天 2026-11-28）
[check-spec] 必填字段：9/9 已填
[check-spec] 过期时间：2026-12-28
[check-spec] 人签：用户（2026-11-28 会话确认："我签，按卡执行"——由主理人转记，待用户过目）
[check-spec] 承重墙路径：17 条（来源 CODEOWNERS，已去 owner 列）
[check-spec] 本次改动文件：2 个；其中触及承重墙：0 条
[check-spec] 通过：spec 五条判定全过（字段齐全 / 未过期 / 人签有效 / 承重墙已声明）
EXIT=0
```

**人签的性质**：这一行是主理人**转记**的用户原话（"我签，按卡执行"），不是代签；spec 里另设「人签的性质（转记，不是代签）」一节写明理由与撤回方式（改这一行 + 重跑 `check-spec.sh`），不得以"已经转记过"为由拒绝改写。

**承重墙 0 命中的依据**（spec 内有全文，这里只留结论）：`CODEOWNERS` 是整路径精确匹配，`src/workshop/App.tsx`（面板独立产物入口）≠ `src/App.tsx`（LB-08，`--qb-radius` 写入点）；`src-tauri/src/workshop.rs` 不在 17 条之内；`tools/`、`tests/`、`src/workshop/`、`src/lib/`、`src/components/` 均不在清单内。

```text
$ bash scripts/check-scope.sh docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md --base HEAD
[check-scope] 通过：2 个改动文件全部在写入范围内
EXIT 0
```

---

### 7.3 T03 / T04 判级与门禁原始输出（2026-11-28，工程师）

> 本批按 slow lane 执行：spec `.spec/workshop-freshness/spec.md` 已落盘、`check-spec.sh` EXIT 0、人签已取（主理人转记用户原话）。
> 两批各自单独跑 triage（先提交 T03、再量 T04），避免混成一个大 diff。

#### T03 面板新鲜度 + 自更新节奏

```text
$ bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md
判级：slow（命中 S3 跨边界 .spec/workshop-freshness + src-tauri/src + src/components；S7 规模 9 文件/790 行；base=HEAD；rules=S-1.3）
  - S3 跨边界 .spec/workshop-freshness + src-tauri/src + src/components
  - S7 规模 9 文件/790 行
  - 注：S8=否（任务卡声明，未触发顶格重试）
  - 规模统计：9 文件/790 行（阈值 >10 文件或 >500 行）
```

与 §7 预判一致（slow：S3 五桶 + S7 规模），**不是新增的坏味道**：`.spec/` 那一条是 spec 本体进 diff 导致的（slow lane 的必然产物）。

```text
$ pnpm i18n:check
OK

$ pnpm build
✓ built in 6.26s

$ pnpm test
# tests 539
# pass 538
# fail 0
# skipped 1

$ cd src-tauri && cargo check --locked --all-targets
    Finished `dev` profile [unoptimized + debuginfo] target(s) in 36.45s
（13 warnings 全为存量：revert_session / client / dirName 之类，本批新增代码 0 warning）

$ cargo test --lib
test result: ok. 336 passed; 0 failed; 16 ignored; 0 measured; 0 filtered out; finished in 1.23s
（基线 336，未下降）

$ node tools/check-silent-paths.mjs src-tauri/windows/installer.nsi
结果：FAIL 0 · WARN 2 · PASS

$ node tools/route-c.mjs --assert-on
on

$ node scripts/check-deps.mjs --base HEAD
[check-deps] 无依赖清单/锁文件变化
PASS

$ node scripts/check-silent-errors.mjs --base HEAD
存量未判定（本门禁只判新增行，存量清理需另开含源码范围的任务卡）
PASS

$ bash scripts/check-doc-freshness.sh
[check-doc-freshness] 通过：检查 90 条路径引用，无失效引用

$ bash scripts/check-scope.sh docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md --base HEAD
[check-scope] 通过：9 个改动文件全部在写入范围内
EXIT 0
```

**T03 关键改动**

1. `src/workshop/App.tsx`：`Cache` 增 `generatedAt: number | null`（解析 `parseWorkshopIndexStrict` 已返回的 `generatedAt` → ms，落盘，命中缓存时一并上屏）；「更新于」改为 `ago(manifestSeconds(generatedAt, fetchedAt), locale)`。
   **顺手修掉一个真 bug**：`ago()` 吃的是**秒**（在线页老口径），而这里传的一直是 `Date.now()` 的**毫秒** → `Math.floor(Date.now()/1000) - 毫秒` 恒为负 → `Math.max(0, …)` 恒 0 → 界面**永远**写「刚刚更新」。这正是 §2.2③ 那条「数据 78 分钟旧，界面写刚刚」的放大器。修法只在**调用点**换单位（`manifestSeconds`），`ago()` 函数体一个字未动（`tests/workshopFreshness.test.ts:104` 的逐字断言仍在）。
2. 陈旧可见：`generatedAt` 超过 30 分钟时在标签后加一句（新增 i18n 键 `updatedStaleHint` ×9 语言）。
3. `src-tauri/src/workshop.rs`：`PANEL_CHECK_TTL_SECS` 24h → **6h**，过期注释改写；新增 `PANEL_UPDATE_BUSY: AtomicBool` + `PanelUpdateGuard`（`Drop` 解锁），抢不到锁直接回 `checked:false` 且不写 `panelUpdateCheckedAt`。`PanelUpdateOutcome` 字段与 `#[tauri::command]` 签名一行未动（不碰 S5）。
4. `src/lib/useWorkshopPanel.ts` 新增 `useWorkshopPanelAutoUpdate()`：首次 60s（避开 `src/App.tsx` 的 12s）、之后每小时；`updated` 时 `dispatchEvent("workshop-panel-changed")` + `toast.success(t("toast.pluginCenterUpdated"))`；失败 `console.warn`（非空 catch，不吞）。
5. `src/components/PanelHost.tsx` 挂这个 hook（`PanelHost` 在 `src/App.tsx` 常驻，**LB-08 一行未动**）。
6. `tests/workshopFreshness.test.ts` 补 2 条断言：`generatedAt` 优先于 `fetchedAt`（并禁止 `ago(fetchedAt, locale)` 这种写法回潮）、陈旧提示与 9 语言齐全。

#### T04 面板发布工具链

```text
$ bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md
判级：fast（未命中 S1–S12；diff 3 文件/329 行；base=HEAD；rules=S-1.3）
  - 注：S8=否（任务卡声明，未触发顶格重试）
```

**与 §7 预判（slow）不同**，原因是记账口径：§7 是按「T03+T04 合并」预估 S3 五桶的，
而两批分开提交后，T04 单独只有 `tools/` + `tests/` 两个桶、329 行，**不命中 S3 也不命中 S7**。
这正是「每批单独跑一次 triage」的收益，不是判级变松。

**同一批的第二次测量（加上三个留痕文档后）—— 如实留痕，别拿第一次当结论**：

```text
$ bash scripts/triage.sh --base HEAD --card …（此时已含 CHANGELOG-agent.md / STATE.md / 本卡 §7.3）
判级：slow（命中 S7 规模 6 文件/508 行；base=HEAD；rules=S-1.3）
  - S7 规模 6 文件/508 行
```

⇒ 留痕文档本身把账面从 329 行推到 **508 行（超阈值 8 行）**。

**官方口径（主理人 2026-11-28 裁定）：T04 取 slow。** 两个数字并排留在这里，别只记一个：

| 测量时刻 | 文件/行 | 判级 |
|---|---|---|
| 只有代码改动（3 个 `tools/`+`tests/` 文件） | 3 文件 / 329 行 | fast |
| 加上三个留痕文档（`CHANGELOG-agent.md` / `STATE.md` / 本卡 §7.3） | 6 文件 / **508 行** | **slow（超阈值 8 行）** |

**归因**：S7 按**账面体积**计，留痕文档也计入 —— 代码本身不碰运行时、仍是 3 个 `tools/`+`tests/` 文件。
取 slow 而不是 fast，是因为 spec 已覆盖这张卡的全部批次且人签在手，此刻把 508 行说成 fast 属于**事后调口径**。
**这条留给下次估级的人看：500 行的阈值有多脆 —— 一份认真的留痕（本卡 §7.3 + CHANGELOG + STATE）就足以把「代码 329 行」的批次推过线。**

```text
$ pnpm i18n:check
OK

$ pnpm build
✓ built in 6.24s

$ pnpm test
# tests 543
# pass 542
# fail 0
# skipped 1

$ bash scripts/check-scope.sh docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md --base HEAD
[check-scope] 通过：3 个改动文件全部在写入范围内
EXIT 0
```

**T04 三条亲跑自测**（`--meta-in` 指向一份 `version=1.4.6` 的基线 —— 1.4.6 是**真发布过又回退**的历史最大值，用它当闸门是最严的口径）：

```text
$ node tools/build-workshop-panel.mjs --version 1.4.6 --meta-in /tmp/fm-meta/current.json
拒绝产出 v1.4.6：版本号必须严格大于线上现有版本（等于也不行，见 panel-meta.mjs 文件头）
EXIT=1

$ node tools/build-workshop-panel.mjs --version 1.0.0 --meta-in /tmp/fm-meta/current.json
拒绝产出 v1.0.0：版本号必须严格大于线上现有版本（等于也不行，见 panel-meta.mjs 文件头）
EXIT=1

$ node tools/build-workshop-panel.mjs --version 1.4.7 --meta-in /tmp/fm-meta/current.json
输出：/tmp/fm-meta/out/panel-fm.zip
体积：177041 字节
sha256：cf37755068f45452860bc244d563059266437f2aa149d030744b51ae4aa5ef7a
meta：/tmp/fm-meta/out/panel-fm-meta.json
  version=1.4.7  size=177041  sha256=cf37755068f45452860bc244d563059266437f2aa149d030744b51ae4aa5ef7a
  版本闸门：必须 > 1.4.6（线上现有）
EXIT=0

$ sha256sum /tmp/fm-meta/out/panel-fm.zip
cf37755068f45452860bc244d563059266437f2aa149d030744b51ae4aa5ef7a  panel-fm.zip   ← 与 meta 逐字相同
$ stat -c %s /tmp/fm-meta/out/panel-fm.zip
177041                                                                                 ← 与 meta.size 相同
```

> 产物落在 `/tmp/fm-meta/`（仓库外），本次**不发布** 1.4.7 —— 发布是 T05 的活，且要先修 `AGGREGATE_PAT`。
> 这里只证明「工具链能拦住错版本、能算出正确 sha」，`177041` 这个数字只对本次构建的 dist 有效。

**T04 关键改动**

1. 新增 `tools/panel-meta.mjs`（纯函数，可被单测直接 import）：`buildMeta({version, zipBytes, current})` 的**函数签名里没有「传 sha 进来」的口子**，`sha256`/`size` 一律由字节现算；版本必须 `X.Y.Z` 且**严格大于** `current.version`（等于也拒 —— 1.4.6 那批机器永远收不到更新）；`current` 缺失一律 `no-current`（fail closed，不猜）。
2. `tools/build-workshop-panel.mjs`：`--version` / `--meta-in`，构建后写 `<out>/panel-fm-meta.json`；**写盘之前**先跑令牌自检（`ghp_|github_pat_|gho_|ghu_|ghs_` 命中即 `exit 1`）；不带 `--version` 时仍只出 zip（老调用方不受影响）。
3. 新增 `tests/workshopPanelMeta.test.ts`（4 条）：sha/size 与字节一一对应（并验证外部传 sha 被忽略）、版本非递增被拒（含 `1.4.6` 等于历史最大值）、令牌字样被拒且**不回显**令牌本身、黑名单不含公开 client_id（`Ov23li…`）。

**跨仓文件已按派单抽到仓库外**：卡 §10 附录 A 的 `apply-upload.yml` 原文（第 620–881 行）→ `E:/Users/87557/文档/wordbuddy/spaces/2026_11_28_11-55-21/apply-upload.yml`，**未进本仓**。
结构校验：`262 行 / 13845 字节`，首行 `name: Apply upload PR (rebuild plugin dir on current main)`；PyYAML `safe_load` 通过（`jobs: ['apply']`；`on:` 被 PyYAML 读成布尔 `True` 是 YAML 1.1 的已知口径，文件本身无问题）。

#### T03+T04 补卡后的范围复核（**主证据：`--base 94418db`**）

> `tests/workshopFreshness.test.ts` 属**卡内部不一致**（§5 的 T03 行早已列它，§0 漏同步），
> 不是「放宽范围」：补 §0 是修一致性，且该文件已在 spec 的「受影响文件」清单里、人签覆盖得到（主理人 2026-11-28 裁定，见卡末「修订 2」）。

```text
$ bash scripts/check-scope.sh docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md --base 94418db
[check-scope] 通过：13 个改动文件全部在写入范围内
EXIT 0
（13 = T03 的 9 个 + T04 的 6 个，去重后 13；逐条都落在 §0「写入范围」或「允许新增」里）

$ bash scripts/check-scope.sh docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md --base HEAD
[check-scope] 通过：1 个改动文件全部在写入范围内
EXIT 0
（`--base HEAD` 只能证明**工作区**不越界：T03 / T04 已分别提交为 0ece5ad / fa1cc0e，
  证明整个改动集不越界的是上面那条 `--base 94418db`。）
```

### 7.4 返修批（QA 对抗回归后，2026-11-28）：R1–R4

> QA 结论「基本通过 + 2 处可疑 + 1 处覆盖缺口」，主理人拆成 5 条返修。仍然**只改本仓、不碰 T05**；新增注释避开 S6 字样；未改任何既有断言。

| # | 问题 | 修法 | 落点 |
|---|---|---|---|
| **R1**（真缺陷） | 上传可被连点双发 PR：`submit` 只有 `busy`（state，下一帧才生效），自动续跑 effect 也直接 `void submit()` → 并发时 `POST /pulls` 两次、`POST /git/refs` 两次 | 新增**同步**闸门 `createUploadGate()`；`submit` 入口 `if (!gate.enter()) return;`，出口在 `finally` 里 `gate.leave()` | `src/workshop/upload.ts:324-345`、`UploadDialog.tsx:720 / 739 / 812` |
| **R2**（覆盖缺口） | `PANEL_UPDATE_BUSY` 逻辑对但**零测试**（`cargo test --lib` 一直 336） | 抽出 `acquire_panel_update()`，补 2 条锁测试（互斥 / `Drop` 解锁） | `src-tauri/src/workshop.rs:678`、测试 `:2712` `:2729` |
| **R3**（会反噬发版） | `--meta-in` 指旧基线时低版本可过闸：基线 1.4.1 + `--version 1.4.2` → 发出去是**死版本**（装过 1.4.6 的机器只认严格更大） | 加历史最高硬下限 `HIGHEST_PUBLISHED = "1.4.6"`，闸门改 `max(基线, 历史最高)`，拒绝文案点明拦截方与两侧版本；成功日志也改印有效下限 | `tools/panel-meta.mjs:39 / 79`、`build-workshop-panel.mjs` |
| **R4**（补用户原始诉求） | 面板常开时清单不刷新：只有「上传弹窗 + 有 pending」才 15s 轮询，其余时候必须手点刷新 | 加**仅 `visible` 时**生效的 5 分钟兜底刷新；有更密的 pending 轮询则不叠加；已挂错误条时不自动重试 | `src/workshop/App.tsx:77`（常量）、`:731-741`（effect） |
| **R5** | 收尾 | 本小节 + §9 勾选按实测改 | 本卡 |

> **R4 与 spec 的关系**：本项为 **P1 补强**，由主理人 2026-11-28 裁定纳入本批，**不修改 spec 既有 9 条验收**（`.spec/workshop-freshness/spec.md` 文本一字未动）。

```text
$ pnpm i18n:check
OK

$ pnpm build
✓ built in 7.46s

$ pnpm test
1..546
# tests 546
# pass 545
# fail 0
# skipped 1
（543 → 546：R1 两条 + R3 一条；没有任何既有断言被改）

$ cd src-tauri && cargo check --locked --all-targets
CHECK_EXIT=0
    Finished `dev` profile [unoptimized + debuginfo] target(s) in 5.42s

$ cargo test --lib
TEST_EXIT=0
test result: ok. 338 passed; 0 failed; 16 ignored; 0 measured; 0 filtered out; finished in 1.26s
（336 → 338，+2 = R2 的两条锁测试）

$ node tools/check-silent-paths.mjs src-tauri/windows/installer.nsi
结果：FAIL 0 · WARN 2 · PASS

$ node tools/route-c.mjs --assert-on
on

$ node scripts/check-deps.mjs --base HEAD
PASS

$ node scripts/check-silent-errors.mjs --base HEAD
PASS

$ bash scripts/check-doc-freshness.sh
[check-doc-freshness] 通过：检查 92 条路径引用，无失效引用

$ bash scripts/check-spec.sh --spec .spec/workshop-freshness/spec.md
[check-spec] 必填字段：9/9 已填
[check-spec] 过期时间：2026-12-28
[check-spec] 人签：用户（2026-11-28 会话确认："我签，按卡执行"——由主理人转记，待用户过目）
[check-spec] 本次改动文件：8 个；其中触及承重墙：0 条
[check-spec] 通过：spec 五条判定全过（字段齐全 / 未过期 / 人签有效 / 承重墙已声明）

# 测量 1：只算代码改动（返修落完、留痕还没写）
$ bash scripts/check-scope.sh docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md --base a6b03a2
[check-scope] 通过：8 个改动文件全部在写入范围内
EXIT 0

$ bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md
判级：slow（命中 S3 跨边界 src-tauri/src + src/workshop + tools；base=HEAD；rules=S-1.3）
  - S3 跨边界 src-tauri/src + src/workshop + tools
  - 规模统计：8 文件/300 行（阈值 >10 文件或 >500 行）

# 测量 2：最终状态（含本节 + §9 + CHANGELOG + STATE 留痕）—— 以这条为准
$ bash scripts/check-scope.sh docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md --base a6b03a2
[check-scope] 通过：11 个改动文件全部在写入范围内
EXIT 0

$ bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md
判级：slow（命中 S3 跨边界 src-tauri/src + src/workshop + tools；S7 规模 11 文件/460 行；base=HEAD；rules=S-1.3）
  - S3 跨边界 src-tauri/src + src/workshop + tools
  - S7 规模 11 文件/460 行
  - 规模统计：11 文件/460 行（阈值 >10 文件或 >500 行）
```

（返修批跨 `src-tauri/src` + `src/workshop` + `tools` 三个桶，S3 必然命中 —— 与 T03 同因，属 slow lane 的既定形态。留痕文档把文件数从 8 推到 11，越过「>10 文件」那条线，与 §7.3 里 T04 的情形同源。）

**R3 的 CLI 复测（文案改过，故重跑而不是沿用 §7.3 那三条）**

```text
# ① QA 报的"死版本"：旧基线 1.4.1 + 1.4.2 —— 现在被历史最高挡住
$ node tools/build-workshop-panel.mjs --version 1.4.2 --meta-in <基线 1.4.1>
拒绝产出 v1.4.2：版本号必须严格大于有效下限（基线 与 历史最高已发布版本 取较大者）
  本次 1.4.2 必须严格大于 1.4.6（拦截方：历史最高已发布版本；基线 1.4.1／历史最高 1.4.6）
EXIT=1

# ② 同一份旧基线下 1.4.7 照常成功，且日志印的是**有效下限**（不是基线）
$ node tools/build-workshop-panel.mjs --version 1.4.7 --meta-in <基线 1.4.1>
  version=1.4.7  size=177169  sha256=b2b0e26090d009678ecbe48d13bbb11847ff7a3b549aaeecc7121b864a764951
  版本闸门：> 1.4.6（历史最高已发布版本）
EXIT=0

# ③ 基线已是最新（1.4.6）时，等于也拒
$ node tools/build-workshop-panel.mjs --version 1.4.6 --meta-in <基线 1.4.6>
拒绝产出 v1.4.6：版本号必须严格大于有效下限（…）
  本次 1.4.6 必须严格大于 1.4.6（拦截方：--meta-in 基线；基线 1.4.6／历史最高 1.4.6）
EXIT=1
```

**R1 的行为证据**（同一份 fake fetch，跑两遍）

```text
有闸门：Promise.all([once(), once()]) → POST /pulls 1 次、POST /git/refs 1 次、其中一个返回 null
无闸门：Promise.all([upload(), upload()]) → POST /pulls 2 次   ← 缺陷的形状，证明闸门不是装饰
```

**R2 的两条测试**：`panel_update_lock_excludes_second_caller`（第二次 `acquire_panel_update()` 返回 `None`）
与 `panel_update_guard_releases_on_drop`（作用域结束即解锁、可再次抢到）。两条共用同一个全局标志位，
用 `static PANEL_LOCK_TEST: Mutex<()>` 串行，避免 `cargo test` 多线程下自相打架。
「不改写 `panelUpdateCheckedAt`」由**代码顺序**保证：`acquire_panel_update()` 的早返回在所有 `set_prefs` 之前。

**R4 会不会带来新抖动**：结论是**不会打架，但有两个已知小代价**。
① 与 pending 轮询**互斥**（同一条 `uploadOpen && pendingSubs > 0` 条件，谁满足谁跑），不会叠加成两条定时器；
② 代价一：用户关掉上传弹窗的瞬间，兜底定时器重新计时（5 分钟后才第一次跑），可接受；
③ 代价二：每次自动刷新会走 `load(true)`、短暂把刷新按钮转起来（`loading` 状态），每 5 分钟一次、持续约百毫秒 —— 有意不加遮掩，因为「它在后台拉数据」本来就该有反馈；
④ 断网时**不自动重试**（`error !== null` 就跳过这一拍），否则每 5 分钟弹一条红条只是噪音；用户点刷新或重开面板仍会立刻重试。

### 7.5 返修批 R6（QA 第二轮）+ 发布前最终构建（2026-11-28）

> QA 第二轮全绿；主理人补一条**不接受带上线**的项：兜底刷新会被一次断网永久打死。

**R6 · 兜底刷新不许被一次断网永久打死**

| 项 | 内容 |
|---|---|
| 问题 | 原 tick 写的是 `if (error !== null) return;`，而 `error` 只有 `load` 开头的 `setError(null)` 能清 → 失败一次之后 tick 永远进不去 `load`，错误永远清不掉，**5 分钟兜底永久停摆**（直到用户手点刷新或重开面板）。与用户原话「面板不会自动更新最新插件信息」直接冲突 |
| 修法 | 记**失败时刻**而不是记布尔：`const lastFailAt = useRef(0)`；`load` 失败时 `= Date.now()`、成功时 `= 0`；tick 改走纯函数 `shouldAutoRefresh(now, lastFailAt, hasError)` —— 退避期内跳过（不刷噪音），**超过 15 分钟必须再试一次**（`load` 开头清错误，成功即自愈） |
| 落点 | `src/workshop/refreshBackoff.ts:18`（`REFRESH_BACKOFF_MS = 15 * 60_000`）、`:29`（`shouldAutoRefresh`）、`src/workshop/App.tsx:417 / 468 / 472 / 754` |
| 为什么要新建一个文件 | `App.tsx` 是 `.tsx`，`node --test` 里 import 不了（JSX 不剥类型），而这段 if 正是「会不会永久停摆」的唯一开关 → 抽成零依赖纯函数才能有机械断言。**已按主理人给的出口补卡**：`src/workshop/refreshBackoff.ts` 补进 §0「允许新增」，见卡末「修订 3」 |
| 新增测试 | `tests/workshopFreshness.test.ts:165`（六种输入：首拍跳过 / 14 分钟仍跳过 / 15 分钟必须重试 / 无错误照常 / 成功后清零 / 无时间戳保守跳过）、`:183`（App 真的接上了退避，且**禁止**回到 `if (error !== null) return;`） |

```text
$ pnpm test
# tests 548
# pass 547
# fail 0
# skipped 1
（546 → 548：R6 两条）

$ cargo test --lib
TEST_EXIT=0
test result: ok. 338 passed; 0 failed; 16 ignored; 0 measured; 0 filtered out; finished in 1.27s
（R6 只动前端，338 未变 —— 确认没有连带）

$ pnpm build
✓ built in 7.08s

$ node scripts/check-silent-errors.mjs --base HEAD
PASS

$ node scripts/check-deps.mjs --base HEAD
PASS

$ bash scripts/check-doc-freshness.sh
[check-doc-freshness] 通过：检查 92 条路径引用，无失效引用

# 测量 1：只算代码（4 文件/105 行）
$ bash scripts/check-scope.sh docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md --base 74b47a2
[check-scope] 通过：4 个改动文件全部在写入范围内
EXIT 0

$ bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md
判级：fast（未命中 S1–S12；diff 4 文件/105 行；base=HEAD；rules=S-1.3）

# 测量 2：最终状态（含本节 + §9 + CHANGELOG + STATE 留痕）—— 以这条为准
$ bash scripts/check-scope.sh docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md --base 74b47a2
[check-scope] 通过：6 个改动文件全部在写入范围内
EXIT 0

$ bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md
判级：fast（未命中 S1–S12；diff 6 文件/220 行；base=HEAD；rules=S-1.3）
```

**发布前最终构建（R4/R6 都改了 App.tsx，上一版 sha 作废）**

```text
$ node tools/build-workshop-panel.mjs --version 1.4.7 --meta-in <线上 1.4.5 资产的副本>
体积：177231 字节
sha256：e022163099e178357c9719edc27ca1f6167662f654c35cb0ada9255c9842326e
内部结构：
  workshop.html（2675 字节）
  assets/modulepreload-polyfill-B5Qt9EMX.js（711 字节）
  assets/springs--t91Wian.js（328315 字节）
  assets/springs-DwrBdJhz.css（852 字节）
  assets/workshop-B1XwUcSU.css（25859 字节）
  assets/workshop-D678hFNx.js（206821 字节）
meta：…\软件迭代\_tmp\workshop-panel-out\panel-fm-meta.json
  version=1.4.7  size=177231  sha256=e022163099e178357c9719edc27ca1f6167662f654c35cb0ada9255c9842326e
  版本闸门：> 1.4.6（历史最高已发布版本）
EXIT=0

$ sha256sum panel-fm.zip
e022163099e178357c9719edc27ca1f6167662f654c35cb0ada9255c9842326e *panel-fm.zip   ← 与 meta 逐字相同

$ stat -c %s panel-fm.zip
177231                                                                                ← 与 meta.size 相同

# 令牌自检（构建脚本写盘前已跑一遍并放行；这里再人工扫一次文本产物）
$ grep -c -E "ghp_|github_pat_|gho_|ghu_|ghs_" workshop.html assets/workshop-D678hFNx.js assets/workshop-B1XwUcSU.css assets/springs--t91Wian.js
workshop.html:0        assets/workshop-D678hFNx.js:0
assets/workshop-B1XwUcSU.css:0   assets/springs--t91Wian.js:0        ← 零命中
```

`panel-fm-meta.json` 全文（207 字节，逐字如下）：

```json
{
  "version": "1.4.7",
  "sha256": "e022163099e178357c9719edc27ca1f6167662f654c35cb0ada9255c9842326e",
  "size": 177231
}
```

**未发布的声明**：产物落在仓库外 `E:\Users\87557\文档\wordbuddy\软件迭代\_tmp\workshop-panel-out\`，**没有上传任何 release 资产、没有动 registry 仓、没有改 `HIGHEST_PUBLISHED`**（抬到 1.4.7 是发版成功之后的事）。这台机器没有 `gh`，发布由用户在自己终端按 §6 顺序执行：**先传 zip、再传 meta**。

---

## 8. 风险与待确认项

| # | 项 | 性质 | 处置 |
|---|---|---|---|
| 1 | `AGGREGATE_PAT` 是否有效、是否 admin 身份 | **阻塞 T05①**，不可由代码判定 | 维护者在 Settings→Secrets 与 ruleset 页面确认；验证法见 §4.2①(a) |
| 2 | ruleset 的 pull_request 规则是否支持 file path 条件 | 待确认（本卡取证手段只到 API） | 不支持则回落到 §4.2①(a) |
| 3 | 方案 A 的"每轮点一次 Sync fork"体验 | 已知残留代价 | 方案 B 落地后可去掉；在此之前是**可用**与**不可用**的差别，接受 |
| 4 | `mergeable_state` 是异步计算的，首次 GET 可能为 `null` | 已知 | 轮询 3 次 × 1.5s；仍为 null 时**不报错**（宁可不提示，也不误报冲突） |
| 5 | fork 上历史遗留的 `upload/*` 分支 | 卫生问题 | T02 里在失败路径 `DELETE /git/refs/heads/<branch>`；历史遗留由维护者手工清（不影响功能） |
| 6 | 6h TTL 对 GitHub 匿名限流（60/h/IP）的影响 | 低 | meta 只有 1 个请求，4 次/天，可忽略 |
| 7 | 面板产物不得含令牌（安全红线） | P0 | T04 的构建自检 + 人工 `grep` 双保险；注意内置的 `GITHUB_CLIENT_ID`(`Ov23li…`) 是公开 client_id，不是令牌，**不要**把它加进自检黑名单（会造成假红） |
| 8 | 清单 `generatedAt` 是 UTC 字符串，面板可能有时区误读 | 低 | 统一 `Date.parse()` 转 ms，显示仍用相对时间（"X 分钟前"），不显示绝对时刻 |
| 9 | 本卡不含任何源码改动 | 事实 | T02–T05 由工程师按卡执行；跨仓部分（T05）需维护者授权，**本仓不得代改 `Manager-Workshop`** |
| 10 | 现有测试里有逐字断言，改动会误伤 | 已知 | `tests/workshopFreshness.test.ts:80-106` 对 `ago()` 那行、下架探测的 `180_000` / `probePluginDir` 写法有精确正则断言；`tests/workshopPanel.test.ts` 只测 i18n 与 `installRequestFor`，与 T03/T04 无耦合。**不许为了让测试变绿而改断言**（那是把防线改掉，`DECISIONS.md`「Done 标准」要求回退后必须变红） |

---

## 9. 收工核对（工程师填）

- [x] T02：`forkBase` 里"回落旧树继续"的代码路径**已删除**（`grep -n "PR 可能冲突" src/workshop/upload.ts` 应为空）→ 实测无输出（EXIT 1）
- [x] T02：`mergeable_state === "dirty"` 有明确文案与出口；`uploadErrNoChange` 在**造分支之前**触发 → `UploadConflictError` + 引导条「再传一次 / 打开 PR」；无变更预判在 `POST /git/refs` 之前
- [x] T02：新增测试覆盖 `current / merge-upstream / force / behind / diverged / no-change` 六态，且**回退后变红** → 实际覆盖八态（+ conflict / mergeable=null）；Revert 后 behind/diverged/no-change 三例红（见 §7.1）
- [x] T03：`grep -rn "generatedAt" src/workshop` 至少 3 处（解析 → 落盘 → 上屏），「更新于」不再用 `fetchedAt` → 实测 **18 处**（全在 `src/workshop/App.tsx`）；调用点是 `ago(manifestSeconds(generatedAt, fetchedAt), locale)`，`ago(fetchedAt, locale)` 这种写法被测试禁止回潮
- [x] T03：`PANEL_CHECK_TTL_SECS` = `6 * 3600`，注释与常量一致；in-flight 互斥有单测或用 `cargo test --lib` 覆盖 → `workshop.rs:652`；`cargo test --lib` **338 passed**（含 R2 新增的两条锁测试）
- [x] T04：`node tools/build-workshop-panel.mjs --version 1.4.6`（旧值）必须**失败**；`--version 1.0.0` 必须失败；`--version 1.4.7` 成功且 meta.sha == zip 实算 sha → 三条均实测通过（§7.3 + R3 复测 §7.4）：`EXIT=1` / `EXIT=1` / `EXIT=0`，且 `sha256sum panel-fm.zip` 与 `meta.sha256` 逐字相同
- [x] R1：连点/续跑撞车只发一次 → `createUploadGate()`；并发实测 `POST /pulls` 1 次（无闸门对照组 2 次）
- [x] R2：`PANEL_UPDATE_BUSY` 互斥有测试 → `cargo test --lib` 336 → **338**（互斥 + `Drop` 解锁各一条）
- [x] R3：`--meta-in` 旧基线不能放低版本过闸 → `HIGHEST_PUBLISHED = "1.4.6"`；基线 1.4.1 + `1.4.2` 被拒且理由里点明 `1.4.6`
- [x] R4：面板常开时清单自动跟进 → 仅可见时 5 分钟兜底刷新，与 pending 轮询互斥、错误态不自动重试（P1 补强，不改 spec 9 条验收，见 §7.4）
- [x] R6：兜底刷新不被一次断网永久打死 → 按失败时刻退避 15 分钟（`refreshBackoff.ts` + `App.tsx:417/468/472/754`）；新增 2 条测试（首拍跳过 / 过 15 分钟必重试 / 成功清零）；`pnpm test` **548**
- [x] 发布前最终构建：`size=177231`、`sha256=e0221630…2326e`，`sha256sum` 与 meta 逐字相同、令牌零命中（见 §7.5）；**未上传、未改 `HIGHEST_PUBLISHED`**
- [x] 门禁原始输出全部贴回本卡（§7.1；G4/G5 因未改 Rust 未跑，已在该节声明）
- [x] `CHANGELOG-agent.md` 追加一行；`STATE.md` 覆盖为当前状态
- [x] 本次教训进对应规则「陷阱」段：`docs/agents/rules/github-upload.md` §8「已知坑」新增第 7 条（OAuth 令牌缺 `workflow` scope 时 fork 永远无法被程序同步；别再用「对齐 fork」的思路修上传冲突）
- [x] ⚠️ **判级 = slow（已闭合）**：`triage.sh` 判 `slow（S7 规模 5 文件/1279 行）`，与本节 fast 预判不符 —— **已经主理人与用户确认，T02 按 slow lane 记账**，不拆 commit、不做假拆；spec 由架构补、人签由主理人取，取到前不开 T03/T04，详见 §7.1
- [x] ⚠️ **`check-scope` 留痕范围（已闭合）**：`CHANGELOG-agent.md` / `STATE.md` / `docs/agents/rules/github-upload.md` 主理人裁定**补入 §0「写入范围」**，重跑已 `通过` + EXIT 0（原始输出见 §7.1，修订前那次 EXIT 1 保留为「修订前的测量」）
- [x] 取舍留痕（防下一轮被当死代码删掉）：保留 `forkBase()` 只是 `ensureFork()` + `syncFork()` 的**组合入口**（返回 `ForkSync`），对齐逻辑只有 `syncFork()` 一份；保留原因 = `tests/workshopDelete.test.ts:91-100` 逐字断言 `async function forkBase` 存在且 `await forkBase(` 只 1 处，而本卡硬约束禁止为改绿灯去改既有断言（主理人 2026-11-28 同意此取舍）

---

2026-11-28 修订：补入 3 个留痕文件（主理人裁定；初版漏列，导致 check-scope 误判越界）
2026-11-28 修订 2：补入 tests/workshopFreshness.test.ts（卡 §5 T03 行已列、§0 漏同步；主理人裁定，非扩大范围）
2026-11-28 修订 3：补入 src/workshop/refreshBackoff.ts（R6 的退避判定抽成零依赖纯函数，`.tsx` 无法被 `node --test` import；主理人返修单 R6 给出的出口「不在就先补卡并留修订记录 3」）

---

## 10. 附录 A｜方案 B 落地规格：`apply-upload.yml`（跨仓，可直接照抄）

> 用户 2026-11-28 定案：**上传只上方案 B（零点击）**，方案 A（T02，已落地 `94418db`）降级为兜底。本节是 B 的**可实施规格**，落在 `706972745/Manager-Workshop`（**另一仓，本仓不代改**）。
> B 只改"落地侧"，**客户端零改动**：作者仍然按 T02 的流程 fork → 建分支 → 开 PR，唯一区别是 PR 会被这个 workflow 直接落地并关闭，不再需要人点「Merge」。
> 前置依赖：一个**能绕过 ruleset 的管理员 PAT**（与缺陷 2 用的是同一个 secret，见 §11）。

### 10.1 一句话原理（为什么它天生没有冲突）

落地 commit 的 `parent` **就是当下的 main**、`base_tree` **就是当下 main 的树**，插件目录的字节从 PR head 取。这是一次**重放（rebase）**而不是三方合并 —— 作者的 fork 落后 1 天还是 1 个月都不影响结果，`merge-base` 恒等于 base 树，**冲突在数学上不存在**。

同时顺带修掉一个隐藏 bug：客户端在 fork 落后时用 `contents/plugins/<dir>?ref=<fork-sha>` 探测旧目录会 404 → 不删旧目录 → 旧版本多出来的文件残留（`src/workshop/upload.ts` 的覆盖逻辑依赖这次探测）。B 的删除是**在 registry 侧**做的，永远探得到。

### 10.2 完整 YAML

```yaml
name: Apply upload PR (rebuild plugin dir on current main)

# 为什么用 pull_request_target 而不是 pull_request：
#   要在**有 secrets 的** base 仓上下文里跑，且**不 checkout fork 的代码**。
# 安全铁律（违反即等于把仓库交给任何能开 PR 的人）：
#   ① 绝不 checkout ref = head.sha；checkout 只取 base.sha；
#   ② 绝不执行 fork 里的任何脚本/校验器；校验器只用 base 仓的 .github/scripts/；
#   ③ fork 的内容只当**数据**读（raw 下载 → 跑我们自己的 validator）→ 从不执行。

on:
  pull_request_target:
    types: [opened, synchronize, ready_for_review]

permissions:
  contents: read         # GITHUB_TOKEN 只读 base 仓；写 main 一律走 PAT
  pull-requests: write   # 评论 / 关 PR
  issues: write          # PR 的 issue 面：打标签

concurrency:
  # 同一个 PR 串行；不同 PR 之间靠下面「force:false 的 CAS + 重算重试」兜住
  group: apply-upload-${{ github.event.pull_request.number }}
  cancel-in-progress: false

jobs:
  apply:
    if: |
      github.event.pull_request.base.ref == 'main' &&
      github.event.pull_request.head.repo.fork == true &&
      github.event.pull_request.draft == false &&
      startsWith(github.event.pull_request.title, '[upload]')
    runs-on: ubuntu-latest
    timeout-minutes: 15
    env:
      REPO_FULL: ${{ github.repository }}
      PR: ${{ github.event.pull_request.number }}
      HEAD_SHA: ${{ github.event.pull_request.head.sha }}
      FORK_FULL: ${{ github.event.pull_request.head.repo.full_name }}
      FORK_PRIVATE: ${{ github.event.pull_request.head.repo.private }}
      LOGIN: ${{ github.event.pull_request.user.login }}

    steps:
      # 只取 base 仓（可信），就地用作校验器的 --root
      - uses: actions/checkout@v4
        with:
          ref: ${{ github.event.pull_request.base.sha }}
          fetch-depth: 1
          persist-credentials: false

      - name: 读 → 校验 → 在 main 之上重建 → CAS 推送 → 评论并关闭
        uses: actions/github-script@v7
        env:
          # 用于建 blob/tree/commit + PATCH refs/heads/main（必须是能绕 ruleset 的 admin 身份）
          APPLY_TOKEN: ${{ secrets.AGGREGATE_PAT || github.token }}
        with:
          github-token: ${{ github.token }}
          script: |
            const fs = require('fs');
            const path = require('path');
            const { owner, repo } = context.repo;
            const pr = Number(process.env.PR);
            const pat = process.env.APPLY_TOKEN;
            if (!pat) { core.setFailed('没有可用令牌'); return; }

            // 统一用 fetch 打 PAT 的 REST 调用（不依赖任何额外 npm 包）
            const api = async (method, p, body) => {
              const res = await fetch(`https://api.github.com${p}`, {
                method,
                headers: {
                  Authorization: `Bearer ${pat}`,
                  Accept: 'application/vnd.github+json',
                  'X-GitHub-Api-Version': '2022-11-28',
                  ...(body ? { 'Content-Type': 'application/json' } : {}),
                },
                body: body ? JSON.stringify(body) : undefined,
              });
              const t = await res.text();
              if (!res.ok) {
                const err = new Error(`${res.status} ${t.slice(0, 300)}`);
                err.status = res.status;
                throw err;
              }
              return t ? JSON.parse(t) : null;
            };

            // 「跳过」= 不落地、不关 PR、留一句人话。绝不静默，也不 throw（避免整片红）
            const skip = async (why, detail) => {
              await github.rest.issues.createComment({
                owner, repo, issue_number: pr,
                body: `自动落地 **跳过**：${why}\n\n${detail || ''}\n\n> 维护者可手动合并；修好后再推一次会重新触发。`,
              });
              core.warning(`跳过：${why}`);
            };
            const closeWith = async (note, extra) => {
              await github.rest.issues.createComment({
                owner, repo, issue_number: pr, body: `${note}\n\n${extra || ''}`,
              });
              await github.rest.issues.addLabels({ owner, repo, issue_number: pr, labels: ['applied'] });
              await github.rest.pulls.update({ owner, repo, pull_number: pr, state: 'closed' });
            };

            // ── 闸门①：fork 必须公开（下面用 raw 直读；细粒度 PAT 无权跨仓读 API）
            if (process.env.FORK_PRIVATE === 'true') {
              return skip('fork 是私有仓库，匿名读不到内容', '请把 fork 设为 public，或请维护者手工合并。');
            }

            // ── 闸门②：改动必须全部落在单个 plugins/<id>__<作者>/ 下
            const files = await github.paginate(github.rest.pulls.listFiles, {
              owner, repo, pull_number: pr, per_page: 100,
            });
            if (files.length === 0) return skip('PR 没有任何文件改动');
            if (files.some((f) => f.status === 'renamed')) {
              return skip('PR 含重命名（客户端不会产生这种改动）', '重命名无法判定归属，留给人合并。');
            }
            const live = files.filter((f) => f.status !== 'removed');
            if (live.length === 0) return skip('PR 只有删除，没有新增内容');

            const dirs = new Set();
            for (const f of live) {
              if (!f.filename.startsWith('plugins/')) {
                return skip(`PR 改到了 \`plugins/\` 之外：\`${f.filename}\``, '只允许上传插件目录。');
              }
              if (f.filename.includes('..') || f.filename.includes('\\')) {
                return skip(`非法路径：\`${f.filename}\``);
              }
              dirs.add(f.filename.split('/')[1]);
            }
            if (dirs.size !== 1) {
              return skip(
                `一次落地只支持 1 个插件目录，本 PR 有 ${dirs.size} 个：${[...dirs].join(', ')}`,
                '批量上传请分成多个 PR（客户端当前就是「一 PR 一组目录」，出现多个说明被改过）。',
              );
            }
            const dir = [...dirs][0];
            if (!/^[A-Za-z0-9._-]+$/.test(dir) || !dir.includes('__')) {
              return skip(`目录名不合规：\`${dir}\``);
            }

            // ── 闸门③：署名归属（与 takedown.yml 同口径，忽略大小写）
            const author = dir.slice(dir.lastIndexOf('__') + 2);
            const login = process.env.LOGIN;
            const anonymous = author.startsWith('anonymous-');
            if (!anonymous && author.toLowerCase() !== login.toLowerCase()) {
              return skip(
                `署名不是 PR 作者本人（\`${dir}\` 的作者是 **${author}**，PR 由 @${login} 发出）`,
                '非上传者不可替别人迭代（DECISIONS.md §3-5）。',
              );
            }
            if (anonymous) {
              return skip('匿名署名的上传需人工合并', '`plugins/<id>__anonymous-xxxx` 无法校验归属。');
            }

            // ── 闸门④：体积（与客户端 MAX_FILE_BYTES / MAX_PLUGIN_BYTES 对齐）
            const MAX_FILE = 10 * 1024 * 1024, MAX_ALL = 20 * 1024 * 1024;
            let total = 0;
            for (const f of live) {
              if (f.size > MAX_FILE) return skip(`文件过大：\`${f.filename}\`（${f.size} 字节）`);
              total += f.size;
            }
            if (total > MAX_ALL) return skip(`插件包总体积 ${total} 字节超过 20MB`);

            // ── 读内容：raw（fork 公开，匿名可读），边读边落到 **本 runner 的 base 检出**里
            //    校验器直接看「合并之后的 registry」，不用另造一棵假树
            fs.rmSync(path.join('plugins', dir), { recursive: true, force: true });
            const rawBase = `https://raw.githubusercontent.com/${process.env.FORK_FULL}/${process.env.HEAD_SHA}`;
            const payload = [];
            for (const f of live) {
              const rel = f.filename.slice(`plugins/${dir}/`.length);
              if (!rel || rel.split('/').some((s) => s === '' || s === '.' || s === '..')) {
                return skip(`非法相对路径：\`${f.filename}\``);
              }
              const url = `${rawBase}/${f.filename.split('/').map(encodeURIComponent).join('/')}`;
              const res = await fetch(url);
              if (!res.ok) return skip(`下载失败：\`${f.filename}\` → HTTP ${res.status}`);
              const buf = Buffer.from(await res.arrayBuffer());
              if (buf.length !== f.size) {
                return skip(`大小不符：\`${f.filename}\`（PR 记 ${f.size}，实得 ${buf.length}）`);
              }
              const dest = path.join('plugins', dir, rel);
              fs.mkdirSync(path.dirname(dest), { recursive: true });
              fs.writeFileSync(dest, buf);
              payload.push({ path: `plugins/${dir}/${rel}`, sha: f.sha, content: buf });
            }

            // ── 闸门⑤：跑 **base 仓自己的**校验器（唯一权威，与 CI 同一套规则）
            let out = '';
            const code = await exec.exec('python3', ['.github/scripts/validate_plugins.py', '--root', '.'], {
              ignoreReturnCode: true,
              listeners: { stdout: (d) => (out += d.toString()), stderr: (d) => (out += d.toString()) },
            });
            if (code !== 0) {
              return skip('校验器不通过（`.github/scripts/validate_plugins.py`）', out.slice(-3000));
            }

            // ── 写：blob 只建一次（内容寻址，sha 稳定）；之后 CAS 循环里重算 tree/commit
            const blobs = [];
            for (const p of payload) {
              const b = await api('POST', `/repos/${owner}/${repo}/git/blobs`, {
                content: p.content.toString('base64'), encoding: 'base64',
              });
              if (b.sha !== p.sha) {
                return skip(`blob sha 与 PR 记录不符：\`${p.path}\``, `PR 记 \`${p.sha}\`，上传后 \`${b.sha}\`。内容在中间环节被改过，落地即等于换了包。`);
              }
              blobs.push({ path: p.path, mode: '100644', type: 'blob', sha: b.sha });
            }

            const title = (await github.rest.pulls.get({ owner, repo, pull_number: pr })).data.title;
            let landed = null, lastErr = '';
            for (let attempt = 1; attempt <= 3 && !landed; attempt++) {
              const mainSha = (await api('GET', `/repos/${owner}/${repo}/git/ref/heads/main`)).object.sha;
              const mainTree = (await api('GET', `/repos/${owner}/${repo}/git/commits/${mainSha}`)).tree.sha;

              const hasOld = await api('GET', `/repos/${owner}/${repo}/contents/plugins/${dir}?ref=${mainSha}`)
                .then(() => true)
                .catch((e) => { if (e.status === 404) return false; throw e; });

              let baseTree = mainTree;
              if (hasOld) {
                // 分两次请求：同一请求里「删目录 + 加同路径文件」的顺序 GitHub 没有承诺
                const cleared = await api('POST', `/repos/${owner}/${repo}/git/trees`, {
                  base_tree: mainTree,
                  tree: [{ path: `plugins/${dir}`, mode: '040000', type: 'tree', sha: null }],
                });
                baseTree = cleared.sha;
              }
              const newTree = await api('POST', `/repos/${owner}/${repo}/git/trees`, { base_tree: baseTree, tree: blobs });

              if (newTree.sha === mainTree) {
                return closeWith(`这次改动与 \`main\` 上的 \`plugins/${dir}\` **逐字节相同**，无需落地。`);
              }

              const commit = await api('POST', `/repos/${owner}/${repo}/git/commits`, {
                message: `${title}\n\n由 apply-upload.yml 在 main（${mainSha.slice(0, 7)}）之上重建 \`plugins/${dir}\` 后落地（原 PR #${pr}）。`,
                tree: newTree.sha,
                parents: [mainSha],
              });

              try {
                await api('PATCH', `/repos/${owner}/${repo}/git/refs/heads/main`, { sha: commit.sha, force: false });
                landed = commit.sha;
              } catch (e) {
                lastErr = `${e.status}`;
                if (e.status !== 422 && e.status !== 409) {
                  return skip('推送 main 失败（多半是 PAT 不能绕 ruleset）', lastErr + ' ' + e.message);
                }
                core.warning(`第 ${attempt} 次与 main 抢写冲突（${e.status}），重读 main 重算`);
                await new Promise((r) => setTimeout(r, 1200 * attempt));
              }
            }
            if (!landed) {
              return skip('连续 3 次 CAS 冲突（main 一直被别人推进）', '重推一次 PR 会重新触发，不影响已合并的内容。');
            }

            return closeWith(
              `已按当前 \`main\` 重建并落地 \`plugins/${dir}\`：commit \`${landed}\``,
              [
                `- 依据：PR head \`${process.env.HEAD_SHA.slice(0, 7)}\` 的 ${payload.length} 个文件`,
                `- 方式：以 \`main\` 为父提交重建该目录（**不是 merge**，fork 落后也不会冲突）`,
                `- 完整性：${payload.length} 个 blob 的 sha 与 PR 记录逐一相符`,
                '',
                '> 清单（index.json / by-app）由 aggregate.yml 随后重算；本 PR 关闭而非合并，历史里没有 merge commit。',
              ].join('\n'),
            );
```

**写这段 YAML 时踩过的四个坑（照抄前先看，都是真会炸的）**

1. **不能用 `require('@octokit/rest')` 另建客户端**：`actions/github-script` 只保证暴露 `github` / `octokit` / `exec` / `io`，不保证能 `require` 到某个 Octokit 包。写操作要换 PAT，最稳的做法是**用 `fetch` 直接打 REST**（上面 `api()` 就是这么来的，零依赖）。
2. **不能用 `github.rest.*` 的 SHA 校验替代 blob 复核**：`pulls.listFiles` 给的 `f.sha` 是 **fork 里那份 blob** 的 sha；同样字节在 base 仓建出来的 sha 必须与之相同 —— 这一步顺带证明了"raw 下载没被中间层（加速器 / CDN）换过内容"，是本 workflow 唯一的完整性证据，别删。
3. **`issues.addLabels` 要 `issues: write`**：只给 `pull-requests: write` 会在打标签时 403。
4. **CAS 重试必须"重读 main 再重算"**：`force:false` 被拒后再拿同一个 commit 反复推永远失败（它的 parent 已经过期）。上面把 blob 建一次、tree/commit 放进循环里重算，才是真重试。

### 10.3 与现有 `auto-merge.yml` 的关系（双写风险）

`auto-merge.yml` 监听 `Validate plugin PRs` 的 `workflow_run: completed`，对「改动全在 `plugins/` + 来自 fork + 非 draft」的 PR 直接 squash merge。**B 与它同时存在会双写**：

| 竞态 | 后果 |
|---|---|
| `auto-merge` 先合 | PR 变 merged；B 若已在跑，它基于旧 main 造的 commit 会被 `force:false` 拒（422）→ 无副作用 |
| B 先落地 | PR 被 closed，`auto-merge` 尝试 merge 一个已关 PR → 405，workflow 变红（噪音） |
| 几乎同时 | B 落地 + `auto-merge` 合上一个**内容已落地**的 PR → 多一个空 merge commit（历史脏，内容对） |

**结论：启用 B 必须给 `auto-merge.yml` 加一道闸门**（不删文件 —— 它还负责非 `[upload]` 的插件 PR）。精确补丁（插在 `const { data: pr } = await github.rest.pulls.get(...)` 之后、`if (pr.merged)` 之前即可，下面给它整段）：

```javascript
            // ★ 2026-11-28 新增：`[upload]` 开头的 PR 交给 apply-upload.yml 落地（重建），
            //   本 workflow 不再 squash-merge —— 否则两个 workflow 会各写一次 main。
            if (pr.title.startsWith('[upload]')) {
              core.info(`#${number} is an [upload] PR — handled by apply-upload.yml`);
              return;
            }
            // 兜底：万一 B 已落地并打了标签（PR 已 closed，正常走不到这里，防竞态）
            if ((pr.labels || []).some((l) => l.name === 'applied')) {
              core.info(`#${number} already applied by apply-upload.yml`);
              return;
            }
```

判定用 **PR 标题**而不是分支名前缀：标题是客户端的 `[upload] ...` 契约（`src/workshop/upload.ts` 的 `title` 就是 `[upload] <name> v<ver> by <login>`），分支名虽然也是 `upload/...`，但那是实现细节，将来可能改。用标签做兜底但不做主判据 —— 标签是 B 自己写的，B 没跑成时标签不存在。

### 10.4 回滚

**删 `apply-upload.yml` 就是回滚**：上传 PR 立刻回到 T02（方案 A）的行为 —— 客户端开 PR、`auto-merge.yml` 或维护者合并。客户端**零改动、零发版**。
- 已在跑的一半（blob/tree/commit 已建但 ref 没推）→ 不可达对象，GitHub gc 回收，无残留。
- 已落地但 PR 还没关的 → 内容已在 main，重跑一次会走到「逐字节相同」分支自动收尾。
- 若要保留 B 但临时停：把 `on:` 改成只有 `workflow_dispatch`（一行），比删文件更容易恢复。

### 10.5 可机械验证的验收脚本

`Manager-Workshop` 里存 `tools/verify-apply-upload.sh`（**跨仓新增，需维护者授权**），合并一个「fork 明显落后」的 PR 后跑：

```bash
#!/usr/bin/env bash
# 用法：bash tools/verify-apply-upload.sh <PR号> <插件目录名>
# 断言 4 条，任一不满足 → exit 1
set -uo pipefail
PR="$1"; DIR="$2"
R="706972745/Manager-Workshop"
FORK=$(gh api "repos/$R/pulls/$PR" --jq .head.repo.full_name)
HEAD_SHA=$(gh api "repos/$R/pulls/$PR" --jq .head.sha)
STATE=$(gh api "repos/$R/pulls/$PR" --jq .state)
MAIN=$(gh api "repos/$R/git/ref/heads/main" --jq .object.sha)

fail=0
chk() { if [ "$2" = "$3" ]; then echo "  ok   $1"; else echo "  FAIL $1（期望 $3，实得 $2）"; fail=1; fi; }

echo "== ① 没有 merge commit（落地方式必须是重建，不是 merge）"
PARENTS=$(gh api "repos/$R/git/commits/$MAIN" --jq '.parents | length')
chk "main HEAD 只有 1 个父提交" "$PARENTS" "1"
MSG=$(gh api "repos/$R/git/commits/$MAIN" --jq .message)
case "$MSG" in "Merge pull request"*) echo "  FAIL HEAD 是 merge commit：$MSG"; fail=1;; *) echo "  ok   头部提交不是 Merge pull request";; esac

echo "== ② 逐字节一致（用 git blob sha 比对，比哈希更快也更硬）"
gh api "repos/$FORK/git/trees/$HEAD_SHA?recursive=1" \
  --jq "[.tree[] | select(.type==\"blob\" and (.path|startswith(\"plugins/$DIR/\")))
         | {p:.path, s:.sha}] | sort_by(.p) | .[] | \"\(.p) \(.s)\"" > /tmp/from_pr.txt
gh api "repos/$R/contents/plugins/$DIR?ref=$MAIN" \
  --jq ".[] | select(.type==\"file\") | {p:.path, s:.sha} | \"\(.p) \(.s)\"" | sort > /tmp/from_main.txt
sort /tmp/from_pr.txt > /tmp/from_pr.sorted
if diff -u /tmp/from_pr.sorted /tmp/from_main.txt > /tmp/d.txt; then
  echo "  ok   $(wc -l < /tmp/from_main.txt) 个文件的 path+blob sha 完全一致"
else
  echo "  FAIL 文件清单/内容不一致："; sed -n '1,20p' /tmp/d.txt; fail=1
fi

echo "== ③ 旧版本多余的文件没有残留（只比 PR 里的文件，多出来的就是残留）"
EXTRA=$(comm -13 /tmp/from_pr.sorted /tmp/from_main.txt | wc -l)
chk "main 上没有 PR 之外的文件" "$EXTRA" "0"

echo "== ④ PR 已关闭并打上 applied"
chk "PR 状态" "$STATE" "closed"
LBL=$(gh api "repos/$R/issues/$PR/labels" --jq '[.[].name] | join(",")')
case "$LBL" in *applied*) echo "  ok   标签 applied 在";; *) echo "  FAIL 缺 applied 标签（实得 [$LBL]）"; fail=1;; esac

echo
[ "$fail" -eq 0 ] && echo "全部通过" || echo "有断言失败"
exit "$fail"
```

**这个脚本能证明的三件事**（对应 §10.1 的承诺）：

1. `parents == 1` + 头部提交不是 `Merge pull request` ⇒ 落地走的是「重建」而非「合并」；
2. `path + blob sha` 一一对应 ⇒ 内容与 PR head **逐字节**相同（git blob sha 是内容哈希，比 `sha256sum` 更省事）；
3. `comm -13` 为空 ⇒ 覆盖更新时**旧版本多出来的文件没有残留**（这是 fork 落后场景下老实现的一处隐藏 bug）。

### 10.6 已知限制（写清，别假装没有）

| 限制 | 影响 | 缓解 |
|---|---|---|
| 一次只落地 1 个插件目录 | 客户端的**批量上传**（一个 PR 多个目录）会被跳过 | 客户端批量上传本就把多个目录放进一个 PR；要么接受"批量走人工合并"，要么后续给 B 加多目录循环（`dirs` 遍历即可，其余逻辑不变） |
| 依赖 `pulls.listFiles`（PR 改动清单） | 单 PR 文件数上限 3000 | 插件 20MB 上限内不会触到 |
| 依赖 fork 是 public | 私有 fork 无法匿名 raw 读 | 闸门②直接跳过并留言；GitHub 上 fork 默认 public |
| **匿名署名**（`plugins/<id>__anonymous-xxxx`）一律不自动落地 | 匿名通道仍要人点合并 | 有意为之：归属无法校验时不能替别人迭代（`DECISIONS.md` §3-5）。客户端实名上传是主路径 |
| `pull_request_target` 是高危触发器 | 一旦有人往 workflow 里加 `checkout head.sha` 就是供应链漏洞 | 文件顶部把三条铁律写成注释；评审这条 workflow 时**只看有没有 checkout/call fork 代码** |

---

## 11. 附录 B｜`AGGREGATE_PAT` 的最小权限与验证方法（决策 2：用户自己修）

架构侧不碰 secrets，这里只写清「要什么、怎么验」。

**需要的权限（细粒度 PAT，不要经典 PAT）**

| 项 | 值 | 备注 |
|---|---|---|
| Repository access | 只选 `706972745/Manager-Workshop` | 不要给"所有仓库" |
| Contents | **Read and write** | 建 blob/tree/commit、`PATCH refs/heads/main`、`gh release upload` |
| Pull requests | **Read and write** | 评论 / 打标签 / 关 PR（`apply-upload.yml`） |
| Workflows | **不需要** | 这个 PAT 只推 `plugins/`、`index.json`、`by-app/`，**不碰** `.github/workflows/*`，所以不需要它（也不需要给作者们的 OAuth 令牌加） |
| 身份 | **必须是仓库 admin（或 ruleset bypass 名单内的人）** | 关键项：只有 admin 才命中 ruleset 的 `Repository admin` bypass；普通 write 身份会被 required-PR 拦 |

**验证方法（三步，全部可机械判定）**

1. **先合并一直在挂的 #47**（`chore(index): 重生成 index.json 与 by-app 切片`），把积压清掉。
2. **触发一次聚合**：随便推一次 `plugins/**`（或跑 `workflow_dispatch`）。
3. **看 `git log` 的形状**（这一条就能判定 PAT 是否生效）：

```bash
gh api repos/706972745/Manager-Workshop/commits --jq '.[0:3][] | "\(.sha[0:7]) \(.commit.message | split("\n")[0])"'
# ✅ PAT 生效：出现 bot 的**直接提交**
#    e3c1a09 chore(index): 由 aggregate_index.py 重生成（含 by-app 切片）
# ❌ PAT 未生效：出现 PR 合并提交（说明又降级成"等人点"）
#    1a2b3c4 Merge pull request #48 from 706972745/chore/index-20261128-...
```

4. 反证「能绕 ruleset」：上面第 3 步出现直接提交 **就是** bypass 生效的证据（非 bypass 身份一定被 required-PR 拒，`aggregate.yml` 顶部注释已写明）。若仍出现 `::warning::AGGREGATE_PAT 推送失败`，去 run 日志看具体是 401（令牌失效/无本仓权限）还是 403（身份不是 admin）。

**同一个 secret 同时喂两处**：`aggregate.yml`（缺陷 2 的清单落地）与 `apply-upload.yml`（缺陷 1 的零点击落地）。所以**这个 secret 是 B 与缺陷 2 的共同前置** —— 修一处，两处都活。

---

2026-11-28 修订（第二轮）：① §7 预判改「fast → 实测 slow（S7）」并补归因；② 新增 §10「方案 B（apply-upload.yml）落地规格」与 §11「AGGREGATE_PAT 最小权限与验证」；③ §0 允许新增补 `.spec/workshop-freshness/spec.md`。

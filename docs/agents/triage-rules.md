# 判级规则（M15 —— 必须是代码，不许裁量）

> 产出人：架构（高见远）。依据《大型项目AI-Agent可控开发操作手册（交付版）》第三部分 3.2（判级规则 yaml 七条 + 末段"判级规则本身要可测试"）、第一部分 1.2（M1–M14）、第七部分 7.1/7.2。
> 上游：`roadmap.md` 期 2 第 1 项（4 条项目定制判级条件）、`load-bearing.md`（LB-01~LB-10 + 末尾 17 路径）、`inventory.md` 事故史 14 条。
> 机械执行者：`scripts/triage.sh`（工程师按本文件**编号**实现，脚本不新增/不删除规则）。**本文件是规则的唯一权威副本。**
> 用法：`git diff` 之后、写任务卡之前跑一次；输出一行判级结论，原样贴进任务卡「通道」字段（附录 B）。
> **规则版本：S-1.3（2026-11-26 首次落盘；同日三次修订见 §4 变更记录）**。任何增删改规则必须升版本号，并在 §5 补正反例、在 §4 记一笔归因来源。
> 本文件只收**机械可判**的条件。判不了的（"这改动挺大"、"我记得这里很敏感"）不入表——裁量进 slow lane ①/② 的人审，不进判级。

---

## 1. 判级结果记录格式（一行，直接贴进任务卡）

```
slow 命中：判级：slow（命中 S1 承重墙 src/state/fontStore.ts；S7 规模 12 文件/640 行）
slow 未命中但人工升级：判级：slow（规则未命中；②影响分析人审升级，理由：<一句话>）
fast：判级：fast（未命中 S1–S12；diff 3 文件/12 行）
```

- 括号内必须**点名规则编号 + 证据**，不写"感觉该走 slow"。
- FAST 也必须留痕（手册 3.2：每次判级结果记录在任务卡上）。空着 = 没判级 = 按 slow 处理。
- 同一任务命中多条时全部列出，用 `；` 分隔；`脚本版本` 与 `--base` 基准 ref 一并写在同行末尾，例：`…；base=origin/main；rules=S-1.3`。
- **`rules=` 的语义（S-1.2 新增，不是判级条件）**：留痕里的 `rules=` 记**判级当时生效的规则版本号**。写着 `S-1.0` / `S-1.1` 的历史任务卡与 `CHANGELOG-agent.md` 里的历史实测记录**永不回改**——回改 = 伪造证据（例：把"用 S-1.0 判出 S6/S9 假阳"改写成 S-1.1，等于宣称"用消除假阳的规则判出了假阳"）。要表达"按最新规则重判"，**另起一行** `重判：slow/fast（<证据>；base=<ref>；rules=<新版本>）`，旧行原样保留。版本号批量替换一律禁止。

## 2. 规则表 S1–S12

| 编号 | 判级条件（业务语言，一句话） | 机械判定方式（只用 `git diff` 能算的） | 依据 | 命中证据输出格式 | 后果 |
|------|------------------------------|--------------------------------------|------|------------------|------|
| **S1** | 改到了承重墙清单里的文件 | `git diff --name-only --no-renames <base>` ∩ 下方路径表（17 条中 16 条**整文件**命中；`src/app.css` 交 S2 条件判；**`git mv` 的旧路径同样计入**，见下方重命名口径备注） | 手册 3.2 第 1 条；roadmap 期 2 第 1 项（M9 联动） | `S1 承重墙 <路径>`（每个路径一行） | slow + 三问（附录 D）+ CODEOWNERS review + 人工批准 |
| **S2** | `app.css` 里动了窗口圆角变量 | diff 含 `src/app.css` **且** 增删行（剔除纯注释行）grep 到 `qb-radius` | roadmap 期 2 第 1 项（app.css 特例） | `S2 qb-radius app.css:<行号>` | slow（LB-08 链）；未命中则 app.css 按普通文件计，**不进 S1** |
| **S3** | 一次改动同时踩前端与 Rust 两侧，且横跨 ≥3 个模块桶 | 模块桶 = 路径前两段（规则见 §3）；去重后桶数 ≥3 **且** 同时含 `src-tauri/*` 与 `src/*` 桶 | 手册 3.2 第 2 条（本项目无 import-linter，用模块桶做代理口径）【建议，待人裁决】 | `S3 跨边界 src/lib + src/components + src-tauri/src` | slow |
| **S4** | 新增或升级了依赖 | ①`package.json` / `src-tauri/Cargo.toml` 的依赖区段有增删行；②`pnpm-lock.yaml` / `src-tauri/Cargo.lock` 有增删行；③diff 新出现的包名对白名单 | 手册 3.2 第 3 条；M6 | `S4 依赖 package.json:+axios` | slow + 白名单判定（M6，非白名单即打回） |
| **S5** | 改了对外契约：命令签名 / DTO / 路由 / MCP | ①`src-tauri/src/**/*.rs` 中 `#[tauri::command]` 后首个 `fn` 签名行有增删（实测 149 处命令）；②`src/lib/ipc.ts`（989 行，前端唯一 DTO + 命令面）中 `export interface`/`export type`/`ipc = {` 内方法签名有增删；③`src-tauri/src/api.rs` 内 `/api/v1/` 路由字符串、或 `mcp/index.mjs`、`mcp/README.md` 有增删 | 手册 3.2 第 4 条 | `S5 契约 ipc.ts:FontFace` / `S5 契约 command:set_settings` | slow |
| **S6** | 碰权限点 / 数据隔离 / 数据迁移 | **只扫代码路径**（`src/**`、`src-tauri/**`、`tools/**`、`mcp/**`、`scripts/**`、`.github/**`；**排除 `docs/**` 与所有 `*.md`**）的增删行内容正则：`PERMS\|DANGEROUS_PERMS\|perm_for\|sanitize_permissions\|data_root\(\|migrate_\|state\.corrupt` | 手册 3.2 第 5 条 | `S6 权限/迁移 api.rs:<行号>` | slow |
| **S7** | 改动规模超预算 | 以 `--base <ref>` 为基准 `git diff --numstat <base>`：文件数 = 唯一路径数 + 未跟踪新文件数（`git ls-files --others --exclude-standard`）；行数 = Σ(增+删)，二进制行按 1 行计。阈值：**>10 文件 或 >500 行**（严格大于；任一满足即命中） | 手册 3.2 第 6 条 | `S7 规模 12 文件/640 行` | slow + 必须拆任务（附录 B 变更预算） |
| **S8** | fast lane 三件套失败后被顶格重试 | **机械不可判 —— 卡片声明项，人工填**。任务卡写 `S8=是/否`；Agent 自填"否"但 STATE.md 有同一条门禁连续 2 次以上失败记录 → 视为"是"，按 slow 补流程 | 手册 3.2 第 7 条 | `S8=是（G3 连续 3 次红后豁免重试）` | slow |
| **S9** | 碰运行数据（用户库数据） | ①增删行正则（**同 S6 的代码路径范围**，排除 `docs/**` 与所有 `*.md`）：`ZFM_DATA_DIR\|state\.json\|state\.corrupt\|\.bak`；②**全局路径口径**：任一路径前缀 `data/`（不分文件类型，任何文件命中即算） | roadmap 期 2 第 1 项第 2 款；inventory 事故 #2 | `S9 运行数据 store.rs:520` | 通道升一级（fast→slow）；已在 slow 则 ② 增「数据恢复链回归项」、⑦ 人工验收加"数据不丢"验证 |
| **S10** | 碰插件权限表或安装器/发版链 | 路径命中 `src-tauri/windows/installer.nsi`、`.github/workflows/release.yml`；或 `src-tauri/src/api.rs` 中 `PERMS` / `DANGEROUS_PERMS` 区块有增删行 | roadmap 期 2 第 1 项第 3 款；inventory 事故 #8 | `S10 安装/权限 installer.nsi:<行号>` | slow（LB-05 / LB-06） |
| **S11** | 动效令牌数值变更（跨仓契约） | 路径命中 `src/design/tokens.css`、`src/design/springs.ts` **且** 增删行（剔除纯注释）正则 `--t-\|--ease\|--spring\|stiffness\|damping\|mass\|[0-9]+ms`。仅改注释/仅新增令牌名不动数值 → **不命中** | roadmap 期 2 第 1 项第 4 款；inventory 事故 #6 | `S11 动效令牌 tokens.css:--t-quick 180ms→200ms` | slow + 跨仓契约义务：核对 AssetManager 副本数值一致（代码不共享） |
| **S12** | 改治理文件或判级规则自身 | 路径命中 `docs/agents/load-bearing.md`、`CODEOWNERS`、`docs/agents/triage-rules.md`、`docs/agents/gates-map.md`、`AGENTS.md`、`DECISIONS.md` | 手册 7.2（门禁自身防线）+ 3.2 末段（判级规则可测试） | `S12 治理文件 docs/agents/load-bearing.md` | slow + 双人批准（防"改清单规避判级"） |

> S1 与 S10 在 `api.rs` / `release.yml` 上会重复命中：**重复命中不冲突**，判级留痕里合并列出即可（后果取最严）。S6 是内容口径、S1 是路径口径，前者兜"权限/迁移代码长在承重墙之外"的未来情况。
> **S6 / S9 的扫描范围**（修订缘由见 §4 变更记录）：内容正则**只扫代码路径**（`src/**`、`src-tauri/**`、`tools/**`、`mcp/**`、`scripts/**`、`.github/**`），**排除 `docs/**` 与所有 `*.md`**。理由：权限/迁移的语义只存在于可执行代码里，文档引用字面量不构成风险；文档本身要描述/修改权限模型时，由 S12（治理文件）或 slow lane 人审覆盖。**例外**：S9 的路径口径 `data/` **保持全局**——真有人碰到数据目录，无论什么文件都要拦。
> **路径类规则的重命名口径（S1 / S10 / S11 / S12 通用，修订缘由见 §4 变更记录）**：`git mv` 的**旧路径同样计入路径匹配**，与新增路径一视同仁——把承重墙文件换个名字搬走，等同于删除承重墙，必须拦。实现**写死一种取法，不留第二种**：一律用 `git diff --name-only --no-renames <base>`（禁用重命名检测，git 自动把 R 拆回 D + A，旧路径因此自然进入集合）。**禁止**改用 `--diff-filter=R --summary` 另行取 old path，两套口径并存必然漂移。已知副作用（有意为之，取保守方向）：S7 的文件数在重命名时由 1 计为 **2**（删 1 + 增 1），行数仍按 `--numstat` 的增删实际计。S4 不受影响（包管理文件本就整文件按路径判）。

## 3. S3 的模块桶定义（机械口径，脚本照此切）

桶 = 路径前两段。`src/lib/x.ts`→`src/lib`；`src/App.tsx`→`src`；`src-tauri/src/store.rs`→`src-tauri/src`；`src-tauri/src/services/a.rs`→`src-tauri/src/services`；`.github/workflows/ci.yml`→`.github/workflows`；`mcp/index.mjs`→`mcp`；`tools/x.mjs`→`tools`；`scripts/x.sh`→`scripts`。
**排除**：`docs/**`、`tests/**`、仓库根的单文件（`package.json` 等由 S4 管，不算跨边界）。
**已知局限（不许假装解决）**：桶**内部**的跨模块依赖（`src/lib/` 84 个文件之间、`src-tauri/src/` 50 个 rs 之间）本项目**无 import-linter，机械不可判**。不做假规则——这部分依赖 S1/S4/S5/S6 + slow lane ② 影响分析的 grep 证据（附录 A「公共方法调用方必须贴原始输出」）与 ⑥ 独立审查第 06/07 步。若未来引入 depcruise 一类工具，S3 升级为契约文件口径并升规则版本号。

## 4. 判级规则缺失的归因（手册 3.2 末段 + 7.1）

线上逃逸 bug 若复盘发现"**本应 slow 却走了 fast**"，该 bug 直接打 `L6_判级错误`；若根因是"**规则表里根本没有这条**"，打 `L7_规则缺失`（枚举见 `metrics.md` / 附录 J）。
补规则动作路径（固定三步，缺一步不算补完）：
1. 改**本文件** §2 增加/修订规则编号（禁止复用已废编号，禁止改历史编号含义）；
2. 在 §5 正反例表为该规则补 **1 正例 + 1 反例**，工程师据此加 selftest；
3. **升规则版本号**（S-1.3 → S-1.4），并在 `CHANGELOG-agent.md` 追加一行"因 <bug/事故> 补 S<n>"。
反向：连续两季度某规则零命中且有被绕过记录 → 季度复盘考虑删除（手册 8.3「删比加优先」）。

### 规则变更记录（倒序；改规则必须在此留一行）

| 版本 | 日期 | 改了什么 | 为什么 | 影响面 |
|------|------|---------|--------|--------|
| S-1.3 | 2026-11-26 | §2 新增**路径类规则的重命名口径**（`git mv` 旧路径同样计入；实现写死 `git diff --name-only --no-renames <base>`，禁用重命名检测，R 拆回 D+A）；S1 单元格同步写明该命令与指针；§5 补 S1-r 正反例 | **D-01（删除漏判）修复后同族缺口暴露**：`git diff` 的 R 状态只输出新路径，`git mv` 可绕过 S1/S10/S11/S12 —— 删掉承重墙会被拦、换个名字搬走却不拦，属同一族假绿 | 路径类规则 S1/S10/S11/S12 的重命名匹配；**S7 文件计数在重命名时由 1 变 2**（保守方向）；判定阈值零改动 |
| S-1.2 | 2026-11-26 | §1 新增留痕语义约定（`rules=` 记判级当时版本、历史卡片与 CHANGELOG 实测记录永不回改、重判另起一行、禁止版本号批量替换）；版本号引用同步 S-1.2 | **S-1.0→S-1.1 迁移时暴露版本号批量替换风险**：历史判级留痕若被改写即**伪造证据**（会宣称"用消除假阳的规则判出了假阳"） | 只影响留痕书写约定，**不改任何 S 判定条件**（§2 零改动，规则编号与阈值全不变） |
| S-1.1 | 2026-11-26 | S6 / S9 的内容正则由"全 diff 任意文件"收窄为**只扫代码路径**（`src/**`、`src-tauri/**`、`tools/**`、`mcp/**`、`scripts/**`、`.github/**`，排除 `docs/**` 与所有 `*.md`）；S9 的 `data/` 路径口径**保持全局**；§5 补 S6-b / S9-b 两条反例 | **期 2 自判暴露假阳**：`docs/agents/cards/2026-11-26-phase2-impact.md:66` 仅正文引用 `PERMS` / `state.json` 字面量即被判 `S6 权限/迁移` + `S9 运行数据`。假阳按手册 7.3 直接造成红灯疲劳——判级对文档类任务常年喊 slow，团队就会开始无视它 | **只影响 S6 / S9 的扫描范围**；S1–S5、S7、S8、S10–S12 与 §6 的 17 条路径表零改动 |
| S-1.0 | 2026-11-26 | 首次落盘 S1–S12（含 §3 模块桶口径、§5 正反例、§6 路径表） | 期 2 判级引擎（M15）上线 | 全表生效 |

## 5. 自测正反例表（工程师实现 selftest / QA 独立复核用）

| 规则 | 正例 diff 特征 | 期望 | 反例 diff 特征 | 期望 |
|------|---------------|------|---------------|------|
| S1 | 改 `src/state/fontStore.ts` 一行 | slow，证据点名该路径 | 改 `src/components/FamilyCard.tsx` | 不命中 S1 |
| **S1-r** | `git mv src/state/fontStore.ts src/state/fontStore2.ts` | **slow**，证据点名 S1 **旧路径** `src/state/fontStore.ts` | `git mv src/components/A.tsx src/components/B.tsx`（两端路径都不在承重墙表） | **fast**（重命名本身不构成命中） |
| S2 | `src/app.css` 中 `border-radius: var(--qb-radius, 8px)` 行改值 | slow，证据带 app.css 行号 | `src/app.css` 只改 `.tag-row` 颜色，无 `qb-radius` 字样 | 不命中 S2 |
| S3 | 同时改 `src/lib/ipc.ts` + `src/components/X.tsx` + `src-tauri/src/api.rs` | slow（3 桶且两侧） | 只改 `src/lib/` 下 5 个文件 | 不命中 S3 |
| S4 | `package.json` devDependencies 加一行 | slow + 白名单判定 | 只改 `scripts` 字段（命令文本） | 不命中 S4 |
| S5 | `src/lib/ipc.ts` 的 `export interface FontFace` 加字段 | slow | `src/lib/faceName.ts` 内部私有函数改签名 | 不命中 S5 |
| S6 | 新增文件里出现 `data_root(` 调用 | slow | 新增文件里出现变量名 `data_roots` 以外的 `data_room` | 正则用词边界，不误伤 |
| **S6-b** | 在 `src-tauri/src/services/` 下新增文件写 `perm_for(` 调用 | 命中 S6 | `docs/` 下新增一页文档，正文出现 `PERMS` 与 `data_root(` 字面量 | **不命中**（`docs/**` 与 `*.md` 不在扫描范围；文档引用字面量≠权限变更） |
| S7 | 12 文件 / 640 行（含 2 个未跟踪新文件） | slow，证据 `12 文件/640 行` | 10 文件 / 500 行（等于阈值） | **不命中**（严格大于） |
| S9 | `store.rs` 中 `ZFM_DATA_DIR` 判定分支改动 | 升一级 / 已在 slow 加数据回归项 | 只改 `state.json` 里的**文案字段名**注释 | 剔除纯注释后再判，不命中 |
| **S9-b** | `src-tauri/src/store.rs` 改 `state.json` 读写路径 | 命中 S9 | ①`docs/` 下文档正文提到 `state.json`；②`data/` 之外无路径命中 | ①**不命中**（`docs/**` 不在扫描范围）；②不命中（`data/` 路径口径只认该前缀） |
| S10 | `installer.nsi` 任意行改动 | slow | `tools/nsis-fork-audit.js` 改动（非安装器产物） | 不命中 S10 |
| S11 | `tokens.css` 中 `--t-quick: 180ms` → `200ms` | slow + 跨仓契约义务 | `tokens.css` 只改注释 | 不命中 S11 |
| S12 | `CODEOWNERS` 增一行 | slow + 双人批准 | 改 `docs/agents/metrics.md`（非治理清单内） | 不命中 S12 |
| S8 | 任务卡 `S8=是` | slow | 任务卡 `S8=否` 且 STATE.md 无重试记录 | fast（若后续发现重试 → 归因 L6） |

## 6. S1 路径表（17 条，须与 `load-bearing.md` 末尾 fenced 块集合求差为空）

```
/src/main.tsx
/src/design/primitives/BootErrorBoundary.tsx
/src/state/fontStore.ts
/src-tauri/src/store.rs
/src-tauri/src/parser.rs
/src-tauri/src/api.rs
/src-tauri/src/installer.rs
/src-tauri/windows/installer.nsi
/.github/workflows/release.yml
/src/design/tokens.css
/src/design/springs.ts
/src/App.tsx            # 整文件命中（含 --qb-radius 写入点）
/src/app.css            # 例外：交 S2 条件判，不整文件命中
/src-tauri/src/window_round.rs
/src-tauri/src/window_dock.rs
/src-tauri/src/lib.rs
/src-tauri/src/services/fonts.rs
```

差异只有一处、且是**故意**的：`src/app.css`（12610 行）不整文件命中，否则"改一个颜色"也会被顶进 slow，fast lane 立刻被绕过（手册 3.3 原话：改一行文案也要走七步=成本倒挂）。除该例外的 16 条与 `CODEOWNERS` 逐条一致。

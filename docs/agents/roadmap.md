# FontManager 分期落地路线（roadmap）

> 产出人：架构（高见远）。依据《大型项目AI-Agent可控开发操作手册》第九部分，按本项目定制。
> 勘察日期：2026-11-26。所有"实测"均为本机 2026-11-26 亲测。
> 总原则（手册原话）：**先让 CI 化门禁自己跑起来，再谈七步流程的人工签字。** 一步上马全套七步的团队两周内必被人力成本架空。
> 待人裁决事项一律标注【建议，待人裁决】——只给方案不给结论。

---

## 分期总表（手册第九部分格式）

| 期 | 时间 | 做什么 | 验收指标 | 放弃/回退信号 |
|----|------|--------|---------|--------------|
| 0 | 本周 | 第〇部分 12 项清单落盘（AGENTS/DECISIONS/STATE/CODEOWNERS/rules 骨架 + CI 挂 M1/M6/M10/M11 子集）；**零人批准点** | 门禁命令 Agent 执行率 100%；有真实拦截案例（金丝雀注入一次坏 diff CI 能拦） | 第一周 lint 被手动豁免 >3 次 → 阻力在组织不在工具，先治理豁免流程 |
| 1 | 第 3-4 周 | 记忆层固化：G1–G7 门禁命令表（65 前端测试 + Rust 单测）进 AGENTS.md；DECISIONS.md 读取顺序验证（诈尸测试）；人写 1-3 条黄金路径冒烟 | 幻觉路径/重蹈覆辙类返工下降；冒烟连续两周稳定、flaky <5% | AGENTS.md 行数回升；规则文件 30 天未被加载 |
| 2 | 第 2 个月 | spec 门禁上线（第一处常规人批准点）+ fast/slow 双通道 + 任务卡全量化 + G1–G7 → M1–M14 映射落表 + 独立审查（先 100% 后视命中率调抽样） | 逃逸 bug 率/回滚率相对基线下降；审批中位 <30 分钟 | 审批平均 <30 秒 = 橡皮图章，立即收紧判级；中位 >2 小时且积压 >5 单 = 人审瓶颈，先降级批准点 |
| 3 | 第 3 个月起 | 影响分析（Agent 起草人审清单）+ CODEOWNERS 生效 + 机械防线全量上线（check-scope/doc-freshness 接入拦截、金丝雀扩面到承重墙/幻觉包名；落点已落地：`agent-gates.yml`，2026-11-26）+ 归因季度复盘 | 返工率下降；独立审查命中率 >10%；越界率 <5% | 合并冲突率上升 = 并行边界选错，退回串行；三期指标全无变化 = 冻结流程扩张，回退第 2 期形态运营 |

> 总原则（手册原话）：流程不是越多越好，是拦截了什么才作数。

以下为各期展开。

---

## 期 0（本周）：12 项清单落盘 = 工程师任务 #3 的范围

手册第〇部分 12 项，逐项定制到本仓库。**零人批准点，全部机械与一次性配置。**

| # | 动作 | 产出文件 | 完成判据 |
|---|------|---------|---------|
| 1 | 建 `AGENTS.md`（手册附录 G 模板，<150 行，红线挂执行者；命令节按"构建环境建议"一节填写） | `/AGENTS.md` | CI 行数检查 <150 通过 |
| 2 | 建 `DECISIONS.md`：把 inventory 第 3 节 10 条已确认决议 + 第 4 节红线按附录 H 格式写入（脱敏口径见待裁决 #2，**已于 2026-11-26 裁定：文件内脱敏、治理文件照常入库**） | `/DECISIONS.md` | ≥3 条历史决议（含日期）；实际可写 10 条 |
| 3 | 建 `STATE.md`（附录 F，空任务状态） | `/STATE.md` | 文件存在 |
| 4 | 承重墙清单**已由架构完成**（任务 #2 产出 ①）：`docs/agents/load-bearing.md` top-10 | 已落盘 | 每条含文件+不变量+下游功能+grep 证据 ✅ |
| 5 | 安装机械防线（**先落可用的子集**，见下方"期0防线子集"） | CI pipeline 修改 + `scripts/` 新建 | 注入一个坏 diff，CI 能拦（金丝雀试运行） |
| 6 | 配 `CODEOWNERS`：按 load-bearing.md 末尾的路径清单（owner 待人指定） | `/CODEOWNERS` | 清单内每个路径都有 owner |
| 7 | 建分支保护：CI 不绿不许合并 | GitHub 分支保护规则 | 手动验证一次 |
| 8 | 建 `docs/agents/rules/`、`docs/agents/playbooks/` 目录骨架（含 impact-analysis.md 三问模板） | 目录 + 模板 | 存在 |
| 9 | 单源投影：本仓库**无** CLAUDE.md/.cursorrules（实测），此项**跳过**并在 AGENTS.md 注明"如未来引入其他 Agent 工具配置文件，须走手册 2.5 单源投影" | 无产物 | N/A（实测确认现状） |
| 10 | 写第一条业务规则：`rules/render-guard.md`——inventory 第 5 节提名（2.4.4 装完打不开，"为动效删渲染守卫"），机械执行者 `tests/bootBoundary.test.ts`（实测 3 pass） | `docs/agents/rules/render-guard.md` | 含执行者字段 |
| 11 | 建 `CHANGELOG-agent.md` | `/CHANGELOG-agent.md` | 文件存在 |
| 12 | **新增独立**门禁 workflow：三个 job —— `m10-agents-md-budget`（AGENTS.md 行数 <150，M10）+ `m11-doc-freshness`（规则文件引用已删代码，M11，`scripts/check-doc-freshness.sh` 先做能跑的子集）+ `canary-m1`（金丝雀注入越界 diff，M1）。**不碰现有发版流水线**：`ci.yml` 与 `release.yml` 零改动（实测 `git status` 仅显示 `?? .github/workflows/agent-gates.yml`） | `.github/workflows/agent-gates.yml`（新文件） | 三个 job 绿灯 |

**期 0 防线子集**（现实约束：`cargo test` 一次全量构建在本机便携工具链下耗时长，M5/M8 的 import-linter、覆盖率不急于第一周全上；金丝雀 M1 已随 `agent-gates.yml` 的 `canary-m1` job 在期 0 上线）：

| 上线 | 防线 | 执行者 | 落点 |
|------|------|--------|------|
| ✅ 期0 | M1 越界（任务卡写入范围人肉比对为主；`scripts/check-scope.sh` 已落盘，接入拦截见期 3） | `canary-m1` job 注入越界 diff 验拦 + 任务卡写入范围 | `.github/workflows/agent-gates.yml`；pre-commit 一侧见期 3 建议 |
| ✅ 期0 | M6 新增依赖白名单 | 单独 diff `package.json`/`src-tauri/Cargo.toml` | `agent-gates.yml` 追加一步（`ci.yml` 不动） |
| ✅ 期0 | M10/M11 巡检 | `agent-gates.yml` 三个 job | 同上 |
| ⏳ 期2/3 | M2-M4（eslint no-empty-catch 等）、M5、M8、M13 | — | 按手册期次节奏 |

**期 0 验收指标**：门禁命令 Agent 执行率 100%；有真实拦截案例（金丝雀注入一次坏 diff）。
**期 0 放弃/回退信号**：第一周 lint 被手动豁免 >3 次 → 阻力在组织不在工具，先治理豁免流程（手册原文）。

---

## 期 1（记忆层固化）

**做什么**：
1. **门禁命令表固化进 AGENTS.md**——本机已实测可跑的命令（贴原始输出为完成证据）：

   | 门禁 | 命令 | 实测结果（2026-11-26） |
   |------|------|----------------------|
   | G1 九语文案齐全 | `pnpm i18n:check`（= `node check-locales.mjs`） | ✅ node 22.22.2 下 OK |
   | G2 类型+前端构建 | `pnpm build`（= `tsc && vite build`） | ✅ **已测**：`✓ built in 7.48s`，EXIT 0（node 22.22.2 + 便携 pnpm 10.33.0；QA 复验 `✓ built in 16.26s` / `BUILD_EXIT=0`，耗时随机器与热缓存波动） |
   | G3 前端单测 | `pnpm test`（= `node --test "tests/**/*.test.ts"`，65 个文件） | ✅ **全量已测**：`tests 517 / pass 516 / fail 0 / skipped 1`，2116ms，EXIT 0 |
   | G4 Rust 编译 | `cd src-tauri && cargo check --locked --all-targets` | ✅ **已测**：冷构建 `Finished dev profile … in 8m 42s`，EXIT 0（13 条既有 warnings，非新增）；工具链 cargo/rustc **1.99.1** + MSVC 14.44.35207 便携目录 |
   | G5 Rust 单测 | `cd src-tauri && cargo test --lib` | ✅ **已测**：`336 passed / 0 failed / 16 ignored`，1.30s，EXIT 0。ci.yml 不跑（只 cargo check），本地必跑；release.yml 发版时跑 `cargo test --locked`（2.8.0 实测口径） |
   | G6 安装器静默路径 | `node tools/check-silent-paths.mjs src-tauri/windows/installer.nsi` | ✅ FAIL 0 · WARN 2 · PASS |
   | G7 路线 C 开关 | `node tools/route-c.mjs --assert-on` | ✅ 输出 `on`，退出码 0 |

   > **数字口径**：上表是期 1 排期时的快照，**唯一权威副本在 `AGENTS.md` 门禁命令表**（含执行时机与公库 CI 覆盖范围）。两者不一致时以 `AGENTS.md` 为准。

2. **读取顺序验证**：新会话按 AGENTS.md → DECISIONS.md → STATE.md → 任务卡顺序读取；DECISIONS.md 收录 10 条决议后做一次"诈尸测试"——故意提一个已否决方案（如"匿名上传通道"），看 Agent 是否引用决议驳回。
3. 人写 1-3 条黄金路径冒烟（冷启动 → 主界面 → 速览切换 → 启停一个字体 → 退出），冒烟脚本列入承重墙。

**验收指标**：幻觉路径/重蹈覆辙类返工下降；冒烟连续两周稳定、flaky <5%。
**放弃/回退信号**：AGENTS.md 行数回升；规则文件 30 天未被加载。

---

## 期 2（判级与任务卡）

**做什么**：
1. **fast/slow 双通道 + 判级引擎（M15）**，本项目定制判级条件（在手册通用 7 条之上叠加项目红线）：
   - diff 触及 `docs/agents/load-bearing.md` 所列 17 个路径（M9 联动；`app.css` 特例：仅 `--qb-radius` 相关行命中升 slow）
   - 碰运行数据（`data/`、state.json、`ZFM_DATA_DIR`）＝ L0/L1 需求分级升一级
   - 碰插件权限（api.rs PERMS）、碰安装器（installer.nsi/release.yml）＝ 必 slow
   - 动效令牌数值变更（tokens.css/springs.ts）＝ 必 slow（跨仓契约：需同步 AssetManager 副本）
2. **任务卡模板启用**（手册附录 B）：写入范围 + 验收标准 + 证据要求（点名 G1–G7 哪条能证明完成）+ 禁止清单（Non-Goals 复制）。
3. **G1–G7 → 手册 M1–M14 映射落表**（实测核对）：

   | 项目门禁 | 映射到手册防线 | 备注 |
   |---------|--------------|------|
   | G1 i18n:check | 无直接对应（新增） | 可挂 M7 之外独立 CI step |
   | G2 pnpm build | M7 类（构建即验证） | 2.4.3 "vite build 失败 tauri build 用旧 dist"事故的防线 |
   | G3 前端 65 单测 | M7 测试数单调性 | 建议加计数防降 |
   | G4 cargo check | M7（CI 侧） | ci.yml:92 已有 |
   | G5 cargo test --lib | M7（本地防线） | release.yml 已加发版门禁 |
   | G6 check-silent-paths | M1 类越界/坏模式拦截 | ci.yml:70 已有 |
   | G7 route-c --assert-on | M14 类漂移防护 | ci.yml:75 已有 |
   | （无对应） | M1 越界 / M9 承重墙三问 / M10/M11 巡检 / M12 金丝雀 | M1 金丝雀+M10/M11 已于期 0 落在 `agent-gates.yml`（三个 job）；M9 三问与 check-scope 拦截在期 2/3 补齐 |

4. spec 门禁上线（第一处常规人批准点）；独立审查先 100% 后视命中率调抽样。

**验收指标**：逃逸 bug 率/回滚率相对基线下降；审批中位 <30 分钟。
**放弃/回退信号**：审批平均 <30 秒 = 橡皮图章，立即收紧判级；中位 >2 小时且积压 >5 单 = 人审瓶颈，先降级批准点。

---

## 期 3（机械防线上线）——原待裁决 #5 的方案已落地：`agent-gates.yml`（2026-11-26）

**做什么**：check-scope / check-doc-freshness / 金丝雀落 CI 还是 pre-commit。

**推荐方案**：**双落点，CI 为主、pre-commit 为辅**，理由：
1. **CI 为主（落点：`.github/workflows/agent-gates.yml`，**不碰** `ci.yml` / `release.yml`）**——本项目已有成熟 Windows-only Actions（ci.yml 5 步 + release.yml 全链），期 0 已新建独立 `agent-gates.yml` 承载门禁 job，天然对 PR 生效、不依赖每个贡献者本地装钩子；发版互斥锁（"正在发版或打包中"）在 GitHub 侧用 release tag 前置检查延续（本地锁文件机制在多人/多机下已不可靠）。
2. **pre-commit（husky 或 cargo hook）只挂"快而本地必有"的**：check-scope（越界即时打回，秒级）、AGENTS.md 行数。`cargo check/test` **不进 pre-commit**——本机构建一次数分钟（G4 冷构建实测 8m42s），挂在提交钩子上会被绕过（红灯疲劳），保持"本地必跑 + 贴原始输出"的流程纪律而非钩子。
3. **金丝雀（M1）进 CI**：`agent-gates.yml` 的 `canary-m1` job 已落盘，注入坏 diff（越界 diff、承重墙文件 diff 无三问标签、幻觉包名），门禁必须拦；canary 穿透 = 门禁失效，全体系降级人工模式。

**验收指标**：返工率下降；独立审查命中率 >10%；越界率 <5%。
**放弃/回退信号**：合并冲突率上升 = 并行边界选错，退回串行；三期指标全无变化 = 冻结流程扩张，回退第 2 期形态运营。

---

## 构建环境（待裁决 #4 → **已实测关闭**）

> **数字口径**：环境与门禁数字的**唯一权威副本在 `AGENTS.md` 门禁命令表与「Rust 侧实测环境」小节**；本节只留结论与做法，数字如与之不一致，一律以 `AGENTS.md` 为准（本节 2026-11-26 晚已按此原则去重）。

**结论（2026-11-26 实测）**：
- 系统 PATH 里的 node：**v22.22.2**（package.json `engines` 要求 ≥24，但 G1/G3/G6/G7 四条门禁在 node 22 下全部实测通过；node 24 仅 CI runner 与 engines 声明要求，本地 22 可跑）
- **pnpm / cargo / rustc 均不在 PATH**：均为便携工具链，跑门前先 `source <共享工具链>/Fonts工程文件/env.sh`（只读引用，禁止搬动/修改该目录）。版本与 MSVC 版本号见 `AGENTS.md`「Rust 侧实测环境」。
- **G4/G5 已跑通**（冷构建 EXIT 0；`cargo test --lib` 全绿，含 16 ignored）。因此「cargo 侧未跑通 / 需 MSVC 故不可验」的旧表述**已废**——MSVC 只是环境前置，已实测可用。
- 新仓库**未落** cargo 配置重定向文件（`src-tauri` 下无 `.cargo` 配置，实测）；`cargo metadata --locked` 成功，crates.io 直连可下载——镜像不是硬依赖。

**推荐方案**：新仓库新增 `build-env.cmd` / `env.sh` 两份引导脚本（照抄旧工程 `Fonts工程文件` 下同名脚本逻辑，改 root 指向旧工具链目录），配 `src-tauri/.cargo/config.toml` 只做两件事：`target-dir` 指到本仓库内（如 `../target`，别再共享旧仓 rust-target 缓存，避免两仓互踩）+ `git-fetch-with-cli`。rsproxy 镜像**可选**（实测直连可用，首次构建慢一些）。
**理由**：①共享工具链是历史红线"禁止搬动 env/vs2022"，不搬则必须靠脚本引用；②工具链与仓库解耦（新仓库无任何二进制依赖，保持可克隆性）；③CARGO_HOME 共享意味着 registry 缓存共用，可接受（只读缓存）。
**替代方案**：`git fetch --unshallow` 后把旧仓当唯一真源继续在旧目录开发（不推荐，与"Manager 项目"目录体系相悖）。

**其他待裁决关联**：
- #1 浅克隆取不回 2.8.0 删掉的设计文档：期 1 前应 `git fetch --unshallow`【建议，待人裁决】；在 unshallow 之前，任何"从 git 历史取回文档"的操作都不可依赖。
- #2 记忆文档进不进 git：**已由用户 2026-11-26 裁定，不再是待裁决项。** 结论：治理文件（`AGENTS.md`/`DECISIONS.md`/`STATE.md`/`CHANGELOG-agent.md`/`CODEOWNERS`/`docs/agents/`/`docs/qa/`/`scripts/`/`.github/workflows/agent-gates.yml`）**按手册纳入仓库版本控制**；如确需脱敏，**在文件内脱敏**（去掉内网绝对路径、令牌、发布凭据），**不得**用 `.gitignore` 或 `.git/info/exclude` 把治理文件排除出库（依据：`DECISIONS.md` 首条，2026-11-26 裁定；技术原因：`.gitignore` 本身是已跟踪文件，改它必然产生公库可见改动，与"公库零痕迹"目的自相矛盾）。提交时机由用户确认。
  - **【已废】** 本行早期版本的旧口径「公开仓放脱敏版、敏感版放 `docs/agents/` 并 `.gitignore` 排除、CI 巡检只对公开版跑」**已作废**，与 `DECISIONS.md` 首条直接冲突，任何人不得再提。保留此标注仅为防止该方案诈尸。
- #7 插件仓（Manager-Plugin/Manager-Workshop）不在本次整理范围：本 roadmap 只覆盖主程序仓；插件仓如纳入，另起一份 LB 清单（registry 仓推 main 即发版的互斥锁是那边的承重墙）。

---

## 任务分解汇总（给工程师排期的锚点）

| 期 | 任务数 | 依赖 |
|----|--------|------|
| 期 0 | 12 项清单 = 任务 #3（一次交付，1-2 天） | 无（本文件 + load-bearing.md 为输入） |
| 期 1 | 3 项（门禁命令表 / 读取顺序验证 / 黄金路径冒烟） | 期 0 |
| 期 2 | 4 项（判级引擎 / 任务卡模板 / G→M 映射 / spec 门禁） | 期 1 |
| 期 3 | 3 项（check-scope 双落点 / doc-freshness 接入拦截 / 金丝雀扩面） | 期 2，方案已落地：`agent-gates.yml`（2026-11-26）；金丝雀基础版已于期 0 随该文件上线 |

后续每一项变更走 fast/slow 双通道；动承重墙先三问。**流程不是越多越好，是拦截了什么才作数。**

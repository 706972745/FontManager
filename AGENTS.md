# FontManager

Windows 桌面字体管理器（预览 / 整理 / 启停 / 安装字体），GPL-3.0 开源。Tauri 2 + React 19 + TypeScript + Vite + Zustand + motion，Rust 后端（`src-tauri/src/` **50** 个 `.rs` 文件，实测 2026-11-26）。包管理器 pnpm（10.33.0，Node ≥24）。
**标准依据：《大型项目AI-Agent可控开发操作手册（交付版）》为唯一权威**（2026-11-26 用户裁定，此前的旧项目标准全部作废，见 `DECISIONS.md`）。

## 命令

### 构建环境（本机实测 2026-11-27）

- 系统 PATH 里的 Node 为 v22.22.2；`engines` 声明 ≥24（CI runner 用 Node 24）。G1/G3/G6/G7 在 Node 22 下实测全绿。
- **pnpm 与 cargo 不在 PATH**：均为便携工具链，跑命令前先 `source` 引导脚本（两项目共用，**只读引用**：不许 `rustup update` / `cargo install` / `npm -g install`，不许往 `env/` 里装东西）。

  ```bash
  source "E:/Users/87557/文档/wordbuddy/Manager 项目/toolchain/env.sh"
  ```

  实测可用（2026-11-27 新落点）：`cargo 1.99.1` / `rustc 1.99.1` / `pnpm 10.33.0`（版本由 `package.json` 的 `packageManager` 决定）/ `cl 19.44.35229` / `link`（link-shim 里的 lld）。脚本把 `env/cargo/bin`、`env/bin`、`env/link-shim`、MSVC `bin/Hostx64/x64` 前置进 PATH，并设 `INCLUDE` / `LIB` 指向 `vs2022` 的 MSVC 头库 + `env/xwin/splat` 摊开的 Windows SDK 10.0.26100（**库目录名是 `x86_64`，不是 `x64`**）。
- 该目录原先在 `软件\fillsFontManager\Fonts工程文件`，2026-11-27 随旧工程目录被删进回收站（`env.sh` 一并丢失，现为照本节记录重建）；数据目录已恢复到 `Manager 项目\toolchain`，约 7.5 GB。**从回收站或别处拷这套目录必须 `robocopy /E /XJ`** —— `env/xwin/splat` 里有 junction，不加 `/XJ` 会把 0.60 GB 抄成 22–24 GB（踩过）。

### 一次性准备

```bash
pnpm install --frozen-lockfile   # 首次必需：未装依赖时前端单测会因找不到 react 而红
                                 # 安装期其它平台可选包 ETIMEDOUT 告警可忽略（不影响 Windows 构建）
```

### 门禁命令表（依据手册第五部分 5.1 + 第一部分 1.2 的 M 编号）

**完成任务前必须逐条跑过并把原始输出贴进任务卡/PR，转述「全绿」不算证据；跑不通自己修。**
`执行时机`：`本地必跑` = 每次收工前自己跑；`发版前` = 打包前置动作；`CI` = 公库 GitHub Actions 已接线；`本地仅` = 公库无对应 job，只在本地执行。

| # | 命令 | 预期结果（拦什么） | 执行时机 | 最后实测（2026-11-26 本机） |
|---|------|------------------|---------|---------------------------|
| G1 | `pnpm i18n:check`（=`node check-locales.mjs`） | `OK`，9 个语言包以 `en.json` 为基准、其余 8 个 `complete` | 本地必跑 | `OK`；8 个全 100%。各语言键数因复数类别而不同（de 1351 / es 1368 / fr 1368 / pt-BR 1368 / ru 1385 / ja·zh-CN·zh-TW 1334），以脚本输出为准 |
| G2 | `pnpm build`（=`tsc && vite build`） | 类型错 + 构建错；必须看到 `✓ built in …`（2.4.3「发出去还是旧前端」事故的防线） | 本地必跑 · 发版前 · CI | `✓ built in 7.48s`，EXIT 0 |
| G3 | `pnpm test`（=`node --test "tests/**/*.test.ts"`，65 个文件） | 全绿，`fail 0`；测试数不得较上次下降（手册 M7 单调性） | 本地必跑 · CI | `tests 517 / pass 516 / fail 0 / skipped 1`，2116ms |
| G4 | `cd src-tauri && cargo check --locked --all-targets` | 编译错（含测试代码），`Finished` + EXIT 0 | 本地必跑 · CI | `Finished dev profile … in 8m 42s`，EXIT 0，13 warnings（冷构建，详见下方「Rust 侧实测环境」） |
| G5 | `cd src-tauri && cargo test --lib` | Rust 单测全绿。**公库 CI 不跑，本地唯一防线** | 本地必跑 · 发版时 `release.yml` 跑 `cargo test --locked` | `336 passed / 0 failed / 16 ignored`，1.30s |
| G6 | `node tools/check-silent-paths.mjs src-tauri/windows/installer.nsi` | `FAIL 0`（安装器 `/S` 静默路径阻塞，手册 M2 同类） | 本地必跑 · CI | `FAIL 0 · WARN 2 · PASS`，EXIT 0 |
| G7 | `node tools/route-c.mjs --assert-on` | 输出 `on`，EXIT 0（路线 C 开关必须开） | 本地必跑 · CI | `on`，EXIT 0 |
| M1 | `bash scripts/check-scope.sh <任务卡.md>` | `通过`+EXIT 0；出现范围外文件 → `越界文件清单`+EXIT 1（整体打回） | 本地仅（每个任务收工前） | 正向 EXIT 0；反向故意写窄范围 → EXIT 1 并列出越界文件 |
| M10 | `wc -l AGENTS.md` | < 150 行 | 本地仅 · 本地巡检 | 74 行 |
| M11 | `bash scripts/check-doc-freshness.sh` | `无失效引用`+EXIT 0（规则/文档不得引用已删文件） | 本地仅 · 本地巡检 | 85 条路径引用、0 失效，EXIT 0（新增 `rules/github-upload.md` 后由 60 升至 85） |
| M15 | `bash scripts/triage.sh --base HEAD --card <任务卡.md>` | 一行判级结论（可直接贴进任务卡「通道」）：`判级：fast（未命中 S1–S12；diff N 文件/M 行…）` 或 `判级：slow（命中 S12 …；S7 …）`。EXIT **0=fast / 1=slow / 2=用法错**（2 绝不静默放行）。改规则或脚本后先跑 `bash scripts/triage-selftest.sh` | 本地必跑（**写任务卡之前**） | 对本卡：slow（S12 治理文件 + S7 规模；S6/S9 命中在自测夹具，见卡内「判级留痕」）；selftest 截至 2026-11-26 实测 `PASS 35 / FAIL 0`，EXIT 0 |
| spec | `bash scripts/check-spec.sh --spec <spec.md>` | slow lane ① 门禁（手册里无 M 编号，属人批准点）：9 字段非空 + 过期时间 ≥ 今天 + 人签非占位 + 承重墙对账；全过 `通过`+EXIT 0，任一失败逐条 `✗`+EXIT 1，用法错 EXIT 2 | 本地必跑（slow lane ① 收工前） | 四态实测 1/1/0/1；`.spec/governance-phase2/spec.md` 因「人签=____」判红 —— **设计意图，等人签** |
| M6 | `node scripts/check-deps.mjs --base HEAD` | `PASS`；新增/升级依赖、锁文件漂移 → `FAIL n` 并点名包名（白名单 `scripts/deps-allowlist.txt`，手册 M6） | 本地必跑 · CI（`m6-deps`） | 主仓空跑 `PASS`/EXIT 0；selftest 全绿（用例数以脚本输出为准；C2 新增 `axios` → `FAIL 1`，C7 仅锁文件变化 → `FAIL 1`） |
| M2/M3 | `node scripts/check-silent-errors.mjs --base HEAD` | `PASS`；**新增行**出现空 catch / catch 只 return null / 新增 Rust 空 arm → `FAIL n` 并点名 `file:line`（存量 189 处冻结不判：空 catch 66 / 只 return 10 / `.catch` 静默 111 / Rust 空 arm 2；见 `docs/agents/gates-map.md` §5，手册 M2/M3） | 本地必跑 · CI（`m2-silent-errors`） | 主仓空跑 `PASS`/EXIT 0；selftest 全绿（用例数以脚本输出为准）；`scripts/canary/bad-diff-silent-catch.patch` 金丝雀 → `FAIL 1` 并点名补丁里的目标文件第 8 行 |

非门禁工具（按需）：`node tools/check-panel-i18n.mjs`、`node tools/build-workshop-panel.mjs`、`node tools/nsis-fork-audit.js`。

#### Rust 侧实测环境（G4 / G5）

- 实测版本（2026-11-26）：`cargo 1.99.1` / `rustc 1.99.1`；MSVC **14.44.35207**，`link.exe` / `cl` 均可解析。文件系统时间与版本以当次 `cargo --version` 输出为准。
- **G4** 冷构建（目标目录为空）→ `Finished dev profile [unoptimized + debuginfo] target(s) in 8m 42s`，EXIT 0，`fontmanager (lib)` 13 warnings / `(lib test)` 12 warnings（均为既有 warning）。首次约 9 分钟，之后增量秒级。
- **G5** 复用 G4 的构建产物，**必须自己跑**（公库 CI 不跑，见 `DECISIONS.md` 历史小节与手册 M7 取舍）。
- 本仓**未落** cargo 配置重定向文件（`src-tauri` 下无 `.cargo` 配置，实测），产物落在默认目标目录（已在 `.gitignore`）。

#### 公库 CI 覆盖范围（别虚报绿灯）

公库当前只有已 push 的 `.github/workflows/ci.yml` 与 `release.yml` 两条流水线，覆盖 G2 / G3 / G4 / G6 / G7。**G1 与 G5 公库不跑**；`agent-gates.yml`（本地已落盘、`main` ahead 4 未 push）覆盖 M10 / M11 / M15 / spec / M6 / M2-M3 + canary-m1，**推送后才生效**；`M1` 真实 PR 拦截仍未接线（只有 canary 反证）。**「CI 绿灯」只能指真实跑过的流水线结果，不许拿本地门禁冒名。**

## 红线（违反即打回，括号内为机械执行者）

- 修改 `docs/agents/load-bearing.md` 所列承重墙文件前必须过三问 + 人工批准（`docs/agents/playbooks/impact-analysis.md` 三问记录 + `CODEOWNERS` review，手册 M9）
- 越界改动整体打回，不解释；diff 文件清单 ⊄ 任务卡「写入范围」即整单退回（`scripts/check-scope.sh`，手册 M1）
- 没有写入范围不许开工：动手前必须有任务卡写明「写入范围 + 验收标准 + 证据要求」（任务卡模板 `docs/agents/playbooks/`）
- 禁止新增/升级依赖（`scripts/check-deps.mjs` 单独 diff `package.json` / `src-tauri/Cargo.toml` / 锁文件，非白名单即红，手册 M6）
- 禁止吞错：`except: pass`、空 catch、吞错返回 `null`/`None`（`scripts/check-silent-errors.mjs` 只判新增行；安装器侧 `tools/check-silent-paths.mjs`，手册 M2/M3）
- 禁止为动效/观感删除渲染守卫或提前返回；render 异常必须经 `BootErrorBoundary` 可见兜底，不许白屏干等（`tests/bootBoundary.test.ts`，实测 3 pass；规则 `docs/agents/rules/render-guard.md`）
- 每会话开工必读（顺序固定，手册 2.1）：① 本文件 → ② `DECISIONS.md` → ③ `STATE.md` → ④ 按需 `docs/agents/rules/<本任务涉及域>.md` → ⑤ 模块级 AGENTS.md（本仓无，实测） → ⑥ 影响分析阶段读 `docs/agents/load-bearing.md`。`DECISIONS.md` 优先级高于任何「看起来更合理」的新方案（人工 review + `scripts/check-doc-freshness.sh` 巡检）

## 指针

- **总导航 `docs/agents/INDEX.md`**（每份内部文档「是什么 / 谁何时读 / 对应手册哪章」+ 与手册 1.1 的差异附注；增删文档必须同步改它）
- 业务规则 `docs/agents/rules/`（当前 2 条：`render-guard.md`、`github-upload.md`——后者规定「公开仓只放源码+说明，治理体系只进私有仓」，**任何 push 前必读**）
- **判级**：规则 `docs/agents/triage-rules.md`（S1–S12，唯一权威；**版本号以该文件首行为准，此处不维护副本**）→ 执行者 `scripts/triage.sh`（自测 `scripts/triage-selftest.sh`）；门禁映射表 `docs/agents/gates-map.md`
- **任务卡与 spec 载体**：已启用任务卡 `docs/agents/cards/`（模板 + 影响分析）｜spec 目录 `.spec/`（模板 + `<feature-kebab>/spec.md`，人签前 `scripts/check-spec.sh` 判红）
- 承重墙 `docs/agents/load-bearing.md`（LB-01~LB-10）｜冷启动盘点 `docs/agents/inventory.md`｜分期路线 `docs/agents/roadmap.md`｜度量与归因 `docs/agents/metrics.md`
- 决议 `DECISIONS.md`｜任务状态 `STATE.md`｜变更日志 `CHANGELOG-agent.md`
- 模板：影响分析 / 任务卡 / 回归清单 → `docs/agents/playbooks/`；门禁脚本与金丝雀 → `scripts/`
- 手册原文只读，位置与「唯一权威」声明见 `DECISIONS.md` 首条

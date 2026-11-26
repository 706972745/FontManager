# 门禁映射（G1–G7 → M1–M15）

> 产出人：架构（高见远）。依据《大型项目AI-Agent可控开发操作手册（交付版）》第一部分 1.2（机械防线 M1–M14）、第三部分 3.2（M15）、第五部分 5.1、第九部分（分期）。
> 上游：`roadmap.md` 期 2 第 3 项草稿表、`AGENTS.md` 门禁命令表（数字唯一权威副本）、`load-bearing.md` LB-06。
> **本表为实测核对后重写，不照抄 roadmap 草稿**（勘误见 §4）。核对日期：2026-11-26，仓库 `3b2c3a9`。行号均为当日 `sed -n` 亲验（§5 贴原始输出）。
> 状态图例：🟢 已上线-机械拦截（真实 PR/推送必过）｜🟡 有执行者但覆盖不全或未进 CI｜🔴 缺口（无执行者）。**"不适用"条目的理由写在「补齐期次」列，不计入缺口数。**

## 1. G1–G7 → M1–M15 映射

| G | 命令 | 映射 M | 映射理由（一句） | 实际执行位置（实测） | 覆盖 |
|---|------|--------|------------------|---------------------|------|
| G1 | `pnpm i18n:check`（`node check-locales.mjs`） | 手册无对应（本项目新增） | 九语言包键集与 `en.json` 对齐，M1–M14 里没有"文案完整性"这一项 | **仅本地**（`package.json` scripts；`ci.yml` 无 step） | 🟡 |
| G2 | `pnpm build`（`tsc && vite build`） | M7（构建即验证）+ M3（`tsc strict`） | 类型不通过/构建失败即红；2.4.3「发出去还是旧前端」事故的正面防线 | `ci.yml` job `check`（:34）· step「类型检查 + 前端构建」:83–84 | 🟢 |
| G3 | `pnpm test`（`node --test`，65 文件） | M7（测试必跑） | 真实执行测试；但 M7 的另一半"测试数单调性"无基线文件 | `ci.yml` job `check` · step「前端单测」:86–87 | 🟡 |
| G4 | `cd src-tauri && cargo check --locked --all-targets` | M7（CI 侧编译） | Rust 编译错含测试代码一并拦 | `ci.yml` job `check` · step「Rust 编译检查」:90–92 | 🟢 |
| G5 | `cd src-tauri && cargo test --lib` | M7（本地防线） | 公库不跑，本地唯一防线；发版层另有补强 | **仅本地** + `release.yml` step「Rust 单测（发版门禁）」:119–121（发版时跑 `cargo test --locked`） | 🟡 |
| G6 | `node tools/check-silent-paths.mjs src-tauri/windows/installer.nsi` | M2/M3 类（静默失败，安装器侧子集） | 拦的是 `/S` 区段未走 `${If} ${Silent}` 分流 → 静默更新永久挂死，属"无声失败"而非越界 | `ci.yml` job `check` · step「安装器静默路径护栏」:70–71 | 🟢 |
| G7 | `node tools/route-c.mjs --assert-on` | M14 类（漂移防护，本项目转义为开关值漂移） | 同一个"已确认状态被悄悄改回去"的失效形态；本项目对象是路线 C 开关而非双规则文件 | `ci.yml` job `check` · step「路线 C 开关必须开启」:75–76 | 🟢 |

> 公库口径别虚报：G1 / G5 公库不跑；G2/G3/G4/G6/G7 在 `ci.yml`；M10/M11/金丝雀在 `agent-gates.yml`（与 `AGENTS.md`「公库 CI 覆盖范围」一致）。

## 2. M1–M15 覆盖矩阵

| M | 手册名称 | 本项目落点（文件 / job / 脚本；无则"缺口"） | 状态 | 补齐期次 |
|---|---------|------------------------------------------|------|---------|
| M1 | 越界改动（diff ⊄ 写入范围） | `scripts/check-scope.sh`（222 行，实测正向 EXIT 0 / 反向 EXIT 1）；CI 侧只有 `agent-gates.yml` job `canary-m1`（:85）在金丝雀里**反证**它能拦，真实 PR 无拦截 step | 🟡 | 期 2（`check-scope.sh` 接进 PR；pre-commit 见期 3 建议） |
| M2 | 静默失败 / 空 catch | **缺口**：仓库无 eslint / 无 ruff（实测 `devDependencies` 仅 5 项，无任何 lint 工具）；只有 `tools/check-silent-paths.mjs` 覆盖安装器一角 | 🔴 | 期 3（需先引入 lint 工具链，属"加工具"变更，不在期 2 范围） |
| M3 | 返回值裸 null/None 吞错 | `tsconfig.json` `strict: true` 已开、经 G2（`ci.yml`:83–84）执行；**未开** `noImplicitReturns`，Rust 侧无 clippy 门禁 | 🟡 | 期 3（与 M2 同批；开 `noImplicitReturns` 需先清存量） |
| M4 | Mock 越权 | 缺口（无 mock 白名单 lint） | 🔴 | 期 3 |
| M5 | 依赖方向违规 | 缺口（无 import-linter / depcruise；Rust 侧无 cargo-deny） | 🔴 | 期 3（TS 与 Rust 均无现成对应工具，需选型）【建议，待人裁决】 |
| M6 | 新增依赖 | 缺口：**无任何白名单 job**（`package.json` / `pnpm-lock.yaml` / `Cargo.toml` 均无 diff 检查）。判级侧由 `triage-rules.md` **S4** 顶住"进 slow"，但无机械白名单 | 🔴 | 期 2（见 §3 第 2 行） |
| M7 | 测试未真实执行 | 必跑部分 🟢：`ci.yml`:86–87（前端）、:90–92（编译）；单调性部分**缺口**（无测试数基线快照，`tests 517` 是文档快照不是门禁） | 🟡 | 期 2（单调性基线；65 文件→数一次落快照即可） |
| M8 | diff 覆盖率 ≥90% | 缺口（无覆盖率工具、无基线） | 🔴 | 期 2（**手册第九部分期 2 明文列了 diff 覆盖率门禁**，roadmap 期 2 四项漏列，见 §4 勘误 6） |
| M9 | 承重墙被改未走三问 | `CODEOWNERS`（50 行，17 路径全覆盖）已落盘 + `playbooks/impact-analysis.md` 三问模板已备；**CI 无"PR 无三问标签即红"检测**；判级侧由 **S1/S2** 顶路徑级一半 | 🟡 | 期 2（S1 路徑级）+ 期 3（PR 标签机械化） |
| M10 | AGENTS.md 膨胀 <150 行 | `agent-gates.yml` job `m10-agents-md-budget`（:50）；实测 AGENTS.md **72** 行（2026-11-26 复测） | 🟢 | — |
| M11 | 规则/文档过期 | `scripts/check-doc-freshness.sh`（133 行）+ `agent-gates.yml` job `m11-doc-freshness`（:71）；实测 **54** 条引用 0 失效（2026-11-26 复测） | 🟢 | — |
| M12 | 门禁自身失效（金丝雀） | `agent-gates.yml` job `canary-m1`（:85，**仅 schedule + 手动**，:88 条件）；覆盖面 1/3：越界 ✅、空 catch ⏳（`scripts/canary/bad-diff-silent-catch.patch` 已备未接线）、幻觉包名 ⏳ | 🟡 | 期 3（扩面需 M2/M6 先上线） |
| M13 | flaky 测试 | 缺口（无重跑两次比对 / 隔离舱） | 🔴 | 期 3 |
| M14 | 双规则文件漂移 | **不适用**：实测仓库无 `CLAUDE.md` / `.cursorrules`（`roadmap.md` 期 0 第 9 项已确认），单源投影无对象；G7 是同一失效形态的转义实例 | 🔴 | 不适用（理由：无投影对象。若未来引入其他 Agent 工具配置文件，按手册 2.5 建投影脚本 + 期 3 接线） |
| M15 | 判级引擎（必须是代码） | `docs/agents/triage-rules.md`（S1–S12，S-1.3）已落盘；执行者 `scripts/triage.sh` 已落盘，QA 独立跑 14 个判级用例全对（`scripts/triage-selftest.sh` 自测）；已知假阳见 §3 #8（本期不修） | 🟢 | 期 2 **已上线**（2026-11-26） |

> 单列说明：**spec 门禁**（slow lane ①，`.spec/<feature>/spec.md` + 人签）在手册中**不是 M 编号**，属九步流程的常规人批准点，不计入 M1–M15 矩阵。本仓 `.spec/` 于期 2 首次建立，执行者由工程师本轮落地。
> 计数：🟢 3 项（M10/M11/M15）｜🟡 5 项（M1/M3/M7/M9/M12）｜🔴 7 项（M2/M4/M5/M6/M8/M13/M14），其中 M14 为"不适用"，**实质缺口 6 项**。

## 3. 缺口清单（按"拦截价值 ÷ 实现成本"排序）

| # | 缺口 | 为什么还没做 | 风险 | 建议补齐期次 |
|---|------|-------------|------|-------------|
| 1 | M9 三问机械化（PR 无三问标签即红） | CODEOWNERS 已落盘但**分支保护属人工 GitHub 设置**；标签检测需 workflow 读 PR labels | 承重墙被改仍可靠"忘了走三问"过闸；S1 只保证"进 slow"，不保证"三问已填" | 期 2 路徑级 + 期 3 标签级 |
| 2 | M6 新增依赖白名单 job + 幻觉包名金丝雀 | 期 0 计划写的是"`agent-gates.yml` 追加一步"，**实测该文件只有 3 个 job，无此 step**（勘误 1） | 幻觉包名（不存在的包）能静默混进 `package.json`；M12 金丝雀缺一条腿 | 期 2（白名单 job + `canary-m6`） |
| 3 | diff 覆盖率门禁（M8） | 手册期 2 列了，roadmap 期 2 四项未列（勘误 6）；且需先有覆盖率工具与基线 | 新增代码零测试也能合并；"改一行删三行"的假覆盖无人拦 | 期 2（前端 `--experimental-test-coverage` 起步，Rust 侧 `cargo llvm-cov` 另议）【建议，待人裁决】 |
| 4 | M2 空 catch 金丝雀 | 仓库**无 lint 工具**（实测无 eslint/ruff），补丁 `scripts/canary/bad-diff-silent-catch.patch` 已备但无门禁可测 | AGENTS.md 红线「禁止吞错」目前**没有任何机械执行者**——红线是空头承诺 | 期 3（先引 lint） |
| 5 | M12 金丝雀扩面（承重墙 / 幻觉包名） | 依赖 M2、M6 先上线；`canary-m1` 是"门禁的防线"已跑通，但只证明 M1 一条 | canary 穿透只会被"越界"这一面发现，另外两面失效无人知 | 期 3 |
| 6 | M5 依赖方向契约 | TS 与 Rust 两侧都无开箱工具（import-linter 是 Python 生态） | `src/lib/` 84 文件间依赖可能反向（组件层被 lib 反向 import），靠人看 | 期 3（选型 depcruise / 自写 3 条正则规则）【建议，待人裁决】 |
| 7 | M13 flaky 隔离舱 | 需先有稳定的 CI 历史数据判断 flaky；当前 `agent-gates.yml` 首次推送尚未验证（文件头 TODO） | 偶发红被当噪声，红灯疲劳（手册 7.3） | 期 3（先跑满 4 周再上） |
| 8 | **M15 已知假阳**：判级自测脚本夹具含 `PERMS` / `state.json` 字面量 → 自命中 S6 / S9 | **本期裁定不修**（2026-11-26）：①**幂等**——该任务已因 S12 判 slow，S6/S9 重复命中不改变通道、不改变后果，修它零收益；②**无产品面影响**——`docs/**` 与 `*.md` 已被 S-1.1 排除，真实产品 diff 出现 `PERMS` / `state.json` 本来就该拦，仅剩"改判级自测脚本"这一种触发场景，频率极低；③**行级标记修法（`# triage-fixture:` 行豁免）是个后门**，等于给 Agent 一把"给自己代码打标记就免检"的钥匙，已一律否掉 | **无**（重复命中不改变通道）；唯一代价是该类任务的判级留痕多两行噪声 | 暂不修。若将来持续摩擦，**只允许"整文件路径排除"这一种窄口径**（仅 `scripts/triage-selftest.sh`），且必须在 `triage-rules.md` §4 记明"此文件不得承载任何产品逻辑"。**禁止行级标记豁免（可被滥用为后门）**。期 3 视摩擦再定 |

## 4. 对 `roadmap.md` 期 2 草稿表的实测勘误（6 处）

1. **M6 被误记为"期 0 已上线"**：`roadmap.md` 期 0 防线子集表把 M6 标 ✅ 期 0、落点"`agent-gates.yml` 追加一步"。实测该文件仅 3 个 job（`m10-agents-md-budget` / `m11-doc-freshness` / `canary-m1`），**无依赖 diff step** → M6 实为 🔴 缺口，转期 2。
2. **G3 → "M7 测试数单调性"**：实测 `ci.yml`:86–87 只跑 `node --test`，**无计数基线、无下降断言** → M7 拆成"必跑 🟢 / 单调性 🔴"，不是一条已完成映射。
3. **G6 → "M1 类越界/坏模式拦截"**：实测该脚本拦的是安装器 `/S` 静默路径未分流（**M2/M3 静默失败类**），与越界无关；M1 由 `check-scope.sh` 承担。映射改正。
4. **G1 → "可挂 M7 之外独立 CI step"**：实测 `ci.yml` 无 G1 step，公库不跑（`AGENTS.md`「公库 CI 覆盖范围」同口径）→ 从"建议挂"改为"仅本地 🟡"。
5. **"M1 已于期 0 落在 `agent-gates.yml`"**：`canary-m1` 是**金丝雀**（测门禁自己，且仅 schedule/手动触发），M1 本体在真实 PR 上**不拦** → M1 状态 🟡，非已上线。
6. **期 2 漏列 diff 覆盖率门禁（M8）**：手册第九部分期 2 明确提出，roadmap 期 2 四项（判级/任务卡/映射/spec）未含 → 建议补入期 2 或显式降级到期 3 并写明理由。

## 5. 实测核对原始输出（2026-11-26）

```
$ sed -n '34p;70,71p;75,76p;83,84p;86,87p;90,92p' .github/workflows/ci.yml
  check:
      - name: 安装器静默路径护栏
        run: node tools/check-silent-paths.mjs src-tauri/windows/installer.nsi
      - name: 路线 C 开关必须开启
        run: node tools/route-c.mjs --assert-on
      - name: 类型检查 + 前端构建
        run: pnpm build
      - name: 前端单测
        run: node --test "tests/**/*.test.ts"
      - name: Rust 编译检查（含测试代码）
        run: cargo check --locked --all-targets

$ grep -n "runs-on: ubuntu-latest" .github/workflows/agent-gates.yml
52:    runs-on: ubuntu-latest
73:    runs-on: ubuntu-latest
87:    runs-on: ubuntu-latest     ← 三个 job，第 4 个 job 不存在（M6 勘误依据）

$ grep -n "cargo test" .github/workflows/release.yml
121:        run: cargo test --locked
```

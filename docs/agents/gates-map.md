# 门禁映射（G1–G7 → M1–M15）

> 产出人：架构（高见远）。依据《大型项目AI-Agent可控开发操作手册（交付版）》第一部分 1.2（机械防线 M1–M14）、第三部分 3.2（M15）、第五部分 5.1、第九部分（分期）。
> 上游：`roadmap.md` 期 2 第 3 项草稿表、`AGENTS.md` 门禁命令表（数字唯一权威副本）、`load-bearing.md` LB-06。
> **本表为实测核对后重写，不照抄 roadmap 草稿**（勘误见 §4）。核对日期：2026-11-26，仓库 `3b2c3a9`。行号均为当日 `sed -n` 亲验（§5 贴原始输出）。
> **期 3 复测（2026-11-26，仓库 `7707ba6`）**：M6 🔴→🟢、M2 🔴→🟡、M3 补执行者、M12 依赖状态更新；M10/M11 数字重测（M11 期间因 `AGENTS.md:40` 写错路径红过一次，当日修复后转绿）。证据见 §5「期 3 实测」。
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

> 公库口径别虚报：G1 / G5 公库不跑；G2/G3/G4/G6/G7 在 `ci.yml`；**M10/M11/M15/spec 门禁/M6/M2-M3 + canary-m1 在 `agent-gates.yml`（期 3 后 job 数 3→7，实测 7 个 job 清单见 §5）**（与 `AGENTS.md`「公库 CI 覆盖范围」一致）。M1 真实 PR 拦截仍未接线，只有 `canary-m1` 反证。

## 2. M1–M15 覆盖矩阵

| M | 手册名称 | 本项目落点（文件 / job / 脚本；无则"缺口"） | 状态 | 补齐期次 |
|---|---------|------------------------------------------|------|---------|
| M1 | 越界改动（diff ⊄ 写入范围） | `scripts/check-scope.sh`（222 行，实测正向 EXIT 0 / 反向 EXIT 1；期 3 实测 `check-scope.sh docs/agents/cards/2026-11-26-phase3.md --base HEAD` → 通过 14 个改动文件全部在写入范围内（D-04 曾复测 14；2026-11-26 曾因新增交接稿回升至 15；2026-11-27 删交接稿后回到 14））；CI 侧只有 `agent-gates.yml` job `canary-m1`（:99）在金丝雀里**反证**它能拦，真实 PR 无拦截 step | 🟡 | 期 2（`check-scope.sh` 接进 PR；pre-commit 见期 3 建议） |
| M2 | 静默失败 / 空 catch | `scripts/check-silent-errors.mjs`（**只判新增行**：新增空 catch、`.catch(() => {})` / `.catch(() => null)`、Rust `Err(_) => {}` / `if let Err(_) = … {}`；未跟踪新文件按全文新增行判定）+ `agent-gates.yml` job `m2-silent-errors`（:288）；selftest 全绿（用例数以脚本输出为准，不在文档写死；行为断言见 §5 原始输出）。**为什么不给 🟢**：① 只判**新增行**，存量 **189 处冻结不判**（空 catch 66 / catch 只 return null 10 / `.catch` 静默 111 / Rust 空 arm 2；棘轮语义见影响分析 §3-1，口径与 `AGENTS.md`、spec、任务卡同源，探针输出见 §5）；② **未引入 eslint / ruff / clippy**，规则是自写正则子集——`let _ =` 只 WARN、跨行 `.catch(\n() => {}\n)` 与多行 Rust 空 arm（`Err(_) => {` 换行 `}`）**按设计不判**（影响分析 §3-3）；③ 覆盖不全（promise 链只认无参箭头、Rust 只认两种字面形态）。**陷阱（易被误当假红）**：把存量 `catch (e)` 改名成 `catch (err)`（块体一字未动）也会判红——那行本身成了「含 `catch` 的新增行」（实测 `✗ src/a.ts:4 空 catch（M2）` / FAIL 1）；这是设计意图，不是误报，量级仅限被改到的那一行（对照「整文件重排 → 一次 189」见影响分析 §3-2）。安装器一角仍由 `tools/check-silent-paths.mjs`（G6）覆盖 | 🟡 | 期 3 **部分关闭**（新增行已硬拦）；全量 lint 需先引工具链 + 清存量，另案 |
| M3 | 返回值裸 null/None 吞错 | `tsconfig.json` `strict: true` 已开、经 G2（`ci.yml`:83–84）执行；**catch 只 `return null` / `return undefined` / `return;` → `scripts/check-silent-errors.mjs` 已判**（M3-return，exit 1，本期上线）；**仍缺** `noImplicitReturns`（未开，需先清存量）与 Rust 侧 clippy（无门禁，`Err(_) => {}` 只由上面那条正则兜 2 种字面形态） | 🟡 | 期 3 **部分关闭**（吞错返回已拦）；`noImplicitReturns` / clippy 另案 |
| M4 | Mock 越权 | 缺口（无 mock 白名单 lint） | 🔴 | 期 3 |
| M5 | 依赖方向违规 | 缺口（无 import-linter / depcruise；Rust 侧无 cargo-deny） | 🔴 | 期 3（TS 与 Rust 均无现成对应工具，需选型）【建议，待人裁决】 |
| M6 | 新增依赖 | `scripts/check-deps.mjs`（M6 白名单门禁：白名单 `scripts/deps-allowlist.txt`，`manifest` + `name` + `version` **三字段全等**才放行并回显日期+理由，无行内标记豁免）+ `agent-gates.yml` job `m6-deps`（:240）；覆盖**新增依赖 / 版本升级（含降级）/ 锁文件漂移（清单无实质变化）**，**依赖清单被删除也判红**（不是一串「移除」WARN），移除单个依赖只 WARN；selftest 全绿（用例数以脚本输出为准，不在文档写死；C2 新增 `axios`→FAIL 1、C7 仅锁文件变化→FAIL 1、C13 删清单→FAIL 1、C14 删清单+改锁文件→FAIL 1）。**备注：`canary-m6` 未接（见 M12 行）** | 🟢 | —（期 3 补齐，2026-11-26） |
| M7 | 测试未真实执行 | 必跑部分 🟢：`ci.yml`:86–87（前端）、:90–92（编译）；单调性部分**缺口**（无测试数基线快照，`tests 517` 是文档快照不是门禁） | 🟡 | 期 2（单调性基线；65 文件→数一次落快照即可） |
| M8 | diff 覆盖率 ≥90% | 缺口（无覆盖率工具、无基线） | 🔴 | 期 2（**手册第九部分期 2 明文列了 diff 覆盖率门禁**，roadmap 期 2 四项漏列，见 §4 勘误 6） |
| M9 | 承重墙被改未走三问 | `CODEOWNERS`（50 行，17 路径全覆盖）已落盘 + `playbooks/impact-analysis.md` 三问模板已备；**CI 无"PR 无三问标签即红"检测**；判级侧由 **S1/S2** 顶路徑级一半 | 🟡 | 期 2（S1 路徑级）+ 期 3（PR 标签机械化） |
| M10 | AGENTS.md 膨胀 <150 行 | `agent-gates.yml` job `m10-agents-md-budget`（:64）；实测 AGENTS.md **74** 行（期 3 复测 2026-11-26，<150 ✅） | 🟢 | — |
| M11 | 规则/文档过期 | `scripts/check-doc-freshness.sh`（133 行）+ `agent-gates.yml` job `m11-doc-freshness`（:85）；期 3 复测 **60 条引用、0 条失效、EXIT 0**。期 3 期间曾因 `AGENTS.md:40` 写了金丝雀补丁内的路径（`src/lib/__canary__/silentPref.ts` 只存在于 `scripts/canary/bad-diff-silent-catch.patch`）判红一次（59 条 / 1 条失效 / EXIT 1），当日改为指向补丁文件本身（引用数 59→60），复测转绿——这条正说明门禁在工作 | 🟢 | —（红灯当日修复） |
| M12 | 门禁自身失效（金丝雀） | `agent-gates.yml` job `canary-m1`（:99，**仅 schedule + 手动**）；覆盖面 **1/3**：越界 ✅（`canary-m1` 已接线）、空 catch（M2）⏳（补丁 `scripts/canary/bad-diff-silent-catch.patch` 已备**且已能触发** `check-silent-errors.mjs` → FAIL 1，但**未接成 job**）、幻觉包名（M6）⏳（门禁已上线，样例仍缺）。期 3 后 M2/M6 门禁均已上线，`canary-m2` / `canary-m6` 样例**另案补齐** | 🟡 | 期 3（M2/M6 已上线，金丝雀扩面另案，见 §3 第 5 行） |
| M13 | flaky 测试 | 缺口（无重跑两次比对 / 隔离舱） | 🔴 | 期 3 |
| M14 | 双规则文件漂移 | **不适用**：实测仓库无 `CLAUDE.md` / `.cursorrules`（`roadmap.md` 期 0 第 9 项已确认），单源投影无对象；G7 是同一失效形态的转义实例 | 🔴 | 不适用（理由：无投影对象。若未来引入其他 Agent 工具配置文件，按手册 2.5 建投影脚本 + 期 3 接线） |
| M15 | 判级引擎（必须是代码） | `docs/agents/triage-rules.md`（S1–S12，S-1.3）已落盘；执行者 `scripts/triage.sh` 已落盘 + `agent-gates.yml` job `m15-triage-selftest`（:154）；`scripts/triage-selftest.sh` 期 3 实测 **`PASS 35 / FAIL 0`**（S1–S12 正反例全对）；已知假阳见 §3 #8（本期不修） | 🟢 | 期 2 已上线；期 3 补 CI 接线（2026-11-26） |

> 单列说明：**spec 门禁**（slow lane ①，`.spec/<feature>/spec.md` + 人签）在手册中**不是 M 编号**，属九步流程的常规人批准点，不计入 M1–M15 矩阵。本仓 `.spec/` 于期 2 首次建立，执行者由工程师本轮落地。
> 计数（**期 3 复测 2026-11-26 重算**）：🟢 4 项（M6/M10/M11/M15）｜🟡 6 项（M1/M2/M3/M7/M9/M12）｜🔴 5 项（M4/M5/M8/M13/M14），其中 M14 为"不适用"，**实质缺口 4 项**。
> 与前次（🟢 3 / 🟡 5 / 🔴 7、实质 6）的差额全部来自期 3：M6 🔴→🟢、M2 🔴→🟡（M2/M3 合起来只算一处"部分关闭"，不虚报双绿）。

## 3. 缺口清单（按"拦截价值 ÷ 实现成本"排序）

| # | 缺口 | 为什么还没做 | 风险 | 建议补齐期次 |
|---|------|-------------|------|-------------|
| 1 | M9 三问机械化（PR 无三问标签即红） | CODEOWNERS 已落盘但**分支保护属人工 GitHub 设置**；标签检测需 workflow 读 PR labels | 承重墙被改仍可靠"忘了走三问"过闸；S1 只保证"进 slow"，不保证"三问已填" | 期 2 路徑级 + 期 3 标签级 |
| 2 | M6 新增依赖白名单 job + 幻觉包名金丝雀 | 期 0 计划写的是"`agent-gates.yml` 追加一步"，**实测该文件只有 3 个 job，无此 step**（勘误 1） | 幻觉包名（不存在的包）能静默混进 `package.json`；M12 金丝雀缺一条腿 **（期 3：前半已关闭；后半见第 5 行）** | 期 2（白名单 job + `canary-m6`）<br>**✅ 白名单 job 部分已关闭（期 3，2026-11-26）**：`scripts/check-deps.mjs` + job `m6-deps` + `scripts/deps-allowlist.txt`，selftest 全绿（用例数见脚本输出），主仓空跑 `PASS`/EXIT 0；**`canary-m6` 样例仍未补 → 转入第 5 行** |
| 3 | diff 覆盖率门禁（M8） | 手册期 2 列了，roadmap 期 2 四项未列（勘误 6）；且需先有覆盖率工具与基线 | 新增代码零测试也能合并；"改一行删三行"的假覆盖无人拦 | 期 2（前端 `--experimental-test-coverage` 起步，Rust 侧 `cargo llvm-cov` 另议）【建议，待人裁决】 |
| 4 | M2 空 catch 金丝雀 | 仓库**无 lint 工具**（实测无 eslint/ruff），补丁 `scripts/canary/bad-diff-silent-catch.patch` 已备但无门禁可测 | AGENTS.md 红线「禁止吞错」目前**没有任何机械执行者**——红线是空头承诺 **（期 3：新增行已被机械拦截，存量仍是空头）** | 期 3（先引 lint）<br>**✅ 部分关闭（期 3，2026-11-26）**：未引 eslint，改为自写 `scripts/check-silent-errors.mjs`（**只判新增行**）+ job `m2-silent-errors`，selftest 全绿（用例数见脚本输出）；金丝雀补丁注入实测 `FAIL 1` 并点名 `src/lib/__canary__/silentPref.ts:8`（补丁未接成 job，记在第 5 行）。**仍未关闭**：存量 189 处冻结、`let _ =` 400 处只 WARN、跨行 `.catch(` 与多行 Rust 空 arm 不判 |
| 5 | M12 金丝雀扩面（空 catch / 幻觉包名） | ~~依赖 M2、M6 先上线~~ **依赖已满足（期 3，2026-11-26：M2/M6 门禁均已上线）**；`canary-m1` 是"门禁的防线"已跑通，但只证明 M1 一条；`canary-m2` / `canary-m6` 样例仍待补（另案） | canary 穿透只会被"越界"这一面发现，另外两面失效无人知 | 期 3（M2/M6 已上线；金丝雀扩面**另案**） |
| 6 | M5 依赖方向契约 | TS 与 Rust 两侧都无开箱工具（import-linter 是 Python 生态） | `src/lib/` 84 文件间依赖可能反向（组件层被 lib 反向 import），靠人看 | 期 3（选型 depcruise / 自写 3 条正则规则）【建议，待人裁决】 |
| 7 | M13 flaky 隔离舱 | 需先有稳定的 CI 历史数据判断 flaky；当前 `agent-gates.yml` 首次推送尚未验证（文件头 TODO） | 偶发红被当噪声，红灯疲劳（手册 7.3） | 期 3（先跑满 4 周再上） |
| 8 | **M15 已知假阳**：判级自测脚本夹具含 `PERMS` / `state.json` 字面量 → 自命中 S6 / S9 | **本期裁定不修**（2026-11-26）：①**幂等**——该任务已因 S12 判 slow，S6/S9 重复命中不改变通道、不改变后果，修它零收益；②**无产品面影响**——`docs/**` 与 `*.md` 已被 S-1.1 排除，真实产品 diff 出现 `PERMS` / `state.json` 本来就该拦，仅剩"改判级自测脚本"这一种触发场景，频率极低；③**行级标记修法（`# triage-fixture:` 行豁免）是个后门**，等于给 Agent 一把"给自己代码打标记就免检"的钥匙，已一律否掉 | **无**（重复命中不改变通道）；唯一代价是该类任务的判级留痕多两行噪声 | 暂不修。若将来持续摩擦，**只允许"整文件路径排除"这一种窄口径**（仅 `scripts/triage-selftest.sh`），且必须在 `triage-rules.md` §4 记明"此文件不得承载任何产品逻辑"。**禁止行级标记豁免（可被滥用为后门）**。期 3 视摩擦再定 |

## 4. 对 `roadmap.md` 期 2 草稿表的实测勘误（6 处）

1. **M6 被误记为"期 0 已上线"**：`roadmap.md` 期 0 防线子集表把 M6 标 ✅ 期 0、落点"`agent-gates.yml` 追加一步"。实测该文件仅 3 个 job（`m10-agents-md-budget` / `m11-doc-freshness` / `canary-m1`），**无依赖 diff step** → M6 实为 🔴 缺口，转期 2。**（期 3 已关闭：2026-11-26 落 `scripts/check-deps.mjs` + job `m6-deps`，见 §2 M6 行；本条作为历史勘误保留，不删。）**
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

### 期 3 实测（2026-11-26，仓库 `7707ba6`）

在期 2 基线之上重跑六条，**原样贴**（含失败项，失败项不修饰）：

```
$ bash scripts/check-deps-selftest.sh        # EXIT 0
PASS  C1 无改动 → PASS(0)
PASS  C2 package.json 新增 axios → FAIL(1)
PASS  C3 白名单命中新增依赖 → PASS(0)
PASS  C4 白名单版本不匹配 → FAIL(1)
PASS  C5 typescript 版本升级 → FAIL(1)
PASS  C6 移除 devDependencies.vite → PASS(0)+WARN
PASS  C7 只改 pnpm-lock.yaml → FAIL(1)
PASS  C8 Cargo.toml 新增 notify → FAIL(1)
PASS  C9 白名单日期非法 → 用法错(2)
PASS  C10 无效 --base → 用法错(2)
PASS  C11 未知参数 --nope → 用法错(2)
PASS  C12 只改 scripts 字段 → PASS(0)
PASS  C13 删除 package.json → FAIL(1)（不是一串移除 WARN）
PASS  C14 删清单 + 改锁文件 → FAIL(1) 且漂移判定未被跳过
[check-deps-selftest] ================= 汇总 =================
PASS 14 / FAIL 0（共 14 例）

$ bash scripts/check-silent-errors-selftest.sh            # EXIT 0
PASS  S1 无改动 → PASS(0)，且打印存量未判定
PASS  S2 新增空 catch → FAIL(1)
PASS  S3 新增 catch 只 return null → FAIL(1)
PASS  S4 新增 catch 只 return; → FAIL(1)
PASS  S5 新增 .catch(() => {}) → FAIL(1)
PASS  S6 空 catch 里只有注释 → FAIL(1)
PASS  S7 catch 有真实处理 → PASS(0)（反例）
PASS  S8 新增 Rust Err(_) => {} → FAIL(1)
PASS  S9 新增 let _ = → PASS(0)+WARN
PASS  S10 只改存量非 catch 行 → PASS(0)（存量冻结）
PASS  S11 新增注释提到 catch/return null → PASS(0)（防假红）
PASS  S12 catch 块里字符串含花括号 → PASS(0)（配对不吃字符串）
PASS  S13 .catch(handler) 后跟空函数体 → PASS(0)（防假红）
PASS  S14 无效 --base → 用法错(2)
PASS  S15 未知参数 --nope → 用法错(2)
PASS  S16 新增文件（未跟踪）里的空 catch → FAIL(1) 且点名文件
PASS  S17 新增文件（未跟踪）里 catch 有真实处理 → PASS(0)（防假红）
PASS  S18 新增 Rust 文件（未跟踪）里的空 arm → FAIL(1)
[check-silent-errors-selftest] ================= 汇总 =================
PASS 18 / FAIL 0（共 18 例）

$ node scripts/check-deps.mjs --base HEAD                 # EXIT 0
[check-deps] 比较基线：HEAD
[check-deps] 无依赖清单/锁文件变化
PASS

$ node scripts/check-silent-errors.mjs --base HEAD        # EXIT 0
[check-silent-errors] 比较基线：HEAD
[check-silent-errors] 未跟踪新文件：0 个（按全文新增行判定）
存量未判定（本门禁只判新增行，存量清理需另开含源码范围的任务卡）
PASS

$ wc -l AGENTS.md
74 AGENTS.md                                              # <150 ✅（M10）

$ grep -cE '^  [a-z0-9-]+:$' .github/workflows/agent-gates.yml
9                    ← 该正则会连 `push:` / `schedule:` 一起数，排除后 = 7 个 job
$ grep -E '^  [a-z0-9-]+:$' .github/workflows/agent-gates.yml | grep -vE '^  (push|schedule):$' | wc -l
7
$ grep -nE '^  [a-z0-9-]+:$' .github/workflows/agent-gates.yml | grep -vE ':(  )(push|schedule):'
64:  m10-agents-md-budget:
85:  m11-doc-freshness:
99:  canary-m1:
154:  m15-triage-selftest:
173:  spec-gate:
240:  m6-deps:
288:  m2-silent-errors:
```

补充探针（同一日，用于核对"门禁真的会拦"与 M11 的「红→修→绿」全过程，非上表六条之一）：

```
$ # 金丝雀补丁注入临时 git 仓后跑吞错门禁
$ git apply scripts/canary/bad-diff-silent-catch.patch && node scripts/check-silent-errors.mjs --base HEAD
Checking patch src/lib/__canary__/silentPref.ts... Applied patch src/lib/__canary__/silentPref.ts cleanly.
[check-silent-errors] 未跟踪新文件：1 个（按全文新增行判定）
  ✗ src/lib/__canary__/silentPref.ts:8 空 catch（M2）
FAIL 1 / WARN 0                    # EXIT 1 —— M2 门禁能拦（但未接成 canary-m2 job）

$ bash scripts/check-doc-freshness.sh                     # EXIT 1（**已修复，现不复现**：当时 AGENTS.md:40 引用了补丁内路径；同日文档侧修好后见下一条）
[check-doc-freshness] ✗ AGENTS.md:40 引用了不存在的路径：src/lib/__canary__/silentPref.ts
[check-doc-freshness] 巡检文档：2 个（AGENTS.md docs/agents/rules/render-guard.md）
[check-doc-freshness] 失败：检查 59 条路径引用，1 条失效

$ bash scripts/check-doc-freshness.sh                     # EXIT 0（当日修正 AGENTS.md:40 后复测）
[check-doc-freshness] 巡检文档：2 个（AGENTS.md docs/agents/rules/render-guard.md）
[check-doc-freshness] 通过：检查 60 条路径引用，无失效引用

$ # 全量新增探针（把 src/ + src-tauri/src 整体当未跟踪新文件，测「整文件重排」一击的真实量级）
[check-silent-errors] 未跟踪新文件：209 个（按全文新增行判定）
FAIL 189 / WARN 400
  其中：空 catch 66 处 · catch 只 return 10 处 · .catch 静默 111 处 · Rust 空 arm 2 处（=189）· let _ = 400 处（WARN）
  人肉抽查 fontStore.ts:146/959/1075/1076、App.tsx:362、adobe.rs:637/641 —— 均为真吞错，不是解析假阳
  口径：**存量 189 处**（= 空 catch 66 + catch 只 return null 10 + `.catch` 静默 111 + Rust 空 arm 2），
  另有 `let _ =` 400 处只 WARN。本口径已同步到 `AGENTS.md`、`.spec/governance-phase3/spec.md`、任务卡，数字单源。
```

> 本节只放原始输出，不解释；表格里的每个 🟢 / 🟡 判定都能在上面找到对应行。
> **存量口径（唯一，数字单源）**：**189 处** = 空 catch 66 + catch 只 return null 10 + `.catch` 静默 111 + Rust 空 arm 2（全量探针实测，`FAIL 189 / WARN 400`）。按 team-lead 裁定，`AGENTS.md`、spec、任务卡、本表 + `scripts/check-silent-errors.mjs` 头部（「指针 + 现行值」形态）同此口径；**除此之外任何文档、脚本、注释都不得再写第二套数**（历史上曾有多个版本数在文档间横跳，这正是漂移源，故不再留存任何旧值）。整文件格式化提交会一次撞上 189 这个量级（影响分析 §3-2）。
> **别拿运行时输出当口径**：门禁每次跑都会打印 `本行 ✗ / ! 明细` + 末行 `PASS` 或 `FAIL n / WARN m`，那个 n/m 是**本次 diff 的命中数**（今天可能 0、明天可能 43），随改动变化，**不是全仓存量口径**。只有本节的 **189** 是口径；CI 日志 / 终端里的 `FAIL n`、`WARN n`、selftest 的 `FAIL 0 / WARN 1` 一律只作当次证据用，拿它们跟 189 对账（或据此说"脚本里出现了别的数"）都是误读。
> **口径一致性怎么机械查（唯一机械判据，可放心进 CI）**：`grep -rnE "存量[^0-9]{0,4}(73|75|76|78)([^0-9]|$)" --include=*.md --include=*.mjs --include=*.sh --include=*.yml .` → **应零命中**（2026-11-26 实测零命中；正则收紧成「存量」后紧跟 0–4 个非数字字符，避免误伤合法分项 187 / 2 / 66 / 10 / 111 / 400）。选它当**唯一**机械判据的理由：它**不自我指涉**——判据文本本身不含「存量 + 旧值」模式，写进仓库不会把自己数进去。
> **旧值只允许出现在「已废 / 已作废」语境（判据 B，查语境、不查行数）**：`grep -rn "73+2" --include=*.md --include=*.mjs --include=*.sh --include=*.yml --include=*.txt . | grep -v "废"` → **应零命中**（2026-11-26 实测零违例：当前命中行全部带「废」字，含本节自身、`scripts/check-silent-errors.mjs:34`、`STATE.md:36`）。**禁止写成「恰好 N 处」的行数断言**——本节这句话本身就会被上面那条 grep 命中，写死 N 之后 N 会因「解释这条判据」而上涨，判据自我作废（QA 与工程师 2026-11-26 各自实测复现：写成「恰好 2 处」时实际命中立刻变 3，干净仓库被判红）。语境断言才是这条规则的真实意图：**拦「没有作废宣告的旧值引用」，不拦「宣告作废的记录」**，且随文档增长保持稳定、可放心进 CI。

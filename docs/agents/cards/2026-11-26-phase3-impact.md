# 影响分析：期 3 机械防线（2026-11-26）

> 对应任务卡：`2026-11-26-phase3.md`｜产出人：架构（高见远）起草，主理人汇编
> 三问模板：`../playbooks/impact-analysis.md`（手册附录 D）

## 0. 承重墙对账（先判有没有）

对 `CODEOWNERS` 的 17 条路径逐条比对本卡 diff（实测 `bash scripts/check-spec.sh --spec .spec/governance-phase3/spec.md` 输出「本次改动文件 N 个；其中触及承重墙：0 条」）：

**结论：本卡不触及任何承重墙路径，不触发三问 + CODEOWNERS review 的强制流程。** 全部改动落在治理层（`scripts/`、`docs/agents/`、`.spec/`、`AGENTS.md`、`agent-gates.yml`），不碰 `src/` / `src-tauri/` / `tests/` / `tools/` / `ci.yml` / `release.yml`。

## 1. 三问

### 问 1：如果这段代码/资产坏了，谁会痛？痛成什么样？

- **误报（假红）＝最痛**：门禁一旦对真实 PR 误判，开发者第一反应是加豁免或绕过；连续两次假红就会形成「红灯疲劳」（手册 7.3），门禁从此形同虚设。因此两个门禁都**只判本次 diff**（吞错门禁只判新增行；依赖门禁只判清单 / 锁文件变化），不动存量（**189 处**：空 catch 66 / catch 只 return null 10 / `.catch` 静默 111 / Rust 空 arm 2，口径见 `gates-map.md` §5），宁可漏判历史债，不可制造假红。
- **漏报（假绿）＝第二痛**：`check-deps.mjs` 若把版本升级当成「同版本」放过，幻觉包名/偷偷升级就能混进主干；`check-silent-errors.mjs` 若括号配对写错，新增空 catch 从缝里过。代价是 `AGENTS.md` 红线 4/5 重新变成空头承诺。
- **CI 接线错**：`spec-gate` 若把未签 spec 判成绿，等于伪造人批准；若把「本次未触及 spec」判成红，则每次改代码都被无关 spec 堵住。两者都比不接更坏。

### 问 2：谁依赖它？下游是谁？

| 下游 | 依赖方式 | 坏了的表现 |
|---|---|---|
| `AGENTS.md` 门禁命令表 | 新增 M6 / M2-M3 两行的命令与预期输出 | 命令写错 = 后来者跑到假命令，以为门禁不存在 |
| `docs/agents/gates-map.md` | M6/M2/M3/M12 的状态与落点 | 状态虚报 🟢 = 缺口被掩盖 |
| `agent-gates.yml` | 4 个新 job 调脚本 | YAML 语法错 = 整个 workflow 不触发（静默失效） |
| 每个真实 PR | `spec-gate` / `m6-deps` / `m2-silent-errors` | 假红阻塞合并；假绿放行坏改动 |
| `docs/agents/metrics.md` | 判级分布 / 返工率分子 | 不影响本卡，但门禁误判会污染归因 |

### 问 3：怎么发现它坏了？机械证据是什么？

- **单元级**：两个 selftest 各自 `PASS n / FAIL 0`；每个规则至少一正一反，含 `--base` 无效的 unhappy path。
- **集成级**：在临时仓库注入 `scripts/canary/bad-diff-silent-catch.patch` 同构的空 catch，门禁必须 exit 1 且点名 `file:line`。
- **空跑级**：对当前仓库跑两门禁必须 exit 0（证明未误伤存量）。
- **CI 级**：`agent-gates.yml` 解析通过；`spec-gate` 对本卡（人签 `____`）判红是**预期**，人签后转绿。

## 2. 回归项（收工前逐条执行，贴原始输出）

| # | 项 | 命令 | 期望 |
|---|---|---|---|
| R1 | 脚本语法 | `node --check` × 2 + `bash -n` × 2 | EXIT 0 |
| R2 | 依赖门禁自测 | `bash scripts/check-deps-selftest.sh` | `PASS n / FAIL 0`，EXIT 0 |
| R3 | 吞错门禁自测 | `bash scripts/check-silent-errors-selftest.sh` | `PASS n / FAIL 0`，EXIT 0 |
| R4 | 对当前仓库空跑 | 两门禁 `--base HEAD` | 均 EXIT 0 |
| R5 | 判级引擎未回归 | `bash scripts/triage-selftest.sh` | `PASS 35 / FAIL 0`，EXIT 0 |
| R6 | 文档未失效 | `bash scripts/check-doc-freshness.sh` | `通过：检查 60 条路径引用，无失效引用`，EXIT 0（本条在期 3 期间抓到过一次 `AGENTS.md:40` 的坏路径引用，当日修好，正好证明 M11 门禁在工作） |
| R7 | 越界 | `bash scripts/check-scope.sh docs/agents/cards/2026-11-26-phase3.md --base HEAD` | EXIT 0 |
| R8 | AGENTS.md 预算 | `wc -l AGENTS.md` | <150 |
| R9 | 前端回归基线 | `pnpm i18n:check` + `pnpm test` | OK / fail 0（无源码改动，仅证未误伤） |

## 3. 已知风险与取舍

1. **只判新增行的盲区**：判定只从**「含 `catch` 关键字的新增行」**起步。因此①在存量空 catch 的块体内加一行注释**不会**触发（实测：`catch (e) {` → 块内加注释 → `PASS`）；②但**改 `catch` 那一行本身**（如 `catch (e)` → `catch (err)`，块体仍空）**立刻判红**（实测 `FAIL 1`，点名 `src/a.ts:2`）——存量行被顺手改措辞也会被追认。接受：清理存量需另开含源码范围的任务卡，本卡无权碰源码。
2. **整文件重排会一次性判红存量**：对某文件做全量 `prettier --write`，该文件所有行变成新增行，存量空 catch 全部命中（实测探针：7 个真实文件当整文件新增 → 21 FAIL / 16 WARN，其中 `adobe.rs:637/641` 与 `App.tsx:362` 等经人工核对确为真吞错）。这不是假红（棘轮语义如此），但属一次冲击；整文件格式化提交需在 PR 单独说明，是否识别「重排」降级为 WARN **另案**（会削弱门禁）。
3. **两条按设计不判的写法（备案）**：跨行 `.catch(\n () => {}\n)`；Rust 多行空 arm（`Err(_) => {` 换行 `}`）。收紧需改设计，本卡不做。
4. **`let _ =` 只 WARN**：存量约 400 处，多数是刻意忽略 `child.kill()` / `writeln!` 之类；判 FAIL 会立刻假红。等有 clippy 或显式 `#[must_use]` 习惯后再收紧（另案）。
5. **Cargo.toml 解析只用行扫描**：不引 TOML 库（禁依赖），识别 `name = "ver"`、`name = { version = ... }`（含跨行内联表）、`[dependencies.name]` 与 `[target.*.dependencies]`；仍无法解析的行只 WARN 并打印原文，不静默跳过。
6. **`agent-gates.yml` 无法本地执行**：只能做结构自检 + 脚本本地空跑；首次推送后仍需 `workflow_dispatch` 实测（沿用该文件头 TODO 口径）。
7. **CRLF 专项用例未入 selftest（另案）**：`src-tauri/Cargo.toml` 是 CRLF；QA 已手工用 `git diff --ignore-cr-at-eol` 验证「CRLF 下无改动 PASS / 单改依赖只点名 / 无 30 个依赖假升级」，语义正确但未固化成 selftest 用例（本轮冻结树优先，避免再动脚本与数字），另案补 S19。

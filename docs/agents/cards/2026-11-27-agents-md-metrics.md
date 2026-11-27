# 任务卡：AGENTS.md 门禁表 M10 / M11 实测数字对齐

> 来源：2026-11-27 滚动抖动修复（`docs/agents/cards/2026-11-27-scroll-jitter.md`）收工复核时发现的口径漂移。用户 2026-11-27 16:48 裁定「尾巴一用 A 方案」，即单独开卡走 slow lane，不攒进下次治理改动。  
> spec：`.spec/agents-md-metrics/spec.md`（人签前 `check-spec.sh` 判红，属设计意图）。

- 通道：slow（命中 S12 治理文件 `AGENTS.md`；S7 见 §3 的账面说明）
- 写入范围：`AGENTS.md`, `CHANGELOG-agent.md`, `STATE.md`
- 允许新增：`.spec/agents-md-metrics/spec.md`, `docs/agents/cards/2026-11-27-agents-md-metrics.md`
- S8=否
- 验收标准：从 spec 的 Acceptance Criteria 逐条复制 —— [ ] M10「最后实测」= `81 行`（与 `wc -l AGENTS.md` 一致）；[ ] M11「最后实测」= `87 条路径引用、0 失效`（与 `check-doc-freshness.sh` 一致）；[ ] 列头日期 2026-11-26 → 2026-11-27；[ ] unhappy path：复核输出与写入值不符时以复核当次真实输出为准重写，不许改校验命令去凑数；[ ] 除三处数字/日期外 `AGENTS.md` 其他字节不动
- 证据要求：`wc -l AGENTS.md`（期望 81）+ `bash scripts/check-doc-freshness.sh`（期望 `检查 87 条路径引用，无失效引用`）+ `bash scripts/check-spec.sh --spec .spec/agents-md-metrics/spec.md` EXIT 0 + `bash scripts/check-scope.sh <本卡> --base HEAD` EXIT 0 + `bash scripts/triage.sh --base HEAD --card <本卡>` 判级行 + `bash scripts/check-doc-freshness.sh` 与 M10 的收工复核
- 禁止：改任何门禁脚本或阈值 / 改判级规则 S1–S12 / 新增门禁项 / 动 `docs/agents/load-bearing.md` / 顺手修正其他过期数字 / 整理 `AGENTS.md` 其他段落 / 加依赖
- 越界后果：任务整体打回（M1 机械检查）

## 1. 背景

`AGENTS.md` 门禁表的「最后实测」列现在写 `74 行` / `85 条路径引用`，本机实测是 `81 行` / `87 条`。漂移发生在期 3 收口之后：该次收口把当时的实测值写进了表，随后 `AGENTS.md` 又追加了「构建环境」一节（`source toolchain/env.sh` 那一整段），行数与引用数都涨了，表没跟着改。

影响面很小但性质要紧：这张表是全仓门禁的**唯一速查口径**，数字失真会让「上次体检结果」变成假证据。M10 阈值 150 行、当前 81 行，离红线很远；M11 实跑 EXIT 0。所以本卡是**修账，不是修功能**。

## 2. 变更内容（三处，全在 `AGENTS.md` 门禁表）

| 位置      | 现值                  | 改为                  | 依据                       |
| ------- | ------------------- | ------------------- | ------------------------ |
| 表头列名    | 最后实测（2026-11-26 本机） | 最后实测（2026-11-27 本机） | 本次实测日期                   |
| M10 行末格 | `74 行`              | `81 行`              | `wc -l AGENTS.md`        |
| M11 行末格 | `85 条路径引用、0 失效`     | `87 条路径引用、0 失效`     | `check-doc-freshness.sh` |

其余字节不动。特别不动：门禁命令、预期结果列、执行时机列、红线条款、指针清单。

## 3. 判级留痕

- 规则：`docs/agents/triage-rules.md` S12（路径命中 `AGENTS.md`）→ `slow + 双人批准`
- 判级命令与输出：见下方（**逐字保留脚本输出**）

```text
判级：slow（命中 S7 规模 10 文件/547 行；base=HEAD；rules=S-1.3）
  - S7 规模 10 文件/547 行
  - 注：S8=否（任务卡声明，未触发顶格重试）
  - 规模统计：10 文件/547 行（阈值 >10 文件或 >500 行）
TRIAGE_EXIT=1
```

**这次判级命中 S7 而没命中 S12，原因是 diff 里还没有 `AGENTS.md`**（本卡此刻只新增了 spec 与任务卡两个文件）。S12 是**路径口径**，只有真正改了 `AGENTS.md` 才会命中；改完必须重跑一次判级，把 S12 那行贴回本卡。

**S7 账面说明**：`triage.sh --base HEAD` 把工作区里**前一张卡（`2026-11-27-scroll-jitter`）尚未提交的 8 个文件**一并计入了 diff，所以显示 10 文件/547 行。其中只有 3 个（`AGENTS.md` / `CHANGELOG-agent.md` / `STATE.md`）+ 2 个本卡新增文件属于本卡。**本卡自身不拆卡**：真实改动 3 行，拆不拆都不改变通道；前一张卡提交后重跑判级，S7 会自然消失。

### 3.1 前一张卡提交后的重判（2026-11-27 16:55）

前一张卡已提交为 `f0da4f4`。重跑：

```text
$ bash scripts/check-scope.sh docs/agents/cards/2026-11-27-agents-md-metrics.md --base HEAD
[check-scope] 通过：2 个改动文件全部在写入范围内
M1_EXIT=0

$ bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-27-agents-md-metrics.md
判级：fast（未命中 S1–S12；diff 2 文件/109 行；base=HEAD；rules=S-1.3）
  - 注：S8=否（任务卡声明，未触发顶格重试）
TRIAGE_EXIT=0
```

**通道仍写 slow，属人工上抬，理由**：此刻 diff 里只有 spec 与任务卡两个**新增**文件，`AGENTS.md` 还没动，所以机器看不到 S12。本卡的**实质改动就是 `AGENTS.md`**，一旦落笔 S12 必然命中（路径口径）。按 `docs/agents/triage-rules.md`「人工只能往上抬、不能往下压」，本卡按 slow 走，不按这次 fast 走。**改完 `AGENTS.md` 后必须重跑判级并贴回本节，预期输出含 `S12 治理文件 AGENTS.md`。**

### 3.2 改完 `AGENTS.md` 后的定判（2026-11-27 17:17）

```text
$ bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-27-agents-md-metrics.md
判级：slow（命中 S12 治理文件 AGENTS.md；base=HEAD；rules=S-1.3）
  - S12 治理文件 AGENTS.md
  - 注：S8=否（任务卡声明，未触发顶格重试）
  - 规模统计：3 文件/141 行（阈值 >10 文件或 >500 行）
TRIAGE_EXIT=1
```

与 §3.1 的预判一致：**S12 命中**，S7 未命中（3 文件 / 141 行）。

## 4. 影响分析（slow lane ②）

- 直接影响：`AGENTS.md` 三处文本（列头 + 两个数字格）；预计 +0/-0 行（同行替换，行数不变）。
- 间接影响：无代码影响。`AGENTS.md` 不被任何脚本读取——判级与门禁只看路径与文件内容本身，不解析这张表。
- 数据与落盘：无。不碰 `data/`、`state.json`、字体库真身。
- 跨项目契约：无。不动效令牌、不动插件库契约。
- 公共方法调用方：无代码 API。文档引用面用 grep 取证（见下）。
- 权限与数据隔离：不涉及。
- 回归项：
  - [ ] M10 `wc -l AGENTS.md` < 150 → 本机执行（无 CI job）
  - [ ] M11 `bash scripts/check-doc-freshness.sh` → 本机执行（无 CI job）
  - [ ] M1 `bash scripts/check-scope.sh` → 本机执行
  - [ ] G1–G7：本卡无源码改动，作基线回归（G2/G3 至少跑一次，证明没波及前端）

**人审（只勾选清单无误报/漏报，不审实现）：IIEOzo 2026-11-27**

### 4.1 grep 取证

```bash
$ grep -rn "M10\|M11" --include="*.md" --include="*.sh" . | grep -v node_modules | wc -l
130
$ grep -rn "74 行\|85 条路径引用" --include="*.md" . | grep -v node_modules
AGENTS.md:42:  | M10 | `wc -l AGENTS.md` | < 150 行 | 本地仅 · 本地巡检 | 74 行
AGENTS.md:43:  | M11 | `bash scripts/check-doc-freshness.sh` | … | 85 条路径引用、0 失效
CHANGELOG-agent.md:64:  - **`AGENTS.md` 两处「最后实测」格子过期（M10 72→74…）   ← 历史记录，不回改
CHANGELOG-agent.md:109: 修改  AGENTS.md（72 → 74 行）…                        ← 历史记录，不回改
```

判读：真正要改的只有 `AGENTS.md:42` 与 `:43` 两格；`CHANGELOG-agent.md` 里的 `72→74` 是**历史留痕**，按「历史实测记录永不回改」的口径原样保留，不在本卡范围。

## 5. 双人批准（S12 专项，本卡真正的卡点）

S12 要求 `slow + 双人批准`。本项目现状：`CODEOWNERS` 顶部注释写明「人数不足，暂由仓库 owner `@706972745` 兜底全部路径」，`STATE.md` 里期 2 / 期 3 的「人工验收 + S12 双人批准」至今仍为 ⏳。

所以本卡在批准链上有两种走法，**须由用户选一种并留痕**：

- **走法 A（合规）** ← **用户 2026-11-27 16:54 选定**：人签 1 = 用户本人；人签 2 = 另一名真人（`@706972745` 之外）。两人都在本卡 §6 签名。
- **走法 B（豁免）**：仅 1 人签，并在 §6 写明「单人批准，理由：仓库仅 1 名 owner，属已知治理缺口」——这是**豁免而非常规流程**，必须显式记录，不许默认成「签一个就够了」。

## 6. 人签（**Agent 不得代签**，`DECISIONS.md` 红线：人签不代签 = 伪造批准）

四处签字位（走法 A 已选定 = 需要两个真人；第 1/2 处是同一人的不同职责，第 3 处必须是另一个人）。**签法：把 `____` 替换成「姓名 2026-11-27」，不新增行、不改其他字。**

| # | 签在哪                                                      | 签什么             | 谁签                     |
| - | -------------------------------------------------------- | --------------- | ---------------------- |
| 1 | `.spec/agents-md-metrics/spec.md` **第 11 行** `- 人签：____` | `姓名 2026-11-27` | 用户本人（业务意图真伪，不审实现）      |
| 2 | 本卡 **§4 末行**「影响分析人审」                                     | 打勾或写「清单无漏报」     | 用户本人                   |
| 3 | 本卡 **§6 下行「S12 第二人批准」**                                  | `姓名 2026-11-27` | 第二名真人（`@706972745` 之外） |
| 4 | 本卡 **§6 下行「人工验收」**                                       | `姓名 2026-11-27` | 改完备门禁后签                |

- S12 第二人批准（走法 A，必须与第 1 位不同人）：TangQuan 2026-11-27
- 人工验收（slow lane ⑦，改完后跑全门禁并由人确认）：TangQuan 2026-11-27

## 7. 收工核对

- [x] 门禁原始输出贴本卡（见下「门禁实测」块）
- [x] `check-spec.sh` EXIT 0（`必填字段 9/9`、`人签：IIEOzo 2026-11-27`、`五条判定全过`）
- [x] `check-scope.sh` 退出码 0（`通过：3 个改动文件全部在写入范围内`）
- [x] `CHANGELOG-agent.md` 追加；`STATE.md` 覆盖
- [x] `AGENTS.md` 除三处外 `git diff` 无其他行（`3 insertions / 3 deletions`）

### 7.1 门禁实测（2026-11-27 17:17，本机）

```text
$ wc -l AGENTS.md
81 AGENTS.md

$ bash scripts/check-doc-freshness.sh
[check-doc-freshness] 巡检文档：3 个（AGENTS.md docs/agents/rules/github-upload.md docs/agents/rules/render-guard.md）
[check-doc-freshness] 通过：检查 87 条路径引用，无失效引用

$ bash scripts/check-scope.sh docs/agents/cards/2026-11-27-agents-md-metrics.md --base HEAD
[check-scope] 通过：3 个改动文件全部在写入范围内
M1_EXIT=0

$ pnpm build
✓ built in 7.55s

$ pnpm test
# tests 529
# pass 528
# fail 0
# skipped 1
# duration_ms 2005.931

$ git diff --numstat AGENTS.md
3	3	AGENTS.md
```

### 7.2 验收签字的时序说明

§6 第 4 处「人工验收」的签字时间（17:16）早于本节门禁实跑（17:17）。**结论以本节原始输出为准**；签字只表示「同意按上述门禁清单验收」，不构成对结果的预先确认。

### 7.3 本卡范围外、本次新发现的漂移（不修，另开卡）

`AGENTS.md` G3 行的「最后实测」写 `tests 517 / pass 516`，本机实测已是 `tests 529 / pass 528`（前一张卡新增 6 条 + 期间其他增量）。按本卡 `Non-Goals`「不得顺手修正其他过期数字（发现即另开卡）」，**本次不改**，记录在此待下一张治理卡处理。

同批值得一起处理的：

- G3 行「65 个文件」需按实测文件数复核
- G2 行 `✓ built in 7.48s` 属时长记录，可保留（每次构建本就会变），但列头日期已随本卡更新

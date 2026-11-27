# 任务卡：AGENTS.md 门禁表 G3 行实测数字对齐

> 来源：上一张治理卡 `docs/agents/cards/2026-11-27-agents-md-metrics.md` §7.3 明确记录的遗留项（该卡 Non-Goals 禁止顺手改其他过期数字）。用户 2026-11-27 17:22 指示「把 G3 那两处漂移也一起改了」。
> spec：`.spec/agents-md-g3-metrics/spec.md`（人签前 `check-spec.sh` 判红，属设计意图）。

- 通道：slow（命中 S12 治理文件 `AGENTS.md`）
- 写入范围：`AGENTS.md`, `CHANGELOG-agent.md`, `STATE.md`
- 允许新增：`.spec/agents-md-g3-metrics/spec.md`, `docs/agents/cards/2026-11-27-agents-md-g3-metrics.md`
- S8=否
- 验收标准：从 spec 的 Acceptance Criteria 逐条复制 —— [ ] G3 行 `65 个文件` → `67 个文件`（与 `find tests -name "*.test.ts" | wc -l` 一致）；[ ] 末格 `tests 517 / pass 516` → `tests 529 / pass 528`（`fail 0` / `skipped 1` 保持）；[ ] 同格耗时按当次实测更新；[ ] unhappy path：复核输出与写入值不符时以当次真实输出为准重写，不许改测试或改 M7 口径去凑数；[ ] 除 G3 行外 `AGENTS.md` 其他字节不动
- 证据要求：`find tests -name "*.test.ts" | wc -l`（期望 67）+ `pnpm test`（期望 `tests 529 / pass 528 / fail 0 / skipped 1`）+ `check-spec.sh` EXIT 0 + `check-scope.sh` EXIT 0 + `triage.sh` 的 `S12` 行 + `wc -l AGENTS.md` 复核（应仍为 81，本卡不增删行）
- 禁止：改门禁脚本或阈值 / 改判级规则 / 增删测试 / 动 G1、G2、G4–G7 与 M 系列其他行 / 动 `docs/agents/load-bearing.md` / 整理 `AGENTS.md` 其他段落 / 加依赖
- 越界后果：任务整体打回（M1 机械检查）

## 1. 背景

上一张卡修掉了 M10（74→81 行）与 M11（85→87 条），当时按 Non-Goals 把 G3 行记为遗留（见该卡 §7.3）。现在把 G3 一并修掉。

为什么这条比 M10/M11 更值得修：G3 行同时还承担一个**机械约束**——「测试数不得较上次下降（手册 M7 单调性）」。基线写着 517，实际 529，这个数字就是「删测试换绿灯」的唯一参照；参照失真，单调性判断等于没锚点。文件数 65 → 67 同理（新增的两个测试文件正是本日两张卡留下的）。

## 2. 变更内容（一处两格，全在 `AGENTS.md` G3 行）

| 位置 | 现值 | 改为 | 依据 |
|---|---|---|---|
| 命令描述括号内 | `65 个文件` | `67 个文件` | `find tests -name "*.test.ts" \| wc -l` |
| 末格 | `tests 517 / pass 516 / fail 0 / skipped 1`，`2116ms` | `tests 529 / pass 528 / fail 0 / skipped 1`，耗时按当次实测 | `pnpm test` 原始输出 |

不动：`fail 0` 的判定语义、`skipped 1`、`手册 M7 单调性` 这一整句、执行时机列（`本地必跑 · CI`）。

## 3. 判级留痕

- 规则：`docs/agents/triage-rules.md` S12（路径命中 `AGENTS.md`）→ `slow + 双人批准`
- 判级输出（**逐字保留**）：

```text
判级：fast（未命中 S1–S12；diff 2 文件/100 行；base=HEAD；rules=S-1.3）
  - 注：S8=否（任务卡声明，未触发顶格重试）
EXIT=0
```

**与上一张卡同一个坑，已提前处理**：起草阶段 diff 里只有新增的 spec 与卡，`AGENTS.md` 还没动，S12 是路径口径看不到 → 起草时判 `fast`。按「人工只能上抬不能下压」，本卡直接按 slow 走，改完 `AGENTS.md` 后重跑并贴回本节（预期含 `S12 治理文件 AGENTS.md`）。

### 3.1 改完 `AGENTS.md` 后的定判（2026-11-27 17:33）

```text
$ bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-27-agents-md-g3-metrics.md
判级：slow（命中 S12 治理文件 AGENTS.md；base=HEAD；rules=S-1.3）
  - S12 治理文件 AGENTS.md
  - 注：S8=否（任务卡声明，未触发顶格重试）
  - 规模统计：3 文件/108 行（阈值 >10 文件或 >500 行）
TRIAGE_EXIT=1
```

与预判一致：**S12 命中**，S7 未命中。

## 4. 影响分析（slow lane ②）

- 直接影响：`AGENTS.md` G3 行两格文本；**行数不变**（同行替换），`wc -l` 应仍为 81，与 M10 格自洽。
- 间接影响：无代码影响。`AGENTS.md` 不被任何脚本解析，判级与门禁只看路径与内容本身。
- 数据与落盘：无。
- 跨项目契约：无。
- 公共方法调用方：无代码 API；G3 的引用面用 grep 取证（见 §4.1）。
- 权限与数据隔离：不涉及。
- 回归项：
  - [ ] M10 `wc -l AGENTS.md` < 150 且仍为 81 → 本机执行
  - [ ] M11 `bash scripts/check-doc-freshness.sh` → 本机执行（应不变）
  - [ ] M1 `bash scripts/check-scope.sh` → 本机执行
  - [ ] G3 `pnpm test` → 本机执行 + CI（`ci.yml`）

**人审（只勾选清单无误报/漏报，不审实现）：IIEOzo 2026-11-27**

### 4.1 grep 取证

```bash
$ grep -rn "517 / pass 516\|65 个文件" --include="*.md" . | grep -v node_modules | cut -c1-80
./AGENTS.md:36:        | G3 | `pnpm test`（…，65 个文件）
./docs/agents/roadmap.md:67:  | G3 前端单测 | …65 个文件… tests 517 / pass 516…
./docs/qa/phase1-acceptance-2026-11-26.md:296:  | G3 | `tests 517 / pass 516 / fai…
（另有 CHANGELOG-agent.md 历史条目、上一张卡 §7.3 的引用，均为留痕）
```

**为什么只改 `AGENTS.md` 一处**：`docs/agents/roadmap.md` 那一行上方自带声明——「上表是期 1 排期时的快照，**唯一权威副本在 `AGENTS.md` 门禁命令表**……两者不一致时以 `AGENTS.md` 为准」，属**设计上的历史快照**，改了反而抹掉排期当时的记录；`docs/qa/phase1-acceptance-2026-11-26.md` 是那一期的验收留痕，同理不动。`CHANGELOG-agent.md` 里的旧数按「历史实测记录永不回改」保留。

## 5. 双人批准（S12 专项）

沿用上一张卡已走通的**走法 A**（用户 2026-11-27 16:54 定，17:16 实际执行：`IIEOzo` + `TangQuan`）：两名真人各签一处，第二人必须与第一人不同。

## 6. 人签（**Agent 不得代签**，`DECISIONS.md` 红线：人签不代签 = 伪造批准）

四处签字位。**签法：把 `____` 替换成「姓名 2026-11-27」，不新增行、不改其他字。**（`YES` / `OK` / `已阅` 一律不算签名——上一张卡退回过一次。）

| # | 签在哪 | 签什么 | 谁签 |
|---|---|---|---|
| 1 | `.spec/agents-md-g3-metrics/spec.md` **第 11 行** `- 人签：____` | `姓名 2026-11-27` | 用户本人 |
| 2 | 本卡 **§4 末行**「人审」 | 打勾或写「清单无漏报」 | 用户本人 |
| 3 | 本卡 **§6 下行「S12 第二人批准」** | `姓名 2026-11-27` | 第二名真人（与第 1 位不同） |
| 4 | 本卡 **§6 下行「人工验收」** | `姓名 2026-11-27` | 门禁跑完后签 |

- S12 第二人批准（走法 A，必须与第 1 位不同人）：TangQuan 2026-11-27
- 人工验收（slow lane ⑦，改完后跑全门禁并由人确认）：TangQuan 2026-11-27

## 7. 收工核对

- [x] 门禁原始输出贴本卡（见 §7.1）
- [x] `check-spec.sh` EXIT 0（`人签：IIEOzo 2026-11-27`、`五条判定全过`）
- [x] `check-scope.sh` 退出码 0（`通过：3 个改动文件全部在写入范围内`）
- [x] `CHANGELOG-agent.md` 追加；`STATE.md` 覆盖
- [x] `AGENTS.md` 除 G3 行外 `git diff` 无其他行（`1 insertion / 1 deletion`）；`wc -l` 仍为 **81**

### 7.1 门禁实测（2026-11-27 17:33，本机）

```text
$ find tests -name "*.test.ts" | wc -l
67

$ pnpm test
# tests 529
# pass 528
# fail 0
# skipped 1
# duration_ms 1918.1657

$ git diff --numstat AGENTS.md
1	1	AGENTS.md

$ wc -l AGENTS.md
81 AGENTS.md

$ bash scripts/check-doc-freshness.sh
[check-doc-freshness] 通过：检查 87 条路径引用，无失效引用

$ bash scripts/check-scope.sh docs/agents/cards/2026-11-27-agents-md-g3-metrics.md --base HEAD
[check-scope] 通过：3 个改动文件全部在写入范围内
M1_EXIT=0
```

### 7.2 验收签字时序

§6 第 4 处「人工验收」在门禁跑完后由人签（签字时间晚于 §7.1）。**结论以 §7.1 的原始输出为准**。

### 7.3 附带说明：为什么没连带改 `roadmap.md` 与 `docs/qa/*`

`docs/agents/roadmap.md:67` 同样写着「65 个文件 / tests 517」，但该表上方自带声明「期 1 排期时的快照，**唯一权威副本在 `AGENTS.md` 门禁命令表**，两者不一致时以 `AGENTS.md` 为准」——属**设计上的历史快照**；`docs/qa/phase1-acceptance-2026-11-26.md:296` 是那一期的验收留痕。两者都不改，理由已写进 §4.1。

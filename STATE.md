# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-11-26（期 2 第三会话 · 按 QA 验收报告 D-01~D-11 返工）

## 目标（本会话）

把期 2 交付物（M15 判级引擎 `scripts/triage.sh`、spec 门禁 `scripts/check-spec.sh`、任务卡载体 `docs/agents/cards/`）按 QA 独立验收报告逐条返工，**优先修掉 P0 门禁假绿**，其余照单改；**规则表一个字不动**（owner 是架构师）。

## 现状（一句话）

返工完成、可复验；**唯一未点亮的仍是人批准点**：① `.spec/governance-phase2/spec.md` 人签为空；② ⑦ 人工验收 + S12 双人批准未开始（⑥ 独立审查已由 QA 交付）。

| 项 | 状态 | 证据 |
|---|---|---|
| M15 判级引擎 `scripts/triage.sh` | ✅ 上线 + **D-01/D-03/D-04 返工 + S-1.3 重命名口径**（删除 D 状态纳入判级；S4 依赖区段按花括号配对；S4 证据取新出现包名；四处 `git diff` 加 `--no-renames`） | `scripts/triage-selftest.sh` → 截至 2026-11-26 实测 `PASS 35 / FAIL 0`，EXIT 0 |
| 删除文件判级（D-01，P0） | ✅ 已修（`ACMR` → `ACMRD` + 删除文件内容取 `git show <base>:<path>` 基线原文） | `git rm src/state/fontStore.ts` → `slow（S1 承重墙…）` EXIT 1（返工前 `fast 0 文件/0 行` EXIT 0） |
| 重命名判级（S-1.3） | ✅ 已修（`--no-renames` 让 `git mv` 的旧路径进入路径类规则） | selftest `S1-r+`：`slow（命中 S1 承重墙 src/state/fontStore.ts…）`；`S1-r-`：`fast`（2 文件/2 行） |
| spec 门禁 `scripts/check-spec.sh` | ✅ 上线（5 条判定：字段/过期/人签/承重墙对账） | 四态实测 1/1/0/1 |
| 任务卡载体 `docs/agents/cards/` | ✅ 模板 + 2 个实例（卡 + 影响分析） | M1 `check-scope.sh` → 18 文件在范围内 + **1 处预期红 `docs/qa/`**（验收报告不进实施预算，主理人裁定单独提交） |
| 期 2 自有 spec | ⏳ **等人签** | `check-spec.sh` 唯一红灯 = 「人签仍为占位符「____」」 |
| 文档同步（AGENTS/INDEX/STATE/CHANGELOG/metrics/inventory:86） | ✅ 数字全回填实测值 | `wc -l AGENTS.md` = 72；M11 54 条 0 失效；INDEX 60 个路径 token 0 缺失 |
| ⑥ 独立审查 | ✅ QA 已交付 `docs/qa/phase2-acceptance-2026-11-26.md` | 强制 14 例全过；另 11 项缺陷（1×P0 / 2×P1 / 8×P2），本轮全部返工 |
| ⑦ 人工验收 + S12 双人批准 | ⏳ 待用户 + 仓库 owner | 主理人 + `@706972745` |

## 已做决策（本会话，按时间序）

1. **任务卡通道 fast → slow**：规则表落盘后由 `scripts/triage.sh` 机器复判，命中 **S12 治理文件**（写入范围含 `AGENTS.md` 等 3 处）+ **S7 规模**。第一轮「未命中 S1–S11」的起草依据保留在卡内作为改判留痕。**不拆卡（主理人裁定）**：`triage.sh` 判真实工作区 diff，拆卡不改变通道。
2. **判级规则唯一权威 = `docs/agents/triage-rules.md`（版本号以该文件首行为准，本文件与 AGENTS/INDEX 都不维护副本——每升一版改一处数字就是漂移源）**。`triage.sh` 不定义规则、不新增编号，版本号从规则文件读取；改规则须走 §4 三步，owner 是架构师。
3. **spec 人签留 `____`，不代签**。红灯是设计意图：绿灯必须由人点亮，代签 = 伪造批准。
4. **规则口径缺陷：上报 → 架构师升版 → 按新规则改实现（一次完整闭环）**。S-1.1 收窄 S6/S9 扫描范围后文档假阳消失；**遗留二阶问题**：`scripts/triage-selftest.sh` 夹具必须写出字面量 → 重判行仍带 `S6/S9 …triage-selftest.sh:278/342`，**不规避**（拼字符串躲正则 = 改代码骗门禁），建议 **S-1.4** 处理（该建议原写 S-1.3，但 S-1.3 已用于重命名口径，顺延）。
5. **D-01 定性为实现偏离规则，不是规则缺陷**：S1 原文 `git diff --name-only <base>` ∩ 路径表、S7 原文「文件数 = 唯一路径数 + 未跟踪」都没排除删除，故改脚本不改规则表；修完必须**补删除用例**——29 例全绿却一例不覆盖删除，正是 P0 假绿通过所有自检的原因。
6. **返工扩范围要留痕**：`docs/agents/inventory.md`（只改第 86 行「整条作废」，QA D-11 指派）与 `docs/qa/phase2-acceptance-2026-11-26.md`（QA 的报告，工程师一字不改）列入本卡写入范围，只为让 M1 不误判越界，理由写在卡内说明第 5 条。

## 下一步（离开本会话前的交接）

1. **QA 二轮复验（增量）**：只回归 D-01 两个删除用例 + D-03 的 `main` 用例、改动文件原始输出、M1/M10/M11/G1/G3 复跑；不重跑全部用例。
2. **架构师修 2 项非本卡缺陷**：`docs/agents/gates-map.md` 的 D-05 两处数字（M10 68→72、M11 45→54）与 D-09（M15 标 🟡 与图例矛盾）。
3. **用户人签** `.spec/governance-phase2/spec.md` 的 `人签：____` → `姓名 2026-11-26`，再跑 `check-spec.sh` 应变绿。
4. **人工验收 + 双人批准**（主理人 + `@706972745`）→ 通过后本卡收口，`CHANGELOG-agent.md` 追加验收结论。
5. **提交时机仍待用户批准**：全部治理文件仍未 commit / 未 push（18 个改动文件）。
6. 期 3 候选（`gates-map.md` 的 🔴 项）：M6 依赖白名单、M2/M3 吞错 lint、把 `triage-selftest.sh` 与 `check-spec.sh` 接入 CI（本轮按铁律未动 `agent-gates.yml`）。

## 约束（写入范围 / 非目标）

- 允许写：`.spec/`、`scripts/`（`triage.sh` / `triage-selftest.sh` / `check-spec.sh`）、`docs/agents/cards/`、`AGENTS.md`、`docs/agents/INDEX.md`、`docs/agents/inventory.md`（仅第 86 行）、`STATE.md`、`CHANGELOG-agent.md`、`docs/agents/metrics.md`；`docs/qa/` 下 QA 的报告只读挂范围。
- **非目标**：不改任何源码（`src/`、`src-tauri/`、`tests/`、`tools/` 一个字节没动）；不改 `ci.yml` / `release.yml` / `agent-gates.yml`；不加依赖、不动 `pnpm-lock.yaml`；不改 `docs/agents/triage-rules.md`、`docs/agents/gates-map.md`、`docs/agents/load-bearing.md`、`CODEOWNERS`；**不 commit / 不 push**；手册原文只读。

## 上下文健康度

本会话交付完毕、无未完成事务。新会话按 `AGENTS.md` → `DECISIONS.md` → 本文件 → 任务卡（`docs/agents/cards/2026-11-26-phase2.md`）→ QA 报告（`docs/qa/phase2-acceptance-2026-11-26.md`）→ spec（`.spec/governance-phase2/spec.md`）顺序接手即可。
**注意：全部治理文件仍未跟踪、未提交；换机器/重克隆/工作区被清理会丢。**

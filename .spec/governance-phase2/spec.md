## Feature: 期 2 治理自检闭环（spec 门禁 + 任务卡载体 + 判级引擎）

- Problem: 期 1 之后「该不该走 slow、这个需求到底要什么、改动有没有越界」三个判断全靠口头裁量与聊天记录：判级没有代码（M15 缺执行者）、spec 没有载体（`.spec/` 空）、任务卡没有实例目录，导致 ① 同一句话在新会话里可以被重新解释，② 越界只能等 M1 事后拦，事前无人能说清预算，③ 没有任何机械证据能证明「这次真的按流程走了」。可观察现象：`docs/agents/metrics.md` 五个指标全部「待采集」，因为分母（任务卡）不存在。
- Success Metrics: ① `scripts/triage.sh` 对本仓真实 diff 输出一行可贴进任务卡的判级结论，且 `scripts/triage-selftest.sh` **覆盖 S1–S12 正反例 + 删除/重命名/边界，全部通过（数量以脚本实测输出为准，不在本文件写死例数——每轮改一次规则就要改一次数字，那是漂移源）**；② `scripts/check-spec.sh` 四态（缺字段 / 过期 / 齐全 / 承重墙未声明）分别返回 1/1/0/1；③ `.spec/governance-phase2/spec.md` 自身可被 check-spec 解析，唯一红灯为用户人签未签（设计意图）；④ 本任务卡被自家判级引擎判为 slow 且证据点名 S12 + S7；⑤ **删除（D）状态必须被判定**：`git rm` 承重墙文件 → slow + S1，删 12 文件 → slow + S7（P0 假绿回归项）。
- Acceptance Criteria: [ ] triage.sh 退出码 0=fast / 1=slow / 2=用法错误，且 slow 时逐条打印 `  - S<n> …` 证据行；[ ] triage-selftest.sh 输出 `PASS n / FAIL 0`（`n` = 用例总数，以脚本实测输出为准），任一失败 exit 1；[ ] **unhappy path**：`--base` 给无效 ref → exit 2 且不静默放行；`--card` 缺失时 S8 不命中并在留痕里写明「S8 未判」；spec 人签为 `____` → check-spec 判红并点名「人签仍为占位符」；[ ] 承重墙对账：diff 碰 `CODEOWNERS` 里的路径而 spec 未声明 → 逐条打印并判红；[ ] `AGENTS.md` 补 M15 与 spec 门禁两行后仍 <150 行，M11 无失效引用
- Non-Goals: 不改 schema、不动 DTO、不加新依赖、不整理旧代码；不引入 lint/依赖白名单（M6 缺口留给期 3）；不做 CI 接线（`agent-gates.yml` 本轮不动）；不改判级规则表（S1–S12 由架构师持有，工程师只按编号实现）
- Constraints: 日志与证据文件不得记录密钥/Token；判级只用 git 数据源（不读 IDE/聊天记录），保证可复现；临时文件只落 `${TMPDIR:-/tmp}` 且用后即删，不许污染主仓；规则版本号单源读 `docs/agents/triage-rules.md`，脚本内不另写一套编号；占位符 `____`、`...`、`YYYY-MM-DD` 一律视为未填
- Evidence: `bash -n scripts/triage.sh scripts/triage-selftest.sh` 原始输出；`bash scripts/triage-selftest.sh` 的 `PASS/FAIL` 明细与总数；`bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-26-phase2.md` 判级行 + 退出码；`bash scripts/check-spec.sh --spec .spec/governance-phase2/spec.md` 原文（预期唯一红灯 = 人签）；M1 `check-scope.sh` 输出 + EXIT 0；M10 `wc -l AGENTS.md` <150；M11 `check-doc-freshness.sh` 绿；G1 `pnpm i18n:check` 与 G3 `pnpm test` 原始输出（无源码改动，作回归基线）
- 受影响文件：`scripts/triage.sh`, `scripts/triage-selftest.sh`, `scripts/check-spec.sh`, `.spec/TEMPLATE.md`, `.spec/README.md`, `.spec/governance-phase2/spec.md`, `docs/agents/cards/TEMPLATE.md`, `docs/agents/cards/2026-11-26-phase2.md`, `docs/agents/cards/2026-11-26-phase2-impact.md`, `AGENTS.md`, `docs/agents/INDEX.md`, `docs/agents/inventory.md`, `STATE.md`, `CHANGELOG-agent.md`, `docs/agents/metrics.md`
- 过期时间：2026-12-26
- 人签：____

---

## 附：本 spec 的两处刻意说明

1. **人签留空是设计意图，不是遗漏**：spec 门禁的第一处人批准点必须由人点亮。`check-spec.sh` 因此**应当**对本文件判红，红灯原文为「人签仍为占位符「____」」。任何人（含 Agent）不得代签——代签即伪造批准，比红灯更坏。
2. **没有源码路径不等于没有风险**：本 feature 全部产出是治理资产，但治理资产的失效方式是「门禁假绿」而不是「功能崩」。所以 Success Metrics 全部落在**门禁自身的可测试性**上（selftest 正反例、四态退出码、承重墙对账），而不是「文档写完了」。

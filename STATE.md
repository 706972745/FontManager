# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-11-27（期 3 收口 + 公开仓/私有仓分离 + 2.8.1 已发版 · 待 spec 人签与私仓授权）

## 目标（本次会话）

按用户指示完成期 3 三项（① M6 依赖白名单；② M2/M3 吞错门禁（只判新增行）；③ 把 `triage-selftest.sh` 与 `check-spec.sh` 接进 `agent-gates.yml`），并做**期 3 收口**：按用户指示删除交接稿 `docs/agents/HANDOFF-phase3.md`（其有效信息已并入本文件与 `CHANGELOG-agent.md`）、同步 `docs/agents/INDEX.md` / `docs/agents/gates-map.md` / `CHANGELOG-agent.md` / 任务卡，覆盖本文件。

## 现状（一句话）

期 0–期 3 收口完成、工程自检全绿；**仓库已按「公开仓只放源码+说明 / 私有仓放全量」分离**，公开仓已发 **v2.8.1**（CI 与 Release 均 success）；**私有仓 `FontManager-Private` 已建但推送被细粒度 PAT 的仓库授权挡住（403）**；两处 spec 仍待人签。

| 项 | 状态 | 证据 |
|---|---|---|
| 期 3 三项（M6 / M2-M3 / CI 接线） | ✅ 已交付 + QA 独立验收（`Pass with issues` / `IS_PASS: YES`，8 条缺陷全关） | 本期收口未改任何 `scripts/**` 与 workflow，验收证据持续有效 |
| M6 `scripts/check-deps.mjs` | ✅ 上线 | selftest 全绿（用例数以脚本输出为准）；主仓空跑 `PASS`；新增/升级/锁文件漂移/清单被删除 → `FAIL 1` |
| M2/M3 `scripts/check-silent-errors.mjs` | ✅ 上线（只判新增行） | 真实金丝雀 `bad-diff-silent-catch.patch` → `FAIL 1` 并点名 `src/lib/__canary__/silentPref.ts:8`；存量 **189 处**冻结 |
| P0 假绿（已修） | ✅ | 补 `git ls-files --others` 全文新增行后金丝雀转 `FAIL 1`；S16/S17/S18 钉住 |
| CI `agent-gates.yml` | ✅ 3 → 7 job | `m15-triage-selftest` / `spec-gate` / `m6-deps` / `m2-silent-errors`；既有 3 个 job 字节未动；结构自检 7 job / 0 tab |
| **期 3 收口（本次）** | ✅ | 删除 `docs/agents/HANDOFF-phase3.md`（未跟踪文件，无 git 历史）；`docs/agents/` 下 .md 实测 **16 个**（顶层 7 + rules×1 + playbooks×3 + cards×5）；INDEX 附注 5 口径 14→16、cards×3→cards×5；gates-map M1 行 15→**14**；`AGENTS.md` 门禁表 M10 / M11 两处「最后实测」末格 72→**74 行**、54→**60 条**（期 3 收工漏改的沉淀漂移，本次按实测更正，行数仍 74）；任务卡第 5 行「允许新增」移除已删的 `docs/agents/HANDOFF-phase3.md`（该字段只描述现存交付物，删除痕迹留在 §5） |
| 判级（M15） | ✅ | 本卡 `slow（S7 14 文件/2767 行；S12 gates-map + AGENTS.md）` EXIT 1（行数为判级当次快照，文档自身增删行会微动，通道不变）；S7 **不拆卡**（理由在卡内 §3，交 ⑦ 确认） |
| 门禁实测（2026-11-27 本机） | ✅ 全绿 | G1 `OK`（zh-TW 1334/1334 100%）· G2 `✓ built in 8.04s` · G3 `tests 517 / pass 516 / fail 0 / skipped 1`（2007ms）· G4 `Finished dev profile … in 15.82s` EXIT 0（增量构建，13 warnings lib / 12 warnings lib test）· G5 `336 passed / 0 failed / 16 ignored` 1.39s · G6 `FAIL 0 · WARN 2 · PASS` · G7 `on` · M6 `PASS` · M2/M3 `PASS` · M10 **74 行** · M11 **60 条 / 0 失效** · M15 selftest `PASS 35 / FAIL 0`（共 35 例）EXIT 0 · spec 两处 8/9 字段、承重墙触及 0、唯一 ✗「人签仍为占位符」 |
| 两处 spec 人签 | ⏳ **唯一红灯** | `check-spec.sh` 对 phase2/phase3 均 8/9 字段、承重墙 0 触及、唯一失败「人签仍为占位符」 |
| 人工验收 + S12 双人批准 | ⏳ | 主理人 + `@706972745`；同时确认 S7 不拆卡解释 |
| commit / push | ⏳ | `main` ahead 4 未 push；本轮 14 个改动文件未 commit |

## 已做决策（按时间序，含期 3 与收口）

1. **人签不代签**：`spec.md` 附录第 1 条与 `AGENTS.md` 红线同口径；Agent 签 = 伪造批准。只给命令，由人点亮。
2. **`STATE.md` 覆盖、不删除**：`AGENTS.md`（两处）、`DECISIONS.md` Done 标准、`INDEX.md`、`roadmap.md`、`metrics.md`、`triage-rules.md` 均引用它，删除会让 M11 一片失效；按它自己的「任务结束覆盖清空」执行。
3. **吞错门禁只判新增行**（棘轮），不做全量 lint：存量 **189 处**（空 catch 66 / 只 return 10 / `.catch` 静默 111 / Rust 空 arm 2），源码不在治理范围；全量 = 一上线就假红 → 被加豁免绕过（手册 7.3）。
4. **白名单独立文件** `scripts/deps-allowlist.txt`：`manifest|name|version|日期|理由` 全等才放行；**禁止行内标记豁免**（后门）。
5. **CI 只追加 job**，既有 3 个 job 本体不动；`spec-gate` 只判本次 diff 触及的 spec；`schedule` 无基线则 notice 跳过（避免每周重判上个提交假红）。
6. **S7 不拆卡**（与期 2 先例一致）：triage 判真实 diff，拆卡不改变通道；三个交付物同一 spec/验收；交 ⑦ 人工验收确认。
7. **YAML 无本地解析器**（无 pyyaml/ruby/yq）：只做结构自检（0 tab / 7 job / 关键 run 行），真解析留待首推后 `workflow_dispatch`。
8. **数字单源 = 189**：早期「73+2」只数了前两类，已作废（`gates-map.md` §5 保留分项）。
9. **收口时删交接稿而非留档**（2026-11-27）：用户明确指示删除；交接稿是未跟踪文件（不进 `git diff`、无历史），留着必然成为下一处悬空引用（`HANDOFF.md` 已踩过一次）。有效信息先并入本文件与 `CHANGELOG-agent.md` 再删。
10. **INDEX 数量口径以实测为准**：`find docs/agents -name "*.md" | wc -l` = 16。旧值「14 / cards×3」在期 3 落卡时就已过期（实际 5 张卡），本次一并修正，不留旧值。

## 下一步（离开本会话前的交接）

1. **用户人签两处 spec**：`.spec/governance-phase2/spec.md` 与 `.spec/governance-phase3/spec.md` 的**第 11 行**，`人签：____` → `姓名 2026-11-27`；然后各自跑 `bash scripts/check-spec.sh --spec <file>` 应变绿。
2. **人工验收 + S12 双人批准**（主理人 + `@706972745`），并确认 S7「本次不拆卡」的解释。
3. **推私有仓**（当前唯一阻塞）：细粒度 PAT 只授权了公开仓 → 去 token 的 *Repository access* 加上 `FontManager-Private`（*Contents: Read and write*），然后 `git push private main --tags`。规则见 `docs/agents/rules/github-upload.md`。
4. **公开仓已上线，别再直推 `main`**：本地 `main` 含治理体系，直推会把治理文件送进公开仓；公开侧一律走 `public` 分支 → `git push origin public:main`。
5. **发版流程已验证可用**：版本号五处 + `CHANGELOG.md` 段落 + `v*` tag → `release.yml` 自动构建并发布（v2.8.1 实测 success，签名步骤因无 Signpath Secrets 跳过属预期）。
4. **另案（未做，照旧）**：① M1 真实 PR 接线（需先定「任务卡从哪来」）；② M12 金丝雀扩面（`canary-m2` / `canary-m6`）；③ 存量 **189 处**吞错清理（需含源码范围的任务卡）；④ CRLF 专项用例（S19–S21）；⑤ `docs/agents/gates-map.md` 是否进 M11 `TARGETS`（先定「期次卡引用算证据还是失效」口径）；⑥ spec「受影响文件」字段含历史路径（phase3 spec 第 9 行仍写已删的 `docs/agents/HANDOFF.md`）——**属人签时由人一并更正，Agent 不改 `.spec/**`**。
5. 期 2 仍待人签与人工验收（`main` ahead 4 的 4 个 commit：`22aa331` / `3b2c3a9` / `92d2af1` / `7707ba6`）。

## 约束（写入范围 / 非目标）

- 允许写（本次收口实际改了 6 个文件 + 删 1 个）：`AGENTS.md`（仅 M10 / M11 两行末格）、`docs/agents/INDEX.md`、`docs/agents/gates-map.md`、`CHANGELOG-agent.md`、`STATE.md`、`docs/agents/cards/2026-11-26-phase3.md`；删除 `docs/agents/HANDOFF-phase3.md`（未跟踪文件，不出现在 `git diff`）。
- **非目标**：不改 `src/` `src-tauri/` `tests/` `tools/`；不改 `ci.yml` / `release.yml` / `agent-gates.yml`；不改任何 `.spec/**`（spec 不许动，更不许代签）；不改 `docs/agents/triage-rules.md`（S1–S12 一字不动）、`load-bearing.md`、`CODEOWNERS`、`scripts/**`；不加依赖、不动 `package.json` / `pnpm-lock.yaml` / `Cargo.*`；不 commit / 不 push；手册原文只读。

## 上下文健康度

期 3 收口完成、工程自检全绿；未完成事务只有**人签 + 人工验收 + push**。新会话按 `AGENTS.md` → `DECISIONS.md` → 本文件 → `docs/agents/cards/2026-11-26-phase3.md` → `.spec/governance-phase3/spec.md` → `docs/agents/gates-map.md` 顺序接手即可（交接稿已按用户指示删除，本文件即交接正本）。
**注意：`main` ahead 4 未 push（期 2 的 4 个 commit），本轮 14 个改动文件未 commit；换机器/重克隆都会看不到这些改动。**

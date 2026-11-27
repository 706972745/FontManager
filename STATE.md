# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-11-27（AGENTS.md 两张治理卡全部收口：M10/M11 + G3 · 双仓推送）

## 目标（本次会话）

按用户指示收掉滚动抖动修复收工复核发现的两批口径漂移（先「尾巴一用 A 方案」，再「G3 那两处也一起改」），都是**修账不是修功能**：`AGENTS.md` 门禁表是唯一速查口径，数字失真会把「上次体检结果」变成假证据。

| 卡 | spec | 改了什么 |
|---|---|---|
| `docs/agents/cards/2026-11-27-agents-md-metrics.md` | `.spec/agents-md-metrics/` | 列头日期 + M10 `74→81` + M11 `85→87` |
| `docs/agents/cards/2026-11-27-agents-md-g3-metrics.md` | `.spec/agents-md-g3-metrics/` | G3 `65 个文件→67`、`tests 517/516→529/528`、`2116ms→1918ms` |

## 现状（一句话）

两卡都改完、门禁全绿、双人批准走通（`IIEOzo` + `TangQuan`）；`AGENTS.md` 累计 `4 行` 变更（`3 3` + `1 1`），`wc -l` 仍为 **81** 与 M10 格自洽。

| 项 | 状态 | 证据 |
|---|---|---|
| `AGENTS.md` 修账 | ✅ | 列头日期 + M10 `81 行` + M11 `87 条` + G3 `67 文件 / 529 / 528 / 1918ms` |
| M10 `wc -l AGENTS.md` | ✅ | `81`（上限 150） |
| M11 `check-doc-freshness.sh` | ✅ | `通过：检查 87 条路径引用，无失效引用` |
| `check-spec.sh`（两卡） | ✅ | 均 EXIT 0（9/9 字段、人签 `IIEOzo 2026-11-27`、承重墙触及 0） |
| M15 `triage.sh` | ✅ | 两张卡改完后均 `slow（命中 S12 治理文件 AGENTS.md）` |
| M1 `check-scope.sh` | ✅ | 两卡均 `通过`（3 文件 / 3 文件） |
| G2 `pnpm build` | ✅ | `✓ built in 7.55s` |
| G3 `pnpm test` | ✅ | `tests 529 / pass 528 / fail 0 / skipped 1`（1918ms）；`find tests -name "*.test.ts"` = **67** |
| 双人批准（S12） | ✅ | spec 人签 `IIEOzo 2026-11-27`；S12 第二人 `TangQuan 2026-11-27` |
| 前一张卡（C1/C2） | ✅ 已提交 | `f0da4f4`，8 文件 +405/-44，用户真机验收通过 |

## 已做决策

1. **单开卡而不是攒批**（用户 2026-11-27 16:48 裁定）：起因是数字失真会让「上次体检结果」变成假证据，虽然只影响可读性、不影响任何判定。
2. **起草阶段判级 `fast` 仍按 `slow` 走（人工上抬）**：此刻 diff 里只有新增的 spec 与任务卡，`AGENTS.md` 还没动，S12 是**路径口径**看不到；本卡实质改动就是 `AGENTS.md`，落笔必然命中。按 `triage-rules.md`「人工只能上抬不能下压」处理，改完后 §3.2 重跑已确认 `S12` 命中。
3. **第二人批准不接受 `YES` 当签名**（2026-11-27 17:14 退回一次）：第一次被填成 `YES 2026-11-27`，等于单人放行写两个字母，正撞 S12「防单人改治理文件」的立意。退回后改为真名 `TangQuan`。**`YES`/`OK`/`已阅` 这类占位不是签名。**
4. **不顺手改 G3 行的过期数字**：`AGENTS.md` G3 行仍写 `tests 517 / pass 516`、`65 个文件`，实测已 `529 / 528`。本卡 `Non-Goals` 明确「不得顺手修正其他过期数字（发现即另开卡）」，所以记录不修（见卡 §7.3）。
5. **不删 M11 原括号注里的历史值**：格子里「由 60 升至 85」随重写去掉，但 60→85 的历史留在 `CHANGELOG-agent.md` 旧条目里，符合「历史实测记录永不回改」。

## 下一步（离开本会话前的交接）

1. **双仓推送**（按 `docs/agents/rules/github-upload.md`）：
   - 私有仓：`git push private main --tags`（`main` 含全量源码 + 治理）
   - 公开仓：切 `public` 分支，**只取 `f0da4f4` 里的 4 个源码文件**（`src/components/FontGrid.tsx`、`src/components/FamilyCard.tsx`、`src/lib/gridMetrics.ts`、`tests/gridMetrics.test.ts`），提交后 `git push origin public:main`；**绝不允许 `git push origin main`**，也不许把 `b235cc8` / G3 卡（纯治理）带上公开侧
   - 推前必跑 §5 的黑名单 grep，**有输出就停**
2. **尾巴二（静默安装）仍悬着**：现象已确认 —— `setup.exe /S` 退出码 0 但零落盘；`/S /D=<目录>` 两次都挂死到 150s 超时；对照手点图形向导能装成功（`uninstall.exe` 16:27 那次）。**根因未定**，最可能是 `both` 模式的 `MULTIUSER_EXECUTIONLEVEL Highest` 在非交互环境里等 UAC。下一步要么读 `.onInit` 静默分支的完整走向，要么装 Process Monitor 跑一次（需用户同意动工具）。**不要再去试静默安装**——这台机器上三次都失败。
3. **G3 行已收口**（原「下一张治理卡可捎带」项），`AGENTS.md` 门禁表目前 M10 / M11 / G3 三处均与实测一致；**G2 行的 `built in …s` 是每次构建都会变的时长记录，按设计保留最后一次值，不视为漂移。**
4. **另案（照旧）**：① 位置地标（外部方案 5.4，中文族名取不出拼音首字母、排序键 `name` ≠ 显示名，约 1.5~2 人日）；② 存量 189 处吞错清理；③ M1 真实 PR 接线；④ 期 2 / 期 3 spec 仍待人签。

## 约束（本卡写入范围 / 非目标）

- 允许写：`AGENTS.md`、`CHANGELOG-agent.md`、`STATE.md`；新增 `.spec/agents-md-metrics/spec.md`、`docs/agents/cards/2026-11-27-agents-md-metrics.md`。
- **非目标**：不改门禁命令与阈值、不改判级规则 S1–S12、不新增门禁项、不动 `docs/agents/load-bearing.md`、不顺手修正其他过期数字、不整理 `AGENTS.md` 其他段落、不加依赖、不改版本号。

## 上下文健康度

本卡工作已完成并全绿，未完成事务只有**提交**和**尾巴二根因定位**。接手顺序：`AGENTS.md` → `DECISIONS.md` → 本文件 → `docs/agents/cards/2026-11-27-agents-md-metrics.md`。
**注意：本卡改动仍在工作区未提交，换机器/重克隆都会看不到。**

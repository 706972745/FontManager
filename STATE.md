# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-11-30 18:05（MCP 1.6.0 第六轮修复完成、门禁全绿、两仓待推）

## 目标（本次会话）

同事 16 工具全量矩阵报告（83 执行 / PASS 83 / 0 P0-P1，8 项 P2–P3）→ 用户 17:04：「尝试复现有问题的地方，然后修复，分派给子智能体，然后更新上传到 GitHub 公开仓库，包含所有说明文档到最新。」

## 现状（一句话）

D1–D8 全部修复 + 新增第 17 个工具 `list_curation`（MCP 1.5.0 → **1.6.0**）；单测 57 → **75**、全仓 **629**（pass 628 / fail 0 / skip 1 既有）、G1–G7 + M 系列全 PASS、M1 8 文件通过、QA 路由 **NoOne**；两仓提交与推送待收口。

| 项 | 状态 | 证据 |
|---|---|---|
| D1 描述契约 | ✅ | `take_snapshot` 描述含 `slim`/`note`（QA C7 验） |
| D2/D3 宽容度文档 | ✅ | schema + README 写明宽容布尔、数字字符串；`confirm` 是唯一严格例外 |
| D4 未知名列名单 | ✅ | 真机文案含 `fthth / 852（共 2 份）`；假 API 里 DELETE 仅 1 次 |
| D5 回读通道 | ✅ | 新工具默认 **643 B**、明细零泄漏；`full:true` 465,450 B；`rate_font` 回读 `verified` |
| D6 点名被跳过字族 | ✅ | `skippedFamilies` + 与 `skippedSystem` 自洽；预检失败降级不编名单 |
| D7 同名覆盖提示 | ✅ | `overwritten:true` + `previousEntries`/`previousCreatedAt` |
| D8 `changed` 说真话 | ✅ | 全已启用/停用 → `changed:false` + **POST=0**；纯系统字体 `faces:0` → `changed:false` |

## 已做决策

1. **`changed` 只反映真实改动**（`faces>0`），不是「发过写请求」。纯系统字体 `faces:0` 时回 `changed:false` + 点名 + 「没有任何字面被改动」——否则 Agent 会念成「已经启用了」。
2. **`list_curation` 默认必须瘦**：`GET /curation` 原始 465 KB（`notes` 1992 键），默认只给五个计数 + `ratings` + `favorites`（643 B），明细走 `full:true`。
3. **启停预检用 `limit=200` 而不是 `limit=1`**：`limit=1` 只能抽样猜 `activeFaces`/`deactivatableFaces`，而 `changed:false` 正建立在这两个数上；每族一次请求可接受（README 已写开销）。
4. **`take_snapshot` 查同名会多一次 `GET /snapshots`**（含全量 entries）：宁可多这一次，也不静默覆盖用户的备份。
5. **D5 只做回读、不做写**：加「撤销收藏」属新写能力，超出「对齐偏差」范围，留给下一张卡。

## 下一步（交接）

1. **N1（服务端）**：`apply_snapshot` 按 PostScript 名判在不在快照里 → 本机注册表已有 **75 条无基名的 `(2)` 孤儿项**。修在 **LB-03 `services/snapshot.rs`**，需单独开卡 + 影响分析三问 + `CODEOWNERS` 人工批准；并需一次存量去重（不可撤销）。
2. **报告 §11 的 B5**：`enabled:true` 但 `running:false` 不拉起进程 —— 需杀插件进程才能造，未测。
3. **写能力缺口**：撤销收藏 / 标签 / 备注 / 回收站 / 扫库 / 套字（66 条路由只包了 17 个工具）。
4. **`apply_snapshot` 性能**：0.34 s/字面，大批量需服务端改后台 job。
5. 两份 spec 仍是 `人签：____`（`governance-phase2` / `governance-phase3`）—— 与本轮无关，但会让 `check-spec.sh` 判红。

## 约束

- 不碰 `src-tauri/`（N1 在 LB-03，需人工批准）；MCP 零依赖，只用 `node:` 内置。
- 2.8.7 五处版本号不动，不重打 tag、不重跑 release；MCP 脚本不随安装包分发。
- 公开仓只推白名单：`mcp/index.mjs`、`mcp/README.md`、`mcp/package.json`、`tests/mcpTools.test.ts`、`README.md`、`CHANGELOG.md`；`.spec/`、`docs/agents/`、`STATE.md`、`CHANGELOG-agent.md` 留私有仓。

## 上下文健康度

五段闭环：报告 → 复现（卡 §1）→ 门禁（卡 §3）→ 变更日志 → 两仓提交。下一轮开工先读「下一步」1。

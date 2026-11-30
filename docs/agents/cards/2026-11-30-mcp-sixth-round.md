# 任务卡：MCP 第六轮 —— 对齐 8 项文档/契约偏差 + 补评分回读通道（D1–D8）

> 来源：同事 2026-11-30 16:30–16:55 的 16 工具全量矩阵（`spaces/2026-11-30-16-23-27/FontManager-MCP-测试报告-2026-11-30.md`，83 次执行 / 去重 79 条 / PASS 83 / FAIL 0 / 0 个 P0/P1；8 项 P2–P3 见 §6）。
> 用户 17:04 指示：「尝试复现有问题的地方，然后修复，分派给子智能体去做，然后更新上传到 GitHub 公开仓库，还有包含上传的所有说明文档到最新说明。」
> spec：`.spec/mcp-sixth-round/spec.md`（`check-spec.sh` 通过，人签 IIEOzo 2026-11-30）。

- 通道：slow（S5 契约 `mcp/index.mjs` + `mcp/README.md` 有增删；S7 规模见判级留痕）
- 写入范围：`mcp/index.mjs`, `mcp/README.md`, `mcp/package.json`, `tests/mcpTools.test.ts`, `README.md`, `CHANGELOG.md`, `CHANGELOG-agent.md`, `STATE.md`
- 允许新增：`.spec/mcp-sixth-round/spec.md`, `docs/agents/cards/2026-11-30-mcp-sixth-round.md`
- S8=否
- 验收标准：逐条复制自 `spec.md` 的 Acceptance Criteria（12 条），Non-Goals 同样照抄。
- 证据要求：`node --experimental-strip-types --test tests/mcpTools.test.ts` 原始输出（点名 ≥13 条新增）+ G1–G7 + M1/M2-M3/M6/M10/M11/M15 + `check-spec.sh` + 真机只读验证 + 回退变红记录
- 禁止：改 `src-tauri/`（含 LB-03 `services/snapshot.rs` 的 N1）；改 2.8.7 五处版本号；重打 tag；新增写能力（只做 D5 回读）；动证据目录
- 越界后果：任务整体打回（M1 机械检查）

---

## 1. 主理人独立复现（不是转述报告）

用真 stdio JSON-RPC 起 `mcp/index.mjs`（`ZFM_API_JSON` 指向真实例 2.8.7 / pid 5488 / 60809），只做只读 + 一个安全负向调用：

| 编号 | 复现输入 | 实测 | 判定 |
|---|---|---|---|
| D1 | 读 `tools/list` 里 `take_snapshot.description` + 实调 `take_snapshot` | 描述写「返回只给 `{ok,name,entries}`」，实际字段 `ok/name/entries/slim/note` | **复现**（描述与实现不一致） |
| D2 | `list_fonts{limit:1, full:"yes"}` | `isError:false`，返回 **33 字段全量**（1659 B） | **复现**（宽容布尔未文档化） |
| D3 | `list_fonts{limit:"5"}` | `isError:false`，`faces.length=5` | **复现**（数字字符串被静默接受） |
| D4 | `delete_snapshot{name:"qa-no-such-snapshot-xyz"}` | `isError:true`，文案仅「HTTP 400：没有名为「…」的快照」，`listsExisting:false` | **复现**（不列已有快照；`fthth`/`852` 未出现） |
| D5 | `list_fonts` 瘦身 10 字段无 `rating`/`favorite`；`tools/list` 16 个工具无 curation 读工具；`GET /curation` 直连返回 `tags/collections/favorites/ratings` | 阅读通道存在但 MCP 未暴露 | **复现**（无回读通道） |
| D6 | 代码 `case "activate_fonts": return call("POST","/fonts/activate",…)` | 服务端只回 `{ok,active,faces,skippedSystem}`，MCP 原样透传，无名单 | **复现**（代码路径确认） |
| D7 | 代码 `case "take_snapshot"` 直接 `POST /snapshots`，无同名预检 | 静默覆盖（`createdAt` 改写） | **复现**（代码路径确认） |
| D8 | 代码同上，`activate_fonts` 无 `changed` 短路 | 已启用仍回 `{ok,active:true,faces:1}` | **复现**（代码路径确认） |

## 2. 判级留痕

`bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-30-mcp-sixth-round.md`
→ `判级：slow（命中 S5 契约 mcp 面 mcp/README.md（共 3 处）；S7 规模 8 文件/1391 行；base=HEAD；rules=S-1.3）`
明细：`S5 mcp/README.md` / `S5 mcp/index.mjs` / `S5 mcp/package.json` / `S7 8 文件/1391 行`；`S8=否`。
EXIT **1** = 慢通道语义（fast 才 0），不是失败。判 slow → 走已人签的 spec + 全量门禁。

## 3. 收口记录

### 3.1 修复（`mcp/index.mjs` 1.5.0 → **1.6.0**，2953 行；工具 16 → **17**）

| 编号 | 修法 | 位置 |
|---|---|---|
| D1 | `take_snapshot` 描述改成真实契约 `{ok,name,entries,slim,note}` | `TOOLS` |
| D2/D3 | 文档 + schema 写明宽容布尔（`true/1/"true"/"yes"/"on"/启用/开启`，`uninstall_plugin.confirm` 是唯一严格例外）与 `limit`/`offset` 接受数字字符串 | `TOOLS` schema、`mcp/README.md` |
| D4 | 未知名快照 → 先读快照表，错误里列名字（≤10 + `共 N 份`）+ 指路 `list_snapshots`；成功路径不多发请求 | `snapshotNames()` / `missingSnapshotMessage()` / `snapshotFailure()` |
| D5 | 新增第 17 工具 `list_curation`（默认 `{counts{ratings,favorites,tags,collections,notes}, ratings, favorites, slim, note}`，**明细零泄漏**；`full:true` 才回原始 465KB）+ `rate_font` 写完 `GET /curation` 回读 `verified` | `projectCuration()` / `runTool` |
| D6 | `activate/deactivate_fonts` 预检（每族 1 个 `GET /fonts?family=…&limit=200`）→ `skippedFamilies` 点名 + 与 `skippedSystem` 自洽检查；预检失败**降级**（`note` 说明，不编空名单） | `inspectFamilies()` / `setFamiliesActive()` |
| D7 | `take_snapshot` 建前查同名 → `overwritten:true` + `previousEntries`/`previousCreatedAt` + note；查同名失败仍建但说明「不保证没覆盖」 | `case "take_snapshot"` |
| D8 | 全部已处于目标状态 → `changed:false` + **0 个 POST**；`changed` 由 `faces>0` 决定（纯系统字体 → `changed:false` + 点名 + 「没有任何字面被改动」） | `setFamiliesActive()` |

### 3.2 门禁与证据（QA 独立重跑）

- 单测 `tests/mcpTools.test.ts`：**75 / pass 75 / fail 0**（57 → 75，新增 18 条）
- 全仓 `tests/**`：**629 / pass 628 / fail 0 / skip 1**（skip = `workshop.test.ts` 既有）
- G1 `OK`｜G2 `✓ built in 14.99s`｜G3 629-628-0-1｜G4 `Finished 33.48s`｜G5 `348 passed / 16 ignored`｜G6 `FAIL 0 · WARN 2`（既有）｜G7 `on`｜M6 `PASS`｜M2/M3 `PASS`｜M10 `81`｜M11 `92 条 0 失效`｜spec `通过`
- 真机只读（10/10）：`serverInfo 1.6.0`、17 工具（`list_curation` 紧随 `rate_font`）、`list_curation{}` **643 B** 且 `notes/tags/collections` **全 undefined**、`full:true` **465,450 B**、D4 文案含 `fthth / 852（共 2 份）`、`activate_fonts{_evol}` → `changed:false` + **POST=0**（代理证实）
- 隔离假 API（11/11）：D4a（DELETE 仅 1 次）、D6a（点名 SysFamily + 计数自洽）、D6b（预检 500 降级、无 `skippedFamilies` 字段）、D7a/D7b、D8a/D8b（`changed:false` + POST=0）、D8d（faces:0 → `changed:false` + 点名 + 「没有任何字面」）、D8d 降级（不猜原因）、D5c（回读不一致 → `verified:false` + warning）、D5e（回读 500 → `isError:false`）
- 反向验证三组：`changed→true` 红 D8d；`snapshotFailure` 直接抛红 D4a/D4b；`counts` 去 `notes` 红 D5a；恢复后 `md5 mcp/index.mjs` = **`b1e132b0f44e46625191f94a05c66718`**（与回退前逐字一致）、单测 75/75
- 环境还原：`FM-ADOBE-FONT` `enabled:true / running:true / 0.4.0`；快照仍 `fthth`/`852`（QA 报 `852` 实为 13 条，`createdAt` 早于本会话，非本轮产生）；`ratings {_evol:5}`；`favorites` 仍 5 项未新增

### 3.3 文档收尾（QA 提的 3 处，主理人改）

- `mcp/README.md` 行 102：`list_curation` 默认形状补齐 `notes` 与顶层 `slim`/`note`（原漏，与同文件行 172/216 自相矛盾）
- `mcp/README.md` 三处 `633 B` → **`643 B`**（真机实测）
- 根 `README.md`：「11 → 16 tools」改为「at the time of the 2.8.7 release」/ 中文「2.8.7 发布时是 11 → 16 个工具，独立脚本现在到 17 个」，消除与 17 的冲突

### 3.4 范围核对

`bash scripts/check-scope.sh docs/agents/cards/2026-11-30-mcp-sixth-round.md --base HEAD`
→ `通过：8 个改动文件全部在写入范围内`，EXIT **0**。

### 3.5 未做（有意）

- **N1（`apply_snapshot` 按 PostScript 名匹配 → 注册表孤儿 `(2)` 项，本机存量 75 条）**：根因在 **LB-03 `src-tauri/src/services/snapshot.rs`**，需单独开卡 + 影响分析三问 + `CODEOWNERS` 人工批准 + 存量去重授权，本轮不碰。
- 报告 §11 的 4 个 BLOCKED 分支（真删插件 / bundled / 路径守卫 / `enabled:true` 但 `running:false`）：前三者已在单测与隔离假 API 覆盖；「进程已退但 enabled 仍 true」需杀用户插件进程，未做。
- 「撤销收藏」写能力（D5 只做回读，写留给下一张卡）。


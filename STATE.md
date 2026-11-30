# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-11-30 10:20（MCP 第二轮实测 + MCP 层加固；服务端 P0 待另开 slow 卡）

## 目标（本次会话）

用户给的是 `.zfm-mcp-test/REPORT.md`（11-30 上午的 MCP 实测）：「继续未完成的工作，按你推荐的修复；**先测试完成再修复**」。两步都做完了：
① 补测剩下 4 个写入工具（10/10 工具全覆盖）→ ② 修 MCP 层暴露的 P1/P2。
任务卡：`2026-11-30-mcp-hardening.md`（fast）。

## 现状（一句话）

MCP 服务已加固到 11 个工具并全量实测；**服务端有两个 P0/P1 未修**（`apply_snapshot` 误启用重复副本、`list_fonts.active` 写入后不刷新），都落在承重墙或 Rust 侧，需另开 slow 卡。

| 项 | 状态 | 证据 |
|---|---|---|
| 10/10 工具实测 | ✅ | `REPORT.md` §二/§七；`results/writepath.json` |
| `rate_font` 越界拦截 + 字族存在性 | ✅ | `stars=6` 实测报错、不存在的族实测报错；`tests/mcpTools.test.ts` |
| `fonts_by_license` 翻页拉全量 | ✅ | `unknown` → 3790 族 / 5391 面 / 3 页 / `truncated:false`（改前只 1664 族） |
| `list_fonts` offset + limit≤200 | ✅ | `offset=2000` 返回 3 条 + `hasMore:true`；`limit=500` 报错 |
| 422 正文透传 | ✅ | 单测断言错误文案含服务端原话 |
| `delete_snapshot` | ✅ | 工具数 10 → 11 |
| README 对齐实现 | ✅ | 工具表 11 行 + 分页约定 + 3 条已知限制 |
| 令牌字面量清理 | ✅ | `.zfm-mcp-test/` 已进 `.gitignore`；`state.mjs` 现读 api.json |
| G1/G2/G3 | ✅ | `OK` / `✓ built in 12.81s` / `573/572/0/1`（+19） |
| G6/G7 | ✅ | `FAIL 0 · WARN 2` / `on` |
| M1/M2-M3/M6/M10/M11/M15 | ✅ | `通过：5 个改动文件` / `PASS` / `PASS` / 81 行 / 92 条无失效 / `fast（2 文件/83 行）` |
| 系统复原 | ✅ | 注册表无 `AMDT`；快照回 `fthth/852`；收藏与评分回基线；103 个误启用路径已全停用 |

## 已做决策

1. **修复分层**：MCP 层的校验/分页/文档本轮做掉（纯 Node，不碰承重墙）；服务端 4 条（`snapshot.rs` 的 apply 去重、`list_fonts.active` 回写、`api.json.dangerous` 重写、`rate_font` 服务端校验）留 slow 卡 —— 落点是 `api.rs`（LB-05）/`fonts.rs`（LB-09），按红线 1 需三问 + 人签。
2. **MCP 严格校验是故意的**：服务端对参数宽容（`stars=6` 删评分、`license=abc` 返回空集合）会把 Agent 教成说错话，宁可在唯一入口处报错。
3. **`limit` 上限 200 而不是静默夹断**：报错文案直接教怎么用 `offset` 翻页。
4. **测试产物不进库**：`.zfm-mcp-test/` 含全量字面快照与一份旧令牌，永久 `.gitignore`。

## 下一步（交接）

1. **开 slow 卡修 N2（P0）**：`services/snapshot.rs::apply` 的 `in_snap` 判定要「同键只要有一个面已启用就跳过其余副本」，否则应用快照会持续污染注册表。影响 GUI 的「应用快照」，需回归。
2. **开 slow 卡修 N1（P1）**：`set_paths_active` 之后回写 `services::fonts` 的快照（或让 `list_fonts` 现读 `state`/注册表），否则 API 写入永远读不回来。
3. N3（`api.json.dangerous` 滞后）可与 N1 同卡（同文件 `api.rs`）。
4. `rate_font {stars:0}` 不撤收藏，且没有「取消收藏」工具 —— 要么加工具，要么服务端改语义。
5. 中文本地化名检索（`q=微软雅黑` 命中 0）属服务端搜索索引，未修。

## 约束

- 本轮**未动** `src-tauri/`，因此 G4/G5 未跑（也没有 Rust 改动可跑）。
- 不碰 LB-01~LB-10；`.zfm-mcp-test/` 里的 `results/` 是只读证据。
- MCP 服务保持零依赖（只有 `node:` 内置模块）。

## 上下文健康度

测试与修复两段闭环，报告/卡/日志三处口径一致。下一段开工前先读本文件第「下一步」1、2 条，别把两件事合成一张卡（一个碰 LB-05、一个碰 LB-09，三问记录要分开写）。

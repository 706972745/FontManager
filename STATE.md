# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-11-30 11:45（P0 修复完成并真机验证；N1/N3 待另开 slow 卡）

## 目标（本次会话）

用户给的是 `.zfm-mcp-test/REPORT.md`：「继续未完成的工作，按你推荐的修复；先测试完成再修复」。三段都做完了：
① 补测 4 个写入工具（10/10 覆盖）→ ② 修 MCP 层 P1/P2（提交 `8c09060`）→ ③ 修服务端 P0「apply_snapshot 给同名重复副本多启一份」并真机验证。

## 现状（一句话）

MCP 服务 11 个工具全量实测通过；**P0 已修并按真机 29 阶段验证 `activated=0`**；下一步只剩 N1（`list_fonts.active` 不刷新）与 N3（`api.json.dangerous` 滞后），两者都在 LB 文件里，需人签。

| 项 | 状态 | 证据 |
|---|---|---|
| 10/10 工具实测 | ✅ | `REPORT.md` §二/§七 |
| MCP 层 8 条验收 | ✅ | `tests/mcpTools.test.ts` 19 条 + QA 独立复核 8/8 |
| P0 修复（`plan_apply`） | ✅ | `snapshot.rs` 单文件；7 条针对性单测；G5 `345 passed` |
| **真机 W4** | ✅ | `activated=0 / deactivated=0 / missing=0`，29 阶段全绿，P0 指纹 0；对照旧版 130 |
| G1/G2/G3 | ✅ | `OK` / `✓ built in 6.28s` / `573/572/0/1` |
| G4/G5 | ✅ | `Finished 2.06s` / `345 passed / 0 failed / 16 ignored` |
| G6/G7 | ✅ | `FAIL 0 · WARN 2` / `on` |
| M1/M2-M3/M6/M10/M11/M15 | ✅ | 2 文件在范围内 / `PASS` / `PASS` / 81 行 / 92 条无失效 / `fast（2 文件/294 行）` |
| 系统复原 | ✅ | 快照回 `fthth/852`；样本字族已停用；`activation.log` 配平 1:1 |

## 已做决策

1. **修复分层**：MCP 层本轮做掉（纯 Node）；服务端 P0 走 fast 卡（`snapshot.rs` 非 LB）；N1/N3 在 `api.rs`(LB-05)/`fonts.rs`(LB-09)，按红线 1 需三问 + 人签，**未动**。
2. **`satisfied` 必须含系统字体**：否则与系统字体同名的库内副本仍会被重复注册（我复核时揪出来的）。
3. **`.ttc` 部分快照的非幂等**不在本卡改：会违背本卡验收第 6 条「库内不在快照里的照旧停用」，已钉成已知限制用例，收口需先改卡。
4. **真机验证用 `tauri build --no-bundle`**，不用 `cargo build --release`（后者不带前端）。
5. 安装目录的 exe 现在是**本地构建的修复版**（版本号仍 2.8.6）；原件备份在 `fontmanager.exe.orig-2.8.6`。下次正式发版会自动覆盖。

## 下一步（交接）

1. **开 slow 卡修 N1**：`set_paths_active` 之后回写 `services::fonts` 的快照（或让 `list_fonts` 现读真值），否则 API 写入永远读不回来——本轮所有真机判据只能靠 `activation.log` 绕开它。
2. **N3 可与 N1 同卡**（同文件 `api.rs`）：`apply_prefs` 切换开关后重写 `api.json`，别再让 `dangerous` 字段停在启动时的旧值。
3. **清注册表 27 条 `.info` `(2)` 存量残留**：必须走软件自己的停用流程，不许手删 HKCU 值。
4. **发版后同步删 `mcp/README.md` 的「已知限制 1」**（apply 多启副本），那条只对已发布的 2.8.6 成立。
5. 服务端 `rate_font` 校验（`api.rs`，LB-05）——MCP 层已拦，直连 HTTP 仍会越界删评分。
6. `.ttc` 部分字面在册时的非幂等（需先改验收口径）。
7. 清 `src-tauri/target/release/data`（本轮验证时该 exe 自建的草稿数据根，`target/` 被 gitignore）。

## 约束

- 不碰 LB-01~LB-10；`.zfm-mcp-test/results/` 是只读证据。
- MCP 服务保持零依赖（只用 `node:` 内置模块）。
- 用户真实数据根的四份 `.bak-before-w4` 备份保留（10:23）。

## 上下文健康度

三段闭环，报告/两张卡/变更日志口径一致。下一轮开工先读「下一步」1、2（同一张卡，别拆两张——都是 `api.rs`）。

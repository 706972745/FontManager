# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-11-30 11:57（N1+N3 代码已改完、门禁全绿；等重启到新构建做真机断言）

## 目标（本次会话）

用户给的是 `.zfm-mcp-test/REPORT.md`：「继续未完成的工作，按你推荐的修复；先测试完成再修复」。四段都做完了：
① 补测 4 个写入工具（10/10）→ ② 修 MCP 层 P1/P2（`8c09060`）→ ③ 修服务端 P0（`b35a75b`，真机 29 阶段 `activated=0`）→ ④ 修 N1+N3（slow 卡，人签 `IIEOzo 2026-11-30`）。

## 现状（一句话）

P0 与 N1/N3 的代码都已落地、门禁全绿（G5 348 passed）；**只差一次「重启到新构建」来出 N1 的真机断言**。

| 项 | 状态 | 证据 |
|---|---|---|
| 10/10 工具实测 | ✅ | `REPORT.md` §二/§七 |
| MCP 层 8 条验收 | ✅ | `tests/mcpTools.test.ts` 19 条 + QA 独立复核 8/8 |
| P0 修复 | ✅ | `plan_apply`；真机 `activated=0`（旧版 130），29 阶段全绿 |
| **N1+N3 修复** | ✅ 代码 | slow 卡 `2026-11-30-fonts-active-refresh`；spec 已签；G4/G5/G2/G3/G6/G7/M1/M2-M3/M6/M10/M15/spec 全绿 |
| N1 真机断言 | ⏳ | 待重启到新构建后跑 `probe.mjs`（`active` 必须从 false 变 true） |
| 注册表残留核对表 | ✅ | `.zfm-mcp-test/results/registry-residuals-review.md`（670/30/27/3，27 条均不在 `state.deactivated`） |

## 已做决策

1. **N1 修法**：写路径 `set_paths_active` 末尾用 `activation::is_active` 探针回写快照，只刷命中路径（不在 `query()` 里加开销）。真值取探针而非入参 ⇒ 失败路径不乐观置位。
2. **N3 修法**：`upsert_api_json_dangerous` 就地只改 `dangerous` 一键，**不重写整份文件**（`startedAt`/`pid` 必须保持 —— 客户端靠它认同一实例）。
3. **判级**：建卡时 `triage.sh` 判 fast（源码未动、看不见 LB），按红线 1 人工上抬 slow 并等人签；改完后脚本自行命中 S1，两侧闭合。
4. **`.ttc` 部分快照非幂等**仍未修：会违背上一张卡验收第 6 条，收口需先改验收口径。
5. 安装目录 exe 保持**本地构建的修复版**（用户选择）；原件 `fontmanager.exe.orig-2.8.6` 在位，下次正式发版覆盖。

## 下一步（交接）

1. **重启到新构建 → 跑 N1 真机断言**（`probe.mjs`：activate → list_fonts 读 `active=true` → deactivate 复原）。
2. **清注册表 27 条 `.info` 残留**：核对表已生成，等用户过目；必须走软件自己的停用流程，不许手删 HKCU。
3. **发版后同步删 `mcp/README.md`「已知限制 1」**（只对已发布 2.8.6 成立）。
4. 服务端 `rate_font` 校验（`api.rs`，LB-05）——MCP 层已拦，直连 HTTP 仍会越界删评分。
5. `.ttc` 部分字面在册时的非幂等（需先改验收口径）。
6. 历史 bug：注册表里有 `E://Users//…` 双斜杠与 `lib-copy\..\lib-copy` 绕路写法（`activation.rs` / `registry.rs` 归一化未覆盖），属另一个话题。

## 约束

- 不碰 LB-01~LB-10 的其它文件；`.zfm-mcp-test/results/` 是只读证据（本次新增 `registry-residuals-review.md` / `hkcu-fonts-raw.json`）。
- MCP 服务保持零依赖（只用 `node:` 内置模块）。
- 用户真实数据根的四份 `.bak-before-w4` 备份保留（10:23）。

## 上下文健康度

四段闭环，报告 / 三张卡 / 变更日志口径一致。下一轮开工先读「下一步」1、2。
